mod ai;
mod db;
mod error;
mod models;
mod routes;
mod state;

use axum::{
    routing::{get, post},
    Router,
};
use std::net::SocketAddr;
use tower_http::cors::CorsLayer;
use tower_http::trace::TraceLayer;

use state::AppState;

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt::init();

    let database_url = std::env::var("DATABASE_URL").expect("DATABASE_URL must be set");
    let jwt_secret = std::env::var("JWT_SECRET").unwrap_or_else(|_| "dev-secret".to_string());
    let public_url = routes::auth::public_base_url();
    if public_url.starts_with("https://") && jwt_secret.len() < 32 {
        panic!("Production JWT_SECRET must contain at least 32 bytes");
    }
    let public_origin = url::Url::parse(&public_url).expect("APP_PUBLIC_URL must be a valid URL")
        .origin().ascii_serialization().parse::<axum::http::HeaderValue>().expect("APP_PUBLIC_URL origin must be valid");
    let admin_emails = std::env::var("ADMIN_EMAILS")
        .unwrap_or_default()
        .split(',')
        .map(|email| email.trim().to_lowercase())
        .filter(|email| !email.is_empty())
        .collect();
    let pool = db::create_pool(&database_url).await;
    let asset_dir = std::env::var("ASSET_DIR").unwrap_or_else(|_| "/app/data/assets".to_string()).into();
    tokio::fs::create_dir_all(&asset_dir).await.expect("asset directory must be writable");
    let allow_demo_ai = std::env::var("ALLOW_DEMO_AI").as_deref() == Ok("true");
    let ai_daily_limit = std::env::var("AI_DAILY_LIMIT").ok().and_then(|value| value.parse::<i64>().ok()).unwrap_or(5).clamp(1, 100);
    let state = AppState {
        pool, jwt_secret, admin_emails, ai_provider: ai::provider_from_env(), asset_dir,
        allow_demo_ai, ai_slots: std::sync::Arc::new(tokio::sync::Semaphore::new(1)), ai_daily_limit,
    };
    routes::ai::recover_interrupted_jobs(&state).await.unwrap_or_else(|_| panic!("interrupted AI jobs must be reconciled"));

    let app = Router::new()
        .route("/health", get(routes::health::health))
        .route("/auth/signup", post(routes::auth::signup))
        .route("/auth/login", post(routes::auth::login))
        .route("/auth/me", get(routes::auth::me))
        .route("/auth/session", post(routes::auth::migrate_session))
        .route("/auth/logout", post(routes::auth::logout))
        .route("/auth/google/status", get(routes::google_auth::status))
        .route("/auth/google/start", get(routes::google_auth::start))
        .route("/auth/google/callback", get(routes::google_auth::callback))
        .route("/admin/providers", get(routes::admin::list_pending_providers))
        .route("/admin/providers/:id/approve", post(routes::admin::approve_provider))
        .route("/admin/recommendation-controls", get(routes::admin::list_recommendation_controls))
        .route("/admin/recommendation-controls/:id", axum::routing::patch(routes::admin::update_recommendation_control))
        .route("/admin/image-reviews", get(routes::admin::list_image_reviews))
        .route("/admin/image-reviews/:id", axum::routing::patch(routes::admin::review_image))
        .route("/waitlist", post(routes::public::join_waitlist))
        .route("/categories", get(routes::catalog::list_categories))
        .route("/assets/:id", get(routes::assets::get_asset))
        .route("/designs/:id", get(routes::catalog::get_design))
        .route(
            "/designs",
            get(routes::catalog::list_designs).post(routes::catalog::create_design)
                .layer(axum::extract::DefaultBodyLimit::max(8 * 1_048_576)),
        )
        .route("/ai/jobs", post(routes::ai::create_job))
        .route("/ai/status", get(routes::ai::status))
        .route("/ai/jobs/:id", get(routes::ai::get_job))
        .route("/providers/onboard", post(routes::commerce::onboard_provider))
        .route("/offerings", get(routes::commerce::list_offerings).post(routes::commerce::create_offering))
        .route("/offerings/:id/orders", post(routes::commerce::create_order))
        .route("/orders", get(routes::commerce::list_my_orders))
        .route("/orders/:id", axum::routing::patch(routes::commerce::update_order))
        .route("/orders/:id/messages", get(routes::commerce::list_messages).post(routes::commerce::create_message))
        .route("/designs/:id/like", post(routes::social::toggle_like))
        .route("/designs/:id/interactions", get(routes::social::get_interactions))
        .route("/designs/:id/save", post(routes::social::toggle_save))
        .route("/designs/:id/visibility", axum::routing::patch(routes::social::set_design_visibility))
        .route("/designs/:id/purchase", post(routes::credits::purchase_design))
        .route("/credits/balance", get(routes::credits::credit_balance))
        .route("/credits/topup", post(routes::credits::topup_credits))
        .route("/users/:username/follow", get(routes::social::get_follow_status).post(routes::social::toggle_follow).delete(routes::social::unfollow_user))
        .route("/users/recommended", get(routes::social::recommended_users))
        .route("/feed/following", get(routes::social::following_feed))
        .route("/notifications", get(routes::notifications::list_notifications))
        .route("/notifications/:id/read", axum::routing::patch(routes::notifications::mark_read))
        .route("/notifications/read-all", axum::routing::patch(routes::notifications::mark_all_read))
        .route("/profiles/:username", get(routes::profile::get_profile))
        .route("/profiles/me", axum::routing::patch(routes::profile::update_my_profile))
        .route("/profiles/me/followers", get(routes::profile::list_my_followers))
        .route("/profiles/me/following", get(routes::profile::list_my_following))
        .route("/profiles/me/saved", get(routes::social::list_my_saved))
        .route("/me/state/:key", get(routes::user_state::get_state).put(routes::user_state::put_state))
        .with_state(state)
        .layer(CorsLayer::new()
            .allow_origin(public_origin)
            .allow_methods([axum::http::Method::GET, axum::http::Method::POST, axum::http::Method::PUT, axum::http::Method::PATCH, axum::http::Method::DELETE])
            .allow_headers([axum::http::header::AUTHORIZATION, axum::http::header::CONTENT_TYPE, axum::http::HeaderName::from_static("x-pdos-session")])
            .allow_credentials(true))
        .layer(TraceLayer::new_for_http());

    let port: u16 = std::env::var("PORT")
        .ok()
        .and_then(|p| p.parse().ok())
        .unwrap_or(4100);
    let addr = SocketAddr::from(([0, 0, 0, 0], port));

    tracing::info!("core-api listening on {addr}");
    let listener = tokio::net::TcpListener::bind(addr).await.unwrap();
    axum::serve(listener, app).await.unwrap();
}
