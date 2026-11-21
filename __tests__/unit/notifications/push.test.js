const mockSend = jest.fn();
jest.mock('firebase-admin', () => ({
  apps: [],
  credential: { cert: jest.fn((c) => c) },
  initializeApp: jest.fn(() => ({ name: 'notifications', messaging: () => ({ sendEachForMulticast: mockSend }) }))
}));

const types = require('../../../modules/notifications/lib/type-registry');
const push = require('../../../modules/notifications/providers/push');
const { getFirebaseCredentials } = require('../../../modules/notifications/config');

const SA = { project_id: 'p1', client_email: 'svc@p1.iam.gserviceaccount.com', private_key: '-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----\n' };
const notification = { id: 'n1', type: 'push-visible', title: 'Hello', body: 'World', data: { orderId: 7 }, priority: 'high' };
const ok = (n) => ({ successCount: n, responses: Array.from({ length: n }, () => ({ success: true })) });

describe('push provider', () => {
  const env = { ...process.env };
  beforeAll(() => {
    types.registerType('push-visible', { title: 'x', body: 'y', channels: ['push'] });
    types.registerType('push-silent', { title: 'x', body: 'y', channels: ['push'], push: { dataOnly: true } });
    types.registerType('push-overrides', { title: 'x', body: 'y', channels: ['push'], push: { android: { ttl: 1000 }, apns: { headers: { 'apns-priority': '10' } } } });
  });
  beforeEach(() => {
    mockSend.mockReset();
    process.env = { ...env, FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify(SA) };
    delete process.env.FCM_ANDROID_CHANNEL_ID;
  });
  afterAll(() => { process.env = env; });

  describe('message format', () => {
    it('mobile tokens get a visible notification plus string data', () => {
      const [m] = push.buildMessages(notification, [{ token: 'a', platform: 'android' }]);
      expect(m).toMatchObject({ tokens: ['a'], notification: { title: 'Hello', body: 'World' }, android: { priority: 'high' } });
      expect(m.data).toEqual({ orderId: '7', type: 'push-visible', notificationId: 'n1' });
    });

    it('web tokens get a data-only push with title/body in data, split from mobile', () => {
      const msgs = push.buildMessages(notification, [{ token: 'a', platform: 'ios' }, { token: 'w', platform: 'web' }]);
      expect(msgs).toHaveLength(2);
      const web = msgs.find((m) => m.tokens[0] === 'w');
      expect(web.notification).toBeUndefined();
      expect(web.data).toMatchObject({ title: 'Hello', body: 'World', type: 'push-visible' });
      expect(web.webpush.headers.Urgency).toBe('high');
    });

    it('types can opt into silent data-only pushes for every platform', () => {
      const [m] = push.buildMessages({ ...notification, type: 'push-silent' }, [{ token: 'a', platform: 'android' }]);
      expect(m.notification).toBeUndefined();
      expect(m.data).toMatchObject({ title: 'Hello', body: 'World' });
    });

    it('types can pass android/apns overrides, and FCM_ANDROID_CHANNEL_ID sets the channel', () => {
      process.env.FCM_ANDROID_CHANNEL_ID = 'orders';
      const [m] = push.buildMessages({ ...notification, type: 'push-overrides' }, [{ token: 'a', platform: null }]);
      expect(m.android).toMatchObject({ priority: 'high', ttl: 1000, notification: { channelId: 'orders' } });
      expect(m.apns).toEqual({ headers: { 'apns-priority': '10' } });
    });
  });

  describe('send', () => {
    it('sends one multicast per platform group and counts successes', async () => {
      mockSend.mockResolvedValueOnce(ok(1)).mockResolvedValueOnce(ok(1));
      const res = await push.send(notification, { devices: [{ token: 'a', platform: 'android' }, { token: 'w', platform: 'web' }] });
      expect(mockSend).toHaveBeenCalledTimes(2);
      expect(res).toMatchObject({ providerMessageId: 'fcm-2-of-2', invalidTokens: [] });
    });

    it('still works for callers that only pass deviceTokens', async () => {
      mockSend.mockResolvedValueOnce(ok(1));
      await push.send(notification, { deviceTokens: ['a'] });
      expect(mockSend.mock.calls[0][0]).toMatchObject({ tokens: ['a'], notification: { title: 'Hello' } });
    });

    it('reports dead tokens and fails permanently when every token is dead', async () => {
      mockSend.mockResolvedValueOnce({ successCount: 0, responses: [{ success: false, error: { code: 'messaging/registration-token-not-registered', message: 'gone' } }] });
      await expect(push.send(notification, { devices: [{ token: 'dead', platform: 'android' }] }))
        .rejects.toMatchObject({ permanent: true, invalidTokens: ['dead'] });
    });

    it('skips when the user has no device', async () => {
      expect(await push.send(notification, { devices: [], deviceTokens: [] })).toEqual({ skipped: true, reason: 'no_device' });
    });
  });

  describe('credentials', () => {
    const expected = { projectId: 'p1', clientEmail: SA.client_email, privateKey: SA.private_key };
    it('reads FIREBASE_SERVICE_ACCOUNT_JSON as JSON or base64', () => {
      expect(getFirebaseCredentials({ FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify(SA) })).toEqual(expected);
      expect(getFirebaseCredentials({ FIREBASE_SERVICE_ACCOUNT_JSON: Buffer.from(JSON.stringify(SA)).toString('base64') })).toEqual(expected);
    });
    it('reads FIREBASE_CREDENTIALS_PATH', () => {
      const fs = require('fs'); const os = require('os'); const path = require('path');
      const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'fcm-')), 'sa.json');
      fs.writeFileSync(file, JSON.stringify(SA));
      expect(getFirebaseCredentials({ FIREBASE_CREDENTIALS_PATH: file })).toEqual(expected);
    });
    it('reads the three separate variables with \\n escapes', () => {
      expect(getFirebaseCredentials({ FIREBASE_PROJECT_ID: 'p1', FIREBASE_CLIENT_EMAIL: SA.client_email, FIREBASE_PRIVATE_KEY: SA.private_key.replace(/\n/g, '\\n') })).toEqual(expected);
    });
    it('disables push (null) on missing or malformed config instead of throwing', () => {
      expect(getFirebaseCredentials({})).toBeNull();
      expect(getFirebaseCredentials({ FIREBASE_SERVICE_ACCOUNT_JSON: '{bad json' })).toBeNull();
      expect(getFirebaseCredentials({ FIREBASE_CREDENTIALS_PATH: '/nonexistent/sa.json' })).toBeNull();
    });
  });
});
