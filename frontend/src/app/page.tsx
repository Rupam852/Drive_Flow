'use client';

import { useEffect, useState } from 'react';
import { ExternalLink, HardDrive, ArrowRight, Clock } from 'lucide-react';

const NEW_DOMAIN = 'https://driveflowrupam.pages.dev';
const ALT_DOMAIN = 'https://driveflow.rupam.space';
const REDIRECT_SECONDS = 10;

export default function RedirectNoticePage() {
  const [secondsLeft, setSecondsLeft] = useState<number>(REDIRECT_SECONDS);
  const [targetUrl, setTargetUrl] = useState<string>(NEW_DOMAIN);
  const [altUrl, setAltUrl] = useState<string>(ALT_DOMAIN);
  const [openedInNewTab, setOpenedInNewTab] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const pathAndQuery =
        window.location.pathname && window.location.pathname !== '/'
          ? `${window.location.pathname}${window.location.search}`
          : '';
      setTargetUrl(`${NEW_DOMAIN}${pathAndQuery}`);
      setAltUrl(`${ALT_DOMAIN}${pathAndQuery}`);
    }
  }, []);

  useEffect(() => {
    if (openedInNewTab) return;

    if (secondsLeft <= 0) {
      window.location.href = targetUrl;
      return;
    }

    const timer = setTimeout(() => {
      setSecondsLeft((prev) => prev - 1);
    }, 1000);

    return () => clearTimeout(timer);
  }, [secondsLeft, targetUrl, openedInNewTab]);

  const progressPercent = ((REDIRECT_SECONDS - secondsLeft) / REDIRECT_SECONDS) * 100;

  return (
    <div className="min-h-screen w-full bg-[var(--background)] flex flex-col items-center justify-center p-4 relative overflow-hidden">
      {/* Ambient Background Glows */}
      <div className="absolute top-1/4 left-1/3 -translate-x-1/2 -translate-y-1/2 w-80 h-80 bg-purple-600/20 rounded-full blur-[120px] pointer-events-none" />
      <div className="absolute bottom-1/4 right-1/3 w-72 h-72 bg-cyan-500/15 rounded-full blur-[110px] pointer-events-none" />

      {/* Main Glass Card */}
      <div className="relative z-10 w-full max-w-md p-7 sm:p-8 rounded-3xl glass-card border border-white/10 shadow-2xl text-center space-y-6">
        {/* Brand Badge */}
        <div className="flex flex-col items-center gap-3">
          <div className="w-16 h-16 bg-gradient-to-tr from-purple-600 via-indigo-600 to-cyan-500 rounded-2xl flex items-center justify-center shadow-lg shadow-purple-500/30">
            <HardDrive className="w-8 h-8 text-white" />
          </div>
          <span className="text-xs font-bold uppercase tracking-widest text-purple-400 bg-purple-500/10 border border-purple-500/20 px-3 py-1 rounded-full">
            DriveFlow Update
          </span>
        </div>

        {/* English Primary Message + Smaller Bengali Subtitle */}
        <div className="space-y-2.5">
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white leading-snug">
            Our Website Domain Has Changed
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            DriveFlow has moved to a new, faster address. Please use the link below and update your bookmarks.
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed pt-1">
            আমাদের ওয়েবসাইটের ডোমেইন পরিবর্তন হয়েছে। অনুগ্রহ করে নিচের নতুন লিংকটি ব্যবহার করুন এবং আপনার বুকমার্ক আপডেট করে নিন।
          </p>
        </div>

        {/* Countdown Status Box */}
        <div className="p-4 rounded-2xl bg-black/5 dark:bg-white/5 border border-slate-200 dark:border-white/10 space-y-3">
          {!openedInNewTab ? (
            <>
              <div className="space-y-1">
                <div className="flex items-center justify-center gap-2 text-sm font-medium text-slate-700 dark:text-slate-200">
                  <Clock className="w-4 h-4 text-purple-500 animate-pulse" />
                  <span>
                    Redirecting automatically in
                    <strong className="text-purple-600 dark:text-purple-400 text-base font-bold mx-1.5">
                      {secondsLeft}s
                    </strong>
                    ...
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  ({secondsLeft} সেকেন্ড পর স্বয়ংক্রিয়ভাবে নতুন ওয়েবসাইটে নিয়ে যাওয়া হবে)
                </p>
              </div>
              <div className="w-full h-1.5 bg-slate-200 dark:bg-white/10 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-purple-600 to-cyan-500 transition-all duration-1000 ease-linear rounded-full"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </>
          ) : (
            <div className="space-y-0.5">
              <p className="text-sm font-medium text-emerald-600 dark:text-emerald-400">
                Opened in a new tab.
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                (নতুন ট্যাবে খোলা হয়েছে)
              </p>
            </div>
          )}
        </div>

        {/* New Domain Link & Button (Opens in New Tab) */}
        <div className="space-y-3">
          <a
            href={targetUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setOpenedInNewTab(true)}
            className="w-full py-3.5 px-5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold text-sm shadow-lg shadow-purple-500/25 flex items-center justify-center gap-2 transition-all active:scale-95"
          >
            <span>Go to New Website</span>
            <ExternalLink className="w-4 h-4" />
          </a>

          <a
            href={targetUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setOpenedInNewTab(true)}
            className="inline-flex items-center gap-1.5 text-xs font-mono text-purple-600 dark:text-purple-400 hover:underline break-all"
          >
            <span>{targetUrl}</span>
            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
          </a>

          {/* Alternate Custom Domain Notice for College / Private Networks */}
          <div className="pt-3 mt-2 border-t border-slate-200 dark:border-white/10 space-y-2 text-center">
            <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
              College or private Wi-Fi blocking Cloudflare&apos;s default <code className="font-mono text-purple-500">.pages.dev</code> domain? Use our custom domain instead:
            </p>
            <a
              href={altUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setOpenedInNewTab(true)}
              className="w-full py-2.5 px-4 rounded-xl border border-cyan-500/30 bg-cyan-500/10 hover:bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 font-semibold text-xs flex items-center justify-center gap-2 transition-all"
            >
              <span>Open {ALT_DOMAIN.replace('https://', '')}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
