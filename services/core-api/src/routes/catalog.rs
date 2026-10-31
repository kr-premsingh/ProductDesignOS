use axum::{
    extract::{Path, Query, State},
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

pub(crate) const DESIGN_VISIBILITY_SQL: &str = "d.visibility = 'public' OR d.owner_id = $2
            OR (EXISTS(SELECT 1 FROM user_roles WHERE user_id=$2 AND role='admin') AND EXISTS(SELECT 1 FROM design_moderation WHERE design_id=d.id AND status='pending'))
            OR EXISTS(SELECT 1 FROM purchases p WHERE p.design_id = d.id AND p.buyer_id = $2)
            OR (d.visibility = 'followers' AND EXISTS(
                SELECT 1 FROM follows f WHERE f.followed_id = d.owner_id AND f.follower_id = $2))";

pub(crate) async fn visible_design(state: &AppState, id: &str, user_id: Option<&str>) -> Result<Design, AppError> {
    let query = format!("SELECT d.id, d.owner_id, d.category_id, d.source_type, d.title, d.asset_url, d.prompt, d.visibility, d.tags, d.created_at
         FROM designs d WHERE d.id = $1 AND ({DESIGN_VISIBILITY_SQL})");
    sqlx::query_as::<_, Design>(&query).bind(id).bind(user_id).fetch_optional(&state.pool).await?.ok_or(AppError::NotFound)
}

pub async fn get_design(State(state): State<AppState>, Path(id): Path<String>, user: Option<CurrentUser>) -> Result<Json<Design>, AppError> {
    Ok(Json(visible_design(&state, &id, user.as_ref().map(|user| user.id.as_str())).await?))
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
) -> Result<Json<super::moderation::PublicationResponse>, AppError> {
    let asset_url = payload.asset_url.trim();
    let valid_data_image = ["data:image/png;base64,", "data:image/jpeg;base64,", "data:image/webp;base64,"]
        .iter()
        .any(|prefix| asset_url.starts_with(prefix));
    if !valid_data_image || asset_url.len() > crate::routes::assets::MAX_UPLOAD_BYTES.div_ceil(3) * 4 + 32 {
        return Err(AppError::BadRequest("upload a PNG, JPEG, or WebP file up to 5 MB so it can be screened".to_string()));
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

    let stored_asset=crate::routes::assets::store_upload(&state,&id,asset_url).await?;
    let assessment=if visibility=="private" {None} else {Some(super::moderation::assess(&state,&id,&stored_asset).await?)};
    if let Some(result)=&assessment {
        if result.status=="rejected" {
            let _=tokio::fs::remove_file(state.asset_dir.join(&id)).await;
            return Err(AppError::BadRequest(result.reason.clone()));
        }
    }
    let effective_visibility=if assessment.as_ref().is_some_and(|result| result.status!="approved") {"private"} else {visibility};
    let mut tx=state.pool.begin().await?;

    let design = sqlx::query_as::<_, Design>(
        "INSERT INTO designs (id, owner_id, category_id, source_type, title, asset_url, prompt, visibility, tags)
         VALUES ($1, $2, $3, 'upload', $4, $5, $6, $7, $8)
         RETURNING id, owner_id, category_id, source_type, title, asset_url, prompt, visibility, tags, created_at",
    )
    .bind(&id)
    .bind(&current_user.id)
    .bind(&category_id)
    .bind(&payload.title)
    .bind(&stored_asset)
    .bind(&payload.prompt)
    .bind(effective_visibility)
    .bind(&tags)
    .fetch_one(&mut *tx)
    .await?;
    if let Some(result)=&assessment { super::moderation::record(&mut tx,&id,visibility,result).await?; }
    if effective_visibility!="private" {super::notifications::notify_owner(&mut tx,&current_user.id,"design_published",&id).await?;}
    tx.commit().await?;

    if effective_visibility != "private" {
        crate::routes::social::notify_followers_about_design(&state, &current_user.id, &design.id).await?;
    }

    Ok(Json(super::moderation::PublicationResponse {design,publication_status:assessment.map(|result|result.status).unwrap_or_else(||"private".to_string())}))
}
