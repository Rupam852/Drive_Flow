'use client';

import { useEffect, useState } from 'react';
import { Megaphone, CheckCircle, AlertCircle } from 'lucide-react';
import SettingsView from '@/components/SettingsView';
import api from '@/lib/api';

export default function AdminSettingsPage() {
  const [filesNoticeEnabled, setFilesNoticeEnabled] = useState(true);
  const [filesNoticeText, setFilesNoticeText] = useState('New semester notes & lab assignments are updated here regularly.');
  const [savingNotice, setSavingNotice] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ text: string; isError?: boolean } | null>(null);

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
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition-all shrink-0 self-start sm:self-auto ${
                filesNoticeEnabled
                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                  : 'bg-white/5 text-[var(--color-muted-val)] border-[var(--color-border-val)]'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${filesNoticeEnabled ? 'bg-emerald-400' : 'bg-gray-500'}`} />
              <span>{filesNoticeEnabled ? 'Notice ON' : 'Notice OFF'}</span>
            </button>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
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
