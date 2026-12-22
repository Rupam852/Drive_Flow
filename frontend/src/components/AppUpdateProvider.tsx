'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { Download, AlertTriangle } from 'lucide-react';
import CloudLogo from './CloudLogo';
import api from '@/lib/api';
import { useAndroidBack } from '@/hooks/useAndroidBack';
import { App } from '@capacitor/app';

const CURRENT_APP_VERSION = '1.3.2';

interface AppUpdateContextType {
  currentVersion: string;
}

const AppUpdateContext = createContext<AppUpdateContextType | null>(null);

const compareVersions = (current: string, required: string) => {
  const currParts = current.replace(/^v/i, '').split('.').map(Number);
  const reqParts = required.replace(/^v/i, '').split('.').map(Number);
  for (let i = 0; i < Math.max(currParts.length, reqParts.length); i++) {
    const curr = currParts[i] || 0;
    const req = reqParts[i] || 0;
    if (curr < req) return -1;
    if (curr > req) return 1;
  }
  return 0;
};

export default function AppUpdateProvider({ children }: { children: React.ReactNode }) {
  const [currentAppVersion, setCurrentAppVersion] = useState(CURRENT_APP_VERSION);
  const [updateRequired, setUpdateRequired] = useState(false);
  const [latestVersion, setLatestVersion] = useState('');
  const [downloadUrl, setDownloadUrl] = useState('');

  // Intercept physical Back button on Android to prevent bypassing the forced-update screen
  useAndroidBack(() => {
    if (updateRequired) {
      try {
        App.exitApp();
      } catch (err) {
        console.error('Failed to exit app on back press:', err);
      }
      return true;
    }
    return false;
  }, 100, [updateRequired]);

  useEffect(() => {
    const checkAppVersion = async () => {
      const isNative = typeof window !== 'undefined' && !!(window as any).Capacitor;
      if (!isNative) return;

      try {
        let activeVersion = CURRENT_APP_VERSION;
        try {
          const info = await App.getInfo();
          if (info?.version) {
            activeVersion = info.version;
            setCurrentAppVersion(info.version);
          }
        } catch {
          // fallback
        }

        const response = await api.get('/auth/app-version');
        const { minRequiredVersion, latestVersion: serverLatest, downloadUrl: serverUrl } = response.data;

        if (minRequiredVersion && compareVersions(activeVersion, minRequiredVersion) < 0) {
          setLatestVersion(serverLatest);
          setDownloadUrl(serverUrl);
          setUpdateRequired(true);
        }
      } catch (error) {
        console.error('Failed to verify app version:', error);
      }
    };

    checkAppVersion();
  }, []);

  const handleUpdate = (e: React.MouseEvent) => {
    if (!downloadUrl) return;
    e.preventDefault();
    try {
      window.open(downloadUrl, '_system');
    } catch {
      window.open(downloadUrl, '_blank');
    }
  };

  return (
    <AppUpdateContext.Provider value={{ currentVersion: currentAppVersion }}>
      {children}

      {/* Full-Screen Mandatory Update Screen (No blur/modal lag on Android) */}
      {updateRequired && (
        <div
          className="fixed inset-0 z-[10000] bg-slate-50 dark:bg-[#080c17] text-slate-900 dark:text-white flex flex-col justify-between overflow-y-auto px-6 py-10 select-none"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="max-w-md w-full mx-auto flex-1 flex flex-col items-center justify-center text-center">
            <div className="w-20 h-20 bg-white dark:bg-[#111729] rounded-3xl flex items-center justify-center mb-6 border border-slate-200 dark:border-white/10 shadow-sm">
              <CloudLogo size={42} />
            </div>

            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-amber-500/10 border border-amber-500/25 mb-4">
              <AlertTriangle className="w-4 h-4 text-amber-500" />
              <span className="text-[10px] font-extrabold uppercase tracking-widest text-amber-600 dark:text-amber-300">
                Mandatory Update
              </span>
            </div>

            <h2 className="text-2xl font-extrabold tracking-tight mb-2">
              New Update Available
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mb-6 leading-relaxed">
              You are running an outdated version. Please download the latest update to continue using DriveFlow safely.
            </p>

            <div className="w-full flex items-center justify-around py-3.5 px-4 bg-white dark:bg-[#111729] rounded-2xl border border-slate-200 dark:border-white/10 mb-8 text-xs font-semibold">
              <div className="flex flex-col items-center">
                <span className="text-[10px] uppercase text-slate-400 tracking-wider mb-1">Your Version</span>
                <span className="text-sm font-bold bg-slate-100 dark:bg-white/10 px-2.5 py-1 rounded-lg">
                  v{currentAppVersion}
                </span>
              </div>
              <div className="h-6 w-[1px] bg-slate-200 dark:bg-white/10" />
              <div className="flex flex-col items-center">
                <span className="text-[10px] uppercase text-sky-500 tracking-wider mb-1">Required</span>
                <span className="text-sky-600 dark:text-sky-300 text-sm font-bold bg-sky-500/10 px-2.5 py-1 rounded-lg">
                  v{latestVersion}
                </span>
              </div>
            </div>

            <a
              href={downloadUrl}
              target="_system"
              rel="noopener noreferrer"
              onClick={handleUpdate}
              className="w-full py-4 bg-blue-600 hover:bg-blue-500 text-white rounded-2xl font-bold active:scale-[0.99] transition-transform flex items-center justify-center gap-2 cursor-pointer no-underline"
            >
              <Download className="w-5 h-5" />
              <span>Update Now</span>
            </a>
          </div>
        </div>
      )}
    </AppUpdateContext.Provider>
  );
}

export const useAppUpdate = () => {
  const context = useContext(AppUpdateContext);
  if (!context) throw new Error('useAppUpdate must be used within AppUpdateProvider');
  return context;
};
