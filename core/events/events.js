// In-process event bus (registered in DI as 'events'). Modules talk to each other through events instead of
// requiring each other's internals. Handlers run async and isolated: an error in a handler is logged and
// never reaches the publisher or the other handlers.
const { logger: defaultLogger } = require('../logger/logger');

/** @param {{ logger?: any }} [options] */
const createEventBus = ({ logger = defaultLogger } = {}) => {
  /** @type {Map<string, Set<Function>>} */
  const handlers = new Map();

  /** Subscribe; returns an unsubscribe function. */
  const on = (event, handler) => {
    if (typeof event !== 'string' || !event) throw new TypeError('event name must be a non-empty string');
    if (typeof handler !== 'function') throw new TypeError('event handler must be a function');
    if (!handlers.has(event)) handlers.set(event, new Set());
    handlers.get(event).add(handler);
    return () => {
      const set = handlers.get(event);
      if (!set) return;
      set.delete(handler);
      if (!set.size) handlers.delete(event);
    };
  };

  /**
   * Run every handler asynchronously (next microtask), each isolated. Publishers need not await; the returned
   * promise resolves when all handlers settled and never rejects.
   */
  const emit = (event, payload) => {
    const subscribed = [...(handlers.get(event) || [])];
    return Promise.all(subscribed.map((handler) =>
      Promise.resolve()
        .then(() => handler(payload, event))
        .catch((err) => { logger.error({ err, event }, 'Event handler failed'); })
    )).then(() => undefined);
  };

  /** Emit once the transaction commits; without a transaction, emit now. A rollback emits nothing. */
  const emitAfterCommit = (transaction, event, payload) => {
    if (!transaction) {
      emit(event, payload);
      return;
    }
    transaction.afterCommit(() => { emit(event, payload); });
  };

  return { on, emit, emitAfterCommit };
};

module.exports = { createEventBus, events: createEventBus() };
