const { getModules } = require('../../../core/modules/modules');

// The URLs that were in the central PUBLIC_ROUTES of src/hooks/auth.hook.js before phase 5a (plus the kernel ones that stay in the hook).
const OLD_AUTH_PUBLIC = [
  '/api/v1/auth/login',
  '/api/v1/auth/register',
  '/api/v1/auth/refresh',
  '/api/v1/auth/forgot-password',
  '/api/v1/auth/reset-password'
];

describe('auth module manifest', () => {
  it('publicRoutes equals the old public auth list (logout is not public)', () => {
    const auth = getModules().find((m) => m.name === 'auth');
    expect([...auth.publicRoutes].sort()).toEqual([...OLD_AUTH_PUBLIC].sort());
    expect(auth.publicRoutes).not.toContain('/api/v1/auth/logout');
  });

  it('no other module declares a public route', () => {
    const others = getModules().filter((m) => m.name !== 'auth').flatMap((m) => m.publicRoutes);
    expect(others).toEqual([]);
  });

  it('auth loads after users', () => {
    const names = getModules().map((m) => m.name);
    expect(names.indexOf('users')).toBeGreaterThan(-1);
    expect(names.indexOf('users')).toBeLessThan(names.indexOf('auth'));
  });
});
