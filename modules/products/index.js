/**
 * PUBLIC facade of the products module: the only file other modules and app/ may require
 * (boundary rule: modules/<other>/index.js, never modules/products/service.js etc.).
 * Explicit named exports only (no spreading). Nothing is exported today: the orders domain (still in src/)
 * prices items through DI (`productRepository`, injected as a factory dep), not through a require.
 * Add a named export here only when another module needs a real require dependency.
 */
module.exports = {};
