# ADR 0002: Central __tests__

Status: Accepted
Date: 2026-11-21

## Context

Tests could be colocated with each module or kept in one root folder. next-boiler-plate uses a central `__tests__/`.

## Decision

All tests live in the root `__tests__/`, grouped by kind and then by module: `unit/<module>/`, `integration/<module>/`, `e2e/`, plus `helpers/`, `setup/` and `architecture/`. `npm test` runs `__tests__/unit` and `__tests__/architecture` and needs no infrastructure.

## Consequences

Same convention in both repos. A module's tests are still easy to find by folder name. A module is not a single copyable folder for its tests; copy `__tests__/*/<module>/` with it.
