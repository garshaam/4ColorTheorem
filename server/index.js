import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { createRoomHub } from './rooms.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
  '.map': 'application/json; charset=utf-8',
};

function safeFile(urlPath) {
  const decoded = decodeURIComponent(urlPath.split('?')[0]);
  const relative = decoded === '/' ? '/index.html' : decoded;
  const resolved = path.normalize(path.join(DIST, relative));
  if (!resolved.startsWith(DIST)) return null;
  return resolved;
}

export async function createGameServer({ host = '127.0.0.1', port = 9002 } = {}) {
  const hub = createRoomHub();
  const server = http.createServer((request, response) => {
    const urlPath = request.url || '/';
    if (urlPath.split('?')[0] === '/health') {
      response.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
      response.end('ok');
      return;
    }
    const filePath = safeFile(urlPath);
    if (!filePath) {
      response.writeHead(403).end('Forbidden');
      return;
    }
    fs.readFile(filePath, (error, data) => {
      if (error) {
        if (urlPath.split('?')[0] !== '/' && !path.extname(urlPath.split('?')[0])) {
          fs.readFile(path.join(DIST, 'index.html'), (indexError, indexData) => {
            if (indexError) {
              response.writeHead(404).end('Not found');
              return;
            }
            response.writeHead(200, { 'content-type': MIME['.html'], 'cache-control': 'no-cache' });
            response.end(indexData);
          });
          return;
        }
        response.writeHead(404).end('Not found');
        return;
      }
      const type = MIME[path.extname(filePath)] || 'application/octet-stream';
      response.writeHead(200, { 'content-type': type, 'cache-control': 'no-cache' });
      response.end(data);
    });
  });

  const wss = new WebSocketServer({ server, path: '/ws' });
  wss.on('connection', (socket) => {
    hub.attach(socket);
    socket.on('message', (raw) => hub.handle(socket, raw));
    socket.on('close', () => hub.leave(socket));
  });

  await new Promise((resolve) => server.listen(port, host, resolve));
  const address = server.address();
  const actualPort = typeof address === 'object' && address ? address.port : port;

  async function close() {
    hub.closeAll();
    for (const client of wss.clients) client.close();
    await new Promise((resolve) => wss.close(resolve));
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }

  return { server, wss, hub, port: actualPort, close };
}

function isMain() {
  const entry = process.argv[1] && path.resolve(process.argv[1]);
  return entry === fileURLToPath(import.meta.url);
}

if (isMain()) {
  const HOST = process.env.HOST || '127.0.0.1';
  const PORT = Number(process.env.PORT) || 9002;
  const game = await createGameServer({ host: HOST, port: PORT });
  console.log(`4ColorTheorem listening on http://${HOST}:${PORT}`);

  let shuttingDown = false;
  async function shutdown() {
    if (shuttingDown) return;
    shuttingDown = true;
    const timer = setTimeout(() => process.exit(0), 8000);
    try {
      await game.close();
    } catch {
      // Keep going so the process still exits.
    }
    clearTimeout(timer);
    process.exit(0);
  }

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}
