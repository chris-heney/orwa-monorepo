/**
 * conference controller
 */

import { factories } from "@strapi/strapi";
import {
  conferenceYearOf,
  isFinalStatus,
  pickDefaultConference,
  resolveConferenceRow,
  sameSeries,
  slugifyConferenceName,
  type ConferenceLike,
} from "../helpers/conference-series";

const CONFERENCE_UID = "api::conference.conference";
const EXTRA_UID = "api::conference-extra.conference-extra";
const TICKET_UID = "api::conference-ticket.conference-ticket";
const ADDON_UID = "api::registration-addon.registration-addon";
const SPONSORSHIP_UID = "api::conference-sponsorship.conference-sponsorship";
const SCHEDULE_UID = "api::conference-schedule.conference-schedule";


/**
 * The same weekday in the target year, nearest the same calendar date: these
 * events run Wednesday to Friday, so April 22, 2026 becomes April 21, 2027.
 */
export const shiftScheduleDateToYear = (date: unknown, targetYear: number): string | null => {
  const match = typeof date === "string" ? /^(\d{4})-(\d{2})-(\d{2})/.exec(date) : null;
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number);
  const week = 7 * 24 * 60 * 60 * 1000;
  const from = Date.UTC(year, month - 1, day);
  const weeks = Math.round((Date.UTC(targetYear, month - 1, day) - from) / week);
  return new Date(from + weeks * week).toISOString().slice(0, 10);
};

const SERIES_FIELDS = [
  "id",
  "documentId",
  "name",
  "slug",
  "year",
  "status",
  "start_date",
  "end_date",
  "registration_start",
  "registration_end",
];

const FORK_POPULATE = [
  "venue",
  "logo",
  "booth_map",
  "conference_details",
  "vendor_information",
  "attendee_information",
];

const firstQueryValue = (value: unknown): string | null => {
  const raw = Array.isArray(value) ? value[0] : value;
  return typeof raw === "string" && raw.trim() !== "" ? raw.trim() : null;
};

const stripComponentId = <T extends Record<string, unknown> | null | undefined>(
  comp: T
): Record<string, unknown> | null => {
  if (!comp || typeof comp !== "object") return null;
  const { id: _id, ...rest } = comp;
  return rest;
};

const stripComponentIds = (items: unknown): Record<string, unknown>[] => {
  if (!Array.isArray(items)) return [];
  return items
    .map((item) => stripComponentId(item as Record<string, unknown>))
    .filter((item): item is Record<string, unknown> => item !== null);
};

const extractDocumentIds = (items: unknown): string[] => {
  if (!Array.isArray(items)) return [];
  return items
    .map((item) => (item && typeof item === "object" ? (item as { documentId?: unknown }).documentId : null))
    .filter((id): id is string => typeof id === "string" && id.length > 0);
};

const extractMediaId = (media: unknown): number | null => {
  if (!media || typeof media !== "object") return null;
  const id = (media as { id?: unknown }).id;
  return typeof id === "number" && Number.isInteger(id) ? id : null;
};

const EXTRA_COPY_FIELDS = [
  "name",
  "description",
  "price_online",
  "price_event",
  "context",
  "counted",
  "counted_by_selection",
  "quantity_selection",
  "requires_selection",
  "selection_name",
  "selection_options",
  "max_qty_each",
  "min_qty_each",
  "details",
  "order",
] as const;

const TICKET_COPY_FIELDS = ["name", "description", "price_online", "price_event", "context"] as const;

/** A source year's ticket as the new year's own record. Its extras are linked from the extra's side. */
export const forkedTicket = (
  ticket: Record<string, unknown>,
  conferenceDocumentId: string
): Record<string, unknown> => ({
  ...Object.fromEntries(TICKET_COPY_FIELDS.map((field) => [field, ticket[field] ?? null])),
  conference: conferenceDocumentId,
});

/** The new year's copies of the source tickets an extra is linked to. */
const copiedTickets = (tickets: unknown, copies: ReadonlyMap<string, string>): string[] =>
  extractDocumentIds(tickets).flatMap((id) => copies.get(id) ?? []);

/** A source year's extra as the new year's own record, restocked to what the source opened with. */
export const forkedExtra = (
  extra: Record<string, unknown>,
  conferenceDocumentId: string,
  sold: number,
  ticketCopies: ReadonlyMap<string, string>
): Record<string, unknown> => ({
  ...Object.fromEntries(EXTRA_COPY_FIELDS.map((field) => [field, extra[field] ?? null])),
  max_qty: extra.max_qty == null ? null : Math.max(0, Number(extra.max_qty) + sold),
  conference: conferenceDocumentId,
  included: copiedTickets(extra.included, ticketCopies),
  excluded: copiedTickets(extra.excluded, ticketCopies),
  icon: extractMediaId(extra.icon),
});

const ADDON_COPY_FIELDS = [
  "name",
  "description",
  "price_online",
  "price_event",
  "counted",
  "max_qty_each",
  "icon",
  "details",
  "context",
] as const;

/** A source year's add-on as the new year's own record, restocked like an extra. */
export const forkedAddon = (
  addon: Record<string, unknown>,
  conferenceDocumentId: string,
  sold: number
): Record<string, unknown> => ({
  ...Object.fromEntries(ADDON_COPY_FIELDS.map((field) => [field, addon[field] ?? null])),
  max_qty: addon.max_qty == null ? null : Math.max(0, Number(addon.max_qty) + sold),
  conference: conferenceDocumentId,
});

export default factories.createCoreController(CONFERENCE_UID, () => ({
  /**
   * GET /conferences/resolve?conference_id=&slug=&year=
   * Returns the resolved conference (`populate` passes through, default `*`)
   * plus `meta.series`: every year of that event, oldest first.
   * When neither `conference_id` nor `slug` is provided, resolves the default
   * active/upcoming conference so frontends never need hardcoded IDs.
   */
  async resolve(ctx) {
    const query = {
      conference_id: firstQueryValue(ctx.query?.conference_id),
      slug: firstQueryValue(ctx.query?.slug),
      year: firstQueryValue(ctx.query?.year),
    };

    const rows = (await strapi.db
      .query(CONFERENCE_UID)
      .findMany({ select: SERIES_FIELDS })) as ConferenceLike[];

    let row: ConferenceLike | null = null;
    let series: ConferenceLike[] = [];

    if (!query.conference_id && !query.slug) {
      row = pickDefaultConference(rows);
      if (row) {
        series = rows
          .filter((item) => item === row || sameSeries(item, row!))
          .sort((a, b) => (conferenceYearOf(a) ?? 0) - (conferenceYearOf(b) ?? 0));
      }
    } else {
      ({ row, series } = resolveConferenceRow(rows, query));
    }

    if (!row?.documentId) return ctx.notFound("Conference not found");

    const populate = ctx.query?.populate ?? "*";
    const entity = await strapi
      .documents(CONFERENCE_UID)
      .findOne({ documentId: row.documentId, populate: populate as never });
    const data = await this.sanitizeOutput(entity, ctx);

    ctx.body = {
      data,
      meta: {
        series: series.map((item) => ({
          id: item.id,
          documentId: item.documentId,
          name: item.name,
          year: conferenceYearOf(item),
          status: item.status,
          final: isFinalStatus(item.status),
        })),
      },
    };
  },

  /**
   * POST /conferences/fork
   * Body: { year, sourceConferenceId?, name?, slug? }
   * Creates a new conference for `year`. When `sourceConferenceId` is supplied,
   * seeds configuration, pricing, venue, details, and media, plus copies
   * of its tickets, extras, add-ons, sponsorship packages and schedule, resetting
   * status to "Coming Soon", dates to null, and inventory to capacity.
   */
  async fork(ctx) {
    if (!ctx.state.user?.id) {
      return ctx.unauthorized("Authentication required");
    }

    const raw = (ctx.request.body?.data ?? ctx.request.body ?? {}) as Record<string, unknown>;
    const year = Number(raw.year);
    if (!Number.isInteger(year) || year <= 1900 || year > 2200) {
      return ctx.badRequest("A valid year is required");
    }

    const sourceRef =
      raw.sourceConferenceId != null && String(raw.sourceConferenceId).trim() !== ""
        ? String(raw.sourceConferenceId).trim()
        : null;
    const requestedName = typeof raw.name === "string" ? raw.name.trim() : "";
    const requestedSlug = typeof raw.slug === "string" ? raw.slug.trim() : "";

    if (!sourceRef) {
      if (!requestedName) {
        return ctx.badRequest("Conference name is required when creating a new conference");
      }
      const slug = requestedSlug || slugifyConferenceName(requestedName);
      const created = await strapi.documents(CONFERENCE_UID).create({
        data: {
          name: requestedName,
          slug,
          year,
          status: "Coming Soon",
          backfilled: false,
        } as never,
        populate: "*",
      });
      const data = await this.sanitizeOutput(created, ctx);
      ctx.body = {
        data,
        meta: {
          seededFrom: null,
          cloned: { tickets: 0, extras: 0, addons: 0, sponsorships: 0, schedules: 0 },
        },
      };
      return;
    }

    const allRows = (await strapi.db
      .query(CONFERENCE_UID)
      .findMany({ select: ["id", "documentId"] })) as Array<{ id: number; documentId: string }>;
    const sourceRow = allRows.find(
      (r) => String(r.id) === sourceRef || r.documentId === sourceRef
    );
    if (!sourceRow?.documentId) {
      return ctx.notFound("Source conference not found");
    }

    const source = (await strapi.documents(CONFERENCE_UID).findOne({
      documentId: sourceRow.documentId,
      populate: FORK_POPULATE as never,
    })) as Record<string, unknown> | null;
    if (!source) {
      return ctx.notFound("Source conference not found");
    }

    const name = requestedName || (typeof source.name === "string" ? source.name : "");
    if (!name) {
      return ctx.badRequest("Conference name is required");
    }
    const slug =
      requestedSlug ||
      (typeof source.slug === "string" && source.slug.trim() !== ""
        ? source.slug.trim()
        : slugifyConferenceName(name));


    const newData: Record<string, unknown> = {
      name,
      slug,
      year,
      status: "Coming Soon",
      description: source.description ?? null,
      venue: stripComponentId(source.venue as Record<string, unknown> | null),
      booth_capacity: source.booth_capacity ?? null,
      booths_available: source.booth_capacity ?? source.booths_available ?? null,
      contestant_capacity: source.contestant_capacity ?? null,
      available_contestants: source.contestant_capacity ?? source.available_contestants ?? null,
      training_hours_available: source.training_hours_available ?? null,
      booth_price: source.booth_price ?? null,
      booth_price_2: source.booth_price_2 ?? null,
      non_member_fee: source.non_member_fee ?? null,
      registration_cost: source.registration_cost ?? null,
      attendee_price: source.attendee_price ?? null,
      vendor_price: source.vendor_price ?? null,
      purchasable_booths: source.purchasable_booths ?? null,
      recipient_email: source.recipient_email ?? null,
      closed_message: source.closed_message ?? null,
      brochure_link: source.brochure_link ?? null,
      has_voting_delegates: Boolean(source.has_voting_delegates),
      backfilled: false,
      archived_headcounts: null,
      start_date: null,
      end_date: null,
      registration_start: null,
      registration_end: null,
      online_registration_end: null,
      logo: extractMediaId(source.logo),
      booth_map: extractMediaId(source.booth_map),
      conference_details: stripComponentIds(source.conference_details),
      vendor_information: stripComponentIds(source.vendor_information),
      attendee_information: stripComponentIds(source.attendee_information),
    };


    const created = (await strapi.documents(CONFERENCE_UID).create({
      data: newData as never,
      populate: "*",
    })) as { id: number; documentId: string };

    // Tickets, extras and add-ons are per year: copy each one so its price and
    // stock can change without touching the source year.
    const sourceTickets = (await strapi.db.query(TICKET_UID).findMany({
      where: { conference: { id: sourceRow.id } },
      orderBy: { id: "asc" },
    })) as Array<Record<string, unknown>>;
    const ticketCopies = new Map<string, string>();
    for (const ticket of sourceTickets) {
      const copy = await strapi
        .documents(TICKET_UID)
        .create({ data: forkedTicket(ticket, created.documentId) as never });
      ticketCopies.set(String(ticket.documentId), copy.documentId);
    }

    const sourceExtras = (await strapi.documents(EXTRA_UID).findMany({
      filters: { conference: { id: sourceRow.id } } as never,
      populate: ["included", "excluded", "icon"] as never,
      sort: "id:asc" as never,
      limit: -1,
    })) as unknown as Array<Record<string, unknown>>;
    for (const extra of sourceExtras) {
      const sold =
        (await strapi.db.query("shared.field-meta").count({ where: { item: { id: extra.id } } })) +
        (await strapi.db.query("conference.line-items").count({ where: { item: { id: extra.id } } }));
      await strapi.documents(EXTRA_UID).create({ data: forkedExtra(extra, created.documentId, sold, ticketCopies) as never });
    }

    const sourceAddons = (await strapi.db.query(ADDON_UID).findMany({
      where: { conference: { id: sourceRow.id } },
      orderBy: { id: "asc" },
    })) as Array<Record<string, unknown>>;
    for (const addon of sourceAddons) {
      const sold = await strapi.db.query("conference.line-items").count({ where: { addon: { id: addon.id } } });
      await strapi.documents(ADDON_UID).create({ data: forkedAddon(addon, created.documentId, sold) as never });
    }

    // Clone per-year sponsorship tiers belonging to the source conference
    const sourceSponsorships = (await strapi.db.query(SPONSORSHIP_UID).findMany({
      where: { conference: { id: sourceRow.id } },
    })) as Array<Record<string, unknown>>;

    let clonedSponsorships = 0;
    for (const tier of sourceSponsorships) {
      await strapi.documents(SPONSORSHIP_UID).create({
        data: {
          conference: created.documentId,
          name: tier.name ?? null,
          description: tier.description ?? null,
          amount: tier.amount ?? null,
          allow_custom_amount: Boolean(tier.allow_custom_amount),
          available: tier.available ?? null,
          max_purchasable: tier.max_purchasable ?? null,
        } as never,
      });
      clonedSponsorships += 1;
    }

    // Clone per-year schedule items belonging to the source conference
    const sourceSchedules = (await strapi.db.query(SCHEDULE_UID).findMany({
      where: { conference: { id: sourceRow.id } },
      orderBy: { id: "asc" },
    })) as Array<Record<string, unknown>>;

    let clonedSchedules = 0;
    for (const item of sourceSchedules) {
      await strapi.documents(SCHEDULE_UID).create({
        data: {
          conference: created.documentId,
          year,
          date: shiftScheduleDateToYear(item.date, year),
          start: item.start ?? null,
          end: item.end ?? null,
          event: item.event ?? null,
          description: item.description ?? null,
          speaker: item.speaker ?? null,
          company: item.company ?? null,
          location: item.location ?? null,
          training_hours: item.training_hours ?? null,
        } as never,
      });
      clonedSchedules += 1;
    }

    const data = await this.sanitizeOutput(created, ctx);
    ctx.body = {
      data,
      meta: {
        seededFrom: sourceRow.id,
        cloned: {
          tickets: sourceTickets.length,
          extras: sourceExtras.length,
          addons: sourceAddons.length,
          sponsorships: clonedSponsorships,
          schedules: clonedSchedules,
        },
      },
    };
  },
}));
