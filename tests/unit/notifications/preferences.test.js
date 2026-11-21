const { isChannelAllowed, quietUntil, planChannels } = require('../../../src/notifications/notification.preferences');

describe('notification preferences', () => {
  it('defaults to enabled; the most specific row wins', () => {
    expect(isChannelAllowed([], 'x', 'email')).toBe(true);
    const prefs = [
      { type: '*', channel: 'email', enabled: false },
      { type: 'order-shipped', channel: 'email', enabled: true }
    ];
    expect(isChannelAllowed(prefs, 'order-shipped', 'email')).toBe(true);
    expect(isChannelAllowed(prefs, 'order-created', 'email')).toBe(false);
    expect(isChannelAllowed([{ type: '*', channel: '*', enabled: false }], 'x', 'push')).toBe(false);
  });

  it('never switches in_app off', () => {
    expect(isChannelAllowed([{ type: '*', channel: '*', enabled: false }], 'x', 'in_app')).toBe(true);
  });

  it('computes quiet hours across midnight', () => {
    const prefs = [{ type: '*', channel: '*', enabled: true, quietStart: '22:00', quietEnd: '07:00', timezone: 'UTC' }];
    expect(quietUntil(prefs, new Date('2026-01-01T23:00:00Z')).toISOString()).toBe('2026-01-02T07:00:00.000Z');
    expect(quietUntil(prefs, new Date('2026-01-01T03:00:00Z')).toISOString()).toBe('2026-01-01T07:00:00.000Z');
    expect(quietUntil(prefs, new Date('2026-01-01T12:00:00Z'))).toBeNull();
  });

  it('plans channels: skipped (provider/preference), deferred (quiet hours), urgent bypasses quiet hours', () => {
    const prefs = [
      { type: '*', channel: 'email', enabled: false },
      { type: '*', channel: '*', enabled: true, quietStart: '22:00', quietEnd: '07:00', timezone: 'UTC' }
    ];
    const base = { channels: ['in_app', 'email', 'push', 'sms'], prefs, type: 't', now: new Date('2026-01-01T23:00:00Z'), isEnabled: (c) => c !== 'sms' };
    const plan = planChannels(base);
    expect(plan.send).toEqual(['in_app']);
    expect(plan.skipped).toEqual({ email: 'preference_off', sms: 'provider_disabled' });
    expect(Object.keys(plan.deferred)).toEqual(['push']);
    expect(planChannels({ ...base, priority: 'urgent' }).send).toEqual(['in_app', 'push']);
  });
});
