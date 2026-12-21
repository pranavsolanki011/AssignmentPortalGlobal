import { useState, useEffect } from 'react';
import type { DecodedToken } from './types';
import { decodeToken } from './utils';
import { LoginForm, EmployeeResetPasswordForm, SsoCallback } from './components/auth';
import { Dashboard } from './components/dashboard';
import { CandidateRegistrationForm } from './components/onboarding';
import { AssessmentStart, CandidateTest } from './components';

export default function App() {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('employee_token'));
  const [user, setUser] = useState<DecodedToken | null>(() => {
    const savedToken = localStorage.getItem('employee_token');
    return savedToken ? decodeToken(savedToken) : null;
  });

  // Check for candidate registration or assessment-start links
  const urlParams = new URLSearchParams(window.location.search);
  const cid = urlParams.get('cid');
  const regToken = urlParams.get('token');
  const path = window.location.pathname;
  const isRegistrationPage = path.endsWith('/candidate-register') && cid && regToken;
  const isAssessmentPage = path.endsWith('/candidate-start-test') && cid && regToken;
  const isCandidateTestRoute = path.endsWith('/candidate-test') && cid && regToken;
  const isAssessmentRoute = path.endsWith('/candidate-start-test') || path.endsWith('/candidate-test');
  
  const empId = urlParams.get('emp_id');
  const isResetPasswordPage = path.endsWith('/reset-password') && empId && regToken;
  const ssoMarker = '/sso-callback/';
  const ssoIndex = path.indexOf(ssoMarker);
  const ssoPathToken = ssoIndex !== -1
    ? decodeURIComponent(path.slice(ssoIndex + ssoMarker.length).replace(/^\/+|\/+$/g, ''))
    : null;
  const ssoToken = ssoPathToken || urlParams.get('token');
  const isSsoCallbackPage = Boolean(ssoToken) && (ssoIndex !== -1 || path.endsWith('/sso-callback'));

  // Decode token on mount or update
  useEffect(() => {
    if (token) {
      const decoded = decodeToken(token);
      if (decoded) {
        setUser(decoded);
      } else {
        handleLogout();
      }
    }
  }, [token]);

  const handleLoginSuccess = (newToken: string) => {
    localStorage.setItem('employee_token', newToken);
    setToken(newToken);
  };

  const handleLogout = async () => {
    localStorage.removeItem('employee_token');
    localStorage.removeItem('dropdownOptions');
    sessionStorage.removeItem('employee_active_tab');
    setToken(null);
    setUser(null);
    window.location.href = 'https://hipulse.in/';
  };

  // Show candidate registration form if registration link is valid
  if (isRegistrationPage && cid && regToken) {
    return (
      <CandidateRegistrationForm
        cid={parseInt(cid)}
        token={regToken}
      />
    );
  }

  if (isAssessmentPage && cid && regToken) {
    return <AssessmentStart cid={parseInt(cid)} token={regToken} />;
  }

  if (isCandidateTestRoute && cid && regToken) {
    return <CandidateTest cid={parseInt(cid)} token={regToken} />;
  }

  if (isResetPasswordPage && empId && regToken) {
    return <EmployeeResetPasswordForm empId={parseInt(empId)} token={regToken} />;
  }

  if (isSsoCallbackPage && ssoToken) {
    return <SsoCallback token={ssoToken} onLoginSuccess={handleLoginSuccess} />;
  }

  if (isAssessmentRoute || path.endsWith('/candidate-register') || path.endsWith('/reset-password') || path.includes('/sso-callback')) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-[var(--canvas)]">
        <div className="max-w-md w-full bg-white shadow-[var(--shadow-2)] rounded-xl border border-[#E5E9F0] p-8 text-center animate-fade-up">
          <h1 className="font-heading text-xl font-semibold text-[#0B1F3A] mb-2">Link invalid</h1>
          <p className="text-sm text-slate-500 mb-6 leading-relaxed">
            This page requires a valid candidate ID and token in the URL.
            Please open the link from your email or contact support.
          </p>
          <a
            href="/"
            className="btn-primary"
          >
            Return to Sign In
          </a>
        </div>
      </div>
    );
  }

  if (token && user) {
    return <Dashboard user={user} token={token} onLogout={handleLogout} />;
  }

  return (
    <LoginForm onLoginSuccess={handleLoginSuccess} />
  );
}
