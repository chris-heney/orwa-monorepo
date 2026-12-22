// Frontend module keys. Must stay in sync with the frontend registry in
// apps/member-manager/src/config/modules.ts.
const MODULE_KEYS = [
  'dashboard',
  'emails',
  'memberships',
  'contacts',
  'assets',
  'media-library',
  'training',
  'conference',
  'terms',
  'grants',
  'scholarships',
  'awards',
  'rbac',
  'settings',
];

const TERM_PUBLIC_ACTIONS = ['api::term.term.find', 'api::term.term.findOne'];

const TERM_AUTHENTICATED_ACTIONS = [
  ...TERM_PUBLIC_ACTIONS,
  'api::term.term.create',
  'api::term.term.update',
  'api::term.term.delete',
];

const ensureRolePermissions = async (strapi, roleWhere, actions) => {
  const roleQuery = strapi.db.query('plugin::users-permissions.role');
  const permissionQuery = strapi.db.query(
    'plugin::users-permissions.permission',
  );
  const role = await roleQuery.findOne({ where: roleWhere });
  if (!role) {
    return;
  }

  const existingPermissions = await permissionQuery.findMany({
    where: { role: { id: role.id } },
  });
  const existingActions = new Set(existingPermissions.map((p) => p.action));

  await Promise.all(
    actions
      .filter((action) => !existingActions.has(action))
      .map((action) =>
        permissionQuery.create({
          data: {
            action,
            role: role.id,
          },
        }),
      ),
  );
};

const configureTermPermissions = async (strapi) => {
  try {
    await ensureRolePermissions(
      strapi,
      { type: 'public' },
      TERM_PUBLIC_ACTIONS,
    );
    await ensureRolePermissions(
      strapi,
      { type: 'authenticated' },
      TERM_AUTHENTICATED_ACTIONS,
    );
    // Custom Admin role used by member-manager
    await ensureRolePermissions(
      strapi,
      { type: 'admin' },
      TERM_AUTHENTICATED_ACTIONS,
    );
  } catch (error) {
    strapi.log.warn(`Unable to configure Term permissions: ${error.message}`);
  }
};

/** Self-only RaStore sync for member-manager. */
const USER_PREFERENCES_ACTIONS = [
  // Current dedicated API
  'api::my-preferences.my-preferences.getMine',
  'api::my-preferences.my-preferences.updateMine',
  // Legacy paths on api::user (kept for in-flight clients)
  'api::user.user.getMyPreferences',
  'api::user.user.updateMyPreferences',
];

const SCHOLARSHIP_CRUD = [
  'api::scholarship-application.scholarship-application.find',
  'api::scholarship-application.scholarship-application.findOne',
  'api::scholarship-application.scholarship-application.create',
  'api::scholarship-application.scholarship-application.update',
  'api::scholarship-application.scholarship-application.delete',
];

const AWARD_CRUD = [
  'api::award-nomination.award-nomination.find',
  'api::award-nomination.award-nomination.findOne',
  'api::award-nomination.award-nomination.create',
  'api::award-nomination.award-nomination.update',
  'api::award-nomination.award-nomination.delete',
];

const AWARD_WINNER_CRUD = [
  'api::award-winner.award-winner.find',
  'api::award-winner.award-winner.findOne',
  'api::award-winner.award-winner.create',
  'api::award-winner.award-winner.update',
  'api::award-winner.award-winner.delete',
];

const AWARD_TYPE_CRUD = [
  'api::award-type.award-type.find',
  'api::award-type.award-type.findOne',
  'api::award-type.award-type.create',
  'api::award-type.award-type.update',
  'api::award-type.award-type.delete',
];

const AWARD_TYPE_PUBLIC = [
  'api::award-type.award-type.find',
  'api::award-type.award-type.findOne',
];

const SUBMISSION_PUBLIC_ACTIONS = [
  'api::submissions.submissions.createScholarshipApplication',
  'api::submissions.submissions.createAwardNomination',
];

const configureScholarshipAwardPermissions = async (strapi) => {
  try {
    await ensureRolePermissions(strapi, { type: 'public' }, [
      ...SUBMISSION_PUBLIC_ACTIONS,
      ...AWARD_TYPE_PUBLIC,
    ]);
    await ensureRolePermissions(strapi, { type: 'authenticated' }, [
      ...SCHOLARSHIP_CRUD,
      ...AWARD_CRUD,
      ...AWARD_WINNER_CRUD,
      ...AWARD_TYPE_CRUD,
      ...SUBMISSION_PUBLIC_ACTIONS,
    ]);
    await ensureRolePermissions(strapi, { type: 'admin' }, [
      ...SCHOLARSHIP_CRUD,
      ...AWARD_CRUD,
      ...AWARD_WINNER_CRUD,
      ...AWARD_TYPE_CRUD,
      ...SUBMISSION_PUBLIC_ACTIONS,
    ]);
  } catch (error) {
    strapi.log.warn(
      `Unable to configure scholarship/award permissions: ${error.message}`,
    );
  }
};

/** Custom API tokens used by public forms (VITE_API_KEY) need find on new types. */
const configureAwardTypeApiTokenFind = async (strapi) => {
  try {
    const tokenQuery = strapi.db.query('admin::api-token');
    const permQuery = strapi.db.query('admin::api-token-permission');
    const tokens = await tokenQuery.findMany({ populate: ['permissions'] });
    for (const token of tokens || []) {
      if (token.type === 'full-access' || token.type === 'read-only') {
        continue;
      }
      const existing = new Set(
        (token.permissions || []).map((permission) => permission.action),
      );
      for (const action of AWARD_TYPE_PUBLIC) {
        if (existing.has(action)) continue;
        await permQuery.create({
          data: { action, token: token.id },
        });
      }
    }
  } catch (error) {
    strapi.log.warn(
      `Unable to grant award-type find on API tokens: ${error.message}`,
    );
  }
};

/**
 * `GET /conferences/resolve` is a custom route, so it ships with no grants.
 * Whoever may already list conferences (a users-permissions role or a custom
 * API token such as the public forms' VITE_API_KEY) may resolve one too —
 * mirroring `find` exactly, so no caller gains access it did not have.
 */
const CONFERENCE_FIND = 'api::conference.conference.find';
const CONFERENCE_RESOLVE = 'api::conference.conference.resolve';

export const configureConferenceResolvePermissions = async (strapi) => {
  try {
    const permissionQuery = strapi.db.query('plugin::users-permissions.permission');
    const permissions = await permissionQuery.findMany({
      where: { action: { $in: [CONFERENCE_FIND, CONFERENCE_RESOLVE] } },
      populate: ['role'],
    });
    const resolving = new Set(
      permissions
        .filter((p) => p.action === CONFERENCE_RESOLVE && p.role)
        .map((p) => p.role.id),
    );
    for (const permission of permissions) {
      const roleId = permission.role?.id;
      if (permission.action !== CONFERENCE_FIND || roleId == null || resolving.has(roleId)) continue;
      await permissionQuery.create({ data: { action: CONFERENCE_RESOLVE, role: roleId } });
      resolving.add(roleId);
    }

    const tokenQuery = strapi.db.query('admin::api-token');
    const tokenPermissionQuery = strapi.db.query('admin::api-token-permission');
    const tokens = await tokenQuery.findMany({ populate: ['permissions'] });
    for (const token of tokens || []) {
      if (token.type === 'full-access' || token.type === 'read-only') continue;
      const actions = new Set((token.permissions || []).map((p) => p.action));
      if (!actions.has(CONFERENCE_FIND) || actions.has(CONFERENCE_RESOLVE)) continue;
      await tokenPermissionQuery.create({ data: { action: CONFERENCE_RESOLVE, token: token.id } });
    }
  } catch (error) {
    strapi.log.warn(`Unable to configure conference resolve permissions: ${error.message}`);
  }
};

/**
 * `POST /conferences/fork` is a custom route, so it ships with no grants.
 * Grant it like Grant Manager's PDF regeneration: Admin, plus every
 * non-public role whose module list includes the conference module (the
 * roles that can already create conferences in Member Manager). Never
 * public/authenticated, and never API tokens — the controller also requires
 * a logged-in user, so a public form's VITE_API_KEY cannot fork either.
 */
export const CONFERENCE_FORK_ACTIONS = ['api::conference.conference.fork'];

export const configureConferenceForkPermissions = async (strapi) => {
  try {
    await ensureRolePermissions(strapi, { type: 'admin' }, CONFERENCE_FORK_ACTIONS);

    const roles = await strapi.db
      .query('plugin::users-permissions.role')
      .findMany({ select: ['id', 'type', 'modules'] });
    for (const role of roles || []) {
      if (['public', 'authenticated'].includes(role.type)) continue;
      const modules = Array.isArray(role.modules) ? role.modules : [];
      if (!modules.includes('conference')) continue;
      await ensureRolePermissions(strapi, { id: role.id }, CONFERENCE_FORK_ACTIONS);
    }
  } catch (error) {
    strapi.log.warn(
      `Unable to configure conference fork permissions: ${error.message}`,
    );
  }
};

const seedAwardTypeCatalog = async (strapi) => {
  try {
    const { seedAwardTypes } = require('./api/award-type/seed');
    await seedAwardTypes(strapi);
  } catch (error) {
    strapi.log.warn(`Unable to seed award types: ${error.message}`);
  }
};

const seedOrwefFormEmails = async (strapi) => {
  try {
    const { seedOrwefEmailTemplates } = require('./api/submissions/form-email');
    await seedOrwefEmailTemplates(strapi);
  } catch (error) {
    strapi.log.warn(`Unable to seed ORWEF email templates: ${error.message}`);
  }
};

const configureUserPreferencesPermissions = async (strapi) => {
  try {
    await ensureRolePermissions(
      strapi,
      { type: 'authenticated' },
      USER_PREFERENCES_ACTIONS,
    );
    await ensureRolePermissions(
      strapi,
      { type: 'admin' },
      USER_PREFERENCES_ACTIONS,
    );
    await ensureRolePermissions(
      strapi,
      { type: 'staff' },
      USER_PREFERENCES_ACTIONS,
    );
  } catch (error) {
    strapi.log.warn(
      `Unable to configure user preferences permissions: ${error.message}`,
    );
  }
};

// Scopes for the users-permissions role/permission endpoints consumed by the
// RBAC Manager. Grant these to the Admin role only (never public/authenticated/staff).
const ADMIN_RBAC_ACTIONS = [
  'plugin::users-permissions.role.find',
  'plugin::users-permissions.role.findOne',
  'plugin::users-permissions.role.createRole',
  'plugin::users-permissions.role.updateRole',
  'plugin::users-permissions.role.deleteRole',
  'plugin::users-permissions.permissions.getPermissions',
];

const configureAdminRbacPermissions = async (strapi) => {
  try {
    await ensureRolePermissions(strapi, { type: 'admin' }, ADMIN_RBAC_ACTIONS);
  } catch (error) {
    strapi.log.warn(
      `Unable to configure Admin RBAC permissions: ${error.message}`,
    );
  }
};

// Conference Manager replaced contestant hard-delete with the custom
// cancel/restore routes. Custom routes ship with no role permission, so
// without this the Cancel/Restore buttons 403 for every user. Mirrors the
// Admin-only scope the rest of the contestant CRUD already uses.
export const CONTESTANT_LIFECYCLE_ACTIONS = [
  'api::conference-contestant.conference-contestant.cancel',
  'api::conference-contestant.conference-contestant.restore',
];

/**
 * Every role these routes are granted to. Cancel and restore move golf capacity
 * and rewrite audit fields, so the grant must stay Admin-only — declaring it as
 * data keeps that reviewable and lets a test assert no other role creeps in.
 */
export const CONTESTANT_LIFECYCLE_ROLE_GRANTS = [
  { roleWhere: { type: 'admin' }, actions: CONTESTANT_LIFECYCLE_ACTIONS },
];

export const configureContestantLifecyclePermissions = async (strapi) => {
  try {
    for (const { roleWhere, actions } of CONTESTANT_LIFECYCLE_ROLE_GRANTS) {
      await ensureRolePermissions(strapi, roleWhere, actions);
    }
  } catch (error) {
    strapi.log.warn(
      `Unable to configure contestant lifecycle permissions: ${error.message}`,
    );
  }
};

// The Naylor directory file is built server-side
// (GET /api/watersystems/naylor-export). Custom routes ship with no role
// permission, so without this the member-manager "Naylor Export" 403s for
// every user.
export const NAYLOR_EXPORT_ACTIONS = [
  'api::watersystem.watersystem.naylorExport',
];

/**
 * Every role the directory export is granted to: Admin, and Staff — the
 * memberships office that produces the directory and already reads water
 * systems. The file is what ORWA prints publicly (opt-outs removed), so it
 * exposes nothing those roles cannot already see. Never public/authenticated.
 */
export const NAYLOR_EXPORT_ROLE_GRANTS = [
  { roleWhere: { type: 'admin' }, actions: NAYLOR_EXPORT_ACTIONS },
  { roleWhere: { type: 'staff' }, actions: NAYLOR_EXPORT_ACTIONS },
];

export const configureNaylorExportPermissions = async (strapi) => {
  try {
    for (const { roleWhere, actions } of NAYLOR_EXPORT_ROLE_GRANTS) {
      await ensureRolePermissions(strapi, roleWhere, actions);
    }
  } catch (error) {
    strapi.log.warn(
      `Unable to configure Naylor export permissions: ${error.message}`,
    );
  }
};

// Grant Manager "Regenerate PDF" (POST /grant-application/:documentId/regenerate-pdf).
// Custom routes ship with no role permission; grant it to Admin and to every
// role whose module list includes the grants module (the roles that can edit
// applications in Member Manager). Never public/authenticated.
export const GRANT_PDF_ACTIONS = [
  'api::grant-application.grant-application.regeneratePdf',
];

export const configureGrantPdfPermissions = async (strapi) => {
  try {
    await ensureRolePermissions(strapi, { type: 'admin' }, GRANT_PDF_ACTIONS);

    const roles = await strapi.db
      .query('plugin::users-permissions.role')
      .findMany({ select: ['id', 'type', 'modules'] });
    for (const role of roles || []) {
      if (['public', 'authenticated'].includes(role.type)) continue;
      const modules = Array.isArray(role.modules) ? role.modules : [];
      if (!modules.includes('grants')) continue;
      await ensureRolePermissions(strapi, { id: role.id }, GRANT_PDF_ACTIONS);
    }
  } catch (error) {
    strapi.log.warn(
      `Unable to configure grant PDF permissions: ${error.message}`,
    );
  }
};

// User impersonation ("test as user") is Admin-only. Never grant to
// public/authenticated/staff — it mints a session token for any target user.
const ADMIN_IMPERSONATION_ACTIONS = [
  'api::impersonation.impersonation.start',
];

const configureAdminImpersonationPermissions = async (strapi) => {
  try {
    await ensureRolePermissions(
      strapi,
      { type: 'admin' },
      ADMIN_IMPERSONATION_ACTIONS,
    );
  } catch (error) {
    strapi.log.warn(
      `Unable to configure Admin impersonation permissions: ${error.message}`,
    );
  }
};

const STAFF_ROLE_TYPE = 'staff';
const STAFF_ALLOWED_ACTIONS = [
  'api::associate.associate.find',
  'api::associate.associate.findOne',
  'api::watersystem.watersystem.find',
  'api::watersystem.watersystem.findOne',
  'api::membership.membership.find',
  'api::membership.membership.findOne',
  'api::saved-query.saved-query.find',
  'api::saved-query.saved-query.findOne',
  'plugin::upload.content-api.find',
  'plugin::upload.content-api.findOne',
  'api::my-preferences.my-preferences.getMine',
  'api::my-preferences.my-preferences.updateMine',
  'api::user.user.getMyPreferences',
  'api::user.user.updateMyPreferences',
  'plugin::users-permissions.user.me',
];

const configureStaffRole = async (strapi) => {
  try {
    const roleQuery = strapi.db.query('plugin::users-permissions.role');
    const permissionQuery = strapi.db.query(
      'plugin::users-permissions.permission',
    );

    let staffRole = await roleQuery.findOne({
      where: { $or: [{ type: STAFF_ROLE_TYPE }, { name: 'Staff' }] },
    });

    if (!staffRole) {
      staffRole = await roleQuery.create({
        data: {
          name: 'Staff',
          description: 'Memberships-only read access.',
          type: STAFF_ROLE_TYPE,
        },
      });

      // Seed defaults only on first creation; after that the RBAC Manager
      // (and the Strapi admin UI) own this role's permissions.
      await Promise.all(
        STAFF_ALLOWED_ACTIONS.map((action) =>
          permissionQuery.create({
            data: {
              action,
              role: staffRole.id,
            },
          }),
        ),
      );
    } else if (
      staffRole.name !== 'Staff' ||
      staffRole.type !== STAFF_ROLE_TYPE
    ) {
      staffRole = await roleQuery.update({
        where: { id: staffRole.id },
        data: {
          name: 'Staff',
          type: STAFF_ROLE_TYPE,
        },
      });
    }
  } catch (error) {
    strapi.log.warn(
      `Unable to configure Staff role permissions: ${error.message}`,
    );
  }
};

const configureStaffBaselinePermissions = async (strapi) => {
  try {
    // Existing Staff roles predate the /users/me whitelist entry; additively
    // ensure the scope every logged-in role needs for module gating.
    await ensureRolePermissions(strapi, { type: STAFF_ROLE_TYPE }, [
      'plugin::users-permissions.user.me',
    ]);
  } catch (error) {
    strapi.log.warn(
      `Unable to configure Staff baseline permissions: ${error.message}`,
    );
  }
};

const seedDefaultRoleModules = async (strapi) => {
  try {
    const roleQuery = strapi.db.query('plugin::users-permissions.role');
    const roles = await roleQuery.findMany();

    // One-time defaults: only roles that have never had modules set.
    // Never overwrite a non-null value.
    await Promise.all(
      roles
        .filter((role) => role.modules === null || role.modules === undefined)
        .map((role) =>
          roleQuery.update({
            where: { id: role.id },
            data: {
              modules:
                role.type === 'admin'
                  ? MODULE_KEYS
                  : role.type === STAFF_ROLE_TYPE
                    ? ['memberships']
                    : [],
            },
          }),
        ),
    );
  } catch (error) {
    strapi.log.warn(`Unable to seed default role modules: ${error.message}`);
  }
};

export default {
  /**
   * An asynchronous register function that runs before
   * your application is initialized.
   *
   * This gives you an opportunity to extend code.
   */
  register({ strapi }) {
    // Admin "test as role": after JWT auth, optionally rebuild ability from
    // X-Impersonate-Role. See src/utils/role-impersonation.ts.
    const {
      wrapAuthWithRoleImpersonation,
    } = require('./utils/role-impersonation');
    wrapAuthWithRoleImpersonation(strapi);

    // Strapi 4 coerced write-payload primitive types; Strapi 5 validates
    // strictly. Restore v4-compatible coercion (and strip system fields)
    // for every api:: create/update so legacy clients and intake forms
    // keep working. See src/utils/coerce-to-schema.ts.
    const { coerceToSchema } = require('./utils/coerce-to-schema');

    strapi.documents.use((context, next) => {
      if (
        (context.action === 'create' || context.action === 'update') &&
        typeof context.uid === 'string' &&
        context.uid.startsWith('api::') &&
        context.params?.data
      ) {
        coerceToSchema(context.uid, context.params.data);
      }
      return next();
    });

    // When project_costs is present on a grant application write, snapshot
    // type name/classification and recompute combined_cost_of_projects as
    // the rounded sum. Runs after coerce so amounts are already integers.
    const { enrichProjectCosts } = require('./utils/enrich-project-costs');
    const GRANT_APPLICATION_UID =
      'api::grant-application-final.grant-application-final';

    strapi.documents.use(async (context, next) => {
      if (
        (context.action === 'create' || context.action === 'update') &&
        context.uid === GRANT_APPLICATION_UID &&
        context.params?.data &&
        Array.isArray(context.params.data.project_costs)
      ) {
        await enrichProjectCosts(context.params.data);
      }
      return next();
    });
  },

  /**
   * An asynchronous bootstrap function that runs before
   * your application gets started.
   *
   * This gives you an opportunity to set up your data model,
   * run jobs, or perform some special logic.
   */
  async bootstrap({ strapi }) {
    await configureStaffRole(strapi);
    await configureStaffBaselinePermissions(strapi);
    await configureTermPermissions(strapi);
    await configureUserPreferencesPermissions(strapi);
    await configureAdminRbacPermissions(strapi);
    await configureAdminImpersonationPermissions(strapi);
    await configureContestantLifecyclePermissions(strapi);
    await configureNaylorExportPermissions(strapi);
    await configureGrantPdfPermissions(strapi);
    await configureScholarshipAwardPermissions(strapi);
    await configureAwardTypeApiTokenFind(strapi);
    await configureConferenceResolvePermissions(strapi);
    await configureConferenceForkPermissions(strapi);
    await seedAwardTypeCatalog(strapi);
    await seedOrwefFormEmails(strapi);
    await seedDefaultRoleModules(strapi);
    // Backfill / repair the stored membership expiration (the one "active"
    // definition) for rows written before the field existed or by any path
    // that skipped the lifecycles. Idempotent; only differing rows are written.
    try {
      const { syncMembershipExpirations } = require('./utils/membership-expiration');
      const fixed = await syncMembershipExpirations(strapi);
      strapi.log.info(`[membership] expiration sync: ${JSON.stringify(fixed)}`);
    } catch (error) {
      strapi.log.error(`[membership] expiration sync failed: ${error}`);
    }
  },
};
