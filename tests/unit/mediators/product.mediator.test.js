const { createProductMediator } = require('../../../src/mediators/product.mediator');
const { ForbiddenError, NotFoundError, UnauthorizedError } = require('../../../src/utils/errors');

describe('ProductMediator authorization', () => {
  const user = { id: 'u1', role: 'user' };
  const admin = { id: 'a1', role: 'admin' };
  const params = { params: { productId: 'p1' } };
  const body = { name: 'n', sku: 'S-1', price: 9.99 };

  let productService;
  let validator;
  let mediator;
  let item;

  beforeEach(() => {
    item = { id: 'p1', name: 'n', sku: 'S-1', price: 9.99, active: true };
    productService = {
      createProduct: jest.fn().mockResolvedValue(item),
      getProductById: jest.fn().mockImplementation(async () => item),
      listProducts: jest.fn().mockResolvedValue({ items: [item], total: 1, page: 1, totalPages: 1 }),
      updateProduct: jest.fn().mockResolvedValue(item),
      deleteProduct: jest.fn().mockResolvedValue(true)
    };
    validator = { validate: jest.fn(async (data) => structuredClone(data)) };
    mediator = createProductMediator({ productService, validator });
  });

  it('requires an authenticated admin to create', async () => {
    await expect(mediator.createProduct(null, { body })).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(mediator.createProduct(user, { body })).rejects.toBeInstanceOf(ForbiddenError);
    await mediator.createProduct(admin, { body });
    expect(validator.validate).toHaveBeenCalledWith(body, 'productCreate');
    expect(productService.createProduct).toHaveBeenCalledWith(body);
  });

  it('lets any authenticated user read an active product, requires auth', async () => {
    await expect(mediator.getProduct(null, params)).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(mediator.getProduct(user, params)).resolves.toMatchObject({ success: true });
  });

  it('hides inactive products from non-admins only', async () => {
    item.active = false;
    await expect(mediator.getProduct(user, params)).rejects.toBeInstanceOf(NotFoundError);
    await expect(mediator.getProduct(admin, params)).resolves.toMatchObject({ success: true });
  });

  it('restricts update and delete to admins', async () => {
    await expect(mediator.updateProduct(user, { ...params, body: { price: 5 } })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(mediator.updateProduct(admin, { ...params, body: { price: 5 } })).resolves.toMatchObject({ success: true });
    await expect(mediator.deleteProduct(user, params)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(mediator.deleteProduct(admin, params)).resolves.toMatchObject({ success: true });
    expect(productService.updateProduct).toHaveBeenCalledTimes(1);
    expect(productService.deleteProduct).toHaveBeenCalledTimes(1);
  });

  it('lists only active products for non-admins, everything for admins', async () => {
    await mediator.listProducts(user, { query: {} });
    expect(productService.listProducts).toHaveBeenLastCalledWith({ active: true }, { page: 1, limit: 20 });
    await mediator.listProducts(admin, { query: {} });
    expect(productService.listProducts).toHaveBeenLastCalledWith({}, { page: 1, limit: 20 });
  });
});
