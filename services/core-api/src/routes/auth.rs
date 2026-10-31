use axum::{
    async_trait,
    extract::{FromRequestParts, State},
    http::{header, request::Parts, HeaderValue},
    Json,
    response::{IntoResponse, Response},
};
use argon2::{
    password_hash::{rand_core::OsRng, PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
    Argon2,
};
use jsonwebtoken::{decode, encode, Algorithm, DecodingKey, EncodingKey, Header, Validation};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sqlx::PgPool;

use crate::{
    error::AppError,
    models::{AuthResponse, LoginPayload, PublicUser, SignupPayload},
    state::AppState,
};

const ALLOWED_ROLES: [&str; 3] = ["user", "creator", "provider"];
const SIGNUP_BONUS_CREDITS: i32 = 50;
pub const COOKIE_SESSION_MARKER: &str = "cookie-session";

pub(crate) fn password_auth_enabled() -> bool {
    std::env::var("PASSWORD_AUTH_ENABLED").as_deref() == Ok("true")
}

#[derive(Serialize, Deserialize)]
struct Claims {
    sub: String,
    username: String,
    roles: Vec<String>,
    exp: usize,
    #[serde(default)]
    session_version: i32,
}

/// The authenticated caller, extracted from a valid `Authorization: Bearer <jwt>` header.
pub struct CurrentUser {
    pub id: String,
    pub username: String,
    pub roles: Vec<String>,
}

// Two JWT shapes exist during the Node -> Rust migration:
//   Node API:  { sub, username, role: "student" }        (role = singular string)
//   core-api:  { sub, username, roles: ["explorer", ..] } (roles = array)
// Accept both so a token from either service authenticates everywhere (docs/14).
fn decode_claims(token: &str, jwt_secret: &str) -> Result<Claims, AppError> {
    let data = decode::<Value>(
        token,
        &DecodingKey::from_secret(jwt_secret.as_bytes()),
        &Validation::new(Algorithm::HS256),
    )
    .map_err(|_| AppError::Unauthorized)?;
    let v = data.claims;
    let sub = v.get("sub").and_then(|x| x.as_str()).ok_or(AppError::Unauthorized)?.to_string();
    let username = v.get("username").and_then(|x| x.as_str()).unwrap_or_default().to_string();
    let roles = if let Some(arr) = v.get("roles").and_then(|x| x.as_array()) {
        arr.iter().filter_map(|r| r.as_str().map(String::from)).collect()
    } else if let Some(role) = v.get("role").and_then(|x| x.as_str()) {
        let role = if role == "student" { "user" } else { role };
        vec!["user".to_string(), role.to_string()]
    } else {
        vec!["user".to_string()]
    };
    let session_version = v.get("session_version").and_then(|value| value.as_i64()).unwrap_or(0);
    let session_version = i32::try_from(session_version).map_err(|_| AppError::Unauthorized)?;
    Ok(Claims { sub, username, roles, exp: 0, session_version })
}

#[async_trait]
impl FromRequestParts<AppState> for CurrentUser {
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, Self::Rejection> {
        let bearer = parts
            .headers
            .get(axum::http::header::AUTHORIZATION)
            .and_then(|v| v.to_str().ok())
            .and_then(|value| value.strip_prefix("Bearer "));
        let cookie_token = parts
            .headers
            .get(header::COOKIE)
            .and_then(|value| value.to_str().ok())
            .and_then(|cookies| cookies.split(';').find_map(|cookie| {
                let (name, value) = cookie.trim().split_once('=')?;
                (name == "pdos_session").then_some(value)
            }));
        let bearer = bearer.filter(|token| *token != COOKIE_SESSION_MARKER);
        if bearer.is_none() && cookie_token.is_some()
            && !matches!(parts.method, axum::http::Method::GET | axum::http::Method::HEAD | axum::http::Method::OPTIONS) {
            validate_browser_origin(&parts.headers)?;
        }
        let token = bearer
            .or(cookie_token)
            .ok_or(AppError::Unauthorized)?;
        let claims = decode_claims(token, &state.jwt_secret)?;
        let user = sqlx::query_as::<_, (String, i32, Vec<String>)>("SELECT u.username, u.session_version, ARRAY(SELECT role FROM user_roles WHERE user_id = u.id ORDER BY role) FROM users u WHERE u.id = $1")
            .bind(&claims.sub)
            .fetch_optional(&state.pool)
            .await?.ok_or(AppError::Unauthorized)?;
        if user.1 != claims.session_version {
            return Err(AppError::Unauthorized);
        }
        Ok(CurrentUser { id: claims.sub, username: user.0, roles: user.2 })
    }
}

fn hash_password(password: &str) -> Result<String, AppError> {
    let salt = SaltString::generate(&mut OsRng);
    Ok(Argon2::default()
        .hash_password(password.as_bytes(), &salt)?
        .to_string())
}

fn verify_password(password: &str, hash: &str) -> Result<(), AppError> {
    if hash.starts_with("$2") {
        return bcrypt::verify(password, hash)
            .map_err(|_| AppError::Unauthorized)
            .and_then(|matches| if matches { Ok(()) } else { Err(AppError::Unauthorized) });
    }
    let parsed = PasswordHash::new(hash).map_err(|_| AppError::Unauthorized)?;
    Argon2::default()
        .verify_password(password.as_bytes(), &parsed)
        .map_err(|_| AppError::Unauthorized)
}

pub(crate) fn issue_token(jwt_secret: &str, id: &str, username: &str, roles: &[String], session_version: i32) -> Result<String, AppError> {
    let exp = (chrono::Utc::now() + chrono::Duration::days(7)).timestamp() as usize;
    let claims = Claims { sub: id.to_string(), username: username.to_string(), roles: roles.to_vec(), exp, session_version };
    Ok(encode(&Header::default(), &claims, &EncodingKey::from_secret(jwt_secret.as_bytes()))?)
}

pub(crate) async fn fetch_roles(pool: &PgPool, user_id: &str) -> Result<Vec<String>, AppError> {
    let roles = sqlx::query_scalar::<_, String>("SELECT role FROM user_roles WHERE user_id = $1")
        .bind(user_id)
        .fetch_all(pool)
        .await?;
    Ok(roles)
}

pub async fn signup(
    State(state): State<AppState>,
    headers: axum::http::HeaderMap,
    Json(payload): Json<SignupPayload>,
) -> Result<Response, AppError> {
    if !password_auth_enabled() {
        return Err(AppError::Unavailable("Password signup is disabled. Continue with Google.".to_string()));
    }
    validate_browser_origin(&headers)?;
    let selected_role = payload.role.as_deref().unwrap_or("user");
    if !ALLOWED_ROLES.contains(&selected_role) {
        return Err(AppError::BadRequest(format!("unsupported role: {selected_role}")));
    }

    let existing = sqlx::query_scalar::<_, i64>("SELECT count(*) FROM users WHERE username = $1 OR email = $2")
        .bind(&payload.username)
        .bind(&payload.email)
        .fetch_one(&state.pool)
        .await?;
    if existing > 0 {
        return Err(AppError::Conflict("username or email already taken".to_string()));
    }

    let id = uuid::Uuid::new_v4().to_string();
    let password_hash = hash_password(&payload.password)?;

    sqlx::query(
        "INSERT INTO users (id, username, email, password_hash) VALUES ($1, $2, $3, $4)",
    )
    .bind(&id)
    .bind(&payload.username)
    .bind(&payload.email)
    .bind(&password_hash)
    .execute(&state.pool)
    .await?;

    let mut roles = vec!["user".to_string()];
    if selected_role != "user" {
        roles.push(selected_role.to_string());
    }
    for role in &roles {
        sqlx::query("INSERT INTO user_roles (user_id, role) VALUES ($1, $2) ON CONFLICT DO NOTHING")
            .bind(&id)
            .bind(role)
            .execute(&state.pool)
            .await?;
    }

    sqlx::query(
        "INSERT INTO credit_ledger_entries (id, user_id, delta, balance_after, reason) VALUES ($1, $2, $3, $3, 'signup_bonus')",
    )
    .bind(uuid::Uuid::new_v4().to_string())
    .bind(&id)
    .bind(SIGNUP_BONUS_CREDITS)
    .execute(&state.pool)
    .await?;

    let token = issue_token(&state.jwt_secret, &id, &payload.username, &roles, 0)?;
    let user = PublicUser { id, username: payload.username, email: payload.email, display_name: None, avatar_url: None, verified: false, roles };
    let mut response = if headers.get("x-pdos-session").and_then(|value| value.to_str().ok()) == Some("cookie") {
        Json(serde_json::json!({ "user": user })).into_response()
    } else {
        Json(AuthResponse { token: token.clone(), user }).into_response()
    };
    set_session_cookie(&mut response, &token)?;
    response.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    Ok(response)
}

pub async fn login(
    State(state): State<AppState>,
    headers: axum::http::HeaderMap,
    Json(payload): Json<LoginPayload>,
) -> Result<Response, AppError> {
    if !password_auth_enabled() {
        return Err(AppError::Unavailable("Password sign-in is disabled. Continue with Google.".to_string()));
    }
    validate_browser_origin(&headers)?;
    let row = sqlx::query_as::<_, (String, String, String, Option<String>, Option<String>, Option<String>, bool, i32)>(
        "SELECT id, username, email, password_hash, display_name, avatar_url, COALESCE(verified, FALSE), session_version FROM users WHERE username = $1",
    )
    .bind(&payload.username)
    .fetch_optional(&state.pool)
    .await?
    .ok_or(AppError::Unauthorized)?;

    let (id, username, email, password_hash, display_name, avatar_url, verified, session_version) = row;
    let password_hash = password_hash.ok_or(AppError::Unauthorized)?;
    verify_password(&payload.password, &password_hash)?;

    let roles = fetch_roles(&state.pool, &id).await?;
    let token = issue_token(&state.jwt_secret, &id, &username, &roles, session_version)?;
    let user = PublicUser { id, username, email, display_name, avatar_url, verified, roles };
    let mut response = if headers.get("x-pdos-session").and_then(|value| value.to_str().ok()) == Some("cookie") {
        Json(serde_json::json!({ "user": user })).into_response()
    } else {
        Json(AuthResponse { token: token.clone(), user }).into_response()
    };
    set_session_cookie(&mut response, &token)?;
    response.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    Ok(response)
}

pub async fn me(
    State(state): State<AppState>,
    current_user: CurrentUser,
) -> Result<Response, AppError> {
    let row = sqlx::query_as::<_, (String, String, String, Option<String>, Option<String>, bool)>(
        "SELECT id, username, email, display_name, avatar_url, COALESCE(verified, FALSE) FROM users WHERE id = $1",
    )
    .bind(&current_user.id)
    .fetch_optional(&state.pool)
    .await?
    .ok_or(AppError::Unauthorized)?;
    let mut response = Json(PublicUser { id: row.0, username: row.1, email: row.2, display_name: row.3, avatar_url: row.4, verified: row.5, roles: current_user.roles }).into_response();
    response.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    Ok(response)
}

pub async fn migrate_session(
    State(state): State<AppState>,
    current_user: CurrentUser,
) -> Result<Response, AppError> {
    let row = sqlx::query_as::<_, (String, String, String, Option<String>, Option<String>, bool, i32)>(
        "SELECT id, username, email, display_name, avatar_url, COALESCE(verified, FALSE), session_version FROM users WHERE id = $1",
    )
    .bind(&current_user.id)
    .fetch_optional(&state.pool)
    .await?
    .ok_or(AppError::Unauthorized)?;
    let token = issue_token(&state.jwt_secret, &row.0, &row.1, &current_user.roles, row.6)?;
    let mut response = Json(PublicUser { id: row.0, username: row.1, email: row.2, display_name: row.3, avatar_url: row.4, verified: row.5, roles: current_user.roles }).into_response();
    set_session_cookie(&mut response, &token)?;
    response.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    Ok(response)
}

pub async fn logout(State(state): State<AppState>, headers: axum::http::HeaderMap, current_user: Option<CurrentUser>) -> Result<Response, AppError> {
    validate_browser_origin(&headers)?;
    if let Some(user) = current_user {
        sqlx::query("UPDATE users SET session_version = session_version + 1 WHERE id = $1")
            .bind(&user.id).execute(&state.pool).await?;
    }
    let mut response = Json(serde_json::json!({ "ok": true })).into_response();
    let secure = if public_base_url().starts_with("https://") { "; Secure" } else { "" };
    let cookie = format!("pdos_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0{secure}");
    let flow_cookie = format!("pdos_google_flow=; Path=/core-api/auth/google; HttpOnly; SameSite=Lax; Max-Age=0{secure}");
    if let Ok(value) = HeaderValue::from_str(&cookie) { response.headers_mut().append(header::SET_COOKIE, value); }
    if let Ok(value) = HeaderValue::from_str(&flow_cookie) { response.headers_mut().append(header::SET_COOKIE, value); }
    response.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    Ok(response)
}

pub(crate) fn validate_browser_origin(headers: &axum::http::HeaderMap) -> Result<(), AppError> {
    if let Some(origin) = headers.get(header::ORIGIN) {
        let origin = origin.to_str().map_err(|_| AppError::Unauthorized)?;
        let expected = url::Url::parse(&public_base_url()).map_err(|_| AppError::Unauthorized)?.origin().ascii_serialization();
        if origin != expected { return Err(AppError::Unauthorized); }
    } else if let Some(site) = headers.get("sec-fetch-site") {
        if !matches!(site.to_str().unwrap_or_default(), "same-origin" | "none") { return Err(AppError::Unauthorized); }
    }
    Ok(())
}

pub(crate) fn public_base_url() -> String {
    std::env::var("APP_PUBLIC_URL")
        .unwrap_or_else(|_| "http://localhost:3000".to_string())
        .trim_end_matches('/')
        .to_string()
}

pub(crate) fn set_session_cookie(response: &mut Response, token: &str) -> Result<(), AppError> {
    let secure = if public_base_url().starts_with("https://") { "; Secure" } else { "" };
    let cookie = format!("pdos_session={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800{secure}");
    let value = HeaderValue::from_str(&cookie).map_err(|_| AppError::Internal("could not set session cookie".to_string()))?;
    response.headers_mut().append(header::SET_COOKIE, value);
    Ok(())
}
