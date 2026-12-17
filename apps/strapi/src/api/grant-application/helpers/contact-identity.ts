/**
 * Decide whether a submitted form contact is the same person as the contact
 * record that already owns that email.
 *
 * Contact email is unique, and small utilities routinely enter one shared
 * office address for both the Point of Contact and the Chairman. Before this
 * helper existed the second person silently overwrote the first (Gotebo
 * #20379: "Jarod Law" became "Rondi Albright" and both roles pointed at one
 * record). Names are compared loosely so a casing/whitespace difference does
 * not split one person into two records.
 */

export type NamedContact = {
  first?: string | null;
  last?: string | null;
};

export const normalizeName = (value: string | null | undefined): string =>
  (value ?? "").trim().replace(/\s+/g, " ").toLowerCase();

export const fullName = (contact: NamedContact | null | undefined): string =>
  [normalizeName(contact?.first), normalizeName(contact?.last)]
    .filter(Boolean)
    .join(" ");

/**
 * True when `existing` can safely absorb `submitted`: either the existing
 * record has no name yet, the submitted one has none, or both names match.
 */
export const isSamePerson = (
  existing: NamedContact | null | undefined,
  submitted: NamedContact | null | undefined
): boolean => {
  const current = fullName(existing);
  const incoming = fullName(submitted);
  if (!current || !incoming) return true;
  return current === incoming;
};

/** Project-type names that unlock the free-text "Describe" box on the form. */
export const isOtherDescribeProject = (name: string | null | undefined) =>
  /^other\s*describe/i.test((name ?? "").trim());

/**
 * `other_describe` is only shown on the form while an "Other Describe"
 * project is selected, so deselecting it leaves stale text nobody can see
 * or remove (Pittsburg #20355). Blank it unless such a project is selected.
 */
export const otherDescribeFor = (
  selectedProjectNames: Array<string | null | undefined>,
  text: string | null | undefined
): string =>
  selectedProjectNames.some(isOtherDescribeProject) ? (text ?? "") : "";
