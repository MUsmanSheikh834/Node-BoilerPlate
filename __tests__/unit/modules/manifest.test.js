const fs = require('fs');
const os = require('os');
const path = require('path');
const { resolveModules, normalizeManifest, sortModules, ModuleManifestError } = require('../../../core/modules/manifest');
const { resetModules, getModules } = require('../../../core/modules/modules');
const { createContainer } = require('../../../core/di/container');
const { loadModuleLayer, subscribeModules } = require('../../../core/di/loader');
const { discoverAllSchemas, discoverModuleRoutes, discoverModuleModelDefiners } = require('../../../core/discovery/discovery');

describe('module manifests', () => {
  let tmp;
  const write = (rel, body = '') => {
    fs.mkdirSync(path.dirname(path.join(tmp, rel)), { recursive: true });
    fs.writeFileSync(path.join(tmp, rel), body);
  };
  const mod = (name, manifest = {}, files = []) => {
    write(`${name}/module.js`, `module.exports = ${JSON.stringify({ name, ...manifest })};`);
    files.forEach((f) => write(`${name}/${f}`));
  };
  const resolve = (names, reservedNames) => resolveModules(names, { modulesDir: tmp, reservedNames });

  beforeEach(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'modules-')); });
  afterEach(() => { fs.rmSync(tmp, { recursive: true, force: true }); resetModules(); });

  it('orders modules dependencies-first, keeping registry order for ties', () => {
    mod('a', { dependsOn: ['c'] });
    mod('b');
    mod('c', { dependsOn: ['b'] });
    mod('d');
    expect(resolve(['a', 'b', 'c', 'd']).map((m) => m.name)).toEqual(['b', 'c', 'a', 'd']);
  });

  it('fails on an unknown dependsOn', () => {
    mod('a', { dependsOn: ['ghost'] });
    expect(() => resolve(['a'])).toThrow(/dependsOn unknown module "ghost"/);
  });

  it('fails on a dependency cycle and names the path', () => {
    mod('a', { dependsOn: ['b'] });
    mod('b', { dependsOn: ['a'] });
    expect(() => resolve(['a', 'b'])).toThrow('module dependency cycle: a -> b -> a');
  });

  it('fails on a duplicate DI name between modules', () => {
    mod('a', { provides: { sharedService: './s.js' } }, ['s.js']);
    mod('b', { provides: { sharedService: './s.js' } }, ['s.js']);
    expect(() => resolve(['a', 'b'])).toThrow(/duplicate DI name "sharedService"/);
  });

  it('fails on a DI name that already exists in src/', () => {
    mod('a', { provides: { orderService: './s.js' } }, ['s.js']);
    expect(() => resolve(['a'], ['orderService'])).toThrow(/duplicate DI name "orderService".*src\//);
    // and the real src names are known to the loader (every domain has moved, so use a name still registered from the config files)
    mod('c', { provides: { queue: './s.js' } }, ['s.js']);
    resetModules(tmp);
    fs.writeFileSync(path.join(tmp, 'registry.js'), "module.exports = ['c'];");
    expect(() => getModules()).toThrow(/duplicate DI name "queue"/);
  });

  it('fails on a missing file, a missing manifest and a name/folder mismatch', () => {
    mod('a', { provides: { aService: './nope.js' } });
    expect(() => resolve(['a'])).toThrow(/provides.aService: file .\/nope.js does not exist/);
    expect(() => resolve(['zzz'])).toThrow(/module.js not found/);
    write('b/module.js', "module.exports = { name: 'other' };");
    expect(() => resolve(['b'])).toThrow(/must equal its folder name/);
  });

  it('fails on a missing routes file or migrations folder and a duplicate registry entry', () => {
    mod('a', { routes: {} });
    expect(() => resolve(['a'])).toThrow(/routes.file .\/routes.js does not exist/);
    mod('b', { migrations: './migrations' });
    expect(() => resolve(['b'])).toThrow(/migrations folder/);
    mod('c');
    expect(() => resolve(['c', 'c'])).toThrow(/registered twice/);
    expect(() => resolve(['c']).length).not.toThrow();
  });

  it('normalises defaults: factory name, layer, route prefix, tag', () => {
    mod('product-category', {
      provides: { productCategoryService: './s.js', productCategoryMediator: { file: './m.js', factory: 'make' } },
      routes: { meta: { description: 'Cats' } }
    }, ['s.js', 'm.js', 'routes.js']);
    const [m] = resolve(['product-category']);
    expect(m.provides.map(({ diName, factory, layer }) => [diName, factory, layer])).toEqual([
      ['productCategoryService', 'createProductCategoryService', 'service'],
      ['productCategoryMediator', 'make', 'mediator']
    ]);
    expect(m.routes).toMatchObject({ prefix: '/api/v1/product-category', tag: 'product-category', description: 'Cats' });
  });

  it('sortModules throws on a cycle directly', () => {
    expect(() => sortModules([{ name: 'a', dependsOn: ['b'] }, { name: 'b', dependsOn: ['a'] }])).toThrow(ModuleManifestError);
  });

  describe('loader integration', () => {
    const setup = () => {
      mod('base', { provides: { baseService: './service.js' }, models: './models', routes: { prefix: '/x' }, publicRoutes: ['/x/open'] },
        ['models/thing.js', 'routes.js']);
      write('base/service.js', "module.exports = { createBaseService: () => ({ n: 1 }) };");
      write('base/models/thing.js', "const f = () => ({ name: 'Thing' }); module.exports = f;");
      write('base/routes.js', 'module.exports = async () => {};');
      write('base/schemas.js', "module.exports = { thingCreate: { $id: 'thingCreate', type: 'object' } };");
      write('top/module.js', `module.exports = {
        name: 'top', dependsOn: ['base'],
        provides: { topService: './service.js', topMediator: './mediator.js', topRepository: './repository.js' },
        subscribe: (events, container) => { global.__subscribed = (global.__subscribed || []).concat(['top', typeof events.on, container.has('topMediator')]); }
      };`);
      write('top/service.js', "module.exports = { createTopService: ({ baseService }) => ({ base: baseService }) };");
      write('top/repository.js', "module.exports = { createTopRepository: () => ({}) };");
      write('top/mediator.js', "module.exports = { createTopMediator: ({ topService, validator }) => ({ topService, validator }) };");
      write('top/schemas.js', "module.exports = { topCreate: { $id: 'topCreate', type: 'object', required: ['a'], properties: { a: { type: 'string' } } } };");
      write('registry.js', "module.exports = ['top', 'base'];");
      resetModules(tmp);
    };

    it('loads each layer across modules in dependsOn order, with the module validator and subscribe after load', async () => {
      setup();
      const container = createContainer();
      container.register('events', () => ({ on: () => () => {} }));
      loadModuleLayer(container, 'repository');
      loadModuleLayer(container, 'service');
      loadModuleLayer(container, 'mediator');
      const mediator = container.resolve('topMediator');
      expect(mediator.topService.base).toEqual({ n: 1 });
      await expect(mediator.validator.validate({ a: 1 }, 'topCreate')).resolves.toEqual({ a: '1' });
      await expect(mediator.validator.validate({}, 'baseOnly')).rejects.toThrow(/not found/); // only its own module's schemas
      expect(container.has('topValidator')).toBe(true);
      delete global.__subscribed;
      subscribeModules(container);
      expect(global.__subscribed).toEqual(['top', 'function', true]);
      delete global.__subscribed;
    });

    it('rejects a DI name that is already registered', () => {
      setup();
      const container = createContainer();
      container.register('baseService', {});
      expect(() => loadModuleLayer(container, 'service')).toThrow(/DI name already taken/);
    });

    it('discovers module routes, models and schemas', () => {
      setup();
      expect(discoverModuleRoutes().map((r) => [r.name, r.prefix, r.tag])).toEqual([['base', '/x', 'base']]);
      expect(discoverModuleModelDefiners().map((d) => d.file)).toEqual(['base/models/thing.js']);
      expect(discoverAllSchemas()).toHaveProperty('thingCreate');
      expect(getModules().find((m) => m.name === 'base').publicRoutes).toEqual(['/x/open']);
    });

    it('fails boot on a duplicate schema $id across modules', () => {
      setup();
      write('top/schemas.js', "module.exports = { other: { $id: 'thingCreate', type: 'object' } };");
      expect(() => discoverAllSchemas()).toThrow(/Duplicate schema \$id 'thingCreate'/);
    });

    it('fails boot on a duplicate schema name across modules (no non-shim src/schemas file is left to clash with)', () => {
      setup();
      write('top/schemas.js', "module.exports = { thingCreate: { $id: 'thingCreateX', type: 'object' } };");
      expect(() => discoverAllSchemas()).toThrow(/Duplicate schema name 'thingCreate'/);
    });
  });

  it('normalizeManifest rejects a non-kebab name', () => {
    expect(() => normalizeManifest({ name: 'Bad' }, path.join(tmp, 'Bad'))).toThrow(/kebab-case/);
  });
});
