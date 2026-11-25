import type { ITicketPayload } from "../types";

import {
  countsAgainstGolfCapacity as ticketCountsAgainstGolfCapacity,
  isContestantTicket as ticketIsContestant,
} from '../../../shared/conference-contest';

/**
 * Golf tournament capacity enforcement.
 *
 * `conference.available_contestants` ("Available Golf Contestants" in
 * Conference Manager) is a live remaining-slot counter. Which tickets are
 * contestants / golfers is decided ONLY by `shared/conference-contest`
 * (a golf ticket's name leads with "Golfer"; "Non-Golfer" never counts) —
 * the same module the registration form, hub and Member Manager import.
 * The counter can already be negative (2026-09 oversell), so remaining
 * capacity is always clamped to zero.
 */

export const isContestantTicket = (ticket: ITicketPayload): boolean =>
  ticketIsContestant(ticket?.ticket_type);

/** Does one cart line consume a golf slot? Same rule as the decrement. */
export const countsAgainstGolfCapacity = (ticket: ITicketPayload): boolean =>
  ticketCountsAgainstGolfCapacity(ticket?.ticket_type);

/** How many golf slots does this payload consume? */
export const golferCount = (
  tickets: ITicketPayload[] | null | undefined
): number => (tickets ?? []).filter(countsAgainstGolfCapacity).length;

/** Remaining sellable slots. `null` = no cap configured on the conference. */
export const remainingGolfCapacity = (available: unknown): number | null => {
  if (available === null || available === undefined || available === "") {
    return null;
  }
  const numeric = Math.floor(Number(available));
  if (!Number.isFinite(numeric)) return null;
  return Math.max(0, numeric);
};

export const golfCapacityMessage = (
  remaining: number,
  requested: number
): string => {
  if (remaining <= 0) {
    return "The golf tournament is sold out — no golfer spots remain. Please remove the golfer entries and try again.";
  }
  const over = requested - remaining;
  return `Only ${remaining} golfer spot${remaining === 1 ? "" : "s"} remain${
    remaining === 1 ? "s" : ""
  } for the golf tournament, but this registration includes ${requested} golfer${
    requested === 1 ? "" : "s"
  }. Please remove ${over} golfer entr${over === 1 ? "y" : "ies"} and try again.`;
};

export class ContestantCapacityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ContestantCapacityError";
  }
}

/**
 * Authoritative capacity gate — run at write time, BEFORE charging the card.
 * Throws ContestantCapacityError when the payload's golfer lines exceed the
 * conference's remaining "Available Golf Contestants".
 */
export const assertGolfCapacity = (
  available: unknown,
  requested: number
): void => {
  if (requested <= 0) return;
  const remaining = remainingGolfCapacity(available);
  if (remaining === null) return; // no cap configured
  if (requested <= remaining) return;
  throw new ContestantCapacityError(golfCapacityMessage(remaining, requested));
};
