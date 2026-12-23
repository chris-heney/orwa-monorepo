import { describe, expect, it } from "vitest";
import { transformScholarship } from "./ScholarshipEdit";
import schema from "../../../../../strapi/src/api/scholarship-application/content-types/scholarship-application/schema.json";

describe("transformScholarship", () => {
  it("collapses an all-null or blank guardian_name component to null", () => {
    expect(
      transformScholarship({
        guardian_name: { first: null, last: null },
      }).guardian_name
    ).toBeNull();

    expect(
      transformScholarship({
        guardian_name: { id: 12, first: "", last: "   " },
      }).guardian_name
    ).toBeNull();
  });

  it("preserves guardian_name when populated", () => {
    expect(
      transformScholarship({
        guardian_name: { id: 12, first: "Jane", last: "Doe" },
      }).guardian_name
    ).toEqual({ id: 12, first: "Jane", last: "Doe" });
  });

  it("collapses empty address components to null", () => {
    expect(
      transformScholarship({
        eligible_participant_address: {
          street: null,
          city: null,
          state: null,
          zip: null,
        },
      }).eligible_participant_address
    ).toBeNull();
  });

  it("only sends fields the scholarship schema has", () => {
    const known = Object.keys(schema.attributes);
    expect(Object.keys(transformScholarship({})).filter((key) => !known.includes(key))).toEqual([]);
  });
});
