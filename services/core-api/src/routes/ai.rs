use axum::{
    extract::{Path, State},
    http::StatusCode,
    Json,
    response::{IntoResponse, Response},
};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;

use crate::{
    error::AppError,
    models::Design,
    routes::auth::CurrentUser,
    state::AppState,
};

const REMIX_CREDITS_COST: i32 = 1;
const VARIANTS_PER_JOB: usize = 3;

#[derive(FromRow)]
struct JobRow {
    id: String,
    status: String,
    result_design_ids: Vec<String>,
    #[allow(dead_code)]
    error: Option<String>,
}

#[derive(Serialize, FromRow)]
pub struct VariantCard {
    pub design_id: String,
    pub title: String,
    pub rationale: String,
    pub asset_url: String,
}

#[derive(Serialize)]
pub struct JobStatusResponse {
    pub job_id: String,
    pub status: String,
    pub variants: Vec<VariantCard>,
    pub error: Option<String>,
}

#[derive(Serialize)]
pub struct AiStatusResponse {
    pub enabled: bool,
    pub provider: &'static str,
    pub credits_cost: i32,
    pub daily_limit: Option<i64>,
    pub unlimited: bool,
    pub requires_verified_account: bool,
}

pub async fn status(State(state): State<AppState>, user: Option<CurrentUser>) -> Response {
    let unlimited = user.as_ref().is_some_and(|user| user.roles.iter().any(|role| role == "admin"));
    let mut response = Json(AiStatusResponse {
        enabled: (state.allow_demo_ai && state.ai_provider.name() == "stub") || state.ai_provider.is_available().await,
        provider: state.ai_provider.name(), credits_cost: if unlimited { 0 } else { REMIX_CREDITS_COST },
        daily_limit: if unlimited { None } else { Some(state.ai_daily_limit) }, unlimited,
        requires_verified_account: !state.allow_demo_ai,
    }).into_response();
    response.headers_mut().insert(axum::http::header::CACHE_CONTROL, axum::http::HeaderValue::from_static("private, no-store"));
    response
}

#[derive(Deserialize)]
pub struct CreateJobPayload {
    pub category_slug: String,
    pub prompt: String,
    pub source_design_id: Option<String>,
}

/// Enqueue a remix job. The stub provider completes synchronously (docs/07 keeps
/// the async job shape so hosted providers drop in without an API change).
pub async fn create_job(
    State(state): State<AppState>,
    current_user: CurrentUser,
    Json(payload): Json<CreateJobPayload>,
) -> Result<(StatusCode, Json<JobStatusResponse>), AppError> {
    if state.ai_provider.name() == "stub" && !state.allow_demo_ai {
        return Err(AppError::Unavailable("Studio is not configured. No credits were charged.".to_string()));
    }
    if payload.prompt.trim().is_empty() || payload.prompt.len() > 4_000 {
        return Err(AppError::BadRequest("prompt must contain between 1 and 4000 bytes".to_string()));
    }
    if payload.prompt.to_ascii_lowercase().contains("<sd_cpp_extra_args") {
        return Err(AppError::BadRequest("prompt contains reserved image-server control tags".to_string()));
    }
    if !state.allow_demo_ai {
        let verified: bool = sqlx::query_scalar("SELECT COALESCE(verified, FALSE) FROM users WHERE id = $1")
            .bind(&current_user.id).fetch_one(&state.pool).await?;
        if !verified { return Err(AppError::Unauthorized); }
    }

    let category_id = sqlx::query_scalar::<_, String>("SELECT id FROM categories WHERE slug = $1")
        .bind(&payload.category_slug)
        .fetch_optional(&state.pool)
        .await?
        .ok_or_else(|| AppError::BadRequest(format!("unknown category: {}", payload.category_slug)))?;

    if let Some(source_id) = &payload.source_design_id {
        crate::routes::catalog::visible_design(&state, source_id, Some(&current_user.id)).await?;
    }

    let permit = state.ai_slots.clone().try_acquire_owned()
        .map_err(|_| AppError::Unavailable("Studio is busy. Please retry shortly; no credits were charged.".to_string()))?;
    if state.ai_provider.name() != "stub" && !state.ai_provider.is_available().await {
        return Err(AppError::Unavailable("The image model is temporarily unavailable. No credits were charged.".to_string()));
    }
    let job_id = uuid::Uuid::new_v4().to_string();
    let unlimited = current_user.roles.iter().any(|role| role == "admin");
    let cost = if unlimited { 0 } else { REMIX_CREDITS_COST };
    let mut tx = debit_credits(&state, &current_user.id, cost, &job_id).await?;
    let recent_jobs: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM ai_jobs WHERE user_id = $1 AND created_at > now() - interval '24 hours'")
        .bind(&current_user.id).fetch_one(&mut *tx).await?;
    if !unlimited && recent_jobs >= state.ai_daily_limit {
        return Err(AppError::Conflict("Daily generation limit reached. No credits were charged.".to_string()));
    }
    sqlx::query(
        "INSERT INTO ai_jobs (id, user_id, category_id, job_type, source_design_id, prompt, status, provider, credits_cost)
         VALUES ($1, $2, $3, 'remix', $4, $5, 'running', $6, $7)",
    )
    .bind(&job_id)
    .bind(&current_user.id)
    .bind(&category_id)
    .bind(&payload.source_design_id)
    .bind(&payload.prompt)
    .bind(state.ai_provider.name())
    .bind(cost)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;

    let response_id = job_id.clone();
    tokio::spawn(async move {
        let _permit = permit;
        if let Err(error) = complete_job(&state, &current_user.id, &payload, &category_id, &job_id).await {
            let _ = error;
            tracing::warn!(%job_id, "AI job failed; reconciling credits");
            if let Err(_) = refund_credits(&state, &current_user.id, cost, &job_id).await {
                tracing::error!(%job_id, "AI refund failed; startup reconciliation is required");
            }
        }
    });
    Ok((StatusCode::ACCEPTED, Json(JobStatusResponse { job_id: response_id, status: "running".to_string(), variants: Vec::new(), error: None })))
}

async fn complete_job(state: &AppState, user_id: &str, payload: &CreateJobPayload, category_id: &str, job_id: &str) -> Result<(), AppError> {
    let variants = state.ai_provider.remix(&payload.prompt).await.map_err(|error| {
        tracing::warn!(%error, "image generation failed");
        AppError::BadGateway("Image generation failed".to_string())
    })?;
    if variants.len() != VARIANTS_PER_JOB { return Err(AppError::BadGateway("Image provider returned incomplete results".to_string())); }

    let mut result_ids = Vec::with_capacity(VARIANTS_PER_JOB);
    let mut tx = state.pool.begin().await?;
    for variant in variants.into_iter().take(VARIANTS_PER_JOB) {
        let design_id = uuid::Uuid::new_v4().to_string();
        let asset_url = store_variant_asset(state, &design_id, &variant.asset).await?;
        sqlx::query(
            "INSERT INTO designs (id, owner_id, category_id, source_type, remix_of_design_id, title, asset_url, prompt, visibility, tags)
             VALUES ($1, $2, $3, 'ai_generated', $4, $5, $6, $7, 'private', ARRAY[]::TEXT[])",
        )
        .bind(&design_id)
        .bind(user_id)
        .bind(category_id)
        .bind(&payload.source_design_id)
        .bind(&variant.title)
        .bind(&asset_url)
        .bind(&payload.prompt)
        .execute(&mut *tx)
        .await?;
        result_ids.push((design_id, variant.title, variant.rationale, asset_url));
    }

    let ids_only: Vec<String> = result_ids.iter().map(|(id, ..)| id.clone()).collect();
    sqlx::query("UPDATE ai_jobs SET status = 'complete', result_design_ids = $2, completed_at = now() WHERE id = $1")
        .bind(job_id)
        .bind(&ids_only)
        .execute(&mut *tx)
        .await?;
    super::notifications::notify_owner(&mut tx,user_id,"design_generated",job_id).await?;
    tx.commit().await?;
    Ok(())
}

pub async fn get_job(
    State(state): State<AppState>,
    current_user: CurrentUser,
    Path(job_id): Path<String>,
) -> Result<Json<JobStatusResponse>, AppError> {
    let job = sqlx::query_as::<_, JobRow>(
        "SELECT id, status, result_design_ids, error FROM ai_jobs WHERE id = $1 AND user_id = $2",
    )
    .bind(&job_id)
    .bind(&current_user.id)
    .fetch_optional(&state.pool)
    .await?
    .ok_or(AppError::NotFound)?;

    let mut variants = Vec::new();
    if job.status == "complete" && !job.result_design_ids.is_empty() {
        let designs = sqlx::query_as::<_, Design>(
            "SELECT id, owner_id, category_id, source_type, title, asset_url, prompt, visibility, tags, created_at
             FROM designs WHERE id = ANY($1) ORDER BY array_position($1, id)",
        )
        .bind(&job.result_design_ids)
        .fetch_all(&state.pool)
        .await?;
        variants = designs
            .into_iter()
            .map(|d| VariantCard {
                design_id: d.id,
                title: d.title.unwrap_or_else(|| "Variant".to_string()),
                rationale: String::new(),
                asset_url: d.asset_url,
            })
            .collect();
    }

    Ok(Json(JobStatusResponse { job_id: job.id, status: job.status, variants, error: job.error }))
}

async fn debit_credits(state: &AppState, user_id: &str, cost: i32, job_id: &str) -> Result<sqlx::Transaction<'static, sqlx::Postgres>, AppError> {
    let mut tx = state.pool.begin().await?;
    sqlx::query_scalar::<_, String>("SELECT id FROM users WHERE id = $1 FOR UPDATE")
        .bind(user_id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or(AppError::NotFound)?;
    let balance: Option<i32> = sqlx::query_scalar(
        "SELECT balance_after FROM credit_ledger_entries WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT 1",
    )
    .bind(user_id)
    .fetch_optional(&mut *tx)
    .await?
    .map(|b| b);

    let next = balance.unwrap_or(0) - cost;
    if next < 0 {
        return Err(AppError::BadRequest("not enough credits".to_string()));
    }

    if cost > 0 {
    sqlx::query(
        "INSERT INTO credit_ledger_entries (id, user_id, delta, balance_after, reason, ref_type, ref_id) VALUES ($1, $2, $3, $4, 'ai_generation', 'ai_job', $5)",
    )
    .bind(uuid::Uuid::new_v4().to_string())
    .bind(user_id)
    .bind(-cost)
    .bind(next)
    .bind(job_id)
    .execute(&mut *tx)
    .await?;
    }
    Ok(tx)
}

async fn refund_credits(state: &AppState, user_id: &str, amount: i32, job_id: &str) -> Result<(), AppError> {
    let mut tx = state.pool.begin().await?;
    sqlx::query_scalar::<_, String>("SELECT id FROM users WHERE id = $1 FOR UPDATE")
        .bind(user_id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or(AppError::NotFound)?;
    let running: bool = sqlx::query_scalar("SELECT status = 'running' FROM ai_jobs WHERE id = $1 FOR UPDATE")
        .bind(job_id).fetch_one(&mut *tx).await?;
    if !running { return Ok(()); }
    let balance: i32 = sqlx::query_scalar(
        "SELECT balance_after FROM credit_ledger_entries WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT 1",
    )
    .bind(user_id)
    .fetch_optional(&mut *tx)
    .await?
    .unwrap_or(0);

    if amount > 0 {
    sqlx::query(
        "INSERT INTO credit_ledger_entries (id, user_id, delta, balance_after, reason, ref_type, ref_id) VALUES ($1, $2, $3, $4, 'refund', 'ai_job', $5)",
    )
    .bind(uuid::Uuid::new_v4().to_string())
    .bind(user_id)
    .bind(amount)
    .bind(balance + amount)
    .bind(job_id)
    .execute(&mut *tx)
    .await?;
    }
    sqlx::query("UPDATE ai_jobs SET status = 'failed', error = 'Generation failed or was interrupted. Credits refunded.', completed_at = now() WHERE id = $1")
        .bind(job_id).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(())
}

pub async fn recover_interrupted_jobs(state: &AppState) -> Result<(), AppError> {
    let jobs = sqlx::query_as::<_, (String, String, i32)>("SELECT id, user_id, credits_cost FROM ai_jobs WHERE status = 'running' AND user_id IS NOT NULL")
        .fetch_all(&state.pool).await?;
    for (job_id, user_id, cost) in jobs { refund_credits(state, &user_id, cost, &job_id).await?; }
    Ok(())
}

/// Object-storage step (docs/05): hosted providers return URLs that pass through;
/// local/stub providers return raw SVG that is served as a data URI until
/// S3-compatible storage is wired in.
async fn store_variant_asset(state: &AppState, design_id: &str, asset: &str) -> Result<String, AppError> {
    if asset.starts_with("data:image/") && asset.contains(";base64,") {
        crate::routes::assets::store_data_image(state, design_id, asset, crate::routes::assets::MAX_GENERATED_BYTES).await
    } else if asset.starts_with("https://") {
        let mut response = reqwest::Client::builder().timeout(std::time::Duration::from_secs(60)).build()
            .map_err(|_| AppError::BadGateway("Image download failed".to_string()))?
            .get(asset).send().await.map_err(|_| AppError::BadGateway("Image download failed".to_string()))?
            .error_for_status().map_err(|_| AppError::BadGateway("Image download failed".to_string()))?;
        let mut bytes = Vec::new();
        while let Some(chunk) = response.chunk().await.map_err(|_| AppError::BadGateway("Image download failed".to_string()))? {
            if bytes.len() + chunk.len() > crate::routes::assets::MAX_GENERATED_BYTES {
                return Err(AppError::BadGateway("Generated image is too large".to_string()));
            }
            bytes.extend_from_slice(&chunk);
        }
        crate::routes::assets::store_image(state, design_id, &bytes, crate::routes::assets::MAX_GENERATED_BYTES).await
    } else if state.allow_demo_ai && asset.starts_with("<svg") {
        Ok(format!("data:image/svg+xml;utf8,{}", urlencoding(asset)))
    } else {
        Err(AppError::BadGateway("Image provider returned an unsupported asset".to_string()))
    }
}

fn urlencoding(input: &str) -> String {
    input
        .chars()
        .map(|c| match c {
            'A'..='Z' | 'a'..='z' | '0'..='9' | '-' | '_' | '.' | '~' => c.to_string(),
            _ => format!("%{:02X}", c as u32),
        })
        .collect()
}
