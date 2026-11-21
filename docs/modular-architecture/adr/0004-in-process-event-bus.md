# ADR 0004: In-process event bus, outbox later

Status: Accepted
Date: 2026-11-21

## Context

Cross-module side effects (orders to notifications and audit) were direct calls, which creates hard dependencies between modules.

## Decision

Add a small in-process bus at `core/events/events.js`, registered in DI as `events`. API: `on(event, handler)` (returns an unsubscribe), `emit(event, payload)`, and `emitAfterCommit(transaction, event, payload)`. Handlers run asynchronously and isolated: a failing handler is logged and never reaches the publisher or other handlers. Modules subscribe in the manifest's `subscribe(events, container)`, called once after everything is loaded. A durable outbox (for example forwarding to RabbitMQ) is a later option, not built now.

## Consequences

Modules stay decoupled. Events are best-effort: they are lost if the process stops between commit and handler. Use a direct call when the caller needs an answer or a guarantee.
