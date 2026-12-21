import type { ReactNode } from 'react';

type BadgeTone = 'green' | 'amber' | 'blue' | 'cyan' | 'grey' | 'red';

interface BadgeProps {
  children: ReactNode;
  tone?: BadgeTone;
  withDot?: boolean;
  className?: string;
}

const toneClass: Record<BadgeTone, string> = {
  green: 'chip-green',
  amber: 'chip-amber',
  blue: 'chip-blue',
  cyan: 'chip-cyan',
  grey: 'chip-grey',
  red: 'chip-red',
};

/**
 * Chip with a quick scale-pop entrance. Status changes re-mount the chip via
 * the tone key so pending → completed plays a fresh color/scale pulse.
 */
export const Badge: React.FC<BadgeProps> = ({ children, tone = 'grey', withDot, className }) => {
  return (
    <span key={tone} className={`chip ${toneClass[tone]} animate-pop-in ${className ?? ''}`}>
      {withDot && <span className="dot" />}
      {children}
    </span>
  );
};
