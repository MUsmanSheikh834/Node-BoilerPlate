// Shared gRPC helpers for the per-module handlers (modules/<name>/grpc.js), moved verbatim from
// src/edge/grpc/handlers.js (phase 5c). Domain-free: error mapping and proto <-> plain object conversion.
const grpc = require('@grpc/grpc-js');
const { logger } = require('../../logger/logger');
const { UnauthorizedError } = require('../../errors/errors');
// Map AppError status codes to gRPC status codes
const HTTP_TO_GRPC = {
    400: grpc.status.INVALID_ARGUMENT,
    401: grpc.status.UNAUTHENTICATED,
    403: grpc.status.PERMISSION_DENIED,
    404: grpc.status.NOT_FOUND,
    409: grpc.status.ALREADY_EXISTS,
    501: grpc.status.UNIMPLEMENTED
};

const toGrpcError = (error) => {
    const code = HTTP_TO_GRPC[error.statusCode] ?? grpc.status.INTERNAL;
    if (code === grpc.status.INTERNAL) logger.error({ err: error }, 'gRPC internal error');
    return { code, message: error.message, details: error.message };
};

// Entity -> plain object (Sequelize toJSON, Dates -> ISO strings) so proto string fields serialize correctly
const toPlain = (obj) => (obj == null ? obj : JSON.parse(JSON.stringify(obj)));

// call.user is set by withAuth (middleware.js)
const requireUser = (call) => {
    if (!call.user) throw new UnauthorizedError('Authentication required');
    return call.user;
};

// proto-loader fills unset fields with defaults ('' / null); drop them so validation sees only what was sent
const definedFields = (obj) =>
    Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== '' && v !== null && v !== undefined));

// Drop proto defaults ('' / null) recursively so ajv schemas only see what the client really sent
const stripDefaults = (value) => {
    if (Array.isArray(value)) return value.map(stripDefaults);
    if (value && typeof value === 'object') {
        return Object.fromEntries(
            Object.entries(value)
                .filter(([, v]) => v !== '' && v !== null && v !== undefined)
                .map(([k, v]) => [k, stripDefaults(v)])
        );
    }
    return value;
};

module.exports = { HTTP_TO_GRPC, toGrpcError, toPlain, requireUser, definedFields, stripDefaults };
