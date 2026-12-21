'use client';

import { useState, Suspense } from 'react';
import { Lock, CheckCircle2, AlertCircle, Eye, EyeOff, Loader2, ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import api from '@/lib/api';
import AuthShell from '@/components/AuthShell';

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token') || '';

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6 || newPassword.length > 9) {
      setError('Password must be between 6 and 9 characters long');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    setStatus('loading');
    try {
      await api.post('/auth/reset-password', { token, newPassword });
      setStatus('success');
    } catch (err: any) {
      setError(err.response?.data?.message || 'Reset failed');
      setStatus('error');
    }
  };

  return (
    <AuthShell>
      {status === 'success' ? (
        <div className="text-center py-2 space-y-4">
          <div className="w-14 h-14 bg-emerald-500/15 rounded-2xl flex items-center justify-center mx-auto border border-emerald-500/25">
            <CheckCircle2 className="w-7 h-7 text-emerald-500" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-[var(--foreground)]">Password Reset!</h2>
            <p className="text-xs sm:text-sm text-[var(--color-muted-val)] mt-1">
              Your password has been updated successfully.
            </p>
          </div>
          <Link
            href="/login"
            className="inline-flex items-center justify-center gap-2 w-full py-2.5 bg-[var(--color-primary)] hover:bg-[var(--color-primary-dark)] !text-white rounded-xl text-xs sm:text-sm font-semibold transition-all"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Sign In</span>
          </Link>
        </div>
      ) : (
        <>
          <div className="mb-6">
            <h1 className="text-2xl font-bold text-[var(--foreground)] tracking-tight">Set New Password</h1>
            <p className="text-xs sm:text-sm text-[var(--color-muted-val)] mt-1">
              Reset link is valid for 10 minutes.
            </p>
          </div>

          {error && (
            <div className="bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-300 px-3.5 py-2.5 rounded-xl mb-5 flex items-start gap-2.5 text-xs sm:text-sm">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <p>{error}</p>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {['New Password', 'Confirm Password'].map((label, i) => (
              <div key={label}>
                <label className="block text-xs font-semibold text-[var(--foreground)] mb-1.5">{label}</label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--color-muted-val)]" />
                  <input
                    type={showPass ? 'text' : 'password'}
                    required
                    className="block w-full pl-10 pr-10 py-2.5 bg-[var(--input-bg)] border border-[var(--input-border)] rounded-xl text-[var(--input-text)] text-xs sm:text-sm placeholder-[var(--input-placeholder)] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] transition-all"
                    placeholder={label}
                    maxLength={9}
                    value={i === 0 ? newPassword : confirmPassword}
                    onChange={(e) => (i === 0 ? setNewPassword(e.target.value) : setConfirmPassword(e.target.value))}
                  />
                  {i === 0 && (
                    <button
                      type="button"
                      onClick={() => setShowPass(!showPass)}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[var(--color-muted-val)] hover:text-[var(--foreground)] cursor-pointer"
                    >
                      {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  )}
                </div>
                {i === 0 && (
                  <p className="text-[11px] text-[var(--color-muted-val)] mt-1 flex items-center gap-1">
                    <AlertCircle className="w-3 h-3" /> Use 6 to 9 characters
                  </p>
                )}
              </div>
            ))}

            <button
              type="submit"
              disabled={status === 'loading'}
              className="w-full py-2.5 px-4 mt-1 bg-[var(--color-primary)] hover:bg-[var(--color-primary-dark)] !text-white rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-60"
            >
              {status === 'loading' ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Reset Password'}
            </button>
          </form>
        </>
      )}
    </AuthShell>
  );
}

export default function ResetPasswordPage() {
  return <Suspense><ResetPasswordForm /></Suspense>;
}
