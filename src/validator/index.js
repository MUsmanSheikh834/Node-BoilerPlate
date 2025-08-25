const userSchema = require("../schemas/user.schema");
const chatSchema = require("../schemas/chat.schema")
const logger = require("../utils/logger");

function initializeSchemas() {
    return {
        ...userSchema,
        ...chatSchema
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
            const { $id, ...other } = value;
            const stringify = fastJson({ ...other })
            serializers[key] = stringify;
            console.log(`Added ${key} as serializer `)
        }
    }
    return { validators, serializers };
}

function associateSerializerAndValidator(app, ajv, fastJson) {

    const externalSchemas = []

    for (const schema of Object.values(initializeSchemas())) {
        app.addSchema(schema)
        externalSchemas.push(schema)
    }
    console.log('schemas defined....')

    app.setSerializerCompiler(({ schema, method, url, httpStatus, contentType }) => {
        return data => fastJson(schema, { schema: externalSchemas })(data)
    })
    app.setValidatorCompiler(({ schema, method, url, httpPart }) => {
        return ajv.compile(schema)
    })
}

module.exports = { initializeSchemas, initializeValidatorsAndSerializers, associateSerializerAndValidator }