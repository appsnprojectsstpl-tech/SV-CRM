/**
 * SV CRM - In-App Email & Password Authentication Portal
 * Supports Staff Sign-In, First-Time Super Admin Setup, and Forgot Password Email Reset.
 */

import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import {
  FIREBASE_CONFIG,
  FIREBASE_CONSOLE_AUTH_PROVIDERS_URL,
} from '../../firebase/firebase';
import {
  AuthErrorDisplay,
  isValidEmailFormat,
  mapFirebaseAuthError,
  validateFirstRunAdminInput,
  validatePasswordStrength,
} from '../../utils/authPolicy';

export type AuthPortalMode = 'signin' | 'setup' | 'forgot';

interface AuthPortalProps {
  externalError?: string | null;
  onClearExternalError?: () => void;
  onSignIn: (email: string, password: string) => Promise<void>;
  onFirstRunAdminSetup: (payload: {
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    password: string;
    instituteName: string;
  }) => Promise<void>;
  onSendPasswordReset: (email: string) => Promise<void>;
}

export const AuthPortal: React.FC<AuthPortalProps> = ({
  externalError,
  onClearExternalError,
  onSignIn,
  onFirstRunAdminSetup,
  onSendPasswordReset,
}) => {
  const [mode, setMode] = useState<AuthPortalMode>('signin');

  // Sign-in state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // First-run Super Admin setup state
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [instituteName, setInstituteName] = useState('SV Professionals Training Pvt Ltd');
  const [setupEmail, setSetupEmail] = useState('');
  const [setupPhone, setSetupPhone] = useState('');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirmPassword, setSetupConfirmPassword] = useState('');
  const [showSetupPassword, setShowSetupPassword] = useState(false);

  // Forgot password state
  const [resetEmail, setResetEmail] = useState('');
  const [resetSuccessMessage, setResetSuccessMessage] = useState<string | null>(null);

  // Shared status
  const [submitting, setSubmitting] = useState(false);
  const [authError, setAuthError] = useState<AuthErrorDisplay | null>(null);

  const pwdStrength = validatePasswordStrength(setupPassword);

  const switchMode = (next: AuthPortalMode) => {
    setMode(next);
    setAuthError(null);
    setResetSuccessMessage(null);
    onClearExternalError?.();
  };

  const handleSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    onClearExternalError?.();

    if (!isValidEmailFormat(loginEmail)) {
      setAuthError({
        code: 'validation/email',
        title: 'Invalid Email',
        message: 'Enter a valid work email address to sign in.',
      });
      return;
    }
    if (!loginPassword) {
      setAuthError({
        code: 'validation/password',
        title: 'Password Required',
        message: 'Enter your password to sign in.',
      });
      return;
    }

    setSubmitting(true);
    try {
      await onSignIn(loginEmail.trim(), loginPassword);
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err, FIREBASE_CONFIG.projectId));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    onClearExternalError?.();

    const validation = validateFirstRunAdminInput({
      firstName,
      lastName,
      email: setupEmail,
      phone: setupPhone,
      password: setupPassword,
      confirmPassword: setupConfirmPassword,
    });

    if (!validation.valid) {
      setAuthError({
        code: 'validation/setup',
        title: 'Please Fix Setup Details',
        message: validation.errors[0],
      });
      return;
    }

    setSubmitting(true);
    try {
      await onFirstRunAdminSetup({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: setupEmail.trim(),
        phone: setupPhone.trim(),
        password: setupPassword,
        instituteName: instituteName.trim(),
      });
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err, FIREBASE_CONFIG.projectId));
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setResetSuccessMessage(null);
    onClearExternalError?.();

    if (!isValidEmailFormat(resetEmail)) {
      setAuthError({
        code: 'validation/email',
        title: 'Invalid Email',
        message: 'Enter your registered SV CRM work email address.',
      });
      return;
    }

    setSubmitting(true);
    try {
      await onSendPasswordReset(resetEmail.trim());
      setResetSuccessMessage(
        `Password reset link sent to ${resetEmail.trim()}. Check your inbox and spam folder to choose a new password.`
      );
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err, FIREBASE_CONFIG.projectId));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 font-sans grid grid-cols-1 lg:grid-cols-12 items-stretch">
      {/* LEFT STRUCTURAL BRAND PANEL */}
      <aside className="lg:col-span-5 bg-[#0B2545] text-white px-5 py-4 sm:px-8 sm:py-6 lg:px-12 lg:py-14 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-[#1E3A5F]">
        <div className="space-y-4 lg:space-y-10">
          {/* Brand Wordmark */}
          <div className="flex items-center justify-between lg:justify-start gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 lg:w-10 lg:h-10 rounded-lg bg-[#1E5BC6] flex items-center justify-center font-bold text-white text-base lg:text-lg border border-white/15 shrink-0">
                SV
              </div>
              <div>
                <p className="text-base lg:text-lg font-bold tracking-tight text-white leading-none">SV CRM</p>
                <p className="text-[11px] lg:text-xs text-slate-300 mt-1">SV Professionals Training Institute</p>
              </div>
            </div>
            <span className="lg:hidden text-[11px] font-mono text-slate-400">IST</span>
          </div>

          {/* Primary Value Statement (desktop rail) */}
          <div className="hidden lg:block space-y-4 max-w-md">
            <h1 className="text-3xl font-bold tracking-tight text-white leading-snug [text-wrap:balance]">
              Admissions, Counselling &amp; Enrolment Workspace
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Sign in with your institute email and password. Access, approvals, and student records are governed by your assigned CRM role in Cloud Firestore.
            </p>
          </div>

          {/* Clean Unboxed Institutional Governance Notes (desktop rail) */}
          <div className="hidden lg:block divide-y divide-white/10 border-t border-b border-white/10 max-w-md">
            <div className="py-4">
              <p className="text-sm font-semibold text-white">Role-Based Staff Access</p>
              <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                Super Admin, Admin, Counsellor, and Sales Executive permissions enforced live on every session.
              </p>
            </div>
            <div className="py-4">
              <p className="text-sm font-semibold text-white">Live Cloud Firestore Storage</p>
              <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                Leads, campaigns, discount approvals, and staff directories sync reliably across restarts and devices.
              </p>
            </div>
            <div className="py-4">
              <p className="text-sm font-semibold text-white">Instant Excel Export</p>
              <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                Download filtered object tables or a full multi-sheet CRM backup workbook in one click.
              </p>
            </div>
          </div>
        </div>

        <footer className="hidden lg:flex pt-8 text-xs text-slate-400 flex-wrap items-center gap-2">
          <span>SV Professionals Training Pvt Ltd</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono">IST (GMT+5:30)</span>
        </footer>
      </aside>

      {/* RIGHT INTERACTIVE AUTH WORKSPACE */}
      <main className="lg:col-span-7 flex items-start lg:items-center justify-center p-4 pt-6 sm:p-10 lg:p-16">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-5 sm:p-8 space-y-6">
          {/* Mode Switcher Tabs (Sign In vs First-Time Setup) */}
          {mode !== 'forgot' && (
            <div
              role="tablist"
              aria-label="Authentication Mode"
              className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signin'}
                onClick={() => switchMode('signin')}
                className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  mode === 'signin'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Staff Sign In
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'setup'}
                onClick={() => switchMode('setup')}
                className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  mode === 'setup'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                First-Time Admin Setup
              </button>
            </div>
          )}

          {/* External Error (e.g. Account Frozen / Deactivated / Unregistered) */}
          {externalError && (
            <div
              role="alert"
              className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold text-rose-900">Access Denied</p>
                <p className="text-rose-800 leading-relaxed">{externalError}</p>
              </div>
            </div>
          )}

          {/* Inline Auth Error (with Firebase Console Provider Guide when Email/Password not enabled) */}
          {authError && (
            <div
              role="alert"
              className={`p-3.5 rounded-lg border text-xs flex items-start gap-2.5 ${
                authError.needsEmailPasswordProviderEnable
                  ? 'bg-amber-50 border-amber-200 text-amber-950'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              <AlertCircle
                className={`w-4 h-4 shrink-0 mt-0.5 ${
                  authError.needsEmailPasswordProviderEnable ? 'text-amber-600' : 'text-rose-600'
                }`}
              />
              <div className="space-y-1.5 min-w-0">
                <p className="font-semibold">{authError.title}</p>
                <p className="leading-relaxed">{authError.message}</p>
                {authError.needsEmailPasswordProviderEnable && (
                  <a
                    href={authError.consoleProvidersUrl || FIREBASE_CONSOLE_AUTH_PROVIDERS_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-semibold text-[#1E5BC6] hover:underline pt-1"
                  >
                    <span>Open Firebase Sign-In Providers</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </div>
          )}

          {/* MODE 1: STAFF SIGN IN */}
          {mode === 'signin' && (
            <form onSubmit={handleSignInSubmit} className="space-y-5" noValidate>
              <div>
                <h2 className="text-xl font-bold text-slate-900">Sign in to your account</h2>
                <p className="text-xs text-slate-500 mt-1">
                  Enter the email and password provided by your SV CRM Administrator.
                </p>
              </div>

              <div className="space-y-4">
                <div>
                  <label
                    htmlFor="signin-email"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Work Email
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="signin-email"
                      type="email"
                      autoComplete="username"
                      value={loginEmail}
                      onChange={e => setLoginEmail(e.target.value)}
                      placeholder="name@svprofessionals.in"
                      className="w-full pl-9 pr-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1E5BC6] focus:border-[#1E5BC6]"
                      required
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="signin-password"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setResetEmail(loginEmail);
                        switchMode('forgot');
                      }}
                      className="text-xs font-semibold text-[#1E5BC6] hover:underline whitespace-nowrap"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="signin-password"
                      type={showLoginPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={loginPassword}
                      onChange={e => setLoginPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full pl-9 pr-10 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1E5BC6] focus:border-[#1E5BC6]"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowLoginPassword(prev => !prev)}
                      aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 rounded focus-visible:outline-2 focus-visible:outline-[#1E5BC6]"
                    >
                      {showLoginPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 bg-[#1E5BC6] hover:bg-[#1849A3] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Verifying credentials...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>Sign In to SV CRM</span>
                  </>
                )}
              </button>

              <p className="text-xs text-slate-500 text-center pt-1">
                Setting up SV CRM for the first time?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('setup')}
                  className="font-semibold text-[#1E5BC6] hover:underline"
                >
                  Initialize Super Admin
                </button>
              </p>
            </form>
          )}

          {/* MODE 2: FIRST-TIME SUPER ADMIN SETUP */}
          {mode === 'setup' && (
            <form onSubmit={handleSetupSubmit} className="space-y-4" noValidate>
              <div>
                <h2 className="text-xl font-bold text-slate-900">Initialize Super Admin</h2>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Create your root Super Admin login with any valid work or personal email address. This initializes a clean Cloud Firestore workspace once; add your remaining staff later in User Management.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="setup-first-name"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    First Name *
                  </label>
                  <input
                    id="setup-first-name"
                    type="text"
                    value={firstName}
                    onChange={e => setFirstName(e.target.value)}
                    placeholder="Suri"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E5BC6]"
                    required
                  />
                </div>
                <div>
                  <label
                    htmlFor="setup-last-name"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Last Name *
                  </label>
                  <input
                    id="setup-last-name"
                    type="text"
                    value={lastName}
                    onChange={e => setLastName(e.target.value)}
                    placeholder="Raja"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E5BC6]"
                    required
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="setup-email"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Admin Email *
                </label>
                <input
                  id="setup-email"
                  type="email"
                  autoComplete="username"
                  value={setupEmail}
                  onChange={e => setSetupEmail(e.target.value)}
                  placeholder="admin@svprofessionals.in"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1E5BC6]"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="setup-institute"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Institute Name
                  </label>
                  <input
                    id="setup-institute"
                    type="text"
                    value={instituteName}
                    onChange={e => setInstituteName(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E5BC6]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="setup-phone"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Mobile Number
                  </label>
                  <input
                    id="setup-phone"
                    type="tel"
                    value={setupPhone}
                    onChange={e => setSetupPhone(e.target.value)}
                    placeholder="+91 98200 11223"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E5BC6]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="setup-password"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Create Password *
                </label>
                <div className="relative">
                  <input
                    id="setup-password"
                    type={showSetupPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={setupPassword}
                    onChange={e => setSetupPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="w-full pl-3 pr-10 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E5BC6]"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowSetupPassword(prev => !prev)}
                    aria-label={showSetupPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 rounded"
                  >
                    {showSetupPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                {/* Live Password Strength Checklist */}
                <div className="grid grid-cols-2 gap-x-3 gap-y-1 mt-2 text-[11px]">
                  {[
                    { label: '8+ characters', met: pwdStrength.checks.minLength },
                    { label: 'Uppercase letter', met: pwdStrength.checks.hasUpper },
                    { label: 'Lowercase letter', met: pwdStrength.checks.hasLower },
                    { label: 'At least 1 digit', met: pwdStrength.checks.hasDigit },
                  ].map(item => (
                    <span
                      key={item.label}
                      className={`flex items-center gap-1 ${
                        item.met ? 'text-emerald-700 font-medium' : 'text-slate-500'
                      }`}
                    >
                      <Check
                        className={`w-3 h-3 shrink-0 ${
                          item.met ? 'text-emerald-600' : 'text-slate-300'
                        }`}
                      />
                      <span>{item.label}</span>
                    </span>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="setup-confirm-password"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Confirm Password *
                </label>
                <input
                  id="setup-confirm-password"
                  type={showSetupPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={setupConfirmPassword}
                  onChange={e => setSetupConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E5BC6]"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 bg-[#1E5BC6] hover:bg-[#1849A3] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Initializing workspace...</span>
                  </>
                ) : (
                  <>
                    <UserPlus className="w-4 h-4" />
                    <span>Create Super Admin Account</span>
                  </>
                )}
              </button>
            </form>
          )}

          {/* MODE 3: FORGOT PASSWORD */}
          {mode === 'forgot' && (
            <form onSubmit={handleForgotSubmit} className="space-y-5" noValidate>
              <div>
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900 mb-3"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Sign In</span>
                </button>
                <h2 className="text-xl font-bold text-slate-900">Reset your password</h2>
                <p className="text-xs text-slate-500 mt-1">
                  Enter your registered institute email and we will send you a secure Firebase password reset link.
                </p>
              </div>

              {resetSuccessMessage && (
                <div
                  role="status"
                  className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2.5"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <p className="leading-relaxed">{resetSuccessMessage}</p>
                </div>
              )}

              <div>
                <label
                  htmlFor="forgot-email"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Registered Work Email
                </label>
                <input
                  id="forgot-email"
                  type="email"
                  value={resetEmail}
                  onChange={e => setResetEmail(e.target.value)}
                  placeholder="name@svprofessionals.in"
                  className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E5BC6]"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 bg-[#1E5BC6] hover:bg-[#1849A3] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Sending reset link...</span>
                  </>
                ) : (
                  <>
                    <KeyRound className="w-4 h-4" />
                    <span>Send Password Reset Link</span>
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
};
