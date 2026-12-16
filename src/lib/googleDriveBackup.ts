import type { User as FirebaseUser } from 'firebase/auth';
import { EncryptedCloudVaultEnvelope, NasUser, UserPreferences } from '../types/marcente';

const GOOGLE_DRIVE_SCOPES = ['https://www.googleapis.com/auth/drive.file'];

export const CLOUD_VAULT_FILE_NAME = 'entencenter-userdata-vault.enc.json';

interface FirebaseAuthBundle {
  auth: import('firebase/auth').Auth;
  GoogleAuthProvider: typeof import('firebase/auth').GoogleAuthProvider;
  onAuthStateChanged: typeof import('firebase/auth').onAuthStateChanged;
  signInWithPopup: typeof import('firebase/auth').signInWithPopup;
  signOut: typeof import('firebase/auth').signOut;
}

let firebaseAuthBundlePromise: Promise<FirebaseAuthBundle> | null = null;

async function getFirebaseAuthBundle(): Promise<FirebaseAuthBundle> {
  if (!firebaseAuthBundlePromise) {
    firebaseAuthBundlePromise = (async () => {
      const [
        { initializeApp, getApps, getApp },
        authMod,
        { default: firebaseConfig },
      ] = await Promise.all([
        import('firebase/app'),
        import('firebase/auth'),
        import('../../firebase-applet-config.json'),
      ]);
      const firebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
      const auth = authMod.getAuth(firebaseApp);
      return {
        auth,
        GoogleAuthProvider: authMod.GoogleAuthProvider,
        onAuthStateChanged: authMod.onAuthStateChanged,
        signInWithPopup: authMod.signInWithPopup,
        signOut: authMod.signOut,
      };
    })().catch((err) => {
      firebaseAuthBundlePromise = null;
      throw err;
    });
  }
  return firebaseAuthBundlePromise;
}

// In-memory only OAuth access token cache (never stored in localStorage or sessionStorage)
let cachedAccessToken: string | null = null;
let cachedTokenExpiresAt = 0;

export class GoogleDriveAuthExpiredError extends Error {
  constructor(message = 'Die Google-Drive-Sitzung ist abgelaufen. Bitte erneut mit Google anmelden.') {
    super(message);
    this.name = 'GoogleDriveAuthExpiredError';
  }
}

export interface DriveBackupFileInfo {
  id: string;
  name: string;
  modifiedTime?: string;
  size?: string;
  webViewLink?: string;
}

export interface BackupWatchHistoryEntry {
  mediaId?: string;
  title: string;
  mediaType?: 'movie' | 'series' | 'image' | 'music' | 'video' | 'other';
  watchedMinutes?: number;
  episodesWatchedCount?: number;
  watchedWithoutDate?: boolean;
  lastWatchedAt?: string | null;
  watchedEpisodeKeys?: string[];
}

export interface BackupRestoreData {
  watchlistMediaIds?: string[];
  watchlistTitles?: string[];
  favoriteSeries?: string[];
  favoriteFilms?: string[];
  favoritePhotoIds?: string[];
  watchHistory?: BackupWatchHistoryEntry[];
}

export interface ProfileBackupPayload {
  schemaVersion: '1.0' | '2.0';
  app: string;
  exportedAt: string;
  profile: {
    id: string;
    username: string;
    displayName: string;
    role: 'admin' | 'family';
    createdAt: string;
    avatarColor: string;
    hasProfilePicture: boolean;
    avatarUrl: string | null;
  };
  preferences: UserPreferences;
  nasSummary: {
    watchlistCount: number;
    watchlistTitles: string[];
    favoriteSeries: string[];
    watchedTitlesCount: number;
  };
  restoreData?: BackupRestoreData;
}

export interface LocalPreRestoreSnapshot {
  savedAt: string;
  username: string;
  preferences: UserPreferences;
  watchlistMediaIds: string[];
  favoriteSeries: string[];
  favoriteFilms: string[];
  favoritePhotoIds: string[];
  watchHistory: BackupWatchHistoryEntry[];
}

const PRE_RESTORE_SNAPSHOT_STORAGE_KEY = 'entencenter_pre_restore_snapshot';

export function saveLocalPreRestoreSnapshot(snapshot: LocalPreRestoreSnapshot): boolean {
  try {
    window.localStorage.setItem(PRE_RESTORE_SNAPSHOT_STORAGE_KEY, JSON.stringify(snapshot));
    return true;
  } catch {
    return false;
  }
}

export function readLocalPreRestoreSnapshot(username?: string): LocalPreRestoreSnapshot | null {
  try {
    const raw = window.localStorage.getItem(PRE_RESTORE_SNAPSHOT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalPreRestoreSnapshot>;
    if (!parsed || typeof parsed !== 'object' || !parsed.preferences || !parsed.savedAt) {
      return null;
    }
    if (
      username &&
      parsed.username &&
      parsed.username.toLowerCase() !== username.toLowerCase()
    ) {
      return null;
    }
    return {
      savedAt: parsed.savedAt,
      username: parsed.username || username || '',
      preferences: parsed.preferences,
      watchlistMediaIds: Array.isArray(parsed.watchlistMediaIds) ? parsed.watchlistMediaIds : [],
      favoriteSeries: Array.isArray(parsed.favoriteSeries) ? parsed.favoriteSeries : [],
      favoriteFilms: Array.isArray(parsed.favoriteFilms) ? parsed.favoriteFilms : [],
      favoritePhotoIds: Array.isArray(parsed.favoritePhotoIds) ? parsed.favoritePhotoIds : [],
      watchHistory: Array.isArray(parsed.watchHistory) ? parsed.watchHistory : [],
    };
  } catch {
    return null;
  }
}

export function clearLocalPreRestoreSnapshot(): void {
  try {
    window.localStorage.removeItem(PRE_RESTORE_SNAPSHOT_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function getInMemoryDriveToken(): string | null {
  if (!cachedAccessToken) return null;
  if (Date.now() >= cachedTokenExpiresAt) {
    cachedAccessToken = null;
    cachedTokenExpiresAt = 0;
    return null;
  }
  return cachedAccessToken;
}

export function clearInMemoryDriveToken(): void {
  cachedAccessToken = null;
  cachedTokenExpiresAt = 0;
}

export function subscribeGoogleAuth(
  callback: (user: FirebaseUser | null, accessToken: string | null) => void
): () => void {
  let cancelled = false;
  let unsubscribe: (() => void) | null = null;

  void getFirebaseAuthBundle()
    .then(({ auth, onAuthStateChanged }) => {
      if (cancelled) return;
      unsubscribe = onAuthStateChanged(auth, (fbUser) => {
        if (!fbUser) {
          clearInMemoryDriveToken();
        }
        callback(fbUser, fbUser ? getInMemoryDriveToken() : null);
      });
    })
    .catch(() => {
      if (!cancelled) {
        callback(null, null);
      }
    });

  return () => {
    cancelled = true;
    unsubscribe?.();
  };
}

export async function signInWithGoogleForDrive(): Promise<{
  user: FirebaseUser;
  accessToken: string;
}> {
  const { auth, GoogleAuthProvider, signInWithPopup } = await getFirebaseAuthBundle();
  const provider = new GoogleAuthProvider();
  for (const scope of GOOGLE_DRIVE_SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({
    prompt: 'select_account',
  });

  const result = await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const accessToken = credential?.accessToken ?? null;

  if (!accessToken) {
    throw new Error(
      'Kein Google-Drive-Zugriffstoken erhalten. Bitte erlaube bei der Anmeldung den Google-Drive-Dateizugriff.'
    );
  }

  cachedAccessToken = accessToken;
  cachedTokenExpiresAt = Date.now() + 50 * 60 * 1000;

  return { user: result.user, accessToken };
}

export async function signOutGoogleForDrive(): Promise<void> {
  clearInMemoryDriveToken();
  const { auth, signOut } = await getFirebaseAuthBundle();
  await signOut(auth);
}

export function getProfileBackupFileName(username: string): string {
  const safeUsername = username.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `entencenter-profil-${safeUsername}.json`;
}

export function formatBackupFileSize(sizeStr?: string | number): string {
  const bytes = typeof sizeStr === 'number' ? sizeStr : Number(sizeStr ?? 0);
  if (!Number.isFinite(bytes) || bytes <= 0) return 'Unbekannte Größe';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1).replace('.', ',')} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2).replace('.', ',')} MB`;
}

function escapeDriveQueryLiteral(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function parseDriveError(res: Response): Promise<never> {
  if (res.status === 401) {
    clearInMemoryDriveToken();
    throw new GoogleDriveAuthExpiredError();
  }
  let detail = `Google Drive HTTP ${res.status}`;
  try {
    const json = (await res.json()) as { error?: { message?: string } };
    if (json?.error?.message) {
      detail = json.error.message;
    }
  } catch {
    // Fallback auf Statuscode
  }
  throw new Error(detail);
}

export async function findProfileBackupFile(
  accessToken: string,
  username: string
): Promise<DriveBackupFileInfo | null> {
  const fileName = getProfileBackupFileName(username);
  const query = `name = '${escapeDriveQueryLiteral(fileName)}' and trashed = false`;
  const params = new URLSearchParams({
    q: query,
    spaces: 'drive',
    fields: 'files(id,name,modifiedTime,size,webViewLink)',
    orderBy: 'modifiedTime desc',
    pageSize: '5',
  });

  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok) {
    await parseDriveError(res);
  }

  const data = (await res.json()) as { files?: DriveBackupFileInfo[] };
  return data.files?.[0] ?? null;
}

export async function listProfileBackupFiles(
  accessToken: string,
  username?: string
): Promise<DriveBackupFileInfo[]> {
  const safePrefix = username
    ? getProfileBackupFileName(username).replace(/\.json$/i, '')
    : 'entencenter-profil-';
  const query = `((name contains '${escapeDriveQueryLiteral(safePrefix)}' or name contains 'entencenter-profil-' or name contains 'marcente-profil-') and trashed = false)`;
  const params = new URLSearchParams({
    q: query,
    spaces: 'drive',
    fields: 'files(id,name,modifiedTime,size,webViewLink)',
    orderBy: 'modifiedTime desc',
    pageSize: '20',
  });

  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok) {
    await parseDriveError(res);
  }

  const data = (await res.json()) as { files?: DriveBackupFileInfo[] };
  const files = data.files ?? [];
  return files.filter((f) => f.name.toLowerCase().endsWith('.json'));
}

export async function downloadProfileBackupFile(
  accessToken: string,
  fileId: string
): Promise<unknown> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (!res.ok) {
    await parseDriveError(res);
  }

  const text = await res.text();
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new Error(
      'Die Backup-Datei enthält kein gültiges JSON-Format und kann nicht wiederhergestellt werden.'
    );
  }
}

export interface ParsedBackupSummary {
  version: string;
  isLegacyV1: boolean;
  exportedAt: string | null;
  username: string | null;
  hasPreferences: boolean;
  watchlistCount: number;
  favoritesCount: number;
  historyCount: number;
}

export type ParseBackupOutcome =
  | {
      ok: true;
      payload: ProfileBackupPayload;
      summary: ParsedBackupSummary;
    }
  | {
      ok: false;
      error: string;
    };

export function parseAndValidateProfileBackup(raw: unknown): ParseBackupOutcome {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ok: false,
      error:
        'Ungültiges Backup-Format: Die ausgewählte Datei ist kein gültiges EntenCenter-Backup.',
    };
  }

  const record = raw as Record<string, unknown>;
  const appName = typeof record.app === 'string' ? record.app.trim() : '';
  const rawVersion = typeof record.schemaVersion === 'string' ? record.schemaVersion.trim() : '';

  if (
    rawVersion &&
    rawVersion !== '1.0' &&
    rawVersion !== '2.0'
  ) {
    return {
      ok: false,
      error: `Dieses Backup verwendet eine nicht unterstützte Schema-Version („${rawVersion}“). Unterstützt werden Version 1.0 und 2.0.`,
    };
  }

  if (
    appName &&
    !/entencenter|marcente/i.test(appName)
  ) {
    return {
      ok: false,
      error: `Die ausgewählte Datei gehört zu einer fremden Anwendung („${appName}“) und kann hier nicht eingespielt werden.`,
    };
  }

  const prefs = record.preferences;
  if (!prefs || typeof prefs !== 'object' || Array.isArray(prefs)) {
    return {
      ok: false,
      error:
        'Das Backup ist unvollständig: Es fehlen die gespeicherten App-Einstellungen.',
    };
  }

  const rawProfile =
    record.profile && typeof record.profile === 'object' && !Array.isArray(record.profile)
      ? (record.profile as Record<string, unknown>)
      : {};
  const rawNasSummary =
    record.nasSummary && typeof record.nasSummary === 'object' && !Array.isArray(record.nasSummary)
      ? (record.nasSummary as Record<string, unknown>)
      : {};
  const rawRestoreData =
    record.restoreData && typeof record.restoreData === 'object' && !Array.isArray(record.restoreData)
      ? (record.restoreData as Record<string, unknown>)
      : null;

  const isLegacyV1 = rawVersion === '1.0' || !rawVersion;
  const watchlistTitlesFromSummary = Array.isArray(rawNasSummary.watchlistTitles)
    ? rawNasSummary.watchlistTitles.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    : [];
  const favoriteSeriesFromSummary = Array.isArray(rawNasSummary.favoriteSeries)
    ? rawNasSummary.favoriteSeries.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    : [];

  const restoreWatchlistIds = Array.isArray(rawRestoreData?.watchlistMediaIds)
    ? rawRestoreData.watchlistMediaIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
    : [];
  const restoreWatchlistTitles = Array.isArray(rawRestoreData?.watchlistTitles)
    ? rawRestoreData.watchlistTitles.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    : watchlistTitlesFromSummary;
  const restoreFavSeries = Array.isArray(rawRestoreData?.favoriteSeries)
    ? rawRestoreData.favoriteSeries.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    : favoriteSeriesFromSummary;
  const restoreFavFilms = Array.isArray(rawRestoreData?.favoriteFilms)
    ? rawRestoreData.favoriteFilms.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    : [];
  const restoreFavPhotos = Array.isArray(rawRestoreData?.favoritePhotoIds)
    ? rawRestoreData.favoritePhotoIds.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    : Array.isArray((prefs as Record<string, unknown>).favoritePhotoIds)
      ? ((prefs as Record<string, unknown>).favoritePhotoIds as unknown[]).filter(
          (t): t is string => typeof t === 'string' && t.trim().length > 0
        )
      : [];
  const restoreHistory = Array.isArray(rawRestoreData?.watchHistory)
    ? rawRestoreData.watchHistory.filter(
        (h): h is BackupWatchHistoryEntry =>
          Boolean(h && typeof h === 'object' && typeof (h as BackupWatchHistoryEntry).title === 'string')
      )
    : [];

  const normalizedPayload: ProfileBackupPayload = {
    schemaVersion: rawVersion === '2.0' ? '2.0' : '1.0',
    app: appName || 'EntenCenter NAS Mediacenter',
    exportedAt:
      typeof record.exportedAt === 'string' && record.exportedAt.trim()
        ? record.exportedAt
        : new Date().toISOString(),
    profile: {
      id: typeof rawProfile.id === 'string' ? rawProfile.id : 'legacy-profile',
      username: typeof rawProfile.username === 'string' ? rawProfile.username : '',
      displayName: typeof rawProfile.displayName === 'string' ? rawProfile.displayName : '',
      role: rawProfile.role === 'admin' ? 'admin' : 'family',
      createdAt:
        typeof rawProfile.createdAt === 'string'
          ? rawProfile.createdAt
          : new Date().toISOString(),
      avatarColor: typeof rawProfile.avatarColor === 'string' ? rawProfile.avatarColor : '#FBBF24',
      hasProfilePicture: Boolean(rawProfile.hasProfilePicture),
      avatarUrl: typeof rawProfile.avatarUrl === 'string' ? rawProfile.avatarUrl : null,
    },
    preferences: prefs as UserPreferences,
    nasSummary: {
      watchlistCount:
        typeof rawNasSummary.watchlistCount === 'number'
          ? rawNasSummary.watchlistCount
          : Math.max(restoreWatchlistIds.length, restoreWatchlistTitles.length),
      watchlistTitles: restoreWatchlistTitles,
      favoriteSeries: restoreFavSeries,
      watchedTitlesCount:
        typeof rawNasSummary.watchedTitlesCount === 'number'
          ? rawNasSummary.watchedTitlesCount
          : restoreHistory.length,
    },
    restoreData: {
      watchlistMediaIds: restoreWatchlistIds,
      watchlistTitles: restoreWatchlistTitles,
      favoriteSeries: restoreFavSeries,
      favoriteFilms: restoreFavFilms,
      favoritePhotoIds: restoreFavPhotos,
      watchHistory: restoreHistory,
    },
  };

  const watchlistCount = Math.max(
    restoreWatchlistIds.length,
    restoreWatchlistTitles.length,
    normalizedPayload.nasSummary.watchlistCount
  );
  const favoritesCount =
    restoreFavSeries.length + restoreFavFilms.length + restoreFavPhotos.length;
  const historyCount = Math.max(
    restoreHistory.length,
    normalizedPayload.nasSummary.watchedTitlesCount
  );

  return {
    ok: true,
    payload: normalizedPayload,
    summary: {
      version: rawVersion || '1.0',
      isLegacyV1,
      exportedAt: typeof record.exportedAt === 'string' ? record.exportedAt : null,
      username: normalizedPayload.profile.username || null,
      hasPreferences: true,
      watchlistCount,
      favoritesCount,
      historyCount,
    },
  };
}

export async function uploadProfileBackupFile(
  accessToken: string,
  payload: ProfileBackupPayload,
  existingFileId?: string
): Promise<DriveBackupFileInfo> {
  const fileName = getProfileBackupFileName(payload.profile.username);
  const metadata = existingFileId
    ? {
        name: fileName,
        description: `EntenCenter Profil-Backup für @${payload.profile.username}`,
      }
    : {
        name: fileName,
        mimeType: 'application/json',
        description: `EntenCenter Profil-Backup für @${payload.profile.username}`,
      };

  const boundary = `entencenter_drive_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(payload, null, 2)}\r\n` +
    `--${boundary}--`;

  const uploadUrl = existingFileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existingFileId)}?uploadType=multipart&fields=id,name,modifiedTime,size,webViewLink`
    : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime,size,webViewLink`;

  const res = await fetch(uploadUrl, {
    method: existingFileId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });

  if (!res.ok) {
    await parseDriveError(res);
  }

  return (await res.json()) as DriveBackupFileInfo;
}

export function buildProfileBackupPayload(
  user: NasUser,
  preferences: UserPreferences,
  nasSummary: ProfileBackupPayload['nasSummary'],
  restoreData?: BackupRestoreData
): ProfileBackupPayload {
  return {
    schemaVersion: '2.0',
    app: 'EntenCenter NAS Mediacenter',
    exportedAt: new Date().toISOString(),
    profile: {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      role: user.role,
      createdAt: user.createdAt,
      avatarColor: user.avatarColor,
      hasProfilePicture: Boolean(user.avatarUrl),
      avatarUrl: user.avatarUrl ?? null,
    },
    preferences,
    nasSummary,
    ...(restoreData ? { restoreData } : {}),
  };
}

export async function findEncryptedCloudVaultFile(
  accessToken: string
): Promise<DriveBackupFileInfo | null> {
  const query = `name = '${escapeDriveQueryLiteral(CLOUD_VAULT_FILE_NAME)}' and trashed = false`;
  const params = new URLSearchParams({
    q: query,
    spaces: 'drive',
    fields: 'files(id,name,modifiedTime,size,webViewLink)',
    orderBy: 'modifiedTime desc',
    pageSize: '5',
  });

  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok) {
    await parseDriveError(res);
  }

  const data = (await res.json()) as { files?: DriveBackupFileInfo[] };
  return data.files?.[0] ?? null;
}

export async function uploadEncryptedCloudVaultFile(
  accessToken: string,
  envelope: EncryptedCloudVaultEnvelope,
  existingFileId?: string | null
): Promise<DriveBackupFileInfo> {
  const metadata = existingFileId
    ? {
        name: CLOUD_VAULT_FILE_NAME,
        description: 'EntenCenter AES-256-GCM verschlüsselter Nutzerdaten-Tresor',
      }
    : {
        name: CLOUD_VAULT_FILE_NAME,
        mimeType: 'application/json',
        description: 'EntenCenter AES-256-GCM verschlüsselter Nutzerdaten-Tresor',
      };

  const boundary = `entencenter_vault_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(envelope, null, 2)}\r\n` +
    `--${boundary}--`;

  const uploadUrl = existingFileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existingFileId)}?uploadType=multipart&fields=id,name,modifiedTime,size,webViewLink`
    : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime,size,webViewLink`;

  const res = await fetch(uploadUrl, {
    method: existingFileId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });

  if (!res.ok) {
    await parseDriveError(res);
  }

  return (await res.json()) as DriveBackupFileInfo;
}

export async function downloadEncryptedCloudVaultFile(
  accessToken: string,
  fileId: string
): Promise<EncryptedCloudVaultEnvelope> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (!res.ok) {
    await parseDriveError(res);
  }

  return (await res.json()) as EncryptedCloudVaultEnvelope;
}

