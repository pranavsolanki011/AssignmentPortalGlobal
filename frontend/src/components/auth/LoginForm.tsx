import { useState } from 'react';
import { AlertCircle, ArrowLeft, CheckCircle2, Eye, EyeOff, Loader2 } from 'lucide-react';

interface LoginFormProps {
  onLoginSuccess: (token: string) => void;
}

export const LoginForm: React.FC<LoginFormProps> = ({ onLoginSuccess }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  
  const [isForgotPassword, setIsForgotPassword] = useState(false);
  const [forgotPasswordEmail, setForgotPasswordEmail] = useState('');
  const [forgotPasswordSuccess, setForgotPasswordSuccess] = useState(false);

  const handleLogin = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    
    const userVal = username.trim();
    const passVal = password.trim();

    if (!userVal || !passVal) {
      setErrorMessage('Please enter both username and password.');
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);

    try {
      const response = await fetch('/api/auth/login', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/x-www-form-urlencoded',
  },
  body: new URLSearchParams({
    username: userVal,
    password: passVal,
  }).toString(),
});

      const result = await response.json();
      const token = result.access_token || result.data?.access_token;

      if (token) {
        setUsername('');
        setPassword('');
        onLoginSuccess(token);
      } else {
        setErrorMessage(result.message || 'Invalid credentials.');
      }
    } catch (err) {
      setErrorMessage('A network error occurred. Please try again.');
      console.error('Login error:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const emailVal = forgotPasswordEmail.trim();

    if (!emailVal) {
      setErrorMessage('Please enter your email.');
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);

    try {
      const response = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email: emailVal }),
      });

      const result = await response.json();

      if (response.ok && result.success) {
        setForgotPasswordSuccess(true);
        setErrorMessage(null);
      } else {
        setErrorMessage(result.message || 'Failed to request password reset.');
      }
    } catch (err) {
      setErrorMessage('A network error occurred. Please try again.');
      console.error('Forgot password error:', err);
    } finally {
      setIsLoading(false);
    }
  };

  if (isForgotPassword) {
    return (
      <div className="flex items-center justify-center min-h-screen p-4 sm:p-6 bg-[var(--canvas)] font-sans w-full">
        <div id="app-container" className="w-full max-w-[420px] mx-auto">
          <div id="login-view" className="bg-white p-8 sm:p-9 rounded-xl shadow-[var(--shadow-2)] border border-[#E5E9F0] w-full animate-fade-up">
            <img
              className="h-8 w-auto mx-auto mb-7 object-contain"
              src="/highspring/highspring-logo-wide.webp"
              alt="Highspring"
            />
            <h1 className="font-heading text-xl font-semibold text-[#0B1F3A] mb-1.5 text-center">Reset your password</h1>
            <p className="text-sm text-slate-500 mb-6 text-center">Enter your work email and we&apos;ll send a reset link.</p>

            {forgotPasswordSuccess ? (
              <div className="text-center animate-fade-in">
                <div className="mb-6 bg-emerald-50 border border-emerald-200 text-emerald-800 p-4 rounded-lg text-sm flex items-start gap-2.5 text-left">
                  <CheckCircle2 size={18} className="shrink-0 mt-0.5 text-emerald-600" />
                  <span>If the email is registered, a password reset link will be sent shortly.</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsForgotPassword(false);
                    setForgotPasswordSuccess(false);
                    setForgotPasswordEmail('');
                    setErrorMessage(null);
                  }}
                  className="btn-ghost text-sm text-[#1B5CFF] hover:text-[#0F44D8]"
                >
                  <ArrowLeft size={15} />
                  Back to sign in
                </button>
              </div>
            ) : (
              <form onSubmit={handleForgotPassword} className="space-y-4">
                <div>
                  <label htmlFor="email" className="block text-xs font-semibold text-slate-700 mb-1.5">Email Address</label>
                  <input
                    type="email"
                    id="email"
                    value={forgotPasswordEmail}
                    onChange={(e) => setForgotPasswordEmail(e.target.value)}
                    disabled={isLoading}
                    placeholder="name@company.com"
                    className="input-base"
                    required
                  />
                </div>

                {errorMessage && (
                  <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 animate-shake" role="alert">
                    <AlertCircle size={15} className="shrink-0 mt-0.5" />
                    <span>{errorMessage}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isLoading}
                  className="btn-primary w-full py-2.5 mt-2"
                >
                  {isLoading ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      Sending link...
                    </>
                  ) : (
                    'Send Reset Link'
                  )}
                </button>
              </form>
            )}

            {!forgotPasswordSuccess && (
              <div className="mt-6 pt-5 border-t border-[#E5E9F0] text-center">
                <button
                  type="button"
                  onClick={() => {
                    setIsForgotPassword(false);
                    setErrorMessage(null);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-[#0B1F3A] transition-colors cursor-pointer"
                >
                  <ArrowLeft size={14} />
                  Back to sign in
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-center min-h-screen p-4 sm:p-6 bg-[var(--canvas)] font-sans w-full">
      <div id="app-container" className="w-full max-w-[420px] mx-auto">
        <div id="login-view" className="bg-white p-8 sm:p-9 rounded-xl shadow-[var(--shadow-2)] border border-[#E5E9F0] w-full animate-fade-up">
          <img
            className="h-8 w-auto mx-auto mb-7 object-contain"
            src="/highspring/highspring-logo-wide.webp"
            alt="Highspring"
          />
          <h1 className="font-heading text-xl font-semibold text-[#0B1F3A] mb-1.5 text-center">Assessments Portal</h1>
          <p className="text-sm text-slate-500 mb-6 text-center">Sign in with your employee credentials.</p>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label htmlFor="username" className="block text-xs font-semibold text-slate-700 mb-1.5">Username / Email</label>
              <input
                type="text"
                id="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                disabled={isLoading}
                placeholder="Enter your username or email"
                className="input-base"
                required
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="password" className="block text-xs font-semibold text-slate-700">Password</label>
                <button
                  type="button"
                  onClick={() => {
                    setIsForgotPassword(true);
                    setErrorMessage(null);
                  }}
                  className="text-xs text-[#1B5CFF] hover:text-[#0F44D8] font-medium transition-colors cursor-pointer"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  id="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={isLoading}
                  placeholder="Enter your password"
                  className="input-base pr-10"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            {errorMessage && (
              <div id="login-error" className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 animate-shake" role="alert">
                <AlertCircle size={15} className="shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isLoading}
              className="btn-primary w-full py-2.5 mt-2"
            >
              {isLoading ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  Signing in...
                </>
              ) : (
                'Sign In'
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
