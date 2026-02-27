const createTestService = (container) => {
  const userRepository = container.resolve('userRepository');
  return {
    async getAllTests() {
        return userRepository.findAll();
    }
  };
}

module.exports = { createTestService };