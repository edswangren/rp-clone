// Build the site and serve it locally: node tools/serve.js [port] [host]. Host 0.0.0.0 to reach it from a phone.
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const port = Number(process.argv[2] || 8080);
const host = process.argv[3] || '127.0.0.1';
const dir = path.join(__dirname, '..', '_site');
execFileSync(process.execPath, [path.join(__dirname, 'build-site.js'), dir], { stdio: 'inherit' });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png',
  '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.ttf': 'font/ttf' };
http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = path.join(dir, p.endsWith('/') ? p + 'index.html' : p);
  if (!file.startsWith(dir)) { res.writeHead(403).end(); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404).end('not found'); return; }
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(data);
  });
}).listen(port, host, () => console.log(`serving http://${host}:${port}/`));
