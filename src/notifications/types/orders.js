// Order notification types (the ones the legacy notification strategy served). Data: orderNumber, total, name, ...
module.exports = {
  'order-confirmation': {
    title: 'Order confirmed',
    body: 'Hi {{name}}, your order #{{orderNumber}} is confirmed. Total: {{total}}.',
    emailSubject: 'Order Confirmation - #{{orderNumber}}',
    channels: ['in_app', 'email', 'sms'],
    priority: 'normal'
  },
  'order-created': {
    title: 'Order received',
    body: 'Your order #{{orderNumber}} has been received.',
    channels: ['in_app', 'email'],
    priority: 'normal'
  },
  'payment-confirmed': {
    title: 'Payment confirmed',
    body: 'Payment for order #{{orderNumber}} was confirmed.',
    channels: ['in_app', 'email'],
    priority: 'normal'
  },
  'order-shipped': {
    title: 'Order shipped',
    body: 'Your order #{{orderNumber}} is on its way. Tracking: {{trackingNumber}} ({{carrier}}).',
    emailSubject: 'Your Order Has Been Shipped - #{{orderNumber}}',
    channels: ['in_app', 'email', 'push'],
    priority: 'high',
    fallbacks: { push: 'sms' }
  },
  'order-delivered': {
    title: 'Order delivered',
    body: 'Your order #{{orderNumber}} has been delivered. Thank you for shopping with us!',
    emailSubject: 'Your Order Has Been Delivered - #{{orderNumber}}',
    channels: ['in_app', 'email'],
    priority: 'normal'
  },
  'order-cancelled': {
    title: 'Order cancelled',
    body: 'Your order #{{orderNumber}} was cancelled.',
    channels: ['in_app', 'email'],
    priority: 'normal'
  },
  'order-refunded': {
    title: 'Refund issued',
    body: 'A refund for order #{{orderNumber}} has been issued.',
    channels: ['in_app', 'email'],
    priority: 'normal'
  }
};
