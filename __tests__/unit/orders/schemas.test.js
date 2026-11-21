const Ajv = require('ajv');
const addFormats = require('ajv-formats');
const addErrors = require('ajv-errors');
const schemas = require('../../../modules/orders/schemas');

describe('orderCreate schema (server-side pricing)', () => {
  const ajv = new Ajv({ allErrors: true, strict: false });
  addFormats(ajv);
  addErrors(ajv);
  const validate = ajv.compile(schemas.orderCreate);
  const base = { shippingAddress: { fullName: 'T', street: 's', city: 'c', state: 'st', country: 'US', postalCode: '1', phone: '+1555' }, paymentMethod: 'cash' };
  const productId = '3f2b8c1e-4d5a-4b6c-8d7e-9a0b1c2d3e4f';

  it('accepts items with only productId and quantity', () => {
    expect(validate({ ...base, items: [{ productId, quantity: 1 }] })).toBe(true);
  });

  it('still accepts the legacy client name and price', () => {
    expect(validate({ ...base, items: [{ productId, name: 'x', price: 1.5, quantity: 1 }] })).toBe(true);
  });

  it('requires productId and quantity', () => {
    expect(validate({ ...base, items: [{ quantity: 1 }] })).toBe(false);
    expect(validate({ ...base, items: [{ productId }] })).toBe(false);
  });
});
