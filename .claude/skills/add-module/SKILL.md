---
name: add-module
description: Use when asked to create a new resource, module or entity (model, routes, mediator, service, repository) in this framework. Scaffolds with the generator and completes the real fields, authorization and tests.
---

# Add a module

New features live in `modules/<name>/` (modular layout). The loader and route discovery pick registered modules up from `modules/registry.js`; no other wiring.

1. Pick a plural kebab-case name that matches the URL (`invoices`, `product-categories`); the route prefix defaults to `/api/v1/<name>`. Run:
   `npm run gen:module <name>`
   It creates `modules/<name>/` (`index.js`, `module.js`, `routes.js`, `controller.js`, `mediator.js`, `service.js`, `repository.js`, `schemas.js`, `models/<name>.js`, `migrations/<timestamp>-create-<plural>.js`, `README.md`) and `__tests__/unit/<name>/mediator.test.js`, and adds the name to `modules/registry.js`. Existing files are never overwritten.
2. Replace the placeholder fields with the real ones, keeping these in sync:
   - `modules/<name>/models/<name>.js` (add `associate` / `dependsOn` for relations)
   - `modules/<name>/migrations/<timestamp>-create-<plural>.js`
   - `modules/<name>/schemas.js` (export key must equal `$id`; `*Response` keys are serializers)
   FKs and associations to other modules' tables are allowed only to `users.id` (ADR 0005).
3. Authorization goes in `modules/<name>/mediator.js`: replace the generated rules with the real role / owner checks, throwing `ForbiddenError` / `UnauthorizedError` from `core/errors/errors.js`. Keep the contract `method(actor, { params, query, body }, ctx)` returning `{ success, data, message?, pagination? }`. Business invariants go in `service.js`; no actor there.
4. Edit `modules/<name>/module.js`: set `dependsOn` for modules you use, `publicRoutes` only if a route must skip auth (default is authenticated), and `subscribe(events, container)` to react to events.
5. Put in `modules/<name>/index.js` only what other modules need. Other modules import yours only through it; you import theirs only through their `index.js`.
6. Extend `__tests__/unit/<name>/mediator.test.js`: allowed and denied actors, validation failure, not found. Add service tests for any business rule.
7. Add new env vars (if any) to `.env.example`.
8. Apply the migration: `npm run test:integration:up`, then `npm run db:migrate` with `DB_MASTER_*` pointing at the test stack (host `localhost`, port `55432`, user/password/database in `docker-compose.test.yml`). Check with `npm run db:migrate:status`.
9. `npm run verify` must pass (it includes the architecture test). Optionally `npm run test:all` (needs docker), then `npm run test:integration:down` if you started the stack by hand.

Keep existing code in place; mark anything obsolete `// LEGACY: <why>`. Do not add new code to the `src/` layer folders. `npm run generate:module` is the LEGACY generator for the `src/` layout. Details: AGENTS.md sections 1, 3 and 4; `modules/README.md`.
