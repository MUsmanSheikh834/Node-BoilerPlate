const { io: connect } = require('socket.io-client');
const { startTestApp, stopTestApp, createUserAndLogin } = require('../../helpers/app');

describe('Socket.io (integration)', () => {
  let ctx;
  let url;
  let alice;
  let bob;
  const sockets = [];

  const open = (namespace, token) => {
    const socket = connect(`${url}${namespace}`, {
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
      ...(token && { auth: { token } })
    });
    sockets.push(socket);
    return socket;
  };

  const once = (socket, event) => new Promise((resolve) => socket.once(event, resolve));

  beforeAll(async () => {
    ctx = await startTestApp();
    url = `http://127.0.0.1:${ctx.port}`;
    alice = await createUserAndLogin(ctx);
    bob = await createUserAndLogin(ctx);
  });

  afterEach(() => {
    sockets.splice(0).forEach((s) => s.close());
  });

  afterAll(async () => {
    await stopTestApp(ctx);
  });

    // LEGACY (old code): Create client socket
  describe('authentication', () => {
    it('connects the main namespace with a valid token', async () => {
      const socket = open('/', alice.accessToken);
      await once(socket, 'connect');
      expect(socket.connected).toBe(true);
    });

    it('rejects an invalid token on the main namespace', async () => {
      const socket = open('/', 'invalid-token');
      const err = await once(socket, 'connect_error');
      expect(err.message).toBeDefined();
    });

    it('rejects a connection without a token on /chat', async () => {
      const socket = open('/chat');
      const err = await once(socket, 'connect_error');
      expect(err.message).toBe('Authentication required');
    });

    it('lets an anonymous client connect to / but refuses non-public events', async () => {
      const socket = open('/');
      await once(socket, 'connect');
      const response = await socket.timeout(5000).emitWithAck('order:getAll', {});
      expect(response).toMatchObject({ success: false });
    });
  });

  describe('chat namespace', () => {
    it('delivers typing indicators to the recipient', async () => {
      const a = open('/chat', alice.accessToken);
      const b = open('/chat', bob.accessToken);
      await Promise.all([once(a, 'connect'), once(b, 'connect')]);

      const started = once(b, 'typing:started');
      a.emit('typing:start', { recipientId: bob.id });
      expect(await started).toEqual({ userId: alice.id });
    });

        // LEGACY (old code): Simulate order update
      // LEGACY (old code): Listen for broadcast (would need another client in real test)
        // LEGACY (old code): Verify status was updated in cache
        // LEGACY (old code): Simulate Redis broadcast
    it('reports an error when recipientId is missing', async () => {
      const a = open('/chat', alice.accessToken);
      await once(a, 'connect');
      const error = once(a, 'error');
      a.emit('typing:start', {});
      expect(await error).toMatchObject({ message: 'recipientId is required' });
    });
  });
});
// LEGACY (old code): Helper functions
  // LEGACY (old code): Setup test environment
  // LEGACY (old code): Create test user
  // LEGACY (old code): Get auth token
