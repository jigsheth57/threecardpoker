import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { reducedMotion } from './lib/live.js';

const TABS = ['How to play', 'Payouts', 'Strategy'];

function HowTo() {
  return (
    <>
      <h3>The goal</h3>
      <p>Beat the dealer with the best <b>3-card</b> hand. You play against the dealer only, never the other players.</p>
      <h3>A hand, step by step</h3>
      <ol>
        <li><b>Bet.</b> Place an <b>Ante</b> (min $1). Add an optional <b>Pair Plus</b> side bet if you like.</li>
        <li><b>Look.</b> You and the dealer each get 3 cards. Only you can see yours.</li>
        <li><b>Decide.</b> <b>Fold</b> and lose your Ante, or <b>Play</b> by adding a Play bet of <b>1x, 2x or 3x</b> your Ante.</li>
        <li><b>Showdown.</b> The dealer turns their cards over. The dealer needs <b>Queen-high or better</b> to qualify.</li>
      </ol>
      <h3>Who wins</h3>
      <ul>
        <li><b>Dealer doesn&rsquo;t qualify:</b> your Ante pays 1:1 and your Play bet is returned.</li>
        <li><b>Dealer qualifies and you beat them:</b> Ante and Play both pay 1:1.</li>
        <li><b>Dealer qualifies and beats you:</b> you lose Ante and Play.</li>
        <li><b>Tie:</b> Ante and Play are returned.</li>
      </ul>
      <h3>Hand ranking (best to worst)</h3>
      <ol className="rank">
        <li>Straight flush</li><li>Three of a kind</li><li>Straight</li><li>Flush</li><li>Pair</li><li>High card</li>
      </ol>
      <p className="muted">With only 3 cards, a straight is harder to make than a flush, so a straight beats a flush. A-2-3 is the lowest straight and Q-K-A the highest; K-A-2 doesn&rsquo;t count.</p>
      <p className="muted">The dealer deals from three 52-card decks, so the same card can show up twice in one hand.</p>
    </>
  );
}

function Payouts() {
  const Row = ({ a, b }) => <tr><td>{a}</td><td>{b}</td></tr>;
  return (
    <>
      <h3>Pair Plus (optional)</h3>
      <p>Based only on <i>your</i> 3 cards. It pays even if you fold or the dealer wins.</p>
      <table className="paytable"><tbody>
        <Row a="Straight flush" b="40 to 1" /><Row a="Three of a kind" b="30 to 1" /><Row a="Straight" b="6 to 1" />
        <Row a="Flush" b="3 to 1" /><Row a="Pair" b="1 to 1" /><Row a="High card" b="Loses" />
      </tbody></table>
      <h3>Ante Bonus (automatic)</h3>
      <p>Paid on your Ante when you <b>play</b> with a straight or better, even if you lose to the dealer or the dealer doesn&rsquo;t qualify.</p>
      <table className="paytable"><tbody>
        <Row a="Straight flush" b="5 to 1" /><Row a="Three of a kind" b="4 to 1" /><Row a="Straight" b="1 to 1" />
      </tbody></table>
      <h3>Play bet</h3>
      <p>Your Play bet is 1x, 2x or 3x your Ante. It wins or loses 1:1 against a qualifying dealer, and is returned if the dealer doesn&rsquo;t qualify or you tie.</p>
      <p className="muted">Example: $10 Ante, 2x Play ($20), dealer qualifies and you win: you win $10 + $20 = $30.</p>
    </>
  );
}

function Strategy() {
  return (
    <>
      <h3>Play or fold?</h3>
      <p>The classic rule: <b>play with Queen-6-4 or better</b>, and <b>fold anything lower</b>. Q-6-4 means Queen high with a 6 as the next card, or any hand that outranks it. Pair, flush, straight and better are always plays.</p>
      <ul>
        <li>Folding costs your Ante for sure. Playing a weak hand risks more, so don&rsquo;t chase with 10-high junk.</li>
        <li>If the dealer misses Queen-high you still get paid on your Ante, which is why marginal hands are worth playing.</li>
      </ul>
      <h3>How big a Play bet?</h3>
      <p>This table lets you choose <b>1x to 3x</b>. A sensible rule of thumb:</p>
      <ul>
        <li><b>1x</b> with marginal hands: Queen-high through King-high.</li>
        <li><b>2x</b> with an Ace-high or a low pair.</li>
        <li><b>3x</b> with a good pair or better, when you are well ahead of what the dealer usually holds.</li>
      </ul>
      <p className="muted">The dealer qualifies roughly two hands in three, so strong hands win extra money on the bigger Play bet. Keep enough chips: a larger multiplier needs more than your Ante.</p>
      <h3>Money tips</h3>
      <ul>
        <li><b>Pair Plus</b> is fun but costs more over time than the main game. Keep it small.</li>
        <li>You have <b>2 buy-ins</b> in total. Bet a modest Ante so you last more hands.</li>
        <li>Watch the timer: if it runs out in the Decide phase, you are folded automatically.</li>
      </ul>
    </>
  );
}

/** Full-screen "How to play" sheet for phones. */
export default function Rules({ onClose }) {
  const [tab, setTab] = useState(0);
  const sheet = useRef(null);
  useLayoutEffect(() => {
    if (reducedMotion()) return;
    const t = gsap.fromTo(sheet.current, { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: 0.3, ease: 'power3.out' });
    return () => t.kill();
  }, []);
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  const Body = [HowTo, Payouts, Strategy][tab];
  return (
    <div className="rules-backdrop" role="dialog" aria-modal="true" aria-label="How to play" onClick={onClose}>
      <div className="rules-sheet" ref={sheet} onClick={(e) => e.stopPropagation()}>
        <div className="rules-head">
          <b>Rules &amp; strategy</b>
          <button type="button" className="rules-x" onClick={onClose} aria-label="Close rules">&times;</button>
        </div>
        <div className="rules-tabs" role="tablist">
          {TABS.map((t, i) => (
            <button key={t} type="button" role="tab" aria-selected={tab === i} className={tab === i ? 'on' : ''} onClick={() => setTab(i)}>{t}</button>
          ))}
        </div>
        {/* data-lenis-prevent: let this panel scroll natively instead of through the page's smooth scroll */}
        <div className="rules-body" data-lenis-prevent key={tab}><Body /></div>
        <button type="button" className="btn" onClick={onClose}>Got it</button>
      </div>
    </div>
  );
}
