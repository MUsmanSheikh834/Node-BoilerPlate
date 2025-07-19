// socket/validatorWrapper.js
const eventSchemas = {
    'order:create': 'orderCreate',
    'order:update': 'orderUpdate',
    'order:cancel': 'handleCancelOrder',

    'user:update': 'handleUpdateUser',
    'user:delete': 'handleDeleteUser',
    'user:get':'handleGetUser',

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
            validator = container.resolve("orderValidator");
        }
        
        if(['user', 'login', 'create'].some(keyword => eventName.includes(keyword))){
            validator = container.resolve("userValidator");

        }


        // // Validate UUID
        if ((parsedData.userId !== undefined) && (!validator.isUUID(parsedData.userId))) {
            throw new Error('Invalid user ID format');
        }
        
        let validatedData = parsedData;

        if (schemaKey) {            
          console.log(schemaKey + "----------------------------")
          validatedData = await validator.validate(parsedData, schemaKey);
        }
        // await handlerFn(socket, validatedData);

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
