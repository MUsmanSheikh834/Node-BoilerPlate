const authController = {
  async login(request, reply) {
      // LEGACY (old code): const validator = request.server.container.resolve('userValidator')
      // LEGACY (old code): const validatedData = await validator.validate(request.body,'login');
    const authMediator = request.server.container.resolve('authMediator');
    const result = await authMediator.login(null, { body: request.body }, { jwt: request.server.jwt });
    reply.send(result);
  },

  async refreshToken(request, reply) {
    const authMediator = request.server.container.resolve('authMediator');
    const result = await authMediator.refreshToken(
      null,
      { body: { refreshToken: request.body.refreshToken } },
      { jwt: request.server.jwt }
    );
    reply.send(result);
  },

  async logout(request, reply) {
    const authMediator = request.server.container.resolve('authMediator');
    const result = await authMediator.logout(request.user ?? null, {
      body: { refreshToken: request.body?.refreshToken }
    });
    reply.send(result);
  },

  async resetPassword(request, reply) {
    const authMediator = request.server.container.resolve('authMediator');
    const result = await authMediator.resetPassword(null, { body: request.body });
    reply.send(result);
  },

  async register(request, reply) {
    const userMediator = request.server.container.resolve('userMediator');
    const result = await userMediator.createUser(null, { body: request.body });
    reply.code(201).send(result);
  },

  async requestPasswordReset(request, reply) {
    const authMediator = request.server.container.resolve('authMediator');
    const result = await authMediator.requestPasswordReset(null, { body: request.body });
    reply.send(result);
  }
};

module.exports = { authController };
