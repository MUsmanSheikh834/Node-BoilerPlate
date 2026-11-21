# Enterprise Node.js Application

A production-ready Node.js application with advanced architecture patterns, horizontal scaling support, and comprehensive infrastructure.

## 🚀 Features

- **Module Revealing Pattern** with functional programming
- **Master-Replica Database** setup with automatic read/write splitting
- **Multiple Edge Handlers**: HTTP (Fastify), gRPC, Socket.io, MQTT
- **Redis Cluster** for caching and Socket.io adapter
- **Message Queuing**: RabbitMQ and Kafka integration
- **JWT Authentication** with global hooks
- **Prometheus Monitoring** with Pino logger
- **Auto-discovery DI** system
- **PM2 Cluster Mode** (bare-metal/VM) or one process per container under Docker, with Nginx load balancing
- **Comprehensive Testing** suite

## 📋 Prerequisites

- Node.js >= 20 (see `.nvmrc`)
- Docker & Docker Compose
- PM2 (only for bare-metal/VM production; Docker does not use it)
- Nginx (optional, for load balancing; see `infrastructure/nginx.conf`)

## 🛠️ Installation

1. **Clone the repository**
   ```bash
   git clone <repository-url>
   cd enterprise-node-app
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Set up environment variables**
   ```bash
   cp .env.example .env
   # Edit .env with your configuration
   ```

4. **Start infrastructure services**
   ```bash
   docker-compose up -d
   ```
   This starts the infrastructure only (databases, Redis, brokers, monitoring), not the app itself.

5. **Initialize Redis Cluster**
   ```bash
   docker exec -it redis-node-1 redis-cli --cluster create \
     127.0.0.1:7000 127.0.0.1:7001 127.0.0.1:7002 \
     --cluster-replicas 0 --cluster-yes
   ```

6. **Run database migrations**
   There are no migrations yet (`db/migrations` is empty); in development the models are synced on startup.
   ```bash
   npm run db:migrate
   ```

7. **Seed the database (optional)**
   ```bash
   npm run db:seed
   ```

## 🏃‍♂️ Running the Application

### Development Mode
```bash
npm run dev
```

### Production Mode
```bash
# Using PM2 (bare-metal/VM; instances from PM2_INSTANCES, default 'max')
npm run pm2:start

# Or directly
NODE_ENV=production npm start
```

### With Nginx Load Balancer
`infrastructure/nginx.conf` is a full reverse-proxy config (least_conn upstream on port 3000, WebSocket upgrade for `/socket.io/`, forwarded headers, gzip, 10 MB body limit matching `BODY_LIMIT`). Run the app with `TRUST_PROXY=1` behind it. Check it with `docker run --rm -v $PWD/infrastructure/nginx.conf:/etc/nginx/nginx.conf:ro nginx:1.27-alpine nginx -t`.

<!-- LEGACY (old instructions for the former draft; the new file is a complete nginx.conf, so it replaces /etc/nginx/nginx.conf, not a sites-available entry):

1. Copy nginx configuration
   ```bash
   sudo cp infrastructure/nginx.conf /etc/nginx/sites-available/app
   sudo ln -s /etc/nginx/sites-available/app /etc/nginx/sites-enabled/
   ```

2. Restart Nginx
   ```bash
   sudo nginx -s reload
   ```
-->

Install it as the main config and reload:
```bash
sudo cp infrastructure/nginx.conf /etc/nginx/nginx.conf
sudo nginx -t && sudo nginx -s reload
```

## 🧪 Testing

### Run all tests
```bash
npm test
```

### Run specific test suites
```bash
npm run test:unit        # Unit tests
npm run test:integration # Integration tests
npm run test:e2e        # End-to-end tests
```

### Test Socket.io Redis Adapter
```bash
node clients/socketio-test-client.js
```

## 📚 API Documentation

Swagger documentation is available at:
```
http://localhost:3000/documentation
```

## 🔧 Code Generation

Generate a new module:
```bash
npm run generate:module <module-name>
# Example: npm run generate:module product
```

This will create:
- Model with Sequelize definition
- Repository with caching
- Service with business logic
- Mediator for request handling
- Controller for HTTP endpoints
- Schema for validation
- Test files

## 📊 Monitoring

### Prometheus Metrics
```
http://localhost:9090/metrics
```

### Health Checks
- Liveness: `/health/live`
- Readiness: `/health/ready`

### Grafana Dashboard
```
http://localhost:3001
Username: admin
Password: admin
```

## 🏗️ Architecture

See [docs/planning.md](docs/planning.md) for detailed architecture documentation.

## 📁 Project Structure

**Layout (modular architecture, in progress):** `app/` (composition), `core/` (kernel), `lib/` (pure helpers), `modules/` (features; new code goes here via `npm run gen:module <name>`) and `__tests__/`. Domains not yet moved are still in `src/` (shown below). See [AGENTS.md](AGENTS.md) for the rules and commands and [docs/modular-architecture/](docs/modular-architecture/) for the plan and ADRs.

LEGACY layout (domains not yet moved):

```
src/
├── config/         # Configuration files
├── edge/           # Edge handlers (HTTP, gRPC, Socket.io, MQTT)
├── mediators/      # Business logic mediators
├── services/       # Business services
├── repositories/   # Data access layer
├── models/         # Database models
├── schemas/        # Validation schemas
├── strategies/     # Strategy pattern implementations
├── utils/          # Utility functions
├── hooks/          # Global hooks
├── di/             # Dependency injection
└── monitoring/     # Monitoring setup
```

## 🚀 Deployment

Contributors: see `AGENTS.md` for the workflow (conventions, module generator, `npm run verify`).

### Using PM2 (bare-metal / VM)
```bash
pm2 start ecosystem.config.js
pm2 save
pm2 startup
```

### Using Docker
The container runs `node src/server.js` under tini: one Node process per container, no PM2. Scale by running more replicas (for example `docker compose up --scale app=3`, or Kubernetes/Swarm replicas) behind the load balancer.
```bash
npm run docker:build   # docker build -t enterprise-app .
docker run -p 3000:3000 --env-file .env enterprise-app
```

## 🔒 Security

- JWT authentication with refresh tokens
- Request validation using Joi
- Rate limiting per endpoint
- CORS configuration
- Helmet for security headers
- Environment variable validation

## 📈 Performance

- Redis caching with automatic invalidation
- Database connection pooling
- Horizontal scaling with PM2 cluster (bare-metal/VM) or container replicas (Docker)
- Load balancing with Nginx
- Async message processing
- Optimized database queries

## 🤝 Contributing

1. Fork the repository
2. Create your feature branch
3. Commit your changes
4. Push to the branch
5. Create a Pull Request

## 📝 License

MIT License

## Integration / e2e tests

```bash
npm run test:integration:up     # Postgres, Redis, RabbitMQ, Kafka (KRaft) from docker-compose.test.yml
npm run test:integration        # tests/integration (runs in band)
npm run test:e2e                # tests/e2e
npm run test:integration:down
```

Connection settings default to the compose stack (see `tests/setup/env.js`); tests run with `NODE_ENV=test` and `PAYMENT_SIMULATION=true`.

## Tooling

- `npm run generate:module -- <name>` scaffolds routes/controller/mediator/service/repository/model/schema (never overwrites).
- `npm run db:migrate` applies `db/migrations` (users, orders).
- `npm run release` / `release:minor` / `release:major` (standard-version); `npm run coverage:upload` pushes coverage to Coveralls.
