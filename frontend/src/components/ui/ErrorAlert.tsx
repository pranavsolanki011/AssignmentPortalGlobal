import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Check, Loader2 } from 'lucide-react';

interface ErrorAlertProps {
  message: string;
}

export const ErrorAlert: React.FC<ErrorAlertProps> = ({ message }) => {
  return (
    <div
      className="mx-4 my-4 rounded-lg border border-rose-200 bg-rose-50/70 px-4 py-3 text-rose-700 text-sm font-medium flex items-center justify-center gap-2 animate-shake"
      role="alert"
    >
      <AlertCircle size={16} className="shrink-0" />
      <span>{message}</span>
    </div>
  );
};

interface SubmitButtonProps {
  submitting?: boolean;
  idleText: string;
  submittingText: string;
  successText?: string;
  disabled?: boolean;
  className?: string;
}

/**
 * Submit button with three visual phases:
 * idle → submitting (spinner) → brief animated check-mark pop on success.
 * The success phase is purely visual and auto-resets; no logic changes.
 */
export const SubmitButton: React.FC<SubmitButtonProps> = ({
  submitting,
  idleText,
  submittingText,
  successText,
  disabled,
  className,
}) => {
  const [justSucceeded, setJustSucceeded] = useState(false);
  const wasSubmitting = useRef(false);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    if (submitting) {
      wasSubmitting.current = true;
      if (timer.current !== null) window.clearTimeout(timer.current);
      return;
    }
    // submitting just went true → false: show the check pop briefly
    if (wasSubmitting.current) {
      wasSubmitting.current = false;
      setJustSucceeded(true);
      timer.current = window.setTimeout(() => setJustSucceeded(false), 1300);
    }
    return () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    };
  }, [submitting]);

  const showSuccess = !submitting && justSucceeded;

  return (
    <button
      type="submit"
      disabled={disabled || submitting}
      className={`btn-primary ${
        className ?? 'w-full'
      }`}
    >
      {submitting && <Loader2 className="animate-spin mr-2" size={16} />}
      {!submitting && showSuccess && (
        <Check className="animate-pop-in mr-1.5" size={17} strokeWidth={3} />
      )}
      {submitting ? submittingText : showSuccess ? (successText ?? idleText) : idleText}
    </button>
  );
};
