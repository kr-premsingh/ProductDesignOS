# Home Server Deployment

## Current Mac mini production

The active deployment is the Mac mini, Compose project `dooniq-mac`, behind Cloudflare Tunnel. The direct-IP Linux instructions below are for the previous hosting option, not the current Mac setup. Do not open additional internet-facing ports for local inference.

### Deploying the public-beta hardening changes

Apply migrations 009, 010, 013, 014, 015, and 016 before starting the new API against an existing database; production was previously missing the purchases/user-state tables. These schema migrations are idempotent and do not reseed the catalog. Keep production AI disabled until the native image server has been benchmarked on the Mac. Set a genuinely random JWT secret: the example value is not safe, even if it meets a length check. Rotate an example secret privately and expect existing sessions to require a fresh sign-in.

```sh
cd ~/ProductDesignOS
sh scripts/backup-prod.sh
docker compose -p dooniq-mac --env-file infra/prod/.env -f infra/prod/docker-compose.yml build moderation core-api web
docker compose -p dooniq-mac --env-file infra/prod/.env -f infra/prod/docker-compose.yml up -d --no-deps --wait --wait-timeout 300 moderation
docker compose -p dooniq-mac --env-file infra/prod/.env -f infra/prod/docker-compose.yml exec -T postgres \
  sh -c 'exec psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < services/core-api/migrations/009_purchases.sql
docker compose -p dooniq-mac --env-file infra/prod/.env -f infra/prod/docker-compose.yml exec -T postgres \
  sh -c 'exec psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < services/core-api/migrations/010_user_state.sql
docker compose -p dooniq-mac --env-file infra/prod/.env -f infra/prod/docker-compose.yml exec -T postgres \
  sh -c 'exec psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < services/core-api/migrations/013_session_revocation.sql
docker compose -p dooniq-mac --env-file infra/prod/.env -f infra/prod/docker-compose.yml exec -T postgres \
  sh -c 'exec psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < services/core-api/migrations/014_recommendation_exclusions.sql
docker compose -p dooniq-mac --env-file infra/prod/.env -f infra/prod/docker-compose.yml exec -T postgres \
  sh -c 'exec psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < services/core-api/migrations/015_image_moderation.sql
docker compose -p dooniq-mac --env-file infra/prod/.env -f infra/prod/docker-compose.yml exec -T postgres \
  sh -c 'exec psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < services/core-api/migrations/016_owner_notifications.sql
docker compose -p dooniq-mac --env-file infra/prod/.env -f infra/prod/docker-compose.yml up -d --no-deps core-api web
curl --fail https://dooniq.com/core-api/health
curl --fail https://dooniq.com/core-api/ai/status
```

The new `asset_data` volume stores uploaded/generated PNG/JPEG/WebP bytes. Do not use `down -v` in production. Existing inline images and remote URLs remain readable; the new store does not automatically rewrite the old catalog. Private file-backed images are authorized by the API, not exposed through a public static directory. Logout revokes all sessions for that account.

### Google-only production authentication

Keep `PASSWORD_AUTH_ENABLED=false` in the private production environment. The password signup/login endpoints reject requests before creating an account or session, and `/auth/google/status` advertises `password_enabled=false` so the UI displays only Google sign-in. Missing or failed method discovery never exposes password forms. Local development and the isolated CI stack explicitly enable password fixtures; never use that override in production.

### Admin recommendation exclusions

Migration 014 stores exclusion flags/reasons with the updating admin and timestamp. Admins see search, pagination, reason selection, and exclusion checkboxes at the bottom of their own profile only; the owner check uses the immutable user ID. Other profiles and non-admin viewers do not fetch or render that list.

`GET /admin/recommendation-controls` and `PATCH /admin/recommendation-controls/:id` require current database-backed admin permissions and return private, no-store responses. Cookie writes use the existing origin checks. Normal recommendations filter excluded IDs server-side; renaming a handle cannot bypass an exclusion. Exclusion does not delete the account or hide its public profile.

Grant production admin only after confirming the account's verified Google identity, and include its email in private `ADMIN_EMAILS` for subsequent verified sign-ins. Never grant admin through password signup, profile fields, or client-side role claims. Mark future test accounts excluded with the `Test account` reason; do not infer that real people are test users from their names. Refresh the admin's profile after a role grant to reload the authenticated user roles.

### Publication screening

Uploads accept PNG/JPEG/WebP files up to 5 MiB. New publications require immutable stored bytes, not mutable remote URLs. The private CPU classifier uses pinned Falconsai weights; it retains no uploads and makes no external inference requests. Scores at or below 0.10 pass automatically, scores above 0.10 require review, and scores at or above 0.85 are blocked. Invalid images are rejected; unavailable or uncertain screening keeps the design private for admin approval. This probabilistic detector is not a guarantee of safety and does not retroactively screen the legacy catalog.

The review queue appears only at the bottom of an admin's own profile. Decisions require current database admin permissions and matching pending image bytes. Withdrawal cancels the request/approval; resubmission is screened again. Migration 015 stores review decisions, and migration 016 adds deduplicated owner inbox events for completed generation and successful publication.

### Mobile and advertising

Studio history uses a bounded, keyboard-accessible mobile sheet. Welcome messages describe the initial 50 credits and normal five-generation daily limit, not a daily credit refill. The install card, mascot icons, and public offline fallback provide PWA support. The service worker caches only the public offline page and app icons, never API responses, profiles, or private images.

The shared layout loads Google AdSense publisher `ca-pub-2740152924211240` asynchronously from the document head. No ad placements are inserted by this change. Configure AdSense approval, any legally required consent/CMP, and private/admin review page exclusions before enabling Auto ads.

### Local image generation

GitHub Copilot Pro is a coding subscription, not the app's inference service. Ollama/text models alone do not provide image generation. The local adapter supports the OpenAI-compatible PNG API documented by [stable-diffusion.cpp](https://github.com/leejet/stable-diffusion.cpp/tree/master/examples/server).

Production now uses the native Metal server on the M5 Pro/24 GB Mac. The exact source revision and model checksums are recorded in `local-image-models.json`: FLUX.1-schnell Q4_0, T5 Q5_K_M, CLIP-L, and the matching FLUX VAE. All selected repositories declare Apache-2.0; the public VAE file was also matched by SHA-256 to the original publisher's VAE.

Measured at 512x512, four Euler steps, diffusion on Metal and encoders/VAE on CPU: three standalone images took 37.3s, 35.5s, and 36.1s (108.8s total). A real production Studio job completed three private PNGs in 112.9s, persisted history, and charged exactly one credit. The backend reports about 10.2 GB of parameter memory; system memory free percentage was 39% after generation. These are small-beta measurements, not a concurrent-user capacity guarantee.

Run inference natively on macOS for Metal acceleration, not inside the Linux API container. Reproduce the build on the Mac:

```sh
git clone --recursive https://github.com/leejet/stable-diffusion.cpp ~/stable-diffusion.cpp
cd ~/stable-diffusion.cpp
git checkout c6dfa9def12fd0cb36ac7149ba30a75792bedbf0
git submodule update --init --recursive
cmake -S . -B build -DSD_METAL=ON -DSD_SERVER_BUILD_FRONTEND=OFF -DSD_WEBP=OFF -DSD_WEBM=OFF -DCMAKE_BUILD_TYPE=Release
cmake --build build --config Release
./build/bin/sd-server --help
cd ~/ProductDesignOS
sh scripts/download-local-ai-mac.sh
sh scripts/run-local-image-server-mac.sh
```

The downloader requires `jq` and verifies file sizes/hashes before use; CMake and jq are available through Homebrew. Keep models under `~/DooniqModels/flux-schnell`, outside Git. Run `sh scripts/benchmark-local-ai-mac.sh` against the private server to reproduce real PNG/pixel/latency checks; artifacts remain under `~/DooniqBenchmarks`. Rebenchmark after any source/model change. The API produces three sequential directions and imposes a 180-second timeout per provider call.

Keep the native server reachable only from the Mac/Docker private network. Do not publish its port through Cloudflare, Caddy, or router forwarding. Confirm `GET /v1/models` reports a loaded model and test `POST /v1/images/generations` from the API container's network before setting these private `.env` values:

```text
AI_PROVIDER=local
LOCAL_IMAGE_API_URL=http://host.docker.internal:1234
AI_DAILY_LIMIT=5
```

Never set `ALLOW_DEMO_AI=true` in production. The public beta requires verified Google accounts for generation. A configured endpoint is not a proof that the server/model is healthy: perform a real generation, check refund behavior on failure, and benchmark it under the web/database load before inviting users. Reference-image conditioning is not implemented by this text-to-image adapter yet.

The deployed API now probes loaded-model readiness before reporting Studio available or charging credits. If the model is warming up or unavailable, it rejects without charging. One job is active at a time; there is no waiting queue, and other submissions receive a busy response. Five jobs per verified account per rolling 24 hours are allowed; failed accepted attempts still count toward this limit. Three directions can be visually similar for a tightly constrained prompt, and output is not guaranteed to be print-ready or licensed for every proposed use.

Current database-backed admins bypass the daily quota and credit debit, but still require verified authentication, loaded-model readiness, and the same single active-job capacity limit. Role revocation removes the bypass immediately on subsequent requests.

### Model service operations

The managed user launch agent is `~/Library/LaunchAgents/com.dooniq.image-server.plist`. It uses `caffeinate` to prevent idle sleep while serving, restarts after failures, and logs privately under `~/Library/Logs/Dooniq/image-server.log`. The listener is `127.0.0.1:1234`; the API container reaches it through `host.docker.internal`. It is not routed through Caddy or Cloudflare.

```sh
launchctl print "gui/$(id -u)/com.dooniq.image-server"
launchctl kickstart -k "gui/$(id -u)/com.dooniq.image-server"
curl --fail http://127.0.0.1:1234/v1/models
curl --fail https://dooniq.com/core-api/ai/status
```

Only prepare/activate an agent after stopping any temporary server using port 1234:

```sh
sh scripts/prepare-local-ai-agent-mac.sh
launchctl bootstrap "gui/$(id -u)" ~/Library/LaunchAgents/com.dooniq.image-server.plist
```

This is a login-session agent, not a root boot daemon. After a reboot, the Mac user must log in and Docker Desktop must be running; automatic password login was not configured. Do not add another large resident text model without measuring memory pressure alongside the image model. To disable Studio, set `AI_PROVIDER=disabled` privately in `infra/prod/.env` and run the existing Compose `up -d --no-deps core-api` command. To stop the native service, use `launchctl bootout "gui/$(id -u)/com.dooniq.image-server"`.

This first worker implementation requires a single `core-api` instance: its generation semaphore and startup job recovery are not a distributed queue. Do not scale it or run another API against the production database concurrently. Add database-backed worker leases before a multi-instance deployment.

### Backup and recovery gate

Run `sh scripts/backup-prod.sh` on the Mac. It creates a private PostgreSQL custom dump, an image archive, and SHA-256 checksums under `~/DooniqBackups`, outside Git. Container names and backup destination can be overridden with `PDOS_POSTGRES_CONTAINER`, `PDOS_API_CONTAINER`, and `PDOS_BACKUP_ROOT` for isolated tests.

Before public beta, schedule it daily, copy backups to private off-machine storage, and restore into an isolated database/asset directory. Verify checksum files, database row counts, and referenced images. A Docker volume or another folder on the Mac is not an off-machine backup. Backups contain personal data; restrict access and encrypt the off-machine copy. Do not restore over production without an explicit recovery plan.

This production profile serves two sites behind Caddy on a Linux home server. Caddy terminates HTTPS automatically through Let's Encrypt and routes:


## Server Prerequisites

1. Install Docker and Docker Compose on the Linux server.
2. Make sure ports `80` and `443` are reachable from the internet.
3. **Add swap (recommended for ≤ 8 GB RAM):** building the Next.js image on the server can spike memory. A 4 GB swapfile makes builds reliable on a small machine:

   ```bash
   sudo fallocate -l 4G /swapfile
   sudo chmod 600 /swapfile
   sudo mkswap /swapfile
   sudo swapon /swapfile
   echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
   ```

   (If builds are still tight, build images on another machine with `docker compose build` + `docker save`, or switch the deploy workflow to build-and-push to a registry and `docker compose pull` on the server.)
4. In Cloudflare DNS, create records for both domains:
  - `A` record: `productdesignos.com` / `@` -> your home server public IP
  - `A` record: `dooniq.com` / `@` -> your home server public IP
  - optional `CNAME` records: `www` -> `@` for each domain
  - keep records **DNS only** while Caddy obtains its first Let's Encrypt certificate; you may enable Cloudflare proxy afterward.
5. If the server is behind a router, forward ports `80` and `443` to the server.

## First Deploy

Clone the GitHub repo onto the server:

```bash
mkdir -p /opt/productdesignos
git clone <your-github-repo-url> /opt/productdesignos
cd /opt/productdesignos/infra/prod
cp .env.example .env
```

Edit `.env` with your real domain, email, and secrets, then run:

```bash
docker compose --env-file .env up -d --build
```

## Google sign-in

Create an OAuth client in Google Cloud with application type **Web application**. Add this authorized redirect URI:

```text
https://dooniq.com/core-api/auth/google/callback
```

Set `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET` in `infra/prod/.env`, keep `APP_PUBLIC_URL=https://dooniq.com`, then rebuild `core-api` and `web`. The app uses the authorization-code flow with PKCE; Google credentials belong only in the server environment, never in the browser bundle or Git.

## Upgrading from the pre-core-api version

Postgres init scripts only run on a **fresh** volume, so the newer migrations don't apply automatically on an existing server. Apply them once manually (with the stack running):

```bash
cd /opt/productdesignos
docker compose --env-file infra/prod/.env -f infra/prod/docker-compose.yml up -d postgres
docker compose --env-file infra/prod/.env -f infra/prod/docker-compose.yml exec -T postgres \
  psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" < services/core-api/migrations/002_catalog.sql
docker compose --env-file infra/prod/.env -f infra/prod/docker-compose.yml exec -T postgres \
  psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" < services/core-api/migrations/003_auth.sql
docker compose --env-file infra/prod/.env -f infra/prod/docker-compose.yml exec -T postgres \
  psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" < services/core-api/migrations/004_ai_jobs.sql
docker compose --env-file infra/prod/.env -f infra/prod/docker-compose.yml exec -T postgres \
  psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" < services/core-api/migrations/005_social.sql
docker compose --env-file infra/prod/.env -f infra/prod/docker-compose.yml exec -T postgres \
  psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" < services/core-api/migrations/006_marketplace.sql
docker compose --env-file infra/prod/.env -f infra/prod/docker-compose.yml exec -T postgres \
  psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" < services/core-api/migrations/007_order_messages.sql
docker compose --env-file infra/prod/.env -f infra/prod/docker-compose.yml exec -T postgres \
  psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" < services/core-api/migrations/008_launch_catalog.sql
docker compose --env-file infra/prod/.env -f infra/prod/docker-compose.yml exec -T postgres \
  psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" < services/core-api/migrations/009_purchases.sql
docker compose --env-file infra/prod/.env -f infra/prod/docker-compose.yml exec -T postgres \
  psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" < services/core-api/migrations/010_user_state.sql
docker compose --env-file infra/prod/.env -f infra/prod/docker-compose.yml exec -T postgres \
  psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" < services/core-api/migrations/011_notifications.sql
docker compose --env-file infra/prod/.env -f infra/prod/docker-compose.yml exec -T postgres \
  psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" < services/core-api/migrations/012_oauth_accounts.sql
docker compose --env-file infra/prod/.env -f infra/prod/docker-compose.yml up -d --build
```

(skip the `psql` steps if the database is already migrated, or set `POSTGRES_USER`/`POSTGRES_DB` inline from your `.env` if your shell doesn't expand them).

## GitHub Actions Secrets

Add these repository secrets in GitHub:


After the first server clone and `.env` setup, the deploy workflow will pull the latest code and run Docker Compose.
