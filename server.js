import express from 'express';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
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
const BASE = (process.env.PUBLIC_URL || `http://${lanIp()}:${PORT}`).replace(/\/$/, '');

const app = express();
app.use(express.static(join(here, 'public')));
app.get('/', (_req, res) => res.redirect('/table.html'));
app.get('/api/join-info', async (_req, res) => {
  const url = `${BASE}/play.html`;
  res.json({ url, qr: await QRCode.toDataURL(url, { margin: 1, width: 480, color: { dark: '#0b3d2e', light: '#ffffff' } }) });
});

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

wss.on('connection', (ws) => {
  let token = null;
  ws.on('message', (raw) => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (m.t === 'table') { tables.add(ws); send(ws, game.tableView()); return; }
    if (m.t === 'join') {
      const t = String(m.token || '').slice(0, 64);
      if (!t) return;
      const r = game.join(t, m.name);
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
    else if (m.t === 'decide') game.decide(token, !!m.play);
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
  console.log(`Players join : ${BASE}/play.html  (scan the QR on the table screen)`);
});
