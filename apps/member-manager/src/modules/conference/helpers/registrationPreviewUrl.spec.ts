import { describe, expect, it } from "vitest";
import { registrationPreviewUrl } from "./registrationPreviewUrl";

describe("registrationPreviewUrl", () => {
  it("opens the exact year's row in test mode", () => {
    expect(registrationPreviewUrl(28, 2027)).toBe(
      "https://orwa.org/conference-registration/?conference_id=28&year=2027&test=1"
    );
  });
  it("omits an unknown year", () => {
    expect(registrationPreviewUrl(3, null)).toBe(
      "https://orwa.org/conference-registration/?conference_id=3&test=1"
    );
  });
});
