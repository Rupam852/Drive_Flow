'use client';

import { useEffect, useRef, useState, useMemo, Suspense } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Folder, File, Files, Upload, FolderPlus, FilePlus, Download, Pencil,
  Trash2, Move, X, ChevronRight, Home, Image, FileText, Film,
  MoreVertical, Check, Users, Clock, Square, CheckSquare, Search, ExternalLink,
  Music, Archive, FileSpreadsheet, Monitor, Package, Smartphone, Minus, Maximize2, Loader2, Plus, RefreshCw,
  CheckCircle, AlertCircle, AlertTriangle, Info, Eye, EyeOff, ArrowDown, HardDrive, Cloud, Share2, List, LayoutGrid, ChevronDown
} from 'lucide-react';
import { canShareFilesOnDevice, shareDownloadedBlob } from '@/lib/shareFile';
import { useRouter, useSearchParams } from 'next/navigation';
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
  isHidden?: boolean;
  storageProvider?: 'gdrive' | 'b2';
}

const ROOT_ID = 'ROOT';

interface UploadItem {
  id?: string;
  name: string;
  size: number;
  status: 'pending' | 'uploading' | 'done' | 'error';
  progress: number;
  error?: string;
  isFolder?: boolean;
  uploadedBytes?: number;
}

const isFolder = (f: DriveFile) => (f?.mimeType || '') === 'application/vnd.google-apps.folder';
const isImage = (f: DriveFile) => (f?.mimeType || '').startsWith('image/');
const isVideo = (f: DriveFile) => (f?.mimeType || '').startsWith('video/');
const isConvertible = (f: DriveFile) => {
  const mime = f?.mimeType || '';
  if (mime === 'application/vnd.google-apps.folder') return false;
  return mime.startsWith('application/vnd.google-apps.') ||
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
    mime === 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
};
const isDoc = (f: DriveFile) => isConvertible(f) || (f?.mimeType || '').includes('pdf') || (f?.mimeType || '').includes('text');

const FileIcon = ({ file }: { file: DriveFile }) => {
  const mime = (file?.mimeType || '').toLowerCase();

  if (isFolder(file)) return <Folder className="w-5 h-5 text-yellow-400 fill-yellow-400/10 shrink-0" />;

  // Images
  if (isImage(file)) return <Image className="w-5 h-5 text-emerald-400 shrink-0" />;

  // Videos
  if (isVideo(file)) return <Film className="w-5 h-5 text-purple-400 shrink-0" />;

  // Audio
  if (mime.startsWith('audio/')) return <Music className="w-5 h-5 text-pink-400 shrink-0" />;

  // PDFs
  if (mime === 'application/pdf') return <FileText className="w-5 h-5 text-red-500 shrink-0" />;

  // Documents / Word
  if (mime.includes('document') || mime.includes('msword')) return <FileText className="w-5 h-5 text-blue-500 shrink-0" />;

  // Spreadsheets / Excel
  if (mime.includes('spreadsheet') || mime.includes('excel') || mime.includes('sheet')) return <FileSpreadsheet className="w-5 h-5 text-green-500 shrink-0" />;

  // Presentations / PPT
  if (mime.includes('presentation') || mime.includes('powerpoint')) return <Monitor className="w-5 h-5 text-orange-500 shrink-0" />;

  // Archives / ZIP
  if (mime.includes('zip') || mime.includes('rar') || mime.includes('tar') || mime.includes('7z')) return <Archive className="w-5 h-5 text-amber-500 shrink-0" />;

  // APKs / Apps
  if (mime.includes('android.package-archive') || (file?.name || '').toLowerCase().endsWith('.apk')) return <Smartphone className="w-5 h-5 text-teal-400 shrink-0" />;

  // Scripts / Code
  if (mime.includes('javascript') || mime.includes('json') || mime.includes('html') || mime.includes('css')) return <Package className="w-5 h-5 text-indigo-400 shrink-0" />;

  return <File className="w-5 h-5 text-gray-400 shrink-0" />;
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

const getActionText = (action: string) => {
  switch (action) {
    case 'upload': return 'uploaded';
    case 'download': return 'downloaded';
    case 'delete': return 'deleted';
    case 'trash': return 'moved to trash';
    case 'delete_permanent': return 'permanently deleted';
    case 'restore':
    case 'bulk_restore':
    case 'restore_all': return 'restored';
    case 'create_folder': return 'created folder';
    case 'create_doc': return 'created document';
    case 'register': return 'registered';
    case 'login': return 'logged in';
    case 'rename': return 'renamed';
    case 'move': return 'moved';
    case 'hide_file': return 'hid';
    case 'unhide_file': return 'unhid';
    case 'delete_user': return 'deleted user';
    case 'update_user_status': return 'updated user status';
    case 'clear_logs': return 'cleared logs';
    case 'empty_trash': return 'emptied trash';
    default: return action.replace('_', ' ');
  }
};

const getActionStyles = (action: string) => {
  switch (action) {
    case 'upload':
      return {
        bg: 'bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.4)]',
        icon: <Upload className="w-3 h-3 text-white" />
      };
    case 'download':
      return {
        bg: 'bg-blue-500 shadow-[0_0_10px_rgba(59,130,246,0.4)]',
        icon: <Download className="w-3 h-3 text-white" />
      };
    case 'delete':
    case 'trash':
    case 'delete_permanent':
    case 'delete_user':
      return {
        bg: 'bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.4)]',
        icon: <Trash2 className="w-3 h-3 text-white" />
      };
    case 'restore':
    case 'bulk_restore':
    case 'restore_all':
      return {
        bg: 'bg-teal-500 shadow-[0_0_10px_rgba(20,184,166,0.4)]',
        icon: <RefreshCw className="w-3 h-3 text-white" />
      };
    case 'create_folder':
    case 'create_doc':
      return {
        bg: 'bg-pink-500 shadow-[0_0_10px_rgba(236,72,153,0.4)]',
        icon: <FolderPlus className="w-3 h-3 text-white" />
      };
    case 'login':
    case 'register':
      return {
        bg: 'bg-indigo-500 shadow-[0_0_10px_rgba(99,102,241,0.4)]',
        icon: <Users className="w-3 h-3 text-white" />
      };
    default:
      return {
        bg: 'bg-purple-500 shadow-[0_0_10px_rgba(168,85,247,0.4)]',
        icon: <Clock className="w-3 h-3 text-white" />
      };
  }
};

class AdminFolderLRUCache {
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
let adminFilesMemoryCache: {
  folders: AdminFolderLRUCache;
  statsByKey: Map<string, any>;
} | null = null;

function getAdminFilesCache() {
  if (!adminFilesMemoryCache) {
    adminFilesMemoryCache = {
      folders: new AdminFolderLRUCache(25),
      statsByKey: new Map(),
    };
  }
  return adminFilesMemoryCache;
}

const getStoredAdminStorageCfg = (): { prov: 'b2' | 'gdrive'; vis: 'b2' | 'gdrive' | 'both' } => {
  if (typeof window === 'undefined') return { prov: 'b2', vis: 'both' };
  try {
    const raw = localStorage.getItem('driveflow_admin_storage_cfg');
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        prov: parsed?.prov === 'gdrive' ? 'gdrive' : 'b2',
        vis: parsed?.vis === 'b2' || parsed?.vis === 'gdrive' || parsed?.vis === 'both' ? parsed.vis : 'both',
      };
    }
  } catch {}
  return { prov: 'b2', vis: 'both' };
};

function AdminFilesContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [files, setFiles] = useState<DriveFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [path, setPath] = useState<{ id: string; name: string }[]>([{ id: ROOT_ID, name: 'Root' }]);
  const [pathReady, setPathReady] = useState(false);

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem('driveflow_admin_files_path');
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
      sessionStorage.setItem('driveflow_admin_files_path', JSON.stringify(path));
    } catch {}
  }, [path, pathReady]);
  const [activeProvider, setActiveProvider] = useState<'b2' | 'gdrive'>(() => getStoredAdminStorageCfg().prov);
  const activeProviderRef = useRef<'b2' | 'gdrive'>(getStoredAdminStorageCfg().prov);
  const [userVisibility, setUserVisibility] = useState<'b2' | 'gdrive' | 'both'>(() => getStoredAdminStorageCfg().vis);
  const [savingStorageCfg, setSavingStorageCfg] = useState(false);
  const [usersViewMenuPos, setUsersViewMenuPos] = useState<{ top: number; right: number } | null>(null);
  const [detailsFile, setDetailsFile] = useState<DriveFile | null>(null);
  const breadcrumbRef = useRef<HTMLDivElement>(null);

  // Auto scroll breadcrumbs to active item on folder change
  useEffect(() => {
    if (breadcrumbRef.current) {
      breadcrumbRef.current.scrollLeft = breadcrumbRef.current.scrollWidth;
    }
  }, [path]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [actionFile, setActionFile] = useState<DriveFile | null>(null);
  const [openActionMenu, setOpenActionMenu] = useState<{ file: DriveFile; top: number; right: number; openUp: boolean } | null>(null);
  const [renaming, setRenaming] = useState<DriveFile | null>(null);
  const [newName, setNewName] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [showUploadMenu, setShowUploadMenu] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadQueue, setUploadQueue] = useState<UploadItem[]>([]);

  const updateQueue = (newQueue: UploadItem[]) => {
    uploadQueueRef.current = newQueue;
    setUploadQueue(newQueue);
  };
  const [showNewMenu, setShowNewMenu] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [showNewFolderModal, setShowNewFolderModal] = useState(false);
  const [previewFile, setPreviewFile] = useState<DriveFile | null>(null);
  const [previewToken, setPreviewToken] = useState<string>('');
  const [previewVersion, setPreviewVersion] = useState<number>(0);
  const [previewLoading, setPreviewLoading] = useState<boolean>(false);
  const [deletingIds, setDeletingIds] = useState<string[]>([]);
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [downloadOutcome, setDownloadOutcome] = useState<'active' | 'success' | 'error'>('active');
  const [downloadedBytes, setDownloadedBytes] = useState<number>(0);
  const downloadOpRef = useRef<number>(0);
  const downloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [canShareMobile, setCanShareMobile] = useState(false);

  useEffect(() => {
    setCanShareMobile(canShareFilesOnDevice());
  }, []);

  const { pullDistance, isRefreshing, isPulling } = usePullToRefresh(async () => {
    folderCacheRef.current.delete(currentFolder.id);
    if (!searchQuery) {
      await loadFiles(currentFolder.id, true, true);
    } else {
      const res = await api.get(`/files/search?q=${encodeURIComponent(searchQuery)}&provider=${activeProviderRef.current}`);
      setFiles(res.data);
    }
    await fetchStats();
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

  // Real-time Overall Upload Progress based on bytes
  useEffect(() => {
    if (uploadQueue.length === 0) {
      setUploadProgress(0);
      return;
    }
    const totalBytes = uploadQueue.reduce((acc, f) => acc + f.size, 0);
    if (totalBytes === 0) {
      // Fallback if sizes are 0 (e.g. empty files)
      const doneCount = uploadQueue.filter(q => q.status === 'done').length;
      setUploadProgress(Math.round((doneCount * 100) / uploadQueue.length));
      return;
    }

    const uploadedBytes = uploadQueue.reduce((acc, f) => {
      if (f.status === 'done') return acc + f.size;
      if (f.status === 'uploading') return acc + (f.size * (f.progress / 100));
      return acc;
    }, 0);

    setUploadProgress(Math.round((uploadedBytes * 100) / totalBytes));
  }, [uploadQueue]);
  const [confirmModal, setConfirmModal] = useState<{
    show: boolean,
    title: string,
    message: string,
    onConfirm: () => void,
    isDanger?: boolean
  }>({ show: false, title: '', message: '', onConfirm: () => { }, isDanger: false });
  const [movingIds, setMovingIds] = useState<string[]>([]);
  const [showMoveModal, setShowMoveModal] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('list');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState('all');
  const [showLogs, setShowLogs] = useState(false);
  const [logs, setLogs] = useState<any[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [showTrash, setShowTrash] = useState(false);
  const [trashFiles, setTrashFiles] = useState<any[]>([]);
  const [loadingTrash, setLoadingTrash] = useState(false);
  const [selectedTrash, setSelectedTrash] = useState<Set<string>>(new Set());
  const [showUsers, setShowUsers] = useState(false);
  const [downloadingFile, setDownloadingFile] = useState<any>(null);
  const [showDownloadModal, setShowDownloadModal] = useState(false);
  const [users, setUsers] = useState<any[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [stats, setStats] = useState<any>(null);
  const [toasts, setToasts] = useState<{ id: number; msg: string; type: 'success' | 'error' | 'info' | 'warning' }[]>([]);
  const [isUploadMinimized, setIsUploadMinimized] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [showDuplicates, setShowDuplicates] = useState(false);
  const [duplicates, setDuplicates] = useState<any[]>([]);
  const [loadingDuplicates, setLoadingDuplicates] = useState(false);
  const [showZipModal, setShowZipModal] = useState(false);
  const [zipFileName, setZipFileName] = useState('DriveFlow_Export');
  const isCancelledBatch = useRef(false);
  const downloadAbortController = useRef<AbortController | null>(null);
  const uploadQueueRef = useRef<UploadItem[]>([]);

  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);

  // Grouped Queue for UI
  const groupedQueue = useMemo(() => {
    const groups: Record<string, any[]> = {};
    const singleFiles: any[] = [];

    uploadQueue.forEach(item => {
      if (item.name.includes('/')) {
        const root = item.name.split('/')[0];
        if (!groups[root]) groups[root] = [];
        groups[root].push(item);
      } else {
        singleFiles.push({ ...item, isGroup: false });
      }
    });

    const result = Object.entries(groups).map(([name, items]) => {
      const done = items.filter(i => i.status === 'done').length;
      const total = items.length;
      const totalProgress = items.reduce((acc, i) => acc + (i.progress || 0), 0);
      const progress = Math.round(totalProgress / total);
      const status = items.every(i => i.status === 'done') ? 'done' :
        items.some(i => i.status === 'error') ? 'error' :
          items.some(i => i.status === 'uploading') ? 'uploading' : 'pending';

      return {
        name,
        isGroup: true,
        count: total,
        doneCount: done,
        progress,
        status,
        size: items.reduce((acc, i) => acc + i.size, 0)
      };
    });

    return [...result, ...singleFiles];
  }, [uploadQueue]);
  const uploadXhrRef = useRef<XMLHttpRequest | null>(null);
  const activeB2XhrsRef = useRef<Set<XMLHttpRequest>>(new Set());

  const currentFolder = path[path.length - 1]!;
  
  const folderCacheRef = useRef<AdminFolderLRUCache>(getAdminFilesCache().folders);
  const activeFolderIdRef = useRef<string>(currentFolder?.id || ROOT_ID);
  activeFolderIdRef.current = currentFolder?.id || ROOT_ID;

  const loadFiles = async (folderId: string, background = false, forceFresh = false) => {
    activeFolderIdRef.current = folderId;
    const cacheKey = `${activeProviderRef.current}:${folderId}`;
    if (forceFresh) {
      folderCacheRef.current.delete(cacheKey);
    }
    const cached = folderCacheRef.current.get(cacheKey);

    if (cached && !forceFresh) {
      // 0ms instant display from tab memory cache — zero reload, zero bounce, zero API spam
      setFiles(cached.files);
      setLoading(false);
      return;
    }

    if (!background) {
      setLoading(true);
    }
    setSelected(new Set());
    try {
      const res = await api.get(`/files?parentId=${folderId}&provider=${activeProviderRef.current}`);
      folderCacheRef.current.set(cacheKey, res.data);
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

  useEffect(() => {
    if (!pathReady) return;
    if (!searchQuery) {
      loadFiles(currentFolder.id);
    } else {
      const timer = setTimeout(async () => {
        setLoading(true);
        try {
          const res = await api.get(`/files/search?q=${encodeURIComponent(searchQuery)}&provider=${activeProviderRef.current}`);
          setFiles(res.data);
        } catch (e) { console.error(e); }
        finally { setLoading(false); }
      }, 400);
      return () => clearTimeout(timer);
    }
  }, [searchQuery, currentFolder.id, activeProvider, pathReady]);

  useEffect(() => {
    api.get('/files/storage-config')
      .then(res => {
        const prov: 'b2' | 'gdrive' = res.data?.adminDefaultStorage === 'gdrive' ? 'gdrive' : 'b2';
        const vis: 'b2' | 'gdrive' | 'both' = res.data?.userStorageVisibility || 'both';
        try {
          localStorage.setItem('driveflow_admin_storage_cfg', JSON.stringify({ prov, vis }));
        } catch {}
        if (activeProviderRef.current !== prov) {
          activeProviderRef.current = prov;
          setActiveProvider(prov);
        }
        setUserVisibility((prev) => (prev === vis ? prev : vis));
      })
      .catch(err => console.error('Failed to load storage config:', err));
  }, []);

  const handleSwitchProvider = async (prov: 'b2' | 'gdrive') => {
    if (prov === activeProvider) return;
    activeProviderRef.current = prov;
    setActiveProvider(prov);
    try {
      localStorage.setItem('driveflow_admin_storage_cfg', JSON.stringify({ prov, vis: userVisibility }));
    } catch {}
    setPath([{ id: ROOT_ID, name: 'Root' }]);
    setSearchQuery('');
    folderCacheRef.current.clear();
    api.put('/files/storage-config', { adminDefaultStorage: prov }).catch(console.error);
    loadFiles(ROOT_ID, false, true);
    fetchStats();
  };

  const handleChangeUserVisibility = async (vis: 'b2' | 'gdrive' | 'both') => {
    setUserVisibility(vis);
    try {
      localStorage.setItem('driveflow_admin_storage_cfg', JSON.stringify({ prov: activeProviderRef.current, vis }));
    } catch {}
    setSavingStorageCfg(true);
    try {
      await api.put('/files/storage-config', { userStorageVisibility: vis });
      addToast(`User view updated: ${vis === 'both' ? 'Hybrid (B2 + Drive)' : vis === 'b2' ? 'Backblaze B2 Only' : 'Google Drive Only'}`);
    } catch {
      addToast('Failed to update user storage visibility', 'error');
    } finally {
      setSavingStorageCfg(false);
    }
  };

  // Auto-reload files upon network reconnect
  useEffect(() => {
    const handleReconnect = () => {
      if (!searchQuery) {
        loadFiles(currentFolder.id);
      }
    };
    window.addEventListener('app:network-reconnected', handleReconnect);
    window.addEventListener('online', handleReconnect);
    return () => {
      window.removeEventListener('app:network-reconnected', handleReconnect);
      window.removeEventListener('online', handleReconnect);
    };
  }, [currentFolder.id, searchQuery]);

  // ── Sync Path with URL on Load ──────────────────────────────────
  useEffect(() => {
    const folderId = searchParams.get('folder');
    if (folderId && folderId !== ROOT_ID && path.length === 1) {
      // If we land on a subfolder directly, try to resolve its name or just show 'Folder'
      api.get(`/files/${folderId}/metadata`).then(res => {
        setPath([{ id: ROOT_ID, name: 'Root' }, { id: folderId, name: res.data.name }]);
      }).catch(() => {
        setPath([{ id: ROOT_ID, name: 'Root' }, { id: folderId, name: 'Folder' }]);
      });
    }
  }, []);

  // ── Popstate navigation handling ──────────────────────────────────
  useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      const state = event.state;
      const modalOpen = previewFile || renaming || showLogs || showTrash || showUsers || showMoveModal || showDownloadModal || showNewFolderModal || confirmModal.show;

      if (modalOpen) {
        setPreviewFile(null); setPreviewToken(''); setRenaming(null); setShowLogs(false); setShowTrash(false); setShowUsers(false); setShowMoveModal(false); setShowDownloadModal(false); setShowNewFolderModal(false); setConfirmModal(c => ({ ...c, show: false }));
        return;
      }

      if (state?.path) {
        setPath(state.path);
        loadFiles(state.path[state.path.length - 1].id);
      } else if (path.length > 1) {
        const newPath = path.slice(0, -1);
        setPath(newPath);
        loadFiles(newPath[newPath.length - 1].id);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [path, previewFile, renaming, showLogs, showTrash, showUsers, showMoveModal, showDownloadModal, showNewFolderModal, confirmModal.show]);

  const navigateToFolder = (folder: { id: string, name: string }) => {
    setSelected(new Set());
    setSearchQuery('');
    const newPath = [...path, folder];
    setPath(newPath);
    window.history.pushState({ path: newPath }, '', `?folder=${folder.id}`);
    loadFiles(folder.id);
  };

  const breadcrumbNav = (idx: number) => {
    if (idx === path.length - 1) return;
    setSelected(new Set());
    setSearchQuery('');
    const newPath = path.slice(0, idx + 1);
    setPath(newPath);
    const targetFolder = newPath[newPath.length - 1];
    window.history.pushState({ path: newPath }, '', `?folder=${targetFolder.id}`);
    loadFiles(targetFolder.id, false, false);
  };
  // ──────────────────────────────────────────────────────────────────

  const filteredFiles = useMemo(() => {
    const matchesCategory = (f: DriveFile) => {
      if (activeCategory === 'all') return true;
      if (activeCategory === 'folders') return isFolder(f);
      if (activeCategory === 'images') return isImage(f);
      if (activeCategory === 'docs') return isDoc(f);
      if (activeCategory === 'videos') return isVideo(f);
      return true;
    };

    return files.filter(matchesCategory).sort((a, b) => {
      // 1. Folders first
      const aIsFolder = isFolder(a);
      const bIsFolder = isFolder(b);
      if (aIsFolder && !bIsFolder) return -1;
      if (!aIsFolder && bIsFolder) return 1;

      // 2. Natural sorting for names (handles numbers like 1, 2, 10 correctly)
      return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
    });
  }, [files, activeCategory]);

  const [refreshingStats, setRefreshingStats] = useState(false);

  const addToast = (msg: string, type: 'success' | 'error' | 'info' | 'warning' = 'success') => {
    const id = Date.now();
    setToasts(prev => [...prev, { id, msg, type }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 4000);
  };

  const fetchStats = async (cleanup = false) => {
    try {
      if (cleanup) setRefreshingStats(true);
      const res = await api.get(`/files/admin-stats?parentId=${currentFolder.id}&provider=${activeProviderRef.current}${cleanup ? '&cleanup=true' : ''}`);
      setStats(res.data);
      if (cleanup) addToast('Statistics cleaned and re-synced', 'success');
    } catch (e) {
      console.error(e);
      if (cleanup) addToast('Refresh failed', 'error');
    } finally {
      setRefreshingStats(false);
    }
  };

  const cancelUpload = () => {
    isCancelledBatch.current = true;
    if (uploadXhrRef.current) {
      uploadXhrRef.current.abort();
    }
    activeB2XhrsRef.current.forEach((xhr) => {
      try { xhr.abort(); } catch { }
    });
    activeB2XhrsRef.current.clear();
    setUploading(false);
    addToast('Upload batch cancelled', 'error');
  };

  const cancelSingleUpload = (index: number) => {
    const next = [...uploadQueueRef.current];
    if (next[index] && next[index].status !== 'done') {
      next[index] = { ...next[index], status: 'error', error: 'Cancelled' };
      updateQueue(next);
    }
    // If it's the currently uploading file, abort it
    const current = uploadQueueRef.current.find(q => q.status === 'uploading');
    if (current && uploadQueueRef.current.indexOf(current) === index && uploadXhrRef.current) {
      uploadXhrRef.current.abort();
    }
  };

  const cancelActiveDownload = () => {
    if (downloadAbortController.current) {
      downloadAbortController.current.abort();
      downloadAbortController.current = null;
    }
    setDownloadProgress(null);
    addToast('Download cancelled', 'error');
  };

  useEffect(() => {
    fetchStats();
  }, [currentFolder.id]);

  const handleItemClick = async (file: DriveFile) => {
    if (didLongPressRef.current) {
      didLongPressRef.current = false;
      return;
    }
    if (selected.size > 0) {
      toggleSelect(file.id);
    } else if (isFolder(file)) {
      navigateToFolder({ id: file.id, name: file.name });
    } else {
      setPreviewToken('');
      setPreviewVersion(Date.now());
      setPreviewLoading(true);
      setPreviewFile(file);
      window.history.pushState({ modal: 'preview' }, '');
      try {
        const res = await api.post('/files/download-token', { fileId: file.id });
        setPreviewToken(res.data.downloadToken);
      } catch (e) {
        setPreviewFile(null);
        setPreviewLoading(false);
        addToast('Failed to load preview', 'error');
      }
    }
  };

  const fetchLogs = async () => {
    setShowLogs(true);
    setLoadingLogs(true);
    try {
      const res = await api.get('/files/admin-logs');
      setLogs(Array.isArray(res.data) ? res.data : []);
    } catch (e) { console.error(e); }
    finally { setLoadingLogs(false); }
  };

  const fetchTrash = async () => {
    setShowTrash(true);
    setLoadingTrash(true);
    try {
      const res = await api.get('/files/admin-trash');
      if (Array.isArray(res.data)) {
        setTrashFiles(res.data);
      } else {
        setTrashFiles([]);
        addToast(res.data?.message || 'Failed to fetch trash items', 'error');
      }
    } catch (e: any) {
      console.error(e);
      setTrashFiles([]);
      addToast(e?.response?.data?.message || 'Error loading trash bin', 'error');
    } finally {
      setLoadingTrash(false);
    }
  };

  const restoreFile = async (id: string) => {
    try {
      await api.put(`/files/${id}/restore`);
      addToast('File restored!');
      setTrashFiles(prev => prev.filter(f => f.id !== id));
      folderCacheRef.current.clear();
      await loadFiles(currentFolder.id, false, true);
      fetchStats();
    } catch (e) { addToast('Restore failed', 'error'); }
  };

  const handleEmptyTrash = async () => {
    setConfirmModal({
      show: true,
      title: 'Empty Trash?',
      message: 'This will permanently delete ALL items in the trash bin. This action cannot be undone.',
      isDanger: true,
      onConfirm: async () => {
        addToast('Emptying trash...');
        try {
          await api.delete('/files/trash/all');
          addToast('Trash bin emptied successfully');
          setTrashFiles([]);
          setSelectedTrash(new Set());
          fetchStats();
          folderCacheRef.current.clear();
          await loadFiles(currentFolder.id, false, true);
        } catch (e: any) {
          addToast(e.response?.data?.message || 'Error emptying trash', 'error');
        }
        setConfirmModal(prev => ({ ...prev, show: false }));
      }
    });
  };

  const handleDeletePermanently = async (ids: string[]) => {
    setConfirmModal({
      show: true,
      title: 'Permanently Delete?',
      message: `Are you sure you want to delete ${ids.length} item(s) permanently?`,
      isDanger: true,
      onConfirm: async () => {
        addToast('Deleting items...');
        try {
          await api.delete('/files/trash', { data: { fileIds: ids } });
          addToast('Items deleted permanently');
          setTrashFiles(prev => prev.filter(f => !ids.includes(f.id)));
          setSelectedTrash(new Set());
          fetchStats();
          folderCacheRef.current.clear();
          await loadFiles(currentFolder.id, false, true);
        } catch (e: any) {
          addToast(e.response?.data?.message || 'Error deleting items', 'error');
        }
        setConfirmModal(prev => ({ ...prev, show: false }));
      }
    });
  };

  const handleRestoreAll = async () => {
    setConfirmModal({
      show: true,
      title: 'Restore All Items?',
      message: 'This will restore all items from the trash to their original locations.',
      isDanger: false,
      onConfirm: async () => {
        addToast('Restoring all...');
        try {
          await api.put('/files/trash/restore-all');
          addToast('All items restored');
          setTrashFiles([]);
          setSelectedTrash(new Set());
          folderCacheRef.current.clear();
          await loadFiles(currentFolder.id, false, true);
          fetchStats();
        } catch (e: any) {
          addToast(e.response?.data?.message || 'Restore all failed', 'error');
        }
        setConfirmModal(prev => ({ ...prev, show: false }));
      }
    });
  };

  const handleRestoreBulk = async (ids: string[]) => {
    addToast(`Restoring ${ids.length} items...`);
    try {
      await api.put('/files/trash/restore-bulk', { fileIds: ids });
      addToast('Items restored successfully');
      setTrashFiles(prev => prev.filter(f => !ids.includes(f.id)));
      setSelectedTrash(new Set());
      folderCacheRef.current.clear();
      await loadFiles(currentFolder.id, false, true);
      fetchStats();
    } catch (e: any) {
      addToast(e.response?.data?.message || 'Bulk restore failed', 'error');
    }
  };

  const handleUpdateUserStatus = async (userId: string, status: string) => {
    try {
      await api.put('/files/admin-users/status', { userId, status });
      addToast(`User status updated to ${status}`);
      setUsers(prev => prev.map(u => u._id === userId ? { ...u, status } : u));
    } catch (e: any) {
      addToast(e.response?.data?.message || 'Error updating status', 'error');
    }
  };

  const handleDeleteUser = async (userId: string, name: string) => {
    setConfirmModal({
      show: true,
      title: 'Delete User?',
      message: `Are you sure you want to delete user "${name}"? This action cannot be undone and will remove all their access.`,
      isDanger: true,
      onConfirm: async () => {
        try {
          await api.delete(`/files/admin-users/${userId}`);
          addToast('User deleted successfully');
          setUsers(prev => prev.filter(u => u._id !== userId));
        } catch (e: any) {
          addToast(e.response?.data?.message || 'Error deleting user', 'error');
        }
        setConfirmModal(prev => ({ ...prev, show: false }));
      }
    });
  };

  const handleClearLogs = async () => {
    setConfirmModal({
      show: true,
      title: 'Clear Activity Logs?',
      message: 'This will permanently delete all system activity logs. This cannot be undone.',
      isDanger: true,
      onConfirm: async () => {
        try {
          await api.delete('/files/admin-logs');
          addToast('Activity logs cleared');
          setLogs([]);
        } catch (e: any) {
          addToast(e.response?.data?.message || 'Error clearing logs', 'error');
        }
        setConfirmModal(prev => ({ ...prev, show: false }));
      }
    });
  };

  const fetchUsers = async () => {
    setLoadingUsers(true);
    try {
      const res = await api.get('/files/admin-users');
      setUsers(res.data.filter((u: any) => u.name !== 'Default Admin'));
      setShowUsers(true);
    } catch (e) { console.error(e); }
    finally { setLoadingUsers(false); }
  };

  const fetchDuplicates = async () => {
    setLoadingDuplicates(true);
    try {
      const res = await api.get('/files/admin-duplicates');
      setDuplicates(res.data);
      setShowDuplicates(true);
    } catch (e) {
      console.error(e);
      addToast('Error fetching duplicates', 'error');
    } finally {
      setLoadingDuplicates(false);
    }
  };

  // 🛡️ Mis-Touch Prevention & Smart Long-Press Selection
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchStartPos = useRef<{ x: number; y: number } | null>(null);
  const didLongPressRef = useRef(false);

  const handleItemPointerDown = (id: string, e: React.PointerEvent) => {
    // Only handle primary touch or left-click
    if (e.button !== 0 && e.pointerType !== 'touch') return;
    touchStartPos.current = { x: e.clientX, y: e.clientY };
    didLongPressRef.current = false;
    longPressTimerRef.current = setTimeout(() => {
      longPressTimerRef.current = null;
      didLongPressRef.current = true;
      toggleSelect(id);
      if (navigator.vibrate) navigator.vibrate(60);
    }, 500);
  };

  const handleItemPointerMove = (e: React.PointerEvent) => {
    if (!longPressTimerRef.current || !touchStartPos.current) return;
    const dx = Math.abs(e.clientX - touchStartPos.current.x);
    const dy = Math.abs(e.clientY - touchStartPos.current.y);
    // Cancel long-press if finger moved > 10px (smooth scroll protection)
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
      setFiles(prev => prev.filter(f => !ids.includes(f.id)));
      setSelected(new Set());
      setShowMoveModal(false);
      addToast('Moved successfully');
      fetchStats();
      folderCacheRef.current.clear();
      await loadFiles(currentFolder.id, false, true);
    } catch (e) { addToast('Move failed', 'error'); }
    finally { setActionLoading(false); }
  };

  const performDirectUpload = async (file: File, parentId: string) => {
    const sessionRes = await api.post('/files/upload-session', {
      name: file.name,
      mimeType: file.type || 'application/octet-stream',
      parentId,
      size: file.size,
      provider: activeProviderRef.current,
    });
    const { uploadUrl, fileId: b2FileId, b2Key, storageProvider } = sessionRes.data;

    if (storageProvider === 'b2') {
      try {
        await new Promise<void>((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          uploadXhrRef.current = xhr;
          xhr.open('PUT', uploadUrl, true);
          xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
          xhr.upload.onprogress = (e) => {
            if (e.lengthComputable) setUploadProgress(Math.round((e.loaded * 100) / e.total));
          };
          xhr.onload = () => {
            uploadXhrRef.current = null;
            if (xhr.status >= 200 && xhr.status < 300) resolve();
            else reject(new Error(`B2 upload failed: ${xhr.status}`));
          };
          xhr.onerror = () => { uploadXhrRef.current = null; reject(new Error('B2 direct network error')); };
          xhr.onabort = () => { uploadXhrRef.current = null; reject(new Error('Upload cancelled')); };
          xhr.send(file);
        });
        await api.post('/files/upload-complete', {
          fileId: b2FileId,
          b2Key,
          provider: 'b2',
          name: file.name,
          mimeType: file.type || 'application/octet-stream',
          size: file.size,
          parentId,
        });
        return;
      } catch (b2Err) {
        console.warn('Direct B2 upload failed, falling back to backend upload:', b2Err);
        const fd = new FormData();
        fd.append('file', file);
        fd.append('parentId', parentId);
        fd.append('provider', 'b2');
        await api.post('/files/upload', fd, {
          headers: { 'Content-Type': 'multipart/form-data' },
          onUploadProgress: (pe) => {
            if (pe.total) setUploadProgress(Math.round((pe.loaded * 100) / pe.total));
          },
        });
        return;
      }
    }

    const uploadReq = new XMLHttpRequest();
    uploadXhrRef.current = uploadReq;
    uploadReq.open('PUT', uploadUrl, true);
    uploadReq.upload.onprogress = (e) => {
      if (e.lengthComputable) {
        setUploadProgress(Math.round((e.loaded * 100) / e.total));
      }
    };

    const driveResponse: any = await new Promise((resolve, reject) => {
      uploadReq.onload = () => {
        uploadXhrRef.current = null;
        if (uploadReq.status >= 200 && uploadReq.status < 300) {
          try {
            const res = JSON.parse(uploadReq.responseText);
            if (res.id) resolve(res);
            else reject(new Error('Google did not return a File ID'));
          } catch (e) {
            reject(new Error('Invalid response from Google'));
          }
        } else {
          reject(new Error(`Upload failed: ${uploadReq.status} ${uploadReq.statusText}`));
        }
      };
      uploadReq.onerror = () => {
        uploadXhrRef.current = null;
        reject(new Error('Network error'));
      };
      uploadReq.onabort = () => {
        uploadXhrRef.current = null;
        reject(new Error('Upload cancelled'));
      };
      uploadReq.send(file);
    });

    await api.post('/files/upload-complete', {
      fileId: driveResponse.id,
      name: file.name,
      mimeType: file.type || 'application/octet-stream',
      size: file.size,
      parentId
    });
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const targetInput = e.target as HTMLInputElement;
    const filesList = targetInput.files;
    if (!filesList || filesList.length === 0) return;
    const files = Array.from(filesList);

    // Group files by top-level folder or individual file name
    const groups: Record<string, {
      name: string;
      totalSize: number;
      fileIndices: number[];
      isFolder: boolean;
      uploadedBytes: number[];
    }> = {};

    files.forEach((f, idx) => {
      const rel = (f as any).webkitRelativePath || '';
      const topName = rel ? rel.split('/')[0] : f.name;
      const isF = !!rel;

      if (!groups[topName]) {
        groups[topName] = {
          name: topName,
          totalSize: 0,
          fileIndices: [],
          isFolder: isF,
          uploadedBytes: new Array(files.length).fill(0)
        };
      }
      groups[topName].totalSize += f.size;
      groups[topName].fileIndices.push(idx);
    });

    const displayQueue: UploadItem[] = Object.keys(groups).map(key => ({
      id: key,
      name: groups[key].name,
      size: groups[key].totalSize,
      status: 'pending' as const,
      progress: 0,
      isFolder: groups[key].isFolder,
      uploadedBytes: 0
    }));

    updateQueue(displayQueue);
    setShowUploadModal(true);
    setUploading(true);
    setShowUploadMenu(false);
    isCancelledBatch.current = false;

    const folderCache: Record<string, string> = {};
    const folderPromiseCache: Record<string, Promise<string> | undefined> = {};
    const getOrCreateFolder = (name: string, parentId: string): Promise<string> => {
      const cacheKey = `${parentId}::${name}`;
      if (folderCache[cacheKey]) return Promise.resolve(folderCache[cacheKey]);
      const existingPromise = folderPromiseCache[cacheKey];
      if (existingPromise) return existingPromise;
      const p = (async () => {
        try {
          const created = await api.post('/files/folder', { name, parentId, provider: activeProviderRef.current });
          folderCache[cacheKey] = created.data.id;
          return created.data.id;
        } catch (err: any) {
          try {
            const res = await api.get(`/files?parentId=${parentId}&provider=${activeProviderRef.current}`);
            const existing = (res.data as any[]).find(f => f.mimeType === 'application/vnd.google-apps.folder' && f.name === name);
            if (existing) {
              folderCache[cacheKey] = existing.id;
              return existing.id;
            }
          } catch { }
          throw new Error(`Folder Error: ${err.response?.data?.message || err.message}`);
        }
      })();
      folderPromiseCache[cacheKey] = p;
      return p;
    };

    const fileProgressMap = new Array(files.length).fill(0);
    const groupKeys = Object.keys(groups);

    if (activeProviderRef.current === 'b2') {
      // Pre-create unique folder hierarchy once before parallel file uploads
      const uniqueFolderPaths = new Set<string>();
      for (const f of files) {
        const rel = (f as any).webkitRelativePath || '';
        const parts = rel ? rel.split('/').slice(0, -1) : [];
        if (parts.length > 0) uniqueFolderPaths.add(parts.join('/'));
      }
      const pathParentMap: Record<string, string> = { '': currentFolder.id };
      const sortedPaths = Array.from(uniqueFolderPaths).sort((a, b) => a.split('/').length - b.split('/').length);
      for (const folderPath of sortedPaths) {
        if (isCancelledBatch.current) break;
        const parts = folderPath.split('/');
        let pid = currentFolder.id;
        for (const part of parts) {
          if (isCancelledBatch.current) break;
          pid = await getOrCreateFolder(part, pid);
        }
        pathParentMap[folderPath] = pid;
      }

      const uploadSingleB2File = async (i: number) => {
        if (isCancelledBatch.current) return;
        const file = files[i];
        const rel = (file as any).webkitRelativePath || '';
        const topName = rel ? rel.split('/')[0] : file.name;
        const groupIdx = groupKeys.indexOf(topName);
        if (uploadQueueRef.current[groupIdx]?.status === 'error') {
          fileProgressMap[i] = file.size;
          return;
        }
        updateQueue(uploadQueueRef.current.map((q, idx) => idx === groupIdx ? { ...q, status: 'uploading' } : q));
        const folderPath = rel ? rel.split('/').slice(0, -1).join('/') : '';
        const parentId = pathParentMap[folderPath] || currentFolder.id;

        try {
          const sessionRes = await api.post('/files/upload-session', {
            name: file.name,
            mimeType: file.type || 'application/octet-stream',
            parentId,
            size: file.size,
            provider: 'b2',
          });
          const { uploadUrl, fileId: b2FileId, b2Key } = sessionRes.data;

          try {
            await new Promise<void>((resolve, reject) => {
              const xhr = new XMLHttpRequest();
              activeB2XhrsRef.current.add(xhr);
              xhr.open('PUT', uploadUrl, true);
              xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
              xhr.upload.onprogress = (ev) => {
                if (ev.lengthComputable) {
                  fileProgressMap[i] = ev.loaded;
                  const group = groups[topName];
                  const groupUploaded = group.fileIndices.reduce((acc, idx) => acc + (fileProgressMap[idx] || 0), 0);
                  const pct = Math.round((groupUploaded * 100) / Math.max(1, group.totalSize));
                  updateQueue(uploadQueueRef.current.map((q, idx) => idx === groupIdx ? { ...q, progress: pct, status: 'uploading' } : q));
                }
              };
              xhr.onload = () => {
                activeB2XhrsRef.current.delete(xhr);
                if (xhr.status >= 200 && xhr.status < 300) resolve();
                else reject(new Error(`B2 HTTP ${xhr.status}`));
              };
              xhr.onerror = () => { activeB2XhrsRef.current.delete(xhr); reject(new Error('B2 Direct Blocked')); };
              xhr.onabort = () => { activeB2XhrsRef.current.delete(xhr); reject(new Error('Cancelled')); };
              xhr.send(file);
            });
            await api.post('/files/upload-complete', {
              fileId: b2FileId,
              b2Key,
              provider: 'b2',
              name: file.name,
              mimeType: file.type || 'application/octet-stream',
              size: file.size,
              parentId,
            });
          } catch (b2DirectErr: any) {
            if (b2DirectErr?.message === 'Cancelled' || isCancelledBatch.current) throw b2DirectErr;
            console.warn('B2 direct upload failed, falling back to backend upload:', b2DirectErr);
            const fd = new FormData();
            fd.append('file', file);
            fd.append('parentId', parentId);
            fd.append('provider', 'b2');
            await api.post('/files/upload', fd, {
              headers: { 'Content-Type': 'multipart/form-data' },
              onUploadProgress: (pe) => {
                if (pe.total) {
                  fileProgressMap[i] = pe.loaded;
                  const group = groups[topName];
                  const groupUploaded = group.fileIndices.reduce((acc, idx) => acc + (fileProgressMap[idx] || 0), 0);
                  const pct = Math.round((groupUploaded * 100) / Math.max(1, group.totalSize));
                  updateQueue(uploadQueueRef.current.map((q, idx) => idx === groupIdx ? { ...q, progress: pct, status: 'uploading' } : q));
                }
              },
            });
          }

          fileProgressMap[i] = file.size;
          const group = groups[topName];
          const groupUploaded = group.fileIndices.reduce((acc, idx) => acc + (fileProgressMap[idx] || 0), 0);
          const isDone = group.fileIndices.every(idx => fileProgressMap[idx] >= files[idx].size);
          updateQueue(uploadQueueRef.current.map((q, idx) => idx === groupIdx ? {
            ...q,
            progress: Math.round((groupUploaded * 100) / Math.max(1, group.totalSize)),
            status: isDone ? 'done' : 'uploading'
          } : q));
        } catch (err: any) {
          if (err?.message === 'Cancelled' || isCancelledBatch.current) {
            updateQueue(uploadQueueRef.current.map((q, idx) => idx === groupIdx ? { ...q, status: 'error', error: 'Cancelled' } : q));
          } else {
            updateQueue(uploadQueueRef.current.map((q, idx) => idx === groupIdx ? { ...q, status: 'error', error: err.message } : q));
          }
        }
      };

      // Run 5 concurrent B2 upload workers
      let nextIdx = 0;
      const CONCURRENCY = Math.min(5, files.length);
      await Promise.all(
        Array.from({ length: CONCURRENCY }, async () => {
          while (nextIdx < files.length && !isCancelledBatch.current) {
            const idx = nextIdx++;
            await uploadSingleB2File(idx);
          }
        })
      );
    } else {
    for (let i = 0; i < files.length; i++) {
      if (isCancelledBatch.current) break;

      const file = files[i];
      const rel = (file as any).webkitRelativePath || '';
      const topName = rel ? rel.split('/')[0] : file.name;
      const groupIdx = Object.keys(groups).indexOf(topName);

      // Check if this group was cancelled
      if (uploadQueueRef.current[groupIdx]?.status === 'error') {
        fileProgressMap[i] = file.size; // Mark as "processed"
        continue;
      }

      updateQueue(uploadQueueRef.current.map((q, idx) => idx === groupIdx ? { ...q, status: 'uploading' } : q));

      const pathParts = rel ? rel.split('/').slice(0, -1) : [];

      try {
        let parentId = currentFolder.id;
        for (const part of pathParts) {
          if (isCancelledBatch.current) throw new Error('Cancelled');
          parentId = await getOrCreateFolder(part, parentId);
        }

        const sessionRes = await api.post('/files/upload-session', {
          name: file.name,
          mimeType: file.type || 'application/octet-stream',
          parentId,
          size: file.size,
          provider: activeProviderRef.current,
        });
        const { uploadUrl, fileId: b2FileId, b2Key, storageProvider } = sessionRes.data;

        if (storageProvider === 'b2') {
          try {
            await new Promise<void>((resolve, reject) => {
              const xhr = new XMLHttpRequest();
              uploadXhrRef.current = xhr;
              xhr.open('PUT', uploadUrl, true);
              xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
              xhr.upload.onprogress = (e) => {
                if (e.lengthComputable) {
                  fileProgressMap[i] = e.loaded;
                  const group = groups[topName];
                  const groupUploaded = group.fileIndices.reduce((acc, idx) => acc + (fileProgressMap[idx] || 0), 0);
                  const pct = Math.round((groupUploaded * 100) / Math.max(1, group.totalSize));
                  updateQueue(uploadQueueRef.current.map((q, idx) => idx === groupIdx ? { ...q, progress: pct, status: 'uploading' } : q));
                }
              };
              xhr.onload = () => {
                uploadXhrRef.current = null;
                if (xhr.status >= 200 && xhr.status < 300) resolve();
                else reject(new Error(`B2 HTTP ${xhr.status}`));
              };
              xhr.onerror = () => { uploadXhrRef.current = null; reject(new Error('B2 Direct Blocked')); };
              xhr.onabort = () => { uploadXhrRef.current = null; reject(new Error('Cancelled')); };
              xhr.send(file);
            });
            await api.post('/files/upload-complete', {
              fileId: b2FileId,
              b2Key,
              provider: 'b2',
              name: file.name,
              mimeType: file.type || 'application/octet-stream',
              size: file.size,
              parentId,
            });
          } catch (b2DirectErr: any) {
            if (b2DirectErr?.message === 'Cancelled') throw b2DirectErr;
            console.warn('B2 direct upload failed, falling back to backend upload:', b2DirectErr);
            const fd = new FormData();
            fd.append('file', file);
            fd.append('parentId', parentId);
            fd.append('provider', 'b2');
            await api.post('/files/upload', fd, {
              headers: { 'Content-Type': 'multipart/form-data' },
              onUploadProgress: (pe) => {
                if (pe.total) {
                  fileProgressMap[i] = pe.loaded;
                  const group = groups[topName];
                  const groupUploaded = group.fileIndices.reduce((acc, idx) => acc + (fileProgressMap[idx] || 0), 0);
                  const pct = Math.round((groupUploaded * 100) / Math.max(1, group.totalSize));
                  updateQueue(uploadQueueRef.current.map((q, idx) => idx === groupIdx ? { ...q, progress: pct, status: 'uploading' } : q));
                }
              },
            });
          }

          fileProgressMap[i] = file.size;
          const group = groups[topName];
          const groupUploaded = group.fileIndices.reduce((acc, idx) => acc + (fileProgressMap[idx] || 0), 0);
          const isDone = group.fileIndices.every(idx => fileProgressMap[idx] >= files[idx].size);
          updateQueue(uploadQueueRef.current.map((q, idx) => idx === groupIdx ? {
            ...q,
            progress: Math.round((groupUploaded * 100) / Math.max(1, group.totalSize)),
            status: isDone ? 'done' : 'uploading'
          } : q));
          continue;
        }

        const fileId = await new Promise<string>(async (resolve, reject) => {
          const CHUNK_SIZE = 2 * 1024 * 1024; // 2MB to stay safely under Vercel's 4.5MB limit
          const totalSize = file.size;
          let start = 0;
          let lastId = '';

          const uploadChunk = async (): Promise<void> => {
            if (isCancelledBatch.current) throw new Error('Cancelled');

            const end = Math.min(start + CHUNK_SIZE, totalSize);
            const chunk = file.slice(start, end);

            // TRY DIRECT FIRST
            try {
              await new Promise<void>((resChunk, rejChunk) => {
                const xhr = new XMLHttpRequest();
                xhr.open('PUT', uploadUrl, true);
                xhr.withCredentials = false;
                xhr.timeout = 5000; // 5s timeout for direct, then switch to proxy
                xhr.setRequestHeader('Content-Range', `bytes ${start}-${end - 1}/${totalSize}`);
                xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');

                xhr.onload = () => {
                  if (xhr.status === 308 || xhr.status === 200 || xhr.status === 201) {
                    try {
                      const resp = JSON.parse(xhr.responseText);
                      if (resp.id) lastId = resp.id;
                    } catch { }
                    resChunk();
                  } else {
                    rejChunk(new Error(`HTTP ${xhr.status}`));
                  }
                };
                xhr.onerror = () => rejChunk(new Error('Direct Blocked'));
                xhr.ontimeout = () => rejChunk(new Error('Direct Timeout'));
                xhr.send(chunk);
              });
            } catch (directErr) {
              console.warn('Direct chunk upload failed, falling back to proxy...', directErr);

              // FALLBACK TO PROXY
              await api.put(`/files/upload-proxy?url=${encodeURIComponent(uploadUrl)}`, chunk, {
                headers: {
                  'Content-Range': `bytes ${start}-${end - 1}/${totalSize}`,
                  'Content-Type': file.type || 'application/octet-stream'
                }
              }).then(res => {
                try {
                  if (res.data?.id) lastId = res.data.id;
                } catch { }
              }).catch(proxyErr => {
                throw new Error('Both direct and proxy upload failed. Please check your firewall.');
              });
            }
          };

          try {
            while (start < totalSize) {
              let attempts = 0;
              const maxRetries = 3;
              let success = false;

              while (attempts < maxRetries && !success) {
                try {
                  await uploadChunk();
                  success = true;
                } catch (e) {
                  attempts++;
                  if (attempts >= maxRetries) throw e;
                  await new Promise(r => setTimeout(r, 1000 * attempts)); // Backoff
                }
              }

              start = Math.min(start + CHUNK_SIZE, totalSize);
              // Update Progress
              fileProgressMap[i] = start;
              const group = groups[topName];
              const groupUploaded = group.fileIndices.reduce((acc, idx) => acc + (fileProgressMap[idx] || 0), 0);
              const pct = Math.round((groupUploaded * 100) / group.totalSize);
              updateQueue(uploadQueueRef.current.map((q, idx) => idx === groupIdx ? { ...q, progress: pct, status: 'uploading' } : q));
            }
            resolve(lastId || 'UPLOADED_' + Date.now());
          } catch (err: any) {
            console.error('Chunked Upload Failed:', err);
            reject(new Error(err.message || 'Upload failed after retries.'));
          }
        });

        await api.post('/files/upload-complete', {
          fileId,
          name: file.name,
          mimeType: file.type || 'application/octet-stream',
          size: file.size,
          parentId
        });

        fileProgressMap[i] = file.size;
        const group = groups[topName];
        const groupUploaded = group.fileIndices.reduce((acc, idx) => acc + (fileProgressMap[idx] || 0), 0);
        const isDone = group.fileIndices.every(idx => fileProgressMap[idx] >= files[idx].size);

        updateQueue(uploadQueueRef.current.map((q, idx) => idx === groupIdx ? {
          ...q,
          progress: Math.round((groupUploaded * 100) / group.totalSize),
          status: isDone ? 'done' : 'uploading'
        } : q));

      } catch (err: any) {
        if (err.message === 'Cancelled' || isCancelledBatch.current) {
          updateQueue(uploadQueueRef.current.map((q, idx) => idx === groupIdx ? { ...q, status: 'error', error: 'Cancelled' } : q));
          break; // Stop other files in batch if it's a batch cancel
        } else {
          updateQueue(uploadQueueRef.current.map((q, idx) => idx === groupIdx ? { ...q, status: 'error', error: err.message } : q));
        }
      }
    }
    }

    folderCacheRef.current.clear();
    await loadFiles(currentFolder.id, false, true);
    fetchStats();
    setUploading(false);
    try { targetInput.value = ''; } catch (e) { }
    setTimeout(() => {
      setShowUploadModal(false);
      updateQueue([]);
    }, 2000);
  };

  const createNewFolder = async () => {
    if (!newFolderName || actionLoading) return;
    setActionLoading(true);
    try {
      await api.post('/files/folder', { name: newFolderName, parentId: currentFolder.id, provider: activeProviderRef.current });
      setNewFolderName('');
      setShowNewFolderModal(false);
      folderCacheRef.current.clear();
      await loadFiles(currentFolder.id, false, true);
      fetchStats();
      addToast('Folder created!');
    } catch (e) {
      addToast('Error creating folder', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const handleCreateDoc = async () => {
    if (actionLoading) return;
    setActionLoading(true);

    // Open a blank window immediately to bypass popup blockers
    const newWindow = window.open('about:blank', '_blank');

    try {
      const res = await api.post('/files/doc', { name: 'Untitled Document', parentId: currentFolder.id });
      if (newWindow && res.data.webViewLink) {
        newWindow.location.href = res.data.webViewLink;
      } else if (newWindow) {
        newWindow.close();
        addToast('No edit link returned', 'error');
      }
      folderCacheRef.current.clear();
      await loadFiles(currentFolder.id, false, true);
      fetchStats();
    } catch (e) {
      console.error(e);
      if (newWindow) newWindow.close();
      addToast('Error creating document', 'error');
    }
    finally { setActionLoading(false); }
  };

  const handleRename = async () => {
    if (!renaming || !newName || actionLoading) return;
    setActionLoading(true);
    try {
      await api.put(`/files/${renaming.id}/rename`, { name: newName });
      setFiles(prev => prev.map(f => f.id === renaming.id ? { ...f, name: newName } : f));
      setRenaming(null);
      addToast('File renamed!');
      folderCacheRef.current.clear();
      await loadFiles(currentFolder.id, false, true);
      fetchStats();
    } catch (e) {
      addToast('Error renaming', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDelete = async (ids: string[]) => {
    setDeletingIds(prev => [...prev, ...ids]);
    try {
      await api.delete('/files', { data: { fileIds: ids } });
      setFiles(prev => prev.filter(f => !ids.includes(f.id)));
      setSelected(new Set());
      addToast('Items moved to trash');
      fetchStats();
      folderCacheRef.current.clear();
      await loadFiles(currentFolder.id, false, true);
    } catch (e) { addToast('Delete failed', 'error'); }
    finally { setDeletingIds(prev => prev.filter(id => !ids.includes(id))); }
  };

  const handleToggleHide = async (file: DriveFile) => {
    const newHidden = !file.isHidden;
    try {
      await api.put(`/files/${file.id}/hide`, { hide: newHidden });
      setFiles(prev => prev.map(f => f.id === file.id ? { ...f, isHidden: newHidden } : f));
      folderCacheRef.current.clear();
      addToast(newHidden ? `"${file.name}" hidden from users` : `"${file.name}" visible to users`);
    } catch (e) {
      addToast('Failed to update visibility', 'error');
    }
  };

  // Universal download trigger - works on both web and Android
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
        const a = document.createElement('a');
        a.href = url;
        a.target = '_system';
        a.rel = 'noopener noreferrer';
        document.body.appendChild(a);
        a.click();
        setTimeout(() => document.body.removeChild(a), 500);
      }
    } else {
      const a = document.createElement('a');
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      setTimeout(() => document.body.removeChild(a), 500);
    }
  };

  const handleBulkDownload = async (customName?: string) => {
    if (selected.size === 0) return;

    // If only one item is selected and no custom name yet, use the item's name directly
    if (selected.size === 1 && !customName) {
      const item = filteredFiles.find(f => selected.has(f.id));
      if (item) {
        handleBulkDownload(item.name);
        return;
      }
    }

    // If no name provided for multiple items, show our beautiful modal
    if (!customName) {
      setZipFileName(`DriveFlow_Export_${new Date().toLocaleDateString().replace(/\//g, '-')}`);
      setShowZipModal(true);
      return;
    }

    setShowZipModal(false);
    addToast('Preparing ZIP download...');
    setDownloadProgress(-1);

    const ids = Array.from(selected).join(',');
    const isNative = !!(window as any).Capacitor?.isNativePlatform?.();
    const zipFileName = (customName || 'DriveFlow_Export') + '.zip';
    const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api';

    try {
      const response = await api.get(`/files/bulk-download?fileIds=${ids}`, {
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
      setSelected(new Set());
    } catch (e: any) {
      addToast('Bulk download failed', 'error');
      await failDownloadModal();
      if (isNative) {
        let dlToken = '';
        try {
          const res = await api.post('/files/download-token', { fileIds: ids });
          dlToken = res.data.downloadToken;
        } catch (e) { return; }
        const name = encodeURIComponent(zipFileName);
        const url = `${apiBase}/files/bulk-download?fileIds=${ids}&downloadToken=${dlToken}&fileName=${name}`;
        window.open(url, '_system');
      }
    }
  };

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
    setDownloadProgress(-1);

    // Get a temporary download token
    let dlToken = '';
    try {
      const res = await api.post('/files/download-token', { fileId: file.id });
      dlToken = res.data.downloadToken;
    } catch (e) {
      await failDownloadModal();
      addToast('Download failed to start', 'error');
      return;
    }

    const apiBase = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api';

    if (format) {
      const ext = format === 'pdf' ? '.pdf' : '.docx';
      const convertedFileName = file.name.replace(/\.[^.]+$/, '') + ext;
      const url = `${apiBase}/files/${file.id}/download?downloadToken=${dlToken}&format=${format}`;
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

    const isNative = !!(window as any).Capacitor?.isNativePlatform?.();

    if (isFolder(file)) {
      addToast('Preparing folder ZIP...');
      setDownloadProgress(-1);
      const zipFileName = file.name + '.zip';
      const name = encodeURIComponent(zipFileName);
      const url = `${apiBase}/files/bulk-download?fileIds=${file.id}&downloadToken=${dlToken}&fileName=${name}`;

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

    // Single file
    addToast('Starting download...');
    setDownloadProgress(-1);
    const url = `${apiBase}/files/${file.id}/download?downloadToken=${dlToken}`;
    try {
      const response = await api.get(`/files/${file.id}/download`, {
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

  const toggleSelect = (id: string) => {
    setSelected(prev => {
      const n = new Set(prev);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  };

  // Android back gesture — priority 10 (modals first, then folder nav, then let layout handle)
  useAndroidBack(() => {
    if (selected.size > 0) { setSelected(new Set()); return true; }
    if (confirmModal.show) { setConfirmModal(prev => ({ ...prev, show: false })); return true; }
    if (previewFile) { setPreviewFile(null); setPreviewToken(''); return true; }
    if (renaming) { setRenaming(null); return true; }
    if (showDownloadModal) { setShowDownloadModal(false); return true; }
    if (showZipModal) { setShowZipModal(false); return true; }
    if (showNewFolderModal) { setShowNewFolderModal(false); return true; }
    if (showMoveModal) { setShowMoveModal(false); return true; }
    if (showLogs) { setShowLogs(false); return true; }
    if (showTrash) { setShowTrash(false); return true; }
    if (showUsers) { setShowUsers(false); return true; }
    if (showDuplicates) { setShowDuplicates(false); return true; }
    if (path.length > 1) {
      breadcrumbNav(path.length - 2);
      return true;
    }
    return false; // let layout handle (go to dashboard or exit)
  }, 10, [selected, confirmModal.show, previewFile, renaming, showDownloadModal, showZipModal,
    showNewFolderModal, showMoveModal, showLogs, showTrash, showUsers, showDuplicates, path]);

  return (
    <>
      {/* Google Material 3 Pull-to-Refresh Indicator */}
      <MaterialPullRefresh pullDistance={pullDistance} isRefreshing={isRefreshing} isPulling={isPulling} />

      <motion.div
        className="space-y-4"
        onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
        onDrop={async (e) => {
          e.preventDefault();
          e.stopPropagation();
          const file = e.dataTransfer.files?.[0];
          if (!file) return;

          setUploading(true);
          setUploadProgress(0);
          try {
            await performDirectUpload(file, currentFolder.id);
            await loadFiles(currentFolder.id);
            fetchStats();
          } catch (err) { console.error(err); }
          finally { setUploading(false); }
        }}
      >
        {/* Modern Bento Header: Title + Breadcrumbs + Primary Actions (+ New, Upload, Refresh, View Switcher) */}
        <section className="glass-card rounded-3xl p-4 sm:p-5 border border-[var(--glass-card-border)] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex-1 min-w-0 space-y-1.5">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--foreground)]">File Manager</h2>
              {stats && (
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-purple-500/10 border border-purple-500/20 text-purple-600 dark:text-purple-300 tabular-nums">
                  {stats.totalFiles} Files • {stats.totalFolders} Folders
                </span>
              )}
            </div>
            <div
              ref={breadcrumbRef}
              className="flex items-center gap-1 overflow-x-auto sm:overflow-visible sm:flex-wrap no-scrollbar max-w-[82vw] sm:max-w-full scroll-smooth py-0.5"
            >
              {path.map((p, i) => {
                const isLast = i === path.length - 1;
                return (
                  <span key={p.id || i} className="flex items-center gap-1 shrink-0">
                    {i > 0 && <ChevronRight className="w-3.5 h-3.5 text-[var(--color-muted-val)] opacity-60 shrink-0" />}
                    <button
                      onClick={() => breadcrumbNav(i)}
                      title={p.name || 'Root'}
                      className={`text-xs sm:text-sm transition-all rounded-xl px-2.5 py-1 flex items-center gap-1.5 max-w-[130px] sm:max-w-[260px] cursor-pointer
                      ${isLast
                          ? 'bg-purple-500/15 text-purple-600 dark:text-purple-300 font-semibold border border-purple-500/30'
                          : 'text-[var(--color-muted-val)] hover:text-[var(--foreground)] hover:bg-slate-200/70 dark:hover:bg-white/5'}`}
                    >
                      {i === 0 ? <Home className="w-3.5 h-3.5 shrink-0" /> : null}
                      <span className="truncate">{i === 0 ? (p.name || 'Root') : p.name}</span>
                    </button>
                  </span>
                );
              })}
            </div>
          </div>

          {/* Primary Actions + Refresh + View Switcher */}
          <div className="flex items-center gap-2 flex-wrap shrink-0 relative z-[25]">
            <button
              type="button"
              onClick={() => loadFiles(currentFolder.id, false, true)}
              disabled={loading}
              aria-label="Refresh files"
              title="Refresh current folder"
              className="p-2.5 rounded-2xl bg-slate-100/90 dark:bg-white/5 border border-[var(--color-border-val)] text-[var(--color-muted-val)] hover:text-[var(--foreground)] hover:bg-slate-200/80 dark:hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-purple-500' : ''}`} />
            </button>

            <div className="flex bg-slate-100/90 dark:bg-white/5 p-1 rounded-2xl border border-[var(--color-border-val)]" role="group" aria-label="View mode">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                aria-label="List view"
                aria-pressed={viewMode === 'list'}
                className={`p-2 rounded-xl transition-colors cursor-pointer ${viewMode === 'list' ? 'bg-purple-600 !text-white shadow-sm' : 'text-[var(--color-muted-val)] hover:text-[var(--foreground)]'}`}
              >
                <List className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-label="Grid view"
                aria-pressed={viewMode === 'grid'}
                className={`p-2 rounded-xl transition-colors cursor-pointer ${viewMode === 'grid' ? 'bg-purple-600 !text-white shadow-sm' : 'text-[var(--color-muted-val)] hover:text-[var(--foreground)]'}`}
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => { setShowNewMenu(!showNewMenu); setShowUploadMenu(false); }}
                className="flex items-center gap-1.5 px-3.5 py-2.5 bg-slate-100/90 dark:bg-white/5 border border-[var(--color-border-val)] text-[var(--foreground)] rounded-2xl hover:bg-slate-200/80 dark:hover:bg-white/10 transition-all text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-4 h-4 text-purple-500" />
                <span>New</span>
              </button>
              <AnimatePresence>
                {showNewMenu && (
                  <>
                    <div className="fixed inset-0 z-[40] cursor-default" onClick={() => setShowNewMenu(false)} />
                    <motion.div
                      initial={{ opacity: 0, scale: 0.95, y: 8 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.95, y: 8 }}
                      className="absolute right-0 top-full mt-2 bg-white/95 dark:bg-[#0f172a]/95 backdrop-blur-xl border border-[var(--glass-card-border)] rounded-2xl p-1.5 z-[50] min-w-[190px] shadow-2xl space-y-0.5"
                    >
                      <button
                        type="button"
                        onClick={() => { setShowNewFolderModal(true); setShowNewMenu(false); }}
                        className="flex items-center gap-3 w-full px-3.5 py-2.5 text-sm font-medium text-[var(--foreground)] hover:bg-slate-100 dark:hover:bg-white/10 rounded-xl transition-colors cursor-pointer"
                      >
                        <FolderPlus className="w-4 h-4 text-amber-500" /> New Folder
                      </button>
                      {activeProvider === 'gdrive' && (
                        <button
                          type="button"
                          onClick={() => { handleCreateDoc(); setShowNewMenu(false); }}
                          className="flex items-center gap-3 w-full px-3.5 py-2.5 text-sm font-medium text-[var(--foreground)] hover:bg-slate-100 dark:hover:bg-white/10 rounded-xl transition-colors cursor-pointer"
                        >
                          <FileText className="w-4 h-4 text-blue-500" /> New Document
                        </button>
                      )}
                    </motion.div>
                  </>
                )}
              </AnimatePresence>
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => { setShowUploadMenu(!showUploadMenu); setShowNewMenu(false); }}
                className="flex items-center gap-1.5 px-4 py-2.5 bg-gradient-to-r from-purple-600 to-indigo-600 !text-white rounded-2xl text-xs font-bold hover:from-purple-500 hover:to-indigo-500 transition-all active:scale-95 shadow-sm shadow-purple-500/20 cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                <span>Upload</span>
              </button>
              <AnimatePresence>
                {showUploadMenu && (
                  <>
                    <div className="fixed inset-0 z-[40] cursor-default" onClick={() => setShowUploadMenu(false)} />
                    <motion.div
                      initial={{ opacity: 0, scale: 0.95, y: 8 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.95, y: 8 }}
                      className="absolute right-0 top-full mt-2 bg-white/95 dark:bg-[#0f172a]/95 backdrop-blur-xl border border-[var(--glass-card-border)] rounded-2xl p-1.5 z-[50] min-w-[200px] shadow-2xl space-y-0.5"
                    >
                      <button
                        type="button"
                        onClick={() => { fileInput.current?.click(); setShowUploadMenu(false); }}
                        className="flex items-center gap-3 w-full px-3.5 py-2.5 text-sm font-medium text-[var(--foreground)] hover:bg-slate-100 dark:hover:bg-white/10 rounded-xl transition-colors cursor-pointer"
                      >
                        <Files className="w-4 h-4 text-purple-500" /> Upload Files
                      </button>
                      <button
                        type="button"
                        onClick={() => { folderInput.current?.click(); setShowUploadMenu(false); }}
                        className="flex items-center gap-3 w-full px-3.5 py-2.5 text-sm font-medium text-[var(--foreground)] hover:bg-slate-100 dark:hover:bg-white/10 rounded-xl transition-colors cursor-pointer"
                      >
                        <Folder className="w-4 h-4 text-amber-500" /> Upload Folder
                      </button>
                    </motion.div>
                  </>
                )}
              </AnimatePresence>
            </div>
          </div>
        </section>

        {/* Hybrid Storage Switcher & User Visibility Bar */}
        <div className="glass-card border border-[var(--glass-card-border)] rounded-2xl p-2.5 sm:p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="flex items-center gap-1.5 bg-slate-100/90 dark:bg-black/30 p-1 rounded-xl border border-[var(--color-border-val)] w-full lg:w-auto">
            <button
              type="button"
              onClick={() => handleSwitchProvider('b2')}
              className={`flex-1 lg:flex-none flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeProvider === 'b2'
                  ? 'bg-gradient-to-r from-emerald-600 to-teal-600 !text-white shadow-sm shadow-emerald-500/20'
                  : 'text-[var(--color-muted-val)] hover:text-[var(--foreground)] hover:bg-slate-200/70 dark:hover:bg-white/5'
              }`}
            >
              <HardDrive className="w-3.5 h-3.5" />
              <span>Backblaze B2</span>
              <span className="text-[10px] opacity-80 hidden sm:inline">• 10 GB Fast</span>
            </button>
            <button
              type="button"
              onClick={() => handleSwitchProvider('gdrive')}
              className={`flex-1 lg:flex-none flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeProvider === 'gdrive'
                  ? 'bg-gradient-to-r from-blue-600 to-indigo-600 !text-white shadow-sm shadow-blue-500/20'
                  : 'text-[var(--color-muted-val)] hover:text-[var(--foreground)] hover:bg-slate-200/70 dark:hover:bg-white/5'
              }`}
            >
              <Cloud className="w-3.5 h-3.5" />
              <span>Google Drive</span>
              <span className="text-[10px] opacity-80 hidden sm:inline">• Docs &amp; Files</span>
            </button>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-2">
            <span className="text-[11px] font-semibold text-[var(--color-muted-val)] whitespace-nowrap">Users View:</span>
            <button
              type="button"
              disabled={savingStorageCfg}
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                setUsersViewMenuPos((prev) =>
                  prev
                    ? null
                    : {
                        top: rect.bottom + 8,
                        right: Math.max(12, window.innerWidth - rect.right),
                      }
                );
              }}
              aria-label="Users View"
              aria-expanded={Boolean(usersViewMenuPos)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer disabled:opacity-50 ${
                usersViewMenuPos
                  ? 'bg-purple-500/15 text-purple-600 dark:text-purple-300 border-purple-500/40'
                  : 'bg-slate-100/90 dark:bg-black/30 text-[var(--foreground)] border-[var(--color-border-val)] hover:bg-slate-200/80 dark:hover:bg-white/10'
              }`}
            >
              {userVisibility === 'b2' ? (
                <HardDrive className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              ) : userVisibility === 'gdrive' ? (
                <Cloud className="w-3.5 h-3.5 text-sky-500 shrink-0" />
              ) : (
                <Eye className="w-3.5 h-3.5 text-purple-500 shrink-0" />
              )}
              <span>
                {userVisibility === 'both' ? 'Hybrid (Both)' : userVisibility === 'b2' ? 'B2 Only' : 'Drive Only'}
              </span>
              <ChevronDown className={`w-3.5 h-3.5 text-[var(--color-muted-val)] transition-transform duration-150 ${usersViewMenuPos ? 'rotate-180' : ''}`} />
            </button>
          </div>
        </div>

        {/* Floating Users View Dropdown */}
        <AnimatePresence>
          {usersViewMenuPos && (
            <>
              <div
                className="fixed inset-0 z-[110]"
                onClick={() => setUsersViewMenuPos(null)}
                onPointerDown={() => setUsersViewMenuPos(null)}
              />
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: -6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: -6 }}
                transition={{ duration: 0.14, ease: 'easeOut' }}
                onMouseLeave={() => setUsersViewMenuPos(null)}
                onClick={(e) => e.stopPropagation()}
                style={{
                  position: 'fixed',
                  top: usersViewMenuPos.top,
                  right: usersViewMenuPos.right,
                }}
                className="z-[120] w-52 bg-white/95 dark:bg-[#0f172a]/95 backdrop-blur-xl border border-[var(--glass-card-border)] rounded-2xl p-2 shadow-2xl space-y-1"
              >
                {([
                  { id: 'both', label: 'Hybrid (Both)', icon: Eye, color: 'text-purple-500' },
                  { id: 'b2', label: 'B2 Only', icon: HardDrive, color: 'text-emerald-500' },
                  { id: 'gdrive', label: 'Drive Only', icon: Cloud, color: 'text-sky-500' },
                ] as const).map((opt) => {
                  const Icon = opt.icon;
                  const active = userVisibility === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={savingStorageCfg}
                      onClick={() => {
                        setUsersViewMenuPos(null);
                        handleChangeUserVisibility(opt.id);
                      }}
                      className={`flex items-center justify-between w-full px-3.5 py-2.5 text-sm font-semibold rounded-xl transition-colors cursor-pointer ${
                        active
                          ? 'bg-purple-500/15 text-purple-600 dark:text-purple-300'
                          : 'text-[var(--foreground)] hover:bg-slate-100 dark:hover:bg-white/10'
                      }`}
                    >
                      <span className="flex items-center gap-3">
                        <Icon className={`w-4 h-4 ${opt.color} shrink-0`} />
                        <span>{opt.label}</span>
                      </span>
                      {active && <Check className="w-4 h-4 text-purple-500 shrink-0" />}
                    </button>
                  );
                })}
              </motion.div>
            </>
          )}
        </AnimatePresence>

        {/* Search + Segmented Category Filter + Admin Utility Strip */}
        <div className="flex flex-col xl:flex-row gap-3 items-stretch xl:items-center justify-between">
          <div className="relative w-full xl:max-w-sm group">
            <div className="absolute inset-y-0 left-4 flex items-center pointer-events-none text-[var(--color-muted-val)] group-focus-within:text-purple-500 transition-colors">
              <Search className="w-4 h-4" />
            </div>
            <input
              type="text"
              placeholder="Search files & folders..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-11 pr-10 py-2.5 bg-[var(--input-bg)] border border-[var(--input-border)] rounded-2xl text-sm text-[var(--input-text)] placeholder-[var(--input-placeholder)] focus:outline-none focus:ring-2 focus:ring-purple-500/40 transition-all"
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

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 min-w-0">
            {selected.size > 0 ? (
              <div className="flex items-center gap-2 bg-purple-500/10 p-1 rounded-2xl border border-purple-500/20 shrink-0 overflow-x-auto no-scrollbar">
                <span className="text-xs text-purple-600 dark:text-purple-300 px-3 font-bold whitespace-nowrap">{selected.size} selected</span>
                <button type="button" onClick={() => handleBulkDownload()}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-sky-600 hover:bg-sky-500 !text-white rounded-xl transition-all text-xs font-bold whitespace-nowrap cursor-pointer">
                  <Download className="w-3.5 h-3.5" /> Download
                </button>
                <button type="button" onClick={() => { setMovingIds(Array.from(selected)); setShowMoveModal(true); }}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-purple-600 hover:bg-purple-500 !text-white rounded-xl transition-all text-xs font-bold whitespace-nowrap cursor-pointer">
                  <Move className="w-3.5 h-3.5" /> Move
                </button>
                <button type="button" onClick={() => handleDelete(Array.from(selected))}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-red-500/15 hover:bg-red-500/25 text-red-600 dark:text-red-400 rounded-xl transition-all text-xs font-bold whitespace-nowrap border border-red-500/20 cursor-pointer">
                  <Trash2 className="w-3.5 h-3.5" /> Delete
                </button>
                <button type="button" onClick={() => setSelected(new Set())}
                  className="p-2 text-[var(--color-muted-val)] hover:text-[var(--foreground)] transition-colors cursor-pointer" title="Clear selection">
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar p-1 rounded-2xl bg-slate-100/80 dark:bg-white/[0.04] border border-[var(--color-border-val)] min-w-0">
                {[
                  { id: 'all', label: 'All', icon: <Home className="w-3.5 h-3.5" /> },
                  { id: 'folders', label: 'Folders', icon: <Folder className="w-3.5 h-3.5 text-amber-500" /> },
                  { id: 'docs', label: 'Docs', icon: <FileText className="w-3.5 h-3.5 text-emerald-500" /> },
                  { id: 'images', label: 'Images', icon: <Image className="w-3.5 h-3.5 text-sky-500" /> },
                  { id: 'videos', label: 'Videos', icon: <Film className="w-3.5 h-3.5 text-purple-500" /> },
                ].map(cat => (
                  <button
                    type="button"
                    key={cat.id}
                    onClick={() => setActiveCategory(cat.id)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all shrink-0 cursor-pointer ${
                      activeCategory === cat.id
                        ? 'bg-purple-600 !text-white shadow-sm shadow-purple-500/20'
                        : 'text-[var(--color-muted-val)] hover:bg-slate-200/70 dark:hover:bg-white/10 hover:text-[var(--foreground)]'
                    }`}
                  >
                    {cat.icon} <span>{cat.label}</span>
                  </button>
                ))}
              </div>
            )}

            <div className="hidden sm:block h-6 w-px bg-[var(--color-border-val)] shrink-0" />

            {/* Compact Admin Tools Strip */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
              <button type="button" onClick={fetchLogs}
                className="flex items-center gap-1.5 px-3 py-2 bg-slate-100/90 dark:bg-white/5 border border-[var(--color-border-val)] text-[var(--foreground)] rounded-xl hover:bg-slate-200/80 dark:hover:bg-white/10 transition-all text-xs font-semibold shrink-0 cursor-pointer"
                title="Activity">
                <Clock className="w-3.5 h-3.5 text-purple-500" /> <span>Activity</span>
              </button>

              <button type="button" onClick={fetchTrash}
                className="flex items-center gap-1.5 px-3 py-2 bg-slate-100/90 dark:bg-white/5 border border-[var(--color-border-val)] text-[var(--foreground)] rounded-xl hover:bg-slate-200/80 dark:hover:bg-white/10 transition-all text-xs font-semibold shrink-0 cursor-pointer"
                title="Trash">
                <Trash2 className="w-3.5 h-3.5 text-red-500" /> <span>Trash</span>
              </button>
            </div>
          </div>
        </div>

        <input ref={fileInput} type="file" multiple className="hidden" onChange={handleUpload} />
        <input ref={folderInput} type="file" multiple className="hidden" onChange={handleUpload} {...({ webkitdirectory: '', directory: '' } as any)} />

        {/* File List */}
        <div className="glass-card rounded-2xl border border-[var(--glass-card-border)] overflow-hidden min-h-[260px] sm:min-h-[320px]">
          {loading ? (
            viewMode === 'grid' ? (
              <div className="p-4 sm:p-6 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5 sm:gap-4 min-h-[260px] sm:min-h-[320px] max-h-[calc(100dvh-340px)] sm:max-h-[calc(100dvh-290px)] overflow-hidden">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div key={idx} className="p-4 rounded-3xl border border-white/10 bg-white/[0.03] flex flex-col items-center gap-3 h-fit">
                    <div className="w-12 h-12 rounded-xl glass-shimmer" />
                    <div className="h-3 w-3/4 rounded-md glass-shimmer" />
                    <div className="h-2.5 w-1/2 rounded-md glass-shimmer" />
                  </div>
                ))}
              </div>
            ) : (
              <div className="min-h-[260px] sm:min-h-[320px] max-h-[calc(100dvh-340px)] sm:max-h-[calc(100dvh-290px)] overflow-hidden">
                <table className="w-full table-fixed text-left">
                  <thead>
                    <tr className="border-b border-white/10">
                      <th className="w-10 sm:w-12 px-2 sm:px-4 py-3 text-center">
                        <div className="w-4 h-4 rounded glass-shimmer mx-auto" />
                      </th>
                      <th className="px-2 sm:px-4 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wider w-auto md:w-[46%] lg:w-[50%]">Name</th>
                      <th className="px-2 sm:px-4 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wider hidden sm:table-cell sm:w-24 md:w-[15%]">Size</th>
                      <th className="px-2 sm:px-4 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wider hidden md:table-cell md:w-[18%]">Modified</th>
                      <th className="px-2 sm:px-4 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wider text-right w-14 sm:w-20 md:w-[11%]">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Array.from({ length: 5 }).map((_, idx) => (
                      <tr key={idx} className="border-b border-white/5 last:border-b-0">
                        <td className="px-2 sm:px-4 py-3 text-center">
                          <div className="w-4 h-4 rounded glass-shimmer mx-auto" />
                        </td>
                        <td className="px-2 sm:px-4 py-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-8 h-8 rounded-lg glass-shimmer shrink-0" />
                            <div className="space-y-1.5 min-w-0 flex-1">
                              <div className="h-3.5 w-36 sm:w-56 max-w-full rounded-md glass-shimmer" />
                              <div className="h-2.5 w-14 rounded glass-shimmer sm:hidden" />
                            </div>
                          </div>
                        </td>
                        <td className="px-2 sm:px-4 py-3 hidden sm:table-cell sm:w-24 md:w-[15%]">
                          <div className="h-3 w-12 rounded-md glass-shimmer" />
                        </td>
                        <td className="px-2 sm:px-4 py-3 hidden md:table-cell md:w-[18%]">
                          <div className="h-3 w-16 rounded-md glass-shimmer" />
                        </td>
                        <td className="px-2 sm:px-4 py-3 text-right w-14 sm:w-20 md:w-[11%]">
                          <div className="h-5 w-5 rounded-lg glass-shimmer ml-auto" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : filteredFiles.length === 0 ? (
            <div className="py-20 text-center text-gray-500 flex flex-col items-center gap-3">
              <Folder className="w-12 h-12 opacity-20" />
              <p>{searchQuery ? 'No matches found' : 'This folder is empty'}</p>
            </div>
          ) : viewMode === 'list' ? (
            <div className="overflow-x-auto">
              <table className="w-full table-fixed text-left">
                <thead>
                  <tr className="border-b border-white/10">
                    <th className="w-10 sm:w-12 px-2 sm:px-4 py-3 text-center">
                      <button onClick={() => selected.size === filteredFiles.length ? setSelected(new Set()) : setSelected(new Set(filteredFiles.map(f => f.id)))}>
                        {selected.size === filteredFiles.length && filteredFiles.length > 0
                          ? <CheckSquare className="w-4 h-4 text-purple-400" />
                          : <Square className="w-4 h-4 text-gray-500" />}
                      </button>
                    </th>
                    {['Name', 'Size', 'Modified', 'Actions'].map(h => (
                      <th key={h} className={`px-2 sm:px-4 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wider ${
                        h === 'Name' ? 'w-auto md:w-[46%] lg:w-[50%]' :
                        h === 'Size' ? 'hidden sm:table-cell sm:w-24 md:w-[15%]' :
                        h === 'Modified' ? 'hidden md:table-cell md:w-[18%]' :
                        'text-right w-14 sm:w-20 md:w-[11%]'
                      }`}>{h}</th>
                    ))}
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
                      className={`border-b border-[var(--color-border-val)] last:border-b-0 hover:bg-slate-100/70 dark:hover:bg-white/5 transition-colors group ${file.isHidden ? 'opacity-50 bg-amber-500/5 border-amber-500/10' : selected.has(file.id) ? 'bg-purple-500/10' : ''
                        }`}>
                      <td className="px-2 sm:px-4 py-3 text-center">
                        <button onClick={(e) => { e.stopPropagation(); toggleSelect(file.id); }}
                          onPointerDown={(e) => e.stopPropagation()}>
                          {selected.has(file.id) ? <CheckSquare className="w-4 h-4 text-purple-500" /> : <Square className="w-4 h-4 text-[var(--color-muted-val)] hover:text-[var(--foreground)]" />}
                        </button>
                      </td>
                      <td className="px-2 sm:px-4 py-3 min-w-0">
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => handleItemClick(file)}
                            className="inline-flex items-center gap-2 sm:gap-3 text-[var(--foreground)] hover:text-purple-500 dark:hover:text-purple-300 transition-colors w-fit max-w-full text-left min-w-0 cursor-pointer py-0.5 pr-2 rounded-xl"
                          >
                            <FileIcon file={file} />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="text-sm font-medium truncate min-w-0" title={file.name}>{file.name}</span>
                                {file.isHidden && <span title="Hidden from users"><EyeOff className="w-3.5 h-3.5 text-amber-500 flex-shrink-0" /></span>}
                              </div>
                              <span className="sm:hidden text-[11px] text-[var(--color-muted-val)] tabular-nums mt-0.5 block">
                                {fmt(file.size, isFolder(file))}
                              </span>
                            </div>
                          </button>
                        </div>
                      </td>
                      <td className="px-2 sm:px-4 py-3 text-[var(--color-muted-val)] text-sm hidden sm:table-cell whitespace-nowrap tabular-nums sm:w-24 md:w-[15%]">{fmt(file.size, isFolder(file))}</td>
                      <td className="px-2 sm:px-4 py-3 text-[var(--color-muted-val)] text-sm hidden md:table-cell whitespace-nowrap tabular-nums md:w-[18%]">{new Date(file.modifiedTime).toLocaleDateString()}</td>
                      <td className="px-2 sm:px-4 py-3 text-right w-14 sm:w-20 md:w-[11%]">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const rect = e.currentTarget.getBoundingClientRect();
                            const openUp = window.innerHeight - rect.bottom < 230;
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
                              ? 'bg-purple-500/20 text-purple-500'
                              : 'hover:bg-slate-200/80 dark:hover:bg-white/10 text-[var(--color-muted-val)] hover:text-[var(--foreground)]'
                          }`}
                        >
                          <MoreVertical className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            /* Grid View */
            <div className="p-6 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
              {filteredFiles.map((file) => (
                <div key={file.id}
                  onDragStart={(e: any) => {
                    e.dataTransfer.setData('fileId', file.id);
                    e.dataTransfer.setData('fileName', file.name);
                  }}
                  onDragOver={(e) => {
                    if (file.mimeType === 'application/vnd.google-apps.folder') {
                      e.preventDefault();
                      e.currentTarget.classList.add('bg-purple-500/20', 'border-purple-500');
                    }
                  }}
                  onDragLeave={(e) => {
                    e.currentTarget.classList.remove('bg-purple-500/20', 'border-purple-500');
                  }}
                  onDrop={async (e) => {
                    if (file.mimeType === 'application/vnd.google-apps.folder') {
                      e.preventDefault();
                      e.currentTarget.classList.remove('bg-purple-500/20', 'border-purple-500');
                      const draggedId = e.dataTransfer.getData('fileId');
                      if (draggedId && draggedId !== file.id) {
                        handleMove(file.id, [draggedId]);
                      }
                    }
                  }}
                  className={`relative p-4 rounded-3xl border transition-all cursor-pointer group flex flex-col items-center gap-3 liquid-spotlight
                  ${file.isHidden ? 'opacity-50 border-amber-500/30 bg-amber-500/5' : selected.has(file.id)
                      ? 'bg-purple-500/10 border-purple-500/40'
                      : 'bg-white/5 border-white/10 hover:bg-white/10'}`}
                  onClick={() => handleItemClick(file)}
                  onPointerDown={(e) => handleItemPointerDown(file.id, e)}
                  onPointerMove={handleItemPointerMove}
                  onPointerUp={handleItemPointerUp}
                  onPointerCancel={handleItemPointerUp}
                  onContextMenu={(e) => { e.preventDefault(); toggleSelect(file.id); }}
                >
                  {/* Hidden Badge for admin */}
                  {file.isHidden && (
                    <div className="absolute top-2 right-2 z-10 bg-amber-500/20 border border-amber-500/40 rounded-lg p-1" title="Hidden from users">
                      <EyeOff className="w-3 h-3 text-amber-400" />
                    </div>
                  )}
                  {/* Selection Checkbox */}
                  <div className={`absolute top-2 left-2 z-10 transition-all duration-200 
                  ${selected.has(file.id) ? 'opacity-100 scale-100' : 'opacity-0 scale-75 group-hover:opacity-100 group-hover:scale-100'}`}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={e => { e.stopPropagation(); toggleSelect(file.id); }}>
                    <div className={`p-1 rounded-md border transition-all
                    ${selected.has(file.id) ? 'bg-purple-500 border-purple-400' : 'bg-black/40 border-white/10 hover:border-white/30'}`}>
                      {selected.has(file.id)
                        ? <Check className="w-2.5 h-2.5 text-white stroke-[4px]" />
                        : <div className="w-2.5 h-2.5" />
                      }
                    </div>
                  </div>
                  <div className="w-12 h-12 flex items-center justify-center rounded-xl bg-white/5">
                    <FileIcon file={file} />
                  </div>
                  <div className="text-center w-full">
                    <p className="text-white text-xs font-medium break-words mb-1">{file.name}</p>
                    <p className="text-gray-500 text-[10px]">{fmt(file.size, isFolder(file))}</p>
                  </div>
                  {/* Grid Hover Actions */}
                  <div className="absolute inset-0 bg-black/65 backdrop-blur-sm opacity-0 group-hover:opacity-100 rounded-3xl flex flex-wrap items-center justify-center content-center gap-1.5 p-3 transition-all">
                    <button onClick={e => { e.stopPropagation(); handleDownload(file); }}
                      onPointerDown={(e) => e.stopPropagation()} className="p-2 bg-white/10 rounded-lg hover:bg-white/20 text-white" title="Download"><Download className="w-4 h-4" /></button>
                    <button onClick={e => { e.stopPropagation(); setRenaming(file); setNewName(file.name); }}
                      onPointerDown={(e) => e.stopPropagation()} className="p-2 bg-white/10 rounded-lg hover:bg-white/20 text-white" title="Rename"><Pencil className="w-4 h-4" /></button>
                    <button onClick={e => { e.stopPropagation(); setMovingIds([file.id]); setShowMoveModal(true); }}
                      onPointerDown={(e) => e.stopPropagation()} className="p-2 bg-white/10 rounded-lg hover:bg-white/20 text-white" title="Move"><Move className="w-4 h-4" /></button>
                    <button onClick={e => { e.stopPropagation(); handleToggleHide(file); }}
                      onPointerDown={(e) => e.stopPropagation()} className={`p-2 rounded-lg transition-colors ${file.isHidden ? 'bg-amber-500/20 text-amber-400 hover:bg-amber-500/30' : 'bg-white/10 text-white hover:bg-amber-500/20 hover:text-amber-400'}`} title={file.isHidden ? 'Unhide' : 'Hide'}>
                      {file.isHidden ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                    <button onClick={e => { e.stopPropagation(); handleDelete([file.id]); }}
                      onPointerDown={(e) => e.stopPropagation()} className="p-2 bg-red-500/20 rounded-lg hover:bg-red-500/30 text-red-400" title="Delete"><Trash2 className="w-4 h-4" /></button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Floating 3-Dot Action Menu (Desktop Popover + Mobile Bottom Sheet) */}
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
                  setDetailsFile(target);
                }}
                className="flex items-center gap-3.5 w-full px-4 py-3 text-sm font-semibold text-[var(--foreground)] hover:bg-slate-100 dark:hover:bg-white/10 rounded-xl transition-colors"
              >
                <Info className="w-[18px] h-[18px] text-indigo-400 shrink-0" />
                <span>Details</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const target = openActionMenu.file;
                  setOpenActionMenu(null);
                  setRenaming(target);
                  setNewName(target.name);
                }}
                className="flex items-center gap-3.5 w-full px-4 py-3 text-sm font-semibold text-[var(--foreground)] hover:bg-slate-100 dark:hover:bg-white/10 rounded-xl transition-colors"
              >
                <Pencil className="w-[18px] h-[18px] text-purple-400 shrink-0" />
                <span>Rename</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const target = openActionMenu.file;
                  setOpenActionMenu(null);
                  setMovingIds([target.id]);
                  setShowMoveModal(true);
                }}
                className="flex items-center gap-3.5 w-full px-4 py-3 text-sm font-semibold text-[var(--foreground)] hover:bg-slate-100 dark:hover:bg-white/10 rounded-xl transition-colors"
              >
                <Move className="w-[18px] h-[18px] text-indigo-400 shrink-0" />
                <span>Move</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const target = openActionMenu.file;
                  setOpenActionMenu(null);
                  handleToggleHide(target);
                }}
                className="flex items-center gap-3.5 w-full px-4 py-3 text-sm font-semibold text-amber-500 dark:text-amber-400 hover:bg-amber-500/10 rounded-xl transition-colors"
              >
                {openActionMenu.file.isHidden ? (
                  <EyeOff className="w-[18px] h-[18px] shrink-0" />
                ) : (
                  <Eye className="w-[18px] h-[18px] shrink-0" />
                )}
                <span>{openActionMenu.file.isHidden ? 'Unhide (Show)' : 'Hide from Users'}</span>
              </button>

              <div className="my-1 border-t border-[var(--color-border-val)]" />

              <button
                type="button"
                disabled={deletingIds.includes(openActionMenu.file.id)}
                onClick={() => {
                  const target = openActionMenu.file;
                  setOpenActionMenu(null);
                  handleDelete([target.id]);
                }}
                className="flex items-center gap-3.5 w-full px-4 py-3 text-sm font-semibold text-red-500 dark:text-red-400 hover:bg-red-500/15 rounded-xl transition-colors disabled:opacity-50"
              >
                <Trash2 className="w-[18px] h-[18px] shrink-0" />
                <span>Delete</span>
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
                      {detailsFile.storageProvider === 'b2' ? 'Backblaze B2' : 'Google Drive'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between px-4 py-3 gap-4">
                    <span className="text-[var(--color-muted-val)] font-medium">Visibility</span>
                    <span className="font-semibold text-[var(--foreground)] text-right">
                      {detailsFile.isHidden ? 'Hidden from Users' : 'Visible to Users'}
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
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold bg-purple-600 hover:bg-purple-500 !text-white transition-colors cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download</span>
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Rename Modal */}
        <AnimatePresence>
          {renaming && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14, ease: 'easeOut' }}
              className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
              <motion.div initial={{ scale: 0.94, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.94, opacity: 0 }} transition={{ duration: 0.14, ease: 'easeOut' }}
                className="glass-card max-w-sm w-full p-6 rounded-2xl">
                <h3 className="text-white font-semibold text-lg mb-4">Rename</h3>
                <input autoFocus value={newName} onChange={e => setNewName(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && !actionLoading && handleRename()}
                  disabled={actionLoading}
                  className="w-full px-4 py-3 bg-black/30 border border-white/10 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-purple-500 mb-4 disabled:opacity-50" />
                <div className="flex gap-2 justify-end">
                  <button onClick={() => setRenaming(null)} disabled={actionLoading} className="px-4 py-2 rounded-xl bg-white/10 text-white hover:bg-white/20 transition-colors disabled:opacity-50">Cancel</button>
                  <button onClick={handleRename} disabled={actionLoading} className="px-4 py-2 rounded-xl bg-purple-600 text-white hover:bg-purple-500 transition-all flex items-center gap-2 disabled:opacity-50">
                    {actionLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                    {actionLoading ? 'Renaming...' : 'Rename'}
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* New Folder Modal */}
        <AnimatePresence>
          {showNewFolderModal && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14, ease: 'easeOut' }}
              className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
              <motion.div initial={{ scale: 0.94, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.94, opacity: 0 }} transition={{ duration: 0.14, ease: 'easeOut' }}
                className="glass-card max-w-sm w-full p-6 rounded-2xl">
                <h3 className="text-white font-semibold text-lg mb-4">New Folder</h3>
                <input autoFocus value={newFolderName} onChange={e => setNewFolderName(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && !actionLoading && createNewFolder()}
                  placeholder="Folder name"
                  disabled={actionLoading}
                  className="w-full px-4 py-3 bg-black/30 border border-white/10 rounded-xl text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-purple-500 mb-4 disabled:opacity-50" />
                <div className="flex gap-2 justify-end">
                  <button onClick={() => setShowNewFolderModal(false)} disabled={actionLoading} className="px-4 py-2 rounded-xl bg-white/10 text-white hover:bg-white/20 transition-colors disabled:opacity-50">Cancel</button>
                  <button onClick={createNewFolder} disabled={actionLoading} className="px-4 py-2 rounded-xl bg-purple-600 text-white hover:bg-purple-500 transition-all flex items-center gap-2 disabled:opacity-50">
                    {actionLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                    {actionLoading ? 'Creating...' : 'Create'}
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
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="w-10 h-10 rounded-xl bg-purple-500/20 flex items-center justify-center shrink-0">
                      <FileIcon file={previewFile} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-white font-bold truncate text-sm sm:text-base">{previewFile.name}</h3>
                      <p className="text-[9px] sm:text-[10px] text-gray-500 uppercase tracking-widest truncate">{previewFile.mimeType}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 sm:gap-2 shrink-0 ml-2">
                    {previewFile.storageProvider !== 'b2' && previewFile.webViewLink && isConvertible(previewFile) && (
                      <button onClick={() => {
                        const url = previewFile.webViewLink;
                        const isNative = !!(window as any).Capacitor?.isNativePlatform?.();
                        if (isNative) {
                          window.open(url, '_system');
                        } else {
                          const a = document.createElement('a');
                          a.href = url!;
                          a.target = '_blank';
                          a.rel = 'noopener noreferrer';
                          document.body.appendChild(a);
                          a.click();
                          document.body.removeChild(a);
                        }
                      }}
                        className="p-2 sm:p-3 bg-purple-600 hover:bg-purple-500 text-white rounded-xl transition-all active:scale-90 flex items-center gap-2" title="Edit in Docs">
                        <Pencil className="w-4 h-4 sm:w-5 sm:h-5" />
                        <span className="hidden sm:inline text-xs font-bold whitespace-nowrap">Edit in Docs</span>
                      </button>
                    )}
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
                        const url = `${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api'}/files/${previewFile.id}/download?downloadToken=${dlToken}&inline=true${isConvertible(previewFile) ? '&format=pdf' : ''}&v=${Date.now()}`;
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
                      src={`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api'}/files/${previewFile.id}/download?downloadToken=${previewToken}&inline=true&v=${previewVersion}`}
                      alt={previewFile.name}
                      onLoad={() => setPreviewLoading(false)}
                      onError={() => setPreviewLoading(false)}
                      className={`max-h-full max-w-full object-contain shadow-2xl relative z-10 transition-opacity duration-200 ${previewLoading ? 'opacity-0' : 'opacity-100'}`} />
                  ) : isVideo(previewFile) ? (
                    <video
                      controls
                      autoPlay
                      onLoadedData={() => setPreviewLoading(false)}
                      onError={() => setPreviewLoading(false)}
                      className="max-h-full w-full relative z-10 shadow-2xl"
                      src={`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api'}/files/${previewFile.id}/download?downloadToken=${previewToken}&inline=true&v=${previewVersion}`} />
                  ) : (previewFile.mimeType === 'application/pdf' || isConvertible(previewFile)) ? (
                    (() => {
                      const isB2OfficeDoc = previewFile.storageProvider === 'b2' && isConvertible(previewFile);
                      const directPdfUrl = `${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api'}/files/${previewFile.id}/download?downloadToken=${previewToken}&inline=true${isConvertible(previewFile) && !isB2OfficeDoc ? '&format=pdf' : ''}&v=${previewVersion}`;
                      const isMobileOrNative = !!(window as any).Capacitor?.isNativePlatform?.() || (typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent));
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

        {/* Activity Logs Modal */}
        <AnimatePresence>
          {showLogs && (
            <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
              onClick={() => setShowLogs(false)}>
              <motion.div initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.96, opacity: 0 }}
                transition={{ duration: 0.14, ease: 'easeOut' }}
                onClick={(e) => e.stopPropagation()}
                className="bg-white dark:bg-[#0f172a] border border-slate-200 dark:border-white/10 max-w-2xl w-full max-h-[80vh] flex flex-col rounded-3xl overflow-hidden shadow-2xl">
                <div className="p-4 sm:p-6 border-b border-[var(--color-border-val)] flex items-center justify-between gap-3 bg-slate-50/80 dark:bg-white/[0.03] flex-wrap sm:flex-nowrap">
                  <h3 className="text-lg sm:text-xl font-bold text-[var(--foreground)] flex items-center gap-2">
                    <Clock className="w-5 h-5 text-purple-500 shrink-0" /> System Activity
                  </h3>
                  <div className="flex items-center gap-2 shrink-0">
                    <button onClick={fetchLogs} disabled={loadingLogs}
                      className="p-2 bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-[var(--foreground)] rounded-xl transition-all border border-[var(--color-border-val)] disabled:opacity-50 cursor-pointer" title="Refresh Logs">
                      <RefreshCw className={`w-4 h-4 ${loadingLogs ? 'animate-spin' : ''}`} />
                    </button>
                    {logs.length > 0 && (
                      <button onClick={handleClearLogs}
                        className="px-3 py-1.5 bg-red-50 dark:bg-red-500/10 hover:bg-red-100 dark:hover:bg-red-500/20 text-red-700 dark:text-red-400 rounded-xl transition-all text-xs font-bold uppercase tracking-wider border border-red-200 dark:border-red-500/20 whitespace-nowrap cursor-pointer">
                        Clear All
                      </button>
                    )}
                    <button onClick={() => setShowLogs(false)} className="p-2 text-[var(--color-muted-val)] hover:text-[var(--foreground)] hover:bg-slate-200/70 dark:hover:bg-white/10 rounded-xl transition-all cursor-pointer">
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                </div>
                <div className="flex-1 overflow-y-auto p-4 space-y-3 no-scrollbar">
                  {loadingLogs ? (
                    <div className="space-y-3 py-2">
                      {Array.from({ length: 5 }).map((_, idx) => (
                        <div key={idx} className="flex items-start gap-3 p-3 rounded-2xl border border-[var(--color-border-val)]">
                          <div className="w-6 h-6 rounded-full glass-shimmer shrink-0" />
                          <div className="flex-1 space-y-2">
                            <div className="h-3.5 w-2/3 rounded glass-shimmer" />
                            <div className="h-3 w-1/2 rounded glass-shimmer" />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : logs.length === 0 ? (
                    <div className="py-20 text-center text-[var(--color-muted-val)] italic">No activities recorded yet</div>
                  ) : (
                    logs.map((log, i) => (
                      <div key={log._id} className="relative pl-8 pb-6 last:pb-0 group">
                        {/* Timeline Line */}
                        {i !== logs.length - 1 && (
                          <div className="absolute left-[11px] top-6 bottom-0 w-[2px] bg-[var(--color-border-val)]" />
                        )}
                        {/* Timeline Dot */}
                        {(() => {
                          const styles = getActionStyles(log.action);
                          return (
                            <div className={`absolute left-0 top-1.5 w-6 h-6 rounded-full border-2 border-white dark:border-[#0f172a] flex items-center justify-center z-10 ${styles.bg}`}>
                              {styles.icon}
                            </div>
                          );
                        })()}

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <p className="text-[var(--foreground)] text-sm font-semibold">
                              <span className="text-purple-600 dark:text-purple-400 font-bold">{log.user?.name || 'Someone'}</span>
                              {' '}{getActionText(log.action)}
                            </p>
                            <span className="text-[10px] text-[var(--color-muted-val)] whitespace-nowrap">{new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                          </div>
                          <p className="text-[var(--color-muted-val)] text-xs leading-relaxed">"{log.details}"</p>
                          <p className="text-[10px] text-[var(--color-muted-val)] opacity-75 mt-1">{new Date(log.timestamp).toLocaleDateString()}</p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Trash Modal */}
        <AnimatePresence>
          {showTrash && (
            <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-sm sm:p-4"
              onClick={() => { setShowTrash(false); setSelectedTrash(new Set()); }}>
              <motion.div
                initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 24, opacity: 0 }}
                transition={{ duration: 0.14, ease: 'easeOut' }}
                onClick={(e) => e.stopPropagation()}
                className="bg-white dark:bg-[#0f172a] border border-slate-200 dark:border-white/10 w-full sm:max-w-2xl max-h-[90vh] sm:max-h-[80vh] flex flex-col rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl"
              >
                {/* Header — two-row layout on mobile */}
                <div className="px-4 pt-4 pb-3 border-b border-[var(--color-border-val)] bg-slate-50/80 dark:bg-white/[0.03] space-y-3">
                  {/* Row 1: Title + Close */}
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-bold text-[var(--foreground)] flex items-center gap-2">
                      <Trash2 className="w-5 h-5 text-red-500 shrink-0" /> Trash Bin
                      {trashFiles.length > 0 && (
                        <span className="text-xs font-normal text-[var(--color-muted-val)] bg-slate-100 dark:bg-white/5 px-2 py-0.5 rounded-full border border-[var(--color-border-val)]">
                          {trashFiles.length} items
                        </span>
                      )}
                    </h3>
                    <button onClick={() => { setShowTrash(false); setSelectedTrash(new Set()); }}
                      className="p-2 text-[var(--color-muted-val)] hover:text-[var(--foreground)] hover:bg-slate-200/70 dark:hover:bg-white/10 rounded-full transition-all shrink-0 cursor-pointer">
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  {/* Row 2: Action buttons */}
                  {trashFiles.length > 0 && (
                    <div className="flex items-center gap-2 flex-wrap">
                      {selectedTrash.size > 0 ? (
                        <>
                          <button onClick={() => handleRestoreBulk(Array.from(selectedTrash))}
                            className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3 py-2 bg-purple-500/20 text-purple-300 border border-purple-500/30 rounded-xl hover:bg-purple-500/30 active:scale-95 transition-all text-xs font-semibold">
                            <Check className="w-3.5 h-3.5" /> Restore ({selectedTrash.size})
                          </button>
                          <button onClick={() => handleDeletePermanently(Array.from(selectedTrash))}
                            className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3 py-2 bg-red-500/20 text-red-400 border border-red-500/30 rounded-xl hover:bg-red-500/30 active:scale-95 transition-all text-xs font-semibold">
                            <Trash2 className="w-3.5 h-3.5" /> Delete ({selectedTrash.size})
                          </button>
                          <button onClick={() => setSelectedTrash(new Set())}
                            className="p-2 text-gray-500 hover:text-white hover:bg-white/10 rounded-lg transition-all">
                            <X className="w-4 h-4" />
                          </button>
                        </>
                      ) : (
                        <>
                          <button onClick={handleRestoreAll}
                            className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3 py-2 bg-purple-600 text-white rounded-xl hover:bg-purple-500 active:scale-95 transition-all text-xs font-semibold">
                            <Check className="w-3.5 h-3.5" /> Restore All
                          </button>
                          <button onClick={handleEmptyTrash}
                            className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3 py-2 bg-red-600 text-white rounded-xl hover:bg-red-500 active:scale-95 transition-all text-xs font-semibold">
                            <Trash2 className="w-3.5 h-3.5" /> Empty Trash
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>

                {/* File List */}
                <div className="flex-1 overflow-y-auto p-3 space-y-2 no-scrollbar">
                  {loadingTrash ? (
                    <div className="space-y-2.5 py-2">
                      {Array.from({ length: 4 }).map((_, idx) => (
                        <div key={idx} className="p-3 border border-[var(--color-border-val)] rounded-2xl flex items-center gap-3">
                          <div className="w-4 h-4 rounded glass-shimmer shrink-0" />
                          <div className="w-8 h-8 rounded-lg glass-shimmer shrink-0" />
                          <div className="flex-1 space-y-1.5">
                            <div className="h-3.5 w-1/2 rounded glass-shimmer" />
                            <div className="h-2.5 w-1/4 rounded glass-shimmer" />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (!Array.isArray(trashFiles) || trashFiles.length === 0) ? (
                    <div className="py-20 text-center text-[var(--color-muted-val)] italic">Trash is empty</div>
                  ) : (
                    trashFiles.map((file) => {
                      if (!file || !file.id) return null;
                      const fileDate = (file.modifiedTime || file.updatedAt || file.createdAt)
                        ? new Date(file.modifiedTime || file.updatedAt || file.createdAt).toLocaleDateString()
                        : 'N/A';
                      return (
                        <div key={file.id}
                          className={`p-3 border rounded-2xl flex items-center gap-3 cursor-pointer transition-all active:scale-[0.99]
                          ${selectedTrash.has(file.id) ? 'border-purple-500/50 bg-purple-500/10' : 'bg-slate-50/80 dark:bg-white/5 border-[var(--color-border-val)] hover:bg-slate-100 dark:hover:bg-white/10'}`}
                          onClick={() => {
                            const next = new Set(selectedTrash);
                            if (next.has(file.id)) next.delete(file.id);
                            else next.add(file.id);
                            setSelectedTrash(next);
                          }}>

                          {/* Checkbox */}
                          <div className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-all
                          ${selectedTrash.has(file.id) ? 'bg-purple-500 border-purple-500' : 'border-[var(--color-border-val)]'}`}>
                            {selectedTrash.has(file.id) && <Check className="w-3 h-3 text-white" />}
                          </div>

                          {/* Icon */}
                          <FileIcon file={{ mimeType: file.mimeType || file.type || '', name: file.name || '' } as any} />

                          {/* Name + Date */}
                          <div className="flex-1 min-w-0">
                            <p className="text-[var(--foreground)] text-sm font-medium break-words">{file.name || 'Untitled'}</p>
                            <p className="text-[10px] text-[var(--color-muted-val)]">{fileDate}</p>
                          </div>

                          {/* Actions */}
                          <div className="flex items-center gap-1 shrink-0">
                            <button onClick={(e) => { e.stopPropagation(); restoreFile(file.id); }}
                              className="px-3 py-1.5 bg-purple-50 dark:bg-purple-500/20 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-500/30 rounded-lg hover:bg-purple-100 dark:hover:bg-purple-500/40 transition-all text-[10px] font-bold active:scale-90 cursor-pointer">
                              Restore
                            </button>
                            <button onClick={(e) => { e.stopPropagation(); handleDeletePermanently([file.id]); }}
                              className="p-1.5 text-gray-500 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-all active:scale-90">
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>


        {/* Users Modal */}
        <AnimatePresence>
          {showUsers && (
            <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md sm:p-4"
              onClick={() => setShowUsers(false)}>
              <motion.div
                initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 80, opacity: 0 }}
                onClick={(e) => e.stopPropagation()}
                className="glass-card w-full sm:max-w-2xl min-h-[60vh] max-h-[92vh] sm:max-h-[80vh] flex flex-col rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl"
              >
                {/* Header */}
                <div className="px-4 pt-4 pb-3 border-b border-white/10 bg-white/5 flex items-center justify-between shrink-0">
                  <h3 className="text-lg font-bold text-white flex items-center gap-2">
                    <Users className="w-5 h-5 text-emerald-400 shrink-0" /> Users Management
                    {users.length > 0 && (
                      <span className="text-xs font-normal text-gray-400 bg-white/5 px-2 py-0.5 rounded-full border border-white/10">
                        {users.length}
                      </span>
                    )}
                  </h3>
                  <button onClick={() => setShowUsers(false)}
                    className="p-2 text-gray-400 hover:text-white hover:bg-white/10 rounded-full transition-all shrink-0">
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* User List */}
                <div className="flex-1 overflow-y-auto p-3 space-y-2 no-scrollbar">
                  {loadingUsers ? (
                    <div className="py-20 flex flex-col items-center justify-center text-white space-y-3">
                      <div className="relative flex items-center justify-center">
                        <div className="w-12 h-12 border-4 border-emerald-500/20 border-t-emerald-500 rounded-full animate-spin"></div>
                        <CloudLogo size={24} className="absolute animate-pulse" />
                      </div>
                      <div className="text-center">
                        <p className="text-sm font-bold text-white tracking-tight">Fetching Users...</p>
                        <p className="text-xs text-gray-400 mt-0.5">Loading user accounts</p>
                      </div>
                    </div>
                  ) : users.length === 0 ? (
                    <div className="py-20 text-center text-gray-500 italic">No users found</div>
                  ) : (
                    users.map((u) => (
                      <div key={u._id} className="p-3 bg-white/5 border border-white/5 rounded-2xl hover:bg-white/10 transition-all">
                        {/* Row 1: Avatar + Name + Status badge */}
                        <div className="flex items-center gap-3 mb-3">
                          <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-blue-900/40 via-indigo-950/30 to-purple-900/40 flex items-center justify-center text-blue-300 font-bold text-sm uppercase shrink-0 border border-white/10">
                            {u.name[0]}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="text-white text-sm font-semibold truncate">{u.name}</p>
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider shrink-0
                              ${u.status === 'approved'
                                  ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                                  : u.status === 'rejected'
                                    ? 'bg-red-500/15 text-red-400 border border-red-500/30'
                                    : 'bg-amber-500/15 text-amber-400 border border-amber-500/30'}`}>
                                {u.status || 'pending'}
                              </span>
                              <span className="text-[10px] text-purple-400 font-bold uppercase shrink-0">{u.role}</span>
                            </div>
                            <p className="text-[11px] text-gray-500 truncate mt-0.5">{u.email}</p>
                          </div>
                        </div>

                        {/* Row 2: Action buttons — full width, with labels */}
                        <div className="flex items-center gap-2">
                          {u.status !== 'approved' && (
                            <button onClick={() => handleUpdateUserStatus(u._id, 'approved')}
                              className="flex-1 flex items-center justify-center gap-1.5 py-1.5 bg-emerald-500/15 text-emerald-400 border border-emerald-500/25 rounded-xl hover:bg-emerald-500/25 active:scale-95 transition-all text-xs font-semibold">
                              <Check className="w-3.5 h-3.5" /> Approve
                            </button>
                          )}
                          {u.status !== 'rejected' && (
                            <button onClick={() => handleUpdateUserStatus(u._id, 'rejected')}
                              className="flex-1 flex items-center justify-center gap-1.5 py-1.5 bg-red-500/10 text-red-400 border border-red-500/20 rounded-xl hover:bg-red-500/20 active:scale-95 transition-all text-xs font-semibold">
                              <X className="w-3.5 h-3.5" /> Reject
                            </button>
                          )}
                          {u.status !== 'pending' && (
                            <button onClick={() => handleUpdateUserStatus(u._id, 'pending')}
                              className="flex-1 flex items-center justify-center gap-1.5 py-1.5 bg-amber-500/10 text-amber-400 border border-amber-500/20 rounded-xl hover:bg-amber-500/20 active:scale-95 transition-all text-xs font-semibold">
                              <Clock className="w-3.5 h-3.5" /> Pending
                            </button>
                          )}
                          <button onClick={() => handleDeleteUser(u._id, u.name)}
                            className="p-2 bg-red-500/10 text-red-400 border border-red-500/20 rounded-xl hover:bg-red-500/25 active:scale-90 transition-all" title="Delete User">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {showDuplicates && (
            <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
              onClick={() => setShowDuplicates(false)}>
              <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }}
                onClick={(e) => e.stopPropagation()}
                className="glass-card w-[95vw] sm:max-w-2xl max-h-[85vh] flex flex-col rounded-3xl overflow-hidden shadow-2xl">
                <div className="p-6 border-b border-white/10 flex items-center justify-between bg-white/5">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-blue-500/10 flex items-center justify-center border border-blue-500/20">
                      <Files className="w-5 h-5 text-blue-400" />
                    </div>
                    <div>
                      <h3 className="text-xl font-bold text-white tracking-tight">Duplicate Files</h3>
                      <p className="text-xs text-gray-400">Identified by name and exact file size</p>
                    </div>
                  </div>
                  <button onClick={() => setShowDuplicates(false)} className="text-gray-400 hover:text-white p-2 hover:bg-white/5 rounded-full transition-all">
                    <X className="w-6 h-6" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-4 space-y-6 no-scrollbar bg-black/20">
                  {loadingDuplicates ? (
                    <div className="py-20 flex flex-col items-center justify-center text-white space-y-3">
                      <div className="relative flex items-center justify-center">
                        <div className="w-12 h-12 border-4 border-blue-500/20 border-t-blue-500 rounded-full animate-spin"></div>
                        <CloudLogo size={24} className="absolute animate-pulse" />
                      </div>
                      <div className="text-center">
                        <p className="text-sm font-bold text-white tracking-tight">Scanning Duplicates...</p>
                        <p className="text-xs text-gray-400 mt-0.5">Checking duplicate files</p>
                      </div>
                    </div>
                  ) : duplicates.length === 0 ? (
                    <div className="py-20 text-center flex flex-col items-center gap-4">
                      <div className="w-16 h-16 bg-emerald-500/10 rounded-full flex items-center justify-center border border-emerald-500/20">
                        <Check className="w-8 h-8 text-emerald-400" />
                      </div>
                      <p className="text-gray-400 italic">No duplicate files found. Your storage is clean!</p>
                    </div>
                  ) : (
                    duplicates.map((group, groupIdx) => (
                      <div key={groupIdx} className="bg-white/5 border border-white/10 rounded-2xl overflow-hidden shadow-lg">
                        <div className="px-4 py-3 bg-white/5 border-b border-white/10 flex items-center justify-between flex-wrap gap-2">
                          <div className="flex items-center gap-3 min-w-0">
                            <FileIcon file={{ mimeType: group.type } as any} />
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-white truncate">{group.name}</p>
                              <p className="text-[10px] text-gray-500 uppercase tracking-widest font-black">{fmt(group.size)} per file • {group.count} copies</p>
                            </div>
                          </div>
                          <div className="bg-blue-500/10 px-2 py-1 rounded-lg border border-blue-500/20">
                            <span className="text-[10px] text-blue-400 font-bold uppercase whitespace-nowrap">Waste: {fmt((group.size * (group.count - 1)).toString())}</span>
                          </div>
                        </div>
                        <div className="divide-y divide-white/5">
                          {group.items.map((item: any, itemIdx: number) => (
                            <div key={itemIdx} className="px-4 py-3 flex items-center justify-between hover:bg-white/[0.02] transition-colors">
                              <div className="min-w-0">
                                <p className="text-[11px] text-gray-400 truncate">Uploaded: {new Date(item.createdAt).toLocaleString()}</p>
                                <p className="text-[9px] text-gray-600 font-mono mt-0.5 truncate uppercase">ID: {item.fileId}</p>
                              </div>
                              <button onClick={() => handleDelete([item.fileId])}
                                className="p-2 text-gray-500 hover:text-red-400 hover:bg-red-500/10 rounded-xl transition-all active:scale-90"
                                title="Delete this copy">
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {duplicates.length > 0 && (
                  <div className="p-4 bg-white/5 border-t border-white/10 text-center">
                    <p className="text-[10px] text-gray-500 italic font-medium uppercase tracking-widest">Groups are sorted by waste potential</p>
                  </div>
                )}
              </motion.div>
            </div>
          )}
        </AnimatePresence>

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
        {/* Upload Progress Modal */}
        <AnimatePresence>
          {showUploadModal && (
            <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
              <motion.div initial={{ scale: 0.9, opacity: 0, y: 20 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 0.9, opacity: 0, y: 20 }}
                className={`glass-card w-[95vw] sm:max-w-md overflow-hidden flex flex-col transition-all duration-500 shadow-2xl border border-white/10 ${isUploadMinimized ? 'h-16' : 'max-h-[80vh]'}`}>

                {/* Header */}
                <div className="p-4 bg-white/5 border-b border-white/5 flex items-center justify-between shrink-0">
                  <div className="flex items-center gap-3">
                    <div className="relative">
                      <div className="w-8 h-8 rounded-lg bg-purple-500/20 flex items-center justify-center">
                        <Upload className={`w-4 h-4 text-purple-400 ${uploading ? 'animate-bounce' : ''}`} />
                      </div>
                      {uploading && (
                        <div className="absolute -top-1 -right-1 w-3 h-3 bg-purple-500 rounded-full border-2 border-[#0a0a0c] animate-pulse" />
                      )}
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-white leading-tight">
                        {uploading ? 'Uploading Files...' : 'Upload Complete'}
                      </h3>
                      <p className="text-[10px] text-gray-500 uppercase tracking-widest font-bold">
                        {uploadQueue.filter(q => q.status === 'done').length} / {uploadQueue.length} Done
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button onClick={() => setIsUploadMinimized(!isUploadMinimized)}
                      className="p-2 text-gray-400 hover:text-white hover:bg-white/5 rounded-lg transition-all">
                      {isUploadMinimized ? <Maximize2 className="w-4 h-4" /> : <Minus className="w-4 h-4" />}
                    </button>
                    {uploading && (
                      <button onClick={cancelUpload}
                        className="p-2 text-gray-400 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-all"
                        title="Cancel All">
                        <X className="w-4 h-4" />
                      </button>
                    )}
                    {!uploading && (
                      <button onClick={() => { setShowUploadModal(false); setUploadQueue([]); }}
                        className="p-2 text-gray-400 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-all">
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Overall Progress Bar (Sticky) */}
                <div className="px-4 py-3 bg-black/20">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[10px] font-bold text-purple-400 uppercase tracking-tighter">Overall Progress</span>
                    <span className="text-xs font-black text-white">{uploadProgress}%</span>
                  </div>
                  <div className="h-1.5 w-full bg-white/5 rounded-full overflow-hidden border border-white/5">
                    <motion.div
                      className="h-full bg-gradient-to-r from-purple-600 via-fuchsia-500 to-pink-500"
                      initial={{ width: 0 }}
                      animate={{ width: `${uploadProgress}%` }}
                      transition={{ duration: 0.5 }}
                    />
                  </div>
                </div>

                {/* Scrollable File List */}
                {!isUploadMinimized && (
                  <div className="flex-1 overflow-y-auto p-2 space-y-1 bg-black/40 no-scrollbar">
                    {(uploadQueue || []).map((item, idx) => {
                      if (!item) return null;
                      return (
                        <div key={idx} className="p-3 bg-white/5 border border-white/5 rounded-xl flex items-center gap-3 group hover:bg-white/10 transition-all">
                          <div className="w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center shrink-0 border border-white/5">
                            {item.isFolder ? <Folder className="w-4 h-4 text-yellow-400" /> : <File className="w-4 h-4 text-purple-400/60" />}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between mb-1">
                              <p className="text-[11px] text-white font-medium truncate">
                                {item.name || 'Unknown Item'}
                              </p>
                              <span className={`text-[9px] font-bold uppercase ${item.status === 'done' ? 'text-emerald-400' :
                                  item.status === 'error' ? 'text-rose-400' :
                                    'text-purple-400'
                                }`}>
                                {item.status === 'done' ? 'Success' :
                                  item.status === 'error' ? (item.error === 'Cancelled' ? 'Cancelled' : (item.error || 'Failed')) :
                                    `${Math.round(item.progress || 0)}%`}
                              </span>
                            </div>
                            <div className="h-1 w-full bg-white/5 rounded-full overflow-hidden mb-1">
                              <motion.div
                                className={`h-full ${item.status === 'error' ? 'bg-red-500' : 'bg-purple-500'}`}
                                animate={{ width: `${Math.min(100, item.progress || 0)}%` }}
                              />
                            </div>
                            {item.status === 'error' && item.error !== 'Cancelled' && (
                              <p className="text-[8px] text-rose-400/80 truncate font-medium">
                                {item.error}
                              </p>
                            )}
                          </div>
                          {(item.status === 'uploading' || item.status === 'pending') && (
                            <button onClick={() => cancelSingleUpload(idx)}
                              className="p-2 text-gray-500 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-all">
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Action Bar (Only if Error) */}
                {!isUploadMinimized && uploadQueue.some(q => q.status === 'error') && (
                  <div className="p-3 bg-red-500/10 border-t border-red-500/20">
                    <p className="text-[10px] text-red-400 text-center font-medium">Some files failed to upload. Check your connection.</p>
                  </div>
                )}
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Confirmation Modal */}
        <AnimatePresence>
          {confirmModal.show && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14, ease: 'easeOut' }}
              className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
              <motion.div initial={{ scale: 0.94, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.94, opacity: 0 }} transition={{ duration: 0.14, ease: 'easeOut' }}
                className="glass-card w-[90vw] sm:max-w-sm p-6 rounded-3xl shadow-2xl border border-white/10 text-center">
                <div className={`w-14 h-14 rounded-2xl mx-auto mb-5 flex items-center justify-center ${confirmModal.isDanger ? 'bg-red-500/10 text-red-400 border border-red-500/20' : 'bg-purple-500/10 text-purple-400 border border-purple-500/20'}`}>
                  {confirmModal.isDanger ? <Trash2 className="w-7 h-7" /> : <Check className="w-7 h-7" />}
                </div>
                <h3 className="text-xl font-bold text-white mb-2 tracking-tight">{confirmModal.title}</h3>
                <p className="text-sm text-gray-400 mb-8 leading-relaxed px-2">{confirmModal.message}</p>
                <div className="flex gap-3">
                  <button onClick={() => setConfirmModal(prev => ({ ...prev, show: false }))}
                    disabled={actionLoading}
                    className="flex-1 py-3 rounded-xl bg-white/5 text-gray-300 hover:bg-white/10 hover:text-white transition-all font-medium border border-white/5 disabled:opacity-50">
                    Cancel
                  </button>
                  <button onClick={async () => {
                    if (actionLoading) return;
                    setActionLoading(true);
                    try {
                      await confirmModal.onConfirm();
                      setConfirmModal(prev => ({ ...prev, show: false }));
                    } catch (e) {
                      console.error(e);
                    } finally {
                      setActionLoading(false);
                    }
                  }}
                    disabled={actionLoading}
                    className={`flex-1 py-3 rounded-xl text-white font-bold transition-all active:scale-95 flex items-center justify-center gap-2 disabled:opacity-50
                    ${confirmModal.isDanger
                        ? 'bg-red-600 hover:bg-red-500'
                        : 'bg-purple-600 hover:bg-purple-500'}`}>
                    {actionLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                    {actionLoading ? 'Processing...' : 'Confirm'}
                  </button>
                </div>
              </motion.div>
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
                ${t.type === 'success' ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400 shadow-emerald-500/10' :
                    t.type === 'error' ? 'bg-rose-500/10 border-rose-500/20 text-rose-400 shadow-rose-500/10' :
                      t.type === 'warning' ? 'bg-amber-500/10 border-amber-500/20 text-amber-400 shadow-amber-500/10' :
                        'bg-indigo-500/10 border-indigo-500/20 text-indigo-400 shadow-indigo-500/10'}`}>

                {/* Animated Background Glow */}
                <div className={`absolute -right-4 -top-4 w-16 h-16 blur-2xl opacity-20 transition-opacity group-hover:opacity-40
                ${t.type === 'success' ? 'bg-emerald-400' :
                    t.type === 'error' ? 'bg-rose-400' :
                      t.type === 'warning' ? 'bg-amber-400' :
                        'bg-indigo-400'}`}
                />

                <div className={`flex-shrink-0 w-10 h-10 rounded-xl flex items-center justify-center border shadow-inner
                ${t.type === 'success' ? 'bg-emerald-500/20 border-emerald-500/30' :
                    t.type === 'error' ? 'bg-rose-500/20 border-rose-500/30' :
                      t.type === 'warning' ? 'bg-amber-500/20 border-amber-500/30' :
                        'bg-indigo-500/20 border-indigo-500/30'}`}>
                  {t.type === 'success' && <CheckCircle className="w-5 h-5" />}
                  {t.type === 'error' && <AlertCircle className="w-5 h-5" />}
                  {t.type === 'warning' && <AlertTriangle className="w-5 h-5" />}
                  {t.type === 'info' && <Info className="w-5 h-5" />}
                </div>

                <div className="flex-1 min-w-0">
                  <p className="text-[13px] font-bold tracking-tight leading-tight mb-0.5 uppercase opacity-50">
                    {t.type}
                  </p>
                  <p className="text-sm font-medium text-white/90 truncate">{t.msg}</p>
                </div>

                <button onClick={() => setToasts(prev => prev.filter(x => x.id !== t.id))}
                  className="p-1 hover:bg-white/5 rounded-lg transition-all opacity-0 group-hover:opacity-100">
                  <X className="w-3.5 h-3.5 text-gray-500" />
                </button>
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
              <motion.div initial={{ scale: 0.92, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.92, opacity: 0 }} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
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
                      <CheckCircle className="w-11 h-11 text-emerald-500" />
                    </div>
                  ) : downloadOutcome === 'error' ? (
                    <div className="w-full h-full rounded-full bg-rose-500/15 border-4 border-rose-500/40 flex items-center justify-center">
                      <AlertCircle className="w-11 h-11 text-rose-500" />
                    </div>
                  ) : downloadProgress === -1 ? (
                    <svg viewBox="0 0 96 96" className="w-full h-full animate-spin" style={{ animationDuration: '1.4s' }}>
                      <circle cx="48" cy="48" r="40" fill="none" stroke="rgba(148,163,184,0.18)" strokeWidth="8" />
                      <circle
                        cx="48" cy="48" r="40"
                        fill="none"
                        stroke="url(#dlGradAdmin)"
                        strokeWidth="8"
                        strokeLinecap="round"
                        strokeDasharray="90 161"
                      />
                      <defs>
                        <linearGradient id="dlGradAdmin" x1="0%" y1="0%" x2="100%" y2="0%">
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
                        stroke="url(#dlGradAdmin)"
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
                        <linearGradient id="dlGradAdmin" x1="0%" y1="0%" x2="100%" y2="0%">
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


        {/* Zip Name Modal */}
        <AnimatePresence>
          {showZipModal && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14, ease: 'easeOut' }}
              className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 backdrop-blur-md p-4"
              onClick={() => setShowZipModal(false)}>
              <motion.div initial={{ scale: 0.94, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.94, opacity: 0 }} transition={{ duration: 0.14, ease: 'easeOut' }}
                onClick={(e) => e.stopPropagation()}
                className="glass-card w-[90vw] sm:max-w-sm p-6 rounded-[32px] shadow-2xl border border-white/10 relative overflow-hidden">

                {/* Decorative background element */}
                <div className="absolute -top-24 -right-24 w-48 h-48 bg-purple-500/10 rounded-full blur-3xl pointer-events-none" />

                <div className="relative">
                  <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-purple-500/20 to-pink-500/10 flex items-center justify-center mb-6 border border-white/10 mx-auto">
                    <Archive className="w-7 h-7 text-purple-400" />
                  </div>

                  <h3 className="text-xl font-bold text-white text-center mb-2 tracking-tight">Name your ZIP file</h3>
                  <p className="text-xs text-gray-500 text-center mb-8 px-4">Enter a name for your compressed archive of {selected.size} items</p>

                  <div className="space-y-4">
                    <div className="relative group">
                      <input
                        autoFocus
                        type="text"
                        value={zipFileName}
                        onChange={(e) => setZipFileName(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && handleBulkDownload(zipFileName)}
                        placeholder="Enter ZIP name..."
                        className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3.5 text-white placeholder-gray-600 focus:outline-none focus:ring-2 focus:ring-purple-500/50 focus:border-purple-500/50 transition-all text-sm font-medium"
                      />
                      <div className="absolute right-4 top-1/2 -translate-y-1/2 text-[10px] font-bold text-gray-600 uppercase group-focus-within:text-purple-500 transition-colors">.zip</div>
                    </div>

                    <div className="flex gap-3 pt-2">
                      <button onClick={() => setShowZipModal(false)}
                        className="flex-1 py-3.5 rounded-2xl bg-white/5 text-gray-400 hover:text-white hover:bg-white/10 transition-all text-xs font-bold uppercase tracking-widest">
                        Cancel
                      </button>
                      <button onClick={() => handleBulkDownload(zipFileName)}
                        className="flex-1 py-3.5 rounded-2xl bg-gradient-to-r from-purple-600 to-pink-600 text-white active:scale-95 transition-all text-xs font-bold uppercase tracking-widest">
                        Download
                      </button>
                    </div>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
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

export default function AdminFilesPage() {
  return (
    <Suspense fallback={
      <div className="flex items-center justify-center min-h-screen bg-[#0a0a0c]">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 border-4 border-purple-500/20 border-t-purple-500 rounded-full animate-spin" />
          <p className="text-gray-400 text-sm animate-pulse">Initializing DriveFlow...</p>
        </div>
      </div>
    }>
      <AdminFilesContent />
    </Suspense>
  );
}
