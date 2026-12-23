import { describe, expect, it, vi } from "vitest";
import { requestedExtraIds, verifyRegistrationExtras } from "./extra-verification";

const rows = [
  { id: 7, name: "Keynote Lunch", conference: { id: 1 } },
  { id: 90, name: "Keynote Lunch", conference: { id: 28 } },
];
const strapiWith = (findMany: any) => ({ db: { query: () => ({ findMany }) } });
const catalog = () => vi.fn(async ({ where }: any) => rows.filter((row) => where.id.$in.includes(row.id)));

describe("requestedExtraIds", () => {
  it("collects ticket, booth and registration extras once each", () => {
    expect(
      requestedExtraIds({
        tickets: [{ extras: [7, 7] }, {}],
        booths: [{ extras: ["10"] }],
        registrationExtrasIds: [36],
      })
    ).toEqual([7, 10, 36]);
  });
});

describe("verifyRegistrationExtras", () => {
  it("accepts this conference's extras", async () => {
    await expect(
      verifyRegistrationExtras(strapiWith(catalog()), { tickets: [{ extras: [90] }] }, 28)
    ).resolves.toBeUndefined();
  });

  it("refuses another year's extra and one that does not exist", async () => {
    await expect(
      verifyRegistrationExtras(strapiWith(catalog()), { tickets: [{ extras: [7] }] }, 28)
    ).rejects.toThrow(/"Keynote Lunch" extra is not sold for this conference/);
    await expect(
      verifyRegistrationExtras(strapiWith(catalog()), { booths: [{ extras: [999] }] }, 28)
    ).rejects.toThrow(/no longer available/);
  });

  it("holds registration add-ons to the same rule", async () => {
    await expect(
      verifyRegistrationExtras(strapiWith(catalog()), { registrationAddonIds: [90] }, 28)
    ).resolves.toBeUndefined();
    await expect(
      verifyRegistrationExtras(strapiWith(catalog()), { registrationAddonIds: [7] }, 28)
    ).rejects.toThrow(/add-on is not sold for this conference/);
  });

  it("skips the lookup when nothing was selected", async () => {
    const findMany = catalog();
    await verifyRegistrationExtras(strapiWith(findMany), { tickets: [{ extras: [] }] }, 28);
    expect(findMany).not.toHaveBeenCalled();
  });
});
