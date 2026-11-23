import {
  NasMediaItem,
  NasSeriesEpisode,
  OfflineDownloadEntry,
  OfflineDownloadProgress,
} from '../types/marcente';
import { inferMimeTypeFromPath } from './nasClient';

const DB_NAME = 'entencenter_offline_db';
const DB_VERSION = 1;
const STORE_ENTRIES = 'entries';
const STORE_BLOBS = 'blobs';

interface StoredBlobRecord {
  downloadKey: string;
  blob: Blob;
}

export function makeOfflineDownloadKey(
  mediaId: string,
  episode?: { season: number; episode: number } | null
): string {
  if (!episode) return mediaId;
  const s = String(episode.season).padStart(2, '0');
  const e = String(episode.episode).padStart(2, '0');
  return `${mediaId}::S${s}E${e}`;
}

export function formatOfflineBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let unitIdx = 0;
  while (value >= 1024 && unitIdx < units.length - 1) {
    value /= 1024;
    unitIdx += 1;
  }
  const formatted = value >= 100 ? value.toFixed(0) : value.toFixed(1).replace('.', ',');
  return `${formatted} ${units[unitIdx]}`;
}

function extractFileNameFromPath(pathValue: string, fallbackTitle: string, mimeType: string): string {
  const cleaned = pathValue.split('?')[0].split('#')[0];
  const lastSegment = cleaned.split(/[\\/]/).filter(Boolean).pop();
  if (lastSegment && lastSegment.includes('.')) {
    return lastSegment;
  }
  const safeBase =
    fallbackTitle
      .trim()
      .replace(/[^a-zA-Z0-9äöüÄÖÜß._-]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'entencenter_medium';
  if (mimeType.startsWith('image/')) return `${safeBase}.jpg`;
  if (mimeType.startsWith('audio/')) return `${safeBase}.mp3`;
  if (mimeType.startsWith('video/')) return `${safeBase}.mp4`;
  if (mimeType === 'application/pdf') return `${safeBase}.pdf`;
  if (mimeType.startsWith('text/')) return `${safeBase}.txt`;
  return safeBase;
}

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB steht auf diesem Gerät nicht zur Verfügung.'));
      return;
    }
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_ENTRIES)) {
        db.createObjectStore(STORE_ENTRIES, { keyPath: 'downloadKey' });
      }
      if (!db.objectStoreNames.contains(STORE_BLOBS)) {
        db.createObjectStore(STORE_BLOBS, { keyPath: 'downloadKey' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Offline-Datenbank konnte nicht geöffnet werden.'));
  });
}

async function fetchBlobWithProgress(
  url: string,
  fallbackMime: string,
  onProgress: (loadedBytes: number, totalBytes: number | null) => void
): Promise<Blob> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Download fehlgeschlagen (HTTP ${response.status}).`);
  }
  const headerLength = response.headers.get('content-length');
  const parsedTotal = headerLength ? Number(headerLength) : null;
  const totalBytes = parsedTotal && Number.isFinite(parsedTotal) && parsedTotal > 0 ? parsedTotal : null;
  const responseMime = response.headers.get('content-type')?.split(';')[0]?.trim() || fallbackMime;

  if (!response.body) {
    const blob = await response.blob();
    onProgress(blob.size, totalBytes ?? blob.size);
    return blob;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      loaded += value.byteLength;
      onProgress(loaded, totalBytes);
    }
  }

  const blobParts: BlobPart[] = chunks.map(
    (chunk) => chunk.buffer.slice(chunk.byteOffset, chunk.byteOffset + chunk.byteLength) as ArrayBuffer
  );
  return new Blob(blobParts, { type: responseMime });
}

export async function listOfflineDownloads(): Promise<OfflineDownloadEntry[]> {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_ENTRIES, 'readonly');
    const store = tx.objectStore(STORE_ENTRIES);
    const req = store.getAll();
    req.onsuccess = () => {
      const list = (req.result as OfflineDownloadEntry[]) ?? [];
      list.sort((a, b) => b.downloadedAt.localeCompare(a.downloadedAt));
      resolve(list);
    };
    req.onerror = () => reject(req.error ?? new Error('Offline-Liste konnte nicht geladen werden.'));
  });
}

export async function getOfflineDownloadEntry(
  downloadKey: string
): Promise<OfflineDownloadEntry | undefined> {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_ENTRIES, 'readonly');
    const store = tx.objectStore(STORE_ENTRIES);
    const req = store.get(downloadKey);
    req.onsuccess = () => resolve(req.result as OfflineDownloadEntry | undefined);
    req.onerror = () => reject(req.error ?? new Error('Offline-Eintrag nicht lesbar.'));
  });
}

export async function getOfflineDownloadBlob(downloadKey: string): Promise<Blob | undefined> {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BLOBS, 'readonly');
    const store = tx.objectStore(STORE_BLOBS);
    const req = store.get(downloadKey);
    req.onsuccess = () => {
      const record = req.result as StoredBlobRecord | undefined;
      resolve(record?.blob);
    };
    req.onerror = () => reject(req.error ?? new Error('Offline-Datei nicht lesbar.'));
  });
}

export async function getOfflineBlobUrl(
  downloadKey: string
): Promise<{ url: string; entry: OfflineDownloadEntry } | null> {
  const [entry, blob] = await Promise.all([
    getOfflineDownloadEntry(downloadKey),
    getOfflineDownloadBlob(downloadKey),
  ]);
  if (!entry || !blob) return null;
  const url = URL.createObjectURL(blob);
  return { url, entry };
}

export async function downloadMediaForOffline(options: {
  item: NasMediaItem;
  episode?: NasSeriesEpisode;
  streamUrl?: string;
  onProgress?: (progress: OfflineDownloadProgress) => void;
}): Promise<OfflineDownloadEntry> {
  const { item, episode, streamUrl, onProgress } = options;
  const downloadKey = makeOfflineDownloadKey(item.id, episode);
  const targetNasPath = episode?.nasPath || item.nasPath || '';
  const targetTitle = episode
    ? `${item.title} · S${String(episode.season).padStart(2, '0')}E${String(episode.episode).padStart(2, '0')} ${episode.title}`
    : item.title;
  const mimeType =
    item.uploadedMimeType ||
    inferMimeTypeFromPath(targetNasPath || item.uploadedFileName || streamUrl || '') ||
    (item.kind === 'image'
      ? 'image/jpeg'
      : item.kind === 'music'
        ? 'audio/mpeg'
        : item.kind === 'other'
          ? 'application/octet-stream'
          : 'video/mp4');
  const fileName = extractFileNameFromPath(
    targetNasPath || item.uploadedFileName || '',
    targetTitle,
    mimeType
  );

  onProgress?.({
    downloadKey,
    mediaId: item.id,
    title: targetTitle,
    status: 'downloading',
    loadedBytes: 0,
    totalBytes: item.uploadedByteSize ?? null,
    percent: 0,
  });

  let storedBlob: Blob | null = null;
  let hasMediaBlob = false;
  let effectiveMime = mimeType;

  if (streamUrl && /^(https?:\/\/|blob:|data:|\/api\/)/i.test(streamUrl)) {
    storedBlob = await fetchBlobWithProgress(streamUrl, mimeType, (loadedBytes, totalBytes) => {
      const percent =
        totalBytes && totalBytes > 0 ? Math.min(99, Math.round((loadedBytes / totalBytes) * 100)) : null;
      onProgress?.({
        downloadKey,
        mediaId: item.id,
        title: targetTitle,
        status: 'downloading',
        loadedBytes,
        totalBytes,
        percent,
      });
    });
    hasMediaBlob = true;
    effectiveMime = storedBlob.type || mimeType;
  } else if (item.kind === 'image' && (episode?.screenshotUrl || item.coverUrl)) {
    try {
      const imgUrl = episode?.screenshotUrl || item.coverUrl;
      storedBlob = await fetchBlobWithProgress(imgUrl, 'image/jpeg', (loadedBytes, totalBytes) => {
        const percent =
          totalBytes && totalBytes > 0 ? Math.min(99, Math.round((loadedBytes / totalBytes) * 100)) : null;
        onProgress?.({
          downloadKey,
          mediaId: item.id,
          title: targetTitle,
          status: 'downloading',
          loadedBytes,
          totalBytes,
          percent,
        });
      });
      hasMediaBlob = true;
      effectiveMime = storedBlob.type || 'image/jpeg';
    } catch {
      storedBlob = null;
      hasMediaBlob = false;
    }
  } else if (item.coverUrl && !item.coverUrl.startsWith('data:image/svg')) {
    try {
      storedBlob = await fetchBlobWithProgress(item.coverUrl, 'image/jpeg', () => {});
      hasMediaBlob = false; // Cover-Vorschau ohne echte NAS-Video/Audio-Quelldatei
    } catch {
      storedBlob = null;
      hasMediaBlob = false;
    }
  }

  const snapshot: NasMediaItem = {
    ...item,
    nasPath: targetNasPath,
    mediaUrl: undefined,
    uploadedFileName: fileName,
    uploadedMimeType: effectiveMime,
    uploadedByteSize: storedBlob?.size ?? item.uploadedByteSize,
    totalDurationMinutes: episode?.durationMinutes ?? item.totalDurationMinutes,
    currentEpisode: episode
      ? {
          season: episode.season,
          episode: episode.episode,
          title: episode.title,
          durationMinutes: episode.durationMinutes,
        }
      : item.currentEpisode,
    isOfflinePlayback: true,
  };

  const entry: OfflineDownloadEntry = {
    downloadKey,
    mediaId: item.id,
    title: item.title,
    kind: item.kind,
    genre: item.genre,
    year: item.year,
    coverUrl: episode?.screenshotUrl || item.coverUrl,
    synopsis: episode?.summary || item.synopsis,
    nasPath: targetNasPath,
    fileName,
    mimeType: effectiveMime,
    fileFormat: item.fileFormat,
    fileSizeLabel: episode?.fileSize || item.fileSize,
    byteSize: storedBlob?.size ?? item.uploadedByteSize ?? 0,
    hasMediaBlob,
    sourceUrl: streamUrl,
    downloadedAt: new Date().toISOString(),
    totalDurationMinutes: episode?.durationMinutes ?? item.totalDurationMinutes,
    fsk: item.fsk,
    episode: episode
      ? {
          season: episode.season,
          episode: episode.episode,
          title: episode.title,
          summary: episode.summary,
          durationMinutes: episode.durationMinutes,
          nasPath: episode.nasPath,
          fileSize: episode.fileSize,
          screenshotUrl: episode.screenshotUrl,
        }
      : undefined,
    mediaSnapshot: snapshot,
  };

  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_ENTRIES, STORE_BLOBS], 'readwrite');
    tx.objectStore(STORE_ENTRIES).put(entry);
    if (storedBlob) {
      tx.objectStore(STORE_BLOBS).put({ downloadKey, blob: storedBlob } satisfies StoredBlobRecord);
    } else {
      tx.objectStore(STORE_BLOBS).delete(downloadKey);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(tx.error ?? new Error('Offline-Datei konnte nicht gespeichert werden.'));
  });

  return entry;
}

export async function deleteOfflineDownload(downloadKey: string): Promise<void> {
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_ENTRIES, STORE_BLOBS], 'readwrite');
    tx.objectStore(STORE_ENTRIES).delete(downloadKey);
    tx.objectStore(STORE_BLOBS).delete(downloadKey);
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(tx.error ?? new Error('Download konnte nicht gelöscht werden.'));
  });
}

export async function deleteSeriesOfflineDownloads(mediaId: string): Promise<void> {
  const all = await listOfflineDownloads();
  const matching = all.filter((entry) => entry.mediaId === mediaId);
  if (matching.length === 0) return;
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_ENTRIES, STORE_BLOBS], 'readwrite');
    const entryStore = tx.objectStore(STORE_ENTRIES);
    const blobStore = tx.objectStore(STORE_BLOBS);
    for (const item of matching) {
      entryStore.delete(item.downloadKey);
      blobStore.delete(item.downloadKey);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(tx.error ?? new Error('Serien-Downloads konnten nicht gelöscht werden.'));
  });
}

export async function clearAllOfflineDownloads(): Promise<void> {
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_ENTRIES, STORE_BLOBS], 'readwrite');
    tx.objectStore(STORE_ENTRIES).clear();
    tx.objectStore(STORE_BLOBS).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(tx.error ?? new Error('Downloads konnten nicht geleert werden.'));
  });
}
