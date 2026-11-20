// Jest `globalSetup`: for integration/e2e runs, wait until the docker-compose.test.yml services accept
// connections so a missing `npm run test:integration:up` fails fast with a clear message.
const net = require('net');

const canConnect = (host, port) => new Promise((resolve) => {
  const socket = net.connect({ host, port, timeout: 1000 });
  socket.once('connect', () => { socket.destroy(); resolve(true); });
  socket.once('timeout', () => { socket.destroy(); resolve(false); });
  socket.once('error', () => resolve(false));
});

const hostPort = (value, fallbackPort) => {
  const [host, port] = value.replace(/^\w+:\/\/([^@/]*@)?/, '').split('/')[0].split(',')[0].split(':');
  return { host, port: parseInt(port, 10) || fallbackPort };
};

module.exports = async (globalConfig) => {
  const pattern = String(globalConfig.testPathPattern ?? globalConfig.testPathPatterns?.patterns?.join('|') ?? '');
  if (!/integration|e2e/.test(pattern)) return;

  require('./env');
  const targets = {
    postgres: { host: process.env.DB_MASTER_HOST, port: parseInt(process.env.DB_MASTER_PORT, 10) },
    redis: hostPort(process.env.REDIS_CLUSTER_NODES, 6379),
    rabbitmq: hostPort(process.env.RABBITMQ_URL, 5672),
    kafka: hostPort(process.env.KAFKA_BROKERS, 9092)
  };

  const deadline = Date.now() + 60000;
  let pending = Object.keys(targets);
  while (pending.length && Date.now() < deadline) {
    const results = await Promise.all(pending.map((name) => canConnect(targets[name].host, targets[name].port)));
    pending = pending.filter((_, i) => !results[i]);
    if (pending.length) await new Promise((r) => setTimeout(r, 2000));
  }
  if (pending.length) {
    throw new Error(
      `Test infrastructure not reachable: ${pending.map((n) => `${n} (${targets[n].host}:${targets[n].port})`).join(', ')}. ` +
      'Start it with: npm run test:integration:up'
    );
  }
};
