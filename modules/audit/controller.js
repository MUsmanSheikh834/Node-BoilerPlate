const mediator = (request) => request.server.container.resolve('auditMediator');

const auditController = {
  async listEvents(request, reply) {
    reply.send(await mediator(request).listEvents(request.user ?? null, { query: request.query }));
  },

  async getEvent(request, reply) {
    reply.send(await mediator(request).getEvent(request.user ?? null, { params: request.params }));
  },

  async getResourceHistory(request, reply) {
    reply.send(await mediator(request).getResourceHistory(request.user ?? null, { params: request.params, query: request.query }));
  },

  async exportEvents(request, reply) {
    const result = await mediator(request).exportEvents(request.user ?? null, { query: request.query });
    reply
      .header('Content-Type', 'text/csv')
      .header('Content-Disposition', 'attachment; filename="audit-events.csv"')
      .send(result.data);
  },

  async verifyChain(request, reply) {
    reply.send(await mediator(request).verifyChain(request.user ?? null, { query: request.query }));
  }
};

module.exports = auditController;
