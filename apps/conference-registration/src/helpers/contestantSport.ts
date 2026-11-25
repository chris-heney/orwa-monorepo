import { ITicketOption } from "../types/types";
import {
  contestSportOf,
  contestSportsOffered,
  type ContestSport,
} from "@orwa/conference-contest";

/**
 * Golf / fishing classification — thin wrappers over @orwa/conference-contest
 * (shared with Strapi, the hub and Member Manager). golf ⇔ the ticket counts
 * against golf capacity (name leads with "Golfer").
 */
export type ContestantSport = ContestSport;

export const contestantSportOf = (
  ticket: Pick<ITicketOption, "name"> & { context?: string | null } | null | undefined
): ContestantSport | null => contestSportOf(ticket);

/** Unique sports present among Contestant-context tickets (golf first). */
export const availableContestantSports = (
  tickets: ITicketOption[] | null | undefined
): ContestantSport[] => contestSportsOffered(tickets);
