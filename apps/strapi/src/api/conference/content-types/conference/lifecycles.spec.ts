import { beforeEach, describe, expect, it, vi } from "vitest";
import lifecycles, { stampYear } from "./lifecycles";

const rows = [
  { id: 1, documentId: "annual", name: "Annual Conference", slug: "/annual-meeting/", year: 2026 },
  { id: 3, documentId: "fall", name: "Fall Conference", slug: "/fall-conference/", year: null, start_date: "2026-09-30" },
];

beforeEach(() => {
  (globalThis as any).strapi = {
    db: { query: vi.fn(() => ({ findMany: vi.fn(async () => rows) })) },
  };
});

describe("conference lifecycles", () => {
  it("stamps the year from the dates when none is given", async () => {
    const data: Record<string, unknown> = { name: "Equipment Expo", start_date: "2027-06-24" };
    await lifecycles.beforeCreate({ params: { data } });
    expect(data.year).toBe(2027);
  });

  it("refuses a second Fall Conference for the same year with a validation error", async () => {
    await expect(
      lifecycles.beforeCreate({ params: { data: { name: "Fall Conference", slug: "/fall-conference/", year: 2026 } } })
    ).rejects.toMatchObject({ name: "ValidationError" });
  });

  it("lets a row keep its own name and slug on update", async () => {
    const data: Record<string, unknown> = { name: "Fall Conference", closed_message: "See you next year" };
    await expect(lifecycles.beforeUpdate({ params: { data, where: { id: 3 } } })).resolves.toBeUndefined();
    expect(data.year).toBe(2026); // a pre-migration row learns its year on first identity edit
  });

  it("refuses renaming a row into another row's name for the same year", async () => {
    await expect(
      lifecycles.beforeUpdate({ params: { data: { name: "Annual Conference", year: 2026 }, where: { id: 3 } } })
    ).rejects.toMatchObject({ name: "ValidationError" });
  });

  it("skips the lookup entirely for edits that do not touch identity", async () => {
    await lifecycles.beforeUpdate({ params: { data: { closed_message: "x" }, where: { id: 3 } } });
    expect((globalThis as any).strapi.db.query).not.toHaveBeenCalled();
  });

  it("never overwrites a stored year", () => {
    const data: Record<string, unknown> = { start_date: "2030-01-01" };
    stampYear(data, { year: 2026 });
    expect(data.year).toBeUndefined();
  });
});
