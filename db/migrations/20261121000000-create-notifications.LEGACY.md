LEGACY: the notifications migration `20261121000000-create-notifications.js` moved to `modules/notifications/migrations/` (phase 4a).
`npm run db:migrate` (umzug, `core/db/migrate.js`) runs it from there with the same SequelizeMeta name.
The old sequelize-cli commands (`db:migrate:cli`, `db:migrate:undo:cli`) only read `db/migrations/` and no longer see it.
