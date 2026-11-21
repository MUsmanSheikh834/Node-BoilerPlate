// Provider registry. A provider is { name, isEnabled(), send(notification, recipient) } where send resolves
// { providerMessageId?, skipped?, reason? } or throws (set err.permanent = true for errors that must not be retried).
// Registering a name twice replaces the earlier provider, so an app can swap in Twilio/SES without touching core.
const fs = require('fs');
const path = require('path');

const providers = new Map();

const registerProvider = (provider) => {
  if (!provider || typeof provider.name !== 'string' || typeof provider.send !== 'function') {
    throw new Error('A notification provider needs a name and a send(notification, recipient) function');
  }
  providers.set(provider.name, provider);
  return provider;
};

const getProvider = (name) => providers.get(name) || null;
const isChannelEnabled = (name) => {
  const provider = providers.get(name);
  if (!provider) return false;
  try {
    return typeof provider.isEnabled === 'function' ? !!provider.isEnabled() : true;
  } catch {
    return false;
  }
};
const listChannels = () => [...providers.keys()];
const enabledChannels = () => listChannels().filter(isChannelEnabled);

// Loads modules/notifications/providers/*.js (each exports a provider or an array of providers)
const discoverProviders = (dir = path.join(__dirname, '..', 'providers'), onError = () => {}) => {
  if (!fs.existsSync(dir)) return;
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.js') && !f.includes('.test.'))) {
    try {
      const exported = require(path.join(dir, file));
      [].concat(exported).forEach(registerProvider);
    } catch (err) {
      onError(err, file);
    }
  }
};

module.exports = { registerProvider, getProvider, isChannelEnabled, listChannels, enabledChannels, discoverProviders };
