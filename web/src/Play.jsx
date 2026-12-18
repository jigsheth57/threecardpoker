import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import Particles from './components/reactbits/Particles.jsx';
import ShinyText from './components/reactbits/ShinyText.jsx';
import CountUp from './components/reactbits/CountUp/CountUp.jsx';
import { Hand } from './lib/Cards.jsx';
import { useSocket, useCountdown, money, reducedMotion } from './lib/socket.js';

const getToken = () => {
  let t = localStorage.tcpToken;
  if (!t) t = localStorage.tcpToken = crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now();
  return t;
};
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Wraps a screen; its children rise in with a stagger whenever `k` changes. */
function Stage({ k, children }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const ctx = gsap.context(() => {
      gsap.from(ref.current.children, { y: 26, opacity: 0, duration: 0.5, stagger: 0.07, ease: 'power3.out', clearProps: 'all' });
    }, ref);
    return () => ctx.revert();
  }, [k]);
  return <div className="pbody" ref={ref}>{children}</div>;
}

const Stepper = ({ label, value, onBump }) => (
  <div className="panel">
    <div className="muted">{label}</div>
    <div className="stepper">
      <button type="button" onClick={() => onBump(-5)}>−5</button>
      <button type="button" onClick={() => onBump(-1)}>−</button>
      <b>${value}</b>
      <button type="button" onClick={() => onBump(1)}>+</button>
      <button type="button" onClick={() => onBump(5)}>+5</button>
    </div>
  </div>
);

function JoinForm({ initial, onJoin }) {
  const [name, setName] = useState(initial);
  return (
    <form className="pbody" autoComplete="off" onSubmit={(e) => { e.preventDefault(); onJoin(name.trim() || 'Player'); }}>
      <div className="big gold"><ShinyText text="♠ Join the table ♥" color="#c9a640" shineColor="#fff6d6" speed={3.5} /></div>
      <input id="nameInput" name="player-name" type="text" placeholder="Your name" maxLength={14} value={name}
        onChange={(e) => setName(e.target.value)} autoComplete="off" autoCapitalize="words" autoCorrect="off" spellCheck={false} enterKeyHint="go" />
      <button className="btn" type="submit">Take a seat</button>
    </form>
  );
}

export default function Play() {
  const token = useMemo(getToken, []);
  const [state, setState] = useState(null);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState(null);
  const [ante, setAnte] = useState(5);
  const [pp, setPp] = useState(0);
  const [initialName] = useState(() => localStorage.tcpName || '');
  const toastTimer = useRef();

  const send = useSocket({
    onOpen: (send) => { const n = localStorage.tcpName; if (n) send({ t: 'join', token, name: n }); },
    onMessage: (m) => {
      if (m.view === 'player') { setState(m); setError(null); }
      else if (m.view === 'error') { localStorage.removeItem('tcpName'); setState(null); setError(m.error); }
      else if (m.view === 'toast') { setToast(m.error); clearTimeout(toastTimer.current); toastTimer.current = setTimeout(() => setToast(null), 2500); }
      else if (m.view === 'left') { localStorage.removeItem('tcpName'); setState(null); }
    },
  });
  const left = useCountdown(state?.deadline);
  const join = (name) => { localStorage.tcpName = name; send({ t: 'join', token, name }); };

  let screen;
  if (error) {
    screen = (
      <Stage k="error">
        <div className="panel big">{error}</div>
        <button className="btn" onClick={() => setError(null)}>Try again</button>
      </Stage>
    );
  } else if (!state) {
    screen = <JoinForm initial={initialName} onJoin={join} />;
  } else {
    const k = `${state.phase}-${state.round}-${state.bet ? 1 : 0}-${state.decision}-${state.inRound ? 1 : 0}`;
    screen = (
      <Stage k={k}>
        {state.phase === 'betting' && <Betting state={state} send={send} ante={ante} pp={pp} setAnte={setAnte} setPp={setPp} />}
        {state.phase === 'deciding' && <Deciding state={state} send={send} />}
        {state.phase === 'showdown' && <Showdown state={state} />}
      </Stage>
    );
  }

  return (
    <>
      <div className="bg" aria-hidden="true">
        <Particles particleCount={120} particleSpread={10} speed={0.06} particleColors={['#e6c35c', '#9fe8c4', '#ffffff']} particleBaseSize={80}
          moveParticlesOnHover={false} clickBurst={false} glow={0.7} twinkle={0.5} drift="up" paused={reducedMotion()} />
      </div>
      <div className="app">
        <div className="pbar">
          <span>{state ? `${state.me.name} · seat ${state.me.seat + 1}` : 'Three Card Poker'}</span>
          {state && <span className="gold"><CountUp to={state.me.chips} from={state.me.chips} prefix="$" duration={0.9} trigger="load" /></span>}
          <span className="timer gold">{state && left != null ? left + 's' : ''}</span>
        </div>
        {screen}
        {toast && <div className="toast">{toast}</div>}
      </div>
    </>
  );
}

function Betting({ state, send, ante, pp, setAnte, setPp }) {
  const L = state.limits, chips = state.me.chips;
  const maxAnte = Math.max(L.minAnte, Math.min(L.maxAnte, Math.floor(chips / 2)));
  const a = clamp(ante, L.minAnte, maxAnte);
  const maxPp = Math.min(L.maxPairPlus, Math.max(0, chips - a * 2));
  const p = Math.min(pp, maxPp);
  return (
    <>
      {state.me.rebought && <div className="muted">You were topped up with fresh chips. Good luck!</div>}
      {state.bet ? (
        <>
          <div className="panel">
            <div className="big gold">Bet placed ✓</div>
            <div>Ante ${state.bet.ante}{state.bet.pairPlus ? ` · Pair Plus $${state.bet.pairPlus}` : ''}</div>
            <div className="muted">Waiting for the deal…</div>
          </div>
          <button className="btn ghost" onClick={() => send({ t: 'unbet' })}>Change bet</button>
        </>
      ) : (
        <>
          <Stepper label="ANTE (required)" value={a} onBump={(d) => setAnte(clamp(a + d, L.minAnte, maxAnte))} />
          <Stepper label="PAIR PLUS (optional)" value={p} onBump={(d) => setPp(clamp(p + d, 0, maxPp))} />
          <div className="muted">Keep enough chips to match your ante with a Play bet (you can raise it up to 3x if you can afford it).</div>
          <button className="btn" onClick={() => send({ t: 'bet', ante: a, pairPlus: p })}>Place bet</button>
          <div className="paytable">Pair Plus: Pair 1:1 · Flush 3:1 · Straight 6:1 · Trips 30:1 · Str. Flush 40:1. Paid even if you fold. Ante Bonus (if you play): Straight 1:1 · Trips 4:1 · Str. Flush 5:1.</div>
        </>
      )}
      <button className="btn ghost" onClick={() => confirm('Leave the table?') && send({ t: 'leave' })}>Leave table</button>
    </>
  );
}

const HandPanel = ({ state }) => (
  <div className="panel">
    <Hand key={state.round} cards={state.cards} />
    <div className="big gold">{state.hand}</div>
  </div>
);

function Deciding({ state, send }) {
  if (!state.inRound) return (<><div className="panel big">Hand in progress</div><div className="muted">You’ll be dealt in next round.</div></>);
  if (state.decision) {
    const mult = state.playBet / state.bet.ante;
    return (
      <>
        <HandPanel state={state} />
        <div className={'panel big ' + (state.decision === 'play' ? 'gold' : '')}>{state.decision === 'play' ? `Playing: $${state.playBet} (${mult}x)` : 'Folded'}</div>
        <div className="muted">Waiting for other players…</div>
      </>
    );
  }
  const ante = state.bet.ante, max = state.limits.maxPlayMult;
  return (
    <>
      <HandPanel state={state} />
      <div className="row playrow">
        {Array.from({ length: max }, (_, i) => i + 1).map((m) => (
          <button key={m} className="btn play" disabled={ante * m > state.me.chips} onClick={() => send({ t: 'decide', play: true, mult: m })}>
            PLAY {m}x<small>${ante * m}</small>
          </button>
        ))}
      </div>
      <button className="btn fold" onClick={() => send({ t: 'decide', play: false })}>FOLD</button>
      <div className="muted">Play bet is 1x–{max}x your ${ante} Ante. Dealer needs Queen-high or better to qualify. Folding loses your Ante.</div>
    </>
  );
}

function DealerPanel({ dealer }) {
  return (
    <div className="panel">
      <div className="muted">DEALER · {dealer.qualifies ? 'qualifies' : 'does not qualify'}</div>
      <Hand cards={dealer.cards} />
      <div className="gold">{dealer.hand}</div>
    </div>
  );
}

function Showdown({ state }) {
  if (!state.inRound) return (<><div className="panel big">Showdown</div><DealerPanel dealer={state.dealer} /></>);
  const r = state.result;
  return (
    <>
      <DealerPanel dealer={state.dealer} />
      <HandPanel state={state} />
      <div className="panel">
        <div className={'big ' + (r.net > 0 ? 'gold' : '')}>
          {r.net > 0 ? 'You win ' : r.net < 0 ? 'You lose ' : 'Push'}
          {r.net !== 0 && <CountUp to={Math.abs(r.net)} from={0} prefix="$" duration={1.1} trigger="load" />}
        </div>
        <div className="lines">
          {r.lines.map((l, i) => (
            <div key={i}><span>{l.label}</span><b className={l.net > 0 ? 'net pos' : l.net < 0 ? 'net neg' : ''}>{money(l.net)}</b></div>
          ))}
        </div>
      </div>
      <div className="muted">Next hand starting soon…</div>
    </>
  );
}
