import { Readable } from 'stream';
import mammoth from 'mammoth';
import drive from '../config/googleDrive';
import { getB2ObjectStream, isB2Configured } from '../config/backblazeB2';
import { FileMetadata } from '../models/FileMetadata';
import { StorageConfig } from '../models/StorageConfig';

const { PDFParse } = require('pdf-parse') as {
  PDFParse: new (opts: { data: Buffer | Uint8Array }) => {
    getText: () => Promise<{ text?: string } | string>;
    destroy?: () => Promise<void>;
  };
};

const MAX_DOWNLOAD_BYTES = 12 * 1024 * 1024; // 12 MB safety cap
const MAX_CATALOG_ITEMS = 120;
const MAX_MATCHED_FILES = 2;
const MAX_CHARS_PER_FILE = 10000;
const MAX_TOTAL_CONTENT_CHARS = 16000;

const FOLDER_MIME_TYPES = new Set([
  'application/vnd.google-apps.folder',
  'folder',
]);

const TEXT_EXTENSIONS = new Set([
  '.txt', '.md', '.markdown', '.csv', '.tsv', '.json', '.xml', '.yaml', '.yml',
  '.log', '.ini', '.env', '.sql', '.html', '.htm', '.css', '.scss', '.js',
  '.jsx', '.ts', '.tsx', '.py', '.java', '.c', '.cpp', '.cc', '.h', '.hpp',
  '.cs', '.go', '.rs', '.php', '.rb', '.sh', '.bat', '.ps1',
]);

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'what', 'which',
  'about', 'into', 'your', 'have', 'please', 'tell', 'show', 'give',
  'explain', 'summarize', 'summary', 'read', 'file', 'files', 'folder',
  'folders', 'document', 'pdf', 'doc', 'docx', 'notes', 'answer',
  'question', 'questions', 'assignment', 'karo', 'batao', 'kya', 'hai',
  'mein', 'iska', 'uska', 'uske', 'iske', 'wala', 'wali', 'dekh', 'dekho',
]);

export interface AiFileContextResult {
  catalogSummary: string;
  extractedContents: string;
  matchedFileNames: string[];
}

interface LeanFileItem {
  fileId: string;
  name: string;
  type: string;
  size?: number;
  storageProvider?: 'gdrive' | 'b2';
  b2Key?: string;
  parentId?: string | null;
  isHidden?: boolean;
  updatedAt?: Date;
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val >= 10 || idx === 0 ? Math.round(val) : val.toFixed(1)} ${units[idx]}`;
}

function isFolderItem(item: Pick<LeanFileItem, 'type'>): boolean {
  return FOLDER_MIME_TYPES.has((item.type || '').toLowerCase());
}

function getFileExtension(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx).toLowerCase() : '';
}

function normalizeText(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function truncateText(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars)}\n\n...[truncated after ${maxChars} characters]`;
}

async function streamToBufferLimited(stream: Readable, maxBytes: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;

    const finishError = (err: Error) => {
      if (settled) return;
      settled = true;
      stream.destroy();
      reject(err);
    };

    stream.on('data', (chunk: Buffer | string) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > maxBytes) {
        finishError(new Error(`FILE_TOO_LARGE: Exceeded ${formatBytes(maxBytes)} limit`));
        return;
      }
      chunks.push(buf);
    });

    stream.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks));
    });

    stream.on('error', (err: Error) => finishError(err));
  });
}

function buildFolderPath(
  item: LeanFileItem,
  byId: Map<string, LeanFileItem>
): string {
  const parts: string[] = [item.name];
  const visited = new Set<string>([item.fileId]);
  let currentParentId = item.parentId;
  let depth = 0;

  while (currentParentId && depth < 10 && !visited.has(currentParentId)) {
    visited.add(currentParentId);
    const parent = byId.get(currentParentId);
    if (!parent) break;
    parts.unshift(parent.name);
    currentParentId = parent.parentId;
    depth++;
  }

  return parts.join('/');
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9.\-_]+/g, ' ')
    .split(/\s+/)
    .filter((tok) => tok.length >= 3 && !STOP_WORDS.has(tok));
}

function scoreFileMatch(
  file: LeanFileItem,
  pathStr: string,
  primaryQueryLower: string,
  historyQueryLower: string
): number {
  const nameLower = file.name.toLowerCase();
  const baseNameLower = nameLower.replace(/\.[^.]+$/, '');
  const pathLower = pathStr.toLowerCase();

  let score = 0;

  if (primaryQueryLower.includes(nameLower)) score += 120;
  else if (baseNameLower.length >= 4 && primaryQueryLower.includes(baseNameLower)) score += 90;
  else if (historyQueryLower.includes(nameLower)) score += 45;
  else if (baseNameLower.length >= 4 && historyQueryLower.includes(baseNameLower)) score += 30;

  const queryTokens = new Set(tokenize(primaryQueryLower));
  const fileTokens = tokenize(`${nameLower} ${pathLower}`);
  let tokenHits = 0;
  for (const tok of fileTokens) {
    if (queryTokens.has(tok)) tokenHits++;
  }
  score += tokenHits * 18;

  // If primary message has follow-up words without a filename, check history tokens lightly
  if (score === 0 && historyQueryLower) {
    const histTokens = new Set(tokenize(historyQueryLower));
    let histHits = 0;
    for (const tok of fileTokens) {
      if (histTokens.has(tok)) histHits++;
    }
    if (histHits >= 2) score += histHits * 10;
  }

  return score;
}

function isSupportedReadableFile(item: LeanFileItem): { supported: boolean; kind: 'gdoc' | 'gsheet' | 'gslide' | 'pdf' | 'docx' | 'text' | 'unsupported' } {
  const mime = (item.type || '').toLowerCase();
  const ext = getFileExtension(item.name);

  if (mime === 'application/vnd.google-apps.document') return { supported: true, kind: 'gdoc' };
  if (mime === 'application/vnd.google-apps.spreadsheet') return { supported: true, kind: 'gsheet' };
  if (mime === 'application/vnd.google-apps.presentation') return { supported: true, kind: 'gslide' };
  if (mime === 'application/pdf' || ext === '.pdf') return { supported: true, kind: 'pdf' };
  if (
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    ext === '.docx'
  ) {
    return { supported: true, kind: 'docx' };
  }
  if (
    mime.startsWith('text/') ||
    mime === 'application/json' ||
    mime === 'application/xml' ||
    mime === 'application/javascript' ||
    TEXT_EXTENSIONS.has(ext)
  ) {
    return { supported: true, kind: 'text' };
  }

  return { supported: false, kind: 'unsupported' };
}

async function fetchRawFileBuffer(item: LeanFileItem): Promise<Buffer> {
  if (item.storageProvider === 'b2') {
    if (!isB2Configured() || !item.b2Key) {
      throw new Error('Backblaze B2 file key is not available.');
    }
    const stream = await getB2ObjectStream(item.b2Key);
    return streamToBufferLimited(stream, MAX_DOWNLOAD_BYTES);
  }

  const downRes: any = await drive.files.get(
    { fileId: item.fileId, alt: 'media' },
    { responseType: 'stream' } as any
  );
  return streamToBufferLimited(downRes.data as Readable, MAX_DOWNLOAD_BYTES);
}

async function extractFileText(item: LeanFileItem): Promise<string> {
  if (item.size && item.size > MAX_DOWNLOAD_BYTES) {
    return `[File "${item.name}" is ${formatBytes(item.size)}, which exceeds the ${formatBytes(MAX_DOWNLOAD_BYTES)} inline AI reading limit.]`;
  }

  const check = isSupportedReadableFile(item);
  if (!check.supported) {
    return `[File "${item.name}" (${item.type || 'binary'}) is not a readable text/PDF/DOCX/Google Doc format for inline content extraction.]`;
  }

  if (check.kind === 'gdoc' || check.kind === 'gsheet' || check.kind === 'gslide') {
    const exportMime = check.kind === 'gsheet' ? 'text/csv' : 'text/plain';
    const exportRes: any = await drive.files.export(
      { fileId: item.fileId, mimeType: exportMime },
      { responseType: 'stream' } as any
    );
    const buf = await streamToBufferLimited(exportRes.data as Readable, MAX_DOWNLOAD_BYTES);
    const text = normalizeText(buf.toString('utf8'));
    return text || `[Google Workspace file "${item.name}" has no extractable text.]`;
  }

  const buffer = await fetchRawFileBuffer(item);

  if (check.kind === 'text') {
    const text = normalizeText(buffer.toString('utf8'));
    return text || `[Text file "${item.name}" is empty.]`;
  }

  if (check.kind === 'docx') {
    const result = await mammoth.extractRawText({ buffer });
    const text = normalizeText(result.value || '');
    return text || `[DOCX file "${item.name}" has no extractable text.]`;
  }

  if (check.kind === 'pdf') {
    const parser = new PDFParse({ data: buffer });
    try {
      const parsed = await parser.getText();
      const rawText = typeof parsed === 'string' ? parsed : parsed?.text || '';
      const text = normalizeText(rawText);
      return text || `[PDF file "${item.name}" appears to be scanned/image-only with no extractable text.]`;
    } finally {
      if (typeof parser.destroy === 'function') {
        await parser.destroy().catch(() => {});
      }
    }
  }

  return '';
}

/**
 * Builds accessible DriveFlow folder/file catalog and extracts readable text
 * from any referenced files while enforcing storage visibility and hidden rules.
 */
export async function buildAiFileContext(options: {
  isAdmin: boolean;
  message: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
}): Promise<AiFileContextResult> {
  const { isAdmin, message, history } = options;

  const storageConfig = await StorageConfig.findOne({ key: 'global' }).lean();
  const visibility = storageConfig?.userStorageVisibility || 'both';

  const baseQuery: Record<string, any> = { status: 'active' };
  if (!isAdmin) {
    baseQuery.isHidden = { $ne: true };
    if (visibility === 'b2') baseQuery.storageProvider = 'b2';
    else if (visibility === 'gdrive') baseQuery.storageProvider = 'gdrive';
  }

  const rawItems = (await FileMetadata.find(baseQuery)
    .select('fileId name type size storageProvider b2Key parentId isHidden updatedAt')
    .sort({ updatedAt: -1 })
    .limit(350)
    .lean()) as unknown as LeanFileItem[];

  // For non-admins, also exclude items whose ancestor folder is hidden
  let accessibleItems = rawItems;
  if (!isAdmin && rawItems.length > 0) {
    const hiddenFolders = await FileMetadata.find({
      status: 'active',
      isHidden: true,
      type: { $in: ['application/vnd.google-apps.folder', 'folder'] },
    })
      .select('fileId')
      .lean();
    const hiddenFolderIds = new Set(hiddenFolders.map((f) => f.fileId));

    if (hiddenFolderIds.size > 0) {
      const parentLookup = new Map<string, string | null | undefined>();
      for (const item of rawItems) {
        parentLookup.set(item.fileId, item.parentId);
      }
      accessibleItems = rawItems.filter((item) => {
        let cur = item.parentId;
        let depth = 0;
        while (cur && depth < 10) {
          if (hiddenFolderIds.has(cur)) return false;
          cur = parentLookup.get(cur);
          depth++;
        }
        return true;
      });
    }
  }

  if (accessibleItems.length === 0) {
    return {
      catalogSummary: 'No accessible files or folders currently exist in DriveFlow.',
      extractedContents: '',
      matchedFileNames: [],
    };
  }

  const byId = new Map<string, LeanFileItem>();
  for (const item of accessibleItems) {
    byId.set(item.fileId, item);
  }

  const folders = accessibleItems.filter(isFolderItem);
  const files = accessibleItems.filter((i) => !isFolderItem(i));

  const folderLines = folders.slice(0, 40).map((f) => `- [Folder] ${buildFolderPath(f, byId)}`);
  const fileLines = files
    .slice(0, Math.max(0, MAX_CATALOG_ITEMS - folderLines.length))
    .map((f) => `- [File] ${buildFolderPath(f, byId)} (${formatBytes(f.size)})`);

  const catalogHeader = `Accessible DriveFlow Storage (${folders.length} folders, ${files.length} files${
    accessibleItems.length > MAX_CATALOG_ITEMS ? `; showing top ${MAX_CATALOG_ITEMS} recent` : ''
  }):`;

  const catalogSummary = [catalogHeader, ...folderLines, ...fileLines].join('\n');

  // Level 2: Match referenced files in current message or recent user messages
  const primaryQueryLower = message.trim().toLowerCase();
  const recentUserHistory = history
    .filter((m) => m.role === 'user')
    .slice(-2)
    .map((m) => m.content)
    .join(' ')
    .toLowerCase();

  const scored = files
    .map((file) => {
      const pathStr = buildFolderPath(file, byId);
      return {
        file,
        pathStr,
        score: scoreFileMatch(file, pathStr, primaryQueryLower, recentUserHistory),
      };
    })
    .filter((entry) => entry.score >= 25)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_MATCHED_FILES);

  if (scored.length === 0) {
    return {
      catalogSummary,
      extractedContents: '',
      matchedFileNames: [],
    };
  }

  const contentSections: string[] = [];
  const matchedFileNames: string[] = [];
  let remainingChars = MAX_TOTAL_CONTENT_CHARS;

  for (const { file, pathStr } of scored) {
    if (remainingChars <= 500) break;
    matchedFileNames.push(file.name);
    try {
      const rawExtracted = await extractFileText(file);
      const allowed = Math.min(MAX_CHARS_PER_FILE, remainingChars);
      const clipped = truncateText(rawExtracted, allowed);
      remainingChars -= clipped.length;
      contentSections.push(`--- START FILE: ${pathStr} (${formatBytes(file.size)}) ---\n${clipped}\n--- END FILE: ${pathStr} ---`);
    } catch (err: any) {
      contentSections.push(
        `--- FILE: ${pathStr} ---\n[Unable to extract file content: ${err?.message || 'Read error'}]`
      );
    }
  }

  return {
    catalogSummary,
    extractedContents: contentSections.join('\n\n'),
    matchedFileNames,
  };
}
