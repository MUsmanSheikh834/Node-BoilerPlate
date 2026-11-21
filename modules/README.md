# modules

One folder per feature (a modular monolith: one process, one database). The registry holds `orders` (phase 5b; prices from `products`, pays through `payments`, emits `order.*`), `users` and `auth` (phase 5a; auth depends on users, exports the auth hook and declares the public `/api/v1/auth/*` URLs), `audit` (phase 3a, the worked example: copy its shape), `products` (phase 3b) and `notifications` (phase 4a; subscribes to the `order.*` events) and `payments` (phase 4b; stateless gateway, no routes or tables); every domain has moved (phase 5c moved the gRPC, Socket.IO and MQTT handlers into the modules: see Transports below). New features start here. Plan: `docs/modular-architecture/`; decisions: `docs/modular-architecture/adr/`.

## Create one

```
npm run gen:module invoices      # plural kebab-case, matches the route prefix /api/v1/invoices
```

It writes the folder below, `__tests__/unit/invoices/mediator.test.js`, and adds the name to `modules/registry.js`.

## Anatomy

```
modules/invoices/
  index.js        PUBLIC facade: the only file other modules may require
  module.js       manifest read at boot (see fields below)
  routes.js       Fastify plugin: routes and schema $refs
  controller.js   transport -> mediator(actor, { params, query, body })
  mediator.js     use case: authorization, validation, envelope
  service.js      business rules, transactions, events
  repository.js   data access, caching
  schemas.js      ajv JSON schemas (export key == $id; *Response keys are serializers)
  models/         one Sequelize model file per model, kebab-case
  migrations/     timestamped migrations (sequelize-cli format: up/down)
  README.md       public API, events, env vars of this module
```

Role files have no module prefix; multi-word files are kebab-case (`notification-types.js`). Optional extras a manifest can point at: `notification-types.js` (types this module sends).

## Manifest (`module.js`)

Spec: `ModuleManifest` in `types/contracts.d.ts`; validation in `core/modules/manifest.js`.

| Field | Meaning |
|---|---|
| `name` | kebab-case, must equal the folder name |
| `dependsOn` | other module names that load first (unknown name or cycle fails at boot) |
| `provides` | `{ diName: './file.js' }`. Loads `create<DiName>` from the file into the DI container. The suffix `Strategy` / `Repository` / `Service` / `Mediator` decides the load layer; other names load with the services. A name already used (also by `src/`) fails boot. Mediators get their validator from this module's `schemas.js`. |
| `routes` | `{ file: './routes.js', prefix?: '/api/v1/<name>', meta?: { tag, description } }` |
| `publicRoutes` | exact route URLs that skip authentication |
| `migrations` | folder, for example `./migrations` (run by `npm run db:migrate`) |
| `models` | folder of model files, for example `./models` |
| `subscribe` | `(events, container) => void`, called once after everything is loaded |
| `notificationTypes` | file exporting the notification types the module sends |
| `transports` | optional `{ grpc?: './grpc.js', socket?: './socket.js', mqtt?: './mqtt.js' }`; each declared file must exist. See Transports. |

## Transports (`grpc.js`, `socket.js`, `mqtt.js`)

A module owns the gRPC, Socket.IO and MQTT handlers of its domain in optional files declared in `transports`. `core/transports/*` collect them from the module list (`getTransportHandlers(kind)` in `core/modules/modules.js`, loaded by path, so core never requires `modules/`). Handlers call the mediator (gRPC, Socket.IO) or, for MQTT only, the service. Shared helpers: `core/transports/{grpc,socketio,mqtt}/helpers.js`. Types: `GrpcServiceContribution`, `SocketContribution`, `MqttContribution` in `types/contracts.d.ts`.

Not in a module (core plumbing): the connection auth, subscribe / unsubscribe and presence, the `/chat` namespace and the `notification:new` pub/sub broadcast (Socket.IO); device telemetry / status, `system/health`, `$SYS/*` and the alert store (MQTT); the gRPC `withAuth` middleware. The `.proto` file and certs stay in `src/edge/grpc/` (`PROTO_PATH` and `GRPC_CERT_DIR` defaults point there; a `.proto` cannot be shimmed).

- **gRPC method:** declare the rpc in `src/edge/grpc/protos/service.proto` (existing service) and add the handler in the module's `grpc.js`: `module.exports = (container, jwt) => [{ service: 'app.OrderService', public?: true, handlers: { Method(call, callback) {...} } }]`. Without `public`, core wraps every method in `withAuth` (token required, `call.user` set). A new `service` needs the proto entry; core registers it with the reflection and service registry.
- **Socket.IO event:** in `socket.js`: `module.exports = (io, container, shared) => ({ handlers, events: [{ event: 'order:get', public?: true, handle: (socket, data) => ... }], namespaces: { '/notifications': [ { event, handle } ] } })`. `events` are on the main namespace; `public: true` lets an anonymous socket call it (only `login` and `register` today, keep it that way). `namespaces` may name `/notifications` or `/tracking`; core owns the namespace policy (auth, personal room) and rejects an unknown namespace at boot. `handlers` is the named handler object the LEGACY aggregator `src/edge/socketio/handlers.js` merges.
- **MQTT topic:** in `mqtt.js`: `module.exports = (container, { clientId }) => ({ handlers, routes: [{ topics: ['orders/+/updates'], qos?: 1, match: (topic) => topic.startsWith('orders/'), handle: (topic, payload) => ... }] })`. Core subscribes every route's topics (QoS default 1) and sends a message to the first route whose `match` is true. MQTT is a trusted system path: it may call `container.resolve('<x>Service')`.

Every manifest file is checked at boot (it must exist and export a factory function). Add the method / event / topic to the expected lists in `__tests__/unit/transports/surface.test.js`.

## Registry (`registry.js`)

The ordered array of enabled module names, one quoted name per line (the generator patches it and aborts on any other shape). Remove a name to disable a module. `dependsOn` decides the real load order; the registry order only breaks ties. `core/modules/modules.js` reads it by path at runtime and caches the result.

## Facade rule

Other modules import this one only through `index.js` (`require('../invoices')`), never `../invoices/service`. Export only what others genuinely need and prefer events over direct calls. `core/` never imports `modules/` and modules never import `app/`. Enforced by ESLint (warn) and `__tests__/architecture/boundaries.test.js` (fails `npm run verify`). Data: query only your own tables; FKs and associations to `users.id` are the one exception (ADR 0005).

```js
// modules/invoices/index.js
/**
 * PUBLIC facade of the invoices module: the only file other modules may require.
 * Events emitted: invoice.paid { invoiceId, userId }.
 */
module.exports = {
  name: 'invoices',
  // a small read-only helper other modules may call; everything else stays private
  getInvoiceTotal: (container, invoiceId) => container.resolve('invoiceService').getTotal(invoiceId),
};
```

## Events

Take `events` as a factory dependency and publish with `events.emitAfterCommit(transaction, 'invoice.paid', payload)`. Subscribe in `module.js`: `subscribe: (events, container) => { events.on('order.cancelled', handler); }`. Handlers are async, isolated and best-effort.
