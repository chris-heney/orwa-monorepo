import { describe, expect, it } from "vitest";
import {
  conferenceYearOf,
  duplicateConferenceMessage,
  isFinalStatus,
  pickCurrentInstance,
  resolveConferenceRow,
  seriesKeyOf,
} from "./conference-series";
import { conferenceCycleYear } from "../../conference-webhook/helpers/conference-cycle-year";

const fall = (id: number, year: number, status: string, extra = {}) => ({
  id,
  documentId: `fall-${year}`,
  name: "Fall Conference",
  slug: "/fall-conference/",
  year,
  status,
  ...extra,
});
const annual2026 = {
  id: 1,
  documentId: "annual-2026",
  name: "Annual Conference",
  slug: "/annual-meeting/",
  year: 2026,
  status: "Closed",
};

describe("conferenceYearOf", () => {
  it("prefers the stored year over the dates", () => {
    expect(conferenceYearOf({ year: 2025, start_date: "2026-04-22" })).toBe(2025);
  });

  it("falls back to start, end, then registration dates for rows without a year", () => {
    expect(conferenceYearOf({ start_date: "2026-09-30" })).toBe(2026);
    expect(conferenceYearOf({ registration_end: "2024-06-20" })).toBe(2024);
    expect(conferenceYearOf({})).toBeNull();
  });

  it("drives the webhook's event year", () => {
    expect(conferenceCycleYear({ year: 2027, start_date: "2026-09-30" })).toBe(2027);
    expect(conferenceCycleYear({ start_date: "2026-09-30" })).toBe(2026);
    expect(conferenceCycleYear(null, 2031)).toBe(2031);
  });
});

describe("seriesKeyOf", () => {
  it("treats slug spellings as one series and falls back to the name", () => {
    expect(seriesKeyOf({ slug: "/Fall-Conference" })).toBe("/fall-conference/");
    expect(seriesKeyOf({ slug: "fall-conference/" })).toBe("/fall-conference/");
    expect(seriesKeyOf({ slug: "", name: "Equipment Expo" })).toBe("name:equipment-expo");
  });
});

describe("pickCurrentInstance", () => {
  it("picks the newest year that is not Archived or Cancelled", () => {
    const rows = [fall(3, 2026, "Closed"), fall(10, 2025, "Cancelled"), fall(20, 2027, "Coming Soon")];
    expect(pickCurrentInstance(rows)?.id).toBe(20);
  });

  it("skips a newer Cancelled year for an open older one", () => {
    expect(pickCurrentInstance([fall(3, 2026, "Closed"), fall(20, 2027, "Cancelled")])?.id).toBe(3);
  });

  it("falls back to the newest row when every year is finished", () => {
    expect(pickCurrentInstance([fall(9, 2024, "Archived"), fall(10, 2025, "Cancelled")])?.id).toBe(10);
    expect(isFinalStatus("Archived")).toBe(true);
    expect(isFinalStatus("Closed")).toBe(false);
  });
});

describe("duplicateConferenceMessage", () => {
  it("rejects a second row with the same name or slug in the same year", () => {
    expect(duplicateConferenceMessage(fall(99, 2026, "Coming Soon"), [fall(3, 2026, "Closed")])).toMatch(
      /named "Fall Conference" already exists for 2026/
    );
    expect(
      duplicateConferenceMessage(
        { name: "Fall Conference & Expo", slug: "/fall-conference/", year: 2026 },
        [fall(3, 2026, "Closed")]
      )
    ).toMatch(/slug "\/fall-conference\/" already exists for 2026/);
  });

  it("allows the same event in another year", () => {
    expect(duplicateConferenceMessage(fall(20, 2027, "Coming Soon"), [fall(3, 2026, "Closed")])).toBeNull();
  });
});

describe("resolveConferenceRow", () => {
  const rows = [annual2026, fall(3, 2026, "Closed"), fall(10, 2025, "Cancelled"), fall(20, 2027, "Coming Soon")];

  it("sends an old numeric link for any year to the series' current year", () => {
    expect(resolveConferenceRow(rows, { conference_id: "3" }).row?.id).toBe(20);
    expect(resolveConferenceRow(rows, { conference_id: "fall-2025" }).row?.id).toBe(20);
  });

  it("resolves by slug and lists the whole series oldest first", () => {
    const { row, series } = resolveConferenceRow(rows, { slug: "fall-conference" });
    expect(row?.id).toBe(20);
    expect(series.map((item) => item.year)).toEqual([2025, 2026, 2027]);
  });

  it("returns an exact year when asked, and nothing for a year that never existed", () => {
    expect(resolveConferenceRow(rows, { conference_id: "3", year: "2025" }).row?.id).toBe(10);
    expect(resolveConferenceRow(rows, { conference_id: "3", year: "2019" }).row).toBeNull();
  });

  it("keeps working before the migration, when each series has one row and no year", () => {
    const legacy = [{ id: 2, documentId: "expo", name: "Equipment Expo", slug: "/equipment-expo/", status: "Closed", start_date: "2026-06-25" }];
    expect(resolveConferenceRow(legacy, { conference_id: "2" }).row?.id).toBe(2);
  });

  it("finds nothing for an unknown id", () => {
    expect(resolveConferenceRow(rows, { conference_id: "404" }).row).toBeNull();
  });
});
