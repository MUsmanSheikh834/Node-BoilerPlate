# Multi-stage build for production
FROM node:22-alpine AS builder

# Install build dependencies (native modules such as bcrypt)
RUN apk add --no-cache python3 make g++

WORKDIR /app

COPY package*.json ./

# Install production dependencies only
RUN npm ci --omit=dev

# Production image
FROM node:22-alpine

RUN apk add --no-cache tini

# Create app user
RUN addgroup -g 1001 -S nodejs && \
    adduser -S nodejs -u 1001

WORKDIR /app

# Runtime needs only manifests, dependencies and src (grpc protos live in src)
COPY --chown=nodejs:nodejs package*.json ./
COPY --from=builder --chown=nodejs:nodejs /app/node_modules ./node_modules
COPY --chown=nodejs:nodejs app ./app
COPY --chown=nodejs:nodejs core ./core
COPY --chown=nodejs:nodejs lib ./lib
COPY --chown=nodejs:nodejs modules ./modules
COPY --chown=nodejs:nodejs src ./src

ENV NODE_ENV=production
ENV PORT=3000

USER nodejs

EXPOSE 3000 50051

# Liveness probe
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD wget -q --spider http://127.0.0.1:${PORT}/health/live || exit 1

ENTRYPOINT ["/sbin/tini", "--"]

CMD ["node", "app/server.js"]
