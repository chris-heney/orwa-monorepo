import { describe, expect, it } from "vitest";
import {
  backfillStatus,
  countKey,
  dateInYear,
  expectedCounts,
  targetConferenceId,
} from "./conference-per-year-migrate";

const backfillIds = new Map([
  ["1|2024", 10],
  ["1|2025", 11],
  ["3|2025", 15],
]);

describe("conference-per-year migration mapping", () => {
  it("sends 2024/2025 records to their year's row and leaves 2026 on the legacy row", () => {
    expect(targetConferenceId(1, 2024, backfillIds)).toBe(10);
    expect(targetConferenceId(3, 2025, backfillIds)).toBe(15);
    expect(targetConferenceId(1, 2026, backfillIds)).toBe(1);
    expect(targetConferenceId(1, null, backfillIds)).toBe(1);
  });

  it("predicts after-counts by summing onto the target row", () => {
    const before = new Map([
      [countKey("conference_attendees", 1, 2024), 571],
      [countKey("conference_attendees", 1, 2026), 737],
      [countKey("conference_schedules", 3, 2025), 32],
      [countKey("conference_booths", 99, 2024), 1], // not a legacy row: untouched
    ]);
    expect(Object.fromEntries(expectedCounts(before, backfillIds))).toEqual({
      "conference_attendees|10|2024": 571,
      "conference_attendees|1|2026": 737,
      "conference_schedules|15|2025": 32,
      "conference_booths|99|2024": 1,
    });
  });

  it("marks Fall 2025 Cancelled and every other past year Archived", () => {
    expect(backfillStatus(3, 2025)).toBe("Cancelled");
    expect(backfillStatus(3, 2024)).toBe("Archived");
    expect(backfillStatus(1, 2025)).toBe("Archived");
  });

  it("repairs a schedule date typed in the wrong year", () => {
    expect(dateInYear("2004-04-10", 2024)).toEqual({ value: "2024-04-10", corrected: true });
    expect(dateInYear("2025-04-23", 2025)).toEqual({ value: "2025-04-23", corrected: false });
    expect(dateInYear(null, 2025)).toEqual({ value: null, corrected: false });
  });
});
