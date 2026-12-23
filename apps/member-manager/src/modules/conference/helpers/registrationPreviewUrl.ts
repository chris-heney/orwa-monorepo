/**
 * Public registration form in `test` mode: the end-user wizard, shown whatever
 * the conference status, with sandbox payment. `year` keeps the form on this
 * exact row; without it the form moves to the event's current year.
 */
export const registrationPreviewUrl = (conferenceId: number, year: number | null): string => {
  const params = new URLSearchParams({ conference_id: String(conferenceId) });
  if (year != null) params.set("year", String(year));
  params.set("test", "1");
  return `https://orwa.org/conference-registration/?${params.toString()}`;
};
