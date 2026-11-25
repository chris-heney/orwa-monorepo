/**
 * Server-side filter for public watersystem selects: current members only.
 *
 * "Active" is the one membership definition (`@orwa/membership-status`,
 * source in apps/strapi/src/shared/membership-status): Strapi stores each
 * system's `membership_expiration_date` and a member is active while it is
 * after today. The submissions controller enforces the same rule on submit.
 */

import {
  activeMembershipQueryParam,
  membershipToday,
} from "@orwa/membership-status";

export const activeMembershipWatersystemsQuery = (
  fields: string[],
  now = new Date()
): string => {
  const fieldParams = fields
    .map((field, index) => `fields[${index}]=${encodeURIComponent(field)}`)
    .join("&");
  return (
    `?${activeMembershipQueryParam(membershipToday(now))}` +
    `&pagination[limit]=1000` +
    `&sort=name:ASC` +
    (fieldParams ? `&${fieldParams}` : "")
  );
};
