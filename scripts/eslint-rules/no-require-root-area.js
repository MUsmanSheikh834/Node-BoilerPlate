// ESLint rule: flag require('<relative path>') that RESOLVES into a given top-level folder of the repo root
// (option { area: 'modules' }). Unlike a regex on the literal text, it does not flag core/modules/ (core/modules/modules.js)
// when the target is spelled '../../modules/modules'. Non-relative requires (packages, builtins) are ignored.
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');

module.exports = {
  meta: {
    type: 'problem',
    schema: [{ type: 'object', properties: { area: { type: 'string' }, root: { type: 'string' } }, required: ['area'], additionalProperties: false }]
  },
  create(context) {
    const { area, root = ROOT } = context.options[0];
    const areaDir = path.join(root, area) + path.sep;
    const message = `must not require ${area}/ (resolved path)`;
    return {
      CallExpression(node) {
        if (node.callee.type !== 'Identifier' || node.callee.name !== 'require') return;
        const arg = node.arguments[0];
        if (!arg || arg.type !== 'Literal' || typeof arg.value !== 'string' || !arg.value.startsWith('.')) return;
        const resolved = path.resolve(path.dirname(context.filename), arg.value) + path.sep;
        if (resolved.startsWith(areaDir)) context.report({ node, message: `core/ ${message}` });
      }
    };
  }
};
