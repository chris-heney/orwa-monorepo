import { describe, expect, it } from "vitest";
import {
  buildConferenceCapabilities,
  conferenceHasCapability,
  conferenceRefId,
} from "./conferenceCapabilities";

// Shapes as the data provider returns them (populated relation rows carry entityId).
const conf = (entityId: number) => ({ id: `doc-${entityId}`, entityId });

describe("buildConferenceCapabilities", () => {
  const tickets = [
    { name: "Attendee", context: "Attendee", conferences: [conf(1), conf(2), conf(3)] },
    { name: "Golfer", context: "Contestant", conferences: [conf(3)] },
    { name: "Fishing Tournament", context: "Contestant", conferences: [conf(3)] },
  ];
  const addons = [{ name: "Water Taste Test", context: "Contestant", conferences: [conf(1)] }];

  it("derives tabs from data: Fall has a tournament, Annual the taste test", () => {
    const caps = buildConferenceCapabilities(tickets, addons);
    expect(caps["3"]).toEqual({ tournament: true, tasteTest: false });
    expect(caps["1"]).toEqual({ tournament: false, tasteTest: true });
    expect(caps["2"]).toEqual({ tournament: false, tasteTest: false });
  });

  it("gives the Annual Conference a tournament once it sells a golf ticket", () => {
    const caps = buildConferenceCapabilities(
      [...tickets, { name: "Golfer", context: "Contestant", conferences: [conf(1)] }],
      addons
    );
    expect(caps["1"]).toEqual({ tournament: true, tasteTest: true });
  });

  it("answers capability questions for the selected conference", () => {
    const caps = buildConferenceCapabilities(tickets, addons);
    expect(conferenceHasCapability(caps, 3, "tournament")).toBe(true);
    expect(conferenceHasCapability(caps, "1", "tasteTest")).toBe(true);
    expect(conferenceHasCapability(caps, 2, "tournament")).toBe(false);
    expect(conferenceHasCapability(caps, null, "tournament")).toBe(false);
    expect(conferenceHasCapability(null, 3, "tournament")).toBe(false);
  });

  it("reads conference refs in every shape", () => {
    expect(conferenceRefId(3)).toBe(3);
    expect(conferenceRefId("3")).toBe(3);
    expect(conferenceRefId({ id: "doc", entityId: 3 })).toBe(3);
    expect(conferenceRefId({ id: 3 })).toBe(3);
    expect(conferenceRefId({ id: "abcdef" })).toBeUndefined();
  });
});
