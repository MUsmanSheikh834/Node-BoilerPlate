// Bug fix (phase 6): toObject recursed forever on a string argument.
const { toObject } = require('../../../core/transports/socketio/helpers');

describe('toObject', () => {
  it('parses a JSON string', () => { expect(toObject('{"a":1}')).toEqual({ a: 1 }); });
  it('returns {} for a non-JSON or non-object string', () => {
    expect(toObject('hello')).toEqual({});
    expect(toObject('5')).toEqual({});
  });
  it('keeps objects (including model-like instances) as they are', () => {
    const o = { a: 1 };
    expect(toObject(o)).toBe(o);
    class M { constructor() { this.x = 1; } }
    const m = new M();
    expect(toObject(m)).toBe(m);
  });
  it('returns {} for null / undefined / numbers', () => {
    expect(toObject(null)).toEqual({});
    expect(toObject(undefined)).toEqual({});
    expect(toObject(3)).toEqual({});
  });
});
