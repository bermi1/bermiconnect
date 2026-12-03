import { useEffect, useRef, useState } from 'react';

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Tiny damped spring for numbers (no animation library). Returns the animated value.
 * Jumps straight to the target when the user prefers reduced motion.
 */
export function useSpring(target: number, { stiffness = 170, damping = 22, mass = 1 } = {}) {
  const [value, setValue] = useState(target);
  const s = useRef({ x: target, v: 0, raf: 0, last: 0 });
  useEffect(() => {
    const st = s.current;
    if (prefersReducedMotion()) { st.x = target; st.v = 0; setValue(target); return; }
    cancelAnimationFrame(st.raf);
    st.last = performance.now();
    const step = (t: number) => {
      const dt = Math.min(0.064, (t - st.last) / 1000);
      st.last = t;
      const a = (-stiffness * (st.x - target) - damping * st.v) / mass;
      st.v += a * dt;
      st.x += st.v * dt;
      if (Math.abs(st.v) < 0.01 && Math.abs(st.x - target) < 0.5) { st.x = target; st.v = 0; setValue(target); return; }
      setValue(st.x);
      st.raf = requestAnimationFrame(step);
    };
    st.raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(st.raf);
  }, [target, stiffness, damping, mass]);
  return value;
}

/** Pointer tilt for a card: sets --rx / --ry CSS variables; CSS transitions do the spring. */
export function tiltHandlers(max = 6) {
  return {
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      if (e.pointerType !== 'mouse' || prefersReducedMotion()) return;
      const r = e.currentTarget.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      e.currentTarget.style.setProperty('--rx', `${(-y * max).toFixed(2)}deg`);
      e.currentTarget.style.setProperty('--ry', `${(x * max).toFixed(2)}deg`);
    },
    onPointerLeave: (e: React.PointerEvent<HTMLElement>) => {
      e.currentTarget.style.setProperty('--rx', '0deg');
      e.currentTarget.style.setProperty('--ry', '0deg');
    },
  };
}
