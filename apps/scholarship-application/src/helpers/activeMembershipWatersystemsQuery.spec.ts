import { describe, expect, it } from "vitest";
import { activeMembershipWatersystemsQuery } from "./activeMembershipWatersystemsQuery";

describe("activeMembershipWatersystemsQuery", () => {
  it("filters on the stored expiration after today's Oklahoma date", () => {
    expect(
      activeMembershipWatersystemsQuery(
        ["id", "documentId", "name"],
        new Date("2026-11-24T18:00:00Z")
      )
    ).toBe(
      "?filters[membership_expiration_date][$gt]=2026-11-24" +
        "&pagination[limit]=1000" +
        "&sort=name:ASC" +
        "&fields[0]=id&fields[1]=documentId&fields[2]=name"
    );
  });

  it("uses the Oklahoma day late in the evening (UTC already tomorrow)", () => {
    expect(activeMembershipWatersystemsQuery([], new Date("2026-11-25T03:00:00Z"))).toContain(
      "[$gt]=2026-11-24"
    );
  });
});
