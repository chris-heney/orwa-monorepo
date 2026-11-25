/**
 * THE conference contest rules (golf / fishing / contestant tickets), shared
 * by Strapi, conference-registration, conference-hub and Member Manager via
 * the `@orwa/conference-contest` path alias. Lives inside `apps/strapi`
 * because the Strapi Docker build context is `apps/strapi` only.
 *
 * Conference-agnostic by design: a conference "has golf" because it sells a
 * golf ticket, never because of its id.
 *
 * Ticket naming contract (Conference Manager → Tickets):
 *   - Contestant tickets have `context = "Contestant"` (legacy rows with no
 *     context are recognised by a leading "Golfer" / "Fisher" / "Contestant").
 *   - A GOLF ticket's name starts with "Golfer" ("Golfer",
 *     "Golfer - Contestant Only"); every golf ticket consumes one slot of
 *     `conference.available_contestants`. "Non-Golfer …" never does.
 *   - A FISHING ticket mentions fishing/bass ("Fishing Tournament").
 *   - The standalone (not-attending) tier contains "Contestant Only".
 */

export type ContestTicketLike =
  | { name?: string | null; context?: string | null }
  | null
  | undefined;

export type ContestSport = "golf" | "fish";

export const CONTESTANT_CONTEXT = "Contestant" as const;

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Does the ticket name lead with `label` (as a whole word, "Golfer" also
 * matching "Golfers") and not negate it ("Non-Golfer")?
 */
export const ticketNameRepresents = (ticketName: string, label: string): boolean => {
  const escaped = escapeRegExp(label);
  const pluralSuffix = label.toLowerCase() === "golfer" ? "s?" : "";
  const token = new RegExp(`^\\s*${escaped}${pluralSuffix}([^a-z0-9]|$)`, "i");
  const negated = new RegExp(
    `(^|[^a-z0-9])non[-\\s]+${escaped}${pluralSuffix}([^a-z0-9]|$)`,
    "i"
  );
  return token.test(ticketName) && !negated.test(ticketName);
};

const CONTESTANT_NAME_FALLBACKS = ["Golfer", "Fisher", "Contestant"];

/** Routed to the Contestants step / contestant records. */
export const isContestantTicket = (ticket: ContestTicketLike): boolean => {
  if (!ticket) return false;
  if (ticket.context === CONTESTANT_CONTEXT) return true;
  if (ticket.context) return false;
  const name = ticket.name ?? "";
  return CONTESTANT_NAME_FALLBACKS.some((label) => ticketNameRepresents(name, label));
};

/** A golf ticket — consumes one `available_contestants` slot. */
export const isGolfTicket = (ticket: ContestTicketLike): boolean =>
  isContestantTicket(ticket) && ticketNameRepresents(ticket?.name ?? "", "golfer");

/** Same predicate under the name the capacity code uses. */
export const countsAgainstGolfCapacity = isGolfTicket;

const FISH_NAME = /(^|[^a-z0-9])(fish|fisher|fishing|bass)/i;
const NON_FISH_NAME = /(^|[^a-z0-9])non[-\s]+(fish|fisher|fishing|bass)/i;

/** A fishing ticket (by name; fishing has no capacity counter). */
export const isFishTicket = (ticket: ContestTicketLike): boolean => {
  const name = ticket?.name ?? "";
  return !isGolfTicket(ticket) && FISH_NAME.test(name) && !NON_FISH_NAME.test(name);
};

/** golf ⇔ the ticket counts against golf capacity; fish by name; else null. */
export const contestSportOf = (ticket: ContestTicketLike): ContestSport | null => {
  if (isGolfTicket(ticket)) return "golf";
  if (isFishTicket(ticket)) return "fish";
  return null;
};

/** The standalone tier for people not otherwise attending. */
export const isContestantOnlyTier = (ticket: ContestTicketLike): boolean =>
  /contestant\s*only/i.test(ticket?.name ?? "");

/** Sports a conference sells, in display order (golf first). */
export const contestSportsOffered = (
  tickets: ReadonlyArray<ContestTicketLike> | null | undefined
): ContestSport[] => {
  const sports = new Set<ContestSport>();
  for (const ticket of tickets ?? []) {
    if (!isContestantTicket(ticket)) continue;
    const sport = contestSportOf(ticket);
    if (sport) sports.add(sport);
  }
  return (["golf", "fish"] as const).filter((sport) => sports.has(sport));
};

/** Does the conference run a tournament (any golf or fishing ticket)? */
export const conferenceHasTournament = (
  tickets: ReadonlyArray<ContestTicketLike> | null | undefined
): boolean => contestSportsOffered(tickets).length > 0;

/**
 * Golf is sold ONLY through online registration (business rule 2026-11-24):
 * once online registration closes there is no golf sign-up — not at the
 * kiosk. Staff can still add golfers in Conference Manager.
 */
export const golfSoldThroughSource = (registrationSource: string | null | undefined): boolean =>
  String(registrationSource ?? "").trim().toLowerCase() !== "kiosk";

export const GOLF_ONLINE_ONLY_MESSAGE =
  "Golf tournament registration is only available through online registration.";

/**
 * The ticket a contestant-only buyer pays for a sport: the sport's
 * "Contestant Only" tier when the conference sells one, else its add-on
 * ticket.
 */
export const contestantOnlyTicketFor = <T extends { name?: string | null; context?: string | null }>(
  tickets: ReadonlyArray<T> | null | undefined,
  sport: ContestSport
): T | undefined => {
  const forSport = (tickets ?? []).filter(
    (ticket) => isContestantTicket(ticket) && contestSportOf(ticket) === sport
  );
  return forSport.find(isContestantOnlyTier) ?? forSport[0];
};
