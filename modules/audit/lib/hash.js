// Tamper evidence: each row stores hash = sha256(prevHash + canonical(row)), chained per tenant.
// Editing or removing a row in the middle breaks every later hash of that tenant (see verifyChain).
const crypto = require('crypto');
const { stable } = require('./diff');

const GENESIS = '0'.repeat(64);

const HASHED_FIELDS = [
  'id', 'occurredAt', 'seq', 'tenantId', 'actorId', 'actorRole', 'actorType', 'action', 'resourceType',
  'resourceId', 'outcome', 'statusCode', 'requestId', 'ip', 'userAgent', 'method', 'route',
  'before', 'after', 'changes', 'metadata'
];

const norm = (field, value) => {
  if (value === undefined || value === null) return null;
  if (field === 'occurredAt') return new Date(value).toISOString();
  if (field === 'seq' || field === 'statusCode') return Number(value);
  return value;
};

const canonicalRow = (row) => {
  const o = {};
  for (const f of HASHED_FIELDS) o[f] = norm(f, row[f]);
  return stable(o);
};

const computeHash = (prevHash, row) =>
  crypto.createHash('sha256').update(`${prevHash || GENESIS}|${canonicalRow(row)}`).digest('hex');

/** Rows of ONE tenant ordered by seq. @returns {{valid:boolean, checked:number, brokenAt:string|null, reason?:string}} */
const verifyChain = (rows, startPrevHash = null) => {
  let prev = startPrevHash;
  let checked = 0;
  for (const row of rows) {
    if (prev !== null && row.prevHash !== prev) {
      return { valid: false, checked, brokenAt: row.id, reason: 'prevHash does not match the previous row (row removed or reordered)' };
    }
    if (computeHash(row.prevHash, row) !== row.hash) {
      return { valid: false, checked, brokenAt: row.id, reason: 'hash mismatch (row modified)' };
    }
    prev = row.hash;
    checked += 1;
  }
  return { valid: true, checked, brokenAt: null };
};

module.exports = { GENESIS, canonicalRow, computeHash, verifyChain };
