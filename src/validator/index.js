const userSchema = require("../schemas/user.schema");
const orderSchema = require("../schemas/order.schema");

function initializeSchemas(){
    return {
        ...userSchema,
        ...orderSchema
    } // returnng all raw schemas
}

function giveValidators(ajv){
    const schemas = initializeSchemas();
    const validators = {};

    // for (const schema of schemas) {
    //     ajv.addSchema(schema);
    //     validators[schema] = ajv.getSchema(schema);
    // }
    for (const schema of Object.values(schemas)) {
        ajv.addSchema(schema); // Uses schema.$id internally
        validators[schema.$id] = ajv.getSchema(schema.$id); // Compile and store using $id
    }
    return validators;
}


module.exports = {initializeSchemas, giveValidators}