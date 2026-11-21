const { createBaseRepository } = require('../../core/db/base-repository');

const createProductRepository = ({ models }) => {
  const baseRepository = createBaseRepository(models.Product);

  return {
    ...baseRepository
    // add product-specific queries here
  };
};

module.exports = { createProductRepository };
