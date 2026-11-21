// The gRPC methods, Socket.IO events and MQTT topics served by the app, hard-coded from HEAD before the phase 5c
// split (when they all came from src/edge/*/handlers). Any change here is a behaviour change.
const path = require('path');

const GRPC_BEFORE = {
  'app.AuthService': { Login: 'public', Register: 'public' },
  'app.UserService': { CreateUser: 'auth', GetUser: 'auth', UpdateUser: 'auth', DeleteUser: 'auth', ListUsers: 'auth' },
  'app.OrderService': { GetOrder: 'auth', CreateOrder: 'auth', CancelOrder: 'auth', StreamOrders: 'auth', OrderUpdates: 'auth' }
};
const SOCKET_MAIN_BEFORE = ['login', 'order:cancel', 'order:create', 'order:get', 'order:getAll', 'order:track', 'order:update',
  'register', 'subscribe', 'unsubscribe', 'user:delete', 'user:get', 'user:status', 'user:update'];
const SOCKET_NS_BEFORE = {
  '/chat': ['message:send', 'typing:start', 'typing:stop'],
  '/notifications': ['notification:mark-all-read', 'notification:mark-read'],
  '/tracking': ['track:order']
};
const SOCKET_PUBLIC_BEFORE = ['login', 'register'];
const MQTT_BEFORE = ['$SYS/broker/clients/connected qos1', 'alerts/+ qos1', 'devices/+/commands qos1', 'devices/+/status qos1',
  'devices/+/telemetry qos1', 'orders/+/updates qos1', 'system/health qos1'];
const LEGACY_KEYS = {
  grpc: ['CancelOrder', 'CreateOrder', 'CreateUser', 'DeleteUser', 'GetOrder', 'GetUser', 'ListUsers', 'Login', 'OrderUpdates', 'Register', 'StreamOrders', 'UpdateUser'],
  socket: ['handleCancelOrder', 'handleChatMessage', 'handleCreateUser', 'handleDeleteUser', 'handleDisconnect', 'handleGetAllOrders', 'handleGetOrder',
    'handleGetUser', 'handleMarkAllNotificationsRead', 'handleNotificationRead', 'handleOrderCreate', 'handleOrderTracking', 'handleOrderUpdate',
    'handlePublicOrderTracking', 'handleSubscribe', 'handleUnsubscribe', 'handleUpdateUser', 'handleUserLogin', 'handleUserStatus'],
  mqtt: ['createAlert', 'handleAlertMessage', 'handleDeviceMessage', 'handleHealthMessage', 'handleOrderMessage', 'handleSystemMessage',
    'processCriticalAlert', 'processDeviceStatus', 'processInfoAlert', 'processTelemetry', 'processWarningAlert', 'storeAlert']
};

describe('gRPC surface', () => {
  it('serves the same services, methods and auth requirement per method as before the split', async () => {
    process.env.GRPC_CERT_DIR = path.join(__dirname, 'no-such-cert-dir'); // outside production: falls back to insecure
    process.env.GRPC_PORT = '0';
    const grpc = require('@grpc/grpc-js');
    const { serviceRegistry } = require('../../../core/transports/grpc/service-registry');
    jest.spyOn(serviceRegistry, 'exportServiceDiscovery').mockImplementation(() => ({}));
    jest.spyOn(serviceRegistry, 'printServiceInfo').mockImplementation(() => {});
    const seen = {};
    const pending = [];
    const add = jest.spyOn(grpc.Server.prototype, 'addService').mockImplementation(function (def, impl) {
      const name = Object.values(def)[0].path.split('/')[1];
      for (const [method, fn] of Object.entries(impl)) {
        pending.push((async () => {
          let code = null;
          const done = (e) => { if (code === null) code = e && e.code !== undefined ? e.code : 'ok'; };
          // no authorization metadata: a wrapped method answers UNAUTHENTICATED (16) before touching the container
          const call = { metadata: { get: () => [] }, request: {}, on() {}, emit: (ev, e) => done(e), destroy: done, end() {}, write() {} };
          try { await fn(call, done); } catch (_e) { code = 'throw'; }
          (seen[name] ||= {})[method] = code === grpc.status.UNAUTHENTICATED ? 'auth' : 'public';
        })());
      }
    });
    const container = { resolve() { throw new Error('not available in this test'); } };
    const { startGrpcServer } = require('../../../core/transports/grpc/server');
    const server = await startGrpcServer(container, {});
    await Promise.all(pending);
    server.forceShutdown();
    add.mockRestore();
    // server reflection (grpc.reflection.*) is added outside production and is not part of the app surface
    expect(Object.fromEntries(Object.entries(seen).filter(([n]) => n.startsWith('app.')))).toEqual(GRPC_BEFORE);
  });

  it('the legacy aggregator still exports the same combined handler map', () => {
    const handlers = require('../../../src/edge/grpc/handlers')({ resolve() {} }, {});
    expect(Object.keys(handlers).sort()).toEqual(LEGACY_KEYS.grpc);
  });
});

describe('Socket.IO surface', () => {
  it('serves the same events per namespace and only login / register to anonymous sockets', () => {
    jest.resetModules();
    const publicCalls = [];
    jest.doMock('../../../core/transports/socketio/middleware', () => ({
      authMiddleware: () => (s, n) => n(),
      defineSocketPerformanceMiddleware: (c, o = {}) => { publicCalls.push(o.publicEvents || []); return (s, n) => n(); }
    }));
    require('../../../core/config/cache').getRedis = () => ({ duplicate: () => ({ on() {}, subscribe: async () => {} }) });
    const mkNs = () => { const conns = []; return { conns, use() {}, on(e, f) { if (e === 'connection') conns.push(f); }, to() { return { emit() {} }; } }; };
    const nss = {};
    const io = { ...mkNs(), of: (n) => (nss[n] ||= mkNs()), jwt: {} };
    require('../../../core/transports/socketio/server')(io, { resolve() {} });
    const eventsOf = (ns) => {
      const ev = [];
      const socket = { id: 's', rooms: new Set(), on: (e) => ev.push(e), join() {}, emit() {}, leave() {}, broadcast: { emit() {} } };
      ns.conns.forEach((f) => f(socket));
      return ev.sort();
    };
    expect(eventsOf(io).filter((e) => !['disconnect', 'error'].includes(e))).toEqual(SOCKET_MAIN_BEFORE);
    expect(Object.fromEntries(Object.entries(nss).map(([n, ns]) => [n, eventsOf(ns)]))).toEqual(SOCKET_NS_BEFORE);
    expect([...publicCalls[0]].sort()).toEqual(SOCKET_PUBLIC_BEFORE.slice().sort());
    expect(publicCalls.slice(1)).toEqual([[], []]); // /chat and /notifications: authenticated; /tracking has no middleware
    jest.dontMock('../../../core/transports/socketio/middleware');
  });

  it('the legacy aggregator still exports the same combined handler object', () => {
    const { createHandlers } = require('../../../src/edge/socketio/handlers');
    expect(Object.keys(createHandlers({}, { resolve() {} })).sort()).toEqual(LEGACY_KEYS.socket);
  });
});

describe('MQTT surface', () => {
  it('subscribes to the same topics with the same QoS', async () => {
    jest.resetModules();
    const subscribed = [];
    const handlers = {};
    jest.doMock('mqtt', () => ({
      connect: () => ({
        on: (e, f) => { handlers[e] = f; },
        publish() {},
        subscribe: (t, o) => subscribed.push(`${t} qos${o.qos}`),
        connected: false
      })
    }));
    const { startMqttClient } = require('../../../core/transports/mqtt/client');
    await startMqttClient({ register() {}, resolve() { throw new Error('x'); } });
    handlers.connect();
    expect(subscribed.sort()).toEqual(MQTT_BEFORE);
    jest.dontMock('mqtt');
  });

  it('the legacy aggregator still exports the same combined handler object', () => {
    const { createMqttHandlers } = require('../../../src/edge/mqtt/handlers');
    expect(Object.keys(createMqttHandlers({ resolve() {} })).sort()).toEqual(LEGACY_KEYS.mqtt);
  });
});

describe('the legacy handler files keep the shim marker', () => {
  const { isModuleShim } = require('../../../core/modules/shim');
  it.each(['grpc', 'socketio', 'mqtt'])('src/edge/%s/handlers.js starts with "// LEGACY: moved to modules/"', (t) => {
    expect(isModuleShim(path.join(__dirname, '..', '..', '..', 'src', 'edge', t, 'handlers.js'))).toBe(true);
  });
});
