const createCategoryService = (container) => {
    const categoryRepository = container.resolve("categoryRepository");
    return {
        async createCategory(name, description) {
            const exist=await categoryRepository.findByName(name);
            if(exist){
                throw new Error("Category with this name already exists");
            }
            const category = await categoryRepository.create( name, description );
            return category;
        },
        async getAllCategories() {
            const categories = await categoryRepository.findAllCategories();
            return categories;
        },
        async getCategoryById(id) {
            const category = await categoryRepository.findById(id);
            if (!category) {
                throw new Error("Category not found");
            }
            return category;
        },
        async deleteCategory(id) {
            const result = await categoryRepository.deleteById(id);
            return result;
        },
        async updateCategory(id, updates) {
            const result = await categoryRepository.updateById(id, updates);
            return result;
        },
        async getCategoriesByIds(ids) {
            const categories = await categoryRepository.findByIds(ids);
            return categories;
        },
        async getCategoryByName(name) {
            const category = await categoryRepository.findByName(name);
            if (!category) {
                throw new Error("Category not found");
            }
            return category;
        }
    };
}
module.exports = {createCategoryService};