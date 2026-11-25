import { describe, expect, it } from "vitest";
import { buildModel, formatMoney } from "./generateScholarshipApplicationPdf";
import { scholarshipDefaultPayload } from "./scholarshipDefaultPayload";
import { formatScholarshipYear, nextConferenceYear } from "./nextConferenceYear";

describe("buildModel (emailed PDF cover / running header year)", () => {
  it("prints the stored start year as the split academic year", () => {
    const model = buildModel({
      ...scholarshipDefaultPayload,
      applicant_first_name: "Jane",
      applicant_last_name: "Doe",
      scholarship_year: 2027,
    });
    expect(model.cycleYear).toBe("2027-2028");
    expect(model.applicantName).toBe("Jane Doe");
  });

  it("falls back to the current cycle when the payload year is blank", () => {
    const model = buildModel({ ...scholarshipDefaultPayload, scholarship_year: "" });
    expect(model.cycleYear).toBe(formatScholarshipYear(nextConferenceYear()));
  });
});

describe("buildModel (card layout)", () => {
  const payload = {
    ...scholarshipDefaultPayload,
    applicant_first_name: "Jack",
    applicant_last_name: "Brookshire",
    applicant_email: "jack@example.com",
    applicant_phone: "(405) 555-0100",
    applicant_street: "214 N. Clark st",
    applicant_city: "Hinton",
    applicant_state: "Oklahoma",
    applicant_zip: "73047",
    system_name: "Hinton Town of",
    relationship: "DependentChild",
    eligible_participant_name: { first: "Josh", last: "Brookshire" },
    eligible_participant_title: "Public Works Director",
    eligible_participant_email: "josh@example.com",
    eligible_participant_phone: "(405) 555-0101",
    eligible_participant_address: { street: "214 N. Clark st", city: "Hinton", state: "Oklahoma", zip: "73047" },
  } as typeof scholarshipDefaultPayload;

  it("matches Member Manager: applicant contact block, labelled Eligibility rows, plain addresses", () => {
    const model = buildModel(payload);
    const personal = model.cards.find((card) => card.title === "Personal Data");
    expect(personal?.fields[0]).toEqual({
      kind: "contact",
      lines: ["Jack Brookshire", "jack@example.com", "(405) 555-0100"],
    });
    expect(personal?.fields[1]).toEqual({ kind: "address", lines: ["214 N. Clark st", "Hinton, Oklahoma 73047"] });
    const eligibility = model.cards.find((card) => card.title === "Eligibility Criteria");
    expect(eligibility?.fields.map((field) => (field.kind === "kv" ? field.label : field.kind))).toEqual([
      "Name",
      "Title",
      "Email",
      "Phone",
      "Water system",
      "Relationship",
      "Address",
    ]);
    expect(eligibility?.fields[6]).toMatchObject({ value: "214 N. Clark st\nHinton, Oklahoma 73047" });
  });

  it("prints Guardian only when one was entered", () => {
    const labels = (model: ReturnType<typeof buildModel>) =>
      (model.cards.find((card) => card.title === "Certification")?.fields || []).map((field) =>
        field.kind === "kv" ? field.label : field.kind
      );
    expect(labels(buildModel(payload))).not.toContain("Guardian");
    expect(
      labels(buildModel({ ...payload, guardian_name: { first: "Pat", last: "Brookshire" } } as typeof payload))
    ).toContain("Guardian");
  });
});

describe("formatMoney", () => {
  it("prints aid amounts as currency, like the Member Manager packet", () => {
    expect(formatMoney(21425)).toBe("$21,425.00");
    expect(formatMoney("1500.5")).toBe("$1,500.50");
    expect(formatMoney(null)).toBe("—");
  });
});
