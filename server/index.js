// The laptop host: serves the game and carries messages between browsers and the room.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Room } from './room.js';

const PORT = +(process.env.PORT || 8777), ROOT = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };
const addresses = () => Object.entries(networkInterfaces())
  .filter(([n]) => !/^(lo|docker|br-|veth|virbr|cni|flannel|tun|tap)/.test(n))
  .flatMap(([, a]) => a).filter(a => a.family === 'IPv4' && !a.internal).map(a => `http://${a.address}:${PORT}`);
const room = new Room({ addresses });

const server = http.createServer(async (req, res) => {
  let path; try { path = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400); return res.end(); }
  if (path === '/hello') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(room.hello())); } // lets the Android app find this game
  const rel = normalize(path === '/' ? '/index.html' : path), dir = rel.startsWith('/shared/') ? ROOT : join(ROOT, 'public');
  try {
    const file = join(dir, rel);
    if (!file.startsWith(dir) || !TYPES[extname(file)]) throw 0;
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)], 'cache-control': 'no-cache' }); res.end(body);
  } catch { res.writeHead(404); res.end('Not found'); }
});

const wss = new WebSocketServer({ server, maxPayload: 4096, perMessageDeflate: false });
wss.on('connection', ws => {
  ws._socket.setNoDelay(true);
  const seat = room.connect({ send: s => { if (ws.readyState === 1) ws.send(s); }, close: (c, r) => ws.close(c, r) });
  ws.on('error', () => {}); ws.on('message', seat.message); ws.on('close', seat.close);
});

server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is busy. Try: PORT=8778 npm start` : e.message); process.exit(1); });
server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n  TAPU is running.\n\n  On this computer:   http://localhost:${PORT}`);
  for (const a of addresses()) console.log(`  Friends on Wi-Fi:   ${a}`);
  console.log('\n  Ctrl+C stops it.\n');
});
