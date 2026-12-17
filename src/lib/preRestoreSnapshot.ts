import { UserPreferences } from '../types/marcente';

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
