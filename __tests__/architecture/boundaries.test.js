// Module boundary rules: every rule is reported; a rule fails the test only when it is `enforced` (all are, since phase 6).
// A rule is enforced once it is clean today. Flip `enforced` to true for a rule when its backlog reaches zero.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { scanBoundaries, MOVED_MODULES } = require('../helpers/boundaries');

const ROOT = path.join(__dirname, '..', '..');

const RULES = {
  'core-requires-modules': { enforced: true, why: 'core/ must not require modules/' },
  'core-requires-app': { enforced: true, why: 'core/ must not require app/' },
  'modules-require-app': { enforced: true, why: 'modules/ must not require app/' },
  'module-requires-sibling-internals': { enforced: true, why: 'a module may require another module only through its index.js' },
  'core-requires-src': { enforced: true, why: 'core/ must not require src/ (no exceptions since phase 5c)' },
  'module-requires-src': { enforced: true, why: 'a moved module (see MOVED_MODULES) must not require src/' },
  'module-requires-outside-allowed': { enforced: true, why: 'a moved module may require only its own files, core/, lib/ and other modules\' index.js' }
};

describe('architecture boundaries (real tree)', () => {
  const { violations, cycles } = scanBoundaries(ROOT);

  for (const [rule, { enforced, why }] of Object.entries(RULES)) {
    it(`${rule}: ${why}${enforced ? '' : ' (warn only)'}`, () => {
      if (violations[rule].length) console.warn(`[boundaries] ${rule}:\n  ${violations[rule].join('\n  ')}`);
      if (enforced) expect(violations[rule]).toEqual([]);
    });
  }

  it('no module dependency cycles through require()', () => {
    expect(cycles).toEqual([]);
  });

  it('audit and products are moved modules and so are held to the strict rules', () => {
    expect(MOVED_MODULES).toContain('audit');
    expect(MOVED_MODULES).toContain('products');
  });

  it('every registered module is held to the strict rules (MOVED_MODULES derives from modules/registry.js)', () => {
    expect([...MOVED_MODULES].sort()).toEqual([...require('../../modules/registry')].sort());
    const onDisk = fs.readdirSync(path.join(ROOT, 'modules'), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
    expect(onDisk.sort()).toEqual([...MOVED_MODULES].sort());
  });

  // LEGACY: replaced assertion (phase 5c): 'the core -> src allowlist is exactly the three transport files'
  // (CORE_TO_SRC_ALLOWLIST, now removed): core requires nothing from src/ at all.
  it('core requires nothing from src/ (the old transport allowlist is gone)', () => {
    expect(violations['core-requires-src']).toEqual([]);
  });
});

describe('boundary scanner fires on deliberate require() violations (fixture tree)', () => {
  let tmp;
  const write = (rel, body = '') => {
    fs.mkdirSync(path.dirname(path.join(tmp, rel)), { recursive: true });
    fs.writeFileSync(path.join(tmp, rel), body);
  };
  beforeEach(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'boundaries-')); });
  afterEach(() => { fs.rmSync(tmp, { recursive: true, force: true }); });

  it('flags every rule', () => {
    write('app/app.js');
    write('src/x.js');
    write('core/a.js', "require('../modules/orders/index');\nrequire('../app/app');\nrequire('../src/x');\n");
    write('modules/orders/index.js');
    write('modules/orders/service.js');
    write('modules/users/index.js', "require('../orders/service');\nrequire('../../app/app');\n");
    write('lib/h.js');
    write('modules/strict/index.js', "require('../../src/x');\nrequire('../../app/app');\nrequire('../../core/a');\nrequire('../../lib/h');\nrequire('../orders/index');\nrequire('./own');\n");
    write('modules/strict/own.js');
    const { violations } = scanBoundaries(tmp, { movedModules: ['strict'] });
    expect(violations['core-requires-modules']).toHaveLength(1);
    expect(violations['core-requires-app']).toHaveLength(1);
    expect(violations['core-requires-src']).toHaveLength(1);
    expect(violations['modules-require-app']).toHaveLength(2);
    expect(violations['module-requires-sibling-internals']).toEqual(['modules/users/index.js -> ../orders/service']);
    expect(violations['module-requires-src']).toEqual(['modules/strict/index.js -> ../../src/x']);
    expect(violations['module-requires-outside-allowed']).toEqual(['modules/strict/index.js -> ../../src/x', 'modules/strict/index.js -> ../../app/app']);
  });

  it('allows the facade and ignores comments', () => {
    write('src/x.js');
    // LEGACY (phase 5c): write('core/transports/grpc/server.js', "require('../../../src/x');\n"); was allowlisted; core -> src is now always a violation
    write('modules/orders/index.js');
    write('modules/users/index.js', "require('../orders/index');\nrequire('../orders');\n// require('../orders/service');\n/* require('../../app/app'); */\n");
    const { violations, cycles } = scanBoundaries(tmp);
    expect(Object.values(violations).flat()).toEqual([]);
    expect(cycles).toEqual([]);
  });

  it('reports a module cycle', () => {
    write('modules/a/index.js', "require('../b/index');\n");
    write('modules/b/index.js', "require('../a/index');\n");
    expect(scanBoundaries(tmp).cycles).toEqual([['a', 'b', 'a']]);
  });
});
