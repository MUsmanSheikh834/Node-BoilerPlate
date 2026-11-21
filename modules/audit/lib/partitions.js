// Monthly RANGE partitions of audit_events on occurredAt: audit_events_YYYY_MM, plus audit_events_default as a
// safety net so an insert never fails for lack of a partition. Names/dates come from here, never from input.
const { logger } = require('../../../core/logger/logger');

const TABLE = 'audit_events';
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

/** 'YYYY-MM' (UTC) of a date. */
const monthOf = (date = new Date()) => date.toISOString().slice(0, 7);

/** `count` months starting at `from` ('YYYY-MM'), inclusive. */
const monthsFrom = (from, count) => {
  let y = Number(from.slice(0, 4));
  let m = Number(from.slice(5, 7));
  const out = [];
  for (let i = 0; i < count; i += 1) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m === 13) { m = 1; y += 1; }
  }
  return out;
};

const partitionName = (month) => `${TABLE}_${month.replace('-', '_')}`;

const createPartitionSql = (month) => {
  if (!MONTH_RE.test(month)) throw new Error(`bad month ${month}`);
  const next = monthsFrom(month, 2)[1];
  return `CREATE TABLE IF NOT EXISTS ${partitionName(month)} PARTITION OF ${TABLE} FOR VALUES FROM ('${month}-01') TO ('${next}-01')`;
};

const isPartitioned = async (sequelize) => {
  const [rows] = await sequelize.query(
    `SELECT c.relkind FROM pg_class c WHERE c.oid = to_regclass('public.${TABLE}')`
  );
  return rows[0]?.relkind === 'p';
};

/** Creates the current month and the next `ahead` months. No-op if the table is not partitioned. */
const ensurePartitions = async (sequelize, { ahead = 2, now = new Date() } = {}) => {
  if (!(await isPartitioned(sequelize))) return [];
  const months = monthsFrom(monthOf(now), ahead + 1);
  for (const month of months) await sequelize.query(createPartitionSql(month));
  return months;
};

/** Month partitions currently attached: [{ name, month }]. */
const listPartitions = async (sequelize) => {
  const [rows] = await sequelize.query(
    `SELECT c.relname AS name FROM pg_inherits i JOIN pg_class c ON c.oid = i.inhrelid
     WHERE i.inhparent = to_regclass('public.${TABLE}')`
  );
  return rows
    .map((r) => ({ name: r.name, m: /^audit_events_(\d{4})_(\d{2})$/.exec(r.name) }))
    .filter((r) => r.m)
    .map((r) => ({ name: r.name, month: `${r.m[1]}-${r.m[2]}` }));
};

/** A month partition is expired when it ends on or before `cutoff` (so it holds only rows older than retention). */
const expiredMonths = (months, cutoff) =>
  months.filter((month) => new Date(`${monthsFrom(month, 2)[1]}-01T00:00:00Z`) <= cutoff);

/**
 * Applies retention. Destructive only when `drop` is true; otherwise it just logs what it would remove.
 * Partitioned: detach + drop whole month partitions. Plain table: DELETE rows older than the cutoff.
 */
const applyRetention = async (sequelize, { retentionDays, drop, now = new Date() }) => {
  const cutoff = new Date(now.getTime() - retentionDays * 86400000);
  if (await isPartitioned(sequelize)) {
    const expired = expiredMonths((await listPartitions(sequelize)).map((p) => p.month), cutoff);
    for (const month of expired) {
      const name = partitionName(month);
      if (!drop) { logger.info({ partition: name, cutoff }, '[audit] retention: would drop partition (AUDIT_RETENTION_DROP is not true)'); continue; }
      await sequelize.query(`ALTER TABLE ${TABLE} DETACH PARTITION ${name}`);
      await sequelize.query(`DROP TABLE ${name}`);
      logger.warn({ partition: name, cutoff }, '[audit] retention: dropped partition');
    }
    return expired;
  }
  const [[{ count }]] = await sequelize.query(`SELECT count(*)::int AS count FROM ${TABLE} WHERE "occurredAt" < :cutoff`, { replacements: { cutoff } });
  if (!drop) {
    if (count) logger.info({ rows: count, cutoff }, '[audit] retention: would delete rows (AUDIT_RETENTION_DROP is not true)');
  } else if (count) {
    await sequelize.query(`DELETE FROM ${TABLE} WHERE "occurredAt" < :cutoff`, { replacements: { cutoff } });
    logger.warn({ rows: count, cutoff }, '[audit] retention: deleted rows');
  }
  return [];
};

module.exports = {
  TABLE, monthOf, monthsFrom, partitionName, createPartitionSql, isPartitioned,
  ensurePartitions, listPartitions, expiredMonths, applyRetention
};
