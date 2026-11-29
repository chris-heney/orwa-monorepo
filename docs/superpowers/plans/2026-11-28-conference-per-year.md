# Conference per year: one row per conference per year

**Date:** 2026-11-28 · **Status:** plan, not started · **Apps touched:** strapi, member-manager, conference-registration, conference-hub, WordPress `rural-water` theme (outside the repo)

## Goal

Treat a conference like every other historic record. Each year's Annual Conference, Equipment Expo and Fall Conference gets its own row, with its own dates, prices, venue, hub copy, tickets, extras, sponsorships and lifecycle (Coming Soon → … → Closed → Archived). Staff can open 2025 or 2024 and see what was done then, and setting up next year never overwrites it. `name + year` stays unique, and most code keys on the conference id alone.

**Timing:** Annual 2026 registration opened 2026-01-12, so the 2027 Annual row has to exist by early January 2027. All three conferences are **Closed** now, which makes this the safe window. Phases 1–3 must be live before the first rollover.

## What exists today (verified 2026-11-28 against production)

- `conferences` has **3 rows, reused every year**: id 1 Annual Conference (`/annual-meeting/`), id 2 Equipment Expo (`/equipment-expo/`), id 3 Fall Conference (`/fall-conference/`). All are Closed and hold 2026 data. **There is no `year` column.**
- Child tables already have `conference` and `year`: registrations, attendees, booths, contestants, teams, sponsors, schedules, feedbacks, taste-test contestants. Data covers 2024–2026:

  | | 2024 | 2025 | 2026 |
  |---|---|---|---|
  | Annual (1) | 213 reg / 571 att | 289 / 587 | 312 / 737 |
  | Expo (2) | 187 / 403 | 192 / 414 | 219 / 451 |
  | Fall (3) | 236 / 623 | **0 / 0** (schedule only, Oct 1–3 2025) | 272 / 621 |

  There are also 5 registrations with `year = NULL` (3 Expo, 2 Fall) and 1 booth with no conference.
- **Catalogs.** Tickets, extras and registration add-ons are manyToMany. In practice each item is linked to exactly one conference, but never to a year, and prices live on the item. Sponsorships are manyToOne to a conference. If Fall 2027 changes a ticket price, Fall 2026's catalog changes too.
- **What people paid survives** catalog edits: registrations store `total`, `non_member_fee` and `items` (line items: key, value, label).
- **Capacity counters are remaining-stock values with no stored total:** `available_contestants` (atomic decrement in the webhook, `FOR UPDATE` in contestant services) and `booths_available` (non-atomic read-modify-write). There is nothing to reset them to at rollover.
- Schedules give real dates for every past year, so backfilled rows can carry true start/end dates. Exception: Annual 2024's schedule is dated **2004-04-10/11**, a typo.
- Terms: all three live terms use `["All Conferences"]`. conference-registration also asks for `ORWA Conference ID #<id>`, which matches nothing today.

## Every place that assumes "conference id = a fixed event"

### Strapi (`apps/strapi`)
| Where | What breaks / changes |
|---|---|
| `api/conference/content-types/conference/schema.json` | No `year`, `slug` not unique, no capacity totals |
| `conference-webhook/controllers/conference-webhook.ts:97` | `currentYear` is computed once at factory start (goes stale across Jan 1); it's the default year in handlers at 741, 889, 939, 993, 1080, 1147, 1229 |
| `conference-webhook/services/conference-webhook.ts:36,973` | Module-level `currentYear` in `getConstants` |
| `conference-webhook/helpers/conference-cycle-year.ts` | Year = `start_date` year, with fallbacks. Becomes `conference.year` |
| `conference-webhook/helpers/ticket-verification.ts:40-89` | Ticket must be linked to the conference id. A new row with no catalog rejects every ticket |
| `conference-webhook/helpers/previous-registration.ts:23-38` | Attach target must match conference **and** year (year becomes redundant) |
| `conference-webhook/controllers/…:798-849, 1084-1095` | Golf decrement on `conferences.id`; booth number = count for `{conference, year}` |
| `conference-contestant/services/conference-contestant.ts:253-256` | Requires `year === conferenceCycleYear(conference)` |
| `conference-summary/services/conference-summary.ts:51` | **Hardcoded** `id === "1" && year === "2024"` canned meal counts |
| `conference-summary` routes `/:id/:year`, `-1` = all | Year becomes derivable from the id |
| `conference-notification` controller | Takes `conferenceId` from body (fine) |
| `helpers/conferenceEmail.ts` | Subjects use `conference.name`, so keep `name` without the year |
| `events-*-roster` APIs | Legacy WordPress-only tables keyed by collection name + `year`, **not** by conference. Unaffected |
| Specs: `conference-webhook.matrix.spec.ts:22-35,783`, `conference-contestant.spec.ts:492`, `conference-summary.spec.ts:24-30` | Encode `conference: 3`, year 2026 |

### conference-registration
| Where | What |
|---|---|
| `AppContextProvider.tsx:122-123`, `App.tsx:21`, `StepNavigation.tsx:62`, `WizardStateSync.tsx:32`, `ConferenceForm.tsx:45` | `?conference_id=`, default **"2"** |
| `data/API.ts:74-76` + `AppContextProvider.tsx:211-213` | Fetches **all** conferences with no pagination (Strapi caps at 25), then finds by id client-side. Breaks once rows grow |
| `ConferenceForm.tsx:204-209` | Closed message chosen by `conferenceId === "1"/"2"/"3"` |
| `App.tsx:26` | Terms identifier `ORWA Conference ID #<id>` |
| `types/types.ts:798-799` | Default payload `conference: 1`, `year: new Date().getFullYear()` |
| `SelectRegisteredOrganization.tsx:13`, `SelectPreviousRegistration.tsx:23`, `ContestantModal.tsx:85` | Previous-registration lookups by browser calendar year |
| `ConferenceForm.tsx:178` | Kiosk link embeds the id |
| Specs: `detectTestMode.spec.ts`, `wizardPersistence.spec.ts`, `sanitizeRegistrationExtras.spec.ts`, `getExtraData.spec.ts` | Ids 2/3, extra ids 34/37 |

### conference-hub
| Where | What |
|---|---|
| `helpers/API.ts:14-17`, `ConferenceKioskContextProvider.tsx:60-61` | `?conference_id=`, default **"3"**. `year = new Date().getFullYear()` filters every child query |
| `sections/form-feedback.tsx:46-47` | Feedback stamped with browser year |
| `ConferenceKioskContextProvider.tsx:119-121`, `sections/dashboard.tsx:20-21` | "Buy Tickets" links pass the id |
| `components/Header.tsx:28`, `sections/schedule.tsx:41`, `helpers/pdfGenerator.ts:217-218,545` | Fallback names, current-year titles |
| `helpers/API.spec.ts` | `conference_id=3`, 2026 |

### Member Manager (`apps/member-manager/src`)
| Where | What |
|---|---|
| `modules/conference/helpers/conferenceSelection.ts` | RaStore `conference.selection = {conference, year}`, default `{1, calendar year}` |
| `helpers/mergeConferenceAcrossTabFilters.ts:11` | `DEFAULT_CONFERENCE_ID = 1`, also re-filled in `filters/BaseFilter.tsx:59-66` |
| `ConferenceEdit.tsx:6,16` | Falls back to id 1 |
| `attendees/AttendeeList.tsx:34,102,109` | Voting columns only when `conference === 1` |
| `attendees/AttendeeFormFields.tsx:144,330,345` | Layout by `id === 1 \|\| 3`; Voting Delegates card only for 1. **Bug:** the hidden `conference`/`year` inputs (`:352-374`) live inside that card, so they only exist on Annual non-vendor forms |
| `filters/BaseFilter.tsx:43-47,142-152` | Year list hardcoded `currentYear+1 … 2024`; separate Conference radio |
| `ConferenceFilters.tsx:68-97` | Year hidden for tickets/extras/addons/edit/sponsorships |
| `helpers/listQueryFilters.ts:11-23,254-297` | Strips `year` for catalogs; picker scope = conference + year |
| Hidden conference/year defaults on create forms | `ConferenceRegistrations.tsx:78-100`, `ConferenceBooths.tsx:68-82`, `ConferenceTeams.tsx:98-112`, `ConferenceContestants.tsx:64-95` (+ `contestantFormDefaults.ts`), `TasteTestContestants.tsx:58-61,134-143`, `sponsors/*` (`SponsorFormFields`, `CreateSponsor`, `EditSponsor`, `sponsorWritePayload.ts:216-229`, `CalculateSponsorCost.tsx:35`), `AttendeeFormFields.tsx:121-135` |
| `components/summary/useConferenceMetrics.ts:84,180-186,230` | "Archive mode" when start_date year ≠ selected year; **prior-year comparison = same id, year-1** (breaks); summary endpoint by id/year |
| `modules/Schedule/*` | Keyed by conference + year; `DuplicateScheduleModal` mixes documentId target with numeric source; `ScheduleForm.tsx:22-26` reads context keys that no longer exist (already broken) |
| `components/RandomAttendeeGenerator.tsx:35-86` | Attendees by ticket + year with no conference filter |
| Catalog editors | `ConferenceFormFields.tsx:263-295`, `ConferenceTickets.tsx`, `extras/*`, `RegistrationAddons.tsx`, `ConferenceGiving.tsx` |
| `components/ConferenceForm.tsx:29` | Hub link `?conference_id=${record.id}` (documentId) |
| `modules/dashboard/_components/ConferencesCard.tsx` | "Next conference" = earliest future start_date. Already works per row |
| Already data-driven (keep) | `helpers/conferenceCapabilities.ts`, contest tab visibility. Works as long as each row has its own catalog links |
| Specs with `conference: 1/2/3` | `selectFilters`, `listQueryFilters`, `contestantFormDefaults`, `conferenceMetricContestants`, `DatagridExpandEdit`, `sponsorWritePayload`, `DataProviderFactory`, `serializeStrapiFilters` |

### WordPress theme (`rural-water`, live copy at `/mnt/d/projects/orwa/website/wp-content/themes/rural-water/`)
| Where | What |
|---|---|
| `conferences.php:415-433` `load_conferences()` | Indexes **all** conferences by id; `key` = lowercased name, `protectedUri` = slug |
| `conferences.php:372-389` `conference_status_redirect()` | First row whose slug prefixes the URI wins, which would be the **oldest** row after the change. Redirects `/fall-conference/` → `conference-hub/?conference_id=<that id>` |
| `conferences.php:138-147` `get_conference_id_by_key()` | First name match wins. Feeds the `[conference-schedule-table]`, `[conference-booth-count]` and `[conference-schedule-download]` shortcodes and REST `orwa/v1/conference-schedule/{key}` |
| `conferences.php:438` `load_schedule()` | `conference=id & year=date('Y')` |
| `page-digital-badge.php:431` | `[conference-schedule-table key="fall-conference"]` |

### Other
- `scripts/reconcile-and-cancel-golf-overage.ts` (+ spec): one-off pinned to id 3 / 2026. Leave as is; it's historical.
- awards / scholarship `nextConferenceYear`: date math only, unaffected.

## Design

### D1. Data model
- **`conferences` gains:**
  - `year` (integer, required)
  - `contestant_capacity` and `booth_capacity` (integers, the totals that rollover resets the counters to)
  - `has_voting_delegates` (boolean; replaces the `id === 1` checks)
  - `backfilled` (boolean, marks reconstructed history)
- **Series key = `slug`** (`/annual-meeting/`, `/equipment-expo/`, `/fall-conference/`). That's the stable identity across years for public links and WordPress. No new "series" table: three series don't justify it, and the slug already exists and WordPress already uses it.
- **Uniqueness:** `(name, year)` and `(slug, year)`.
  - Enforced in a conference lifecycle (`beforeCreate`/`beforeUpdate`, 400 with a clear message).
  - Also enforced by MySQL unique indexes, added by the migration script. Strapi has no composite-unique attribute.
- `name` stays the event name (no year in it), so email subjects, hub headers and the contest predicates are unchanged. The display everywhere is `{year} {name}`.
- **Child `year` columns stay.** WordPress, exports and many queries read them. They become derived: a shared lifecycle stamps `year = conference.year` on create and on conference change, and the webhook stops trusting the client year. Dropping them is a later cleanup, not part of this.
- **Catalogs become per-instance.** From the 2027 rollover forward, every row gets **its own copies** of tickets, extras (with the `included`/`excluded` cross-links remapped), add-ons and sponsorships. The manyToMany shape stays (no schema churn); it's just never shared across years again.

### D2. Lifecycle
- Status enum unchanged, applied per row: Coming Soon → Online Registration → Online Registration Closed → Kiosk Registration → Closed → Archived.
- **Archived = read-only** in Member Manager: form fields disabled, inline "create" and bulk actions hidden, and a banner saying it's a historic record. Only the Status field stays editable, so an admin can un-archive to fix a mistake.
- Strapi rejects public webhook writes against an **Archived** conference. Today it never checks status.
- Per series, the **current** instance = newest year whose status ≠ Archived, else the newest year.

### D3. Rollover: "Start {year+1} {name}"
A Conference Manager action on a Closed or Archived row. It runs server-side as `POST /api/conferences/:documentId/rollover` in one DB transaction:
1. Copy the row to `year + 1` with status **Coming Soon**. Copied: venue, prices, hub accordions (Conference Details / Attendee / Vendor Information), closed message, brochure link, recipient email, logo and booth map (same media files), `has_voting_delegates`, capacities. Counters reset: `available_contestants = contestant_capacity`, `booths_available = booth_capacity`.
2. Dates move by **364 days** (52 weeks), so a Wed–Fri conference stays Wed–Fri, and the dialog shows the proposed dates for staff to correct. All date fields move together: start, end, registration_start, online_registration_end, registration_end.
3. Copy tickets, extras (remap includes/excludes), add-ons and sponsorships, linked to the new row only.
4. Copy the schedule through the existing schedule duplicate service, retargeted to the new conference id. This also fixes its documentId/numeric mismatch.
5. Optional, checked by default: mark the source row Archived.
6. Refuse if `(slug, year+1)` already exists.

### D4. Public resolution (keeps every existing link working)
- New `GET /api/conferences/resolve?conference_id=<any id>&slug=<slug>&year=<optional>`. It returns the **current** instance of the series that id or slug belongs to, or the exact year if `year` is given.
  - Old links `?conference_id=1|2|3`, kiosk QR codes and WordPress redirects therefore keep working forever: id 3 maps to series `/fall-conference/`, which maps to the current Fall row.
  - An explicit `&year=2025` gives read-only history (useful for the hub's PDFs).
- **conference-registration** and **conference-hub**:
  - load through `resolve` (fixes the 25-row cap);
  - take `year` from `conference.year`, never the browser clock;
  - drop the `"1"/"2"/"3"` closed-message switch (use the row's `closed_message`);
  - drop the `conference: 1` default payload;
  - keep the default-id fallbacks only as a last resort via `resolve`.
  - Generated links (kiosk, Buy Tickets) use the **resolved** id.
- Terms identifier becomes `ORWA Conference: <slug>`. The `ORWA Conference ID #` string is dropped; it matches nothing today.
- **WordPress theme** (deployed separately, after Strapi):
  - `load_conferences()` keeps only the current instance per slug: max year with status ≠ Archived, else max year.
  - Redirects, shortcodes and the REST route therefore resolve to the current year.
  - `load_schedule()` uses that instance's `year` instead of `date('Y')`.

### D5. Member Manager
- **Selection = one conference id.** `conference.selection = {conference: <documentId>}`; year is read from the row. A one-time client migration maps the old `{conference: 1|2|3, year}` (local and synced `user_preferences`) to the matching `(slug, year)` row, falling back to the current instance. This follows the RaStore poison lessons: never crash on an unknown id, self-heal to default.
- **Default** = the next upcoming instance (same rule as `ConferencesCard`), replacing `DEFAULT_CONFERENCE_ID = 1`.
- **Header switcher**, on every Conference Manager tab: `2026 ▾  FALL CONFERENCE [ARCHIVED] ▾ : TOOLS`.
  - The year menu lists the years that exist for the selected series.
  - The name menu lists the series that exist for the selected year.
  - Picking either changes the one selected id. If that series has no row for the chosen year, it picks the nearest year.
  - Status shows as a suffix: shown for Archived/Closed, hidden otherwise (matches the `ConferenceStatus sx` idea).
- **Filter drawer:** the Conference + Year pickers stay but drive the same single selection, shown on **every** tab, catalogs and Edit included, since those are now per-year too. Remove the hardcoded `currentYear+1 … 2024` list; years come from the data.
- **Child queries** filter by `conference` only. Inline create forms keep writing `year` from the selected row (server re-stamps anyway).
- Replace `id === 1` / `id === 1 || 3` with `has_voting_delegates`. Move the hidden conference/year inputs out of the Voting card.
- **Summary:** "last year" = sibling row `(slug, year-1)`. Drop the start-date "archive mode" hack. Port the canned `id 1 / 2024` meal counts to the new 2024 Annual id, or delete them if staff don't need them (decision below).
- Archived rows are read-only (D2). The Rollover button sits on the Edit tab / Tools.

## Migration (the one-way door)

**Phase order:** schema first, data later. Strapi adds columns at boot from `schema.json`, so the data move is a separate idempotent script (`scripts/conference-per-year-migrate.ts`). It has `--dry-run` and `--apply` modes and runs in one transaction.

1. **Backups.** `mysqldump strapi_prod_v5` to `tmp/` and to the server. Tag the running Strapi image as rollback.
2. **Existing rows 1/2/3 become the 2026 instances:** `year = 2026`. Set `contestant_capacity`/`booth_capacity` from the current config, which needs a staff answer for Fall: is it 43 or 44? Set `has_voting_delegates = true` for Annual. Keeping ids 1/2/3 as 2026 means every link, QR code and bookmark points at the latest real year until the first rollover.
3. **Backfill 6 rows:** Annual / Expo / Fall × 2024 and 2025.
   - Fields: name, slug, `year`, status **Archived**, `backfilled = true`, `start_date`/`end_date` from that year's schedule (Annual 2024 corrected 2004 → 2024; data otherwise as found), venue copied **only if staff confirm it didn't change**. Everything else is blank.
   - The Member Manager banner says: "Reconstructed from registrations and schedules; original settings weren't kept."
4. **Repoint children:** for each of the 9 child tables, move rows with `year ∈ {2024, 2025}` from conference 1/2/3 to the matching backfilled row (update the `*_conference_lnk` tables). Before and after counts per `(table, slug, year)` must match exactly; the script aborts on any mismatch.
5. **Historic catalogs:** link each backfilled row to the ticket, extra and add-on records its own attendees and line items actually reference (manyToMany allows it; nothing about old prices is invented). Sponsorships referenced by historic sponsors are linked the same way. These shared links exist **only** for history; from 2027 on, rollover copies.
6. **Leftovers:** 5 registrations with `year = NULL` (their dates fall inside the 2024 and 2026 windows). Assign by `registration_date` against each instance's registration window, and list them in the script output. The 1 booth with no conference is left alone and reported.
7. Add the unique indexes. Rehearse the whole script on the local prod copy (3307, fresh dump) and diff the counts before touching production.

## Phases and deploy order

Each phase ships on its own and leaves everything working.

1. **Strapi, backward compatible.**
   - Schema fields; lifecycles (uniqueness, year stamping); the `resolve` endpoint; webhook uses `conference.year` and fixes the stale `currentYear`; Archived write guard; summary endpoint accepts id-only.
   - Old clients keep working because ids 1/2/3 stay valid.
   - Specs updated.
2. **Migration script** (`scripts/conference-per-year-migrate.ts`). Rehearsed locally 2026-11-28: 7,481 linked children verified, rerun refuses. **Run on production together with phase 4**, because current Member Manager filters `conference 1 + year 2024`, which is empty once history moves to its own rows. Public apps and WordPress are unaffected by the migration alone (ids 1/2/3 stay the lowest, so they're still first-match, and they're still 2026). WordPress (phase 6) must ship before the first rollover (phase 5).
3. **Public apps:** conference-registration and conference-hub switch to `resolve` and conference year. Build with the `env -u VITE_*` recipe, then rsync, flush and check the hash.
4. **Member Manager:** single-id selection + migration of saved prefs, header switcher, drawer, Archived read-only, voting flag, summary prior-year sibling, schedule fixes, catalog tabs per instance. Visual check in light and dark mode on 2024 / 2025 / 2026 rows.
5. **Rollover action**, Strapi + Member Manager. Rehearse on the local copy by rolling Annual 2026 → 2027, then do it for real together with staff.
6. **WordPress theme:** current instance per slug, schedule year. Deploy after phase 2. Before then, the oldest-row-wins bug can't trigger because only one row per slug exists.

Verification for every phase: specs plus a headless browser run on real (local-copy) data, then read-only production smoke tests (no public form submits). Consistent with the 2026-11-28 lesson, file parsing and browser-only paths are exercised in a real browser, not just vitest.

## Decision log

| Question | Options | Choice | Why |
|---|---|---|---|
| Stable identity across years | (a) new `conference_series` table; (b) `slug` as series key; (c) keep a fixed "master" id | **b** | Three series; slug already exists, WordPress already keys on it; no new relation to migrate. Revisit only if series gain their own settings |
| Year in the name? | "Fall Conference 2027" vs `name` + `year` | **separate `year`** | Unique `(name, year)` as asked; email subjects, contest predicates and hub copy keep working |
| Which rows keep ids 1/2/3 | Oldest year vs newest | **2026** | All current config is 2026; every live link stays on the latest year until rollover |
| Catalogs | Keep shared vs copy per year | **copy per year from 2027**; backfilled years link what history actually used | Shared catalogs are exactly the "overwritten history" problem; copying is the only way prices stay true |
| Capacity reset | Recompute from history vs new total fields | **`*_capacity` fields** | The counters are remaining stock with no stored total; resetting needs a source of truth |
| Date shift on rollover | +1 calendar year vs +364 days | **+364 days, editable in dialog** | Keeps the weekday pattern; staff confirm |
| Old public links | Break / redirect per year / resolve by series | **resolve to current instance** | QR codes, WordPress pages and bookmarks never break |
| Child `year` columns | Drop vs keep derived | **keep, server-stamped** | WordPress and rosters read them; dropping is a separate cleanup |
| Archived editing | Fully locked vs status-only | **status-only editable** | History is safe; mistakes can still be undone by un-archiving |

## Staff answers (2026-11-28)

1. **Fall 2025 was cancelled.** Add `Cancelled` to the status enum (Member Manager status choices, chip colour, public apps treat it as closed). The Fall 2025 backfilled row gets status Cancelled and keeps its schedule rows.
2. **Annual venues alternate between two places.** Venue stays a per-row component, editable any year. Rollover's dialog offers every distinct venue the series has used and defaults to the row from **two years back** when the series alternates (falls back to last year). Backfilled rows get no venue (unknown), editable later.
3. **Golf capacity:** no decision needed. Migration sets `contestant_capacity = active Golfer contestants + available_contestants` per 2026 row (Fall 2026 = 43), and `booth_capacity = booths sold + booths_available`. Both editable.
4. **Canned 2024 Annual meal counts:** keep them as data. New `archived_headcounts` JSON field on the conference. The summary service reads it when present, the hardcoded `id === "1" && year === "2024"` branch is removed, and the migration writes the values onto the 2024 Annual row.

## Rollout status (2026-11-29)

| Phase | State |
| --- | --- |
| 1. Strapi schema, resolve endpoint, uniqueness | Live |
| 2. Data migration | Applied to production 2026-11-29 02:12 UTC: 7,481 linked records verified, before = after |
| 3. conference-registration / conference-hub resolve links | Live |
| 4. Member Manager per-year browsing (`index.cdb4a9d8.js`) | Live |
| 5. Rollover action | Not started; needed before the Annual 2027 row (early January) |
| 6. WordPress `conferences.php` (current instance per slug) | Not started; must ship before the first rollover |

Production rows after migration: Annual 22 (2024) / 23 (2025) / 1 (2026);
Expo 24 / 25 / 2; Fall 26 (2024) / 27 (2025, Cancelled) / 3 (2026).

Rollback: DB dump `/root/backups/strapi_prod_v5-2026-11-29-0211-pre-conference-migration-apply.sql.gz`,
image `ghcr.io/chris-heney/orwa-monorepo/strapi:rollback-2026-11-29-pre-migration-apply` (both on admin.orwa.org).

Follow-up noted in the live check: a Cancelled year's summary still says "Wrapped N days ago".
