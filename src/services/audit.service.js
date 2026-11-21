const { v4: uuidv4 } = require('uuid');
const defaultQueue = require('../config/queue.config');
const { logger } = require('../utils/logger');
const { getAuditConfig } = require('../config/audit.config');
const { redact, redactCapped } = require('../audit/redact');
const { diff } = require('../audit/diff');
const { verifyChain } = require('../audit/hash');
const { toCsv } = require('../audit/csv');
const failedStore = require('../audit/failedStore');
const partitions = require('../audit/partitions');

const OUTCOMES = ['success', 'failure', 'denied'];
const ACTOR_TYPES = ['user', 'system', 'service'];
const cut = (v, n) => (v === undefined || v === null ? null : String(v).slice(0, n));

const CSV_COLUMNS = [
  'occurredAt', 'tenantId', 'actorId', 'actorRole', 'actorType', 'action', 'resourceType', 'resourceId',
  'outcome', 'statusCode', 'requestId', 'ip', 'method', 'route', 'changes', 'metadata'
];

/**
 * Domain-agnostic audit log. `record()` never throws and never blocks the caller: events are buffered, published to
 * RabbitMQ in batches and inserted by a consumer; if the queue is unavailable they are inserted inline; anything that
 * still fails goes to the failed-writes file (scripts/audit-replay-failed.js).
 * @param {{ auditRepository: any, models: any, queue?: any }} deps
 */
const createAuditService = ({ auditRepository, models, queue = defaultQueue }) => {
  let buffer = [];
  let timer = null;
  let assertedChannel = null;
  let consuming = false;
  let retryTimer = null;
  let maintenanceTimer = null;
  let pending = Promise.resolve();

  const cfg = () => getAuditConfig();

  /** Normalises and redacts one event. Returns null if it is unusable. */
  const buildEvent = (input = {}) => {
    const c = cfg();
    const actor = input.actor || {};
    const action = cut(input.action, 128);
    if (!action) return null;
    const outcome = OUTCOMES.includes(input.outcome) ? input.outcome : 'success';
    const actorType = ACTOR_TYPES.includes(actor.type) ? actor.type : (actor.id ? 'user' : 'system');
    const changes = input.changes !== undefined ? input.changes : diff(input.before, input.after);
    return {
      id: input.id || uuidv4(),
      occurredAt: (input.occurredAt ? new Date(input.occurredAt) : new Date()).toISOString(),
      tenantId: cut(input.tenantId ?? actor.tenantId, 64),
      actorId: cut(actor.id, 64),
      actorRole: cut(actor.role, 64),
      actorType,
      action,
      resourceType: cut(input.resourceType, 64),
      resourceId: cut(input.resourceId, 128),
      outcome,
      statusCode: Number.isInteger(input.statusCode) ? input.statusCode : null,
      requestId: cut(input.requestId, 128),
      ip: cut(input.ip, 64),
      userAgent: cut(input.userAgent, 512),
      method: cut(input.method, 10),
      route: cut(input.route, 255),
      before: redactCapped(input.before, c.redactKeys, c.maxBodyBytes) ?? null,
      after: redactCapped(input.after, c.redactKeys, c.maxBodyBytes) ?? null,
      changes: changes ? redactCapped(changes, c.redactKeys, c.maxBodyBytes) : null,
      metadata: redactCapped(input.metadata, c.redactKeys, c.maxBodyBytes) ?? null
    };
  };

  /** Inserts a batch; on failure captures it in the failed-writes file. Never throws. */
  const writeBatch = async (events) => {
    try {
      return await auditRepository.insertBatch(events);
    } catch (err) {
      logger.error({ err, count: events.length }, '[audit] insert failed, capturing in failed-writes file');
      try { failedStore.append(cfg().failedFile, events, err); } catch (e) { logger.error({ err: e }, '[audit] could not write failed-writes file'); }
      return { inserted: 0, skipped: 0, failed: events.length };
    }
  };

  const ensureQueue = async () => {
    const channel = queue.getRabbitChannel && queue.getRabbitChannel();
    if (!channel) throw new Error('RabbitMQ channel is not available');
    if (assertedChannel !== channel) {
      await channel.assertQueue(cfg().queue, { durable: true });
      assertedChannel = channel;
    }
  };

  const flushNow = async () => {
    if (timer) { clearTimeout(timer); timer = null; }
    const batch = buffer;
    buffer = [];
    if (!batch.length) return;
    if (cfg().asyncWrite) {
      try {
        await ensureQueue();
        await queue.publishToRabbit('', cfg().queue, { events: batch });
        return;
      } catch (err) {
        logger.warn({ err }, '[audit] queue unavailable, writing inline');
      }
    }
    await writeBatch(batch);
  };

  // Flushes are chained so they never overlap
  const flush = () => { pending = pending.then(flushNow).catch((err) => logger.error({ err }, '[audit] flush failed')); return pending; };

  const schedule = () => {
    if (buffer.length >= cfg().batchSize) { flush(); return; }
    if (!timer) { timer = setTimeout(flush, cfg().flushMs); timer.unref(); }
  };

  const startConsumer = async () => {
    if (consuming) return;
    try {
      await ensureQueue();
      await queue.consumeFromRabbit(cfg().queue, async (message) => {
        const events = Array.isArray(message?.events) ? message.events : [];
        await writeBatch(events);
      });
      consuming = true;
    } catch (err) {
      logger.warn({ err }, '[audit] consumer not started yet, will retry');
      retryTimer = setTimeout(() => { retryTimer = null; startConsumer(); }, 30000);
      retryTimer.unref();
    }
  };

  const maintain = async () => {
    const c = cfg();
    const sequelize = models.AuditEvent.sequelize;
    try {
      if (c.partitioning) await partitions.ensurePartitions(sequelize, { ahead: c.partitionsAhead });
      await partitions.applyRetention(sequelize, { retentionDays: c.retentionDays, drop: c.retentionDrop });
    } catch (err) {
      logger.error({ err }, '[audit] partition maintenance failed');
    }
  };

  return {
    buildEvent,
    writeBatch,
    flush,

    /** Domain event. Fire and forget: safe to call without await, never throws. */
    record(input) {
      try {
        if (!cfg().enabled) return null;
        const event = buildEvent(input);
        if (!event) { logger.warn('[audit] record() ignored: action is required'); return null; }
        buffer.push(event);
        schedule();
        return event.id;
      } catch (err) {
        logger.error({ err }, '[audit] record() failed');
        return null;
      }
    },

    /** Starts the queue consumer and the partition/retention worker. Called once at app boot (see hooks/audit.hook.js). */
    async start() {
      if (!cfg().enabled) return;
      if (cfg().asyncWrite) await startConsumer();
      await maintain();
      maintenanceTimer = setInterval(maintain, cfg().partitionCheckMs);
      maintenanceTimer.unref();
    },

    async stop() {
      if (retryTimer) clearTimeout(retryTimer);
      if (maintenanceTimer) clearInterval(maintenanceTimer);
      await flush();
    },

    maintain,

    async list(filters) {
      return auditRepository.findPage(filters);
    },

    async get(id, scope) {
      return auditRepository.findById(id, scope);
    },

    async history(resourceType, resourceId, filters = {}) {
      return auditRepository.findPage({ ...filters, resourceType, resourceId });
    },

    async exportCsv(filters) {
      const rows = await auditRepository.findAllForExport(filters, cfg().exportMaxRows);
      return toCsv(rows, CSV_COLUMNS);
    },

    /** Re-computes the hash chain of one tenant (null = no tenant) from `fromSeq`. */
    async verify({ tenantId = null, fromSeq = 1, limit = 5000 } = {}) {
      const { rows, startPrevHash } = await auditRepository.findChain({ tenantId, fromSeq, limit });
      const result = verifyChain(rows, startPrevHash === undefined ? null : startPrevHash);
      return { ...result, tenantId, fromSeq, lastSeq: rows.length ? rows[rows.length - 1].seq : null };
    },

    redact: (value) => redact(value, cfg().redactKeys)
  };
};

module.exports = { createAuditService, CSV_COLUMNS };
