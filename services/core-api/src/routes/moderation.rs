use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use crate::{error::AppError, models::Design, state::AppState};

#[derive(Serialize)]
pub struct PublicationResponse {
    #[serde(flatten)]
    pub design: Design,
    pub publication_status: String,
}

pub struct Assessment {
    pub status: String,
    pub hash: String,
    pub score: Option<f64>,
    pub reason: String,
    pub previous_status: Option<String>,
}

#[derive(Deserialize)]
struct Screening { valid_image: bool, nsfw_score: Option<f64> }

pub async fn immutable_bytes(state: &AppState, id: &str, asset: &str) -> Result<Vec<u8>, AppError> {
    uuid::Uuid::parse_str(id).map_err(|_| AppError::BadRequest("Upload an image file before publishing.".to_string()))?;
    if asset != format!("/core-api/assets/{id}") { return Err(AppError::BadRequest("Publication requires an uploaded PNG, JPEG, or WebP file for screening.".to_string())); }
    let path=state.asset_dir.join(id);
    let size=tokio::fs::metadata(&path).await.map_err(|_| AppError::Unavailable("Stored image could not be read.".to_string()))?.len();
    if size > super::assets::MAX_GENERATED_BYTES as u64 { return Err(AppError::BadRequest("Stored image is too large.".to_string())); }
    tokio::fs::read(path).await.map_err(|_| AppError::Unavailable("Stored image could not be read.".to_string()))
}

pub async fn assess(state: &AppState, id: &str, asset: &str) -> Result<Assessment, AppError> {
    let bytes=immutable_bytes(state,id,asset).await?;
    let hash=format!("{:x}",Sha256::digest(&bytes));
    let existing=sqlx::query_as::<_, (String,String,Option<f64>,String)>("SELECT status,asset_sha256,nsfw_score,reason FROM design_moderation WHERE design_id=$1")
        .bind(id).fetch_optional(&state.pool).await?;
    let previous_status=existing.as_ref().map(|row|row.0.clone());
    if let Some((status,previous_hash,score,reason))=existing {
        if previous_hash==hash && matches!(status.as_str(),"approved"|"pending"|"rejected") { return Ok(Assessment {status,hash,score,reason,previous_status}); }
    }
    let pending=|| Assessment {status:"pending".to_string(),hash:hash.clone(),score:None,reason:"Image screening unavailable; admin review required.".to_string(),previous_status:previous_status.clone()};
    let Ok(endpoint)=std::env::var("MODERATION_URL") else { return Ok(pending()); };
    let client=reqwest::Client::builder().timeout(std::time::Duration::from_secs(15)).build()
        .map_err(|_| AppError::Unavailable("Image screening unavailable.".to_string()))?;
    let Ok(response)=client.post(endpoint).header("Content-Type","application/octet-stream").body(bytes).send().await else { return Ok(pending()); };
    if !response.status().is_success() { return Ok(pending()); }
    let Ok(screening)=response.json::<Screening>().await else { return Ok(pending()); };
    if !screening.valid_image { return Ok(Assessment {status:"rejected".to_string(),hash,score:None,reason:"Image could not be safely decoded.".to_string(),previous_status}); }
    let Some(score)=screening.nsfw_score.filter(|score| score.is_finite() && (0.0..=1.0).contains(score)) else { return Ok(pending()); };
    let (status,reason)=if score>=0.85 {("rejected","Adult-content screening blocked this image.")}
        else if score>0.10 {("pending","Uncertain image screening; admin review required.")}
        else {("approved","Automated image screening passed.")};
    Ok(Assessment {status:status.to_string(),hash,score:Some(score),reason:reason.to_string(),previous_status})
}

pub async fn record(tx: &mut sqlx::Transaction<'_,sqlx::Postgres>, id: &str, visibility: &str, assessment: &Assessment) -> Result<(),AppError> {
    let current=sqlx::query_scalar::<_,String>("SELECT status FROM design_moderation WHERE design_id=$1 FOR UPDATE")
        .bind(id).fetch_optional(&mut **tx).await?;
    if current!=assessment.previous_status {return Err(AppError::Conflict("The submission changed while screening. Please retry.".to_string()));}
    sqlx::query("INSERT INTO design_moderation(design_id,requested_visibility,status,asset_sha256,nsfw_score,reason)
        VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT(design_id) DO UPDATE SET requested_visibility=EXCLUDED.requested_visibility,
        status=EXCLUDED.status,asset_sha256=EXCLUDED.asset_sha256,nsfw_score=EXCLUDED.nsfw_score,reason=EXCLUDED.reason,updated_at=now()")
        .bind(id).bind(visibility).bind(&assessment.status).bind(&assessment.hash).bind(assessment.score).bind(&assessment.reason)
        .execute(&mut **tx).await?;
    Ok(())
}