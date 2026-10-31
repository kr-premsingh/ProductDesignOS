use axum::{extract::{Path, State}, Json};
use chrono::{DateTime, Utc};
use serde::Serialize;
use sqlx::FromRow;

use crate::{error::AppError, routes::auth::CurrentUser, state::AppState};

#[derive(Serialize, FromRow)]
pub struct NotificationItem {
    pub id: i64,
    pub kind: String,
    pub actor_username: String,
    pub actor_display_name: Option<String>,
    pub actor_avatar_url: Option<String>,
    pub actor_verified: bool,
    pub target_id: String,
    pub created_at: DateTime<Utc>,
    pub read_at: Option<DateTime<Utc>>,
}

#[derive(Serialize)]
pub struct NotificationsResponse {
    pub notifications: Vec<NotificationItem>,
    pub unread_count: i64,
}

#[derive(Serialize)]
pub struct NotificationUpdateResponse {
    pub ok: bool,
}

pub async fn list_notifications(
    State(state): State<AppState>,
    current_user: CurrentUser,
) -> Result<Json<NotificationsResponse>, AppError> {
    let unread_count = sqlx::query_scalar::<_, i64>(
        "SELECT count(*) FROM notifications WHERE recipient_id = $1 AND read_at IS NULL",
    )
    .bind(&current_user.id)
    .fetch_one(&state.pool)
    .await?;

    let notifications = sqlx::query_as::<_, NotificationItem>(
        "SELECT n.id, n.kind, actor.username AS actor_username, actor.display_name AS actor_display_name,
            actor.avatar_url AS actor_avatar_url, COALESCE(actor.verified, FALSE) AS actor_verified,
            n.target_id, n.created_at, n.read_at
         FROM notifications n
         JOIN users actor ON actor.id = n.actor_id
         WHERE n.recipient_id = $1
         ORDER BY n.created_at DESC
         LIMIT 30",
    )
    .bind(&current_user.id)
    .fetch_all(&state.pool)
    .await?;

    Ok(Json(NotificationsResponse { notifications, unread_count }))
}

pub async fn mark_read(
    State(state): State<AppState>,
    current_user: CurrentUser,
    Path(id): Path<i64>,
) -> Result<Json<NotificationUpdateResponse>, AppError> {
    sqlx::query("UPDATE notifications SET read_at = now() WHERE id = $1 AND recipient_id = $2")
        .bind(id)
        .bind(&current_user.id)
        .execute(&state.pool)
        .await?;
    Ok(Json(NotificationUpdateResponse { ok: true }))
}

pub async fn mark_all_read(
    State(state): State<AppState>,
    current_user: CurrentUser,
) -> Result<Json<NotificationUpdateResponse>, AppError> {
    sqlx::query("UPDATE notifications SET read_at = now() WHERE recipient_id = $1 AND read_at IS NULL")
        .bind(&current_user.id)
        .execute(&state.pool)
        .await?;
    Ok(Json(NotificationUpdateResponse { ok: true }))
}

pub async fn notify_owner(tx:&mut sqlx::Transaction<'_,sqlx::Postgres>,user_id:&str,kind:&str,target:&str)->Result<(),AppError>{
    sqlx::query("INSERT INTO notifications(recipient_id,actor_id,kind,target_id) VALUES($1,$1,$2,$3) ON CONFLICT DO NOTHING")
        .bind(user_id).bind(kind).bind(target).execute(&mut **tx).await?;
    Ok(())
}