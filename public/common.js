const SUIT = { S: '♠', H: '♥', D: '♦', C: '♣' };
const RANK = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };

// Cards are built via DOM/text only (names are user-supplied elsewhere; never use innerHTML for them).
export function cardEl(c) {
  const el = document.createElement('div');
  if (!c) { el.className = 'card back'; el.innerHTML = '<span>.</span><span class="pip">.</span><span>.</span>'; return el; }
  const r = RANK[c.r] || c.r;
  el.className = 'card' + (c.s === 'H' || c.s === 'D' ? ' red' : '');
  for (const [cls, t] of [['tl', r + SUIT[c.s]], ['pip', SUIT[c.s]], ['br', r + SUIT[c.s]]]) {
    const s = document.createElement('span'); s.className = cls; s.textContent = t; el.append(s);
  }
  return el;
}

export function renderCards(container, cards, hidden = 3) {
  container.replaceChildren(...(cards ? cards.map(cardEl) : Array.from({ length: hidden }, () => cardEl(null))));
}

export function connect(onOpen, onMsg) {
  let ws, wait = 500;
  const go = () => {
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    ws.onopen = () => { wait = 500; onOpen(ws); };
    ws.onmessage = (e) => onMsg(JSON.parse(e.data));
    ws.onclose = () => setTimeout(go, wait = Math.min(wait * 2, 5000));
  };
  go();
  return { send: (o) => ws && ws.readyState === 1 && ws.send(JSON.stringify(o)) };
}

export function countdown(el, getDeadline) {
  setInterval(() => {
    const d = getDeadline();
    el.textContent = d ? Math.max(0, Math.ceil((d - Date.now()) / 1000)) + 's' : '';
  }, 250);
}

export const money = (n) => (n < 0 ? '-' : n > 0 ? '+' : '') + '$' + Math.abs(n);
