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
  Bot,
  User as UserIcon,
  Play,
  Pause,
  Network,
  Share2,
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

// ── Visual Diagram Renderer (Flowcharts, Circular Trees/Graphs, Cisco Packet-Tracer Topologies) ──
type NodeShape = 'rect' | 'circle' | 'diamond';
type NetworkDeviceKind = 'router' | 'switch' | 'pc' | 'server' | 'cloud' | 'firewall' | 'generic';

interface ParsedNode {
  id: string;
  label: string;
  shape: NodeShape;
  deviceKind: NetworkDeviceKind;
}

interface ParsedEdge {
  from: string;
  to: string;
  edgeLabel?: string;
  directed: boolean;
}

function detectDeviceKind(id: string, label: string): NetworkDeviceKind {
  const s = `${id} ${label}`.toLowerCase();
  if (/\b(router|gateway|gw|r\d+)\b/.test(s)) return 'router';
  if (/\b(switch|sw\d+|l2|l3|hub|bridge)\b/.test(s)) return 'switch';
  if (/\b(firewall|fw|asa|utm|ids|ips)\b/.test(s)) return 'firewall';
  if (/\b(server|srv|dns|dhcp|web|mail|db|database|ftp|nas)\b/.test(s)) return 'server';
  if (/\b(cloud|internet|wan|isp)\b/.test(s)) return 'cloud';
  if (/\b(pc|host|laptop|client|workstation|user|node|pc\d+)\b/.test(s)) return 'pc';
  return 'generic';
}

function renderDeviceIcon(kind: NetworkDeviceKind, x: number, y: number) {
  // Crisp 20x20 Cisco-style vector glyphs centered at (x, y)
  switch (kind) {
    case 'router':
      return (
        <g transform={`translate(${x}, ${y})`}>
          <circle r="13" fill="#0284c7" fillOpacity="0.18" stroke="#38bdf8" strokeWidth="1.6" />
          <path d="M-6 0 H6 M0 -6 V6 M-4 -4 L4 4 M-4 4 L4 -4" stroke="#38bdf8" strokeWidth="1.4" strokeLinecap="round" />
        </g>
      );
    case 'switch':
      return (
        <g transform={`translate(${x}, ${y})`}>
          <rect x="-14" y="-10" width="28" height="20" rx="4" fill="#0d9488" fillOpacity="0.18" stroke="#2dd4bf" strokeWidth="1.6" />
          <path d="M-8 -3 H8 M4 -6 L8 -3 L4 0 M8 3 H-8 M-4 0 L-8 3 L-4 6" stroke="#2dd4bf" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </g>
      );
    case 'firewall':
      return (
        <g transform={`translate(${x}, ${y})`}>
          <rect x="-13" y="-10" width="26" height="20" rx="4" fill="#e11d48" fillOpacity="0.18" stroke="#fb7185" strokeWidth="1.6" />
          <path d="M-13 -3 H13 M-13 3 H13 M-4 -10 V-3 M4 -3 V3 M-4 3 V10" stroke="#fb7185" strokeWidth="1.3" />
        </g>
      );
    case 'server':
      return (
        <g transform={`translate(${x}, ${y})`}>
          <rect x="-11" y="-12" width="22" height="24" rx="4" fill="#7c3aed" fillOpacity="0.18" stroke="#a78bfa" strokeWidth="1.6" />
          <line x1="-6" y1="-5" x2="6" y2="-5" stroke="#a78bfa" strokeWidth="1.5" strokeLinecap="round" />
          <line x1="-6" y1="0" x2="6" y2="0" stroke="#a78bfa" strokeWidth="1.5" strokeLinecap="round" />
          <circle cx="-5" cy="6" r="1.5" fill="#34d399" />
        </g>
      );
    case 'cloud':
      return (
        <g transform={`translate(${x}, ${y})`}>
          <path
            d="M-8 6 H8 C11 6 13 4 13 1 C13 -2 10.5 -4 8 -4 C7 -8 3 -10 -1 -9 C-4.5 -8.5 -7 -5.5 -7 -2 C-10 -1.5 -12 0.5 -12 3 C-12 5 -10 6 -8 6 Z"
            fill="#6366f1"
            fillOpacity="0.18"
            stroke="#818cf8"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        </g>
      );
    case 'pc':
    default:
      return (
        <g transform={`translate(${x}, ${y})`}>
          <rect x="-12" y="-10" width="24" height="15" rx="3" fill="#2563eb" fillOpacity="0.18" stroke="#60a5fa" strokeWidth="1.6" />
          <path d="M-4 5 L-6 10 H6 L4 5" stroke="#60a5fa" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </g>
      );
  }
}

function FlowchartBlock({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const [animateFlow, setAnimateFlow] = useState(true);
  const uid = React.useId().replace(/:/g, '');

  const parsed = React.useMemo(() => {
    const nodeMap = new Map<string, ParsedNode>();
    const edges: ParsedEdge[] = [];
    let isHorizontal = false;

    const registerNode = (raw: string): string => {
      const trimmed = raw.trim();
      if (!trimmed) return '';

      // Circle ((...)), Rect [...], Rounded (...), Diamond {...}
      const circleMatch = trimmed.match(/^([A-Za-z0-9_-]+)\s*\(\(\s*"?([^")]+)"?\s*\)\)$/);
      if (circleMatch) {
        const id = circleMatch[1];
        const label = circleMatch[2].trim();
        nodeMap.set(id, { id, label, shape: 'circle', deviceKind: detectDeviceKind(id, label) });
        return id;
      }

      const shapeMatch = trimmed.match(
        /^([A-Za-z0-9_-]+)\s*(?:\[\s*"?([^"\]]+)"?\s*\]|\(\s*"?([^"\)]+)"?\s*\)|\{\s*"?([^"\}]+)"?\s*\})$/
      );
      if (shapeMatch) {
        const id = shapeMatch[1];
        const label = (shapeMatch[2] || shapeMatch[3] || shapeMatch[4] || id).trim();
        const shape: NodeShape = shapeMatch[4] ? 'diamond' : 'rect';
        nodeMap.set(id, { id, label, shape, deviceKind: detectDeviceKind(id, label) });
        return id;
      }

      const id = trimmed.replace(/["\[\]\(\)\{\}]/g, '').trim();
      if (id && !nodeMap.has(id)) {
        nodeMap.set(id, { id, label: id, shape: 'rect', deviceKind: detectDeviceKind(id, id) });
      }
      return id;
    };

    const rawLines = code.split('\n').map((l) => l.trim()).filter(Boolean);
    for (const rawLine of rawLines) {
      if (/^(flowchart|graph)\s+(LR|RL)\b/i.test(rawLine)) {
        isHorizontal = true;
        continue;
      }
      if (/^(flowchart|graph|subgraph|end|style|classDef|linkStyle|%%)/i.test(rawLine)) continue;

      // Normalize Unicode arrows and `-- "Label" -->` syntax into standard `-->|Label|`
      const line = rawLine
        .replace(/[→➜➔▶]/g, '-->')
        .replace(/──+>/g, '-->')
        .replace(/\s+--\s+"?([^"-]+?)"?\s+--+>\s*/g, ' -->|$1| ')
        .replace(/\s+-\.\s+"?([^".-]+?)"?\s+\.-+>\s*/g, ' -.->|$1| ');

      // Split chained connectors: A -->|lbl| B --- C --> D
      const tokenRegex = /\s*(--+>|-\.+->|==+>|---)\s*(?:\|([^|]+)\|\s*)?/g;
      const parts: Array<{ nodeRaw: string; connector?: string; label?: string }> = [];
      let lastIdx = 0;
      let m: RegExpExecArray | null;
      while ((m = tokenRegex.exec(line)) !== null) {
        const nodeRaw = line.slice(lastIdx, m.index).trim();
        parts.push({ nodeRaw, connector: m[1], label: m[2]?.trim() });
        lastIdx = tokenRegex.lastIndex;
      }
      const tailRaw = line.slice(lastIdx).trim();
      if (parts.length > 0 && tailRaw) {
        parts.push({ nodeRaw: tailRaw });
        for (let i = 0; i < parts.length - 1; i++) {
          const fromId = registerNode(parts[i].nodeRaw);
          const toId = registerNode(parts[i + 1].nodeRaw);
          if (fromId && toId) {
            edges.push({
              from: fromId,
              to: toId,
              edgeLabel: parts[i].label,
              directed: parts[i].connector !== '---',
            });
          }
        }
      } else {
        registerNode(line);
      }
    }

    const nodes = Array.from(nodeMap.values());
    if (nodes.length === 0 || edges.length === 0) {
      return { mode: 'raw' as const, nodes: [], edges: [], positions: new Map(), width: 0, height: 0, isHorizontal };
    }

    const networkDeviceCount = nodes.filter((n) => n.deviceKind !== 'generic').length;
    const hasCircle = nodes.some((n) => n.shape === 'circle');
    const mode: 'network' | 'tree' | 'flowchart' =
      networkDeviceCount >= 2 || /\b(cisco|packet|topology|vlan|subnet)\b/i.test(code)
        ? 'network'
        : hasCircle || edges.some((e) => !e.directed)
          ? 'tree'
          : 'flowchart';

    // Default network chains to LR unless user explicitly asked TD/TB
    const explicitTD = /^(flowchart|graph)\s+(TD|TB)\b/im.test(code);
    const useHorizontal = mode === 'network' ? !explicitTD : isHorizontal;

    // BFS level assignment from roots
    const inDeg = new Map<string, number>();
    const adj = new Map<string, string[]>();
    for (const n of nodes) {
      inDeg.set(n.id, 0);
      adj.set(n.id, []);
    }
    for (const e of edges) {
      inDeg.set(e.to, (inDeg.get(e.to) || 0) + 1);
      adj.get(e.from)?.push(e.to);
    }

    const roots = nodes.filter((n) => (inDeg.get(n.id) || 0) === 0).map((n) => n.id);
    if (roots.length === 0) roots.push(nodes[0].id);

    const levelMap = new Map<string, number>();
    const queue: string[] = [];
    for (const r of roots) {
      levelMap.set(r, 0);
      queue.push(r);
    }
    while (queue.length > 0) {
      const cur = queue.shift()!;
      const curLvl = levelMap.get(cur) || 0;
      for (const nxt of adj.get(cur) || []) {
        if (!levelMap.has(nxt)) {
          levelMap.set(nxt, curLvl + 1);
          queue.push(nxt);
        }
      }
    }
    for (const n of nodes) {
      if (!levelMap.has(n.id)) levelMap.set(n.id, 0);
    }

    const levels = new Map<number, ParsedNode[]>();
    let maxLvl = 0;
    for (const n of nodes) {
      const lvl = levelMap.get(n.id) || 0;
      if (lvl > maxLvl) maxLvl = lvl;
      if (!levels.has(lvl)) levels.set(lvl, []);
      levels.get(lvl)!.push(n);
    }

    const maxPerLevel = Math.max(...Array.from(levels.values()).map((arr) => arr.length), 1);

    const nodeW = mode === 'network' ? 132 : mode === 'tree' ? 74 : 164;
    const nodeH = mode === 'network' ? 72 : mode === 'tree' ? 74 : 48;
    const gapX = mode === 'tree' ? 38 : 48;
    const gapY = mode === 'tree' ? 46 : 54;
    const padX = 44;
    const padY = 36;

    const positions = new Map<string, { x: number; y: number }>();
    let width = 0;
    let height = 0;

    if (useHorizontal) {
      const totalH = maxPerLevel * nodeH + (maxPerLevel - 1) * gapY;
      width = (maxLvl + 1) * nodeW + maxLvl * gapX + padX * 2;
      height = Math.max(totalH + padY * 2, 160);

      for (let lvl = 0; lvl <= maxLvl; lvl++) {
        const group = levels.get(lvl) || [];
        const groupH = group.length * nodeH + (group.length - 1) * gapY;
        const startY = padY + (totalH - groupH) / 2 + nodeH / 2;
        const x = padX + lvl * (nodeW + gapX) + nodeW / 2;
        group.forEach((n, idx) => {
          positions.set(n.id, { x, y: startY + idx * (nodeH + gapY) });
        });
      }
    } else {
      const totalW = maxPerLevel * nodeW + (maxPerLevel - 1) * gapX;
      width = Math.max(totalW + padX * 2, 320);
      height = (maxLvl + 1) * nodeH + maxLvl * gapY + padY * 2;

      for (let lvl = 0; lvl <= maxLvl; lvl++) {
        const group = levels.get(lvl) || [];
        const groupW = group.length * nodeW + (group.length - 1) * gapX;
        const startX = padX + (totalW - groupW) / 2 + nodeW / 2;
        const y = padY + lvl * (nodeH + gapY) + nodeH / 2;
        group.forEach((n, idx) => {
          positions.set(n.id, { x: startX + idx * (nodeW + gapX), y });
        });
      }
    }

    return { mode, nodes, edges, positions, width, height, useHorizontal };
  }, [code]);

  const handleCopy = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const titleLabel =
    parsed.mode === 'network'
      ? 'Network Topology (Animated Flow)'
      : parsed.mode === 'tree'
        ? 'Tree & Graph Structure'
        : 'Flowchart';

  const HeaderIcon =
    parsed.mode === 'network' ? Network : parsed.mode === 'tree' ? Share2 : GitBranch;

  return (
    <div className="my-3 rounded-2xl border border-purple-500/25 bg-slate-50/90 dark:bg-[#090d1a] overflow-hidden">
      <div className="px-3.5 py-2 border-b border-[var(--color-border-val)] flex items-center justify-between gap-2 bg-purple-500/10">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-purple-600 dark:text-purple-300">
          <HeaderIcon className="w-3.5 h-3.5" />
          <span>{titleLabel}</span>
        </span>
        <div className="flex items-center gap-3">
          {parsed.mode !== 'raw' && (
            <button
              type="button"
              onClick={() => setAnimateFlow((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-500 dark:text-sky-400 hover:opacity-80 cursor-pointer"
              title={animateFlow ? 'Pause packet/flow animation' : 'Play packet/flow animation'}
            >
              {animateFlow ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
              <span>{animateFlow ? 'Live Flow' : 'Paused'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--color-muted-val)] hover:text-[var(--foreground)] cursor-pointer"
          >
            {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>

      {parsed.mode !== 'raw' ? (
        <div className="overflow-x-auto p-3">
          <svg
            viewBox={`0 0 ${parsed.width} ${parsed.height}`}
            width={parsed.width}
            height={parsed.height}
            className="mx-auto block min-w-full rounded-xl border border-[var(--color-border-val)] bg-white dark:bg-[#0b1020]"
          >
            <defs>
              {/* Cisco Packet Tracer-style grid pattern */}
              <pattern id={`grid-${uid}`} width="24" height="24" patternUnits="userSpaceOnUse">
                <path
                  d="M 24 0 L 0 0 0 24"
                  fill="none"
                  stroke="currentColor"
                  strokeOpacity="0.06"
                  strokeWidth="1"
                  className="text-slate-500 dark:text-indigo-300"
                />
                <circle cx="0" cy="0" r="1" fill="currentColor" fillOpacity="0.14" className="text-slate-400 dark:text-indigo-400" />
              </pattern>
              <marker
                id={`arrow-${uid}`}
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="#8b5cf6" />
              </marker>
            </defs>

            <rect width={parsed.width} height={parsed.height} fill={`url(#grid-${uid})`} />

            {/* Edges + Animated Packet / Flow */}
            {parsed.edges.map((edge, idx) => {
              const p1 = parsed.positions.get(edge.from);
              const p2 = parsed.positions.get(edge.to);
              if (!p1 || !p2) return null;

              const dx = p2.x - p1.x;
              const dy = p2.y - p1.y;
              const dist = Math.hypot(dx, dy) || 1;
              const node1 = parsed.nodes.find((n) => n.id === edge.from);
              const node2 = parsed.nodes.find((n) => n.id === edge.to);

              const offset1 = node1?.shape === 'circle' ? 28 : parsed.useHorizontal ? 58 : 26;
              const offset2 = node2?.shape === 'circle' ? 30 : parsed.useHorizontal ? 60 : 28;

              const sx = p1.x + (dx / dist) * Math.min(offset1, dist * 0.4);
              const sy = p1.y + (dy / dist) * Math.min(offset1, dist * 0.4);
              const ex = p2.x - (dx / dist) * Math.min(offset2, dist * 0.4);
              const ey = p2.y - (dy / dist) * Math.min(offset2, dist * 0.4);

              const pathD = `M ${sx} ${sy} L ${ex} ${ey}`;
              const midX = (sx + ex) / 2;
              const midY = (sy + ey) / 2;

              return (
                <g key={`edge-${idx}`}>
                  <path
                    d={pathD}
                    fill="none"
                    stroke={parsed.mode === 'network' ? '#38bdf8' : '#8b5cf6'}
                    strokeOpacity="0.45"
                    strokeWidth="2"
                    strokeDasharray={animateFlow ? '6 5' : undefined}
                    markerEnd={edge.directed ? `url(#arrow-${uid})` : undefined}
                  >
                    {animateFlow && (
                      <animate
                        attributeName="stroke-dashoffset"
                        from="22"
                        to="0"
                        dur="1.1s"
                        repeatCount="indefinite"
                      />
                    )}
                  </path>

                  {animateFlow && (
                    <circle
                      r={parsed.mode === 'network' ? 3.8 : 3}
                      fill={parsed.mode === 'network' ? '#22d3ee' : '#a855f7'}
                    >
                      <animateMotion
                        dur={`${1.6 + (idx % 3) * 0.35}s`}
                        repeatCount="indefinite"
                        path={pathD}
                      />
                    </circle>
                  )}

                  {edge.edgeLabel && (
                    <g transform={`translate(${midX}, ${midY})`}>
                      <rect
                        x={-(edge.edgeLabel.length * 3.3 + 8)}
                        y="-9"
                        width={edge.edgeLabel.length * 6.6 + 16}
                        height="18"
                        rx="9"
                        fill="#1e1b4b"
                        stroke="#6366f1"
                        strokeOpacity="0.5"
                      />
                      <text
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize="10"
                        fontWeight="600"
                        fill="#e0e7ff"
                      >
                        {edge.edgeLabel}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}

            {/* Nodes */}
            {parsed.nodes.map((node) => {
              const pos = parsed.positions.get(node.id);
              if (!pos) return null;
              const shortLabel =
                node.label.length > 22 ? `${node.label.slice(0, 20)}…` : node.label;

              if (node.shape === 'circle') {
                return (
                  <g key={node.id} transform={`translate(${pos.x}, ${pos.y})`}>
                    <title>{node.label}</title>
                    <circle
                      r="27"
                      className="fill-white dark:fill-[#11182d]"
                      stroke="#3b82f6"
                      strokeWidth="2.5"
                    />
                    <text
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize="12"
                      fontWeight="700"
                      className="fill-slate-800 dark:fill-slate-100"
                    >
                      {shortLabel.length > 8 ? `${shortLabel.slice(0, 7)}…` : shortLabel}
                    </text>
                  </g>
                );
              }

              if (parsed.mode === 'network') {
                return (
                  <g key={node.id} transform={`translate(${pos.x}, ${pos.y})`}>
                    <title>{node.label}</title>
                    <rect
                      x="-62"
                      y="-32"
                      width="124"
                      height="64"
                      rx="12"
                      className="fill-white dark:fill-[#11182d]"
                      stroke="#38bdf8"
                      strokeOpacity="0.45"
                      strokeWidth="1.5"
                    />
                    {renderDeviceIcon(node.deviceKind, 0, -9)}
                    <text
                      y="19"
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize="10.5"
                      fontWeight="600"
                      className="fill-slate-800 dark:fill-slate-100"
                    >
                      {shortLabel}
                    </text>
                  </g>
                );
              }

              return (
                <g key={node.id} transform={`translate(${pos.x}, ${pos.y})`}>
                  <title>{node.label}</title>
                  <rect
                    x="-76"
                    y="-22"
                    width="152"
                    height="44"
                    rx={node.shape === 'diamond' ? '22' : '12'}
                    className="fill-white dark:fill-[#131b33]"
                    stroke={node.shape === 'diamond' ? '#38bdf8' : '#8b5cf6'}
                    strokeOpacity="0.55"
                    strokeWidth="1.6"
                  />
                  <text
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize="11.5"
                    fontWeight="600"
                    className="fill-slate-800 dark:fill-slate-100"
                  >
                    {shortLabel}
                  </text>
                </g>
              );
            })}
          </svg>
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
    const fenceRegex = /```([^\n`]*)\r?\n([\s\S]*?)```/g;
    let last = 0;
    let m: RegExpExecArray | null;

    while ((m = fenceRegex.exec(content)) !== null) {
      if (m.index > last) {
        parts.push({ type: 'text', value: content.slice(last, m.index) });
      }
      const rawLang = (m[1] || '').trim();
      const lang = rawLang.toLowerCase();
      const val = (m[2] || '').trim();
      const isDiagramFence =
        lang === 'mermaid' ||
        lang.startsWith('flowchart') ||
        lang.startsWith('graph') ||
        (!lang && /^(flowchart|graph)\s+/i.test(val));

      if (isDiagramFence) {
        const normalizedDiagram =
          lang.startsWith('flowchart') || lang.startsWith('graph')
            ? `${rawLang}\n${val}`
            : val;
        parts.push({ type: 'mermaid', value: normalizedDiagram });
      } else {
        parts.push({ type: 'code', lang: lang.split(/\s+/)[0] || '', value: val });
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
  const messagesScrollRef = useRef<HTMLDivElement>(null);
  const chatEpochRef = useRef<number>(0);

  const fetchStatus = async () => {
    const reqEpoch = chatEpochRef.current;
    try {
      const { data } = await api.get('/ai/chat/status');
      setStatus(data);
      if (reqEpoch === chatEpochRef.current && Array.isArray(data?.history)) {
        setMessages((prev) => {
          // Hydrate on initial load/refresh, or clear when 24h quota resets
          if (prev.length === 0 && data.history.length > 0) {
            setTabCache(cacheKey, data.history);
            return data.history;
          }
          if (data.history.length === 0 && prev.length > 0 && !sending) {
            setTabCache(cacheKey, []);
            return [];
          }
          return prev;
        });
      }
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
    if (messages.length > 0 || sending) {
      const el = messagesScrollRef.current;
      if (el) {
        el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
      }
    }
  }, [messages, sending, cacheKey]);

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

  const handleClearChat = async () => {
    if (sending) return;
    chatEpochRef.current += 1;
    setMessages([]);
    setTabCache(cacheKey, []);
    try {
      await api.delete('/ai/chat/history');
    } catch {
      // ignore transient error
    }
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
    <div className="max-w-5xl mx-auto flex flex-col h-[calc(100dvh-6rem)] sm:h-[calc(100dvh-6.75rem)]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 sm:pb-3 border-b border-[var(--color-border-val)] shrink-0">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-gradient-to-br from-purple-500/20 to-indigo-500/15 text-purple-400 flex items-center justify-center border border-purple-500/25 shrink-0">
            <Sparkles className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-xl font-bold text-[var(--foreground)] tracking-tight leading-tight">
              DriveFlow AI
            </h1>
            <p className="hidden sm:block text-xs text-[var(--color-muted-val)] truncate">
              Smart cloud assistant for files, code, assignments &amp; visual diagrams.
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
                {status.quota.used ?? 0} / {status.quota.limit ?? 20} used (24h)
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
          <div ref={messagesScrollRef} className="flex-1 min-h-0 overflow-y-auto py-3 sm:py-4 space-y-3.5 sm:space-y-4 pr-1">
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
                    Ask about your DriveFlow folders &amp; files (including PDF, DOCX, and text contents), or get Algorithm + Source Code + Output and visual diagrams. Chats are saved for 24h and auto-clear on quota reset.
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
                    className={`max-w-[92%] sm:max-w-[82%] rounded-2xl p-3 sm:p-4 ${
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
                  : 'Ask any question...'
              }
              className="ai-composer-textarea flex-1 bg-transparent border-0 shadow-none px-2.5 py-2 text-xs sm:text-sm text-[var(--foreground)] placeholder-[var(--color-muted-val)] focus:outline-none focus:ring-0 resize-none max-h-32"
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
