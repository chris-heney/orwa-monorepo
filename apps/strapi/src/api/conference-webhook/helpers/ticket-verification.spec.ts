import { describe, expect, it, vi } from "vitest";
import {
  TicketVerificationError,
  applyStoredTickets,
  verifyRegistrationTickets,
  type StoredTicket,
} from "./ticket-verification";

const ANNUAL = 1;
const FALL = 3;
const stored: StoredTicket[] = [
  { id: 10, name: "Attendee", context: "Attendee", conferenceIds: [ANNUAL] },
  { id: 37, name: "Golfer", context: "Contestant", conferenceIds: [FALL] },
  { id: 90, name: "Golfer", context: "Contestant", conferenceIds: [ANNUAL] },
];

const line = (id: number, name = "anything", context: string | null = null) =>
  ({ ticket_type: { id, name, context } }) as any;

describe("applyStoredTickets", () => {
  it("overwrites client name/context with the stored ticket", () => {
    // A crafted payload hiding a golfer as "Attendee" is corrected.
    const tickets = [line(90, "Attendee", "Attendee")];
    applyStoredTickets(tickets, stored, ANNUAL, "online");
    expect(tickets[0].ticket_type).toMatchObject({ id: 90, name: "Golfer", context: "Contestant" });
  });

  it("refuses a ticket sold for another conference", () => {
    expect(() => applyStoredTickets([line(37)], stored, ANNUAL, "online")).toThrow(/not sold for this conference/);
  });

  it("refuses unknown tickets", () => {
    expect(() => applyStoredTickets([line(999)], stored, ANNUAL, "online")).toThrow(TicketVerificationError);
    expect(() => applyStoredTickets([{ ticket_type: {} } as any], stored, ANNUAL, "online")).toThrow(
      /no longer available/
    );
  });

  it("sells golf online only", () => {
    expect(() => applyStoredTickets([line(10), line(90)], stored, ANNUAL, "kiosk")).toThrow(
      /only available through online registration/
    );
    expect(() => applyStoredTickets([line(10)], stored, ANNUAL, "kiosk")).not.toThrow();
    expect(() => applyStoredTickets([line(90)], stored, ANNUAL, "online")).not.toThrow();
  });

  it("accepts an empty cart", () => {
    expect(() => applyStoredTickets([], stored, ANNUAL, "online")).not.toThrow();
    expect(() => applyStoredTickets(undefined, stored, ANNUAL, "online")).not.toThrow();
  });
});

describe("verifyRegistrationTickets", () => {
  it("loads the distinct ticket ids with their conferences", async () => {
    const findMany = vi.fn().mockResolvedValue([
      { id: 90, name: "Golfer", context: "Contestant", conferences: [{ id: ANNUAL }] },
    ]);
    const tickets = [line(90), line(90)];
    await verifyRegistrationTickets({ db: { query: () => ({ findMany }) } }, tickets, ANNUAL, "online");
    expect(findMany).toHaveBeenCalledWith({
      where: { id: { $in: [90] } },
      select: ["id", "name", "context"],
      populate: { conferences: { select: ["id"] } },
    });
    expect(tickets[1].ticket_type.name).toBe("Golfer");
  });

  it("skips the query when there are no tickets", async () => {
    const findMany = vi.fn();
    await verifyRegistrationTickets({ db: { query: () => ({ findMany }) } }, [], ANNUAL, "online");
    expect(findMany).not.toHaveBeenCalled();
  });
});
