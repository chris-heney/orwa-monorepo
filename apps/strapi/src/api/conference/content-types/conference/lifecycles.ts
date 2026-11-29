import { errors } from "@strapi/utils";
import {
  conferenceYearOf,
  duplicateConferenceMessage,
  type ConferenceLike,
} from "../../helpers/conference-series";

const CONFERENCE_UID = "api::conference.conference";
const IDENTITY_FIELDS = [
  "id",
  "documentId",
  "name",
  "slug",
  "year",
  "start_date",
  "end_date",
  "registration_start",
  "registration_end",
] as const;

type LifecycleEvent = {
  params?: { data?: Record<string, unknown>; where?: Record<string, unknown> };
};

const hasOwn = (data: Record<string, unknown>, field: string) =>
  Object.prototype.hasOwnProperty.call(data, field);

const touchesIdentity = (data: Record<string, unknown>) =>
  IDENTITY_FIELDS.some((field) => field !== "id" && field !== "documentId" && hasOwn(data, field));

const allConferences = async (): Promise<ConferenceLike[]> =>
  strapi.db.query(CONFERENCE_UID).findMany({ select: [...IDENTITY_FIELDS] });

/** A row with no stored year takes it from its dates, so every row knows its year. */
export const stampYear = (data: Record<string, unknown>, current?: ConferenceLike | null) => {
  if (data.year != null && data.year !== "") return;
  if (current?.year != null) return;
  const year = conferenceYearOf({ ...(current ?? {}), ...data } as ConferenceLike);
  if (year != null) data.year = year;
};

export const assertUniqueConference = (
  candidate: ConferenceLike,
  rows: readonly ConferenceLike[],
  selfId?: number | string | null
) => {
  const others = rows.filter((row) => selfId == null || String(row.id) !== String(selfId));
  const message = duplicateConferenceMessage(candidate, others);
  if (message) throw new errors.ValidationError(message);
};

export default {
  async beforeCreate(event: LifecycleEvent) {
    const data = event.params?.data ?? {};
    stampYear(data);
    assertUniqueConference(data as ConferenceLike, await allConferences());
  },

  async beforeUpdate(event: LifecycleEvent) {
    const data = event.params?.data ?? {};
    if (!touchesIdentity(data)) return;
    const where = event.params?.where ?? {};
    const rows = await allConferences();
    const current =
      rows.find((row) => where.id != null && String(row.id) === String(where.id)) ??
      rows.find((row) => where.documentId != null && row.documentId === where.documentId) ??
      null;
    stampYear(data, current);
    assertUniqueConference({ ...(current ?? {}), ...data } as ConferenceLike, rows, current?.id);
  },
};
