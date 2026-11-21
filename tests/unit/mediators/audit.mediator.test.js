const { createAuditMediator } = require('../../../src/mediators/audit.mediator');
const { ForbiddenError, NotFoundError } = require('../../../src/utils/errors');

describe('AuditMediator authorization', () => {
  const admin = { id: 'a1', role: 'admin' };
  const user = { id: 'u1', role: 'user' };
  let auditService;
  let mediator;

  beforeEach(() => {
    auditService = {
      list: jest.fn().mockResolvedValue({ rows: [], limit: 50, hasMore: false, nextCursor: null }),
      get: jest.fn().mockResolvedValue(null),
      history: jest.fn().mockResolvedValue({ rows: [], limit: 50, hasMore: false, nextCursor: null }),
      exportCsv: jest.fn().mockResolvedValue(''),
      verify: jest.fn().mockResolvedValue({ valid: true })
    };
    const validator = { validate: jest.fn(async (data) => data) };
    mediator = createAuditMediator({ auditService, validator });
  });

  const calls = (actor) => ({
    listEvents: () => mediator.listEvents(actor, { query: {} }),
    getEvent: () => mediator.getEvent(actor, { params: { id: 'x' } }),
    getResourceHistory: () => mediator.getResourceHistory(actor, { params: { resourceType: 'order', resourceId: '1' } }),
    exportEvents: () => mediator.exportEvents(actor, { query: {} }),
    verifyChain: () => mediator.verifyChain(actor, { query: {} })
  });

  it.each(Object.keys(calls(null)))('%s rejects non-admins and anonymous callers', async (name) => {
    await expect(calls(user)[name]()).rejects.toBeInstanceOf(ForbiddenError);
    await expect(calls(null)[name]()).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('lets admins list with the envelope and pagination', async () => {
    const res = await mediator.listEvents(admin, { query: { action: 'order.cancel' } });
    expect(res).toEqual({ success: true, data: [], pagination: { limit: 50, hasMore: false, nextCursor: null } });
    expect(auditService.list).toHaveBeenCalledWith({ action: 'order.cancel' });
  });

  it('throws NotFound for a missing event', async () => {
    await expect(mediator.getEvent(admin, { params: { id: 'x' } })).rejects.toBeInstanceOf(NotFoundError);
  });

  it('scopes a tenant-bound admin to its tenant', async () => {
    await mediator.listEvents({ ...admin, tenantId: 't1' }, { query: { tenantId: 't2' } });
    expect(auditService.list).toHaveBeenCalledWith({ tenantId: 't1' });
  });
});
