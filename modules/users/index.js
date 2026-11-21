/**
 * PUBLIC facade of the users module: the only file other modules and app/ may require
 * (boundary rule: modules/<other>/index.js, never modules/users/service.js etc.).
 * Explicit named exports only (no spreading). Nothing is exported today: other modules and the transports
 * reach users through DI (`userRepository`, `userService`, `userMediator`) and through the `users` table
 * (FKs / associations to `users.id` are the one allowed cross-module data exception, ADR 0005).
 * Add a named export here only when another module needs a real require dependency.
 */
module.exports = {};
