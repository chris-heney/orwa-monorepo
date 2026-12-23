import { describe, expect, it } from "vitest";
import {
  defaultSelection,
  eventOptions,
  reconcileSelection,
  rowForYear,
  yearOptions,
} from "./conferenceYears";

const row = (id: number, name: string, slug: string, year: number, status = "Closed", start = `${year}-06-01`) => ({
  id: `doc-${id}`,
  entityId: id,
  name,
  slug,
  year,
  status,
  start_date: start,
});

const rows = [
  row(1, "Annual Conference", "/annual-meeting/", 2026, "Closed", "2026-04-22"),
  row(17, "Annual Conference", "/annual-meeting/", 2024, "Archived", "2024-04-10"),
  row(18, "Annual Conference", "/annual-meeting/", 2025, "Archived", "2025-04-23"),
  row(3, "Fall Conference", "/fall-conference/", 2026, "Closed", "2026-09-30"),
  row(22, "Fall Conference", "/fall-conference/", 2025, "Cancelled", "2025-10-01"),
  row(2, "Equipment Expo", "/equipment-expo/", 2026, "Closed", "2026-06-25"),
];

describe("reconcileSelection", () => {
  it("turns a pre-migration selection { Annual, 2024 } into Annual 2024's row", () => {
    expect(reconcileSelection({ conference: 1, year: 2024 }, rows)).toEqual({ conference: 17, year: 2024 });
  });

  it("moves to the event's row when the operator picks another year", () => {
    expect(reconcileSelection({ conference: 3, year: 2025 }, rows, { conference: 3, year: 2026 })).toEqual({
      conference: 22,
      year: 2025,
    });
  });

  it("adopts the new conference's own year when the operator picks another conference", () => {
    expect(reconcileSelection({ conference: 2, year: 2024 }, rows, { conference: 17, year: 2024 })).toEqual({
      conference: 2,
      year: 2026,
    });
  });

  it("snaps a year the event never had back to the row's own year", () => {
    expect(reconcileSelection({ conference: 2, year: 2024 }, rows)).toEqual({ conference: 2, year: 2026 });
  });

  it("falls back to the default for an id that no longer exists", () => {
    expect(reconcileSelection({ conference: 999, year: 2026 }, rows, null, new Date("2026-11-28"))).toEqual({
      conference: 3,
      year: 2026,
    });
  });
});

describe("defaultSelection", () => {
  it("picks the soonest upcoming live conference", () => {
    expect(defaultSelection(rows, new Date("2026-05-01"))).toEqual({ conference: 2, year: 2026 });
  });

  it("falls back to the most recent one when nothing is upcoming", () => {
    expect(defaultSelection(rows, new Date("2026-11-28"))).toEqual({ conference: 3, year: 2026 });
  });
});

describe("pickers", () => {
  it("lists only the events held in the selected year", () => {
    expect(eventOptions(rows, 2025).map((option) => option.entityId)).toEqual([18, 22]);
    expect(eventOptions(rows, 2026).map((option) => option.entityId)).toEqual([1, 2, 3]);
  });

  it("lists every year newest first, keeping the selected event where it has that year", () => {
    expect(yearOptions(rows, rows[3]).map(({ year, row: r }) => [year, r.entityId])).toEqual([
      [2026, 3],
      [2025, 22],
      [2024, 17],
    ]);
  });

  it("offers a new year even when the selected event does not have it yet", () => {
    const withNew = [...rows, { ...row(28, "Annual Conference", "/annual-meeting/", 2027, "Coming Soon"), start_date: null }];
    expect(yearOptions(withNew, rows[3])[0]).toMatchObject({ year: 2027, row: { entityId: 28 } });
    expect(eventOptions(withNew, 2027).map((option) => option.entityId)).toEqual([28]);
  });

  it("finds a cancelled year's row", () => {
    expect(rowForYear(rows, rows[3], 2025)?.status).toBe("Cancelled");
  });
});
