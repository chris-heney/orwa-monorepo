/**
 * Conferences are one row per event per year (Annual 2024, Annual 2025, …).
 * The slug (`/annual-meeting/`) ties a year's row to the same event in other
 * years. The Conference Manager selects ONE row; its year is the row's year,
 * so the `{ conference, year }` pair every tab filters on stays consistent:
 * picking a year means "this event's row for that year", picking an event
 * means "that row, and its year".
 */
import type { ConferenceSelection } from "./conferenceSelection";

export type ConferenceRow = {
  id?: number | string;
  entityId?: number;
  documentId?: string;
  name?: string | null;
  slug?: string | null;
  year?: number | string | null;
  status?: string | null;
  /** API sends YYYY-MM-DD; some app types declare Date. */
  start_date?: string | Date | null;
};

/** `YYYY-MM-DD` for either shape, or "" when missing. */
const isoDay = (value: string | Date | null | undefined): string =>
  value instanceof Date
    ? Number.isNaN(value.getTime())
      ? ""
      : value.toISOString().slice(0, 10)
    : String(value ?? "").slice(0, 10);

/** Finished for good: never the "current" year of an event. */
export const FINAL_STATUSES = ["Archived", "Cancelled"];
export const isFinalStatus = (status: unknown) =>
  typeof status === "string" && FINAL_STATUSES.includes(status);

/** Numeric primary key — what the selection and every list filter use. */
export const rowId = (row: ConferenceRow | null | undefined): number | null => {
  const raw = row?.entityId ?? row?.id;
  const id = typeof raw === "string" ? Number(raw) : raw;
  return typeof id === "number" && Number.isInteger(id) ? id : null;
};

export const rowYear = (row: ConferenceRow | null | undefined): number | null => {
  const stored = Number(row?.year);
  if (Number.isInteger(stored) && stored > 1900) return stored;
  const fromDate = Number(isoDay(row?.start_date).slice(0, 4));
  return Number.isInteger(fromDate) && fromDate > 1900 ? fromDate : null;
};

/** "2027 Annual Conference" */
export const conferenceLabel = (row: ConferenceRow | null | undefined): string =>
  [rowYear(row), row?.name].filter(Boolean).join(" ");

export const seriesKey = (row: ConferenceRow | null | undefined): string => {
  const slug = String(row?.slug ?? "").trim().toLowerCase().replace(/^\/+|\/+$/g, "");
  if (slug) return `/${slug}/`;
  const name = String(row?.name ?? "").trim().toLowerCase().replace(/\s+/g, "-");
  return name ? `name:${name}` : `id:${rowId(row)}`;
};

export const findRow = <T extends ConferenceRow>(rows: readonly T[], id: number | null | undefined) =>
  id == null ? undefined : rows.find((row) => rowId(row) === id);

/** Every year of `anchor`'s event, newest first. */
export const seriesRows = <T extends ConferenceRow>(rows: readonly T[], anchor: ConferenceRow): T[] => {
  const key = seriesKey(anchor);
  return rows
    .filter((row) => seriesKey(row) === key)
    .sort((a, b) => (rowYear(b) ?? 0) - (rowYear(a) ?? 0) || (rowId(b) ?? 0) - (rowId(a) ?? 0));
};

/** The event's newest year that is still live, else its newest year. */
export const currentRow = <T extends ConferenceRow>(series: readonly T[]): T | undefined =>
  series.find((row) => !isFinalStatus(row.status)) ?? series[0];

export const rowForYear = <T extends ConferenceRow>(
  rows: readonly T[],
  anchor: ConferenceRow,
  year: number
): T | undefined => seriesRows(rows, anchor).find((row) => rowYear(row) === year);

const selectionOf = (row: ConferenceRow | undefined, fallbackYear: number): ConferenceSelection | null => {
  const id = rowId(row);
  return id == null ? null : { conference: id, year: rowYear(row) ?? fallbackYear };
};

/**
 * What to show when nothing usable is stored: the soonest event that has not
 * happened yet, else the most recent one.
 */
export const defaultSelection = (
  rows: readonly ConferenceRow[],
  today: Date = new Date()
): ConferenceSelection | null => {
  const day = today.toISOString().slice(0, 10);
  const dated = rows.filter((row) => isoDay(row.start_date) !== "");
  const upcoming = dated
    .filter((row) => isoDay(row.start_date) >= day && !isFinalStatus(row.status))
    .sort((a, b) => isoDay(a.start_date).localeCompare(isoDay(b.start_date)))[0];
  const latest = [...dated].sort((a, b) => isoDay(b.start_date).localeCompare(isoDay(a.start_date)))[0];
  return selectionOf(upcoming ?? latest ?? rows[0], today.getFullYear());
};

/**
 * Make a stored / edited selection consistent with the rows. `previous` tells
 * which half the operator changed: a new conference brings its own year; a new
 * year on the same conference moves to that event's row for the year. Without
 * `previous` (a stored or legacy selection such as `{ conference: 1, year:
 * 2024 }` from before conferences were per year) the year wins when that
 * event has such a year, so an operator's last view survives the migration.
 */
export const reconcileSelection = (
  next: ConferenceSelection,
  rows: readonly ConferenceRow[],
  previous?: ConferenceSelection | null,
  today: Date = new Date()
): ConferenceSelection | null => {
  if (rows.length === 0) return next;
  const row = findRow(rows, next.conference);
  if (!row) return defaultSelection(rows, today);

  const conferenceChanged = previous != null && previous.conference !== next.conference;
  if (!conferenceChanged && rowYear(row) !== next.year) {
    const sibling = rowForYear(rows, row, next.year);
    if (sibling) return selectionOf(sibling, next.year);
  }
  return selectionOf(row, next.year);
};

/** The events held in `year`, by name. Year is picked first, so this is the whole choice. */
export const eventOptions = <T extends ConferenceRow>(rows: readonly T[], year: number | null): T[] =>
  rows
    .filter((row) => rowYear(row) === year)
    .sort((a, b) => String(a.name ?? "").localeCompare(String(b.name ?? "")));

/**
 * Every year that has any conference, newest first, with the row picking that
 * year selects: the same event when it has that year, else the year's first
 * event. A new year is therefore reachable whichever event is selected.
 */
export const yearOptions = <T extends ConferenceRow>(rows: readonly T[], anchor: ConferenceRow | undefined) => {
  const years = new Set(rows.map(rowYear).filter((year): year is number => year != null));
  return Array.from(years)
    .sort((a, b) => b - a)
    .map((year) => ({
      year,
      row: (anchor && rowForYear(rows, anchor, year)) ?? eventOptions(rows, year)[0],
    }));
};
