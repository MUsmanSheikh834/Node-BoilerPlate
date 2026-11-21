# ADR 0009: Health and monitoring stay in core

Status: Accepted
Date: 2026-11-21

## Context

Health checks and Prometheus metrics could be a module or part of the kernel.

## Decision

`core/monitoring/health.js` and `core/monitoring/prometheus.js` stay in `core/`. They are infrastructure with no domain data, and `app/app.js` registers them directly.

## Consequences

No `health` module to maintain. Health probes cannot be disabled through the registry.
