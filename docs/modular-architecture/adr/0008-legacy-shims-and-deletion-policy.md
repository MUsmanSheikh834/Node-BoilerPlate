# ADR 0008: LEGACY shims and the deletion policy

Status: Accepted
Date: 2026-11-21

## Context

The repo rule is that code is never deleted. Moving files breaks every old import path.

## Decision

Moved files leave a one-line re-export at the old path, marked `// LEGACY: moved to <new path>`, so old requires keep working (for example `src/utils/errors.js` re-exports `core/errors/errors.js`). Superseded code and scripts are kept and marked `LEGACY` (for example the `generate:module` and `db:migrate:cli` scripts). New code must not use the old paths. Removing shims or other LEGACY code needs explicit approval at that time, after phase 6, from a list of them.

## Consequences

Every step stays green and history stays readable. The cost is some duplicate-looking paths until the approved cleanup.
