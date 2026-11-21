# Modular architecture: Phase 1 research

> **Status (updated 2026-11-21)**
> - Phase 1 (research): done. This document; decisions recorded in `docs/modular-architecture/adr/`.
> - Phase 2 (foundations): done. 2a `c891ab3` (kernel in `core/`, entry points in `app/`, `__tests__/`, LEGACY shims in `src/`); 2b `58d845a` (module manifests, registry, event bus, umzug, boundaries, `gen:module`); 2c (documentation: ADRs, AGENTS.md, skills, module READMEs; this change, commit hash assigned when committed).
> - Phase 3 (pilot leaf modules): done. 3a `042dc07` (audit), 3b `9308781` (products).
> - Phase 4 (platform modules): done. 4a `b7f9329` (notifications; orders emit events), 4b `97dc7b3` (payments).
> - Phase 5 (core domains): done. 5a `46f91ad` (users + auth), 5b `4606d65` (orders), 5c `e7ccffe` (gRPC, Socket.IO and MQTT handlers split per module).
> - Phase 6 (hardening and docs): done (commit hash assigned when committed). ESLint boundary rules at error level, `MOVED_MODULES` derived from the registry, two transport bug fixes, stale docs updated. Not done here: the HTML guide refresh beyond this status, optional outbox (ADR 0004 says later), and approval to remove LEGACY shims (decision 7); see `docs/modular-architecture/adr/0008-legacy-shims-and-deletion-policy.md`.
>
> The text below is the original phase 1 research, kept as written. Where it says "no code has moved yet" or describes target paths, the status above and `AGENTS.md` describe the current state.

Status: **research, for review**. No code has moved yet.
Branch: `feature/modular-architecture`. Date: 2026-11-21.

## 1. Goal

Turn the boilerplate from a **layer-first** layout (all routes in one folder, all services in another, ...) into a **modular monolith**:

- **Self-contained modules.** Each domain is one folder that owns its HTTP routes, mediator, service, repository, models, schemas, migrations, transport handlers and tests.
- **Fast to create.** Adding or changing a module touches one folder plus one registry line. That matters for humans and for AI agents working in parallel.
- **Reusable.** Platform modules (`notifications`, `audit`, ...) can be copied into another project as one folder.
- **One deployable.** It stays a single process with one database. This is not microservices.

## 2. What `next-boiler-plate` does (the model we mirror)

Source: `origin/feature/modular-architecture` of `next-boiler-plate`, read on 2026-11-21.

| Concern | next-boiler-plate | Notes |
|---|---|---|
| Module layout | `modules/<name>/` with file-per-concern: `endpoints`, `api`, `keys`, `hooks`, `store`, `schemas`, `routes`, `messages/`, `components/` | Flat files, no repository classes |
| Public API | `modules/<name>/index.ts` **facade**. Everything outside imports only from it; explicit named exports, no `export *` | Doc comment on every facade |
| Boundary enforcement | **ESLint only** (`--max-warnings=0`). `no-restricted-imports` pattern `**/modules/*/*`; `import/no-restricted-paths` zones **generated from `readdirSync('modules')`** with `except: ['./index.ts']`; `import/no-cycle` | No dependency-cruiser, no architecture tests: "lint is the architecture test" |
| Shared kernel | `core/` (config, http client, logger, routing, session events, ...) and `lib/` (pure helpers). **core/lib must never import modules** | Each restricted primitive (`fetch`, `console`) has one allowed home file |
| Composition | `modules/registry.ts` is the composition root; each module exports plain-data `routes.ts`. "Registering a module's routes here is the only wiring a new module needs" | No feature flags; disable a module by removing it from the registry |
| Cross-module | Facade imports only. Decoupling through a tiny event bus in `core/session/events.ts` (`onSessionEvent` / `emitSessionEvent`) | Pages compose modules; modules never import `app/` |
| Generator | `npm run gen:module <kebab-name>`: scaffolds from the worked example module and regex-patches the registry (aborts if its shape changed) | |
| Tests | Centralized in `__tests__/`, not colocated; tests may reach inside modules (lint exemption); coverage ratchet | |
| Agent support | `CLAUDE.md` rules ("where code and this file disagree, the code wins"), `.claude/handbook/`, skills (`feature` orchestrator), agents with **"files you own" lanes** so parallel agents don't collide | |
| Migration order used | (1) extract `core/` → (2) group features into modules behind facades → (3) registry → (4) lint enforcement → (5) generator → (6) docs and skills → (7) audit hardening | One commit or PR per step |

Their principle, which we adopt: **"Every rule must be machine-enforced; a rule that lives only in prose is broken by the first person who has not read it."**

## 3. Current state of this codebase

### 3.1 Domains and where they live today

Every domain is spread across about 8 layer folders:

| Domain | Files today | Migration | Transports |
|---|---|---|---|
| auth | route, controller, mediator, service. **No own schema file**: its schemas live in `user.schema.js` via `SCHEMA_ALIASES = { auth: 'user' }` | none | gRPC `AuthService`, socket `login`/`register`, `auth.hook.js`, socket and gRPC auth middleware |
| users | route, controller, mediator, service, repository, model, schema (+ legacy Joi) | `create-users` | gRPC `UserService`, socket user events |
| orders | route, controller, mediator, service, repository, model, schema (+ legacy Joi) | `create-orders` | gRPC `OrderService` (2 streams), socket order events, MQTT `handleOrderMessage` |
| products | route, controller, mediator, service, repository, model, schema | `create-products` | none |
| notifications | route, controller, mediator, service (+ legacy facade), repository, **4 models**, schema, strategy (+ legacy), `src/notifications/*` core, providers, types, config | `create-notifications` (4 tables) | socket mark-read, MQTT alerts |
| audit | route, controller, mediator, service, repository, model, schema, `src/audit/*` lib, config, hook, 2 scripts | `create-audit-events` (partitioned) | none |
| payments | `strategies/payment.strategy.js` only (used by orders) | none | none |
| health/monitoring | `src/monitoring/*`, wired directly in `app.js` | none | none |

### 3.2 Module dependency matrix

Read each row as "the module on the left depends on the module in the column".

| from \ to | auth | users | orders | products | notifications | audit | payments |
|---|---|---|---|---|---|---|---|
| **auth** | | repository | | | | service (optional) | |
| **users** | | | | | | service (optional) | |
| **orders** | | repository + model association `Order.belongsTo(User)` + query `include: user` | | repository, **row lock inside the order transaction** (stock) | strategy (hard dependency, 5 calls) | service (optional) | strategy |
| **products** | | | | | | service (optional) | |
| **notifications** | | model associations + FK `users.id` | order templates (`types/orders.js`) | | | | |
| **audit** | | | | | | | |

Findings:

- **No dependency cycles at the DI level.** The graph is acyclic.
- **`users` is the hub.** Orders and notifications reference it through FKs, associations and the repository. This is normal for an identity module, and it should be an explicit, documented exception.
- **`audit` and `notifications` are platform modules.** Many modules depend on them. Audit is already optional (no-op default); notifications is a hard dependency of orders.
- **Content-level coupling:** order notification templates live inside notifications (`types/orders.js`). In a modular layout the orders module registers its own notification types.
- **Kernel code that knows about domains:** `auth.hook.js` has a central `PUBLIC_ROUTES` list and uses `userRepository`; `validation.hook.js` has a central route → schema map; `audit.hook.js` derives the resource type from the URL.

### 3.3 Shared infrastructure (becomes `core/`)

- **Config and data:** `config/{app,cache,database,queue}.config.js`, `models/index.js` (init and sync).
- **Utilities:** `utils/{logger,errors,constants,ajv,fastJson,validator,discovery}.js` and `validator/index.js`.
- **DI:** `di/*`.
- **Shared helper:** `repositories/base.repository.js`.
- **Cross-cutting hooks:** error, logging, validation.
- **App and transports:** `app.js`, `server.js`, the gRPC, Socket.IO and MQTT server/middleware plumbing, and `monitoring/*`.
- **Types:** `types/contracts.d.ts`.

`audit.config.js` and `notifications.config.js` belong to their modules.

### 3.4 Mechanisms that assume the layer layout (must change)

| Mechanism | Assumes today |
|---|---|
| `src/di/loader.js` | Fixed layer order (config, utils, models, validators, strategies, repositories, services, mediators); scans one folder per layer by suffix. Global names `${name}${Suffix}`; dependencies implicit (`resolveAll()`) |
| `src/utils/discovery.js` | Top-level `src/edge/http/routes`, `src/schemas`, `src/models`. Route prefix comes from the file name |
| `src/models/index.js` | One models folder; sync order from `belongsTo` + `dependsOn` |
| Hooks | Central `PUBLIC_ROUTES` (auth.hook) and central schema map (validation.hook) |
| `scripts/generate-module.js` | Writes files into the layer folders with relative `require` depths |
| `.sequelizerc` | **One** `migrations-path` (sequelize-cli supports only one folder) |
| Jest, scripts, tests | `tests/{unit,integration,e2e}`; 28 test files with relative `src/...` requires |
| gRPC | One `handlers.js` (392 lines, 3 services) and one `service.proto` (232 lines) |
| Socket.IO | One `handlers.js` (558 lines: auth, user, order, notifications, chat, presence) |
| MQTT | One `handlers.js` (orders, notifications, device topics) |
| Docs | `AGENTS.md`, `.claude/skills/*`, module READMEs: all describe layer paths |

### 3.5 Hard parts and risks

1. **Model associations across modules.** `Order.associate` also adds `User.hasMany(Order)`, and the notification models do the same on `User`. A module mutates another module's model. Sync order depends on `dependsOn`.
2. **One transaction across two modules.** Creating an order locks and decrements product stock inside the order transaction. This must keep working, so orders calls the products public API and passes the transaction through.
3. **Global DI names.** Transports and hooks resolve `orderService` etc. by string, and collisions would be silent.
4. **Mixed transport files.** gRPC protos share messages across services (`User`, `Address`), and wire names such as `CancleOrder*` (a typo) must not change.
5. **LEGACY blocks must move with their code.** The rule is "never delete" (e.g. `di/loader.js` is 624 lines, much of it commented legacy).
6. **Cross-module tests.** `domain-events.test.js`, `socketio.test.js` and `order.flow.test.js` span modules.
7. **Migrations.** One timestamped sequence with FKs into `users`; ordering must be preserved.

## 4. Best practices (research summary)

Sources are listed in section 10. Links marked *unverified* were cited from background knowledge and not re-checked in this phase.

- **Module = bounded context with a public surface.** Others never `require` its internals; there is one entry point.
- **Data ownership.** Each module owns its tables. Other modules don't query or join them; they read through the public API, or through a copy kept current by events.
  - Exception: an FK to a stable core table (e.g. `users.id`) is acceptable if documented.
  - Test of a real boundary: could the module move to its own schema or service?
- **Fastify.** Each module is an **encapsulated plugin** registered with a prefix. Hooks, decorators and routes stay inside it. `fastify-plugin` is used only for shared infrastructure (db, auth, error handler). Shared schemas are added once in core, and module schema `$id`s should be unique (prefix new ones).
- **Boundary enforcement in JS.**
  - ESLint `no-restricted-imports` / `import/no-restricted-paths` / `import/no-cycle`, which is what next-boiler-plate uses.
  - Alternatives: dependency-cruiser (strong for CommonJS, supports baselines) and eslint-plugin-boundaries.
  - Start warn-only, then switch to errors module by module.
- **Communication between modules.**
  - Sync calls through the other module's public API, one direction only.
  - In-process domain events through a small event bus in core (publisher defines the event names; subscribers register in their own manifest; handlers never throw into the publisher).
  - A transactional outbox to RabbitMQ or Kafka when the event must survive a crash.
- **Migrations per module.** sequelize-cli supports only one folder. The usual answer is an **Umzug** runner (the library sequelize-cli itself uses) with a glob `modules/*/migrations/*.js`, sorted by timestamp, stored in the same `SequelizeMeta` table so existing databases keep working.
- **DI.** The gain is a **module manifest** (`name`, `dependsOn`, `exports`, routes, events, migrations), not a new library. NestJS `@Module({ imports, providers, exports })` is the reference pattern; Awilix is optional.
- **Testing.**
  - Per-module unit tests, plus integration tests that boot only that module with fakes for the others.
  - Contract tests (schema fixtures) for each public API and event.
  - A whole-app test that also runs the boundary rules.
- **Migration from layers.**
  - Strangler approach: one module per PR, starting with **leaf modules**; keep the suite green at every step; `git mv` to keep history.
  - Leave re-export shims at the old paths until nothing imports them.

## 5. Recommended approach

### 5.1 Target structure (same names as next-boiler-plate)

The top-level folder names, the role-named files inside a module, the registry, tests in `__tests__/` and the `gen:module` script all match next-boiler-plate exactly. Only backend-specific parts are added (`module.js` manifest, `migrations/`, transport handlers).

```
app/                       composition: app.js (builds Fastify, mounts modules), server.js (boot/shutdown)
                           rule (same as next): modules never import app/
core/                      shared kernel; must never import modules/ or app/
  config/env.js            config/<area>.js (database, cache, queue)
  db/  cache/  queue/  di/  http/ (error, logging and auth plugins)
  events/events.js         in-process event bus
  validation/ (ajv, fast-json)   logger/logger.js   errors/errors.js
  transports/ (grpc server, socket.io server, mqtt client)   monitoring/
lib/                       pure helpers with no app state (csv, diff, hash, redact, ...)
modules/
  registry.js              composition root: the list of enabled modules
  orders/
    index.js               PUBLIC facade: the only file other modules may import
    module.js              manifest (backend addition): { name, dependsOn, exports, publicRoutes, events, grpc, socket, mqtt }
    routes.js              Fastify plugin (routes + schema refs)
    controller.js          transport → (actor, { params, query, body })
    mediator.js            use case: authorization, validation, envelope (contract unchanged)
    service.js             business rules, transactions
    repository.js
    schemas.js             ajv JSON schemas
    models/order.js        one file per model, kebab-case (models/notification-delivery.js)
    migrations/            timestamped, as today
    grpc/orders.proto  grpc/handlers.js  socket.js  mqtt.js      (only if used)
    notification-types.js  types this module sends (registered with notifications)
    README.md              public API, events, env vars
__tests__/                 central, like next-boiler-plate
  unit/<module>/*.test.js  integration/<module>/*.test.js  e2e/*.test.js  helpers/  setup/
scripts/gen-module.js      npm run gen:module <name>
docs/
```

Modules: `auth`, `users`, `orders`, `products`, `payments`, `notifications`, `audit`, plus `health` (or keep health in `core/monitoring`).

### 5.1a Naming conventions (copied from next-boiler-plate)

| What | next-boiler-plate | node-boiler-plate |
|---|---|---|
| Feature folder | `modules/<name>/` (`auth`, `posts`) | `modules/<name>/` (`auth`, `orders`, `products`, ...) |
| Shared kernel | `core/<concern>/<file>` (`core/http/client.ts`, `core/logger/logger.ts`) | `core/<concern>/<file>` (`core/db/database.js`, `core/logger/logger.js`) |
| Pure helpers | `lib/<area>/<file>` | `lib/<area>/<file>` |
| Composition | `app/` composes modules; modules never import `app/` | `app/` holds `app.js` + `server.js`; modules never import `app/` |
| Registry | `modules/registry.ts` | `modules/registry.js` |
| Facade | `modules/<name>/index.ts` | `modules/<name>/index.js` |
| Files in a module | role names, no module prefix: `api.ts`, `routes.ts`, `schemas.ts`, `hooks.ts`, `store.ts` | role names, no module prefix: `routes.js`, `controller.js`, `mediator.js`, `service.js`, `repository.js`, `schemas.js` |
| Multi-word files | kebab-case (`auth-flow.ts`, `form-errors.ts`) | kebab-case (`notification-types.js`, `models/notification-delivery.js`) |
| Constants | `<module>Routes`, `<module>Keys` | `<module>Routes`; DI names stay as today (`orderService`) so callers don't break |
| Tests | `__tests__/unit/…`, `__tests__/components/…` (central) | `__tests__/unit/<module>/…`, `__tests__/integration/<module>/…`, `__tests__/e2e/…` (central) |
| Generator | `npm run gen:module <kebab-name>` → `scripts/gen-module.mjs` | `npm run gen:module <kebab-name>` → `scripts/gen-module.js` (`generate:module` kept as a LEGACY alias) |
| Scripts | `lint`, `typecheck`, `test`, `test:coverage` | same, plus `verify` and `test:all` |

The only additions with no next-boiler-plate equivalent are `module.js` (the backend needs dependencies, DI exports, events and transports declared), `migrations/`, the transport handlers (`grpc/`, `socket.js`, `mqtt.js`) and `notification-types.js`. These are backend-specific; next-boiler-plate has none of them.

### 5.2 Rules (all machine-enforced)

1. **A module is imported only through its `index.js`.** Use ESLint zones generated from `readdirSync('modules')`, as next-boiler-plate does.
2. **`core/` never imports `modules/`.** Modules may import `core/`.
3. **No import cycles** (`import/no-cycle`), between modules and inside them.
4. **Only what the manifest's `exports` lists goes into the shared DI container.** Everything else stays module-private. Duplicate names fail at boot.
5. **`dependsOn` must be declared.** The loader loads modules in topological order and fails on unknown or circular dependencies.
6. **Data ownership.** A module queries only its own tables. Documented exception: FKs and read associations to `users.id` (the identity module). New cross-module joins need an ADR.
7. **Public routes are declared by the owning module** (`config: { public: true }` or the manifest), not in a central list in the auth hook.
8. **Cross-module side effects go through events** where the caller doesn't need a result: orders emits `order.cancelled`, and notifications and audit subscribe. Sync calls are for queries and commands that need an answer, such as the stock reservation inside the order transaction.

### 5.3 Key design decisions (recommended)

| Topic | Recommendation | Why |
|---|---|---|
| Enforcement tool | **ESLint** (`eslint-plugin-import`: `no-restricted-paths`, `no-cycle`) plus a Jest architecture test that runs it | Same as next-boiler-plate, one tool for both repos, runs in `npm run verify` |
| DI | Keep the custom container; add **module manifests** and per-module loading in dependency order | Smallest change; the mediator contract and the auto-discovery keep working |
| Fastify | Each module's HTTP part is an **encapsulated plugin** with its prefix; error handler, auth and audit hooks stay global in core | Native Fastify isolation; matches today's behaviour |
| Events | A small typed **in-process event bus** in `core/events` (publish/subscribe, async, errors isolated), with a later option to forward to RabbitMQ through an outbox | Removes the orders → notifications hard dependency; same idea as next's `core/session/events` |
| Migrations | **Umzug runner** globbing `modules/*/migrations` + `db/migrations` (existing), same `SequelizeMeta` table | Per-module migrations without breaking already-migrated databases. Needs the `umzug` dependency (approval) |
| Tests | **Central `__tests__/`** like next-boiler-plate (`unit/<module>/`, `integration/<module>/`, `e2e/`) | Same convention in both repos; tests grouped by module folder so a module's tests are still easy to find and copy |
| Schemas | Keep the current `$id`s (no breaking changes); **new** schemas use a module prefix | Avoids breaking `$ref`s and clients |
| Transports | Each module contributes its gRPC proto/handlers, socket handlers and MQTT topics through the manifest; core servers register them | Ends the 400–560-line mixed files |
| Old paths | `git mv` plus **re-export shims marked `// LEGACY`** at the old paths; removing them later needs your approval | Respects the no-delete rule; keeps every step green |
| Naming | **Same as next-boiler-plate** (section 5.1a): `modules/`, `core/`, `lib/`, `app/`, `__tests__/`, role-named files, kebab-case, `gen:module` | One convention across the team's boilerplates |

## 6. Development practices

- **One module per PR.** The suite stays green at every commit (`npm run verify`, plus `npm run test:all` for DB or transport changes).
- **Move, don't rewrite.** Use `git mv` first, then fix imports in a separate commit, so history and reviews stay readable.
- **The facade is the contract.** A facade change is reviewed like an API change. The module README lists the public API, events and env vars.
- **Every rule is enforced by lint or a test.** Prose-only rules don't count.
- **Generator first.** `npm run generate:module` produces the module layout, so new code starts modular. The worked example module is the template source, as in next-boiler-plate.
- **Agent lanes.** Each module folder is an ownership lane, so parallel agents and humans don't edit the same files. The skills (`add-module`, `add-endpoint`) and `AGENTS.md` are updated in the same PR that changes the layout.
- **ADRs.** Record each decision in section 5.3, plus exceptions such as cross-module FKs, as a short ADR in `docs/modular-architecture/adr/`.
- **No deletions without approval.** Superseded code is marked `// LEGACY` and listed for a later approved cleanup.

## 7. Phased roadmap

Each phase is one or a few PRs, with exit criteria. Nothing is moved until the previous phase is green.

| Phase | Scope | Exit criteria |
|---|---|---|
| **1. Research** (this doc) | Approach, practices, risks, decisions | Team approves section 5.3 and answers section 8 |
| **2. Foundations** | Create `app/`, `core/`, `lib/` and `modules/` at the repo root, same as next-boiler-plate (move the kernel, leaving LEGACY shims); `tests/` → `__tests__/` (`git mv`); Dockerfile, jest, tsconfig, eslint and `.sequelizerc` paths updated; module manifest + `modules/registry.js`; loader and discovery that support **both** layouts; `core/events` bus; Umzug migration runner (reads the existing `db/migrations`); ESLint boundary rules in **warn** mode; generator v2 emits the module layout; ADRs | All tests green; app boots unchanged; `npm run gen:module` creates a working module under `modules/` |
| **3. Pilot: leaf modules** (done: 3a `042dc07`, 3b `9308781`) | Move `audit`, then `products`, into `modules/` (code, schemas, models, migrations, tests); turn the boundary rules into **errors** for them | Both modules self-contained; their rules enforced; suite green |
| **4. Platform modules** (done: 4a `b7f9329`, 4b `97dc7b3`) | `notifications` (orders registers its own notification types), `payments`; replace the orders → notifications call with events | No module imports notifications internals; events covered by contract tests |
| **5. Core domains** (done: 5a `46f91ad`, 5b `4606d65`, 5c `e7ccffe`) | `users` + `auth` (identity; public routes declared by the module), then `orders`; split gRPC protos/handlers, socket and MQTT handlers per module | All domains under `modules/`; boundary rules are errors repo-wide; old layer folders hold only LEGACY shims |
| **6. Hardening and docs** (done, hash assigned when committed) | Architecture tests; contract tests for public APIs and events; `AGENTS.md`, skills, module READMEs; HTML guide like next-boiler-plate; list of LEGACY shims for approved removal; optional outbox for durable events | `npm run verify` enforces the whole architecture; docs match the code |

## 8. Decisions needed from the team

1. ~~**Tests:** colocated or centralized?~~ **Decided:** central `__tests__/`, same as next-boiler-plate (grouped by module).
2. **Migrations:** approve the `umzug` dependency for per-module migrations, or keep one central `db/migrations` folder?
3. **Events:** adopt the in-process event bus for cross-module side effects (recommended)? Is the outbox needed now or later?
4. **Cross-module FKs:** accept the documented exception "FKs and read associations to `users.id` are allowed; nothing else without an ADR"?
5. **Enforcement:** ESLint only (like next-boiler-plate), or also dependency-cruiser?
6. **Module enable/disable:** is the registry list enough (like next), or do you want env-based feature flags per module?
7. **Shims:** may LEGACY re-export shims at old paths be removed after Phase 6, with approval at that time?
8. **Health:** is `health`/monitoring a module, or does it stay in core?

## 9. Verified facts (checked in code for this doc)

- `notification_devices` is created in `db/migrations/20261121000000-create-notifications.js`.
- The `userValidator` and `orderValidator` container names appear only in commented-out code in `src/edge/socketio/handlers.js` (dead references, not live).
- The Dockerfile copies only `src/` today (`COPY src ./src`). With the root-level `app/`, `core/`, `lib/` and `modules/` (next-boiler-plate naming) it must also copy those folders, which is part of Phase 2. `GRPC_CERT_DIR` defaults to `src/edge/grpc/certs` and must keep working (or move to `core/transports/grpc/certs` with the default updated).

## 10. Sources

- next-boiler-plate `origin/feature/modular-architecture`: `eslint.config.mjs`, `modules/registry.ts`, `modules/auth/index.ts`, `modules/posts/index.ts`, `scripts/gen-module.mjs`, `CLAUDE.md`, `core/session/events.ts`, `.claude/skills/feature/SKILL.md`, `.claude/agents/feature-api.md` (read 2026-11-21).
- This repo: the full current-state analysis (dependency matrix and mechanisms) in sections 3.1–3.5.
- *Unverified links (from background knowledge, not re-checked):*
  - Fastify encapsulation: https://fastify.dev/docs/latest/Reference/Encapsulation/
  - @fastify/autoload: https://github.com/fastify/fastify-autoload
  - dependency-cruiser: https://github.com/sverweij/dependency-cruiser
  - eslint-plugin-boundaries: https://github.com/javierbrea/eslint-plugin-boundaries
  - Transactional outbox: https://microservices.io/patterns/data/transactional-outbox.html
  - Modular monolith primer: https://www.kamilgrzybek.com/blog/posts/modular-monolith-primer
  - Umzug: https://github.com/sequelize/umzug
  - Awilix: https://github.com/jeffijoe/awilix
  - NestJS modules: https://docs.nestjs.com/modules
  - Reference repo: https://github.com/kgrzybek/modular-monolith-with-ddd
