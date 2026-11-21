// Maps in-process events (core/events) to notifications. Phase 4a: orders no longer calls notifications; it emits
// order.* events after commit and this module reacts. Same notification types, data and recipient (the order owner)
// as the old direct calls. Handlers are best effort: the bus logs and isolates a failure, never the publisher.
// Everything from another domain is reached through DI at event time (userRepository, notificationStrategy), not require.
const ORDER_EVENTS = {
  'order.created': { type: 'order-confirmation' },
  'order.paid': { type: 'payment-confirmed', extra: (p) => ({ transactionId: p.transactionId }) },
  'order.cancelled': { type: 'order-cancelled', extra: (p) => ({ reason: p.reason }) },
  'order.refunded': { type: 'order-refunded', extra: (p) => ({ reason: p.reason, refundId: p.refundId }) },
  'order.shipped': { type: 'order-shipped', extra: (p) => ({ trackingNumber: p.trackingNumber, carrier: p.carrier }) },
  'order.delivered': { type: 'order-delivered' }
};

/** Event payloads are plain data; rebuild the { user, order } shape the notification strategy expects. */
const notifyOwner = (container, type, payload, extra = {}) => async () => {
  const user = await container.resolve('userRepository').findById(payload.userId);
  const order = { id: payload.orderId, orderNumber: payload.orderNumber, userId: payload.userId, total: payload.total };
  await container.resolve('notificationStrategy').execute(type, { user, order, ...extra });
};

/** @returns {Function[]} unsubscribe functions */
const subscribeOrderEvents = (events, container) =>
  Object.entries(ORDER_EVENTS).map(([name, { type, extra }]) =>
    events.on(name, (payload) => notifyOwner(container, type, payload, extra ? extra(payload) : {})()));

module.exports = { ORDER_EVENTS, subscribeOrderEvents };
