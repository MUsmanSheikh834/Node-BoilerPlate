const auditController = require('../controllers/audit.controller');

// Admin-only (the mediator enforces it). Reading the audit log is itself not audited (GET).
const auditRoutes = async (fastify) => {
  const base = { tags: ['audit'], security: [{ bearerAuth: [] }] };

  fastify.get('/', {
    schema: { ...base, description: 'Search audit events (newest first, cursor pagination)', response: { 200: { $ref: 'auditEventListResponse#' } } }
  }, auditController.listEvents);

  fastify.get('/export', {
    schema: { ...base, description: 'Export audit events as CSV (same filters as the search, capped by AUDIT_EXPORT_MAX_ROWS)' }
  }, auditController.exportEvents);

  fastify.get('/verify', {
    schema: { ...base, description: 'Verify the tamper-evidence hash chain of a tenant', response: { 200: { $ref: 'auditVerifyResponse#' } } }
  }, auditController.verifyChain);

  fastify.get('/resources/:resourceType/:resourceId', {
    schema: {
      ...base,
      description: 'Timeline of one resource',
      params: { type: 'object', properties: { resourceType: { type: 'string' }, resourceId: { type: 'string' } } },
      response: { 200: { $ref: 'auditEventListResponse#' } }
    }
  }, auditController.getResourceHistory);

  fastify.get('/:id', {
    schema: {
      ...base,
      description: 'Get one audit event',
      params: { type: 'object', properties: { id: { type: 'string', format: 'uuid' } } },
      response: { 200: { $ref: 'auditEventResponse#' } }
    }
  }, auditController.getEvent);
};

module.exports = auditRoutes;

module.exports.meta = { tag: 'audit', description: 'Audit log (admin only)' };
