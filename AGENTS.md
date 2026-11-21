# AGENTS.md

Instructions for AI coding agents and humans working in this repo. Source of truth; CLAUDE.md imports it.

## 1. What this is

Node.js (>=20, CommonJS) service framework: Fastify 5, Sequelize/Postgres (master + replica), Redis, RabbitMQ, Kafka, gRPC, Socket.IO, MQTT.
Dependencies are wired by `src/di/loader.js` (auto-loads by file name); routes, schemas and models are auto-discovered by `src/utils/discovery.js`.

```
transport (src/edge/{http,grpc,socketio,mqtt})
  -> mediator    (src/mediators)     use case: authorization, input validation, envelope
  -> service     (src/services)      business invariants, transactions, side effects
  -> repository  (src/repositories)  data access, caching
  -> model       (src/models)        Sequelize definition
```

| Layer | Belongs | Must NOT |
|---|---|---|
| Transport | Translate request -> `(actor, { params, query, body }, ctx)`, send the envelope back | Authz, business logic, `request` objects passed down |
| Mediator | Authz (role / owner checks), `validator.validate`, envelope | Touch `request`/`reply`, SQL/models |
| Service | State transitions, uniqueness, totals, transactions, events | Take an actor, check roles, see `request` |
| Repository | Queries, cache | Business rules |

User-facing transports (HTTP, gRPC, Socket.IO) call mediators only, never services. MQTT and jobs are trusted system paths and may call services directly.

## 2. Commands

| Command | Needs |
|---|---|
| `npm run verify` | Nothing external. lint + typecheck + unit tests. Run before you finish; it must pass. |
| `npm test` | Nothing external. Unit tests only (`tests/unit`). |
| `npm run test:all` | Docker. Starts `docker-compose.test.yml` (Postgres, Redis, RabbitMQ, Kafka), runs unit + integration + e2e, tears down. |
| `npm run test:integration:up` / `:down` | Docker. Start / stop the test stack. |
| `npm run test:integration`, `npm run test:e2e` | The test stack running. |
| `npm run generate:module <name>` | Nothing external. Scaffolds a module (see section 4). |
| `npm run db:migrate` | Postgres reachable via `DB_MASTER_*`. Uses `db/config.js`. |
| `npm run generate:migration <name>` | Nothing external. |
| `npm run dev` | `.env` (copy from `.env.example`) plus Postgres, Redis and the other enabled services. |
| `npm run lint`, `npm run typecheck` | Nothing external. |

Run `npm run verify` locally before pushing; CI/CD pipelines are owned by DevOps and are not part of this repo.

## 3. Conventions

### Mediator contract
Every mediator method: `method(actor, { params, query, body }, ctx)`. `actor` is `{ id, role }` or `null` (public). `ctx` carries `{ jwt }` for token signing. Returns the envelope `{ success, data, message?, pagination? }`. Types: `types/contracts.d.ts`; details: `src/mediators/README.md`.

Real example (`src/mediators/order.mediator.js`):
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
Throw subclasses from `src/utils/errors.js`, never a plain `Error`, for client-facing failures. Do not catch just to log; the error hook logs 5xx once.

| Class | Status | Code |
|---|---|---|
| `ValidationError` | 400 | VALIDATION_ERROR |
| `UnauthorizedError` | 401 | UNAUTHORIZED |
| `ForbiddenError` | 403 | FORBIDDEN |
| `NotFoundError` | 404 | NOT_FOUND |
| `ConflictError` | 409 | CONFLICT |
| `AppError(msg, status, code)` | any | any |

`src/hooks/error.hook.js` also maps Fastify validation to 400 and Sequelize unique / validation errors to 409 / 400. Anything non-operational returns a generic 500.

### Logging
pino (`src/utils/logger.js`): object first, message second. Do not add `console.*` in `src/` (the only existing use is the startup service map printed by `src/edge/grpc/service-registry.js`).
```js
logger.error({ err, orderId }, 'Order payment failed');   // right
logger.error('Order payment failed', err);                // wrong
```

### Validation
ajv JSON Schemas in `src/schemas/*.schema.js` (top level only; each file exports `{ schemaName: schema }`).
- The export key must equal the schema's `$id`; names are unique across files (duplicates throw at boot).
- A key ending in `Response` becomes a response serializer (fast-json-stringify); other keys become validators.
- Routes reference schemas as `{ $ref: 'userCreate#' }`; mediators call `validator.validate(body, 'userCreate')`.
- A mediator `<name>.mediator.js` gets its validator from `src/schemas/<name>.schema.js`. gRPC and Socket.IO input is not validated by Fastify, so the mediator must validate bodies.
- Joi schemas in `src/schemas/legacy/` are legacy reference only.

### Config and env
Add every new variable to `.env.example` with a comment. Required variables are checked at boot in `src/config/app.config.js` (`JWT_SECRET`, `DB_MASTER_*`). Read env in `src/config/*`, not scattered through services.

### Database
Schema changes need a migration in `db/migrations` (`npm run generate:migration <name>`, then `npm run db:migrate`). `sequelize.sync` runs only in development, or when `DB_SYNC=true`; never rely on it for other environments. Tests set `DB_SYNC=true` (`tests/setup/env.js`).

### Auto-discovery naming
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

## 4. How to

### Add a module
1. `npm run generate:module <name>` (e.g. `widget`, `product-category`). Creates route, controller, mediator, service, repository, model, schema, migration and a unit test; never overwrites existing files.
2. Edit the model, migration and schema to the real fields (keep them in sync).
3. Replace the generated authz in the mediator with the real rules.
4. Extend `tests/unit/mediators/<name>.mediator.test.js`.
5. `npm run db:migrate`, then `npm run verify` (and `npm run test:all` if you touched DB or transport code).
Claude Code skill: `add-module`.

### Add an endpoint to an existing module
1. Schema: add body / `*Response` schemas to `src/schemas/<name>.schema.js`.
2. Mediator: add the method with the contract, authz and `validator.validate`.
3. Service (and repository) method for the business rule and data access.
4. Controller: translate `request` -> `mediator.method(request.user ?? null, { params, query, body })`, then `reply.send(result)`.
5. Route in `src/edge/http/routes/<plural>.routes.js` with `schema` and `$ref`s. If it must be public, see section 5.
6. Other transports (gRPC `src/edge/grpc`, Socket.IO `src/edge/socketio`) only if requested; they call the same mediator method.
7. Test in `tests/unit/mediators/` (authz allowed + denied, validation) and `tests/unit/services/` for new rules; then `npm run verify`.
Claude Code skill: `add-endpoint`.

## 4b. Built-in reusable modules

Use these instead of writing your own. Each has a README with the full details.

| Module | Use it for | API | Docs |
|---|---|---|---|
| Notifications | in-app, email, push, SMS, webhook messages with preferences, retries, fallbacks | `notificationService.notify({ userId \| userIds, type, data, channels?, tenantId? })`, called after the DB commit and best-effort. REST at `/api/v1/notifications`. | `src/notifications/README.md` |
| Audit log | who did what: automatic trail of every mutating or denied HTTP request, plus domain events | `auditService.record({ actor, action, resourceType, resourceId, before, after, metadata, outcome })`. It is synchronous and never throws, so don't `await` it. Admin REST at `/api/v1/audit`. | `src/audit/README.md` |
| Products | the catalog that order prices come from | REST at `/api/v1/products` (writes are admin-only) | generated module, `src/mediators/product.mediator.js` |

- **New notification type:** add `src/notifications/types/<file>.js`; it is auto-discovered. **New channel provider:** add `src/notifications/providers/<name>.js`. Providers are configured by env; a provider with no config is disabled and never breaks boot.
- **Audit:** take `auditService` as a factory dep in a mediator or service for domain events (status changes, role changes, refunds). For a route, opt out with `config: { audit: false }` or rename with `config: { audit: { action, resourceType } }`. Secrets are redacted automatically; extend the list with `AUDIT_REDACT_KEYS`.
- **Orders** ignore any client `price` or `name` and price items from `products`. An unknown or inactive product gives 400, and insufficient tracked stock gives 409.
- **Soft-deleted users** keep their email and username, so registering again gives 409. Admins restore an account with `POST /api/v1/users/:userId/restore`.

## 5. Rules for agents

- NEVER delete code, comments, commented-out code, tests or files. Mark obsolete things `// LEGACY: <why>` and leave them in place.
- Keep changes surgical: every changed line traces to the request. Match existing style; do not reformat unrelated code.
- Do not bypass or disable git hooks (`.githooks/`); fix what the hook reports.
- Never commit secrets: `.env`, `*.key`, certs (`src/edge/grpc/certs`), tokens. Only `.env.example` with placeholders.
- Public routes must be declared explicitly: add the registered route URL to `PUBLIC_ROUTES` in `src/hooks/auth.hook.js`, or set `config: { public: true }` on the route. Every other route requires a Bearer JWT.
- Ownership and role checks live in the mediator, not in controllers or services.
- Every behaviour change needs a test. Bug fixes need a test that fails without the fix.
- Run `npm run verify` before you finish; it must pass.
- Treat `// LEGACY:` code as reference only, not as current behaviour.

## 6. Where things are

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
| `tests/{unit,integration,e2e,helpers,setup}` | Unit tests need no infra; integration and e2e need the test stack |
| `types/contracts.d.ts` | Actor, MediatorInput, Envelope types (checked by `npm run typecheck`) |
| `scripts/generate-module.js` | Module generator |
| `scripts/dev` | Manual dev scripts (not part of the app or tests) |
| `docs/` | Planning notes |

## 7. Gotchas

- JWT tokens must carry `iss` and `aud` (`JWT_ISSUER`, `JWT_AUDIENCE`); verification requires both claims.
- gRPC loads TLS certs from `GRPC_CERT_DIR` (default `src/edge/grpc/certs`). In production a cert load failure throws and the server does not start; outside production it falls back to insecure. Generate dev certs with `scripts/gen-grpc-certs.sh`.
- `PAYMENT_SIMULATION` must be `'true'` or payment processing returns 501 (the gateways are simulations). Tests set it.
- Swagger is off in production unless `SWAGGER_ENABLED=true`; on elsewhere by default.
- Socket.IO main namespace accepts anonymous sockets, but they can only call `login` and `register`.
- The auth hook looks up the user on every request and rejects non-`active` accounts (403).
- Mediators are built with the schemas of the file with the same name; a schema used by a mediator must live in `src/schemas/<mediator>.schema.js`.
- Route files must be named `*.routes.js` at the top of `src/edge/http/routes`; schema files `*.schema.js` at the top of `src/schemas` (subfolders such as `legacy/` are ignored).
- `base.repository.js` is a shared helper, not an injectable module.
- Money fields use `multipleOf: 0.01`. The shared ajv instance sets `multipleOfPrecision`, so values like 19.99 validate; keep using `src/utils/ajv.js` and don't create your own Ajv instance.
- The `redis`, `lodash` and `dayjs` dependencies are installed but unused. Use `ioredis` through `src/config/cache.config.js` for Redis, and native JS for the rest.
- The audit retention worker deletes old partitions only when `AUDIT_RETENTION_DROP=true`; the default only logs what it would drop.
- `infrastructure/legacy/` holds the old MySQL compose stack and a duplicate prometheus config, kept for reference only. `infrastructure/nginx.conf` is the real reverse proxy; run the app behind it with `TRUST_PROXY=1`.
