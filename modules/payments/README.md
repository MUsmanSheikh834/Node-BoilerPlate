# Payments

Stateless payment gateway module: a strategy that pays and refunds an order through a gateway per payment method (`credit_card`, `debit_card`, `paypal`, `stripe`, and so on; see `strategy.js`). The gateways are simulations.

## Files
`strategy.js` (DI name `paymentStrategy`: `execute(method, { order, paymentData })`, `refund(method, { order, reason })`, `getAvailableMethods()`, `isValidMethod(method)`). `index.js` exports nothing. `module.js` has no routes, models, migrations or schemas: payment state is only columns on `orders` (`paymentMethod`, `paymentStatus`, `metadata.paymentId`), so payments owns no tables.

DI name (unchanged): `paymentStrategy`. Old path `src/strategies/payment.strategy.js` is a LEGACY shim.

## PAYMENT_SIMULATION
`execute` and `refund` throw `AppError` 501 `NOT_IMPLEMENTED` unless `PAYMENT_SIMULATION` is exactly `'true'` (the gateways are simulations and must not report fake success). Unchanged from before the move.

## Cross-module links
- **Orders -> payments by DI (direct call, not events):** `modules/orders/service.js` takes `paymentStrategy` as a factory dep and calls `execute` on pay and `refund` on cancel/refund. The caller needs the answer (`success`, `transactionId`, `refundId`) to set the order state, and AGENTS.md section 3 says to use a direct call when the caller needs a result; events are best-effort and fire-and-forget. The order service then emits `order.paid` / `order.refunded` itself (consumed by notifications).
- No other caller. No HTTP route: payment is triggered by order endpoints (`POST /api/v1/orders/:orderId/payment`, `POST /api/v1/orders/:orderId/refund`, cancel).
- DECIDED (phase 5b): orders keeps the DI dependency (`dependsOn: ['payments']`); `index.js` stays empty. The call is synchronous and the result drives the order state, so a facade would add nothing over `paymentStrategy`.
