// Bug fix (phase 6): an unauthenticated server-streaming call used call.destroy(plainObject), which left the stream
// destroyed before grpc-js sent the final status, so the client hung. withAuth must end it with UNAUTHENTICATED (16).
const grpc = require('@grpc/grpc-js');
const { ServerWritableStreamImpl } = require('@grpc/grpc-js/build/src/server-call');
const { Metadata } = require('@grpc/grpc-js');
const withAuth = require('../../../core/transports/grpc/middleware');

describe('withAuth on a server-streaming call', () => {
  it('sends the UNAUTHENTICATED status when there is no token', async () => {
    const sendStatus = jest.fn();
    const stream = new ServerWritableStreamImpl('/app.OrderService/StreamOrders', { sendStatus, sendMessage: jest.fn() }, new Metadata(), {});
    const handler = jest.fn();
    await withAuth(handler, { verify: jest.fn() }, { resolve: jest.fn() })(stream);
    await new Promise((r) => setImmediate(r));
    expect(handler).not.toHaveBeenCalled();
    expect(sendStatus).toHaveBeenCalledTimes(1);
    expect(sendStatus.mock.calls[0][0]).toMatchObject({ code: grpc.status.UNAUTHENTICATED, details: 'Invalid or missing token' });
  });

  it('still answers unary calls through the callback', async () => {
    const callback = jest.fn();
    await withAuth(jest.fn(), { verify: jest.fn() }, { resolve: jest.fn() })({ metadata: new Metadata() }, callback);
    expect(callback.mock.calls[0][0]).toMatchObject({ code: grpc.status.UNAUTHENTICATED });
  });
});
