import express from 'express';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { existsSync } from 'node:fs';
import QRCode from 'qrcode';
import { Game } from './game.js';

const PORT = Number(process.env.PORT) || 8080;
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

// Live updates use Server-Sent Events (one-way server -> client, auto-reconnecting in the browser).
// Player actions travel the other way as plain HTTP POSTs to /api/player.
const tableStreams = new Set();
const playerStreams = new Map(); // token -> res
const dropTimers = new Map(); // token -> pending disconnect after a dropped stream
const DROP_GRACE_MS = Number(process.env.DROP_GRACE_MS ?? 8000);

let game = null;
game = new Game(() => broadcast());

const sse = (res, o) => res.write(`data: ${JSON.stringify(o)}\n\n`);

function broadcast() {
  if (!game) return;
  const tv = JSON.stringify(game.tableView());
  for (const res of tableStreams) res.write(`data: ${tv}\n\n`);
  for (const [token, res] of playerStreams) {
    const v = game.playerView(token);
    if (v) sse(res, v);
  }
}

function openStream(req, res) {
  req.socket.setTimeout(0);
  req.socket.setNoDelay(true);
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no', // stop nginx-style proxies from buffering the stream
  });
  res.write('retry: 2000\n\n');
}

app.get('/events/table', (req, res) => {
  openStream(req, res);
  tableStreams.add(res);
  sse(res, game.tableView());
  req.on('close', () => tableStreams.delete(res));
});

app.get('/events/player', (req, res) => {
  const token = String(req.query.token || '').slice(0, 64);
  if (!token) return res.status(400).end();
  openStream(req, res);
  clearTimeout(dropTimers.get(token));
  dropTimers.delete(token);
  const old = playerStreams.get(token);
  playerStreams.set(token, res);
  if (old && old !== res) old.end();
  const v = game.playerView(token);
  if (v) sse(res, v);
  // A brief network blip shouldn't cost anyone their seat: wait DROP_GRACE_MS for the browser's
  // automatic reconnect before telling the game the player left. (Mid-hand seats are held anyway.)
  req.on('close', () => {
    if (playerStreams.get(token) !== res) return;
    playerStreams.delete(token);
    dropTimers.set(token, setTimeout(() => { dropTimers.delete(token); game.disconnect(token); }, DROP_GRACE_MS));
  });
});

app.post('/api/player', express.json({ limit: '8kb' }), (req, res) => {
  const m = req.body || {};
  const token = String(m.token || '').slice(0, 64);
  if (!token) return res.status(400).json({ error: 'Missing token' });
  if (m.t === 'join') {
    const r = game.join(token, m.name, clientIp(req));
    if (!r.ok) return res.json({ error: r.error });
    res.json({ ok: true, view: game.playerView(token) });
    return broadcast();
  }
  if (m.t === 'bet') return res.json({ error: game.placeBet(token, m.ante, m.pairPlus) || undefined, ok: true });
  if (m.t === 'unbet') { game.clearBet(token); return res.json({ ok: true }); }
  if (m.t === 'decide') return res.json({ error: game.decide(token, !!m.play, m.mult) || undefined, ok: true });
  if (m.t === 'leave') {
    clearTimeout(dropTimers.get(token));
    dropTimers.delete(token);
    game.leave(token);
    const s = playerStreams.get(token);
    playerStreams.delete(token);
    res.json({ ok: true, left: true });
    return s && s.end();
  }
  res.status(400).json({ error: 'Unknown action' });
});

// Heartbeat keeps idle connections (and proxies) alive and lets clients notice a dead stream.
setInterval(() => {
  for (const res of tableStreams) res.write('event: ping\ndata: 1\n\n');
  for (const res of playerStreams.values()) res.write('event: ping\ndata: 1\n\n');
}, 15000);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Table screen : http://localhost:${PORT}/table.html`);
  console.log(`Players join : ${FIXED_BASE || `http://${lanIp()}:${PORT}`}/play.html  (scan the QR on the table screen)`);
});
