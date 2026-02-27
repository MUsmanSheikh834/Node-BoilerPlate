const createCategoryController = require("../controllers/category.controller");

const categoryRoutes = async (fastify, options) => {
  fastify.post(
    "/create-categories",
    {
      schema: {
        description: "Create a new category",
        tags: ["categories"],
        security: [{ bearerAuth: [] }],
        body: {
          type: "object",
          required: ["name"],
          properties: {
            name: { type: "string" },
            description: { type: "string" },
          },
        },
        response: {
          201: {
            description: "Category created successfully",
            type: "object",
            properties: {
              id: { type: "string" },
              name: { type: "string" },
              description: { type: "string" },
            },
            required: ["id", "name", "description"],
          },
        },
      },
    },
    createCategoryController.createCategory,
  );
  fastify.get(
    "/get-all-categories",
    {
      schema: {
        description: "Get all categories",
        tags: ["categories"],
        security: [{ bearerAuth: [] }],
        response: {
          200: {
            description: "List of categories",
            type: "array",
            items: {
              type: "object",
              properties: {
                id: { type: "string" },
                name: { type: "string" },
                description: { type: "string" },
              },
              required: ["id", "name", "description"],
            },
          },
        },
      },
    },
    createCategoryController.getAllCategories,
  );
  fastify.get(
    "/get-category/:id",
    {
      schema: {
        description: "Get category by ID",
        tags: ["categories"],
        security: [{ bearerAuth: [] }],
        params: {
          type: "object",
          properties: {
            id: { type: "string" },
          },
          required: ["id"],
        },
        response: {
          200: {
            description: "Category details",
            type: "object",
            properties: {
              id: { type: "string" },
              name: { type: "string" },
              description: { type: "string" },
            },
            required: ["id", "name", "description"],
          },
        },
      },
    },
    createCategoryController.getCategoryById,
  );
};

module.exports = categoryRoutes;
