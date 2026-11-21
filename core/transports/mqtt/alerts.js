// Alert store and creation shared by the MQTT handlers (device status, health, alert topics), moved from
// src/edge/mqtt/handlers.js (phase 5c; `this.storeAlert` became a direct call). Used by core and by modules/notifications.
const crypto = require('crypto');
const { publishToRabbit } = require('../../config/queue');

const createAlert = async (level, alertData) => {
  const alert = {
    id: `alert_${crypto.randomUUID()}`,
    level,
    ...alertData,
    createdAt: new Date()
  };

  // Store alert
  await storeAlert(level, alert);

  // Publish to notification system
  await publishToRabbit('events', 'alert.created', alert);

  return alert;
};

const storeAlert = async (level, alert) => {
  const { cache } = require('../../config/cache');
  const key = `alerts:${level}:${alert.id || crypto.randomUUID()}`;
  
  await cache.set(key, alert, 86400); // 24 hours

  // Add to alert list
  const listKey = `alerts:${level}:list`;
  const alertList = await cache.get(listKey) || [];
  alertList.unshift(alert);
  
  // Keep only last 100 alerts
  if (alertList.length > 100) {
    alertList.pop();
  }
  
  await cache.set(listKey, alertList, 86400);
};


module.exports = { createAlert, storeAlert };
