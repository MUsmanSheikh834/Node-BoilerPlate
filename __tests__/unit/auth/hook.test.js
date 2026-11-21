const { authHook, addPublicRoutes } = require('../../../modules/auth');
const usersRoutes = require('../../../modules/users/routes');
const authRoutes = require('../../../modules/auth/routes');
const { getModules } = require('../../../core/modules/modules');

// Collect the routes a module registers (Fastify's inject needs infra-free ESM deps that jest cannot load here).
const collect = async (plugin, prefix) => {
  const found = [];
  const fake = {};
  for (const m of ['get', 'post', 'put', 'patch', 'delete']) fake[m] = (url, ...rest) => found.push({ method: m.toUpperCase(), url: `${prefix}${url === '/' ? '' : url}`, opts: rest.length > 1 ? rest[0] : {} });
  await plugin(fake, {});
  return found;
};

const makeReply = () => {
  const reply = { statusCode: null, body: null };
  reply.code = (c) => { reply.statusCode = c; return reply; };
  reply.send = (b) => { reply.body = b; return reply; };
  return reply;
};

const run = async ({ url, headers = {} }) => {
  const reply = makeReply();
  await authHook({ routeOptions: { url }, headers, server: {} }, reply);
  return reply;
};

describe('auth hook with the users and auth routes', () => {
  let userRoutes;
  let authRouteList;
  beforeAll(async () => {
    addPublicRoutes(getModules().flatMap((m) => m.publicRoutes));
    userRoutes = await collect(usersRoutes, '/api/v1/users');
    authRouteList = await collect(authRoutes, '/api/v1/auth');
  });

  it('every users route requires a token: no token returns 401', async () => {
    expect(userRoutes.length).toBeGreaterThan(5);
    for (const r of userRoutes) {
      const reply = await run({ url: r.url });
      expect([r.method, r.url, reply.statusCode]).toEqual([r.method, r.url, 401]);
    }
  });

  it('GET /api/v1/users/profile without a token returns 401', async () => {
    expect(userRoutes.some((r) => r.method === 'GET' && r.url === '/api/v1/users/profile')).toBe(true);
    expect((await run({ url: '/api/v1/users/profile' })).statusCode).toBe(401);
  });

  it('a malformed Authorization header returns 401', async () => {
    expect((await run({ url: '/api/v1/users/profile', headers: { authorization: 'Token abc' } })).statusCode).toBe(401);
  });

  it('logout is protected, the five manifest routes are public', async () => {
    expect((await run({ url: '/api/v1/auth/logout' })).statusCode).toBe(401);
    for (const url of ['/api/v1/auth/login', '/api/v1/auth/register', '/api/v1/auth/refresh', '/api/v1/auth/forgot-password', '/api/v1/auth/reset-password']) {
      expect(authRouteList.some((r) => r.url === url)).toBe(true);
      expect((await run({ url })).statusCode).toBeNull(); // hook returned without replying
    }
  });
});
