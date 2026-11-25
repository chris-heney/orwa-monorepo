import { describe, expect, it } from "vitest";
import {
  conferenceHasTournament,
  contestSportOf,
  contestSportsOffered,
  contestantOnlyTicketFor,
  countsAgainstGolfCapacity,
  golfSoldThroughSource,
  isContestantOnlyTier,
  isContestantTicket,
  isFishTicket,
  isGolfTicket,
} from "./index";

// Production contestant tickets (Fall Conference), 2026-11-24.
const golfer = { id: 37, name: "Golfer", context: "Contestant" };
const golferOnly = { id: 47, name: "Golfer - Contestant Only", context: "Contestant" };
const fishing = { id: 44, name: "Fishing Tournament", context: "Contestant" };
const fishingOnly = { id: 45, name: "Fishing Tournament - Contestant Only", context: "Contestant" };
const attendee = { id: 1, name: "Attendee", context: "Attendee" };

describe("contest ticket classification", () => {
  it("classifies the production tickets", () => {
    expect([golfer, golferOnly, fishing, fishingOnly, attendee].map(contestSportOf)).toEqual([
      "golf",
      "golf",
      "fish",
      "fish",
      null,
    ]);
    expect(isContestantOnlyTier(golferOnly)).toBe(true);
    expect(isContestantOnlyTier(golfer)).toBe(false);
  });

  it("golf ⇔ counts against golf capacity (one rule)", () => {
    for (const ticket of [golfer, golferOnly, fishing, attendee]) {
      expect(isGolfTicket(ticket)).toBe(countsAgainstGolfCapacity(ticket));
      expect(contestSportOf(ticket) === "golf").toBe(countsAgainstGolfCapacity(ticket));
    }
  });

  it("requires golf names to lead with Golfer", () => {
    expect(isGolfTicket({ name: "Golfers", context: "Contestant" })).toBe(true);
    expect(isGolfTicket({ name: "Golf Tournament", context: "Contestant" })).toBe(false);
    expect(isGolfTicket({ name: "Non-Golfer", context: "Contestant" })).toBe(false);
    expect(isGolfTicket({ name: "Golfer", context: "Attendee" })).toBe(false);
  });

  it("recognises legacy tickets with no context by name", () => {
    expect(isContestantTicket({ name: "Golfer", context: null })).toBe(true);
    expect(isContestantTicket({ name: "Fisher", context: null })).toBe(true);
    expect(isContestantTicket({ name: "Attendee", context: null })).toBe(false);
    expect(isGolfTicket({ name: "Golfer", context: null })).toBe(true);
  });

  it("detects fishing by name, never golf", () => {
    expect(isFishTicket({ name: "Bass Tournament" })).toBe(true);
    expect(isFishTicket({ name: "Non-Fishing Guest" })).toBe(false);
    expect(isFishTicket(golfer)).toBe(false);
  });
});

describe("conference-level helpers", () => {
  it("lists sports a conference sells, golf first", () => {
    expect(contestSportsOffered([fishing, golfer, attendee])).toEqual(["golf", "fish"]);
    expect(contestSportsOffered([attendee])).toEqual([]);
    expect(conferenceHasTournament([golfer])).toBe(true);
    expect(conferenceHasTournament([attendee, null])).toBe(false);
  });

  it("picks the Contestant Only tier for contestant-only buyers", () => {
    expect(contestantOnlyTicketFor([golfer, golferOnly, fishing], "golf")).toBe(golferOnly);
    expect(contestantOnlyTicketFor([fishing, fishingOnly], "fish")).toBe(fishingOnly);
    // No standalone tier → the add-on ticket.
    expect(contestantOnlyTicketFor([golfer], "golf")).toBe(golfer);
    expect(contestantOnlyTicketFor([fishing], "golf")).toBeUndefined();
  });

  it("sells golf online only", () => {
    expect(golfSoldThroughSource("online")).toBe(true);
    expect(golfSoldThroughSource("Online Registration")).toBe(true);
    expect(golfSoldThroughSource("kiosk")).toBe(false);
    expect(golfSoldThroughSource(" Kiosk ")).toBe(false);
  });
});
