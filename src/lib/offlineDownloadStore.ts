import {
  DeviceStorageConsentState,
  NasMediaItem,
  NasSeriesEpisode,
  OfflineDownloadEntry,
  OfflineDownloadProgress,
} from '../types/marcente';
import { inferMimeTypeFromPath } from './nasClient';

const DB_NAME = 'entencenter_offline_db';
const DB_VERSION = 2;
const STORE_ENTRIES = 'entries';
const STORE_BLOBS = 'blobs';
const STORE_HANDLES = 'handles';
const DEVICE_FOLDER_HANDLE_KEY = 'primary_device_folder';
const STORAGE_CONSENT_KEY = 'entencenter_device_storage_consent_v1';

interface StoredBlobRecord {
  downloadKey: string;
  blob: Blob;
}

interface StoredHandleRecord {
  id: string;
  handle: FileSystemDirectoryHandle;
}

interface DirectoryPickerWindow extends Window {
  showDirectoryPicker?: (options?: {
    id?: string;
    mode?: 'read' | 'readwrite';
    startIn?: string;
  }) => Promise<FileSystemDirectoryHandle>;
  EntenCenterAndroid?: {
    isNativeApp?: () => boolean;
    getDeviceStorageConsentState?: () => string;
    requestDeviceStorageAccess?: () => boolean;
    pickDeviceDownloadFolder?: () => boolean;
    verifyDeviceStorageLocation?: () => string;
    revokeDeviceStorageAccess?: () => boolean;
  };
}

interface AndroidStorageConsentEventDetail {
  granted?: boolean;
  grantedAt?: string;
  storageMode?: 'device_app_storage' | 'device_folder';
  folderLabel?: string;
  persistedStorage?: boolean;
  hasNativePermissions?: boolean;
  denied?: boolean;
  cancelled?: boolean;
  message?: string;
}

interface PermissionAwareDirectoryHandle extends FileSystemDirectoryHandle {
  queryPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
}

const DEFAULT_CONSENT: DeviceStorageConsentState = {
  granted: false,
  storageMode: 'device_app_storage',
  folderLabel: 'Noch nicht freigegeben',
};

function getAndroidStorageBridge() {
  if (typeof window === 'undefined') return undefined;
  const android = (window as DirectoryPickerWindow).EntenCenterAndroid;
  if (!android?.isNativeApp?.()) return undefined;
  if (
    typeof android.getDeviceStorageConsentState !== 'function' &&
    typeof android.requestDeviceStorageAccess !== 'function'
  ) {
    return undefined;
  }
  return android;
}

export function supportsDirectoryPicker(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof (window as DirectoryPickerWindow).showDirectoryPicker === 'function') {
    return true;
  }
  return typeof getAndroidStorageBridge()?.pickDeviceDownloadFolder === 'function';
}

function normalizeConsentPayload(
  parsed: Partial<DeviceStorageConsentState> | null | undefined
): DeviceStorageConsentState {
  if (!parsed) return DEFAULT_CONSENT;
  return {
    granted: Boolean(parsed.granted),
    grantedAt: parsed.grantedAt || undefined,
    storageMode: parsed.storageMode === 'device_folder' ? 'device_folder' : 'device_app_storage',
    folderLabel:
      typeof parsed.folderLabel === 'string' && parsed.folderLabel.trim().length > 0
        ? parsed.folderLabel
        : parsed.granted
          ? 'Gerätespeicher (App-Cache)'
          : 'Noch nicht freigegeben',
    persistedStorage: parsed.persistedStorage,
  };
}

export function getDeviceStorageConsent(): DeviceStorageConsentState {
  if (typeof window === 'undefined') return DEFAULT_CONSENT;
  const android = getAndroidStorageBridge();
  if (android?.getDeviceStorageConsentState) {
    try {
      const nativeRaw = android.getDeviceStorageConsentState();
      if (nativeRaw) {
        const normalized = normalizeConsentPayload(
          JSON.parse(nativeRaw) as Partial<DeviceStorageConsentState>
        );
        saveDeviceStorageConsent(normalized);
        return normalized;
      }
    } catch {
      // Fallback to localStorage below
    }
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_CONSENT_KEY);
    if (!raw) return DEFAULT_CONSENT;
    return normalizeConsentPayload(JSON.parse(raw) as Partial<DeviceStorageConsentState>);
  } catch {
    return DEFAULT_CONSENT;
  }
}

function saveDeviceStorageConsent(consent: DeviceStorageConsentState): DeviceStorageConsentState {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_CONSENT_KEY, JSON.stringify(consent));
    } catch {
      // ignore storage quota errors
    }
  }
  return consent;
}

function waitForNativeStorageConsentEvent(
  invokeNative: () => boolean
): Promise<AndroidStorageConsentEventDetail> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined') {
      reject(new Error('Kein Browser-Fenster verfügbar.'));
      return;
    }
    let settled = false;
    const cleanup = () => {
      window.removeEventListener('entencenter-storage-consent', onConsentEvent as EventListener);
      window.clearTimeout(timeoutId);
    };
    const onConsentEvent = (event: Event) => {
      if (settled) return;
      settled = true;
      cleanup();
      const detail = (event as CustomEvent<AndroidStorageConsentEventDetail>).detail ?? {};
      resolve(detail);
    };
    const timeoutId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(normalizeConsentPayload(getDeviceStorageConsent()));
    }, 120000);

    window.addEventListener('entencenter-storage-consent', onConsentEvent as EventListener);
    let started = false;
    try {
      started = invokeNative();
    } catch (err) {
      settled = true;
      cleanup();
      reject(err instanceof Error ? err : new Error('Gerätezugriff konnte nicht angefordert werden.'));
      return;
    }
    if (!started) {
      settled = true;
      cleanup();
      reject(new Error('Gerätezugriffsdialog konnte nicht gestartet werden.'));
    }
  });
}

async function requestPersistentBrowserStorage(): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      return await navigator.storage.persist();
    }
  } catch {
    // ignore
  }
  return false;
}

export async function approveDeviceAppStorage(): Promise<DeviceStorageConsentState> {
  const android = getAndroidStorageBridge();
  if (android?.requestDeviceStorageAccess) {
    const detail = await waitForNativeStorageConsentEvent(() =>
      android.requestDeviceStorageAccess!()
    );
    const consent = saveDeviceStorageConsent(normalizeConsentPayload(detail));
    if (detail.denied || !consent.granted) {
      throw new Error(
        detail.message || 'Der Zugriff auf den Gerätespeicher wurde im Systemdialog abgelehnt.'
      );
    }
    return consent;
  }

  const persisted = await requestPersistentBrowserStorage();
  return saveDeviceStorageConsent({
    granted: true,
    grantedAt: new Date().toISOString(),
    storageMode: 'device_app_storage',
    folderLabel: 'Gerätespeicher (App-Cache)',
    persistedStorage: persisted,
  });
}

export async function revokeDeviceStorageConsent(): Promise<DeviceStorageConsentState> {
  const android = getAndroidStorageBridge();
  if (android?.revokeDeviceStorageAccess) {
    try {
      android.revokeDeviceStorageAccess();
    } catch {
      // ignore
    }
  }
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_HANDLES, 'readwrite');
      tx.objectStore(STORE_HANDLES).delete(DEVICE_FOLDER_HANDLE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
  return saveDeviceStorageConsent(DEFAULT_CONSENT);
}

export async function pickAndAuthorizeDeviceFolder(): Promise<DeviceStorageConsentState> {
  const android = getAndroidStorageBridge();
  if (android?.pickDeviceDownloadFolder) {
    const detail = await waitForNativeStorageConsentEvent(() =>
      android.pickDeviceDownloadFolder!()
    );
    if (detail.cancelled) {
      throw new Error(detail.message || 'Ordnerauswahl abgebrochen.');
    }
    const consent = saveDeviceStorageConsent(normalizeConsentPayload(detail));
    if (!consent.granted) {
      throw new Error(detail.message || 'Der Geräteordner wurde nicht freigegeben.');
    }
    return consent;
  }

  if (typeof (window as DirectoryPickerWindow).showDirectoryPicker !== 'function') {
    return approveDeviceAppStorage();
  }
  const picker = (window as DirectoryPickerWindow).showDirectoryPicker!;
  const handle = (await picker({
    id: 'entencenter-downloads',
    mode: 'readwrite',
  })) as PermissionAwareDirectoryHandle;

  if (handle.requestPermission) {
    const perm = await handle.requestPermission({ mode: 'readwrite' });
    if (perm !== 'granted') {
      throw new Error('Der Zugriff auf den gewählten Geräteordner wurde nicht genehmigt.');
    }
  }

  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_HANDLES, 'readwrite');
    tx.objectStore(STORE_HANDLES).put({
      id: DEVICE_FOLDER_HANDLE_KEY,
      handle,
    } satisfies StoredHandleRecord);
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(tx.error ?? new Error('Speicherordner-Freigabe konnte nicht gespeichert werden.'));
  });

  const persisted = await requestPersistentBrowserStorage();
  return saveDeviceStorageConsent({
    granted: true,
    grantedAt: new Date().toISOString(),
    storageMode: 'device_folder',
    folderLabel: `Geräteordner: ${handle.name}`,
    persistedStorage: persisted,
  });
}

async function getSavedDirectoryHandle(): Promise<PermissionAwareDirectoryHandle | null> {
  try {
    const db = await openOfflineDb();
    const record = await new Promise<StoredHandleRecord | undefined>((resolve) => {
      const tx = db.transaction(STORE_HANDLES, 'readonly');
      const req = tx.objectStore(STORE_HANDLES).get(DEVICE_FOLDER_HANDLE_KEY);
      req.onsuccess = () => resolve(req.result as StoredHandleRecord | undefined);
      req.onerror = () => resolve(undefined);
    });
    const handle = record?.handle as PermissionAwareDirectoryHandle | undefined;
    if (!handle) return null;
    if (handle.queryPermission) {
      const perm = await handle.queryPermission({ mode: 'readwrite' });
      if (perm !== 'granted') return null;
    }
    return handle;
  } catch {
    return null;
  }
}

export async function verifyAndSyncAuthorizedDeviceFolder(): Promise<{
  accessible: boolean;
  fileCount: number;
  folderName: string | null;
}> {
  const android = getAndroidStorageBridge();
  if (android?.verifyDeviceStorageLocation) {
    try {
      const raw = android.verifyDeviceStorageLocation();
      const parsed = JSON.parse(raw) as {
        accessible?: boolean;
        fileCount?: number;
        folderName?: string | null;
      };
      return {
        accessible: Boolean(parsed.accessible),
        fileCount: typeof parsed.fileCount === 'number' ? parsed.fileCount : 0,
        folderName: typeof parsed.folderName === 'string' ? parsed.folderName : null,
      };
    } catch {
      // Fallback below
    }
  }

  const handle = await getSavedDirectoryHandle();
  const handleWithValues = handle as
    | (PermissionAwareDirectoryHandle & { values?: () => AsyncIterable<FileSystemHandle> })
    | null;
  if (!handleWithValues || typeof handleWithValues.values !== 'function') {
    const consent = getDeviceStorageConsent();
    return {
      accessible: consent.granted,
      fileCount: 0,
      folderName: null,
    };
  }
  let count = 0;
  for await (const child of handleWithValues.values()) {
    if (child.kind === 'file') count += 1;
  }
  return {
    accessible: true,
    fileCount: count,
    folderName: handleWithValues.name,
  };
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
      if (!db.objectStoreNames.contains(STORE_HANDLES)) {
        db.createObjectStore(STORE_HANDLES, { keyPath: 'id' });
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
  if (!entry) return null;
  if (blob) {
    const url = URL.createObjectURL(blob);
    return { url, entry };
  }
  const dirHandle = await getSavedDirectoryHandle();
  if (dirHandle && entry.fileName) {
    try {
      const fileHandle = await dirHandle.getFileHandle(entry.fileName);
      const file = await fileHandle.getFile();
      const url = URL.createObjectURL(file);
      return { url, entry };
    } catch {
      return null;
    }
  }
  return null;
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
      hasMediaBlob = false;
    } catch {
      storedBlob = null;
      hasMediaBlob = false;
    }
  }

  if (storedBlob) {
    const dirHandle = await getSavedDirectoryHandle();
    if (dirHandle) {
      try {
        const fileHandle = await dirHandle.getFileHandle(fileName, { create: true });
        const writable = await fileHandle.createWritable();
        await writable.write(storedBlob);
        await writable.close();
      } catch {
        // Fallback bleibt in IndexedDB gespeichert
      }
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
          watched: episode.watched,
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

export async function updateOfflineDownloadWatchedState(
  mediaId: string,
  scope: 'item' | 'season' | 'episode',
  watched: boolean,
  episode?: { season: number; episode: number }
): Promise<void> {
  const all = await listOfflineDownloads();
  const matching = all.filter((entry) => {
    if (entry.mediaId !== mediaId) return false;
    if (scope === 'episode' && episode) {
      return (
        entry.episode?.season === episode.season &&
        entry.episode?.episode === episode.episode
      );
    }
    if (scope === 'season' && episode) {
      return entry.episode?.season === episode.season;
    }
    return true;
  });
  if (matching.length === 0) return;

  const nowIso = new Date().toISOString();
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_ENTRIES, 'readwrite');
    const store = tx.objectStore(STORE_ENTRIES);
    for (const entry of matching) {
      const nextDuration = Math.max(1, entry.totalDurationMinutes || entry.mediaSnapshot.totalDurationMinutes || 60);
      const updatedEpisode = entry.episode
        ? {
            ...entry.episode,
            watched,
          }
        : undefined;
      const updatedSnapshot: NasMediaItem = {
        ...entry.mediaSnapshot,
        watchedMinutes: watched ? nextDuration : 0,
        lastWatchedAt: watched ? nowIso : null,
        watchedWithoutDate: false,
        episodes: entry.mediaSnapshot.episodes?.map((ep) => {
          if (scope === 'episode' && episode) {
            return ep.season === episode.season && ep.episode === episode.episode
              ? { ...ep, watched }
              : ep;
          }
          if (scope === 'season' && episode) {
            return ep.season === episode.season ? { ...ep, watched } : ep;
          }
          return { ...ep, watched };
        }),
      };
      store.put({
        ...entry,
        episode: updatedEpisode,
        mediaSnapshot: updatedSnapshot,
      } satisfies OfflineDownloadEntry);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(tx.error ?? new Error('Gesehen-Status für Downloads konnte nicht gespeichert werden.'));
  });
}

export async function deleteOfflineDownload(downloadKey: string): Promise<void> {
  const entry = await getOfflineDownloadEntry(downloadKey).catch(() => undefined);
  if (entry?.fileName) {
    const dirHandle = await getSavedDirectoryHandle();
    if (dirHandle) {
      await dirHandle.removeEntry(entry.fileName).catch(() => null);
    }
  }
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
  const dirHandle = await getSavedDirectoryHandle();
  if (dirHandle) {
    for (const item of matching) {
      if (item.fileName) {
        await dirHandle.removeEntry(item.fileName).catch(() => null);
      }
    }
  }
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
  const all = await listOfflineDownloads().catch(() => []);
  const dirHandle = await getSavedDirectoryHandle();
  if (dirHandle) {
    for (const item of all) {
      if (item.fileName) {
        await dirHandle.removeEntry(item.fileName).catch(() => null);
      }
    }
  }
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
