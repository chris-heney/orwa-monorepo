import { describe, expect, it } from "vitest";
import {
  fullName,
  isOtherDescribeProject,
  isSamePerson,
  otherDescribeFor,
} from "./contact-identity";

describe("isSamePerson", () => {
  it("treats a nameless existing contact as absorbable", () => {
    expect(isSamePerson({ first: "", last: null }, { first: "Jarod", last: "Law" })).toBe(true);
  });

  it("matches the same name regardless of case and whitespace", () => {
    expect(
      isSamePerson({ first: " jarod ", last: "LAW" }, { first: "Jarod", last: "Law " })
    ).toBe(true);
  });

  it("rejects a different person sharing the email (Gotebo #20379)", () => {
    expect(
      isSamePerson({ first: "Jarod", last: "Law" }, { first: "Rondi", last: "Albright" })
    ).toBe(false);
  });

  it("accepts a submission with no name", () => {
    expect(isSamePerson({ first: "Jarod", last: "Law" }, { first: "", last: "" })).toBe(true);
  });

  it("fullName drops empty parts", () => {
    expect(fullName({ first: "Gotebo", last: null })).toBe("gotebo");
  });
});

describe("otherDescribeFor", () => {
  it("keeps the text while an Other Describe project is selected", () => {
    expect(otherDescribeFor(["Engineering", "Other Describe (1)"], "mower")).toBe("mower");
  });

  it("blanks the text when no Other Describe project is selected (Pittsburg #20355)", () => {
    expect(otherDescribeFor(["Engineering", "Lift Station Projects"], "stale")).toBe("");
  });

  it("never returns null", () => {
    expect(otherDescribeFor(["Other Describe (5)"], null)).toBe("");
  });

  it("isOtherDescribeProject matches the numbered variants only", () => {
    expect(isOtherDescribeProject("Other Describe (10)")).toBe(true);
    expect(isOtherDescribeProject("other describe")).toBe(true);
    expect(isOtherDescribeProject("Other Needs")).toBe(false);
  });
});
