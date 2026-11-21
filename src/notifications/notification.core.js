// Notification core: persist -> plan channels (preferences, quiet hours) -> dispatch (queue or inline) -> retry
// with exponential backoff -> fallback channel. Everything external is injected so it can be unit tested.
const crypto = require('crypto');
const { ValidationError, AppError } = require('../utils/errors');
const { planChannels, isChannelAllowed } = require('./notification.preferences');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LEASE_MS = 60000;
const UNREAD_LOOKBACK_MS = 24 * 60 * 60 * 1000;

/**
 * @param {object} deps
 * @param {object} deps.repository   notification repository
 * @param {object} deps.config       getNotificationConfig() result
 * @param {object} deps.registry     provider registry (getProvider, isChannelEnabled)
 * @param {object} deps.types        type registry (getType, renderType)
 * @param {object} deps.logger
 * @param {object} [deps.queue]      { publish(msg), consume(handler) }; without it everything dispatches inline
 * @param {() => Date} [deps.clock]
 * @param {(userId: string, base: object) => Promise<object>} [deps.resolveRecipient] override recipient lookup
 */
const createNotificationCore = ({ repository, config, registry, types, logger, queue = null, clock = () => new Date(), resolveRecipient = null }) => {
  let timer = null;
  let consumerStarted = false;
  let ticking = false;

  const backoffMs = (attempts) => Math.min(config.retryMaxMs, config.retryBaseMs * 2 ** Math.max(0, attempts - 1));

  // Best-effort removal of device tokens a provider reported as dead, so later pushes don't keep hitting them
  const pruneInvalidTokens = async (tokens) => {
    if (!Array.isArray(tokens) || !tokens.length || typeof repository.removeTokens !== 'function') return;
    try {
      await repository.removeTokens(tokens);
      logger.info({ removed: tokens.length }, 'Removed invalid push device tokens');
    } catch (err) {
      logger.warn({ err }, 'Failed to remove invalid push device tokens');
    }
  };

  const loadRecipient = async (userId) => {
    const [user] = await repository.findUsers([userId]);
    // devices keep the platform (web tokens get data-only pushes); fall back to plain tokens for older repositories
    const devices = typeof repository.devices === 'function'
      ? (await repository.devices([userId]))[userId] || []
      : ((await repository.deviceTokens([userId]))[userId] || []).map((token) => ({ token, platform: null }));
    const tokens = devices.map((d) => d.token);
    const base = user
      ? { id: user.id, email: user.email, phone: user.phone, firstName: user.firstName, lastName: user.lastName, deviceTokens: tokens, devices }
      : { id: userId, deviceTokens: tokens, devices };
    return resolveRecipient ? { ...base, ...(await resolveRecipient(userId, base)) } : base;
  };

  const core = {
    backoffMs,

    /** Runs one delivery (queue consumer, inline dispatch and retry worker all land here). Never throws. */
    async processDelivery(deliveryId) {
      try {
        const now = clock();
        const delivery = await repository.findDelivery(deliveryId);
        if (!delivery || delivery.status !== 'pending') return { status: delivery ? delivery.status : 'missing' };
        if (!(await repository.claimDelivery(deliveryId, now, LEASE_MS))) return { status: 'busy' };

        const { notification } = delivery;
        const attempts = delivery.attempts + 1;
        const provider = registry.getProvider(delivery.channel);
        if (!provider || !registry.isChannelEnabled(delivery.channel)) {
          await repository.updateDelivery(deliveryId, { status: 'skipped', lastError: 'provider_disabled', nextAttemptAt: null });
          return { status: 'skipped' };
        }

        try {
          const result = await provider.send(notification, await loadRecipient(notification.userId));
          await pruneInvalidTokens(result && result.invalidTokens);
          if (result && result.skipped) {
            await repository.updateDelivery(deliveryId, { status: 'skipped', attempts, lastError: result.reason || 'skipped', nextAttemptAt: null });
            return { status: 'skipped', reason: result.reason };
          }
          await repository.updateDelivery(deliveryId, {
            status: 'sent', attempts, sentAt: clock(), lastError: null, nextAttemptAt: null,
            providerMessageId: (result && result.providerMessageId) || null
          });
          return { status: 'sent' };
        } catch (err) {
          await pruneInvalidTokens(err && err.invalidTokens);
          const message = String(err && err.message ? err.message : err).slice(0, 1000);
          if ((err && err.permanent === true) || attempts >= config.maxAttempts) {
            await repository.updateDelivery(deliveryId, { status: 'failed', attempts, lastError: message, nextAttemptAt: null });
            logger.warn({ deliveryId, channel: delivery.channel, attempts, err: message }, 'Notification delivery failed permanently');
            await core.fallback(delivery, notification);
            return { status: 'failed' };
          }
          const nextAttemptAt = new Date(clock().getTime() + backoffMs(attempts));
          await repository.updateDelivery(deliveryId, { attempts, lastError: message, nextAttemptAt });
          logger.info({ deliveryId, channel: delivery.channel, attempts, nextAttemptAt }, 'Notification delivery will be retried');
          return { status: 'retry', nextAttemptAt };
        }
      } catch (err) {
        logger.error({ err, deliveryId }, 'Notification delivery processing error');
        return { status: 'error' };
      }
    },

    /** After a permanent failure on `delivery.channel`: try the configured substitute channel once. */
    async fallback(delivery, notification) {
      const definition = types.getType(notification.type);
      const target = (definition && definition.fallbacks && definition.fallbacks[delivery.channel]) || config.fallbacks[delivery.channel];
      if (!target || target === delivery.channel || delivery.fallbackFor) return null;
      if (!registry.isChannelEnabled(target)) return null;
      const existing = await repository.deliveryChannels(notification.id);
      if (existing.includes(target)) return null;
      const prefs = (await repository.preferencesFor([notification.userId]))[notification.userId] || [];
      if (!isChannelAllowed(prefs, notification.type, target)) return null;
      const [created] = await repository.createDeliveries([{
        notificationId: notification.id, channel: target, status: 'pending', attempts: 0, nextAttemptAt: clock(), fallbackFor: delivery.channel
      }]);
      if (created) await core.dispatch([created]);
      logger.info({ notificationId: notification.id, from: delivery.channel, to: target }, 'Notification fallback channel scheduled');
      return created || null;
    },

    /** in_app runs inline (cheap, keeps the inbox consistent); other channels go through the queue, inline if it is down. */
    async dispatch(deliveries) {
      const now = clock();
      await Promise.allSettled(deliveries
        .filter((d) => d.status === 'pending' && d.nextAttemptAt && new Date(d.nextAttemptAt) <= now)
        .map(async (d) => {
          if (d.channel !== 'in_app' && queue && config.queueEnabled) {
            try {
              await queue.publish({ deliveryId: d.id });
              return;
            } catch (err) {
              logger.warn({ err: err.message, deliveryId: d.id }, 'Notification queue unavailable, dispatching inline');
            }
          }
          await core.processDelivery(d.id);
        }));
    },

    /**
     * Persists one notification per recipient plus one delivery per channel, then dispatches.
     * Channels switched off (provider disabled / preference) are recorded as 'skipped' deliveries; quiet hours
     * defer push and sms (nextAttemptAt = end of quiet hours).
     */
    async notify({ userIds, userId, type, data = {}, channels, tenantId = null, priority } = {}) {
      const requested = [...new Set([...(Array.isArray(userIds) ? userIds : []), userId].filter(Boolean))];
      // Non-UUID ids (e.g. group names) can never be users; reported back as skipped instead of hitting the DB
      const ids = requested.filter((id) => UUID.test(id));
      const invalid = requested.filter((id) => !UUID.test(id));
      if (!requested.length) throw new ValidationError('At least one recipient is required');
      const definition = types.getType(type);
      if (!definition) throw new ValidationError(`Unknown notification type: ${type}`);

      const existingIds = new Set((await repository.findUsers(ids)).map((u) => u.id));
      const recipients = ids.filter((id) => existingIds.has(id));
      if (!recipients.length) return { notifications: [], deliveries: [], skippedUsers: requested };

      const rendered = types.renderType(definition, data);
      const wanted = [...new Set(['in_app', ...(channels && channels.length ? channels : definition.channels)])];
      const effectivePriority = priority || definition.priority;
      const prefsByUser = await repository.preferencesFor(recipients);
      const now = clock();

      const notificationRows = [];
      const deliveryRows = [];
      for (const recipientId of recipients) {
        const id = crypto.randomUUID();
        notificationRows.push({ id, userId: recipientId, tenantId, type, title: rendered.title, body: rendered.body, data, priority: effectivePriority });
        const plan = planChannels({
          channels: wanted, prefs: prefsByUser[recipientId] || [], type, priority: effectivePriority, now,
          isEnabled: registry.isChannelEnabled
        });
        for (const channel of plan.send) deliveryRows.push({ notificationId: id, channel, status: 'pending', attempts: 0, nextAttemptAt: now });
        for (const [channel, at] of Object.entries(plan.deferred)) deliveryRows.push({ notificationId: id, channel, status: 'pending', attempts: 0, nextAttemptAt: at });
        for (const [channel, reason] of Object.entries(plan.skipped)) deliveryRows.push({ notificationId: id, channel, status: 'skipped', attempts: 0, lastError: reason });
      }

      const result = await repository.createBatch(notificationRows, deliveryRows);
      await core.dispatch(result.deliveries);
      return { ...result, skippedUsers: [...invalid, ...ids.filter((id) => !existingIds.has(id))] };
    },

    /** One-off send on a single channel without persisting a notification (legacy `execute('email'|'sms'|'push', ...)`). */
    async sendDirect(channel, { userId = null, to, title = '', body = '', html, data = {}, type = 'direct' }) {
      const provider = registry.getProvider(channel);
      if (!provider || !registry.isChannelEnabled(channel)) throw new AppError(`Channel '${channel}' is not enabled`, 503, 'CHANNEL_DISABLED');
      const recipient = userId && UUID.test(userId) ? await loadRecipient(userId) : { id: userId, deviceTokens: [], devices: [] };
      if (channel === 'email' && to) recipient.email = to;
      if (channel === 'sms' && to) recipient.phone = to;
      const result = await provider.send({ id: null, userId, type, title, body, html, data, priority: 'normal' }, recipient);
      return { success: !result.skipped, skipped: !!result.skipped, reason: result.reason, messageId: result.providerMessageId || null };
    },

    /** Re-drives pending deliveries whose nextAttemptAt has passed (retries, deferred quiet-hours sends). */
    async processDue(limit = 100) {
      const due = await repository.dueDeliveries(clock(), limit);
      for (const d of due) await core.processDelivery(d.id);
      return due.length;
    },

    /** Types with `unreadFallback: { channel, afterMs }`: an unread notice gets the backup channel after afterMs. */
    async sweepUnreadFallbacks() {
      let created = 0;
      const now = clock();
      for (const name of types.listTypes()) {
        const rule = types.getType(name).unreadFallback;
        if (!rule || !registry.isChannelEnabled(rule.channel)) continue;
        const rows = await repository.unreadWithoutChannel({
          type: name, channel: rule.channel,
          from: new Date(now.getTime() - UNREAD_LOOKBACK_MS), to: new Date(now.getTime() - rule.afterMs)
        });
        const prefs = await repository.preferencesFor(rows.map((n) => n.userId));
        const deliveries = rows
          .filter((n) => isChannelAllowed(prefs[n.userId] || [], name, rule.channel))
          .map((n) => ({ notificationId: n.id, channel: rule.channel, status: 'pending', attempts: 0, nextAttemptAt: now, fallbackFor: 'unread' }));
        const made = await repository.createDeliveries(deliveries);
        created += made.length;
        await core.dispatch(made);
      }
      return created;
    },

    async ensureConsumer() {
      if (consumerStarted || !queue || !config.queueEnabled) return;
      try {
        await queue.consume(async ({ deliveryId }) => { await core.processDelivery(deliveryId); });
        consumerStarted = true;
      } catch (err) {
        logger.warn({ err: err.message }, 'Notification queue consumer not started (RabbitMQ unavailable); retrying on next tick');
      }
    },

    async tick() {
      if (ticking) return;
      ticking = true;
      try {
        await core.ensureConsumer();
        await core.processDue();
        await core.sweepUnreadFallbacks();
      } catch (err) {
        logger.error({ err }, 'Notification worker tick failed');
      } finally {
        ticking = false;
      }
    },

    /** Starts the queue consumer, and the unref'd interval worker when NOTIFICATIONS_WORKER_ENABLED. */
    start() {
      core.ensureConsumer();
      if (!config.workerEnabled || timer) return;
      timer = setInterval(() => { core.tick(); }, config.workerIntervalMs);
      timer.unref();
    },

    stop() {
      if (timer) clearInterval(timer);
      timer = null;
    }
  };

  return core;
};

module.exports = { createNotificationCore };
