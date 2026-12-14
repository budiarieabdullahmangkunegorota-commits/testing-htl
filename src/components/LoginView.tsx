import React, { useState } from 'react';
import { Building2, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import {
  claimOwnerAccess,
  signInStaff,
  type AuthBootstrapStatus,
} from '../modules/auth-rbac/index.ts';
import { todayWib } from '../shared/date-wib.ts';
import type { StaffUserDto } from '../shared/types.ts';

interface LoginViewProps {
  authStatus: AuthBootstrapStatus;
  onAuthenticated: (user: StaffUserDto) => Promise<void>;
}

export const LoginView: React.FC<LoginViewProps> = ({
  authStatus,
  onAuthenticated,
}) => {
  const [email, setEmail] = useState('owner@hotel.local');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const handleClaimOwner = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (password.length < 8) {
      setErrorMsg('Please choose a password of at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const user = await claimOwnerAccess(password);
      await onAuthenticated(user);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to complete initial setup.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!email.trim() || !password) {
      setErrorMsg('Enter your staff email and password.');
      return;
    }

    setSubmitting(true);
    try {
      const user = await signInStaff(email, password);
      await onAuthenticated(user);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 grid grid-cols-1 lg:grid-cols-12 items-stretch">
      <div className="lg:col-span-6 relative bg-slate-900 overflow-hidden min-h-[320px] lg:min-h-screen">
        {!imgFailed ? (
          <img
            src="/src/assets/images/hotel_facade_login_1797266554318.jpg"
            alt="Pangandaran Hotel coastal concrete and teak facade"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-slate-800 via-slate-900 to-teal-950 flex items-center justify-center p-12">
            <Building2 className="w-16 h-16 text-teal-400 opacity-60" />
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/35 to-transparent flex flex-col justify-end p-8 lg:p-12">
          <p className="text-xs font-mono tracking-wide text-teal-300 tabular-nums mb-2">
            50-Room Coastal Property · Asia/Jakarta (WIB) · {todayWib()}
          </p>
          <h1 className="text-3xl lg:text-4xl font-bold text-white leading-tight max-w-md">
            Pangandaran Hotel Property Operations
          </h1>
          <p className="mt-3 text-sm text-slate-200 max-w-md leading-relaxed">
            Internal management system backed by Supabase PostgreSQL, Prisma ORM, and role-based access control.
          </p>
        </div>
      </div>

      <div className="lg:col-span-6 flex items-center justify-center p-8 lg:p-16 bg-white">
        <div className="w-full max-w-md space-y-8">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-teal-700">
              <ShieldCheck className="w-5 h-5" />
              <span className="text-sm font-semibold">
                {authStatus.needsInitialOwnerSetup
                  ? 'First-Run Owner Setup'
                  : 'Internal Staff Access'}
              </span>
            </div>
            <h2 className="text-2xl font-bold text-slate-900">
              {authStatus.needsInitialOwnerSetup
                ? 'Set Initial Property Owner Password'
                : 'Sign in to Operations Console'}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              {authStatus.needsInitialOwnerSetup
                ? 'Initialize access for owner@hotel.local and seeded staff accounts before Supabase Auth secrets are connected.'
                : 'Sign in with your assigned hotel staff email and password.'}
            </p>
          </div>

          {errorMsg && (
            <div className="p-4 border border-red-200 bg-red-50 rounded-lg text-sm text-red-800">
              {errorMsg}
            </div>
          )}

          {authStatus.needsInitialOwnerSetup ? (
            <form onSubmit={(e) => void handleClaimOwner(e)} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Owner Account
                </label>
                <input
                  type="email"
                  value="owner@hotel.local"
                  disabled
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  New Password (min 8 characters)
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter initial password"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Confirm Password
                </label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Confirm initial password"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full flex items-center justify-center gap-2.5 px-5 py-3 bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap"
              >
                <Lock className="w-4 h-4" />
                <span>{submitting ? 'Initializing...' : 'Set Password & Enter Console'}</span>
              </button>
            </form>
          ) : (
            <form onSubmit={(e) => void handleSignIn(e)} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Staff Email
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="owner@hotel.local"
                  className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Password
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full flex items-center justify-center gap-2.5 px-5 py-3 bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap"
              >
                <KeyRound className="w-4 h-4" />
                <span>{submitting ? 'Signing In...' : 'Sign In'}</span>
              </button>
            </form>
          )}

          <div className="pt-6 border-t border-slate-200 space-y-3">
            <h3 className="text-xs font-semibold text-slate-500">
              Seeded RBAC Accounts (Click to select email)
            </h3>
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg bg-slate-50/50 text-xs">
              {[
                { email: 'owner@hotel.local', role: 'Owner · Full Settings', highlight: true },
                { email: 'desk1@hotel.local', role: 'Front Desk · Operations', highlight: false },
                { email: 'hk1@hotel.local', role: 'Housekeeping · Room Status', highlight: false },
              ].map((acct) => (
                <button
                  key={acct.email}
                  type="button"
                  onClick={() => setEmail(acct.email)}
                  className="w-full flex items-center justify-between px-3.5 py-2.5 hover:bg-slate-100/80 transition-colors text-left"
                >
                  <span className="font-mono text-slate-800">{acct.email}</span>
                  <span className={acct.highlight ? 'font-medium text-teal-700' : 'text-slate-600'}>
                    {acct.role}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
