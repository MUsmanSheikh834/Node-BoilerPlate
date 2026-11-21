'use strict';

// Mirrors src/models/auditEvent.model.js (table 'audit_events').
// AUDIT_PARTITIONING (default true): declarative monthly RANGE partitioning on "occurredAt" (parent + default
// partition + current and next months; the audit worker keeps creating the following months). false: plain table.
const { monthOf, monthsFrom, createPartitionSql } = require('../../src/audit/partitions');

const COLUMNS = `
  "id" UUID NOT NULL,
  "occurredAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "seq" BIGINT,
  "tenantId" VARCHAR(64),
  "actorId" VARCHAR(64),
  "actorRole" VARCHAR(64),
  "actorType" VARCHAR(16) NOT NULL DEFAULT 'user',
  "action" VARCHAR(128) NOT NULL,
  "resourceType" VARCHAR(64),
  "resourceId" VARCHAR(128),
  "outcome" VARCHAR(16) NOT NULL DEFAULT 'success',
  "statusCode" INTEGER,
  "requestId" VARCHAR(128),
  "ip" VARCHAR(64),
  "userAgent" VARCHAR(512),
  "method" VARCHAR(10),
  "route" VARCHAR(255),
  "before" JSONB,
  "after" JSONB,
  "changes" JSONB,
  "metadata" JSONB,
  "prevHash" VARCHAR(64),
  "hash" VARCHAR(64),
  PRIMARY KEY ("id", "occurredAt")`;

module.exports = {
  async up(queryInterface) {
    const partitioned = process.env.AUDIT_PARTITIONING !== 'false';
    const q = (sql) => queryInterface.sequelize.query(sql);

    await q(`CREATE TABLE IF NOT EXISTS audit_events (${COLUMNS}\n)${partitioned ? ' PARTITION BY RANGE ("occurredAt")' : ''}`);

    if (partitioned) {
      await q('CREATE TABLE IF NOT EXISTS audit_events_default PARTITION OF audit_events DEFAULT');
      for (const month of monthsFrom(monthOf(), 2)) await q(createPartitionSql(month));
    }

    // Indexes on the parent are created on every partition (present and future)
    await q('CREATE INDEX IF NOT EXISTS audit_events_resource_idx ON audit_events ("resourceType", "resourceId", "occurredAt")');
    await q('CREATE INDEX IF NOT EXISTS audit_events_actor_idx ON audit_events ("actorId", "occurredAt")');
    await q('CREATE INDEX IF NOT EXISTS audit_events_action_idx ON audit_events ("action", "occurredAt")');
    await q('CREATE INDEX IF NOT EXISTS audit_events_tenant_seq_idx ON audit_events ("tenantId", "seq")');
    await q('CREATE INDEX IF NOT EXISTS audit_events_occurred_idx ON audit_events ("occurredAt")');
  },

  async down(queryInterface) {
    await queryInterface.sequelize.query('DROP TABLE IF EXISTS audit_events CASCADE');
  }
};
