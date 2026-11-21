// Socket.IO handlers of the users module (main namespace: `user:get`, `user:update`, `user:delete`), moved verbatim
// from src/edge/socketio/handlers.js (phase 5c). `shared.handleDisconnect` is the core presence cleanup
// (it was `this.handleDisconnect` in the combined handler object). Loaded through the manifest (`transports.socket`).
const { ValidationError } = require('../../core/errors/errors');
const { toObject, logUnexpected, actorOf } = require('../../core/transports/socketio/helpers');

const createSocketHandlers = (io, container, shared) => {
  const handlers = {
    async handleGetUser(socket, data) {
      try {
        const parsedData = toObject(data);
        const { userId } = parsedData;
        // const validator = container.resolve('userValidator')
        // Validate UUID
        if (!userId) {
          throw new ValidationError('Failed to get the user, user Id not found')
        }
        // if (!validator.isUUID(userId)) {
        //   throw new Error('Invalid user ID format');
        // }


        const userMediator = container.resolve('userMediator');
        const result = await userMediator.getUser(actorOf(socket), { params: { userId } })
        socket.emit('user:get', result)

      } catch (error) {
        logUnexpected(error, 'Failed to get the user');
        socket.emit('error', { message: error.message });
      }
    },

    async handleUpdateUser(socket, data) {
      try {
        const parsedData = toObject(data);

        // const validator = container.resolve('userValidator');
        // LEGACY (old code): const validatedData = await validator.validate(JSON.parse(data), 'userUpdate')
        // const validatedData = await validator.validate(toObject(data), 'userUpdate')

        const userMediator = container.resolve('userMediator')
        const result = await userMediator.updateUser(actorOf(socket), { params: { userId: socket.userId }, body: parsedData });

        socket.emit('user:update', result);

      } catch (error) {
        logUnexpected(error, 'Failed to update the user');
        socket.emit('error', { message: error.message });
      }
    },
    async handleDeleteUser(socket, _data) {
      try {

        const userMediator = container.resolve('userMediator')
        const result = await userMediator.deleteUser(actorOf(socket), { params: { userId: socket.userId } })
        socket.emit('user:delete', result)
        shared.handleDisconnect(socket)
        socket.disconnect(true)

      } catch (error) {
        logUnexpected(error, 'Failed to delete the user');
        socket.emit('error', { message: error.message });
      }
    },

  };
  return {
    handlers,
    events: [
      { event: 'user:get', handle: (socket, data) => handlers.handleGetUser(socket, data) },
      { event: 'user:update', handle: (socket, data) => handlers.handleUpdateUser(socket, data) },
      { event: 'user:delete', handle: (socket, data) => handlers.handleDeleteUser(socket, data) }
    ]
  };
};

module.exports = createSocketHandlers;
