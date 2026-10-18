# Home Server Deployment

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
