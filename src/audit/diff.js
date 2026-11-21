// Field-level diff of two snapshots: { 'address.city': { from, to } }. Arrays are compared as values.
const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

const stable = (v) => {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (isPlain(v)) return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`;
  return JSON.stringify(v === undefined ? null : v);
};

const toPlain = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

const walk = (a, b, prefix, out) => {
  const keys = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
  for (const key of keys) {
    const path = prefix ? `${prefix}.${key}` : key;
    const from = a ? a[key] : undefined;
    const to = b ? b[key] : undefined;
    if (isPlain(from) && isPlain(to)) walk(from, to, path, out);
    else if (stable(from) !== stable(to)) out[path] = { from: from === undefined ? null : from, to: to === undefined ? null : to };
  }
};

/** @returns {Record<string,{from:any,to:any}>|null} null when there is nothing to compare or nothing changed */
const diff = (before, after) => {
  if (before === undefined && after === undefined) return null;
  const a = isPlain(before) ? toPlain(before) : null;
  const b = isPlain(after) ? toPlain(after) : null;
  const out = {};
  if (a === null && b === null) {
    if (stable(before) !== stable(after)) out._value = { from: before ?? null, to: after ?? null };
  } else {
    walk(a, b, '', out);
  }
  return Object.keys(out).length ? out : null;
};

module.exports = { diff, stable };
