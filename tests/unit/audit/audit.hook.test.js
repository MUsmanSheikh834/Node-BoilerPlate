const { decide, buildHttpEvent, resourceTypeFromRoute, outcomeFor } = require('../../../src/hooks/audit.hook');

describe('audit hook decisions', () => {
  const d = (o) => decide({ method: 'GET', statusCode: 200, routeUrl: '/api/v1/orders', ...o });

  it('audits mutating methods', () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) expect(d({ method }).audit).toBe(true);
  });
  it('ignores successful reads', () => {
    expect(d({}).audit).toBe(false);
  });
  it('audits denied requests, including reads', () => {
    expect(d({ statusCode: 403 }).audit).toBe(true);
    expect(d({ statusCode: 401, method: 'GET' }).audit).toBe(true);
  });
  it('excludes health, metrics and documentation, even when mutating', () => {
    for (const routeUrl of ['/health', '/health/ready', '/metrics', '/documentation', '/documentation/json']) {
      expect(d({ method: 'POST', routeUrl }).audit).toBe(false);
    }
  });
  it('lets a route opt out, even when denied', () => {
    expect(d({ method: 'POST', routeConfig: { audit: false } }).audit).toBe(false);
    expect(d({ statusCode: 403, routeConfig: { audit: false } }).audit).toBe(false);
  });
  it('lets a route opt in (a GET) with an object', () => {
    expect(d({ routeConfig: { audit: { action: 'report.view' } } }).audit).toBe(true);
  });
  it('skips unmatched routes unless denied', () => {
    expect(d({ method: 'POST', routeUrl: undefined, statusCode: 404 }).audit).toBe(false);
  });
});

describe('audit hook event', () => {
  const reply = { statusCode: 200 };
  const req = (o = {}) => ({
    method: 'PUT', id: 'req-1', ip: '1.2.3.4', headers: { 'user-agent': 'jest' }, params: { orderId: 'o1' },
    query: {}, body: { status: 'shipped', password: 'x' }, user: { id: 'u1', role: 'admin' },
    routeOptions: { url: '/api/v1/orders/:orderId/status', config: {} }, ...o
  });

  it('captures actor, route pattern (not the raw url), ids and request id', () => {
    expect(buildHttpEvent(req(), reply)).toMatchObject({
      actor: { id: 'u1', role: 'admin' }, action: 'http.PUT', resourceType: 'orders', resourceId: 'o1',
      outcome: 'success', statusCode: 200, requestId: 'req-1', ip: '1.2.3.4', userAgent: 'jest',
      method: 'PUT', route: '/api/v1/orders/:orderId/status'
    });
  });
  it('applies route overrides', () => {
    const e = buildHttpEvent(req({ routeOptions: { url: '/x', config: { audit: { action: 'order.ship', resourceType: 'order' } } } }), reply);
    expect(e).toMatchObject({ action: 'order.ship', resourceType: 'order' });
  });
  it('marks anonymous callers and maps outcomes', () => {
    expect(buildHttpEvent(req({ user: undefined }), { statusCode: 401 })).toMatchObject({ actor: { id: null, role: 'anonymous' }, outcome: 'denied' });
    expect(outcomeFor(403)).toBe('denied');
    expect(outcomeFor(500)).toBe('failure');
    expect(outcomeFor(204)).toBe('success');
  });
  it('derives the resource type from the first static segment', () => {
    expect(resourceTypeFromRoute('/api/v1/product-categories/:id')).toBe('product-categories');
    expect(resourceTypeFromRoute('/health')).toBe('health');
  });
});
