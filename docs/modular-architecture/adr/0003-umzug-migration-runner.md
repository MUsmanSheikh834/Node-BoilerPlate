# ADR 0003: Umzug migration runner

Status: Accepted
Date: 2026-11-21

## Context

Modules own their schema, so migrations must live in `modules/<name>/migrations` as well as the existing `db/migrations`. sequelize-cli reads one folder.

## Decision

Add the `umzug` dependency and a runner at `core/db/migrate.js`. It collects `db/migrations/*.js` plus `modules/*/migrations/*.js`, sorts them globally by file name (the timestamp prefix), and uses the same `SequelizeMeta` table and name format as sequelize-cli. Commands: `npm run db:migrate`, `db:migrate:status`, `db:migrate:undo` (one step by default). The old sequelize-cli commands stay as `db:migrate:cli` and `db:migrate:undo:cli` (LEGACY). A duplicate file name across folders is an error.

## Consequences

A database already migrated with sequelize-cli is seen as up to date. Migration files keep the sequelize-cli format (`up(queryInterface, Sequelize)`). Seeds and `generate:migration` still use sequelize-cli.
