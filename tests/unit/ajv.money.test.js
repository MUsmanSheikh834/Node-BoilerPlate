// Regression: multipleOf: 0.01 rejected ordinary prices such as 19.99 (binary floating point)
const ajvModule = require('../../src/utils/ajv');

const ajv = ajvModule.ajv || ajvModule;

describe('ajv money validation (multipleOf: 0.01)', () => {
  const validate = ajv.compile({ type: 'number', multipleOf: 0.01 });

  it.each([19.99, 0.07, 0.1, 1234.56, 99999999.99])('accepts %p', (value) => {
    expect(validate(value)).toBe(true);
  });

  it.each([1.234, 0.001])('rejects %p (more than 2 decimals)', (value) => {
    expect(validate(value)).toBe(false);
  });
});
