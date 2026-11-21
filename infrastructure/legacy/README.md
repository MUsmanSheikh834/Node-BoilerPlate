# infrastructure/legacy

Kept for reference only; not used by the app. Nothing here is loaded by the root compose files.

- `docker-compose.yml`: an older MySQL-based stack. The app runs on Postgres (master/replica), Redis, RabbitMQ and Kafka, so this file does not match it. Use the root `docker-compose.yml` / `docker-compose.light.yml`. Its relative volume paths (for example `./infrastructure/mosquitto.conf`) assume it sits in the repo root and are not updated.
- `prometheus.yml`: a duplicate of the root `prometheus.yml` (only whitespace differed). The root compose files now mount `./prometheus.yml`.
