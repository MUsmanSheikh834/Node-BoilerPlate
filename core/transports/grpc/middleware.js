const grpc = require('@grpc/grpc-js');
const { logger } = require('../../logger/logger');
const { UnauthorizedError } = require('../../errors/errors');

function withAuth(handler, jwt, container) {
    return async (call, callback) => {
        try {
            const auth = call.metadata.get('authorization')[0];
            const [scheme, token] = auth?.split(' ') ?? [];

            if (scheme !== 'Bearer' || !token) {
                throw new UnauthorizedError('Invalid or missing token');
            }

            let decoded;
            try {
                decoded = await jwt.verify(token);
            } catch {
                throw new UnauthorizedError('Invalid or expired token');
            }

            const userRepo = container.resolve('userRepository');
            const user = await userRepo.findById(decoded.id);

            if (!user || user.status !== 'active') {
                throw new UnauthorizedError('User not authorized');
            }

            // Attach user to call if needed
            // Attach the authenticated identity (same shape as request.user in the HTTP auth hook)
            call.user = {
                id: user.id,
                email: user.email,
                role: user.role,
                status: user.status
            };

            return handler(call, callback);
        } catch (err) {
            const unauthenticated = err instanceof UnauthorizedError;
            if (!unauthenticated) logger.error({ err }, 'gRPC auth middleware error');
            const message = unauthenticated ? err.message : 'Internal error';
            const grpcError = {
                code: unauthenticated ? grpc.status.UNAUTHENTICATED : grpc.status.INTERNAL,
                message,
                details: message
            };
            // Streaming handlers have no callback. Emit 'error' (grpc-js turns it into the call status and ends the stream);
            // call.destroy(err) would leave the stream destroyed before its final status is sent, so the client hangs.
            // LEGACY: return typeof callback === 'function' ? callback(grpcError) : call.destroy(grpcError);
            return typeof callback === 'function' ? callback(grpcError) : call.emit('error', grpcError);
        }
    };
}

module.exports = withAuth;