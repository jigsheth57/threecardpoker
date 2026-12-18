import { useCallback, useEffect, useRef, useState } from 'react';

/** WebSocket with auto-reconnect. Returns a stable `send(obj)`. */
export function useSocket({ onOpen, onMessage }) {
  const wsRef = useRef(null);
  const cb = useRef({});
  cb.current = { onOpen, onMessage };
  const send = useCallback((o) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === 1) ws.send(JSON.stringify(o));
  }, []);

  useEffect(() => {
    let dead = false, wait = 500, timer;
    const go = () => {
      const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
      wsRef.current = ws;
      ws.onopen = () => { wait = 500; cb.current.onOpen?.(send); };
      ws.onmessage = (e) => cb.current.onMessage?.(JSON.parse(e.data));
      ws.onclose = () => { if (!dead) timer = setTimeout(go, (wait = Math.min(wait * 2, 5000))); };
    };
    go();
    return () => { dead = true; clearTimeout(timer); wsRef.current?.close(); };
  }, [send]);
  return send;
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
