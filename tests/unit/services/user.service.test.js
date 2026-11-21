const { createUserService } = require('../../../src/services/user.service');
const { faker } = require('@faker-js/faker');

describe('UserService', () => {
  let userService;
  let mockUserRepository;
  let mockPublishToRabbit;
  let mockPublishToKafka;

  beforeEach(() => {
    // Mock repository
    mockUserRepository = {
      findByEmail: jest.fn(),
      findByUsername: jest.fn(),
      findDeletedByEmail: jest.fn().mockResolvedValue(null),
      findDeletedByUsername: jest.fn().mockResolvedValue(null),
      restore: jest.fn(),
      findById: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      verifyEmail: jest.fn(),
      setPasswordResetToken: jest.fn(),
      resetPassword: jest.fn()
    };

    // Mock message publishers
    mockPublishToRabbit = jest.fn().mockResolvedValue(true);
    mockPublishToKafka = jest.fn().mockResolvedValue(true);

    // LEGACY (old code): Mock modules
    // Create service instance (publishers injected through the factory)
    userService = createUserService({
      userRepository: mockUserRepository,
      publishToRabbit: mockPublishToRabbit,
      publishToKafka: mockPublishToKafka
    // LEGACY (old code): Create service instance
    });
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('createUser', () => {
    it('should create a new user successfully', async () => {
      const userData = {
        email: faker.internet.email(),
        username: faker.internet.userName(),
        password: 'Test@1234',
        firstName: faker.person.firstName(),
        lastName: faker.person.lastName()
      };

      const createdUser = {
        id: faker.string.uuid(),
        ...userData,
        emailVerificationToken: faker.string.uuid(),
        createdAt: new Date()
      };

      mockUserRepository.findByEmail.mockResolvedValue(null);
      mockUserRepository.findByUsername.mockResolvedValue(null);
      mockUserRepository.create.mockResolvedValue(createdUser);

      const result = await userService.createUser(userData);

      expect(result).toEqual(createdUser);
      expect(mockUserRepository.findByEmail).toHaveBeenCalledWith(userData.email);
      expect(mockUserRepository.findByUsername).toHaveBeenCalledWith(userData.username);
      expect(mockUserRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          ...userData,
          emailVerificationToken: expect.any(String)
        })
      );
      expect(mockPublishToRabbit).toHaveBeenCalledTimes(2); // user.created and notification.send-email
      expect(mockPublishToKafka).toHaveBeenCalledTimes(1);
    });

    it('should throw error if email already exists', async () => {
      const userData = {
        email: faker.internet.email(),
        username: faker.internet.userName(),
        password: 'Test@1234',
        firstName: faker.person.firstName(),
        lastName: faker.person.lastName()
      };

      mockUserRepository.findByEmail.mockResolvedValue({ id: '123' });

      await expect(userService.createUser(userData)).rejects.toThrow('Email already registered');
      expect(mockUserRepository.create).not.toHaveBeenCalled();
    });

    it('should throw error if username already exists', async () => {
      const userData = {
        email: faker.internet.email(),
        username: faker.internet.userName(),
        password: 'Test@1234',
        firstName: faker.person.firstName(),
        lastName: faker.person.lastName()
      };

      mockUserRepository.findByEmail.mockResolvedValue(null);
      mockUserRepository.findByUsername.mockResolvedValue({ id: '123' });

      await expect(userService.createUser(userData)).rejects.toThrow('Username already taken');
      expect(mockUserRepository.create).not.toHaveBeenCalled();
    });
  });

  describe('soft-deleted accounts', () => {
    const userData = { email: 'gone@example.com', username: 'gone1', password: 'Test@1234', firstName: 'A', lastName: 'B' };

    beforeEach(() => {
      mockUserRepository.findByEmail.mockResolvedValue(null);
      mockUserRepository.findByUsername.mockResolvedValue(null);
    });

    it('createUser says a deleted email needs support, with 409', async () => {
      mockUserRepository.findDeletedByEmail.mockResolvedValueOnce({ id: 'd1' });
      await expect(userService.createUser(userData)).rejects.toMatchObject({
        name: 'ConflictError',
        statusCode: 409,
        message: 'An account with this email was deleted; contact support to restore it'
      });
      expect(mockUserRepository.create).not.toHaveBeenCalled();
    });

    it('createUser does the same for a deleted username', async () => {
      mockUserRepository.findDeletedByUsername.mockResolvedValueOnce({ id: 'd1' });
      await expect(userService.createUser(userData)).rejects.toMatchObject({
        name: 'ConflictError',
        message: expect.stringContaining('was deleted; contact support')
      });
    });

    it('restoreUser restores through the repository', async () => {
      mockUserRepository.restore.mockResolvedValue({ id: 'd1' });
      await expect(userService.restoreUser('d1')).resolves.toEqual({ id: 'd1' });
      expect(mockUserRepository.restore).toHaveBeenCalledWith('d1');
    });

    it('restoreUser propagates 404 when the user is not deleted', async () => {
      const { NotFoundError } = require('../../../src/utils/errors');
      mockUserRepository.restore.mockRejectedValue(new NotFoundError('Deleted user not found'));
      await expect(userService.restoreUser('x')).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  describe('getUserById', () => {
    it('should return user when found', async () => {
      const userId = faker.string.uuid();
      const user = {
        id: userId,
        email: faker.internet.email(),
        username: faker.internet.userName()
      };

      mockUserRepository.findById.mockResolvedValue(user);

      const result = await userService.getUserById(userId);

      expect(result).toEqual(user);
      expect(mockUserRepository.findById).toHaveBeenCalledWith(userId, { skipCache: true });
    });

    it('should throw error when user not found', async () => {
      const userId = faker.string.uuid();
      mockUserRepository.findById.mockResolvedValue(null);

      await expect(userService.getUserById(userId)).rejects.toThrow('User not found');
    });
  });

  describe('updateUser', () => {
    it('should update user successfully', async () => {
      const userId = faker.string.uuid();
      const updateData = {
        firstName: faker.person.firstName(),
        lastName: faker.person.lastName()
      };

      const updatedUser = {
        id: userId,
        ...updateData
      };

      mockUserRepository.findById.mockResolvedValue({ id: userId, email: 'test@test.com' });
      mockUserRepository.update.mockResolvedValue(updatedUser);

      const result = await userService.updateUser(userId, updateData);

      expect(result).toEqual(updatedUser);
      expect(mockUserRepository.update).toHaveBeenCalledWith(userId, updateData);
      expect(mockPublishToRabbit).toHaveBeenCalledWith(
        'events',
        'user.updated',
        expect.objectContaining({
          userId,
          changes: Object.keys(updateData)
        })
      );
    });

    it('should handle email update with verification', async () => {
      const userId = faker.string.uuid();
      const newEmail = faker.internet.email();
      const updateData = {
        email: newEmail,
        firstName: faker.person.firstName()
      };

      mockUserRepository.findById.mockResolvedValue({ 
        id: userId, 
        email: 'old@test.com' 
      });
      mockUserRepository.update.mockResolvedValue({ id: userId });

      await userService.updateUser(userId, updateData);

      expect(mockUserRepository.update).toHaveBeenCalledWith(
        userId,
        expect.objectContaining({
          email: newEmail,
          emailVerified: false,
          emailVerificationToken: expect.any(String),
          firstName: updateData.firstName
        })
      );
    });
  });

  describe('verifyEmail', () => {
    it('should verify email successfully', async () => {
      const userId = faker.string.uuid();
      const token = faker.string.uuid();
      const user = { id: userId, emailVerified: true };

      mockUserRepository.verifyEmail.mockResolvedValue(user);

      const result = await userService.verifyEmail(userId, token);

      expect(result).toEqual(user);
      expect(mockUserRepository.verifyEmail).toHaveBeenCalledWith(userId, token);
      expect(mockPublishToRabbit).toHaveBeenCalledWith(
        'events',
        'user.email-verified',
        expect.objectContaining({ userId })
      );
    });
  });

  describe('requestPasswordReset', () => {
    it('should send reset email when user exists', async () => {
      const email = faker.internet.email();
      const user = {
        id: faker.string.uuid(),
        email,
        firstName: faker.person.firstName()
      };

      mockUserRepository.findByEmail.mockResolvedValue(user);
      mockUserRepository.setPasswordResetToken.mockResolvedValue(true);

      const result = await userService.requestPasswordReset(email);

      expect(result).toBe(true);
      expect(mockUserRepository.setPasswordResetToken).toHaveBeenCalledWith(
        user.id,
        expect.any(String),
        expect.any(Date)
      );
      expect(mockPublishToRabbit).toHaveBeenCalledWith(
        'events',
        'notification.send-email',
        expect.objectContaining({
          type: 'password-reset',
          to: email
        })
      );
    });

    it('should return true even when user does not exist', async () => {
      const email = faker.internet.email();
      mockUserRepository.findByEmail.mockResolvedValue(null);

      const result = await userService.requestPasswordReset(email);

      expect(result).toBe(true);
      expect(mockUserRepository.setPasswordResetToken).not.toHaveBeenCalled();
      expect(mockPublishToRabbit).not.toHaveBeenCalled();
    });
  });
});