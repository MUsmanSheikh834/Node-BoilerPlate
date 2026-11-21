const { createAuditService } = require('../../../modules/audit/service');
const failedStore = require('../../../modules/audit/lib/failed-store');
const fs = require('fs');
const os = require('os');
const path = require('path');

describe('auditService', () => {
  let repo;
  let queue;
  let file;

  const make = () => createAuditService({ auditRepository: repo, models: { AuditEvent: {} }, queue });

  beforeEach(() => {
    repo = { insertBatch: jest.fn().mockResolvedValue({ inserted: 1, skipped: 0 }) };
    queue = { getRabbitChannel: jest.fn(), publishToRabbit: jest.fn(), consumeFromRabbit: jest.fn() };
    file = path.join(os.tmpdir(), `audit-failed-${process.pid}-${Date.now()}.jsonl`);
    process.env.AUDIT_FAILED_FILE = file;
  });
  afterEach(() => { delete process.env.AUDIT_FAILED_FILE; try { fs.unlinkSync(file); } catch (_) { /* none */ } });

  it('computes changes, redacts secrets and never keeps them in before/after/metadata', () => {
    const e = make().buildEvent({
      actor: { id: 'u1', role: 'admin' }, action: 'user.update', resourceType: 'user', resourceId: '7',
      before: { role: 'user', password: 'old' }, after: { role: 'admin', password: 'new' }, metadata: { token: 't' }
    });
    expect(e.changes).toEqual({ role: { from: 'user', to: 'admin' }, password: '[REDACTED]' });
    expect(JSON.stringify(e)).not.toMatch(/"old"|"new"|"t"/);
    expect(e).toMatchObject({ actorType: 'user', outcome: 'success' });
  });

  it('record() never throws, ignores events without an action', () => {
    const s = make();
    expect(s.record({})).toBeNull();
    expect(s.record(undefined)).toBeNull();
    expect(() => s.record({ action: 'x', before: { a: BigInt(1) } })).not.toThrow();
  });

  it('writes inline when the queue is unavailable', async () => {
    const s = make();
    s.record({ action: 'order.cancel', actor: { id: 'u1' } });
    await s.flush();
    expect(repo.insertBatch).toHaveBeenCalledTimes(1);
    expect(repo.insertBatch.mock.calls[0][0][0]).toMatchObject({ action: 'order.cancel' });
  });

  it('publishes a batch to the queue when it is available', async () => {
    const channel = { assertQueue: jest.fn().mockResolvedValue({}) };
    queue.getRabbitChannel.mockReturnValue(channel);
    const s = make();
    s.record({ action: 'a' });
    s.record({ action: 'b' });
    await s.flush();
    expect(queue.publishToRabbit).toHaveBeenCalledWith('', 'audit.events', { events: [expect.objectContaining({ action: 'a' }), expect.objectContaining({ action: 'b' })] });
    expect(repo.insertBatch).not.toHaveBeenCalled();
  });

  it('captures the batch in the failed-writes file when the insert fails, without throwing', async () => {
    repo.insertBatch.mockRejectedValue(new Error('db down'));
    const s = make();
    s.record({ action: 'order.cancel' });
    await expect(s.flush()).resolves.toBeUndefined();
    const entries = failedStore.readAll(file);
    expect(entries).toHaveLength(1);
    expect(entries[0].error).toBe('db down');
    expect(entries[0].events[0].action).toBe('order.cancel');
  });
});
