const fs = require('fs');
const os = require('os');
const path = require('path');
const { collectMigrations, parseArgs } = require('../../../core/db/migrate');

describe('migration collection', () => {
  let tmp;
  const touch = (rel) => {
    fs.mkdirSync(path.dirname(path.join(tmp, rel)), { recursive: true });
    fs.writeFileSync(path.join(tmp, rel), '');
  };
  beforeEach(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'migrate-')); });
  afterEach(() => { fs.rmSync(tmp, { recursive: true, force: true }); });

  it('merges db/migrations and modules/*/migrations sorted by basename (name keeps .js, like sequelize-cli)', () => {
    touch('db/migrations/20240101000000-create-users.js');
    touch('db/migrations/20260301000000-late.js');
    touch('modules/widget/migrations/20250101000000-create-widgets.js');
    touch('modules/widget/migrations/README.md');
    expect(collectMigrations(tmp).map((m) => m.name)).toEqual([
      '20240101000000-create-users.js',
      '20250101000000-create-widgets.js',
      '20260301000000-late.js'
    ]);
  });

  it('refuses a duplicate basename', () => {
    touch('db/migrations/20240101000000-x.js');
    touch('modules/a/migrations/20240101000000-x.js');
    expect(() => collectMigrations(tmp)).toThrow(/Duplicate migration file name/);
  });

  it('parses --to / --step', () => {
    expect(parseArgs(['down', '--to', '0'])).toMatchObject({ command: 'down', to: '0' });
    expect(parseArgs(['up', '--step', '2'])).toMatchObject({ step: 2 });
    expect(() => parseArgs(['up', '--wat'])).toThrow(/Unknown argument/);
  });
});
