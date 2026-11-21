#!/usr/bin/env node
// Replays audit batches that could not be written (logs/audit-failed.jsonl, AUDIT_FAILED_FILE).
// The insert is idempotent on (id, occurredAt), so replaying is always safe.
//
//   node scripts/audit-replay-failed.js            # show what is waiting
//   node scripts/audit-replay-failed.js --apply    # insert it; batches that fail again stay in the file
require('dotenv').config();
const { initializeDatabase, getDatabase } = require('../src/config/database.config');
const { initializeModels } = require('../src/models');
const { createAuditRepository } = require('../src/repositories/audit.repository');
const { getAuditConfig } = require('../src/config/audit.config');
const failedStore = require('../src/audit/failedStore');

const apply = process.argv.includes('--apply');

const main = async () => {
  const file = getAuditConfig().failedFile;
  const waiting = failedStore.readAll(file);
  const total = waiting.reduce((n, e) => n + e.events.length, 0);
  console.log(`${file}: ${waiting.length} failed batch(es), ${total} event(s)`);
  waiting.slice(0, 20).forEach((e) => console.log(`- ${e.failedAt}: ${e.events.length} event(s), ${String(e.error).slice(0, 160)}`));
  if (!apply) {
    if (waiting.length) console.log('\nDry run. Add --apply to replay.');
    return;
  }
  if (!waiting.length) return;

  await initializeDatabase();
  const repository = createAuditRepository({ models: initializeModels(getDatabase('write')) });
  const { entries, backup } = failedStore.claim(file);
  let inserted = 0;
  let stillFailing = 0;
  for (const entry of entries) {
    try {
      const result = await repository.insertBatch(entry.events);
      inserted += result.inserted;
    } catch (err) {
      stillFailing += 1;
      failedStore.append(file, entry.events, err);
    }
  }
  console.log(`Replayed: ${inserted} inserted, ${stillFailing} batch(es) still failing (kept in ${file}). Original kept as ${backup}.`);
  await getDatabase('write').close();
  await getDatabase('read')?.close();
  if (stillFailing) process.exitCode = 1;
};

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
