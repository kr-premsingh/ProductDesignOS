use axum::{
    extract::{Path, Query, State},
    Json,
};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;

use crate::{
    error::AppError,
    models::Design,
    routes::auth::CurrentUser,
    state::AppState,
};

#[derive(Serialize)]
pub struct OkResponse {
    ok: bool,
    active: bool,
}

#[derive(Serialize, FromRow)]
pub struct SuggestedUser {
    pub id: String,
    pub username: String,
    pub display_name: Option<String>,
    pub avatar_url: Option<String>,
    pub bio: Option<String>,
    pub verified: bool,
    pub follower_count: i64,
    pub design_count: i64,
}

#[derive(Deserialize)]
pub struct ListPeopleQuery {
    pub limit: Option<i64>,
}

pub async fn recommended_users(
    State(state): State<AppState>,
    current_user: CurrentUser,
    Query(query): Query<ListPeopleQuery>,
) -> Result<Json<Vec<SuggestedUser>>, AppError> {
    let limit = query.limit.unwrap_or(6).clamp(1, 24);
    let users = sqlx::query_as::<_, SuggestedUser>(
        "SELECT u.id, u.username, u.display_name, u.avatar_url, u.bio, COALESCE(u.verified, FALSE) AS verified,
                count(DISTINCT f.follower_id)::BIGINT AS follower_count,
                count(DISTINCT d.id)::BIGINT AS design_count
         FROM users u
         LEFT JOIN follows f ON f.followed_id = u.id
         LEFT JOIN designs d ON d.owner_id = u.id AND d.visibility = 'public'
         WHERE u.id <> $1
                     AND NOT EXISTS (SELECT 1 FROM recommendation_exclusions excluded WHERE excluded.user_id = u.id AND excluded.excluded)
           AND NOT EXISTS (
             SELECT 1 FROM follows mine WHERE mine.follower_id = $1 AND mine.followed_id = u.id
           )
         GROUP BY u.id
         ORDER BY design_count DESC, follower_count DESC, u.created_at DESC
         LIMIT $2",
    )
    .bind(&current_user.id)
    .bind(limit)
    .fetch_all(&state.pool)
    .await?;
    Ok(Json(users))
}

pub async fn following_feed(
    State(state): State<AppState>,
    current_user: CurrentUser,
    Query(query): Query<ListPeopleQuery>,
) -> Result<Json<Vec<Design>>, AppError> {
    let limit = query.limit.unwrap_or(100).clamp(1, 100);
    let designs = sqlx::query_as::<_, Design>(
        "SELECT d.id, d.owner_id, d.category_id, d.source_type, d.title, d.asset_url, d.prompt, d.visibility, d.tags, d.created_at
         FROM designs d
         JOIN follows f ON f.followed_id = d.owner_id AND f.follower_id = $1
         WHERE d.visibility IN ('public', 'followers')
         ORDER BY d.created_at DESC
         LIMIT $2",
    )
    .bind(&current_user.id)
    .bind(limit)
    .fetch_all(&state.pool)
    .await?;
    Ok(Json(designs))
}

pub async fn notify_followers_about_design(
    state: &AppState,
    owner_id: &str,
    design_id: &str,
) -> Result<(), AppError> {
    sqlx::query(
        "INSERT INTO notifications (recipient_id, actor_id, kind, target_id)
         SELECT follower_id, $1, 'new_design', $2 FROM follows WHERE followed_id = $1",
    )
    .bind(owner_id)
    .bind(design_id)
    .execute(&state.pool)
    .await?;
    Ok(())
}

/// Toggle a like on a design. Idempotent per (user, design, type).
pub async fn toggle_like(
    State(state): State<AppState>,
    current_user: CurrentUser,
    Path(design_id): Path<String>,
) -> Result<Json<OkResponse>, AppError> {
    toggle_interaction(&state, &current_user.id, &design_id, "like").await
}

/// Toggle a save on a design. Idempotent per (user, design, type).
pub async fn toggle_save(
    State(state): State<AppState>,
    current_user: CurrentUser,
    Path(design_id): Path<String>,
) -> Result<Json<OkResponse>, AppError> {
    toggle_interaction(&state, &current_user.id, &design_id, "save").await
}

async fn toggle_interaction(
    state: &AppState,
    user_id: &str,
    design_id: &str,
    kind: &str,
) -> Result<Json<OkResponse>, AppError> {
    crate::routes::catalog::visible_design(state, design_id, Some(user_id)).await?;
    let existing: Option<i32> = sqlx::query_scalar(
        "SELECT id FROM design_interactions WHERE user_id = $1 AND design_id = $2 AND type = $3",
    )
    .bind(user_id)
    .bind(design_id)
    .bind(kind)
    .fetch_optional(&state.pool)
    .await?;

    let active = existing.is_none();
    if let Some(id) = existing {
        sqlx::query("DELETE FROM design_interactions WHERE id = $1")
            .bind(id)
            .execute(&state.pool)
            .await?;
    } else {
        sqlx::query("INSERT INTO design_interactions (user_id, design_id, type) VALUES ($1, $2, $3)")
            .bind(user_id)
            .bind(design_id)
            .bind(kind)
            .execute(&state.pool)
            .await?;

        // Saves land on the caller's default board so the portfolio (docs/03) has content.
        if kind == "save" {
            let board_id: String = sqlx::query_scalar(
                "INSERT INTO boards (id, owner_id, name, visibility)
                 VALUES ($1, $2, 'Saved', 'private')
                 ON CONFLICT DO NOTHING
                 RETURNING id",
            )
            .bind(format!("board_saved_{user_id}"))
            .bind(user_id)
            .fetch_optional(&state.pool)
            .await?
            .unwrap_or_else(|| format!("board_saved_{user_id}"));

            sqlx::query(
                "INSERT INTO board_items (board_id, design_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
            )
            .bind(&board_id)
            .bind(design_id)
            .execute(&state.pool)
            .await?;
        }
    }

    Ok(Json(OkResponse { ok: true, active }))
}

/// List the designs the caller has saved, newest first.
pub async fn list_my_saved(
    State(state): State<AppState>,
    current_user: CurrentUser,
) -> Result<Json<Vec<Design>>, AppError> {
        let visibility = crate::routes::catalog::DESIGN_VISIBILITY_SQL;
        let query = format!("SELECT d.id, d.owner_id, d.category_id, d.source_type, d.title, d.asset_url, d.prompt, d.visibility, d.tags, d.created_at
         FROM design_interactions di
         JOIN designs d ON d.id = di.design_id
            WHERE di.user_id = $1 AND di.type = 'save' AND ({visibility})
            ORDER BY di.id DESC");
        let designs = sqlx::query_as::<_, Design>(&query)
        .bind(&current_user.id)
    .bind(&current_user.id)
    .fetch_all(&state.pool)
    .await?;

    Ok(Json(designs))
}

#[derive(serde::Serialize, sqlx::FromRow)]
pub struct InteractionStatus {
    pub liked: bool,
    pub saved: bool,
    pub owned: bool,
}

pub async fn get_interactions(State(state): State<AppState>, user: CurrentUser, Path(id): Path<String>) -> Result<Json<InteractionStatus>, AppError> {
    crate::routes::catalog::visible_design(&state, &id, Some(&user.id)).await?;
    let status = sqlx::query_as::<_, InteractionStatus>(
        "SELECT EXISTS(SELECT 1 FROM design_interactions WHERE design_id=$1 AND user_id=$2 AND type='like') AS liked,
            EXISTS(SELECT 1 FROM design_interactions WHERE design_id=$1 AND user_id=$2 AND type='save') AS saved,
            (EXISTS(SELECT 1 FROM designs WHERE id=$1 AND owner_id=$2)
                OR EXISTS(SELECT 1 FROM purchases WHERE design_id=$1 AND buyer_id=$2)) AS owned",
    ).bind(&id).bind(&user.id).fetch_one(&state.pool).await?;
    Ok(Json(status))
}

/// Toggle following another user.
pub async fn toggle_follow(
    State(state): State<AppState>,
    current_user: CurrentUser,
    Path(username): Path<String>,
) -> Result<Json<OkResponse>, AppError> {
    let followed_id: Option<String> =
        sqlx::query_scalar("SELECT id FROM users WHERE username = $1")
            .bind(&username)
            .fetch_optional(&state.pool)
            .await?;
    let followed_id = followed_id.ok_or(AppError::NotFound)?;

    if followed_id == current_user.id {
        return Err(AppError::BadRequest("cannot follow yourself".to_string()));
    }

    let existing: Option<(String, String)> = sqlx::query_as(
        "SELECT follower_id, followed_id FROM follows WHERE follower_id = $1 AND followed_id = $2",
    )
    .bind(&current_user.id)
    .bind(&followed_id)
    .fetch_optional(&state.pool)
    .await?;

    let active = existing.is_none();
    if existing.is_some() {
        sqlx::query("DELETE FROM follows WHERE follower_id = $1 AND followed_id = $2")
            .bind(&current_user.id)
            .bind(&followed_id)
            .execute(&state.pool)
            .await?;
    } else {
        sqlx::query("INSERT INTO follows (follower_id, followed_id) VALUES ($1, $2)")
            .bind(&current_user.id)
            .bind(&followed_id)
            .execute(&state.pool)
            .await?;
        sqlx::query(
            "INSERT INTO notifications (recipient_id, actor_id, kind, target_id)
             VALUES ($1, $2, 'new_follower', $2)",
        )
        .bind(&followed_id)
        .bind(&current_user.id)
        .execute(&state.pool)
        .await?;
    }

    Ok(Json(OkResponse { ok: true, active }))
}

pub async fn get_follow_status(
    State(state): State<AppState>,
    current_user: CurrentUser,
    Path(username): Path<String>,
) -> Result<Json<OkResponse>, AppError> {
    let active: bool = sqlx::query_scalar(
        "SELECT EXISTS(
           SELECT 1 FROM follows f JOIN users u ON u.id = f.followed_id
           WHERE f.follower_id = $1 AND u.username = $2
         )",
    )
    .bind(&current_user.id)
    .bind(username)
    .fetch_one(&state.pool)
    .await?;
    Ok(Json(OkResponse { ok: true, active }))
}

pub async fn unfollow_user(
    State(state): State<AppState>,
    current_user: CurrentUser,
    Path(username): Path<String>,
) -> Result<Json<OkResponse>, AppError> {
    let followed_id: Option<String> = sqlx::query_scalar("SELECT id FROM users WHERE username = $1")
        .bind(&username)
        .fetch_optional(&state.pool)
        .await?;
    let followed_id = followed_id.ok_or(AppError::NotFound)?;
    if followed_id == current_user.id {
        return Err(AppError::BadRequest("cannot unfollow yourself".to_string()));
    }
    sqlx::query("DELETE FROM follows WHERE follower_id = $1 AND followed_id = $2")
        .bind(&current_user.id)
        .bind(&followed_id)
        .execute(&state.pool)
        .await?;
    Ok(Json(OkResponse { ok: true, active: false }))
}

/// Publish a design the caller owns (make it visible on the public feed),
/// or set it back to private with visibility='private'.
pub async fn set_design_visibility(
    State(state): State<AppState>,
    current_user: CurrentUser,
    Path(design_id): Path<String>,
    Json(payload): Json<VisibilityPayload>,
) -> Result<Json<super::moderation::PublicationResponse>, AppError> {
    if payload.visibility != "public" && payload.visibility != "private" && payload.visibility != "followers" {
        return Err(AppError::BadRequest("visibility must be public | followers | private".to_string()));
    }

    let existing: (String,String) = sqlx::query_as(
        "SELECT visibility,asset_url FROM designs WHERE id = $1 AND owner_id = $2",
    )
    .bind(&design_id)
    .bind(&current_user.id)
    .fetch_optional(&state.pool)
    .await?.ok_or(AppError::NotFound)?;
    let previous_visibility=existing.0;
    let assessment=if payload.visibility=="private" {None} else {Some(super::moderation::assess(&state,&design_id,&existing.1).await?)};
    let effective_visibility=if assessment.as_ref().is_some_and(|result|result.status!="approved") {"private"} else {payload.visibility.as_str()};
    let mut tx=state.pool.begin().await?;
    sqlx::query_scalar::<_,String>("SELECT id FROM designs WHERE id=$1 AND owner_id=$2 FOR UPDATE")
        .bind(&design_id).bind(&current_user.id).fetch_optional(&mut *tx).await?.ok_or(AppError::NotFound)?;
    if let Some(result)=&assessment {super::moderation::record(&mut tx,&design_id,&payload.visibility,result).await?;}
    else {sqlx::query("UPDATE design_moderation SET status='cancelled',updated_at=now() WHERE design_id=$1 AND status IN ('pending','approved','cancelled')").bind(&design_id).execute(&mut *tx).await?;}

    let design = sqlx::query_as::<_, Design>(
        "UPDATE designs SET visibility = $3
         WHERE id = $1 AND owner_id = $2
         RETURNING id, owner_id, category_id, source_type, title, asset_url, prompt, visibility, tags, created_at",
    )
    .bind(&design_id)
    .bind(&current_user.id)
    .bind(effective_visibility)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(AppError::NotFound)?;
    if effective_visibility!="private" {super::notifications::notify_owner(&mut tx,&current_user.id,"design_published",&design_id).await?;}
    tx.commit().await?;
    if let Some(result)=&assessment {if result.status=="rejected" {return Err(AppError::BadRequest(result.reason.clone()));}}

    if previous_visibility == "private" && effective_visibility != "private" {
        notify_followers_about_design(&state, &current_user.id, &design.id).await?;
    }

    // Publishing also boards the design on the owner's public 'Portfolio' board (docs/03).
    if effective_visibility == "public" {
        let board_id: String = sqlx::query_scalar(
            "INSERT INTO boards (id, owner_id, name, visibility)
             VALUES ($1, $2, 'Portfolio', 'public')
             ON CONFLICT DO NOTHING
             RETURNING id",
        )
        .bind(format!("board_portfolio_{}", current_user.id))
        .bind(&current_user.id)
        .fetch_optional(&state.pool)
        .await?
        .unwrap_or_else(|| format!("board_portfolio_{}", current_user.id));

        sqlx::query(
            "INSERT INTO board_items (board_id, design_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
        )
        .bind(&board_id)
        .bind(&design_id)
        .execute(&state.pool)
        .await?;
    }

    Ok(Json(super::moderation::PublicationResponse {design,publication_status:assessment.map(|result|result.status).unwrap_or_else(||"private".to_string())}))
}

#[derive(serde::Deserialize)]
pub struct VisibilityPayload {
    pub visibility: String,
}
