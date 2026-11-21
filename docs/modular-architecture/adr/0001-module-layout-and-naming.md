# ADR 0001: Module layout and naming

Status: Accepted
Date: 2026-11-21

## Context

The repo was layer-first (all routes in one folder, all services in another). Phase 1 chose a modular monolith and the team already uses next-boiler-plate, which has a settled convention (`modules/`, `core/`, `lib/`, `app/`, `__tests__/`). See `docs/modular-architecture/phase-1-research.md` section 5.1a.

## Decision

Mirror next-boiler-plate naming.

- `app/` composes the process (`app.js`, `server.js`); `core/` is the shared kernel; `lib/` holds pure helpers; `modules/<name>/` holds one feature; `modules/registry.js` is the composition root.
- A module folder uses role-named files with no module prefix: `index.js` (facade), `module.js` (manifest), `routes.js`, `controller.js`, `mediator.js`, `service.js`, `repository.js`, `schemas.js`, `models/`, `migrations/`, `README.md`. Multi-word files are kebab-case.
- Module names are kebab-case and equal the folder name. Use the plural form that matches the route prefix (for example `invoices`), because the prefix defaults to `/api/v1/<name>`.
- The additions with no next-boiler-plate equivalent are `module.js`, `migrations/` and the optional transport files.
- DI names stay as before (`orderService`) so existing callers keep working.
- `npm run gen:module <kebab-name>` scaffolds the layout.

## Consequences

One convention across the team's boilerplates. New code starts modular. Domains still in `src/` move in phases 3-5; both layouts load side by side until then.
