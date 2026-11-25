import { afterEach, describe, expect, it, vi } from "vitest";
import {
  activeMembershipWhere,
  findActiveMembershipWatersystem,
} from "./active-membership";

// 2026-11-24 18:00 UTC = noon in Oklahoma.
const NOW = new Date("2026-11-24T18:00:00Z");

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("activeMembershipWhere", () => {
  it("compares the stored expiration with today's Oklahoma date", () => {
    expect(activeMembershipWhere(NOW)).toEqual({
      membership_expiration_date: { $gt: "2026-11-24" },
    });
  });

  it("uses the Oklahoma day, not UTC, late in the evening", () => {
    // 03:00 UTC on Nov 25 is 21:00 Nov 24 in Oklahoma.
    expect(activeMembershipWhere(new Date("2026-11-25T03:00:00Z"))).toEqual({
      membership_expiration_date: { $gt: "2026-11-24" },
    });
  });
});

describe("findActiveMembershipWatersystem", () => {
  it("queries by documentId plus the active filter", async () => {
    const findOne = vi.fn().mockResolvedValue({ id: 1196, documentId: "abc", name: "LeFlore Co RWD #3" });
    vi.stubGlobal("strapi", { db: { query: () => ({ findOne }) } });
    const row = await findActiveMembershipWatersystem("abc", NOW);
    expect(row?.id).toBe(1196);
    expect(findOne).toHaveBeenCalledWith({
      where: { documentId: "abc", membership_expiration_date: { $gt: "2026-11-24" } },
      select: ["id", "documentId", "name", "county", "membership_expiration_date"],
    });
  });

  it("returns null without a documentId", async () => {
    expect(await findActiveMembershipWatersystem("", NOW)).toBeNull();
  });
});
