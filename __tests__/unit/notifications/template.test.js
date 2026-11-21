const { render, escapeHtml } = require('../../../modules/notifications/lib/template');
const types = require('../../../modules/notifications/lib/type-registry');
const emailProvider = require('../../../modules/notifications/providers/email');

describe('notification templates', () => {
  it('renders {{var}} and dotted paths, missing values become empty', () => {
    expect(render('Hi {{name}}, #{{order.number}}{{missing}}!', { name: 'Ann', order: { number: 7 } })).toBe('Hi Ann, #7!');
  });

  it('renders {{#each}} blocks', () => {
    expect(render('{{#each items}}[{{this.n}}]{{/each}}', { items: [{ n: 1 }, { n: 2 }] })).toBe('[1][2]');
  });

  it('escapes HTML only when asked', () => {
    const data = { name: '<b>"x"</b>' };
    expect(render('{{name}}', data)).toBe('<b>"x"</b>');
    expect(render('{{name}}', data, { escape: true })).toBe('&lt;b&gt;&quot;x&quot;&lt;/b&gt;');
    expect(escapeHtml("'")).toBe('&#39;');
  });

  it('email provider escapes data values in the html body', () => {
    types.registerType('tpl-test', { title: 'Hello {{name}}', body: 'Order {{orderNumber}}' });
    const { html } = emailProvider.buildMessage({ type: 'tpl-test', title: 'Hello', body: 'x', data: { name: '<script>', orderNumber: '1' } });
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<script>');
  });
});

describe('notification type registry', () => {
  it('registers and renders a type, validating the definition', () => {
    types.registerType('reg-test', { title: 'T {{a}}', body: 'B {{a}}', channels: ['in_app', 'email'], priority: 'high' });
    expect(types.getType('reg-test')).toMatchObject({ channels: ['in_app', 'email'], priority: 'high' });
    expect(types.renderType(types.getType('reg-test'), { a: 1 })).toEqual({ title: 'T 1', body: 'B 1' });
    expect(() => types.registerType('bad', { title: 'x' })).toThrow();
    expect(() => types.registerType('bad2', { title: 'x', body: 'y', priority: 'nope' })).toThrow();
  });

  it('auto-discovers the built-in order types', () => {
    types.discoverTypes();
    for (const t of ['order-created', 'payment-confirmed', 'order-shipped', 'order-delivered', 'order-cancelled', 'order-refunded', 'order-confirmation']) {
      expect(types.getType(t)).not.toBeNull();
    }
  });
});
