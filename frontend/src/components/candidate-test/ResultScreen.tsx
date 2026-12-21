import { useEffect, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';

type Accent = 'success' | 'warning' | 'danger';

function accentRing(accent: Accent) {
  return accent === 'success'
    ? 'border-emerald-200'
    : accent === 'warning'
      ? 'border-amber-200'
      : 'border-rose-200';
}

function accentColors(accent: Accent) {
  return accent === 'success'
    ? { ping: 'bg-emerald-100', box: 'bg-emerald-50 text-emerald-500 border-emerald-100' }
    : accent === 'warning'
      ? { ping: 'bg-amber-100', box: 'bg-amber-50 text-amber-500 border-amber-100' }
      : { ping: 'bg-rose-100', box: 'bg-rose-50 text-rose-500 border-rose-100' };
}

export const ResultShell: React.FC<{ children: React.ReactNode; accent: Accent }> = ({
  children,
  accent,
}) => {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--canvas)] p-4 font-sans">
      <div
        className={`relative overflow-hidden p-8 sm:p-9 rounded-xl shadow-[var(--shadow-2)] max-w-md w-full text-center border bg-white ${accentRing(accent)} animate-fade-up`}
      >
        <div className="relative z-10">{children}</div>
      </div>
    </div>
  );
};

export const ResultIcon: React.FC<{ accent: Accent; icon: LucideIcon }> = ({
  accent,
  icon: Icon,
}) => {
  const colors = accentColors(accent);
  return (
    <div className="relative w-14 h-14 mx-auto mb-5">
      <div
        className={`relative w-14 h-14 ${colors.box} rounded-xl flex items-center justify-center border animate-pop-in`}
      >
        <Icon size={26} />
      </div>
    </div>
  );
};

/**
 * Animated number count-up. Respects prefers-reduced-motion (renders the final
 * value immediately if reduced motion is on).
 */
export const CountUp: React.FC<{ value: number; durationMs?: number; className?: string }> = ({
  value,
  durationMs = 800,
  className,
}) => {
  const [display, setDisplay] = useState(0);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const reduce =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) {
      // Defer via rAF so we don't call setState synchronously inside the effect.
      rafRef.current = requestAnimationFrame(() => setDisplay(value));
      return () => {
        if (rafRef.current) cancelAnimationFrame(rafRef.current);
      };
    }

    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3); // easeOutCubic
      setDisplay(Math.round(eased * value));
      if (t < 1) rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [value, durationMs]);

  return <span className={className}>{display}</span>;
};

/**
 * Lightweight CSS confetti — a fixed set of falling particles rendered only on
 * the success result. Pure transform/opacity animation; hidden under
 * prefers-reduced-motion via the global rule in index.css.
 */
const CONFETTI_COLORS = ['#1B5CFF', '#17B8DE', '#0E8F62', '#F59E0B', '#8B5CF6', '#EC4899'];
const CONFETTI_PIECES = Array.from({ length: 28 }, (_, i) => ({
  left: (i * 37) % 100,
  delay: (i % 7) * 0.18,
  duration: 2.4 + ((i * 13) % 12) / 10,
  size: 6 + (i % 3) * 2,
  color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
  drift: ((i * 29) % 60) - 30,
  round: i % 4 === 0,
}));

export const Confetti: React.FC = () => {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-50 overflow-hidden">
      {CONFETTI_PIECES.map((p, i) => (
        <span
          key={i}
          className="absolute top-[-4%]"
          style={{
            left: `${p.left}%`,
            width: p.size,
            height: p.round ? p.size : p.size * 1.6,
            backgroundColor: p.color,
            borderRadius: p.round ? '9999px' : '2px',
            opacity: 0,
            animation: `confetti-fall ${p.duration}s linear ${p.delay}s forwards`,
            ['--confetti-drift' as string]: `${p.drift}px`,
            ['--confetti-rotate' as string]: `${(i * 47) % 360}deg`,
          }}
        />
      ))}
      <style>{`
        @keyframes confetti-fall {
          0% { transform: translate3d(0, 0, 0) rotate(0deg); opacity: 1 }
          85% { opacity: 1 }
          100% { transform: translate3d(var(--confetti-drift, 0px), 108vh, 0) rotate(var(--confetti-rotate, 180deg)); opacity: 0 }
        }
      `}</style>
    </div>
  );
};
