import { AuthProvider, useAuth } from './core';
import { LoginForm, EmployeeResetPasswordForm, SsoCallback } from './components/auth';
import { Dashboard } from './components/dashboard';
import { CandidateRegistrationForm } from './components/onboarding';
import { AssessmentStart, CandidateTest } from './components';
import { decodeToken } from './utils';
import { LandingPage } from './components/landing/LandingPage';

function AppRoutes() {
  const { token, principal, login, logout } = useAuth();

  const urlParams = new URLSearchParams(window.location.search);
  const inviteToken = urlParams.get('invite_token') || urlParams.get('token');
  const emailParam = urlParams.get('email') || '';
  const path = window.location.pathname;

  const isRegistrationPage = path.endsWith('/candidate-register') && Boolean(inviteToken);
  const isAssessmentPage = path.endsWith('/candidate-start-test') && Boolean(inviteToken);
  const isCandidateTestRoute = path.endsWith('/candidate-test') && Boolean(inviteToken);
  const isAssessmentRoute =
    path.endsWith('/candidate-start-test') || path.endsWith('/candidate-test');
  const isResetPasswordPage = path.endsWith('/reset-password');

  const ssoMarker = '/sso-callback/';
  const ssoIndex = path.indexOf(ssoMarker);
  const ssoPathToken =
    ssoIndex !== -1
      ? decodeURIComponent(path.slice(ssoIndex + ssoMarker.length).replace(/^\/+|\/+$/g, ''))
      : null;
  const ssoToken = ssoPathToken || urlParams.get('token');
  const isSsoCallbackPage =
    Boolean(ssoToken) && (ssoIndex !== -1 || path.endsWith('/sso-callback'));

  if (isRegistrationPage && inviteToken) {
    return <CandidateRegistrationForm token={inviteToken} />;
  }

  if (isAssessmentPage && inviteToken) {
    return <AssessmentStart token={inviteToken} />;
  }

  if (isCandidateTestRoute && inviteToken) {
    return <CandidateTest token={inviteToken} />;
  }

  if (isResetPasswordPage) {
    return <EmployeeResetPasswordForm initialEmail={emailParam} />;
  }

  if (isSsoCallbackPage && ssoToken) {
    return <SsoCallback token={ssoToken} onLoginSuccess={login} />;
  }

  if (
    isAssessmentRoute ||
    path.endsWith('/candidate-register') ||
    path.includes('/sso-callback')
  ) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-[var(--canvas)]">
        <div className="max-w-md w-full bg-white shadow-[var(--shadow-2)] rounded-xl border border-[#E5E9F0] p-8 text-center animate-fade-up">
          <h1 className="font-heading text-xl font-semibold text-[#0B1F3A] mb-2">Link invalid</h1>
          <p className="text-sm text-slate-500 mb-6 leading-relaxed">
            This page requires a valid invitation token in the URL. Please open the link from your
            email or contact support.
          </p>
          <a href="/" className="btn-primary">
            Return to Home
          </a>
        </div>
      </div>
    );
  }

  if (token && principal) {
    const compatUser = decodeToken(token) || {
      ...principal,
      id: principal.user_id,
      username: principal.full_name || principal.email,
      role: principal.roles[0] || principal.platform_role || 'employee',
    };
    return <Dashboard user={compatUser} token={token} onLogout={logout} />;
  }

  if (path === '/login') {
    return <LoginForm onLoginSuccess={login} />;
  }

  return <LandingPage />;
}

export default function App() {
  return (
    <AuthProvider>
      <AppRoutes />
    </AuthProvider>
  );
}
