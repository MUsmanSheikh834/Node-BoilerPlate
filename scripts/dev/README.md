# scripts/dev

Manual dev/debug scripts. Not part of the app, tests or CI. Run from the repo root.

| File | Purpose | Run |
|------|---------|-----|
| `test-grpc-server.js` | Manual gRPC client: exercises auth, user and order services plus reflection against a running gRPC server. Exports `testUserService`, `testOrderService`, `testReflection`, `discoverServices`. | `node scripts/dev/test-grpc-server.js` |
| `test.js` | Tiny runner that calls `testOrderService` from `test-grpc-server.js` (edit it to switch to `testUserService`). | `node scripts/dev/test.js` |
| `kafka-test.js` | Checks Kafka connectivity (connect, produce, consume). | `KAFKA_BROKERS=localhost:9092 node scripts/dev/kafka-test.js` |
| `fastJson-test.js` | Scratch benchmark/demo of `fast-json-stringify`. | `node scripts/dev/fastJson-test.js` |
| `publish_metrics.py` | Publishes sample metrics to the MQTT broker; built into the `mqtt-metrics-publisher` service via `Dockerfile.mqtt-publisher`. | `docker compose up mqtt-metrics-publisher` (or `python scripts/dev/publish_metrics.py` with `paho-mqtt`) |
| `fcm-test/` | Browser page to test FCM push end to end (see `fcm-test/README.md`) | `node scripts/dev/fcm-test/serve.js` |

## gRPC script environment

- `GRPC_TARGET`: server address (default `localhost:50051`).
- `GRPC_CERT_DIR`: folder with `ca.crt` and optional `client.crt`/`client.key` (default `src/edge/grpc/certs`; generate with `scripts/gen-grpc-certs.sh`).
- `GRPC_INSECURE=true`: skip TLS (also used automatically when `ca.crt` is missing).
- Auth: set `GRPC_TOKEN`, or `TEST_EMAIL` and `TEST_PASSWORD` to log in first.

## Related docs

Architecture notes: `docs/planning.md`.
