'use client';

import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sparkles,
  Send,
  Copy,
  Check,
  Trash2,
  AlertTriangle,
  ShieldAlert,
  Lock,
  Clock,
  RefreshCw,
  GitBranch,
  Code2,
  ArrowDown,
  Bot,
  User as UserIcon,
} from 'lucide-react';
import api from '@/lib/api';
import { getTabCache, setTabCache } from '@/lib/tabMemoryCache';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  model?: string;
  usedFallback?: boolean;
  error?: boolean;
  timestamp: number;
}

interface QuotaInfo {
  limit: number | null;
  used: number;
  remaining: number | null;
  resetAt: string | null;
}

interface ChatStatus {
  enabledForUsers: boolean;
  isAdmin: boolean;
  blocked: boolean;
  hasApiKey: boolean;
  quota: QuotaInfo;
}

// ── Rich Inline Markdown Renderer (strips stray ** / * markers cleanly) ──
function renderInlineText(text: string): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index).replace(/\*\*/g, ''));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      tokens.push(
        <strong key={keyIdx++} className="font-bold text-[var(--foreground)]">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      tokens.push(
        <em key={keyIdx++} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      tokens.push(
        <code
          key={keyIdx++}
          className="px-1.5 py-0.5 rounded-md bg-purple-500/12 text-purple-600 dark:text-purple-300 font-mono text-[12px]"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('[')) {
      const linkMatch = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (linkMatch) {
        tokens.push(
          <a
            key={keyIdx++}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="text-purple-500 hover:underline font-medium"
          >
            {linkMatch[1]}
          </a>
        );
      } else {
        tokens.push(token);
      }
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex).replace(/\*\*/g, ''));
  }

  return tokens;
}

// ── Visual Flowchart Renderer for Mermaid Blocks ──
function FlowchartBlock({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);

  // Parse mermaid flowchart edges & node labels (preserving branches)
  const { linearSteps, edgeList, isLinear } = React.useMemo(() => {
    const labelMap = new Map<string, string>();
    const edges: Array<{ from: string; to: string; edgeLabel?: string }> = [];

    const cleanNode = (raw: string): { id: string; label?: string } => {
      const trimmed = raw.trim();
      const bracketMatch = trimmed.match(/^([A-Za-z0-9_-]+)\s*(?:\[\s*"?([^"\]]+)"?\s*\]|\(\s*"?([^"\)]+)"?\s*\)|\{\s*"?([^"\}]+)"?\s*\})/);
      if (bracketMatch) {
        const id = bracketMatch[1];
        const label = (bracketMatch[2] || bracketMatch[3] || bracketMatch[4] || id).trim();
        labelMap.set(id, label);
        return { id, label };
      }
      const id = trimmed.replace(/["\[\]\(\)\{\}]/g, '');
      return { id };
    };

    const lines = code.split('\n').map((l) => l.trim()).filter(Boolean);
    for (const line of lines) {
      if (/^(flowchart|graph|subgraph|end|style|classDef|%%)/i.test(line)) continue;
      // Match A -->|label| B or A --> B (label appears AFTER >)
      const arrowMatch = line.match(/^(.+?)\s*--+>\s*(?:\|([^|]+)\|\s*)?(.+)$/);
      if (arrowMatch) {
        const from = cleanNode(arrowMatch[1]);
        const to = cleanNode(arrowMatch[3]);
        edges.push({ from: from.id, to: to.id, edgeLabel: arrowMatch[2]?.trim() });
      } else {
        cleanNode(line);
      }
    }

    // Check if graph is strictly linear (no node has out-degree > 1 or in-degree > 1, and no cycles)
    const outCount = new Map<string, number>();
    const inCount = new Map<string, number>();
    for (const e of edges) {
      outCount.set(e.from, (outCount.get(e.from) || 0) + 1);
      inCount.set(e.to, (inCount.get(e.to) || 0) + 1);
    }
    const hasBranch = Array.from(outCount.values()).some((c) => c > 1) || Array.from(inCount.values()).some((c) => c > 1);

    const ordered: Array<{ id: string; label: string; edgeLabel?: string }> = [];
    if (!hasBranch && edges.length > 0) {
      const seen = new Set<string>();
      for (const e of edges) {
        if (!seen.has(e.from)) {
          seen.add(e.from);
          ordered.push({ id: e.from, label: labelMap.get(e.from) || e.from });
        }
        if (!seen.has(e.to)) {
          seen.add(e.to);
          ordered.push({ id: e.to, label: labelMap.get(e.to) || e.to, edgeLabel: e.edgeLabel });
        } else {
          // Cycle detected
          ordered.length = 0;
          break;
        }
      }
    }

    const mappedEdges = edges.map((e) => ({
      fromLabel: labelMap.get(e.from) || e.from,
      toLabel: labelMap.get(e.to) || e.to,
      edgeLabel: e.edgeLabel,
    }));

    return {
      linearSteps: ordered,
      edgeList: mappedEdges,
      isLinear: ordered.length > 0,
    };
  }, [code]);

  const handleCopy = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="my-3 rounded-2xl border border-purple-500/25 bg-slate-50/90 dark:bg-[#0b1020] overflow-hidden">
      <div className="px-3.5 py-2 border-b border-[var(--color-border-val)] flex items-center justify-between bg-purple-500/10">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-purple-500 dark:text-purple-300">
          <GitBranch className="w-3.5 h-3.5" />
          <span>Flowchart</span>
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--color-muted-val)] hover:text-[var(--foreground)] cursor-pointer"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>

      {isLinear ? (
        <div className="p-4 flex flex-col items-center gap-1.5">
          {linearSteps.map((step, idx) => (
            <React.Fragment key={`${step.id}-${idx}`}>
              {idx > 0 && (
                <div className="flex flex-col items-center py-0.5">
                  {step.edgeLabel && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-purple-500/15 text-purple-400 mb-0.5">
                      {step.edgeLabel}
                    </span>
                  )}
                  <ArrowDown className="w-4 h-4 text-purple-400/80" />
                </div>
              )}
              <div className="w-full max-w-sm px-4 py-2.5 rounded-xl border border-purple-500/30 bg-white dark:bg-[#131b33] text-center shadow-xs">
                <p className="text-xs font-semibold text-[var(--foreground)]">{step.label}</p>
              </div>
            </React.Fragment>
          ))}
        </div>
      ) : edgeList.length > 0 ? (
        <div className="p-4 space-y-2">
          {edgeList.map((e, idx) => (
            <div key={idx} className="flex items-center gap-2 flex-wrap text-xs">
              <span className="px-3 py-1.5 rounded-xl border border-purple-500/30 bg-white dark:bg-[#131b33] font-semibold text-[var(--foreground)]">
                {e.fromLabel}
              </span>
              <span className="text-purple-400 font-semibold inline-flex items-center gap-1">
                {e.edgeLabel ? `—[${e.edgeLabel}]→` : '→'}
              </span>
              <span className="px-3 py-1.5 rounded-xl border border-purple-500/30 bg-white dark:bg-[#131b33] font-semibold text-[var(--foreground)]">
                {e.toLabel}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <pre className="p-3.5 text-xs font-mono text-[var(--foreground)] overflow-x-auto whitespace-pre-wrap">
          {code}
        </pre>
      )}
    </div>
  );
}

// ── Code Block Renderer with One-Click Copy ──
function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="my-3 rounded-2xl border border-slate-700/60 bg-[#0d1117] text-slate-100 overflow-hidden shadow-sm">
      <div className="px-3.5 py-2 border-b border-slate-800 flex items-center justify-between bg-[#161b22]">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold text-slate-300 uppercase">
          <Code2 className="w-3.5 h-3.5 text-purple-400" />
          <span>{lang || 'code'}</span>
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-300 hover:text-white cursor-pointer"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
          <span>{copied ? 'Copied' : 'Copy Code'}</span>
        </button>
      </div>
      <pre className="p-3.5 text-xs font-mono leading-relaxed overflow-x-auto">
        <code>{code}</code>
      </pre>
    </div>
  );
}

// ── Full Message Markdown Renderer ──
function FormattedAnswer({ content }: { content: string }) {
  const segments = React.useMemo(() => {
    const parts: Array<{ type: 'text' | 'code' | 'mermaid'; lang?: string; value: string }> = [];
    const fenceRegex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
    let last = 0;
    let m: RegExpExecArray | null;

    while ((m = fenceRegex.exec(content)) !== null) {
      if (m.index > last) {
        parts.push({ type: 'text', value: content.slice(last, m.index) });
      }
      const lang = (m[1] || '').toLowerCase();
      const val = (m[2] || '').trim();
      if (lang === 'mermaid') {
        parts.push({ type: 'mermaid', value: val });
      } else {
        parts.push({ type: 'code', lang, value: val });
      }
      last = fenceRegex.lastIndex;
    }

    if (last < content.length) {
      parts.push({ type: 'text', value: content.slice(last) });
    }
    return parts;
  }, [content]);

  return (
    <div className="space-y-2 text-xs sm:text-sm leading-relaxed text-[var(--foreground)]">
      {segments.map((seg, sIdx) => {
        if (seg.type === 'mermaid') {
          return <FlowchartBlock key={sIdx} code={seg.value} />;
        }
        if (seg.type === 'code') {
          return <CodeBlock key={sIdx} lang={seg.lang || 'code'} code={seg.value} />;
        }

        const lines = seg.value.split('\n');
        return (
          <div key={sIdx} className="space-y-1.5">
            {lines.map((rawLine, lIdx) => {
              const line = rawLine.trimEnd();
              if (!line.trim()) return <div key={lIdx} className="h-1" />;

              // Horizontal rule (---, ***, ___)
              if (/^\s*(?:---|\*\*\*|___)\s*$/.test(line)) {
                return <hr key={lIdx} className="border-[var(--color-border-val)] my-2" />;
              }

              // Headings (# through ######)
              const headingMatch = line.match(/^\s*(#{1,6})\s+(.+)$/);
              if (headingMatch) {
                const level = headingMatch[1].length;
                return (
                  <p
                    key={lIdx}
                    className={`font-bold text-[var(--foreground)] pt-1 ${
                      level === 1
                        ? 'text-base'
                        : level === 2
                        ? 'text-sm'
                        : level === 3
                        ? 'text-[13px] text-purple-400'
                        : 'text-xs font-bold text-purple-400'
                    }`}
                  >
                    {renderInlineText(headingMatch[2])}
                  </p>
                );
              }

              // Blockquote (> ...)
              const quoteMatch = line.match(/^\s*>\s+(.+)$/);
              if (quoteMatch) {
                return (
                  <div
                    key={lIdx}
                    className="border-l-2 border-purple-500/50 pl-3 py-0.5 text-[var(--color-muted-val)] italic"
                  >
                    {renderInlineText(quoteMatch[1])}
                  </div>
                );
              }

              // Bullet list (- or *)
              const bulletMatch = line.match(/^\s*[-*]\s+(.+)$/);
              if (bulletMatch) {
                return (
                  <div key={lIdx} className="flex items-start gap-2 pl-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-purple-400 mt-2 shrink-0" />
                    <span className="flex-1">{renderInlineText(bulletMatch[1])}</span>
                  </div>
                );
              }

              // Numbered list (1. )
              const numMatch = line.match(/^\s*(\d+)\.\s+(.+)$/);
              if (numMatch) {
                return (
                  <div key={lIdx} className="flex items-start gap-2 pl-1">
                    <span className="text-xs font-bold text-purple-400 mt-0.5 shrink-0 tabular-nums">
                      {numMatch[1]}.
                    </span>
                    <span className="flex-1">{renderInlineText(numMatch[2])}</span>
                  </div>
                );
              }

              return <p key={lIdx}>{renderInlineText(line)}</p>;
            })}
          </div>
        );
      })}
    </div>
  );
}

export default function DriveFlowAiChat({ role }: { role: 'user' | 'admin' }) {
  const cacheKey = `ai-chat:${role}`;
  const cachedMessages = typeof window !== 'undefined' ? getTabCache<ChatMessage[]>(cacheKey) : null;

  const [messages, setMessages] = useState<ChatMessage[]>(() => cachedMessages ?? []);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<ChatStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const chatEpochRef = useRef<number>(0);

  const fetchStatus = async () => {
    try {
      const { data } = await api.get('/ai/chat/status');
      setStatus(data);
    } catch {
      // ignore transient error
    } finally {
      setLoadingStatus(false);
    }
  };

  useEffect(() => {
    fetchStatus();
  }, []);

  // Automatically refresh quota when resetAt arrives
  useEffect(() => {
    if (role !== 'user' || !status?.quota?.resetAt || (status.quota.remaining ?? 20) > 0) return;
    const msLeft = new Date(status.quota.resetAt).getTime() - Date.now() + 600;
    if (msLeft <= 0) {
      fetchStatus();
      return;
    }
    const timer = setTimeout(() => {
      fetchStatus();
    }, msLeft);
    return () => clearTimeout(timer);
  }, [role, status?.quota?.resetAt, status?.quota?.remaining]);

  useEffect(() => {
    setTabCache(cacheKey, messages);
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, cacheKey]);

  const handleSend = async (customPrompt?: string) => {
    const text = (customPrompt ?? input).trim();
    if (!text || sending) return;

    const reqEpoch = chatEpochRef.current;
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: text,
      timestamp: Date.now(),
    };

    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    if (!customPrompt) setInput('');
    setSending(true);

    try {
      const historyPayload = nextMessages
        .filter((m) => !m.error)
        .slice(-9, -1)
        .map((m) => ({ role: m.role, content: m.content }));

      const { data } = await api.post('/ai/chat', {
        message: text,
        history: historyPayload,
      });

      if (reqEpoch !== chatEpochRef.current) return;

      const assistantMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: data.reply,
        model: data.model,
        usedFallback: data.usedFallback,
        timestamp: Date.now(),
      };

      setMessages((prev) => [...prev, assistantMsg]);
      if (data.quota) {
        setStatus((prev) => (prev ? { ...prev, quota: data.quota } : prev));
      }
    } catch (err: any) {
      if (reqEpoch !== chatEpochRef.current) return;
      const errData = err.response?.data;
      const errMsg = errData?.message || err.message || 'Failed to get AI response. Please try again.';

      if (errData?.code === 'FEATURE_DISABLED') {
        setStatus((prev) => (prev ? { ...prev, enabledForUsers: false } : prev));
      } else if (errData?.code === 'USER_BLOCKED') {
        setStatus((prev) => (prev ? { ...prev, blocked: true } : prev));
      } else if (errData?.code === 'RATE_LIMIT' && errData?.quota) {
        setStatus((prev) => (prev ? { ...prev, quota: errData.quota } : prev));
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          content: errMsg,
          error: true,
          timestamp: Date.now(),
        },
      ]);
    } finally {
      if (reqEpoch === chatEpochRef.current) {
        setSending(false);
      }
    }
  };

  const handleCopyAnswer = (id: string, content: string) => {
    navigator.clipboard.writeText(content);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleClearChat = () => {
    if (sending) return;
    chatEpochRef.current += 1;
    setMessages([]);
    setTabCache(cacheKey, []);
  };

  const isDisabledForUser = role === 'user' && status && !status.enabledForUsers;
  const isBlockedUser = role === 'user' && status?.blocked;
  const isRateLimited =
    role === 'user' && status?.quota?.remaining !== null && (status?.quota?.remaining ?? 20) <= 0;

  const formatResetCountdown = (iso: string | null) => {
    if (!iso) return '24 hours';
    const diff = Math.max(0, new Date(iso).getTime() - Date.now());
    const hrs = Math.floor(diff / 3600000);
    const mins = Math.ceil((diff % 3600000) / 60000);
    return `${hrs}h ${mins}m`;
  };

  const quickPrompts = [
    'List my DriveFlow folders and recent files',
    'Write Algorithm, Source Code, and Output for Binary Search in C++',
    'Explain DBMS Normalization with a Flowchart',
  ];

  return (
    <div className="max-w-4xl mx-auto flex flex-col h-[calc(100dvh-7.5rem)] pb-2">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--color-border-val)] shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-purple-500/20 to-indigo-500/15 text-purple-400 flex items-center justify-center border border-purple-500/25 shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-[var(--foreground)] tracking-tight">
              DriveFlow AI
            </h1>
            <p className="text-[11px] sm:text-xs text-[var(--color-muted-val)]">
              Text-only study, coding &amp; assignment assistant (with flowcharts).
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {role === 'admin' ? (
            <span className="px-3 py-1.5 rounded-xl bg-purple-500/12 border border-purple-500/25 text-purple-400 text-xs font-bold">
              Admin • Unlimited
            </span>
          ) : (
            status?.quota && (
              <span
                className={`px-3 py-1.5 rounded-xl border text-xs font-bold tabular-nums ${
                  isRateLimited
                    ? 'bg-rose-500/12 border-rose-500/30 text-rose-400'
                    : 'bg-emerald-500/12 border-emerald-500/25 text-emerald-500'
                }`}
              >
                {status.quota.remaining ?? 20} / {status.quota.limit ?? 20} left (24h)
              </span>
            )
          )}

          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleClearChat}
              disabled={sending}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--color-border-val)] text-xs font-semibold text-[var(--color-muted-val)] hover:text-[var(--foreground)] hover:bg-slate-100/70 dark:hover:bg-white/5 transition-colors cursor-pointer disabled:opacity-40"
              title="Clear current chat"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Clear</span>
            </button>
          )}
        </div>
      </div>

      {/* Blocked / Disabled State for User */}
      {!loadingStatus && (isDisabledForUser || isBlockedUser) ? (
        <div className="flex-1 flex items-center justify-center p-4">
          <div className="glass-card rounded-3xl border border-[var(--glass-card-border)] p-8 max-w-md w-full text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-500/15 border border-rose-500/25 text-rose-400 flex items-center justify-center">
              {isBlockedUser ? <ShieldAlert className="w-7 h-7" /> : <Lock className="w-7 h-7" />}
            </div>
            <div>
              <h2 className="text-lg font-bold text-[var(--foreground)]">
                {isBlockedUser ? 'AI Access Restricted' : 'DriveFlow AI Disabled'}
              </h2>
              <p className="text-xs sm:text-sm text-[var(--color-muted-val)] mt-1.5 leading-relaxed">
                {isBlockedUser
                  ? 'Your access to DriveFlow AI has been restricted by Admin. Please contact Admin.'
                  : 'This feature is turned off by Admin. Please contact Admin.'}
              </p>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Chat Messages Area */}
          <div className="flex-1 overflow-y-auto py-4 space-y-4 pr-1">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-4 space-y-5">
                <div className="w-14 h-14 rounded-3xl bg-gradient-to-br from-purple-500/20 to-indigo-500/15 border border-purple-500/25 flex items-center justify-center text-purple-400">
                  <Bot className="w-7 h-7" />
                </div>
                <div className="space-y-1.5 max-w-md">
                  <h2 className="text-base sm:text-lg font-bold text-[var(--foreground)]">
                    Ask DriveFlow AI anything
                  </h2>
                  <p className="text-xs text-[var(--color-muted-val)] leading-relaxed">
                    Ask about your DriveFlow folders &amp; files (including PDF, DOCX, and text contents), or get Algorithm + Source Code + Output and flowcharts. Chats reset on page refresh.
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2 max-w-xl">
                  {quickPrompts.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => handleSend(p)}
                      disabled={isRateLimited || sending}
                      className="px-3.5 py-2 rounded-2xl border border-[var(--color-border-val)] bg-slate-100/70 dark:bg-white/[0.04] hover:bg-purple-500/12 hover:border-purple-500/35 text-xs font-medium text-[var(--foreground)] transition-all cursor-pointer disabled:opacity-40 text-left"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <motion.div
                  key={msg.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.16 }}
                  className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  {msg.role === 'assistant' && (
                    <div
                      className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-1 border ${
                        msg.error
                          ? 'bg-rose-500/15 border-rose-500/30 text-rose-400'
                          : 'bg-purple-500/15 border-purple-500/25 text-purple-400'
                      }`}
                    >
                      {msg.error ? <AlertTriangle className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
                    </div>
                  )}

                  <div
                    className={`max-w-[88%] sm:max-w-[80%] rounded-2xl p-3.5 sm:p-4 ${
                      msg.role === 'user'
                        ? 'bg-purple-600 !text-white shadow-md shadow-purple-500/15'
                        : msg.error
                        ? 'bg-rose-500/10 border border-rose-500/30 text-rose-400'
                        : 'glass-card border border-[var(--glass-card-border)]'
                    }`}
                  >
                    {msg.role === 'user' ? (
                      <p className="text-xs sm:text-sm whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                    ) : msg.error ? (
                      <p className="text-xs sm:text-sm font-medium leading-relaxed">{msg.content}</p>
                    ) : (
                      <>
                        <FormattedAnswer content={msg.content} />
                        <div className="mt-3 pt-2 border-t border-[var(--color-border-val)] flex items-center justify-between gap-2 text-[10px] text-[var(--color-muted-val)]">
                          <span className="font-semibold truncate">DriveFlow AI</span>
                          <button
                            type="button"
                            onClick={() => handleCopyAnswer(msg.id, msg.content)}
                            className="inline-flex items-center gap-1 font-semibold hover:text-[var(--foreground)] cursor-pointer shrink-0"
                          >
                            {copiedId === msg.id ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-500" />
                                <span className="text-emerald-500">Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Copy Answer</span>
                              </>
                            )}
                          </button>
                        </div>
                      </>
                    )}
                  </div>

                  {msg.role === 'user' && (
                    <div className="w-8 h-8 rounded-xl bg-slate-200 dark:bg-white/10 flex items-center justify-center shrink-0 mt-1 text-[var(--foreground)]">
                      <UserIcon className="w-4 h-4" />
                    </div>
                  )}
                </motion.div>
              ))
            )}

            {sending && (
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-xl bg-purple-500/15 border border-purple-500/25 text-purple-400 flex items-center justify-center shrink-0">
                  <Bot className="w-4 h-4" />
                </div>
                <div className="glass-card border border-[var(--glass-card-border)] rounded-2xl px-4 py-3 text-xs text-[var(--color-muted-val)] animate-pulse">
                  Thinking...
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Rate Limit Banner */}
          <AnimatePresence>
            {isRateLimited && (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 6 }}
                className="mb-2 p-3 rounded-2xl bg-amber-500/12 border border-amber-500/30 text-amber-500 text-xs font-semibold flex items-center justify-between gap-2"
              >
                <span className="flex items-center gap-2">
                  <Clock className="w-4 h-4 shrink-0" />
                  <span>Daily limit (20/20) reached. Refills in {formatResetCountdown(status?.quota?.resetAt || null)}.</span>
                </span>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Text-Only Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="glass-card rounded-2xl border border-[var(--glass-card-border)] p-2.5 flex items-end gap-2 shrink-0"
          >
            <textarea
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              disabled={sending || isRateLimited}
              placeholder={
                isRateLimited
                  ? 'Daily limit reached — refills after 24 hours...'
                  : 'Ask a question, request Algorithm / Source Code / Output, or a Flowchart...'
              }
              className="flex-1 bg-transparent px-2.5 py-2 text-xs sm:text-sm text-[var(--foreground)] placeholder-[var(--color-muted-val)] focus:outline-none resize-none max-h-32"
            />
            <button
              type="submit"
              disabled={sending || !input.trim() || isRateLimited}
              aria-label="Send message"
              className="p-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 !text-white shadow-md shadow-purple-500/20 transition-all active:scale-95 disabled:opacity-40 cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
          <p className="text-[10px] text-center text-[var(--color-muted-val)] mt-1.5">
            Text-only assistant • Photo upload &amp; image generation disabled
          </p>
        </>
      )}
    </div>
  );
}
