const createCategoryController = {
  async createCategory(request, reply) {
    const { logger } = request.server.container.resolve("logger");

    try {
      const categoryMediator =
        request.server.container.resolve("categoryMediator");
      const result = await categoryMediator.createCategory(request);
      reply.code(201).send(result);
    } catch (error) {
      logger.error("Create category failed:", error);
      throw error;
    }
  },
  async getAllCategories(request, reply) {
    const { logger } = request.server.container.resolve("logger");
    try {
      const categoryMediator =
        request.server.container.resolve("categoryMediator");
      const result = await categoryMediator.getAllCategories(request);
      reply.code(200).send(result);
    } catch (error) {
      logger.error("Get all categories failed:", error);
      throw error;
    }
  },
  async getCategoryById(request, reply) {
    const { logger } = request.server.container.resolve("logger");
    try {
      const categoryMediator =
        request.server.container.resolve("categoryMediator");
      const result = await categoryMediator.getCategoryById(request);
      reply.code(200).send(result);
    } catch (error) {
      logger.error("Get category by ID failed:", error);
      throw error;
    }
  },
};

module.exports = createCategoryController;
