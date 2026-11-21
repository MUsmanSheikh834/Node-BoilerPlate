# ADR 0005: Cross-module data, FKs only to users.id

Status: Accepted
Date: 2026-11-21

## Context

One database is shared by all modules. Unrestricted joins between module tables would undo the module boundaries.

## Decision

A module queries only its own tables. The documented exception is foreign keys and read associations to `users.id` (the identity module). Any other cross-module FK, association or join needs a new ADR.

## Consequences

Modules stay extractable. Reading another module's data goes through its `index.js` facade or an event. This rule is reviewed by people; the boundary tooling checks `require()` paths, not SQL.
