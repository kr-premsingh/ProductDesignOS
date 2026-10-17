use axum::{
    extract::{Query, State},
    Json,
};
use serde::Deserialize;

use crate::{
    error::AppError,
    models::{Category, CreateDesignPayload, Design},
    routes::auth::CurrentUser,
    state::AppState,
};

pub async fn list_categories(State(state): State<AppState>) -> Result<Json<Vec<Category>>, AppError> {
    let categories = sqlx::query_as::<_, Category>(
        "SELECT id, slug, name, accent_color, allowed_fulfillment_types FROM categories ORDER BY name",
    )
    .fetch_all(&state.pool)
    .await?;
    Ok(Json(categories))
}

#[derive(Deserialize)]
pub struct ListDesignsQuery {
    pub category: Option<String>,
    pub limit: Option<i64>,
    pub offset: Option<i64>,
}

pub async fn list_designs(
    State(state): State<AppState>,
    Query(q): Query<ListDesignsQuery>,
) -> Result<Json<Vec<Design>>, AppError> {
    let limit = q.limit.unwrap_or(24).min(100);
    let offset = q.offset.unwrap_or(0);

    let designs = if let Some(slug) = q.category {
        sqlx::query_as::<_, Design>(
            "SELECT d.id, d.owner_id, d.category_id, d.source_type, d.title, d.asset_url, d.prompt, d.visibility, d.tags, d.created_at
             FROM designs d JOIN categories c ON c.id = d.category_id
             WHERE c.slug = $1 AND d.visibility = 'public'
             ORDER BY d.created_at DESC LIMIT $2 OFFSET $3",
        )
        .bind(slug)
        .bind(limit)
        .bind(offset)
        .fetch_all(&state.pool)
        .await?
    } else {
        sqlx::query_as::<_, Design>(
            "SELECT id, owner_id, category_id, source_type, title, asset_url, prompt, visibility, tags, created_at
             FROM designs WHERE visibility = 'public' ORDER BY created_at DESC LIMIT $1 OFFSET $2",
        )
        .bind(limit)
        .bind(offset)
        .fetch_all(&state.pool)
        .await?
    };

    Ok(Json(designs))
}

pub async fn create_design(
    State(state): State<AppState>,
    current_user: CurrentUser,
    Json(payload): Json<CreateDesignPayload>,
) -> Result<Json<Design>, AppError> {
    let asset_url = payload.asset_url.trim();
    let valid_data_image = ["data:image/png;base64,", "data:image/jpeg;base64,", "data:image/webp;base64,"]
        .iter()
        .any(|prefix| asset_url.starts_with(prefix));
    let valid_remote_image = asset_url.starts_with("https://") && asset_url.len() <= 2_048;
    if (!valid_data_image && !valid_remote_image) || asset_url.len() > 1_400_000 {
        return Err(AppError::BadRequest("upload a PNG, JPEG, or WebP image up to 1 MB, or provide an HTTPS image URL".to_string()));
    }
    if payload.title.as_deref().unwrap_or_default().trim().is_empty()
        || payload.title.as_deref().unwrap_or_default().trim().len() > 160
    {
        return Err(AppError::BadRequest("title must be between 1 and 160 characters".to_string()));
    }
    let visibility = payload.visibility.as_deref().unwrap_or("public");
    if !["public", "followers", "private"].contains(&visibility) {
        return Err(AppError::BadRequest("visibility must be public, followers, or private".to_string()));
    }

    let id = uuid::Uuid::new_v4().to_string();

    let category_id: Option<String> = if let Some(slug) = &payload.category_slug {
        sqlx::query_scalar::<_, String>("SELECT id FROM categories WHERE slug = $1")
            .bind(slug)
            .fetch_optional(&state.pool)
            .await?
    } else {
        None
    };

    if payload.category_slug.is_some() && category_id.is_none() {
        return Err(AppError::BadRequest("unknown category".to_string()));
    }

    let tags: Vec<String> = payload.tags.unwrap_or_default().into_iter()
        .map(|tag| tag.trim().to_lowercase())
        .filter(|tag| !tag.is_empty())
        .take(20)
        .map(|tag| tag.chars().take(40).collect())
        .collect();

    let design = sqlx::query_as::<_, Design>(
        "INSERT INTO designs (id, owner_id, category_id, source_type, title, asset_url, prompt, visibility, tags)
         VALUES ($1, $2, $3, 'upload', $4, $5, $6, $7, $8)
         RETURNING id, owner_id, category_id, source_type, title, asset_url, prompt, visibility, tags, created_at",
    )
    .bind(&id)
    .bind(&current_user.id)
    .bind(&category_id)
    .bind(&payload.title)
    .bind(asset_url)
    .bind(&payload.prompt)
    .bind(visibility)
    .bind(&tags)
    .fetch_one(&state.pool)
    .await?;

    if visibility != "private" {
        crate::routes::social::notify_followers_about_design(&state, &current_user.id, &design.id).await?;
    }

    Ok(Json(design))
}
