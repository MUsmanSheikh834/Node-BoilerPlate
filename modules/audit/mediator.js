// @ts-check
/** @typedef {import('../../types/contracts').Actor} Actor */
/** @typedef {import('../../types/contracts').MediatorInput} MediatorInput */
const { ForbiddenError, NotFoundError } = require('../../core/errors/errors');

/** @param {{ auditService: any, validator: any }} deps */
const createAuditMediator = ({ auditService, validator }) => {
  // Audit data is admin-only. An admin bound to a tenant (actor.tenantId) only ever sees that tenant.
  /** @param {any} actor */
  const requireAdmin = (actor) => {
    if (actor?.role !== 'admin') throw new ForbiddenError('Audit log is restricted to administrators');
    return actor.tenantId ? { tenantId: actor.tenantId } : {};
  };

  return {
    /** @param {Actor} actor @param {MediatorInput} [input] */
    async listEvents(actor, { query = {} } = {}) {
      const scope = requireAdmin(actor);
      const q = await validator.validate(query, 'auditEventQuery');
      const { rows, limit, hasMore, nextCursor } = await auditService.list({ ...q, ...scope });
      return { success: true, data: rows, pagination: { limit, hasMore, nextCursor } };
    },

    /** @param {Actor} actor @param {MediatorInput} [input] */
    async getEvent(actor, { params = {} } = {}) {
      const scope = requireAdmin(actor);
      const event = await auditService.get(params.id, scope);
      if (!event) throw new NotFoundError('Audit event not found');
      return { success: true, data: event };
    },

    /** Timeline of one resource, newest first. @param {Actor} actor @param {MediatorInput} [input] */
    async getResourceHistory(actor, { params = {}, query = {} } = {}) {
      const scope = requireAdmin(actor);
      const q = await validator.validate(query, 'auditEventQuery');
      const { rows, limit, hasMore, nextCursor } = await auditService.history(params.resourceType, params.resourceId, { ...q, ...scope });
      return { success: true, data: rows, pagination: { limit, hasMore, nextCursor } };
    },

    /** @param {Actor} actor @param {MediatorInput} [input] */
    async exportEvents(actor, { query = {} } = {}) {
      const scope = requireAdmin(actor);
      const q = await validator.validate(query, 'auditEventExportQuery');
      return { success: true, data: await auditService.exportCsv({ ...q, ...scope }) };
    },

    /** Verifies the tamper-evidence hash chain. @param {Actor} actor @param {MediatorInput} [input] */
    async verifyChain(actor, { query = {} } = {}) {
      const scope = requireAdmin(actor);
      const q = await validator.validate(query, 'auditVerifyQuery');
      return { success: true, data: await auditService.verify({ ...q, ...scope }) };
    }
  };
};

module.exports = { createAuditMediator };
