/**
 * Server-side "active membership" checks for watersystems.
 *
 * The rule itself is defined ONCE in `shared/membership-status`:
 * a membership is active while its expiration (payment dates with early
 * renewals carried over) is after today. Strapi stores that expiration in
 * `membership_expiration_date` (see `utils/membership-expiration.ts`), so the
 * lookups here are plain comparisons against the stored date. The public
 * forms' watersystem selects use the same filter; the submissions controller
 * is authoritative.
 */

import {
  MEMBERSHIP_EXPIRATION_FIELD,
  activeMembershipFilter,
  membershipToday,
} from "../shared/membership-status";

export const WATERSYSTEM_UID = "api::watersystem.watersystem" as const;

/** `where` fragment: stored expiration after today (Oklahoma calendar day). */
export const activeMembershipWhere = (now = new Date()) =>
  activeMembershipFilter(membershipToday(now));

export type WatersystemMembershipRow = {
  id: number;
  documentId: string;
  name: string | null;
  county?: string | null;
  membership_expiration_date: string | null;
};

/**
 * Look up a watersystem by documentId and return it only if its membership is
 * active. Returns null when the system does not exist OR is not active;
 * callers that need to distinguish should fetch the row first.
 */
export const findActiveMembershipWatersystem = async (
  documentId: string,
  now = new Date()
): Promise<WatersystemMembershipRow | null> => {
  if (!documentId) return null;
  const row = await (strapi as any).db.query(WATERSYSTEM_UID).findOne({
    where: { documentId, ...activeMembershipWhere(now) },
    select: ["id", "documentId", "name", "county", MEMBERSHIP_EXPIRATION_FIELD],
  });
  return (row as WatersystemMembershipRow | null) ?? null;
};
