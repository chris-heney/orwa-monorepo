import dayjs from "dayjs";
import {
  isMembershipActiveFromPayments,
  membershipExpirationDate,
} from "@orwa/membership-status";

/**
 * Membership expiration ("Renewal") — a thin dayjs wrapper over THE one
 * definition in `apps/strapi/src/shared/membership-status` (also stored by
 * Strapi as `membership_expiration_date`):
 *
 *   expiration = max(payment_last_date, payment_previous_date + 1 year) + 1 year
 *
 * so renewing early never loses paid-up time. Do not re-implement it here.
 *
 * @returns invalid dayjs when neither payment date is known.
 */
const getExpirationDate = (
  previousPayment: string | null | undefined,
  lastPayment: string | null | undefined
) => dayjs(membershipExpirationDate(previousPayment, lastPayment) ?? "");

/** Active ⇔ expiration after today (Oklahoma calendar day). */
export const isMembershipActiveByExpiration = (
  paymentPreviousDate: string | null | undefined,
  paymentLastDate: string | null | undefined
): boolean => isMembershipActiveFromPayments(paymentPreviousDate, paymentLastDate);

export default getExpirationDate;
