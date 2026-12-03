import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { CheckCheck } from 'lucide-react';
import { cx } from '../ui';
import { prefersReducedMotion } from '../../lib/spring';

const Hero3D = lazy(() => import('./Hero3D'));

/** 3D only on devices that can afford it: WebGL, no reduced motion, no data saver, enough cores/memory. */
function canRun3D(): boolean {
  if (typeof window === 'undefined' || prefersReducedMotion()) return false;
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  if (nav.connection?.saveData) return false;
  if ((nav.hardwareConcurrency ?? 8) < 4 || (nav.deviceMemory ?? 8) < 4) return false;
  if (new URLSearchParams(window.location.search).has('no3d')) return false;
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch { return false; }
}

const MESSAGES = [
  { who: 'Mzazi wa Neema', t: 'Habari, matokeo ya Neema: Hisabati A, Kiswahili B+. Division I. Hongera!' },
  { who: 'Baba Juma', t: 'Reminder: term 3 fees are due Friday. Asante.' },
  { who: 'Mteja', t: 'Your order #2041 is ready for pickup at Kariakoo.' },
];

/** CSS-only phone: shown at first paint, and kept as the fallback when 3D is off. */
function CssPhone({ still }: { still: boolean }) {
  return (
    <div className="hero-phone-wrap" aria-hidden>
      <div className={cx('hero-phone', still && 'is-still')}>
        <div className="rounded-[30px] bg-[#EEF2EF] h-full overflow-hidden flex flex-col">
          <div className="flex flex-col items-center pt-4 pb-3 bg-white/70 border-b border-line">
            <div className="h-9 w-9 rounded-full bg-brand text-white grid place-items-center text-sm font-bold">S</div>
            <div className="mt-1 text-[12px] font-semibold">SHULEYETU</div>
          </div>
          <div className="flex-1 p-3 flex flex-col justify-end gap-2">
            {MESSAGES.map((m, i) => (
              <div key={m.who} className="hero-bubble bubble text-[13px] max-w-[92%]" style={{ animationDelay: `${0.25 + i * 0.5}s` }}>{m.t}</div>
            ))}
            <div className="hero-bubble self-end flex items-center gap-1 text-[11px] text-ok font-semibold" style={{ animationDelay: '1.9s' }}><CheckCheck className="h-3.5 w-3.5" />Delivered</div>
          </div>
        </div>
      </div>
      <span className="hero-chip hero-chip-a">312 parents</span>
      <span className="hero-chip hero-chip-b">TZS 18 / SMS</span>
    </div>
  );
}

/** If WebGL fails at runtime, quietly keep the CSS phone. */
class Guard extends Component<{ children: ReactNode; onFail: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFail(); }
  render() { return this.state.failed ? null : this.props.children; }
}

export default function HeroVisual() {
  const box = useRef<HTMLDivElement>(null);
  const [want3d, setWant3d] = useState(false);
  const [ready, setReady] = useState(false);
  const [visible, setVisible] = useState(true);
  const [still] = useState(() => prefersReducedMotion());

  // Decide after first paint, when the browser is idle, so the 3D code never delays the page.
  useEffect(() => {
    if (!canRun3D()) return;
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    let id = 0;
    const go = () => setWant3d(true);
    const raf = requestAnimationFrame(() => { id = w.requestIdleCallback ? w.requestIdleCallback(go, { timeout: 1500 }) : window.setTimeout(go, 400); });
    return () => { cancelAnimationFrame(raf); window.clearTimeout(id); };
  }, []);

  // Stop rendering when the hero scrolls out of view.
  useEffect(() => {
    if (!want3d || !box.current || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.05 });
    io.observe(box.current);
    return () => io.disconnect();
  }, [want3d]);

  return (
    <div ref={box} className="relative h-[420px] sm:h-[480px] w-full" data-testid="hero-visual" data-3d={ready ? 'on' : 'off'}>
      <div className={cx('absolute inset-0 transition-opacity duration-700', ready ? 'opacity-0 pointer-events-none' : 'opacity-100')}><CssPhone still={still} /></div>
      {want3d && (
        <div className={cx('absolute inset-0 transition-opacity duration-700', ready ? 'opacity-100' : 'opacity-0')}>
          <Guard onFail={() => { setReady(false); setWant3d(false); }}><Suspense fallback={null}><Hero3D active={visible} onReady={() => setReady(true)} /></Suspense></Guard>
        </div>
      )}
    </div>
  );
}
