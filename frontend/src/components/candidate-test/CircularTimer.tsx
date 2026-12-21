import { Clock } from 'lucide-react';
import { formatTime } from './utils';

interface CircularTimerProps {
  timeLeft: number;
  total: number;
}

export const CircularTimer: React.FC<CircularTimerProps> = ({ timeLeft, total }) => {
  const r = 16;
  const c = 2 * Math.PI * r;
  const pct = total > 0 ? Math.max(0, Math.min(1, timeLeft / total)) : 0;
  const urgent = timeLeft < 30;
  const warning = timeLeft < 120 && !urgent;
  const stroke = urgent ? '#e11d48' : warning ? '#d97706' : '#2563eb';
  const chip = urgent
    ? 'bg-rose-50 text-rose-600 ring-rose-200 animate-urgency-pulse'
    : warning
      ? 'bg-amber-50 text-amber-700 ring-amber-200'
      : 'bg-slate-50 text-slate-700 ring-slate-200';

  return (
    <div
      className={`flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-full font-mono text-xs font-semibold tabular-nums ring-1 ${chip}`}
      title={`Time remaining: ${formatTime(timeLeft)}`}
      aria-label={`Time remaining ${formatTime(timeLeft)}`}
      role="timer"
    >
      <svg width="36" height="36" viewBox="0 0 40 40" className="-rotate-90 shrink-0" aria-hidden>
        <circle cx="20" cy="20" r={r} fill="none" stroke="#e2e8f0" strokeWidth="3.5" />
        <circle
          cx="20"
          cy="20"
          r={r}
          fill="none"
          stroke={stroke}
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
          className="transition-[stroke-dashoffset] duration-1000 linear"
        />
      </svg>
      <Clock size={13} className="shrink-0" aria-hidden />
      {formatTime(timeLeft)}
    </div>
  );
};