# Launch Checklist — Making Dooniq Real & Usable

Status as of 2026-10-17 (end of day). UI shell complete; backend now live locally with real data.

## ✅ Done today

- [x] **core-api running locally** — Docker (postgres + core-api) up at :4100, health ok
- [x] **Real catalog seeded** — migration 008: 8 new categories (Posters/UI/Merch/Interiors/Social/Print/Rides/Ads) + 38 designs with category-matched photos; 42 designs / 13 categories total
- [x] **Real AI adapter** — `AI_PROVIDER=openai` + `OPENAI_API_KEY` activates gpt-image-1 (3 direction-prompted images/job); stub remains default; pipeline generalized (URL vs SVG data-URI)
- [x] **Buy flow** — migration 009 (purchases) + `POST /designs/:id/purchase` (idempotent, credit debit), `GET /credits/balance`, `POST /credits/topup`; PDP button wired with auth modal
- [x] **Signup bonus = 50 credits** — matches the banner claim (was 10)
- [x] **Data sync** — migration 010 (user_state) + `GET/PUT /me/state/:key` (taste, studio_prefs); swipe deck syncs cross-device; `/profiles/me/saved` verified working
- [x] **Terms of Service** — /terms live (was 404)
- [x] **Inspire → Explore redirect** (was dark-themed duplicate with hacky require)
- [x] **Design trends restyled** — light theme + real photos

## 🔲 Remaining (need decisions/secrets)

- [ ] **Real OpenAI key** — set `OPENAI_API_KEY` in infra/docker-compose.yml env to flip Studio from stub to real images
- [ ] **Asset storage** — OpenAI URLs expire (~1hr); download + re-host on S3/R2 before production
- [ ] **Real credit purchases** — topup is a stub grant; wire Stripe before charging
- [ ] **Deploy** — render.yaml/docker-compose ready; pick target + secrets, deploy web+core-api+DB
- [ ] **Image hosting** — move off Unsplash hotlinks to own CDN for licensing/reliability
- [ ] **Auth hardening** — localStorage tokens → httpOnly cookies before real users
- [ ] **Fix npm workspace noise** — ENOWORKSPACES/lockfile patch failures each build
- [ ] **Error/offline states** — pages silently mock-fallback; add visible retry states
- [ ] **Tests** — swipe deck, PDP, quote modal, purchase flow
- [ ] **Pinterest app approval** — privacy/terms done; needs real social URLs in footer
