// Failed-write capture: batches that could not be inserted are appended as JSONL (one { failedAt, error, events }
// per line). A file, not a table, because the usual reason for a failure is the database itself.
// scripts/audit-replay-failed.js re-inserts them (the insert is idempotent on (id, occurredAt)).
const fs = require('fs');
const path = require('path');

const resolve = (file) => path.resolve(process.cwd(), file);

const append = (file, events, error) => {
  const target = resolve(file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const line = JSON.stringify({ failedAt: new Date().toISOString(), error: String(error?.message || error), events });
  fs.appendFileSync(target, `${line}\n`);
};

const parse = (text) => text.split('\n').filter(Boolean).map((l) => {
  try { return JSON.parse(l); } catch (_) { return null; }
}).filter(Boolean);

/** Non-destructive read. */
const readAll = (file) => {
  const target = resolve(file);
  return fs.existsSync(target) ? parse(fs.readFileSync(target, 'utf8')) : [];
};

/** Atomically claims the current file (renamed, kept as a backup) and returns its entries. */
const claim = (file) => {
  const target = resolve(file);
  if (!fs.existsSync(target)) return { entries: [], backup: null };
  const backup = `${target}.replaying-${Date.now()}`;
  fs.renameSync(target, backup);
  return { entries: parse(fs.readFileSync(backup, 'utf8')), backup };
};

module.exports = { append, readAll, claim };
