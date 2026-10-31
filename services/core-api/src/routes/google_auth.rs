use axum::{
    extract::{Query, State},
    http::{header, HeaderMap, HeaderValue},
    response::{IntoResponse, Redirect, Response},
    Json,
};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use jsonwebtoken::{decode, decode_header, encode, Algorithm, DecodingKey, EncodingKey, Header, Validation};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use sqlx::FromRow;
use url::Url;

use crate::{
    error::AppError,
    routes::auth::{self, fetch_roles, issue_token},
    state::AppState,
};

const GOOGLE_AUTH_ENDPOINT: &str = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_ENDPOINT: &str = "https://oauth2.googleapis.com/token";
const GOOGLE_JWKS_ENDPOINT: &str = "https://www.googleapis.com/oauth2/v3/certs";

struct GoogleConfig {
    client_id: String,
    client_secret: String,
    redirect_uri: String,
    public_url: String,
}

impl GoogleConfig {
    fn from_env() -> Option<Self> {
        let client_id = std::env::var("GOOGLE_OAUTH_CLIENT_ID").ok()?.trim().to_string();
        let client_secret = std::env::var("GOOGLE_OAUTH_CLIENT_SECRET").ok()?.trim().to_string();
        if client_id.is_empty() || client_secret.is_empty() { return None; }
        let public_url = auth::public_base_url();
        Some(Self {
            client_id,
            client_secret,
            redirect_uri: format!("{public_url}/core-api/auth/google/callback"),
            public_url,
        })
    }

    fn secure_cookie(&self) -> bool { self.public_url.starts_with("https://") }
}

#[derive(Serialize)]
pub struct GoogleStatus { pub enabled: bool, pub password_enabled: bool }

#[derive(Serialize, Deserialize)]
struct GoogleFlowClaims {
    state: String,
    nonce: String,
    verifier: String,
    exp: usize,
}

#[derive(Deserialize)]
pub struct GoogleCallbackQuery {
    code: Option<String>,
    state: Option<String>,
    error: Option<String>,
}

#[derive(Deserialize)]
struct GoogleTokenResponse { id_token: String }

#[derive(Deserialize)]
struct GoogleIdClaims {
    sub: String,
    email: String,
    email_verified: Option<bool>,
    name: Option<String>,
    picture: Option<String>,
    nonce: Option<String>,
}

#[derive(FromRow)]
struct LinkedUser { id: String, username: String, email: String, session_version: i32 }

pub async fn status() -> Json<GoogleStatus> {
    Json(GoogleStatus { enabled: GoogleConfig::from_env().is_some(), password_enabled: auth::password_auth_enabled() })
}

pub async fn start(State(state): State<AppState>) -> Result<Response, AppError> {
    let config = GoogleConfig::from_env().ok_or_else(|| AppError::Unavailable("Google sign-in is not configured".to_string()))?;
    let flow = GoogleFlowClaims {
        state: random_url_token(),
        nonce: random_url_token(),
        verifier: random_url_token(),
        exp: (chrono::Utc::now() + chrono::Duration::minutes(10)).timestamp() as usize,
    };
    let flow_cookie = encode(&Header::default(), &flow, &EncodingKey::from_secret(state.jwt_secret.as_bytes()))?;
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(flow.verifier.as_bytes()));
    let mut authorization_url = Url::parse(GOOGLE_AUTH_ENDPOINT)
        .map_err(|_| AppError::Internal("Google authorization endpoint is invalid".to_string()))?;
    authorization_url.query_pairs_mut()
        .append_pair("client_id", &config.client_id)
        .append_pair("redirect_uri", &config.redirect_uri)
        .append_pair("response_type", "code")
        .append_pair("scope", "openid email profile")
        .append_pair("state", &flow.state)
        .append_pair("nonce", &flow.nonce)
        .append_pair("code_challenge", &challenge)
        .append_pair("code_challenge_method", "S256")
        .append_pair("prompt", "select_account");

    let mut response = Redirect::to(authorization_url.as_str()).into_response();
    let secure = if config.secure_cookie() { "; Secure" } else { "" };
    append_cookie(&mut response, &format!(
        "pdos_google_flow={flow_cookie}; Path=/core-api/auth/google; HttpOnly; SameSite=Lax; Max-Age=600{secure}"
    ))?;
    Ok(response)
}

pub async fn callback(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<GoogleCallbackQuery>,
) -> Result<Response, AppError> {
    let config = GoogleConfig::from_env().ok_or_else(|| AppError::Unavailable("Google sign-in is not configured".to_string()))?;
    if query.error.is_some() { return Ok(Redirect::to("/?auth_error=google").into_response()); }
    let code = query.code.ok_or(AppError::Unauthorized)?;
    let returned_state = query.state.ok_or(AppError::Unauthorized)?;
    let flow_cookie = cookie_value(&headers, "pdos_google_flow").ok_or(AppError::Unauthorized)?;
    let mut flow_validation = Validation::new(Algorithm::HS256);
    flow_validation.set_required_spec_claims(&["exp"]);
    let flow = decode::<GoogleFlowClaims>(
        &flow_cookie,
        &DecodingKey::from_secret(state.jwt_secret.as_bytes()),
        &flow_validation,
    )?.claims;
    if flow.state != returned_state { return Err(AppError::Unauthorized); }

    let http = reqwest::Client::new();
    let token_response = http.post(GOOGLE_TOKEN_ENDPOINT)
        .form(&[
            ("code", code.as_str()),
            ("client_id", config.client_id.as_str()),
            ("client_secret", config.client_secret.as_str()),
            ("redirect_uri", config.redirect_uri.as_str()),
            ("grant_type", "authorization_code"),
            ("code_verifier", flow.verifier.as_str()),
        ])
        .send().await.map_err(|_| AppError::BadGateway("Google token exchange failed".to_string()))?
        .error_for_status().map_err(|_| AppError::BadGateway("Google token exchange failed".to_string()))?
        .json::<GoogleTokenResponse>().await.map_err(|_| AppError::BadGateway("Google token response was invalid".to_string()))?;

    let token_header = decode_header(&token_response.id_token)?;
    if token_header.alg != Algorithm::RS256 { return Err(AppError::Unauthorized); }
    let key_id = token_header.kid.ok_or(AppError::Unauthorized)?;
    let jwks = http.get(GOOGLE_JWKS_ENDPOINT).send().await
        .map_err(|_| AppError::BadGateway("Google signing keys are unavailable".to_string()))?
        .error_for_status().map_err(|_| AppError::BadGateway("Google signing keys are unavailable".to_string()))?
        .json::<jsonwebtoken::jwk::JwkSet>().await
        .map_err(|_| AppError::BadGateway("Google signing keys were invalid".to_string()))?;
    let jwk = jwks.find(&key_id).ok_or(AppError::Unauthorized)?;
    let decoding_key = DecodingKey::from_jwk(jwk)?;
    let mut validation = Validation::new(Algorithm::RS256);
    validation.set_issuer(&["https://accounts.google.com", "accounts.google.com"]);
    validation.set_audience(&[config.client_id.as_str()]);
    validation.set_required_spec_claims(&["exp", "iss", "aud", "sub"]);
    let claims = decode::<GoogleIdClaims>(&token_response.id_token, &decoding_key, &validation)?.claims;
    if claims.nonce.as_deref() != Some(flow.nonce.as_str()) || claims.email_verified != Some(true) {
        return Err(AppError::Unauthorized);
    }

    let (user,new_user) = find_or_create_google_user(&state, &claims).await?;
    let roles = fetch_roles(&state.pool, &user.id).await?;
    let session_token = issue_token(&state.jwt_secret, &user.id, &user.username, &roles, user.session_version)?;
    let mut response = Redirect::to(&format!("{}/?auth=google&welcome={new_user}", config.public_url)).into_response();
    auth::set_session_cookie(&mut response, &session_token)?;
    append_cookie(&mut response, &format!(
        "pdos_google_flow=; Path=/core-api/auth/google; HttpOnly; SameSite=Lax; Max-Age=0{}",
        if config.secure_cookie() { "; Secure" } else { "" }
    ))?;
    Ok(response)
}

async fn find_or_create_google_user(state: &AppState, claims: &GoogleIdClaims) -> Result<(LinkedUser,bool), AppError> {
    let mut tx = state.pool.begin().await?;
    sqlx::query("SELECT pg_advisory_xact_lock(hashtext($1))")
        .bind(&claims.sub).execute(&mut *tx).await?;

    if let Some(user) = sqlx::query_as::<_, LinkedUser>(
        "SELECT u.id, u.username, u.email, u.session_version FROM oauth_accounts a JOIN users u ON u.id = a.user_id WHERE a.provider = 'google' AND a.subject = $1",
    ).bind(&claims.sub).fetch_optional(&mut *tx).await? {
        if state.admin_emails.iter().any(|email| email == &claims.email.to_lowercase()) {
            sqlx::query("INSERT INTO user_roles (user_id, role) SELECT $1, 'admin' WHERE NOT EXISTS (SELECT 1 FROM user_roles WHERE user_id = $1 AND role = 'admin')")
                .bind(&user.id).execute(&mut *tx).await?;
        }
        tx.commit().await?;
        return Ok((user,false));
    }

    let matches = sqlx::query_scalar::<_, String>(
        "SELECT id FROM users WHERE lower(email) = lower($1) LIMIT 2",
    ).bind(&claims.email).fetch_all(&mut *tx).await?;
    if matches.len() > 1 { return Err(AppError::Conflict("multiple accounts use this email; contact support".to_string())); }

    let user_id = if let Some(id) = matches.first() {
        let linked_subject: Option<String> = sqlx::query_scalar(
            "SELECT subject FROM oauth_accounts WHERE user_id = $1 AND provider = 'google'",
        ).bind(id).fetch_optional(&mut *tx).await?;
        if linked_subject.is_some() { return Err(AppError::Conflict("this account is linked to another Google identity".to_string())); }
        sqlx::query(
            "UPDATE users SET password_hash = CASE WHEN COALESCE(verified, FALSE) THEN password_hash ELSE NULL END,
                session_version = session_version + 1, verified = TRUE,
                display_name = COALESCE(display_name, $2), avatar_url = COALESCE(avatar_url, $3) WHERE id = $1",
        ).bind(id).bind(&claims.name).bind(&claims.picture).execute(&mut *tx).await?;
        id.clone()
    } else {
        let id = uuid::Uuid::new_v4().to_string();
        let username = unique_username(&mut tx, &claims.email).await?;
        sqlx::query(
            "INSERT INTO users (id, username, email, password_hash, display_name, avatar_url, verified) VALUES ($1, $2, $3, NULL, $4, $5, TRUE)",
        ).bind(&id).bind(&username).bind(&claims.email).bind(&claims.name).bind(&claims.picture).execute(&mut *tx).await?;
        sqlx::query("INSERT INTO user_roles (user_id, role) VALUES ($1, 'user') ON CONFLICT DO NOTHING")
            .bind(&id).execute(&mut *tx).await?;
        sqlx::query(
            "INSERT INTO credit_ledger_entries (id, user_id, delta, balance_after, reason) VALUES ($1, $2, $3, $3, 'signup_bonus')",
        ).bind(uuid::Uuid::new_v4().to_string()).bind(&id).bind(50_i32).execute(&mut *tx).await?;
        id
    };

    if state.admin_emails.iter().any(|email| email == &claims.email.to_lowercase()) {
        sqlx::query("INSERT INTO user_roles (user_id, role) VALUES ($1, 'admin') ON CONFLICT DO NOTHING")
            .bind(&user_id).execute(&mut *tx).await?;
    }

    sqlx::query(
        "INSERT INTO oauth_accounts (provider, subject, user_id, provider_email) VALUES ('google', $1, $2, $3)",
    ).bind(&claims.sub).bind(&user_id).bind(&claims.email).execute(&mut *tx).await?;
    let user = sqlx::query_as::<_, LinkedUser>("SELECT id, username, email, session_version FROM users WHERE id = $1")
        .bind(&user_id).fetch_one(&mut *tx).await?;
    tx.commit().await?;
    Ok((user,matches.is_empty()))
}

async fn unique_username(tx: &mut sqlx::Transaction<'_, sqlx::Postgres>, email: &str) -> Result<String, AppError> {
    let local = email.split('@').next().unwrap_or("google");
    let base: String = local.chars().filter(|ch| ch.is_ascii_alphanumeric() || *ch == '_').take(18).collect::<String>().to_lowercase();
    let base = if base.len() >= 3 { base } else { "googleuser".to_string() };
    for attempt in 0..20 {
        let username = if attempt == 0 { base.clone() } else { format!("{}{}", base, &uuid::Uuid::new_v4().simple().to_string()[..6]) };
        let exists: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM users WHERE username = $1)")
            .bind(&username).fetch_one(&mut **tx).await?;
        if !exists { return Ok(username); }
    }
    Err(AppError::Conflict("could not create a unique username".to_string()))
}

fn random_url_token() -> String {
    let mut bytes = [0_u8; 32];
    bytes[..16].copy_from_slice(uuid::Uuid::new_v4().as_bytes());
    bytes[16..].copy_from_slice(uuid::Uuid::new_v4().as_bytes());
    URL_SAFE_NO_PAD.encode(bytes)
}

fn cookie_value(headers: &HeaderMap, name: &str) -> Option<String> {
    headers.get(header::COOKIE)?.to_str().ok()?.split(';').find_map(|cookie| {
        let (key, value) = cookie.trim().split_once('=')?;
        (key == name).then(|| value.to_string())
    })
}

fn append_cookie(response: &mut Response, value: &str) -> Result<(), AppError> {
    let value = HeaderValue::from_str(value).map_err(|_| AppError::Internal("could not set OAuth cookie".to_string()))?;
    response.headers_mut().append(header::SET_COOKIE, value);
    Ok(())
}