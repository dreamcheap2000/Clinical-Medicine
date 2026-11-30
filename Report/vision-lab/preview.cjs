'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '.build');
if (!fs.existsSync(path.join(root, 'index.html'))) throw new Error('Run npm run build before preview.');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.md': 'text/plain' };
http.createServer((request, response) => {
  try {
    if (request.method !== 'GET') { response.writeHead(405); response.end(); return; }
    const route = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
    const file = path.resolve(root, ...route.slice(1).split('/'), ...(route === '/' ? ['index.html'] : []));
    if (!file.startsWith(root + path.sep)) { response.writeHead(403); response.end(); return; }
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) { response.writeHead(404); response.end(); return; }
    const content = fs.readFileSync(file);
    response.writeHead(200, {
      'Content-Type': types[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    });
    response.end(content);
  } catch {
    console.error('Synthetic static preview request failed.');
    response.writeHead(500);
    response.end();
  }
}).listen(8127, '127.0.0.1', () => {
  console.log('Synthetic-only local preview: http://127.0.0.1:8127');
});
