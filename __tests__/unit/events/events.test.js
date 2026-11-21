const { createEventBus } = require('../../../core/events/events');

describe('event bus', () => {
  const mk = () => {
    const logger = { error: jest.fn() };
    return { bus: createEventBus({ logger }), logger };
  };

  it('delivers the payload to every handler and on() returns an unsubscribe', async () => {
    const { bus } = mk();
    const a = jest.fn();
    const b = jest.fn();
    const off = bus.on('user.created', a);
    bus.on('user.created', b);
    await bus.emit('user.created', { id: 1 });
    expect(a).toHaveBeenCalledWith({ id: 1 }, 'user.created');
    expect(b).toHaveBeenCalledTimes(1);
    off();
    await bus.emit('user.created', { id: 2 });
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(2);
  });

  it('runs handlers asynchronously (not inside emit)', async () => {
    const { bus } = mk();
    const seen = [];
    bus.on('e', () => seen.push('handler'));
    const p = bus.emit('e');
    seen.push('after-emit');
    await p;
    expect(seen).toEqual(['after-emit', 'handler']);
  });

  it('isolates handler errors (sync and async): logged pino-style, never thrown, others still run', async () => {
    const { bus, logger } = mk();
    const ok = jest.fn();
    const boom = new Error('boom');
    bus.on('e', () => { throw boom; });
    bus.on('e', async () => { throw new Error('async boom'); });
    bus.on('e', ok);
    await expect(bus.emit('e', {})).resolves.toBeUndefined();
    expect(ok).toHaveBeenCalled();
    expect(logger.error).toHaveBeenCalledWith({ err: boom, event: 'e' }, 'Event handler failed');
    expect(logger.error).toHaveBeenCalledTimes(2);
  });

  it('emitting an event nobody listens to is a no-op; bad subscriptions throw', async () => {
    const { bus } = mk();
    await expect(bus.emit('nobody')).resolves.toBeUndefined();
    expect(() => bus.on('', () => {})).toThrow(TypeError);
    expect(() => bus.on('e', 'nope')).toThrow(TypeError);
  });

  it('emitAfterCommit waits for the transaction commit and emits nothing on rollback', async () => {
    const { bus } = mk();
    const handler = jest.fn();
    bus.on('e', handler);
    let commit;
    const transaction = { afterCommit: (fn) => { commit = fn; } };
    bus.emitAfterCommit(transaction, 'e', { x: 1 });
    await Promise.resolve();
    expect(handler).not.toHaveBeenCalled(); // not committed yet (a rollback never calls commit)
    commit();
    await new Promise((r) => setImmediate(r));
    expect(handler).toHaveBeenCalledWith({ x: 1 }, 'e');
  });

  it('emitAfterCommit without a transaction emits right away', async () => {
    const { bus } = mk();
    const handler = jest.fn();
    bus.on('e', handler);
    bus.emitAfterCommit(null, 'e', 1);
    await new Promise((r) => setImmediate(r));
    expect(handler).toHaveBeenCalledTimes(1);
  });
});
