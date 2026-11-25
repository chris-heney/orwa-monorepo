import { describe, expect, it } from "vitest";
import { columnsSignature } from "./columnsSignature";

const natural = [
  { index: "0", source: "id", label: "ID" },
  { index: "1", label: "Member" },
  { index: "2", source: "total_years", label: "Total Years" },
  { index: "10", source: "region", label: "Region" },
];

describe("columnsSignature", () => {
  it("treats a drag-and-drop reorder as the same registration", () => {
    const dragged = [natural[2], natural[0], natural[3], natural[1]];
    expect(columnsSignature(dragged)).toBe(columnsSignature(natural));
  });

  it("orders indexes numerically, not as strings", () => {
    const stringSorted = [natural[0], natural[1], natural[3], natural[2]]; // "10" before "2"
    expect(columnsSignature(stringSorted)).toBe(columnsSignature(natural));
  });

  it("still flags a stale layout (renamed, added or removed column)", () => {
    expect(columnsSignature(natural.map((c) => (c.index === "1" ? { ...c, label: "Old" } : c)))).not.toBe(
      columnsSignature(natural)
    );
    expect(columnsSignature(natural.slice(0, 3))).not.toBe(columnsSignature(natural));
    expect(columnsSignature([...natural, { index: "11", source: "fax", label: "Fax" }])).not.toBe(
      columnsSignature(natural)
    );
  });

  it("handles missing / corrupt stored values", () => {
    expect(columnsSignature(undefined)).toBe("[]");
    expect(columnsSignature({} as never)).toBe("[]");
  });
});
