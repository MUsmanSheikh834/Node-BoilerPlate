#!/usr/bin/env node

const io = require('socket.io-client');
const readline = require('readline');
const { faker } = require('@faker-js/faker');

// Configuration
const SOCKET_URL = process.env.SOCKET_URL || `http://localhost:${process.env.PORT || 7000}`;
const AUTH_TOKEN = process.env.AUTH_TOKEN || '';

// Create readline interface
const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

// Socket instances
let mainSocket;
let chatSocket;
let notificationSocket;
let trackingSocket;

// User state
let currentUserId;
let isConnected = false;
let listenersReady = false;

// Colors for console output
const colors = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  red: '\x1b[31m',
  cyan: '\x1b[36m'
};

// Helper functions
const log = (message, color = 'reset') => {
  console.log(`${colors[color]}${message}${colors.reset}`);
};

const prompt = (question) => {
  return new Promise((resolve) => {
    rl.question(`${colors.cyan}${question}${colors.reset}`, resolve);
  });
};

// Connect to server
const connect = async () => {
  log('🔌 Connecting to Socket.io server...', 'yellow');

  mainSocket = io(SOCKET_URL, {
    auth: {
      token: AUTH_TOKEN
    }
  });

  mainSocket.on('connect', () => {
    isConnected = true;
    currentUserId = mainSocket.id;
    log(`✅ Connected to main namespace (ID: ${mainSocket.id})`, 'green');
    if (!listenersReady) {
      listenersReady = true;
      setupEventListeners();
    }
  });

  mainSocket.on('connect_error', (error) => {
    log(`❌ Connection error: ${error.message}`, 'red');
    if (error.message.includes('Authentication')) {
      log('Please provide a valid AUTH_TOKEN environment variable', 'red');
      process.exit(1);
    }
  });

  mainSocket.on('disconnect', (reason) => {
    isConnected = false;
    log(`🔌 Disconnected: ${reason}`, 'yellow');
  });

  // Connect to namespaces
  connectToNamespaces();
};

// Connect to different namespaces
const connectToNamespaces = () => {
  // Chat namespace
  chatSocket = io(`${SOCKET_URL}/chat`, {
    auth: { token: AUTH_TOKEN }
  });

  chatSocket.on('connect', () => {
    log('✅ Connected to chat namespace', 'green');
  });

  chatSocket.on('message:receive', (message) => {
    log(`\n📨 New message from ${message.senderId}: ${message.message}`, 'blue');
  });

  // Notification namespace
  notificationSocket = io(`${SOCKET_URL}/notifications`, {
    auth: { token: AUTH_TOKEN }
  });

  notificationSocket.on('connect', () => {
    log('✅ Connected to notifications namespace', 'green');
  });

  notificationSocket.on('notification:new', (notification) => {
    log(`\n🔔 New notification: ${notification.message}`, 'yellow');
  });

  // Public tracking namespace
  trackingSocket = io(`${SOCKET_URL}/tracking`);

  trackingSocket.on('connect', () => {
    log('✅ Connected to tracking namespace', 'green');
  });
};

// Setup event listeners
const setupEventListeners = () => {
  // Main namespace events
  mainSocket.on('subscribed', (data) => {
    log(`📢 Subscribed to ${data.channel}`, 'green');
  });

  mainSocket.on('unsubscribed', (data) => {
    log(`🔕 Unsubscribed from ${data.channel}`, 'yellow');
  });

  mainSocket.on('order:status', (data) => {
    log(`📦 Order ${data.orderId} status: ${data.status}`, 'blue');
  });

  mainSocket.on('order:updated', (data) => {
    log(`📦 Order ${data.orderId} updated to: ${data.status}`, 'green');
  });

  mainSocket.on('user:status-changed', (data) => {
    log(`👤 User ${data.userId} is now ${data.status}`, 'cyan');
  });

  mainSocket.on('error', (error) => {
    log(`❌ Error: ${error.message}`, 'red');
  });

  // Responses (the server answers each request with an event of the same name)
  for (const event of ['login', 'register', 'user:get', 'user:update', 'user:delete', 'order:create',
    'order:get', 'order:getAll', 'order:cancel', 'order:update']) {
    mainSocket.on(event, (data) => {
      log(`\n📨 ${event}: ${JSON.stringify(data, null, 2)}`, 'blue');
    });
  }

  chatSocket.on('error', (error) => log(`❌ Chat error: ${error.message}`, 'red'));
  notificationSocket.on('error', (error) => log(`❌ Notification error: ${error.message}`, 'red'));
  trackingSocket.on('error', (error) => log(`❌ Tracking error: ${error.message}`, 'red'));

  // Tracking events
  trackingSocket.on('tracking:update', (data) => {
    log('\n📍 Tracking Update:', 'blue');
    log(`  Tracking #: ${data.trackingNumber}`);
    log(`  Status: ${data.status}`);
    log(`  Last Update: ${data.lastUpdate}`);
    log('  Events:', 'yellow');
    data.events.forEach(event => {
      log(`    - ${event.timestamp}: ${event.status} at ${event.location}`);
    });
  });
};

// Command handlers
const commands = {
  help: () => {
    log('\n📚 Available Commands:', 'bright');
    log('  help                - Show this help message');
    log('  status              - Check connection status');
    log('  subscribe <channel> - Subscribe to a channel (orders, notifications, users)');
    log('  unsubscribe <channel> - Unsubscribe from a channel');
    log('  track <orderId>     - Track an order');
    log('  setstatus <status>  - Set user status (online, away, busy, offline)');
    log('  login <email> <pw>  - Log in over the socket (no AUTH_TOKEN needed)');
    log('  orders [status]     - List your orders');
    log('  order <orderId>     - Get an order');
    log('  cancel <id> <why>   - Cancel an order');
    log('  user <userId>       - Get a user (self or admin)');
    log('  send <userId> <msg> - Send a chat message');
    log('  typing <userId>     - Send typing indicator');
    log('  trackpublic <num>   - Track order publicly');
    log('  simulate            - Simulate various events');
    log('  exit                - Disconnect and exit\n');
  },

  status: () => {
    log('\n📊 Connection Status:', 'bright');
    log(`  Main Socket: ${mainSocket?.connected ? '🟢 Connected' : '🔴 Disconnected'}`);
    log(`  Chat Socket: ${chatSocket?.connected ? '🟢 Connected' : '🔴 Disconnected'}`);
    log(`  Notification Socket: ${notificationSocket?.connected ? '🟢 Connected' : '🔴 Disconnected'}`);
    log(`  Tracking Socket: ${trackingSocket?.connected ? '🟢 Connected' : '🔴 Disconnected'}`);
    log(`  Socket ID: ${mainSocket?.id || 'N/A'}\n`);
  },

  subscribe: (channel) => {
    if (!isConnected) {
      log('❌ Not connected to server', 'red');
      return;
    }

    if (!channel) {
      log('❌ Please specify a channel (orders, notifications, users)', 'red');
      return;
    }

    mainSocket.emit('subscribe', { channel, filters: {} });
  },

  unsubscribe: (channel) => {
    if (!isConnected) {
      log('❌ Not connected to server', 'red');
      return;
    }

    if (!channel) {
      log('❌ Please specify a channel', 'red');
      return;
    }

    mainSocket.emit('unsubscribe', { channel });
  },

  track: (orderId) => {
    if (!isConnected) {
      log('❌ Not connected to server', 'red');
      return;
    }

    if (!orderId) {
      log('❌ Please specify an order ID', 'red');
      return;
    }

    mainSocket.emit('order:track', { orderId });
  },

  // Public events: work on an anonymous (no AUTH_TOKEN) main socket
  login: (email, password) => {
    if (!isConnected) {
      log('❌ Not connected to server', 'red');
      return;
    }
    if (!email || !password) {
      log('❌ Usage: login <email> <password>', 'red');
      return;
    }
    mainSocket.emit('login', { email, password });
  },

  orders: (status) => {
    if (!isConnected) {
      log('❌ Not connected to server', 'red');
      return;
    }
    mainSocket.emit('order:getAll', status ? { status } : {});
  },

  order: (orderId) => {
    if (!isConnected || !orderId) {
      log('❌ Usage: order <orderId> (while connected)', 'red');
      return;
    }
    mainSocket.emit('order:get', { orderId });
  },

  cancel: (orderId, ...reason) => {
    if (!isConnected || !orderId || reason.length === 0) {
      log('❌ Usage: cancel <orderId> <reason> (while connected)', 'red');
      return;
    }
    mainSocket.emit('order:cancel', { orderId, reason: reason.join(' ') });
  },

  user: (userId) => {
    if (!isConnected || !userId) {
      log('❌ Usage: user <userId> (while connected)', 'red');
      return;
    }
    mainSocket.emit('user:get', { userId });
  },

  setstatus: (status) => {
    if (!isConnected) {
      log('❌ Not connected to server', 'red');
      return;
    }

    if (!status) {
      log('❌ Please specify a status (online, away, busy, offline)', 'red');
      return;
    }

    mainSocket.emit('user:status', { status });
    log(`✅ Status updated to: ${status}`, 'green');
  },

  send: (userId, ...messageParts) => {
    if (!chatSocket?.connected) {
      log('❌ Not connected to chat', 'red');
      return;
    }

    if (!userId || messageParts.length === 0) {
      log('❌ Usage: send <userId> <message>', 'red');
      return;
    }

    const message = messageParts.join(' ');
    chatSocket.emit('message:send', {
      recipientId: userId,
      message,
      type: 'text'
    });

    chatSocket.once('message:sent', (data) => {
      log(`✅ Message sent (ID: ${data.messageId})`, 'green');
    });
  },

  typing: (userId) => {
    if (!chatSocket?.connected) {
      log('❌ Not connected to chat', 'red');
      return;
    }

    if (!userId) {
      log('❌ Please specify a user ID', 'red');
      return;
    }

    chatSocket.emit('typing:start', { recipientId: userId });
    log('✅ Typing indicator sent', 'green');

    setTimeout(() => {
      chatSocket.emit('typing:stop', { recipientId: userId });
      log('✅ Typing stopped', 'green');
    }, 2000);
  },

  trackpublic: (trackingNumber) => {
    if (!trackingSocket?.connected) {
      log('❌ Not connected to tracking', 'red');
      return;
    }

    if (!trackingNumber) {
      log('❌ Please specify a tracking number', 'red');
      return;
    }

    trackingSocket.emit('track:order', { trackingNumber });
  },

  simulate: async () => {
    log('\n🎭 Running simulations...', 'yellow');

    // Simulate order tracking
    const fakeOrderId = faker.string.uuid();
    log(`\n1️⃣ Simulating order tracking for ${fakeOrderId}`, 'cyan');
    commands.track(fakeOrderId);

    await sleep(1000);

    // Simulate chat message
    const fakeUserId = faker.string.uuid();
    const fakeMessage = faker.lorem.sentence();
    log(`\n2️⃣ Simulating chat message to ${fakeUserId}`, 'cyan');
    commands.send(fakeUserId, fakeMessage);

    await sleep(1000);

    // Simulate public tracking
    const fakeTracking = 'TRACK' + faker.number.int({ min: 100000, max: 999999 });
    log(`\n3️⃣ Simulating public tracking for ${fakeTracking}`, 'cyan');
    commands.trackpublic(fakeTracking);

    await sleep(1000);

    // Simulate status change
    const statuses = ['online', 'away', 'busy'];
    const randomStatus = statuses[Math.floor(Math.random() * statuses.length)];
    log(`\n4️⃣ Simulating status change to ${randomStatus}`, 'cyan');
    commands.setstatus(randomStatus);

    log('\n✅ Simulations complete!', 'green');
  },

  exit: () => {
    log('\n👋 Disconnecting...', 'yellow');
    
    if (mainSocket) mainSocket.disconnect();
    if (chatSocket) chatSocket.disconnect();
    if (notificationSocket) notificationSocket.disconnect();
    if (trackingSocket) trackingSocket.disconnect();
    
    rl.close();
    process.exit(0);
  }
};

// Sleep helper
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// Main CLI loop
const startCLI = async () => {
  while (true) {
    const input = await prompt('\n> ');
    const [command, ...args] = input.trim().split(' ');

    if (commands[command]) {
      commands[command](...args);
    } else if (command) {
      log(`❌ Unknown command: ${command}. Type 'help' for available commands.`, 'red');
    }
  }
};

// Main execution
const main = async () => {
  log(`
${colors.bright}🚀 Socket.io Test Client${colors.reset}
${colors.yellow}========================${colors.reset}

This client allows you to test Socket.io server functionality including:
- Real-time order tracking
- Chat messaging
- Notifications
- Public tracking
- Redis adapter pub/sub

Type 'help' for available commands.
`, 'cyan');

  if (!AUTH_TOKEN) {
    log('\n⚠️  Warning: No AUTH_TOKEN provided. Some features may not work.', 'yellow');
    log('Set AUTH_TOKEN environment variable for authenticated features (only login/register work anonymously).\n', 'yellow');
  }

  await connect();
  await sleep(1000); // Wait for connections
  
  log('\n✨ Ready! Type commands below:', 'green');
  await startCLI();
};

// Handle exit
process.on('SIGINT', () => {
  commands.exit();
});

// Start the client
main().catch(error => {
  log(`\n❌ Fatal error: ${error.message}`, 'red');
  process.exit(1);
});