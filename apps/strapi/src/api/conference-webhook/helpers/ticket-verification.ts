import type { ITicketPayload } from "../types";
import {
  GOLF_ONLINE_ONLY_MESSAGE,
  golfSoldThroughSource,
  isGolfTicket,
} from "../../../shared/conference-contest";

/**
 * Trust the database, not the browser, for which ticket each cart line is.
 *
 * Golf capacity, contestant routing and the online-only golf rule all key off
 * the ticket's name / context. The client sends those, so a stale bundle or a
 * crafted payload could mislabel a Golfer line and skip capacity. Before any
 * payment or write, every line's ticket is reloaded from Strapi:
 *   - unknown tickets, or tickets not sold for THIS conference, are refused;
 *   - name / context are overwritten with the stored values;
 *   - golf tickets are refused outside online registration (kiosk).
 */

export class TicketVerificationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TicketVerificationError";
  }
}

export type StoredTicket = {
  id: number;
  name: string | null;
  context: string | null;
  conferenceIds: number[];
};

const TICKET_UID = "api::conference-ticket.conference-ticket";

/** Pure core: validate + normalise lines against the stored tickets. */
export const applyStoredTickets = (
  tickets: ITicketPayload[] | null | undefined,
  stored: ReadonlyArray<StoredTicket>,
  conferenceId: number,
  registrationSource: string | null | undefined
): void => {
  const byId = new Map(stored.map((ticket) => [Number(ticket.id), ticket]));
  for (const line of tickets ?? []) {
    const id = Number(line?.ticket_type?.id);
    const row = Number.isFinite(id) ? byId.get(id) : undefined;
    if (!row) {
      throw new TicketVerificationError(
        "A selected ticket is no longer available. Please reload the page and try again."
      );
    }
    if (!row.conferenceIds.includes(Number(conferenceId))) {
      throw new TicketVerificationError(
        `The "${row.name ?? "selected"}" ticket is not sold for this conference. Please reload the page and try again.`
      );
    }
    line.ticket_type = { ...line.ticket_type, name: row.name, context: row.context } as typeof line.ticket_type;
    if (isGolfTicket(row) && !golfSoldThroughSource(registrationSource)) {
      throw new TicketVerificationError(GOLF_ONLINE_ONLY_MESSAGE);
    }
  }
};

/** Load the lines' tickets (with their conferences) and apply the checks. */
export const verifyRegistrationTickets = async (
  strapiInstance: any,
  tickets: ITicketPayload[] | null | undefined,
  conferenceId: number,
  registrationSource: string | null | undefined
): Promise<void> => {
  const ids = Array.from(
    new Set(
      (tickets ?? [])
        .map((line) => Number(line?.ticket_type?.id))
        .filter((id) => Number.isFinite(id))
    )
  );
  const rows = ids.length
    ? await strapiInstance.db.query(TICKET_UID).findMany({
        where: { id: { $in: ids } },
        select: ["id", "name", "context"],
        populate: { conferences: { select: ["id"] } },
      })
    : [];
  const stored: StoredTicket[] = (rows ?? []).map((row: any) => ({
    id: Number(row.id),
    name: row.name ?? null,
    context: row.context ?? null,
    conferenceIds: (row.conferences ?? []).map((conference: any) => Number(conference.id)),
  }));
  applyStoredTickets(tickets, stored, conferenceId, registrationSource);
};
