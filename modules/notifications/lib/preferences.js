// Pure preference rules. A preference row is { type, channel, enabled, quietStart?, quietEnd?, timezone? }.
// '*' matches any type / channel; the most specific row wins. Default is enabled. in_app can never be switched off.
// The ('*','*') row also carries the user's quiet hours (HH:MM). Quiet hours hold back push and sms (not urgent ones).
const ALWAYS_ON = ['in_app'];
const QUIET_CHANNELS = ['push', 'sms'];

const isChannelAllowed = (prefs = [], type, channel) => {
  if (ALWAYS_ON.includes(channel)) return true;
  const find = (t, c) => prefs.find((p) => p.type === t && p.channel === c);
  const row = find(type, channel) || find(type, '*') || find('*', channel) || find('*', '*');
  return row ? row.enabled !== false : true;
};

const toMinutes = (hhmm) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm || '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

const minutesOfDay = (date, timezone) => {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: timezone || 'UTC', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date);
    return Number(parts.find((p) => p.type === 'hour').value) * 60 + Number(parts.find((p) => p.type === 'minute').value);
  } catch {
    return minutesOfDay(date, 'UTC');
  }
};

// Returns the Date quiet hours end at, or null when `now` is outside quiet hours / none are set
const quietUntil = (prefs = [], now = new Date()) => {
  const row = prefs.find((p) => p.type === '*' && p.channel === '*');
  const start = toMinutes(row?.quietStart);
  const end = toMinutes(row?.quietEnd);
  if (start === null || end === null || start === end) return null;
  const current = minutesOfDay(now, row.timezone);
  const inside = start < end ? current >= start && current < end : current >= start || current < end;
  if (!inside) return null;
  const wait = (end - current + 1440) % 1440 || 1440;
  return new Date(now.getTime() + wait * 60000);
};

/**
 * @returns {{ send: string[], deferred: Record<string, Date>, skipped: Record<string, string> }}
 *   skipped maps channel -> reason ('provider_disabled' | 'preference_off')
 */
const planChannels = ({ channels, prefs, type, priority = 'normal', now = new Date(), isEnabled = () => true }) => {
  const plan = { send: [], deferred: {}, skipped: {} };
  const until = priority === 'urgent' ? null : quietUntil(prefs, now);
  for (const channel of [...new Set(channels)]) {
    if (!isEnabled(channel)) plan.skipped[channel] = 'provider_disabled';
    else if (!isChannelAllowed(prefs, type, channel)) plan.skipped[channel] = 'preference_off';
    else if (until && QUIET_CHANNELS.includes(channel)) plan.deferred[channel] = until;
    else plan.send.push(channel);
  }
  return plan;
};

module.exports = { isChannelAllowed, quietUntil, planChannels, ALWAYS_ON };
