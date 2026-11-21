const { createUserMediator } = require('../../../src/mediators/user.mediator');
const { ForbiddenError, UnauthorizedError } = require('../../../src/utils/errors');

describe('UserMediator authorization', () => {
  const self = { id: 'u1', role: 'user' };
  const other = { id: 'u2', role: 'user' };
  const admin = { id: 'a1', role: 'admin' };

  let userService;
  let validator;
  let mediator;

  beforeEach(() => {
    const user = { id: 'u1', email: 'a@b.c', toJSON: () => ({ id: 'u1' }) };
    userService = {
      createUser: jest.fn().mockResolvedValue(user),
      getUserById: jest.fn().mockResolvedValue(user),
      getUserByEmail: jest.fn().mockResolvedValue(user),
      updateUser: jest.fn().mockResolvedValue(user),
      deleteUser: jest.fn().mockResolvedValue(true),
      restoreUser: jest.fn().mockResolvedValue(user),
      listUsers: jest.fn().mockResolvedValue({ users: [], page: 1, total: 0, totalPages: 0 }),
      searchUsers: jest.fn().mockResolvedValue({ users: [], page: 1, total: 0, totalPages: 0 }),
      getUserStatistics: jest.fn().mockResolvedValue({}),
      bulkCreateUsers: jest.fn().mockResolvedValue([]),
      changePassword: jest.fn().mockResolvedValue(true),
      updateUserPreferences: jest.fn().mockResolvedValue({})
    };
    validator = { validate: jest.fn(async (data) => structuredClone(data)), isEmail: jest.fn(() => true) };
    mediator = createUserMediator({ userService, validator });
  });

  const params = { params: { userId: 'u1' } };

  describe('createUser', () => {
    it('allows public registration and admins, rejects other authenticated users', async () => {
      await expect(mediator.createUser(null, { body: {} })).resolves.toMatchObject({ success: true });
      await expect(mediator.createUser(admin, { body: {} })).resolves.toMatchObject({ success: true });
      await expect(mediator.createUser(self, { body: {} })).rejects.toBeInstanceOf(ForbiddenError);
      expect(validator.validate).toHaveBeenCalledWith({}, 'userCreate');
    });
  });

  describe.each([
    ['getUser', params, 'getUserById'],
    ['updateUser', { ...params, body: { firstName: 'x' } }, 'updateUser'],
    ['deleteUser', params, 'deleteUser']
  ])('%s (self or admin)', (method, input, serviceCall) => {
    it('allows self and admin', async () => {
      await expect(mediator[method](self, input)).resolves.toMatchObject({ success: true });
      await expect(mediator[method](admin, input)).resolves.toMatchObject({ success: true });
    });
    it('rejects another user and anonymous callers', async () => {
      await expect(mediator[method](other, input)).rejects.toBeInstanceOf(ForbiddenError);
      await expect(mediator[method](null, input)).rejects.toBeInstanceOf(ForbiddenError);
      expect(userService[serviceCall]).not.toHaveBeenCalled();
    });
  });

  describe('updateUser admin fields', () => {
    it('validates admin updates with the admin schema and passes role through', async () => {
      await mediator.updateUser(admin, { ...params, body: { role: 'moderator' } });
      expect(validator.validate).toHaveBeenCalledWith({ role: 'moderator' }, 'userAdminUpdate');
      expect(userService.updateUser).toHaveBeenCalledWith('u1', { role: 'moderator' });
    });
    it('never forwards role/status for non-admins', async () => {
      await mediator.updateUser(self, { ...params, body: { firstName: 'x', role: 'admin', status: 'active' } });
      expect(validator.validate).toHaveBeenCalledWith(expect.any(Object), 'userUpdate');
      expect(userService.updateUser).toHaveBeenCalledWith('u1', { firstName: 'x' });
    });
  });

  describe('getUserByEmail', () => {
    it('allows the account owner and admin, rejects others', async () => {
      const input = { params: { email: 'a@b.c' } };
      await expect(mediator.getUserByEmail(self, input)).resolves.toMatchObject({ success: true });
      await expect(mediator.getUserByEmail(admin, input)).resolves.toMatchObject({ success: true });
      await expect(mediator.getUserByEmail(other, input)).rejects.toBeInstanceOf(ForbiddenError);
    });
  });

  describe.each([
    ['listUsers', { query: {} }, 'listUsers'],
    ['getUserStatistics', {}, 'getUserStatistics'],
    ['bulkCreateUsers', { body: { users: [{ email: 'a@b.c' }] } }, 'bulkCreateUsers'],
    ['exportUsers', { query: {} }, 'listUsers']
  ])('%s (admin only)', (method, input, serviceCall) => {
    it('allows an admin', async () => {
      await expect(mediator[method](admin, input)).resolves.toMatchObject({ success: true });
    });
    it.each([['user', self], ['anonymous', null]])('rejects %s', async (_n, actor) => {
      await expect(mediator[method](actor, input)).rejects.toBeInstanceOf(ForbiddenError);
      expect(userService[serviceCall]).not.toHaveBeenCalled();
    });
  });

  it('listUsers builds filters and uses search when given', async () => {
    await mediator.listUsers(admin, { query: { status: 'active', role: 'user', search: 'bob' } });
    expect(userService.searchUsers).toHaveBeenCalledWith('bob', { page: 1, limit: 20, filters: { status: 'active', role: 'user' } });
  });

  describe('authenticated self-service methods', () => {
    it('changePassword uses the actor id and requires one', async () => {
      await mediator.changePassword(self, { body: { currentPassword: 'a', newPassword: 'b' } });
      expect(userService.changePassword).toHaveBeenCalledWith('u1', 'a', 'b');
      await expect(mediator.changePassword(null, { body: {} })).rejects.toBeInstanceOf(UnauthorizedError);
    });
    it('getUserProfile and updateUserPreferences require an actor', async () => {
      await expect(mediator.getUserProfile(null)).rejects.toBeInstanceOf(UnauthorizedError);
      await expect(mediator.updateUserPreferences(null, { body: {} })).rejects.toBeInstanceOf(UnauthorizedError);
      const res = await mediator.getUserProfile(self);
      expect(res.data).toHaveProperty('completionPercentage');
    });
  });

  describe('restoreUser (admin only)', () => {
    const restoreParams = { params: { userId: 'u9' } };
    it('allows an admin', async () => {
      await expect(mediator.restoreUser(admin, restoreParams)).resolves.toMatchObject({ success: true });
      expect(userService.restoreUser).toHaveBeenCalledWith('u9');
    });
    it('rejects regular users and anonymous callers', async () => {
      await expect(mediator.restoreUser(self, restoreParams)).rejects.toBeInstanceOf(ForbiddenError);
      await expect(mediator.restoreUser(null, restoreParams)).rejects.toBeInstanceOf(ForbiddenError);
      expect(userService.restoreUser).not.toHaveBeenCalled();
    });
  });
});
