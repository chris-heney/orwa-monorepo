import { ITicketOption, ticketType } from "../types/types";
import { isContestantTicket, ticketNameRepresents } from "@orwa/conference-contest";

export { ticketNameRepresents };

const NAME_FALLBACKS: Record<ticketType, string[]> = {
  // Keep this tight — VIP/Staff/etc. stay admin-only via isAdminView.
  Attendee: ["Attendee", "Guest"],
  Vendor: ["Vendor"],
  Guest: ["Guest"],
  // Contestant routing is owned by @orwa/conference-contest (below).
  Contestant: [],
};

/**
 * Match a ticket option to a registration step context.
 * Falls back to ticket name when Strapi `context` is unset (Fall Conference).
 */
export const ticketMatchesContext = (
  ticket: Pick<ITicketOption, "name" | "context"> | null | undefined,
  context: ticketType
): boolean => {
  if (!ticket) return false;
  // One contestant rule for every app (golf / fishing / legacy names).
  if (context === "Contestant") return isContestantTicket(ticket);
  if (ticket.context === context) return true;
  if (ticket.context) return false;

  const names = NAME_FALLBACKS[context] || [context];
  const ticketName = ticket.name ?? "";
  return names.some((name) => ticketNameRepresents(ticketName, name));
};
