'use client';

import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sparkles,
  Key,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Eye,
  EyeOff,
  Save,
  Play,
  X,
  ShieldCheck,
  Sliders,
  Info,
  Clock,
  ChevronDown,
  Check,
  Zap,
} from 'lucide-react';
import api from '@/lib/api';
import { getTabCache, setTabCache } from '@/lib/tabMemoryCache';

interface ModelOption {
  id: string;
  name: string;
  tag: string;
  isRecommended?: boolean;
}

interface ModelTestResult {
  model: string;
  provider?: string;
  isPrimary: boolean;
  status: 'success' | 'failed';
  latencyMs?: number;
  error?: string;
}

interface TestModal {
  isOpen: boolean;
  success: boolean;
  title: string;
  message: string;
  workingCount?: number;
  failedCount?: number;
  totalTested?: number;
  latencyMs?: number;
  modelResults?: ModelTestResult[];
}

// Verified working Google Gemini models (live-tested)
const GEMINI_MODELS: ModelOption[] = [
  { id: 'gemini-3.5-flash-lite', name: 'Gemini 3.5 Flash Lite', tag: 'Recommended • ~5.3s', isRecommended: true },
  { id: 'gemini-3-flash-preview', name: 'Gemini 3 Flash Preview', tag: 'Fastest • ~2.2s' },
  { id: 'gemini-3.1-flash-lite', name: 'Gemini 3.1 Flash Lite', tag: 'Fast • ~3.1s' },
  { id: 'gemini-flash-lite-latest', name: 'Flash Lite (Latest Alias)', tag: 'Auto-Route • ~5.1s' },
  { id: 'gemini-3.6-flash', name: 'Gemini 3.6 Flash', tag: 'Balanced • ~14s' },
  { id: 'gemini-3.5-flash', name: 'Gemini 3.5 Flash', tag: 'Standard • ~16s' },
  { id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash', tag: 'Deep • ~24s' },
  { id: 'gemini-3.7-flash', name: 'Gemini 3.7 Flash', tag: 'Agentic' },
];

// Verified working NVIDIA NIM models (live-tested from Featured Models)
const NVIDIA_MODELS: ModelOption[] = [
  { id: 'nvidia/nemotron-3.5-lightning-30b-a3b', name: 'Nemotron 3.5 Lightning 30B', tag: 'Recommended • ~686ms', isRecommended: true },
  { id: 'nvidia/nemotron-3.5-super-vl-120b-a12b', name: 'Nemotron 3.5 Super 120B', tag: '120B Flagship • ~730ms' },
];

function ModelDropdown({
  id,
  label,
  options,
  value,
  onChange,
  accent = 'purple',
  allowCustom = false,
  isCustom = false,
  onToggleCustom,
}: {
  id: string;
  label: string;
  options: ModelOption[];
  value: string;
  onChange: (val: string) => void;
  accent?: 'purple' | 'emerald';
  allowCustom?: boolean;
  isCustom?: boolean;
  onToggleCustom?: (custom: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent | TouchEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    if (open) {
      document.addEventListener('mousedown', onOutside);
      document.addEventListener('touchstart', onOutside);
      window.addEventListener('keydown', onKey);
    }
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('touchstart', onOutside);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const activeOption = options.find((o) => o.id === value);

  return (
    <div className="space-y-1.5" ref={ref}>
      <label htmlFor={id} className="block text-xs font-semibold text-[var(--foreground)]">
        {label}
      </label>
      <div className="relative">
        <button
          id={id}
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border border-[var(--color-border-val)] bg-slate-50/70 dark:bg-white/[0.03] hover:bg-slate-100/80 dark:hover:bg-white/[0.06] text-left transition-all cursor-pointer focus:outline-none focus:ring-2 ${
            accent === 'emerald' ? 'focus:ring-emerald-500/40' : 'focus:ring-purple-500/40'
          }`}
        >
          <div className="min-w-0 flex items-center gap-2 flex-wrap">
            <span className="text-xs sm:text-sm font-semibold text-[var(--foreground)] truncate">
              {isCustom ? 'Custom Model ID' : activeOption?.name || value}
            </span>
            {!isCustom && activeOption?.isRecommended && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-500 border border-amber-500/25 shrink-0">
                <Zap className="w-2.5 h-2.5" />
                Recommended
              </span>
            )}
          </div>
          <ChevronDown
            className={`w-4 h-4 text-[var(--color-muted-val)] shrink-0 transition-transform duration-150 ${
              open ? 'rotate-180' : ''
            }`}
          />
        </button>

        <AnimatePresence>
          {open && (
            <motion.div
              initial={{ opacity: 0, y: -4, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -4, scale: 0.98 }}
              transition={{ duration: 0.14, ease: 'easeOut' }}
              className="absolute left-0 right-0 top-full mt-1.5 z-40 rounded-2xl bg-white/95 dark:bg-[#0f172a]/95 backdrop-blur-xl border border-[var(--glass-card-border)] shadow-2xl p-1.5 max-h-72 overflow-y-auto space-y-0.5"
            >
              {options.map((opt) => {
                const selected = !isCustom && value === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      onToggleCustom?.(false);
                      onChange(opt.id);
                      setOpen(false);
                    }}
                    className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer ${
                      selected
                        ? accent === 'emerald'
                          ? 'bg-emerald-500/15 text-[var(--foreground)]'
                          : 'bg-purple-500/15 text-[var(--foreground)]'
                        : 'hover:bg-slate-100 dark:hover:bg-white/5 text-[var(--foreground)]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-semibold truncate">{opt.name}</span>
                        {opt.isRecommended && (
                          <span className="px-1.5 py-0.2 rounded-full text-[9px] font-bold bg-amber-500/15 text-amber-500 border border-amber-500/25">
                            ★ Best
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 mt-0.5 text-[10px] text-[var(--color-muted-val)]">
                        <span className="font-mono truncate">{opt.id}</span>
                        <span>•</span>
                        <span className="shrink-0">{opt.tag}</span>
                      </div>
                    </div>
                    {selected && (
                      <Check
                        className={`w-4 h-4 shrink-0 ${
                          accent === 'emerald' ? 'text-emerald-500' : 'text-purple-400'
                        }`}
                      />
                    )}
                  </button>
                );
              })}

              {allowCustom && onToggleCustom && (
                <button
                  type="button"
                  onClick={() => {
                    onToggleCustom(true);
                    setOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-left text-xs font-semibold transition-colors cursor-pointer border-t border-[var(--color-border-val)] mt-1 pt-2.5 ${
                    isCustom
                      ? 'bg-purple-500/15 text-purple-400'
                      : 'hover:bg-slate-100 dark:hover:bg-white/5 text-[var(--color-muted-val)]'
                  }`}
                >
                  <span>Custom Model ID...</span>
                  {isCustom && <Check className="w-4 h-4 text-purple-400 shrink-0" />}
                </button>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

export default function AdminAiConfigPage() {
  const cachedAi = typeof window !== 'undefined' ? getTabCache<any>('admin:ai-config') : null;
  const cachedIsCustom = cachedAi?.selectedModel && !GEMINI_MODELS.some((m) => m.id === cachedAi.selectedModel);
  const cachedValidNvidia = cachedAi?.nvidiaModel && NVIDIA_MODELS.some((m) => m.id === cachedAi.nvidiaModel);

  // Gemini State
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [maskedKey, setMaskedKey] = useState(() => cachedAi?.maskedKey || '');
  const [hasExistingKey, setHasExistingKey] = useState(() => !!cachedAi?.hasKey);
  const [showKey, setShowKey] = useState(false);
  const [selectedModel, setSelectedModel] = useState(() => cachedAi?.selectedModel || 'gemini-3.5-flash-lite');
  const [customModel, setCustomModel] = useState(() => (cachedIsCustom ? cachedAi.selectedModel : ''));
  const [showCustom, setShowCustom] = useState(() => !!cachedIsCustom);
  const [enableAutoFallback, setEnableAutoFallback] = useState(() =>
    cachedAi?.enableAutoFallback !== undefined ? Boolean(cachedAi.enableAutoFallback) : true
  );
  const [temperature, setTemperature] = useState(() => (typeof cachedAi?.temperature === 'number' ? cachedAi.temperature : 0.7));

  // NVIDIA State
  const [nvidiaKeyInput, setNvidiaKeyInput] = useState('');
  const [maskedNvidiaKey, setMaskedNvidiaKey] = useState(() => cachedAi?.maskedNvidiaKey || '');
  const [hasNvidiaKey, setHasNvidiaKey] = useState(() => !!cachedAi?.hasNvidiaKey);
  const [showNvidiaKey, setShowNvidiaKey] = useState(false);
  const [enableNvidia, setEnableNvidia] = useState(() => Boolean(cachedAi?.enableNvidiaFallback));
  const [nvidiaModel, setNvidiaModel] = useState(() =>
    cachedValidNvidia ? cachedAi.nvidiaModel : 'nvidia/nemotron-3.5-lightning-30b-a3b'
  );

  // Status & UI
  const [lastTestedAt, setLastTestedAt] = useState<string | null>(() => cachedAi?.lastTestedAt || null);
  const [isLoading, setIsLoading] = useState<boolean>(() => !cachedAi);
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [testModal, setTestModal] = useState<TestModal>({ isOpen: false, success: false, title: '', message: '' });

  const fetchConfig = async (force = false) => {
    if (!force && getTabCache<any>('admin:ai-config')) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const { data } = await api.get('/ai/config');
      setTabCache('admin:ai-config', data);
      setHasExistingKey(!!data.hasKey);
      setMaskedKey(data.maskedKey || '');
      if (data.selectedModel) setSelectedModel(data.selectedModel);
      if (data.enableAutoFallback !== undefined) setEnableAutoFallback(Boolean(data.enableAutoFallback));
      if (typeof data.temperature === 'number') setTemperature(data.temperature);
      setLastTestedAt(data.lastTestedAt || null);
      setHasNvidiaKey(!!data.hasNvidiaKey);
      setMaskedNvidiaKey(data.maskedNvidiaKey || '');
      setEnableNvidia(Boolean(data.enableNvidiaFallback));
      if (data.nvidiaModel) {
        const validNvidia = NVIDIA_MODELS.some((m) => m.id === data.nvidiaModel);
        setNvidiaModel(validNvidia ? data.nvidiaModel : NVIDIA_MODELS[0].id);
      }

      const isCustom = data.selectedModel && !GEMINI_MODELS.some((m) => m.id === data.selectedModel);
      if (isCustom) {
        setShowCustom(true);
        setCustomModel(data.selectedModel);
      } else {
        setShowCustom(false);
      }
    } catch {
      setToast({ type: 'error', text: 'Failed to load AI configuration.' });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (!cachedAi) fetchConfig();
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!testModal.isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTestModal((prev) => ({ ...prev, isOpen: false }));
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [testModal.isOpen]);

  const handleSave = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setIsSaving(true);
    setToast(null);
    try {
      const finalModel = showCustom && customModel.trim() ? customModel.trim() : selectedModel;
      const payload: any = {
        selectedModel: finalModel,
        enableAutoFallback,
        temperature,
        enableNvidiaFallback: enableNvidia,
        nvidiaModel,
      };
      if (apiKeyInput.trim()) payload.apiKey = apiKeyInput.trim();
      if (nvidiaKeyInput.trim()) payload.nvidiaApiKey = nvidiaKeyInput.trim();

      const { data } = await api.put('/ai/config', payload);
      setTabCache('admin:ai-config', data);
      setToast({ type: 'success', text: data.message || 'AI configuration saved!' });
      setHasExistingKey(!!data.hasKey);
      setMaskedKey(data.maskedKey || '');
      setSelectedModel(finalModel);
      setApiKeyInput('');
      if (data.hasNvidiaKey !== undefined) setHasNvidiaKey(data.hasNvidiaKey);
      if (data.maskedNvidiaKey) setMaskedNvidiaKey(data.maskedNvidiaKey);
      setNvidiaKeyInput('');
    } catch (err: any) {
      setToast({ type: 'error', text: err.response?.data?.message || 'Failed to save configuration.' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleTest = async () => {
    setIsTesting(true);
    setToast(null);
    const model = showCustom && customModel.trim() ? customModel.trim() : selectedModel;
    try {
      const payload: any = { model };
      if (apiKeyInput.trim()) payload.apiKey = apiKeyInput.trim();

      const { data } = await api.post('/ai/test', payload);
      const results = data.modelResults || [];
      const geminiOk = data.primaryStatus === 'success';

      setLastTestedAt(new Date().toISOString());
      setTestModal({
        isOpen: true,
        success: data.success,
        title: geminiOk
          ? 'Primary Model Connected'
          : data.nvidiaStatus === 'success'
          ? 'Gemini Failed — NVIDIA Fallback Verified'
          : 'Connection Verification Failed',
        message: data.message || '',
        workingCount: data.workingCount,
        failedCount: data.failedCount,
        totalTested: data.totalTested,
        latencyMs: data.primaryLatencyMs,
        modelResults: results,
      });
    } catch (err: any) {
      setTestModal({
        isOpen: true,
        success: false,
        title: 'Connection Verification Failed',
        message: err.response?.data?.message || err.message || 'AI test request failed.',
      });
    } finally {
      setIsTesting(false);
    }
  };

  const tempPresets = [
    { label: 'Precise (0.2)', value: 0.2, desc: 'Exact & factual' },
    { label: 'Balanced (0.7)', value: 0.7, desc: 'Recommended default' },
    { label: 'Creative (1.2)', value: 1.2, desc: 'Engaging & expressive' },
  ];

  const activeModelDisplay = showCustom && customModel.trim() ? customModel.trim() : selectedModel;

  return (
    <div className="max-w-4xl mx-auto space-y-5 pb-16">
      {/* Clean SaaS Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-purple-500/20 to-indigo-500/15 text-purple-400 flex items-center justify-center border border-purple-500/25 shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-[var(--foreground)] tracking-tight">
              AI Configuration
            </h1>
            <p className="text-xs sm:text-sm text-[var(--color-muted-val)]">
              Verified working models for DriveFlow notifications, API keys, and tone.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => fetchConfig(true)}
          disabled={isLoading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[var(--color-border-val)] bg-slate-100/80 dark:bg-white/[0.04] hover:bg-slate-200/70 dark:hover:bg-white/[0.08] text-[var(--foreground)] text-xs font-semibold transition-all active:scale-95 cursor-pointer disabled:opacity-50 self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-purple-500' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Floating Status Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: -20, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.96 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className={`fixed top-20 right-4 left-4 sm:left-auto sm:w-96 z-[150] p-3.5 rounded-2xl flex items-center justify-between gap-3 text-xs font-semibold border backdrop-blur-xl shadow-2xl ${
              toast.type === 'success'
                ? 'bg-emerald-50/95 dark:bg-emerald-950/90 border-emerald-500/40 text-emerald-800 dark:text-emerald-200'
                : 'bg-rose-50/95 dark:bg-rose-950/90 border-rose-500/40 text-rose-800 dark:text-rose-200'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {toast.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
              )}
              <span className="truncate">{toast.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss notification"
              className="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <form onSubmit={handleSave} className="space-y-5">
        {/* Card 1: Google Gemini */}
        <section className="glass-card rounded-3xl border border-[var(--glass-card-border)] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-[var(--color-border-val)]">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-purple-500/15 text-purple-400 flex items-center justify-center border border-purple-500/25 shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-[var(--foreground)]">Google Gemini (Primary)</h2>
                <p className="text-xs text-[var(--color-muted-val)]">8 live-verified working models.</p>
              </div>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                hasExistingKey
                  ? 'bg-emerald-500/12 text-emerald-500 border border-emerald-500/25'
                  : 'bg-rose-500/12 text-rose-500 border border-rose-500/25'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${hasExistingKey ? 'bg-emerald-500' : 'bg-rose-500'}`} />
              {hasExistingKey ? 'Active' : 'Key Missing'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <ModelDropdown
                id="gemini-model-select"
                label="Gemini Model"
                options={GEMINI_MODELS}
                value={selectedModel}
                onChange={setSelectedModel}
                accent="purple"
                allowCustom
                isCustom={showCustom}
                onToggleCustom={setShowCustom}
              />

              {showCustom && (
                <input
                  type="text"
                  value={customModel}
                  onChange={(e) => setCustomModel(e.target.value)}
                  placeholder="Enter custom model ID (e.g. gemini-3.5-flash-lite)"
                  className="w-full mt-2 px-3.5 py-2 rounded-xl border border-[var(--color-border-val)] bg-slate-50/70 dark:bg-white/[0.03] text-[var(--foreground)] placeholder-[var(--color-muted-val)] text-xs font-mono focus:outline-none focus:ring-2 focus:ring-purple-500/40"
                />
              )}
            </div>

            {/* Gemini API Key Input */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="gemini-api-key" className="block text-xs font-semibold text-[var(--foreground)]">
                  Gemini API Key
                </label>
                {hasExistingKey && maskedKey && (
                  <span className="text-[10px] font-mono text-[var(--color-muted-val)]">{maskedKey}</span>
                )}
              </div>
              <div className="relative">
                <Key className="w-4 h-4 text-[var(--color-muted-val)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="gemini-api-key"
                  type={showKey ? 'text' : 'password'}
                  autoComplete="off"
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder={hasExistingKey ? 'Saved (enter new key to replace)' : 'AIzaSy...'}
                  className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-[var(--color-border-val)] bg-slate-50/70 dark:bg-white/[0.03] text-[var(--foreground)] placeholder-[var(--color-muted-val)] text-xs sm:text-sm font-mono focus:outline-none focus:ring-2 focus:ring-purple-500/40"
                />
                <button
                  type="button"
                  onClick={() => setShowKey(!showKey)}
                  aria-label={showKey ? 'Hide Gemini API key' : 'Show Gemini API key'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--color-muted-val)] hover:text-[var(--foreground)] cursor-pointer"
                >
                  {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>

          <label className="flex items-center justify-between gap-3 pt-2 border-t border-[var(--color-border-val)] cursor-pointer">
            <div>
              <p className="text-xs font-semibold text-[var(--foreground)]">Auto-fallback across Gemini models</p>
              <p className="text-[11px] text-[var(--color-muted-val)]">Automatically try backup Gemini models if the primary hits rate limits.</p>
            </div>
            <input
              type="checkbox"
              checked={enableAutoFallback}
              onChange={(e) => setEnableAutoFallback(e.target.checked)}
              className="w-4 h-4 accent-purple-600 rounded cursor-pointer shrink-0"
            />
          </label>
        </section>

        {/* Card 2: NVIDIA NIM Failover */}
        <section className="glass-card rounded-3xl border border-[var(--glass-card-border)] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-[var(--color-border-val)]">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center border border-emerald-500/25 shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-[var(--foreground)]">NVIDIA NIM (Failover)</h2>
                <p className="text-xs text-[var(--color-muted-val)]">2 verified active models from NVIDIA Featured catalog.</p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <span
                className={`hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                  enableNvidia && hasNvidiaKey
                    ? 'bg-emerald-500/12 text-emerald-500 border border-emerald-500/25'
                    : enableNvidia
                    ? 'bg-amber-500/12 text-amber-500 border border-amber-500/25'
                    : 'bg-slate-500/10 text-[var(--color-muted-val)] border border-[var(--color-border-val)]'
                }`}
              >
                {enableNvidia && hasNvidiaKey ? 'Ready' : enableNvidia ? 'Key Needed' : 'Off'}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={enableNvidia}
                aria-label="Enable NVIDIA NIM failover"
                onClick={() => setEnableNvidia(!enableNvidia)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                  enableNvidia ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-white/15'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                    enableNvidia ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>

          <div className={`grid grid-cols-1 md:grid-cols-2 gap-4 transition-opacity ${enableNvidia ? 'opacity-100' : 'opacity-60'}`}>
            <ModelDropdown
              id="nvidia-model-select"
              label="NVIDIA Model"
              options={NVIDIA_MODELS}
              value={nvidiaModel}
              onChange={setNvidiaModel}
              accent="emerald"
            />

            {/* NVIDIA API Key Input */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="nvidia-api-key" className="block text-xs font-semibold text-[var(--foreground)]">
                  NVIDIA API Key
                </label>
                {hasNvidiaKey && maskedNvidiaKey && (
                  <span className="text-[10px] font-mono text-[var(--color-muted-val)]">{maskedNvidiaKey}</span>
                )}
              </div>
              <div className="relative">
                <Key className="w-4 h-4 text-[var(--color-muted-val)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="nvidia-api-key"
                  type={showNvidiaKey ? 'text' : 'password'}
                  autoComplete="off"
                  value={nvidiaKeyInput}
                  onChange={(e) => setNvidiaKeyInput(e.target.value)}
                  placeholder={hasNvidiaKey ? 'Saved (enter new key to replace)' : 'nvapi-...'}
                  className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-[var(--color-border-val)] bg-slate-50/70 dark:bg-white/[0.03] text-[var(--foreground)] placeholder-[var(--color-muted-val)] text-xs sm:text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
                <button
                  type="button"
                  onClick={() => setShowNvidiaKey(!showNvidiaKey)}
                  aria-label={showNvidiaKey ? 'Hide NVIDIA API key' : 'Show NVIDIA API key'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--color-muted-val)] hover:text-[var(--foreground)] cursor-pointer"
                >
                  {showNvidiaKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Card 3: Generation Temperature & Tone */}
        <section className="glass-card rounded-3xl border border-[var(--glass-card-border)] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-indigo-500/15 text-indigo-400 flex items-center justify-center border border-indigo-500/25 shrink-0">
                <Sliders className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-[var(--foreground)]">Generation Temperature &amp; Tone</h2>
                <p className="text-xs text-[var(--color-muted-val)]">Controls creativity vs consistency in drafted notifications.</p>
              </div>
            </div>
            <span className="px-3 py-1 rounded-xl bg-purple-500/12 border border-purple-500/25 text-purple-400 font-mono text-sm font-bold tabular-nums">
              {temperature.toFixed(1)}
            </span>
          </div>

          <div className="space-y-2">
            <input
              type="range"
              min="0"
              max="2"
              step="0.1"
              aria-label="Generation temperature"
              value={temperature}
              onChange={(e) => setTemperature(parseFloat(e.target.value))}
              style={{
                background: `linear-gradient(to right, #9333ea 0%, #9333ea ${(temperature / 2) * 100}%, rgba(148, 163, 184, 0.35) ${(temperature / 2) * 100}%, rgba(148, 163, 184, 0.35) 100%)`,
              }}
              className="w-full h-2.5 rounded-full appearance-none cursor-pointer accent-purple-500 border border-slate-400/25 dark:border-white/15"
            />
            <div className="flex justify-between text-[11px] text-[var(--color-muted-val)]">
              <span>0.0 (Strict &amp; Precise)</span>
              <span>1.0 (Balanced)</span>
              <span>2.0 (High Creativity)</span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {tempPresets.map((preset) => {
              const active = Math.abs(temperature - preset.value) < 0.05;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setTemperature(preset.value)}
                  className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                    active
                      ? 'bg-purple-500/12 border-purple-500/45 text-[var(--foreground)] ring-1 ring-purple-500/20'
                      : 'border-[var(--color-border-val)] text-[var(--color-muted-val)] hover:text-[var(--foreground)] hover:bg-slate-100/60 dark:hover:bg-white/5'
                  }`}
                >
                  <p className="text-xs font-bold text-[var(--foreground)]">{preset.label}</p>
                  <p className="text-[11px] text-[var(--color-muted-val)] mt-0.5">{preset.desc}</p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Bottom Action Bar */}
        <div className="sticky bottom-4 z-30 p-3.5 sm:p-4 rounded-2xl bg-white/95 dark:bg-[#0f172a]/95 backdrop-blur-xl border border-[var(--glass-card-border)] shadow-2xl flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-[var(--color-muted-val)] min-w-0">
            <Info className="w-4 h-4 text-purple-400 shrink-0" />
            <span className="truncate">
              Active: <strong className="font-mono text-[var(--foreground)]">{activeModelDisplay}</strong>
              {enableNvidia && <span> + NVIDIA Failover</span>}
            </span>
          </div>

          <div className="flex items-center gap-2.5 w-full sm:w-auto">
            <button
              type="button"
              onClick={handleTest}
              disabled={isTesting || !hasExistingKey}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-semibold text-xs transition-all active:scale-95 cursor-pointer disabled:opacity-40 border border-[var(--color-border-val)] bg-slate-100/80 hover:bg-slate-200/70 dark:bg-white/[0.05] dark:hover:bg-white/10 text-[var(--foreground)]"
            >
              {isTesting ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-purple-400" />
                  <span>Testing...</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-purple-500 text-purple-500" />
                  <span>Test Connection</span>
                </>
              )}
            </button>

            <button
              type="submit"
              disabled={isSaving}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 !text-white font-bold text-xs shadow-lg shadow-purple-500/20 transition-all active:scale-95 cursor-pointer disabled:opacity-50"
            >
              {isSaving ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Configuration</span>
                </>
              )}
            </button>
          </div>
        </div>
      </form>

      {/* Test Diagnostics Modal */}
      <AnimatePresence>
        {testModal.isOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
            onClick={() => setTestModal((prev) => ({ ...prev, isOpen: false }))}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0, y: 10 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 10 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white dark:bg-[#0f172a] border border-[var(--glass-card-border)] rounded-3xl max-w-lg w-full shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
            >
              <div className="p-5 border-b border-[var(--color-border-val)] flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      testModal.success ? 'bg-emerald-500/15 text-emerald-500' : 'bg-rose-500/15 text-rose-500'
                    }`}
                  >
                    {testModal.success ? <CheckCircle2 className="w-5 h-5" /> : <AlertTriangle className="w-5 h-5" />}
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-[var(--foreground)]">{testModal.title}</h3>
                    {lastTestedAt && (
                      <p className="text-xs text-[var(--color-muted-val)] mt-0.5 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        <span>Verified just now</span>
                      </p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setTestModal((prev) => ({ ...prev, isOpen: false }))}
                  aria-label="Close diagnostics"
                  className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 text-[var(--color-muted-val)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 overflow-y-auto space-y-3">
                {testModal.message && (
                  <p className="text-xs text-[var(--color-muted-val)] leading-relaxed">{testModal.message}</p>
                )}

                {testModal.modelResults && testModal.modelResults.length > 0 && (
                  <div className="space-y-2">
                    {testModal.modelResults.map((res, idx) => (
                      <div
                        key={idx}
                        className="p-3 rounded-2xl border border-[var(--color-border-val)] bg-slate-50/70 dark:bg-white/[0.02] flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold font-mono text-[var(--foreground)] truncate">{res.model}</p>
                          {res.error && <p className="text-[11px] text-rose-500 truncate mt-0.5">{res.error}</p>}
                        </div>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                            res.status === 'success'
                              ? 'bg-emerald-500/15 text-emerald-500'
                              : 'bg-rose-500/15 text-rose-500'
                          }`}
                        >
                          {res.status === 'success' ? `${res.latencyMs ?? 0}ms` : 'Failed'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="p-4 border-t border-[var(--color-border-val)] flex justify-end">
                <button
                  type="button"
                  onClick={() => setTestModal((prev) => ({ ...prev, isOpen: false }))}
                  className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 !text-white text-xs font-bold cursor-pointer"
                >
                  Done
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
