/**
 * `get-active-associates` middleware: `?active=1` lists only current members.
 *
 * "Active" is the one membership definition (`shared/membership-status`):
 * the stored `membership_expiration_date` is after today. "Today" is
 * computed per request (it used to be frozen at server start).
 */

import type { Core } from '@strapi/strapi';
import { activeMembershipFilter } from '../../../shared/membership-status';

export default (config, { strapi }: { strapi: Core.Strapi }) => {
  return async (ctx, next) => {
    if (ctx.query.active === '1') {
      delete ctx.query.active;
      // Same replacement semantics as before: the query becomes the filter.
      ctx.query = { filters: activeMembershipFilter() };
    }
    await next();
  };
};
