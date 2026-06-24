# ForkUp

Campaign operating system for community fundraising. ForkUp helps nonprofits create campaigns, invite businesses, activate supporters, track participation, process receipts, and complete settlement.

Monorepo with **web** (Next.js) and **api** (NestJS + MySQL).

## Development workflow (V1 build sequence)

Follow `FORKUP_COMPLETE_WORKFLOW.md` for the full lifecycle. Current implementation phase:

| Phase | Status |
|-------|--------|
| Foundation schema (users, org_users, donations, imports) | Done |
| Profiles API + nonprofit claim flow | Done |
| Campaign builder → API persistence | Done |
| Business acceptance (token links → API) | Done |
| Campaign dashboard (live data from `/api/manage`) | Done |
| Virtual donations → `donations` table | Done |
| Public campaign page (slug after launch) | Done |
| Auth (login, register, org link) | Done |
| Participants (ambassadors, guest bartenders) | Done |
| Receipt/OCR + Settlement (web UI wired to API) | Done |
| Entry flows (account type, business claim, business→nonprofit invite) | Done |
| Organization readiness check before builder | Done |
| Nonprofit dashboard (live campaigns + pending invites) | Done |
| Success Engine web UI wired to API | Done |
| Production DB deploy (`npm run db:deploy:production`) | Documented — run when pushing to Hostinger |
| Campaign directory + public pages polish | Done |
| Production DB deploy (`npm run db:deploy:production`) | Documented — run when pushing to Hostinger |
| Design Mode cleanup + profile/admin modules | Next |

**Local dev:**

```bash
npm install
npm run db:setup    # migrate + foundation + seed
npm run dev         # API :3001 + web :3000
```

Set `NEXT_PUBLIC_API_URL=http://localhost:3001` in `web/.env.local`.

See **`TESTING.md`** for a phase-by-phase checklist to verify everything works locally.


ForkUp V1 is built around these principles from the Master Brief and Developer Build Guide:

- **Campaign = parent container** — fundraising methods, businesses, locations, receipts, and settlements roll up to campaigns
- **Profiles are independent** — nonprofits and businesses exist separately from campaigns
- **Businesses and locations are separate entities** — supports multi-location businesses, location-level reporting, and settlement
- **Campaign page is the product** — public acquisition flows into campaign participation
- **Capture everything, analyze later** — data model supports future reporting, benchmarking, and Success Engine

### Core modules (V1)

| Module | Status |
|--------|--------|
| Public Landing / Campaign Directory | Implemented |
| Public Campaign Page | Implemented (data-driven) |
| Profile System (nonprofits, businesses, locations) | Schema + seed |
| Campaign Builder | Implemented (methods, story, assets, invites, review) |
| Business Invitations & Acceptance | Implemented |
| Success Engine | Implemented (view, edit, copy, mark complete) |
| Receipt Upload / OCR | Implemented (upload, OCR sim, review, settlement rollup) |
| Reporting & Settlement | Implemented (business reports, lock campaign) |
| Internal Ops Dashboard | Implemented (`/manage`) |
| Architecture Map | Implemented (`/map`) |

### Campaign lifecycle

`draft` → `invitation_phase` → `ready_to_launch` → `live` → `closed` → `settlement`

### Internal operations

ForkUp V1 is designed for internal use at Sovana Bistro and The Pear as the operational system for Dine & Donate campaigns before broader rollout.

## Structure

```
Forkup/
├── web/          Next.js frontend
├── api/          NestJS API + MySQL
└── package.json  Run both with npm run dev
```

## Setup

### 1. Install dependencies

```bash
npm install
npm install --prefix web
npm install --prefix api
```

### 2. Configure database (api)

Edit `api/.env`:

```env
DATABASE_URL_LOCAL="mysql://root:@127.0.0.1:3306/forkup"
DATABASE_URL_PRODUCTION="mysql://user:pass@host:3306/forkup_prod?ssl=true"
DATABASE_TARGET=local
```

Create the database, then run migrations and seed:

```bash
npm run db:setup
```

> **Note:** `db:migrate` drops legacy tables and applies the V1 schema. Re-run `db:seed` after migration on a fresh database.

### 3. Hostinger production

Same layout as **Guest Memory**: two separate Hostinger deployments.

| Deploy | What | Where |
|--------|------|--------|
| **Frontend** | Next.js site (`web/.next` or static export) | Website / public_html |
| **Backend** | NestJS API | hPanel → Deployments → Node URL |

#### A. API (NestJS)

Create a ZIP with `api/deploy-pack.cmd`, upload to **Deployments**, and set:

| Setting | Value |
|---------|-------|
| Framework | Express (Hostinger default) |
| Root directory | `api` |
| Build command | `npm run build` |
| Start command | `npm run start:prod` |
| Entry file | `dist/main.js` |
| Node.js version | 20.x or 22.x |

**Environment variables** (import from `api/hostinger.env.example`):

```
NODE_ENV=production
PORT=3000
DATABASE_TARGET=production
CORS_ORIGIN=https://powderblue-alligator-791855.hostingersite.com
DATABASE_URL_PRODUCTION=mysql://u847374826_Forkup:YOUR_PASSWORD@localhost:3306/u847374826_ForkUp
```

Use `localhost` for MySQL when the API runs on Hostinger. Do not add `?ssl=true` for localhost.

After deploy, note your **Node deployment URL** from hPanel (e.g. `https://lavender-whale-123456.hostingersite.com`). Test it:

```
https://YOUR-NODE-URL/api/health   → JSON
https://YOUR-NODE-URL/api/campaigns → JSON array
```

#### B. Frontend (Next.js)

1. Edit `web/.env.production`:

```
NEXT_PUBLIC_API_URL=https://YOUR-NODE-URL.hostingersite.com
```

2. Build and deploy:

```bash
cd web
npm run build
```

Upload the Next.js output (or use `next start` on a Node host).

#### Database

Hostinger MySQL details (from hPanel):

| Setting | Value |
|---------|-------|
| Database | `u847374826_ForkUp` |
| User | `u847374826_Forkup` |
| Host (on server) | `localhost` |
| Frontend site | `https://powderblue-alligator-791855.hostingersite.com` |

Run migrations once (from your PC or SSH on the server):

```bash
cd api
npm run db:deploy:production
```

Or import `api/hostinger-import.sql` via phpMyAdmin (see `api/HOSTINGER-DB.md`).

Production DB scripts:

| Script | What it does |
|--------|----------------|
| `npm run db:push:production` | Apply V1 schema |
| `npm run db:baseline:production` | Same as push (initial schema) |
| `npm run db:deploy:production` | Schema + seed data |
| `npm run db:seed:production` | Seed only |
| `npm run db:patch:production` | Apply incremental patches |

For local dev, leave `NEXT_PUBLIC_API_URL` empty in `web/.env.local` — Next.js rewrites `/api` to `http://localhost:3001`.

### 4. Run

```bash
npm run dev
```

- Web: http://localhost:3000
- API: http://localhost:3001

## URLs to review (client checklist)

Use the **hamburger menu** (top-right) on any page for platform navigation: **Directory | Build | Operate | Business | Map**.

| URL | What to check |
|-----|----------------|
| http://localhost:8080/ | Landing page + live campaign directory |
| http://localhost:8080/campaign/sovana-dine-and-donate-spring | Public campaign page, RSVP, receipt upload |
| http://localhost:8080/activate | Nonprofit campaign builder |
| http://localhost:8080/business | Business invitation portal (try `ops@sovanabistro.com`) |
| http://localhost:8080/manage | Internal ops — all campaigns |
| http://localhost:8080/manage/sovana-dine-and-donate-spring | Campaign overview |
| http://localhost:8080/manage/sovana-dine-and-donate-spring/success-engine | Success Engine actions |
| http://localhost:8080/manage/sovana-dine-and-donate-spring/receipts | Receipt review queue |
| http://localhost:8080/manage/sovana-dine-and-donate-spring/settlement | Settlement reports + lock |
| http://localhost:8080/map | V1 architecture map with links to every module |

## API

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/health` | Health check |
| GET | `/api/campaigns` | List live campaigns (campaign directory) |
| GET | `/api/campaigns?status=live` | Filter by campaign status |
| GET | `/api/campaigns/:slug` | Campaign detail with methods and participating locations |
| POST | `/api/campaigns/:slug/participate` | Record supporter participation intent (RSVP) |
| GET | `/api/builder/businesses` | List businesses/locations for campaign builder |
| POST | `/api/builder/campaigns` | Create campaign (draft or launch to invitation phase) |
| GET | `/api/business/invitations?email=` | List pending invitations for a business |
| GET | `/api/business/invitations/:token` | Invitation detail |
| POST | `/api/business/invitations/:token/accept` | Accept with terms + ACH confirmation |
| POST | `/api/business/invitations/:token/decline` | Decline invitation |
| POST | `/api/business/invitations/:token/request-changes` | Request material changes |
| POST | `/api/campaigns/:slug/receipts` | Upload receipt with OCR processing |
| GET | `/api/campaigns/:slug/receipts` | List receipts for review |
| POST | `/api/receipts/:id/review` | Approve or reject receipt |
| GET | `/api/manage/campaigns` | All campaigns (internal ops) |
| GET | `/api/manage/campaigns/:slug/success-engine` | Success Engine actions |
| PATCH | `/api/manage/success-engine/:id` | Update action content or status |
| GET | `/api/manage/campaigns/:slug/settlement` | Settlement report |
| POST | `/api/manage/campaigns/:slug/lock` | Lock campaign for settlement |

## Database entities (V1)

- `nonprofits` — independent nonprofit profiles
- `businesses` — independent business profiles with capability flags
- `business_locations` — locations per business
- `campaigns` — parent campaign container
- `campaign_methods` — fundraising methods within a campaign
- `campaign_business_locations` — method-specific business/location participation
- `participation_intents` — supporter RSVP / intent capture
- `receipts` — receipt upload & OCR (MVP migration)
- `settlements` — reporting & settlement (MVP migration)
- `success_engine_actions` — scheduled campaign support content
- `campaign_participants` — ambassadors and guest bartenders

## Campaign images

Place campaign images in `web/public/assets/` (e.g. `campaign-animals.jpg`).
