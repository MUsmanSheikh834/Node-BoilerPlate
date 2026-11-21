/**
 * PUBLIC facade of the audit module: the only file other modules and app/ may require
 * (boundary rule: modules/<other>/index.js, never modules/audit/service.js, lib/*.js etc.).
 * Explicit named exports only (no spreading), so what is public is readable in one place.
 * Everything else (service, repository, mediator, models, lib/) is module-private. To record a domain event,
 * take `auditService` as a DI dependency instead of requiring it (see README.md).
 */
const { registerAuditHook } = require('./hook');

module.exports = { registerAuditHook };
