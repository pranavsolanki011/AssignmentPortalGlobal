import { Inbox } from 'lucide-react';

interface EmptyStateProps {
  message: string;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({ message, className }) => {
  return (
    <div className={`py-14 px-6 text-center text-slate-500 text-sm animate-fade-up ${className ?? ''}`}>
      <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
        <Inbox size={20} aria-hidden />
      </div>
      <p className="font-medium text-slate-600">{message}</p>
    </div>
  );
};
