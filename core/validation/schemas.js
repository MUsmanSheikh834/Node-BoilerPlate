// LEGACY: hard-coded schema requires; every src/schemas/*.schema.js is now discovered
// const userSchema = require("../../src/schemas/user.schema");
// const orderSchema = require("../../src/schemas/order.schema");
// END LEGACY
const { discoverAllSchemas } = require("../discovery/discovery");
const { logger } = require("../logger/logger");

function initializeSchemas() {
    return discoverAllSchemas() // src/schemas/*.schema.js + modules/<n>/schemas.js (duplicate names / $ids throw)
    // LEGACY: return discoverSchemas() (src only)
    // LEGACY: return { ...userSchema, ...orderSchema }
}

function initializeValidatorsAndSerializers(ajv, fastJson) {
    const schemas = initializeSchemas();
    const validators = {};
    const serializers = {};

    for (const [key, value] of Object.entries(schemas)) {
        // Uses schema.$id internally; skip if already added (ajv throws on a duplicate $id)
        if (!value.$id || !ajv.getSchema(value.$id)) ajv.addSchema(value);
        if (!key.endsWith('Response')) {
            validators[key] = ajv.getSchema(key); // Compile and store using $id
            logger.debug({ schema: key }, 'Added validator');
        }
        else {
            const {$id: _$id, ...other} = value;
            const stringify = fastJson({...other})
            serializers[key] = stringify;
            logger.debug({ schema: key }, 'Added serializer');
        }
    }
    return { validators, serializers };
}

function associateSerializerAndValidator(app,ajv,_fastJson) {
    // const ajv = container.resolve('ajv');
    // const fastJson = container.resolve('fastJson');
     
    // Serialization uses Fastify's default compiler (fast-json-stringify), which resolves the shared $ref schemas added below
    app.setValidatorCompiler(({ schema, method: _method, url: _url, httpPart: _httpPart }) => {
        return ajv.compile(schema)
    })
    for(const schema of Object.values(initializeSchemas())) app.addSchema(schema)
}

module.exports = { initializeSchemas, initializeValidatorsAndSerializers, associateSerializerAndValidator }