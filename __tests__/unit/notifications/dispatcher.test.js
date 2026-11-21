const { createNotificationCore } = require('../../../src/notifications/notification.core');
const types = require('../../../src/notifications/notification.types');

const U1 = '11111111-1111-4111-8111-111111111111';

// In-memory repository implementing what the core uses
const createFakeRepo = () => {
  const state = { notifications: [], deliveries: [], prefs: {}, users: [{ id: U1, email: 'a@b.c', phone: '+1555' }] };
  let seq = 0;
  const withNotification = (d) => d && { ...d, notification: state.notifications.find((n) => n.id === d.notificationId) };
  return {
    state,
    findUsers: async (ids) => state.users.filter((u) => ids.includes(u.id)),
    deviceTokens: async () => ({}),
    preferencesFor: async (ids) => Object.fromEntries(ids.map((id) => [id, state.prefs[id] || []])),
    createBatch: async (n, d) => {
      state.notifications.push(...n);
      const rows = d.map((x) => ({ id: `d${++seq}`, attempts: 0, ...x }));
      state.deliveries.push(...rows);
      return { notifications: n, deliveries: rows };
    },
    createDeliveries: async (rows) => rows.map((x) => { const r = { id: `d${++seq}`, attempts: 0, ...x }; state.deliveries.push(r); return r; }),
    findDelivery: async (id) => withNotification(state.deliveries.find((d) => d.id === id)),
    claimDelivery: async (id, now, lease) => {
      const d = state.deliveries.find((x) => x.id === id);
      if (!d || d.status !== 'pending' || (d.nextAttemptAt && new Date(d.nextAttemptAt) > now)) return false;
      d.nextAttemptAt = new Date(now.getTime() + lease);
      return true;
    },
    updateDelivery: async (id, v) => Object.assign(state.deliveries.find((d) => d.id === id), v),
    deliveryChannels: async (nid) => state.deliveries.filter((d) => d.notificationId === nid).map((d) => d.channel),
    dueDeliveries: async (now) => state.deliveries.filter((d) => d.status === 'pending' && d.nextAttemptAt && new Date(d.nextAttemptAt) <= now)
  };
};

const createFakeRegistry = (providers) => ({
  getProvider: (n) => providers[n] || null,
  isChannelEnabled: (n) => !!providers[n] && providers[n].enabled !== false,
  listChannels: () => Object.keys(providers)
});

const config = { maxAttempts: 3, retryBaseMs: 1000, retryMaxMs: 60000, fallbacks: { push: 'sms' }, queueEnabled: true, workerEnabled: false };
const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() };

describe('notification dispatcher', () => {
  let repo; let now; let providers; let core;
  const build = (extra = {}) => {
    core = createNotificationCore({ repository: repo, config, registry: createFakeRegistry(providers), types, logger, clock: () => now, ...extra });
  };

  beforeAll(() => {
    types.registerType('t-basic', { title: 'Hi {{n}}', body: 'Body {{n}}', channels: ['in_app', 'email', 'push'] });
    types.registerType('t-fb', { title: 'x', body: 'y', channels: ['push'], fallbacks: { push: 'email' } });
  });

  beforeEach(() => {
    repo = createFakeRepo();
    now = new Date('2026-01-01T12:00:00Z');
    providers = {
      in_app: { send: jest.fn(async () => ({ providerMessageId: 'ia' })) },
      email: { send: jest.fn(async () => ({ providerMessageId: 'em' })) },
      push: { send: jest.fn(async () => ({ providerMessageId: 'pu' })) },
      sms: { send: jest.fn(async () => ({ providerMessageId: 'sm' })) }
    };
    build();
  });

  it('persists one notification and a delivery per channel, dispatching inline without a queue', async () => {
    const res = await core.notify({ userId: U1, type: 't-basic', data: { n: 'A' } });
    expect(res.notifications[0]).toMatchObject({ title: 'Hi A', body: 'Body A', userId: U1 });
    expect(repo.state.deliveries.map((d) => [d.channel, d.status])).toEqual([['in_app', 'sent'], ['email', 'sent'], ['push', 'sent']]);
    expect(providers.email.send).toHaveBeenCalledTimes(1);
  });

  it('records disabled providers and preference-off channels as skipped, never sends them', async () => {
    providers.push.enabled = false;
    repo.state.prefs[U1] = [{ type: '*', channel: 'email', enabled: false }];
    await core.notify({ userId: U1, type: 't-basic', data: {} });
    const byChannel = Object.fromEntries(repo.state.deliveries.map((d) => [d.channel, d]));
    expect(byChannel.email).toMatchObject({ status: 'skipped', lastError: 'preference_off' });
    expect(byChannel.push).toMatchObject({ status: 'skipped', lastError: 'provider_disabled' });
    expect(providers.email.send).not.toHaveBeenCalled();
    expect(providers.push.send).not.toHaveBeenCalled();
  });

  it('skips non-uuid and unknown recipients, rejects unknown types', async () => {
    const res = await core.notify({ userIds: ['admin-group', '22222222-2222-4222-8222-222222222222'], type: 't-basic' });
    expect(res.notifications).toEqual([]);
    expect(res.skippedUsers).toHaveLength(2);
    await expect(core.notify({ userId: U1, type: 'nope' })).rejects.toMatchObject({ statusCode: 400 });
  });

  it('removes dead push tokens reported by the provider, on partial success and on failure', async () => {
    repo.removeTokens = jest.fn(async () => {});
    providers.push.send.mockResolvedValueOnce({ providerMessageId: 'pu', invalidTokens: ['dead-1'] });
    await core.notify({ userId: U1, type: 't-basic', channels: ['push'], data: {} });
    expect(repo.removeTokens).toHaveBeenCalledWith(['dead-1']);

    const err = Object.assign(new Error('not registered'), { permanent: true, invalidTokens: ['dead-2'] });
    providers.push.send.mockRejectedValueOnce(err);
    await core.notify({ userId: U1, type: 't-basic', channels: ['push'], data: {} });
    expect(repo.removeTokens).toHaveBeenCalledWith(['dead-2']);
  });

  it('a failing token cleanup never breaks the delivery', async () => {
    repo.removeTokens = jest.fn(async () => { throw new Error('db down'); });
    providers.push.send.mockResolvedValueOnce({ providerMessageId: 'pu', invalidTokens: ['dead-1'] });
    await core.notify({ userId: U1, type: 't-basic', channels: ['push'], data: {} });
    expect(repo.state.deliveries.find((d) => d.channel === 'push')).toMatchObject({ status: 'sent' });
  });

  it('retries with exponential backoff, then fails permanently after maxAttempts', async () => {
    providers.email.send.mockRejectedValue(new Error('smtp down'));
    await core.notify({ userId: U1, type: 't-basic', channels: ['email'], data: {} });
    const email = () => repo.state.deliveries.find((d) => d.channel === 'email');

    expect(email()).toMatchObject({ status: 'pending', attempts: 1, lastError: 'smtp down' });
    expect(email().nextAttemptAt.getTime()).toBe(now.getTime() + 1000);

    expect(await core.processDue()).toBe(0); // not due yet
    now = new Date(now.getTime() + 1000);
    await core.processDue();
    expect(email()).toMatchObject({ status: 'pending', attempts: 2 });
    expect(email().nextAttemptAt.getTime()).toBe(now.getTime() + 2000);

    now = new Date(now.getTime() + 2000);
    await core.processDue();
    expect(email()).toMatchObject({ status: 'failed', attempts: 3, nextAttemptAt: null });
  });

  it('a permanent error fails at once and schedules the fallback channel (default push -> sms)', async () => {
    providers.push.send.mockRejectedValue(Object.assign(new Error('bad token'), { permanent: true }));
    await core.notify({ userId: U1, type: 't-basic', channels: ['push'], data: {} });
    const byChannel = Object.fromEntries(repo.state.deliveries.map((d) => [d.channel, d]));
    expect(byChannel.push).toMatchObject({ status: 'failed', attempts: 1 });
    expect(byChannel.sms).toMatchObject({ status: 'sent', fallbackFor: 'push' });
  });

  it('a type can override the fallback; a fallback that fails does not cascade', async () => {
    providers.push.send.mockRejectedValue(Object.assign(new Error('x'), { permanent: true }));
    providers.email.send.mockRejectedValue(Object.assign(new Error('y'), { permanent: true }));
    await core.notify({ userId: U1, type: 't-fb', data: {} });
    const channels = repo.state.deliveries.map((d) => [d.channel, d.status, d.fallbackFor || null]);
    expect(channels).toEqual([['in_app', 'sent', null], ['push', 'failed', null], ['email', 'failed', 'push']]);
    expect(providers.sms.send).not.toHaveBeenCalled();
  });

  it('no fallback when the fallback channel is disabled or switched off by the user', async () => {
    providers.push.send.mockRejectedValue(Object.assign(new Error('x'), { permanent: true }));
    repo.state.prefs[U1] = [{ type: '*', channel: 'sms', enabled: false }];
    await core.notify({ userId: U1, type: 't-basic', channels: ['push'], data: {} });
    expect(repo.state.deliveries.find((d) => d.channel === 'sms' && d.status !== 'skipped')).toBeUndefined();
  });

  it('a skipped result (no address) is recorded, not retried', async () => {
    providers.email.send.mockResolvedValue({ skipped: true, reason: 'no_email' });
    await core.notify({ userId: U1, type: 't-basic', channels: ['email'], data: {} });
    expect(repo.state.deliveries.find((d) => d.channel === 'email')).toMatchObject({ status: 'skipped', lastError: 'no_email' });
  });

  it('publishes non-in_app deliveries to the queue, and falls back to inline when the queue is down', async () => {
    const queue = { publish: jest.fn().mockResolvedValue(true), consume: jest.fn() };
    build({ queue });
    await core.notify({ userId: U1, type: 't-basic', channels: ['email'], data: {} });
    expect(queue.publish).toHaveBeenCalledTimes(1);
    expect(providers.email.send).not.toHaveBeenCalled();
    expect(repo.state.deliveries.find((d) => d.channel === 'email').status).toBe('pending');

    queue.publish.mockRejectedValue(new Error('no rabbit'));
    await core.notify({ userId: U1, type: 't-basic', channels: ['email'], data: {} });
    expect(providers.email.send).toHaveBeenCalledTimes(1);
  });

  it('defers push during quiet hours until they end, then the worker sends it', async () => {
    repo.state.prefs[U1] = [{ type: '*', channel: '*', enabled: true, quietStart: '11:00', quietEnd: '13:00', timezone: 'UTC' }];
    await core.notify({ userId: U1, type: 't-basic', channels: ['push'], data: {} });
    const push = () => repo.state.deliveries.find((d) => d.channel === 'push');
    expect(push()).toMatchObject({ status: 'pending' });
    expect(providers.push.send).not.toHaveBeenCalled();
    now = new Date('2026-01-01T13:00:01Z');
    await core.processDue();
    expect(push().status).toBe('sent');
  });

  it('does not process the same delivery twice (claim)', async () => {
    const queue = { publish: jest.fn().mockResolvedValue(true) };
    build({ queue });
    const { deliveries } = await core.notify({ userId: U1, type: 't-basic', channels: ['email'], data: {} });
    const id = deliveries.find((d) => d.channel === 'email').id;
    const [a, b] = await Promise.all([core.processDelivery(id), core.processDelivery(id)]);
    expect([a.status, b.status].sort()).toEqual(['busy', 'sent']);
    expect(providers.email.send).toHaveBeenCalledTimes(1);
  });
});
