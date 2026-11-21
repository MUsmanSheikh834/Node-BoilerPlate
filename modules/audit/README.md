# Audit log

Domain-agnostic, append-only audit trail. Drop-in: copy the `modules/audit` folder, add one line to `modules/registry.js`, add the env vars, run the migration.

## What is captured automatically
`modules/audit/hook.js` (registered in `app/app.js` through the facade: `require('../modules/audit').registerAuditHook(app)`) records, on `onResponse`:
- every `POST/PUT/PATCH/DELETE` request (action `http.<METHOD>`, outcome `success` for <400, `failure` otherwise);
- every `401/403` response, any method (outcome `denied`).

Each event stores actor (`request.user` id/role; anonymous = `actorId` null, role `anonymous`), `route` (the pattern, e.g. `/api/v1/orders/:orderId`, not the raw URL), `resourceType` (first static route segment), `resourceId` (first `*Id` param), status, `requestId` (`x-request-id`), ip, user agent, and `metadata.body` / `metadata.query` (redacted, capped at `AUDIT_MAX_BODY_BYTES`).
Never audited: `/health*`, `/metrics`, `/documentation*`, successful reads, unmatched routes.

Route options: `config: { audit: false }` opts out (also for denied); `config: { audit: { action: 'order.ship', resourceType: 'order' } }` renames, and also audits a GET.

Redaction: any key containing `password, token, refreshToken, accessToken, secret, authorization, cookie, apiKey, cardNumber, cvv, cvc, pin` (case/separator-insensitive, at any depth) becomes `[REDACTED]`. Add more with `AUDIT_REDACT_KEYS`.

## Recording domain events
```js
const audit = container.resolve('auditService');           // inside a service/mediator factory: take `auditService` as a dep
audit.record({
  actor: { id: actor.id, role: actor.role },                // type: 'user' | 'system' | 'service' (default user, or system without id)
  action: 'order.cancel', resourceType: 'order', resourceId: order.id,
  before: { status: 'pending' }, after: { status: 'cancelled' },   // `changes` = field diff, computed for you
  metadata: { reason }, outcome: 'success', tenantId               // optional
});
```
`record()` is synchronous, returns the event id, and never throws: do not `await` it, and do not wrap it in try/catch.

## Pipeline
`record()` buffers -> batch (`AUDIT_BATCH_SIZE` / `AUDIT_FLUSH_MS`) published to RabbitMQ queue `AUDIT_QUEUE` -> consumer inserts the batch idempotently (on `(id, occurredAt)`). If RabbitMQ is unavailable (or `AUDIT_ASYNC=false`) the batch is inserted inline. If the insert fails, the batch is appended to `AUDIT_FAILED_FILE` (JSONL).
Replay: `node modules/audit/scripts/replay-failed.js` (dry run) / `--apply` (the old `scripts/audit-replay-failed.js` still works). Batches that fail again stay in the file; the claimed file is kept as `*.replaying-<ts>`.

## Tamper evidence
Per tenant, the consumer sets `seq`, `prevHash`, `hash = sha256(prevHash | canonical row)` under a Postgres advisory lock. `GET /api/v1/audit/verify?tenantId=&fromSeq=&limit=` recomputes it and reports the first broken row. Disable with `AUDIT_HASH_CHAIN=false`.

## Query API (admin only, `/api/v1/audit`)
`GET /` search (filters `actorId, resourceType, resourceId, action, outcome, from, to, tenantId`; `limit`, `cursor`; newest first; response `pagination.nextCursor`), `GET /:id`, `GET /resources/:resourceType/:resourceId` (timeline), `GET /export` (CSV, formula-injection safe, max `AUDIT_EXPORT_MAX_ROWS`), `GET /verify`. An admin whose `actor.tenantId` is set only sees that tenant.

## Storage, partitions, retention
Table `audit_events` (migration `20261121100000-create-audit-events.js`; model `modules/audit/models/audit-event.js`; the sequelize-cli LEGACY scripts no longer see it, use `npm run db:migrate`). With `AUDIT_PARTITIONING=true` (default) it is a monthly `RANGE (occurredAt)` partitioned table (`audit_events_YYYY_MM` + `audit_events_default`); the migration creates the current and next 2 months, and the in-app worker (started on app `ready`, every `AUDIT_PARTITION_CHECK_HOURS`) keeps `AUDIT_PARTITIONS_AHEAD` months ahead. One-shot alternative for an external cron: `node modules/audit/scripts/partitions.js` (old `scripts/audit-partitions.js` still works). Set the variable before running `npm run db:migrate`; it cannot be changed afterwards without migrating the data.
`DB_SYNC=true` skips the model sync when the table already exists as a partitioned parent.

Retention: `AUDIT_RETENTION_DAYS` (default 365). Partitions entirely older than that are **only logged** ("would drop") unless `AUDIT_RETENTION_DROP=true`, which detaches and DROPS them (non-partitioned table: DELETEs the rows). Irreversible: default off.

## Env vars (defaults)
`AUDIT_ENABLED=true`, `AUDIT_ASYNC=true`, `AUDIT_QUEUE=audit.events`, `AUDIT_BATCH_SIZE=100`, `AUDIT_FLUSH_MS=1000`, `AUDIT_PARTITIONING=true`, `AUDIT_PARTITIONS_AHEAD=2`, `AUDIT_PARTITION_CHECK_HOURS=12`, `AUDIT_RETENTION_DAYS=365`, `AUDIT_RETENTION_DROP=false`, `AUDIT_HASH_CHAIN=true`, `AUDIT_MAX_BODY_BYTES=8192`, `AUDIT_EXPORT_MAX_ROWS=10000`, `AUDIT_FAILED_FILE=logs/audit-failed.jsonl`, `AUDIT_REDACT_KEYS=` (comma list). Read in `modules/audit/config.js`.

## Files
Copy the `modules/audit` folder and add `'audit'` to `modules/registry.js`; that is all. Contents: `module.js` (manifest), `index.js` (public facade: `registerAuditHook`), `config.js`, `lib/` (redact, diff, hash, csv, failed-store, partitions; module-private), `models/audit-event.js`, `repository.js`, `service.js`, `mediator.js`, `schemas.js`, `routes.js`, `controller.js`, `hook.js`, `migrations/`, `scripts/` (partitions, replay-failed). Then call `require('./modules/audit').registerAuditHook(app)` in the app composition (`app/app.js`) and set the env vars. Multi-tenant: put `tenantId` on `request.user` (auth hook) and it is picked up everywhere.
Other code never requires files inside the module: use the facade, or take `auditService` as a DI dependency to record events.
Old `src/` paths of these files are one-line LEGACY re-export shims (phase 3a).
