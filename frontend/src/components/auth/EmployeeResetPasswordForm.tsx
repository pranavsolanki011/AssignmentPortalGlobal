import { useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, KeyRound } from 'lucide-react';

interface EmployeeResetPasswordFormProps {
  empId: number;
  token: string;
  onSuccess?: () => void;
}

export const EmployeeResetPasswordForm: React.FC<EmployeeResetPasswordFormProps> = ({
  empId,
  token,
  onSuccess,
}) => {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);
    setSuccess(false);

    const passVal = password.trim();
    const confirmPassVal = confirmPassword.trim();

    if (!passVal) {
      setError('Password cannot be empty.');
      setIsSubmitting(false);
      return;
    }

    if (passVal !== confirmPassVal) {
      setError('Passwords do not match.');
      setIsSubmitting(false);
      return;
    }

    try {
      const response = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          emp_id: empId,
          token: token,
          password: passVal,
        }),
      });

      const data = await response.json();

      if (response.ok && data.success) {
        setSuccess(true);
        setPassword('');
        setConfirmPassword('');

        setTimeout(() => {
          if (onSuccess) {
            onSuccess();
          } else {
            window.location.href = '/';
          }
        }, 2000);
      } else {
        setError(data.message || 'Failed to reset password. The link may have expired or is invalid.');
      }
    } catch (err) {
      setError('A network error occurred. Please try again.');
      console.error('Password reset error:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--canvas)] flex items-center justify-center p-4 sm:p-6">
      <div className="bg-white rounded-xl border border-[#E5E9F0] shadow-[var(--shadow-2)] overflow-hidden max-w-[440px] w-full animate-fade-up">
        <div className="p-8 sm:p-9">
          <div className="text-center mb-7">
            <div className="mx-auto h-11 w-11 bg-[#E4EDFF] text-[#0F44D8] rounded-lg flex items-center justify-center mb-4">
              <KeyRound size={20} />
            </div>
            <h1 className="font-heading text-xl font-semibold text-[#0B1F3A]">
              Set Your Password
            </h1>
            <p className="text-sm text-slate-500 mt-1.5">
              Enter your new password below to activate your employee account.
            </p>
          </div>

          {error && (
            <div className="mb-5 bg-rose-50 border border-rose-200 text-rose-700 p-3.5 rounded-lg flex items-start gap-2.5 text-xs font-medium animate-shake" role="alert">
              <AlertCircle size={16} className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="mb-5 bg-emerald-50 border border-emerald-200 text-emerald-800 p-3.5 rounded-lg flex items-start gap-2.5 text-xs font-medium animate-pop-in">
              <CheckCircle2 size={16} className="shrink-0 mt-0.5 text-emerald-600" />
              <span>Password updated successfully! Redirecting you to sign in...</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="password"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                New Password <span className="text-rose-500">*</span>
              </label>
              <input
                type="password"
                id="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                disabled={isSubmitting}
                className="input-base"
                placeholder="••••••••"
              />
            </div>

            <div>
              <label
                htmlFor="confirm_password"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Confirm New Password <span className="text-rose-500">*</span>
              </label>
              <input
                type="password"
                id="confirm_password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                disabled={isSubmitting}
                className="input-base"
                placeholder="••••••••"
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="btn-primary w-full py-2.5 mt-2"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="animate-spin" size={16} />
                  Updating Password...
                </>
              ) : (
                'Set Password'
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
