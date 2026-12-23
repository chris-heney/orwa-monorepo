import { describe, expect, it, vi } from "vitest";

vi.mock("@strapi/strapi", () => ({ factories: { createCoreController: () => ({}) } }));

import { forkedAddon, forkedExtra, shiftScheduleDateToYear } from "./conference";

describe("shiftScheduleDateToYear", () => {
  it("keeps the weekday (Wed-Fri stays Wed-Fri)", () => {
    expect(["2026-04-22", "2026-04-23", "2026-04-24"].map((d) => shiftScheduleDateToYear(d, 2027))).toEqual([
      "2027-04-21",
      "2027-04-22",
      "2027-04-23",
    ]);
  });

  it("handles leap years and missing dates", () => {
    expect(new Date(`${shiftScheduleDateToYear("2028-02-29", 2029)}T00:00:00Z`).getUTCDay()).toBe(2);
    expect(shiftScheduleDateToYear(null, 2027)).toBeNull();
  });
});

describe("forkedExtra", () => {
  it("is included with the new year's tickets, never the source year's", () => {
    const copy = forkedExtra(
      { name: "Lunch", max_qty: 5, included: [{ documentId: "full26" }, { documentId: "gone" }], excluded: null },
      "conf27",
      2,
      new Map([["full26", "full27"]])
    );
    expect(copy).toMatchObject({ included: ["full27"], excluded: [], max_qty: 7, conference: "conf27" });
  });
});

describe("forkedAddon", () => {
  it("belongs to the new conference and reopens with the source's opening stock", () => {
    const copy = forkedAddon({ id: 1, documentId: "a", name: "Water Taste Test", max_qty: 9976 }, "new", 8);
    expect(copy).toMatchObject({ name: "Water Taste Test", conference: "new", max_qty: 9984 });
    expect(copy).not.toHaveProperty("id");
    expect(copy).not.toHaveProperty("documentId");
  });
});
