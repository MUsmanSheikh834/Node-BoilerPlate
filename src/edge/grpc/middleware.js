const grpc = require('@grpc/grpc-js');
const { UnauthorizedError } = require('../../utils/errors');

function withAuth(handler, jwt, container) {
    return async (call, callback) => {
        try {
            const auth = call.metadata.get('authorization')[0];
            const [scheme, token] = auth?.split(' ') ?? [];

            if (scheme !== 'Bearer' || !token) {
                throw new UnauthorizedError('Invalid or missing token');
            }

            const decoded = await jwt.verify(token);

            const userRepo = container.resolve('userRepository');
            const user = await userRepo.findById(decoded.id);

            if (!user || user.status !== 'active') {
                throw new UnauthorizedError('User not authorized');
            }

            // Attach the authenticated identity (same shape as request.user in the HTTP auth hook)
            call.user = {
                id: user.id,
                email: user.email,
                role: user.role,
                status: user.status
            };

            return handler(call, callback);
        } catch (err) {
            const grpcError = { code: grpc.status.UNAUTHENTICATED, message: err.message };
            // Streaming handlers have no callback
            return typeof callback === 'function' ? callback(grpcError) : call.destroy(grpcError);
        }
    };
}

module.exports = withAuth;