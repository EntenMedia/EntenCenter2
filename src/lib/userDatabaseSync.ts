import {
  DEFAULT_AUTO_THEME_CONFIG,
  DEFAULT_BATTERY_SAVER_CONFIG,
  DEFAULT_CUSTOM_THEME_SETTINGS,
  DEFAULT_DESIGN5_CUSTOM_PALETTE,
  DEFAULT_USER_PREFERENCES,
  normalizeDesign3CategoryColors,
  normalizeDesign4Colors,
  normalizeDesign5Config,
  normalizeDuckAssistantOpeningWord,
  normalizeDuckAssistantToneStyle,
  normalizeFavoritePhotoIds,
  normalizeGoogleTvSelectedChannels,
  normalizePhotoSlideshowOptions,
  normalizePlayerBottomBarDisplayMode,
  normalizePlayerBottomBarLayout,
  normalizePlayerTopRow2,
  normalizePlayerTopRow2DisplayMode,
  resolveCalendarNotificationSettings,
  toLegacyCalendarNotificationMode,
  type CalendarRelease,
  type NasMediaItem,
  type NasSavedCollection,
  type ThemePresetId,
  type UserPreferences,
} from '../types/marcente';
import { normalizeAutoThemeConfig } from './autoTheme';
import { normalizeEqualizerBands, normalizeEqualizerPresetId } from './audioEqualizer';
import { normalizeBatterySaverConfig } from './batterySaver';
import {
  normalizeCalendarDisplaySettings,
  readStoredCalendarDisplaySettings,
  saveStoredCalendarDisplaySettings,
} from './calendarDisplaySettings';
import {
  isBridgeMediaItemWatched,
  mergeBridgeWatchHistoryRecords,
  normalizeClientNasPath,
  normalizeNasScanComparisonPath,
  readFileFromNasBridge,
  readLocalBridgeCatalog,
  readLocalBridgeCollections,
  readLocalBridgeWatchHistory,
  saveLocalBridgeCatalog,
  saveLocalBridgeCollections,
  saveLocalBridgeWatchHistory,
  stripEphemeralMediaUrlForCatalog,
  syncBridgeWatchHistoryFromItems,
  writeFileToNasBridge,
  type BridgeWatchHistoryRecord,
  type NasFileBridgeTarget,
} from './nasClient';

export const USER_DB_VERSION = 2 as const;

export const PREFS_STORAGE_KEY = 'entencenter_user_preferences';
export const LEGACY_PREFS_STORAGE_KEY = 'marcente_user_preferences';
export const PREFS_UPDATED_AT_STORAGE_KEY = 'entencenter_user_preferences_updated_at';
export const BRIDGE_FILM_PREFS_KEY = 'entencenter_bridge_film_prefs_v1';
export const BRIDGE_SERIES_MANUAL_KEY = 'entencenter_bridge_manual_series_v1';
export const BRIDGE_SERIES_PREFS_KEY = 'entencenter_bridge_series_prefs_v1';
export const BRIDGE_FAVORITES_UPDATED_AT_KEY = 'entencenter_bridge_favorites_updated_at_v1';

const USER_DB_LOCAL_KEY_PREFIX = 'entencenter_user_db_v2_';
const ACTIVE_SYNC_USER_KEY = 'entencenter_active_sync_user_v2';
const SYNC_DEVICE_ID_KEY = 'entencenter_device_id';

export interface UserWatchlistDbState {
  ids: string[];
  paths: string[];
  addedIds: Record<string, string>;
  removedIds: Record<string, string>;
  addedPaths: Record<string, string>;
  removedPaths: Record<string, string>;
  updatedAt: string;
}

export interface UserFavoritesDbState {
  seriesPinned: Record<string, string>;
  seriesMuted: Record<string, string>;
  seriesAuto: Record<string, string>;
  filmPinned: Record<string, string>;
  filmMuted: Record<string, string>;
  filmUnpinned: Record<string, string>;
  manualSeries: CalendarRelease[];
  manualSeriesDeletedIds: Record<string, string>;
  updatedAt: string;
}

export interface UserCanonicalDatabase {
  version: 2;
  username: string;
  safeUsername: string;
  revision: number;
  updatedAt: string;
  lastWriterDeviceId: string;
  preferences: UserPreferences;
  preferencesUpdatedAt: string;
  watchHistory: BridgeWatchHistoryRecord[];
  watchHistoryUpdatedAt: string;
  watchlist: UserWatchlistDbState;
  favorites: UserFavoritesDbState;
  collections: NasSavedCollection[];
  collectionsDeletedIds: Record<string, string>;
  collectionsUpdatedAt: string;
}

export interface BridgeFavoritesCompatSnapshot {
  seriesPinned: string[];
  seriesMuted: string[];
  filmPinned: string[];
  filmMuted: string[];
  manualSeries: CalendarRelease[];
  manualSeriesDeletedIds?: Record<string, string>;
  seriesAuto?: Record<string, string>;
  filmUnpinned?: Record<string, string>;
  seriesPinnedTs?: Record<string, string>;
  seriesMutedTs?: Record<string, string>;
  filmPinnedTs?: Record<string, string>;
  filmMutedTs?: Record<string, string>;
  updatedAt: string;
}

export type CanonicalDbSectionName =
  | 'preferences'
  | 'watchHistory'
  | 'watchlist'
  | 'favorites'
  | 'collections';

export function toSafeUserKey(username?: string | null): string {
  const clean = (username ?? '').trim().toLowerCase().replace(/[^\w.-]/g, '_');
  return clean || 'admin';
}

export function toLegacySafeUserKey(username?: string | null): string {
  const clean = (username ?? '').trim().replace(/[^\w.-]/g, '_');
  return clean || 'admin';
}

export function resolveCanonicalUsername(
  ...candidates: Array<string | null | undefined>
): string {
  for (const c of candidates) {
    if (typeof c === 'string' && c.trim().length > 0) {
      return c.trim();
    }
  }
  return 'admin';
}

export function getOrCreateSyncDeviceId(): string {
  if (typeof window === 'undefined') return 'device-web';
  try {
    const existing = window.localStorage.getItem(SYNC_DEVICE_ID_KEY);
    if (existing && existing.trim()) return existing.trim();
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `dev-${crypto.randomUUID()}`
        : `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    window.localStorage.setItem(SYNC_DEVICE_ID_KEY, generated);
    return generated;
  } catch {
    return `dev-${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function normalizeFavoriteTitleKey(title: string): string {
  return title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function buildPathVariants(rawPath?: string | null): string[] {
  const norm = normalizeNasScanComparisonPath(rawPath);
  if (!norm) return [];
  const variants = new Set<string>([norm]);
  const strippedFritz = norm.replace(/^\/fritz\.nas(?=\/|$)/i, '');
  if (strippedFritz && strippedFritz !== norm) {
    variants.add(strippedFritz.startsWith('/') ? strippedFritz : `/${strippedFritz}`);
  }
  return Array.from(variants);
}

function parseIsoMs(raw?: string | null): number {
  if (!raw || typeof raw !== 'string') return 0;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : 0;
}

export function monotonicUpdatedAtIso(
  candidateIso?: string | null,
  ...existingIsos: Array<string | null | undefined>
): string {
  let maxMs = candidateIso ? parseIsoMs(candidateIso) : Date.now();
  if (!Number.isFinite(maxMs) || maxMs <= 0) maxMs = Date.now();
  let maxExistingMs = 0;
  for (const iso of existingIsos) {
    const ms = parseIsoMs(iso);
    if (ms > maxExistingMs) maxExistingMs = ms;
  }
  if (maxExistingMs >= maxMs) {
    maxMs = maxExistingMs + 1;
  }
  return new Date(maxMs).toISOString();
}

export function normalizeUserPreferencesForDb(
  parsed?: Partial<UserPreferences> | null
): UserPreferences {
  if (!parsed || typeof parsed !== 'object') {
    return { ...DEFAULT_USER_PREFERENCES };
  }
  const theme: ThemePresetId = parsed.theme ?? DEFAULT_USER_PREFERENCES.theme;
  const tvTheme: ThemePresetId | undefined =
    typeof parsed.tvTheme === 'string' && parsed.tvTheme.trim().length > 0
      ? (parsed.tvTheme as ThemePresetId)
      : undefined;
  const bar = normalizePlayerBottomBarLayout(
    parsed.playerBottomBarLeft,
    parsed.playerBottomBarRight
  );
  return {
    theme,
    ...(tvTheme ? { tvTheme } : {}),
    customTheme: parsed.customTheme
      ? {
          activeFor:
            parsed.customTheme.activeFor === 'design1' ||
            parsed.customTheme.activeFor === 'design2' ||
            parsed.customTheme.activeFor === 'design3' ||
            parsed.customTheme.activeFor === 'design5'
              ? parsed.customTheme.activeFor
              : 'none',
          design1: {
            ...DEFAULT_CUSTOM_THEME_SETTINGS.design1,
            ...(parsed.customTheme.design1 ?? {}),
          },
          design2: {
            ...DEFAULT_CUSTOM_THEME_SETTINGS.design2,
            ...(parsed.customTheme.design2 ?? {}),
          },
          design3: {
            ...DEFAULT_CUSTOM_THEME_SETTINGS.design3,
            ...(parsed.customTheme.design3 ?? {}),
          },
          design5: {
            ...DEFAULT_DESIGN5_CUSTOM_PALETTE,
            ...(parsed.customTheme.design5 ?? {}),
          },
        }
      : DEFAULT_CUSTOM_THEME_SETTINGS,
    autoTheme: normalizeAutoThemeConfig(
      parsed.autoTheme ?? DEFAULT_AUTO_THEME_CONFIG,
      theme
    ),
    design3CategoryColors: normalizeDesign3CategoryColors(parsed.design3CategoryColors),
    design4Colors: normalizeDesign4Colors(parsed.design4Colors),
    design5Config: normalizeDesign5Config(parsed.design5Config),
    homeSectionOrder:
      Array.isArray(parsed.homeSectionOrder) && parsed.homeSectionOrder.length > 0
        ? parsed.homeSectionOrder
        : DEFAULT_USER_PREFERENCES.homeSectionOrder,
    hiddenHomeSections: Array.isArray(parsed.hiddenHomeSections)
      ? parsed.hiddenHomeSections
      : DEFAULT_USER_PREFERENCES.hiddenHomeSections,
    tvHomeSectionOrder:
      Array.isArray(parsed.tvHomeSectionOrder) && parsed.tvHomeSectionOrder.length > 0
        ? parsed.tvHomeSectionOrder
        : undefined,
    tvHiddenHomeSections: Array.isArray(parsed.tvHiddenHomeSections)
      ? parsed.tvHiddenHomeSections
      : undefined,
    showHomeCategoryTabs: parsed.showHomeCategoryTabs === true,
    showHomeFilterSearch: parsed.showHomeFilterSearch === true,
    showHeaderDpadIndicator: parsed.showHeaderDpadIndicator === true,
    tvBackLongPressMode: parsed.tvBackLongPressMode === 'fast' ? 'fast' : 'off',
    reduceAnimations: parsed.reduceAnimations === true,
    audioPlayerMode:
      parsed.audioPlayerMode === 'external'
        ? 'external'
        : DEFAULT_USER_PREFERENCES.audioPlayerMode,
    duckAssistantEnabled: parsed.duckAssistantEnabled !== false,
    duckAssistantToneStyle: normalizeDuckAssistantToneStyle(parsed.duckAssistantToneStyle),
    duckAssistantOpeningWord: normalizeDuckAssistantOpeningWord(parsed.duckAssistantOpeningWord),
    playerControlsTimeoutSec:
      typeof parsed.playerControlsTimeoutSec === 'number' && parsed.playerControlsTimeoutSec >= 0
        ? parsed.playerControlsTimeoutSec
        : DEFAULT_USER_PREFERENCES.playerControlsTimeoutSec,
    playerSeekBackwardSec:
      typeof parsed.playerSeekBackwardSec === 'number' && parsed.playerSeekBackwardSec >= 5
        ? parsed.playerSeekBackwardSec
        : DEFAULT_USER_PREFERENCES.playerSeekBackwardSec,
    playerSeekForwardSec:
      typeof parsed.playerSeekForwardSec === 'number' && parsed.playerSeekForwardSec >= 5
        ? parsed.playerSeekForwardSec
        : DEFAULT_USER_PREFERENCES.playerSeekForwardSec,
    playerSuspendHomeDuringPlayback: parsed.playerSuspendHomeDuringPlayback !== false,
    playerTvPerformanceMode: parsed.playerTvPerformanceMode !== false,
    playerTvUpscalingEnabled: parsed.playerTvUpscalingEnabled === true,
    playerTvUpscalingFilter:
      parsed.playerTvUpscalingFilter === 'smooth' ||
      parsed.playerTvUpscalingFilter === 'fallback'
        ? parsed.playerTvUpscalingFilter
        : 'sharpen',
    playerMobileEnhanceEnabled: parsed.playerMobileEnhanceEnabled === true,
    playerMobileEnhanceFilter:
      parsed.playerMobileEnhanceFilter === 'contrast' ? 'contrast' : 'sharpen',
    playerEqualizerPreset: normalizeEqualizerPresetId(parsed.playerEqualizerPreset),
    playerEqualizerCustomBands: normalizeEqualizerBands(parsed.playerEqualizerCustomBands),
    playerNightMode:
      parsed.playerNightMode === 'voice' || parsed.playerNightMode === 'night'
        ? parsed.playerNightMode
        : 'off',
    playerSubtitleSize:
      parsed.playerSubtitleSize === 'small' ||
      parsed.playerSubtitleSize === 'large' ||
      parsed.playerSubtitleSize === 'xlarge'
        ? parsed.playerSubtitleSize
        : 'medium',
    playerSubtitleBg:
      parsed.playerSubtitleBg === 'none' ||
      parsed.playerSubtitleBg === 'soft' ||
      parsed.playerSubtitleBg === 'box'
        ? parsed.playerSubtitleBg
        : 'dark',
    playerSubtitleColor:
      parsed.playerSubtitleColor === 'amber' || parsed.playerSubtitleColor === 'cyan'
        ? parsed.playerSubtitleColor
        : 'white',
    playerCrossfadeSec:
      typeof parsed.playerCrossfadeSec === 'number' &&
      [0, 2, 4, 6, 8].includes(parsed.playerCrossfadeSec)
        ? parsed.playerCrossfadeSec
        : DEFAULT_USER_PREFERENCES.playerCrossfadeSec,
    playerShowSkipIntro:
      parsed.playerShowSkipIntro !== undefined
        ? parsed.playerShowSkipIntro !== false
        : DEFAULT_USER_PREFERENCES.playerShowSkipIntro,
    playerAutoNextCountdownSec:
      typeof parsed.playerAutoNextCountdownSec === 'number' &&
      parsed.playerAutoNextCountdownSec >= 0
        ? parsed.playerAutoNextCountdownSec
        : DEFAULT_USER_PREFERENCES.playerAutoNextCountdownSec,
    playerBottomBarLeft: bar.left,
    playerBottomBarRight: bar.right,
    playerBottomBarDisplayMode: normalizePlayerBottomBarDisplayMode(
      parsed.playerBottomBarDisplayMode
    ),
    playerTopRow2: normalizePlayerTopRow2(parsed.playerTopRow2),
    playerTopRow2DisplayMode: normalizePlayerTopRow2DisplayMode(
      parsed.playerTopRow2DisplayMode
    ),
    playerEndlessMixEnabled: parsed.playerEndlessMixEnabled !== false,
    playerReplayGainEnabled: parsed.playerReplayGainEnabled !== false,
    favoritePhotoIds: normalizeFavoritePhotoIds(parsed.favoritePhotoIds),
    calendarSeriesStartsScope: resolveCalendarNotificationSettings(parsed).seriesStartsScope,
    calendarNewEpisodesScope: resolveCalendarNotificationSettings(parsed).newEpisodesScope,
    calendarNotificationMode: toLegacyCalendarNotificationMode(
      resolveCalendarNotificationSettings(parsed)
    ),
    calendarDisplaySettings: normalizeCalendarDisplaySettings(parsed.calendarDisplaySettings),
    filmNotificationMode:
      parsed.filmNotificationMode ?? DEFAULT_USER_PREFERENCES.filmNotificationMode,
    batterySaver: normalizeBatterySaverConfig(
      parsed.batterySaver ?? DEFAULT_BATTERY_SAVER_CONFIG
    ),
    photoSlideshow: parsed.photoSlideshow
      ? normalizePhotoSlideshowOptions(parsed.photoSlideshow)
      : DEFAULT_USER_PREFERENCES.photoSlideshow,
    googleTvSelectedChannels: normalizeGoogleTvSelectedChannels(parsed.googleTvSelectedChannels),
    ...(typeof parsed.updatedAt === 'string' && parsed.updatedAt.trim()
      ? { updatedAt: parsed.updatedAt.trim() }
      : {}),
  };
}

export function buildPreferencesSignatureForDb(prefs: UserPreferences): string {
  const { updatedAt: _omitUpdatedAt, ...rest } = prefs;
  return JSON.stringify(rest);
}

export function buildEmptyWatchlistState(updatedAt = ''): UserWatchlistDbState {
  return {
    ids: [],
    paths: [],
    addedIds: {},
    removedIds: {},
    addedPaths: {},
    removedPaths: {},
    updatedAt,
  };
}

export function buildEmptyFavoritesState(updatedAt = ''): UserFavoritesDbState {
  return {
    seriesPinned: {},
    seriesMuted: {},
    seriesAuto: {},
    filmPinned: {},
    filmMuted: {},
    filmUnpinned: {},
    manualSeries: [],
    manualSeriesDeletedIds: {},
    updatedAt,
  };
}

export function createEmptyUserCanonicalDatabase(username: string): UserCanonicalDatabase {
  const cleanUser = resolveCanonicalUsername(username);
  return {
    version: USER_DB_VERSION,
    username: cleanUser,
    safeUsername: toSafeUserKey(cleanUser),
    revision: 0,
    updatedAt: '',
    lastWriterDeviceId: getOrCreateSyncDeviceId(),
    preferences: { ...DEFAULT_USER_PREFERENCES },
    preferencesUpdatedAt: '',
    watchHistory: [],
    watchHistoryUpdatedAt: '',
    watchlist: buildEmptyWatchlistState(''),
    favorites: buildEmptyFavoritesState(''),
    collections: [],
    collectionsDeletedIds: {},
    collectionsUpdatedAt: '',
  };
}

function normalizeStringTsMap(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const cleanKey = k.trim();
    if (!cleanKey) continue;
    if (typeof v === 'string' && v.trim()) {
      out[cleanKey] = v.trim();
    }
  }
  return out;
}

function normalizeStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of raw) {
    if (typeof entry === 'string') {
      const clean = entry.trim();
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        out.push(clean);
      }
    }
  }
  return out;
}

function resolveWatchlistListsFromMaps(
  addedIds: Record<string, string>,
  removedIds: Record<string, string>,
  addedPaths: Record<string, string>,
  removedPaths: Record<string, string>
): { ids: string[]; paths: string[] } {
  const ids: string[] = [];
  for (const [id, addTs] of Object.entries(addedIds)) {
    const remTs = removedIds[id];
    if (!remTs || parseIsoMs(addTs) > parseIsoMs(remTs)) {
      ids.push(id);
    }
  }
  const paths: string[] = [];
  for (const [p, addTs] of Object.entries(addedPaths)) {
    const remTs = removedPaths[p];
    if (!remTs || parseIsoMs(addTs) > parseIsoMs(remTs)) {
      paths.push(p);
    }
  }
  return { ids, paths };
}

export function normalizeWatchlistState(
  raw: unknown,
  fallbackUpdatedAt = ''
): UserWatchlistDbState {
  if (!raw || typeof raw !== 'object') {
    return buildEmptyWatchlistState(fallbackUpdatedAt);
  }
  const obj = raw as Partial<UserWatchlistDbState>;
  const updatedAt =
    typeof obj.updatedAt === 'string' && obj.updatedAt.trim()
      ? obj.updatedAt.trim()
      : fallbackUpdatedAt;
  const seedTs = updatedAt || new Date().toISOString();

  const addedIds = normalizeStringTsMap(obj.addedIds);
  const removedIds = normalizeStringTsMap(obj.removedIds);
  const addedPaths = normalizeStringTsMap(obj.addedPaths);
  const removedPaths = normalizeStringTsMap(obj.removedPaths);

  for (const id of normalizeStringArray(obj.ids)) {
    if (!addedIds[id] && !removedIds[id]) {
      addedIds[id] = seedTs;
    }
  }
  for (const rawPath of normalizeStringArray(obj.paths)) {
    for (const v of buildPathVariants(rawPath)) {
      if (!addedPaths[v] && !removedPaths[v]) {
        addedPaths[v] = seedTs;
      }
    }
  }

  const resolved = resolveWatchlistListsFromMaps(addedIds, removedIds, addedPaths, removedPaths);
  return {
    ids: resolved.ids,
    paths: resolved.paths,
    addedIds,
    removedIds,
    addedPaths,
    removedPaths,
    updatedAt,
  };
}

function normalizeFavoritesKeyTsMap(
  rawListOrMap: unknown,
  seedTs: string
): Record<string, string> {
  if (Array.isArray(rawListOrMap)) {
    const out: Record<string, string> = {};
    for (const entry of rawListOrMap) {
      if (typeof entry === 'string' && entry.trim()) {
        const key = normalizeFavoriteTitleKey(entry);
        if (key) out[key] = seedTs;
      }
    }
    return out;
  }
  if (rawListOrMap && typeof rawListOrMap === 'object') {
    const out: Record<string, string> = {};
    for (const [rawKey, rawTs] of Object.entries(rawListOrMap as Record<string, unknown>)) {
      const key = normalizeFavoriteTitleKey(rawKey);
      if (!key) continue;
      out[key] =
        typeof rawTs === 'string' && rawTs.trim() ? rawTs.trim() : seedTs;
    }
    return out;
  }
  return {};
}

function resolveSeriesFavoriteWinnerMaps(
  pinnedRaw: Record<string, string>,
  mutedRaw: Record<string, string>,
  autoRaw: Record<string, string>
): {
  seriesPinned: Record<string, string>;
  seriesMuted: Record<string, string>;
  seriesAuto: Record<string, string>;
} {
  const allKeys = new Set([
    ...Object.keys(pinnedRaw),
    ...Object.keys(mutedRaw),
    ...Object.keys(autoRaw),
  ]);
  const seriesPinned: Record<string, string> = {};
  const seriesMuted: Record<string, string> = {};
  const seriesAuto: Record<string, string> = {};

  for (const k of allKeys) {
    const pTs = pinnedRaw[k];
    const mTs = mutedRaw[k];
    const aTs = autoRaw[k];
    const pMs = parseIsoMs(pTs);
    const mMs = parseIsoMs(mTs);
    const aMs = parseIsoMs(aTs);
    const maxMs = Math.max(pMs, mMs, aMs);
    if (aTs && aMs >= maxMs && aMs > Math.max(pMs, mMs)) {
      seriesAuto[k] = aTs;
    } else if (mTs && mMs >= pMs && mMs >= aMs) {
      seriesMuted[k] = mTs;
    } else if (pTs && pMs >= mMs && pMs >= aMs) {
      seriesPinned[k] = pTs;
    } else if (aTs) {
      seriesAuto[k] = aTs;
    }
  }
  return { seriesPinned, seriesMuted, seriesAuto };
}

function resolveFilmFavoriteWinnerMaps(
  pinnedRaw: Record<string, string>,
  mutedRaw: Record<string, string>,
  unpinnedRaw: Record<string, string>
): {
  filmPinned: Record<string, string>;
  filmMuted: Record<string, string>;
  filmUnpinned: Record<string, string>;
} {
  const allKeys = new Set([
    ...Object.keys(pinnedRaw),
    ...Object.keys(mutedRaw),
    ...Object.keys(unpinnedRaw),
  ]);
  const filmPinned: Record<string, string> = {};
  const filmMuted: Record<string, string> = {};
  const filmUnpinned: Record<string, string> = {};

  for (const k of allKeys) {
    const pTs = pinnedRaw[k];
    const mTs = mutedRaw[k];
    const uTs = unpinnedRaw[k];
    const pMs = parseIsoMs(pTs);
    const mMs = parseIsoMs(mTs);
    const uMs = parseIsoMs(uTs);
    const maxMs = Math.max(pMs, mMs, uMs);
    if (uTs && uMs >= maxMs && uMs > Math.max(pMs, mMs)) {
      filmUnpinned[k] = uTs;
    } else if (mTs && mMs >= pMs && mMs >= uMs) {
      filmMuted[k] = mTs;
    } else if (pTs && pMs >= mMs && pMs >= uMs) {
      filmPinned[k] = pTs;
    } else if (uTs) {
      filmUnpinned[k] = uTs;
    }
  }
  return { filmPinned, filmMuted, filmUnpinned };
}

export function normalizeFavoritesDbState(
  raw: unknown,
  fallbackUpdatedAt = ''
): UserFavoritesDbState {
  if (!raw || typeof raw !== 'object') {
    return buildEmptyFavoritesState(fallbackUpdatedAt);
  }
  const obj = raw as Record<string, unknown>;
  const updatedAt =
    typeof obj.updatedAt === 'string' && obj.updatedAt.trim()
      ? obj.updatedAt.trim()
      : fallbackUpdatedAt;
  const seedTs = updatedAt || new Date().toISOString();

  const deletedMap = normalizeStringTsMap(obj.manualSeriesDeletedIds);
  const rawManual = Array.isArray(obj.manualSeries) ? obj.manualSeries : [];
  const manualById = new Map<string, CalendarRelease>();
  for (const item of rawManual) {
    if (!item || typeof item !== 'object') continue;
    const rel = item as CalendarRelease;
    if (typeof rel.id !== 'string' || !rel.id.trim()) continue;
    if (typeof rel.seriesTitle !== 'string' || !rel.seriesTitle.trim()) continue;
    if (deletedMap[rel.id]) continue;
    manualById.set(rel.id, rel);
  }

  const seriesWinner = resolveSeriesFavoriteWinnerMaps(
    normalizeFavoritesKeyTsMap(obj.seriesPinnedTs ?? obj.seriesPinned ?? obj.manual, seedTs),
    normalizeFavoritesKeyTsMap(obj.seriesMutedTs ?? obj.seriesMuted ?? obj.muted, seedTs),
    normalizeFavoritesKeyTsMap(obj.seriesAuto, seedTs)
  );
  const filmWinner = resolveFilmFavoriteWinnerMaps(
    normalizeFavoritesKeyTsMap(obj.filmPinnedTs ?? obj.filmPinned ?? obj.filmManual, seedTs),
    normalizeFavoritesKeyTsMap(obj.filmMutedTs ?? obj.filmMuted, seedTs),
    normalizeFavoritesKeyTsMap(obj.filmUnpinned, seedTs)
  );

  return {
    ...seriesWinner,
    ...filmWinner,
    manualSeries: Array.from(manualById.values()),
    manualSeriesDeletedIds: deletedMap,
    updatedAt,
  };
}

export function normalizeUserCanonicalDatabase(
  raw: unknown,
  usernameHint?: string | null
): UserCanonicalDatabase {
  const base = createEmptyUserCanonicalDatabase(resolveCanonicalUsername(usernameHint));
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Partial<UserCanonicalDatabase>;
  const username = resolveCanonicalUsername(obj.username, usernameHint, base.username);
  const safeUsername = toSafeUserKey(username);
  const updatedAt =
    typeof obj.updatedAt === 'string' && obj.updatedAt.trim() ? obj.updatedAt.trim() : '';

  const rawPrefs = obj.preferences ? normalizeUserPreferencesForDb(obj.preferences) : base.preferences;
  const prefsUpdatedAt =
    typeof obj.preferencesUpdatedAt === 'string' && obj.preferencesUpdatedAt.trim()
      ? obj.preferencesUpdatedAt.trim()
      : rawPrefs.updatedAt || updatedAt || '';
  if (prefsUpdatedAt && !rawPrefs.updatedAt) {
    rawPrefs.updatedAt = prefsUpdatedAt;
  }

  const rawHist = Array.isArray(obj.watchHistory)
    ? obj.watchHistory.filter((r): r is BridgeWatchHistoryRecord =>
        Boolean(r && typeof r === 'object' && typeof r.mediaId === 'string' && typeof r.title === 'string')
      )
    : [];
  const histUpdatedAt =
    typeof obj.watchHistoryUpdatedAt === 'string' && obj.watchHistoryUpdatedAt.trim()
      ? obj.watchHistoryUpdatedAt.trim()
      : updatedAt || '';

  const collectionsDeletedIds = normalizeStringTsMap(obj.collectionsDeletedIds);
  const rawCollections = Array.isArray(obj.collections)
    ? obj.collections
        .filter(
          (c): c is NasSavedCollection =>
            Boolean(c && typeof c === 'object' && typeof c.id === 'string' && typeof c.title === 'string')
        )
        .filter((c) => !collectionsDeletedIds[c.id])
    : [];
  const collectionsUpdatedAt =
    typeof obj.collectionsUpdatedAt === 'string' && obj.collectionsUpdatedAt.trim()
      ? obj.collectionsUpdatedAt.trim()
      : updatedAt || '';

  return {
    version: USER_DB_VERSION,
    username,
    safeUsername,
    revision:
      typeof obj.revision === 'number' && Number.isFinite(obj.revision) && obj.revision >= 0
        ? Math.floor(obj.revision)
        : updatedAt
          ? 1
          : 0,
    updatedAt,
    lastWriterDeviceId:
      typeof obj.lastWriterDeviceId === 'string' && obj.lastWriterDeviceId.trim()
        ? obj.lastWriterDeviceId.trim()
        : base.lastWriterDeviceId,
    preferences: rawPrefs,
    preferencesUpdatedAt: prefsUpdatedAt,
    watchHistory: rawHist,
    watchHistoryUpdatedAt: histUpdatedAt,
    watchlist: normalizeWatchlistState(obj.watchlist, updatedAt),
    favorites: normalizeFavoritesDbState(obj.favorites, updatedAt),
    collections: rawCollections.slice(0, 60),
    collectionsDeletedIds,
    collectionsUpdatedAt,
  };
}

function userDbLocalStorageKey(username?: string | null): string {
  return `${USER_DB_LOCAL_KEY_PREFIX}${toSafeUserKey(username)}`;
}

function scopedPrefsKey(username?: string | null): string {
  return `${PREFS_STORAGE_KEY}_${toSafeUserKey(username)}`;
}

function scopedPrefsUpdatedAtKey(username?: string | null): string {
  return `${PREFS_UPDATED_AT_STORAGE_KEY}_${toSafeUserKey(username)}`;
}

function scopedCollectionsKey(username?: string | null): string {
  return `entencenter_bridge_collections_v1_${toSafeUserKey(username)}`;
}

export function readActiveSyncUsername(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const val = window.localStorage.getItem(ACTIVE_SYNC_USER_KEY);
    return val && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

export function setActiveSyncUsername(username: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (username && username.trim()) {
      window.localStorage.setItem(ACTIVE_SYNC_USER_KEY, toSafeUserKey(username));
    } else {
      window.localStorage.removeItem(ACTIVE_SYNC_USER_KEY);
    }
  } catch {
    // ignore
  }
}

export function clearGlobalLegacyCachesForUserSwitch(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(PREFS_STORAGE_KEY);
    window.localStorage.removeItem(LEGACY_PREFS_STORAGE_KEY);
    window.localStorage.removeItem(PREFS_UPDATED_AT_STORAGE_KEY);
    window.localStorage.removeItem(BRIDGE_SERIES_PREFS_KEY);
    window.localStorage.removeItem(BRIDGE_FILM_PREFS_KEY);
    window.localStorage.removeItem(BRIDGE_SERIES_MANUAL_KEY);
    window.localStorage.removeItem(BRIDGE_FAVORITES_UPDATED_AT_KEY);
    window.localStorage.removeItem('entencenter_bridge_watch_history_v1');
    window.localStorage.removeItem('entencenter_bridge_collections_v1');
  } catch {
    // ignore
  }
}

const localCanonicalDbCache = new Map<string, { raw: string; db: UserCanonicalDatabase }>();

export function readLocalUserCanonicalDb(
  username?: string | null
): UserCanonicalDatabase | null {
  if (typeof window === 'undefined') return null;
  const resolvedUser = resolveCanonicalUsername(username, readActiveSyncUsername());
  const storageKey = userDbLocalStorageKey(resolvedUser);
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) {
      localCanonicalDbCache.delete(storageKey);
      return null;
    }
    const cached = localCanonicalDbCache.get(storageKey);
    if (cached && cached.raw === raw) {
      return cached.db;
    }
    const parsed = JSON.parse(raw);
    const normalized = normalizeUserCanonicalDatabase(parsed, resolvedUser);
    localCanonicalDbCache.set(storageKey, { raw, db: normalized });
    if (localCanonicalDbCache.size > 8) {
      const oldestKey = localCanonicalDbCache.keys().next().value;
      if (oldestKey !== undefined) {
        localCanonicalDbCache.delete(oldestKey);
      }
    }
    return normalized;
  } catch {
    return null;
  }
}

export function saveLocalUserCanonicalDb(db: UserCanonicalDatabase): UserCanonicalDatabase {
  const normalized = normalizeUserCanonicalDatabase(db, db.username);
  if (typeof window !== 'undefined') {
    const storageKey = userDbLocalStorageKey(normalized.username);
    try {
      const serialized = JSON.stringify(normalized);
      window.localStorage.setItem(storageKey, serialized);
      localCanonicalDbCache.set(storageKey, { raw: serialized, db: normalized });
      setActiveSyncUsername(normalized.username);
    } catch {
      localCanonicalDbCache.delete(storageKey);
    }
  }
  return normalized;
}

export function readScopedUserPreferencesUpdatedAt(username?: string | null): string | null {
  if (typeof window === 'undefined') return null;
  const activeSafe = readActiveSyncUsername();
  const safeUser = toSafeUserKey(resolveCanonicalUsername(username, activeSafe));
  try {
    const scoped = window.localStorage.getItem(scopedPrefsUpdatedAtKey(safeUser));
    if (scoped && scoped.trim()) return scoped.trim();
    if (!username || activeSafe === safeUser) {
      const globalVal = window.localStorage.getItem(PREFS_UPDATED_AT_STORAGE_KEY);
      if (globalVal && globalVal.trim()) return globalVal.trim();
    }
    return null;
  } catch {
    return null;
  }
}

export function persistScopedUserPreferencesUpdatedAt(
  updatedAt?: string | null,
  username?: string | null
): void {
  if (typeof window === 'undefined') return;
  const safeUser = toSafeUserKey(resolveCanonicalUsername(username, readActiveSyncUsername()));
  try {
    if (updatedAt && updatedAt.trim()) {
      window.localStorage.setItem(scopedPrefsUpdatedAtKey(safeUser), updatedAt.trim());
      window.localStorage.setItem(PREFS_UPDATED_AT_STORAGE_KEY, updatedAt.trim());
    } else {
      window.localStorage.removeItem(scopedPrefsUpdatedAtKey(safeUser));
      window.localStorage.removeItem(PREFS_UPDATED_AT_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
}

export function readScopedUserPreferences(username?: string | null): UserPreferences {
  const storedDisplay = readStoredCalendarDisplaySettings();
  if (typeof window === 'undefined') {
    return { ...DEFAULT_USER_PREFERENCES, calendarDisplaySettings: storedDisplay };
  }
  const activeSafe = readActiveSyncUsername();
  const resolvedUser = resolveCanonicalUsername(username, activeSafe);
  const safeUser = toSafeUserKey(resolvedUser);
  const localDb = readLocalUserCanonicalDb(resolvedUser);
  if (localDb?.preferencesUpdatedAt) {
    return normalizeUserPreferencesForDb(localDb.preferences);
  }
  try {
    const raw =
      window.localStorage.getItem(scopedPrefsKey(safeUser)) ??
      (!username || activeSafe === safeUser
        ? window.localStorage.getItem(PREFS_STORAGE_KEY) ??
          window.localStorage.getItem(LEGACY_PREFS_STORAGE_KEY)
        : null);
    if (!raw) {
      return {
        ...DEFAULT_USER_PREFERENCES,
        calendarDisplaySettings: storedDisplay,
      };
    }
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    return normalizeUserPreferencesForDb({
      ...parsed,
      calendarDisplaySettings: parsed.calendarDisplaySettings ?? storedDisplay,
    });
  } catch {
    return {
      ...DEFAULT_USER_PREFERENCES,
      calendarDisplaySettings: storedDisplay,
    };
  }
}

export function persistScopedUserPreferences(
  prefs: UserPreferences,
  username?: string | null
): void {
  if (typeof window === 'undefined') return;
  const normalized = normalizeUserPreferencesForDb(prefs);
  const safeUser = toSafeUserKey(resolveCanonicalUsername(username, readActiveSyncUsername()));
  try {
    const serialized = JSON.stringify(normalized);
    window.localStorage.setItem(scopedPrefsKey(safeUser), serialized);
    window.localStorage.setItem(PREFS_STORAGE_KEY, serialized);
    window.localStorage.removeItem(LEGACY_PREFS_STORAGE_KEY);
    if (normalized.updatedAt) {
      persistScopedUserPreferencesUpdatedAt(normalized.updatedAt, safeUser);
    }
  } catch {
    // ignore
  }
}

export function readScopedCollections(username?: string | null): NasSavedCollection[] {
  if (typeof window === 'undefined') return [];
  const resolvedUser = resolveCanonicalUsername(username, readActiveSyncUsername());
  const localDb = readLocalUserCanonicalDb(resolvedUser);
  if (localDb && localDb.revision > 0) {
    return localDb.collections;
  }
  try {
    const raw = window.localStorage.getItem(scopedCollectionsKey(resolvedUser));
    if (raw) {
      const parsed = JSON.parse(raw) as NasSavedCollection[];
      if (Array.isArray(parsed)) {
        return parsed.filter((c) => c && typeof c.id === 'string' && typeof c.title === 'string');
      }
    }
  } catch {
    // ignore
  }
  return readLocalBridgeCollections();
}

export function saveScopedCollections(
  collections: NasSavedCollection[],
  username?: string | null
): NasSavedCollection[] {
  const normalized = saveLocalBridgeCollections(collections);
  if (typeof window !== 'undefined' && username) {
    try {
      window.localStorage.setItem(scopedCollectionsKey(username), JSON.stringify(normalized));
    } catch {
      // ignore
    }
  }
  return normalized;
}

export function toBridgeFavoritesSnapshot(
  fav: UserFavoritesDbState
): BridgeFavoritesCompatSnapshot {
  const allSeries = Array.from(new Set([...Object.keys(fav.seriesPinned), ...Object.keys(fav.seriesMuted)]));
  const seriesPinned = allSeries.filter(
    (k) => fav.seriesPinned[k] && (!fav.seriesMuted[k] || parseIsoMs(fav.seriesPinned[k]) >= parseIsoMs(fav.seriesMuted[k]))
  );
  const seriesMuted = allSeries.filter(
    (k) => fav.seriesMuted[k] && (!fav.seriesPinned[k] || parseIsoMs(fav.seriesMuted[k]) > parseIsoMs(fav.seriesPinned[k]))
  );
  const allFilms = Array.from(new Set([...Object.keys(fav.filmPinned), ...Object.keys(fav.filmMuted)]));
  const filmPinned = allFilms.filter(
    (k) => fav.filmPinned[k] && (!fav.filmMuted[k] || parseIsoMs(fav.filmPinned[k]) >= parseIsoMs(fav.filmMuted[k]))
  );
  const filmMuted = allFilms.filter(
    (k) => fav.filmMuted[k] && (!fav.filmPinned[k] || parseIsoMs(fav.filmMuted[k]) > parseIsoMs(fav.filmPinned[k]))
  );
  return {
    seriesPinned,
    seriesMuted,
    filmPinned,
    filmMuted,
    manualSeries: fav.manualSeries,
    manualSeriesDeletedIds: fav.manualSeriesDeletedIds,
    seriesAuto: fav.seriesAuto,
    filmUnpinned: fav.filmUnpinned,
    seriesPinnedTs: fav.seriesPinned,
    seriesMutedTs: fav.seriesMuted,
    filmPinnedTs: fav.filmPinned,
    filmMutedTs: fav.filmMuted,
    updatedAt: fav.updatedAt || new Date().toISOString(),
  };
}

export function applyWatchlistToggleToDbState(
  state: UserWatchlistDbState,
  item: { id: string; nasPath?: string | null },
  targetInWatchlist: boolean,
  atIso?: string
): UserWatchlistDbState {
  const ts = monotonicUpdatedAtIso(atIso, state.updatedAt);
  const addedIds = { ...state.addedIds };
  const removedIds = { ...state.removedIds };
  const addedPaths = { ...state.addedPaths };
  const removedPaths = { ...state.removedPaths };
  const pathVariants = buildPathVariants(item.nasPath);

  if (targetInWatchlist) {
    addedIds[item.id] = ts;
    delete removedIds[item.id];
    for (const p of pathVariants) {
      addedPaths[p] = ts;
      delete removedPaths[p];
    }
  } else {
    removedIds[item.id] = ts;
    delete addedIds[item.id];
    for (const p of pathVariants) {
      removedPaths[p] = ts;
      delete addedPaths[p];
    }
  }
  const lists = resolveWatchlistListsFromMaps(addedIds, removedIds, addedPaths, removedPaths);
  return {
    ids: lists.ids,
    paths: lists.paths,
    addedIds,
    removedIds,
    addedPaths,
    removedPaths,
    updatedAt: ts,
  };
}

export function applyWatchlistBatchAddToDbState(
  state: UserWatchlistDbState,
  items: Array<{ id: string; nasPath?: string | null }>,
  atIso?: string
): UserWatchlistDbState {
  const ts = monotonicUpdatedAtIso(atIso, state.updatedAt);
  const addedIds = { ...state.addedIds };
  const removedIds = { ...state.removedIds };
  const addedPaths = { ...state.addedPaths };
  const removedPaths = { ...state.removedPaths };
  for (const item of items) {
    addedIds[item.id] = ts;
    delete removedIds[item.id];
    for (const p of buildPathVariants(item.nasPath)) {
      addedPaths[p] = ts;
      delete removedPaths[p];
    }
  }
  const lists = resolveWatchlistListsFromMaps(addedIds, removedIds, addedPaths, removedPaths);
  return {
    ids: lists.ids,
    paths: lists.paths,
    addedIds,
    removedIds,
    addedPaths,
    removedPaths,
    updatedAt: ts,
  };
}

export function buildUserWatchlistStateFromCatalog(
  items: NasMediaItem[],
  existingState?: UserWatchlistDbState | null
): UserWatchlistDbState {
  const base = existingState ? normalizeWatchlistState(existingState) : buildEmptyWatchlistState('');
  const ts = base.updatedAt || new Date().toISOString();
  const addedIds = { ...base.addedIds };
  const removedIds = { ...base.removedIds };
  const addedPaths = { ...base.addedPaths };
  const removedPaths = { ...base.removedPaths };

  for (const item of items) {
    if (!item.inWatchlist) continue;
    const pathVariants = buildPathVariants(item.nasPath);
    const wasExplicitlyRemovedById =
      Boolean(removedIds[item.id]) &&
      (!addedIds[item.id] || parseIsoMs(removedIds[item.id]) >= parseIsoMs(addedIds[item.id]));
    const wasExplicitlyRemovedByPath = pathVariants.some(
      (p) =>
        Boolean(removedPaths[p]) &&
        (!addedPaths[p] || parseIsoMs(removedPaths[p]) >= parseIsoMs(addedPaths[p]))
    );
    if (wasExplicitlyRemovedById || wasExplicitlyRemovedByPath) {
      continue;
    }
    if (!addedIds[item.id]) addedIds[item.id] = ts;
    for (const p of pathVariants) {
      if (!addedPaths[p]) addedPaths[p] = ts;
    }
  }
  const lists = resolveWatchlistListsFromMaps(addedIds, removedIds, addedPaths, removedPaths);
  return {
    ids: lists.ids,
    paths: lists.paths,
    addedIds,
    removedIds,
    addedPaths,
    removedPaths,
    updatedAt: base.updatedAt || (lists.ids.length > 0 ? ts : ''),
  };
}

export function isMediaItemInWatchlistState(
  item: Pick<NasMediaItem, 'id' | 'nasPath' | 'inWatchlist'>,
  watchlist: UserWatchlistDbState
): boolean {
  let bestAddMs = parseIsoMs(watchlist.addedIds[item.id]);
  let bestRemMs = parseIsoMs(watchlist.removedIds[item.id]);

  for (const variant of buildPathVariants(item.nasPath)) {
    const pAdd = parseIsoMs(watchlist.addedPaths[variant]);
    if (pAdd > bestAddMs) bestAddMs = pAdd;
    const pRem = parseIsoMs(watchlist.removedPaths[variant]);
    if (pRem > bestRemMs) bestRemMs = pRem;
  }

  if (bestAddMs > 0 || bestRemMs > 0) {
    return bestAddMs > bestRemMs;
  }
  if (watchlist.ids.includes(item.id)) return true;
  if (buildPathVariants(item.nasPath).some((p) => watchlist.paths.includes(p))) {
    return true;
  }
  const hasExplicitDbState =
    Boolean(watchlist.updatedAt) ||
    watchlist.ids.length > 0 ||
    watchlist.paths.length > 0 ||
    Object.keys(watchlist.removedIds).length > 0 ||
    Object.keys(watchlist.removedPaths).length > 0;
  return hasExplicitDbState ? false : Boolean(item.inWatchlist);
}

export function applyUserWatchlistToItems(
  items: NasMediaItem[],
  watchlist: UserWatchlistDbState
): NasMediaItem[] {
  return items.map((item) => {
    const nextIn = isMediaItemInWatchlistState(item, watchlist);
    if (Boolean(item.inWatchlist) === nextIn) return item;
    return { ...item, inWatchlist: nextIn };
  });
}

function mergeTwoTsMaps(
  a: Record<string, string>,
  b: Record<string, string>,
  preferB = false
): Record<string, string> {
  const out: Record<string, string> = { ...a };
  for (const [k, bVal] of Object.entries(b)) {
    const aVal = out[k];
    if (!aVal) {
      out[k] = bVal;
      continue;
    }
    const aMs = parseIsoMs(aVal);
    const bMs = parseIsoMs(bVal);
    if (preferB ? bMs >= aMs : bMs > aMs) {
      out[k] = bVal;
    }
  }
  return out;
}

function mergeWatchlistStates(
  a: UserWatchlistDbState,
  b: UserWatchlistDbState,
  preferLocal = false
): UserWatchlistDbState {
  const addedIds = mergeTwoTsMaps(a.addedIds, b.addedIds, !preferLocal);
  const removedIds = mergeTwoTsMaps(a.removedIds, b.removedIds, !preferLocal);
  const addedPaths = mergeTwoTsMaps(a.addedPaths, b.addedPaths, !preferLocal);
  const removedPaths = mergeTwoTsMaps(a.removedPaths, b.removedPaths, !preferLocal);

  // Also ensure active vs removed maps reflect whichever timestamp is strictly higher
  for (const k of new Set([...Object.keys(addedIds), ...Object.keys(removedIds)])) {
    const addMs = parseIsoMs(addedIds[k]);
    const remMs = parseIsoMs(removedIds[k]);
    if (remMs > addMs || (remMs === addMs && remMs > 0 && !preferLocal && b.removedIds[k])) {
      delete addedIds[k];
    } else if (addMs > remMs) {
      delete removedIds[k];
    }
  }
  for (const p of new Set([...Object.keys(addedPaths), ...Object.keys(removedPaths)])) {
    const addMs = parseIsoMs(addedPaths[p]);
    const remMs = parseIsoMs(removedPaths[p]);
    if (remMs > addMs || (remMs === addMs && remMs > 0 && !preferLocal && b.removedPaths[p])) {
      delete addedPaths[p];
    } else if (addMs > remMs) {
      delete removedPaths[p];
    }
  }

  const resolved = resolveWatchlistListsFromMaps(addedIds, removedIds, addedPaths, removedPaths);
  const updatedAtMs = Math.max(parseIsoMs(a.updatedAt), parseIsoMs(b.updatedAt));
  return {
    ids: resolved.ids,
    paths: resolved.paths,
    addedIds,
    removedIds,
    addedPaths,
    removedPaths,
    updatedAt: updatedAtMs > 0 ? new Date(updatedAtMs).toISOString() : a.updatedAt || b.updatedAt,
  };
}

function mergeFavoritesStates(
  a: UserFavoritesDbState,
  b: UserFavoritesDbState,
  preferLocal = false
): UserFavoritesDbState {
  const pinnedSeries = mergeTwoTsMaps(a.seriesPinned, b.seriesPinned, !preferLocal);
  const mutedSeries = mergeTwoTsMaps(a.seriesMuted, b.seriesMuted, !preferLocal);
  const autoSeries = mergeTwoTsMaps(a.seriesAuto, b.seriesAuto, !preferLocal);
  const seriesWinner = resolveSeriesFavoriteWinnerMaps(pinnedSeries, mutedSeries, autoSeries);

  const pinnedFilms = mergeTwoTsMaps(a.filmPinned, b.filmPinned, !preferLocal);
  const mutedFilms = mergeTwoTsMaps(a.filmMuted, b.filmMuted, !preferLocal);
  const unpinnedFilms = mergeTwoTsMaps(a.filmUnpinned, b.filmUnpinned, !preferLocal);
  const filmWinner = resolveFilmFavoriteWinnerMaps(pinnedFilms, mutedFilms, unpinnedFilms);

  const manualSeriesDeletedIds = mergeTwoTsMaps(
    a.manualSeriesDeletedIds,
    b.manualSeriesDeletedIds,
    !preferLocal
  );
  const manualById = new Map<string, CalendarRelease>();
  for (const rel of [...b.manualSeries, ...a.manualSeries]) {
    if (!rel?.id || manualSeriesDeletedIds[rel.id]) continue;
    if (!manualById.has(rel.id)) {
      manualById.set(rel.id, rel);
    }
  }

  const maxMs = Math.max(parseIsoMs(a.updatedAt), parseIsoMs(b.updatedAt));
  return {
    ...seriesWinner,
    ...filmWinner,
    manualSeries: Array.from(manualById.values()),
    manualSeriesDeletedIds,
    updatedAt: maxMs > 0 ? new Date(maxMs).toISOString() : a.updatedAt || b.updatedAt,
  };
}

function mergeCollectionsWithTombstones(
  localCols: NasSavedCollection[],
  localDeleted: Record<string, string>,
  localUpdatedAt: string,
  remoteCols: NasSavedCollection[],
  remoteDeleted: Record<string, string>,
  remoteUpdatedAt: string,
  preferLocal = false
): {
  collections: NasSavedCollection[];
  deletedIds: Record<string, string>;
  updatedAt: string;
} {
  const deletedIds = mergeTwoTsMaps(localDeleted, remoteDeleted, !preferLocal);
  const byId = new Map<string, NasSavedCollection>();
  const ordered = preferLocal ? [...localCols, ...remoteCols] : [...remoteCols, ...localCols];
  for (const col of ordered) {
    if (!col?.id) continue;
    const delTs = deletedIds[col.id];
    const colCreatedMs = parseIsoMs(col.createdAt);
    if (delTs && parseIsoMs(delTs) >= colCreatedMs) continue;
    if (!byId.has(col.id)) {
      byId.set(col.id, col);
    }
  }
  const maxMs = Math.max(parseIsoMs(localUpdatedAt), parseIsoMs(remoteUpdatedAt));
  return {
    collections: Array.from(byId.values())
      .sort((x, y) => parseIsoMs(y.createdAt) - parseIsoMs(x.createdAt))
      .slice(0, 60),
    deletedIds,
    updatedAt: maxMs > 0 ? new Date(maxMs).toISOString() : localUpdatedAt || remoteUpdatedAt,
  };
}

export function mergeUserCanonicalDatabases(
  localRaw: UserCanonicalDatabase | null | undefined,
  remoteRaw: UserCanonicalDatabase | null | undefined,
  options?: {
    preferLocal?: boolean;
    preferLocalSections?: CanonicalDbSectionName[];
  }
): UserCanonicalDatabase {
  const username = resolveCanonicalUsername(localRaw?.username, remoteRaw?.username);
  const localDb = localRaw
    ? normalizeUserCanonicalDatabase(localRaw, username)
    : createEmptyUserCanonicalDatabase(username);
  const remoteDb = remoteRaw
    ? normalizeUserCanonicalDatabase(remoteRaw, username)
    : createEmptyUserCanonicalDatabase(username);

  const preferSet = new Set<CanonicalDbSectionName>(options?.preferLocalSections ?? []);
  const preferAllLocal = Boolean(options?.preferLocal);
  const preferPrefLocal = preferAllLocal || preferSet.has('preferences');
  const preferHistLocal = preferAllLocal || preferSet.has('watchHistory');
  const preferWatchlistLocal = preferAllLocal || preferSet.has('watchlist');
  const preferFavLocal = preferAllLocal || preferSet.has('favorites');
  const preferColLocal = preferAllLocal || preferSet.has('collections');

  // 1. Preferences: newer timestamp wins, or explicit local preference edit wins
  const localPrefMs = parseIsoMs(localDb.preferencesUpdatedAt || localDb.preferences.updatedAt);
  const remotePrefMs = parseIsoMs(remoteDb.preferencesUpdatedAt || remoteDb.preferences.updatedAt);
  const takeLocalPrefs =
    preferPrefLocal ||
    (localPrefMs > remotePrefMs) ||
    (localPrefMs === remotePrefMs && localDb.revision > remoteDb.revision && localPrefMs > 0);
  const mergedPrefsRaw = takeLocalPrefs ? localDb.preferences : remoteDb.preferences;
  const mergedPrefsTs = takeLocalPrefs
    ? monotonicUpdatedAtIso(
        localDb.preferencesUpdatedAt || localDb.preferences.updatedAt,
        preferPrefLocal ? remoteDb.preferencesUpdatedAt : undefined
      )
    : remoteDb.preferencesUpdatedAt || remoteDb.preferences.updatedAt || '';
  const mergedPrefs = normalizeUserPreferencesForDb({
    ...mergedPrefsRaw,
    ...(mergedPrefsTs ? { updatedAt: mergedPrefsTs } : {}),
  });

  // 2. Watch History: full per-media & per-episode merge (monotonic timestamps + ratings)
  const mergedHistory = preferHistLocal
    ? mergeBridgeWatchHistoryRecords(localDb.watchHistory, remoteDb.watchHistory)
    : mergeBridgeWatchHistoryRecords(remoteDb.watchHistory, localDb.watchHistory);
  const histMs = Math.max(
    parseIsoMs(localDb.watchHistoryUpdatedAt),
    parseIsoMs(remoteDb.watchHistoryUpdatedAt),
    ...mergedHistory.map((h) => Math.max(parseIsoMs(h.updatedAt), parseIsoMs(h.userRatedAt)))
  );
  const mergedHistoryTs =
    histMs > 0
      ? new Date(histMs).toISOString()
      : localDb.watchHistoryUpdatedAt || remoteDb.watchHistoryUpdatedAt;

  // 3. Watchlist (ID + NAS-Path tombstones)
  const mergedWatchlist = mergeWatchlistStates(
    localDb.watchlist,
    remoteDb.watchlist,
    preferWatchlistLocal
  );

  // 4. Favorites & Manual Series (per-item timestamps + deletion tombstones)
  const mergedFavorites = mergeFavoritesStates(
    localDb.favorites,
    remoteDb.favorites,
    preferFavLocal
  );

  // 5. Saved Collections (deletion tombstones)
  const mergedCols = mergeCollectionsWithTombstones(
    localDb.collections,
    localDb.collectionsDeletedIds,
    localDb.collectionsUpdatedAt,
    remoteDb.collections,
    remoteDb.collectionsDeletedIds,
    remoteDb.collectionsUpdatedAt,
    preferColLocal
  );

  const maxRevision = Math.max(localDb.revision || 0, remoteDb.revision || 0);
  const mergedUpdatedAt = monotonicUpdatedAtIso(
    undefined,
    localDb.updatedAt,
    remoteDb.updatedAt,
    mergedPrefsTs,
    mergedHistoryTs,
    mergedWatchlist.updatedAt,
    mergedFavorites.updatedAt,
    mergedCols.updatedAt
  );

  return {
    version: USER_DB_VERSION,
    username,
    safeUsername: toSafeUserKey(username),
    revision: maxRevision,
    updatedAt: mergedUpdatedAt,
    lastWriterDeviceId: preferAllLocal || preferSet.size > 0
      ? getOrCreateSyncDeviceId()
      : remoteDb.revision >= localDb.revision
        ? remoteDb.lastWriterDeviceId
        : localDb.lastWriterDeviceId,
    preferences: mergedPrefs,
    preferencesUpdatedAt: mergedPrefsTs,
    watchHistory: mergedHistory,
    watchHistoryUpdatedAt: mergedHistoryTs,
    watchlist: mergedWatchlist,
    favorites: mergedFavorites,
    collections: mergedCols.collections,
    collectionsDeletedIds: mergedCols.deletedIds,
    collectionsUpdatedAt: mergedCols.updatedAt,
  };
}

function readLegacyFavoritesFromStorage(seedTs: string): UserFavoritesDbState {
  if (typeof window === 'undefined') return buildEmptyFavoritesState('');
  try {
    const readFavObj = (key: string): { pinned: string[]; muted: string[] } => {
      const raw = window.localStorage.getItem(key);
      if (!raw) return { pinned: [], muted: [] };
      const parsed = JSON.parse(raw) as { pinned?: unknown; muted?: unknown };
      return {
        pinned: normalizeStringArray(parsed.pinned),
        muted: normalizeStringArray(parsed.muted),
      };
    };
    const series = readFavObj(BRIDGE_SERIES_PREFS_KEY);
    const film = readFavObj(BRIDGE_FILM_PREFS_KEY);
    const rawManual = window.localStorage.getItem(BRIDGE_SERIES_MANUAL_KEY);
    const manualSeries = rawManual
      ? ((JSON.parse(rawManual) as CalendarRelease[]) || []).filter(
          (r) => r && typeof r.id === 'string' && typeof r.seriesTitle === 'string'
        )
      : [];
    const storedFavTs = window.localStorage.getItem(BRIDGE_FAVORITES_UPDATED_AT_KEY);
    const effTs =
      storedFavTs && storedFavTs.trim()
        ? storedFavTs.trim()
        : series.pinned.length > 0 ||
            series.muted.length > 0 ||
            film.pinned.length > 0 ||
            film.muted.length > 0 ||
            manualSeries.length > 0
          ? seedTs
          : '';
    return normalizeFavoritesDbState(
      {
        seriesPinned: series.pinned,
        seriesMuted: series.muted,
        filmPinned: film.pinned,
        filmMuted: film.muted,
        manualSeries,
        updatedAt: effTs,
      },
      effTs
    );
  } catch {
    return buildEmptyFavoritesState('');
  }
}

export function buildCanonicalDbFromLocalDeviceCaches(
  username: string,
  overrides?: Partial<UserCanonicalDatabase>
): UserCanonicalDatabase {
  const cleanUser = resolveCanonicalUsername(username);
  const existingLocal = readLocalUserCanonicalDb(cleanUser);
  const base = existingLocal ?? createEmptyUserCanonicalDatabase(cleanUser);
  const nowIso = new Date().toISOString();

  const prefs = overrides?.preferences
    ? normalizeUserPreferencesForDb(overrides.preferences)
    : existingLocal?.preferencesUpdatedAt
      ? existingLocal.preferences
      : readScopedUserPreferences(cleanUser);
  const prefsUpdatedAt =
    overrides?.preferencesUpdatedAt ??
    prefs.updatedAt ??
    readScopedUserPreferencesUpdatedAt(cleanUser) ??
    base.preferencesUpdatedAt;

  const watchHistory = overrides?.watchHistory ?? readLocalBridgeWatchHistory(cleanUser);
  const watchHistoryUpdatedAt =
    overrides?.watchHistoryUpdatedAt ??
    base.watchHistoryUpdatedAt ??
    (watchHistory.length > 0 ? nowIso : '');

  const catalog = readLocalBridgeCatalog();
  const watchlist =
    overrides?.watchlist ??
    (catalog.some((it) => it.inWatchlist)
      ? buildUserWatchlistStateFromCatalog(catalog, base.watchlist)
      : base.watchlist);

  const favorites =
    overrides?.favorites ??
    (base.favorites.updatedAt
      ? base.favorites
      : readLegacyFavoritesFromStorage(nowIso));

  const collections = overrides?.collections ?? readScopedCollections(cleanUser);
  const collectionsDeletedIds = overrides?.collectionsDeletedIds ?? base.collectionsDeletedIds;
  const collectionsUpdatedAt =
    overrides?.collectionsUpdatedAt ??
    base.collectionsUpdatedAt ??
    (collections.length > 0 ? nowIso : '');

  return normalizeUserCanonicalDatabase(
    {
      ...base,
      ...overrides,
      username: cleanUser,
      safeUsername: toSafeUserKey(cleanUser),
      preferences: prefs,
      preferencesUpdatedAt: prefsUpdatedAt,
      watchHistory,
      watchHistoryUpdatedAt,
      watchlist,
      favorites,
      collections,
      collectionsDeletedIds,
      collectionsUpdatedAt,
      lastWriterDeviceId: getOrCreateSyncDeviceId(),
    },
    cleanUser
  );
}

export function hydrateLocalDeviceCachesFromUserDb(
  db: UserCanonicalDatabase,
  options?: { clearLegacyGlobalOnSwitch?: boolean }
): UserCanonicalDatabase {
  const normalized = saveLocalUserCanonicalDb(db);
  const prevActive = readActiveSyncUsername();
  if (
    options?.clearLegacyGlobalOnSwitch &&
    prevActive &&
    prevActive !== normalized.safeUsername
  ) {
    clearGlobalLegacyCachesForUserSwitch();
  }
  setActiveSyncUsername(normalized.username);

  // 1. Preferences
  const normalizedPrefs = normalizeUserPreferencesForDb({
    ...normalized.preferences,
    ...(normalized.preferencesUpdatedAt ? { updatedAt: normalized.preferencesUpdatedAt } : {}),
  });
  persistScopedUserPreferences(normalizedPrefs, normalized.username);
  if (normalizedPrefs.calendarDisplaySettings) {
    saveStoredCalendarDisplaySettings(normalizedPrefs.calendarDisplaySettings);
  }

  // 2. Watch History
  saveLocalBridgeWatchHistory(normalized.watchHistory, normalized.username);

  // 3. Favorites & Manual Series compat keys (keep internetMediaService helpers aligned)
  if (typeof window !== 'undefined') {
    try {
      const snap = toBridgeFavoritesSnapshot(normalized.favorites);
      window.localStorage.setItem(
        BRIDGE_SERIES_PREFS_KEY,
        JSON.stringify({ pinned: snap.seriesPinned, muted: snap.seriesMuted })
      );
      window.localStorage.setItem(
        BRIDGE_FILM_PREFS_KEY,
        JSON.stringify({ pinned: snap.filmPinned, muted: snap.filmMuted })
      );
      window.localStorage.setItem(
        BRIDGE_SERIES_MANUAL_KEY,
        JSON.stringify(snap.manualSeries)
      );
      if (normalized.favorites.updatedAt) {
        window.localStorage.setItem(BRIDGE_FAVORITES_UPDATED_AT_KEY, normalized.favorites.updatedAt);
      } else {
        window.localStorage.removeItem(BRIDGE_FAVORITES_UPDATED_AT_KEY);
      }
    } catch {
      // ignore
    }
  }

  // 4. Collections
  saveScopedCollections(normalized.collections, normalized.username);

  // 5. Watchlist onto local bridge catalog if present
  const existingCatalog = readLocalBridgeCatalog();
  if (existingCatalog.length > 0) {
    const updatedCatalog = applyUserWatchlistToItems(existingCatalog, normalized.watchlist);
    saveLocalBridgeCatalog(stripEphemeralMediaUrlForCatalog(updatedCatalog));
  }

  return normalized;
}

export function getCanonicalUserDbNasPath(backendRoot: string, username: string): string {
  const cleanRoot = normalizeClientNasPath(backendRoot || '/EntenCenter-Backend');
  return `${cleanRoot}/users/${toSafeUserKey(username)}/user-db.json`;
}

export async function writeFileToNasBridgeWithRetry(
  params: Parameters<typeof writeFileToNasBridge>[0],
  maxRetries = 2
) {
  let lastResult = await writeFileToNasBridge(params).catch((err) => ({
    ok: false,
    filePath: params.targetPath,
    error: err instanceof Error ? err.message : 'NAS-Schreibfehler',
  }));
  if (lastResult.ok || params.keepalive) {
    return lastResult;
  }
  for (let attempt = 1; attempt <= maxRetries; attempt += 1) {
    await new Promise((resolve) => window.setTimeout(resolve, 250 * attempt));
    lastResult = await writeFileToNasBridge(params).catch((err) => ({
      ok: false,
      filePath: params.targetPath,
      error: err instanceof Error ? err.message : 'NAS-Schreibfehler',
    }));
    if (lastResult.ok) return lastResult;
  }
  return lastResult;
}

async function tryReadJsonFileBridge<T>(
  target: NasFileBridgeTarget,
  targetPath: string
): Promise<{ parsed: T | null; raw: string | null }> {
  const res = await readFileFromNasBridge({ ...target, targetPath }).catch(() => null);
  if (!res?.ok || !res.content) return { parsed: null, raw: null };
  try {
    return { parsed: JSON.parse(res.content) as T, raw: res.content };
  } catch {
    return { parsed: null, raw: res.content };
  }
}

export async function readUserCanonicalDbFromBridge(options: {
  target: NasFileBridgeTarget;
  backendRoot: string;
  username: string;
  seedFromLegacy?: boolean;
  seedCatalog?: NasMediaItem[] | null;
}): Promise<{
  db: UserCanonicalDatabase | null;
  raw: string | null;
  migratedFromLegacy: boolean;
}> {
  const cleanUser = resolveCanonicalUsername(options.username);
  const safeUser = toSafeUserKey(cleanUser);
  const legacySafeUser = toLegacySafeUserKey(cleanUser);
  const root = normalizeClientNasPath(options.backendRoot || '/EntenCenter-Backend');

  const primaryPath = `${root}/users/${safeUser}/user-db.json`;
  const primaryRead = await tryReadJsonFileBridge<unknown>(options.target, primaryPath);
  if (primaryRead.parsed) {
    return {
      db: normalizeUserCanonicalDatabase(primaryRead.parsed, cleanUser),
      raw: primaryRead.raw,
      migratedFromLegacy: false,
    };
  }

  if (legacySafeUser !== safeUser) {
    const legacyPath = `${root}/users/${legacySafeUser}/user-db.json`;
    const legacyCaseRead = await tryReadJsonFileBridge<unknown>(options.target, legacyPath);
    if (legacyCaseRead.parsed) {
      return {
        db: normalizeUserCanonicalDatabase(legacyCaseRead.parsed, cleanUser),
        raw: legacyCaseRead.raw,
        migratedFromLegacy: false,
      };
    }
  }

  if (options.seedFromLegacy === false) {
    return { db: null, raw: null, migratedFromLegacy: false };
  }

  // First-time migration from legacy split NAS files
  const [prefRes, favRes, histRes, colRes, catRes] = await Promise.all([
    tryReadJsonFileBridge<Partial<UserPreferences>>(
      options.target,
      `${root}/config/preferences-${safeUser}.json`
    ),
    tryReadJsonFileBridge<Record<string, unknown>>(
      options.target,
      `${root}/config/favorites-${safeUser}.json`
    ),
    tryReadJsonFileBridge<BridgeWatchHistoryRecord[]>(
      options.target,
      `${root}/config/watch-history-${safeUser}.json`
    ),
    tryReadJsonFileBridge<NasSavedCollection[]>(
      options.target,
      `${root}/config/collections.json`
    ),
    options.seedCatalog
      ? Promise.resolve({ parsed: options.seedCatalog, raw: null })
      : tryReadJsonFileBridge<NasMediaItem[]>(options.target, `${root}/config/catalog.json`),
  ]);

  let legacyPref = prefRes.parsed;
  if (!legacyPref && legacySafeUser !== safeUser) {
    legacyPref = (
      await tryReadJsonFileBridge<Partial<UserPreferences>>(
        options.target,
        `${root}/config/preferences-${legacySafeUser}.json`
      )
    ).parsed;
  }
  let legacyFav = favRes.parsed;
  if (!legacyFav && legacySafeUser !== safeUser) {
    legacyFav = (
      await tryReadJsonFileBridge<Record<string, unknown>>(
        options.target,
        `${root}/config/favorites-${legacySafeUser}.json`
      )
    ).parsed;
  }
  let legacyHist = Array.isArray(histRes.parsed) ? histRes.parsed : null;
  if (!legacyHist && legacySafeUser !== safeUser) {
    const altHist = (
      await tryReadJsonFileBridge<BridgeWatchHistoryRecord[]>(
        options.target,
        `${root}/config/watch-history-${legacySafeUser}.json`
      )
    ).parsed;
    if (Array.isArray(altHist)) legacyHist = altHist;
  }

  const catalogItems = Array.isArray(catRes.parsed) ? catRes.parsed : [];
  const legacyCollections = Array.isArray(colRes.parsed) ? colRes.parsed : [];

  const hasAnyLegacyData = Boolean(
    legacyPref ||
      legacyFav ||
      (legacyHist && legacyHist.length > 0) ||
      legacyCollections.length > 0 ||
      catalogItems.some((it) => it.inWatchlist || isBridgeMediaItemWatched(it))
  );

  if (!hasAnyLegacyData) {
    return { db: null, raw: null, migratedFromLegacy: false };
  }

  const nowIso = new Date().toISOString();
  const base = createEmptyUserCanonicalDatabase(cleanUser);
  const prefs = legacyPref ? normalizeUserPreferencesForDb(legacyPref) : base.preferences;
  const prefsUpdatedAt =
    typeof legacyPref?.updatedAt === 'string' && legacyPref.updatedAt.trim()
      ? legacyPref.updatedAt.trim()
      : legacyPref
        ? nowIso
        : '';

  let mergedHist = Array.isArray(legacyHist) ? legacyHist : [];
  if (catalogItems.length > 0) {
    mergedHist = syncBridgeWatchHistoryFromItems(catalogItems, {
      username: cleanUser,
      markMissingAsDeleted: true,
    });
    if (Array.isArray(legacyHist) && legacyHist.length > 0) {
      mergedHist = mergeBridgeWatchHistoryRecords(legacyHist, mergedHist);
    }
  }

  const watchlist =
    catalogItems.length > 0
      ? buildUserWatchlistStateFromCatalog(catalogItems, base.watchlist)
      : base.watchlist;
  const favorites = legacyFav
    ? normalizeFavoritesDbState(legacyFav, nowIso)
    : base.favorites;

  const seeded = normalizeUserCanonicalDatabase(
    {
      ...base,
      revision: 1,
      updatedAt: nowIso,
      preferences: prefs,
      preferencesUpdatedAt: prefsUpdatedAt,
      watchHistory: mergedHist,
      watchHistoryUpdatedAt: mergedHist.length > 0 ? nowIso : '',
      watchlist,
      favorites,
      collections: legacyCollections,
      collectionsUpdatedAt: legacyCollections.length > 0 ? nowIso : '',
    },
    cleanUser
  );

  return {
    db: seeded,
    raw: JSON.stringify(seeded),
    migratedFromLegacy: true,
  };
}

export async function writeUserCanonicalDbWithMergeOnNas(options: {
  target?: NasFileBridgeTarget | null;
  backendRoot?: string | null;
  username: string;
  localDb: UserCanonicalDatabase;
  preferLocalSections?: CanonicalDbSectionName[];
  mirrorLegacyFiles?: boolean;
  keepalive?: boolean;
}): Promise<{
  ok: boolean;
  db: UserCanonicalDatabase;
  remoteWritten: boolean;
}> {
  const cleanUser = resolveCanonicalUsername(options.username, options.localDb.username);
  const safeUser = toSafeUserKey(cleanUser);
  let workingDb = normalizeUserCanonicalDatabase(options.localDb, cleanUser);

  if (!options.target) {
    workingDb = {
      ...workingDb,
      revision: Math.max(1, (workingDb.revision || 0) + 1),
      updatedAt: monotonicUpdatedAtIso(undefined, workingDb.updatedAt),
      lastWriterDeviceId: getOrCreateSyncDeviceId(),
    };
    const savedLocal = hydrateLocalDeviceCachesFromUserDb(workingDb);
    return { ok: true, db: savedLocal, remoteWritten: false };
  }

  const root = normalizeClientNasPath(options.backendRoot || '/EntenCenter-Backend');

  // Read-merge-write against canonical user-db.json so concurrent device edits are preserved
  const remoteRead = await readUserCanonicalDbFromBridge({
    target: options.target,
    backendRoot: root,
    username: cleanUser,
    seedFromLegacy: false,
  }).catch(() => ({ db: null, raw: null, migratedFromLegacy: false }));

  if (remoteRead.db) {
    workingDb = mergeUserCanonicalDatabases(workingDb, remoteRead.db, {
      preferLocalSections: options.preferLocalSections,
    });
  }

  const nextRevision = Math.max(workingDb.revision || 0, remoteRead.db?.revision || 0) + 1;
  workingDb = {
    ...workingDb,
    version: USER_DB_VERSION,
    username: cleanUser,
    safeUsername: safeUser,
    revision: nextRevision,
    updatedAt: monotonicUpdatedAtIso(
      undefined,
      workingDb.updatedAt,
      remoteRead.db?.updatedAt
    ),
    lastWriterDeviceId: getOrCreateSyncDeviceId(),
  };

  hydrateLocalDeviceCachesFromUserDb(workingDb);

  const canonicalPath = `${root}/users/${safeUser}/user-db.json`;
  const canonicalRes = await writeFileToNasBridgeWithRetry({
    ...options.target,
    targetPath: canonicalPath,
    content: JSON.stringify(workingDb, null, 2),
    contentType: 'application/json; charset=utf-8',
    keepalive: options.keepalive,
  });

  if (options.mirrorLegacyFiles !== false) {
    const mirrorSections = new Set<CanonicalDbSectionName>(
      options.preferLocalSections ?? ['preferences', 'watchHistory', 'favorites', 'collections']
    );
    const mirrorTasks: Promise<unknown>[] = [];
    if (mirrorSections.has('preferences')) {
      mirrorTasks.push(
        writeFileToNasBridgeWithRetry({
          ...options.target,
          targetPath: `${root}/config/preferences-${safeUser}.json`,
          content: JSON.stringify(workingDb.preferences, null, 2),
          contentType: 'application/json; charset=utf-8',
          keepalive: options.keepalive,
        }, 1).catch(() => null)
      );
    }
    if (mirrorSections.has('favorites')) {
      mirrorTasks.push(
        writeFileToNasBridgeWithRetry({
          ...options.target,
          targetPath: `${root}/config/favorites-${safeUser}.json`,
          content: JSON.stringify(toBridgeFavoritesSnapshot(workingDb.favorites), null, 2),
          contentType: 'application/json; charset=utf-8',
          keepalive: options.keepalive,
        }, 1).catch(() => null)
      );
    }
    if (mirrorSections.has('watchHistory')) {
      mirrorTasks.push(
        writeFileToNasBridgeWithRetry({
          ...options.target,
          targetPath: `${root}/config/watch-history-${safeUser}.json`,
          content: JSON.stringify(workingDb.watchHistory, null, 2),
          contentType: 'application/json; charset=utf-8',
          keepalive: options.keepalive,
        }, 1).catch(() => null)
      );
    }
    if (mirrorSections.has('collections')) {
      mirrorTasks.push(
        writeFileToNasBridgeWithRetry({
          ...options.target,
          targetPath: `${root}/config/collections.json`,
          content: JSON.stringify(workingDb.collections, null, 2),
          contentType: 'application/json; charset=utf-8',
          keepalive: options.keepalive,
        }, 1).catch(() => null)
      );
    }
    if (mirrorTasks.length > 0 && !options.keepalive) {
      await Promise.allSettled(mirrorTasks);
    }
  }

  return {
    ok: Boolean(canonicalRes.ok),
    db: workingDb,
    remoteWritten: Boolean(canonicalRes.ok),
  };
}
