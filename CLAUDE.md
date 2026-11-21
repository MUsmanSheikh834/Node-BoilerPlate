@AGENTS.md

# Critical rules (full detail in AGENTS.md)

- Run `npm run verify` before you finish; it must pass. `npm test` is unit-only and needs no infra.
- Never delete code, comments, commented-out code, tests or files. Mark obsolete things `// LEGACY: <why>`.
- Mediator contract: `method(actor, { params, query, body }, ctx)` returning `{ success, data, message?, pagination? }`. Authz lives in the mediator; no `request` objects below the transport; user-facing transports call mediators, not services.
- Logging: `logger.error({ err, ...ctx }, 'message')`, never `logger.error('message', obj)`; do not add `console.*`.
- Throw `AppError` subclasses from `src/utils/errors.js` for client-facing errors.
- Schema changes need a migration in `db/migrations`; new env vars go in `.env.example`.
- Never commit secrets (`.env`, `*.key`, certs).
- Skills: `/add-module` for a new resource, `/add-endpoint` for a new operation.
