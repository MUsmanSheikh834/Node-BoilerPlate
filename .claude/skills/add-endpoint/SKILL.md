---
name: add-endpoint
description: Use when adding a new operation (route, action or query) to an existing module in this framework, for example a new HTTP endpoint backed by a mediator method.
---

# Add an endpoint to an existing module

Flow: route -> controller -> mediator -> service -> repository. Replace `<name>` below. For a module in `modules/<name>/` use the files listed here; for a domain still in `src/` use the legacy paths in the last section.

1. `modules/<name>/schemas.js`: add the body schema (and a `*Response` schema if the response is serialized). Export key must equal `$id` and be unique across all schema files.
2. `modules/<name>/mediator.js`: add `async method(actor, { params, query, body } = {}, ctx)`.
   - Authorization and ownership checks here (`ForbiddenError`, `UnauthorizedError`).
   - `await validator.validate(body, '<schemaKey>')` for bodies.
   - Return `{ success: true, data, message? }` (or `pagination`).
3. `modules/<name>/service.js` (and `repository.js` if new queries): business rules only, no actor, no `request`. Throw `NotFoundError` / `ConflictError` / `ValidationError` from `core/errors/errors.js`.
4. `modules/<name>/controller.js`: resolve the mediator from `request.server.container`, call `mediator.method(request.user ?? null, { params: request.params, query: request.query, body: request.body })`, `reply.send(result)`.
5. `modules/<name>/routes.js`: add `fastify.<verb>(path, { schema: { description, tags, security, body: { $ref: '<key>#' }, response: { 200: { $ref: '<key>Response' } } } }, controller.method)`. The prefix and Swagger tag come from `module.js`.
6. Public endpoint (rare): add the exact route URL to `publicRoutes` in `modules/<name>/module.js`. Otherwise a Bearer JWT is required.
7. New DI name (for example a new service file): add it to `provides` in `module.js`.
8. To notify other modules, use `events.emitAfterCommit(transaction, '<noun>.<past-verb>', payload)` instead of requiring them; subscribers use `subscribe` in their `module.js`.
9. gRPC, Socket.IO or MQTT exposure only if requested, in the module's `grpc.js` / `socket.js` / `mqtt.js` (declared in `module.js` `transports`; see `modules/README.md` Transports). gRPC and Socket.IO handlers call the same mediator method; MQTT may call the service. A gRPC rpc also needs an entry in `src/edge/grpc/protos/service.proto`. Anonymous sockets may only call `login` and `register`. Update the lists in `__tests__/unit/transports/surface.test.js`.
10. Test (required): in `__tests__/unit/<name>/` cover allowed actor, denied actor and invalid input; add cases for new business rules.
11. Schema or column change: add a migration in `modules/<name>/migrations/` (same file format as the generated one), then `npm run db:migrate`.
12. `npm run verify` must pass. Use `npm run test:all` (docker) when transport or DB behaviour changed.

## Domain still in `src/` (legacy layout)

Same steps with these paths: `src/schemas/<name>.schema.js` (a schema a mediator validates must be in the file named after the mediator), `src/mediators/<name>.mediator.js`, `src/services/<name>.service.js`, `src/edge/http/controllers/<name>.controller.js`, `src/edge/http/routes/<plural>.routes.js`. Public: set `config: { public: true }` on the route. gRPC / Socket.IO handlers are in `src/edge/grpc` / `src/edge/socketio`. Tests go in `__tests__/unit/mediators/` and `__tests__/unit/services/`; migrations in `db/migrations` (`npm run generate:migration <name>`).

Keep existing code in place; mark anything obsolete `// LEGACY: <why>`.
