// Controllers only translate HTTP -> mediator contract: method(actor, { params, query, body }).
const productController = {
  async createProduct(request, reply) {
    const mediator = request.server.container.resolve('productMediator');
    const result = await mediator.createProduct(request.user ?? null, { body: request.body });
    reply.code(201).send(result);
  },

  async listProducts(request, reply) {
    const mediator = request.server.container.resolve('productMediator');
    reply.send(await mediator.listProducts(request.user ?? null, { query: request.query }));
  },

  async getProduct(request, reply) {
    const mediator = request.server.container.resolve('productMediator');
    reply.send(await mediator.getProduct(request.user ?? null, { params: request.params }));
  },

  async updateProduct(request, reply) {
    const mediator = request.server.container.resolve('productMediator');
    reply.send(await mediator.updateProduct(request.user ?? null, { params: request.params, body: request.body }));
  },

  async deleteProduct(request, reply) {
    const mediator = request.server.container.resolve('productMediator');
    reply.send(await mediator.deleteProduct(request.user ?? null, { params: request.params }));
  }
};

module.exports = productController;
