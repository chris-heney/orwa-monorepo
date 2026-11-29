import { conferenceYearOf } from "../../conference/helpers/conference-series";

/**
 * The year records registered against this conference belong to. Each
 * conference row is one year of an event, so its stored `year` wins; rows from
 * before that column existed fall back to the year of their dates.
 */
export const conferenceCycleYear = (
  conference: Record<string, unknown> | null | undefined,
  fallbackYear = new Date().getFullYear()
): number => conferenceYearOf(conference as never) ?? fallbackYear;
