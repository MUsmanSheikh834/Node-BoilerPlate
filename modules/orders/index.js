/**
 * PUBLIC facade of the orders module: the only file other modules and app/ may require
 * (boundary rule: modules/<other>/index.js, never modules/orders/service.js etc.).
 * Explicit named exports only (no spreading). Nothing is exported today: the transports (gRPC, Socket.IO, MQTT,
 * still in src/ until phase 5c) reach orders through DI (`orderMediator`, `orderService`), and other modules
 * react to `order.*` events by name (notifications) instead of requiring orders.
 * Add a named export here only when another module needs a real require dependency.
 */
module.exports = {};
