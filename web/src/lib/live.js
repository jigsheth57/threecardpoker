import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Server-Sent Events with a safety net. The browser's EventSource already reconnects by itself; on
 * top of that we reopen the stream manually if it ends up CLOSED, if the server's 15 s heartbeat
 * goes missing (a half-dead connection), and when the tab becomes visible or the network returns.
 * Returns `connected` so the UI can show a "Reconnecting…" hint.
 */
export function useEventStream(url, { onOpen, onMessage }) {
  const cb = useRef({});
  cb.current = { onOpen, onMessage };
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    let es, dead = false, wait = 500, timer, last = Date.now();
    const close = () => { if (es) { es.onopen = es.onmessage = es.onerror = null; es.close(); es = null; } };
    const open = () => {
      if (dead) return;
      close();
      clearTimeout(timer);
      es = new EventSource(url);
      last = Date.now();
      es.onopen = () => { wait = 500; last = Date.now(); setConnected(true); cb.current.onOpen?.(); };
      es.onmessage = (e) => { last = Date.now(); try { cb.current.onMessage?.(JSON.parse(e.data)); } catch { /* ignore */ } };
      es.addEventListener('ping', () => { last = Date.now(); });
      es.onerror = () => {
        setConnected(false);
        // EventSource retries on its own while CONNECTING; only step in once it gives up.
        if (es && es.readyState === 2) timer = setTimeout(open, (wait = Math.min(wait * 2, 5000)));
      };
    };
    open();
    const watchdog = setInterval(() => { if (Date.now() - last > 40000) open(); }, 10000);
    const wake = () => { if (document.visibilityState !== 'hidden' && (!es || es.readyState !== 1 || Date.now() - last > 20000)) open(); };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    return () => {
      dead = true; clearTimeout(timer); clearInterval(watchdog);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
      close();
    };
  }, [url]);
  return connected;
}

/** POST a player action; retries on network errors. Resolves to the JSON reply (or {error}). */
export async function postAction(body, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch('/api/player', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      return await r.json();
    } catch {
      await new Promise((ok) => setTimeout(ok, 400 * (i + 1)));
    }
  }
  return { error: 'Connection problem. Check your network and try again.' };
}

/** Whole seconds remaining until `deadline` (ms epoch), refreshed 4x/second. */
export function useCountdown(deadline) {
  const calc = () => (deadline ? Math.max(0, Math.ceil((deadline - Date.now()) / 1000)) : null);
  const [left, setLeft] = useState(calc);
  useEffect(() => {
    setLeft(calc());
    const t = setInterval(() => setLeft(calc()), 250);
    return () => clearInterval(t);
  }, [deadline]); // eslint-disable-line react-hooks/exhaustive-deps
  return left;
}

export const money = (n) => (n < 0 ? '-' : n > 0 ? '+' : '') + '$' + Math.abs(n);
export const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
