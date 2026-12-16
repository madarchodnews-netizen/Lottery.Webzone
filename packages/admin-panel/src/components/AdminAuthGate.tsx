import React from 'react';
import { ArrowLeft, KeyRound, Lock } from 'lucide-react';
import { AdminAuthStatus } from '../types/admin';

interface AdminAuthGateProps {
  authStatus: AdminAuthStatus;
  passcode: string;
  authError: string | null;
  authSubmitting: boolean;
  onPasscodeChange: (value: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onBackToApp?: () => void;
}

export const AdminAuthGate: React.FC<AdminAuthGateProps> = ({
  authStatus,
  passcode,
  authError,
  authSubmitting,
  onPasscodeChange,
  onSubmit,
  onBackToApp,
}) => {
  return (
    <div className="min-h-screen bg-[#0F172A] text-slate-100 flex flex-col">
      <header className="border-b border-white/[0.08] bg-[#0F172A]">
        <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between">
          <span className="font-display text-lg font-bold text-white">Web Zone Admin</span>
          {onBackToApp && (
            <button
              type="button"
              onClick={onBackToApp}
              className="text-sm font-medium text-slate-300 hover:text-white flex items-center gap-2 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to Web Zone
            </button>
          )}
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-md bg-[#161F33] border border-white/[0.08] rounded-xl p-8 space-y-6">
          <div className="space-y-2">
            <div className="w-11 h-11 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
              {authStatus.configured ? (
                <Lock className="w-5 h-5" />
              ) : (
                <KeyRound className="w-5 h-5" />
              )}
            </div>
            <h1 className="font-display text-2xl font-bold text-white">
              {authStatus.loading
                ? 'Checking Admin Access...'
                : authStatus.configured
                  ? 'Admin Console Sign In'
                  : 'Claim Admin Passcode'}
            </h1>
            <p className="text-sm text-slate-400">
              {authStatus.configured
                ? 'Enter your administrator passcode to manage active periods, payout optimization, user wallets, and withdrawals.'
                : 'First-time setup: create a secure administrator passcode (minimum 6 characters) to lock and protect the Web Zone Admin Console.'}
            </p>
          </div>

          {authError && (
            <div className="px-4 py-3 rounded-lg bg-red-500/10 border border-red-500/30 text-sm text-red-300">
              {authError}
            </div>
          )}

          <form onSubmit={onSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="admin-passcode"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                {authStatus.configured ? 'Admin Passcode' : 'Create Admin Passcode'}
              </label>
              <input
                id="admin-passcode"
                type="password"
                required
                minLength={6}
                value={passcode}
                onChange={(e) => onPasscodeChange(e.target.value)}
                placeholder="Enter at least 6 characters"
                className="w-full h-11 px-3.5 rounded-lg bg-[#0B1120] border border-white/[0.1] text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
              />
            </div>
            <button
              type="submit"
              disabled={authSubmitting || authStatus.loading}
              className="w-full h-11 px-5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-sm font-semibold text-white transition-colors cursor-pointer"
            >
              {authSubmitting
                ? 'Verifying...'
                : authStatus.configured
                  ? 'Unlock Admin Console'
                  : 'Claim & Open Admin Console'}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
};
