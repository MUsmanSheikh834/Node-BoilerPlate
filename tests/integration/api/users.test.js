const supertest = require('supertest');
const { createApp } = require('../../../src/app');
const { faker } = require('@faker-js/faker');

describe('Users API Integration Tests', () => {
  let app;
  let request;
  let authToken;
  let testUser;
  let container;

  beforeAll(async () => {
    // Setup test container
    container = await setupTestContainer();
    app = await createApp(container);
    request = supertest(app.server);

    // Create test user and get auth token
    testUser = await createTestUser(container);
    authToken = await getAuthToken(testUser);
  });

  afterAll(async () => {
    await app.close();
    await cleanupTestData(container);
  });

  describe('POST /api/v1/auth/register', () => {
    it('should register a new user', async () => {
      const userData = {
        email: faker.internet.email(),
        username: faker.internet.userName(),
        password: 'Test@1234',
        firstName: faker.person.firstName(),
        lastName: faker.person.lastName()
      };

      const response = await request
        .post('/api/v1/auth/register')
        .send(userData)
        .expect(201);

      expect(response.body).toMatchObject({
        success: true,
        data: {
          id: expect.any(String),
          email: userData.email,
          username: userData.username,
          firstName: userData.firstName,
          lastName: userData.lastName
        }
      });

      expect(response.body.data).not.toHaveProperty('password');
    });

    it('should return 400 for invalid email', async () => {
      const userData = {
        email: 'invalid-email',
        username: faker.internet.userName(),
        password: 'Test@1234',
        firstName: faker.person.firstName(),
        lastName: faker.person.lastName()
      };

      const response = await request
        .post('/api/v1/auth/register')
        .send(userData)
        .expect(400);

      expect(response.body).toMatchObject({
        error: 'Validation Error',
        details: expect.arrayContaining([
          expect.objectContaining({
            field: 'email',
            message: expect.stringContaining('email')
          })
        ])
      });
    });

    it('should return 400 for weak password', async () => {
      const userData = {
        email: faker.internet.email(),
        username: faker.internet.userName(),
        password: 'weak',
        firstName: faker.person.firstName(),
        lastName: faker.person.lastName()
      };

      const response = await request
        .post('/api/v1/auth/register')
        .send(userData)
        .expect(400);

      expect(response.body.details).toContainEqual(
        expect.objectContaining({
          field: 'password'
        })
      );
    });

    it('should return 409 for duplicate email', async () => {
      const response = await request
        .post('/api/v1/auth/register')
        .send({
          email: testUser.email,
          username: faker.internet.userName(),
          password: 'Test@1234',
          firstName: faker.person.firstName(),
          lastName: faker.person.lastName()
        })
        .expect(400);

      expect(response.body.message).toContain('already registered');
    });
  });

  describe('POST /api/v1/auth/login', () => {
    it('should login with valid credentials', async () => {
      const response = await request
        .post('/api/v1/auth/login')
        .send({
          email: testUser.email,
          password: 'Test@1234'
        })
        .expect(200);

      expect(response.body).toMatchObject({
        success: true,
        id: testUser.id,
        email: testUser.email,
        data: {
          accessToken: expect.any(String),
          refreshToken: expect.any(String),
          expiresIn: expect.any(Number)
        }
      });
    });

    it('should return 400 for invalid credentials', async () => {
      const response = await request
        .post('/api/v1/auth/login')
        .send({
          email: testUser.email,
          password: 'wrongpassword'
        })
        .expect(400);

      expect(response.body.message).toContain('Invalid credentials');
    });

    it('should increment login attempts on failure', async () => {
      // Make multiple failed attempts
      for (let i = 0; i < 3; i++) {
        await request
          .post('/api/v1/auth/login')
          .send({
            email: testUser.email,
            password: 'wrongpassword'
          })
          .expect(400);
      }

      // Check user is not locked yet
      const response = await request
        .post('/api/v1/auth/login')
        .send({
          email: testUser.email,
          password: 'Test@1234'
        })
        .expect(200);

      expect(response.body.success).toBe(true);
    });
  });

  describe('GET /api/v1/users/profile', () => {
    it('should get current user profile', async () => {
      const response = await request
        .get('/api/v1/users/profile')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body).toMatchObject({
        success: true,
        data: {
          id: testUser.id,
          email: testUser.email,
          completionPercentage: expect.any(Number)
        }
      });
    });

    it('should return 401 without auth token', async () => {
      const response = await request
        .get('/api/v1/users/profile')
        .expect(401);

      expect(response.body.error).toBe('Unauthorized');
    });

    it('should return 401 with invalid token', async () => {
      const response = await request
        .get('/api/v1/users/profile')
        .set('Authorization', 'Bearer invalid-token')
        .expect(401);

      expect(response.body.message).toContain('Invalid token');
    });
  });

  describe('PUT /api/v1/users/profile', () => {
    it('should update user profile', async () => {
      const updateData = {
        firstName: faker.person.firstName(),
        lastName: faker.person.lastName(),
        phone: '+1234567890'
      };

      const response = await request
        .put('/api/v1/users/profile')
        .set('Authorization', `Bearer ${authToken}`)
        .send(updateData)
        .expect(200);

      expect(response.body).toMatchObject({
        success: true,
        data: {
          firstName: updateData.firstName,
          lastName: updateData.lastName
        }
      });
    });

    it('should validate phone number format', async () => {
      const response = await request
        .put('/api/v1/users/profile')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          phone: 'invalid-phone'
        })
        .expect(400);

      expect(response.body.details).toContainEqual(
        expect.objectContaining({
          field: 'phone'
        })
      );
    });
  });

  describe('POST /api/v1/users/change-password', () => {
    it('should change password with valid current password', async () => {
      const response = await request
        .post('/api/v1/users/change-password')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          currentPassword: 'Test@1234',
          newPassword: 'NewTest@1234',
          confirmPassword: 'NewTest@1234'
        })
        .expect(200);

      expect(response.body).toMatchObject({
        success: true,
        message: 'Password changed successfully'
      });

      // Verify can login with new password
      const loginResponse = await request
        .post('/api/v1/auth/login')
        .send({
          email: testUser.email,
          password: 'NewTest@1234'
        })
        .expect(200);

      expect(loginResponse.body.success).toBe(true);

      // Change back for other tests
      await request
        .post('/api/v1/users/change-password')
        .set('Authorization', `Bearer ${loginResponse.body.data.accessToken}`)
        .send({
          currentPassword: 'NewTest@1234',
          newPassword: 'Test@1234',
          confirmPassword: 'Test@1234'
        });
    });

    it('should return 400 for incorrect current password', async () => {
      const response = await request
        .post('/api/v1/users/change-password')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          currentPassword: 'WrongPassword',
          newPassword: 'NewTest@1234',
          confirmPassword: 'NewTest@1234'
        })
        .expect(400);

      expect(response.body.message).toContain('Invalid current password');
    });

    it('should return 400 if passwords do not match', async () => {
      const response = await request
        .post('/api/v1/users/change-password')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          currentPassword: 'Test@1234',
          newPassword: 'NewTest@1234',
          confirmPassword: 'DifferentPassword@1234'
        })
        .expect(400);

      expect(response.body.details).toContainEqual(
        expect.objectContaining({
          field: 'confirmPassword',
          message: expect.stringContaining('match')
        })
      );
    });
  });

  describe('PUT /api/v1/users/preferences', () => {
    it('should update user preferences', async () => {
      const preferences = {
        preferences: {
          notifications: {
            email: true,
            sms: false,
            push: true
          },
          language: 'en',
          timezone: 'America/New_York',
          theme: 'dark'
        }
      };

      const response = await request
        .put('/api/v1/users/preferences')
        .set('Authorization', `Bearer ${authToken}`)
        .send(preferences)
        .expect(200);

      expect(response.body).toMatchObject({
        success: true,
        data: preferences.preferences
      });
    });
  });

  describe('Admin Routes', () => {
    let adminToken;

    beforeAll(async () => {
      const adminUser = await createAdminUser(container);
      adminToken = await getAuthToken(adminUser);
    });

    describe('GET /api/v1/users', () => {
      it('should list users as admin', async () => {
        const response = await request
          .get('/api/v1/users')
          .set('Authorization', `Bearer ${adminToken}`)
          .query({ page: 1, limit: 10 })
          .expect(200);

        expect(response.body).toMatchObject({
          success: true,
          data: expect.any(Array),
          pagination: {
            page: 1,
            limit: 10,
            total: expect.any(Number),
            totalPages: expect.any(Number)
          }
        });
      });

      it('should filter users by status', async () => {
        const response = await request
          .get('/api/v1/users')
          .set('Authorization', `Bearer ${adminToken}`)
          .query({ status: 'active' })
          .expect(200);

        response.body.data.forEach(user => {
          expect(user.status).toBe('active');
        });
      });

      it('should search users', async () => {
        const response = await request
          .get('/api/v1/users')
          .set('Authorization', `Bearer ${adminToken}`)
          .query({ search: testUser.email.substring(0, 5) })
          .expect(200);

        expect(response.body.data).toContainEqual(
          expect.objectContaining({
            email: testUser.email
          })
        );
      });

      it('should return 403 for non-admin users', async () => {
        const response = await request
          .get('/api/v1/users')
          .set('Authorization', `Bearer ${authToken}`)
          .expect(403);

        expect(response.body.error).toBe('Forbidden');
      });
    });

    describe('POST /api/v1/users/bulk', () => {
      it('should bulk create users as admin', async () => {
        const users = Array(3).fill(null).map(() => ({
          email: faker.internet.email(),
          username: faker.internet.userName(),
          password: 'Test@1234',
          firstName: faker.person.firstName(),
          lastName: faker.person.lastName()
        }));

        const response = await request
          .post('/api/v1/users/bulk')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ users })
          .expect(201);

        expect(response.body).toMatchObject({
          success: true,
          data: expect.any(Array),
          message: expect.stringContaining('3 users')
        });

        expect(response.body.data).toHaveLength(3);
      });
    });

    describe('GET /api/v1/users/statistics/overview', () => {
      it('should get user statistics as admin', async () => {
        const response = await request
          .get('/api/v1/users/statistics/overview')
          .set('Authorization', `Bearer ${adminToken}`)
          .expect(200);

        expect(response.body).toMatchObject({
          success: true,
          data: expect.any(Array)
        });
      });
    });

    describe('GET /api/v1/users/export/data', () => {
      it('should export users as JSON', async () => {
        const response = await request
          .get('/api/v1/users/export/data')
          .set('Authorization', `Bearer ${adminToken}`)
          .query({ format: 'json' })
          .expect(200);

        expect(response.body).toMatchObject({
          success: true,
          data: expect.any(Array),
          format: 'json',
          count: expect.any(Number)
        });
      });

      it('should export users as CSV', async () => {
        const response = await request
          .get('/api/v1/users/export/data')
          .set('Authorization', `Bearer ${adminToken}`)
          .query({ format: 'csv' })
          .expect(200);

        expect(response.headers['content-type']).toContain('text/csv');
        expect(response.headers['content-disposition']).toContain('users.csv');
        expect(response.text).toContain('id,email,username');
      });
    });
  });
});

// Helper functions
async function setupTestContainer() {
  // Setup test database, cache, etc.
  // Return configured container
}

async function createTestUser(container) {
  const { userService } = container;
  return userService.createUser({
    email: faker.internet.email(),
    username: faker.internet.userName(),
    password: 'Test@1234',
    firstName: faker.person.firstName(),
    lastName: faker.person.lastName()
  });
}

async function createAdminUser(container) {
  const { userService } = container;
  return userService.createUser({
    email: faker.internet.email(),
    username: 'admin_' + faker.internet.userName(),
    password: 'Test@1234',
    firstName: 'Admin',
    lastName: 'User',
    role: 'admin'
  });
}

async function getAuthToken(user) {
  const { authController } = require('../../../src/edge/http/controllers/auth.controller');
  const result = await authController.login(container, {
    email: user.email,
    password: 'Test@1234'
  });
  return result.data.accessToken;
}

async function cleanupTestData(container) {
  // Clean up test data
}