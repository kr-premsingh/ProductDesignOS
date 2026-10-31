use axum::{
    extract::{Path, State},
    http::{header, HeaderValue},
    response::{IntoResponse, Response},
};
use base64::{engine::general_purpose::STANDARD, Engine};

use crate::{error::AppError, routes::auth::CurrentUser, state::AppState};

pub const MAX_UPLOAD_BYTES: usize = 5 * 1_048_576;
pub const MAX_GENERATED_BYTES: usize = 8 * 1_048_576;

fn image_mime(bytes: &[u8]) -> Result<&'static str, AppError> {
    match infer::get(bytes).map(|kind| kind.mime_type()) {
        Some(mime @ ("image/png" | "image/jpeg" | "image/webp")) => Ok(mime),
        _ => Err(AppError::BadRequest("asset must contain a PNG, JPEG, or WebP image".to_string())),
    }
}

pub async fn store_data_image(state: &AppState, id: &str, asset: &str, limit: usize) -> Result<String, AppError> {
    let (metadata, encoded) = asset.split_once(',')
        .ok_or_else(|| AppError::BadRequest("invalid image data".to_string()))?;
    if encoded.len() > limit.div_ceil(3) * 4 {
        return Err(AppError::BadRequest("image exceeds the size limit".to_string()));
    }
    let bytes = STANDARD.decode(encoded)
        .map_err(|_| AppError::BadRequest("invalid base64 image".to_string()))?;
    let mime = image_mime(&bytes)?;
    if metadata != format!("data:{mime};base64") {
        return Err(AppError::BadRequest("image content does not match its declared type".to_string()));
    }
    store_image(state, id, &bytes, limit).await
}

pub async fn store_image(state: &AppState, id: &str, bytes: &[u8], limit: usize) -> Result<String, AppError> {
    uuid::Uuid::parse_str(id).map_err(|_| AppError::BadRequest("invalid asset identifier".to_string()))?;
    image_mime(bytes)?;
    if bytes.len() > limit {
        return Err(AppError::BadRequest("image exceeds the size limit".to_string()));
    }
    let pending = state.asset_dir.join(format!("{id}.pending"));
    let destination = state.asset_dir.join(id);
    let result = async {
        tokio::fs::write(&pending, bytes).await?;
        tokio::fs::rename(&pending, &destination).await
    }.await;
    if let Err(error) = result {
        tracing::error!(%error, "asset persistence failed");
        let _ = tokio::fs::remove_file(pending).await;
        return Err(AppError::Unavailable("image storage is unavailable; please retry".to_string()));
    }
    Ok(format!("/core-api/assets/{id}"))
}

pub async fn store_upload(state: &AppState, id: &str, asset: &str) -> Result<String, AppError> {
    store_data_image(state, id, asset, MAX_UPLOAD_BYTES).await
}

pub async fn get_asset(
    State(state): State<AppState>,
    Path(id): Path<String>,
    current_user: Option<CurrentUser>,
) -> Result<Response, AppError> {
    uuid::Uuid::parse_str(&id).map_err(|_| AppError::NotFound)?;
    let user_id = current_user.as_ref().map(|user| user.id.as_str());
    crate::routes::catalog::visible_design(&state, &id, user_id).await?;
    let bytes = tokio::fs::read(state.asset_dir.join(&id)).await.map_err(|error| {
        if error.kind() == std::io::ErrorKind::NotFound { AppError::NotFound }
        else {
            tracing::error!(%error, "asset read failed");
            AppError::Unavailable("image storage is unavailable".to_string())
        }
    })?;
    let mime = image_mime(&bytes)?;
    let mut response = bytes.into_response();
    response.headers_mut().insert(header::CONTENT_TYPE, HeaderValue::from_static(mime));
    response.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("private, no-store"));
    response.headers_mut().insert(header::X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff"));
    Ok(response)
}