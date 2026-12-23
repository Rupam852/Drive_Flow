'use client';

import React from 'react';
import {
  RefreshCw,
  Download,
  CheckCircle2,
  ArrowLeft,
  Sparkles,
  ExternalLink,
  ShieldCheck,
  ArrowRight,
  Zap,
  FileText,
} from 'lucide-react';
import CloudLogo from '@/components/CloudLogo';
import { useAndroidBack } from '@/hooks/useAndroidBack';
import { formatAppVersion, stripMarkdown } from '@/lib/formatText';

interface AppUpdaterModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  downloadUrl: string;
  description?: string;
  isChecking: boolean;
  statusMessage: string | null;
  autoCheckEnabled: boolean;
  onCheckForUpdates: () => Promise<void>;
  onToggleAutoCheck: (enabled: boolean) => void;
}

export default function AppUpdaterModal({
  isOpen,
  onClose,
  currentVersion,
  latestVersion,
  hasUpdate,
  downloadUrl,
  description,
  isChecking,
  autoCheckEnabled,
  onCheckForUpdates,
  onToggleAutoCheck,
}: AppUpdaterModalProps) {
  // Allow Android hardware back button to dismiss the update screen
  useAndroidBack(() => {
    if (isOpen) {
      onClose();
      return true;
    }
    return false;
  }, 20, [isOpen, onClose]);

  if (!isOpen) return null;

  const formattedCurrent = formatAppVersion(currentVersion);
  const formattedLatest = formatAppVersion(latestVersion);
  const cleanDescription = stripMarkdown(description);

  const handleDownloadAndInstall = () => {
    const url = downloadUrl || process.env.NEXT_PUBLIC_APP_DOWNLOAD_URL || '';
    if (!url) return;
    try {
      window.open(url, '_system');
    } catch {
      window.open(url, '_blank');
    }
  };

  return (
    <div
      className="fixed inset-0 z-[1000] bg-slate-50 dark:bg-[#080c17] text-slate-900 dark:text-white flex flex-col overflow-y-auto select-none"
      role="dialog"
      aria-modal="true"
      aria-label="App Updates"
    >
      {/* Top Native-Style Header Bar */}
      <div className="sticky top-0 z-10 bg-slate-50 dark:bg-[#080c17] border-b border-slate-200 dark:border-white/10 px-4 py-3 flex items-center gap-3">
        <button
          type="button"
          onClick={onClose}
          className="p-2 rounded-xl bg-white dark:bg-[#111729] border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 active:scale-95 transition-transform cursor-pointer"
          aria-label="Back"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div className="min-w-0">
          <h2 className="text-sm font-bold tracking-tight">App Updates</h2>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            DriveFlow Android Release Center
          </p>
        </div>
      </div>

      {/* Full-Screen Body */}
      <div className="flex-1 w-full max-w-md mx-auto px-5 py-6 flex flex-col justify-between gap-6">
        <div className="space-y-5">
          {/* Hero Logo + Status */}
          <div className="flex flex-col items-center text-center pt-2">
            <div className="relative mb-4">
              <div className="w-20 h-20 rounded-3xl bg-white dark:bg-[#111729] border border-slate-200 dark:border-white/10 flex items-center justify-center shadow-sm">
                <CloudLogo size={44} />
              </div>
              {hasUpdate && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-emerald-500 ring-4 ring-slate-50 dark:ring-[#080c17]" />
              )}
            </div>

            <div
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border mb-3 ${hasUpdate
                  ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
                  : 'bg-blue-500/10 border-blue-500/25 text-blue-700 dark:text-sky-300'
                }`}
            >
              {hasUpdate ? (
                <>
                  <Sparkles className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span className="text-[10px] font-extrabold uppercase tracking-widest">
                    New Release Available
                  </span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
                  <span className="text-[10px] font-extrabold uppercase tracking-widest">
                    System Up to Date
                  </span>
                </>
              )}
            </div>

            <h3 className="text-2xl font-extrabold tracking-tight">
              {hasUpdate ? `Update to ${formattedLatest}` : 'DriveFlow is Up to Date'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {hasUpdate
                ? 'A newer Android build is ready to download and install.'
                : 'You are running the latest verified Android build.'}
            </p>
          </div>

          {/* Version Comparison Card */}
          <div className="p-4 rounded-2xl bg-white dark:bg-[#111729] border border-slate-200 dark:border-white/10 flex items-center justify-between">
            <div className="flex-1 text-center">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">
                Installed
              </span>
              <span className="inline-block px-3 py-1 rounded-lg bg-slate-100 dark:bg-white/10 text-xs font-extrabold">
                {formattedCurrent}
              </span>
            </div>

            <ArrowRight className="w-4 h-4 text-slate-400 dark:text-white/30 shrink-0" />

            <div className="flex-1 text-center">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">
                Latest
              </span>
              <span
                className={`inline-block px-3 py-1 rounded-lg border text-xs font-extrabold ${hasUpdate
                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                    : 'bg-slate-100 dark:bg-white/10 border-transparent'
                  }`}
              >
                {formattedLatest}
              </span>
            </div>
          </div>

          {/* Status Info Card */}
          {hasUpdate ? (
            <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-start gap-3">
              <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 shrink-0">
                <Zap className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                  Performance &amp; Security Update
                </h4>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                  Version {latestVersion} is ready to install on your device.
                </p>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-2xl bg-white dark:bg-[#111729] border border-slate-200 dark:border-white/10 flex items-start gap-3">
              <div className="p-2 rounded-xl bg-blue-500/15 text-blue-600 dark:text-sky-400 shrink-0">
                <CheckCircle2 className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-xs font-bold">You are on the latest release</h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                  Your app is secured with all the latest features and optimizations.
                </p>
              </div>
            </div>
          )}

          {/* Release Notes Card */}
          {hasUpdate && (
            <div className="p-4 rounded-2xl bg-white dark:bg-[#111729] border border-slate-200 dark:border-white/10">
              <div className="flex items-center gap-2 mb-2">
                <div className="w-5 h-5 rounded-lg bg-emerald-500/15 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                  <FileText className="w-3 h-3" />
                </div>
                <span className="text-[10px] font-extrabold text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                  What&apos;s New in {formattedLatest}
                </span>
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line max-h-44 overflow-y-auto pr-1">
                {cleanDescription.length > 0
                  ? cleanDescription
                  : `Version ${formattedLatest} is ready with speed improvements, new features, and security optimizations.`}
              </div>
            </div>
          )}

          {/* Auto Check Setting Row */}
          <div className="p-4 rounded-2xl bg-white dark:bg-[#111729] border border-slate-200 dark:border-white/10 flex items-center justify-between">
            <div className="pr-3">
              <p className="text-xs font-bold">Auto check updates</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Notify automatically on app launch
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={autoCheckEnabled}
              onClick={() => onToggleAutoCheck(!autoCheckEnabled)}
              className={`w-11 h-6 flex items-center rounded-full p-1 cursor-pointer transition-colors duration-150 shrink-0 ${autoCheckEnabled
                  ? 'bg-blue-600 dark:bg-sky-500'
                  : 'bg-slate-300 dark:bg-slate-700'
                }`}
            >
              <span
                className={`bg-white w-4 h-4 rounded-full shadow-sm transition-transform duration-150 ${autoCheckEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
              />
            </button>
          </div>
        </div>

        {/* Bottom Action Buttons */}
        <div className="space-y-2.5 pt-2 pb-2">
          {hasUpdate && (
            <button
              type="button"
              onClick={handleDownloadAndInstall}
              className="w-full py-3.5 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs active:scale-[0.99] transition-transform flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Download &amp; Install {formattedLatest}</span>
              <ExternalLink className="w-3.5 h-3.5 opacity-80" />
            </button>
          )}

          <button
            type="button"
            onClick={() => onCheckForUpdates()}
            disabled={isChecking}
            className="w-full py-3.5 px-4 rounded-2xl bg-white dark:bg-[#111729] hover:bg-slate-100 dark:hover:bg-[#182038] border border-slate-200 dark:border-white/10 font-semibold text-xs active:scale-[0.99] transition-transform flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-blue-600 dark:text-sky-400 ${isChecking ? 'animate-spin' : ''}`} />
            <span>{isChecking ? 'Checking Server...' : 'Check for Updates'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
