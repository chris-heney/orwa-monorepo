/**
 * One conference row per event per year. The slug (`/fall-conference/`) is the
 * series key that ties a year's row to the same event in other years; public
 * links and WordPress address a series and resolve to its current year.
 */

export type ConferenceLike = {
  id?: number | string | null;
  documentId?: string | null;
  name?: string | null;
  slug?: string | null;
  year?: number | string | null;
  status?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  registration_start?: string | null;
  registration_end?: string | null;
};

/** Finished for good: never the "current" year of a series, and closed to public writes. */
export const FINAL_STATUSES = ["Archived", "Cancelled"] as const;

export const isFinalStatus = (status: unknown): boolean =>
  typeof status === "string" && (FINAL_STATUSES as readonly string[]).includes(status);

const yearFromDate = (value: unknown): number | null => {
  if (typeof value !== "string" || !value) return null;
  const year = new Date(`${value.slice(0, 10)}T00:00:00Z`).getUTCFullYear();
  return Number.isFinite(year) ? year : null;
};

const asYear = (value: unknown): number | null => {
  const year = typeof value === "string" ? Number(value) : value;
  return typeof year === "number" && Number.isInteger(year) && year > 1900 ? year : null;
};

/**
 * The year a conference row belongs to: its stored `year`, else the year of its
 * dates (rows created before the `year` column existed).
 */
export const conferenceYearOf = (conference: ConferenceLike | null | undefined): number | null =>
  asYear(conference?.year) ??
  yearFromDate(conference?.start_date) ??
  yearFromDate(conference?.end_date) ??
  yearFromDate(conference?.registration_start) ??
  yearFromDate(conference?.registration_end);

const normalizeText = (value: unknown): string =>
  typeof value === "string" ? value.trim().toLowerCase() : "";

/** `/Fall-Conference` and `fall-conference/` are the same series. Falls back to the name. */
export const seriesKeyOf = (conference: ConferenceLike | null | undefined): string => {
  const slug = normalizeText(conference?.slug).replace(/^\/+|\/+$/g, "");
  if (slug) return `/${slug}/`;
  const name = normalizeText(conference?.name).replace(/\s+/g, "-");
  return name ? `name:${name}` : "";
};

const byYearDesc = (a: ConferenceLike, b: ConferenceLike) =>
  (conferenceYearOf(b) ?? 0) - (conferenceYearOf(a) ?? 0) ||
  Number(b.id ?? 0) - Number(a.id ?? 0);

/**
 * The year a series is "on" now: the newest row that is not Archived/Cancelled,
 * else the newest row. `rows` should all share one series key.
 */
export const pickCurrentInstance = <T extends ConferenceLike>(rows: readonly T[]): T | null => {
  const sorted = [...rows].sort(byYearDesc);
  return sorted.find((row) => !isFinalStatus(row.status)) ?? sorted[0] ?? null;
};

const OPEN_STATUSES = new Set(["Online Registration", "Kiosk Registration"]);

/**
 * Pick the best default conference when no conference_id or slug was supplied:
 * newest conference with open registration, else newest non-final conference,
 * else newest conference overall.
 */
export const pickDefaultConference = <T extends ConferenceLike>(rows: readonly T[]): T | null => {
  const sorted = [...rows].sort(byYearDesc);
  return (
    sorted.find((row) => typeof row.status === "string" && OPEN_STATUSES.has(row.status)) ??
    sorted.find((row) => !isFinalStatus(row.status)) ??
    sorted[0] ??
    null
  );
};

export const slugifyConferenceName = (name: string): string => {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug ? `/${slug}/` : "";
};

export const sameSeries = (a: ConferenceLike, b: ConferenceLike): boolean => {
  const key = seriesKeyOf(a);
  return key !== "" && key === seriesKeyOf(b);
};

/**
 * `name + year` and `slug + year` are unique. Returns a message naming the
 * clash, or null. `others` must exclude the row being saved.
 */
export const duplicateConferenceMessage = (
  candidate: ConferenceLike,
  others: readonly ConferenceLike[]
): string | null => {
  const year = conferenceYearOf(candidate);
  if (year == null) return null;
  const name = normalizeText(candidate.name);
  const series = seriesKeyOf(candidate);
  for (const other of others) {
    if (conferenceYearOf(other) !== year) continue;
    if (name && normalizeText(other.name) === name) {
      return `A conference named "${candidate.name}" already exists for ${year}.`;
    }
    if (candidate.slug && series === seriesKeyOf(other)) {
      return `A conference with slug "${candidate.slug}" already exists for ${year}.`;
    }
  }
  return null;
};

/**
 * Pick the row a public link means. `conference_id` may be any year's numeric id
 * or documentId (old links say 1/2/3); `slug` names the series directly. Without
 * `year` the series' current row wins; with it, that exact year.
 */
export const resolveConferenceRow = (
  rows: readonly ConferenceLike[],
  query: { conference_id?: string | null; slug?: string | null; year?: string | null }
): { row: ConferenceLike | null; series: ConferenceLike[] } => {
  const ref = query.conference_id;
  const anchor =
    (ref != null &&
      rows.find((row) => String(row.id) === ref || row.documentId === ref)) ||
    (query.slug != null &&
      rows.find((row) => sameSeries(row, { slug: query.slug }))) ||
    null;
  if (!anchor) return { row: null, series: [] };

  const series = rows
    .filter((row) => row === anchor || sameSeries(row, anchor))
    .sort((a, b) => (conferenceYearOf(a) ?? 0) - (conferenceYearOf(b) ?? 0));
  const year = query.year != null ? Number(query.year) : null;
  const row =
    year != null && Number.isInteger(year)
      ? series.find((candidate) => conferenceYearOf(candidate) === year) ?? null
      : pickCurrentInstance(series);
  return { row, series };
};
