'use client';

import { useEffect, useRef, useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Folder, File, Download, Eye, X, ChevronRight, Home, Image, FileText, Film, MoreVertical, Check, Square, Search, ExternalLink, ArrowDown, Loader2, CheckCircle2, XCircle, List, LayoutGrid, Megaphone, RefreshCw, Share2, Star, Info, ArrowUpDown, ChevronDown, Clock, HardDrive, FileSpreadsheet, Music, Archive } from 'lucide-react';
import { canShareFilesOnDevice, shareDownloadedBlob } from '@/lib/shareFile';
import api, { getApiUrl } from '@/lib/api';
import { useAndroidBack } from '@/hooks/useAndroidBack';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import CloudLogo from '@/components/CloudLogo';
import MaterialPullRefresh from '@/components/MaterialPullRefresh';
import ResponsiveActionMenu from '@/components/ResponsiveActionMenu';


interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime: string;
  webViewLink?: string;
  storageProvider?: 'gdrive' | 'b2';
}

const ROOT_ID = 'ROOT';
const isFolder = (f: DriveFile) => f.mimeType === 'application/vnd.google-apps.folder';

class FolderLRUCache {
  private max: number;
  private cache: Map<string, { files: DriveFile[]; timestamp: number }>;

  constructor(max = 25) {
    this.max = max;
    this.cache = new Map();
  }
  get(key: string) {
    const item = this.cache.get(key);
    if (item) {
      this.cache.delete(key);
      this.cache.set(key, item);
    }
    return item;
  }
  set(key: string, files: DriveFile[]) {
    if (this.cache.has(key)) {
      this.cache.delete(key);
    } else if (this.cache.size >= this.max) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) this.cache.delete(oldestKey);
    }
    this.cache.set(key, { files, timestamp: Date.now() });
  }
  delete(key: string) {
    this.cache.delete(key);
  }
  clear() {
    this.cache.clear();
  }
}

// Tab-level in-memory cache: persists across Next.js route/tab switches, resets on full page refresh
let userFilesMemoryCache: {
  userId: string;
  folders: FolderLRUCache;
  statsByFolder: Map<string, any>;
  filesNotice: { enabled: boolean; text: string } | null;
  noticeFetched: boolean;
} | null = null;

function getUserFilesCache() {
  let currentUserId = '';
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem('user');
      if (raw) {
        const u = JSON.parse(raw);
        currentUserId = u?._id || u?.id || u?.email || '';
      }
    } catch {}
  }
  if (!userFilesMemoryCache || userFilesMemoryCache.userId !== currentUserId) {
    userFilesMemoryCache = {
      userId: currentUserId,
      folders: new FolderLRUCache(25),
      statsByFolder: new Map(),
      filesNotice: null,
      noticeFetched: false,
    };
  }
  return userFilesMemoryCache;
}
const isImage = (f: DriveFile) => f.mimeType.startsWith('image/');
const isVideo = (f: DriveFile) => f.mimeType.startsWith('video/');
const isConvertible = (f: DriveFile) => {
  const mime = f.mimeType;
  if (mime === 'application/vnd.google-apps.folder') return false;
  return mime.startsWith('application/vnd.google-apps.') ||
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
    mime === 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
};
const isDoc = (f: DriveFile) => isConvertible(f) || f.mimeType.includes('pdf') || f.mimeType.includes('text');

const FileIcon = ({ file }: { file: DriveFile }) => {
  const mime = (file?.mimeType || '').toLowerCase();
  const name = (file?.name || '').toLowerCase();

  if (isFolder(file)) {
    return <Folder className="w-5 h-5 text-amber-500 dark:text-amber-400 fill-amber-400/15 shrink-0" />;
  }

  // PDF — crisp red PDF badge
  if (mime.includes('pdf') || name.endsWith('.pdf')) {
    return (
      <div className="flex flex-col items-center justify-center leading-none shrink-0 text-rose-500 dark:text-rose-400">
        <FileText className="w-4 h-4" />
        <span className="text-[7px] font-extrabold tracking-tighter mt-0.5">PDF</span>
      </div>
    );
  }

  // Word / Google Docs — crisp blue DOC badge
  if (
    mime.includes('wordprocessingml') ||
    mime.includes('msword') ||
    mime === 'application/vnd.google-apps.document' ||
    name.endsWith('.docx') ||
    name.endsWith('.doc')
  ) {
    return (
      <div className="flex flex-col items-center justify-center leading-none shrink-0 text-blue-600 dark:text-blue-400">
        <FileText className="w-4 h-4" />
        <span className="text-[7px] font-extrabold tracking-tighter mt-0.5">DOC</span>
      </div>
    );
  }

  // Excel / Google Sheets
  if (
    mime.includes('spreadsheetml') ||
    mime.includes('excel') ||
    mime === 'application/vnd.google-apps.spreadsheet' ||
    name.endsWith('.xlsx') ||
    name.endsWith('.xls') ||
    name.endsWith('.csv')
  ) {
    return <FileSpreadsheet className="w-5 h-5 text-emerald-500 dark:text-emerald-400 shrink-0" />;
  }

  // PowerPoint / Slides
  if (
    mime.includes('presentationml') ||
    mime.includes('powerpoint') ||
    mime === 'application/vnd.google-apps.presentation' ||
    name.endsWith('.pptx') ||
    name.endsWith('.ppt')
  ) {
    return (
      <div className="flex flex-col items-center justify-center leading-none shrink-0 text-orange-500 dark:text-orange-400">
        <FileText className="w-4 h-4" />
        <span className="text-[7px] font-extrabold tracking-tighter mt-0.5">PPT</span>
      </div>
    );
  }

  // Images
  if (isImage(file) || /\.(png|jpe?g|gif|webp|svg|bmp)$/i.test(name)) {
    return <Image className="w-5 h-5 text-sky-500 dark:text-sky-400 shrink-0" />;
  }

  // Videos
  if (isVideo(file) || /\.(mp4|mkv|mov|webm|avi)$/i.test(name)) {
    return <Film className="w-5 h-5 text-purple-500 dark:text-purple-400 shrink-0" />;
  }

  // Audio
  if (mime.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|flac)$/i.test(name)) {
    return <Music className="w-5 h-5 text-pink-500 dark:text-pink-400 shrink-0" />;
  }

  // Archives
  if (mime.includes('zip') || mime.includes('rar') || mime.includes('7z') || /\.(zip|rar|7z|tar|gz)$/i.test(name)) {
    return <Archive className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />;
  }

  // Plain text / code
  if (mime.startsWith('text/') || /\.(txt|md|json|js|ts|py|java|c|cpp|html|css)$/i.test(name)) {
    return <FileText className="w-5 h-5 text-cyan-500 dark:text-cyan-400 shrink-0" />;
  }

  return <File className="w-5 h-5 text-slate-400 shrink-0" />;
};

const fmt = (bytes?: string, isFolder?: boolean) => {
  if (isFolder && (!bytes || bytes === '0')) return '---';
  if (!bytes || bytes === '0') return '0 B';
  const b = parseInt(bytes);
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(b) / Math.log(k));
  if (i < 0) return '0 B';
  return parseFloat((b / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
};

export default function UserFilesPage() {
  const [files, setFiles] = useState<DriveFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [path, setPath] = useState<{ id: string; name: string }[]>([{ id: ROOT_ID, name: 'Root' }]);
  const [pathReady, setPathReady] = useState(false);

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem('driveflow_user_files_path');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0 && parsed[0]?.id === ROOT_ID) {
          setPath(parsed);
        }
      }
    } catch {}
    setPathReady(true);
  }, []);

  useEffect(() => {
    if (!pathReady) return;
    try {
      sessionStorage.setItem('driveflow_user_files_path', JSON.stringify(path));
    } catch {}
  }, [path, pathReady]);
  const [previewFile, setPreviewFile] = useState<DriveFile | null>(null);
  const [previewToken, setPreviewToken] = useState<string>('');
  const [previewVersion, setPreviewVersion] = useState<number>(0);
  const [previewLoading, setPreviewLoading] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('list');
  const breadcrumbRef = useRef<HTMLDivElement>(null);

  // Auto scroll breadcrumbs to active item on folder change
  useEffect(() => {
    if (breadcrumbRef.current) {
      breadcrumbRef.current.scrollLeft = breadcrumbRef.current.scrollWidth;
    }
  }, [path]);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState('all');
  const [sortBy, setSortBy] = useState<'name-asc' | 'newest' | 'size-desc'>('name-asc');
  const [sortMenuPos, setSortMenuPos] = useState<{ top: number; right: number } | null>(null);
  const [starredIds, setStarredIds] = useState<Set<string>>(new Set());
  const [detailsFile, setDetailsFile] = useState<DriveFile | null>(null);
  const [stats, setStats] = useState<any>(null);
  const [filesNotice, setFilesNotice] = useState<{ enabled: boolean; text: string } | null>(null);
  const [noticeDismissed, setNoticeDismissed] = useState(false);
  const [openActionMenu, setOpenActionMenu] = useState<{ file: DriveFile; top: number; right: number; openUp: boolean } | null>(null);
  const [canShareMobile, setCanShareMobile] = useState(false);

  const getStarStorageKey = () => {
    try {
      const raw = localStorage.getItem('user');
      const u = raw ? JSON.parse(raw) : null;
      const uid = u?._id || u?.id || u?.email || 'default';
      return `driveflow_starred_${uid}`;
    } catch {
      return 'driveflow_starred_default';
    }
  };

  useEffect(() => {
    setCanShareMobile(canShareFilesOnDevice());
    try {
      const raw = localStorage.getItem(getStarStorageKey());
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setStarredIds(new Set(parsed));
      }
    } catch {}
  }, []);

  const toggleStar = (file: DriveFile) => {
    setStarredIds((prev) => {
      const next = new Set(prev);
      const added = !next.has(file.id);
      if (added) next.add(file.id);
      else next.delete(file.id);
      try {
        localStorage.setItem(getStarStorageKey(), JSON.stringify(Array.from(next)));
      } catch {}
      addToast(added ? `Added "${file.name}" to Favorites` : `Removed "${file.name}" from Favorites`);
      return next;
    });
  };

  const [manualRefreshing, setManualRefreshing] = useState(false);

  useEffect(() => {
    const cache = getUserFilesCache();
    if (cache.noticeFetched) {
      setFilesNotice(cache.filesNotice);
      try {
        if (cache.filesNotice?.text && sessionStorage.getItem('driveflow_dismissed_notice') === cache.filesNotice.text) {
          setNoticeDismissed(true);
        }
      } catch {}
      return;
    }
    api.get('/files/storage-config')
      .then(res => {
        const nextNotice =
          res.data?.filesNoticeEnabled && res.data?.filesNoticeText
            ? { enabled: true, text: res.data.filesNoticeText }
            : null;
        cache.filesNotice = nextNotice;
        cache.noticeFetched = true;
        setFilesNotice(nextNotice);
        try {
          if (nextNotice?.text && sessionStorage.getItem('driveflow_dismissed_notice') === nextNotice.text) {
            setNoticeDismissed(true);
          }
        } catch {}
      })
      .catch(() => {});
  }, []);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [showDownloadModal, setShowDownloadModal] = useState(false);
  const [downloadingFile, setDownloadingFile] = useState<any>(null);
  const [movingIds, setMovingIds] = useState<string[]>([]);
  const [showMoveModal, setShowMoveModal] = useState(false);
  const [toasts, setToasts] = useState<{ id: number; msg: string; type: 'success' | 'error' }[]>([]);
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [downloadOutcome, setDownloadOutcome] = useState<'active' | 'success' | 'error'>('active');
  const [downloadedBytes, setDownloadedBytes] = useState<number>(0);
  const downloadOpRef = useRef<number>(0);
  const downloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [zipNameModal, setZipNameModal] = useState(false);
  const [zipName, setZipName] = useState('');
  const zipNameRef = useRef<HTMLInputElement>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchStartPos = useRef<{ x: number; y: number } | null>(null);
  const didLongPressRef = useRef(false);
  const [downloadStatus, setDownloadStatus] = useState<{ show: boolean; fileName: string; status: 'loading' | 'success' | 'error' }>({
    show: false, fileName: '', status: 'loading'
  });
  const [actionLoading, setActionLoading] = useState(false);

  const { pullDistance, isRefreshing, isPulling } = usePullToRefresh(async () => {
    const cache = getUserFilesCache();
    cache.folders.delete(currentFolder.id);
    if (!searchQuery) {
      await loadFiles(currentFolder.id, true, true);
    } else {
      const res = await api.get(`/files/search?q=${encodeURIComponent(searchQuery)}`);
      setFiles(res.data);
    }
    await fetchStats(true);
  });

  useEffect(() => {
    if (downloadProgress === -1) {
      if (downloadTimerRef.current) {
        clearTimeout(downloadTimerRef.current);
        downloadTimerRef.current = null;
      }
      setDownloadOutcome('active');
    }
    if (downloadProgress === null) {
      setDownloadedBytes(0);
    }
  }, [downloadProgress]);

  const [downloadTime, setDownloadTime] = useState<number>(0);

  useEffect(() => {
    if (downloadProgress !== null) {
      setDownloadTime(0);
      const interval = setInterval(() => {
        setDownloadTime(prev => prev + 1);
      }, 1000);
      return () => clearInterval(interval);
    }
  }, [downloadProgress !== null]);

  const formatDownloadTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m > 0 ? m + 'm ' : ''}${s < 10 ? '0' : ''}${s}s`;
  };

  const startDownloadProgress = () => {
    if (downloadTimerRef.current) {
      clearTimeout(downloadTimerRef.current);
      downloadTimerRef.current = null;
    }
    downloadOpRef.current += 1;
    setDownloadOutcome('active');
    setDownloadedBytes(0);
    setDownloadProgress(-1);
    return downloadOpRef.current;
  };

  const finishDownloadModal = async (opId?: number) => {
    if (opId !== undefined && opId !== downloadOpRef.current) return;
    if (downloadTimerRef.current) clearTimeout(downloadTimerRef.current);
    setDownloadOutcome('success');
    setDownloadProgress(100);
    await new Promise<void>(resolve => {
      downloadTimerRef.current = setTimeout(() => {
        if (opId === undefined || opId === downloadOpRef.current) {
          setDownloadProgress(null);
          setDownloadOutcome('active');
        }
        resolve();
      }, 1400);
    });
  };

  const failDownloadModal = async (opId?: number) => {
    if (opId !== undefined && opId !== downloadOpRef.current) return;
    if (downloadTimerRef.current) clearTimeout(downloadTimerRef.current);
    setDownloadOutcome('error');
    setDownloadProgress(0);
    await new Promise<void>(resolve => {
      downloadTimerRef.current = setTimeout(() => {
        if (opId === undefined || opId === downloadOpRef.current) {
          setDownloadProgress(null);
          setDownloadOutcome('active');
        }
        resolve();
      }, 1800);
    });
  };
  const currentFolder = path[path.length - 1]!;

  const activeFolderIdRef = useRef<string>(currentFolder?.id || ROOT_ID);
  activeFolderIdRef.current = currentFolder?.id || ROOT_ID;

  const loadFiles = async (folderId: string, background = false, forceFresh = false) => {
    activeFolderIdRef.current = folderId;
    const cache = getUserFilesCache();
    if (forceFresh) {
      cache.folders.delete(folderId);
    }
    const cached = cache.folders.get(folderId);

    if (cached && !forceFresh) {
      // 0ms instant display from tab memory cache on route/tab switches — zero reload & zero API spam
      setFiles(cached.files);
      setLoading(false);
      return;
    }

    if (!background) {
      setLoading(true);
    }
    try {
      const res = await api.get(`/files?parentId=${folderId}`);
      cache.folders.set(folderId, res.data);
      if (activeFolderIdRef.current === folderId) {
        setFiles(res.data);
      }
    } catch (e) {
      console.error(e);
    } finally {
      if (activeFolderIdRef.current === folderId) {
        setLoading(false);
      }
    }
  };

  const fetchStats = async (forceFresh = false) => {
    const folderId = currentFolder.id;
    const cache = getUserFilesCache();
    if (!forceFresh && cache.statsByFolder.has(folderId)) {
      setStats(cache.statsByFolder.get(folderId));
      return;
    }
    try {
      const res = await api.get(`/files/stats?parentId=${folderId}`);
      cache.statsByFolder.set(folderId, res.data);
      setStats(res.data);
    } catch (e) { console.error(e); }
  };

  const handleManualRefresh = async () => {
    if (manualRefreshing) return;
    setManualRefreshing(true);
    try {
      if (!searchQuery) {
        await loadFiles(currentFolder.id, false, true);
      } else {
        const res = await api.get(`/files/search?q=${encodeURIComponent(searchQuery)}`);
        setFiles(res.data);
      }
      await fetchStats(true);
    } finally {
      setManualRefreshing(false);
    }
  };

  useEffect(() => {
    if (!pathReady) return;
    if (!searchQuery) {
      loadFiles(currentFolder.id);
    } else {
      const timer = setTimeout(async () => {
        setLoading(true);
        try {
          const res = await api.get(`/files/search?q=${encodeURIComponent(searchQuery)}`);
          setFiles(res.data);
        } catch (e) { console.error(e); }
        finally { setLoading(false); }
      }, 400);
      return () => clearTimeout(timer);
    }
  }, [searchQuery, currentFolder.id, pathReady]);

  // Push a sentinel history entry whenever a modal opens, so back gesture closes it
  useEffect(() => {
    const anyModalOpen = !!previewFile || showDownloadModal || showMoveModal;
    if (anyModalOpen) {
      window.history.pushState({ modal: true }, '');
    }
  }, [previewFile, showDownloadModal, showMoveModal]);

  useEffect(() => {
    if (!pathReady) return;
    fetchStats();
  }, [currentFolder.id, searchQuery, pathReady]);

  // Auto-reload files and stats upon network reconnect
  useEffect(() => {
    const handleReconnect = () => {
      if (!searchQuery) {
        loadFiles(currentFolder.id);
      }
      fetchStats();
    };
    window.addEventListener('app:network-reconnected', handleReconnect);
    window.addEventListener('online', handleReconnect);
    return () => {
      window.removeEventListener('app:network-reconnected', handleReconnect);
      window.removeEventListener('online', handleReconnect);
    };
  }, [currentFolder.id, searchQuery]);

  useEffect(() => {
    const handlePopState = (e: PopStateEvent) => {
      // If a modal is open, close it and stay on the page
      if (previewFile) { setPreviewFile(null); setPreviewToken(''); return; }
      if (showDownloadModal) { setShowDownloadModal(false); return; }
      if (showMoveModal) { setShowMoveModal(false); return; }

      // Otherwise handle folder navigation
      if (e.state?.path) {
        setPath(e.state.path);
        loadFiles(e.state.path[e.state.path.length - 1].id);
        return;
      }
      const params = new URLSearchParams(window.location.search);
      const folderId = params.get('folder') || ROOT_ID;
      const existing = path.find(p => p.id === folderId);
      if (existing) {
        setPath(path.slice(0, path.indexOf(existing) + 1));
        loadFiles(folderId);
      } else {
        api.get(`/files/${folderId}/metadata`).then(res => {
          setPath([{ id: ROOT_ID, name: 'Root' }, { id: folderId, name: res.data.name }]);
        }).catch(() => {
          setPath([{ id: ROOT_ID, name: 'Root' }, { id: folderId, name: 'Folder' }]);
        });
        loadFiles(folderId);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [currentFolder.id, previewFile, showDownloadModal, showMoveModal]);


  const filteredFiles = useMemo(() => {
    const matchesCategory = (f: DriveFile) => {
      if (activeCategory === 'all') return true;
      if (activeCategory === 'starred') return starredIds.has(f.id);
      if (activeCategory === 'folders') return isFolder(f);
      if (activeCategory === 'images') return isImage(f);
      if (activeCategory === 'docs') return isDoc(f);
      if (activeCategory === 'videos') return isVideo(f);
      return true;
    };

    const sorted = files.filter(matchesCategory).sort((a, b) => {
      const aFolder = isFolder(a);
      const bFolder = isFolder(b);
      if (aFolder && !bFolder) return -1;
      if (!aFolder && bFolder) return 1;

      if (sortBy === 'newest') {
        const tA = new Date(a.modifiedTime || 0).getTime();
        const tB = new Date(b.modifiedTime || 0).getTime();
        if (tB !== tA) return tB - tA;
      } else if (sortBy === 'size-desc') {
        const sA = parseInt(a.size || '0', 10) || 0;
        const sB = parseInt(b.size || '0', 10) || 0;
        if (sB !== sA) return sB - sA;
      }

      return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
    });
    return sorted;
  }, [files, activeCategory, sortBy, starredIds]);

  // Desktop keyboard shortcuts: Esc closes modals/menus, Backspace navigates to parent folder
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        if (sortMenuPos) { setSortMenuPos(null); return; }
        if (openActionMenu) { setOpenActionMenu(null); return; }
        if (detailsFile) { setDetailsFile(null); return; }
        if (previewFile) { setPreviewFile(null); setPreviewToken(''); return; }
        if (showDownloadModal) { setShowDownloadModal(false); return; }
        if (showMoveModal) { setShowMoveModal(false); return; }
        if (zipNameModal) { setZipNameModal(false); return; }
      } else if (e.key === 'Backspace' && !isTyping) {
        if (previewFile || detailsFile || showDownloadModal || showMoveModal || zipNameModal || openActionMenu || sortMenuPos) return;
        if (path.length > 1) {
          e.preventDefault();
          breadcrumbNav(path.length - 2);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [openActionMenu, sortMenuPos, detailsFile, previewFile, showDownloadModal, showMoveModal, zipNameModal, path.length]);

  const navigate = (folder: DriveFile) => {
    setSelected(new Set());
    setSearchQuery('');
    const newPath = [...path, { id: folder.id, name: folder.name }];
    setPath(newPath);
    window.history.pushState({ path: newPath }, '', window.location.pathname);
  };

  const breadcrumbNav = (idx: number) => {
    if (idx === path.length - 1) return;
    setSelected(new Set());
    setSearchQuery('');
    const newPath = path.slice(0, idx + 1);
    setPath(newPath);
    window.history.pushState({ path: newPath }, '', window.location.pathname);
    loadFiles(newPath[newPath.length - 1].id, false, false);
  };

  // Universal download trigger - works on both web and Android WebView
  const triggerDownload = async (url: string, fileName = 'file') => {
    if (Capacitor.isNativePlatform()) {
      addToast(`Downloading "${fileName}"...`);
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
        const blob = await res.blob();

        const base64data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => {
            const base64 = (reader.result as string).split(',')[1];
            resolve(base64);
          };
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        });

        const DownloadHelper = (window as any).Capacitor?.Plugins?.DownloadHelper;
        if (DownloadHelper) {
          await DownloadHelper.saveToDownloads({
            fileName: fileName,
            base64Data: base64data,
            mimeType: blob.type || 'application/octet-stream'
          });
          addToast(`Saved "${fileName}" to Downloads!`, 'success');
        } else {
          await Filesystem.writeFile({
            path: fileName,
            data: base64data,
            directory: Directory.Documents
          });
          addToast(`Saved "${fileName}" to Documents!`, 'success');
        }
      } catch (err) {
        console.error('Native download error, falling back:', err);
        window.open(url, '_system');
      }
    } else {
      // On web: standard anchor download
      const a = document.createElement('a');
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      setTimeout(() => document.body.removeChild(a), 500);
    }
  };

  const getToken = () =>
    localStorage.getItem('token_user') || localStorage.getItem('token') || '';

  const getApiBase = () => getApiUrl();

  const handleDownload = async (file: DriveFile, format?: string) => {
    if (isConvertible(file) && !format && !isFolder(file)) {
      setDownloadingFile(file);
      setShowDownloadModal(true);
      return;
    }

    if (format) {
      setShowDownloadModal(false);
    }

    // Open Preparing popup immediately (0ms) before token request
    setDownloadedBytes(0);
    setDownloadProgress(-1);

    // Get a temporary download token
    let dlToken = '';
    try {
      const res = await api.post('/files/download-token', { fileId: file.id });
      dlToken = res.data.downloadToken;
    } catch (e) {
      setDownloadProgress(null);
      addToast('Download failed to start', 'error');
      return;
    }

    if (format) {
      const ext = format === 'pdf' ? '.pdf' : '.docx';
      const convertedFileName = file.name.replace(/\.[^.]+$/, '') + ext;
      const url = `${getApiBase()}/files/${file.id}/download?downloadToken=${dlToken}&format=${format}`;
      const isNative = !!(window as any).Capacitor?.isNativePlatform?.();

      addToast('Converting and downloading...');
      setDownloadProgress(-1);
      try {
        const response = await api.get(`/files/${file.id}/download`, {
          params: { format },
          responseType: 'blob',
          onDownloadProgress: (pe) => {
            setDownloadedBytes(pe.loaded || 0);
            if (pe.total && pe.total > 0) {
              setDownloadProgress(Math.min(99, Math.round((pe.loaded * 100) / pe.total)));
            }
          }
        });

        if (isNative) {
          const base64data = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => {
              const base64 = (reader.result as string).split(',')[1];
              resolve(base64);
            };
            reader.onerror = reject;
            reader.readAsDataURL(response.data);
          });

          const DownloadHelper = (window as any).Capacitor?.Plugins?.DownloadHelper;
          if (DownloadHelper) {
            await DownloadHelper.saveToDownloads({
              fileName: convertedFileName,
              base64Data: base64data,
              mimeType: response.data.type || 'application/octet-stream'
            });
            addToast(`Saved "${convertedFileName}" to Downloads!`, 'success');
          } else {
            await Filesystem.writeFile({
              path: convertedFileName,
              data: base64data,
              directory: Directory.Documents
            });
            addToast(`Saved "${convertedFileName}" to Documents!`, 'success');
          }
        } else {
          const blobUrl = window.URL.createObjectURL(new Blob([response.data]));
          const link = document.createElement('a');
          link.href = blobUrl;
          link.setAttribute('download', convertedFileName);
          document.body.appendChild(link);
          link.click();
          link.remove();
          window.URL.revokeObjectURL(blobUrl);
        }
        await finishDownloadModal();
      } catch (e) {
        addToast('Conversion download failed', 'error');
        await failDownloadModal();
        if (isNative) {
          window.open(url, '_system');
        }
      }
      return;
    }

    // Folder download → ZIP
    if (isFolder(file)) {
      const isNative = !!(window as any).Capacitor?.isNativePlatform?.();
      const zipFileName = file.name + '.zip';
      const name = encodeURIComponent(zipFileName);
      const url = `${getApiBase()}/files/bulk-download?fileIds=${file.id}&downloadToken=${dlToken}&fileName=${name}`;

      addToast('Preparing folder ZIP...');
      setDownloadProgress(-1);
      try {
        const response = await api.get(`/files/bulk-download?fileIds=${file.id}`, {
          responseType: 'blob',
          onDownloadProgress: (pe) => {
            setDownloadedBytes(pe.loaded || 0);
            if (pe.total && pe.total > 0) {
              setDownloadProgress(Math.min(99, Math.round((pe.loaded * 100) / pe.total)));
            } else {
              setDownloadProgress(-1);
            }
          }
        });

        if (isNative) {
          const base64data = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => {
              const base64 = (reader.result as string).split(',')[1];
              resolve(base64);
            };
            reader.onerror = reject;
            reader.readAsDataURL(response.data);
          });

          const DownloadHelper = (window as any).Capacitor?.Plugins?.DownloadHelper;
          if (DownloadHelper) {
            await DownloadHelper.saveToDownloads({
              fileName: zipFileName,
              base64Data: base64data,
              mimeType: 'application/zip'
            });
            addToast(`Saved "${zipFileName}" to Downloads!`, 'success');
          } else {
            await Filesystem.writeFile({
              path: zipFileName,
              data: base64data,
              directory: Directory.Documents
            });
            addToast(`Saved "${zipFileName}" to Documents!`, 'success');
          }
        } else {
          const blobUrl = window.URL.createObjectURL(new Blob([response.data]));
          const link = document.createElement('a');
          link.href = blobUrl;
          link.setAttribute('download', zipFileName);
          document.body.appendChild(link);
          link.click();
          link.remove();
          window.URL.revokeObjectURL(blobUrl);
        }
        await finishDownloadModal();
      } catch (e) {
        addToast('Folder download failed', 'error');
        await failDownloadModal();
        if (isNative) {
          window.open(url, '_system');
        }
      }
      return;
    }

    // Single file download
    const isNative = !!(window as any).Capacitor?.isNativePlatform?.();
    const url = `${getApiBase()}/files/${file.id}/download?downloadToken=${dlToken}`;

    addToast('Starting download...');
    setDownloadProgress(-1);
    try {
      const response = await api.get(`/files/${file.id}/download`, {
        responseType: 'blob',
        onDownloadProgress: (pe) => {
          if (pe.total) setDownloadProgress(Math.round((pe.loaded * 100) / pe.total));
        }
      });

      if (isNative) {
        const base64data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => {
            const base64 = (reader.result as string).split(',')[1];
            resolve(base64);
          };
          reader.onerror = reject;
          reader.readAsDataURL(response.data);
        });

        const DownloadHelper = (window as any).Capacitor?.Plugins?.DownloadHelper;
        if (DownloadHelper) {
          await DownloadHelper.saveToDownloads({
            fileName: file.name,
            base64Data: base64data,
            mimeType: response.data.type || 'application/octet-stream'
          });
          addToast(`Saved "${file.name}" to Downloads!`, 'success');
        } else {
          await Filesystem.writeFile({
            path: file.name,
            data: base64data,
            directory: Directory.Documents
          });
          addToast(`Saved "${file.name}" to Documents!`, 'success');
        }
      } else {
        const blobUrl = window.URL.createObjectURL(new Blob([response.data]));
        const link = document.createElement('a');
        link.href = blobUrl;
        link.setAttribute('download', file.name);
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.URL.revokeObjectURL(blobUrl);
      }
      await finishDownloadModal();
    } catch (e) {
      addToast('Download failed', 'error');
      await failDownloadModal();
      if (isNative) {
        window.open(url, '_system');
      }
    }
    setShowDownloadModal(false);
  };

  const handleShareFile = async (file: DriveFile) => {
    if (isFolder(file)) return;
    const opId = startDownloadProgress();
    try {
      const response = await api.get(`/files/${file.id}/download`, {
        responseType: 'blob',
        onDownloadProgress: (pe) => {
          if (opId !== downloadOpRef.current) return;
          setDownloadedBytes(pe.loaded || 0);
          if (pe.total && pe.total > 0) {
            setDownloadProgress(Math.min(99, Math.round((pe.loaded * 100) / pe.total)));
          }
        },
      });
      if (opId === downloadOpRef.current) {
        setDownloadProgress(null);
        setDownloadOutcome('active');
      }
      await shareDownloadedBlob(response.data, file.name, response.data?.type || file.mimeType);
    } catch (e) {
      await failDownloadModal(opId);
      addToast('Failed to share file', 'error');
    }
  };

  const handleBulkDownload = () => {
    if (selected.size === 0) return;
    setZipName(`driveflow-${new Date().toISOString().slice(0, 10)}`);
    setZipNameModal(true);
    setTimeout(() => zipNameRef.current?.select(), 100);
  };

  const confirmBulkDownload = async () => {
    setZipNameModal(false);
    const finalName = zipName.trim() || 'driveflow-downloads';
    const isNative = !!(window as any).Capacitor?.isNativePlatform?.();
    const zipFileName = finalName + '.zip';

    addToast('Preparing ZIP download...');
    setDownloadProgress(-1);
    try {
      const ids = Array.from(selected).join(',');
      const response = await api.get(`/files/bulk-download?fileIds=${ids}`, {
        responseType: 'blob',
        onDownloadProgress: (pe) => {
          if (pe.total) setDownloadProgress(Math.round((pe.loaded * 100) / pe.total));
          else setDownloadProgress(-1);
        }
      });

      if (isNative) {
        const base64data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => {
            const base64 = (reader.result as string).split(',')[1];
            resolve(base64);
          };
          reader.onerror = reject;
          reader.readAsDataURL(response.data);
        });

        const DownloadHelper = (window as any).Capacitor?.Plugins?.DownloadHelper;
        if (DownloadHelper) {
          await DownloadHelper.saveToDownloads({
            fileName: zipFileName,
            base64Data: base64data,
            mimeType: 'application/zip'
          });
          addToast(`Saved "${zipFileName}" to Downloads!`, 'success');
        } else {
          await Filesystem.writeFile({
            path: zipFileName,
            data: base64data,
            directory: Directory.Documents
          });
          addToast(`Saved "${zipFileName}" to Documents!`, 'success');
        }
      } else {
        const blobUrl = window.URL.createObjectURL(new Blob([response.data]));
        const link = document.createElement('a');
        link.href = blobUrl;
        link.setAttribute('download', zipFileName);
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.URL.revokeObjectURL(blobUrl);
        addToast(`Downloaded: "${zipFileName}"`);
      }
      await finishDownloadModal();
      setSelected(new Set());
    } catch (e) {
      console.error(e);
      addToast('Error downloading files', 'error');
      await failDownloadModal();
      if (isNative) {
        const ids = Array.from(selected).join(',');
        let dlToken = '';
        try {
          const res = await api.post('/files/download-token', { fileIds: ids });
          dlToken = res.data.downloadToken;
        } catch (e) { return; }
        const name = encodeURIComponent(zipFileName);
        const url = `${getApiBase()}/files/bulk-download?fileIds=${ids}&downloadToken=${dlToken}&fileName=${name}`;
        window.open(url, '_system');
      }
    }
  };

  const addToast = (msg: string, type: 'success' | 'error' = 'success') => {
    const id = Date.now();
    setToasts(prev => [...prev, { id, msg, type }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 3000);
  };

  const toggleSelect = (id: string) => {
    setSelected(prev => {
      const n = new Set(prev);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  };

  const handleItemPointerDown = (id: string, e: React.PointerEvent) => {
    // Only handle primary button (finger / left click)
    if (e.button !== 0 && e.pointerType !== 'touch') return;
    touchStartPos.current = { x: e.clientX, y: e.clientY };
    didLongPressRef.current = false;
    longPressTimerRef.current = setTimeout(() => {
      longPressTimerRef.current = null;
      didLongPressRef.current = true;
      setSelected(prev => {
        const n = new Set(prev);
        n.has(id) ? n.delete(id) : n.add(id);
        return n;
      });
      if (navigator.vibrate) navigator.vibrate(60);
    }, 500);
  };

  const handleItemPointerMove = (e: React.PointerEvent) => {
    if (!longPressTimerRef.current || !touchStartPos.current) return;
    const dx = Math.abs(e.clientX - touchStartPos.current.x);
    const dy = Math.abs(e.clientY - touchStartPos.current.y);
    // Cancel long press if finger moves more than 10px (smooth scroll protection)
    if (dx > 10 || dy > 10) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
      touchStartPos.current = null;
    }
  };

  const handleItemPointerUp = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    touchStartPos.current = null;
  };

  const handleMove = async (targetId: string, idsToMove?: string[]) => {
    if (actionLoading) return;
    const ids = idsToMove || movingIds;
    if (ids.length === 0) return;
    setActionLoading(true);
    try {
      await api.put('/files/move', { fileIds: ids, targetParentId: targetId });
      setMovingIds([]);
      setSelected(new Set());
      setShowMoveModal(false);
      getUserFilesCache().folders.clear();
      addToast('File moved successfully');
      fetchStats(true);
      await loadFiles(currentFolder.id, false, true);
    } catch (e) {
      console.error(e);
      addToast('Error moving file', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const handleItemClick = async (file: DriveFile) => {
    if (didLongPressRef.current) {
      didLongPressRef.current = false;
      return;
    }
    if (selected.size > 0) {
      toggleSelect(file.id);
    } else {
      if (isFolder(file)) {
        navigate(file);
      } else {
        setPreviewToken('');
        setPreviewVersion(Date.now());
        setPreviewLoading(true);
        setPreviewFile(file);
        try {
          const res = await api.post('/files/download-token', { fileId: file.id });
          setPreviewToken(res.data.downloadToken);
        } catch (e) {
          setPreviewFile(null);
          setPreviewLoading(false);
          addToast('Failed to load preview', 'error');
        }
      }
    }
  };

  // Android back gesture — priority 10
  useAndroidBack(() => {
    if (selected.size > 0) { setSelected(new Set()); return true; }
    if (previewFile) { setPreviewFile(null); setPreviewToken(''); return true; }
    if (showDownloadModal) { setShowDownloadModal(false); return true; }
    if (showMoveModal) { setShowMoveModal(false); return true; }
    if (zipNameModal) { setZipNameModal(false); return true; }
    if (path.length > 1) {
      setSelected(new Set());
      setSearchQuery('');
      const newPath = path.slice(0, -1);
      setPath(newPath);
      window.history.replaceState({ path: newPath }, '', window.location.pathname);
      loadFiles(newPath[newPath.length - 1].id);
      return true;
    }
    return false;
  }, 10, [selected, previewFile, showDownloadModal, showMoveModal, zipNameModal, path]);

  return (
    <>
      {/* Google Material 3 Pull-to-Refresh Indicator */}
      <MaterialPullRefresh pullDistance={pullDistance} isRefreshing={isRefreshing} isPulling={isPulling} />

      <motion.div
        className="space-y-4"
        onPanEnd={(_, info) => {
          if (info.offset.x > 100 && Math.abs(info.offset.y) < 50 && path.length > 1) {
            breadcrumbNav(path.length - 2);
          }
        }}
      >
        {/* Modern Bento Header + Breadcrumbs + View Switcher */}
        <section className="glass-card rounded-3xl p-4 sm:p-5 border border-[var(--glass-card-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex-1 min-w-0 space-y-1.5">
            <div className="flex items-center gap-2.5">
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--foreground)]">My Files</h2>
              {!loading && (
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-sky-500/10 border border-sky-500/20 text-sky-400 tabular-nums">
                  {filteredFiles.length} {filteredFiles.length === 1 ? 'item' : 'items'}
                </span>
              )}
            </div>
            <div
              ref={breadcrumbRef}
              className="flex items-center gap-1 overflow-x-auto sm:overflow-visible sm:flex-wrap no-scrollbar max-w-[82vw] sm:max-w-full scroll-smooth py-0.5"
            >
              {searchQuery ? (
                <span className="text-xs sm:text-sm text-sky-400 font-medium flex items-center gap-1.5 whitespace-nowrap">
                  <Search className="w-3.5 h-3.5" /> Search results for &ldquo;{searchQuery}&rdquo;
                </span>
              ) : (
                path.map((p, i) => {
                  const isLast = i === path.length - 1;
                  return (
                    <span key={p.id || i} className="flex items-center gap-1 shrink-0">
                      {i > 0 && <ChevronRight className="w-3.5 h-3.5 text-[var(--color-muted-val)] opacity-60 shrink-0" />}
                      <button
                        onClick={() => breadcrumbNav(i)}
                        title={p.name || 'Root'}
                        className={`text-xs sm:text-sm transition-all rounded-xl px-2.5 py-1 flex items-center gap-1.5 max-w-[130px] sm:max-w-[260px]
                        ${isLast
                            ? 'bg-sky-500/15 text-sky-600 dark:text-sky-400 font-semibold border border-sky-500/30'
                            : 'text-[var(--color-muted-val)] hover:text-[var(--foreground)] hover:bg-slate-200/70 dark:hover:bg-white/5'}`}
                      >
                        {i === 0 ? <Home className="w-3.5 h-3.5 shrink-0" /> : null}
                        <span className="truncate">{i === 0 ? (p.name || 'Root') : p.name}</span>
                      </button>
                    </span>
                  );
                })
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={manualRefreshing}
              aria-label="Refresh files"
              title="Refresh current folder"
              className="p-2.5 rounded-2xl bg-slate-100/90 dark:bg-white/5 border border-[var(--color-border-val)] text-[var(--color-muted-val)] hover:text-[var(--foreground)] hover:bg-slate-200/80 dark:hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${manualRefreshing ? 'animate-spin text-sky-500 dark:text-sky-400' : ''}`} />
            </button>
            <div className="flex bg-slate-100/90 dark:bg-white/5 p-1 rounded-2xl border border-[var(--color-border-val)]" role="group" aria-label="View mode">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                aria-label="List view"
                aria-pressed={viewMode === 'list'}
                className={`p-2 rounded-xl transition-colors ${viewMode === 'list' ? 'bg-sky-600 !text-white shadow-sm' : 'text-[var(--color-muted-val)] hover:text-[var(--foreground)]'}`}
              >
                <List className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-label="Grid view"
                aria-pressed={viewMode === 'grid'}
                className={`p-2 rounded-xl transition-colors ${viewMode === 'grid' ? 'bg-sky-600 !text-white shadow-sm' : 'text-[var(--color-muted-val)] hover:text-[var(--foreground)]'}`}
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
            </div>
          </div>
        </section>

        {/* Slim Dismissible Notice Strip */}
        {filesNotice?.enabled && filesNotice.text && !noticeDismissed && (
          <div className="glass-card rounded-2xl px-4 py-2.5 border border-sky-500/25 bg-sky-500/[0.07] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-7 h-7 rounded-xl bg-sky-500/15 border border-sky-500/25 flex items-center justify-center text-sky-400 shrink-0">
                <Megaphone className="w-3.5 h-3.5" />
              </span>
              <p className="text-xs sm:text-sm font-medium text-[var(--foreground)] truncate" title={filesNotice.text}>
                {filesNotice.text}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setNoticeDismissed(true);
                try {
                  if (filesNotice?.text) {
                    sessionStorage.setItem('driveflow_dismissed_notice', filesNotice.text);
                  }
                } catch {}
              }}
              aria-label="Dismiss notice"
              className="p-1.5 rounded-lg text-[var(--color-muted-val)] hover:text-[var(--foreground)] hover:bg-slate-200/70 dark:hover:bg-white/10 transition-colors shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Search, Category Filter Bar & Pinned Sort */}
        <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
          {/* Search + Mobile Sort */}
          <div className="flex items-center gap-2 w-full md:max-w-sm">
            <div className="relative flex-1 min-w-0 group">
              <div className="absolute inset-y-0 left-4 flex items-center pointer-events-none text-[var(--color-muted-val)] group-focus-within:text-sky-400 transition-colors">
                <Search className="w-4 h-4" />
              </div>
              <input
                type="text"
                placeholder="Search files & folders..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-11 pr-10 py-2.5 bg-[var(--input-bg)] border border-[var(--input-border)] rounded-2xl text-sm text-[var(--input-text)] placeholder-[var(--input-placeholder)] focus:outline-none focus:ring-2 focus:ring-sky-500/40 transition-all"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute inset-y-0 right-3 flex items-center text-[var(--color-muted-val)] hover:text-[var(--foreground)]"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Mobile-only Pinned Sort Button */}
            <button
              type="button"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                setSortMenuPos((prev) =>
                  prev
                    ? null
                    : {
                        top: rect.bottom + 8,
                        right: Math.max(12, window.innerWidth - rect.right),
                      }
                );
              }}
              aria-label="Sort files"
              aria-expanded={Boolean(sortMenuPos)}
              className={`md:hidden inline-flex items-center gap-1.5 px-3 py-2.5 rounded-2xl text-xs font-semibold border shrink-0 cursor-pointer transition-all ${
                sortMenuPos
                  ? 'bg-sky-500/15 text-sky-500 border-sky-500/40'
                  : 'bg-slate-100/90 dark:bg-white/5 text-[var(--foreground)] border-[var(--color-border-val)]'
              }`}
            >
              <ArrowUpDown className="w-4 h-4 text-sky-500 dark:text-sky-400 shrink-0" />
              <ChevronDown className={`w-3.5 h-3.5 text-[var(--color-muted-val)] transition-transform duration-150 ${sortMenuPos ? 'rotate-180' : ''}`} />
            </button>
          </div>

          {/* Segmented Category Filter Pills + Desktop Sort */}
          <div className="flex items-center gap-2.5 w-full md:w-auto min-w-0">
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar p-1 rounded-2xl bg-slate-100/80 dark:bg-white/[0.04] border border-[var(--color-border-val)] flex-1 md:flex-initial min-w-0">
              {[
                { id: 'all', label: 'All', icon: <Home className="w-3.5 h-3.5" /> },
                { id: 'folders', label: 'Folders', icon: <Folder className="w-3.5 h-3.5 text-amber-400" /> },
                { id: 'starred', label: 'Starred', icon: <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400/40" /> },
                { id: 'docs', label: 'Docs', icon: <FileText className="w-3.5 h-3.5 text-emerald-400" /> },
                { id: 'images', label: 'Images', icon: <Image className="w-3.5 h-3.5 text-sky-400" /> },
                { id: 'videos', label: 'Videos', icon: <Film className="w-3.5 h-3.5 text-purple-400" /> },
              ].map(cat => (
                <button key={cat.id} onClick={() => setActiveCategory(cat.id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all shrink-0 cursor-pointer
                  ${activeCategory === cat.id
                      ? 'bg-sky-600 !text-white shadow-sm shadow-sky-500/20'
                      : 'text-[var(--color-muted-val)] hover:bg-slate-200/70 dark:hover:bg-white/10 hover:text-[var(--foreground)]'}`}>
                  {cat.icon} <span>{cat.label}</span>
                </button>
              ))}
            </div>

            <div className="hidden md:block h-6 w-px bg-[var(--color-border-val)] shrink-0" />

            {/* Desktop Pinned Sort Dropdown */}
            <button
              type="button"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                setSortMenuPos((prev) =>
                  prev
                    ? null
                    : {
                        top: rect.bottom + 8,
                        right: Math.max(12, window.innerWidth - rect.right),
                      }
                );
              }}
              aria-label="Sort files"
              aria-expanded={Boolean(sortMenuPos)}
              className={`hidden md:inline-flex items-center gap-2 px-3.5 py-2.5 rounded-2xl text-xs font-semibold border shrink-0 cursor-pointer transition-all ${
                sortMenuPos
                  ? 'bg-sky-500/15 text-sky-500 dark:text-sky-400 border-sky-500/40'
                  : 'bg-slate-100/90 dark:bg-white/5 text-[var(--foreground)] border-[var(--color-border-val)] hover:bg-slate-200/80 dark:hover:bg-white/10'
              }`}
            >
              <ArrowUpDown className="w-3.5 h-3.5 text-sky-500 dark:text-sky-400 shrink-0" />
              <span>
                {sortBy === 'name-asc' ? 'Name (A–Z)' : sortBy === 'newest' ? 'Newest' : 'Largest Size'}
              </span>
              <ChevronDown className={`w-3.5 h-3.5 text-[var(--color-muted-val)] transition-transform duration-150 ${sortMenuPos ? 'rotate-180' : ''}`} />
            </button>
          </div>
        </div>

        {/* Floating Sort Menu */}
        <AnimatePresence>
          {sortMenuPos && (
            <>
              <div
                className="fixed inset-0 z-[110]"
                onClick={() => setSortMenuPos(null)}
                onPointerDown={() => setSortMenuPos(null)}
              />
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: -6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: -6 }}
                transition={{ duration: 0.14, ease: 'easeOut' }}
                onMouseLeave={() => setSortMenuPos(null)}
                onClick={(e) => e.stopPropagation()}
                style={{
                  position: 'fixed',
                  top: sortMenuPos.top,
                  right: sortMenuPos.right,
                }}
                className="z-[120] w-52 bg-white/95 dark:bg-[#0f172a]/95 backdrop-blur-xl border border-[var(--glass-card-border)] rounded-2xl p-2 shadow-2xl space-y-1"
              >
                {[
                  { id: 'name-asc' as const, label: 'Name (A–Z)', icon: ArrowUpDown, color: 'text-sky-400' },
                  { id: 'newest' as const, label: 'Newest First', icon: Clock, color: 'text-purple-400' },
                  { id: 'size-desc' as const, label: 'Largest Size', icon: HardDrive, color: 'text-emerald-400' },
                ].map((opt) => {
                  const Icon = opt.icon;
                  const active = sortBy === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setSortBy(opt.id);
                        setSortMenuPos(null);
                      }}
                      className={`flex items-center justify-between w-full px-3.5 py-2.5 text-sm font-semibold rounded-xl transition-colors cursor-pointer ${
                        active
                          ? 'bg-sky-500/15 text-sky-600 dark:text-sky-400'
                          : 'text-[var(--foreground)] hover:bg-slate-100 dark:hover:bg-white/10'
                      }`}
                    >
                      <span className="flex items-center gap-3">
                        <Icon className={`w-4 h-4 ${opt.color} shrink-0`} />
                        <span>{opt.label}</span>
                      </span>
                      {active && <Check className="w-4 h-4 text-sky-500 shrink-0" />}
                    </button>
                  );
                })}
              </motion.div>
            </>
          )}
        </AnimatePresence>

        <div className="glass-card rounded-2xl border border-[var(--glass-card-border)] overflow-hidden min-h-[260px] sm:min-h-[320px]">
          {loading ? (
            viewMode === 'grid' ? (
              <div className="p-4 sm:p-6 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5 sm:gap-4 min-h-[260px] sm:min-h-[320px] max-h-[calc(100dvh-340px)] sm:max-h-[calc(100dvh-290px)] overflow-hidden">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div key={idx} className="p-4 rounded-3xl border border-[var(--color-border-val)] bg-slate-100/70 dark:bg-white/[0.03] flex flex-col items-center gap-3 h-fit">
                    <div className="w-12 h-12 rounded-2xl glass-shimmer" />
                    <div className="h-3 w-3/4 rounded-md glass-shimmer" />
                    <div className="h-2.5 w-1/2 rounded-md glass-shimmer" />
                  </div>
                ))}
              </div>
            ) : (
              <div className="min-h-[260px] sm:min-h-[320px] max-h-[calc(100dvh-340px)] sm:max-h-[calc(100dvh-290px)] overflow-hidden">
                <table className="w-full table-fixed text-left">
                  <thead>
                    <tr className="border-b border-[var(--color-border-val)] text-[var(--color-muted-val)] text-[11px] uppercase tracking-wider">
                      <th className="px-3 sm:px-6 py-3.5 font-semibold w-auto md:w-[54%] lg:w-[56%]">Name</th>
                      <th className="px-4 sm:px-6 py-3.5 font-semibold hidden sm:table-cell whitespace-nowrap sm:w-24 md:w-[16%]">Size</th>
                      <th className="px-4 sm:px-6 py-3.5 font-semibold hidden md:table-cell md:w-[18%]">Modified</th>
                      <th className="px-3 sm:px-6 py-3.5 font-semibold text-right w-14 sm:w-24 md:w-[10%]">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Array.from({ length: 5 }).map((_, idx) => (
                      <tr key={idx} className="border-b border-[var(--color-border-val)] last:border-b-0">
                        <td className="px-3 sm:px-6 py-3.5">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-4 h-4 rounded glass-shimmer shrink-0" />
                            <div className="w-9 h-9 rounded-xl glass-shimmer shrink-0" />
                            <div className="space-y-1.5 min-w-0 flex-1">
                              <div className="h-3.5 w-36 sm:w-56 max-w-full rounded-md glass-shimmer" />
                              <div className="h-2.5 w-14 rounded glass-shimmer sm:hidden" />
                            </div>
                          </div>
                        </td>
                        <td className="px-4 sm:px-6 py-3.5 hidden sm:table-cell sm:w-24 md:w-[16%]">
                          <div className="h-3 w-12 rounded-md glass-shimmer" />
                        </td>
                        <td className="px-4 sm:px-6 py-3.5 hidden md:table-cell md:w-[18%]">
                          <div className="h-3 w-16 rounded-md glass-shimmer" />
                        </td>
                        <td className="px-3 sm:px-6 py-3.5 text-right w-14 sm:w-24 md:w-[10%]">
                          <div className="h-5 w-5 rounded-lg glass-shimmer ml-auto" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : filteredFiles.length === 0 ? (
            <div className="py-24 text-center text-[var(--color-muted-val)] flex flex-col items-center gap-3 px-4">
              <div className="w-16 h-16 rounded-3xl bg-white/5 border border-[var(--color-border-val)] flex items-center justify-center">
                <Folder className="w-8 h-8 opacity-40" />
              </div>
              <p className="text-sm font-medium text-[var(--foreground)]">
                {searchQuery ? 'No matching files found' : 'This folder is empty'}
              </p>
              <p className="text-xs text-[var(--color-muted-val)]">
                {searchQuery ? 'Try a different search keyword or category.' : 'Items added here will appear automatically.'}
              </p>
            </div>
          ) : viewMode === 'list' ? (
            <div className="overflow-x-auto">
              <table className="w-full table-fixed text-left">
                <thead>
                  <tr className="border-b border-[var(--color-border-val)] text-[var(--color-muted-val)] text-[11px] uppercase tracking-wider">
                    <th className="px-3 sm:px-6 py-3.5 font-semibold w-auto md:w-[54%] lg:w-[56%]">Name</th>
                    <th className="px-4 sm:px-6 py-3.5 font-semibold hidden sm:table-cell whitespace-nowrap sm:w-24 md:w-[16%]">Size</th>
                    <th className="px-4 sm:px-6 py-3.5 font-semibold hidden md:table-cell md:w-[18%]">Modified</th>
                    <th className="px-3 sm:px-6 py-3.5 font-semibold text-right w-14 sm:w-24 md:w-[10%]">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredFiles.map((file) => (
                    <tr key={file.id}
                      onPointerDown={(e) => handleItemPointerDown(file.id, e)}
                      onPointerMove={handleItemPointerMove}
                      onPointerUp={handleItemPointerUp}
                      onPointerCancel={handleItemPointerUp}
                      onContextMenu={(e) => { e.preventDefault(); toggleSelect(file.id); }}
                      className={`border-b border-[var(--color-border-val)] last:border-b-0 hover:bg-slate-100/70 dark:hover:bg-white/5 transition-colors group ${selected.has(file.id) ? 'bg-sky-500/10' : ''}`}>
                      <td className="px-3 sm:px-6 py-3 sm:py-3.5 min-w-0">
                        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                          <button onClick={(e) => { e.stopPropagation(); toggleSelect(file.id); }}
                            onPointerDown={(e) => e.stopPropagation()}
                            aria-label={`Select ${file.name}`}
                            className="mr-0.5 sm:mr-1 shrink-0">
                            {selected.has(file.id)
                              ? <Check className="w-4 h-4 text-sky-400" />
                              : <div className="w-4 h-4 border border-[var(--color-border-val)] rounded group-hover:border-sky-400/60 transition-colors" />
                            }
                          </button>
                          <div className="flex-1 min-w-0">
                            <button
                              type="button"
                              onClick={() => handleItemClick(file)}
                              className="no-long-press inline-flex items-center gap-3 text-[var(--foreground)] hover:text-sky-400 transition-colors text-left w-fit max-w-full min-w-0 cursor-pointer py-0.5 pr-2 rounded-xl"
                            >
                              <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-white/5 border border-[var(--color-border-val)] flex items-center justify-center shrink-0">
                                <FileIcon file={file} />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="text-sm font-medium truncate min-w-0" title={file.name}>{file.name}</span>
                                  {starredIds.has(file.id) && (
                                    <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400 shrink-0" />
                                  )}
                                </div>
                                <span className="sm:hidden text-[11px] text-[var(--color-muted-val)] tabular-nums mt-0.5 block">
                                  {fmt(file.size, isFolder(file))}
                                </span>
                              </div>
                            </button>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 sm:px-6 py-3 text-[var(--color-muted-val)] text-xs sm:text-sm font-medium hidden sm:table-cell whitespace-nowrap tabular-nums sm:w-24 md:w-[16%]">{fmt(file.size, isFolder(file))}</td>
                      <td className="px-4 sm:px-6 py-3 text-[var(--color-muted-val)] text-xs sm:text-sm hidden md:table-cell whitespace-nowrap tabular-nums md:w-[18%]">
                        {file.modifiedTime ? new Date(file.modifiedTime).toLocaleDateString() : '—'}
                      </td>
                      <td className="px-3 sm:px-6 py-3 text-right w-14 sm:w-24 md:w-[10%]">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const rect = e.currentTarget.getBoundingClientRect();
                            const openUp = window.innerHeight - rect.bottom < 160;
                            setOpenActionMenu((prev) =>
                              prev?.file.id === file.id
                                ? null
                                : {
                                    file,
                                    top: openUp ? rect.top - 6 : rect.bottom + 6,
                                    right: Math.max(12, window.innerWidth - rect.right),
                                    openUp,
                                  }
                            );
                          }}
                          onPointerDown={(e) => e.stopPropagation()}
                          aria-label={`Actions for ${file.name}`}
                          aria-expanded={openActionMenu?.file.id === file.id}
                          className={`p-2 rounded-xl transition-colors inline-flex items-center justify-center cursor-pointer ${
                            openActionMenu?.file.id === file.id
                              ? 'bg-sky-500/20 text-sky-500 dark:text-sky-400'
                              : 'hover:bg-slate-200/80 dark:hover:bg-white/10 text-[var(--color-muted-val)] hover:text-[var(--foreground)]'
                          }`}
                        >
                          <MoreVertical className="w-4 h-4 sm:w-5 sm:h-5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-4 sm:p-6 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5 sm:gap-4">
              {filteredFiles.map((file) => (
                <div key={file.id}
                  draggable
                  onDragStart={(e: any) => {
                    e.dataTransfer.setData('fileId', file.id);
                    e.dataTransfer.setData('fileName', file.name);
                  }}
                  onDragOver={(e) => {
                    if (file.mimeType === 'application/vnd.google-apps.folder') {
                      e.preventDefault();
                      e.currentTarget.classList.add('bg-sky-500/15', 'border-sky-500');
                    }
                  }}
                  onDragLeave={(e) => {
                    e.currentTarget.classList.remove('bg-sky-500/15', 'border-sky-500');
                  }}
                  onDrop={async (e) => {
                    if (file.mimeType === 'application/vnd.google-apps.folder') {
                      e.preventDefault();
                      e.currentTarget.classList.remove('bg-sky-500/15', 'border-sky-500');
                      const draggedId = e.dataTransfer.getData('fileId');
                      if (draggedId && draggedId !== file.id) {
                        handleMove(file.id, [draggedId]);
                      }
                    }
                  }}
                  onClick={() => handleItemClick(file)}
                  onPointerDown={(e) => handleItemPointerDown(file.id, e)}
                  onPointerMove={handleItemPointerMove}
                  onPointerUp={handleItemPointerUp}
                  onPointerCancel={handleItemPointerUp}
                  onContextMenu={(e) => { e.preventDefault(); toggleSelect(file.id); }}
                  className={`no-long-press relative p-4 rounded-3xl border transition-all duration-150 cursor-pointer group flex flex-col items-center gap-3 liquid-spotlight hover:-translate-y-0.5
                  ${selected.has(file.id)
                      ? 'bg-sky-500/10 border-sky-500/40 shadow-sm'
                      : 'bg-slate-100/70 dark:bg-white/[0.03] border-[var(--color-border-val)] hover:bg-slate-200/60 dark:hover:bg-white/[0.07]'}`}>

                  {/* Selection Checkbox */}
                  <div className={`absolute top-2.5 left-2.5 z-10 transition-all duration-150 
                  ${selected.has(file.id) ? 'opacity-100 scale-100' : 'opacity-0 scale-75 group-hover:opacity-100 group-hover:scale-100'}`}
                    onPointerDown={e => e.stopPropagation()}
                    onClick={e => { e.stopPropagation(); toggleSelect(file.id); }}>
                    <div className={`p-1 rounded-lg border transition-all
                    ${selected.has(file.id) ? 'bg-sky-600 border-sky-500' : 'bg-black/30 border-white/15 hover:border-white/30'}`}>
                      {selected.has(file.id)
                        ? <Check className="w-2.5 h-2.5 !text-white stroke-[4px]" />
                        : <div className="w-2.5 h-2.5" />
                      }
                    </div>
                  </div>

                  <div className="w-14 h-14 flex items-center justify-center rounded-2xl bg-white/5 border border-[var(--color-border-val)] group-hover:scale-105 transition-transform">
                    <FileIcon file={file} />
                  </div>
                  <div className="text-center w-full space-y-1">
                    <p className="text-[var(--foreground)] text-xs font-semibold line-clamp-2 break-words inline-flex items-center justify-center gap-1" title={file.name}>
                      <span>{file.name}</span>
                      {starredIds.has(file.id) && <Star className="w-3 h-3 text-amber-400 fill-amber-400 shrink-0" />}
                    </p>
                    <p className="text-[var(--color-muted-val)] text-[10px] font-medium tabular-nums">{fmt(file.size, isFolder(file))}</p>
                  </div>

                </div>
              ))}
            </div>
          )}
        </div>

        {/* Floating 3-Dot Action Menu (Desktop + Mobile) */}
        <ResponsiveActionMenu
          open={!!openActionMenu}
          onClose={() => setOpenActionMenu(null)}
          title={openActionMenu?.file.name || ''}
          subtitle={openActionMenu ? (isFolder(openActionMenu.file) ? 'Folder' : fmt(openActionMenu.file.size, false)) : undefined}
          icon={openActionMenu ? <FileIcon file={openActionMenu.file} /> : undefined}
          anchor={openActionMenu}
        >
          {openActionMenu && (
            <>
              <button
                type="button"
                onClick={() => {
                  const target = openActionMenu.file;
                  setOpenActionMenu(null);
                  handleItemClick(target);
                }}
                className="flex items-center gap-3.5 w-full px-4 py-3 text-sm font-semibold text-[var(--foreground)] hover:bg-slate-100 dark:hover:bg-white/10 rounded-xl transition-colors"
              >
                {isFolder(openActionMenu.file) ? (
                  <Folder className="w-[18px] h-[18px] text-amber-400 shrink-0" />
                ) : (
                  <Eye className="w-[18px] h-[18px] text-purple-400 shrink-0" />
                )}
                <span>{isFolder(openActionMenu.file) ? 'Open Folder' : 'View File'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const target = openActionMenu.file;
                  setOpenActionMenu(null);
                  handleDownload(target);
                }}
                className="flex items-center gap-3.5 w-full px-4 py-3 text-sm font-semibold text-[var(--foreground)] hover:bg-slate-100 dark:hover:bg-white/10 rounded-xl transition-colors"
              >
                <Download className="w-[18px] h-[18px] text-sky-400 shrink-0" />
                <span>Download</span>
              </button>

              {canShareMobile && !isFolder(openActionMenu.file) && (
                <button
                  type="button"
                  onClick={() => {
                    const target = openActionMenu.file;
                    setOpenActionMenu(null);
                    handleShareFile(target);
                  }}
                  className="flex items-center gap-3.5 w-full px-4 py-3 text-sm font-semibold text-[var(--foreground)] hover:bg-slate-100 dark:hover:bg-white/10 rounded-xl transition-colors"
                >
                  <Share2 className="w-[18px] h-[18px] text-emerald-400 shrink-0" />
                  <span>Share</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  const target = openActionMenu.file;
                  setOpenActionMenu(null);
                  toggleStar(target);
                }}
                className="flex items-center gap-3.5 w-full px-4 py-3 text-sm font-semibold text-[var(--foreground)] hover:bg-slate-100 dark:hover:bg-white/10 rounded-xl transition-colors"
              >
                <Star className={`w-[18px] h-[18px] text-amber-400 shrink-0 ${starredIds.has(openActionMenu.file.id) ? 'fill-amber-400' : ''}`} />
                <span>{starredIds.has(openActionMenu.file.id) ? 'Remove Favorite' : 'Add to Favorites'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const target = openActionMenu.file;
                  setOpenActionMenu(null);
                  setDetailsFile(target);
                }}
                className="flex items-center gap-3.5 w-full px-4 py-3 text-sm font-semibold text-[var(--foreground)] hover:bg-slate-100 dark:hover:bg-white/10 rounded-xl transition-colors"
              >
                <Info className="w-[18px] h-[18px] text-indigo-400 shrink-0" />
                <span>Details</span>
              </button>
            </>
          )}
        </ResponsiveActionMenu>

        {/* File Details Modal */}
        <AnimatePresence>
          {detailsFile && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[150] flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
              onClick={() => setDetailsFile(null)}
            >
              <motion.div
                initial={{ scale: 0.94, opacity: 0, y: 10 }}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                exit={{ scale: 0.94, opacity: 0, y: 10 }}
                transition={{ duration: 0.16, ease: 'easeOut' }}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-md rounded-3xl bg-white dark:bg-[#0f172a] border border-slate-200 dark:border-white/10 p-6 shadow-2xl space-y-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-2xl bg-slate-100 dark:bg-white/5 border border-[var(--color-border-val)] flex items-center justify-center shrink-0">
                      <FileIcon file={detailsFile} />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-slate-900 dark:text-white break-words">
                        {detailsFile.name}
                      </h3>
                      <p className="text-xs text-[var(--color-muted-val)] mt-0.5">
                        {isFolder(detailsFile) ? 'Folder' : (detailsFile.mimeType || 'File')}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDetailsFile(null)}
                    aria-label="Close details"
                    className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="rounded-2xl border border-[var(--color-border-val)] bg-slate-50/80 dark:bg-white/[0.03] divide-y divide-[var(--color-border-val)] text-xs sm:text-sm">
                  <div className="flex items-center justify-between px-4 py-3 gap-4">
                    <span className="text-[var(--color-muted-val)] font-medium">Size</span>
                    <span className="font-semibold text-[var(--foreground)] tabular-nums text-right">
                      {fmt(detailsFile.size, isFolder(detailsFile))}
                      {!isFolder(detailsFile) && detailsFile.size ? ` (${parseInt(detailsFile.size, 10).toLocaleString()} bytes)` : ''}
                    </span>
                  </div>
                  <div className="flex items-center justify-between px-4 py-3 gap-4">
                    <span className="text-[var(--color-muted-val)] font-medium">Modified</span>
                    <span className="font-semibold text-[var(--foreground)] tabular-nums text-right">
                      {detailsFile.modifiedTime ? new Date(detailsFile.modifiedTime).toLocaleString() : '—'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between px-4 py-3 gap-4">
                    <span className="text-[var(--color-muted-val)] font-medium">Storage</span>
                    <span className="font-semibold text-[var(--foreground)] text-right">
                      Secret
                    </span>
                  </div>
                  <div className="flex items-center justify-between px-4 py-3 gap-4">
                    <span className="text-[var(--color-muted-val)] font-medium">Favorite</span>
                    <span className="font-semibold text-[var(--foreground)] text-right">
                      {starredIds.has(detailsFile.id) ? '⭐ Starred' : 'No'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailsFile;
                      setDetailsFile(null);
                      handleItemClick(target);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold bg-slate-100 dark:bg-white/10 text-[var(--foreground)] hover:bg-slate-200 dark:hover:bg-white/15 transition-colors cursor-pointer"
                  >
                    {isFolder(detailsFile) ? <Folder className="w-4 h-4 text-amber-400" /> : <Eye className="w-4 h-4 text-purple-400" />}
                    <span>{isFolder(detailsFile) ? 'Open' : 'View'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailsFile;
                      setDetailsFile(null);
                      handleDownload(target);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold bg-sky-600 hover:bg-sky-500 !text-white transition-colors cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download</span>
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Preview Modal */}
        <AnimatePresence>
          {previewFile && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14, ease: 'easeOut' }}
              className="fixed inset-0 z-[100] flex items-center justify-center bg-black/95 backdrop-blur-md p-0 sm:p-4"
              onClick={() => setPreviewFile(null)}>
              <motion.div
                initial={{ scale: 0.96, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.96, opacity: 0 }}
                transition={{ duration: 0.14, ease: 'easeOut' }}
                onClick={(e) => e.stopPropagation()}
                className="w-full h-full sm:max-w-5xl sm:max-h-[90vh] flex flex-col glass-card border-none sm:rounded-[32px] overflow-hidden shadow-[0_0_100px_rgba(0,0,0,0.5)]">

                {/* Top Bar */}
                <div className="p-4 sm:p-6 flex items-center justify-between bg-white/5 border-b border-white/5">
                  <div className="flex items-center gap-4 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-purple-500/20 flex items-center justify-center shrink-0">
                      <FileIcon file={previewFile} />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-white font-bold truncate text-sm sm:text-base">{previewFile.name}</h3>
                      <p className="text-[10px] text-gray-500 uppercase tracking-widest">{previewFile.mimeType}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 sm:gap-2 shrink-0 ml-2">
                    {(previewFile.mimeType === 'application/pdf' || isConvertible(previewFile)) && (
                      <button onClick={async () => {
                        let dlToken = '';
                        try {
                          const res = await api.post('/files/download-token', { fileId: previewFile.id });
                          dlToken = res.data.downloadToken;
                        } catch (e) {
                          addToast('Failed to open file', 'error');
                          return;
                        }
                        const url = `${getApiBase()}/files/${previewFile.id}/download?downloadToken=${dlToken}&inline=true${isConvertible(previewFile) ? '&format=pdf' : ''}&v=${Date.now()}`;
                        const isNative = !!(window as any).Capacitor?.isNativePlatform?.();
                        if (isNative) {
                          window.open(url, '_system');
                        } else {
                          const a = document.createElement('a');
                          a.href = url;
                          a.target = '_blank';
                          a.rel = 'noopener noreferrer';
                          document.body.appendChild(a);
                          a.click();
                          document.body.removeChild(a);
                        }
                      }}
                        className="p-2 sm:p-3 bg-white/5 hover:bg-white/10 text-white rounded-xl transition-all active:scale-90" title="Open in New Tab">
                        <ExternalLink className="w-4 h-4 sm:w-5 sm:h-5" />
                      </button>
                    )}
                    <button onClick={() => handleDownload(previewFile)}
                      className="p-2 sm:p-3 bg-white/5 hover:bg-white/10 text-white rounded-xl transition-all active:scale-90" title="Download">
                      <Download className="w-4 h-4 sm:w-5 sm:h-5" />
                    </button>
                    <button onClick={() => { setPreviewFile(null); setPreviewToken(''); }}
                      className="p-2 sm:p-3 bg-white/5 hover:bg-red-500/20 text-gray-400 hover:text-red-400 rounded-xl transition-all active:scale-90">
                      <X className="w-5 h-5 sm:w-6 sm:h-6" />
                    </button>
                  </div>
                </div>

                {/* Media Content */}
                <div className="flex-1 relative flex items-center justify-center bg-black/20 overflow-hidden group">
                  <div className="absolute inset-0 flex items-center justify-center opacity-20 pointer-events-none">
                    <div className="w-64 h-64 bg-purple-500/30 rounded-full blur-[100px]" />
                  </div>

                  {previewLoading && (isImage(previewFile) || isVideo(previewFile) || previewFile.mimeType === 'application/pdf' || isConvertible(previewFile)) && (
                    <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-[#0c0a18]/90 backdrop-blur-sm">
                      <Loader2 className="w-9 h-9 text-purple-400 animate-spin" />
                      <p className="text-sm font-medium !text-white">Loading preview...</p>
                      <p className="text-xs !text-slate-300 max-w-xs truncate px-4">{previewFile.name}</p>
                    </div>
                  )}

                  {!previewToken ? null : isImage(previewFile) ? (
                    <img
                      loading="lazy"
                      decoding="async"
                      src={`${getApiBase()}/files/${previewFile.id}/download?downloadToken=${previewToken}&inline=true&v=${previewVersion}`}
                      alt={previewFile.name}
                      onLoad={() => setPreviewLoading(false)}
                      onError={() => setPreviewLoading(false)}
                      className={`max-h-full max-w-full object-contain shadow-2xl relative z-10 transition-opacity duration-200 ${previewLoading ? 'opacity-0' : 'opacity-100'}`} />
                  ) : isVideo(previewFile) ? (
                    <video
                      controls
                      autoPlay
                      preload="metadata"
                      onLoadedData={() => setPreviewLoading(false)}
                      onError={() => setPreviewLoading(false)}
                      className="max-h-full w-full relative z-10 shadow-2xl"
                      src={`${getApiBase()}/files/${previewFile.id}/download?downloadToken=${previewToken}&inline=true&v=${previewVersion}`} />
                  ) : (previewFile.mimeType === 'application/pdf' || isConvertible(previewFile)) ? (
                    (() => {
                      const isB2OfficeDoc = previewFile.storageProvider === 'b2' && isConvertible(previewFile);
                      const directPdfUrl = `${getApiBase()}/files/${previewFile.id}/download?downloadToken=${previewToken}&inline=true${isConvertible(previewFile) && !isB2OfficeDoc ? '&format=pdf' : ''}&v=${previewVersion}`;
                      const isMobileOrNative = Capacitor.isNativePlatform() || (typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent));
                      const iframeSrc = (isMobileOrNative || isB2OfficeDoc)
                        ? `https://docs.google.com/gview?url=${encodeURIComponent(directPdfUrl)}&embedded=true`
                        : directPdfUrl;
                      return (
                        <iframe
                          src={iframeSrc}
                          onLoad={() => setPreviewLoading(false)}
                          onError={() => setPreviewLoading(false)}
                          className={`w-full h-full border-none relative z-10 transition-opacity duration-200 ${previewLoading ? 'opacity-0 bg-transparent' : 'opacity-100 bg-white'}`} />
                      );
                    })()
                  ) : (
                    <div className="flex flex-col items-center gap-6 text-gray-500 relative z-10">
                      <div className="w-24 h-24 bg-white/5 rounded-[32px] flex items-center justify-center border border-white/5 shadow-2xl">
                        <FileIcon file={previewFile} />
                      </div>
                      <div className="text-center">
                        <p className="text-white font-medium">No Live Preview</p>
                        <p className="text-xs text-gray-500 mt-1">Download to view this file type</p>
                        <button onClick={() => handleDownload(previewFile)}
                          className="mt-6 px-6 py-2.5 bg-purple-600 text-white rounded-xl font-bold text-xs uppercase tracking-widest hover:bg-purple-500 transition-all">
                          Download Now
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
        {/* Download Options Modal */}
        <AnimatePresence>
          {showDownloadModal && downloadingFile && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14, ease: 'easeOut' }}
              className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs p-0 sm:p-4"
              onClick={() => setShowDownloadModal(false)}>
              <motion.div
                initial={{ y: 40, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: 40, opacity: 0 }}
                transition={{ duration: 0.16, ease: 'easeOut' }}
                onClick={(e) => e.stopPropagation()}
                className="glass-card w-full sm:max-w-sm p-6 rounded-t-3xl sm:rounded-3xl shadow-2xl border border-white/10">
                <h3 className="text-xl font-bold text-white mb-2 flex items-center gap-2">
                  <Download className="w-5 h-5 text-purple-400" /> Download Options
                </h3>
                <p className="text-sm text-gray-400 mb-6">Choose format for <b>{downloadingFile.name}</b></p>

                <div className="grid gap-3">
                  <button onClick={() => handleDownload(downloadingFile, 'pdf')}
                    className="flex items-center justify-between p-4 bg-white/5 border border-white/10 rounded-2xl hover:bg-purple-500/10 hover:border-purple-500/30 transition-all group text-left">
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-red-500/20 rounded-lg text-red-400 group-hover:scale-110 transition-transform">
                        <FileText className="w-5 h-5" />
                      </div>
                      <div>
                        <p className="text-white font-medium text-sm">PDF Document</p>
                        <p className="text-[10px] text-gray-500">Best for sharing & printing</p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-gray-600 group-hover:text-purple-400 transition-colors" />
                  </button>

                  <button onClick={() => handleDownload(downloadingFile, downloadingFile.mimeType.startsWith('application/vnd.google-apps.') ? 'docx' : 'original')}
                    className="flex items-center justify-between p-4 bg-white/5 border border-white/10 rounded-2xl hover:bg-blue-500/10 hover:border-blue-500/30 transition-all group text-left">
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-blue-500/20 rounded-lg text-blue-400 group-hover:scale-110 transition-transform">
                        <File className="w-5 h-5" />
                      </div>
                      <div>
                        <p className="text-white font-medium text-sm">Word Document (.docx)</p>
                        <p className="text-[10px] text-gray-500">Best for editing</p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-gray-600 group-hover:text-blue-400 transition-colors" />
                  </button>
                </div>

                <button onClick={() => setShowDownloadModal(false)}
                  className="w-full mt-6 py-2 text-sm text-gray-500 hover:text-white transition-colors">
                  Cancel
                </button>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Floating Action Bar */}
        <AnimatePresence>
          {selected.size > 0 && (
            <motion.div initial={{ y: 100, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 100, opacity: 0 }}
              className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[90] glass-card px-6 py-4 rounded-full shadow-[0_20px_50px_rgba(0,0,0,0.5)] border border-white/20 flex items-center gap-6">
              <span className="text-white font-medium text-sm whitespace-nowrap">
                <span className="text-purple-400 font-bold">{selected.size}</span> selected
              </span>
              <div className="w-px h-6 bg-white/20" />
              <button onClick={handleBulkDownload} className="flex items-center gap-2 text-white hover:text-purple-400 transition-colors whitespace-nowrap">
                <Download className="w-5 h-5" />
                <span className="text-sm font-medium">Download All</span>
              </button>
              <button onClick={() => setSelected(new Set())} className="flex items-center gap-2 text-gray-400 hover:text-red-400 transition-colors ml-2" title="Clear selection">
                <X className="w-5 h-5" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Toasts - Centered at top of screen below header */}
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[300] flex flex-col gap-3 pointer-events-none w-[90vw] max-w-sm">
          <AnimatePresence>
            {toasts.map(t => (
              <motion.div key={t.id}
                initial={{ y: -40, opacity: 0, scale: 0.9 }}
                animate={{ y: 0, opacity: 1, scale: 1 }}
                exit={{ y: -40, opacity: 0, scale: 0.9 }}
                transition={{ type: "spring", stiffness: 350, damping: 25 }}
                className={`pointer-events-auto px-5 py-3.5 rounded-[20px] shadow-2xl backdrop-blur-xl border flex items-center gap-4 min-w-[280px] max-w-sm relative overflow-hidden group
                ${t.type === 'success' ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400 shadow-emerald-500/20' :
                    'bg-rose-500/15 border-rose-500/30 text-rose-400 shadow-rose-500/20'}`}>

                <div className={`flex-shrink-0 w-10 h-10 rounded-xl flex items-center justify-center border shadow-inner
                ${t.type === 'success' ? 'bg-emerald-500/20 border-emerald-500/30' : 'bg-rose-500/20 border-rose-500/30'}`}>
                  {t.type === 'success' ? <CheckCircle2 className="w-5 h-5" /> : <XCircle className="w-5 h-5" />}
                </div>

                <div className="flex-1 min-w-0">
                  <p className="text-[11px] font-bold tracking-wider leading-tight mb-0.5 uppercase opacity-60">
                    {t.type}
                  </p>
                  <p className="text-sm font-medium text-white/90 truncate">{t.msg}</p>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>

        {/* Download Progress Overlay */}
        <AnimatePresence>
          {downloadProgress !== null && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="fixed inset-0 z-[110] flex items-center justify-center p-6 bg-black/70 backdrop-blur-xs">
              <motion.div
                initial={{ scale: 0.92, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.92, opacity: 0 }}
                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                className="glass-card p-8 rounded-3xl w-[85vw] sm:max-w-xs text-center border border-white/20 shadow-2xl relative overflow-hidden">

                {/* Status Badge on Top Right */}
                <div className={`absolute top-4 right-4 flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-semibold tracking-wide border ${
                  downloadOutcome === 'error'
                    ? 'bg-rose-500/12 border-rose-500/25 text-rose-400'
                    : 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
                }`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${downloadOutcome === 'error' ? 'bg-rose-400' : 'bg-emerald-400'}`} />
                  <span>{downloadOutcome === 'success' ? 'Success' : downloadOutcome === 'error' ? 'Failed' : 'Active'}</span>
                </div>

                {/* Circular Progress */}
                <div className="relative w-24 h-24 mx-auto mb-6 mt-2">
                  {downloadOutcome === 'success' ? (
                    <div className="w-full h-full rounded-full bg-emerald-500/15 border-4 border-emerald-500/40 flex items-center justify-center">
                      <CheckCircle2 className="w-11 h-11 text-emerald-500" />
                    </div>
                  ) : downloadOutcome === 'error' ? (
                    <div className="w-full h-full rounded-full bg-rose-500/15 border-4 border-rose-500/40 flex items-center justify-center">
                      <XCircle className="w-11 h-11 text-rose-500" />
                    </div>
                  ) : downloadProgress === -1 ? (
                    <svg viewBox="0 0 96 96" className="w-full h-full animate-spin" style={{ animationDuration: '1.4s' }}>
                      <circle cx="48" cy="48" r="40" fill="none" stroke="rgba(148,163,184,0.18)" strokeWidth="8" />
                      <circle
                        cx="48" cy="48" r="40"
                        fill="none"
                        stroke="url(#dlGradUser)"
                        strokeWidth="8"
                        strokeLinecap="round"
                        strokeDasharray="90 161"
                      />
                      <defs>
                        <linearGradient id="dlGradUser" x1="0%" y1="0%" x2="100%" y2="0%">
                          <stop offset="0%" stopColor="#06b6d4" />
                          <stop offset="100%" stopColor="#3b82f6" />
                        </linearGradient>
                      </defs>
                    </svg>
                  ) : (
                    <svg viewBox="0 0 96 96" className="w-full h-full -rotate-90">
                      <circle cx="48" cy="48" r="40" fill="none" stroke="rgba(148,163,184,0.18)" strokeWidth="8" />
                      <motion.circle
                        cx="48" cy="48" r="40"
                        fill="none"
                        stroke="url(#dlGradUser)"
                        strokeWidth="8"
                        strokeLinecap="round"
                        strokeDasharray={251}
                        animate={{
                          strokeDashoffset: 251 - (251 * downloadProgress) / 100
                        }}
                        transition={{ duration: 0.25, ease: "easeOut" }}
                        style={{ originX: '50%', originY: '50%' }}
                      />
                      <defs>
                        <linearGradient id="dlGradUser" x1="0%" y1="0%" x2="100%" y2="0%">
                          <stop offset="0%" stopColor="#06b6d4" />
                          <stop offset="100%" stopColor="#3b82f6" />
                        </linearGradient>
                      </defs>
                    </svg>
                  )}
                  {downloadOutcome === 'active' && (
                    <div className="absolute inset-0 flex items-center justify-center">
                      <motion.span
                        key={downloadProgress === -1 ? 'indeterminate' : 'percent'}
                        initial={{ scale: 0.9, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        className="text-sm sm:text-base font-bold text-[var(--foreground)] tabular-nums px-1 text-center"
                      >
                        {downloadProgress === -1
                          ? <ArrowDown className="w-6 h-6 text-sky-500 animate-bounce" />
                          : `${downloadProgress}%`
                        }
                      </motion.span>
                    </div>
                  )}
                </div>

                <h3 className="text-lg font-bold text-[var(--foreground)] mb-1">
                  {downloadOutcome === 'success'
                    ? 'Download Complete!'
                    : downloadOutcome === 'error'
                      ? 'Download Failed'
                      : downloadProgress === -1
                        ? (downloadedBytes > 0 ? 'Downloading...' : 'Preparing...')
                        : downloadProgress === 100
                          ? '100% Complete!'
                          : `Downloading ${downloadProgress}%`}
                </h3>
                <p className="text-xs text-[var(--color-muted-val)] leading-relaxed">
                  {downloadOutcome === 'success'
                    ? 'Your file is ready and saved successfully'
                    : downloadOutcome === 'error'
                      ? 'Something went wrong. Please try again.'
                      : downloadProgress === -1
                        ? (downloadedBytes > 0
                            ? 'Transferring file data...'
                            : 'Preparing your download, please wait...')
                        : downloadProgress === 100
                          ? 'File downloaded successfully'
                          : 'Downloading your files...'}
                </p>

                {/* Progress bar */}
                <div className="mt-6 h-1.5 w-full bg-slate-200/80 dark:bg-white/10 rounded-full overflow-hidden">
                  {downloadProgress === -1 ? (
                    <motion.div
                      className="h-full w-1/3 bg-gradient-to-r from-cyan-500 to-blue-600 rounded-full"
                      animate={{ x: ['-100%', '300%'] }}
                      transition={{ duration: 1.25, repeat: Infinity, ease: 'easeInOut' }}
                    />
                  ) : (
                    <motion.div
                      className="h-full bg-gradient-to-r from-cyan-500 to-blue-600 rounded-full"
                      animate={{ width: `${downloadProgress}%` }}
                      transition={{ duration: 0.25, ease: "easeOut" }}
                    />
                  )}
                </div>

                {/* Reassurance Note */}
                <p className="mt-5 text-[11px] text-[var(--color-muted-val)] bg-slate-100/80 dark:bg-white/5 py-2 px-3 rounded-xl border border-[var(--color-border-val)] leading-snug">
                  ⚡ Large files may take a moment to download. Please keep app open.
                </p>

              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ZIP Name Modal */}
        <AnimatePresence>
          {zipNameModal && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14, ease: 'easeOut' }}
              className="fixed inset-0 z-[200] flex items-center justify-center bg-black/75 backdrop-blur-md px-4">
              <motion.div
                initial={{ scale: 0.94, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.94, opacity: 0 }}
                transition={{ duration: 0.14, ease: 'easeOut' }}
                className="w-[90vw] sm:max-w-sm glass-card rounded-3xl p-6 border border-white/10 shadow-2xl"
              >
                <div className="w-12 h-12 rounded-2xl bg-purple-500/20 flex items-center justify-center mb-4 mx-auto">
                  <Download className="w-6 h-6 text-purple-400" />
                </div>
                <h3 className="text-white font-bold text-lg text-center mb-1">Name your ZIP file</h3>
                <p className="text-gray-400 text-sm text-center mb-5">
                  {selected.size} item{selected.size !== 1 ? 's' : ''} selected
                </p>
                <div className="relative mb-5">
                  <input
                    ref={zipNameRef}
                    type="text"
                    value={zipName}
                    onChange={e => setZipName(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && confirmBulkDownload()}
                    placeholder="Enter ZIP file name..."
                    className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-2xl text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-purple-500/50 transition-all pr-16"
                  />
                  <span className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-500 text-sm">.zip</span>
                </div>
                <div className="flex gap-3">
                  <button
                    onClick={() => setZipNameModal(false)}
                    className="flex-1 px-4 py-3 bg-white/5 hover:bg-white/10 border border-white/10 text-gray-300 rounded-2xl font-medium transition-all active:scale-95"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={confirmBulkDownload}
                    className="flex-1 px-4 py-3 bg-purple-600 hover:bg-purple-500 text-white rounded-2xl font-bold transition-all active:scale-95"
                  >
                    Download
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
        {/* Download Status Overlay - Android only */}
        <AnimatePresence>
          {downloadStatus.show && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[200] flex items-center justify-center bg-black/80 backdrop-blur-xl p-6"
              onClick={() => downloadStatus.status !== 'loading' && setDownloadStatus(s => ({ ...s, show: false }))}
            >
              <motion.div
                initial={{ scale: 0.8, opacity: 0, y: 20 }}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                exit={{ scale: 0.8, opacity: 0, y: 20 }}
                transition={{ type: 'spring', damping: 20, stiffness: 300 }}
                className="glass-card w-[85vw] sm:max-w-xs rounded-[32px] p-8 flex flex-col items-center gap-5 shadow-[0_0_80px_rgba(0,0,0,0.6)] border border-white/10"
                onClick={e => e.stopPropagation()}
              >
                {/* Icon */}
                <div className="relative">
                  {downloadStatus.status === 'loading' && (
                    <motion.div
                      animate={{ rotate: 360 }}
                      transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
                      className="w-20 h-20 rounded-full border-4 border-purple-500/20 border-t-purple-500"
                    />
                  )}
                  {downloadStatus.status === 'success' && (
                    <motion.div
                      initial={{ scale: 0 }}
                      animate={{ scale: 1 }}
                      transition={{ type: 'spring', damping: 15, stiffness: 300 }}
                      className="w-20 h-20 rounded-full bg-gradient-to-br from-emerald-500/30 to-green-500/20 border-2 border-emerald-500/50 flex items-center justify-center shadow-[0_0_30px_rgba(16,185,129,0.3)]"
                    >
                      <motion.svg
                        initial={{ pathLength: 0 }}
                        animate={{ pathLength: 1 }}
                        transition={{ duration: 0.4, delay: 0.1 }}
                        className="w-10 h-10 text-emerald-400"
                        fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}
                      >
                        <motion.path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                      </motion.svg>
                    </motion.div>
                  )}
                  {downloadStatus.status === 'error' && (
                    <motion.div
                      initial={{ scale: 0 }}
                      animate={{ scale: 1 }}
                      transition={{ type: 'spring', damping: 15, stiffness: 300 }}
                      className="w-20 h-20 rounded-full bg-red-500/20 border-2 border-red-500/40 flex items-center justify-center shadow-[0_0_30px_rgba(239,68,68,0.2)]"
                    >
                      <X className="w-10 h-10 text-red-400" />
                    </motion.div>
                  )}
                </div>

                {/* Text */}
                <div className="text-center">
                  <p className="text-white font-bold text-lg mb-1">
                    {downloadStatus.status === 'loading' && 'Downloading...'}
                    {downloadStatus.status === 'success' && 'Download Complete!'}
                    {downloadStatus.status === 'error' && 'Download Failed'}
                  </p>
                  <p className="text-gray-400 text-sm truncate max-w-[200px]">
                    {downloadStatus.fileName}
                  </p>
                  {downloadStatus.status === 'loading' && (
                    <p className="text-purple-400 text-xs mt-2 animate-pulse">Please wait...</p>
                  )}
                  {downloadStatus.status === 'success' && (
                    <p className="text-emerald-400 text-xs mt-2">Saved to your Downloads folder</p>
                  )}
                  {downloadStatus.status === 'error' && (
                    <p className="text-red-400 text-xs mt-2">Please try again</p>
                  )}
                </div>

                {/* Close button - only when done */}
                {downloadStatus.status !== 'loading' && (
                  <motion.button
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    onClick={() => setDownloadStatus(s => ({ ...s, show: false }))}
                    className="px-8 py-2.5 bg-white/10 hover:bg-white/20 text-white rounded-full text-sm font-medium transition-all active:scale-95"
                  >
                    Close
                  </motion.button>
                )}
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Move Modal */}
        <MoveFilesModal
          show={showMoveModal}
          onClose={() => { setShowMoveModal(false); setMovingIds([]); }}
          onMove={handleMove}
          currentFolderId={currentFolder.id}
          filesToMove={files.filter(f => movingIds.includes(f.id))}
          actionLoading={actionLoading}
          initialPath={path}
        />

      </motion.div>
    </>
  );
}

function MoveFilesModal({ show, onClose, onMove, currentFolderId, filesToMove, actionLoading, initialPath }: any) {
  const [folders, setFolders] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [currentPath, setCurrentPath] = useState<any[]>([]);

  useEffect(() => {
    if (show) {
      let startPath = initialPath && initialPath.length > 0 ? initialPath : [{ id: ROOT_ID, name: 'Root' }];

      // If the first file to move is a folder that matches the last item in startPath,
      // it means we are moving the folder we are currently inside of!
      // Its actual parent is startPath.slice(0, -1)!
      if (filesToMove && filesToMove.length > 0) {
        const firstMoveId = filesToMove[0].id;
        if (startPath[startPath.length - 1]?.id === firstMoveId && startPath.length > 1) {
          startPath = startPath.slice(0, -1);
        }
      }

      setCurrentPath(startPath);
    }
  }, [show, initialPath, filesToMove]);

  const loadFolders = async (parentId: string) => {
    setLoading(true);
    try {
      const res = await api.get(`/files?parentId=${parentId}`);
      setFolders(res.data.filter((f: any) =>
        (f.mimeType === 'application/vnd.google-apps.folder' || f.type === 'application/vnd.google-apps.folder') &&
        !filesToMove.some((m: any) => m.id === f.id)
      ));
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  useEffect(() => { if (show && currentPath.length > 0) loadFolders(currentPath[currentPath.length - 1].id); }, [show, currentPath]);

  if (!show || currentPath.length === 0) return null;

  const targetFolderId = currentPath[currentPath.length - 1]?.id;
  const itemParentId = filesToMove && filesToMove[0]?.parentId ? filesToMove[0].parentId : currentFolderId;
  const isCurrentFolder = targetFolderId === itemParentId || targetFolderId === currentFolderId;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
        className="glass-card w-[95vw] sm:max-w-md p-6 rounded-2xl flex flex-col max-h-[80vh]">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-white font-semibold text-lg">Move to...</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-white"><X className="w-5 h-5" /></button>
        </div>

        <div className="flex items-center gap-1 mb-4 overflow-x-auto pb-2 no-scrollbar">
          {currentPath.map((p, i) => (
            <button key={i} onClick={() => setCurrentPath(currentPath.slice(0, i + 1))}
              className="text-xs text-gray-400 hover:text-white whitespace-nowrap">
              {i > 0 && ' / '} {p.name}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto space-y-1 mb-6 pr-2 custom-scrollbar">
          {loading ? (
            <div className="py-8 text-center text-gray-500">Loading...</div>
          ) : (
            <>
              {currentPath.length > 1 && (
                <button onClick={() => setCurrentPath(currentPath.slice(0, -1))}
                  className="flex items-center gap-3 w-full px-3 py-2 text-sm text-purple-400 hover:bg-purple-500/10 rounded-xl transition-colors text-left border border-dashed border-purple-500/20 mb-2">
                  <ChevronRight className="w-4 h-4 rotate-180" />
                  <span>Go back to parent</span>
                </button>
              )}
              {folders.length === 0 ? (
                <div className="py-8 text-center text-gray-500">No sub-folders here</div>
              ) : (
                folders.map(f => (
                  <button key={f.id} onClick={() => setCurrentPath([...currentPath, { id: f.id, name: f.name }])}
                    className="flex items-center gap-3 w-full px-3 py-2 text-sm text-gray-300 hover:bg-white/5 rounded-xl transition-colors text-left group">
                    <Folder className="w-4 h-4 text-yellow-400" />
                    <span className="flex-1 truncate">{f.name}</span>
                    <ChevronRight className="w-4 h-4 text-gray-600 group-hover:text-gray-400" />
                  </button>
                ))
              )}
            </>
          )}
        </div>

        <div className="flex gap-2 justify-end">
          <button onClick={onClose} disabled={actionLoading} className="px-4 py-2 rounded-xl bg-white/10 text-white hover:bg-white/20 transition-colors text-sm disabled:opacity-50">Cancel</button>
          <button onClick={() => onMove(currentPath[currentPath.length - 1].id)}
            disabled={actionLoading || isCurrentFolder}
            className="px-6 py-2 rounded-xl bg-purple-600 text-white hover:bg-purple-500 disabled:opacity-50 disabled:cursor-not-allowed transition-all text-sm flex items-center gap-2">
            {actionLoading && <Loader2 className="w-4 h-4 animate-spin" />}
            {actionLoading ? 'Moving...' : isCurrentFolder ? 'Current Location' : 'Move Here'}
          </button>
        </div>
      </motion.div>
    </div>
  );
}
