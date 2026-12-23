import React from "react";
import { Edit } from "react-admin";
import ScholarshipForm from "./ScholarshipForm";
import { asDateString } from "../../_components/review-packet";
import { formPageSx } from "../../award-nominations/components/FormHeadingBar";
import {
  MAX_FINANCIAL_RESOURCES,
  listFinancialResources,
} from "../helpers/financialResources";

const asAmountNumber = (value: unknown): number | null => {
  if (value == null || value === "") return null;
  if (value instanceof Date) return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
};

const isEmptyText = (value: unknown): boolean =>
  value == null || (typeof value === "string" && value.trim() === "");

// React Admin's dot-notation TextInputs turn a null Strapi component into
// `{ first: null, last: null }` on save, which Strapi rejects when subfields
// are required strings. Collapse an all-empty component back to null.
const nullIfEmptyComponent = (
  value: unknown,
  fields: readonly string[]
): Record<string, unknown> | null => {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (fields.every((field) => isEmptyText(record[field]))) return null;
  return record;
};

export const transformScholarship = (data: Record<string, unknown>) => ({
  ...data,
  // Optional integer; a cleared NumberInput must reach Strapi as null, not "".
  scholarship_year: asAmountNumber(data.scholarship_year),
  submission_date: asDateString(data.submission_date) || null,
  graduation_date: asDateString(data.graduation_date) || null,
  applicant_certification_date:
    asDateString(data.applicant_certification_date) || null,
  guardian_certification_date:
    asDateString(data.guardian_certification_date) || null,
  guardian_name: nullIfEmptyComponent(data.guardian_name, ["first", "last"]),
  eligible_participant_name: nullIfEmptyComponent(
    data.eligible_participant_name,
    ["first", "last"]
  ),
  recommender1_name: nullIfEmptyComponent(data.recommender1_name, [
    "first",
    "last",
  ]),
  recommender2_name: nullIfEmptyComponent(data.recommender2_name, [
    "first",
    "last",
  ]),
  school_address: nullIfEmptyComponent(data.school_address, [
    "street",
    "city",
    "state",
    "zip",
  ]),
  eligible_participant_address: nullIfEmptyComponent(
    data.eligible_participant_address,
    ["street", "city", "state", "zip"]
  ),
  financial_resources: listFinancialResources(data)
    .slice(0, MAX_FINANCIAL_RESOURCES)
    .map((row) => ({
      institution: row.institution || undefined,
      amount: asAmountNumber(row.amount),
    })),
});

const ScholarshipEdit = () => (
  <Edit
    title="ORWEF Scholarship"
    component="div"
    actions={false}
    redirect={false}
    mutationMode="pessimistic"
    transform={transformScholarship}
    sx={formPageSx}
    queryOptions={{
      meta: { populate: "*" },
    }}
  >
    <ScholarshipForm />
  </Edit>
);

export default ScholarshipEdit;
