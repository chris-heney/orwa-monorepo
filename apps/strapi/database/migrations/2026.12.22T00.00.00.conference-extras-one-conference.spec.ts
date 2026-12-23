import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { pickOwner, copiedStock, newDocumentId } = require("./2026.12.22T00.00.00.conference-extras-one-conference.js");

describe("conference extras: one conference each", () => {
  it("leaves the original record with the 2026 conference", () => {
    const conferences = [{ id: 28, year: 2027 }, { id: 22, year: 2024 }, { id: 1, year: 2026 }];
    expect(pickOwner(conferences).id).toBe(1);
  });

  it("falls back to the newest year when 2026 never had the extra", () => {
    expect(pickOwner([{ id: 22, year: 2024 }, { id: 23, year: 2025 }]).id).toBe(23);
  });

  it("opens a later year with 2026's opening stock and never below zero", () => {
    expect(copiedStock(6, 49, 2027)).toBe(55);
    expect(copiedStock(-750, 554, 2027)).toBe(0);
  });

  it("does not invent stock for past years or uncapped extras", () => {
    expect(copiedStock(6, 49, 2025)).toBeNull();
    expect(copiedStock(null, 49, 2027)).toBeNull();
  });

  it("generates ids that cannot be mistaken for a number", () => {
    for (let i = 0; i < 500; i += 1) expect(newDocumentId()).toMatch(/^[a-z][a-z0-9]{23}$/);
  });
});
