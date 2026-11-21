# Orders

Order lifecycle. REST at `/api/v1/orders` (create, list, get, update, status, payment, ship, deliver, cancel, refund, stats, top-products); all routes need a Bearer JWT, owner/admin checks live in `mediator.js`.

## Files
`routes.js` -> `controller.js` -> `mediator.js` (authz, validation) -> `service.js` -> `repository.js` -> `models/order.js` (table `orders`, items are a JSON column). Schemas (`orderCreate`, ...) in `schemas.js`; migration `migrations/20240101000001-create-orders.js`.

DI names (unchanged): `orderRepository`, `orderService`, `orderMediator`. `index.js` exports nothing (the gRPC, Socket.IO and MQTT handlers still in `src/edge/` resolve `orderMediator` / `orderService` through DI until phase 5c).

## Dependencies
- `users`: `userRepository` through DI; `Order.associate` adds the FK/association to `users.id` (allowed by ADR 0005).
- `products`: `productRepository` through DI (pricing, stock lock and decrement inside the order transaction). No FK.
- `payments`: `paymentStrategy` through DI (direct call: pay, refund; the caller needs the result).
- `auth`: `requireRole` through `require('../auth')` in `routes.js`.
- `notifications`: not a dependency. Orders emits `order.created|paid|cancelled|refunded|shipped|delivered` with `events.emitAfterCommit`; notifications subscribes by name.

## Transports (phase 5c)

`grpc.js` (`app.OrderService`, all methods need a token), `socket.js` (`order:*` on the main namespace, `track:order` on the public `/tracking` namespace) and `mqtt.js` (`orders/+/updates`, needs `MQTT_SERVICE_TOKEN` in the payload). The proto file stays in `src/edge/grpc/protos/service.proto` (the `PROTO_PATH` default points there and a `.proto` cannot be shimmed).
