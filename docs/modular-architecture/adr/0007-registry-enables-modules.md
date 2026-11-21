# ADR 0007: The registry list enables and disables modules

Status: Accepted
Date: 2026-11-21

## Context

Modules could be switched by env-based feature flags or by presence in a list.

## Decision

`modules/registry.js` exports the ordered array of enabled module names. A name in the list needs `modules/<name>/module.js`. To disable a module, remove its name from the list. There are no per-module feature flags. `dependsOn` in the manifests decides load order (the registry order is only the tie-break). Unknown dependencies, cycles, duplicate names and duplicate DI names fail at boot. `core/modules/modules.js` reads the registry by path at runtime so `core/` never imports `modules/`.

## Consequences

One obvious place to see what runs. Disabling is a code change, not configuration. Removing a module that others depend on fails at boot with a clear message.
