const { logger } = require('../utils/logger');

const createProductMediator = ({productService, validator}) => {
    return {
        async createProduct(validatedData){
            try{
                const product = await productService.createProduct(validatedData);
                
                return{
                    success: true,
                    data: product,
                    message:'Product created Sucessfully'
                };
            }
            catch(err){
                logger.error('Product creation failed: ', err);
                throw errror;
            }
        },

        async getProductById(productId){
            try{
                if(!validator.isUUID(productId)){
                    throw new Error('Invalid product ID format');
                }
                const product = await productService.getProductById(productId);

                if(!product){
                    throw new Error('Product not found');
                }

                return {
                    success: true,
                    data: product
                };
            }
            catch(err){
                logger.error("Get Product by ID failed: ", err);
                throw err;
            }
        },

        async listProducts(metaData) {
            try {
                const { page = 1, limit = 20, category, search, sortBy, sortOrder } = metaData;

                const result = await productService.listProducts({category, search}, {
                page: parseInt(page),
                limit: parseInt(limit),
                sortBy,
                sortOrder
                });

                return {
                success: true,
                data: result.rows,
                pagination: {
                    page: parseInt(page),
                    limit: parseInt(limit),
                    total: result.count,
                    totalPages: Math.ceil(result.count / limit)
                }
                };
            } catch (error) {
                logger.error('List products failed:', error);
                throw error;
            }
            },

            async updateProduct(productId, updateData){
                try{
                    if(!validator.isUUID(productId)){
                        throw new Error('Invalid Product Id format');
                    }

                    const updated = await productService.updateProduct(productId, updateData);

                    return {
                        success: true,
                        data: updated,
                        message: 'Product updated Succesfully'
                    }
                }
                catch (error) {
                    logger.error('Product update failed:', error);
                    throw error;
                }
            },

            async deleteProduct(productId) {
                try {
                    if (!validator.isUUID(productId)) {
                    throw new Error('Invalid product ID format');
                    }

                    await productService.deleteProduct(productId);

                    return {
                    success: true,
                    message: 'Product deleted successfully'
                    };
                } 
                catch (error) {
                    logger.error('Delete product failed:', error);
                    throw error;
                }
            },

            async updateStock(productId, quantityChange) {
                try {
                    if (!validator.isUUID(productId)) {
                    throw new Error('Invalid product ID format');
                    }

                    const updatedProduct = await productService.updateStock(productId, quantityChange);

                    return {
                    success: true,
                    data: updatedProduct,
                    message: 'Product stock updated successfully'
                    };
                } catch (error) {
                    logger.error('Update product stock failed:', error);
                    throw error;
                }
            },

            async getProductStatistics(metaData) {
                try {
                    const { startDate, endDate } = metaData;

                    const stats = await productService.getProductStatistics(startDate, endDate);

                    return {
                    success: true,
                    data: stats
                    };
                } catch (error) {
                    logger.error('Get product statistics failed:', error);
                    throw error;
                }
            },

            async exportProducts(metaData) {
                try {
                    const { format = 'json', category } = metaData;

                    const products = await productService.listProducts({ category, limit: 10000 });

                    let exportData;
                    switch (format) {
                    case 'csv':
                        exportData = this.convertProductsToCSV(products.rows);
                        break;
                    case 'json':
                    default:
                        exportData = products.rows;
                    }

                    return {
                    success: true,
                    data: exportData,
                    format,
                    count: products.rows.length
                    };
                } catch (error) {
                    logger.error('Product export failed:', error);
                    throw error;
                }
            },

    
            convertProductsToCSV(products) {
                if (!products || products.length === 0) return '';

                const headers = ['id', 'name', 'category', 'price', 'stock', 'createdAt', 'updatedAt'];
                const rows = products.map(product =>
                    headers.map(header => product[header] || '').join(',')
                );

                return [headers.join(','), ...rows].join('\n');
            }
        };
};

module.exports = { createProductMediator };




