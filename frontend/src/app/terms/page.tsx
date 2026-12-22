'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft, FileText } from 'lucide-react';
import CloudLogo from '@/components/CloudLogo';

export default function TermsOfServicePage() {
  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)] py-10 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-4">
          <Link
            href="/login"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[var(--color-border-val)] bg-white/70 dark:bg-white/[0.04] text-xs font-semibold hover:opacity-80 transition-opacity"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Login</span>
          </Link>
          <div className="flex items-center gap-2">
            <CloudLogo size={26} />
            <span className="text-sm font-bold tracking-tight">Drive Flow</span>
          </div>
        </div>

        <div className="rounded-3xl border border-[var(--color-border-val)] bg-white/80 dark:bg-[#0d1324] p-6 sm:p-8 space-y-6 shadow-sm">
          <div className="space-y-2 border-b border-[var(--color-border-val)] pb-5">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-500/10 border border-purple-500/20 text-purple-600 dark:text-purple-300 text-[11px] font-bold">
              <FileText className="w-3.5 h-3.5" />
              <span>Terms of Service</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              Drive Flow Terms of Service
            </h1>
            <p className="text-xs text-[var(--color-muted-val)]">
              Effective Date: December 22, 2026 &bull; Website: https://driveflow.rupam.space
            </p>
          </div>

          <section className="space-y-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
            <h2 className="text-base font-bold text-[var(--foreground)]">1. Acceptance of Terms</h2>
            <p>
              By accessing or using Drive Flow (web application or Android app), you agree to comply with these Terms of Service and all applicable laws.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
            <h2 className="text-base font-bold text-[var(--foreground)]">2. Authorized Use &amp; Accounts</h2>
            <p>
              Accounts are subject to administrator approval. You are responsible for keeping your login credentials secure and must not attempt to bypass access controls, rate limits, or storage permissions.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
            <h2 className="text-base font-bold text-[var(--foreground)]">3. Acceptable Conduct</h2>
            <p>
              You agree not to use Drive Flow or DriveFlow AI for unlawful, abusive, or harmful activities, or to distribute malware or unauthorized copyrighted content.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
            <h2 className="text-base font-bold text-[var(--foreground)]">4. Service Availability &amp; Contact</h2>
            <p>
              We strive to keep Drive Flow reliable and secure, though availability may occasionally be affected by maintenance or third-party cloud providers. For support or questions, contact{' '}
              <a href="mailto:rupambairagya07@gmail.com" className="text-blue-600 dark:text-sky-400 font-semibold hover:underline">
                rupambairagya07@gmail.com
              </a>.
            </p>
          </section>

          <div className="pt-4 border-t border-[var(--color-border-val)] flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--color-muted-val)]">
            <span>&copy; {new Date().getFullYear()} Drive Flow</span>
            <div className="flex items-center gap-4">
              <Link href="/privacy" className="hover:underline font-medium">
                Privacy Policy
              </Link>
              <Link href="/login" className="hover:underline font-medium">
                Sign In
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
