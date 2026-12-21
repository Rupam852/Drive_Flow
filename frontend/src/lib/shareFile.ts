import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

/**
 * Returns true only on Android App (Capacitor) or mobile browsers that support
 * sharing actual File objects via the Web Share API. Hidden on Desktop/Laptop.
 */
export function canShareFilesOnDevice(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (Capacitor.isNativePlatform()) return true;

    const ua = navigator.userAgent || '';
    const isMobile = /Android|iPhone|iPad|iPod/i.test(ua);
    if (!isMobile) return false;

    if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') {
      return false;
    }

    const probeFile = new File([''], 'probe.txt', { type: 'text/plain' });
    return navigator.canShare({ files: [probeFile] });
  } catch {
    return false;
  }
}

/**
 * Shares an already-downloaded Blob as an actual file using either
 * Capacitor Share (Android App) or Web Share API (Mobile Browser).
 */
export async function shareDownloadedBlob(
  blob: Blob,
  fileName: string,
  mimeType?: string
): Promise<'shared' | 'cancelled'> {
  const safeMime = mimeType || blob.type || 'application/octet-stream';

  try {
    if (Capacitor.isNativePlatform()) {
      const base64data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const result = String(reader.result || '');
          resolve(result.includes(',') ? result.split(',')[1] : result);
        };
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });

      const safeName = fileName.replace(/[\\/:*?"<>|]/g, '_');
      const writeRes = await Filesystem.writeFile({
        path: safeName,
        data: base64data,
        directory: Directory.Cache,
      });

      await Share.share({
        title: fileName,
        files: [writeRes.uri],
        dialogTitle: `Share ${fileName}`,
      });
      return 'shared';
    }

    const fileObj = new File([blob], fileName, { type: safeMime });
    await navigator.share({
      title: fileName,
      files: [fileObj],
    });
    return 'shared';
  } catch (err: any) {
    const msg = String(err?.message || err || '').toLowerCase();
    if (err?.name === 'AbortError' || msg.includes('cancel') || msg.includes('abort')) {
      return 'cancelled';
    }
    throw err;
  }
}
