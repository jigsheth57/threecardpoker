import { useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import gsap from 'gsap';
import { ReactLenis } from 'lenis/react';
import 'lenis/dist/lenis.css';
import './styles.css';
import Play from './Play.jsx';

// Lenis smooth scroll for the phone view, driven by GSAP's ticker (exactly one frame driver).
function SmoothScroll() {
  const ref = useRef(null);
  useEffect(() => {
    const update = (t) => ref.current?.lenis?.raf(t * 1000);
    gsap.ticker.add(update);
    gsap.ticker.lagSmoothing(0);
    return () => gsap.ticker.remove(update);
  }, []);
  return <ReactLenis root options={{ autoRaf: false }} ref={ref} />;
}

createRoot(document.getElementById('root')).render(<><SmoothScroll /><Play /></>);
