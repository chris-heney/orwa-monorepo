/**
 * conference controller
 */

import { factories } from "@strapi/strapi";
import {
  conferenceYearOf,
  isFinalStatus,
  resolveConferenceRow,
  type ConferenceLike,
} from "../helpers/conference-series";

const CONFERENCE_UID = "api::conference.conference";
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

const firstQueryValue = (value: unknown): string | null => {
  const raw = Array.isArray(value) ? value[0] : value;
  return typeof raw === "string" && raw.trim() !== "" ? raw.trim() : null;
};

export default factories.createCoreController(CONFERENCE_UID, () => ({
  /**
   * GET /conferences/resolve?conference_id=&slug=&year=
   * Returns the resolved conference (`populate` passes through, default `*`)
   * plus `meta.series`: every year of that event, oldest first.
   */
  async resolve(ctx) {
    const query = {
      conference_id: firstQueryValue(ctx.query?.conference_id),
      slug: firstQueryValue(ctx.query?.slug),
      year: firstQueryValue(ctx.query?.year),
    };
    if (!query.conference_id && !query.slug) {
      return ctx.badRequest("conference_id or slug is required");
    }

    const rows = (await strapi.db
      .query(CONFERENCE_UID)
      .findMany({ select: SERIES_FIELDS })) as ConferenceLike[];
    const { row, series } = resolveConferenceRow(rows, query);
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
}));
