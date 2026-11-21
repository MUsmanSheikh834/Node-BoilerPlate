# Products

The catalog that order prices come from. REST at `/api/v1/products` (create / list / get / update / delete); all routes need a Bearer JWT, writes are admin-only (checked in `mediator.js`).

## Files
`routes.js` -> `controller.js` -> `mediator.js` (authz, validation) -> `service.js` -> `repository.js` -> `models/product.js` (table `products`). Schemas (`productCreate`, `productUpdate`, `productResponse`, `productListResponse`) in `schemas.js`; migration `migrations/20261121015812-create-products.js`.

DI names (unchanged): `productRepository`, `productService`, `productMediator`. `index.js` exports nothing (no module requires products).

## Cross-module links (decided in phase 5b)
- **Orders -> products by DI:** `modules/orders/service.js` takes `productRepository` as a factory dep and calls `findById` / `update` (price, name, stock lock) inside the order transaction. DI resolution across modules is allowed; it is not a require.
- **No Sequelize association:** `orders.items` is a JSON array of `{ productId, name, price, quantity }` with no FK or association to `products` (`order.repository.getTopProducts` aggregates the JSON). So rule 6 / ADR 0005 is not broken at the model level, but orders reads and writes the `products` table (stock) through `productRepository`.
- DECIDED (phase 5b): orders keeps using `productRepository` through DI (`dependsOn: ['products']`), no facade. Pricing and the stock decrement must run inside the order transaction with a row lock, and a facade would only wrap the same two calls. It is a data-access dependency through the owning module's repository, not a join or FK, so ADR 0005 holds. Revisit (a `reserveStock` facade) if orders ever needs to be extracted.
