# Launch Checklist — Making Dooniq Real & Usable

Status as of 2026-11-01. Public-beta hardening, branding, and real local image generation are deployed on the Mac mini behind Cloudflare Tunnel. Studio requires verified accounts and permits five jobs per rolling day, one active job at a time. Google sign-in is configured; a fresh interactive Google sign-in still needs verification.

The deployed working-tree archive has SHA-256 `8ca34d3757649d5e6dc738028459d17b9056e7c1bf2e87f6cb2f6794795036df`. No release commit was created. Live checks passed for cookie signup, public/private uploads and detail reads, save persistence, mobile notifications, origin rejection, logout revocation, and disabled AI without charges. Disposable test accounts/designs were removed and the existing 47-design public catalog preserved.

Deployment found and corrected two existing production gaps: migrations 009/010 were missing, and the example JWT signing secret was still configured. Migrations 009, 010, and 013 are now applied; the secret was replaced with a random key on the Mac without printing it. Existing sessions must sign in again. Private pre/post-deployment backups and local rollback images are retained on the Mac.

## Public beta decision and verified work

Target: a public free beta with local image generation, Mac-backed Docker asset storage, and no paid credit checkout. Copilot Pro is not the inference entitlement for end users; native FLUX.1-schnell image generation is now installed and measured on the Mac.

- [x] Rejected AI requests and failed job inserts cannot commit a credit debit.
- [x] Password signup cannot claim admin access with an unverified allowlisted email.
- [x] Production password signup/login is disabled by default and guarded at the API; the modal exposes only Google unless password auth is explicitly enabled for local fixtures. UI and enabled/disabled API regressions are covered.
- [x] Recommendation exclusions are stored server-side and controlled through admin-only endpoints and the admin's own profile. Non-admin access, owner gating, role revocation, private caching, and recommendation refresh have regression coverage; migration 014 is required.
- [x] Migration 013 adds session revocation; logout invalidates old cookie/bearer tokens, and authorization reads current roles/version atomically.
- [x] Browser-origin checks protect cookie writes/login/signup/logout; production CORS and JWT-secret requirements are tightened.
- [x] New uploads/generated images persist in a mounted asset volume; image-type signatures, size limits, private-image access, and API-container replacement are tested.
- [x] Local image API adapter, asynchronous jobs, Studio polling/history, one active generation, verified-account gate, and daily limits are implemented.
- [x] Provider failures and interrupted jobs refund credits transactionally; repeated restarts do not refund twice.
- [x] Existing API smoke scripts now assert credit/order/save/state outcomes; CI runs isolated API regression tests with deterministic image fixtures.
- [x] Private database/assets backup script and deployment/model runbook added.
- [x] Backup hashes, PostgreSQL restore, and image-archive restore verified using isolated synthetic data.
- [x] Home/Explore/PDP use real catalog requests and loading/error/retry states; detail reads no longer depend on the first 100 listings or invented gallery images.
- [x] Detail-page likes/saves/ownership hydrate from the API; saved-list visibility and private like/save rejection are regression-tested.
- [x] Uploaded-reference generation is explicitly unavailable without charging; unsupported licence, unlimited-remix, and fulfilment guarantees removed from the PDP.
- [x] Pinned Metal image server and hash-verified model/encoder/VAE files installed outside Git. Native benchmark generated nonblank 512px PNGs in about 36s/image; real Studio generated three private PNGs in 113s with a one-credit debit and persisted history.
- [x] Private user launch agent manages model crash restart/idle sleep; `/ai/status` and job admission check actual loaded-model readiness. Unverified users and unavailable models are rejected without charging. Disposable live AI fixtures were removed; no real user privileges were modified.

## Gates before inviting public users

- [x] Back up production, apply missing schema migrations, and deploy the new web/API/asset volume.
- [ ] Restore a Mac production backup into an isolated environment; schedule encrypted/private off-machine backup copies.
- [x] Install and benchmark licensed image weights/server, validate private image rendering and credit/history flow through the real public URL, then enable local AI.
- [ ] Complete real multi-user load testing, operational model alerts, reboot/login recovery testing, and moderation safeguards before a broad public launch. The successful single-job test is not a complete production-capacity certification.
- [ ] Verify fresh Google sign-in, account linking/revocation, photo, admin access, and secure cookies on the public hostname after deployment.
- [ ] Review remaining sample/showcase screens and image fallbacks outside the main catalog/PDP; clearly label or remove non-live content.
- [ ] Replace/review seed hotlink artwork and clarify rights/licensing/downloads. Text-to-image is wired; pixel/reference-image conditioning remains unimplemented.
- [ ] Configure abuse controls for signup/login/waitlist/uploads, upload quotas, and moderation/reporting/takedown handling. AI daily limits alone are not a complete abuse-control system.
- [ ] Add uptime/storage/database monitoring, reconcile operational alerts, and publish a real support/contact/privacy/deletion workflow.
- [ ] Gate unready physical fulfilment and paid promises. Real top-ups, payment webhooks, pricing/license terms, refunds/disputes, and vetted fulfilment are not in this free-beta implementation.

See `infra/prod/README.md` for exact deployment, model, and backup instructions. A passing fixture test does not mean local inference has been validated on Apple hardware.

## Existing product foundation

- [x] **Retire legacy Node backend** — `services/api` and `services/ai` removed; migrations moved to `services/core-api/migrations`; Compose/Render/scripts/docs now use Rust only
- [x] **core-api running locally** — Docker (postgres + core-api) up at :4100, health ok
- [x] **Real catalog seeded** — migration 008: 8 new categories (Posters/UI/Merch/Interiors/Social/Print/Rides/Ads) + 38 designs with category-matched photos; 42 designs / 13 categories total
- [x] **Provider adapter code** — OpenAI and compatible local image servers are supported; production runs the benchmarked local Metal image service, with disabled as the safe default for new deployments.
- [x] **MVP design purchase** — migration 009 + server-calculated price; debit and ownership are transactional, repeat purchase is idempotent; PDP button wired
- [x] **Credit safety before checkout** — signup grant is 50; unauthenticated top-up minting is disabled until payments exist
- [x] **Marketplace order lifecycle** — provider approval required; provider quotes, buyer accepts (credits held), provider starts/delivers, buyer confirms (provider credited); pre-delivery cancellation refunds buyer
- [x] **Data sync** — migration 010 + taste, saved-design, and Studio-history sync endpoints
- [x] **Terms, trends, Inspire routing** — Terms page exists, trends use the light theme, `/inspire` redirects to Explore
- [x] **Credit serialization** — purchases, AI jobs, and order transfers lock the user row to avoid concurrent overspend
- [x] **Design trends restyled** — light theme + real photos
- [x] **Publish existing designs** — authenticated image upload creates an owned public design visible in Explore and the owner portfolio; API smoke-tested
- [x] **Creator discovery and following feed** — real account recommendations; Explore has public and followed-creator feeds, including follower-visible designs
- [x] **Social notifications** — unread header count and inbox for new followers and followed-creator posts; migration 011 applied locally and read-state tested
- [x] **Owner profile controls** — case-insensitive handle changes, private follower/following lists, and unfollow action; integration-tested
- [x] **Mac mini migration** — production data restored, ARM64 images built, Cloudflare Tunnel and public hostnames verified; Ubuntu connector disabled
- [x] **Google OIDC foundation** — Google authorization-code + PKCE, account linking, HttpOnly sessions, migration 012, and production credentials deployed; redirect and status smoke-tested

## Deferred paid-launch work

- [ ] Payment provider checkout, signed/idempotent webhooks, refunds/disputes, and paid-credit reconciliation before enabling top-ups.
- [ ] Creator-approved pricing, rights/provenance records, download entitlement, and licensed launch artwork.
- [ ] Real vetted providers, physical fulfilment, support, and delivery/dispute policies before advertising those guarantees.
- [ ] Resolve the existing Next/npm workspace lockfile warning and extend UI/operational test coverage beyond the current regression suite.
