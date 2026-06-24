# ForkUp — Local testing guide

Phase-by-phase checklist to verify the app is working locally. Each section maps to the build sequence in `FORKUP_COMPLETE_WORKFLOW.md` and `README.md`.

---

## Prerequisites (every session)

### 1. MySQL running

Database: `forkup` @ `127.0.0.1:3306`. `api/.env` should have `DATABASE_TARGET=local`.

### 2. Database ready (21 tables)

```bash
cd api
npm run db:setup
```

For foundation-only changes without a full reset:

```bash
cd api
npm run db:foundation
```

Verify table count:

```bash
cd api
npx tsx src/legacy/db/list-tables.ts
```

Expect **21 tables** (14 core + 7 foundation, including `auth_sessions` and `nonprofit_campaign_invitations`).

### 3. Start both apps

```bash
# Terminal 1 — API (port 3001)
cd api
npm run start

# Terminal 2 — Web (port 3000)
cd web
npm run dev
```

Or from the repo root after `npm install`:

```bash
npm run dev
```

### 4. Web environment

In `web/.env.local`, either:

- Set `NEXT_PUBLIC_API_URL=http://localhost:3001` (browser calls API directly), **or**
- Leave it unset and use `npm run dev` (Next.js rewrites `/api/*` → `http://localhost:3001/api/*`)

### 5. Quick health checks

| URL | Pass if |
|-----|---------|
| http://localhost:3001/api/health | JSON with `"status": "ok"` |
| http://localhost:3001/api/campaigns | JSON array of campaigns |
| http://localhost:3000/ | Landing page loads (no 500) |

### 6. Automated smoke test (all phases)

With API and web running:

```bash
cd api
node scripts/phase-test.mjs
```

Runs **34 checks** across phases 1–6 (API flows + key web pages). Exit code `0` = all passed.

---

## Phase 1 — Foundation, profiles, campaign builder

| # | What to test | How | Pass if |
|---|--------------|-----|---------|
| 1.1 | DB schema | `npx tsx src/legacy/db/list-tables.ts` in `api/` | 21 tables listed |
| 1.2 | Nonprofit claim | http://localhost:3000/?step=nonprofit-claim | Form saves → nonprofit dashboard |
| 1.3 | Readiness API | http://localhost:3001/api/profiles/nonprofits/readiness?email=YOUR_EMAIL | JSON with `state`, `canSkipToCampaignBuilder` |
| 1.4 | Campaign builder | http://localhost:3000/?step=start → build through **Review & Launch** | Launch succeeds; campaign slug + invite links returned |
| 1.5 | Persistence | Check MySQL after launch | Rows in `campaigns`, `campaign_methods`, `campaign_business_locations` |

**API smoke:**

```http
GET http://localhost:3001/api/builder/businesses
```

→ JSON array of businesses with locations.

---

## Phase 2 — Business acceptance, dashboard, donations

| # | What to test | How | Pass if |
|---|--------------|-----|---------|
| 2.1 | Invitation link | After launch, copy link from dashboard (`/?step=business-acceptance&token=...`) | Business acceptance screen loads with campaign details |
| 2.2 | Accept invite | Fill form → Accept | Success; invitation status updated in DB |
| 2.3 | Campaign dashboard | http://localhost:3000/?step=dashboard (with `campaignSlug` in app state) | Live stats, invitation list, copyable links |
| 2.4 | Virtual donation | Donate on campaign page (public or dashboard) | POST succeeds; raised amount increases |
| 2.5 | Donations API | `GET /api/manage/campaigns/{slug}` | `virtualDonations.count` > 0 after donating |

**Seeded slug for quick tests:** `sovana-dine-and-donate-spring`

---

## Phase 3 — Auth, participants, receipts, settlement

| # | What to test | How | Pass if |
|---|--------------|-----|---------|
| 3.1 | Register / login | http://localhost:3000/?step=auth-login | Account created; token in `localStorage` (`forkup-auth-token`) |
| 3.2 | Session | `GET /api/auth/me` with `Authorization: Bearer <token>` | Returns user JSON |
| 3.3 | Org link | Claim nonprofit while logged in | User linked to org via `/api/auth/link-organization` |
| 3.4 | Ambassadors | http://localhost:3000/?step=ambassador (after campaign launched) | Add ambassador → appears with share link |
| 3.5 | Guest bartenders | http://localhost:3000/?step=guest-bartending | Add bartender → saved via API |
| 3.6 | Receipt review | http://localhost:3000/?step=receipt-ocr | Receipts listed; Approve/Reject works |
| 3.7 | Settlement | http://localhost:3000/?step=reporting | Totals shown; Lock campaign works |

**API checks:**

```http
GET /api/manage/campaigns/sovana-dine-and-donate-spring/participants
GET /api/campaigns/sovana-dine-and-donate-spring/receipts
GET /api/manage/campaigns/sovana-dine-and-donate-spring/settlement
```

---

## Phase 4 — Entry flows, nonprofit dashboard

| # | What to test | How | Pass if |
|---|--------------|-----|---------|
| 4.1 | Account type | http://localhost:3000/?step=choose-account-type | Nonprofit and business paths work |
| 4.2 | Business claim | http://localhost:3000/?step=business-claim | Business saved → business invite screen |
| 4.3 | Invite nonprofit | http://localhost:3000/?step=business-invites-nonprofit | Search nonprofit → send invite → copy accept link |
| 4.4 | Nonprofit accepts | `/?step=nonprofit-accepts-invite&token=...` | Accept → campaign draft linked; continue to builder |
| 4.5 | Nonprofit dashboard | http://localhost:3000/?step=nonprofit-dashboard | Live campaigns + pending business invites from API |
| 4.6 | Readiness gate | http://localhost:3000/?step=start without profile | Redirects to claim if profile missing |

**API:**

```http
POST /api/business/nonprofit-invites
GET  /api/manage/nonprofits/{nonprofitId}/pending-invites
```

---

## Phase 5 — Success Engine

| # | What to test | How | Pass if |
|---|--------------|-----|---------|
| 5.1 | Actions in DB | After seed or launch | Rows in `success_engine_actions` for live campaigns |
| 5.2 | Success Engine page | http://localhost:3000/?step=success-engine (with `campaignSlug`) | Scheduled actions load from API |
| 5.3 | Dashboard section | http://localhost:3000/?step=dashboard | Success Engine block shows same actions |
| 5.4 | Mark complete | Click **Mark complete** on an action | Status → `completed` in DB |
| 5.5 | Copy content | **Preview** + **Copy** | Clipboard has email/social copy |

**API:**

```http
GET   /api/manage/campaigns/sovana-dine-and-donate-spring/success-engine
PATCH /api/manage/success-engine/{id}
Content-Type: application/json

{"status":"completed"}
```

---

## Phase 6 — Public discovery and campaign pages

| # | What to test | How | Pass if |
|---|--------------|-----|---------|
| 6.1 | Landing live campaigns | http://localhost:3000/ (scroll to **Live Campaigns**) | Cards from API, not static mock data |
| 6.2 | Campaign directory | http://localhost:3000/?step=campaign-directory | Full grid; links to `/campaign/{slug}` |
| 6.3 | Public campaign page | http://localhost:3000/campaign/sovana-dine-and-donate-spring | Hero, story, raised amount, participating businesses |
| 6.4 | Share / donate | Share copies URL; Donate (if virtual donations enabled) | Donation modal uses real slug; API succeeds |
| 6.5 | Campaign list API | http://localhost:3001/api/campaigns | JSON of `live` and `ready_to_launch` campaigns |
| 6.6 | Campaign detail API | http://localhost:3001/api/campaigns/sovana-dine-and-donate-spring | `participatingLocations`, `methods`, `description` |

**Seeded live slugs:**

- `sovana-dine-and-donate-spring`
- `bayside-animal-rescue`
- `riverdale-youth-arts`
- `greenleaf-food-bank`

**Note:** Static export builds need `NEXT_PUBLIC_API_URL` set at build time for `generateStaticParams`. In dev, the API must be reachable from the browser.

---

## End-to-end happy path (~30 min)

Use this as a single smoke test across all phases:

1. **Home** → confirm live campaigns section loads
2. **Public page** → open `/campaign/sovana-dine-and-donate-spring`
3. **Nonprofit claim** → `/?step=nonprofit-claim` → dashboard shows campaigns
4. **Auth** → `/?step=auth-login` → register and sign in
5. **Builder** → `/?step=start` → build and launch a campaign
6. **Dashboard** → copy business invite → open in new tab → accept
7. **Donate** on public campaign page (if virtual donations method enabled)
8. **Receipts** → `/?step=receipt-ocr` → approve a receipt (if seed data exists)
9. **Reporting** → `/?step=reporting` → view settlement
10. **Success Engine** → mark one action complete

**Alternate path (business-led):**

1. `/?step=choose-account-type` → Business
2. `/?step=business-claim` → save profile
3. `/?step=business-invites-nonprofit` → search and invite nonprofit
4. Open nonprofit accept link → finish builder → launch

---

## Common failures

| Symptom | Fix |
|---------|-----|
| Web **Internal Server Error** on `/` | Stop dev server, delete `web/.next`, restart `npm run dev`. Do not run `build` and `dev` at the same time. |
| API returns HTML to web / empty campaigns | API not running, or set `NEXT_PUBLIC_API_URL=http://localhost:3001` |
| `ECONNREFUSED 127.0.0.1:3306` | Start MySQL |
| `db:foundation` does nothing | Ensure MySQL is up; re-run after fixing `isDirectRun` scripts if on an old branch |
| Campaign not found on `/campaign/...` | Run `cd api && npm run db:seed` or full `db:setup` |
| No live campaigns on home | Seed marks only some campaigns as `live`; check `GET /api/campaigns` |
| Port already in use | Kill process on 3000 or 3001, then restart |

---

## Not yet testable locally (Phase 7+)

Do **not** use these as pass/fail for phases 1–6:

| Item | Status |
|------|--------|
| Production Hostinger deploy (`npm run db:deploy:production`) | Documented, not executed locally |
| Design Mode screens (`/?step=campaign-page`, `business-profile`, `admin-preload`) | Placeholder / mock-driven |
| Internal `/manage` Next.js routes | Use `/?step=dashboard` instead |
| Real email/SMS for Success Engine | Copy/preview only |
| Password reset | Not implemented |
| Org imports UI | Not implemented |

---

## Related docs

- `FORKUP_COMPLETE_WORKFLOW.md` — full product lifecycle
- `README.md` — setup and phase status table
