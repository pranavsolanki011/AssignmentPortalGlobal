interface SkeletonProps {
  className?: string;
}

/**
 * Shimmering placeholder block. Width/height/rounding via className
 * (e.g. "w-40 h-4 rounded-full").
 */
export const Skeleton: React.FC<SkeletonProps> = ({ className }) => {
  return <span aria-hidden className={`skeleton inline-block ${className ?? ''}`} />;
};
