// Socket.IO handlers of the auth module (main namespace: `register`, `login`), moved verbatim from
// src/edge/socketio/handlers.js (phase 5c). Both events are public: anonymous sockets may call only these two.
// Loaded by core/transports/socketio/server.js through the manifest (`transports.socket`).
const { toObject, logUnexpected, actorOf } = require('../../core/transports/socketio/helpers');

const createSocketHandlers = (io, container) => {
  const handlers = {
    async handleCreateUser(socket, data) {
      try {

        const parsedData = toObject(data);
        // const validator = container.resolve('userValidator')
        // LEGACY (old code): const validatedData = await validator.validate(JSON.parse(data), 'userCreate');
        // const validatedData = await validator.validate(toObject(data), 'userCreate');
        const userMediator = container.resolve('userMediator');
        const result = await userMediator.createUser(actorOf(socket), { body: parsedData });

        socket.emit('register', result)

      } catch (error) {
        logUnexpected(error, 'Failed to create the user')
        socket.emit('error', { message: error.message });
      }
    },
    async handleUserLogin(socket, data) {
      try {
        // const { email, password } = data;
        const parsedData = toObject(data);
        // const userRepository = container.resolve('userRepository')
        // const userService = container.resolve('userService')
        const authMediator = container.resolve("authMediator");
        const result = await authMediator.login(null, { body: parsedData }, { jwt: io.jwt });


        // Find user by email
        // const user = await userRepository.findByEmail(email);

        // if (!user) {
        //   throw new Error('Invalid credentials');
        // }

        // Check if account is locked
        // if (user.isLocked()) {
        //   throw new Error('Account is locked. Please try again later');
        // }

        // // Verify password
        // const isValidPassword = await user.comparePassword(password);

        // if (!isValidPassword) {
        //   // Increment login attempts
        //   await user.incrementLoginAttempts();
        //   throw new Error('Invalid credentials');
        // }

        // // Check if account is active
        // if (user.status !== 'active') {
        //   throw new Error('Account is not active');
        // }

        // Reset login attempts
        // await user.resetLoginAttempts();

        // Update last login
        // await userService.updateLastLogin(user.id);

        // Generate tokens
        // const accessToken = await io.jwt.sign({
        //   id: user.id,
        //   email: user.email,
        //   role: user.role
        // });

        // const refreshToken = uuidv4();

        // socket.emit('login', {
        //   success: true,
        //   user: user.toJSON(),
        //   accessToken,
        //   refreshToken,
        //   expiresIn: 1000 * 60 * 60 * 24 * 7
        // })

        socket.emit('login', result);

      } catch (error) {
        logUnexpected(error, 'Failed to login')
        socket.emit('error', { message: error.message });
      }
    },
  };
  return {
    handlers,
    events: [
      { event: 'register', public: true, handle: (socket, data) => handlers.handleCreateUser(socket, data) },
      { event: 'login', public: true, handle: (socket, data) => handlers.handleUserLogin(socket, data) }
    ]
  };
};

module.exports = createSocketHandlers;
