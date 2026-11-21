// Generic types any app can use. 'system-message' backs the admin "send" endpoint.
module.exports = {
  'system-message': {
    title: '{{title}}',
    body: '{{message}}',
    channels: ['in_app'],
    priority: 'normal'
  },
  welcome: {
    title: 'Welcome',
    body: 'Welcome {{name}}, thanks for joining.',
    emailSubject: 'Welcome!',
    channels: ['in_app', 'email'],
    priority: 'low'
  },
  'email-verification': {
    title: 'Verify your email address',
    body: 'Hi {{name}}, verify your email using this link: {{verificationLink}}',
    emailSubject: 'Verify Your Email Address',
    channels: ['email'],
    priority: 'high'
  },
  'password-reset': {
    title: 'Password reset request',
    body: 'Hi {{name}}, reset your password using this link: {{resetLink}} (valid for 1 hour).',
    emailSubject: 'Password Reset Request',
    channels: ['email'],
    priority: 'urgent'
  }
};
