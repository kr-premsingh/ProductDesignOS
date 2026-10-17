# Launch Checklist — Making Dooniq Real & Usable

Status as of 2026-10-18. Deployed baseline is `7e38e24`; the additional MVP, publishing, and social changes below are local and need a commit + deploy.

## ✅ Done today

- [x] **Retire legacy Node backend** — `services/api` and `services/ai` removed; migrations moved to `services/core-api/migrations`; Compose/Render/scripts/docs now use Rust only
- [x] **core-api running locally** — Docker (postgres + core-api) up at :4100, health ok
- [x] **Real catalog seeded** — migration 008: 8 new categories (Posters/UI/Merch/Interiors/Social/Print/Rides/Ads) + 38 designs with category-matched photos; 42 designs / 13 categories total
- [x] **Real AI adapter code** — `AI_PROVIDER=openai` + `OPENAI_API_KEY` activates gpt-image-1; stub remains default; live OpenAI use still needs a configured key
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

## 🔲 Remaining (need decisions/secrets)

- [ ] **Real OpenAI key** — set `OPENAI_API_KEY` in infra/docker-compose.yml env to flip Studio from stub to real images
- [ ] **Durable design image storage** — uploads are currently stored as data URIs in Postgres and OpenAI URLs expire (~1hr); move both to object storage before production
- [ ] **Real credit purchases** — wire Stripe checkout + verified webhook before enabling `POST /credits/topup`
- [ ] **Deploy** — render.yaml/docker-compose ready; pick target + secrets, deploy web+core-api+DB
- [ ] **Image hosting** — move off Unsplash hotlinks to own CDN for licensing/reliability
- [ ] **Auth hardening** — localStorage tokens → httpOnly cookies before real users
- [ ] **Fix npm workspace noise** — ENOWORKSPACES/lockfile patch failures each build
- [ ] **Error/offline states** — pages silently mock-fallback; add visible retry states
- [ ] **Automated tests** — purchase/order/publish/social flows have manual integration scripts; add CI coverage for them and for swipe deck/PDP/quote UI
- [ ] **Pinterest app approval** — privacy/terms done; needs real social URLs in footer
