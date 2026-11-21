const { Op } = require('sequelize');
const { computeHash } = require('../audit/hash');
const { getAuditConfig } = require('../config/audit.config');

const CHAIN_LOCK_KEY = 727401; // pg advisory lock: serialises hash-chain writers across instances
const MAX_LIMIT = 200;

const iso = (d) => (d instanceof Date ? d.toISOString() : d);

// Plain object with ISO dates and numeric seq (what the API and the serializers expect)
const toPlain = (row) => {
  const r = typeof row.get === 'function' ? row.get({ plain: true }) : { ...row };
  r.occurredAt = iso(r.occurredAt);
  if (r.seq !== null && r.seq !== undefined) r.seq = Number(r.seq);
  return r;
};

const encodeCursor = (row) => Buffer.from(`${iso(row.occurredAt)}|${row.id}`).toString('base64url');
const decodeCursor = (cursor) => {
  const [t, id] = Buffer.from(String(cursor), 'base64url').toString().split('|');
  const at = new Date(t);
  if (!id || Number.isNaN(at.getTime())) return null;
  return { at, id };
};

const buildWhere = (f = {}) => {
  const and = [];
  const eq = (field, value) => { if (value !== undefined && value !== null && value !== '') and.push({ [field]: value }); };
  eq('tenantId', f.tenantId); eq('actorId', f.actorId); eq('resourceType', f.resourceType);
  eq('resourceId', f.resourceId); eq('action', f.action); eq('outcome', f.outcome);
  if (f.from || f.to) and.push({ occurredAt: { ...(f.from && { [Op.gte]: new Date(f.from) }), ...(f.to && { [Op.lte]: new Date(f.to) }) } });
  if (f.cursor) {
    const c = decodeCursor(f.cursor);
    if (c) and.push({ [Op.or]: [{ occurredAt: { [Op.lt]: c.at } }, { occurredAt: c.at, id: { [Op.lt]: c.id } }] });
  }
  return and.length ? { [Op.and]: and } : {};
};

const createAuditRepository = ({ models }) => {
  const { AuditEvent } = models;
  const sequelize = AuditEvent.sequelize;

  const prepare = (e) => ({ ...e, occurredAt: new Date(e.occurredAt) });

  return {
    /**
     * Inserts a batch idempotently (rows already stored are skipped) and extends each tenant's hash chain.
     * @returns {Promise<{inserted:number, skipped:number}>}
     */
    async insertBatch(events) {
      const cfg = getAuditConfig();
      const rows = events.map(prepare);
      if (!rows.length) return { inserted: 0, skipped: 0 };

      return sequelize.transaction(async (transaction) => {
        if (cfg.hashChain) await sequelize.query('SELECT pg_advisory_xact_lock(:key)', { replacements: { key: CHAIN_LOCK_KEY }, transaction });

        const existing = await AuditEvent.findAll({
          attributes: ['id', 'occurredAt'],
          where: { id: rows.map((r) => r.id), occurredAt: { [Op.between]: [new Date(Math.min(...rows.map((r) => r.occurredAt)) - 1), new Date(Math.max(...rows.map((r) => r.occurredAt)) + 1)] } },
          transaction, raw: true
        });
        const seen = new Set(existing.map((r) => `${r.id}|${iso(r.occurredAt)}`));
        const fresh = rows.filter((r) => !seen.has(`${r.id}|${r.occurredAt.toISOString()}`))
          .sort((a, b) => a.occurredAt - b.occurredAt);

        if (cfg.hashChain) {
          const tails = new Map();
          for (const row of fresh) {
            const key = row.tenantId ?? '';
            if (!tails.has(key)) {
              const last = await AuditEvent.findOne({
                attributes: ['seq', 'hash'], where: { tenantId: row.tenantId ?? null, seq: { [Op.ne]: null } },
                order: [['seq', 'DESC']], transaction, raw: true
              });
              tails.set(key, { seq: last ? Number(last.seq) : 0, hash: last ? last.hash : null });
            }
            const tail = tails.get(key);
            row.seq = tail.seq + 1;
            row.prevHash = tail.hash;
            row.hash = computeHash(tail.hash, row);
            tails.set(key, { seq: row.seq, hash: row.hash });
          }
        }

        if (fresh.length) await AuditEvent.bulkCreate(fresh, { transaction, ignoreDuplicates: true, validate: true });
        return { inserted: fresh.length, skipped: rows.length - fresh.length };
      });
    },

    /** Newest first, cursor-paginated. */
    async findPage(filters = {}) {
      const limit = Math.min(Math.max(parseInt(filters.limit, 10) || 50, 1), MAX_LIMIT);
      const rows = await AuditEvent.findAll({
        where: buildWhere(filters), order: [['occurredAt', 'DESC'], ['id', 'DESC']], limit: limit + 1
      });
      const hasMore = rows.length > limit;
      const page = rows.slice(0, limit).map(toPlain);
      return { rows: page, limit, hasMore, nextCursor: hasMore ? encodeCursor(page[page.length - 1]) : null };
    },

    async findById(id, { tenantId } = {}) {
      const row = await AuditEvent.findOne({ where: { id, ...(tenantId ? { tenantId } : {}) }, order: [['occurredAt', 'DESC']] });
      return row ? toPlain(row) : null;
    },

    async findAllForExport(filters, max) {
      const rows = await AuditEvent.findAll({ where: buildWhere({ ...filters, cursor: undefined }), order: [['occurredAt', 'DESC'], ['id', 'DESC']], limit: max });
      return rows.map(toPlain);
    },

    /** Chain rows of one tenant in seq order, `afterSeq` exclusive; also returns the hash just before the range. */
    async findChain({ tenantId = null, fromSeq = 1, limit = 5000 }) {
      const rows = await AuditEvent.findAll({
        where: { tenantId, seq: { [Op.gte]: fromSeq } }, order: [['seq', 'ASC']], limit
      });
      const prev = fromSeq > 1
        ? await AuditEvent.findOne({ attributes: ['hash'], where: { tenantId, seq: fromSeq - 1 }, raw: true })
        : null;
      return { rows: rows.map(toPlain), startPrevHash: fromSeq > 1 ? (prev ? prev.hash : undefined) : null };
    },

    async count(where = {}) {
      return AuditEvent.count({ where: buildWhere(where) });
    },

    /** Raw access for maintenance (partition worker). */
    sequelize
  };
};

module.exports = { createAuditRepository, buildWhere, encodeCursor, decodeCursor };
