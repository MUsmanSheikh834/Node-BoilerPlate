// {{var}} / {{a.b}} / {{#each list}}{{this.x}}{{/each}} renderer. `escape: true` HTML-escapes values (email).
const escapeHtml = (value) => String(value)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const lookup = (scope, keyPath) => keyPath.split('.').reduce(
  (value, key) => (value === null || value === undefined ? undefined : value[key]),
  scope
);

const render = (template, scope = {}, { escape = false } = {}) => {
  if (template === null || template === undefined) return '';
  const withLoops = String(template).replace(/{{#each\s+([\w.]+)}}([\s\S]*?){{\/each}}/g, (match, listPath, body) => {
    const list = lookup(scope, listPath);
    if (!Array.isArray(list)) return '';
    return list.map((item) => render(body, { ...scope, this: item }, { escape })).join('');
  });
  return withLoops.replace(/{{\s*([\w.]+)\s*}}/g, (match, keyPath) => {
    const value = lookup(scope, keyPath);
    if (value === null || value === undefined) return '';
    const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
    return escape ? escapeHtml(text) : text;
  });
};

module.exports = { render, escapeHtml };
