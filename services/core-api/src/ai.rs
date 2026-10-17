use serde::Serialize;

/// One generated variant produced by an AI job.
#[derive(Serialize, Clone)]
pub struct GeneratedVariant {
    pub title: String,
    pub rationale: String,
    /// Fully-formed asset reference: an `http(s)://` image URL (hosted providers)
    /// or a raw SVG document (local/stub providers) that callers data-URI encode.
    pub asset: String,
}

/// AI generation provider (docs/07). Hosted open-weight APIs plug in here later —
/// callers stay unchanged; only the adapter implementation swaps.
#[async_trait::async_trait]
pub trait AIProvider: Send + Sync {
    fn name(&self) -> &'static str;
    async fn remix(&self, prompt: &str) -> Result<Vec<GeneratedVariant>, String>;
}

/// Deterministic zero-cost provider so the full job pipeline is testable
/// without any API keys (same spirit as the old services/ai stub).
pub struct StubProvider;

const PALETTES: [[&str; 3]; 4] = [
    ["#00E5FF", "#FF4DA6", "#0B0F14"],
    ["#A7F3D0", "#93C5FD", "#111827"],
    ["#F7C948", "#F7F8FA", "#0B0F14"],
    ["#F7F8FA", "#9AA3B2", "#0B0F14"],
];

fn hash_prompt(prompt: &str) -> usize {
    prompt.bytes().fold(0usize, |acc, b| acc.wrapping_add(b as usize))
}

fn variant_svg(index: usize, colors: [&str; 3], seed: usize) -> String {
    let (accent, secondary, bg) = (colors[0], colors[1], colors[2]);
    let r = 48i32 - (index as i32 * 6) - ((seed % 8) as i32);
    format!(
        r#"<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 144 144"><rect width="144" height="144" rx="24" fill="{bg}"/><circle cx="72" cy="72" r="{r}" fill="{accent}"/><circle cx="{cx}" cy="{cy}" r="14" fill="{secondary}" opacity="0.78"/></svg>"#,
        bg = bg,
        r = r.max(24),
        accent = accent,
        secondary = secondary,
        cx = 30 + ((seed + index * 12) % 40),
        cy = 30 + ((seed + index * 8) % 32)
    )
}

#[async_trait::async_trait]
impl AIProvider for StubProvider {
    fn name(&self) -> &'static str {
        "stub"
    }

    async fn remix(&self, prompt: &str) -> Result<Vec<GeneratedVariant>, String> {
        let seed = hash_prompt(prompt);
        let palette = PALETTES[seed % PALETTES.len()];
        let titles = ["Signal Mark", "Orbit Badge", "Signature Glyph"];
        Ok((0..3)
            .map(|i| GeneratedVariant {
                title: titles[i].to_string(),
                rationale: format!("Variant {} derived from \"{}\" — distinct direction, same brief.", i + 1, prompt),
                asset: variant_svg(i, palette, seed),
            })
            .collect())
    }
}

/// OpenAI image generation (gpt-image-1). One image per direction prompt so a
/// job returns three genuinely distinct visual directions.
pub struct OpenAiProvider {
    api_key: String,
    client: reqwest::Client,
    model: String,
}

#[derive(serde::Deserialize)]
struct ImagesResponse {
    data: Vec<ImageDatum>,
}

#[derive(serde::Deserialize)]
struct ImageDatum {
    url: Option<String>,
    b64_json: Option<String>,
}

const DIRECTIONS: [(&str, &str); 3] = [
    ("Bold Statement", "confident composition, strong focal point, high contrast"),
    ("Quiet Editorial", "restrained palette, generous negative space, editorial typography feel"),
    ("Expressive Remix", "playful, unexpected color pairing, layered textures"),
];

impl OpenAiProvider {
    pub fn from_env() -> Option<Self> {
        let api_key = std::env::var("OPENAI_API_KEY").ok().filter(|k| !k.is_empty())?;
        let model = std::env::var("OPENAI_IMAGE_MODEL").unwrap_or_else(|_| "gpt-image-1".to_string());
        Some(Self {
            api_key,
            client: reqwest::Client::new(),
            model,
        })
    }

    async fn generate_image(&self, prompt: &str) -> Result<String, String> {
        let res = self
            .client
            .post("https://api.openai.com/v1/images/generations")
            .bearer_auth(&self.api_key)
            .json(&serde_json::json!({
                "model": self.model,
                "prompt": prompt,
                "n": 1,
                "size": "1024x1024"
            }))
            .send()
            .await
            .map_err(|e| format!("openai request failed: {e}"))?;

        if !res.status().is_success() {
            let status = res.status();
            let body = res.text().await.unwrap_or_default();
            return Err(format!("openai error {status}: {}", &body[..body.len().min(300)]));
        }

        let parsed: ImagesResponse = res.json().await.map_err(|e| format!("openai parse failed: {e}"))?;
        let datum = parsed.data.into_iter().next().ok_or("openai returned no images")?;
        if let Some(url) = datum.url {
            Ok(url)
        } else if let Some(b64) = datum.b64_json {
            Ok(format!("data:image/png;base64,{b64}"))
        } else {
            Err("openai image had neither url nor b64_json".to_string())
        }
    }
}

#[async_trait::async_trait]
impl AIProvider for OpenAiProvider {
    fn name(&self) -> &'static str {
        "openai"
    }

    async fn remix(&self, prompt: &str) -> Result<Vec<GeneratedVariant>, String> {
        let mut variants = Vec::with_capacity(DIRECTIONS.len());
        for (title, direction) in DIRECTIONS {
            let full_prompt = format!(
                "Design work for a marketplace listing. Brief: {prompt}. Direction: {direction}. Clean, production-ready, no watermark."
            );
            let asset = self.generate_image(&full_prompt).await?;
            variants.push(GeneratedVariant {
                title: title.to_string(),
                rationale: format!("A {direction} take on \"{prompt}\"."),
                asset,
            });
        }
        Ok(variants)
    }
}

/// Provider selection: AI_PROVIDER=openai with OPENAI_API_KEY set uses real image
/// generation; anything else falls back to the zero-cost stub.
pub fn provider_from_env() -> std::sync::Arc<dyn AIProvider> {
    if std::env::var("AI_PROVIDER").as_deref() == Ok("openai") {
        if let Some(provider) = OpenAiProvider::from_env() {
            tracing::info!("ai provider: openai ({})", provider.model);
            return std::sync::Arc::new(provider);
        }
        tracing::warn!("AI_PROVIDER=openai but OPENAI_API_KEY missing — falling back to stub");
    }
    std::sync::Arc::new(StubProvider)
}

