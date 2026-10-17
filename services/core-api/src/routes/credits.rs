use axum::{extract::{Path, State}, Json};
use serde::Serialize;

use crate::{error::AppError, routes::auth::CurrentUser, state::AppState};

#[derive(Serialize)]
pub struct BalanceResponse {
    pub balance: i32,
}

#[derive(Serialize)]
pub struct PurchaseResponse {
    pub ok: bool,
    pub purchase_id: Option<String>,
    pub already_owned: bool,
    pub balance: i32,
    pub credits_spent: i32,
}

/// Current credit balance (latest ledger entry, 0 for new accounts).
pub async fn credit_balance(
    State(state): State<AppState>,
    current_user: CurrentUser,
) -> Result<Json<BalanceResponse>, AppError> {
    let balance = current_balance(&state, &current_user.id).await?;
    Ok(Json(BalanceResponse { balance }))
}

/// Top-ups stay disabled until a payment provider confirms a successful charge.
pub async fn topup_credits(
    State(state): State<AppState>,
    current_user: CurrentUser,
) -> Result<Json<BalanceResponse>, AppError> {
    let _ = (state, current_user);
    Err(AppError::Conflict("credit top-ups are unavailable until checkout is enabled".to_string()))
}

/// Buy a design: debit the buyer's credits and record ownership.
/// Idempotent — re-buying a design you own returns already_owned without charging.
pub async fn purchase_design(
    State(state): State<AppState>,
    current_user: CurrentUser,
    Path(design_id): Path<String>,
) -> Result<Json<PurchaseResponse>, AppError> {
    let mut tx = state.pool.begin().await?;

    // Serialize purchases for the same account so concurrent requests cannot
    // spend the same balance twice.
    sqlx::query_scalar::<_, String>("SELECT id FROM users WHERE id = $1 FOR UPDATE")
        .bind(&current_user.id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or(AppError::NotFound)?;

    // The price is determined by the server from the design id, never accepted
    // from the client. Keep this in sync with catalog::creditsFor for display.
    let price = price_for_design(&design_id);

    // Design must exist, be visible, and not be the buyer's own design.
    let owner_id: Option<String> = sqlx::query_scalar(
        "SELECT owner_id FROM designs WHERE id = $1 AND visibility != 'private'",
    )
        .bind(&design_id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or(AppError::NotFound)?;
    if owner_id.as_deref() == Some(current_user.id.as_str()) {
        return Err(AppError::BadRequest("you already own this design".to_string()));
    }

    // Already owned → no-op.
    if let Some(existing) = sqlx::query_scalar::<_, String>(
        "SELECT id FROM purchases WHERE buyer_id = $1 AND design_id = $2",
    )
    .bind(&current_user.id)
    .bind(&design_id)
    .fetch_optional(&mut *tx)
    .await?
    {
        let balance = current_balance_tx(&mut tx, &current_user.id).await?;
        tx.commit().await?;
        return Ok(Json(PurchaseResponse { ok: true, purchase_id: Some(existing), already_owned: true, balance, credits_spent: 0 }));
    }

    // Debit credits.
    let balance = current_balance_tx(&mut tx, &current_user.id).await?;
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
    .execute(&mut *tx)
    .await?;

    // Record ownership.
    let purchase_id = uuid::Uuid::new_v4().to_string();
    sqlx::query("INSERT INTO purchases (id, buyer_id, design_id, credits_spent) VALUES ($1, $2, $3, $4)")
        .bind(&purchase_id)
        .bind(&current_user.id)
        .bind(&design_id)
        .bind(price)
        .execute(&mut *tx)
        .await?;

    tx.commit().await?;
    Ok(Json(PurchaseResponse { ok: true, purchase_id: Some(purchase_id), already_owned: false, balance: next, credits_spent: price }))
}

fn price_for_design(id: &str) -> i32 {
    let hash = id.bytes().fold(0u32, |acc, byte| acc.wrapping_mul(31).wrapping_add(byte as u32));
    // During the no-checkout MVP, keep every listing purchasable from the
    // 50-credit signup grant. Raise this range when paid top-ups are enabled.
    5 + (hash % 46) as i32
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

async fn current_balance_tx(tx: &mut sqlx::Transaction<'_, sqlx::Postgres>, user_id: &str) -> Result<i32, AppError> {
    let balance: Option<i32> = sqlx::query_scalar(
        "SELECT balance_after FROM credit_ledger_entries WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT 1",
    )
    .bind(user_id)
    .fetch_optional(&mut **tx)
    .await?;
    Ok(balance.unwrap_or(0))
}
