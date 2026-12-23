import { getRelationFilterId } from "../../../helpers/strapiIds";

/** Default conference for filters and fallbacks (Annual). */
export const DEFAULT_CONFERENCE_ID = 1;

/**
 * Numeric DB id for conference filter values.
 * Data provider sets `id` to Strapi documentId; `entityId` keeps the numeric PK.
 */
export function getConferenceFilterId(conference: {
  id?: unknown;
  entityId?: unknown;
} | null | undefined): number | undefined {
  return getRelationFilterId(conference);
}

export function getPrimaryConferenceId(
  filters: Record<string, unknown> | null | undefined
): number | undefined {
  if (!filters) {
    return undefined;
  }
  const c = filters.conference;
  if (c != null && c !== "") {
    const n = Number(c);
    return Number.isNaN(n) ? undefined : n;
  }
  const list = filters.conferences;
  if (Array.isArray(list) && list.length > 0) {
    const n = Number(list[0]);
    return Number.isNaN(n) ? undefined : n;
  }
  return undefined;
}

/**
 * Conference is a radio: always keep exactly one selected.
 * Restores the default when missing/cleared, and folds a plural `conferences`
 * key left in an older saved filter into `conference` (Strapi 400s it).
 */
export function ensureConferenceInFilters(
  filters: Record<string, any> | null | undefined,
  defaultId: number = DEFAULT_CONFERENCE_ID
): Record<string, any> {
  const { conferences: _plural, ...rest } = filters ?? {};
  return { ...rest, conference: getPrimaryConferenceId(filters) ?? defaultId };
}

export function getFilterYear(
  filters: Record<string, unknown> | null | undefined
): number | undefined {
  if (!filters) {
    return undefined;
  }
  const y = filters.year;
  if (y == null || y === "") {
    return undefined;
  }
  const n = Number(y);
  return Number.isNaN(n) ? undefined : n;
}
