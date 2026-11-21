const { createUserService } = require('../../../src/services/user.service');

describe('UserService post-write publishes are best-effort', () => {
  it('createUser still returns the user when the brokers fail', async () => {
    const user = { id: 'u1', email: 'a@b.co', firstName: 'A' };
    const userRepository = {
      findByEmail: jest.fn().mockResolvedValue(null),
      findByUsername: jest.fn().mockResolvedValue(null),
      findDeletedByEmail: jest.fn().mockResolvedValue(null),
      findDeletedByUsername: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue(user)
    };
    const publishToRabbit = jest.fn().mockRejectedValue(new Error('rabbit down'));
    const publishToKafka = jest.fn().mockRejectedValue(new Error('kafka down'));
    const service = createUserService({ userRepository, publishToRabbit, publishToKafka });

    await expect(service.createUser({ email: 'a@b.co', username: 'a', password: 'x' })).resolves.toBe(user);
    expect(publishToRabbit).toHaveBeenCalled();
    expect(publishToKafka).toHaveBeenCalled();
  });
});
