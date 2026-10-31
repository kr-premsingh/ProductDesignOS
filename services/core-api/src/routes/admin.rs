use axum::{extract::{Path, Query, State}, Json};
use axum::{http::{header, HeaderValue}, response::{IntoResponse, Response}};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;

use crate::{error::AppError, routes::auth::CurrentUser, state::AppState};

#[derive(Serialize, FromRow)]
pub struct ProviderReview {
    pub id: String,
    pub username: String,
    pub email: String,
    pub provider_status: Option<String>,
    pub provider_categories: Vec<String>,
    pub provider_capabilities: Vec<String>,
    pub provider_portfolio: Vec<String>,
}

pub async fn list_pending_providers(
    State(state): State<AppState>,
    current_user: CurrentUser,
) -> Result<Json<Vec<ProviderReview>>, AppError> {
    require_admin(&current_user)?;
    let providers = sqlx::query_as::<_, ProviderReview>(
        "SELECT id, username, email, provider_status, provider_categories, provider_capabilities, provider_portfolio
         FROM users WHERE provider_status = 'pending' ORDER BY created_at ASC",
    )
    .fetch_all(&state.pool)
    .await?;
    Ok(Json(providers))
}

pub async fn approve_provider(
    State(state): State<AppState>,
    current_user: CurrentUser,
    Path(user_id): Path<String>,
) -> Result<Json<ProviderReview>, AppError> {
    require_admin(&current_user)?;
    let provider = sqlx::query_as::<_, ProviderReview>(
        "UPDATE users SET provider_status = 'approved' WHERE id = $1 AND provider_status = 'pending'
         RETURNING id, username, email, provider_status, provider_categories, provider_capabilities, provider_portfolio",
    )
    .bind(&user_id)
    .fetch_optional(&state.pool)
    .await?
    .ok_or(AppError::NotFound)?;
    Ok(Json(provider))
}

fn require_admin(user: &CurrentUser) -> Result<(), AppError> {
    if user.roles.iter().any(|role| role == "admin") { Ok(()) } else { Err(AppError::Unauthorized) }
}

#[derive(Deserialize)]
pub struct RecommendationControlQuery {
    pub q: Option<String>,
    pub limit: Option<i64>,
    pub offset: Option<i64>,
}

#[derive(Serialize, FromRow)]
pub struct RecommendationControl {
    pub id: String,
    pub username: String,
    pub display_name: Option<String>,
    pub avatar_url: Option<String>,
    pub verified: bool,
    pub excluded: bool,
    pub reason: Option<String>,
    pub updated_at: Option<chrono::DateTime<chrono::Utc>>,
}

#[derive(Serialize)]
pub struct RecommendationControlList {
    pub users: Vec<RecommendationControl>,
    pub total: i64,
    pub excluded_count: i64,
}

#[derive(Deserialize)]
pub struct UpdateRecommendationControl {
    pub excluded: bool,
    pub reason: String,
}

pub async fn list_recommendation_controls(
    State(state): State<AppState>, user: CurrentUser, Query(query): Query<RecommendationControlQuery>,
) -> Result<Response, AppError> {
    require_admin(&user)?;
    let search = query.q.unwrap_or_default();
    if search.len() > 100 { return Err(AppError::BadRequest("search must be at most 100 bytes".to_string())); }
    let search = format!("%{}%", search.trim());
    let users = sqlx::query_as::<_, RecommendationControl>(
        "SELECT u.id, u.username, u.display_name, u.avatar_url, COALESCE(u.verified,FALSE) AS verified,
            COALESCE(e.excluded,FALSE) AS excluded, e.reason, e.updated_at
         FROM users u LEFT JOIN recommendation_exclusions e ON e.user_id=u.id
         WHERE u.username ILIKE $1 OR COALESCE(u.display_name,'') ILIKE $1
         ORDER BY COALESCE(e.excluded,FALSE) DESC, u.created_at DESC, u.id
         LIMIT $2 OFFSET $3",
    ).bind(&search).bind(query.limit.unwrap_or(25).clamp(1,100)).bind(query.offset.unwrap_or(0).max(0))
        .fetch_all(&state.pool).await?;
    let total: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM users WHERE username ILIKE $1 OR COALESCE(display_name,'') ILIKE $1")
        .bind(&search).fetch_one(&state.pool).await?;
    let excluded_count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM recommendation_exclusions WHERE excluded")
        .fetch_one(&state.pool).await?;
    Ok(private_json(RecommendationControlList { users, total, excluded_count }))
}

pub async fn update_recommendation_control(
    State(state): State<AppState>, user: CurrentUser, Path(id): Path<String>, Json(payload): Json<UpdateRecommendationControl>,
) -> Result<Response, AppError> {
    require_admin(&user)?;
    if !matches!(payload.reason.as_str(), "test_account" | "admin_decision") {
        return Err(AppError::BadRequest("invalid exclusion reason".to_string()));
    }
    let mut tx = state.pool.begin().await?;
    sqlx::query_scalar::<_, String>("SELECT id FROM users WHERE id=$1 FOR KEY SHARE")
        .bind(&id).fetch_optional(&mut *tx).await?.ok_or(AppError::NotFound)?;
    sqlx::query(
        "INSERT INTO recommendation_exclusions(user_id, excluded, reason, updated_by)
         VALUES ($1,$2,$3,$4) ON CONFLICT(user_id) DO UPDATE SET
           excluded=EXCLUDED.excluded, reason=EXCLUDED.reason, updated_by=EXCLUDED.updated_by, updated_at=now()",
    ).bind(&id).bind(payload.excluded).bind(&payload.reason).bind(&user.id).execute(&mut *tx).await?;
    let result = sqlx::query_as::<_, RecommendationControl>(
        "SELECT u.id,u.username,u.display_name,u.avatar_url,COALESCE(u.verified,FALSE) AS verified,
                e.excluded,e.reason,e.updated_at FROM users u JOIN recommendation_exclusions e ON e.user_id=u.id WHERE u.id=$1",
    ).bind(&id).fetch_one(&mut *tx).await?;
    tx.commit().await?;
    Ok(private_json(result))
}

fn private_json<T: Serialize>(value: T) -> Response {
    let mut response = Json(value).into_response();
    response.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("private, no-store"));
    response
}

#[derive(Serialize,FromRow)]
pub struct PendingImage {
    pub id: String,
    pub title: Option<String>,
    pub asset_url: String,
    pub owner_username: String,
    pub requested_visibility: String,
    pub nsfw_score: Option<f64>,
    pub reason: String,
    pub created_at: chrono::DateTime<chrono::Utc>,
}
#[derive(Serialize)]
pub struct ImageReviewList { pub designs: Vec<PendingImage>, pub total: i64 }
#[derive(Deserialize)]
pub struct ImageReviewDecision { pub decision: String }

pub async fn list_image_reviews(State(state): State<AppState>,user:CurrentUser,Query(query):Query<RecommendationControlQuery>) -> Result<Response,AppError> {
    require_admin(&user)?;
    let search=query.q.unwrap_or_default();
    if search.len()>100 {return Err(AppError::BadRequest("search is too long".to_string()));}
    let search=format!("%{}%",search.trim());
    let designs=sqlx::query_as::<_,PendingImage>(
        "SELECT d.id,d.title,d.asset_url,u.username AS owner_username,m.requested_visibility,m.nsfw_score,m.reason,m.created_at
         FROM design_moderation m JOIN designs d ON d.id=m.design_id JOIN users u ON u.id=d.owner_id
         WHERE m.status='pending' AND (COALESCE(d.title,'') ILIKE $1 OR u.username ILIKE $1)
         ORDER BY m.created_at,d.id LIMIT $2 OFFSET $3",
    ).bind(&search).bind(query.limit.unwrap_or(25).clamp(1,100)).bind(query.offset.unwrap_or(0).max(0)).fetch_all(&state.pool).await?;
    let total:i64=sqlx::query_scalar("SELECT COUNT(*) FROM design_moderation m JOIN designs d ON d.id=m.design_id JOIN users u ON u.id=d.owner_id WHERE m.status='pending' AND (COALESCE(d.title,'') ILIKE $1 OR u.username ILIKE $1)")
        .bind(&search).fetch_one(&state.pool).await?;
    Ok(private_json(ImageReviewList {designs,total}))
}

pub async fn review_image(State(state):State<AppState>,user:CurrentUser,Path(id):Path<String>,Json(payload):Json<ImageReviewDecision>) -> Result<Response,AppError> {
    require_admin(&user)?;
    if !matches!(payload.decision.as_str(),"approve"|"reject") {return Err(AppError::BadRequest("invalid review decision".to_string()));}
    let mut tx=state.pool.begin().await?;
    let (asset,owner)=sqlx::query_as::<_,(String,Option<String>)>("SELECT asset_url,owner_id FROM designs WHERE id=$1 FOR UPDATE")
        .bind(&id).fetch_optional(&mut *tx).await?.ok_or(AppError::NotFound)?;
    let (visibility,hash,score)=sqlx::query_as::<_,(String,String,Option<f64>)>("SELECT requested_visibility,asset_sha256,nsfw_score FROM design_moderation WHERE design_id=$1 AND status='pending' FOR UPDATE")
        .bind(&id).fetch_optional(&mut *tx).await?.ok_or_else(||AppError::Conflict("Submission is no longer pending.".to_string()))?;
    let bytes=super::moderation::immutable_bytes(&state,&id,&asset).await?;
    use sha2::{Digest,Sha256};
    if format!("{:x}",Sha256::digest(bytes))!=hash {return Err(AppError::Conflict("Image changed after screening; submit it again.".to_string()));}
    if payload.decision=="approve" && score.is_some_and(|score|score>=0.85) {return Err(AppError::BadRequest("Blocked content cannot be approved.".to_string()));}
    let status=if payload.decision=="approve" {"approved"} else {"rejected"};
    let next_visibility=if status=="approved" {visibility.as_str()} else {"private"};
    sqlx::query("UPDATE design_moderation SET status=$2,reason=$3,reviewed_by=$4,reviewed_at=now(),updated_at=now() WHERE design_id=$1")
        .bind(&id).bind(status).bind(if status=="approved" {"Approved after admin review."}else{"Rejected after admin review."}).bind(&user.id).execute(&mut *tx).await?;
    let design=sqlx::query_as::<_,crate::models::Design>("UPDATE designs SET visibility=$2 WHERE id=$1 RETURNING id,owner_id,category_id,source_type,title,asset_url,prompt,visibility,tags,created_at")
        .bind(&id).bind(next_visibility).fetch_one(&mut *tx).await?;
    if status=="approved" {if let Some(owner)=&owner {super::notifications::notify_owner(&mut tx,owner,"design_published",&id).await?;}}
    tx.commit().await?;
    if status=="approved" {if let Some(owner)=owner {super::social::notify_followers_about_design(&state,&owner,&id).await?;}}
    Ok(private_json(super::moderation::PublicationResponse {design,publication_status:status.to_string()}))
}
