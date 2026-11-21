@AGENTS.md

# Critical rules (full detail in AGENTS.md)

- Run `npm run verify` before you finish; it must pass. `npm test` is unit and architecture tests only and needs no infra.
- Never delete code, comments, commented-out code, tests or files. Mark obsolete things `// LEGACY: <why>`.
- Layout: `app/` composes, `core/` is the kernel, `lib/` holds pure helpers, `modules/<name>/` holds features, `__tests__/` holds all tests. `src/` is the LEGACY layer layout for domains not yet moved.
- New features go in `modules/` via `npm run gen:module <plural-kebab-name>`. Do not add new code to the `src/` layer folders.
- Import another module only through its `modules/<name>/index.js`. `core/` never imports `modules/` or `app/`; `modules/` never imports `app/`. Cross-module side effects use `events.emitAfterCommit`.
- Mediator contract: `method(actor, { params, query, body }, ctx)` returning `{ success, data, message?, pagination? }`. Authz lives in the mediator; no `request` objects below the transport; user-facing transports call mediators, not services.
- Logging: `logger.error({ err, ...ctx }, 'message')`, never `logger.error('message', obj)`; do not add `console.*`.
- Throw `AppError` subclasses from `core/errors/errors.js` for client-facing errors.
- Schema changes need a migration (`modules/<name>/migrations`, or `db/migrations` for domains still in `src/`); run with `npm run db:migrate`. New env vars go in `.env.example`.
- Never commit secrets (`.env`, `*.key`, certs).
- Skills: `/add-module` for a new resource, `/add-endpoint` for a new operation.
