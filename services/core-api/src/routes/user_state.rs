use axum::{extract::{Path, State}, Json};
use serde::{Deserialize, Serialize};

use crate::{error::AppError, routes::auth::CurrentUser, state::AppState};

const ALLOWED_KEYS: [&str; 3] = ["taste", "studio_prefs", "studio_history"];

#[derive(Serialize)]
pub struct StateResponse {
    pub key: String,
    pub value: serde_json::Value,
}

#[derive(Deserialize)]
pub struct PutStatePayload {
    pub value: serde_json::Value,
}

/// Read a piece of per-user client state (taste profile, studio prefs).
/// Missing keys return an empty object so first-run clients stay simple.
pub async fn get_state(
    State(state): State<AppState>,
    current_user: CurrentUser,
    Path(key): Path<String>,
) -> Result<Json<StateResponse>, AppError> {
    if !ALLOWED_KEYS.contains(&key.as_str()) {
        return Err(AppError::BadRequest(format!("unknown state key: {key}")));
    }
    let value: Option<serde_json::Value> =
        sqlx::query_scalar("SELECT value FROM user_state WHERE user_id = $1 AND key = $2")
            .bind(&current_user.id)
            .bind(&key)
            .fetch_optional(&state.pool)
            .await?;
    Ok(Json(StateResponse {
        key,
        value: value.unwrap_or_else(|| serde_json::json!({})),
    }))
}

/// Replace a piece of per-user client state. Values capped at 64 KB.
pub async fn put_state(
    State(state): State<AppState>,
    current_user: CurrentUser,
    Path(key): Path<String>,
    Json(payload): Json<PutStatePayload>,
) -> Result<Json<StateResponse>, AppError> {
    if !ALLOWED_KEYS.contains(&key.as_str()) {
        return Err(AppError::BadRequest(format!("unknown state key: {key}")));
    }
    if payload.value.to_string().len() > 65_536 {
        return Err(AppError::BadRequest("state value too large".to_string()));
    }
    sqlx::query(
        "INSERT INTO user_state (user_id, key, value, updated_at) VALUES ($1, $2, $3, now())
         ON CONFLICT (user_id, key) DO UPDATE SET value = $3, updated_at = now()",
    )
    .bind(&current_user.id)
    .bind(&key)
    .bind(&payload.value)
    .execute(&state.pool)
    .await?;
    Ok(Json(StateResponse { key, value: payload.value }))
}
