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
    let admin_emails = std::env::var("ADMIN_EMAILS")
        .unwrap_or_default()
        .split(',')
        .map(|email| email.trim().to_lowercase())
        .filter(|email| !email.is_empty())
        .collect();
    let pool = db::create_pool(&database_url).await;
    let state = AppState { pool, jwt_secret, admin_emails, ai_provider: ai::provider_from_env() };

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
        .route("/waitlist", post(routes::public::join_waitlist))
        .route("/categories", get(routes::catalog::list_categories))
        .route(
            "/designs",
            get(routes::catalog::list_designs).post(routes::catalog::create_design),
        )
        .route("/ai/jobs", post(routes::ai::create_job))
        .route("/ai/jobs/:id", get(routes::ai::get_job))
        .route("/providers/onboard", post(routes::commerce::onboard_provider))
        .route("/offerings", get(routes::commerce::list_offerings).post(routes::commerce::create_offering))
        .route("/offerings/:id/orders", post(routes::commerce::create_order))
        .route("/orders", get(routes::commerce::list_my_orders))
        .route("/orders/:id", axum::routing::patch(routes::commerce::update_order))
        .route("/orders/:id/messages", get(routes::commerce::list_messages).post(routes::commerce::create_message))
        .route("/designs/:id/like", post(routes::social::toggle_like))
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
        .layer(CorsLayer::permissive())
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
