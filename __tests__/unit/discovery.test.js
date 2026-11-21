const fs = require('fs');
const os = require('os');
const path = require('path');
const { Sequelize } = require('sequelize');
const {
  discoverAllRoutes,
  discoverAllSchemas,
  discoverModuleModelDefiners,
  discoverRoutes,
  buildSwaggerTags,
  discoverSchemas,
  defineModels,
  getSyncOrder
} = require('../../src/utils/discovery');

describe('module discovery', () => {
  let tmp;
  beforeEach(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'discovery-')); });
  afterEach(() => { fs.rmSync(tmp, { recursive: true, force: true }); });
  const write = (name, body) => fs.writeFileSync(path.join(tmp, name), body);

  describe('real directories', () => {
    it('finds the built-in routes with default prefix and tag metadata', () => {
      // users and auth moved into modules (phase 5a): src routes + module routes together
      const routes = discoverAllRoutes();
      const byName = Object.fromEntries(routes.map((r) => [r.name, r]));
      expect(Object.keys(byName)).toEqual(expect.arrayContaining(['auth', 'users', 'orders']));
      expect(byName.users.prefix).toBe('/api/v1/users');
      expect(buildSwaggerTags(routes)).toEqual(expect.arrayContaining([{ name: 'auth', description: 'Authentication' }]));
    });

    it('merges top-level schemas only (legacy/ is ignored)', () => {
      const schemas = discoverAllSchemas(); // src/schemas + module schemas (userCreate lives in modules/users since phase 5a)
      expect(schemas).toHaveProperty('userCreate');
      expect(schemas).toHaveProperty('orderCreate');
      expect(Object.values(schemas).every((s) => s.$id)).toBe(true);
    });

    it('defines every model, wires associations and orders parents before children', () => {
      const sequelize = new Sequelize('postgres://u:p@localhost:5432/db', { logging: false });
      const models = defineModels(sequelize, undefined, discoverModuleModelDefiners()); // User is in modules/users (phase 5a)
      expect(Object.keys(models)).toEqual(expect.arrayContaining(['User', 'Order']));
      expect(models.Order.associations).toHaveProperty('user');
      const order = getSyncOrder(models);
      expect(order.indexOf('User')).toBeLessThan(order.indexOf('Order'));
      expect(order).toHaveLength(Object.keys(models).length);
    });
  });

  describe('temp directories', () => {
    it('honours a routes meta override and defaults', () => {
      write('alpha.routes.js', 'module.exports = async () => {};');
      write('beta.routes.js', "const r = async () => {}; module.exports = r; module.exports.meta = { tag: 'B', description: 'Bee', prefix: '/x/b' };");
      write('ignored.js', 'module.exports = 1;');
      const routes = discoverRoutes(tmp);
      expect(routes.map((r) => r.name)).toEqual(['alpha', 'beta']);
      expect(routes[0]).toMatchObject({ prefix: '/api/v1/alpha', tag: 'alpha' });
      expect(routes[1]).toMatchObject({ prefix: '/x/b', tag: 'B', description: 'Bee' });
    });

    it('rejects duplicate schema names across files', () => {
      write('a.schema.js', "module.exports = { dup: { $id: 'dup' } };");
      write('b.schema.js', "module.exports = { dup: { $id: 'dup' } };");
      expect(() => discoverSchemas(tmp)).toThrow(/Duplicate schema name 'dup'/);
    });

    it('honours dependsOn hints and survives cycles', () => {
      const withHints = (hints) => {
        const models = { A: { associations: {} }, B: { associations: {} } };
        Object.defineProperty(models, '__dependsOn', { value: hints, enumerable: false });
        return models;
      };
      expect(getSyncOrder(withHints({ A: ['B'], B: [] }))).toEqual(['B', 'A']);
      expect(getSyncOrder(withHints({ A: ['B'], B: ['A'] })).sort()).toEqual(['A', 'B']);
    });
  });
});
