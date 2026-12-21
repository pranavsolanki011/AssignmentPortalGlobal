import { LOGO_URL } from '../../utils/logo';

interface LoadingSpinnerProps {
  label?: string;
  className?: string;
}

/**
 * Branded loader: the Highspring logo gently breathing with a thin shimmer
 * progress bar underneath. Pure CSS (transform/opacity only).
 */
export const LoadingSpinner: React.FC<LoadingSpinnerProps> = ({ label, className }) => {
  return (
    <div
      className={`flex flex-col items-center justify-center gap-3 text-slate-400 ${className ?? 'py-12'}`}
      role="status"
      aria-live="polite"
    >
      <img
        src={LOGO_URL}
        alt=""
        aria-hidden
        className="brand-loader__logo h-9 w-auto select-none"
        draggable={false}
      />
      <div className="brand-loader__bar h-1 w-32 rounded-full" />
      {label && <p className="text-xs">{label}</p>}
    </div>
  );
};
