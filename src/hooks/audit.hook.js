// Automatic audit trail: an onResponse hook that records every mutating request (POST/PUT/PATCH/DELETE) and every
// denied one (401/403). Routes can opt out / customise with `config: { audit: false | { action, resourceType } }`.
// Failures here are swallowed: auditing must never affect the business request.
const { logger } = require('../utils/logger');
const { getAuditConfig } = require('../config/audit.config');

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

const isExcludedPath = (routeUrl, excludePaths) =>
  excludePaths.some((p) => routeUrl === p || routeUrl.startsWith(`${p}/`));

/**
 * Pure decision. @returns {{ audit: boolean, reason: string }}
 * @param {{ method: string, statusCode: number, routeUrl?: string, routeConfig?: any }} input
 */
const decide = ({ method, statusCode, routeUrl, routeConfig }, config = getAuditConfig()) => {
  const optIn = routeConfig && typeof routeConfig.audit === 'object' && routeConfig.audit !== null;
  if (routeConfig && routeConfig.audit === false) return { audit: false, reason: 'route opted out' };
  if (routeUrl && isExcludedPath(routeUrl, config.excludePaths)) return { audit: false, reason: 'excluded path' };
  if (statusCode === 401 || statusCode === 403) return { audit: true, reason: 'denied' };
  if (!routeUrl) return { audit: false, reason: 'unmatched route' };
  if (optIn) return { audit: true, reason: 'route opted in' };
  if (MUTATING.has(String(method).toUpperCase())) return { audit: true, reason: 'mutating request' };
  return { audit: false, reason: 'read-only request' };
};

// '/api/v1/orders/:orderId/cancel' -> 'orders' (first static segment after the api/version prefix)
const resourceTypeFromRoute = (routeUrl = '') =>
  routeUrl.split('/').filter(Boolean).filter((s) => s !== 'api' && !/^v\d+$/.test(s) && !s.startsWith(':'))[0] || null;

const resourceIdFromParams = (params) => {
  if (!params || typeof params !== 'object') return null;
  const key = Object.keys(params).find((k) => /id$/i.test(k)) || Object.keys(params)[0];
  return key ? String(params[key]) : null;
};

const outcomeFor = (statusCode) => {
  if (statusCode === 401 || statusCode === 403) return 'denied';
  return statusCode < 400 ? 'success' : 'failure';
};

/** Builds the event passed to auditService.record(). */
const buildHttpEvent = (request, reply) => {
  const routeUrl = request.routeOptions?.url;
  const override = request.routeOptions?.config?.audit;
  const o = override && typeof override === 'object' ? override : {};
  const user = request.user || null;
  const metadata = {};
  if (request.body !== undefined && request.body !== null && typeof request.body === 'object') metadata.body = request.body;
  if (request.query && Object.keys(request.query).length) metadata.query = request.query;
  return {
    actor: user ? { id: user.id, role: user.role, tenantId: user.tenantId, type: 'user' } : { id: null, role: 'anonymous', type: 'user' },
    action: o.action || `http.${request.method}`,
    resourceType: o.resourceType || resourceTypeFromRoute(routeUrl),
    resourceId: resourceIdFromParams(request.params),
    outcome: outcomeFor(reply.statusCode),
    statusCode: reply.statusCode,
    requestId: request.id,
    ip: request.ip,
    userAgent: request.headers?.['user-agent'],
    method: request.method,
    route: routeUrl || null,
    metadata
  };
};

/** Registers the hook plus the audit worker lifecycle (queue consumer, partitions, flush on close). */
const registerAuditHook = (app) => {
  if (!getAuditConfig().enabled) return;
  const service = () => app.container.resolve('auditService');

  app.addHook('onResponse', async (request, reply) => {
    try {
      const decision = decide({
        method: request.method,
        statusCode: reply.statusCode,
        routeUrl: request.routeOptions?.url,
        routeConfig: request.routeOptions?.config
      });
      if (decision.audit) service().record(buildHttpEvent(request, reply));
    } catch (err) {
      logger.warn({ err }, '[audit] hook failed');
    }
  });
  app.addHook('onReady', async () => {
    try { await service().start(); } catch (err) { logger.error({ err }, '[audit] worker failed to start'); }
  });
  app.addHook('onClose', async () => {
    try { await service().stop(); } catch (err) { logger.error({ err }, '[audit] worker failed to stop'); }
  });
};

module.exports = { registerAuditHook, decide, buildHttpEvent, resourceTypeFromRoute, resourceIdFromParams, outcomeFor };
