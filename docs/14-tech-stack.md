# Tech Stack Decision

Confirms and elaborates the direction: **TypeScript on the frontend, Rust on the backend, WebAssembly (compiled from Rust) for heavy client-side compute, and Docker-first for every service.** This updates [05-architecture.md](05-architecture.md) and [13-repo-structure-target.md](13-repo-structure-target.md) with concrete technology choices; it doesn't change the module boundaries or data model already agreed there.

## Frontend

- **Next.js + TypeScript** (unchanged) — `apps/web`.
- **`packages/ui`** — shared tokens/components (unchanged).
- **WASM modules** (new) — compiled from Rust via `wasm-bindgen`/`wasm-pack`, published as a small package (e.g. `packages/vision-wasm`) and imported into `apps/web` like any other npm package. Used only where client-side compute is genuinely heavy — everything else stays plain TS/React for iteration speed.

### Concrete WASM use cases (why WASM, not just JS)

| Use case | Where it's used | Why WASM |
|---|---|---|
| Palette extraction / background-removal preview | Design Studio, before upload | Instant feedback, avoids an API round-trip and AI credit spend for a cheap operation |
| Vector/logo render and recolor engine | Design Studio (brand assets, posters, product graphics) | Live recolor/edit of SVG paths needs to feel instant while iterating on 3 variants |
| Print-ready export (SVG→CMYK-safe PNG/PDF, apparel mockup compositing) | "Make it real" export step | Canvas-heavy compositing done locally, keeps the API stateless and cheap |
| Moodboard/collage auto-layout (bin-packing) | Boards/portfolio export | Layout math is CPU-bound and has no reason to hit a server |
| Client-side perceptual hash / near-duplicate check | Upload flow | Cheap pre-filter before server-side moderation (doc 07) runs |
| (Stretch, post-pilot) tiny distilled model run fully in-browser via `candle` → wasm | Instant tagging | Only once proven valuable — not MVP |

Rule of thumb: reach for WASM only when profiling shows a real client-side CPU bottleneck or when sharing Rust types/logic (via `serde`) between server and browser removes real duplication — not by default for every feature.

## Backend

**Rust** is the sole product backend. The Node/Fastify MVP and TypeScript AI adapter have been retired; all product routes and provider selection live in `services/core-api`.

| Component | Tech | Why |
|---|---|---|
| Core API (`auth`, `catalog`, `commerce`, `social`, `trust` modules) | Rust + **Axum** (tokio, tower) | Modern idiomatic async framework; tower middleware ecosystem gives us auth/rate-limit/tracing layers for free |
| DB access | **SQLx** (async, compile-time query macros) | Used by the shipped Axum service; migrations are kept in `services/core-api/migrations` |
| Auth | `jsonwebtoken` + `argon2` crates | Same JWT-based approach as today, just in Rust |
| AI orchestration | Rust provider trait + `reqwest` adapters (stub and OpenAI image generation) | Same job API; real provider enabled by environment configuration |
| Async job queue | Redis + `apalis` crate (or Postgres-based `pgmq` later) | Matches the async AI-job pattern in doc 05 |
| Self-hosted AI (future, once volume justifies it) | `candle` (Rust-native ML) where model support allows; a Python/Triton sidecar as fallback, isolated behind the same `AIProvider` HTTP contract | Stays in the Rust ecosystem where possible without blocking on model support |
| API contract | Axum JSON routes | Web app uses same-origin `/core-api` rewrite |
| Realtime (order/job status, notifications) | Axum WebSockets | Avoids standing up a separate realtime service |
| Testing | `cargo test`, `insta` (snapshot tests), `testcontainers-rs` (real Postgres/Redis in CI) | |
| Object storage client | `aws-sdk-s3` (S3-compatible: R2/S3) | Matches doc 05 infra plan |

### Why Rust for the backend, trade-offs acknowledged

- **Pros:** performance/memory safety, one language spanning backend + WASM (share `serde` types between server and browser), lower long-run infra cost per request, a stronger type system for a system that's increasingly commerce/payments-adjacent (credits ledger, orders).
- **Cons:** slower initial dev velocity than TS for a team not yet fluent in Rust, smaller hiring pool, longer compile times.
- **Build:** `cargo-chef` provides Docker layer caching; the Linux container build is the supported compile path for Windows developers without the MSVC linker.

## Migration status

The migration is complete: `services/core-api` owns auth, catalog, AI jobs, social, credits, profiles, and marketplace routes. SQL migrations are under `services/core-api/migrations`; the legacy Node API and TypeScript AI service have been removed.

## Docker-first

- Every service ships its own `Dockerfile` — nothing is expected to run bare-metal for local dev.
- `infra/docker-compose.yml` is the source of truth for the full dev stack: `web`, `core-api`, `postgres`, and `redis`.
- One-click scripts (`scripts/dev-up.ps1` / `scripts/dev-up.sh`) build and start the stack; Postgres initializes from `services/core-api/migrations` on a fresh volume.
- `infra/prod` is the production Compose profile with Caddy TLS termination and the same Rust API.
