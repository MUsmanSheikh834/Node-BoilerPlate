// Scans the require() paths of every .js file under core/, app/ and modules/ and checks the module boundaries.
// Resolves relative paths (unlike ESLint's string matching). Comments are stripped before scanning.
const fs = require('fs');
const path = require('path');

const SCAN_DIRS = ['core', 'app', 'modules'];

// LEGACY: until phase 5c, core -> src was allowed for exactly three transport files, which loaded their handlers from
// src/edge/*/handlers: core/transports/grpc/server.js, core/transports/socketio/server.js, core/transports/mqtt/client.js.
// Phase 5c moved the handlers into modules/<name>/{grpc,socket,mqtt}.js (and core/transports/*), so the exception is gone:
// core never requires src/, with no allowlist.
// const CORE_TO_SRC_ALLOWLIST = ['core/transports/grpc/server.js', 'core/transports/socketio/server.js', 'core/transports/mqtt/client.js'];

// Every registered module is held to the strict rules (phase 6: all domains moved): derived from modules/registry.js, so a
// new module is enforced automatically. They may require only their own files, core/, lib/ and other modules' index.js;
// never src/ or app/.
const MOVED_MODULES = require('../../modules/registry');
// LEGACY: hand-maintained list (phases 3a-5b), replaced by the registry above:
// const MOVED_MODULES = ['audit', 'products', 'notifications', 'payments', 'users', 'auth', 'orders'];

const walk = (dir) => {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === 'node_modules' ? [] : walk(p);
    return e.name.endsWith('.js') ? [p] : [];
  });
};

const stripComments = (code) =>
  code.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');

/** Literal require('x') paths of a file (relative ones only: node_modules / builtins are irrelevant here). */
const requiresOf = (file) =>
  [...stripComments(fs.readFileSync(file, 'utf8')).matchAll(/\brequire\(\s*['"]([^'"]+)['"]\s*\)/g)]
    .map((m) => m[1])
    .filter((p) => p.startsWith('.'));

const resolveRel = (from, spec) => {
  const base = path.resolve(path.dirname(from), spec);
  for (const c of [base, `${base}.js`, path.join(base, 'index.js')]) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
  }
  return base; // not resolvable: keep the path so the area can still be classified
};

/** First path segment under root ('core', 'app', 'modules', 'src', ...) and, for modules, the module name. */
const areaOf = (root, abs) => {
  const rel = path.relative(root, abs).split(path.sep);
  return { area: rel[0], module: rel[0] === 'modules' && rel.length > 2 ? rel[1] : null, rel: rel.join('/') };
};

/**
 * @param {string} root project root (or a fixture tree)
 * @returns {{ violations: Record<string, string[]>, cycles: string[][] }}
 */
const scanBoundaries = (root, { movedModules = MOVED_MODULES } = {}) => {
  const violations = {
    'core-requires-modules': [],
    'core-requires-app': [],
    'modules-require-app': [],
    'module-requires-sibling-internals': [],
    'core-requires-src': [],
    'module-requires-src': [],
    'module-requires-outside-allowed': []
  };
  const edges = new Map(); // module -> Set(module)
  for (const dir of SCAN_DIRS) {
    for (const file of walk(path.join(root, dir))) {
      const from = areaOf(root, file);
      for (const spec of requiresOf(file)) {
        const target = areaOf(root, resolveRel(file, spec));
        const msg = `${from.rel} -> ${spec}`;
        if (from.area === 'core') {
          if (target.area === 'modules') violations['core-requires-modules'].push(msg);
          if (target.area === 'app') violations['core-requires-app'].push(msg);
          if (target.area === 'src') violations['core-requires-src'].push(msg);
        }
        if (from.area === 'modules') {
          if (target.area === 'src' && movedModules.includes(from.module)) violations['module-requires-src'].push(msg);
          if (movedModules.includes(from.module)) {
            const own = target.area === 'modules' && target.module === from.module;
            const facade = target.area === 'modules' && /^modules\/[^/]+\/index\.js$/.test(target.rel);
            if (!own && !facade && target.area !== 'core' && target.area !== 'lib') violations['module-requires-outside-allowed'].push(msg);
          }
          if (target.area === 'app') violations['modules-require-app'].push(msg);
          if (target.area === 'modules' && target.module && target.module !== from.module) {
            if (!/^modules\/[^/]+\/index\.js$/.test(target.rel)) violations['module-requires-sibling-internals'].push(msg);
            if (from.module) {
              if (!edges.has(from.module)) edges.set(from.module, new Set());
              edges.get(from.module).add(target.module);
            }
          }
        }
      }
    }
  }
  return { violations, cycles: findCycles(edges) };
};

/** Module-level require cycles (each as a path a -> b -> a). */
const findCycles = (edges) => {
  const cycles = [];
  const done = new Set();
  const stack = [];
  const visit = (n) => {
    if (done.has(n)) return;
    if (stack.includes(n)) { cycles.push([...stack.slice(stack.indexOf(n)), n]); return; }
    stack.push(n);
    for (const m of edges.get(n) || []) visit(m);
    stack.pop();
    done.add(n);
  };
  for (const n of edges.keys()) visit(n);
  return cycles;
};

module.exports = { scanBoundaries, findCycles, requiresOf, MOVED_MODULES };
