import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';

interface SsoCallbackProps {
  token: string;
  onLoginSuccess: (token: string) => void;
}

export const SsoCallback: React.FC<SsoCallbackProps> = ({ token, onLoginSuccess }) => {
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const hasExchanged = useRef(false);

  useEffect(() => {
    if (hasExchanged.current) return;
    hasExchanged.current = true;

    // Remove the House Engine token from browser history immediately
    window.history.replaceState({}, document.title, '/');

    const exchangeToken = async () => {
      try {
        const response = await fetch('/api/auth/sso/exchange', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ token }),
        });

        const result = await response.json();
        const hatToken = result.access_token || result.data?.access_token;

        if (response.ok && hatToken) {
          onLoginSuccess(hatToken);
        } else {
          setErrorMessage(result.message || 'SSO authentication failed. Please try again.');
        }
      } catch (err) {
        console.error('SSO exchange error:', err);
        setErrorMessage('A network error occurred during SSO sign-in.');
      }
    };

    exchangeToken();
  }, [token, onLoginSuccess]);

  if (errorMessage) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-[var(--canvas)]">
        <div className="max-w-md w-full bg-white shadow-[var(--shadow-2)] rounded-xl border border-[#E5E9F0] p-8 text-center animate-fade-up">
          <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-rose-50 text-rose-600">
            <AlertCircle size={22} />
          </div>
          <h1 className="font-heading text-xl font-semibold text-[#0B1F3A] mb-2">SSO Sign-In Failed</h1>
          <p className="text-sm text-slate-500 mb-6 leading-relaxed">{errorMessage}</p>
          <a href="/" className="btn-primary">
            Return to Sign In
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-[var(--canvas)]">
      <div className="max-w-sm w-full bg-white shadow-[var(--shadow-2)] rounded-xl border border-[#E5E9F0] p-8 text-center animate-fade-up">
        <Loader2 size={28} className="animate-spin text-[#1B5CFF] mx-auto mb-4" />
        <h1 className="font-heading text-lg font-semibold text-[#0B1F3A] mb-1">Signing you in...</h1>
        <p className="text-sm text-slate-500">Completing House Engine SSO verification.</p>
      </div>
    </div>
  );
};
