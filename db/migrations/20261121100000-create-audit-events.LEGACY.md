LEGACY: the audit migration `20261121100000-create-audit-events.js` moved to `modules/audit/migrations/` (phase 3a).
`npm run db:migrate` (umzug, `core/db/migrate.js`) runs it from there with the same SequelizeMeta name.
The old sequelize-cli commands (`db:migrate:cli`, `db:migrate:undo:cli`) only read `db/migrations/` and no longer see it.
