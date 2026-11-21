/**
 * PUBLIC facade of the notifications module: the only file other modules and app/ may require
 * (boundary rule: modules/<other>/index.js, never modules/notifications/service.js etc.).
 * Explicit named exports only (no spreading). Nothing is exported today: callers reach the module through DI
 * (`notificationService`, `notificationMediator`, `notificationStrategy`) or, for orders, through events
 * (order.created, order.paid, order.cancelled, order.refunded, order.shipped, order.delivered; see events.js).
 * Add a named export here only when another module needs a real require dependency.
 */
module.exports = {};
