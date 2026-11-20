// Jest `setupFiles`: runs in every test worker before the test framework loads.
// Defaults match docker-compose.test.yml; anything already exported in the shell wins.
const defaults = {
  NODE_ENV: 'test',
  PAYMENT_SIMULATION: 'true',
  JWT_SECRET: 'test-jwt-secret-test-jwt-secret-1234',
  LOG_LEVEL: 'silent',
  RATE_LIMIT_MAX: '100000',
  DB_SYNC: 'true',
  DB_MASTER_HOST: 'localhost',
  DB_MASTER_PORT: '55432',
  DB_MASTER_USERNAME: 'test',
  DB_MASTER_PASSWORD: 'test',
  DB_MASTER_DATABASE: 'app_test',
  REDIS_CLUSTER_NODES: 'localhost:56379',
  REDIS_CONNECT_TIMEOUT: '10000',
  RABBITMQ_URL: 'amqp://test:test@localhost:55672',
  KAFKA_BROKERS: 'localhost:59092',
  KAFKA_CLIENT_ID: 'app-test',
  KAFKA_GROUP_ID: 'app-test-group'
};

for (const [key, value] of Object.entries(defaults)) {
  if (process.env[key] === undefined) process.env[key] = value;
}
// Non-negotiable for tests, even if the shell says otherwise
process.env.NODE_ENV = 'test';
process.env.PAYMENT_SIMULATION = 'true';
