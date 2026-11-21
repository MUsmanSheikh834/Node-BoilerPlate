// CSV with every field quoted and spreadsheet formula injection neutralised (same rule as the user/order exports).
const cell = (value) => {
  let str = value instanceof Date ? value.toISOString()
    : value !== null && typeof value === 'object' ? JSON.stringify(value) : String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) str = `'${str}`;
  return `"${str.replace(/"/g, '""')}"`;
};

const toCsv = (rows, columns) => {
  if (!rows.length) return '';
  return [columns.join(','), ...rows.map((r) => columns.map((c) => cell(r[c])).join(','))].join('\n');
};

module.exports = { toCsv, cell };
