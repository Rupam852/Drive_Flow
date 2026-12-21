'use client';

import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Mail, ArrowLeft, CheckCircle2, AlertCircle, XCircle, Loader2 } from 'lucide-react';
import Link from 'next/link';
import api from '@/lib/api';
import AuthShell from '@/components/AuthShell';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<'idle' | 'loading' | 'sent' | 'error'>('idle');
  const [error, setError] = useState('');
  const [showModal, setShowModal] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus('loading');
    setError('');
    try {
      await api.post('/auth/forgot-password', { email });
      setStatus('sent');
    } catch (err: any) {
      const msg = err.response?.data?.message || 'Something went wrong';
      setError(msg);
      setStatus('error');
      setShowModal(true);
    }
  };

  return (
    <AuthShell>
      {/* Custom Error Modal */}
      <AnimatePresence>
        {showModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowModal(false)}
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 12 }}
              className="bg-white dark:bg-[#0f172a] w-full max-w-sm p-6 rounded-3xl relative z-10 border border-slate-200 dark:border-white/10 shadow-2xl text-center space-y-4"
            >
              <div className="w-12 h-12 bg-red-500/15 rounded-2xl flex items-center justify-center mx-auto border border-red-500/25">
                <XCircle className="w-6 h-6 text-red-500" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[var(--foreground)]">Notice</h3>
                <p className="text-xs sm:text-sm text-[var(--color-muted-val)] mt-1 leading-relaxed">{error}</p>
              </div>
              <button
                onClick={() => setShowModal(false)}
                className="w-full py-2.5 bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 text-[var(--foreground)] rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                Close
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <Link
        href="/login"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-muted-val)] hover:text-[var(--foreground)] mb-6 transition-colors group"
      >
        <ArrowLeft className="w-3.5 h-3.5 group-hover:-translate-x-0.5 transition-transform" />
        <span>Back to Sign In</span>
      </Link>

      {status === 'sent' ? (
        <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="text-center py-2 space-y-4">
          <div className="w-14 h-14 bg-emerald-500/15 rounded-2xl flex items-center justify-center mx-auto border border-emerald-500/25">
            <CheckCircle2 className="w-7 h-7 text-emerald-500" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-[var(--foreground)]">Check Your Email</h2>
            <p className="text-xs sm:text-sm text-[var(--color-muted-val)] mt-1.5 leading-relaxed">
              A password reset link has been sent to <span className="text-[var(--foreground)] font-semibold">{email}</span>. Valid for 10 minutes.
            </p>
          </div>
          <Link
            href="/login"
            className="flex items-center justify-center gap-2 w-full py-2.5 bg-[var(--color-primary)] hover:bg-[var(--color-primary-dark)] !text-white rounded-xl text-xs sm:text-sm font-semibold transition-all"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Sign In</span>
          </Link>
        </motion.div>
      ) : (
        <>
          <div className="mb-6">
            <h1 className="text-2xl font-bold text-[var(--foreground)] tracking-tight">Reset Password</h1>
            <p className="text-xs sm:text-sm text-[var(--color-muted-val)] mt-1">
              Enter your registered email to receive a reset link.
            </p>
          </div>

          {error && (
            <div className="bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-300 px-3.5 py-2.5 rounded-xl mb-5 flex items-start gap-2.5 text-xs sm:text-sm">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <p>{error}</p>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[var(--foreground)] mb-1.5">Email</label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                  <Mail className="h-4 w-4 text-[var(--color-muted-val)]" />
                </div>
                <input
                  type="email"
                  required
                  className="block w-full pl-10 pr-3.5 py-2.5 bg-[var(--input-bg)] border border-[var(--input-border)] rounded-xl text-[var(--input-text)] text-xs sm:text-sm placeholder-[var(--input-placeholder)] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] transition-all"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={status === 'loading'}
              className="w-full py-2.5 px-4 bg-[var(--color-primary)] hover:bg-[var(--color-primary-dark)] !text-white rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-60"
            >
              {status === 'loading' ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Send Reset Link'}
            </button>
          </form>
        </>
      )}
    </AuthShell>
  );
}
