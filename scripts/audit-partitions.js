#!/usr/bin/env node
// One-shot partition maintenance (same work as the in-app worker), for an external cron:
// creates the next partitions and applies retention (dry run unless AUDIT_RETENTION_DROP=true).
require('dotenv').config();
const { initializeDatabase, getDatabase } = require('../src/config/database.config');
const { getAuditConfig } = require('../src/config/audit.config');
const partitions = require('../src/audit/partitions');

const main = async () => {
  const cfg = getAuditConfig();
  await initializeDatabase();
  const sequelize = getDatabase('write');
  if (cfg.partitioning) console.log('ensured partitions:', await partitions.ensurePartitions(sequelize, { ahead: cfg.partitionsAhead }));
  console.log('retention expired:', await partitions.applyRetention(sequelize, { retentionDays: cfg.retentionDays, drop: cfg.retentionDrop }));
  await sequelize.close();
  await getDatabase('read')?.close();
};

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
