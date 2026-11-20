# Mediators

The mediator layer is the single, transport-agnostic use-case layer. HTTP controllers, gRPC, Socket.IO and MQTT handlers only translate their request into the contract below and send the returned envelope back. Mediators never see a `request` object.

## Contract

```js
mediator.method(actor, input = {}, ctx = {})
```

- `actor`: `{ id, role }` for an authenticated caller, or `null` for public/anonymous calls.
- `input`: `{ params = {}, query = {}, body = {} }` plain objects (URL params, query string, payload).
- `ctx`: extras a method needs, currently only `{ jwt }` for auth (token signing).

Example: `orderMediator.cancelOrder(request.user, { params: { orderId }, body: { reason } })`.

Returns the envelope `{ success, data, message?, pagination? }`.

## Responsibilities

- **Authorization** lives here (owner-or-admin, admin-only, role checks) and throws `ForbiddenError` / `UnauthorizedError` from `src/utils/errors.js`. Admin-only methods also reject anonymous callers with `ForbiddenError`.
- **Validation** of `input.body` uses `validator.validate(body, '<schema>')`, because gRPC and Socket.IO input is not validated by Fastify.
- **Services** keep business invariants only (state transitions, stock, totals, uniqueness). They take no actor, so trusted system paths (MQTT, jobs) can call them directly.
- **Errors** are thrown, not caught; they are logged once by the transport / error handler.

## Methods

Order: `createOrder` `getOrder` `getOrderByNumber` `listOrders` `updateOrderStatus` `processPayment` `cancelOrder` `processRefund` `shipOrder` `markAsDelivered` `getOrderStatistics` `exportOrders` `trackOrder`

User: `createUser` (public or admin) `getUserByEmail` `getUser` `updateUser` `deleteUser` `listUsers` `verifyEmail` `requestPasswordReset` `resetPassword` `changePassword` `getUserProfile` `updateUserPreferences` `getUserStatistics` `bulkCreateUsers` `exportUsers`

Auth: `login(null, { body }, { jwt })` `refreshToken(null, { body: { refreshToken } }, { jwt })` `logout(actor, { body: { refreshToken } })` `resetPassword(null, { body: { token, newPassword } })` `requestPasswordReset(null, { body })`

Which `params`/`query`/`body` keys each method reads is visible in its destructuring at the top of the method.
