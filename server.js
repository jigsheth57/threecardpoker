import express from 'express';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { existsSync } from 'node:fs';
import { WebSocketServer } from 'ws';
import QRCode from 'qrcode';
import { Game } from './game.js';

const PORT = Number(process.env.PORT) || 3000;
const here = dirname(fileURLToPath(import.meta.url));

function lanIp() {
  for (const list of Object.values(networkInterfaces()))
    for (const i of list || []) if (i.family === 'IPv4' && !i.internal) return i.address;
  return 'localhost';
}
const FIXED_BASE = process.env.PUBLIC_URL && process.env.PUBLIC_URL.replace(/\/$/, '');

// The join URL follows how the table screen was opened: a public host name is used
// as-is (honouring reverse-proxy headers); localhost is swapped for the machine's LAN IP.
function joinBase(req) {
  if (FIXED_BASE) return FIXED_BASE;
  const first = (v) => (v ? String(v).split(',')[0].trim() : '');
  const host = first(req.headers['x-forwarded-host']) || req.headers.host || `localhost:${PORT}`;
  const proto = first(req.headers['x-forwarded-proto']) || 'http';
  const hostname = host.replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
  if (['localhost', '127.0.0.1', '::1', '0.0.0.0', ''].includes(hostname)) {
    const port = (host.match(/:(\d+)$/) || [])[1];
    return `${proto}://${lanIp()}${port ? ':' + port : ''}`;
  }
  return `${proto}://${host}`;
}

const app = express();
const DIST = join(here, 'dist');
if (!existsSync(DIST)) console.warn('dist/ not found: run `npm run build` first (npm start does this for you).');
app.use(express.static(DIST));
app.get('/', (_req, res) => res.redirect('/table.html'));
app.get('/api/join-info', async (req, res) => {
  const url = `${joinBase(req)}/play.html`;
  res.json({ url, qr: await QRCode.toDataURL(url, { margin: 1, width: 480, color: { dark: '#0b3d2e', light: '#ffffff' } }) });
});

// A web server only ever sees the client's IP address, never its MAC address (that stays on the local
// network segment), so IP is what buy-ins are tracked by. X-Forwarded-For is honoured for reverse proxies.
function clientIp(req) {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const raw = fwd || req.socket.remoteAddress || '';
  return raw.replace(/^::ffff:/, '');
}

const server = createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });
const tables = new Set();
const sockets = new Map(); // token -> ws

let game = null;
game = new Game(() => broadcast());
function broadcast() {
  if (!game) return;
  const tv = JSON.stringify(game.tableView());
  for (const ws of tables) if (ws.readyState === 1) ws.send(tv);
  for (const [token, ws] of sockets) {
    const v = game.playerView(token);
    if (v && ws.readyState === 1) ws.send(JSON.stringify(v));
  }
}
const send = (ws, o) => ws.readyState === 1 && ws.send(JSON.stringify(o));

wss.on('connection', (ws, req) => {
  let token = null;
  const ip = clientIp(req);
  ws.on('message', (raw) => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (m.t === 'table') { tables.add(ws); send(ws, game.tableView()); return; }
    if (m.t === 'join') {
      const t = String(m.token || '').slice(0, 64);
      if (!t) return;
      const r = game.join(t, m.name, ip);
      if (!r.ok) return send(ws, { view: 'error', error: r.error });
      token = t;
      const old = sockets.get(t);
      sockets.set(t, ws);
      if (old && old !== ws) old.close();
      broadcast();
      return;
    }
    if (!token) return;
    if (m.t === 'bet') { const e = game.placeBet(token, m.ante, m.pairPlus); if (e) send(ws, { view: 'toast', error: e }); }
    else if (m.t === 'unbet') game.clearBet(token);
    else if (m.t === 'decide') { const e = game.decide(token, !!m.play, m.mult); if (e) send(ws, { view: 'toast', error: e }); }
    else if (m.t === 'leave') { game.leave(token); sockets.delete(token); send(ws, { view: 'left' }); }
  });
  ws.on('close', () => {
    tables.delete(ws);
    if (token && sockets.get(token) === ws) { sockets.delete(token); game.disconnect(token); }
  });
});

// Keep the countdown clocks fresh and connections alive.
setInterval(() => wss.clients.forEach((c) => c.ping()), 25000);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Table screen : http://localhost:${PORT}/table.html`);
  console.log(`Players join : ${FIXED_BASE || `http://${lanIp()}:${PORT}`}/play.html  (scan the QR on the table screen)`);
});
