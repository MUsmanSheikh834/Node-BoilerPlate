# AGENTS.md

Instructions for AI coding agents and humans working in this repo. Source of truth; CLAUDE.md imports it.

## 1. What this is

Node.js (>=20, CommonJS) service framework: Fastify 5, Sequelize/Postgres (master + replica), Redis, RabbitMQ, Kafka, gRPC, Socket.IO, MQTT.
It has moved from a layer-first layout (`src/`) to a **modular monolith** (one process, one database) that mirrors next-boiler-plate. Phases 1 to 6 are done (6 is the hardening: ESLint boundary rules at error level, the module list derived from the registry, the stale-docs pass). Phases 1 and 2 are done, and phase 3a moved the audit domain into `modules/audit/` as the worked example (3b moved products into `modules/products/`, 4a moved notifications into `modules/notifications/`, 4b moved payments into `modules/payments/`, 5a moved users and auth into `modules/users/` and `modules/auth/`, 5b moved orders into `modules/orders/`, 5c split the gRPC, Socket.IO and MQTT handlers into the modules) for every later module: the kernel is in `core/`, entry points in `app/`, tests in `__tests__/`, and the module machinery exists. `modules/` holds `users`, `auth`, `audit`, `products`, `notifications`, `payments` and `orders`: every domain has moved. What is left in `src/` is LEGACY: the old paths of the moved domains and kernel files (one-line shims), the gRPC proto and certs in `src/edge/grpc/` (they cannot be shimmed: `PROTO_PATH` / `GRPC_CERT_DIR` point there), the old HTTP/transport layer files and `src/edge/{grpc,socketio,mqtt}/handlers.js` (LEGACY aggregators that rebuild the old combined export from the module files; nothing loads them), and the legacy Joi schemas in `src/schemas/legacy/` (reference only). New features go in `modules/`. Plan and decisions: `docs/modular-architecture/` (research) and `docs/modular-architecture/adr/` (decisions).

### Architecture map

| Path | Holds |
|---|---|
| `app/` | Composition: `app.js` (Fastify app, hooks, route registration) and `server.js` (boot). May import everything; nothing imports it. |
| `core/` | Shared kernel, no domain code: `config`, `constants`, `db` (base repository, models loader, `migrate.js`), `di` (container, loader), `discovery`, `errors`, `events` (event bus), `http/hooks`, `logger`, `modules` (manifest + module resolution), `monitoring` (health, Prometheus), `transports` (gRPC, Socket.IO, MQTT servers), `validation` (ajv, fast-json). |
| `lib/` | Pure helpers with no app state (no DB, cache, queue or logger instances). See `lib/README.md`. |
| `modules/` | One folder per feature. `registry.js` is the composition root (list of enabled modules). Each module has `index.js` (public facade), `module.js` (manifest) and role files. See `modules/README.md`. |
| `src/` | LEGACY only; no domain lives here any more. Holds one-line re-export shims at the old paths of moved files, the LEGACY handler aggregators (`src/edge/{grpc,socketio,mqtt}/handlers.js`), the gRPC proto and certs (`src/edge/grpc/`, because `PROTO_PATH` / `GRPC_CERT_DIR` defaults point there) and the legacy Joi schemas (`src/schemas/legacy/`). |
| `__tests__/` | All tests: `unit/<module>/`, `integration/`, `e2e/`, `architecture/`, `helpers/`, `setup/`. |

Request flow inside a domain (same for `modules/<name>` and the `src/` layers):
```
transport (HTTP routes + controller, gRPC, Socket.IO, MQTT)
  -> mediator    use case: authorization, input validation, envelope
  -> service     business invariants, transactions, side effects
  -> repository  data access, caching
  -> model       Sequelize definition
```

| Layer | Belongs | Must NOT |
|---|---|---|
| Transport | Translate request -> `(actor, { params, query, body }, ctx)`, send the envelope back | Authz, business logic, `request` objects passed down |
| Mediator | Authz (role / owner checks), `validator.validate`, envelope | Touch `request`/`reply`, SQL/models |
| Service | State transitions, uniqueness, totals, transactions, events | Take an actor, check roles, see `request` |
| Repository | Queries, cache | Business rules |

User-facing transports (HTTP, gRPC, Socket.IO) call mediators only, never services. MQTT and jobs are trusted system paths and may call services directly.

### Boundary rules

1. `core/` never requires `modules/` or `app/`. (`core/modules/modules.js` reads `modules/registry.js` by path at runtime.)
2. `modules/` never requires `app/`.
3. A module requires another module only through its `index.js` (`require('../orders')` or `require('../orders/index')`), never `../orders/service` and so on.
4. `core/` never requires `src/`, no exceptions. (LEGACY: until phase 5c the three transport files `core/transports/{grpc/server,socketio/server,mqtt/client}.js` were allowed to, for the handlers in `src/edge/*/handlers`. Core now gets the handlers from the module list through `core/modules/modules.js` `getTransportHandlers(kind)`, which loads the manifest's `transports.*` files by path.)
5. No require cycles between modules.
6. Data: a module queries only its own tables. FKs and associations to `users.id` are the only cross-module exception; anything else needs an ADR (`docs/modular-architecture/adr/0005-cross-module-data.md`).
7. Cross-module side effects go through events (section 3), not direct calls, unless the caller needs an answer.
8. Every module in `modules/registry.js` (all of them: `MOVED_MODULES` in `__tests__/helpers/boundaries.js` is derived from the registry, so a new module is covered automatically) requires only its own files, `core/`, `lib/` and other modules' `index.js`; never `src/` or `app/`.

Phase status: 3a `042dc07` (audit moved to `modules/audit/`) and 3b `9308781` (products moved to `modules/products/`) and 4a `b7f9329` (notifications moved to `modules/notifications/`; orders now emits `order.*` events that notifications subscribes to) and 4b `97dc7b3` (payments moved to `modules/payments/`; orders still calls `paymentStrategy` through DI because it needs the result) and 5a `46f91ad` (users and auth moved to `modules/users/` and `modules/auth/`; the auth hook and `addPublicRoutes` are exported by the auth facade, the five public `/api/v1/auth/*` URLs are the auth manifest's `publicRoutes`) and 5b `4606d65` (orders moved to `modules/orders/`; still uses `productRepository`, `userRepository` and `paymentStrategy` through DI) and 5c `e7ccffe` (gRPC, Socket.IO and MQTT handlers split into `modules/<name>/{grpc,socket,mqtt}.js`, declared by the manifest `transports` field; shared plumbing stays in `core/transports/`; the core -> src exception is gone) are done. Every domain and transport is now in `modules/`. Phase 6 (hardening) is done: boundary rules are errors, MOVED_MODULES derives from the registry, two transport bugs fixed (unauthenticated gRPC streaming hang, `toObject` recursion), stale comments and docs updated.

Enforcement: ESLint reports rules 1-3 as errors while you edit (`eslint.config.js`; rule 1 uses a resolved-path rule, `scripts/eslint-rules/no-require-root-area.js`, so `core/modules/` is not confused with the root `modules/`; the others match literal path text, with the `src/` ban for every module). `__tests__/architecture/boundaries.test.js` resolves real paths, checks rules 1-5 (every rule has an `enforced` flag, all on today) and fails `npm test` / `npm run verify` on a violation. Both exist because ESLint cannot resolve paths and the test is the hard gate (ADR 0006).

## 2. Commands

| Command | Needs |
|---|---|
| `npm run verify` | Nothing external. lint + typecheck + unit and architecture tests. Run before you finish; it must pass. |
| `npm test` | Nothing external. `__tests__/unit` and `__tests__/architecture` only. |
| `npm run test:all` | Docker. Starts `docker-compose.test.yml` (Postgres, Redis, RabbitMQ, Kafka), runs unit + architecture + integration + e2e, tears down. |
| `npm run test:integration:up` / `:down` | Docker. Start / stop the test stack. |
| `npm run test:integration`, `npm run test:e2e` | The test stack running. |
| `npm run gen:module <kebab-name>` | Nothing external. Scaffolds `modules/<name>/`, a unit test and the registry entry (section 4). |
| `npm run db:migrate` / `db:migrate:status` / `db:migrate:undo` | Postgres reachable via `DB_MASTER_*` (`db/config.js`). umzug runner `core/db/migrate.js`: runs `db/migrations` plus `modules/*/migrations`, same `SequelizeMeta` table as before. `undo` reverts one migration. Extra flags: `node core/db/migrate.js up --to <name>` / `--step <n>`. |
| `npm run generate:migration <name>` | Nothing external. Creates a file in `db/migrations` (sequelize-cli). |
| `npm run dev` | `.env` (copy from `.env.example`) plus Postgres, Redis and the other enabled services. |
| `npm run lint`, `npm run typecheck` | Nothing external. Lint covers `app core lib modules src __tests__ scripts`. |
| `npm run scan:agents` | Scans AGENTS.md, CLAUDE.md and skills (also run by the pre-commit hook). |
| LEGACY: `npm run generate:module <name>` | Old scaffolder for the `src/` layer layout. Use `gen:module` for new work. |
| LEGACY: `npm run db:migrate:cli`, `db:migrate:undo:cli` | The previous sequelize-cli migration commands; they only read `db/migrations`. |

Run `npm run verify` locally before pushing; CI/CD pipelines are owned by DevOps and are not part of this repo.

## 3. Conventions

### Mediator contract
Every mediator method: `method(actor, { params, query, body }, ctx)`. `actor` is `{ id, role }` or `null` (public). `ctx` carries `{ jwt }` for token signing. Returns the envelope `{ success, data, message?, pagination? }`. Types: `types/contracts.d.ts`; details: `src/mediators/README.md (LEGACY layout) and `modules/README.md``.

Real example (`modules/orders/mediator.js`; every module uses the same contract in `modules/<name>/mediator.js`):
```js
async cancelOrder(actor, { params: { orderId } = {}, body = {} } = {}) {
  // Owner or admin: loadOrderFor throws ForbiddenError otherwise (NotFoundError if missing)
  await loadOrderFor(actor, orderId, 'Unauthorized to cancel this order');
  const order = await orderService.cancelOrder(orderId, actor.id, body.reason);
  return { success: true, data: order, message: 'Order cancelled successfully' };
}
```
Validate bodies with `await validator.validate(body, '<schemaName>')` when the schema exists (see `createOrder`).

### Errors
Throw subclasses from `core/errors/errors.js`, never a plain `Error`, for client-facing failures. Do not catch just to log; the error hook logs 5xx once.

| Class | Status | Code |
|---|---|---|
| `ValidationError` | 400 | VALIDATION_ERROR |
| `UnauthorizedError` | 401 | UNAUTHORIZED |
| `ForbiddenError` | 403 | FORBIDDEN |
| `NotFoundError` | 404 | NOT_FOUND |
| `ConflictError` | 409 | CONFLICT |
| `AppError(msg, status, code)` | any | any |

`core/http/hooks/error.js` also maps Fastify validation to 400 and Sequelize unique / validation errors to 409 / 400. Anything non-operational returns a generic 500.

### Logging
pino (`core/logger/logger.js`): object first, message second. Do not add `console.*` in `app/`, `core/`, `modules/` or `src/` (the only existing use is the startup service map printed by `src/edge/grpc/service-registry.js`).
```js
logger.error({ err, orderId }, 'Order payment failed');   // right
logger.error('Order payment failed', err);                // wrong
```

### Validation
ajv JSON Schemas in `src/schemas/*.schema.js` (top level only; each file exports `{ schemaName: schema }`).
- The export key must equal the schema's `$id`; names are unique across files (duplicates throw at boot).
- A key ending in `Response` becomes a response serializer (fast-json-stringify); other keys become validators.
- Routes reference schemas as `{ $ref: 'userCreate#' }`; mediators call `validator.validate(body, 'userCreate')`.
- A mediator `<name>.mediator.js` gets its validator from `src/schemas/<name>.schema.js`; a module mediator gets it from the module's own `schemas.js`. gRPC and Socket.IO input is not validated by Fastify, so the mediator must validate bodies.
- Joi schemas in `src/schemas/legacy/` are legacy reference only.

### Config and env
Add every new variable to `.env.example` with a comment. Required variables are checked at boot in `core/config/app.js` (`JWT_SECRET`, `DB_MASTER_*`). Read env in `core/config/*` (or `src/config/*` for module-owned configs not yet moved), not scattered through services.

### Database
Schema changes need a migration: `modules/<name>/migrations` for a module, `db/migrations` for the legacy folder, which still runs (`npm run generate:migration <name>` creates one in `db/migrations`; a module migration is a file named like the generated one, with `up(queryInterface, Sequelize)` and `down`). Then `npm run db:migrate` (umzug, runs both folders). `sequelize.sync` runs only in development, or when `DB_SYNC=true`; never rely on it for other environments. Tests set `DB_SYNC=true` (`__tests__/setup/env.js`).


### Events
In-process bus `core/events/events.js`, registered in DI as `events`. `events.on(name, handler)` returns an unsubscribe function. `events.emit(name, payload)` runs every handler async and isolated (a handler error is logged, never thrown to the publisher). To publish from a transaction use `events.emitAfterCommit(transaction, name, payload)`: it emits after commit, immediately when `transaction` is falsy, and nothing on rollback. Handlers are best-effort (lost if the process stops), so use a direct call when the caller needs a result.
```js
// in a service: take `events` as a factory dep
await sequelize.transaction(async (transaction) => {
  const order = await orderRepository.cancel(id, { transaction });
  events.emitAfterCommit(transaction, 'order.cancelled', { orderId: order.id, userId: order.userId });
});

// in the subscribing module's module.js
subscribe: (events, container) => {
  events.on('order.cancelled', (payload) => container.resolve('notificationService').notify({ userId: payload.userId, type: 'order.cancelled', data: payload }));
},
```
Event names are lower-case dotted `<noun>.<past-verb>`. The payload is plain data (ids, not model instances).

## 4. How to

### Add a module (new feature)
1. Pick a **plural kebab-case** name that matches the URL (`invoices`, `product-categories`): the route prefix defaults to `/api/v1/<name>`. Run `npm run gen:module <name>`.
2. It creates `modules/<name>/` (`index.js`, `module.js`, `routes.js`, `controller.js`, `mediator.js`, `service.js`, `repository.js`, `schemas.js`, `models/`, `migrations/`, `README.md`) and `__tests__/unit/<name>/mediator.test.js`, and adds the name to `modules/registry.js`. It never overwrites existing files and aborts before writing if the registry has an unexpected shape.
3. Edit the model, the migration and `schemas.js` to the real fields (keep them in sync; export key == `$id`; keys ending `Response` are serializers).
4. Replace the generated authz in `mediator.js` with the real role / owner checks.
5. In `module.js` set `dependsOn` for modules you use, `publicRoutes` only if a route must skip auth, and `subscribe` for events. Fill `index.js` with only what other modules need (section 1, rule 3).
6. Extend `__tests__/unit/<name>/mediator.test.js`; add `.env.example` entries for new variables.
7. `npm run db:migrate`, then `npm run verify` (and `npm run test:all` if you touched DB or transport code).
Claude Code skill: `add-module`. Manifest fields and the facade rule: `modules/README.md`.

### Add an endpoint to a module in `modules/<name>/`
1. `schemas.js`: add body / `*Response` schemas.
2. `mediator.js`: add the method with the contract, authz and `validator.validate`.
3. `service.js` (and `repository.js`): the business rule and data access.
4. `controller.js`: translate `request` -> `mediator.method(request.user ?? null, { params, query, body })`, then `reply.send(result)`.
5. `routes.js`: add the route with `schema` and `$ref`s. Public routes: list the exact URL in `publicRoutes` in `module.js`.
6. If it needs a new DI name, add it to `provides` in `module.js` (suffix `Repository` / `Service` / `Mediator` decides the load order).
7. Test in `__tests__/unit/<name>/` (authz allowed + denied, validation) and for new rules; then `npm run verify`.
Claude Code skill: `add-endpoint`.

### Add an endpoint to a domain in `src/`
No domain is left in `src/`. The old procedure is kept under LEGACY in section 8; add endpoints to a module (above).

## 4b. Built-in reusable modules (now in `modules/`)

Use these instead of writing your own. Each has a README with the full details.

| Module | Use it for | API | Docs |
|---|---|---|---|
| Notifications | in-app, email, push, SMS, webhook messages with preferences, retries, fallbacks | `notificationService.notify({ userId \| userIds, type, data, channels?, tenantId? })`, called after the DB commit and best-effort. REST at `/api/v1/notifications`. | `modules/notifications/README.md` |
| Audit log | who did what: automatic trail of every mutating or denied HTTP request, plus domain events | `auditService.record({ actor, action, resourceType, resourceId, before, after, metadata, outcome })`. It is synchronous and never throws, so don't `await` it. Admin REST at `/api/v1/audit`. | `modules/audit/README.md` |
| Products | the catalog that order prices come from | REST at `/api/v1/products` (writes are admin-only) | `modules/products/README.md` |
| Orders | order lifecycle: create (priced from products, stock decremented), pay, ship, deliver, cancel, refund, stats | REST at `/api/v1/orders`; emits `order.*` events | `modules/orders/README.md` |

- **New notification type:** add `modules/notifications/types/<file>.js`; it is auto-discovered. **New channel provider:** add `modules/notifications/providers/<name>.js`. Providers are configured by env; a provider with no config is disabled and never breaks boot.
- **Audit:** take `auditService` as a factory dep in a mediator or service for domain events (status changes, role changes, refunds). For a route, opt out with `config: { audit: false }` or rename with `config: { audit: { action, resourceType } }`. Secrets are redacted automatically; extend the list with `AUDIT_REDACT_KEYS`.
- **Orders** ignore any client `price` or `name` and price items from `products`. An unknown or inactive product gives 400, and insufficient tracked stock gives 409. Cancel or refund of an order that has not shipped (pending/confirmed/processing) puts tracked stock back in the same transaction; shipped, delivered and returned orders are not restocked.
- **Soft-deleted users** keep their email and username, so registering again gives 409. Admins restore an account with `POST /api/v1/users/:userId/restore`.

## 5. Rules for agents

- NEVER delete code, comments, commented-out code, tests or files. Mark obsolete things `// LEGACY: <why>` and leave them in place.
- Keep changes surgical: every changed line traces to the request. Match existing style; do not reformat unrelated code.
- Do not bypass or disable git hooks (`.githooks/`); fix what the hook reports.
- Never commit secrets: `.env`, `*.key`, certs (`src/edge/grpc/certs`), tokens. Only `.env.example` with placeholders.
- Public routes must be declared explicitly: for a module list the exact URL in `publicRoutes` in `module.js`; for a LEGACY route in `src/` set `config: { public: true }` on the route (`PUBLIC_ROUTES` in `modules/auth/hook.js` holds only the kernel URLs: health, metrics, documentation). Every other route requires a Bearer JWT.
- Ownership and role checks live in the mediator, not in controllers or services.
- Every behaviour change needs a test. Bug fixes need a test that fails without the fix.
- New features go in `modules/` (`npm run gen:module`). Never add new code to the `src/` layer folders (`src/services`, `src/mediators`, `src/repositories`, `src/edge`, ...); only edit existing domains there until they move.
- Import another module only through its `index.js`. `core/` never imports `modules/` or `app/`; `modules/` never imports `app/`.
- Keep existing code in place. Moving a file leaves a one-line shim marked `// LEGACY: moved to <path>` at the old path (ADR 0008).
- Run `npm run verify` before you finish; it must pass.
- Treat `// LEGACY:` code as reference only, not as current behaviour.

## 6. Where things are

| Path | Purpose |
|---|---|
| `app/app.js`, `app/server.js` | Fastify app composition and process boot |
| `core/` | Kernel: `config`, `constants`, `db`, `di`, `discovery`, `errors`, `events`, `http/hooks`, `logger`, `modules`, `monitoring`, `transports`, `validation` |
| `core/errors/errors.js` | `AppError` and subclasses |
| `core/logger/logger.js` | pino logger |
| `core/validation/{ajv,validator,schemas,fast-json}.js` | Shared ajv instance (do not create your own), validator, schema registry |
| `core/di/loader.js` | Container and loader (loads `src/` by file name, then the registered modules in `dependsOn` order) |
| `core/discovery/discovery.js` | Route and schema discovery for `src/` and `modules/` |
| `core/modules/{manifest,modules}.js` | Manifest validation / ordering, and the cached list of enabled modules |
| `core/events/events.js` | Event bus |
| `core/db/{base-repository,models,migrate}.js` | Base repository helper, model loading and dev-only sync, umzug runner |
| `core/monitoring/` | Health routes and Prometheus metrics |
| `core/transports/{grpc,socketio,mqtt}` | Transport servers / client plus the shared plumbing (auth middleware, `helpers.js`, socket subscriptions / presence / chat / pub-sub bridge, MQTT device / health / `$SYS` handlers and the alert store). Domain handlers are in `modules/<name>/{grpc,socket,mqtt}.js` |
| `modules/<name>/{grpc,socket,mqtt}.js` | Per-module transport handlers, declared by the manifest `transports` field (`modules/README.md`). The `.proto` and certs stay in `src/edge/grpc/` |
| `lib/` | Pure helpers |
| `modules/registry.js`, `modules/<name>/` | Enabled modules and their code |
| `src/` | LEGACY layout (see below) |
| `db/migrations`, `db/seeders`, `db/config.js` | Legacy-folder migrations (still run), seeds, connection config |
| `__tests__/{unit,integration,e2e,architecture,helpers,setup}` | Unit and architecture tests need no infra; integration and e2e need the test stack |
| `types/contracts.d.ts` | Actor, MediatorInput, Envelope, `ModuleManifest`, `EventBus` types (checked by `npm run typecheck`) |
| `scripts/gen-module.js` | Module generator (`gen:module`) |
| `scripts/generate-module.js` | LEGACY generator for the `src/` layout |
| `scripts/dev` | Manual dev scripts (not part of the app or tests) |
| `docs/modular-architecture/` | Phase 1 research and `adr/` decision records |
| `docs/planning.md` | Planning notes |

## 7. Gotchas

- JWT tokens must carry `iss` and `aud` (`JWT_ISSUER`, `JWT_AUDIENCE`); verification requires both claims.
- gRPC loads TLS certs from `GRPC_CERT_DIR` (default `src/edge/grpc/certs`). In production a cert load failure throws and the server does not start; outside production it falls back to insecure. Generate dev certs with `scripts/gen-grpc-certs.sh`.
- `PAYMENT_SIMULATION` must be `'true'` or payment processing returns 501 (the gateways are simulations). Tests set it.
- Swagger is off in production unless `SWAGGER_ENABLED=true`; on elsewhere by default.
- Socket.IO main namespace accepts anonymous sockets, but they can only call `login` and `register`.
- The auth hook (`modules/auth/hook.js`, exported by `modules/auth`; `src/hooks/auth.hook.js` is a LEGACY shim) looks up the user on every request and rejects non-`active` accounts (403).
- Mediators are built with the schemas of the file with the same name; a schema used by a mediator must live in `src/schemas/<mediator>.schema.js`.
- Route files must be named `*.routes.js` at the top of `src/edge/http/routes`; schema files `*.schema.js` at the top of `src/schemas` (subfolders such as `legacy/` are ignored).
- `base.repository.js` is a shared helper, not an injectable module.
- Money fields use `multipleOf: 0.01`. The shared ajv instance sets `multipleOfPrecision`, so values like 19.99 validate; keep using `src/utils/ajv.js` and don't create your own Ajv instance.
- The `redis`, `lodash` and `dayjs` dependencies are installed but unused. Use `ioredis` through `src/config/cache.config.js` for Redis, and native JS for the rest.
- The audit retention worker deletes old partitions only when `AUDIT_RETENTION_DROP=true`; the default only logs what it would drop.
- `infrastructure/legacy/` holds the old MySQL compose stack and a duplicate prometheus config, kept for reference only. `infrastructure/nginx.conf` is the real reverse proxy; run the app behind it with `TRUST_PROXY=1`.
- A module's `name` must equal its folder name and be kebab-case; a missing file listed in `module.js`, an unknown `dependsOn`, a cycle, or a DI name already used (also by `src/`) fails at boot.

## 8. Legacy layout (domains not yet moved)

<details>
<summary>Legacy layout (LEGACY reference: no domain is left in src/)</summary>

LEGACY: before the modular layout, dependencies were wired by `src/di/loader.js` (auto-loads by file name) and routes, schemas and models were auto-discovered by `src/utils/discovery.js`. Both paths are now shims of `core/di/loader.js` and `core/discovery/discovery.js`, which still load `src/` this way (plus the registered modules). The `src/` layers:

```
transport (src/edge/{http,grpc,socketio,mqtt})
  -> mediator    (src/mediators)
  -> service     (src/services)
  -> repository  (src/repositories)
  -> model       (src/models)
```

### Auto-discovery naming (src/)
| Kind | File | Export / contract |
|---|---|---|
| Route | `src/edge/http/routes/<plural>.routes.js` | async Fastify plugin; mounted at `/api/v1/<plural>`; optional `module.exports.meta = { tag, description, prefix }` |
| Controller | `src/edge/http/controllers/<name>.controller.js` | Resolves `<name>Mediator` from `request.server.container` |
| Mediator | `src/mediators/<name>.mediator.js` | `create<Name>Mediator(deps)`; registered as `<name>Mediator` |
| Service | `src/services/<name>.service.js` | `create<Name>Service(deps)`; registered as `<name>Service` |
| Repository | `src/repositories/<name>.repository.js` | `create<Name>Repository(deps)`; registered as `<name>Repository` |
| Strategy | `src/strategies/<name>.strategy.js` | `create<Name>Strategy(deps)` |
| Model | `src/models/<name>.model.js` | `(sequelize) => Model`; optional `fn.associate(models)`, `fn.dependsOn = ['Parent']` |
| Schema | `src/schemas/<name>.schema.js` | `{ key: schema }`, key == `$id` |

`<Name>` is the file name with the first letter capitalised. `deps` is the DI container contents (other services, repositories, `models`, `cache`, `validator`, `logger`). A file that lacks the matching `create...` export is skipped with a warning.


### LEGACY: add a module with `generate:module`
1. `npm run generate:module <name>` (e.g. `widget`, `product-category`). Creates route, controller, mediator, service, repository, model, schema, migration and a unit test; never overwrites existing files.
2. Edit the model, migration and schema to the real fields (keep them in sync).
3. Replace the generated authz in the mediator with the real rules.
4. Extend `__tests__/unit/mediators/<name>.mediator.test.js`.
5. `npm run db:migrate`, then `npm run verify` (and `npm run test:all` if you touched DB or transport code).
Claude Code skill: `add-module`.

### LEGACY: add an endpoint to an existing src/ module
1. Schema: add body / `*Response` schemas to `src/schemas/<name>.schema.js`.
2. Mediator: add the method with the contract, authz and `validator.validate`.
3. Service (and repository) method for the business rule and data access.
4. Controller: translate `request` -> `mediator.method(request.user ?? null, { params, query, body })`, then `reply.send(result)`.
5. Route in `src/edge/http/routes/<plural>.routes.js` with `schema` and `$ref`s. If it must be public, see section 5.
6. Other transports (gRPC `src/edge/grpc`, Socket.IO `src/edge/socketio`) only if requested; they call the same mediator method.
7. Test in `__tests__/unit/mediators/` (authz allowed + denied, validation) and `__tests__/unit/services/` for new rules; then `npm run verify`.
Claude Code skill: `add-endpoint`.

### LEGACY: add an endpoint to a domain still in `src/` (no domains are left; kept for reference)
1. Schema: add body / `*Response` schemas to `src/schemas/<name>.schema.js`.
2. Mediator `src/mediators/<name>.mediator.js`, then service / repository methods.
3. Controller `src/edge/http/controllers/<name>.controller.js`, route in `src/edge/http/routes/<plural>.routes.js`. Public: set `config: { public: true }` on the route.
4. Other transports (gRPC `src/edge/grpc`, Socket.IO `src/edge/socketio`) only if requested; they call the same mediator method.
5. Test in `__tests__/unit/mediators/` and `__tests__/unit/services/`; then `npm run verify`.
Do not create new domains in `src/`; do not add new files to the `src/` layer folders.

### LEGACY: where things were
| Path | Purpose |
|---|---|
| `src/edge/{http,grpc,socketio,mqtt}` | Transports (routes, controllers, handlers, protos) |
| `src/mediators` | Use-case layer + `README.md` contract |
| `src/services`, `src/repositories`, `src/strategies` | Business logic, data access, pluggable strategies (payment, notification) |
| `src/models` | Sequelize models; `index.js` sets up models and the dev-only sync |
| `src/schemas` | ajv schemas; `legacy/` holds old Joi schemas |
| `src/hooks` | Fastify hooks: auth, error, logging, validation |
| `src/di` | Container and auto-loader |
| `src/utils` | `errors.js`, `logger.js`, `discovery.js`, `validator.js`, `constants.js` |
| `src/config` | app, cache, database, queue config |
| `db/migrations`, `db/seeders`, `db/config.js` | sequelize-cli migrations, seeds, connection config |
| `__tests__/{unit,integration,e2e,architecture,helpers,setup}` | Unit tests need no infra; integration and e2e need the test stack |
| `types/contracts.d.ts` | Actor, MediatorInput, Envelope types (checked by `npm run typecheck`) |
| `scripts/generate-module.js` | Module generator |
| `scripts/dev` | Manual dev scripts (not part of the app or tests) |
| `docs/` | Planning notes |

</details>
