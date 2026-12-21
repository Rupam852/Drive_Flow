'use client';

import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Megaphone, CheckCircle, AlertCircle, ChevronDown, Check, Plus } from 'lucide-react';
import SettingsView from '@/components/SettingsView';
import api from '@/lib/api';

const NOTICE_PRESETS = [
  'Tap any file name or icon to preview before downloading.',
  'New semester notes & lab assignments are updated here regularly.',
  'Exam preparation materials and previous papers are now available.',
  'Use the 3-dot menu on any file or folder to download, star, or view details.',
];

export default function AdminSettingsPage() {
  const [filesNoticeEnabled, setFilesNoticeEnabled] = useState(true);
  const [filesNoticeText, setFilesNoticeText] = useState('New semester notes & lab assignments are updated here regularly.');
  const [savingNotice, setSavingNotice] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ text: string; isError?: boolean } | null>(null);
  const [presetMenuOpen, setPresetMenuOpen] = useState(false);
  const noticeInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api.get('/files/storage-config')
      .then((res) => {
        if (typeof res.data?.filesNoticeEnabled === 'boolean') setFilesNoticeEnabled(res.data.filesNoticeEnabled);
        if (typeof res.data?.filesNoticeText === 'string') setFilesNoticeText(res.data.filesNoticeText);
      })
      .catch(() => {});
  }, []);

  const handleSaveNotice = async (nextEnabled = filesNoticeEnabled, nextText = filesNoticeText) => {
    setSavingNotice(true);
    setStatusMsg(null);
    try {
      await api.put('/files/storage-config', {
        filesNoticeEnabled: nextEnabled,
        filesNoticeText: nextText,
      });
      setStatusMsg({
        text: nextEnabled ? 'Files Notice updated & visible to users!' : 'Files Notice hidden from users.',
      });
    } catch {
      setStatusMsg({ text: 'Failed to update Files Notice', isError: true });
    } finally {
      setSavingNotice(false);
    }
  };

  return (
    <div className="space-y-6 pb-8">
      <SettingsView role="admin" />

      {/* Files Screen Notice Control (Admin Only) */}
      <div className="max-w-3xl mx-auto">
        <div className="glass-card p-5 sm:p-6 rounded-3xl border border-[var(--glass-card-border)] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-500/25 flex items-center justify-center text-sky-400 shrink-0">
                <Megaphone className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-[var(--foreground)] font-semibold text-sm sm:text-base">Files Screen Notice</h3>
                <p className="text-[var(--color-muted-val)] text-xs">
                  Display an announcement banner on User &rarr; My Files
                </p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={filesNoticeEnabled}
              disabled={savingNotice}
              onClick={() => {
                const next = !filesNoticeEnabled;
                setFilesNoticeEnabled(next);
                handleSaveNotice(next, filesNoticeText);
              }}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition-all shrink-0 self-start sm:self-auto cursor-pointer ${
                filesNoticeEnabled
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                  : 'bg-slate-100/90 dark:bg-white/5 text-[var(--color-muted-val)] border-[var(--color-border-val)]'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${filesNoticeEnabled ? 'bg-emerald-400' : 'bg-gray-500'}`} />
              <span>{filesNoticeEnabled ? 'Notice ON' : 'Notice OFF'}</span>
            </button>
          </div>

          {/* Pre-written Notice Preset Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setPresetMenuOpen((o) => !o)}
              className="w-full sm:w-auto inline-flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-slate-100/90 dark:bg-white/5 border border-[var(--color-border-val)] hover:bg-slate-200/80 dark:hover:bg-white/10 text-xs font-semibold text-[var(--foreground)] transition-colors cursor-pointer"
            >
              <span className="truncate">
                {NOTICE_PRESETS.includes(filesNoticeText)
                  ? `Preset: ${filesNoticeText}`
                  : 'Choose a Quick Notice Preset or Write Custom...'}
              </span>
              <ChevronDown className={`w-4 h-4 text-[var(--color-muted-val)] shrink-0 transition-transform duration-150 ${presetMenuOpen ? 'rotate-180' : ''}`} />
            </button>

            <AnimatePresence>
              {presetMenuOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setPresetMenuOpen(false)} />
                  <motion.div
                    initial={{ opacity: 0, scale: 0.96, y: 6 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.96, y: 6 }}
                    transition={{ duration: 0.14, ease: 'easeOut' }}
                    className="absolute bottom-full mb-2 left-0 right-0 sm:right-auto sm:w-[440px] z-50 bg-white/95 dark:bg-[#0f172a]/95 backdrop-blur-xl border border-[var(--glass-card-border)] rounded-2xl p-2 shadow-2xl space-y-1"
                  >
                    {NOTICE_PRESETS.map((preset) => {
                      const active = filesNoticeText === preset;
                      return (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => {
                            setFilesNoticeText(preset);
                            setPresetMenuOpen(false);
                          }}
                          className={`flex items-center justify-between gap-3 w-full px-3.5 py-2.5 text-left text-xs font-medium rounded-xl transition-colors cursor-pointer ${
                            active
                              ? 'bg-sky-500/15 text-sky-600 dark:text-sky-400 font-semibold'
                              : 'text-[var(--foreground)] hover:bg-slate-100 dark:hover:bg-white/10'
                          }`}
                        >
                          <span className="leading-snug">{preset}</span>
                          {active && <Check className="w-4 h-4 text-sky-500 shrink-0" />}
                        </button>
                      );
                    })}

                    <div className="my-1 border-t border-[var(--color-border-val)]" />

                    <button
                      type="button"
                      onClick={() => {
                        setFilesNoticeText('');
                        setPresetMenuOpen(false);
                        setTimeout(() => noticeInputRef.current?.focus(), 40);
                      }}
                      className="flex items-center gap-2.5 w-full px-3.5 py-2.5 text-left text-xs font-semibold text-purple-600 dark:text-purple-400 hover:bg-purple-500/10 rounded-xl transition-colors cursor-pointer"
                    >
                      <Plus className="w-4 h-4 shrink-0" />
                      <span>Write Custom Notice (Clear Input)</span>
                    </button>
                  </motion.div>
                </>
              )}
            </AnimatePresence>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              ref={noticeInputRef}
              type="text"
              maxLength={200}
              value={filesNoticeText}
              onChange={(e) => setFilesNoticeText(e.target.value)}
              placeholder="Write a notice for users (e.g. New notes uploaded)..."
              className="flex-1 px-4 py-2.5 rounded-xl bg-[var(--input-bg)] border border-[var(--input-border)] text-sm text-[var(--input-text)] placeholder-[var(--input-placeholder)] focus:outline-none focus:border-sky-500/50"
            />
            <button
              type="button"
              disabled={savingNotice}
              onClick={() => handleSaveNotice(filesNoticeEnabled, filesNoticeText)}
              className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 !text-white text-xs font-bold transition-all active:scale-95 disabled:opacity-50 shrink-0"
            >
              {savingNotice ? 'Saving...' : 'Save Notice'}
            </button>
          </div>

          {statusMsg && (
            <div className={`flex items-center gap-2 text-xs font-medium ${statusMsg.isError ? 'text-red-400' : 'text-emerald-400'}`}>
              {statusMsg.isError ? <AlertCircle className="w-4 h-4 shrink-0" /> : <CheckCircle className="w-4 h-4 shrink-0" />}
              <span>{statusMsg.text}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
