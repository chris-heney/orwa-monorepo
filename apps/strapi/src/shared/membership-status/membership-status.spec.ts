import { describe, expect, it } from "vitest";
import {
  activeMembershipFilter,
  activeMembershipQueryParam,
  addOneYear,
  expiringMembershipFilter,
  inactiveMembershipFilter,
  isMembershipActive,
  isMembershipActiveFromPayments,
  membershipExpirationDate,
  membershipToday,
  toIsoDate,
} from "./index";

describe("membershipExpirationDate", () => {
  it("early renewal keeps the paid-up time (LeFlore Co RWD #3)", () => {
    // Year paid 2025-01-24 ran to 2026-01-24; renewed 157 days early on 2025-08-20.
    expect(membershipExpirationDate("2025-01-24", "2025-08-20")).toBe("2027-01-24");
  });

  it("late renewal starts the new year on the payment date", () => {
    expect(membershipExpirationDate("2024-03-05", "2025-11-24")).toBe("2026-11-24");
  });

  it("renewing exactly on the expiration day is not early", () => {
    expect(membershipExpirationDate("2025-01-24", "2026-01-24")).toBe("2027-01-24");
  });

  it("uses whichever single date is known", () => {
    expect(membershipExpirationDate("2026-01-12", null)).toBe("2027-01-12");
    expect(membershipExpirationDate(null, "2026-03-01")).toBe("2027-03-01");
    expect(membershipExpirationDate("", "")).toBeNull();
    expect(membershipExpirationDate(undefined, "not a date")).toBeNull();
  });

  it("accepts datetime strings and Date objects", () => {
    expect(membershipExpirationDate("2025-01-24T00:00:00.000Z", new Date("2025-08-20T00:00:00Z"))).toBe(
      "2027-01-24"
    );
  });

  it("maps Feb 29 to Feb 28 in non-leap years", () => {
    expect(addOneYear("2024-02-29")).toBe("2025-02-28");
    expect(membershipExpirationDate(null, "2024-02-29")).toBe("2025-02-28");
  });
});

describe("isMembershipActive", () => {
  const today = "2026-11-24";

  it("is active only while the expiration is after today", () => {
    expect(isMembershipActive("2027-01-24", today)).toBe(true);
    expect(isMembershipActive("2026-11-25", today)).toBe(true);
    // Grant Co RWD #1: expires today → lapsed today.
    expect(isMembershipActive("2026-11-24", today)).toBe(false);
    expect(isMembershipActive(null, today)).toBe(false);
  });

  it("derives from payment dates for callers without the stored field", () => {
    expect(isMembershipActiveFromPayments("2025-01-24", "2025-08-20", today)).toBe(true);
    expect(isMembershipActiveFromPayments("2024-03-05", "2025-11-24", today)).toBe(false);
    expect(isMembershipActiveFromPayments(null, null, today)).toBe(false);
  });
});

describe("membershipToday", () => {
  it("is the Oklahoma calendar day", () => {
    // 03:00 UTC on Nov 25 is still Nov 24 in Oklahoma (UTC-6).
    expect(membershipToday(new Date("2026-11-25T03:00:00Z"))).toBe("2026-11-24");
    expect(membershipToday(new Date("2026-11-25T07:00:00Z"))).toBe("2026-11-25");
  });
});

describe("filters", () => {
  const today = "2026-11-24";

  it("builds Strapi filters on the stored expiration", () => {
    expect(activeMembershipFilter(today)).toEqual({ membership_expiration_date: { $gt: today } });
    expect(inactiveMembershipFilter(today)).toEqual({
      $or: [
        { membership_expiration_date: { $lte: today } },
        { membership_expiration_date: { $null: true } },
      ],
    });
    expect(expiringMembershipFilter(30, today)).toEqual({
      membership_expiration_date: { $gt: today, $lte: "2026-12-24" },
    });
    expect(activeMembershipQueryParam(today)).toBe("filters[membership_expiration_date][$gt]=2026-11-24");
  });

  it("normalises dates", () => {
    expect(toIsoDate("2026-13-01")).toBeNull();
    expect(toIsoDate(new Date("invalid"))).toBeNull();
  });
});
