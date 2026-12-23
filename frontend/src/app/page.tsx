'use client';

import { useEffect, useState } from 'react';
import { ExternalLink, Globe, ShieldCheck, Pause, Play, ArrowUpRight } from 'lucide-react';
import CloudLogo from '@/components/CloudLogo';

const PRIMARY_DOMAIN = 'https://driveflow.rupam.space';
const MIRROR_DOMAIN = 'https://driveflowrupam.pages.dev';
const EMERGENCY_DOMAIN = 'https://driveflowrupam.netlify.app';
const REDIRECT_SECONDS = 8;

export default function RedirectNoticePage() {
  const [secondsLeft, setSecondsLeft] = useState<number>(REDIRECT_SECONDS);
  const [primaryUrl, setPrimaryUrl] = useState<string>(PRIMARY_DOMAIN);
  const [mirrorUrl, setMirrorUrl] = useState<string>(MIRROR_DOMAIN);
  const [emergencyUrl, setEmergencyUrl] = useState<string>(EMERGENCY_DOMAIN);
  const [paused, setPaused] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const pathAndQuery =
        window.location.pathname && window.location.pathname !== '/'
          ? `${window.location.pathname}${window.location.search}`
          : '';
      setPrimaryUrl(`${PRIMARY_DOMAIN}${pathAndQuery}`);
      setMirrorUrl(`${MIRROR_DOMAIN}${pathAndQuery}`);
      setEmergencyUrl(`${EMERGENCY_DOMAIN}${pathAndQuery}`);
    }
  }, []);

  useEffect(() => {
    if (paused) return;

    if (secondsLeft <= 0) {
      window.location.replace(primaryUrl);
      return;
    }

    const timer = setTimeout(() => {
      setSecondsLeft((prev) => prev - 1);
    }, 1000);

    return () => clearTimeout(timer);
  }, [secondsLeft, primaryUrl, paused]);

  const progressPercent = ((REDIRECT_SECONDS - secondsLeft) / REDIRECT_SECONDS) * 100;

  return (
    <main className="min-h-screen w-full bg-slate-50 dark:bg-[#070b14] text-slate-900 dark:text-slate-100 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0d1324] shadow-xl p-6 sm:p-8 space-y-6">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="w-16 h-16 rounded-2xl bg-slate-100 dark:bg-[#131b33] border border-slate-200 dark:border-white/10 flex items-center justify-center">
            <CloudLogo size={38} />
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-600 dark:text-sky-300 text-[11px] font-bold uppercase tracking-wider">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Drive Flow Official Address</span>
          </span>
        </div>

        {/* Title & Subtitle */}
        <div className="text-center space-y-2">
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
            We&apos;ve Moved to a Faster Domain
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Drive Flow is now hosted on our official custom domain for faster access and better compatibility across college &amp; private networks.
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            ড্রাইভ ফ্লো এখন নতুন ও দ্রুত ডোমেইনে স্থানান্তরিত হয়েছে। অনুগ্রহ করে নিচের নতুন লিংকটি বুকমার্ক করুন।
          </p>
        </div>

        {/* Countdown Progress Bar */}
        <div className="p-4 rounded-2xl bg-slate-100/80 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/10 space-y-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-200">
              {paused ? (
                'Auto-redirect paused'
              ) : (
                <>
                  Redirecting in{' '}
                  <strong className="text-blue-600 dark:text-sky-400 font-bold tabular-nums">
                    {secondsLeft}s
                  </strong>
                </>
              )}
            </span>
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#131b33] text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:opacity-80 cursor-pointer"
            >
              {paused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
              <span>{paused ? 'Resume' : 'Pause'}</span>
            </button>
          </div>
          <div className="w-full h-1.5 bg-slate-200 dark:bg-white/10 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-blue-600 to-cyan-500 transition-all duration-1000 ease-linear rounded-full"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>

        {/* Destination Links */}
        <div className="space-y-3">
          <a
            href={primaryUrl}
            onClick={() => setPaused(true)}
            className="w-full py-3.5 px-4 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm flex items-center justify-between gap-3 transition-colors"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Globe className="w-4 h-4 shrink-0" />
              <div className="text-left min-w-0">
                <p className="text-xs sm:text-sm font-bold leading-tight truncate">
                  Open driveflow.rupam.space
                </p>
                <p className="text-[10px] text-blue-100/90 font-medium">
                  Recommended &bull; Works on all networks
                </p>
              </div>
            </div>
            <ArrowUpRight className="w-4 h-4 shrink-0" />
          </a>

          <a
            href={mirrorUrl}
            onClick={() => setPaused(true)}
            className="w-full py-3 px-4 rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] hover:bg-slate-100 dark:hover:bg-white/[0.07] text-slate-700 dark:text-slate-200 flex items-center justify-between gap-3 transition-colors"
          >
            <div className="text-left min-w-0">
              <p className="text-xs font-semibold truncate">Cloudflare Pages Mirror</p>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 font-mono truncate">
                driveflowrupam.pages.dev
              </p>
            </div>
            <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-70" />
          </a>

          {/* Emergency College / Restricted Network Mirror (Netlify) */}
          <div className="pt-2 mt-1 border-t border-slate-200 dark:border-white/10 space-y-2">
            <p className="text-[11px] text-amber-600 dark:text-amber-300/90 text-center leading-relaxed font-medium">
              College or restricted Wi-Fi blocking <code className="font-mono">.space</code> or <code className="font-mono">.pages.dev</code>? Use our emergency backup link:
            </p>
            <a
              href={emergencyUrl}
              onClick={() => setPaused(true)}
              className="w-full py-3 px-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-3 transition-colors"
            >
              <div className="text-left min-w-0">
                <p className="text-xs font-bold truncate">Emergency College / Wi-Fi Mirror</p>
                <p className="text-[10px] text-emerald-600/80 dark:text-emerald-300/80 font-mono truncate">
                  driveflowrupam.netlify.app
                </p>
              </div>
              <ArrowUpRight className="w-4 h-4 shrink-0" />
            </a>
          </div>
        </div>
      </div>
    </main>
  );
}
