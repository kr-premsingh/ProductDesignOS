use axum::{extract::Path, Json};
use axum::extract::State;
use serde::{Deserialize, Serialize};

use crate::{error::AppError, routes::auth::CurrentUser, state::AppState};

#[derive(Serialize)]
pub struct BalanceResponse {
    pub balance: i32,
}

#[derive(Deserialize)]
pub struct TopupPayload {
    pub credits: i32,
}

#[derive(Serialize)]
pub struct PurchaseResponse {
    pub ok: bool,
    pub purchase_id: Option<String>,
    pub already_owned: bool,
    pub balance: i32,
}

/// Current credit balance (latest ledger entry, 0 for new accounts).
pub async fn credit_balance(
    State(state): State<AppState>,
    current_user: CurrentUser,
) -> Result<Json<BalanceResponse>, AppError> {
    let balance = current_balance(&state, &current_user.id).await?;
    Ok(Json(BalanceResponse { balance }))
}

/// Top up credits. Stub checkout: credits are granted immediately; a real
/// payment provider (Stripe) slots in before the ledger write.
pub async fn topup_credits(
    State(state): State<AppState>,
    current_user: CurrentUser,
    Json(payload): Json<TopupPayload>,
) -> Result<Json<BalanceResponse>, AppError> {
    if payload.credits <= 0 || payload.credits > 10_000 {
        return Err(AppError::BadRequest("credits must be between 1 and 10000".to_string()));
    }
    let balance = current_balance(&state, &current_user.id).await? + payload.credits;
    sqlx::query(
        "INSERT INTO credit_ledger_entries (id, user_id, delta, balance_after, reason) VALUES ($1, $2, $3, $4, 'topup')",
    )
    .bind(uuid::Uuid::new_v4().to_string())
    .bind(&current_user.id)
    .bind(payload.credits)
    .bind(balance)
    .execute(&state.pool)
    .await?;
    Ok(Json(BalanceResponse { balance }))
}

/// Buy a design: debit the buyer's credits and record ownership.
/// Idempotent — re-buying a design you own returns already_owned without charging.
pub async fn purchase_design(
    State(state): State<AppState>,
    current_user: CurrentUser,
    Path(design_id): Path<String>,
    Json(payload): Json<PurchasePayload>,
) -> Result<Json<PurchaseResponse>, AppError> {
    let price = payload.credits;
    if price <= 0 || price > 10_000 {
        return Err(AppError::BadRequest("invalid price".to_string()));
    }

    // Design must exist and be visible.
    sqlx::query_scalar::<_, String>("SELECT id FROM designs WHERE id = $1 AND visibility != 'private'")
        .bind(&design_id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or(AppError::NotFound)?;

    // Already owned → no-op.
    if let Some(existing) = sqlx::query_scalar::<_, String>(
        "SELECT id FROM purchases WHERE buyer_id = $1 AND design_id = $2",
    )
    .bind(&current_user.id)
    .bind(&design_id)
    .fetch_optional(&state.pool)
    .await?
    {
        let balance = current_balance(&state, &current_user.id).await?;
        return Ok(Json(PurchaseResponse { ok: true, purchase_id: Some(existing), already_owned: true, balance }));
    }

    // Debit credits.
    let balance = current_balance(&state, &current_user.id).await?;
    if balance < price {
        return Err(AppError::BadRequest("not enough credits".to_string()));
    }
    let next = balance - price;
    sqlx::query(
        "INSERT INTO credit_ledger_entries (id, user_id, delta, balance_after, reason, ref_type, ref_id) VALUES ($1, $2, $3, $4, 'purchase', 'design', $5)",
    )
    .bind(uuid::Uuid::new_v4().to_string())
    .bind(&current_user.id)
    .bind(-price)
    .bind(next)
    .bind(&design_id)
    .execute(&state.pool)
    .await?;

    // Record ownership.
    let purchase_id = uuid::Uuid::new_v4().to_string();
    sqlx::query("INSERT INTO purchases (id, buyer_id, design_id, credits_spent) VALUES ($1, $2, $3, $4)")
        .bind(&purchase_id)
        .bind(&current_user.id)
        .bind(&design_id)
        .bind(price)
        .execute(&state.pool)
        .await?;

    Ok(Json(PurchaseResponse { ok: true, purchase_id: Some(purchase_id), already_owned: false, balance: next }))
}

#[derive(Deserialize)]
pub struct PurchasePayload {
    pub credits: i32,
}

async fn current_balance(state: &AppState, user_id: &str) -> Result<i32, AppError> {
    let balance: Option<i32> = sqlx::query_scalar(
        "SELECT balance_after FROM credit_ledger_entries WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT 1",
    )
    .bind(user_id)
    .fetch_optional(&state.pool)
    .await?;
    Ok(balance.unwrap_or(0))
}
