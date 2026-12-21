import type { ReactNode } from 'react';

interface TableSkeletonProps {
  rows?: number;
  children: ReactNode;
}

/**
 * Animated skeleton for table/filter loading states. `children` renders one
 * skeleton row (shimmer blocks matching column widths); it is repeated
 * `rows` times. Pure CSS shimmer via the .skeleton utility.
 */
export const TableSkeleton: React.FC<TableSkeletonProps> = ({ rows = 5, children }) => {
  return (
    <div role="status" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="stagger-item border-b border-slate-100 py-3.5 px-1"
          style={{ ['--stagger-i' as string]: i }}
        >
          {children}
        </div>
      ))}
    </div>
  );
};
