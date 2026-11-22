const fs = require('fs');
const os = require('os');
const path = require('path');
const { genModule, patchRegistry } = require('../../../scripts/gen-module');

const REGISTRY = "/** doc */\nconst modules = [\n];\n\nmodule.exports = modules;\n";

describe('registry patching', () => {
  it('inserts a name, keeping order and the rest of the file', () => {
    const once = patchRegistry(REGISTRY, 'widget');
    expect(once).toBe("/** doc */\nconst modules = [\n  'widget',\n];\n\nmodule.exports = modules;\n");
    expect(patchRegistry(once, 'order-item')).toContain("  'widget',\n  'order-item',\n];");
  });

  it('aborts on an unexpected shape or a duplicate', () => {
    expect(() => patchRegistry('module.exports = ["a"];\n', 'x')).toThrow(/unexpected shape/);
    expect(() => patchRegistry("const modules = ['a', 'b'];\n", 'x')).toThrow(/unexpected shape/);
    expect(() => patchRegistry(patchRegistry(REGISTRY, 'widget'), 'widget')).toThrow(/already/);
  });
});

describe('genModule', () => {
  let root;
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'genmod-'));
    fs.mkdirSync(path.join(root, 'modules'));
    fs.writeFileSync(path.join(root, 'modules', 'registry.js'), REGISTRY);
  });
  afterEach(() => { fs.rmSync(root, { recursive: true, force: true }); });

  it('derives singular entity names from a plural module name (no double plural)', () => {
    const { created } = genModule('invoices', root);
    const dir = path.join(root, 'modules', 'invoices');
    expect(fs.existsSync(path.join(dir, 'models/invoice.js'))).toBe(true);
    expect(created.some((f) => /migrations\/\d{14}-create-invoices\.js$/.test(f))).toBe(true);
    const model = fs.readFileSync(path.join(dir, 'models/invoice.js'), 'utf8');
    expect(model).toContain("sequelize.define('Invoice'");
    expect(model).toContain("tableName: 'invoices'");
    expect(fs.readFileSync(path.join(dir, 'module.js'), 'utf8')).toContain("prefix: '/api/v1/invoices'");
    expect(fs.readFileSync(path.join(dir, 'module.js'), 'utf8')).toContain('invoiceService');
    expect(fs.readFileSync(path.join(dir, 'mediator.js'), 'utf8')).toContain('listInvoices(');
    expect(fs.readFileSync(path.join(root, 'modules/registry.js'), 'utf8')).toContain("  'invoices',");
  });

  it('writes the module tree, the test and registers the name', () => {
    const { created } = genModule('product-category', root);
    for (const f of ['index.js', 'module.js', 'routes.js', 'controller.js', 'mediator.js', 'service.js', 'repository.js',
      'schemas.js', 'README.md', 'models/product-category.js']) {
      expect(fs.existsSync(path.join(root, 'modules', 'product-category', f))).toBe(true);
    }
    expect(created.some((f) => /migrations\/\d{14}-create-product-categories\.js$/.test(f))).toBe(true);
    expect(fs.existsSync(path.join(root, '__tests__/unit/product-category/mediator.test.js'))).toBe(true);
    expect(fs.readFileSync(path.join(root, 'modules/registry.js'), 'utf8')).toContain("  'product-category',");
    expect(fs.readFileSync(path.join(root, 'modules/product-category/schemas.js'), 'utf8')).toContain("$id: 'productCategoryCreate'");
  });

  it('refuses bad names and existing folders, and leaves the tree untouched on a bad registry', () => {
    expect(() => genModule('Widget', root)).toThrow(/kebab-case/);
    expect(() => genModule('a--b', root)).toThrow(/kebab-case/);
    genModule('widget', root);
    expect(() => genModule('widget', root)).toThrow(/already exists/);
    fs.writeFileSync(path.join(root, 'modules', 'registry.js'), 'module.exports = [];\n');
    expect(() => genModule('gadget', root)).toThrow(/unexpected shape/);
    expect(fs.existsSync(path.join(root, 'modules', 'gadget'))).toBe(false);
  });
});
