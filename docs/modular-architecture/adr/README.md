# Architecture decision records

Short records of the modular-architecture decisions. Context and sources: `docs/modular-architecture/phase-1-research.md`.

| # | Decision | Status |
|---|---|---|
| [0001](0001-module-layout-and-naming.md) | Module layout and naming (mirrors next-boiler-plate) | Accepted |
| [0002](0002-central-tests.md) | Central `__tests__/` | Accepted |
| [0003](0003-umzug-migration-runner.md) | Umzug migration runner | Accepted |
| [0004](0004-in-process-event-bus.md) | In-process event bus, outbox later | Accepted |
| [0005](0005-cross-module-data.md) | Cross-module data: FKs and associations only to `users.id` | Accepted |
| [0006](0006-boundary-enforcement.md) | Boundary enforcement: ESLint plus architecture test (ESLint at error level since phase 6) | Accepted |
| [0007](0007-registry-enables-modules.md) | The registry list enables and disables modules | Accepted |
| [0008](0008-legacy-shims-and-deletion-policy.md) | LEGACY shims and the deletion policy | Accepted |
| [0009](0009-health-stays-in-core.md) | Health and monitoring stay in core | Accepted |

## Phase status

Phases 1 to 6 are done: 1 research; 2 foundations (2a `c891ab3`, 2b `58d845a`, 2c docs); 3a `042dc07`, 3b `9308781`; 4a `b7f9329`, 4b `97dc7b3`; 5a `46f91ad`, 5b `4606d65`, 5c `e7ccffe`; 6 hardening (hash assigned when committed).

## Template

Copy to `NNNN-short-title.md` (next number), add a row above, and never edit an accepted ADR in place: write a new one that supersedes it and change the old status to `Superseded by NNNN`.

```
# ADR NNNN: Title

Status: Proposed | Accepted | Superseded by NNNN
Date: YYYY-MM-DD

## Context
Why a decision is needed.

## Decision
What we do.

## Consequences
What gets easier, what gets harder.
```
