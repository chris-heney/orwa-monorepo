/**
 * Keeps `membership_expiration_date` on watersystems and associates equal to
 * `membershipExpirationDate(payment_previous_date, payment_last_date)` — the
 * one definition in `shared/membership-status`. Every consumer decides
 * "active" by comparing this stored date with today, so it must never drift:
 *
 *   - lifecycles recompute it on every create / update that touches a
 *     payment date (or tries to write the field directly);
 *   - `syncMembershipExpirations` (bootstrap) backfills new deployments and
 *     repairs rows written by any path that skipped the lifecycles.
 */

import {
  MEMBERSHIP_EXPIRATION_FIELD,
  membershipExpirationDate,
  toIsoDate,
} from "../shared/membership-status";

export const MEMBERSHIP_UIDS = [
  "api::watersystem.watersystem",
  "api::associate.associate",
] as const;

export type MembershipUid = (typeof MEMBERSHIP_UIDS)[number];

const PAYMENT_FIELDS = ["payment_previous_date", "payment_last_date"] as const;

type Data = Record<string, unknown>;
type WriteEvent = { params?: { data?: Data; where?: Data } };

const hasOwn = (data: Data, field: string) =>
  Object.prototype.hasOwnProperty.call(data, field);

const touchesMembership = (data: Data) =>
  PAYMENT_FIELDS.some((field) => hasOwn(data, field)) ||
  hasOwn(data, MEMBERSHIP_EXPIRATION_FIELD);

const db = () => (strapi as any).db;

export const membershipExpirationLifecycles = (uid: MembershipUid) => ({
  beforeCreate(event: WriteEvent) {
    const data = event.params?.data;
    if (!data) return;
    data[MEMBERSHIP_EXPIRATION_FIELD] = membershipExpirationDate(
      data.payment_previous_date as string | null | undefined,
      data.payment_last_date as string | null | undefined
    );
  },

  async beforeUpdate(event: WriteEvent) {
    const data = event.params?.data;
    if (!data || !touchesMembership(data)) return;

    let previous = data.payment_previous_date as string | null | undefined;
    let last = data.payment_last_date as string | null | undefined;
    if (!hasOwn(data, "payment_previous_date") || !hasOwn(data, "payment_last_date")) {
      const where = event.params?.where;
      const existing = where
        ? await db().query(uid).findOne({ where, select: [...PAYMENT_FIELDS] })
        : null;
      if (!hasOwn(data, "payment_previous_date")) previous = existing?.payment_previous_date;
      if (!hasOwn(data, "payment_last_date")) last = existing?.payment_last_date;
    }
    data[MEMBERSHIP_EXPIRATION_FIELD] = membershipExpirationDate(previous, last);
  },
});

/** Recompute every row; write only the ones that differ. Returns rows fixed per type. */
export const syncMembershipExpirations = async (strapiInstance: any = strapi) => {
  const fixed: Record<string, number> = {};
  for (const uid of MEMBERSHIP_UIDS) {
    const rows: Array<Data & { id: number }> = await strapiInstance.db.query(uid).findMany({
      select: ["id", ...PAYMENT_FIELDS, MEMBERSHIP_EXPIRATION_FIELD],
    });
    let count = 0;
    for (const row of rows) {
      const expected = membershipExpirationDate(
        row.payment_previous_date as string | null,
        row.payment_last_date as string | null
      );
      const stored = toIsoDate(row[MEMBERSHIP_EXPIRATION_FIELD] as string | null);
      if (stored === expected) continue;
      await strapiInstance.db
        .query(uid)
        .update({ where: { id: row.id }, data: { [MEMBERSHIP_EXPIRATION_FIELD]: expected } });
      count += 1;
    }
    fixed[uid] = count;
  }
  return fixed;
};
