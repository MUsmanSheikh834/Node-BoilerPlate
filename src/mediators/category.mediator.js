const createCategoryMediator = (container) => {
    const  createCategoryService  = container.resolve("categoryService");
  return {
    async createCategory(request) {
      const { name, description } = request.body;
      const category = await createCategoryService.createCategory(name, description);
      return category;
    },
    async getAllCategories() {
      const categories = await createCategoryService.getAllCategories();
      return categories;
    },
    async getCategoryById(request) {
      const { id } = request.params;
      const category = await createCategoryService.getCategoryById(id);
      return category;
    },
    async deleteCategory(id) {
      const result = await createCategoryService.deleteCategory(id);
      return result;
    },
    async updateCategory(id, updates) {
      const result = await createCategoryService.updateCategory(id, updates);
      return result;
    },
    async getCategoriesByIds(ids) {
      const categories = await createCategoryService.getCategoriesByIds(ids);
      return categories;
    },
    async getCategoryByName(name) {
      const category = await createCategoryService.getCategoryByName(name);
      return category;
    },
    
  };
};

module.exports = { createCategoryMediator };
