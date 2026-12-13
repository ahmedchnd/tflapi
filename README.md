# London Travel Companion

A personalised London transport dashboard built on **TfL Open Data**. It shows what's happening across the network, checks the journeys you make regularly against live line status, explains *why* a journey is or isn't affected, and helps you compare alternatives.

> Independent app using TfL Open Data. Not affiliated with TfL.

It's built to answer three questions within seconds:

1. **What's happening across London's transport network?** (dashboard network summary and the Network screen)
2. **Are my usual journeys affected?** (saved-journey cards with a transparent impact classification)
3. **If they are, what's the best next step?** (alternative routes ranked on criteria TfL supplies)

---

## Contents

- [Features](#features)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [Architecture](#architecture)
- [TfL endpoints integrated](#tfl-endpoints-integrated)
- [Disruption matching](#disruption-matching)
- [Caching and refresh](#caching-and-refresh)
- [Persistence](#persistence)
- [Testing](#testing)
- [Deployment](#deployment)
- [Mocked, incomplete or credential-dependent features](#mocked-incomplete-or-credential-dependent-features)
- [Known limitations and next steps](#known-limitations-and-next-steps)
- [Product decisions](#product-decisions)

---

## Features

| Area | What works |
| --- | --- |
| **Home dashboard** | Greeting, network summary (Tube, Overground, Elizabeth line, DLR, Trams, River, Cable car), the most significant disruptions, "Your frequent journeys" with live impact, last-updated times, manual refresh, quick access tiles, and an empty state that explains why to save journeys. |
| **Saved journeys** | Add, edit, rename, add notes, set preferred modes, pin, reorder (up/down within the pinned and unpinned groups), and delete with confirmation. The same origin or destination can be saved more than once. |
| **Add journey flow** | Accessible autocomplete (ARIA combobox, keyboard support) backed by TfL StopPoint search, with modes, zone and "towards" shown to tell similar stops apart. Postcodes and the current location (only after you tap the button) are also supported. A live route preview from the Journey Planner lets you pick your *usual route*. Handles TfL disambiguation responses. You can still save if the preview fails. |
| **Journey details** | Live status of your usual route, current TfL options (duration, times, changes, walking, PAYG fare, step-by-step legs and stops), per-option disruption assessment, Journey Planner notices, and the general status of every line involved. Any option can be set as your usual route. |
| **Usual times ("Up next")** | Optionally give a journey the days and time you usually travel (London time, GMT and BST handled). From 90 minutes before until 20 minutes after that time, the journey moves to the top of the dashboard with an "Up next" badge and its departures already open. The details page can plan for your next usual trip (`timeIs=Departing`) as well as for leaving now. |
| **Leaving now?** | Next departures from the stop where your usual route boards, filtered to the line(s) you use and, where the route data allows, to your direction of travel. Departures leaving before you could walk to the stop are dimmed. Refreshes every 30 s. |
| **Planned works (next 7 days)** | Each journey lists TfL's planned changes on its lines for the coming week. Changes that overlap one of your usual trips are flagged. The Network screen has a "Planned · next 7 days" view. |
| **Alternatives** | Fresh options requested three ways (least time, fewest changes, least walking), merged and de-duplicated. You can sort by least disrupted, fastest, fewest changes or least walking. Trade-offs are explained in plain English, and "Avoids affected lines" only appears when the returned route data shows the option doesn't use those lines. |
| **Your lines** | Choose the Tube, rail, river and bus lines you use (`/network/my-lines`). Network now on the home screen then shows all of them, good service included, worst first, plus a link to any other lines with issues. "All lines" always opens the full Network screen. Stored on the device. |
| **Network status** | Filter by mode, show only lines with issues, and expand a line to see TfL's reason, category and validity period. Buses (about 700 routes) load on demand, listing those with issues plus a route search. National Rail is shown at operator level, with a scope note. |
| **Live arrivals** | Search any station, stop or pier. Hubs are resolved to their child stations and stops. Arrivals are grouped by stop and platform, with countdown, expected time, destination, direction and current location. Data refreshes automatically every 30 seconds while the page is visible and is clearly labelled as live. |
| **Google Maps** | Nearby stops and stop pages have a button that opens the stop's published coordinates in Google Maps (the app on phones). Your own location is never sent. |
| **Favourite stops** | Save stops and reopen them from the Explore screen. |
| **Nearby** | Optional. Location is requested only when you tap "Use my location", coordinates are rounded to about 100 m, and they're never logged. Manual search always works. |
| **In-app alerts** | An alert centre with an unread badge. Alerts are raised when a saved journey becomes affected, escalates to major or suspended, or improves. Each journey's assessment is fingerprinted, so an unchanged incident never repeats. Every alert type can be turned on or off in Settings. |
| **Settings** | Default modes, alert preferences, data export, delete all data, and API configuration status (demo mode, or whether a key is configured). |
| **States** | Skeleton loading, refreshing, empty, no results, stale data ("may be out of date" or "refresh failed: showing earlier data"), offline banner, timeouts, rate limits (ours and TfL's), invalid key, invalid or ambiguous locations, and partial failures. API errors are always labelled as data problems, never as transport disruption. |

## Getting started

Requirements: **Node.js 20.9+** (tested on Node 22) and npm.

```bash
npm install            # .npmrc sets legacy-peer-deps (needed for one vitest peer range)
cp .env.example .env.local
# optionally add TFL_APP_KEY=... to .env.local
npm run dev            # http://localhost:3000
```

The app works **without a key**, using TfL's small anonymous quota, which is fine for local development. For anything shared, add a key.

To work fully offline with recorded data:

```bash
DEMO_MODE=true npm run dev
```

Demo mode shows a persistent "Demo mode" banner, and every API response carries `meta.source = "demo"`. Demo data is never mixed with live data.

> **Behind an HTTP proxy?** Node's built-in `fetch` ignores `HTTPS_PROXY` unless you set `NODE_USE_ENV_PROXY=1` (Node ≥ 22.21).

### Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and server |
| `npm run typecheck` | TypeScript, no emit |
| `npm test` | Unit and integration tests (Vitest) |
| `npm run e2e` | End-to-end tests (Playwright, demo mode, mobile and desktop) |

## Configuration

All variables are read **on the server only**. See `.env.example`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `TFL_APP_KEY` | *(empty)* | Your TfL Unified API key, sent as the `app_key` query parameter. |
| `DEMO_MODE` | `false` | `true` serves bundled, labelled fixtures and never calls TfL. |
| `API_RATE_LIMIT_PER_MINUTE` | `120` | Per-IP limit on this app's own `/api/*` routes. |

### Getting a TfL API key

1. Register at <https://api-portal.tfl.gov.uk/>.
2. Under **Products**, subscribe to the free **500 Requests per min** product.
3. Copy the **primary key** from your profile into `TFL_APP_KEY`.

If the key is wrong, TfL replies with HTTP 429 and the message "Invalid app_key is provided." The app detects this, stops retrying, and shows "Live data is unavailable", with a server log line telling you to check `TFL_APP_KEY`. The key is never logged or sent to the browser: requests are logged by path only, and the production client bundle has been checked for it.

## Architecture

Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4 and Zod 4. UI components never call TfL. They call this app's `/api/*` routes, which call a dedicated TfL service layer.

```
src/
├─ app/                          Screens + API routes
│  ├─ page.tsx                   Home dashboard
│  ├─ journeys/…                 List, new, [id] details, [id]/edit, [id]/alternatives
│  ├─ explore/…                  Arrivals search, favourites, nearby; [stopId] arrivals board
│  ├─ network/                   Network status; my-lines/ line picker
│  ├─ alerts/ settings/
│  └─ api/
│     ├─ status/                 GET ?modes=… | ?lines=… [&upcoming=1–14 days]
│     ├─ search/                 GET ?q=…
│     ├─ journey/                GET ?from&to&modes&pref[&date=yyyyMMdd&time=HHmm] → options + status + assessments
│     ├─ departures/             GET ?stop&lines[&next&mode] → next departures, direction-filtered
│     ├─ stops/[id]/             GET arrivals board (hub → child stops)
│     ├─ nearby/                 GET ?lat&lon&radius
│     └─ health/                 GET configuration status (no secrets)
├─ components/                   Reusable UI: JourneyCard, RouteOptionCard, IssueCard, LineChip,
│                                ImpactBadge, LocationSearch, Freshness, ErrorState, skeletons…
└─ lib/
   ├─ tfl/                       ── TfL integration (server-only)
   │  ├─ client.ts               API client: app_key, timeouts, retry + exponential backoff, safe logging
   │  ├─ schemas.ts              Zod runtime validation of TfL responses
   │  ├─ parse.ts                TfL JSON → domain models (tolerant of null/missing fields)
   │  ├─ cache.ts                TTL cache, in-flight de-duplication, stale-on-error
   │  ├─ service.ts              High-level functions used by API routes
   │  ├─ demo.ts + fixtures/     Demo mode (recorded real responses, clearly labelled)
   ├─ domain/                    ── Pure, framework-free logic (unit tested)
   │  ├─ types.ts                Domain models
   │  ├─ status.ts               TfL severity → normalised level and impact
   │  ├─ matching.ts             Disruption matching and classification
   │  ├─ sections.ts             Parse "between A and B" / closed stations; resolve against route sequences
   │  ├─ schedule.ts             Usual days/times in London time, "up next", next occurrence
   │  ├─ upcoming.ts             Planned works for a route, overlap with usual trips
   │  ├─ alternatives.ts         Option ranking and trade-off text
   │  └─ alerts.ts               Alert derivation with fingerprint de-duplication
   ├─ storage/                   ── Persistence (device-local)
   │  ├─ store.ts                Versioned, validated, subscribable localStorage store
   │  ├─ journeys.ts             Saved-journey CRUD (pure functions + repository)
   │  └─ prefs.ts                Favourite stops, settings, alert state
   ├─ server/api.ts              Rate limiting, input validation, error envelopes
   └─ client/                    React hooks: useApi (fetch/refresh/stale), saved-journey status
```

API responses use one envelope: `{ data, meta: { fetchedAt, source: "tfl" | "demo", stale, warnings? } }`. Errors use `{ error: { code, message } }`, with codes such as `TIMEOUT`, `UPSTREAM_RATE_LIMITED`, `RATE_LIMITED`, `INVALID_LOCATION` and `CONFIGURATION`.

## TfL endpoints integrated

Each endpoint was checked against the live API and the published Swagger spec (<https://api.tfl.gov.uk/swagger/docs/v1>, December 2026) before integration.

| Endpoint | Used for |
| --- | --- |
| `GET /Line/Mode/{modes}/Status` | Network summary and Network screen (all modes, including `bus` and `national-rail`) |
| `GET /Line/{ids}/Status` | Live status for lines on saved journeys and planned options |
| `GET /StopPoint/Search/{query}` | Location autocomplete (`maxResults`) |
| `GET /Journey/JourneyResults/{from}/to/{to}` | Route preview, journey details and alternatives (`mode`, `journeyPreference`). HTTP 300 disambiguation is handled. |
| `GET /StopPoint/{id}` | Resolving hubs and clusters into child stations and stops for arrivals |
| `GET /StopPoint/{id}/Arrivals` | Live arrivals |
| `GET /StopPoint?lat&lon&radius&stopTypes&modes` | Nearby stops |
| `GET /Line/{id}/Route/Sequence/outbound` | Ordered stations per branch, used to resolve "between A and B" sections and the direction of travel for departures (rail modes only) |
| `GET /Line/{ids}/Status/{yyyy-MM-dd}/to/{yyyy-MM-dd}` | Planned works for the next 7 days (entries with `isNow: false` and `validityPeriods`) |

Observations from real responses that shaped the implementation:

- A line can carry **several status entries** at once (for example, Central with "Severe Delays" and "Minor Delays"). Every entry is kept and de-duplicated.
- `disruption.affectedStops` and `affectedRoutes` are **usually empty** in line status, so stop-level confirmation is often impossible. This is why the "possible impact" class exists.
- Journey Planner legs set `isDisrupted: true` even for information-only station notices, such as step-free access. The app ignores that flag and classifies each attached disruption by its `category` instead.
- Hub IDs such as `HUBWAT` return **no arrivals**. Arrivals come from child stations and stops.
- Route Sequence `stations` use hub IDs (for example `HUBWAT`), while `orderedLineRoutes[].naptanIds` use station IDs. The app reads `stopPointSequences[].stopPoint` to map between them.
- Arrivals `direction` (`outbound`/`inbound`) follows the same order as `Route/Sequence/outbound`. This lets departures be filtered to the way you're travelling.
- The date-range status endpoint returns future events (for example a Tube strike reported as "Special Service") with `isNow: false`.
- National Rail-only stations rarely have TfL predictions, so they're queried last.

## Disruption matching

`src/lib/domain/matching.ts` is pure and unit tested. For each route (a live option or a saved *usual route*):

1. Identify the lines used by non-walking legs. A bus leg can list several services, for example "11 or 211".
2. Match only the **current** TfL status entries for those lines. A line the route doesn't use can never affect it.
3. Classify each match with a stated **confidence**:

| Confidence | When | Effect on impact |
| --- | --- | --- |
| **Confirmed on this route** | TfL lists an affected stop that the leg serves. NaPTAN station and platform IDs are both matched. | Severity of the status |
| **Reported for the whole line** | The status has no section qualifier, so it applies to the whole line, which the route uses. | Severity of the status |
| **Confirmed on this route** (section) | The reason names a section ("between A and B", "X, Y and Z stations are closed") that resolves against the line's Route Sequence, and the route travels through at least two of its stations, or boards or alights at a closed station | Severity of the status (at least major for a closed station) |
| **May not affect this route** | A section the route only touches at its edge, a section that can't be resolved (unknown wording or station names), "Part Suspended/Closure" without a resolvable section, info-level statuses (for example "Special Service"), Journey Planner notices, or a leg that also has an undisrupted alternative service | **Possible impact** |

4. Combine the matches into one classification: **No reported disruption · Possible impact · Minor disruption · Major disruption · Suspended or unavailable · Unable to check**.
5. Explain the result in a sentence, show TfL's own wording and validity period, and keep the source (line status or Journey Planner).

Rules that protect accuracy:

- When a section resolves and the route's stops are **not** inside it, no issue is raised, but a note says so ("…That's not the part of the line this route uses."). If the leg's stops aren't known (fewer than three), matching falls back to *possible impact*. A section is only treated as resolved when **every** station name in it is found on one branch of the line.

- "No reported disruption found" is never presented as a guarantee.
- If line status can't be fetched, the result is **Unable to check**, never "Good service". A station notice on its own doesn't override this.
- Information-only station notices, such as step-free access, are shown as notes and don't change the classification.
- Line-level notices from the Journey Planner that duplicate line status are dropped, and identical alerts are de-duplicated by fingerprint.

The dashboard checks each journey's **usual route** (saved as a small snapshot of lines and stops) against one `/Line/{ids}/Status` call covering every saved journey. It never calls the Journey Planner on render. The Journey Planner is only called when you open a journey, preview a route or ask for alternatives.

## Caching and refresh

**Server-side** (`src/lib/tfl/cache.ts`): an in-memory TTL cache with in-flight request de-duplication (concurrent identical requests share one upstream call) and stale-on-error fallback.

| Data | Fresh for | Served stale if TfL fails | Why |
| --- | --- | --- | --- |
| Line status (rail, river, cable car) | 60 s | up to 30 min, flagged | Changes minute to minute |
| Bus status (~700 lines) | 2 min | up to 30 min, flagged | Large payload |
| Journey Planner | 2 min | up to 10 min, flagged | TfL's `recommendedMaxAgeMinutes` is 5 |
| Stop search and stop details | 24 h | up to 7 days | Rarely change |
| Arrivals | 20 s | **never** | Stale predictions are worse than none |
| Nearby (coordinates rounded to about 100 m) | 10 min | up to 1 h | Stops don't move |
| Route sequences | 24 h | up to 7 days | Timetabled topology |
| Planned works (date-range status) | 30 min | up to 30 min, flagged | Planned in advance |

**Upstream resilience** (`client.ts`): an 8 s timeout (12 s for the Journey Planner), and up to two retries with exponential backoff and jitter for timeouts, network errors, 5xx and real rate limits (429). 404 and invalid-key responses aren't retried.

**Client**: the dashboard and Network screen re-check status every 2 minutes while the tab is visible, and arrivals every 30 seconds. Every data panel shows "Updated HH:MM (x min ago)", a **Refresh** button, and a "May be out of date" marker when the server served stale data, a refresh failed, or the data is older than the panel's threshold.

**Abuse protection**: each client IP has a per-minute token bucket on `/api/*` (journey planning costs 3 tokens). Inputs are validated (IDs, modes, planner locations restricted to the London area, and query length).

## Persistence

**First release: device-local `localStorage`, no accounts.** The UI says this plainly ("Saved on this device only"), and nothing implies sync.

- Keys are versioned (`ltc:v1:…`) and every read is validated with Zod. Corrupt entries are dropped one by one rather than wiping the list.
- Changes in one tab update other tabs through `storage` events.
- Settings → "Delete all my data" removes everything, and "Download my data" exports it as JSON.

**Database schema and migrations: not applicable** to this release. To add accounts and sync later, the repository functions in `src/lib/storage/journeys.ts` are pure and sit behind a `KeyValueBackend`. A suggested Supabase/Postgres schema:

```sql
create table saved_journeys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text check (char_length(name) <= 80),
  origin jsonb not null,
  destination jsonb not null,
  notes text check (char_length(notes) <= 500),
  modes text[] not null default '{}',
  pinned boolean not null default false,
  sort_order int not null default 0,
  usual_route jsonb,
  other_routes jsonb,
  route_snapshot_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table saved_journeys enable row level security;
create policy "own journeys" on saved_journeys
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
```

The same pattern applies to `favourite_stops`, `settings` and `alert_state`.

## Testing

```bash
npm test       # 60 unit + integration tests
npm run e2e    # 10 end-to-end tests (5 scenarios × mobile and desktop)
```

- **Unit**: status normalisation, section detection, disruption matching (line-wide, confirmed, uncertain, multi-service legs, missing data, non-current statuses, notes vs notices, walking-only), alternative ranking and trade-offs, alert de-duplication, journey CRUD (validation, duplicates, edit invalidating the route, pin and reorder, corrupt storage), the TTL cache, and client retries and timeouts.
- **Parsing**: recorded real TfL responses, plus malformed, null and unknown fields.
- **Integration**: service functions and API route handlers against a mocked TfL `fetch`. Covers caching, disambiguation, hub arrivals with partial failure, partial status failure, timeout mapping, input validation and demo isolation.
- **End-to-end** (Playwright, demo mode): dashboard summary; add a journey via keyboard autocomplete, preview, save, open details, alternatives, edit, pin and delete; a single alert with no repeats; network filters; arrivals and favourites.

If Playwright can't find a browser, run `npx playwright install chromium`. `@playwright/test` is pinned to an exact version on purpose.

## Deployment

Any Node host that runs Next.js works. On **Vercel**:

1. Import the repository.
2. Set `TFL_APP_KEY` (and optionally `API_RATE_LIMIT_PER_MINUTE`) in Project → Settings → Environment Variables. Never use a `NEXT_PUBLIC_` prefix for it.
3. Deploy. The API routes run as serverless functions.

On a self-hosted Node server:

```bash
npm ci && npm run build
TFL_APP_KEY=... npm start   # port 3000, or set -p / PORT
```

Notes for production:

- The cache and rate limiter are **per instance**. On serverless or multi-instance setups they're less effective. Swap `TtlCache` and the bucket map for Redis or Upstash behind the same interface (see [next steps](#known-limitations-and-next-steps)).
- Set `x-forwarded-for` correctly at your proxy so rate limiting keys on the real client.
- Security headers (`nosniff`, `X-Frame-Options: DENY`, a referrer policy, and a permissions policy that only allows geolocation on this origin) are set in `next.config.ts`.

## Mocked, incomplete or credential-dependent features

- **Live data without a key** uses TfL's anonymous quota, which is easily exhausted. You'll see "TfL request limit reached" messages. Add `TFL_APP_KEY`.
- **Demo mode** is fixture-based by design. It only includes routes from Waterloo, Blackfriars and Brixton to Euston, arrivals for Waterloo, and a small search index. It's labelled everywhere.
- **Push notifications are not implemented.** There's an in-app alert centre instead (see below).
- **Reminders to check a journey** (a user-requested reminder) are designed for but not built. They need push or scheduled notifications.
- **No accounts or sync.** Data stays on the device.
- **No map.** No map provider or key is needed.

### Enabling push notifications later

`deriveAlerts()` is pure and already handles de-duplication. To add push:

1. Add accounts and move saved journeys server-side (schema above).
2. Store Web Push subscriptions (VAPID keys) per user.
3. Run a scheduled job (for example Vercel Cron, every 2–5 minutes) that fetches line status once for the union of all users' lines, runs `assessRoute` and `deriveAlerts` per journey using the stored watch state, and sends a push for each new alert.
4. Respect the existing preferences, and add quiet hours and per-journey time windows.

## Known limitations and next steps

- **Section-level precision.** Sections are resolved from TfL's wording, which isn't a structured field. Unusual phrasing, or a bus section, falls back to *possible impact*. Loops and branches are handled by checking each ordered route separately.
- **Departures direction** is only filtered on rail modes with a route sequence and a known next stop. Otherwise all directions are shown and labelled as such.
- **Usual times** are a per-device preference (stored locally). There are no push notifications yet, so "Up next" only shows while the app is open.
- **The usual route is a snapshot of lines and stops.** If TfL permanently changes how a journey is routed, the snapshot can drift. Opening the journey shows current options and lets you update it.
- **Bus disruptions** mostly appear as "Special Service" (diversions). These are shown as *possible impact* because the affected stops usually aren't given.
- **Times:** Journey Planner times are shown as TfL returns them (London local time). We don't adjust them.
- **Shared cache and rate limiting** for multi-instance deployments (Redis or Upstash).
- **Accessibility:** follows ARIA patterns for combobox, dialog, switches and live regions, with skip link, focus rings, reduced motion, and status that never relies on colour alone. A full audit with a screen reader user is still recommended.
- **PWA and offline shell**, and step-free accessibility preferences (`accessibilityPreference`) for journey planning.

## Product decisions

- **Next.js and device-local storage** keep the first release simple and private. Accounts are only needed for sync and push.
- **A "usual route" per journey.** The user picks the option they normally take, which makes dashboard checks precise and cheap (no Journey Planner call per render). Up to three other routes seen at the same time are kept, so the card can hint that "another route seen when you saved this avoids the affected line". The hint always points to fresh alternatives.
- **Ranking:** least reported disruption, then duration, changes and walking. No reliability claims.
- **TfL's wording is preserved** next to our plain-English explanation, so users can see exactly what the data says.
- **The visual identity is deliberately not TfL's.** It uses a neutral ink and deep-green palette with an "LTC" mark. Line colours appear only as small identifiers next to line names.
- **Attribution** ("Powered by TfL Open Data…") and the non-affiliation disclaimer appear on every page.
