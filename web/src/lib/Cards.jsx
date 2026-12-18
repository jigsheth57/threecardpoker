import { useLayoutEffect, useRef } from 'react';
import gsap from 'gsap';

const SUIT = { S: '♠', H: '♥', D: '♦', C: '♣' };
const RANK = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };

/** One playing card. Deals in on mount, flips when it goes from face-down to face-up. */
export function Card({ card, index = 0 }) {
  const ref = useRef(null);
  const prevFace = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current, face = !!card;
    if (prevFace.current === null) {
      gsap.from(el, { y: -80, x: -30, rotation: -14, opacity: 0, scale: 0.55, duration: 0.6, delay: index * 0.09, ease: 'back.out(1.5)' });
    } else if (prevFace.current !== face) {
      gsap.fromTo(el, { rotationY: 90, transformPerspective: 700 }, { rotationY: 0, duration: 0.5, ease: 'power2.out' });
    }
    prevFace.current = face;
  }, [card, index]);

  if (!card) return <div className="card back" ref={ref} />;
  const r = RANK[card.r] || card.r;
  const red = card.s === 'H' || card.s === 'D';
  return (
    <div className={'card' + (red ? ' red' : '')} ref={ref}>
      <span>{r}{SUIT[card.s]}</span>
      <span className="pip">{SUIT[card.s]}</span>
      <span className="br">{r}{SUIT[card.s]}</span>
    </div>
  );
}

/** A row of `count` cards; faces come from `cards` (null = face-down). */
export function Hand({ cards, count = 3 }) {
  return (
    <div className="cards">
      {Array.from({ length: count }, (_, i) => <Card key={i} index={i} card={cards ? cards[i] : null} />)}
    </div>
  );
}
