#!/usr/bin/env node
// Migration runner (umzug). Runs db/migrations/*.js (legacy, sequelize-cli format: up(queryInterface, Sequelize))
// plus modules/*/migrations/*.js, sorted globally by file basename (the timestamp prefix).
// Uses the SAME SequelizeMeta table and name format (file name incl. ".js") as sequelize-cli, so a database
// already migrated by `npx sequelize-cli db:migrate` is seen as up to date.
//   node core/db/migrate.js up     [--to <name>] [--step <n>]
//   node core/db/migrate.js down   [--to <name|0>] [--step <n>]   (default: one step; --to 0 = everything)
//   node core/db/migrate.js status
const fs = require('fs');
const path = require('path');
const { Sequelize } = require('sequelize');
const { Umzug, SequelizeStorage } = require('umzug');

const ROOT = path.join(__dirname, '..', '..');

const listJs = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.js')) : []);

/**
 * Every migration file, sorted by basename. A duplicate basename is an error (it would be one SequelizeMeta row).
 * @returns {Array<{ name: string, path: string }>}
 */
const collectMigrations = (root = ROOT) => {
  const dirs = [path.join(root, 'db', 'migrations')];
  const modulesDir = path.join(root, 'modules');
  if (fs.existsSync(modulesDir)) {
    for (const entry of fs.readdirSync(modulesDir, { withFileTypes: true })) {
      if (entry.isDirectory()) dirs.push(path.join(modulesDir, entry.name, 'migrations'));
    }
  }
  const byName = new Map();
  for (const dir of dirs) {
    for (const file of listJs(dir)) {
      if (byName.has(file)) throw new Error(`Duplicate migration file name ${file}: ${byName.get(file)} and ${path.join(dir, file)}`);
      byName.set(file, path.join(dir, file));
    }
  }
  return [...byName].map(([name, p]) => ({ name, path: p })).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
};

// umzug logs { event, name, durationSeconds } objects; print them as one line each
const lineLogger = {
  info: (e) => console.log(e && e.event ? `${e.event} ${e.name}${e.durationSeconds !== undefined ? ` (${e.durationSeconds}s)` : ''}` : e),
  warn: console.warn, error: console.error, debug: () => {}
};

const createMigrator = (sequelize, { root = ROOT, logger = lineLogger } = {}) =>
  new Umzug({
    migrations: async () => collectMigrations(root).map(({ name, path: file }) => ({
      name,
      path: file,
      up: async () => require(file).up(sequelize.getQueryInterface(), Sequelize),
      down: async () => require(file).down(sequelize.getQueryInterface(), Sequelize)
    })),
    context: sequelize.getQueryInterface(),
    storage: new SequelizeStorage({ sequelize, tableName: 'SequelizeMeta', columnName: 'name' }),
    logger
  });

const parseArgs = (argv) => {
  const out = { command: argv[0], to: undefined, step: undefined };
  for (let i = 1; i < argv.length; i++) {
    if (argv[i] === '--to') out.to = argv[++i];
    else if (argv[i] === '--step') out.step = parseInt(argv[++i], 10);
    else throw new Error(`Unknown argument ${argv[i]}`);
  }
  if (out.to === undefined && out.step !== undefined && !(out.step > 0)) throw new Error('--step must be a positive integer');
  return out;
};

const run = async (argv) => {
  const { command, to, step } = parseArgs(argv);
  if (!['up', 'down', 'status'].includes(command)) {
    throw new Error('Usage: node core/db/migrate.js <up|down|status> [--to <name|0>] [--step <n>]');
  }
  // Same DB_MASTER_* variables as db/config.js (migrations run on the master)
  const config = require('../../db/config')[process.env.NODE_ENV || 'development'] || require('../../db/config').development;
  const sequelize = new Sequelize(config.database, config.username, config.password, {
    host: config.host, port: config.port, dialect: 'postgres', logging: false
  });
  const umzug = createMigrator(sequelize);
  try {
    if (command === 'status') {
      const executed = await umzug.executed();
      const pending = await umzug.pending();
      console.log(`Executed (${executed.length}):`);
      executed.forEach((m) => console.log(`  up       ${m.name}`));
      console.log(`Pending (${pending.length}):`);
      pending.forEach((m) => console.log(`  pending  ${m.name}`));
      return;
    }
    const options = to !== undefined ? { to: to === '0' ? 0 : to } : step !== undefined ? { step } : undefined;
    if (command === 'up') await umzug.up(options);
    else await umzug.down(options || { step: 1 }); // down without a target reverts exactly one migration
  } finally {
    await sequelize.close();
  }
};

if (require.main === module) {
  require('dotenv').config();
  run(process.argv.slice(2)).catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}

module.exports = { collectMigrations, createMigrator, parseArgs, run };
