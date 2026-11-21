# ADR 0006: Boundary enforcement, ESLint warn plus architecture test

Status: Accepted
Date: 2026-11-21

## Context

next-boiler-plate enforces boundaries with ESLint only. This repo is CommonJS with `require()`, and `eslint-plugin-import` path rules match literal path text, so they miss resolved paths. dependency-cruiser was considered and not adopted.

## Decision

Use both, no new tool.

- ESLint (`eslint.config.js`, `no-restricted-syntax`, level warn): `core/` must not require `modules/`; `modules/` must not require `app/`; a module may require another module only through `modules/<other>/index.js`.
- `__tests__/architecture/boundaries.test.js` (scanner in `__tests__/helpers/boundaries.js`) resolves real paths and also checks `core/` not requiring `app/`, the `core` to `src` allowlist (three transport files, LEGACY), and require cycles between modules. It runs in `npm test`, so `npm run verify` fails on a violation. Each rule has an `enforced` flag; all rules are enforced today.

## Consequences

ESLint gives fast editor feedback, the test gives resolved-path accuracy and a hard gate. The cost is two places to keep in step; the test has fixture cases proving each rule fires.

Update (phase 5c): the `core` to `src` allowlist (the three transport files) is removed. The gRPC, Socket.IO and MQTT handlers moved into `modules/<name>/{grpc,socket,mqtt}.js` and core loads them through the manifest `transports` field, so rule 4 now has no exceptions.

Update (phase 6): the ESLint rules are now errors (not warnings). The `core/` -> `modules/` rule resolves the real path (`scripts/eslint-rules/no-require-root-area.js`, tested in `__tests__/architecture/eslint-boundary-rule.test.js`) so core's own `core/modules/` is not flagged. The `src/` ban applies to every module (`modules/**/*.js`), and `MOVED_MODULES` in the architecture test is derived from `modules/registry.js`.
