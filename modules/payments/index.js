/**
 * PUBLIC facade of the payments module: the only file other modules and app/ may require
 * (boundary rule: modules/<other>/index.js, never modules/payments/strategy.js).
 * Explicit named exports only (no spreading). Nothing is exported today: orders reaches the module through DI
 * (`paymentStrategy`: execute / refund / getAvailableMethods / isValidMethod). Add a named export here only
 * when another module needs a real require dependency.
 */
module.exports = {};
