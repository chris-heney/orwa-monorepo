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
const SPONSORSHIP_UID = "api::conference-sponsorship.conference-sponsorship";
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
  "conference_tickets",
  "conference_extras",
  "registration_addons",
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
   * seeds configuration, pricing, venue, details, media, tickets, extras,
   * addons, and sponsorship packages from that conference while resetting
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
          cloned: { tickets: 0, extras: 0, addons: 0, sponsorships: 0 },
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

    const ticketDocIds = extractDocumentIds(source.conference_tickets);
    const extraDocIds = extractDocumentIds(source.conference_extras);
    const addonDocIds = extractDocumentIds(source.registration_addons);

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

    if (ticketDocIds.length > 0) {
      newData.conference_tickets = { connect: ticketDocIds };
    }
    if (extraDocIds.length > 0) {
      newData.conference_extras = { connect: extraDocIds };
    }
    if (addonDocIds.length > 0) {
      newData.registration_addons = { connect: addonDocIds };
    }

    const created = (await strapi.documents(CONFERENCE_UID).create({
      data: newData as never,
      populate: "*",
    })) as { id: number; documentId: string };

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

    const data = await this.sanitizeOutput(created, ctx);
    ctx.body = {
      data,
      meta: {
        seededFrom: sourceRow.id,
        cloned: {
          tickets: ticketDocIds.length,
          extras: extraDocIds.length,
          addons: addonDocIds.length,
          sponsorships: clonedSponsorships,
        },
      },
    };
  },
}));
