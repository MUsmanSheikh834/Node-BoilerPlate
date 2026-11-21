---
name: add-endpoint
description: Use when adding a new operation (route, action or query) to an existing module in this framework, for example a new HTTP endpoint backed by a mediator method.
---

# Add an endpoint to an existing module

Flow: route -> controller -> mediator -> service -> repository. Replace `<name>` / `<plural>` below.

1. Schema: add the body schema (and a `*Response` schema if the response is serialized) to `src/schemas/<name>.schema.js`. Export key must equal `$id` and be unique across all schema files. A schema the mediator validates must be in the file named after the mediator.
2. Mediator `src/mediators/<name>.mediator.js`: add `async method(actor, { params, query, body } = {}, ctx)`.
   - Authorization and ownership checks here (`ForbiddenError`, `UnauthorizedError`).
   - `await validator.validate(body, '<schemaKey>')` for bodies.
   - Return `{ success: true, data, message? }` (or `pagination`).
3. Service `src/services/<name>.service.js` (and repository if new queries): business rules only, no actor, no `request`. Throw `NotFoundError` / `ConflictError` / `ValidationError` from `src/utils/errors.js`.
4. Controller `src/edge/http/controllers/<name>.controller.js`: resolve the mediator from `request.server.container`, call `mediator.method(request.user ?? null, { params: request.params, query: request.query, body: request.body })`, `reply.send(result)`.
5. Route `src/edge/http/routes/<plural>.routes.js`: add `fastify.<verb>(path, { schema: { description, tags, security, body: { $ref: '<key>#' }, response: { 200: { $ref: '<key>Response' } } } }, controller.method)`.
6. Public endpoint (rare): add the registered route URL to `PUBLIC_ROUTES` in `src/hooks/auth.hook.js`, or set `config: { public: true }` in the route options. Otherwise a Bearer JWT is required.
7. gRPC or Socket.IO exposure only if requested: handlers in `src/edge/grpc` / `src/edge/socketio` call the same mediator method. Anonymous sockets may only call `login` and `register`.
8. Test (required): in `tests/unit/mediators/<name>.mediator.test.js` cover allowed actor, denied actor and invalid input; add `tests/unit/services/` cases for new business rules.
9. Schema or column change: add a migration in `db/migrations` (`npm run generate:migration <name>`).
10. `npm run verify` must pass. Use `npm run test:all` (docker) when transport or DB behaviour changed.

Keep existing code in place; mark anything obsolete `// LEGACY: <why>`.
