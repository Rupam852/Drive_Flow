import { Request, Response } from 'express';
import axios from 'axios';
import { Readable } from 'stream';
import multer from 'multer';
const zipLib = require('archiver') as any;
import drive from '../config/googleDrive';
import { FileMetadata } from '../models/FileMetadata';
import { StorageConfig } from '../models/StorageConfig';
import { ActivityLog } from '../models/ActivityLog';
import { User } from '../models/User';
import { getFrontendUrl } from '../utils/frontendUrl';
import { logActivity } from '../utils/logger';
import { AuthRequest } from '../middleware/authMiddleware';
import mongoose from 'mongoose';
import { sendCustomEmail, buildDriveFlowEmailHtml, cleanEmailSubject } from '../utils/mailer';
import {
  isB2Configured,
  getB2PresignedUploadUrl,
  getB2PresignedDownloadUrl,
  uploadBufferToB2,
  getB2ObjectStream,
  deleteB2Object,
} from '../config/backblazeB2';
import {
  redisGet,
  redisSet,
  redisDel,
  getFileCacheVersion,
  invalidateFileCache,
} from '../config/redis';

const DRIVE_FOLDER_ID = process.env.GOOGLE_DRIVE_FOLDER_ID as string;
const B2_ROOT_ID = 'B2_ROOT';
const B2_QUOTA_BYTES = 10 * 1024 * 1024 * 1024; // 10 GB free tier

const DEFAULT_FILES_NOTICE = 'New semester notes & lab assignments are updated here regularly.';

const getOrCreateStorageConfig = async () => {
  const cached = await redisGet<{
    adminDefaultStorage: 'b2' | 'gdrive';
    userStorageVisibility: 'b2' | 'gdrive' | 'both';
    filesNoticeEnabled: boolean;
    filesNoticeText: string;
  }>('storage_config');
  if (cached) return cached;

  let config = await StorageConfig.findOne();
  if (!config) {
    config = await StorageConfig.create({
      adminDefaultStorage: 'b2',
      userStorageVisibility: 'both',
      filesNoticeEnabled: true,
      filesNoticeText: DEFAULT_FILES_NOTICE,
    });
  }
  const plain = {
    adminDefaultStorage: config.adminDefaultStorage,
    userStorageVisibility: config.userStorageVisibility,
    filesNoticeEnabled: typeof config.filesNoticeEnabled === 'boolean' ? config.filesNoticeEnabled : true,
    filesNoticeText: typeof config.filesNoticeText === 'string' ? config.filesNoticeText : DEFAULT_FILES_NOTICE,
  };
  await redisSet('storage_config', plain, 300);
  return plain;
};

// Use memory storage so we can stream to Drive
export const upload = multer({ storage: multer.memoryStorage() });

// Helper to buffer → Readable stream
const bufferToStream = (buffer: Buffer) => {
  const readable = new Readable();
  readable.push(buffer);
  readable.push(null);
  return readable;
};

/**
 * Helper to verify that a file/folder exists in the DB, and prevents non-admins
 * from accessing/downloading/manipulating hidden files (isHidden = true).
 * Returns the file metadata document if allowed, or throws a detailed error.
 */
const verifyFileAccess = async (fileId: string, req: Request): Promise<any> => {
  // Failsafe for Root folder
  if (fileId === DRIVE_FOLDER_ID || fileId === 'ROOT') {
    return { fileId: DRIVE_FOLDER_ID, name: 'Root', type: 'application/vnd.google-apps.folder', isHidden: false, storageProvider: 'gdrive' };
  }
  if (fileId === B2_ROOT_ID) {
    return { fileId: B2_ROOT_ID, name: 'Backblaze B2 Root', type: 'application/vnd.google-apps.folder', isHidden: false, storageProvider: 'b2' };
  }

  const meta = await FileMetadata.findOne({ fileId, status: 'active' });
  if (!meta) {
    throw new Error('File not found or unauthorized access');
  }

  const isAdmin = (req as any).user?.role === 'admin';
  if (meta.isHidden && !isAdmin) {
    throw new Error('Access denied: File is hidden by administrator');
  }

  return meta;
};

// Helper to calculate folder sizes in O(N) memory with a 10s TTL cache to eliminate DB lag
let folderSizeCache: { computeSize: (folderId: string) => number; timestamp: number } | null = null;
const CACHE_TTL_MS = 10000;

const createFolderSizeCalculator = async () => {
  const now = Date.now();
  if (folderSizeCache && (now - folderSizeCache.timestamp < CACHE_TTL_MS)) {
    return folderSizeCache.computeSize;
  }

  const allFiles = await FileMetadata.find({ status: 'active' }, 'fileId parentId size type').lean();
  
  const childrenMap: Record<string, any[]> = {};
  for (const f of allFiles) {
    if (!f.parentId) continue;
    if (!childrenMap[f.parentId]) childrenMap[f.parentId] = [];
    childrenMap[f.parentId].push(f);
  }

  const sizesMap: Record<string, number> = {};

  const computeSize = (folderId: string): number => {
    if (sizesMap[folderId] !== undefined) return sizesMap[folderId];
    let total = 0;
    const children = childrenMap[folderId] || [];
    for (const child of children) {
      if (child.type === 'application/vnd.google-apps.folder' || child.type === 'folder') {
        total += computeSize(child.fileId);
      } else {
        total += (child.size || 0);
      }
    }
    sizesMap[folderId] = total;
    return total;
  };

  folderSizeCache = { computeSize, timestamp: now };
  return computeSize;
};



// @desc  List all files/folders
// @route GET /api/files?parentId=xxx&provider=b2|gdrive|all
export const listFiles = async (req: Request, res: Response) => {
  try {
    const isAdmin = (req as any).user?.role === 'admin';
    let provider = (req.query.provider as string) || '';
    if (!provider) {
      const cfg = await getOrCreateStorageConfig();
      provider = isAdmin
        ? cfg.adminDefaultStorage
        : cfg.userStorageVisibility === 'both'
          ? 'all'
          : cfg.userStorageVisibility;
    }

    let rawParentId = (req.query.parentId as string) || '';
    const isRootRequest =
      !rawParentId ||
      rawParentId === 'undefined' ||
      rawParentId === 'null' ||
      rawParentId === 'ROOT' ||
      rawParentId === B2_ROOT_ID ||
      rawParentId === DRIVE_FOLDER_ID ||
      rawParentId.trim() === '';

    let parentId = rawParentId.replace(/['"]/g, '').trim();
    if (!parentId || parentId === 'undefined' || parentId === 'null' || parentId === 'ROOT') {
      parentId = provider === 'b2' ? B2_ROOT_ID : DRIVE_FOLDER_ID;
    }

    const cacheVer = await getFileCacheVersion();
    const listCacheKey = `files:v${cacheVer}:${provider}:${isAdmin ? 'admin' : 'user'}:${parentId}`;
    const cachedFiles = await redisGet<any[]>(listCacheKey);
    if (cachedFiles) {
      res.json(cachedFiles);
      return;
    }

    const mapDbItems = (dbFiles: any[], prov: 'b2' | 'gdrive') =>
      dbFiles.map((f) => ({
        id: f.fileId,
        name: f.name,
        mimeType: f.type,
        size: f.size?.toString() || '0',
        modifiedTime: f.updatedAt
          ? f.updatedAt.toISOString()
          : f.createdAt
            ? f.createdAt.toISOString()
            : new Date().toISOString(),
        webViewLink: f.webViewLink || '',
        storageProvider: f.storageProvider || prov,
      }));

    const listGdriveFolder = async (gParentId: string) => {
      try {
        const driveRes = await drive.files.list({
          q: `'${gParentId}' in parents and trashed = false`,
          fields: 'files(id, name, mimeType, size, createdTime, modifiedTime, webViewLink)',
          orderBy: 'folder,name',
        });
        return (driveRes.data.files || []).map((f) => ({ ...f, storageProvider: 'gdrive' }));
      } catch (driveError) {
        console.error('[listFiles] Google Drive list failed, falling back to local DB cache:', (driveError as Error).message);
        const dbFiles = await FileMetadata.find({
          parentId: gParentId,
          status: 'active',
          storageProvider: { $ne: 'b2' },
        }).lean();
        return mapDbItems(dbFiles, 'gdrive');
      }
    };

    const listB2Folder = async (bParentId: string) => {
      const dbFiles = await FileMetadata.find({
        parentId: bParentId,
        storageProvider: 'b2',
        status: 'active',
      }).lean();
      return mapDbItems(dbFiles, 'b2');
    };

    console.log(`[listFiles] parentId=${parentId}, provider=${provider}, isRoot=${isRootRequest}`);
    let files: any[] = [];

    if (isRootRequest) {
      if (provider === 'b2') {
        files = await listB2Folder(B2_ROOT_ID);
      } else if (provider === 'all') {
        const [b2Files, gdriveFiles] = await Promise.all([
          listB2Folder(B2_ROOT_ID),
          listGdriveFolder(DRIVE_FOLDER_ID),
        ]);
        files = [...b2Files, ...gdriveFiles];
      } else {
        files = await listGdriveFolder(DRIVE_FOLDER_ID);
      }
    } else {
      // Specific subfolder: check whether it belongs to B2 or Google Drive
      const parentMeta = parentId.startsWith('b2')
        ? { storageProvider: 'b2' }
        : await FileMetadata.findOne({ fileId: parentId }, 'storageProvider').lean();

      if (parentMeta?.storageProvider === 'b2') {
        files = await listB2Folder(parentId);
      } else {
        files = await listGdriveFolder(parentId);
      }
    }

    // Sort: Folders first, then Natural Sort by name
    files.sort((a, b) => {
      const aIsFolder = a.mimeType === 'application/vnd.google-apps.folder';
      const bIsFolder = b.mimeType === 'application/vnd.google-apps.folder';
      if (aIsFolder && !bIsFolder) return -1;
      if (!aIsFolder && bIsFolder) return 1;
      return (a.name || '').localeCompare(b.name || '', undefined, { numeric: true, sensitivity: 'base' });
    });

    // Fetch hidden status from DB for all files in this folder
    const fileIds = files.map(f => f.id).filter(Boolean) as string[];
    const hiddenMetas = await FileMetadata.find(
      { fileId: { $in: fileIds }, isHidden: true },
      'fileId isHidden'
    ).lean();
    const hiddenSet = new Set(hiddenMetas.map(m => m.fileId));

    // Fast memory-based folder size calculation
    const getFolderSize = await createFolderSizeCalculator();

    const filesWithFolderSizes = files
      .filter(file => {
        // Non-admin: skip hidden files
        if (!isAdmin && hiddenSet.has(file.id!)) return false;
        return true;
      })
      .map((file) => {
        let sized: any = file;
        if (file.mimeType === 'application/vnd.google-apps.folder') {
          const folderSize = getFolderSize(file.id!);
          sized = { ...file, size: folderSize.toString() };
        }
        // Attach isHidden flag for admin UI
        if (isAdmin) {
          sized = { ...sized, isHidden: hiddenSet.has(file.id!) };
        }
        return sized;
      });

    await redisSet(listCacheKey, filesWithFolderSizes, 120);
    res.json(filesWithFolderSizes);
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

// @desc  Upload a file
// @route POST /api/files/upload
export const uploadFile = async (req: AuthRequest, res: Response) => {
  try {
    if (!req.file) {
      res.status(400).json({ message: 'No file uploaded' });
      return;
    }
    const requestedProvider = (req.body.provider as string) || '';
    let parentId = (req.body.parentId as string) || (requestedProvider === 'b2' ? B2_ROOT_ID : DRIVE_FOLDER_ID);
    if (parentId === 'ROOT') parentId = requestedProvider === 'b2' ? B2_ROOT_ID : DRIVE_FOLDER_ID;

    // Verify parent folder access
    const parentMeta = await verifyFileAccess(parentId, req);
    const useB2 = requestedProvider === 'b2' || parentId === B2_ROOT_ID || parentMeta?.storageProvider === 'b2';

    if (useB2) {
      const fileId = `b2_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const safeName = req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
      const b2Key = `files/${fileId}_${safeName}`;
      await uploadBufferToB2(b2Key, req.file.buffer, req.file.mimetype);

      await FileMetadata.create({
        fileId,
        name: req.file.originalname,
        type: req.file.mimetype || 'application/octet-stream',
        size: req.file.size || req.file.buffer.length,
        ownerUserId: req.user?._id,
        parentId: parentId === DRIVE_FOLDER_ID ? B2_ROOT_ID : parentId,
        rootId: B2_ROOT_ID,
        storageProvider: 'b2',
        b2Key,
        status: 'active',
        webViewLink: '',
      });

      await invalidateFileCache();
      await logActivity((req as any).user?._id, 'upload', `Uploaded file to Backblaze B2: ${req.file.originalname}`);
      res.status(201).json({
        id: fileId,
        name: req.file.originalname,
        mimeType: req.file.mimetype,
        size: String(req.file.size || req.file.buffer.length),
        storageProvider: 'b2',
      });
      return;
    }

    const response = await drive.files.create({
      requestBody: {
        name: req.file.originalname,
        parents: [parentId],
      },
      media: {
        mimeType: req.file.mimetype,
        body: bufferToStream(req.file.buffer),
      },
      fields: 'id, name, mimeType, size, webViewLink',
    });

    await FileMetadata.create({
      fileId: response.data.id ?? '',
      name: response.data.name ?? 'Untitled',
      type: response.data.mimeType ?? 'application/octet-stream',
      size: Number(response.data.size ?? 0),
      ownerUserId: req.user?._id,
      parentId,
      rootId: DRIVE_FOLDER_ID,
      storageProvider: 'gdrive',
      status: 'active',
      webViewLink: response.data.webViewLink ?? '',
    });

    await invalidateFileCache();
    await logActivity((req as any).user?._id, 'upload', `Uploaded file: ${req.file?.originalname}`);

    res.status(201).json({ ...response.data, storageProvider: 'gdrive' });
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

// @desc  Create a folder
// @route POST /api/files/folder
export const createFolder = async (req: AuthRequest, res: Response) => {
  try {
    let { name, parentId, provider } = req.body;
    let parent = parentId || (provider === 'b2' ? B2_ROOT_ID : DRIVE_FOLDER_ID);
    if (parent === 'ROOT') parent = provider === 'b2' ? B2_ROOT_ID : DRIVE_FOLDER_ID;

    // Verify parent folder access
    const parentMeta = await verifyFileAccess(parent, req);
    const useB2 = provider === 'b2' || parent === B2_ROOT_ID || parentMeta?.storageProvider === 'b2';

    if (useB2) {
      const folderId = `b2folder_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const finalParent = parent === DRIVE_FOLDER_ID ? B2_ROOT_ID : parent;
      await FileMetadata.create({
        fileId: folderId,
        name: name || 'Untitled Folder',
        type: 'application/vnd.google-apps.folder',
        ownerUserId: req.user?._id,
        parentId: finalParent,
        rootId: B2_ROOT_ID,
        storageProvider: 'b2',
        status: 'active',
      });

      await invalidateFileCache();
      await logActivity((req as any).user?._id, 'create_folder', `Created B2 folder: ${name}`);
      res.status(201).json({
        id: folderId,
        name: name || 'Untitled Folder',
        mimeType: 'application/vnd.google-apps.folder',
        storageProvider: 'b2',
      });
      return;
    }

    const response = await drive.files.create({
      requestBody: {
        name,
        mimeType: 'application/vnd.google-apps.folder',
        parents: [parent],
      },
      fields: 'id, name, mimeType',
    });

    await FileMetadata.create({
      fileId: response.data.id ?? '',
      name: response.data.name ?? 'Untitled Folder',
      type: 'application/vnd.google-apps.folder',
      ownerUserId: req.user?._id,
      parentId: parent,
      rootId: DRIVE_FOLDER_ID,
      storageProvider: 'gdrive',
      status: 'active',
    });

    await invalidateFileCache();
    await logActivity((req as any).user?._id, 'create_folder', `Created folder: ${name}`);

    res.status(201).json({ ...response.data, storageProvider: 'gdrive' });
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

// @desc  Create a Google Doc
// @route POST /api/files/doc
export const createDoc = async (req: AuthRequest, res: Response) => {
  try {
    let { name, parentId } = req.body;
    let parent = parentId || DRIVE_FOLDER_ID;
    if (parent === 'ROOT') parent = DRIVE_FOLDER_ID;

    // Verify parent folder access
    await verifyFileAccess(parent, req);

    const response = await drive.files.create({
      requestBody: {
        name,
        mimeType: 'application/vnd.google-apps.document',
        parents: [parent],
      },
      fields: 'id, name, mimeType, webViewLink',
    });

    await FileMetadata.create({
      fileId: response.data.id ?? '',
      name: response.data.name ?? 'Untitled Document',
      type: 'application/vnd.google-apps.document',
      ownerUserId: req.user?._id,
      parentId: parent,
      rootId: DRIVE_FOLDER_ID,
      status: 'active',
      webViewLink: response.data.webViewLink ?? '',
    });

    await invalidateFileCache();
    await logActivity((req as any).user?._id, 'create_doc', `Created document: ${response.data.name ?? name}`);

    res.status(201).json(response.data);
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

// @desc  Rename a file/folder
// @route PUT /api/files/:id/rename
export const renameFile = async (req: Request, res: Response) => {
  try {
    const { name } = req.body;
    const fileId = req.params['id'] as string;
    
    // Verify file exists in DB and user is authorized (not hidden if non-admin)
    const oldMeta = await verifyFileAccess(fileId, req);
    const oldName = oldMeta.name;

    if (oldMeta.storageProvider === 'b2') {
      await FileMetadata.findOneAndUpdate({ fileId }, { name });
      await invalidateFileCache();
      await logActivity((req as any).user?._id, 'rename', `Renamed item: "${oldName}" to "${name}"`);
      res.json({ id: fileId, name });
      return;
    }

    const response = await (drive.files.update as any)({
      fileId,
      requestBody: { name },
      fields: 'id, name',
    });
    await FileMetadata.findOneAndUpdate({ fileId }, { name });
    await invalidateFileCache();
    await logActivity((req as any).user?._id, 'rename', `Renamed item: "${oldName}" to "${name}"`);
    res.json(response.data);
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

// @desc  Move file(s) to another folder
// @route PUT /api/files/move
export const moveFiles = async (req: Request, res: Response) => {
  try {
    const { fileIds, targetParentId, newParentId } = req.body;
    let rawTargetId = targetParentId || newParentId;
    const isRootTarget = !rawTargetId || rawTargetId === 'ROOT' || rawTargetId === 'root' || rawTargetId === 'null' || rawTargetId === 'undefined';

    let targetId = isRootTarget ? DRIVE_FOLDER_ID : rawTargetId;
    if (!isRootTarget) {
      await verifyFileAccess(targetId, req);
    }

    const results = [];

    for (const fileId of fileIds as string[]) {
      // Verify source file access
      const srcMeta = await verifyFileAccess(fileId, req);

      if (srcMeta.storageProvider === 'b2') {
        const b2Target = isRootTarget ? B2_ROOT_ID : targetId;
        await FileMetadata.findOneAndUpdate({ fileId }, { parentId: b2Target });
        results.push({ id: fileId, parents: [b2Target] });
        continue;
      }

      const gdriveTarget = isRootTarget ? DRIVE_FOLDER_ID : targetId;
      const fileData = await (drive.files.get as any)({ fileId, fields: 'parents' });
      const previousParents = ((fileData.data.parents as string[]) || []).join(',');

      const response = await (drive.files.update as any)({
        fileId,
        addParents: gdriveTarget,
        removeParents: previousParents,
        fields: 'id, parents',
      });
      await FileMetadata.findOneAndUpdate({ fileId }, { parentId: gdriveTarget });
      results.push(response.data);
    }

    const targetFolder = !isRootTarget ? await FileMetadata.findOne({ fileId: targetId }, 'name') : null;
    const targetName = isRootTarget ? 'Root' : (targetFolder ? targetFolder.name : 'Folder');
    const filesToMove = await FileMetadata.find({ fileId: { $in: fileIds } }, 'name');
    const fileNames = filesToMove.map(f => `"${f.name}"`).join(', ');

    await invalidateFileCache();
    await logActivity((req as any).user?._id, 'move', `Moved ${fileIds.length} items (${fileNames}) to "${targetName}"`);
    res.json(results);
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

// Helper to recursively get all child file IDs
const getAllChildIds = async (folderIds: string[]): Promise<string[]> => {
  let allIds: string[] = [];
  let currentFolders = folderIds;

  while (currentFolders.length > 0) {
    const children = await FileMetadata.find({ parentId: { $in: currentFolders } });
    if (children.length === 0) break;
    
    const childIds = children.map(c => c.fileId);
    allIds = [...allIds, ...childIds];
    
    // Only continue with folders for next level
    currentFolders = children
      .filter(c => c.type === 'folder' || c.type === 'application/vnd.google-apps.folder')
      .map(c => c.fileId);
  }
  return allIds;
};

// @desc  Trash files (Soft delete)
export const trashFiles = async (req: Request, res: Response) => {
  try {
    const { fileIds } = req.body;
    if (!fileIds || !Array.isArray(fileIds)) {
      res.status(400).json({ message: 'Invalid request' });
      return;
    }

    // Verify file access for each requested ID
    const metas: any[] = [];
    for (const id of fileIds) {
      metas.push(await verifyFileAccess(id, req));
    }

    // Get all children recursively if any of these are folders
    const allNestedIds = await getAllChildIds(fileIds);
    const idsToUpdate = [...fileIds, ...allNestedIds];

    const filesToTrash = await FileMetadata.find({ fileId: { $in: fileIds } }, 'name');
    const fileNames = filesToTrash.map(f => `"${f.name}"`).join(', ');

    for (const meta of metas) {
      if (meta.storageProvider !== 'b2') {
        await drive.files.update({ fileId: meta.fileId, requestBody: { trashed: true } });
      }
    }
    
    // Update metadata for everything
    await FileMetadata.updateMany(
      { fileId: { $in: idsToUpdate } },
      { status: 'trashed' }
    );

    await invalidateFileCache();
    await logActivity((req as any).user?._id, 'trash', `Moved ${fileIds.length} items (${fileNames}) to trash`);
    res.json({ message: 'Items moved to trash' });
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

// @desc  Download a file or folder (ZIP)
// @route GET /api/files/:id/download
export const downloadFile = async (req: Request, res: Response) => {
  try {
    const fileId = req.params['id'] as string;
    
    // Verify file exists and is authorized for this user
    const accessMeta = await verifyFileAccess(fileId, req);

    const isInline = req.query['inline'] === 'true';

    if (accessMeta.storageProvider === 'b2') {
      const isFolder = accessMeta.type === 'application/vnd.google-apps.folder' || accessMeta.type === 'folder';
      const actionType = isInline ? 'preview' : 'download';
      const actionDesc = isInline ? `Previewed B2 File: ${accessMeta.name}` : `Downloaded B2 ${isFolder ? 'Folder ZIP' : 'File'}: ${accessMeta.name}`;
      logActivity((req as any).user?._id, actionType, actionDesc).catch(console.error);

      if (isFolder) {
        const archive = zipLib('zip', { zlib: { level: 1 } });
        res.setHeader('Content-Disposition', `attachment; filename="${accessMeta.name}.zip"`);
        res.setHeader('Content-Type', 'application/zip');
        archive.pipe(res);

        const addB2FolderToZip = async (fId: string, zip: any, folderPath: string) => {
          const items = await FileMetadata.find({ parentId: fId, status: 'active' });
          const folders = items.filter(i => i.type === 'application/vnd.google-apps.folder' || i.type === 'folder');
          const files = items.filter(i => i.type !== 'application/vnd.google-apps.folder' && i.type !== 'folder' && i.b2Key);

          for (let i = 0; i < files.length; i += 5) {
            const batch = files.slice(i, i + 5);
            const streams = await Promise.all(
              batch.map(async (item) => {
                try {
                  return { stream: await getB2ObjectStream(item.b2Key!), name: folderPath + item.name };
                } catch (err) {
                  console.error(`Error adding B2 file ${item.fileId} to ZIP:`, err);
                  return null;
                }
              })
            );
            for (const entry of streams) {
              if (entry) zip.append(entry.stream, { name: entry.name });
            }
          }

          for (const folder of folders) {
            await addB2FolderToZip(folder.fileId, zip, folderPath + folder.name + '/');
          }
        };

        await addB2FolderToZip(fileId, archive, '');
        await archive.finalize();
        return;
      }

      if (!accessMeta.b2Key) {
        res.status(404).json({ message: 'B2 object key missing' });
        return;
      }

      if (req.query.redirect === 'true' || isInline) {
        const presignedUrl = await getB2PresignedDownloadUrl(
          accessMeta.b2Key,
          accessMeta.name,
          accessMeta.type || 'application/octet-stream',
          isInline
        );
        res.redirect(302, presignedUrl);
        return;
      }

      const b2Stream = await getB2ObjectStream(accessMeta.b2Key);
      const safeName = encodeURIComponent(accessMeta.name);
      const disposition = isInline ? 'inline' : `attachment; filename="${safeName}"; filename*=UTF-8''${safeName}`;
      res.setHeader('Content-Disposition', disposition);
      res.setHeader('Content-Type', accessMeta.type || 'application/octet-stream');
      if (isInline) {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
      }
      b2Stream.on('error', (err: any) => {
        console.error('B2 download stream error:', err);
        if (!res.headersSent) res.status(500).send('Download failed');
      }).pipe(res);
      return;
    }

    const meta = await drive.files.get({ fileId, fields: 'id, name, mimeType' });

    const isFolder = meta.data.mimeType === 'application/vnd.google-apps.folder';
    const actionType = isInline ? 'preview' : 'download';
    const actionDesc = isInline ? `Previewed File: ${meta.data.name}` : `Downloaded ${isFolder ? 'Folder ZIP' : 'File'}: ${meta.data.name}`;

    // Non-blocking log: fire-and-forget so file streaming starts immediately with 0ms DB latency
    logActivity((req as any).user?._id, actionType, actionDesc).catch(console.error);

    if (meta.data.mimeType === 'application/vnd.google-apps.folder') {
      // Handle Folder ZIP with fast level 1 compression + 5x parallel stream fetching
      const archive = zipLib('zip', { zlib: { level: 1 } });
      res.setHeader('Content-Disposition', `attachment; filename="${meta.data.name}.zip"`);
      res.setHeader('Content-Type', 'application/zip');
      
      archive.pipe(res);

      const addFolderToZip = async (fId: string, zip: any, folderPath: string) => {
        const items = await FileMetadata.find({ parentId: fId, status: 'active' });
        const folders = items.filter(i => i.type === 'application/vnd.google-apps.folder' || i.type === 'folder');
        const files = items.filter(i => i.type !== 'application/vnd.google-apps.folder' && i.type !== 'folder');

        for (let i = 0; i < files.length; i += 5) {
          const batch = files.slice(i, i + 5);
          const streams = await Promise.all(
            batch.map(async (item) => {
              const itemPath = folderPath + item.name;
              try {
                const isGoogleDoc = item.type?.startsWith('application/vnd.google-apps.');
                if (isGoogleDoc) {
                  const exportRes: any = await drive.files.export(
                    { fileId: item.fileId, mimeType: 'application/pdf' },
                    { responseType: 'stream' } as any
                  );
                  return { stream: exportRes.data, name: itemPath + '.pdf' };
                } else {
                  const downRes: any = await drive.files.get(
                    { fileId: item.fileId, alt: 'media' },
                    { responseType: 'stream' } as any
                  );
                  return { stream: downRes.data, name: itemPath };
                }
              } catch (err) {
                console.error(`Error adding file ${item.fileId} to ZIP:`, err);
                return null;
              }
            })
          );
          for (const entry of streams) {
            if (entry) zip.append(entry.stream, { name: entry.name });
          }
        }

        for (const folder of folders) {
          await addFolderToZip(folder.fileId, zip, folderPath + folder.name + '/');
        }
      };

      await addFolderToZip(fileId, archive, '');
      await archive.finalize();

    } else {
      // Handle single file
      const isGoogleDoc = meta.data.mimeType?.startsWith('application/vnd.google-apps.');
      if (isGoogleDoc) {
        const format = req.query.format as string || 'pdf';
        let exportMime = 'application/pdf';
        let ext = '.pdf';

        if (meta.data.mimeType === 'application/vnd.google-apps.document') {
          if (format === 'docx') {
            exportMime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
            ext = '.docx';
          }
        } else if (meta.data.mimeType === 'application/vnd.google-apps.spreadsheet') {
          if (format !== 'pdf') {
            exportMime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
            ext = '.xlsx';
          }
        } else if (meta.data.mimeType === 'application/vnd.google-apps.presentation') {
          if (format !== 'pdf') {
            exportMime = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
            ext = '.pptx';
          }
        }

        const response: any = await drive.files.export(
          { fileId, mimeType: exportMime },
          { responseType: 'stream' } as any
        );
        
        let safeName = encodeURIComponent(meta.data.name || 'file');
        // Remove existing extension if we are adding a new one
        if (safeName.toLowerCase().endsWith('.docx') || safeName.toLowerCase().endsWith('.xlsx') || safeName.toLowerCase().endsWith('.pptx') || safeName.toLowerCase().endsWith('.pdf')) {
          safeName = safeName.substring(0, safeName.lastIndexOf('.'));
        }

        const isInline = req.query.inline === 'true';
        const disposition = isInline ? 'inline' : `attachment; filename="${safeName}${ext}"; filename*=UTF-8''${safeName}${ext}`;

        res.setHeader('Content-Disposition', disposition);
        res.setHeader('Content-Type', exportMime);
        if (isInline) {
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          res.setHeader('Pragma', 'no-cache');
          res.setHeader('Expires', '0');
        }
        
        response.data.on('error', (err: any) => {
          console.error('Export stream error:', err);
          if (!res.headersSent) res.status(500).send('Download failed');
        }).pipe(res);
      } else {
        const format = req.query.format as string;
        const isConvertible = 
          meta.data.mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
          meta.data.mimeType === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
          meta.data.mimeType === 'application/vnd.openxmlformats-officedocument.presentationml.presentation';

        if (format === 'pdf' && isConvertible) {
          try {
            const tempCopy = await drive.files.copy({
              fileId,
              requestBody: {
                name: `TEMP_CONV_${Date.now()}`,
                mimeType: meta.data.mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' 
                  ? 'application/vnd.google-apps.document' 
                  : meta.data.mimeType === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
                  ? 'application/vnd.google-apps.spreadsheet'
                  : 'application/vnd.google-apps.presentation'
              }
            });

            if (tempCopy.data.id) {
              const exportRes: any = await drive.files.export(
                { fileId: tempCopy.data.id, mimeType: 'application/pdf' },
                { responseType: 'stream' } as any
              );

              let fileName = meta.data.name || 'file';
              if (fileName.toLowerCase().endsWith('.docx') || fileName.toLowerCase().endsWith('.xlsx') || fileName.toLowerCase().endsWith('.pptx')) {
                fileName = fileName.substring(0, fileName.lastIndexOf('.'));
              }
              const safeName = encodeURIComponent(fileName);
              const isInline = req.query.inline === 'true';
              const disposition = isInline ? 'inline' : `attachment; filename="${safeName}.pdf"; filename*=UTF-8''${safeName}.pdf`;

              res.setHeader('Content-Disposition', disposition);
              res.setHeader('Content-Type', 'application/pdf');
              if (isInline) {
                res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
                res.setHeader('Pragma', 'no-cache');
                res.setHeader('Expires', '0');
              }

              exportRes.data.on('end', async () => {
                try { await drive.files.delete({ fileId: tempCopy.data.id! }); } catch (e) { console.error('Cleanup error:', e); }
              });

              exportRes.data.pipe(res);
              return;
            }
          } catch (e) {
            console.error('PDF Conversion error:', e);
          }
        }

        const response: any = await drive.files.get(
          { fileId, alt: 'media' },
          { responseType: 'stream' } as any
        );
        
        let fileName = meta.data.name || 'file';
        const mimeType = meta.data.mimeType || 'application/octet-stream';

        // Add extension if missing
        const extMap: any = {
          'image/jpeg': '.jpg', 'image/png': '.png', 'image/gif': '.gif',
          'application/pdf': '.pdf', 'application/zip': '.zip',
          'text/plain': '.txt', 'video/mp4': '.mp4',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx'
        };

        const hasExt = fileName.includes('.');
        if (!hasExt && extMap[mimeType]) {
          fileName += extMap[mimeType];
        }

        // Use URI encoding for filename to support spaces and special chars
        const safeName = encodeURIComponent(fileName);
        const isInline = req.query.inline === 'true';
        const disposition = isInline ? 'inline' : `attachment; filename="${safeName}"; filename*=UTF-8''${safeName}`;

        res.setHeader('Content-Disposition', disposition);
        res.setHeader('Content-Type', mimeType);
        if (isInline) {
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          res.setHeader('Pragma', 'no-cache');
          res.setHeader('Expires', '0');
        }
        
        response.data.on('error', (err: any) => {
          console.error('Download stream error:', err);
          if (!res.headersSent) res.status(500).send('Download failed');
        }).pipe(res);
      }
    }
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

// @desc  Get drive storage stats
// @route GET /api/files/stats?provider=b2|gdrive|all
export const getDriveStats = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?._id;
    const isAdmin = (req as any).user?.role === 'admin';

    let provider = (req.query.provider as string) || '';
    if (!provider) {
      const cfg = await getOrCreateStorageConfig();
      provider = isAdmin
        ? cfg.adminDefaultStorage
        : cfg.userStorageVisibility === 'both'
          ? 'all'
          : cfg.userStorageVisibility;
    }

    const isDeepClean = req.query.cleanup === 'true';
    const cacheVer = await getFileCacheVersion();
    const statsCacheKey = `stats:v${cacheVer}:${provider}:${isAdmin ? 'admin' : 'user'}`;
    if (!isDeepClean) {
      const cachedStats = await redisGet<any>(statsCacheKey);
      if (cachedStats) {
        res.json(cachedStats);
        return;
      }
    } else {
      await invalidateFileCache();
    }

    // Only sync Google Drive if provider includes gdrive
    if (provider !== 'b2') {
      if (req.query.cleanup === 'true') {
        console.log('[getDriveStats] Performing Deep Clean...');
        await FileMetadata.deleteMany({ rootId: DRIVE_FOLDER_ID });
      }

      const syncDriveData = async (parentId: string, userId: string, rootId: string) => {
        try {
          const driveRes = await drive.files.list({
            q: `'${parentId}' in parents`,
            fields: 'files(id, name, mimeType, size, webViewLink, trashed)',
          });

          const driveFiles = driveRes.data.files || [];
          const driveFileIds = driveFiles.map(f => f.id).filter((id): id is string => !!id);

          const trashedFromDrive = await FileMetadata.find(
            { parentId: String(parentId), status: 'active', storageProvider: { $ne: 'b2' }, fileId: { $nin: driveFileIds } },
            'fileId type'
          );

          if (trashedFromDrive.length > 0) {
            const trashedIds = trashedFromDrive.map(f => f.fileId);
            const nestedIds = await getAllChildIds(trashedIds);
            const allToTrash = [...trashedIds, ...nestedIds];

            await FileMetadata.updateMany(
              { fileId: { $in: allToTrash } },
              { status: 'trashed' }
            );
          }

          for (const file of driveFiles) {
            await FileMetadata.findOneAndUpdate(
              { fileId: file.id },
              {
                fileId: file.id,
                name: file.name,
                type: file.mimeType,
                size: file.size ? parseInt(file.size) : 0,
                parentId: parentId,
                rootId: rootId,
                storageProvider: 'gdrive',
                ownerUserId: new mongoose.Types.ObjectId(userId),
                status: file.trashed ? 'trashed' : 'active',
                webViewLink: file.webViewLink || ''
              },
              { upsert: true }
            );

            if (file.mimeType === 'application/vnd.google-apps.folder') {
              await syncDriveData(file.id!, userId, rootId);
            }
          }
        } catch (error) {
          console.error('Sync error:', error);
        }
      };

      if (req.query.cleanup === 'true') {
        console.log('[getDriveStats] Awaiting deep clean synchronization...');
        await syncDriveData(DRIVE_FOLDER_ID, userId, DRIVE_FOLDER_ID);
      } else {
        syncDriveData(DRIVE_FOLDER_ID, userId, DRIVE_FOLDER_ID).catch(err => console.error("Background sync failed", err));
      }
    }

    const rootFilter =
      provider === 'b2'
        ? B2_ROOT_ID
        : provider === 'all'
          ? { $in: [DRIVE_FOLDER_ID, B2_ROOT_ID] }
          : DRIVE_FOLDER_ID;

    const statsMatch: any = {
      rootId: rootFilter,
      status: 'active',
      type: { $nin: ['application/vnd.google-apps.folder', 'folder'] }
    };
    if (!isAdmin) {
      statsMatch.isHidden = { $ne: true };
    }

    const statsResult = await FileMetadata.aggregate([
      { $match: statsMatch },
      { $group: { _id: null, totalSize: { $sum: '$size' } } }
    ]);
    const usedBytes = statsResult.length > 0 ? statsResult[0].totalSize : 0;

    const limitBytes =
      provider === 'b2'
        ? B2_QUOTA_BYTES
        : provider === 'all'
          ? 5368709120 + B2_QUOTA_BYTES
          : 5368709120;

    const fileCountQuery: any = {
      rootId: rootFilter,
      status: 'active',
      type: { $ne: 'application/vnd.google-apps.folder' }
    };
    if (!isAdmin) {
      fileCountQuery.isHidden = { $ne: true };
    }

    const totalFiles = await FileMetadata.countDocuments(fileCountQuery);

    const folderCountQuery: any = {
      status: 'active',
      type: 'application/vnd.google-apps.folder',
      parentId: rootFilter
    };
    if (!isAdmin) {
      folderCountQuery.isHidden = { $ne: true };
    }

    const totalFolders = await FileMetadata.countDocuments(folderCountQuery);

    const typeBreakdownMatch: any = {
      rootId: rootFilter,
      status: 'active',
      type: { $nin: ['application/vnd.google-apps.folder', 'folder'] }
    };
    if (!isAdmin) {
      typeBreakdownMatch.isHidden = { $ne: true };
    }

    const typesRes = await FileMetadata.aggregate([
      { $match: typeBreakdownMatch },
      { $group: { _id: '$type', count: { $sum: 1 } } },
      { $sort: { count: -1 } }
    ]);

    const statsPayload = {
      used: usedBytes.toString(),
      limit: limitBytes.toString(),
      totalFiles,
      totalFolders,
      types: typesRes,
      provider,
    };
    await redisSet(statsCacheKey, statsPayload, 120);
    res.json(statsPayload);
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

// @desc  Bulk download multiple files as ZIP
// @route POST /api/files/bulk-download
export const bulkDownload = async (req: Request, res: Response) => {
  try {
    // Support both POST (body) and GET (query params) - GET is used by Android app
    let fileIds: string[] | undefined =
      req.body?.fileIds ||
      (req.query.fileIds ? (req.query.fileIds as string).split(',') : undefined);

    if (!fileIds || !Array.isArray(fileIds) || fileIds.length === 0) {
      res.status(400).json({ message: 'No file IDs provided' });
      return;
    }

    // Verify file access for each requested ID
    const accessMap = new Map<string, any>();
    for (const id of fileIds) {
      accessMap.set(id, await verifyFileAccess(id, req));
    }

    const archive = zipLib('zip', { zlib: { level: 1 } });
    const zipName = req.query.fileName
      ? decodeURIComponent(req.query.fileName as string)
      : 'bulk-download.zip';
    res.setHeader('Content-Disposition', `attachment; filename="${zipName}"; filename*=UTF-8''${encodeURIComponent(zipName)}`);
    res.setHeader('Content-Type', 'application/zip');
    
    archive.pipe(res);

    // Helper to get all files in a folder recursively
    const getAllFilesInFolder = async (folderId: string, pathPrefix: string = ''): Promise<{ id: string, path: string, name: string, mimeType: string, storageProvider?: string, b2Key?: string }[]> => {
      let results: any[] = [];
      const children = await FileMetadata.find({ parentId: folderId, status: 'active' });
      for (const child of children) {
        if (child.type === 'application/vnd.google-apps.folder' || child.type === 'folder') {
          const sub = await getAllFilesInFolder(child.fileId, `${pathPrefix}${child.name}/`);
          results = results.concat(sub);
        } else {
          results.push({ id: child.fileId, path: pathPrefix, name: child.name, mimeType: child.type, storageProvider: child.storageProvider, b2Key: child.b2Key });
        }
      }
      return results;
    };

    let filesToZip: { id: string, path: string, name: string, mimeType: string, storageProvider?: string, b2Key?: string }[] = [];

    for (const fileId of fileIds) {
      try {
        const accessMeta = accessMap.get(fileId);
        if (accessMeta?.storageProvider === 'b2') {
          const isFolder = accessMeta.type === 'application/vnd.google-apps.folder' || accessMeta.type === 'folder';
          if (isFolder) {
            const children = await getAllFilesInFolder(fileId, `${accessMeta.name}/`);
            filesToZip = filesToZip.concat(children);
          } else {
            filesToZip.push({ id: fileId, path: '', name: accessMeta.name, mimeType: accessMeta.type, storageProvider: 'b2', b2Key: accessMeta.b2Key });
          }
          continue;
        }

        const meta = await drive.files.get({ fileId, fields: 'id, name, mimeType' });
        const fileName = meta.data.name || 'file';

        if (meta.data.mimeType === 'application/vnd.google-apps.folder') {
          const children = await getAllFilesInFolder(fileId, `${fileName}/`);
          filesToZip = filesToZip.concat(children);
        } else {
          filesToZip.push({ id: fileId, path: '', name: fileName, mimeType: meta.data.mimeType!, storageProvider: 'gdrive' });
        }
      } catch (err) {
        console.error(`Error resolving file/folder ${fileId}:`, err);
      }
    }

    for (let i = 0; i < filesToZip.length; i += 5) {
      const batch = filesToZip.slice(i, i + 5);
      const streams = await Promise.all(
        batch.map(async (file) => {
          try {
            const fullPathName = file.path + file.name;
            if (file.storageProvider === 'b2' && file.b2Key) {
              const stream = await getB2ObjectStream(file.b2Key);
              return { stream, name: fullPathName };
            }
            const isGoogleDoc = file.mimeType?.startsWith('application/vnd.google-apps.');
            if (isGoogleDoc) {
              const exportRes: any = await drive.files.export(
                { fileId: file.id, mimeType: 'application/pdf' },
                { responseType: 'stream' } as any
              );
              return { stream: exportRes.data, name: fullPathName + '.pdf' };
            } else {
              const downRes: any = await drive.files.get(
                { fileId: file.id, alt: 'media' },
                { responseType: 'stream' } as any
              );
              return { stream: downRes.data, name: fullPathName };
            }
          } catch (err) {
            console.error(`Error adding file ${file.id} to bulk ZIP:`, err);
            return null;
          }
        })
      );
      for (const entry of streams) {
        if (entry) archive.append(entry.stream, { name: entry.name });
      }
    }

    await logActivity((req as any).user?._id, 'download', `Downloaded bulk ZIP: ${zipName}`);
    await archive.finalize();
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

// @desc  Global deep search in MongoDB
// @route GET /api/files/search?q=xyz&provider=b2|gdrive|all
export const searchFiles = async (req: Request, res: Response) => {
  try {
    const q = req.query.q as string;
    if (!q) {
      res.json([]);
      return;
    }

    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');

    const isAdmin = (req as any).user?.role === 'admin';
    let provider = (req.query.provider as string) || '';
    if (!provider) {
      const cfg = await getOrCreateStorageConfig();
      provider = isAdmin
        ? cfg.adminDefaultStorage
        : cfg.userStorageVisibility === 'both'
          ? 'all'
          : cfg.userStorageVisibility;
    }

    const cacheVer = await getFileCacheVersion();
    const searchCacheKey = `search:v${cacheVer}:${provider}:${isAdmin ? 'admin' : 'user'}:${q.toLowerCase()}`;
    const cachedSearch = await redisGet<any[]>(searchCacheKey);
    if (cachedSearch) {
      res.json(cachedSearch);
      return;
    }

    const rootFilter =
      provider === 'b2'
        ? B2_ROOT_ID
        : provider === 'all'
          ? { $in: [DRIVE_FOLDER_ID, B2_ROOT_ID] }
          : DRIVE_FOLDER_ID;

    const query: any = {
      rootId: rootFilter,
      status: 'active',
      name: { $regex: regex }
    };
    if (!isAdmin) {
      query.isHidden = { $ne: true };
    }

    const files = await FileMetadata.find(query).limit(100);

    const getFolderSize = await createFolderSizeCalculator();

    const mapped = files.map((f) => {
      let size = f.size?.toString() || '0';
      if (f.type === 'application/vnd.google-apps.folder' || f.type === 'folder') {
        size = getFolderSize(f.fileId).toString();
      }
      return {
        id: f.fileId,
        name: f.name,
        mimeType: f.type,
        size,
        modifiedTime: (f as any).updatedAt || new Date().toISOString(),
        isHidden: isAdmin ? f.isHidden : undefined,
        webViewLink: f.webViewLink || '',
        storageProvider: f.storageProvider || 'gdrive',
      };
    });

    await redisSet(searchCacheKey, mapped, 60);
    res.json(mapped);
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

// @desc  Get all activity logs (Admin only)
// @route GET /api/files/logs
export const getActivityLogs = async (req: Request, res: Response) => {
  try {
    const logs = await ActivityLog.find()
      .populate('user', 'name email')
      .sort({ timestamp: -1 })
      .limit(100);
    res.json(logs);
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

// @desc  Get user activity logs (last 24 hours only; admin logs stay up to 100 entries)
export const getUserActivityLogs = async (req: AuthRequest, res: Response) => {
  try {
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const logs = await ActivityLog.find({
      user: req.user?._id,
      timestamp: { $gte: twentyFourHoursAgo },
    })
      .sort({ timestamp: -1 })
      .limit(50);
    res.json(logs);
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

// @desc  Clear current user's own activity logs
// @route DELETE /api/files/user-logs
export const clearUserActivityLogs = async (req: AuthRequest, res: Response) => {
  try {
    await ActivityLog.deleteMany({ user: req.user?._id });
    res.json({ message: 'Your activity logs cleared successfully' });
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

// @desc  Get all trashed files
export const getTrashedFiles = async (req: Request, res: Response) => {
  try {
    const query = DRIVE_FOLDER_ID
      ? { rootId: { $in: [DRIVE_FOLDER_ID, B2_ROOT_ID] }, status: 'trashed' }
      : { status: 'trashed' };
    const rootTrashedMetas = await FileMetadata.find(query).lean();

    // If no trashed items in DB, return [] instantly without calling Google Drive API
    if (!rootTrashedMetas || rootTrashedMetas.length === 0) {
      return res.json([]);
    }

    const rootTrashedIds = new Set(rootTrashedMetas.map(m => m.fileId));
    const b2TrashedMetas = rootTrashedMetas.filter(m => m.storageProvider === 'b2');
    const gdriveTrashedMetas = rootTrashedMetas.filter(m => m.storageProvider !== 'b2');

    const topLevelB2Trash = b2TrashedMetas
      .filter(meta => !meta.parentId || !rootTrashedIds.has(meta.parentId))
      .map(meta => ({
        id: meta.fileId,
        name: meta.name || 'Untitled',
        mimeType: meta.type,
        size: meta.size?.toString() || '0',
        modifiedTime: meta.updatedAt ? meta.updatedAt.toISOString() : meta.createdAt ? meta.createdAt.toISOString() : new Date().toISOString(),
        parents: meta.parentId ? [meta.parentId] : [],
        storageProvider: 'b2',
      }));

    if (gdriveTrashedMetas.length === 0) {
      return res.json(topLevelB2Trash);
    }

    const gdriveTrashedIdSet = new Set(gdriveTrashedMetas.map(m => m.fileId));
    let allFiles: any[] = [];
    try {
      const filesRes = await drive.files.list({
        q: "trashed = true",
        fields: 'files(id, name, mimeType, size, modifiedTime, parents)',
        pageSize: 500,
      });
      allFiles = filesRes.data.files || [];
    } catch (e) {
      console.warn('[getTrashedFiles] Google Drive API list failed, using DB metadata fallback:', (e as Error).message);
    }

    if (allFiles.length > 0) {
      const trashedIds = new Set(allFiles.map(f => f.id));
      const topLevelGdriveTrash = allFiles
        .filter(f => {
          if (!f.id || !gdriveTrashedIdSet.has(f.id)) return false;
          if (!f.parents || f.parents.length === 0) return true;
          return !f.parents.some((parentId: string) => trashedIds.has(parentId));
        })
        .map(f => ({ ...f, storageProvider: 'gdrive' }));
      return res.json([...topLevelB2Trash, ...topLevelGdriveTrash]);
    }

    // Fallback: Construct topLevelTrash directly from DB metadata
    const topLevelDbGdriveTrash = gdriveTrashedMetas
      .filter(meta => !meta.parentId || !rootTrashedIds.has(meta.parentId))
      .map(meta => ({
        id: meta.fileId,
        name: meta.name || 'Untitled',
        mimeType: meta.type,
        size: meta.size?.toString() || '0',
        modifiedTime: meta.updatedAt ? meta.updatedAt.toISOString() : meta.createdAt ? meta.createdAt.toISOString() : new Date().toISOString(),
        parents: meta.parentId ? [meta.parentId] : [],
        storageProvider: 'gdrive',
      }));

    res.json([...topLevelB2Trash, ...topLevelDbGdriveTrash]);
  } catch (error) {
    console.error('[getTrashedFiles] Error:', error);
    res.status(500).json({ message: (error as Error).message });
  }
};

// @desc  Restore file from trash
export const restoreFile = async (req: Request, res: Response) => {
  try {
    const fileId = req.params['id'] as string;
    const existing = await FileMetadata.findOne({ fileId });
    if (existing?.storageProvider !== 'b2') {
      await drive.files.update({ fileId, requestBody: { trashed: false } });
    }
    const meta = await FileMetadata.findOneAndUpdate({ fileId }, { status: 'active' });
    const name = meta ? meta.name : 'Untitled';
    await invalidateFileCache();
    await logActivity((req as any).user?._id, 'restore', `Restored item: "${name}"`);
    res.json({ message: 'File restored successfully' });
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

// @desc  Bulk restore files
export const restoreBulk = async (req: Request, res: Response) => {
  try {
    const { fileIds } = req.body;
    if (!fileIds || !Array.isArray(fileIds)) {
      res.status(400).json({ message: 'Invalid request' });
      return;
    }
    const metas = await FileMetadata.find({ fileId: { $in: fileIds } });
    const metaMap = new Map(metas.map(m => [m.fileId, m]));
    for (const id of fileIds) {
      if (metaMap.get(id)?.storageProvider !== 'b2') {
        await drive.files.update({ fileId: id, requestBody: { trashed: false } });
      }
      await FileMetadata.findOneAndUpdate({ fileId: id }, { status: 'active' });
    }
    const names = metas.map(m => `"${m.name}"`).join(', ');
    await invalidateFileCache();
    await logActivity((req as any).user?._id, 'bulk_restore', `Restored ${fileIds.length} items (${names})`);
    res.json({ message: 'Items restored' });
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

// @desc  Restore all items from trash
export const restoreAll = async (req: Request, res: Response) => {
  try {
    const trashed = await FileMetadata.find({ status: 'trashed' });
    for (const item of trashed) {
      if (item.storageProvider !== 'b2') {
        await drive.files.update({ fileId: item.fileId, requestBody: { trashed: false } });
      }
      item.status = 'active';
      await item.save();
    }
    await invalidateFileCache();
    await logActivity((req as any).user?._id, 'restore_all', 'Restored all items from trash');
    res.json({ message: 'All items restored' });
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

// @desc  Permanently delete files
export const deletePermanently = async (req: Request, res: Response) => {
  try {
    const { fileIds } = req.body;
    if (!fileIds || !Array.isArray(fileIds)) {
      res.status(400).json({ message: 'Invalid request' });
      return;
    }

    const allNestedIds = await getAllChildIds(fileIds);
    const idsToDelete = [...fileIds, ...allNestedIds];

    const allMetas = await FileMetadata.find({ fileId: { $in: idsToDelete } });
    const topMetas = allMetas.filter(m => fileIds.includes(m.fileId));
    const names = topMetas.map(m => `"${m.name}"`).join(', ');

    for (const meta of allMetas) {
      if (meta.storageProvider === 'b2') {
        if (meta.b2Key) {
          try {
            await deleteB2Object(meta.b2Key);
          } catch (e) {
            console.warn(`B2 delete failed for ${meta.b2Key}:`, (e as Error).message);
          }
        }
      } else if (fileIds.includes(meta.fileId)) {
        try {
          await drive.files.delete({ fileId: meta.fileId });
        } catch (e) {
          console.warn(`Drive delete failed for ${meta.fileId}:`, (e as Error).message);
        }
      }
    }

    await FileMetadata.deleteMany({ fileId: { $in: idsToDelete } });
    
    await invalidateFileCache();
    await logActivity((req as any).user?._id, 'delete_permanent', `Permanently deleted ${fileIds.length} items (${names})`);
    res.json({ message: 'Items deleted permanently' });
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

// @desc  Empty trash bin
export const emptyTrash = async (req: Request, res: Response) => {
  try {
    const trashedFiles = await FileMetadata.find({
      rootId: { $in: [DRIVE_FOLDER_ID, B2_ROOT_ID] },
      status: 'trashed',
    });
    
    let deletedCount = 0;
    for (const file of trashedFiles) {
      try {
        if (file.storageProvider === 'b2') {
          if (file.b2Key) await deleteB2Object(file.b2Key);
        } else {
          await drive.files.delete({ fileId: file.fileId });
        }
        deletedCount++;
      } catch (e) {
        console.warn(`Delete failed for ${file.fileId}:`, (e as Error).message);
      }
    }
    
    await FileMetadata.deleteMany({ rootId: { $in: [DRIVE_FOLDER_ID, B2_ROOT_ID] }, status: 'trashed' });
    await invalidateFileCache();
    await logActivity((req as any).user?._id, 'empty_trash', `Permanently deleted ${deletedCount} items from trash bin`);
    res.json({ message: 'Trash emptied' });
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

// @desc  Get all users (Admin only)
export const getAllUsers = async (req: Request, res: Response) => {
  try {
    const users = await User.find({ isEmailVerified: true }).select('-passwordHash').sort({ createdAt: -1 });
    res.json(users);
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

// @desc  Update user status (Admin only)
export const updateUserStatus = async (req: Request, res: Response) => {
  try {
    const { userId, status } = req.body;
    if (!['approved', 'rejected', 'pending'].includes(status)) {
      res.status(400).json({ message: 'Invalid status' });
      return;
    }
    const user = await User.findByIdAndUpdate(userId, { status }, { new: true });
    if (!user) {
      res.status(404).json({ message: 'User not found' });
      return;
    }

    // Trigger email notification asynchronously so it doesn't block the API response
    (async () => {
      try {
        const frontendUrl = getFrontendUrl(req);
        if (status === 'approved') {
          const approvedHtml = buildDriveFlowEmailHtml({
            title: 'Account Approved',
            userName: user.name,
            messageHtml: `
              <p style="margin: 0 0 12px; font-size: 15px; color: #1e293b;">
                Great news! Your <strong>DriveFlow</strong> account registration has been reviewed and approved by the administrator team.
              </p>
              <div style="background-color: #ecfdf5; border-left: 4px solid #10b981; padding: 14px 16px; margin: 16px 0; border-radius: 8px;">
                <p style="font-size: 14px; color: #065f46; margin: 0; font-weight: 700;">Status: Approved &amp; Active</p>
                <p style="font-size: 13px; color: #047857; margin: 4px 0 0 0;">You now have full access to upload, manage, and share your files.</p>
              </div>
              <p style="margin: 12px 0 0; font-size: 14px; color: #475569;">
                You can now log in using your registered credentials.
              </p>
            `,
            buttonText: 'Log In to Workspace',
            buttonUrl: `${frontendUrl}/login`,
            noticeText: 'If you have any questions or require support, please contact the administrator.',
          });
          await sendCustomEmail(user.email, 'DriveFlow: Account approved', approvedHtml);
        } else if (status === 'rejected') {
          const rejectedHtml = buildDriveFlowEmailHtml({
            title: 'Account Registration Update',
            userName: user.name,
            messageHtml: `
              <p style="margin: 0 0 12px; font-size: 15px; color: #1e293b;">
                Thank you for your interest in <strong>DriveFlow</strong>. After review by our administrative team, your registration request has been declined at this time.
              </p>
              <div style="background-color: #fef2f2; border-left: 4px solid #ef4444; padding: 14px 16px; margin: 16px 0; border-radius: 8px;">
                <p style="font-size: 14px; color: #991b1b; margin: 0; font-weight: 700;">Status: Registration Declined</p>
                <p style="font-size: 13px; color: #b91c1c; margin: 4px 0 0 0;">If you believe this is a misunderstanding, please contact administrator support.</p>
              </div>
            `,
            buttonText: 'Contact Administrator Support',
            buttonUrl: `mailto:${process.env.ADMIN_EMAIL || process.env.ADMIN_NOTIFICATION_EMAIL || process.env.SMTP_FROM_EMAIL || 'support@example.com'}?subject=Registration%20Inquiry`,
            noticeText: 'This automated notification was sent from DriveFlow Administration.',
          });
          await sendCustomEmail(user.email, 'DriveFlow: Account registration update', rejectedHtml);
        }
      } catch (err) {
        console.error('Failed to send status update notification email:', err);
      }
    })();

    await logActivity((req as any).user?._id, 'update_user_status', `Updated user ${user.email} status to ${status}`);
    res.json(user);
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

// @desc  Delete user (Admin only)
export const deleteUser = async (req: Request, res: Response) => {
  try {
    const { userId } = req.params;
    const user = await User.findByIdAndDelete(userId);
    if (!user) {
      res.status(404).json({ message: 'User not found' });
      return;
    }
    // Optional: Delete user's files? User might want to keep them or delete them.
    // For now, just delete the user.
    await logActivity((req as any).user?._id, 'delete_user', `Deleted user ${user.email}`);
    res.json({ message: 'User deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

// @desc  Get a resumable upload session URL from Google Drive OR presigned PUT URL from Backblaze B2
// @route POST /api/files/upload-session
export const getUploadSession = async (req: AuthRequest, res: Response) => {
  try {
    const { name, mimeType, parentId, size, provider } = req.body;
    if (!name || !mimeType) {
      res.status(400).json({ message: 'Name and mimeType are required' });
      return;
    }
    let targetParentId = parentId || (provider === 'b2' ? B2_ROOT_ID : DRIVE_FOLDER_ID);
    if (targetParentId === 'ROOT') targetParentId = provider === 'b2' ? B2_ROOT_ID : DRIVE_FOLDER_ID;

    const parentMeta = targetParentId !== B2_ROOT_ID && targetParentId !== DRIVE_FOLDER_ID
      ? await FileMetadata.findOne({ fileId: targetParentId }, 'storageProvider').lean()
      : null;

    const useB2 = provider === 'b2' || targetParentId === B2_ROOT_ID || parentMeta?.storageProvider === 'b2';
    if (useB2) {
      const fileId = `b2_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const safeName = String(name).replace(/[^a-zA-Z0-9._-]/g, '_');
      const b2Key = `files/${fileId}_${safeName}`;
      const uploadUrl = await getB2PresignedUploadUrl(b2Key, mimeType);
      res.json({ uploadUrl, fileId, b2Key, storageProvider: 'b2' });
      return;
    }

    const { auth } = require('../config/googleDrive');
    const { token } = await auth.getAccessToken();

    // Make a POST request to Google Drive to start a resumable session
    const response = await axios.post('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable', {
      name,
      mimeType,
      parents: [targetParentId]
    }, {
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
        'X-Upload-Content-Type': mimeType,
        'X-Upload-Content-Length': size ? size.toString() : '0'
      }
    });

    const uploadUrl = response.headers.location;
    if (!uploadUrl) {
      throw new Error('Google Drive did not return an upload URL');
    }
    
    res.json({ uploadUrl, storageProvider: 'gdrive' });
  } catch (error) {
    console.error('Upload session error:', error);
    res.status(500).json({ message: (error as Error).message });
  }
};

// @desc  Proxy upload to Google Drive to bypass CORS
// @route PUT /api/files/upload-proxy
export const uploadProxy = async (req: AuthRequest, res: Response) => {
  const { url } = req.query;
  if (!url) {
    res.status(400).json({ message: 'Target URL is required' });
    return;
  }

  try {
    const response = await axios({
      method: 'PUT',
      url: url as string,
      data: req.body, // This is now a Buffer thanks to express.raw()
      headers: {
        'Content-Type': req.headers['content-type'] || 'application/octet-stream',
        'Content-Range': req.headers['content-range'],
        'Content-Length': req.headers['content-length']
      },
      maxContentLength: Infinity,
      maxBodyLength: Infinity,
      validateStatus: () => true // Accept 308 Resume Incomplete without throwing
    });
    
    // Pass the Google Drive status and data back to the frontend
    res.status(response.status).send(response.data);
  } catch (error: any) {
    console.error('Upload proxy error:', error.message);
    res.status(500).json({ message: error.message });
  }
};

// @desc  Finalize direct client upload and save metadata
// @route POST /api/files/upload-complete
export const finalizeUpload = async (req: AuthRequest, res: Response) => {
  try {
    const { fileId, name, mimeType, size, parentId, provider, b2Key } = req.body;
    const isB2 = provider === 'b2' || !!b2Key || String(fileId).startsWith('b2_');
    let targetParentId = parentId || (isB2 ? B2_ROOT_ID : DRIVE_FOLDER_ID);
    if (targetParentId === 'ROOT' || (isB2 && targetParentId === DRIVE_FOLDER_ID)) {
      targetParentId = isB2 ? B2_ROOT_ID : DRIVE_FOLDER_ID;
    }

    await FileMetadata.create({
      fileId,
      name,
      type: mimeType || 'application/octet-stream',
      size: Number(size || 0),
      ownerUserId: req.user?._id,
      parentId: targetParentId,
      rootId: isB2 ? B2_ROOT_ID : DRIVE_FOLDER_ID,
      storageProvider: isB2 ? 'b2' : 'gdrive',
      b2Key: isB2 ? b2Key : undefined,
      status: 'active',
    });

    await invalidateFileCache();
    await logActivity((req as any).user?._id, 'upload', `Uploaded file (${isB2 ? 'Backblaze B2' : 'Direct'}): ${name}`);

    res.status(201).json({ message: 'Metadata saved successfully', storageProvider: isB2 ? 'b2' : 'gdrive' });
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

// @desc  Get direct download link
// @route GET /api/files/:id/direct-download
export const getDownloadLink = async (req: Request, res: Response) => {
  try {
    const fileId = req.params['id'] as string;
    
    // Verify file access and presence in DB
    const accessMeta = await verifyFileAccess(fileId, req);

    if (accessMeta.storageProvider === 'b2') {
      if (!accessMeta.b2Key) {
        res.status(404).json({ message: 'B2 object key missing' });
        return;
      }
      const presignedUrl = await getB2PresignedDownloadUrl(
        accessMeta.b2Key,
        accessMeta.name,
        accessMeta.type || 'application/octet-stream',
        false
      );
      logActivity((req as any).user?._id, 'download', `Generated B2 presigned download link for: ${accessMeta.name}`).catch(console.error);
      res.json({
        webContentLink: presignedUrl,
        webViewLink: presignedUrl,
        mimeType: accessMeta.type,
        storageProvider: 'b2',
      });
      return;
    }
    
    // Set permission to anyone with link can view (needed for direct download)
    try {
      await drive.permissions.create({
        fileId,
        requestBody: { role: 'reader', type: 'anyone' }
      });
    } catch (e) {
      console.warn('Could not set permissions (might already be set):', (e as Error).message);
    }

    const meta = await drive.files.get({ fileId, fields: 'id, name, webContentLink, webViewLink, mimeType' });
    
    await logActivity((req as any).user?._id, 'download', `Generated direct download link for: ${meta.data.name}`);

    res.json({
      webContentLink: meta.data.webContentLink,
      webViewLink: meta.data.webViewLink,
      mimeType: meta.data.mimeType
    });
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

// @desc  Clear all activity logs (Admin only)
export const clearActivityLogs = async (req: Request, res: Response) => {
  try {
    await ActivityLog.deleteMany({});
    await logActivity((req as any).user?._id, 'clear_logs', 'Cleared all system activity logs');
    res.json({ message: 'All activity logs cleared successfully' });
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};
// @desc  Get single file metadata
// @route GET /api/files/:id/metadata
export const getFileMetadata = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    let fileId = id as string;
    if (fileId === 'ROOT') fileId = DRIVE_FOLDER_ID;
    if (fileId === B2_ROOT_ID) fileId = B2_ROOT_ID;

    // Verify file access and presence in DB
    const meta = await verifyFileAccess(fileId, req);
    res.json(meta);
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};
// @desc  Find duplicate files (Admin only)
// @route GET /api/files/admin-duplicates
export const findDuplicates = async (req: Request, res: Response) => {
  try {
    // Get all active files that are NOT folders
    const allFiles = await FileMetadata.find({ 
      status: 'active', 
      type: { $ne: 'application/vnd.google-apps.folder' } 
    });
    
    const groups: Record<string, any[]> = {};
    allFiles.forEach(f => {
      // Grouping by Name + Size as a reliable duplicate indicator
      const key = `${f.name}::${f.size}`;
      if (!groups[key]) groups[key] = [];
      groups[key].push(f);
    });

    const duplicates = Object.entries(groups)
      .filter(([_, items]) => items.length > 1)
      .map(([key, items]) => ({
        key,
        name: items[0].name,
        size: items[0].size,
        type: items[0].type,
        count: items.length,
        items: items.map(i => ({ 
          fileId: i.fileId, 
          parentId: i.parentId, 
          createdAt: i.createdAt 
        }))
      }));

    res.json(duplicates);
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

// @desc  Toggle hide/unhide a file or folder (Admin only)
// @route PUT /api/files/:id/hide
export const toggleHideFile = async (req: Request, res: Response) => {
  try {
    const fileId = req.params['id'] as string;
    const { hide } = req.body as { hide: boolean };

    if (typeof hide !== 'boolean') {
      res.status(400).json({ message: '`hide` must be a boolean (true or false)' });
      return;
    }

    // Try to find the file in DB first to get its type
    let fileMeta = await FileMetadata.findOne({ fileId });

    // If not in DB, fetch from Drive to ensure we have type/name for the record
    if (!fileMeta) {
      try {
        const driveMeta = await drive.files.get({ fileId, fields: 'id, name, mimeType' });
        fileMeta = await FileMetadata.create({
          fileId: driveMeta.data.id || fileId,
          name: driveMeta.data.name || 'Untitled',
          type: driveMeta.data.mimeType || 'unknown',
          rootId: DRIVE_FOLDER_ID,
          ownerUserId: (req as any).user?._id,
          status: 'active',
          isHidden: hide
        });
      } catch (err) {
        res.status(404).json({ message: 'File not found in Drive or Database' });
        return;
      }
    } else {
      // Update existing record
      fileMeta.isHidden = hide;
      await fileMeta.save();
    }

    // If it's a folder, recursively apply the same to all children in DB
    if (fileMeta.type === 'application/vnd.google-apps.folder' || fileMeta.type === 'folder') {
      const childIds = await getAllChildIds([fileId]);
      if (childIds.length > 0) {
        await FileMetadata.updateMany(
          { fileId: { $in: childIds } },
          { isHidden: hide }
        );
      }
    }

    await invalidateFileCache();
    await logActivity(
      (req as any).user?._id,
      hide ? 'hide_file' : 'unhide_file',
      `${hide ? 'Hidden' : 'Unhidden'} item: ${fileMeta.name}`
    );

    res.json({ message: `Visibility updated successfully`, isHidden: hide });
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

// @desc  Generate a short-lived download token
// @route POST /api/files/download-token
export const getDownloadToken = async (req: Request, res: Response) => {
  try {
    const { fileId, fileIds } = req.body;
    const jwt = require('jsonwebtoken');

    let payload: any = {
      id: (req as any).user?._id,
      purpose: 'download'
    };

    if (fileId) {
      await verifyFileAccess(fileId, req);
      payload.fileId = fileId;
    } else if (fileIds) {
      const ids = fileIds.split(',');
      for (const id of ids) {
        await verifyFileAccess(id, req);
      }
      payload.fileIds = fileIds;
    } else {
      res.status(400).json({ message: 'fileId or fileIds is required' });
      return;
    }

    const downloadToken = jwt.sign(
      payload,
      process.env.JWT_SECRET as string,
      { expiresIn: '60s' }
    );

    res.json({ downloadToken });
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

// @desc  Get global hybrid storage configuration
// @route GET /api/files/storage-config
export const getStorageConfig = async (req: Request, res: Response) => {
  try {
    const config = await getOrCreateStorageConfig();
    res.json({
      adminDefaultStorage: config.adminDefaultStorage,
      userStorageVisibility: config.userStorageVisibility,
      filesNoticeEnabled: config.filesNoticeEnabled,
      filesNoticeText: config.filesNoticeText,
      b2Configured: isB2Configured(),
    });
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

// @desc  Update global hybrid storage configuration (Admin only)
// @route PUT /api/files/storage-config
export const updateStorageConfig = async (req: Request, res: Response) => {
  try {
    const { adminDefaultStorage, userStorageVisibility, filesNoticeEnabled, filesNoticeText } = req.body;
    let config = await StorageConfig.findOne();
    if (!config) {
      config = await StorageConfig.create({
        adminDefaultStorage: 'b2',
        userStorageVisibility: 'both',
        filesNoticeEnabled: true,
        filesNoticeText: DEFAULT_FILES_NOTICE,
      });
    }

    if (adminDefaultStorage === 'b2' || adminDefaultStorage === 'gdrive') {
      config.adminDefaultStorage = adminDefaultStorage;
    }
    if (userStorageVisibility === 'b2' || userStorageVisibility === 'gdrive' || userStorageVisibility === 'both') {
      config.userStorageVisibility = userStorageVisibility;
    }
    if (typeof filesNoticeEnabled === 'boolean') {
      config.filesNoticeEnabled = filesNoticeEnabled;
    }
    if (typeof filesNoticeText === 'string') {
      config.filesNoticeText = filesNoticeText.trim().slice(0, 200);
    }

    await config.save();
    await redisDel('storage_config');
    await invalidateFileCache();
    res.json({
      adminDefaultStorage: config.adminDefaultStorage,
      userStorageVisibility: config.userStorageVisibility,
      filesNoticeEnabled: config.filesNoticeEnabled,
      filesNoticeText: config.filesNoticeText,
      b2Configured: isB2Configured(),
    });
  } catch (error) {
    res.status(500).json({ message: (error as Error).message });
  }
};

