# lib

Pure helpers with no application state: no database, cache, queue or logger instances, no `process.env` reads, no side effects at require time. Same role as `lib/` in next-boiler-plate.

## Who may import it

`core/`, `modules/` and `app/` may import `lib/`. `lib/` imports nothing from `core/`, `modules/`, `app/` or `src/`, only Node built-ins and npm packages. Anything that needs config, a logger or a database belongs in `core/` instead.

## Layout

`lib/<area>/<file>.js`, kebab-case, one concern per file, with a unit test in `__tests__/unit/lib/<area>/`.

## What goes here

Small deterministic functions such as formatting, hashing, diffing, CSV building and redaction. Empty for now. The audit helpers (`csv.js`, `diff.js`, `hash.js`, `redact.js`) live in `modules/audit/lib/` (phase 3a; `src/audit/` keeps shims). Move a helper here only when a second module needs it; moving leaves a `// LEGACY: moved to <path>` shim at the old path.

## Not here

A helper used by only one module stays in that module. Code that needs DI, the container or events belongs in `core/` or a module.
