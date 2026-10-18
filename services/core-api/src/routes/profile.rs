use axum::{extract::{Path, State}, Json};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;

use crate::{error::AppError, routes::auth::CurrentUser, state::AppState};

#[derive(Serialize, FromRow)]
pub struct PortfolioDesign {
    pub id: String,
    pub title: Option<String>,
    pub asset_url: String,
    pub source_type: String,
    pub tags: Vec<String>,
}

#[derive(Serialize, FromRow)]
pub struct PortfolioOffering {
    pub id: String,
    pub title: String,
    pub description: Option<String>,
    pub fulfillment_type: String,
    pub pricing_type: String,
    pub lead_time_days: Option<i32>,
}

#[derive(Serialize, FromRow)]
pub struct PortfolioProfile {
    pub id: String,
    pub username: String,
    pub display_name: Option<String>,
    pub bio: Option<String>,
    pub avatar_url: Option<String>,
    pub verified: bool,
    pub provider_status: Option<String>,
    pub provider_categories: Vec<String>,
    pub provider_capabilities: Vec<String>,
    pub provider_portfolio: Vec<String>,
}

#[derive(Serialize)]
pub struct ProfileResponse {
    pub profile: PortfolioProfile,
    pub designs: Vec<PortfolioDesign>,
    pub offerings: Vec<PortfolioOffering>,
    pub follower_count: i64,
    pub following_count: i64,
}

#[derive(Deserialize)]
pub struct UpdateProfilePayload {
    pub username: Option<String>,
    pub display_name: Option<String>,
    pub bio: Option<String>,
    pub avatar_url: Option<String>,
}

#[derive(Serialize, FromRow)]
pub struct ConnectionProfile {
    pub id: String,
    pub username: String,
    pub display_name: Option<String>,
    pub avatar_url: Option<String>,
    pub created_at: chrono::DateTime<chrono::Utc>,
}

pub async fn get_profile(
    State(state): State<AppState>,
    Path(username): Path<String>,
) -> Result<Json<ProfileResponse>, AppError> {
    let profile = sqlx::query_as::<_, PortfolioProfile>(
        "SELECT id, username, display_name, bio, avatar_url, COALESCE(verified, FALSE) AS verified, provider_status,
                provider_categories, provider_capabilities, provider_portfolio
         FROM users WHERE username = $1",
    )
    .bind(&username)
    .fetch_optional(&state.pool)
    .await?
    .ok_or(AppError::NotFound)?;

    let designs = sqlx::query_as::<_, PortfolioDesign>(
        "SELECT id, title, asset_url, source_type, tags
         FROM designs WHERE owner_id = $1 AND visibility = 'public' ORDER BY created_at DESC",
    )
    .bind(&profile.id)
    .fetch_all(&state.pool)
    .await?;

    let offerings = sqlx::query_as::<_, PortfolioOffering>(
        "SELECT id, title, description, fulfillment_type, pricing_type, lead_time_days
         FROM offerings WHERE owner_id = $1 AND status = 'active' ORDER BY created_at DESC",
    )
    .bind(&profile.id)
    .fetch_all(&state.pool)
    .await?;

    let follower_count = sqlx::query_scalar::<_, i64>("SELECT count(*) FROM follows WHERE followed_id = $1")
        .bind(&profile.id).fetch_one(&state.pool).await?;
    let following_count = sqlx::query_scalar::<_, i64>("SELECT count(*) FROM follows WHERE follower_id = $1")
        .bind(&profile.id).fetch_one(&state.pool).await?;

    Ok(Json(ProfileResponse { profile, designs, offerings, follower_count, following_count }))
}

pub async fn update_my_profile(
    State(state): State<AppState>,
    current_user: CurrentUser,
    Json(payload): Json<UpdateProfilePayload>,
) -> Result<Json<PortfolioProfile>, AppError> {
    let username = payload.username.map(|value| value.trim().to_ascii_lowercase());
    if let Some(username) = &username {
        if !(3..=30).contains(&username.len()) || !username.chars().all(|ch| ch.is_ascii_alphanumeric() || ch == '_') {
            return Err(AppError::BadRequest("username must be 3-30 characters using letters, numbers, or underscores".to_string()));
        }
        let taken: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM users WHERE lower(username) = $1 AND id <> $2)")
            .bind(username)
            .bind(&current_user.id)
            .fetch_one(&state.pool)
            .await?;
        if taken {
            return Err(AppError::Conflict("that username is already taken".to_string()));
        }
    }
    let display_name = payload.display_name.map(|value| value.trim().to_string()).filter(|value| !value.is_empty());
    let bio = payload.bio.map(|value| value.trim().to_string()).filter(|value| !value.is_empty());
    let avatar_url = payload.avatar_url.map(|value| value.trim().to_string()).filter(|value| !value.is_empty());
    let profile_result = sqlx::query_as::<_, PortfolioProfile>(
        "UPDATE users SET username = COALESCE($2, username), display_name = COALESCE($3, display_name), bio = COALESCE($4, bio), avatar_url = COALESCE($5, avatar_url)
         WHERE id = $1
         RETURNING id, username, display_name, bio, avatar_url, COALESCE(verified, FALSE) AS verified, provider_status, provider_categories, provider_capabilities, provider_portfolio",
    )
    .bind(&current_user.id)
    .bind(username)
    .bind(display_name)
    .bind(bio)
    .bind(avatar_url)
    .fetch_optional(&state.pool)
    .await;
    let profile = match profile_result {
        Ok(Some(profile)) => profile,
        Ok(None) => return Err(AppError::NotFound),
        Err(sqlx::Error::Database(error)) if error.is_unique_violation() => {
            return Err(AppError::Conflict("that username is already taken".to_string()));
        }
        Err(error) => return Err(error.into()),
    };
    Ok(Json(profile))
}

pub async fn list_my_followers(
    State(state): State<AppState>,
    current_user: CurrentUser,
) -> Result<Json<Vec<ConnectionProfile>>, AppError> {
    let users = sqlx::query_as::<_, ConnectionProfile>(
        "SELECT u.id, u.username, u.display_name, u.avatar_url, f.created_at
         FROM follows f JOIN users u ON u.id = f.follower_id
         WHERE f.followed_id = $1 ORDER BY f.created_at DESC",
    )
    .bind(&current_user.id)
    .fetch_all(&state.pool)
    .await?;
    Ok(Json(users))
}

pub async fn list_my_following(
    State(state): State<AppState>,
    current_user: CurrentUser,
) -> Result<Json<Vec<ConnectionProfile>>, AppError> {
    let users = sqlx::query_as::<_, ConnectionProfile>(
        "SELECT u.id, u.username, u.display_name, u.avatar_url, f.created_at
         FROM follows f JOIN users u ON u.id = f.followed_id
         WHERE f.follower_id = $1 ORDER BY f.created_at DESC",
    )
    .bind(&current_user.id)
    .fetch_all(&state.pool)
    .await?;
    Ok(Json(users))
}
