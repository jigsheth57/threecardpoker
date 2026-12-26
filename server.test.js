import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

// Starts the real server and talks to it the way the browsers do: SSE streams + POST actions.
const PORT = 3900 + Math.floor(Math.random() * 90);
const base = `http://127.0.0.1:${PORT}`;
let proc;

test.before(async () => {
  proc = spawn('node', ['server.js'], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try { await fetch(`${base}/api/join-info`); return; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  throw new Error('server did not start');
});
test.after(() => proc.kill());

/** Minimal SSE reader: collects parsed `data:` messages. */
function stream(path) {
  const ac = new AbortController();
  const msgs = [];
  const waiters = [];
  (async () => {
    const res = await fetch(base + path, { signal: ac.signal });
    const dec = new TextDecoder();
    let buf = '';
    for await (const chunk of res.body) {
      buf += dec.decode(chunk, { stream: true });
      let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const block = buf.slice(0, i); buf = buf.slice(i + 2);
        const line = block.split('\n').find((l) => l.startsWith('data: '));
        if (line && !block.includes('event: ping')) { msgs.push(JSON.parse(line.slice(6))); waiters.splice(0).forEach((w) => w()); }
      }
    }
  })().catch(() => {});
  return {
    msgs,
    close: () => ac.abort(),
    until: async (pred, ms = 3000) => {
      const end = Date.now() + ms;
      for (;;) {
        const m = [...msgs].reverse().find(pred);
        if (m) return m;
        if (Date.now() > end) throw new Error('timed out waiting for message');
        await new Promise((r) => { waiters.push(r); setTimeout(r, 100); });
      }
    },
  };
}
const post = (body) => fetch(`${base}/api/player`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());

test('table stream sends a snapshot; join and bet flow through SSE', async () => {
  const table = stream('/events/table');
  const phone = stream('/events/player?token=tok-a');
  const first = await table.until((m) => m.view === 'table');
  assert.equal(first.view, 'table');

  const j = await post({ t: 'join', token: 'tok-a', name: 'Ann' });
  assert.equal(j.ok, true);
  assert.equal(j.view.me.name, 'Ann');
  const mine = await phone.until((m) => m.view === 'player' && m.me?.name === 'Ann');
  assert.equal(mine.me.chips, 100);
  await table.until((m) => m.seats?.some((s) => s?.name === 'Ann'));

  const bad = await post({ t: 'bet', token: 'tok-a', ante: 1000, pairPlus: 0 });
  assert.ok(bad.error, 'oversized bet is rejected with an error');
  const ok = await post({ t: 'bet', token: 'tok-a', ante: 5, pairPlus: 0 });
  assert.equal(ok.error, undefined);
  await phone.until((m) => m.view === 'player' && m.bet);
  table.close(); phone.close();
});

test('the table stream never carries anyone\'s cards before showdown', async () => {
  const table = stream('/events/table');
  await table.until((m) => m.view === 'table');
  assert.ok(!JSON.stringify(table.msgs).includes('"cards":['), 'no card arrays in table views before showdown');
  table.close();
});

test('rejects bad requests and leaving works', async () => {
  assert.equal((await fetch(`${base}/events/player`)).status, 400);
  assert.ok((await post({ t: 'nope', token: 'x' })).error);
  await post({ t: 'join', token: 'tok-b', name: 'Bo' });
  const r = await post({ t: 'leave', token: 'tok-b' });
  assert.equal(r.left, true);
});
