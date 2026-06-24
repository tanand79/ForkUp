# ForkUp V1 — Complete End-to-End Workflow

**Purpose:** Single developer reference synthesizing the Master Brief V1.2, Developer Build Guide V1, Lovable architecture, and all email clarifications from Nick/Anand.

**Demo:** https://powderblue-alligator-791855.hostingersite.com/  
**Legacy V1/MVP:** fork-up.com  
**V2 direction reference:** forkupgive.com  
**Lovable (UX/workflow prototype):** Design Mode checklist = architecture map  
**GitHub:** https://github.com/levinchinna-dw/forkup.git

---

## 1. Source of Truth Hierarchy

When documents conflict, follow this order:

| Priority | Source | Role |
|----------|--------|------|
| 1 | **Master Brief V1.2** | Product definition, business rules, lifecycle, vision |
| 2 | **Developer Build Guide V1** | Modules, entities, relationships, build priorities |
| 3 | **Lovable project** | Visual workflow, UX, navigation, lifecycle preview |
| 4 | **Emails** | Additional context and clarifications (not UI final) |

**Stable (do not expect major backend rework):**
- Core workflow lifecycle
- Core entities and relationships
- Campaign = parent container
- Business ↔ Location separation
- Campaign ↔ Business participation via junction table
- Settlement logic and payment model
- Receipt/OCR flow
- Success Engine architecture (timing clarified: draft during creation)

**Still refining (UI/UX only — should not break backend if modeled correctly):**
- Page layouts and navigation
- Builder field order and copy
- Tooltip/onboarding text
- Leaderboard placement
- Discovery experiences
- Image positioning, drag-and-drop uploads

---

## 2. Core Architectural Principles

### 2.1 The Campaign Page Is the Product

Everything flows **into** and **out of** the public Campaign Page:

```
Profiles → Campaign Creation → Business Invitations → Campaign Launch
    → Campaign Page → Supporter Participation → Receipt Upload → OCR
    → Reporting → Settlement → Repeat Campaign
```

The Campaign Page is **not** a simple landing page. It is:
- Campaign hub
- Participation layer
- RSVP layer
- Conversion layer
- Sharing layer
- Reporting layer (eventually engagement layer)

### 2.2 Campaign = Parent Container (Modular Platform)

A **Campaign** is a temporary fundraising container.  
**Fundraising Methods** are modules inside the campaign.

Supported methods (any combination = hybrid campaign):

| Method | Requires Business? | Notes |
|--------|-------------------|-------|
| Dine & Donate / Local Business Giveback | Yes | Restaurants, etc. |
| Shop & Donate | Yes | Retail |
| Service Giveback | Yes | Salons, services |
| Virtual / Direct Donations | No | Online only |
| Ambassador Fundraising | No | Network-driven |
| Guest Bartending Event | Yes | Event-driven; **separate from Ambassador** |

**Guest Bartending ≠ Ambassador Fundraising**
- Guest Bartending = event at a specific location; has built-in personal links, QR tip jar, leaderboard
- Ambassador Fundraising = online network sharing; no physical event required
- Guest Bartending does **not** require Ambassador method to be selected
- If both selected → show both workflows

### 2.3 Organizational Memory (Long-Term Platform)

ForkUp is a **long-term organizational platform**, not a one-off campaign tool.

| Layer | Lifespan | Contains |
|-------|----------|----------|
| **Organization Profile** | Permanent | Identity, confirmed structured data |
| **Organization Memory** | Permanent | Imported history, contacts, assets, past campaigns |
| **Campaign** | Temporary | Active fundraising activity |
| **Intelligence Layer** | Generated | Recommendations, comparisons, reporting |

**Permanent records:** Nonprofits, Businesses, Locations, Contacts, Assets, Relationship history  
**Temporary records:** Campaigns (roll up into organizational history)

Future import support (architecture now, features later):
- CSV imports, contact imports, asset/PDF uploads, URL imports, historical campaign imports, third-party integrations

Imported data must retain: source, import date, data type, review status, campaign connection. Must **not** silently overwrite confirmed profile data.

### 2.4 Campaign Truth vs Location Truth

| Campaign-Level (header) | Location-Level (business cards) |
|-------------------------|--------------------------------|
| Campaign title | Address |
| Campaign dates | Participation hours |
| Campaign images | QR codes |
| Nonprofit info | Receipt uploads |
| Supporter counts (aggregate) | Location-specific participation |

Do **not** show business-specific hours, cities, or "all day" claims in the campaign header.

### 2.5 Business & Location Model (V1 Requirement)

```
Business (e.g. Iron Hill Brewery)
  └── Location: West Chester
  └── Location: Media
  └── Location: Wilmington
  └── Location: Ardmore
```

Campaign participation resolves to **location level**:
- Single location
- Multiple locations
- All locations

### 2.6 Data Philosophy

**"Capture everything. Analyze later."**

Store all: campaign, business, nonprofit, supporter, participation, receipt, transaction, invitation, settlement data for future reporting, benchmarking, matching, and AI insights.

---

## 3. User Types & Account Structure

| User Type | Purpose | Key Actions |
|-----------|---------|-------------|
| **Nonprofit** | Raise money | Create campaigns, invite businesses, recruit ambassadors/guest bartenders, promote, track, settle |
| **Business** | Drive traffic + community impact | Accept invitations, honor terms, complete settlement |
| **Supporter** | Support causes | Dine, shop, book, attend, donate, share, upload receipts |
| **ForkUp Admin** | Operate platform | Preload profiles, manage campaigns, settlement oversight, verification, moderation |

### Account types to plan for:
- Nonprofit accounts
- Business accounts
- ForkUp admin accounts
- Future multi-user organizations

### Authentication (foundation):
- Login
- Password reset
- Invitation access
- Account ownership

### Permissions framework:
| Role | Applies to |
|------|------------|
| Owner | Organization |
| Admin | Organization |
| Manager | Organization |
| Viewer | Organization |
| ForkUp Administrator | Platform |

**Organization Users table:**
```
organization_user_id, organization_id, user_id, role
```

### Profile status fields (both nonprofit & business):

| Status | Meaning |
|--------|---------|
| PRELOADED | Admin-created, unclaimed |
| INVITED | Claim invite sent |
| CLAIMED | Organization claimed profile |
| VERIFIED | ForkUp verified |
| PENDING_ONBOARDING | (business) completing setup |
| ACTIVE | Fully operational |
| INACTIVE | Deactivated |

**Additional profile fields (from email clarifications):**
- Social URLs: Facebook, Instagram, LinkedIn, TikTok, YouTube (nonprofit); TikTok optional for business
- `claimed_by_user_id`, `claim_date`, `verification_date`

---

## 4. Organization Readiness Layer (Conditional Entry)

**Before campaign creation**, determine nonprofit state:

| State | Behavior |
|-------|----------|
| Complete current profile | Skip directly to Campaign Builder |
| Outdated/missing info | Review only needed updates |
| Preloaded unclaimed profile | Claim or confirm |
| No profile exists | Search org or build draft from website URL |

**Website-assisted generation (speed layer, not data model change):**
```
Paste Website URL → Generate Draft Profile/Campaign → Review & Edit → Save/Launch
```
Nothing publishes without human review. Confirmed structured records remain source of truth.

---

## 5. Complete System Workflow (Start to Finish)

### PHASE 0 — Public Acquisition

```
Public Landing Page
    ├── Campaign Directory (discover active campaigns)
    ├── Public Campaign Page (participate)
    ├── Nonprofit Claim / Create Profile
    └── Business Claim / Create Profile
```

**Landing page goals:** Explain ForkUp, drive profile creation, drive campaign discovery.

---

### PHASE 1 — Profile System

Profiles exist **independently** from campaigns. Campaigns **reference** profiles.

#### 1A. Nonprofit Profile
**Fields:** organization_name, logo, mission, description, website, contact info, cause_category, social URLs, verification_status, claim_status, claimed_by_user_id, claim_date, verification_date

#### 1B. Business Profile
**Fields:** business_name, business_type, logo, description, website, booking_url, default_giveback_percentage, contact info, social URLs, business_status, claim_status

**Business Capability Flags** (prevent invalid invitations):
- `supports_dine_and_donate`
- `supports_shop_and_donate`
- `supports_service_giveback`
- `supports_guest_bartending`
- `supports_ambassador_tracking`

#### 1C. Business Locations (separate entity)
**Fields:** location_name, address, city, state, zip, phone, website_url, reservation_url, booking_url, active_status

#### 1D. Admin Profile Preload (admin-only, hidden from public)
**Actions:** Create nonprofit/business/location, edit preloaded records, send claim invite, mark verified, merge duplicates, connect to campaign

---

### PHASE 2 — Organization Readiness Check

```
User starts "Create Campaign"
    ↓
Check nonprofit profile state
    ↓
[Conditional] Profile claim / update / website draft
    ↓
Enter Campaign Builder
```

Returning orgs with current profiles **skip** this step.

---

### PHASE 3 — Campaign Builder

**Builder flow (dynamic based on selected methods):**

```
Step 1: Choose Fundraising Methods (one, two, or all three categories)
    ↓
Step 2: Configure Methods (method-specific settings)
    ↓
Step 3: Campaign Story (goal, description, objective)
    ↓
Step 4: Campaign Assets (media library)
    ↓
Step 5: Invite Business Partners (if method requires)
    ↓
Step 6: Business Invitation Status (track responses)
    ↓
Step 7: Success Engine Draft (generated during creation, not after launch)
    ↓
Step 8: Review & Launch
```

**Lovable V2 creation flow (reference, still refining UI):**
```
Start Fundraising → Choose How Supporters Can Help → Business Selection
    → Campaign Details → Campaign Media → Review & Launch → Campaign Goes Live
```

#### Builder checklist (show complete / missing / optional / launch blockers)

**Required before launch:**
- [ ] At least one support method selected
- [ ] Campaign title
- [ ] Campaign dates
- [ ] Campaign story
- [ ] Required campaign assets (org logo + cover image minimum)
- [ ] Financial terms accepted
- [ ] If giveback/guest bartending: at least one business/location invited or selected

**Campaign record fields:**
```
campaign_id, nonprofit_id, campaign_name, campaign_story, campaign_goal,
campaign_start_date, campaign_end_date, campaign_status, cover_image_url,
logo_url, created_by_user_id, terms_accepted, terms_accepted_at
```

**Campaign statuses (lifecycle):**

| Status | Meaning |
|--------|---------|
| DRAFT | Being created |
| INVITES_PENDING / invitation_phase | Businesses reviewing invitations |
| READY_TO_LAUNCH | Business list finalized, Success Engine generated, waiting for start date |
| ACTIVE / live | Campaign running, tracking active |
| COMPLETED / closed | Ended, calculations in progress |
| SETTLEMENT_PENDING | In settlement |
| LOCKED | Numbers immutable |
| PAID / settled | Complete |
| CANCELLED | Cancelled |

#### Campaign Methods table
```
method_id, campaign_id, method_type, method_name, method_start_date,
method_end_date, method_status, requires_business_acceptance
```

**Method types:** dine_and_donate, shop_and_donate, service_giveback, virtual_donations, ambassador_fundraising, guest_bartending_event

**Method activation rules:**

| Method | Can launch when |
|--------|-----------------|
| Virtual Donations | Campaign created + donation setup complete |
| Ambassador Fundraising | Campaign created |
| Dine/Shop/Service Giveback | At least one accepted business location |
| Guest Bartending | Business location + event date/time + guest bartender setup |

---

### PHASE 4 — Business Invitations

**Key rule:** Businesses are invited to a **specific campaign method**, not generically to a campaign.

✅ Correct: "Sovana Bistro invited to Dine & Donate"  
❌ Wrong: "Sovana Bistro invited to the campaign"

#### 4A. Invite new business (minimal nonprofit input)
**Required only:** Business Name, Business Email  
Everything else completed by business after acceptance.

#### 4B. Invite existing business
Select business → select location(s) → configure participation terms.

#### 4C. Campaign ↔ Business ↔ Location junction table
```
campaign_business_location_id, campaign_id, method_id, business_id, location_id,
invite_status, acceptance_status, giveback_percentage,
participation_start_date, participation_end_date, participation_hours,
eligible_sales_rules, settlement_status
```

**Junction statuses:** invited, pending, accepted, declined, changes_requested, live, completed

#### 4D. Business Invitation record (when inviting non-system business)
```
campaign_id, nonprofit_id, business_name, business_email,
invitation_status, date_sent, accepted/declined_status
```

#### 4E. Invitation Window Logic

```
Campaign Created
    ↓
Business Invitations Sent
    ↓
Invitation Window Opens
    ↓
Businesses Accept / Decline / Request Changes
    ↓
Invitation Window Closes (default: 7 days before campaign start)
    ↓
Business List Locks
    ↓
Success Engine Plan Finalized
    ↓
Campaign Launches
```

**After deadline:** Businesses cannot self-join. Roster is official. Admin may manually add businesses.

**Campaign does NOT go live when first business accepts.**

---

### PHASE 5 — Business Acceptance Flow

```
Business receives invitation (email + token link)
    ↓
Business reviews campaign + method + terms
    ↓
Choose: Accept | Decline | Request Changes
    ↓
[If Accept] Complete:
    - Profile confirmation
    - Participation details (locations, hours)
    - Campaign terms confirmation
    - ACH authorization
    - Billing contact
    - Settlement contact
    ↓
Accepted → appears on public Campaign Page
Pending → does NOT appear publicly
```

#### Terms + ACH Confirmation (required before live participation)
- Donation/giveback percentage
- Eligible sales definition
- Campaign/participation dates
- ForkUp platform fee acknowledgment
- Net 7 settlement terms
- ACH authorization
- Billing contact
- Settlement contact
- Authorized representative

**V1:** Store confirmation and authorization. No automated payouts.

#### Material vs Safe Changes

| Safe (no re-confirmation) | Material (requires re-confirmation) |
|---------------------------|-------------------------------------|
| Message edits | Date changes |
| Contact info typos | Giveback percentage |
| Minor corrections | Fundraising method |
| | Settlement terms |
| | Eligible sales rules |

Material change status: **"Updated — Awaiting Confirmation"**

---

### PHASE 6 — Success Engine (Draft During Creation)

**Timing clarification:** Success Engine generates during campaign **creation**, not after launch.

```
Campaign Builder → Campaign Draft → Asset Library → Success Engine Draft
    → Review → Launch → Dashboard Executes Existing Plan
```

**V1 Success Engine generates:**
- Campaign Launch Email
- One Week Reminder
- Mid-Campaign Reminder
- Final Push Reminder
- Campaign Results Email
- Ambassador Recruitment content (if ambassador method selected)
- Guest Bartender Recruitment content (if guest bartending selected)
- Participating Business Promotion content (per accepted business)
- Receipt upload reminders

**Each action includes:** scheduled date, channel, preview, edit, copy, mark complete

**V1 assumption:** Manual sending/copying. Automation in future.

**Dashboard role:** Surface and manage pre-generated actions, not create from scratch.

---

### PHASE 7 — Campaign Launch & Live Operations

```
Review & Launch (final nonprofit confirmation)
    ↓
Campaign status → LIVE
    ↓
Public Campaign Page goes live
    ↓
Campaign Dashboard active
    ↓
Success Engine actions become executable
    ↓
Receipt tracking activates
```

---

### PHASE 8 — Public Campaign Page (Core Product Surface)

**Must answer:**
1. What is the cause?
2. How can I support it?
3. Where can I go?
4. What impact is being created?
5. How can I share it?

**Page sections:**
- Campaign story + progress
- Participating businesses (location cards)
- Donation options (if virtual donations enabled)
- Participation opportunities (per method)
- Ambassador / Guest Bartender sections (if enabled)
- Leaderboard (if enabled)
- Share actions

**Business card displays:** name, location, type, giveback %, participation method, CTA (Reserve / Visit / Shop / Book / Attend)

**Supporter metrics (keep separate):**

| Metric | Definition |
|--------|------------|
| Supporters Going | Count of completed RSVP/intent (1 RSVP = 1 supporter) |
| Expected Guests | Sum of party sizes (internal/forecasting) |
| Verified Visits | Count of approved receipt uploads |

---

### PHASE 9 — Supporter Participation Capture

**Before redirecting to business**, capture intent:

```
Supporter lands on Campaign Page
    ↓
Selects business/location + participation method
    ↓
RSVP / Intent Form:
    - First name
    - Email
    - Party size
    - First time vs returning visitor
    - Selected business/location
    - Campaign + method attribution
    ↓
[Reservation path] → Redirect to Resy/OpenTable/booking URL
[Walk-in path]     → Show walk-in instructions + receipt upload reminder
```

**Purpose:** First-party data, participation attribution, business value reporting, receipt reminders.

ForkUp is **not** integrated with Resy/OpenTable in V1.

---

### PHASE 10 — People-Powered Fundraising

#### Campaign Organizer
Creates campaign, manages campaign, recruits team.

#### Ambassadors (Ambassador Fundraising method)
- Share personal campaign/donation links
- Drive online donations
- Leaderboard attribution
- **Not** tied to physical event

#### Guest Bartenders (Guest Bartending method)
- Tied to specific event at business location
- Receive: event promotion link, donation link, QR virtual tip jar
- Support: event attendance, pre-event donations, tips (cash + online), leaderboard
- **Built-in links/QR/tracking — does not require Ambassador method**

**campaign_participants table:**
```
campaign_participant_id, campaign_id, method_id, participant_type,
name, email, role_label, status, personal_share_link, tracking_code,
leaderboard_enabled
```

Guest Bartender additional: business_id, location_id, event_date, event_start/end_time, qr_tip_jar_link, cash_tip_tracking, attributed totals

Ambassador additional: personal_donation_link, attributed_donation_total, donor_count

---

### PHASE 11 — Receipt Upload & OCR

**Migrate from MVP — do not rebuild casually.**

```
Supporter participates at business
    ↓
Uploads receipt (image)
    ↓
OCR processes receipt
    ↓
Eligible subtotal captured
    ↓
Matched to campaign / business / location
    ↓
Donation amount calculated (subtotal × giveback %)
    ↓
Campaign totals updated
    ↓
Business leaderboard updated
    ↓
Settlement data updated
```

**Receipt statuses:** uploaded → processing → needs_review → approved / rejected

**Receipt fields:** campaign_id, method_id, business_id, location_id, supporter_id, image, ocr_status, review_status, subtotal, eligible_subtotal, donation_percentage, calculated_donation

---

### PHASE 12 — Reporting

Reporting supports **three audiences** (data structure should anticipate all):

#### 12A. ForkUp Internal
- Total/active/completed campaigns
- Campaign totals, eligible sales, platform fees
- Revenue by campaign type, business, nonprofit, location
- Receipt volume, OCR approval rates
- Repeat campaign rate, category performance

#### 12B. Nonprofit
- Total raised, net due
- Participating businesses, donations by method
- Ambassador/guest bartender performance
- Supporter participation, receipt activity
- Settlement summary, next campaign suggestions

#### 12C. Business
- Eligible sales, donation amount, ForkUp fee, net owed
- Supporter count, estimated guests, first-time visitors
- Receipt uploads by location, campaign exposure
- Past participation history

---

### PHASE 13 — Settlement (Detailed Flow)

**Settlement is not vague — it is a defined financial close process.**

```
Campaign Ends
    ↓
Adjustment Window Opens
    ↓
Admin reviews receipts / donations / manual adjustments
    ↓
Campaign Locked (immutable)
    ↓
Final Totals Calculated
    ↓
Reports Generated
    ↓
Auto-generated emails created/sent
    ↓
ForkUp ACH fee debit triggered (participating businesses)
    ↓
Business payment status tracked
    ↓
Campaign marked Settled / Paid
```

#### Adjustment Window (before lock)
Allows adding:
- Missing receipts
- Manual donations
- Offline transactions / offline adjustments

#### Final Settlement Calculates

| Line Item | Description |
|-----------|-------------|
| Total Eligible Sales | From approved receipts |
| Donation Percentage | Per business/location agreement |
| Donation Pool | Eligible sales × % |
| Direct/Virtual Donations | Online donations |
| Manual Donations | Admin-entered |
| Offline Adjustments | Admin-entered |
| Gross Campaign Total | All methods combined |
| ForkUp Platform Fee | % of donation pool |
| Net Amount Due to Nonprofit | After fees |
| Amount Owed by Each Business | Per location settlement |
| ACH Fee Amount to ForkUp | Separate from nonprofit payment |
| Payment Due Date | Net 7 |
| Payment Status | pending / invoiced / paid |

#### Payment Model (V1)
- **Business pays nonprofit directly** (Net 7)
- **ForkUp debits platform fee separately** via ACH authorization
- **ForkUp does NOT hold donation funds**
- Virtual donations may follow different payment path but appear in reporting

#### Stakeholder Emails

**Nonprofit Results Email:** summary, participating businesses, total raised, net due, payment expectations, report link

**Business Results Email:** eligible sales, donation %, donation amount, ForkUp fee, net owed, Net 7 reminder, ACH debit notice, report link

**Internal ForkUp Reconciliation:** full totals, receipt totals, OCR status, manual adjustments, virtual donations, business-level settlement, ACH details, payment tracking

---

### PHASE 14 — Repeat Campaign

```
Settlement complete
    ↓
Campaign archived (data preserved in organizational memory)
    ↓
Nonprofit creates next campaign
    ↓
Reuses: profile, assets, contacts, business relationships, historical data
    ↓
Platform intelligence improves matching and recommendations
```

**Product flywheel:**
```
Nonprofit Profile → Business Profile → Campaign → Invitations → Live
    → Participation → Receipts → Settlement → Results → Repeat
    → More Data → Better Matches → Stronger Campaigns
```

---

## 6. Complete Data Model Summary

### Core Entities

```
User
├── organization_users (user ↔ org ↔ role)
│
Nonprofit (permanent)
├── campaigns (temporary)
│   ├── campaign_methods
│   ├── campaign_business_locations (junction)
│   ├── campaign_participants (ambassadors, guest bartenders)
│   ├── participation_intents (RSVP)
│   ├── receipts
│   ├── settlements
│   └── success_engine_actions
│
Business (permanent)
├── business_locations (permanent)
│
Business Invitations
Invitation Tokens
Business Acceptances
Supporters
Leaderboard Entries (derived from participants + donations)
Donations (virtual, manual, attributed)
```

### Entity Status Reference (consolidated from all sources)

**Nonprofit:** PRELOADED, INVITED, CLAIMED, VERIFIED, ACTIVE, INACTIVE  
**Business:** PRELOADED, INVITED, CLAIMED, VERIFIED, PENDING_ONBOARDING, ACTIVE, INACTIVE  
**Campaign:** DRAFT, INVITES_PENDING, ACTIVE, COMPLETED, SETTLEMENT_PENDING, LOCKED, PAID, CANCELLED  
**Campaign Method:** draft, invited, pending_acceptance, accepted, scheduled, live, completed, closed  
**Campaign-Business-Location:** invited, pending, accepted, declined, changes_requested, live, completed

---

## 7. V1 Scope vs V2 Scope

### V1 Must Prove (Operating Model)

Can a nonprofit run a **real campaign end-to-end**?

```
Campaign Creation → Business Participation → Supporter Participation
    → Success Engine → Receipt Tracking → OCR → Reporting → Settlement
```

**V1 includes:**
- Profiles (nonprofit, business, locations, admin preload)
- Campaign Builder (multi-method, hybrid)
- Business invitations & acceptance
- Terms + ACH confirmation (stored, not automated payout)
- Public Campaign Page
- Supporter participation capture
- Ambassador Fundraising
- Guest Bartending (separate workflow)
- Virtual/_direct donations
- Multi-location businesses
- Success Engine (manual-copy workflow)
- Receipt upload + OCR (migrate from MVP)
- Reporting + Settlement (migrate from MVP)
- Campaign lifecycle logic

**First real users:** Sovana Bistro & The Pear (internal operating environment)

### V2 Expansion (After V1 Proven)

- Near Me / GPS discovery
- Campaign & business recommendations
- Advanced Success Engine automation
- Automated onboarding
- Community impact analytics
- Business benchmarking
- Enhanced supporter profiles
- Hospitality OS integrations
- Inbound Memory integration
- AI-driven recommendations
- Automated email/text/social posting
- Automated payouts
- POS / Resy integrations
- Ambassador/Guest Bartender portals
- National matching engine

---

## 8. Development Priorities (Build Order)

| Priority | Module | Action |
|----------|--------|--------|
| 1 | Receipt Upload / OCR | **Migrate** from MVP (.NET), do not rebuild |
| 2 | Reporting / Settlement | **Migrate** from MVP |
| 3 | Core Data Model | campaigns, methods, nonprofits, businesses, locations, junctions, supporters, receipts, settlements |
| 4 | Profile System | nonprofits, businesses, locations, statuses, org users |
| 5 | Campaign Builder | method selection, config, assets, invites, review, launch blockers |
| 6 | Business Invitations & Acceptance | method-specific invites, terms, ACH |
| 7 | Public Campaign Page | data-driven, campaign vs location truth |
| 8 | Supporter Participation | RSVP/intent capture, walk-in + reservation paths |
| 9 | People-Powered Fundraising | ambassadors + guest bartenders (separate) |
| 10 | Success Engine | draft during creation, dashboard execution |
| 11 | Admin Tools | preload, campaign management, settlement assist |
| 12 | Organization Readiness | conditional profile check, website draft (speed layer) |
| 13 | Organization Memory | import architecture (tables now, features later) |

---

## 9. What to Review from Existing Codebases

| Source | Review For |
|--------|------------|
| fork-up.com (V1/MVP) | Receipt OCR, settlement calculations, donation logic, reporting |
| forkupgive.com (V2 direction) | UI patterns, campaign page, newer flows |
| GitHub / Chinna .NET codebase | Business logic to extract and migrate |
| MySQL database dump | Existing data structures, seed data |
| Lovable project | Complete UX workflow, Design Mode architecture map |

**Migration principle:** Preserve MVP engines (receipt, OCR, settlement). Rebuild profile/campaign architecture around them.

---

## 10. Module Connection Map

```
┌─────────────────────────────────────────────────────────────────┐
│                    PUBLIC ACQUISITION                            │
│  Landing Page → Campaign Directory → Public Campaign Page        │
└──────────────────────────┬──────────────────────────────────────┘
                           │
┌──────────────────────────▼──────────────────────────────────────┐
│                    ENTRY / CLAIM FLOWS                           │
│  Nonprofit Claim/Create │ Business Claim/Create │ Biz Acceptance │
└──────────────────────────┬──────────────────────────────────────┘
                           │
┌──────────────────────────▼──────────────────────────────────────┐
│                    ORGANIZATION READINESS                        │
│  Profile check → Claim/Update → Website draft (conditional)      │
└──────────────────────────┬──────────────────────────────────────┘
                           │
┌──────────────────────────▼──────────────────────────────────────┐
│                    CAMPAIGN BUILDER                              │
│  Methods → Story → Assets → Invites → Success Engine Draft       │
│  → Review & Launch                                               │
└──────────────────────────┬──────────────────────────────────────┘
                           │
┌──────────────────────────▼──────────────────────────────────────┐
│                    CAMPAIGN MANAGEMENT (LIVE)                    │
│  Dashboard │ Success Engine │ Receipt/OCR │ Reporting │ Settlement│
└──────────────────────────┬──────────────────────────────────────┘
                           │
┌──────────────────────────▼──────────────────────────────────────┐
│                    REPEAT CAMPAIGN                               │
│  Organizational memory → Next campaign (easier each time)          │
└─────────────────────────────────────────────────────────────────┘
```

---

## 11. Key Business Rules Checklist

- [ ] Campaign = parent; methods are modules inside
- [ ] One campaign can have multiple businesses; one business can be in multiple campaigns
- [ ] Participation resolves to location level
- [ ] Business invitations are method-specific
- [ ] New business invite requires only name + email
- [ ] Campaign does not go live on first business acceptance
- [ ] Invitation window closes 7 days before start (default)
- [ ] Accepted businesses only appear on public page
- [ ] Guest Bartending ≠ Ambassador; separate workflows
- [ ] Guest Bartending has built-in links/QR without requiring Ambassador
- [ ] Success Engine drafts during creation; dashboard executes
- [ ] Capture supporter intent before leaving platform
- [ ] Support both reservation and walk-in paths
- [ ] Campaign header = campaign truth only
- [ ] Business cards = location truth
- [ ] Settlement: business pays nonprofit; ForkUp debits fee via ACH
- [ ] ForkUp does not hold donation funds
- [ ] Adjustment window before lock; immutable after lock
- [ ] All fundraising methods roll into single campaign settlement
- [ ] Profiles persist; campaigns are temporary
- [ ] Capture everything; analyze later
- [ ] MVP receipt/OCR/settlement = migrate, not rebuild

---

## 12. Response Template for Stakeholders

When reporting back to Nick/Anand, structure feedback as:

1. **What already exists** (MVP, forkupgive, current repo)
2. **What can be reused** (receipt engine, settlement, etc.)
3. **What should be modified** (schema gaps vs Build Guide)
4. **What should be rebuilt** (profile/campaign architecture)
5. **Architecture recommendations** before Campaign Creation System phase
6. **Gaps or conflicts** with Master Brief / Build Guide
7. **Simplifications** that achieve same outcome

---

## 13. Current Implementation Status (This Repo)

| Module | Status |
|--------|--------|
| Public Landing / Campaign Directory | Implemented |
| Public Campaign Page | Implemented (data-driven) |
| Profile System | Schema + seed |
| Campaign Builder | Implemented |
| Business Invitations & Acceptance | Implemented |
| Success Engine | Implemented (view, edit, copy, mark complete) |
| Receipt Upload / OCR | Implemented (upload, OCR sim, review) |
| Reporting & Settlement | Implemented |
| Internal Ops Dashboard (`/manage`) | Implemented |
| Architecture Map (`/map`) | Implemented |

**Stack:** Next.js (web) + NestJS (api) + MySQL  
**Lifecycle:** `draft` → `invitation_phase` → `ready_to_launch` → `live` → `closed` → `settlement`

**Schema gaps vs email clarifications (to add):**
- Organization users / multi-user org support
- Social media URL fields on profiles
- `claimed_by_user_id`, `claim_date`, `verification_date`
- Organization memory / import tables
- Nonprofit status alignment (PRELOADED, INVITED, etc.)
- Campaign statuses: SETTLEMENT_PENDING, LOCKED, PAID, CANCELLED
- Website-assisted draft generation layer

---

*Document version: 1.0 — synthesized from Master Brief V1.2, Developer Build Guide V1, and full email thread (Jun 2026)*
