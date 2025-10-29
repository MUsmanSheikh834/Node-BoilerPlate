const userSchema = require("../schemas/user.schema");
const orderSchema = require("../schemas/order.schema");
const productSchema = require("../schemas/product.schema");
const logger = require("../utils/logger");

function initializeSchemas() {
    return {
        ...userSchema,
        ...orderSchema,
        ...productSchema,
    } // returnng all raw schemas
}

function initializeValidatorsAndSerializers(ajv, fastJson) {
    const schemas = initializeSchemas();
    const validators = {};
    const serializers = {};

    for (const [key, value] of Object.entries(schemas)) {
        ajv.addSchema(value); // Uses schema.$id internally
        if (!key.endsWith('Response')) {
            validators[key] = ajv.getSchema(key); // Compile and store using $id
            console.log(`Added ${key} as validator`)
        }
        else {
            const {$id, ...other} = value;
            const stringify = fastJson({...other})
            serializers[key] = stringify;
            console.log(`Added ${key} as serializer `)
        }
    }
    return { validators, serializers };
}

function associateSerializerAndValidator(app,ajv,fastJson) {
    // const ajv = container.resolve('ajv');
    // const fastJson = container.resolve('fastJson');
     
    app.setSerializerCompiler(({ schema, method, url, httpStatus, contentType }) => {
        return data => fastJson(data)
      })
    app.setValidatorCompiler(({ schema, method, url, httpPart }) => {
        return ajv.compile(schema)
    })
    for(const schema of Object.values(initializeSchemas())) app.addSchema(schema)
}

module.exports = { initializeSchemas, initializeValidatorsAndSerializers, associateSerializerAndValidator }