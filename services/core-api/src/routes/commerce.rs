use axum::{extract::{Path, Query, State}, Json};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;

use crate::{error::AppError, routes::auth::CurrentUser, state::AppState};

#[derive(Serialize, FromRow)]
pub struct Offering {
    pub id: String,
    pub owner_id: String,
    pub category_id: Option<String>,
    pub title: String,
    pub description: Option<String>,
    pub fulfillment_type: String,
    pub pricing_type: String,
    pub price_credits: Option<i32>,
    pub lead_time_days: Option<i32>,
    pub status: String,
}

#[derive(Deserialize)]
pub struct CreateOfferingPayload {
    pub category_slug: Option<String>,
    pub title: String,
    pub description: Option<String>,
    pub fulfillment_type: String,
    pub pricing_type: String,
    pub price_credits: Option<i32>,
    pub lead_time_days: Option<i32>,
}

#[derive(Deserialize)]
pub struct ProviderOnboardingPayload {
    pub categories: Vec<String>,
    pub capabilities: Vec<String>,
    pub portfolio: Vec<String>,
}

#[derive(Serialize, FromRow)]
pub struct Order {
    pub id: String,
    pub buyer_id: String,
    pub offering_id: String,
    pub provider_id: String,
    pub brief: String,
    pub status: String,
    pub quoted_credits: Option<i32>,
    pub platform_fee_bps: i32,
}

#[derive(Deserialize)]
pub struct CreateOrderPayload {
    pub brief: String,
}

#[derive(Deserialize)]
pub struct UpdateOrderPayload {
    pub status: String,
    pub quoted_credits: Option<i32>,
}

#[derive(Serialize, FromRow)]
pub struct OrderMessage {
    pub id: String,
    pub order_id: String,
    pub sender_id: String,
    pub body: String,
    pub created_at: chrono::DateTime<chrono::Utc>,
}

#[derive(Deserialize)]
pub struct CreateMessagePayload {
    pub body: String,
}

pub async fn list_offerings(
    State(state): State<AppState>,
    Query(query): Query<ListOfferingsQuery>,
) -> Result<Json<Vec<Offering>>, AppError> {
    let offerings = sqlx::query_as::<_, Offering>(
        "SELECT o.id, o.owner_id, o.category_id, o.title, o.description, o.fulfillment_type,
                o.pricing_type, o.price_credits, o.lead_time_days, o.status
                 FROM offerings o
                 JOIN users provider ON provider.id = o.owner_id
         LEFT JOIN categories c ON c.id = o.category_id
                 WHERE o.status = 'active' AND provider.provider_status = 'approved'
                     AND ($1::text IS NULL OR c.slug = $1)
         ORDER BY o.created_at DESC LIMIT 100",
    )
    .bind(query.category)
    .fetch_all(&state.pool)
    .await?;
    Ok(Json(offerings))
}

pub async fn onboard_provider(
    State(state): State<AppState>,
    current_user: CurrentUser,
    Json(payload): Json<ProviderOnboardingPayload>,
) -> Result<Json<serde_json::Value>, AppError> {
    if payload.categories.is_empty() || payload.capabilities.is_empty() || payload.portfolio.len() < 3 {
        return Err(AppError::BadRequest("categories, capabilities, and 3 portfolio links are required".to_string()));
    }
    let current_status: Option<String> = sqlx::query_scalar("SELECT provider_status FROM users WHERE id = $1")
        .bind(&current_user.id)
        .fetch_optional(&state.pool)
        .await?;
    if current_status.as_deref() == Some("approved") {
        return Err(AppError::Conflict("provider is already approved".to_string()));
    }
    sqlx::query(
        "UPDATE users SET provider_categories=$2, provider_capabilities=$3, provider_portfolio=$4, provider_status='pending' WHERE id=$1",
    )
    .bind(&current_user.id).bind(&payload.categories).bind(&payload.capabilities).bind(&payload.portfolio)
    .execute(&state.pool).await?;
    sqlx::query("INSERT INTO user_roles (user_id, role) VALUES ($1, 'provider') ON CONFLICT DO NOTHING")
        .bind(&current_user.id).execute(&state.pool).await?;
    Ok(Json(serde_json::json!({ "ok": true, "status": "pending" })))
}

#[derive(Deserialize)]
pub struct ListOfferingsQuery {
    pub category: Option<String>,
}

pub async fn create_offering(
    State(state): State<AppState>,
    current_user: CurrentUser,
    Json(payload): Json<CreateOfferingPayload>,
) -> Result<Json<Offering>, AppError> {
    require_provider(&state, &current_user).await?;
    if payload.title.trim().is_empty() {
        return Err(AppError::BadRequest("title is required".to_string()));
    }
    if !["digital", "physical", "service"].contains(&payload.fulfillment_type.as_str()) {
        return Err(AppError::BadRequest("invalid fulfillment_type".to_string()));
    }

    let category_id = if let Some(slug) = payload.category_slug {
        sqlx::query_scalar::<_, String>("SELECT id FROM categories WHERE slug = $1")
            .bind(slug).fetch_optional(&state.pool).await?
    } else { None };
    let offering = sqlx::query_as::<_, Offering>(
        "INSERT INTO offerings (id, owner_id, category_id, title, description, fulfillment_type, pricing_type, price_credits, lead_time_days)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         RETURNING id, owner_id, category_id, title, description, fulfillment_type, pricing_type, price_credits, lead_time_days, status",
    )
    .bind(uuid::Uuid::new_v4().to_string()).bind(&current_user.id).bind(category_id)
    .bind(payload.title).bind(payload.description).bind(payload.fulfillment_type)
    .bind(payload.pricing_type).bind(payload.price_credits).bind(payload.lead_time_days)
    .fetch_one(&state.pool).await?;
    Ok(Json(offering))
}

pub async fn create_order(
    State(state): State<AppState>,
    current_user: CurrentUser,
    Path(offering_id): Path<String>,
    Json(payload): Json<CreateOrderPayload>,
) -> Result<Json<Order>, AppError> {
    if payload.brief.trim().is_empty() { return Err(AppError::BadRequest("brief is required".to_string())); }
    let provider_id: String = sqlx::query_scalar(
        "SELECT o.owner_id FROM offerings o JOIN users provider ON provider.id = o.owner_id
         WHERE o.id = $1 AND o.status = 'active' AND provider.provider_status = 'approved'",
    )
        .bind(&offering_id).fetch_optional(&state.pool).await?.ok_or(AppError::NotFound)?;
    if provider_id == current_user.id { return Err(AppError::BadRequest("provider cannot order their own offering".to_string())); }
    let order = sqlx::query_as::<_, Order>(
        "INSERT INTO orders (id, buyer_id, offering_id, provider_id, brief)
         VALUES ($1,$2,$3,$4,$5)
         RETURNING id, buyer_id, offering_id, provider_id, brief, status, quoted_credits, platform_fee_bps",
    )
    .bind(uuid::Uuid::new_v4().to_string()).bind(&current_user.id).bind(&offering_id).bind(provider_id).bind(payload.brief)
    .fetch_one(&state.pool).await?;
    Ok(Json(order))
}

pub async fn list_my_orders(
    State(state): State<AppState>,
    current_user: CurrentUser,
) -> Result<Json<Vec<Order>>, AppError> {
    let orders = sqlx::query_as::<_, Order>(
        "SELECT id, buyer_id, offering_id, provider_id, brief, status, quoted_credits, platform_fee_bps
         FROM orders WHERE buyer_id = $1 OR provider_id = $1 ORDER BY created_at DESC",
    ).bind(&current_user.id).fetch_all(&state.pool).await?;
    Ok(Json(orders))
}

pub async fn update_order(
    State(state): State<AppState>,
    current_user: CurrentUser,
    Path(order_id): Path<String>,
    Json(payload): Json<UpdateOrderPayload>,
) -> Result<Json<Order>, AppError> {
    let mut tx = state.pool.begin().await?;
    let order = sqlx::query_as::<_, Order>(
        "SELECT id, buyer_id, offering_id, provider_id, brief, status, quoted_credits, platform_fee_bps
         FROM orders WHERE id = $1 FOR UPDATE",
    )
    .bind(&order_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(AppError::NotFound)?;

    let is_buyer = order.buyer_id == current_user.id;
    let is_provider = order.provider_id == current_user.id;
    if !is_buyer && !is_provider {
        return Err(AppError::NotFound);
    }

    let next_status = payload.status.as_str();
    match (order.status.as_str(), next_status) {
        ("requested", "quoted") if is_provider => {
            let quote = payload.quoted_credits.filter(|value| (1..=100_000).contains(value))
                .ok_or_else(|| AppError::BadRequest("a quote between 1 and 100000 credits is required".to_string()))?;
            sqlx::query("UPDATE orders SET status='quoted', quoted_credits=$2, updated_at=now() WHERE id=$1")
                .bind(&order_id).bind(quote).execute(&mut *tx).await?;
        }
        ("quoted", "accepted") if is_buyer => {
            let quote = order.quoted_credits.ok_or_else(|| AppError::BadRequest("order has no quote".to_string()))?;
            append_credit_entry(&mut tx, &order.buyer_id, -quote, "order_escrow", Some("order"), Some(&order_id)).await?;
            sqlx::query("UPDATE orders SET status='accepted', updated_at=now() WHERE id=$1")
                .bind(&order_id).execute(&mut *tx).await?;
        }
        ("accepted", "in_progress") if is_provider => {
            sqlx::query("UPDATE orders SET status='in_progress', updated_at=now() WHERE id=$1")
                .bind(&order_id).execute(&mut *tx).await?;
        }
        ("in_progress", "delivered") if is_provider => {
            sqlx::query("UPDATE orders SET status='delivered', updated_at=now() WHERE id=$1")
                .bind(&order_id).execute(&mut *tx).await?;
        }
        ("delivered", "completed") if is_buyer => {
            let quote = order.quoted_credits.ok_or_else(|| AppError::BadRequest("order has no quote".to_string()))?;
            let payout = ((quote as i64) * (10_000 - order.platform_fee_bps as i64) / 10_000) as i32;
            append_credit_entry(&mut tx, &order.provider_id, payout, "order_payout", Some("order"), Some(&order_id)).await?;
            sqlx::query("UPDATE orders SET status='completed', updated_at=now() WHERE id=$1")
                .bind(&order_id).execute(&mut *tx).await?;
        }
        ("requested" | "quoted", "cancelled") if is_buyer || is_provider => {
            sqlx::query("UPDATE orders SET status='cancelled', updated_at=now() WHERE id=$1")
                .bind(&order_id).execute(&mut *tx).await?;
        }
        ("accepted" | "in_progress", "cancelled") if is_buyer || is_provider => {
            let quote = order.quoted_credits.ok_or_else(|| AppError::BadRequest("order has no quote".to_string()))?;
            append_credit_entry(&mut tx, &order.buyer_id, quote, "order_refund", Some("order"), Some(&order_id)).await?;
            sqlx::query("UPDATE orders SET status='cancelled', updated_at=now() WHERE id=$1")
                .bind(&order_id).execute(&mut *tx).await?;
        }
        _ => {
            return Err(AppError::Conflict(format!("transition {} -> {} is not allowed for this participant", order.status, next_status)));
        }
    }

    let updated = sqlx::query_as::<_, Order>(
        "SELECT id, buyer_id, offering_id, provider_id, brief, status, quoted_credits, platform_fee_bps
         FROM orders WHERE id = $1",
    )
    .bind(&order_id)
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(updated))
}

async fn append_credit_entry(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    user_id: &str,
    delta: i32,
    reason: &str,
    ref_type: Option<&str>,
    ref_id: Option<&str>,
) -> Result<(), AppError> {
    // Lock account row so concurrent generation/purchase/order actions cannot
    // spend or credit against the same stale balance.
    sqlx::query_scalar::<_, String>("SELECT id FROM users WHERE id = $1 FOR UPDATE")
        .bind(user_id)
        .fetch_optional(&mut **tx)
        .await?
        .ok_or(AppError::NotFound)?;
    let current: Option<i32> = sqlx::query_scalar(
        "SELECT balance_after FROM credit_ledger_entries WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT 1",
    )
    .bind(user_id)
    .fetch_optional(&mut **tx)
    .await?;
    let next = current.unwrap_or(0) + delta;
    if next < 0 {
        return Err(AppError::BadRequest("not enough credits".to_string()));
    }
    sqlx::query(
        "INSERT INTO credit_ledger_entries (id, user_id, delta, balance_after, reason, ref_type, ref_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7)",
    )
    .bind(uuid::Uuid::new_v4().to_string())
    .bind(user_id)
    .bind(delta)
    .bind(next)
    .bind(reason)
    .bind(ref_type)
    .bind(ref_id)
    .execute(&mut **tx)
    .await?;
    Ok(())
}

pub async fn list_messages(
    State(state): State<AppState>,
    current_user: CurrentUser,
    Path(order_id): Path<String>,
) -> Result<Json<Vec<OrderMessage>>, AppError> {
    require_order_participant(&state, &order_id, &current_user.id).await?;
    let messages = sqlx::query_as::<_, OrderMessage>(
        "SELECT id, order_id, sender_id, body, created_at FROM order_messages WHERE order_id = $1 ORDER BY created_at ASC",
    )
    .bind(&order_id)
    .fetch_all(&state.pool)
    .await?;
    Ok(Json(messages))
}

pub async fn create_message(
    State(state): State<AppState>,
    current_user: CurrentUser,
    Path(order_id): Path<String>,
    Json(payload): Json<CreateMessagePayload>,
) -> Result<Json<OrderMessage>, AppError> {
    let body = payload.body.trim();
    if body.is_empty() || body.len() > 2_000 {
        return Err(AppError::BadRequest("message must be between 1 and 2000 characters".to_string()));
    }
    require_order_participant(&state, &order_id, &current_user.id).await?;
    let message = sqlx::query_as::<_, OrderMessage>(
        "INSERT INTO order_messages (id, order_id, sender_id, body) VALUES ($1, $2, $3, $4)
         RETURNING id, order_id, sender_id, body, created_at",
    )
    .bind(uuid::Uuid::new_v4().to_string())
    .bind(&order_id)
    .bind(&current_user.id)
    .bind(body)
    .fetch_one(&state.pool)
    .await?;
    Ok(Json(message))
}

async fn require_order_participant(state: &AppState, order_id: &str, user_id: &str) -> Result<(), AppError> {
    let exists: Option<String> = sqlx::query_scalar(
        "SELECT id FROM orders WHERE id = $1 AND (buyer_id = $2 OR provider_id = $2)",
    )
    .bind(order_id)
    .bind(user_id)
    .fetch_optional(&state.pool)
    .await?;
    if exists.is_some() { Ok(()) } else { Err(AppError::NotFound) }
}

async fn require_provider(state: &AppState, user: &CurrentUser) -> Result<(), AppError> {
    if user.roles.iter().any(|r| r == "admin") {
        return Ok(());
    }
    let status: Option<String> = sqlx::query_scalar("SELECT provider_status FROM users WHERE id = $1")
        .bind(&user.id).fetch_optional(&state.pool).await?;
    if status.as_deref() == Some("approved") {
        Ok(())
    } else {
        Err(AppError::Unauthorized)
    }
}
