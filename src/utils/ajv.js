const Ajv  = require("ajv");
const addFormats = require("ajv-formats");
const ajvErrors = require("ajv-errors");
const ajvKeywords = require("ajv-keywords");

const ajv = new Ajv({
    allErrors: true,
    $data: true,
    strict: false,
    coerceTypes: 'array',
    useDefaults: true,
    code: { source: true }
});


addFormats(ajv);
ajvErrors(ajv)
ajvKeywords(ajv, ["transform"]);

module.exports = ajv;