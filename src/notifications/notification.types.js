// Type registry: type -> { title, body, channels, priority, emailSubject?, fallbacks?, unreadFallback?, push? }
// push (optional): { dataOnly?: boolean, android?, apns?, webpush? } FCM options, see providers/push.js
// Apps add types in src/notifications/types/*.js (each exports an object { typeName: definition }) or at runtime
// with registerType(). Templates use {{var}}; see notification.template.js.
const fs = require('fs');
const path = require('path');
const { render } = require('./notification.template');

const PRIORITIES = ['low', 'normal', 'high', 'urgent'];
const types = new Map();

const registerType = (name, definition) => {
  if (!name || typeof name !== 'string') throw new Error('Notification type name must be a non-empty string');
  if (!definition || typeof definition.title !== 'string' || typeof definition.body !== 'string') {
    throw new Error(`Notification type '${name}' needs string title and body templates`);
  }
  const priority = definition.priority || 'normal';
  if (!PRIORITIES.includes(priority)) throw new Error(`Notification type '${name}' has invalid priority '${priority}'`);
  types.set(name, { channels: ['in_app'], ...definition, priority, name });
  return types.get(name);
};

const getType = (name) => types.get(name) || null;
const listTypes = () => [...types.keys()];

const renderType = (definition, data = {}, { escape = false } = {}) => ({
  title: render(definition.title, data, { escape }),
  body: render(definition.body, data, { escape })
});

// Loads every src/notifications/types/*.js; a broken file is skipped by the caller's logger, never fatal
const discoverTypes = (dir = path.join(__dirname, 'types'), onError = () => {}) => {
  if (!fs.existsSync(dir)) return;
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.js') && !f.includes('.test.'))) {
    try {
      for (const [name, definition] of Object.entries(require(path.join(dir, file)))) registerType(name, definition);
    } catch (err) {
      onError(err, file);
    }
  }
};

module.exports = { registerType, getType, listTypes, renderType, discoverTypes, PRIORITIES };
