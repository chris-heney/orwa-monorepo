/**
 * Conferences are one row per event per year, but public links (WordPress
 * pages, kiosk QR codes, bookmarks) carry whichever year's id they were made
 * with — old ones say 1/2/3. Before the app renders we ask Strapi which row is
 * the event's *current* year and rewrite `conference_id` in the URL to it, so
 * every catalog query keyed on that id loads this year's tickets and extras.
 */

export type ResolvedConference = {
  id: number;
  year: number | null;
  slug: string | null;
};

let current: ResolvedConference | null = null;

export const resolvedConference = (): ResolvedConference | null => current;

/** The year registrations belong to: the conference row's, never the browser clock. */
export const conferenceYear = (): number => current?.year ?? new Date().getFullYear();

const yearOf = (record: Record<string, unknown>): number | null => {
  const stored = Number(record.year);
  if (Number.isInteger(stored) && stored > 1900) return stored;
  const date = typeof record.start_date === "string" ? record.start_date : "";
  const fromDate = Number(date.slice(0, 4));
  return Number.isInteger(fromDate) && fromDate > 1900 ? fromDate : null;
};

/** `?a=1&conference_id=3&b=2` → same query with the resolved id; other params untouched. */
export const withConferenceId = (search: string, id: number): string => {
  const params = new URLSearchParams(search);
  params.set("conference_id", String(id));
  return `?${params.toString()}`;
};

export const resolveConferenceInUrl = async ({
  endpoint,
  apiKey,
  defaultId,
  defaultSlug,
  location = window.location,
  history = window.history,
  fetchImpl = fetch,
}: {
  endpoint: string;
  apiKey: string;
  defaultId?: string;
  /** Series slug used when the URL carries no conference_id (bare app URL). */
  defaultSlug?: string;
  location?: Pick<Location, "search" | "pathname" | "hash">;
  history?: Pick<History, "replaceState" | "state">;
  fetchImpl?: typeof fetch;
}): Promise<ResolvedConference | null> => {
  const params = new URLSearchParams(location.search);
  const urlId = params.get("conference_id");
  // Conference Manager previews name one exact year. Public links never do:
  // they always move to the event's current year.
  const previewYear = urlId && params.has("test") ? params.get("year") : null;
  const requested = urlId ?? defaultId;
  const query = urlId
    ? `conference_id=${encodeURIComponent(urlId)}&${previewYear ? `year=${encodeURIComponent(previewYear)}&` : ""}`
    : requested
      ? `conference_id=${encodeURIComponent(requested)}&`
      : defaultSlug
        ? `slug=${encodeURIComponent(defaultSlug)}&`
        : "";
  try {
    const response = await fetchImpl(
      `${endpoint}/conferences/resolve?${query}fields[0]=year&fields[1]=start_date&fields[2]=slug`,
      { headers: { Authorization: `Bearer ${apiKey}` } }
    );
    if (!response.ok) return null;
    const body = await response.json();
    const data = body?.data;
    const id = Number(data?.id);
    if (!Number.isInteger(id)) return null;
    current = { id, year: yearOf(data), slug: typeof data.slug === "string" ? data.slug : null };
    if (String(id) !== new URLSearchParams(location.search).get("conference_id")) {
      history.replaceState(history.state, "", `${location.pathname}${withConferenceId(location.search, id)}${location.hash}`);
    }
    return current;
  } catch {
    // Strapi unreachable: render with the URL as given (the pre-resolve behaviour).
    return null;
  }
};

/** Test hook. */
export const setResolvedConferenceForTest = (value: ResolvedConference | null) => {
  current = value;
};
