/**
 * Extras and add-ons belong to one conference (one event in one year). A stale tab or a
 * resubmitted old entry could otherwise buy another year's extra at that
 * year's price, so refuse the checkout before any payment or write.
 */
export class ExtraVerificationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ExtraVerificationError";
  }
}

const EXTRA_UID = "api::conference-extra.conference-extra";
const ADDON_UID = "api::registration-addon.registration-addon";

type Line = { extras?: unknown[] | null } | null | undefined;

type Payload = {
  tickets?: Line[] | null;
  booths?: Line[] | null;
  registrationExtrasIds?: unknown[] | null;
  registrationAddonIds?: unknown[] | null;
};

const distinctIds = (values: unknown[]): number[] =>
  Array.from(new Set(values.map(Number).filter((id) => Number.isInteger(id) && id > 0)));

/** Distinct extra ids across tickets (attendees and contestants), booths and the registration. */
export const requestedExtraIds = (payload: Payload): number[] =>
  distinctIds([
    ...(payload.tickets ?? []).flatMap((line) => line?.extras ?? []),
    ...(payload.booths ?? []).flatMap((line) => line?.extras ?? []),
    ...(payload.registrationExtrasIds ?? []),
  ]);

const verifyOwned = async (
  strapiInstance: any,
  uid: string,
  noun: string,
  ids: number[],
  conferenceId: number
): Promise<void> => {
  if (ids.length === 0) return;
  const rows = await strapiInstance.db.query(uid).findMany({
    where: { id: { $in: ids } },
    select: ["id", "name"],
    populate: { conference: { select: ["id"] } },
  });
  const byId = new Map<number, any>((rows ?? []).map((row: any) => [Number(row.id), row]));
  for (const id of ids) {
    const row = byId.get(id);
    if (!row) {
      throw new ExtraVerificationError(
        `A selected ${noun} is no longer available. Please reload the page and try again.`
      );
    }
    if (Number(row.conference?.id) !== Number(conferenceId)) {
      throw new ExtraVerificationError(
        `The "${row.name ?? "selected"}" ${noun} is not sold for this conference. Please reload the page and try again.`
      );
    }
  }
};

export const verifyRegistrationExtras = async (
  strapiInstance: any,
  payload: Payload,
  conferenceId: number
): Promise<void> => {
  await verifyOwned(strapiInstance, EXTRA_UID, "extra", requestedExtraIds(payload), conferenceId);
  await verifyOwned(
    strapiInstance,
    ADDON_UID,
    "add-on",
    distinctIds(payload.registrationAddonIds ?? []),
    conferenceId
  );
};
