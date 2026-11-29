/**
 * One-time data migration: one conference row per event per year.
 *
 * Today the three conference rows (1 Annual, 2 Expo, 3 Fall) are reused every
 * year and child records tell years apart with their own `year` column. This
 * script, in ONE transaction:
 *   1. gives undated registrations a year from their registration_date;
 *   2. marks rows 1/2/3 as the 2026 instances (year, voting flag, capacities);
 *   3. creates the 2024 and 2025 rows for each event (Archived; Fall 2025
 *      Cancelled), dated from that year's schedule, flagged `backfilled`;
 *   4. moves every 2024/2025 child record onto its year's row;
 *   5. links each backfilled row to the tickets / extras / add-ons its own
 *      records actually used (nothing about old prices is invented);
 *   6. moves the canned 2024 Annual meal counts onto that row;
 *   7. proves the move: per table, every (event, year) count before equals the
 *      count on the matching row after, and no 2024/2025 record is left on
 *      rows 1/2/3. Any mismatch rolls everything back.
 *
 * Default is a dry run (everything, then ROLLBACK). `--apply` commits.
 *
 *   DB_HOST=127.0.0.1 DB_PORT=3307 DB_USER=… DB_PASSWORD=… DB_NAME=strapi_prod \
 *     npx tsx scripts/conference-per-year-migrate.ts [--apply]
 */
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { countsAgainstGolfCapacity } from "../apps/strapi/src/shared/conference-contest";

const require = createRequire(import.meta.url);
// Strapi already ships the driver; no new dependency.
const mysql = require("../apps/strapi/node_modules/mysql2/promise");

export const LIVE_YEAR = 2026;
export const BACKFILL_YEARS = [2024, 2025] as const;
export const EVENTS = [
  { id: 1, name: "Annual Conference", slug: "/annual-meeting/", votingDelegates: true },
  { id: 2, name: "Equipment Expo", slug: "/equipment-expo/", votingDelegates: false },
  { id: 3, name: "Fall Conference", slug: "/fall-conference/", votingDelegates: false },
] as const;
/** Fall 2025 was cancelled (staff, 2026-11-28); every other past year is Archived. */
export const backfillStatus = (eventId: number, year: number) =>
  eventId === 3 && year === 2025 ? "Cancelled" : "Archived";

/** Child collections that carry `conference` + `year`. */
export const CHILD_TABLES = [
  { table: "conference_registrations", link: "conference_registrations_conference_lnk", fk: "conference_registration_id" },
  { table: "conference_attendees", link: "conference_attendees_conference_lnk", fk: "conference_attendee_id" },
  { table: "conference_booths", link: "conference_booths_conference_lnk", fk: "conference_booth_id" },
  { table: "conference_contestants", link: "conference_contestants_conference_lnk", fk: "conference_contestant_id" },
  { table: "conference_teams", link: "conference_teams_conference_lnk", fk: "conference_team_id" },
  { table: "conference_sponsors", link: "conference_sponsors_conference_lnk", fk: "conference_sponsor_id" },
  { table: "conference_schedules", link: "conference_schedules_conference_lnk", fk: "conference_schedule_id" },
  { table: "conference_feedbacks", link: "conference_feedbacks_conference_lnk", fk: "conference_feedback_id" },
  { table: "taste_test_contestants", link: "taste_test_contestants_conference_lnk", fk: "taste_test_contestant_id" },
] as const;

/** The notice published when Fall 2025 was called off (kept in conference-hub until now). */
export const FALL_2025_CANCELLED_MESSAGE = "ORWA Sequoyah Fall Conference, October 1-3, 2025:\n\nEVENT CANCELED!\n\nWe regret to inform you that the 2025 ORWA Sequoyah Fall Conference, originally scheduled for October 1\u20133, has been canceled. A recent fire at the host facility has caused significant damage and disrupted operations, making it impossible for the event to move forward as planned.\n\nWe know many of you were looking forward to this year's conference - we were too. This decision was not made lightly, and we deeply appreciate your understanding and continued support during this unexpected situation.\n\nAt this time, no rescheduled date is planned, but we are hopeful we'll be able to return to Sequoyah Lodge in the future. In the meantime, we'll keep you informed of any updates or alternate opportunities to connect later in the year.\n\nThank you again for your patience and support.";

/** Staff-confirmed 2024 Annual meal headcounts, previously hardcoded in the summary service. */
export const ANNUAL_2024_HEADCOUNTS = [
  [0, { name: "Lunch", count: 173, key: "Lunch" }],
  [1, { name: "Dinner", count: 175, key: "Dinner" }],
];

export type CountKey = `${string}|${number}|${number | "null"}`;
export const countKey = (table: string, conferenceId: number, year: number | null): CountKey =>
  `${table}|${conferenceId}|${year ?? "null"}`;

/**
 * Where a child row (on legacy conference `eventId`, year `year`) must end up.
 * Pure so the spec can pin the mapping.
 */
export const targetConferenceId = (
  eventId: number,
  year: number | null,
  backfillIds: ReadonlyMap<string, number>
): number => (year != null && backfillIds.get(`${eventId}|${year}`)) || eventId;

/** Expected after-counts from the before-counts and the new rows. */
export const expectedCounts = (
  before: ReadonlyMap<CountKey, number>,
  backfillIds: ReadonlyMap<string, number>
): Map<CountKey, number> => {
  const legacy = new Set<number>(EVENTS.map((event) => event.id));
  const expected = new Map<CountKey, number>();
  for (const [key, count] of before) {
    const [table, conf, yearText] = key.split("|");
    const conferenceId = Number(conf);
    const year = yearText === "null" ? null : Number(yearText);
    const target = legacy.has(conferenceId) ? targetConferenceId(conferenceId, year, backfillIds) : conferenceId;
    const next = countKey(table, target, year);
    expected.set(next, (expected.get(next) ?? 0) + count);
  }
  return expected;
};

/** A schedule typo put Annual 2024 in 2004: keep month/day, take the conference's year. */
export const dateInYear = (date: string | null, year: number): { value: string | null; corrected: boolean } => {
  if (!date) return { value: null, corrected: false };
  const value = `${year}${date.slice(4, 10)}`;
  return { value, corrected: value !== date.slice(0, 10) };
};

const documentId = () => {
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  return Array.from(randomBytes(24), (byte) => alphabet[byte % alphabet.length]).join("");
};

const isoDate = (value: unknown): string | null => {
  if (value == null) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
};

type Connection = {
  query: (sql: string, params?: unknown[]) => Promise<[any, any]>;
  beginTransaction: () => Promise<void>;
  commit: () => Promise<void>;
  rollback: () => Promise<void>;
  end: () => Promise<void>;
};

const snapshotCounts = async (db: Connection) => {
  const counts = new Map<CountKey, number>();
  for (const { table, link, fk } of CHILD_TABLES) {
    const [rows] = await db.query(
      `SELECT l.conference_id AS c, t.year AS y, COUNT(*) AS n FROM ${table} t JOIN ${link} l ON l.${fk} = t.id GROUP BY l.conference_id, t.year`
    );
    for (const row of rows) counts.set(countKey(table, Number(row.c), row.y == null ? null : Number(row.y)), Number(row.n));
  }
  return counts;
};

export const migrate = async (db: Connection, report: Record<string, unknown>) => {
  // ── Preconditions ─────────────────────────────────────────────────────────
  const [conferences] = await db.query(
    "SELECT id, name, slug, year, backfilled, booths_available, available_contestants, created_by_id FROM conferences ORDER BY id FOR UPDATE"
  );
  const ids = conferences.map((row: any) => Number(row.id));
  if (conferences.some((row: any) => row.backfilled)) throw new Error("Already migrated: backfilled conference rows exist.");
  for (const event of EVENTS) {
    const row = conferences.find((candidate: any) => Number(candidate.id) === event.id);
    if (!row || row.slug !== event.slug) throw new Error(`Expected conference ${event.id} with slug ${event.slug}; found ${JSON.stringify(row)}`);
  }
  if (ids.length !== EVENTS.length) throw new Error(`Expected exactly 3 conference rows, found ids ${ids.join(",")}`);
  const author = conferences[0].created_by_id ?? null;

  // ── 1. Undated registrations take the year they were registered in ──────
  const [undated] = await db.query(
    `SELECT r.id, r.registration_date, l.conference_id FROM conference_registrations r
       JOIN conference_registrations_conference_lnk l ON l.conference_registration_id = r.id
      WHERE r.year IS NULL AND r.registration_date IS NOT NULL`
  );
  report.undatedRegistrations = undated.map((row: any) => ({
    id: row.id,
    conference: row.conference_id,
    registration_date: isoDate(row.registration_date),
  }));
  if (undated.length) {
    await db.query(
      `UPDATE conference_registrations SET year = YEAR(registration_date) WHERE year IS NULL AND registration_date IS NOT NULL AND id IN (?)`,
      [undated.map((row: any) => row.id)]
    );
  }

  const before = await snapshotCounts(db);

  // ── 2. Rows 1/2/3 are the 2026 instances ────────────────────────────────
  const capacities: Record<number, { booth_capacity: number | null; contestant_capacity: number | null }> = {};
  for (const event of EVENTS) {
    const row = conferences.find((candidate: any) => Number(candidate.id) === event.id);
    const [[{ booths }]] = await db.query(
      `SELECT COUNT(*) AS booths FROM conference_booths b JOIN conference_booths_conference_lnk l ON l.conference_booth_id = b.id WHERE l.conference_id = ? AND b.year = ?`,
      [event.id, LIVE_YEAR]
    );
    const [contestants] = await db.query(
      `SELECT c.id, c.status, t.name, t.context FROM conference_contestants c
         JOIN conference_contestants_conference_lnk l ON l.conference_contestant_id = c.id
         LEFT JOIN conference_contestants_conference_ticket_lnk tl ON tl.conference_contestant_id = c.id
         LEFT JOIN conference_tickets t ON t.id = tl.conference_ticket_id
        WHERE l.conference_id = ? AND c.year = ?`,
      [event.id, LIVE_YEAR]
    );
    const activeGolfers = contestants.filter(
      (contestant: any) => contestant.status !== "cancelled" && countsAgainstGolfCapacity({ name: contestant.name, context: contestant.context })
    ).length;
    capacities[event.id] = {
      booth_capacity: row.booths_available == null ? null : Number(row.booths_available) + Number(booths),
      contestant_capacity: row.available_contestants == null ? null : Number(row.available_contestants) + activeGolfers,
    };
    await db.query(
      `UPDATE conferences SET year = ?, has_voting_delegates = ?, backfilled = 0, booth_capacity = ?, contestant_capacity = ? WHERE id = ?`,
      [LIVE_YEAR, event.votingDelegates ? 1 : 0, capacities[event.id].booth_capacity, capacities[event.id].contestant_capacity, event.id]
    );
  }
  report.liveYearCapacities = capacities;

  // ── 3. Backfilled rows for 2024 / 2025 ───────────────────────────────────
  const backfillIds = new Map<string, number>();
  const backfilled: unknown[] = [];
  for (const event of EVENTS) {
    for (const year of BACKFILL_YEARS) {
      const [[span]] = await db.query(
        `SELECT MIN(DATE(s.date)) AS first_day, MAX(DATE(s.date)) AS last_day FROM conference_schedules s
           JOIN conference_schedules_conference_lnk l ON l.conference_schedule_id = s.id
          WHERE l.conference_id = ? AND s.year = ?`,
        [event.id, year]
      );
      const start = dateInYear(isoDate(span.first_day), year);
      const end = dateInYear(isoDate(span.last_day), year);
      const status = backfillStatus(event.id, year);
      const headcounts = event.id === 1 && year === 2024 ? JSON.stringify(ANNUAL_2024_HEADCOUNTS) : null;
      const closedMessage = status === "Cancelled" ? FALL_2025_CANCELLED_MESSAGE : null;
      const [result] = await db.query(
        `INSERT INTO conferences
           (document_id, name, slug, year, status, start_date, end_date, backfilled, has_voting_delegates,
            archived_headcounts, closed_message, created_at, updated_at, published_at, created_by_id, updated_by_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, NOW(3), NOW(3), NOW(3), ?, ?)`,
        [documentId(), event.name, event.slug, year, status, start.value, end.value, event.votingDelegates ? 1 : 0, headcounts, closedMessage, author, author]
      );
      backfillIds.set(`${event.id}|${year}`, Number(result.insertId));
      backfilled.push({
        id: Number(result.insertId),
        name: event.name,
        year,
        status,
        start_date: start.value,
        end_date: end.value,
        dateCorrected: start.corrected || end.corrected ? `${isoDate(span.first_day)}..${isoDate(span.last_day)}` : undefined,
      });
    }
  }
  report.backfilled = backfilled;

  // ── 4. Move 2024/2025 children onto their year's row ─────────────────────
  for (const { table, link, fk } of CHILD_TABLES) {
    for (const [key, target] of backfillIds) {
      const [eventId, year] = key.split("|").map(Number);
      await db.query(
        `UPDATE ${link} l JOIN ${table} t ON t.id = l.${fk} SET l.conference_id = ? WHERE l.conference_id = ? AND t.year = ?`,
        [target, eventId, year]
      );
    }
  }

  // ── 5. Historic catalogs: what each backfilled year's records actually used ─
  const catalogLinks: Record<number, { tickets: number; extras: number; addons: number }> = {};
  const linkCatalog = async (
    linkTable: string,
    itemFk: string,
    itemOrd: string,
    conferenceId: number,
    itemIds: number[]
  ) => {
    let ord = 0;
    for (const itemId of itemIds) {
      ord += 1;
      const [[{ next }]] = await db.query(
        `SELECT COALESCE(MAX(conference_ord), 0) + 1 AS next FROM ${linkTable} WHERE ${itemFk} = ?`,
        [itemId]
      );
      await db.query(
        `INSERT INTO ${linkTable} (${itemFk}, conference_id, conference_ord, ${itemOrd}) VALUES (?, ?, ?, ?)`,
        [itemId, conferenceId, next, ord]
      );
    }
    return itemIds.length;
  };
  const distinctIds = (rows: any[], column: string) =>
    [...new Set(rows.map((row) => Number(row[column])).filter((id) => Number.isFinite(id) && id > 0))].sort((a, b) => a - b);

  for (const conferenceId of backfillIds.values()) {
    const [tickets] = await db.query(
      `SELECT tl.conference_ticket_id AS id FROM conference_attendees_conference_ticket_lnk tl
         JOIN conference_attendees_conference_lnk cl ON cl.conference_attendee_id = tl.conference_attendee_id WHERE cl.conference_id = ?
       UNION SELECT tl.conference_ticket_id FROM conference_contestants_conference_ticket_lnk tl
         JOIN conference_contestants_conference_lnk cl ON cl.conference_contestant_id = tl.conference_contestant_id WHERE cl.conference_id = ?`,
      [conferenceId, conferenceId]
    );
    const [extras] = await db.query(
      `SELECT il.conference_extra_id AS id FROM conference_attendees_cmps c
         JOIN components_shared_field_metas_item_lnk il ON il.field_meta_id = c.cmp_id
         JOIN conference_attendees_conference_lnk cl ON cl.conference_attendee_id = c.entity_id
        WHERE c.component_type = 'shared.field-meta' AND c.field = 'items' AND cl.conference_id = ?
       UNION SELECT il.conference_extra_id FROM conference_booths_cmps c
         JOIN components_shared_field_metas_item_lnk il ON il.field_meta_id = c.cmp_id
         JOIN conference_booths_conference_lnk cl ON cl.conference_booth_id = c.entity_id
        WHERE c.component_type = 'shared.field-meta' AND c.field = 'items' AND cl.conference_id = ?
       UNION SELECT il.conference_extra_id FROM conference_registrations_cmps c
         JOIN components_conference_line_items_item_lnk il ON il.line_items_id = c.cmp_id
         JOIN conference_registrations_conference_lnk cl ON cl.conference_registration_id = c.entity_id
        WHERE c.component_type = 'conference.line-items' AND c.field = 'items' AND cl.conference_id = ?`,
      [conferenceId, conferenceId, conferenceId]
    );
    const [addons] = await db.query(
      `SELECT al.registration_addon_id AS id FROM conference_registrations_cmps c
         JOIN components_conference_line_items_addon_lnk al ON al.line_items_id = c.cmp_id
         JOIN conference_registrations_conference_lnk cl ON cl.conference_registration_id = c.entity_id
        WHERE c.component_type = 'conference.line-items' AND c.field = 'items' AND cl.conference_id = ?`,
      [conferenceId]
    );
    catalogLinks[conferenceId] = {
      tickets: await linkCatalog("conference_tickets_conferences_lnk", "conference_ticket_id", "conference_ticket_ord", conferenceId, distinctIds(tickets, "id")),
      extras: await linkCatalog("conference_extras_conferences_lnk", "conference_extra_id", "conference_extra_ord", conferenceId, distinctIds(extras, "id")),
      addons: await linkCatalog("registration_addons_conferences_lnk", "registration_addon_id", "registration_addon_ord", conferenceId, distinctIds(addons, "id")),
    };
  }
  report.catalogLinks = catalogLinks;

  // ── 7. Prove it ──────────────────────────────────────────────────────────
  const after = await snapshotCounts(db);
  const expected = expectedCounts(before, backfillIds);
  const mismatches: string[] = [];
  for (const key of new Set([...expected.keys(), ...after.keys()])) {
    if ((expected.get(key) ?? 0) !== (after.get(key) ?? 0)) {
      mismatches.push(`${key}: expected ${expected.get(key) ?? 0}, found ${after.get(key) ?? 0}`);
    }
  }
  for (const key of after.keys()) {
    const [, conf, yearText] = key.split("|");
    if (EVENTS.some((event) => event.id === Number(conf)) && BACKFILL_YEARS.includes(Number(yearText) as never)) {
      mismatches.push(`${key}: a ${yearText} record is still on legacy row ${conf}`);
    }
  }
  const total = (counts: Map<CountKey, number>) => [...counts.values()].reduce((sum, n) => sum + n, 0);
  report.totals = { before: total(before), after: total(after) };
  if (total(before) !== total(after)) mismatches.push(`total linked children changed: ${total(before)} → ${total(after)}`);
  report.countsAfter = Object.fromEntries([...after].sort(([a], [b]) => a.localeCompare(b)));
  if (mismatches.length) {
    report.mismatches = mismatches;
    throw new Error(`Count verification failed:\n${mismatches.join("\n")}`);
  }
  report.verified = true;
};

const main = async () => {
  const apply = process.argv.includes("--apply");
  const env = (name: string) => {
    const value = process.env[name];
    if (!value) throw new Error(`${name} is required`);
    return value;
  };
  const db: Connection = await mysql.createConnection({
    host: env("DB_HOST"),
    port: Number(process.env.DB_PORT ?? 3306),
    user: env("DB_USER"),
    password: env("DB_PASSWORD"),
    database: env("DB_NAME"),
    dateStrings: ["DATE"],
  });
  const report: Record<string, unknown> = { mode: apply ? "apply" : "dry-run", database: `${process.env.DB_HOST}:${process.env.DB_PORT}/${process.env.DB_NAME}`, at: new Date().toISOString() };
  const here = dirname(fileURLToPath(import.meta.url));
  const out = join(here, "..", "tmp", `conference-per-year-${report.mode}-${Date.now()}.json`);
  try {
    await db.beginTransaction();
    await migrate(db, report);
    if (apply) await db.commit();
    else await db.rollback();
    report.outcome = apply ? "committed" : "rolled back (dry run)";
  } catch (error) {
    await db.rollback().catch(() => undefined);
    report.outcome = "rolled back (error)";
    report.error = error instanceof Error ? error.message : String(error);
    process.exitCode = 1;
  } finally {
    await db.end();
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`);
  }
  const { countsAfter, ...summary } = report;
  console.log(JSON.stringify(summary, null, 2));
  console.log(`full report: ${out}`);
};

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  void main();
}
