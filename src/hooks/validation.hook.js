const { logger, logRequest } = require('../utils/logger');

const apiSchema = {
  'orders:POST': 'orderCreate',
  'status:PUT': 'orderUpdate',
  'orders:GET': 'orderQuery',

//   user
  'profile:PUT': 'userUpdate',

  'login:POST': 'login',
  'register:POST': 'userCreate'
}

const validationHook = async (request, reply) => {
    try {
        const path = request.raw.url;
        const parts = path.split('/');
        const method = request.method;

        // routes path 
        const last = parts[parts.length - 1];
        const secondLast = parts[parts.length - 2];

        // 
        const container = request.server.container;
        let validator = container.resolve("userValidator");
        
        if(validator.isUUID(last)){
            
        }
        
          if (event.includes("order")) {
            validator = container.resolve("orderValidator");
          }

          if (['user', 'login', 'register'].some(keyword => event.includes(keyword))) {
            validator = container.resolve("userValidator");
          }

          // // Validate UUID
          if ((parsedData.userId !== undefined) && (!validator.isUUID(parsedData.userId))) {
            throw new Error('Invalid user ID format');
          }

          let validatedData = parsedData;
          const schemaKey = eventSchemas[event];

          if (schemaKey) {
            validatedData = await validator.validate(parsedData, schemaKey);
          }
    } catch (error) {
        logger.error(error.message);
        reply.code(400).send({
            error:"Validation error"
        })
    }
}

module.exports
