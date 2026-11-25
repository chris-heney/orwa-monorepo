import { conferenceHasTournament } from "@orwa/conference-contest";

/**
 * Which contest features a conference runs, derived from its DATA — never
 * from its id. A conference with golf/fishing tickets has a tournament
 * (Contestants + Teams tabs); one with Contestant registration add-ons runs
 * the Water Taste Test. Computed once by ConferenceContextProvider and kept
 * in RaStore under a `.derived` key (not synced to user preferences) so the
 * synchronous tab `visible` rules can read it.
 */

export type ConferenceCapability = "tournament" | "tasteTest";

export type ConferenceCapabilities = Record<
  string,
  Record<ConferenceCapability, boolean>
>;

export const CONFERENCE_CAPABILITIES_STORE_KEY = "conference.capabilities.derived";

type ConferenceRef = number | string | { id?: unknown; entityId?: unknown } | null | undefined;

/** Numeric conference PK from a relation entry (number, "3", or a populated row). */
export const conferenceRefId = (ref: ConferenceRef): number | undefined => {
  const toNumber = (value: unknown) =>
    typeof value === "number"
      ? value
      : typeof value === "string" && /^\d+$/.test(value)
        ? Number(value)
        : undefined;
  if (ref == null) return undefined;
  if (typeof ref !== "object") return toNumber(ref);
  return toNumber(ref.entityId) ?? toNumber(ref.id);
};

type WithConferences = {
  name?: string | null;
  context?: string | null;
  conferences?: ConferenceRef[] | null;
};

export const buildConferenceCapabilities = (
  tickets: ReadonlyArray<WithConferences> | null | undefined,
  registrationAddons: ReadonlyArray<WithConferences> | null | undefined
): ConferenceCapabilities => {
  const ticketsByConference = new Map<number, WithConferences[]>();
  for (const ticket of tickets ?? []) {
    for (const ref of ticket.conferences ?? []) {
      const id = conferenceRefId(ref);
      if (id == null) continue;
      ticketsByConference.set(id, [...(ticketsByConference.get(id) ?? []), ticket]);
    }
  }
  const tasteTest = new Set<number>();
  for (const addon of registrationAddons ?? []) {
    if (!/^contestants?$/i.test(String(addon.context ?? ""))) continue;
    for (const ref of addon.conferences ?? []) {
      const id = conferenceRefId(ref);
      if (id != null) tasteTest.add(id);
    }
  }
  const ids = new Set<number>([...ticketsByConference.keys(), ...tasteTest]);
  const out: ConferenceCapabilities = {};
  for (const id of ids) {
    out[String(id)] = {
      tournament: conferenceHasTournament(ticketsByConference.get(id) ?? []),
      tasteTest: tasteTest.has(id),
    };
  }
  return out;
};

export const conferenceHasCapability = (
  capabilities: ConferenceCapabilities | null | undefined,
  conferenceId: number | string | null | undefined,
  capability: ConferenceCapability
): boolean =>
  conferenceId != null && Boolean(capabilities?.[String(conferenceId)]?.[capability]);
