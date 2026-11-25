/**
 * THE definition of an ORWA membership's expiration and "active" status.
 *
 * Every app (Strapi, Member Manager, the public forms, the associate
 * directory, WordPress) must agree, so the formula lives only here:
 *
 *   - A payment buys one year of membership.
 *   - Renewing EARLY never loses paid-up time: the new year is added to the
 *     end of the current one. Renewing LATE starts the year on the payment.
 *
 *     currentEnd = payment_previous_date + 1 year
 *     expiration = max(payment_last_date, currentEnd) + 1 year
 *
 *   - Only one date known → that date + 1 year. Neither → no membership.
 *   - ACTIVE  ⇔  expiration > today   (the expiration day itself is lapsed).
 *
 * Strapi stores the result in `membership_expiration_date` on watersystems
 * and associates (lifecycles + a startup backfill), so consumers never
 * re-derive it: they compare that stored date with today.
 *
 * Pure TypeScript on YYYY-MM-DD strings (no dayjs / timezones) so Strapi and
 * the browser apps compute identical dates. Imported by the frontends via the
 * `@orwa/membership-status` path alias (the Strapi Docker build context is
 * `apps/strapi` only, so the source of truth must live inside it).
 */

export type DateInput = string | Date | null | undefined;

/** Strapi field holding the stored expiration (watersystem + associate). */
export const MEMBERSHIP_EXPIRATION_FIELD = "membership_expiration_date" as const;

/** ORWA's office time zone — "today" is an Oklahoma calendar day. */
export const MEMBERSHIP_TIME_ZONE = "America/Chicago";

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})/;

/** Normalise to "YYYY-MM-DD", or null for empty / unparseable input. */
export const toIsoDate = (value: DateInput): string | null => {
  if (value == null || value === "") return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return [
      value.getUTCFullYear(),
      String(value.getUTCMonth() + 1).padStart(2, "0"),
      String(value.getUTCDate()).padStart(2, "0"),
    ].join("-");
  }
  const match = ISO_DATE.exec(String(value).trim());
  if (!match) return null;
  const [, y, m, d] = match;
  const month = Number(m);
  const day = Number(d);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${y}-${m}-${d}`;
};

const isLeapYear = (year: number) =>
  (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

/** Same calendar day next year; Feb 29 → Feb 28. */
export const addOneYear = (isoDate: string): string => {
  const [y, m, d] = isoDate.split("-").map(Number);
  const year = y + 1;
  const day = m === 2 && d === 29 && !isLeapYear(year) ? 28 : d;
  return `${year}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
};

/**
 * Expiration date ("Renewal" in Member Manager) from the two payment dates,
 * or null when neither is known.
 */
export const membershipExpirationDate = (
  paymentPreviousDate: DateInput,
  paymentLastDate: DateInput
): string | null => {
  const previous = toIsoDate(paymentPreviousDate);
  const last = toIsoDate(paymentLastDate);
  if (!last) return previous ? addOneYear(previous) : null;
  if (!previous) return addOneYear(last);
  const currentEnd = addOneYear(previous);
  return addOneYear(last > currentEnd ? last : currentEnd);
};

/** Today's calendar date in Oklahoma, as YYYY-MM-DD. */
export const membershipToday = (now: Date = new Date()): string => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: MEMBERSHIP_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
};

/** ACTIVE ⇔ the stored/derived expiration is after today. */
export const isMembershipActive = (
  expirationDate: DateInput,
  today: string = membershipToday()
): boolean => {
  const expiration = toIsoDate(expirationDate);
  return Boolean(expiration && expiration > today);
};

/** Convenience for callers that only have the payment dates. */
export const isMembershipActiveFromPayments = (
  paymentPreviousDate: DateInput,
  paymentLastDate: DateInput,
  today: string = membershipToday()
): boolean =>
  isMembershipActive(membershipExpirationDate(paymentPreviousDate, paymentLastDate), today);

/** Strapi `filters` for active members (stored expiration after today). */
export const activeMembershipFilter = (today: string = membershipToday()) => ({
  [MEMBERSHIP_EXPIRATION_FIELD]: { $gt: today },
});

/** Strapi `filters` for non-members (lapsed or never paid). */
export const inactiveMembershipFilter = (today: string = membershipToday()) => ({
  $or: [
    { [MEMBERSHIP_EXPIRATION_FIELD]: { $lte: today } },
    { [MEMBERSHIP_EXPIRATION_FIELD]: { $null: true } },
  ],
});

/** Strapi `filters` for members whose expiration falls in (today, today + days]. */
export const expiringMembershipFilter = (
  days: number,
  today: string = membershipToday()
) => {
  const [y, m, d] = today.split("-").map(Number);
  const until = new Date(Date.UTC(y, m - 1, d + days));
  return {
    [MEMBERSHIP_EXPIRATION_FIELD]: { $gt: today, $lte: toIsoDate(until) as string },
  };
};

/** Query-string form of the active filter, for REST URLs. */
export const activeMembershipQueryParam = (today: string = membershipToday()) =>
  `filters[${MEMBERSHIP_EXPIRATION_FIELD}][$gt]=${today}`;
