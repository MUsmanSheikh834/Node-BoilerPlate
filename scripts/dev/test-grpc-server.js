// test-grpc-client.js
const grpc = require('@grpc/grpc-js');
const protoLoader = require('@grpc/proto-loader');
const path = require('path');
const fs = require('fs');

const PROTO_PATH = path.join(__dirname, '../../src/edge/grpc/protos/service.proto');

// Load proto file
const packageDefinition = protoLoader.loadSync(PROTO_PATH, {
  keepCase: true,
  longs: String,
  enums: String,
  defaults: true,
  oneofs: true
});

const proto = grpc.loadPackageDefinition(packageDefinition);

const TARGET = process.env.GRPC_TARGET || 'localhost:50051';
const CERT_DIR = process.env.GRPC_CERT_DIR || path.join(__dirname, '../../src/edge/grpc/certs');

// The server uses mTLS when certs/ca.crt, server.crt and server.key exist (falls back to insecure outside production).
// Set GRPC_INSECURE=true to force a plaintext connection; client.crt / client.key are used when present.
function createCredentials() {
  const file = (name) => path.join(CERT_DIR, name);
  if (process.env.GRPC_INSECURE === 'true' || !fs.existsSync(file('ca.crt'))) {
    return grpc.credentials.createInsecure();
  }
  const hasClientCert = fs.existsSync(file('client.crt')) && fs.existsSync(file('client.key'));
  return grpc.credentials.createSsl(
    fs.readFileSync(file('ca.crt')),
    hasClientCert ? fs.readFileSync(file('client.key')) : undefined,
    hasClientCert ? fs.readFileSync(file('client.crt')) : undefined,
    { checkServerIdentity: () => undefined } // dev certs are issued for a different hostname
  );
}

// Create clients
const credentials = createCredentials();
const userClient = new proto.app.UserService(TARGET, credentials);
const orderClient = new proto.app.OrderService(TARGET, credentials);
const authClient = new proto.app.AuthService(TARGET, credentials);

// All User/Order RPCs need a Bearer token: set GRPC_TOKEN, or TEST_EMAIL + TEST_PASSWORD to log in via AuthService.Login
let cachedToken;
async function getMetadata() {
  if (!cachedToken) {
    cachedToken = process.env.GRPC_TOKEN;
    if (!cachedToken && process.env.TEST_EMAIL && process.env.TEST_PASSWORD) {
      const result = await new Promise((resolve, reject) => {
        authClient.Login({ email: process.env.TEST_EMAIL, password: process.env.TEST_PASSWORD }, (error, response) => {
          if (error) reject(error);
          else resolve(response);
        });
      });
      cachedToken = result.data.accessToken;
    }
  }
  if (!cachedToken) throw new Error('Set GRPC_TOKEN or TEST_EMAIL + TEST_PASSWORD to authenticate');
  const metadata = new grpc.Metadata();
  metadata.set('authorization', `Bearer ${cachedToken}`);
  return metadata;
}

// Test functions
async function testUserService() {
  console.log('\n🧪 Testing User Service...');

  try {
    // Test ListUsers
    console.log('📋 Testing ListUsers...');
    const metadata = await getMetadata();
    const listUsersPromise = new Promise((resolve, reject) => {
      userClient.ListUsers({ page: 1, limit: 10 }, metadata, (error, response) => {
        if (error) reject(error);
        else resolve(response);
      });
    });

    const users = await listUsersPromise;
    console.log('✅ ListUsers successful:', JSON.stringify(users, null, 2));

    // Test CreateUser
    console.log('👤 Testing CreateUser...');
    const createUserPromise = new Promise((resolve, reject) => {
      authClient.Register({
        email: `test${Date.now()}@example.com`,
        username: `testuser${Date.now()}`,
        password: 't#stPass123',
        firstName: 'Test',
        lastName: 'User'
      }, (error, response) => {
        if (error) reject(error);
        else resolve(response);
      });
    });

    const newUser = await createUserPromise;
    console.log('✅ CreateUser successful:', JSON.stringify(newUser, null, 2));

    // Test GetUser
    if (newUser.data && newUser.data.id) {
      console.log('🔍 Testing GetUser...');
      const getUserPromise = new Promise((resolve, reject) => {
        userClient.GetUser({ userId: newUser.data.id }, metadata, (error, response) => {
          if (error) reject(error);
          else resolve(response);
        });
      });

      const user = await getUserPromise;
      console.log('✅ GetUser successful:', JSON.stringify(user, null, 2));
    }

  } catch (error) {
    console.error('❌ User service test failed:', error.message);
  }
}

async function checkDeleteOrder(orderToDelete) {

  console.log('checking delete order');

  // The order is cancelled on behalf of the authenticated user; userId in the request is ignored by the server
  const metadata = await getMetadata();
  await new Promise((resolve) => {
    orderClient.CancelOrder({ orderId: orderToDelete, reason: 'My life my rules' }, metadata, (error, response) => {
      if (error) {
        console.error("Failed to cancel the order", error);
      }
      else console.log('✅ CancelOrder successful:', JSON.stringify(response, null, 2));
      resolve();
    })
  });
}

async function testOrderService() {
  console.log('\n🛍️  Testing Order Service...');

  try {
    // Test CreateOrder
    console.log('📦 Testing CreateOrder...');
    const metadata = await getMetadata();
    // The order is created for the authenticated user (no userId in the request)
    const createOrderPromise = new Promise((resolve, reject) => {
      orderClient.CreateOrder({
        items: [
          {
            productId: '6a7c9f42-e029-41fa-873b-83629c1a3bf5',
            name: 'Test Product',
            price: '29.99',
            quantity: 2
          }
        ],
        shippingAddress: {
          fullName: 'Test User',
          street: '123 Test St',
          city: 'Test City',
          state: 'TS',
          country: 'Test Country',
          postalCode: '12345',
          phone: '+1234567890'
        },
        paymentMethod: 'credit_card'
      }, metadata, (error, response) => {
        if (error) reject(error);
        else resolve(response);
      });
    });

    const newOrder = await createOrderPromise;
    console.log('✅ CreateOrder successful:', JSON.stringify(newOrder, null, 2));

    let orderToDelete;
    // Test GetOrder
    if (newOrder.order && newOrder.order.id) {
      console.log('🔍 Testing GetOrder...');
      const getOrderPromise = new Promise((resolve, reject) => {
        orderClient.GetOrder({ orderId: newOrder.order.id }, metadata, (error, response) => {
          if (error) reject(error);
          else resolve(response);
        });
      });

      const order = await getOrderPromise;
      orderToDelete = order.order.id;
      console.log('✅ GetOrder successful:', JSON.stringify(order, null, 2));
    }
    // Test StreamOrders
    console.log('📡 Testing StreamOrders...');
    // Streams the authenticated user's orders (admins may pass userId to stream another user's)
    const stream = orderClient.StreamOrders({}, metadata);

    // Wait for the stream to finish so the channel isn't closed underneath it
    await new Promise((resolve) => {
      stream.on('data', (response) => {
        console.log('📦 Received order stream:', JSON.stringify(response, null, 2));
      });

      stream.on('end', async () => {
        console.log('✅ StreamOrders completed');
        await checkDeleteOrder(orderToDelete);
        resolve();
      });

      stream.on('error', (error) => {
        console.error('❌ StreamOrders error:', error.message);
        resolve();
      });
    });

  } catch (error) {
    console.error('❌ Order service test failed:', error.message);
  }
}

async function testReflection() {
  console.log('\n🔍 Testing gRPC Reflection...');

  // Create reflection client
  // ServerReflectionInfo is a bidi stream; ask it to list the services the server exposes
  const reflectionProtoPath = path.join(
    path.dirname(require.resolve('@grpc/reflection/package.json')),
    'build/proto/grpc/reflection/v1alpha/reflection.proto'
  );
  const reflectionPkg = grpc.loadPackageDefinition(protoLoader.loadSync(reflectionProtoPath, { keepCase: true }));
  const reflectionClient = new reflectionPkg.grpc.reflection.v1alpha.ServerReflection(TARGET, credentials);

    // Test if reflection is available by making a simple call
  await new Promise((resolve) => {
    const call = reflectionClient.ServerReflectionInfo();
    call.on('data', (response) => {
      const services = response.list_services_response?.service?.map((s) => s.name) || [];
      console.log('✅ Reflection is working, services:', services.join(', '));
      call.end();
    });
    call.on('error', (error) => {
      console.log('❌ Reflection not available:', error.message);
      resolve();
    });
    call.on('end', resolve);
    call.write({ list_services: '' });
  });
  reflectionClient.close();
}

// Service discovery helper
function discoverServices() {
  console.log('\n🗺️  Service Discovery Information:');
  console.log('Available Services:');
  console.log('  - app.UserService');
  console.log('    Methods: GetUser, CreateUser, UpdateUser, DeleteUser, ListUsers');
  console.log('  - app.OrderService');
  console.log('    Methods: GetOrder, CreateOrder, CancelOrder, StreamOrders, OrderUpdates');
  console.log('  - app.AuthService');
  console.log('    Methods: Register, Login');
  console.log(`\nServer: ${TARGET}`);
  console.log('Proto file: src/edge/grpc/protos/service.proto');
}

// Main test function
async function runTests() {
  console.log('🚀 Starting gRPC Service Tests...');

  // Show service discovery info
  discoverServices();

  // Test reflection
  await testReflection();

  // Test services
  await testUserService();
  await testOrderService();

  console.log('\n✅ All tests completed!');

  // Close clients
  userClient.close();
  orderClient.close();
  authClient.close();
}

// Run tests if this file is executed directly
if (require.main === module) {
  runTests().catch(console.error);
}

module.exports = {
  testUserService,
  testOrderService,
  testReflection,
  discoverServices
};