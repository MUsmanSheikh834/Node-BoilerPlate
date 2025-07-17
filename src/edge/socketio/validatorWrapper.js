// socket/validatorWrapper.js
const eventSchemas = {
    'order:create': 'handleOrderCreate',
    'order:update': 'handleOrderUpdate',
    'order:get': 'handleOrderGet',
    'order:getAll': 'handleOrderGetAll',
    'order:delete': 'handleOrderDelete',

    'user:update': 'hanldeUserUpdate',
    'user:delete': 'handleUserDelete',
    'user:get':'handleUserGet',
    'userUpdate':'handleUserUpdate',
    'userDelete':'handleUserDelete',

    'login':'handleUserLogin',
    'register':'handleCreateUser'
}

function wrapWithValidation(container, handlerMap) {
  let validator;

  const wrapped = {};
    
  for (const [eventName, handlerFn] of Object.entries(handlerMap)) {
    wrapped[eventName] = async (socket, data) => {
      try {
        const parsedData = JSON.parse(data);
        const schemaKey = eventSchemas[eventName];
        // console.log(schemaKey, eventSchemas, eventName)

        // selecting validator
        if(eventName.includes("Order")){
            console.log(eventName)
            validator = container.resolve("orderValidator");
        }
        if(eventName.includes("User")){
            validator = container.resolve("userValidator");
        }


        // // Validate UUID
        if ((parsedData.userId !== undefined) && (!validator.isUUID(parsedData.userId))) {
            throw new Error('Invalid user ID format');
        }
        
        let validatedData = parsedData;

        if (schemaKey) {            
          validatedData = await validator.validate(parsedData, schemaKey);
        }
        await handlerFn(socket, validatedData);

      } catch (err) {
        const eName = Object.keys(eventSchemas).find((k) => eventSchemas[k] === eventName);
        socket.emit(eName, {
          message: err.message,
          type: err.name,
        });
      }
    };
  }

  return wrapped;
}

module.exports = { wrapWithValidation };
