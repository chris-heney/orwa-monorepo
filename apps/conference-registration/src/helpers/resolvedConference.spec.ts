import { afterEach, describe, expect, it, vi } from "vitest";
import {
  conferenceYear,
  resolveConferenceInUrl,
  setResolvedConferenceForTest,
  withConferenceId,
} from "./resolvedConference";

const respond = (body: unknown, ok = true) =>
  vi.fn(async () => ({ ok, json: async () => body })) as unknown as typeof fetch;

const harness = (search: string) => {
  const location = { search, pathname: "/conference-registration/", hash: "" };
  const history = { state: null, replaceState: vi.fn() };
  return { location, history };
};

afterEach(() => setResolvedConferenceForTest(null));

describe("resolveConferenceInUrl", () => {
  it("rewrites an old link's id to the event's current year and keeps other params", async () => {
    const { location, history } = harness("?conference_id=3&source=kiosk");
    const fetchImpl = respond({ data: { id: 20, year: 2027, slug: "/fall-conference/" } });
    const resolved = await resolveConferenceInUrl({ endpoint: "https://x/api", apiKey: "k", defaultId: "2", location, history, fetchImpl });
    expect(resolved).toEqual({ id: 20, year: 2027, slug: "/fall-conference/" });
    expect(history.replaceState).toHaveBeenCalledWith(null, "", "/conference-registration/?conference_id=20&source=kiosk");
    expect(conferenceYear()).toBe(2027);
  });

  it("asks for an exact year only in test mode", async () => {
    const run = async (search: string) => {
      const { location, history } = harness(search);
      const fetchImpl = respond({ data: { id: 1, year: 2026 } });
      await resolveConferenceInUrl({ endpoint: "e", apiKey: "k", location, history, fetchImpl });
      return (fetchImpl as any).mock.calls[0][0] as string;
    };
    expect(await run("?conference_id=1&year=2026&test=1")).toContain("conference_id=1&year=2026&");
    expect(await run("?conference_id=1&year=2026")).not.toContain("year=2026");
  });

  it("leaves the URL alone when the link already points at the current year", async () => {
    const { location, history } = harness("?conference_id=3");
    await resolveConferenceInUrl({ endpoint: "e", apiKey: "k", defaultId: "2", location, history, fetchImpl: respond({ data: { id: 3, year: 2026 } }) });
    expect(history.replaceState).not.toHaveBeenCalled();
  });

  it("resolves the default event when the link has no id", async () => {
    const { location, history } = harness("");
    const fetchImpl = respond({ data: { id: 2, year: null, start_date: "2026-06-25" } });
    await resolveConferenceInUrl({ endpoint: "e", apiKey: "k", defaultId: "2", location, history, fetchImpl });
    expect((fetchImpl as any).mock.calls[0][0]).toContain("conference_id=2");
    expect(history.replaceState).toHaveBeenCalledWith(null, "", "/conference-registration/?conference_id=2");
    expect(conferenceYear()).toBe(2026); // pre-migration rows: year from start_date
  });

  it("resolves by default series slug when the link has no id and no default id", async () => {
    const { location, history } = harness("");
    const fetchImpl = respond({ data: { id: 28, year: 2027, slug: "/equipment-expo/" } });
    await resolveConferenceInUrl({ endpoint: "https://x/api", apiKey: "k", defaultSlug: "/equipment-expo/", location, history, fetchImpl });
    expect((fetchImpl as any).mock.calls[0][0]).toContain("slug=%2Fequipment-expo%2F");
    expect(history.replaceState).toHaveBeenCalledWith(null, "", "/conference-registration/?conference_id=28");
  });

  it("falls back to the URL as given when Strapi is unreachable", async () => {
    const { location, history } = harness("?conference_id=3");
    const fetchImpl = vi.fn(async () => { throw new Error("offline"); }) as unknown as typeof fetch;
    expect(await resolveConferenceInUrl({ endpoint: "e", apiKey: "k", defaultId: "2", location, history, fetchImpl })).toBeNull();
    expect(history.replaceState).not.toHaveBeenCalled();
    expect(conferenceYear()).toBe(new Date().getFullYear());
  });

  it("only replaces conference_id", () => {
    expect(withConferenceId("?a=1&conference_id=3&test", 9)).toBe("?a=1&conference_id=9&test=");
  });
});
