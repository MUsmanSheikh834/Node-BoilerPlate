/**
 * PUBLIC facade of the auth module: the only file other modules and app/ may require
 * (boundary rule: modules/<other>/index.js, never modules/auth/hook.js etc.).
 * Explicit named exports only (no spreading).
 * - authHook: global onRequest hook (JWT verify + active-user lookup); app/app.js registers it.
 * - addPublicRoutes: merges the modules' manifest `publicRoutes` into the hook's public list (app/app.js).
 * - requireRole / optionalAuth: route-level guards for other modules' routes.
 */
const { authHook, requireRole, optionalAuth, addPublicRoutes } = require('./hook');

module.exports = { authHook, requireRole, optionalAuth, addPublicRoutes };
