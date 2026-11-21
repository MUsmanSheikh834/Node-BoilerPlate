const { redact, redactCapped, REDACTED } = require('../../../modules/audit/lib/redact');
const { diff } = require('../../../modules/audit/lib/diff');
const { computeHash, verifyChain, GENESIS } = require('../../../modules/audit/lib/hash');
const { toCsv } = require('../../../modules/audit/lib/csv');
const { monthsFrom, createPartitionSql, expiredMonths, partitionName } = require('../../../modules/audit/lib/partitions');
const { getAuditConfig } = require('../../../modules/audit/config');

const keys = getAuditConfig({}).redactKeys;

describe('audit redaction', () => {
  it('redacts secrets at any depth, case and separator insensitive', () => {
    const out = redact({
      email: 'a@b.c', password: 'x', newPassword: 'y', refresh_token: 't', accessToken: 't2', Authorization: 'Bearer z',
      nested: { clientSecret: 's', cardNumber: '4111', CVV: '123', list: [{ token: 'q', ok: 1 }] }
    }, keys);
    expect(out.email).toBe('a@b.c');
    expect(out.password).toBe(REDACTED);
    expect(out.newPassword).toBe(REDACTED);
    expect(out.refresh_token).toBe(REDACTED);
    expect(out.accessToken).toBe(REDACTED);
    expect(out.Authorization).toBe(REDACTED);
    expect(out.nested.clientSecret).toBe(REDACTED);
    expect(out.nested.cardNumber).toBe(REDACTED);
    expect(out.nested.CVV).toBe(REDACTED);
    expect(out.nested.list[0]).toEqual({ token: REDACTED, ok: 1 });
  });

  it('honours AUDIT_REDACT_KEYS and does not mutate the input', () => {
    const custom = getAuditConfig({ AUDIT_REDACT_KEYS: 'ssn, iban' }).redactKeys;
    const input = { ssn: '1', IBAN: '2', name: 'n' };
    expect(redact(input, custom)).toEqual({ ssn: REDACTED, IBAN: REDACTED, name: 'n' });
    expect(input.ssn).toBe('1');
  });

  it('caps oversized payloads', () => {
    expect(redactCapped({ blob: 'x'.repeat(500) }, keys, 100)).toEqual({ _truncated: true });
    expect(redactCapped({ a: 1 }, keys, 100)).toEqual({ a: 1 });
  });
});

describe('audit diff', () => {
  it('reports changed, added and removed fields with dotted paths', () => {
    expect(diff({ a: 1, b: { c: 1, d: 2 }, gone: 'x' }, { a: 1, b: { c: 2, d: 2 }, added: true })).toEqual({
      'b.c': { from: 1, to: 2 },
      gone: { from: 'x', to: null },
      added: { from: null, to: true }
    });
  });

  it('returns null when nothing changed or nothing was given', () => {
    expect(diff({ a: [1, 2] }, { a: [1, 2] })).toBeNull();
    expect(diff(undefined, undefined)).toBeNull();
  });

  it('treats creation and deletion as all-fields changes and compares arrays as values', () => {
    expect(diff(null, { a: 1 })).toEqual({ a: { from: null, to: 1 } });
    expect(diff({ t: [1] }, { t: [1, 2] })).toEqual({ t: { from: [1], to: [1, 2] } });
  });
});

describe('audit hash chain', () => {
  const mk = (i, prev) => {
    const row = { id: `id${i}`, occurredAt: `2026-01-0${i}T00:00:00.000Z`, seq: i, tenantId: 't', action: 'x', outcome: 'success', metadata: { n: i } };
    row.prevHash = prev;
    row.hash = computeHash(prev, row);
    return row;
  };
  const chain = () => { const a = mk(1, null); const b = mk(2, a.hash); const c = mk(3, b.hash); return [a, b, c]; };

  it('is deterministic and independent of key order', () => {
    expect(computeHash(null, { id: 'a', action: 'x', metadata: { a: 1, b: 2 } })).toBe(computeHash(GENESIS, { metadata: { b: 2, a: 1 }, action: 'x', id: 'a' }));
  });

  it('verifies an intact chain', () => {
    expect(verifyChain(chain())).toEqual({ valid: true, checked: 3, brokenAt: null });
  });

  it('detects a modified row', () => {
    const rows = chain();
    rows[1].metadata = { n: 99 };
    expect(verifyChain(rows)).toMatchObject({ valid: false, brokenAt: 'id2' });
  });

  it('detects a removed row', () => {
    const rows = chain();
    rows.splice(1, 1);
    expect(verifyChain(rows)).toMatchObject({ valid: false, brokenAt: 'id3' });
  });
});

describe('audit csv', () => {
  it('quotes fields and neutralises formula injection', () => {
    const csv = toCsv([{ a: '=HYPERLINK("x")', b: 'say "hi"', c: { k: 1 } }], ['a', 'b', 'c']);
    expect(csv.split('\n')[1]).toBe(`"'=HYPERLINK(""x"")","say ""hi""","{""k"":1}"`);
  });
});

describe('audit partitions', () => {
  it('lists months across a year boundary', () => {
    expect(monthsFrom('2026-11', 4)).toEqual(['2026-11', '2026-12', '2027-01', '2027-02']);
  });

  it('builds partition DDL and rejects bad months', () => {
    expect(createPartitionSql('2026-12')).toContain("FOR VALUES FROM ('2026-12-01') TO ('2027-01-01')");
    expect(partitionName('2026-12')).toBe('audit_events_2026_12');
    expect(() => createPartitionSql("2026-12'; DROP")).toThrow();
  });

  it('marks only fully expired months', () => {
    const cutoff = new Date('2026-03-15T00:00:00Z');
    expect(expiredMonths(['2026-01', '2026-02', '2026-03', '2026-04'], cutoff)).toEqual(['2026-01', '2026-02']);
  });
});

describe('audit config defaults', () => {
  it('is safe by default', () => {
    const c = getAuditConfig({});
    expect(c).toMatchObject({ enabled: true, partitioning: true, retentionDays: 365, retentionDrop: false, asyncWrite: true });
  });
  it('only drops when explicitly enabled', () => {
    expect(getAuditConfig({ AUDIT_RETENTION_DROP: 'yes' }).retentionDrop).toBe(false);
    expect(getAuditConfig({ AUDIT_RETENTION_DROP: 'true' }).retentionDrop).toBe(true);
    expect(getAuditConfig({ AUDIT_PARTITIONING: 'false' }).partitioning).toBe(false);
  });
});
