---
name: add-module
description: Use when asked to create a new resource, module or entity (model, routes, mediator, service, repository) in this framework. Scaffolds with the generator and completes the real fields, authorization and tests.
---

# Add a module

Everything is auto-discovered by file name (`src/utils/discovery.js`, `src/di/loader.js`); no manual wiring.

1. Pick a singular name (`widget`, `product-category`). Run:
   `npm run generate:module <name>`
   It creates (never overwriting) the route, controller, mediator, service, repository, model, schema, a migration in `db/migrations` and `tests/unit/mediators/<name>.mediator.test.js`.
2. Open the generated files and replace the placeholder fields with the real ones, keeping these in sync:
   - `src/models/<name>.model.js` (add `associate` / `dependsOn` for relations)
   - `db/migrations/<timestamp>-create-<plural>.js`
   - `src/schemas/<name>.schema.js` (export key must equal `$id`; `*Response` keys are serializers)
3. Authorization goes in `src/mediators/<name>.mediator.js`: replace the generated rules with the real role / owner checks, throwing `ForbiddenError` / `UnauthorizedError`. Keep the contract `method(actor, { params, query, body }, ctx)` returning `{ success, data, message?, pagination? }`. Business invariants go in the service; no actor there.
4. Public routes: only if required, add the route URL to `PUBLIC_ROUTES` in `src/hooks/auth.hook.js` or set `config: { public: true }` on the route. Default is authenticated.
5. Extend the generated unit test: allowed and denied actors, validation failure, not found. Add service tests for any business rule.
6. Add new env vars (if any) to `.env.example`.
7. Apply the migration: `npm run test:integration:up`, then `npm run db:migrate` with `DB_MASTER_*` pointing at the test stack (host `localhost`, port `55432`, user/password/database in `docker-compose.test.yml`).
8. `npm run verify` must pass. Optionally `npm run test:all` (needs docker), then `npm run test:integration:down` if you started the stack by hand.

Keep existing code in place; mark anything obsolete `// LEGACY: <why>`. Details: AGENTS.md sections 3 to 5.
