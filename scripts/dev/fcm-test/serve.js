// Zero-dependency static server for the FCM test page (service workers need http://localhost or https).
// Usage: node scripts/dev/fcm-test/serve.js [port]   (default 8085). The API must allow this origin: CORS_ORIGIN=http://localhost:8085
const http = require('http');
const fs = require('fs');
const path = require('path');

const root = __dirname;
const port = Number(process.argv[2]) || 8085;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };

http.createServer((req, res) => {
  const name = decodeURIComponent((req.url || '/').split('?')[0]);
  const file = path.join(root, name === '/' ? 'index.html' : name);
  if (!file.startsWith(root + path.sep) || path.basename(file) === 'serve.js' || !fs.existsSync(file)) {
    res.writeHead(404); return res.end('Not found');
  }
  res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(file).pipe(res);
}).listen(port, '127.0.0.1', () => process.stdout.write(`FCM test page: http://localhost:${port}\n`));
