/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Suspense, lazy, startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Film,
  CalendarDays,
  BarChart3,
  MessageSquare,
  ScanSearch,
  Bell,
  LogOut,
  RefreshCw,
  Menu,
  X,
  CheckCheck,
  UserCog,
  ListVideo,
  Wifi,
  WifiOff,
  Activity,
  Headphones,
  ExternalLink,
  Copy,
  Download,
  CheckCircle2,
  ShieldCheck,
  Trash2,
  Clapperboard,
  ChevronDown,
  ChevronRight,
  Info,
  Tv,
  Layers,
  Sparkles,
  HardDrive,
  Users,
  Network,
  FolderOpen,
  KeyRound,
  Database,
  Radar,
  AlertTriangle,
  ShieldAlert,
  Terminal,
  FolderTree,
  Eye,
  EyeOff,
  Power,
  BatteryLow,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  PanelLeftOpen,
  PanelLeftClose,
  Settings,
  Mic,
  Send,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Maximize2,
  Moon,
  Music,
  MonitorSmartphone,
  Tablet,
  Smartphone,
  Monitor,
} from 'lucide-react';
import {
  DEFAULT_ASSISTANT_AVATAR_URL,
  MARCENTE_ASSETS,
  resolveAssistantAvatarSrc,
  resolveEffectiveMediaCoverUrl,
  resolveFallbackPosterForKind,
} from './data/coverAssets';
import {
  AdminBroadcastNotificationSummary,
  AlternativePortScanResult,
  AskDuckCollectionType,
  AskDuckMode,
  AskDuckResponse,
  CalendarNotificationSettings,
  CalendarRelease,
  DeepNetworkDiagnosticsResult,
  DEFAULT_AUTO_THEME_CONFIG,
  DEFAULT_BATTERY_SAVER_CONFIG,
  DEFAULT_CUSTOM_THEME_SETTINGS,
  DEFAULT_HOME_ROW_ORDER,
  DEFAULT_TV_HOME_ROW_ORDER,
  DEFAULT_USER_PREFERENCES,
  DeviceStorageConsentState,
  DuckAssistantToneStyle,
  DuckRecommendationData,
  EpisodeWatchRecord,
  FilmGroundSource,
  FilmNotificationMode,
  FilmStartRelease,
  FilmStartsResponse,
  GOOGLE_TV_MAX_CARDS,
  GoogleTvChannelCard,
  GoogleTvChannelPayload,
  GoogleTvNativeChannelStatus,
  GoogleTvStateResponse,
  HOME_ROW_TEXT_META,
  HomeRowKey,
  HomeToggleKey,
  HouseholdDevicePresence,
  MarkWatchedDateOptions,
  MEDIA_ERROR_REASON_OPTIONS,
  MediaErrorReportPayload,
  MediaErrorReportStatus,
  MediaKind,
  MediaStarRating,
  NasAddedCategoryEntry,
  NasConnectionConfig,
  NasMediaItem,
  NasMusicPlaylist,
  NasNotification,
  NasSavedCollection,
  NasScanFolderSettings,
  NasSecurityCertificateInfo,
  NasSeriesEpisode,
  NasStorageStats,
  NasUser,
  OfflineDownloadEntry,
  OfflineDownloadProgress,
  PlaybackDeviceKind,
  PlaybackHandoverPayload,
  PlaybackQueueItem,
  resolveCalendarNotificationSettings,
  SeriesCalendarResponse,
  SeriesLookupCandidate,
  SmartHomeRemoteState,
  SyncMode,
  ThemePresetId,
  toLegacyCalendarNotificationMode,
  UserPreferences,
  WatchStatistics,
  isMediaItemEligibleForRating,
  normalizeDuckAssistantOpeningWord,
  normalizeDuckAssistantToneStyle,
  normalizeMediaStarRating,
  normalizePhotoSlideshowOptions,
  normalizePlayerBottomBarDisplayMode,
  normalizePlayerBottomBarLayout,
  normalizePlayerTopRow2,
  normalizeFavoritePhotoIds,
  normalizePlayerTopRow2DisplayMode,
  normalizeDesign3CategoryColors,
  normalizeGoogleTvSelectedChannels,
  normalizeDesign4Colors,
  Design5Config,
  Design5TileId,
  DEFAULT_DESIGN5_CUSTOM_PALETTE,
  normalizeDesign5Config,
} from './types/marcente';
import {
  buildContentAwareRecommendations,
  type ContentCatalogItemInput,
  type ContentWatchedItemInput,
} from './lib/contentThemeAnalyzer';
const LoginScreen = lazy(() =>
  import('./components/LoginScreen').then((m) => ({
    default: m.LoginScreen,
  }))
);
import { MediaLibraryView } from './components/MediaLibraryView';
import type { ManualSeriesInput } from './components/SeriesCalendarView';
import type { AdminSectionTab } from './components/AdminView';
import { LiveClockBadge } from './components/LiveClockBadge';
const NetworkPortComparisonTable = lazy(() =>
  import('./components/NetworkPortComparisonTable').then((m) => ({
    default: m.NetworkPortComparisonTable,
  }))
);
import { ErrorStatusIndicator } from './components/ErrorStatusIndicator';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import {
  DEFAULT_ALTERNATIVE_PORTS,
  LOCAL_BUFFER_UPDATED_EVENT,
  type BridgeWatchHistoryRecord,
  type BridgeSyncRelayClientEvent,
  type BridgeWatchWalEvent,
  addLocalBridgeCollection,
  appendBridgeWatchWalEvents,
  applyBridgeHistoryRatingsToItems,
  applyBridgeHistoryWatchStateToItems,
  claimGoogleTvDeviceDefaultApi,
  cleanHostOnly,
  clearPlaybackHandover,
  computeBridgeEffectiveWatchMinutes,
  computeBridgeSyncRoomKey,
  consumePendingNativeTvDeepLink,
  controlNativeInAppVideoPlayback,
  deleteLocalBridgeCollection,
  discoverAndHydrateBackendFromNasBridge,
  exitBrowserImmersiveFullscreen,
  fetchGoogleTvStateApi,
  fetchNasStorageStatsBridge,
  fetchPlaybackDevicesAndHandover,
  formatEpisodeWatchKey,
  fritzBoxChallengeLoginNative,
  fritzBoxDirectLoginWithSession,
  getAutoPortFallbackEnabled,
  getEffectiveNasOrigin,
  getNasBaseUrl,
  getNativeTvHomeChannelsStatus,
  getPreferredAlternativePort,
  getStoredSharedNasCertificate,
  hydrateLocalBridgeCatalogFromIndexedDb,
  inferMimeTypeFromPath,
  isBridgeMediaItemWatched,
  isLocalOrLanHost,
  isNativeAndroidShell,
  mergeBridgeWatchHistoryRecords,
  mergeBridgeWalEventsIntoHistory,
  nasFetch,
  type NativeServerDiagnosis,
  type NativeTvDeepLinkTarget,
  normalizeNasBaseUrl,
  normalizeNasScanComparisonPath,
  notifyNativeInternalMediaPlayerOpen,
  openNativeExternalPlayer,
  openNativeTvLauncherHome,
  probeBridgeNasHealth,
  publishBridgeSyncEventHttp,
  readAllLocalProvisionedBackends,
  readFileFromNasBridge,
  readLocalBridgeCatalog,
  readLocalBridgeScanSettings,
  readLocalBridgeVolumeStats,
  readLocalBridgeWatchHistory,
  readLocalProvisionedBackendForHost,
  readSavedNasMacAddress,
  reconcileBridgeCatalogWithScan,
  reconcileLocalBridgeCatalogWithRemote,
  refreshSharedNasCertificateFromNas,
  reportGoogleTvPublishedChannelsApi,
  requestBrowserImmersiveFullscreen,
  requestNativeTvChannelConfirmation,
  resolveNasUrl,
  resolveNasWsUrl,
  resolvePlayableNasMediaUrl,
  runDeepNetworkDiagnostics,
  runLocalBridgeAskDuckSearch,
  saveLocalBridgeCatalog,
  sendPlaybackHandover,
  setNativePlayerImmersiveFullscreen,
  syncNativeAndroidWidgets,
  syncNativeTvHomeChannels,
  syncNativeTvWatchNext,
  saveLocalBridgePathSettings,
  saveLocalBridgeScanSettings,
  saveLocalBridgeVolumeStats,
  saveLocalBridgeWatchHistory,
  saveLocalProvisionedBackendFolder,
  saveNasMacAddress,
  sanitizeNasPortForProtocol,
  scanAlternativeNasPorts,
  scanNasMediaFoldersBridge,
  setAutoPortFallbackEnabled,
  setNasBaseUrl,
  setPreferredAlternativePort,
  stripEphemeralMediaUrlForCatalog,
  syncBridgeWatchHistoryFromItems,
  type NasFileBridgeTarget,
  wakeNasFromSleep,
  writeFileToNasBridge,
} from './lib/nasClient';
import {
  classifyMediaKind,
  groupAndNormalizeNasCatalog,
} from './lib/mediaGrouping';
import { pickEndlessMixTracks } from './lib/musicMix';
import { normalizeSlideshowAlbumKey } from './lib/photoAlbums';
import {
  addManualSeriesBridge,
  applyBridgeAdminBroadcastsToNotifications,
  applyBridgeErrorReportsToNotifications,
  applyFavoriteRulesToCalendarReleases,
  applyFavoriteRulesToFilmStarts,
  consolidateBridgeUnreadNasAddedNotifications,
  deleteAllBridgeNotifications,
  deleteBridgeNotification,
  deleteBridgeNotificationsBatch,
  deleteManualSeriesBridge,
  enrichNasCatalogFromInternet,
  fetchLiveFilmstartsBridge,
  fetchLiveSeriesCalendarBridge,
  hasExtendedFilmStartsCoverage,
  hasExtendedSeriesCalendarCoverage,
  isPlaceholderCoverUrl,
  markBridgeNotificationsRead,
  notifyBridgeNewNasItems,
  readBridgeAdminBroadcasts,
  readBridgeAdminErrorReports,
  readBridgeFavoritesSnapshot,
  readBridgeNotifications,
  readCachedFilmstartsBridge,
  readCachedSeriesCalendarBridge,
  saveBridgeAdminBroadcasts,
  saveBridgeAdminErrorReports,
  searchSeriesOnlineBridge,
  setMetadataSearchAuthToken,
  simulateFilmReleaseBridge,
  simulateSeriesReleaseBridge,
  syncBridgeFavoritesCachesFromUserDb,
  toggleFilmFavoriteBridge,
  toggleSeriesFavoriteBridge,
  updateBridgeAdminErrorReportStatus,
} from './lib/internetMediaService';
import {
  type CanonicalDbSectionName,
  type UserCanonicalDatabase,
  applyUserWatchlistToItems,
  applyWatchlistBatchAddToDbState,
  applyWatchlistToggleToDbState,
  buildCanonicalDbFromLocalDeviceCaches,
  buildUserWatchlistStateFromCatalog,
  clearGlobalLegacyCachesForUserSwitch,
  hydrateLocalDeviceCachesFromUserDb,
  mergeUserCanonicalDatabases,
  normalizeUserCanonicalDatabase,
  persistScopedUserPreferences,
  persistScopedUserPreferencesUpdatedAt,
  readActiveSyncUsername,
  readLocalUserCanonicalDb,
  readScopedCollections,
  readScopedUserPreferences,
  readScopedUserPreferencesUpdatedAt,
  readUserCanonicalDbFromBridge,
  resolveCanonicalUsername,
  setActiveSyncUsername,
  writeUserCanonicalDbWithMergeOnNas,
} from './lib/userDatabaseSync';
import {
  normalizeCalendarDisplaySettings,
  readStoredCalendarDisplaySettings,
  saveStoredCalendarDisplaySettings,
} from './lib/calendarDisplaySettings';
import {
  isInternalNasMetadataIncomplete,
  runSecondaryTmdbMetadataBatch,
  runServerSecondaryTmdbEnrichment,
} from './lib/tmdbSecondaryMetadataFetcher';
import {
  normalizeEqualizerBands,
  normalizeEqualizerPresetId,
} from './lib/audioEqualizer';
import { useDeviceDisplay } from './lib/deviceDisplay';
import {
  computeWatchPeriodTrends,
  pickLatestWatchTimestamp,
} from './lib/watchTrendStats';
import {
  SpatialDirection,
  activateTvTextInput,
  collectVisibleModalDialogsPruned,
  deactivateTvTextInput,
  findCrossRegionSpatialTarget,
  findNextSpatialElement,
  findTopVisibleModalDialog,
  focusSpatialElement,
  getCachedAppHeader,
  getCachedAppMain,
  getCachedDesktopSidebar,
  getCachedEntenRoot,
  getMsSinceTvRemoteActivity,
  isTvRemoteBusy,
  isTvTextInputControl,
  markTvRemoteActivity,
  pickInitialSpatialElementInScope,
  resetSpatialTvScrollCache,
  shouldThrottleSpatialRepeat,
  shouldYieldNavigationKey,
} from './lib/spatialNav';
import { evaluateAutoTheme, normalizeAutoThemeConfig } from './lib/autoTheme';
import {
  applyDesign4CssVars,
  clearDesign4CssVars,
  writeEarlyThemeCache,
} from './lib/themeDesign4';
import {
  applyDesign5CssVars,
  clearDesign5CssVars,
  writeDesign5EarlyThemeCache,
} from './lib/themeDesign5';
import {
  evaluateBatterySaverStatus,
  normalizeBatterySaverConfig,
  publishBatterySaverRuntime,
  useDeviceBatteryTelemetry,
} from './lib/batterySaver';
import {
  clearLocalOnboardingBuffer,
  evaluateNasSetupCompleteness,
  hydrateLocalOnboardingBufferFromIndexedDb,
  isConfirmedStorageBridge,
  isLocalFallbackToken,
  markNasSetupCompleted,
  type NasSetupMissingItem,
  readLocalOnboardingBuffer,
  testAndTransferLocalBufferToNas,
  toNasUserFromBuffer,
  writeLocalOnboardingBuffer,
} from './lib/localBufferStore';
import {
  hasExplicitLogoutFlag,
  hasSavedNasConnectionData,
  hydrateSavedNasProfile,
  saveActiveNasProfile,
  setExplicitLogoutFlag,
} from './lib/savedNasProfileStore';
import type {
  EncryptedCloudVaultEnvelope,
  LocalOnboardingBuffer,
  NasProvisionBackendResult,
  NasRegistrationConnectionPayload,
  UserDataStorageConfig,
} from './types/marcente';
import type { NasBackendProvisionTarget } from './components/NasBackendProvisionDialog';
import type {
  MiniPlayerControlHandle,
  MiniPlayerLiveState,
} from './components/MediaPlayerModal';
import { AppSkeleton } from './components/AppSkeleton';
import { OfflineStatusBanner } from './components/AppErrorBanner';
import {
  type ClassifiedNetworkError,
  classifyNetworkError,
  fetchWithTimeout,
  HttpStatusError,
  retryWithBackoff,
} from './lib/networkRetry';
import {
  type BackupRestoreData,
  type BackupWatchHistoryEntry,
  type LocalPreRestoreSnapshot,
  type ProfileBackupPayload,
  saveLocalPreRestoreSnapshot,
} from './lib/preRestoreSnapshot';

const NasBackendProvisionDialog = lazy(() =>
  import('./components/NasBackendProvisionDialog').then((m) => ({
    default: m.NasBackendProvisionDialog,
  }))
);
const PhotoSlideshowModal = lazy(() =>
  import('./components/PhotoSlideshowModal').then((m) => ({
    default: m.PhotoSlideshowModal,
  }))
);
const TvQrInputModal = lazy(() =>
  import('./components/TvQrInputModal').then((m) => ({
    default: m.TvQrInputModal,
  }))
);

const EMPTY_MUSIC_TRACKS: NasMediaItem[] = [];
const EMPTY_STRING_ARRAY: string[] = [];
const EMPTY_HOME_ROW_ARRAY: HomeRowKey[] = [];

const LOCAL_PLAYLISTS_STORAGE_KEY = 'entencenter_playlists_v1';

function readLocalMusicPlaylists(): NasMusicPlaylist[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_PLAYLISTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as NasMusicPlaylist[]) : [];
  } catch {
    return [];
  }
}

function saveLocalMusicPlaylists(list: NasMusicPlaylist[]): NasMusicPlaylist[] {
  try {
    window.localStorage.setItem(LOCAL_PLAYLISTS_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore storage quota errors
  }
  return list;
}

function isAppSeriesEpisodeWatched(item: NasMediaItem, ep: NasSeriesEpisode): boolean {
  const paddedKey = `S${String(Math.max(1, ep.season)).padStart(2, '0')}E${String(Math.max(0, ep.episode)).padStart(2, '0')}`;
  const unpaddedKey = `S${ep.season}E${ep.episode}`;
  const rec = item.episodeWatches?.[paddedKey] ?? item.episodeWatches?.[unpaddedKey];
  if (rec?.unwatched) return false;
  if (rec?.completed) return true;
  return Boolean(ep.watched);
}

function getItemEffectiveWatchMs(item: NasMediaItem): number {
  let maxMs = 0;
  const pushTs = (iso?: string | null) => {
    if (!iso) return;
    const parsed = Date.parse(iso);
    if (!Number.isNaN(parsed) && parsed > maxMs) {
      maxMs = parsed;
    }
  };
  pushTs(item.lastWatchedAt);
  pushTs(item.watchUpdatedAt);
  if (item.episodeWatches) {
    for (const rec of Object.values(item.episodeWatches)) {
      if (rec && !rec.unwatched) {
        pushTs(rec.watchedAt);
      }
    }
  }
  if (item.episodes) {
    for (const ep of item.episodes) {
      if (ep.watched) {
        pushTs(ep.watchedAt);
      }
    }
  }
  return maxMs;
}

function computeLibraryStateSignature(items: NasMediaItem[]): string {
  if (items.length === 0) return '0';
  const parts: string[] = [String(items.length)];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const epCount = it.episodes?.length ?? 0;
    let watchedEpCount = 0;
    if (it.episodes) {
      for (let j = 0; j < it.episodes.length; j++) {
        if (isAppSeriesEpisodeWatched(it, it.episodes[j])) watchedEpCount++;
      }
    }
    const ewKeys = it.episodeWatches ? Object.keys(it.episodeWatches) : [];
    let ewHash = '';
    if (ewKeys.length > 0) {
      ewKeys.sort();
      ewHash = ewKeys
        .map((k) => {
          const r = it.episodeWatches![k];
          return `${k}:${r.completed ? 1 : 0}:${r.unwatched ? 1 : 0}:${r.watchedMinutes ?? 0}:${r.watchedAt ?? ''}:${r.updatedAt ?? ''}`;
        })
        .join(',');
    }
    parts.push(
      `${it.id}|${it.title}|${it.addedAt ?? ''}|${it.watchedMinutes}|${it.episodesWatchedCount}|${it.lastWatchedAt ?? ''}|${it.watchUpdatedAt ?? ''}|${it.watchedWithoutDate ? 1 : 0}|${it.inWatchlist ? 1 : 0}|${it.userRating ?? 0}|${it.currentEpisode?.season ?? 0}x${it.currentEpisode?.episode ?? 0}|${epCount}/${watchedEpCount}|${ewHash}|${it.coverUrl ?? ''}`
    );
  }
  return parts.join(';');
}

import {
  approveDeviceAppStorage,
  clearAllOfflineDownloads,
  deleteOfflineDownload,
  deleteSeriesOfflineDownloads,
  downloadMediaForOffline,
  getDeviceStorageConsent,
  getOfflineBlobUrl,
  listOfflineDownloads,
  makeOfflineDownloadKey,
  pickAndAuthorizeDeviceFolder,
  revokeDeviceStorageConsent,
  supportsDirectoryPicker,
  updateOfflineDownloadWatchedState,
  verifyAndSyncAuthorizedDeviceFolder,
} from './lib/offlineDownloadStore';

const loadSeriesCalendarView = () => import('./components/SeriesCalendarView');
const loadFilmStartsView = () => import('./components/FilmStartsView');
const loadStatisticsView = () => import('./components/StatisticsView');
const loadGeminiAssistantView = () => import('./components/GeminiAssistantView');
const loadMediaPlayerModal = () => import('./components/MediaPlayerModal');
const loadProfileView = () => import('./components/ProfileView');
const loadAdminView = () => import('./components/AdminView');
const loadNotificationsView = () => import('./components/NotificationsView');
const loadSystemUpdateView = () => import('./components/SystemUpdateView');
const loadDownloadsView = () => import('./components/DownloadsView');

const SeriesCalendarView = lazy(() =>
  loadSeriesCalendarView().then((m) => ({ default: m.SeriesCalendarView }))
);
const FilmStartsView = lazy(() =>
  loadFilmStartsView().then((m) => ({ default: m.FilmStartsView }))
);
const StatisticsView = lazy(() =>
  loadStatisticsView().then((m) => ({ default: m.StatisticsView }))
);
const GeminiAssistantView = lazy(() =>
  loadGeminiAssistantView().then((m) => ({ default: m.GeminiAssistantView }))
);
const MediaPlayerModal = lazy(() =>
  loadMediaPlayerModal().then((m) => ({ default: m.MediaPlayerModal }))
);
const ProfileView = lazy(() =>
  loadProfileView().then((m) => ({ default: m.ProfileView }))
);
const AdminView = lazy(() =>
  loadAdminView().then((m) => ({ default: m.AdminView }))
);
const NotificationsView = lazy(() =>
  loadNotificationsView().then((m) => ({ default: m.NotificationsView }))
);
const SystemUpdateView = lazy(() =>
  loadSystemUpdateView().then((m) => ({ default: m.SystemUpdateView }))
);
const DownloadsView = lazy(() =>
  loadDownloadsView().then((m) => ({ default: m.DownloadsView }))
);

function preloadSectionChunk(sectionId: SectionId): void {
  switch (sectionId) {
    case 'profile':
      void loadProfileView();
      break;
    case 'calendar':
      void loadSeriesCalendarView();
      break;
    case 'filmstarts':
      void loadFilmStartsView();
      break;
    case 'statistics':
      void loadStatisticsView();
      break;
    case 'downloads':
      void loadDownloadsView();
      break;
    case 'notifications':
      void loadNotificationsView();
      break;
    case 'chat':
    case 'vision':
      void loadGeminiAssistantView();
      break;
    case 'admin':
      void loadAdminView();
      break;
    case 'about-update':
      void loadSystemUpdateView();
      break;
    default:
      break;
  }
}

let tvSidebarFocusPreloadTimer: number | null = null;
function scheduleTvSidebarPreload(isTv: boolean, run: () => void): void {
  if (!isTv || typeof window === 'undefined') {
    run();
    return;
  }
  if (tvSidebarFocusPreloadTimer !== null) {
    window.clearTimeout(tvSidebarFocusPreloadTimer);
  }
  tvSidebarFocusPreloadTimer = window.setTimeout(() => {
    tvSidebarFocusPreloadTimer = null;
    if (isTvRemoteBusy(380)) {
      scheduleTvSidebarPreload(true, run);
      return;
    }
    run();
  }, 420);
}

function preloadSectionChunkOnFocus(sectionId: SectionId, isTv: boolean): void {
  scheduleTvSidebarPreload(isTv, () => preloadSectionChunk(sectionId));
}

function preloadNavGroupChunks(groupId: string): void {
  if (groupId === 'about-group') {
    preloadSectionChunk('about-update');
  } else if (groupId === 'admin-group') {
    preloadSectionChunk('admin');
  } else {
    preloadSectionChunk('calendar');
    preloadSectionChunk('filmstarts');
  }
}

function preloadNavGroupChunksOnFocus(groupId: string, isTv: boolean): void {
  scheduleTvSidebarPreload(isTv, () => preloadNavGroupChunks(groupId));
}

const ViewLoadingFallback: React.FC = () => (
  <AppSkeleton variant="library" />
);

type SectionId =
  | 'library'
  | 'downloads'
  | 'calendar'
  | 'filmstarts'
  | 'statistics'
  | 'notifications'
  | 'chat'
  | 'vision'
  | 'profile'
  | 'admin'
  | 'about-update';

interface ServerLibraryItem extends Omit<NasMediaItem, 'coverUrl'> {
  coverKey: keyof typeof MARCENTE_ASSETS;
  coverUrl?: string;
}

const SECTION_META: Record<SectionId, { title: string; subtitle: string }> = {
  library: {
    title: 'EntenTheke',
    subtitle: 'Filme, Serien und zuletzt gesehene Inhalte direkt vom zentralen Vault',
  },
  downloads: {
    title: 'Enten Download',
    subtitle: 'Heruntergeladene Filme, Serien-Episoden, Audio, Videos & Dokumente offline auf diesem Gerät',
  },
  calendar: {
    title: 'Serienkalender (DE-Raum)',
    subtitle: 'Neustarts inkl. Streaming-Anbieter, automatischer NAS-Abgleich & Favoriten',
  },
  filmstarts: {
    title: 'Filmstarts DE',
    subtitle:
      'Aktuelle Kinostarts & Streaming-Filme in Deutschland & Österreich aus dem Internet inkl. NAS-Abgleich',
  },
  statistics: {
    title: 'Statistiken & Verlauf',
    subtitle: 'Woche, Monat, Jahr, Genre-Auswertung und löschresistentes NAS-Protokoll',
  },
  notifications: {
    title: 'Benachrichtigungen',
    subtitle: 'Benachrichtigungen verwalten, einzeln oder mehrfach markieren und löschen',
  },
  chat: {
    title: 'Enten Assistent',
    subtitle: 'Multi-Turn Gemini-Chat mit wählbaren Modellen für Architektur & Serienfragen',
  },
  vision: {
    title: 'Cover & Bild-Scanner',
    subtitle: 'Foto- & Poster-Analyse mit gemini-4-argon für deine NAS-Bibliothek',
  },
  profile: {
    title: 'Profil & Zugangsdaten',
    subtitle: 'Benutzername, Anzeigename und Passwort zentral auf dem NAS verwalten',
  },
  admin: {
    title: 'Admin-Bereich',
    subtitle:
      'Profile, FSK, NAS-Inhalte & Datei-Upload, Anmeldewege & Cloud-Tresor zentral verwalten',
  },
  'about-update': {
    title: 'Über das EntenCenter · Update',
    subtitle: 'Versionsstand, GitHub-Update-Suche sowie Download & Installation',
  },
};

const SESSION_STORAGE_KEY = 'entencenter_auth_session';
const LEGACY_SESSION_STORAGE_KEY = 'marcente_auth_session';

function normalizeUserPreferences(parsed?: Partial<UserPreferences> | null): UserPreferences {
  if (!parsed || typeof parsed !== 'object') {
    return DEFAULT_USER_PREFERENCES;
  }
  const theme: ThemePresetId = parsed.theme ?? DEFAULT_USER_PREFERENCES.theme;
  const tvTheme: ThemePresetId | undefined =
    typeof parsed.tvTheme === 'string' && parsed.tvTheme.trim().length > 0
      ? (parsed.tvTheme as ThemePresetId)
      : undefined;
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
      parsed.audioPlayerMode === 'external' ? 'external' : DEFAULT_USER_PREFERENCES.audioPlayerMode,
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
    ...(() => {
      const bar = normalizePlayerBottomBarLayout(
        parsed.playerBottomBarLeft,
        parsed.playerBottomBarRight
      );
      return {
        playerBottomBarLeft: bar.left,
        playerBottomBarRight: bar.right,
        playerBottomBarDisplayMode: normalizePlayerBottomBarDisplayMode(
          parsed.playerBottomBarDisplayMode
        ),
        playerTopRow2: normalizePlayerTopRow2(parsed.playerTopRow2),
        playerTopRow2DisplayMode: normalizePlayerTopRow2DisplayMode(
          parsed.playerTopRow2DisplayMode
        ),
      };
    })(),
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

function buildPreferencesSignature(prefs: UserPreferences): string {
  const { updatedAt: _omitUpdatedAt, ...rest } = prefs;
  return JSON.stringify(rest);
}

function resolveTopVisibleHomeSections(
  prefs: UserPreferences,
  isTv: boolean,
  maxCount = 6
): HomeRowKey[] {
  const baseOrder = isTv
    ? prefs.tvHomeSectionOrder && prefs.tvHomeSectionOrder.length > 0
      ? prefs.tvHomeSectionOrder
      : DEFAULT_TV_HOME_ROW_ORDER
    : prefs.homeSectionOrder && prefs.homeSectionOrder.length > 0
      ? prefs.homeSectionOrder
      : DEFAULT_HOME_ROW_ORDER;
  const hiddenList = isTv
    ? (prefs.tvHiddenHomeSections ?? prefs.hiddenHomeSections ?? [])
    : (prefs.hiddenHomeSections ?? []);
  const hiddenSet = new Set<HomeToggleKey>(hiddenList);
  const assistantOn = prefs.duckAssistantEnabled !== false;
  const visible: HomeRowKey[] = [];
  for (const key of baseOrder) {
    if (hiddenSet.has(key as HomeToggleKey)) continue;
    if (key === 'tv_spotlight' && !isTv) continue;
    if (!assistantOn && (key === 'ask_duck' || key === 'recommendations')) continue;
    visible.push(key);
    if (visible.length >= maxCount) break;
  }
  return visible;
}

function readStoredPreferences(username?: string | null): UserPreferences {
  const effectiveUser = username ?? readActiveSyncUsername();
  const scoped = readScopedUserPreferences(effectiveUser);
  const storedDisplay = readStoredCalendarDisplaySettings();
  return normalizeUserPreferences({
    ...scoped,
    calendarDisplaySettings: scoped.calendarDisplaySettings ?? storedDisplay,
  });
}

function readStoredPreferencesUpdatedAt(username?: string | null): string | null {
  return readScopedUserPreferencesUpdatedAt(username ?? readActiveSyncUsername());
}

function persistStoredPreferencesUpdatedAt(
  updatedAt?: string | null,
  username?: string | null
): void {
  persistScopedUserPreferencesUpdatedAt(updatedAt, username ?? readActiveSyncUsername());
}

function persistStoredPreferences(prefs: UserPreferences, username?: string | null): void {
  persistScopedUserPreferences(prefs, username ?? readActiveSyncUsername());
}

function isThemeInCustomGroup(
  themeId: ThemePresetId,
  group: 'design1' | 'design2' | 'design3' | 'design5'
): boolean {
  if (group === 'design5') return themeId === 'design5';
  if (group === 'design3') return themeId === 'obsidian-gold';
  if (group === 'design2') return themeId === 'silver-glass';
  return (
    themeId === 'cinema-amber' ||
    themeId === 'nordic-cyan' ||
    themeId === 'emerald-vault' ||
    themeId === 'crimson-premiere' ||
    themeId === 'amethyst-studio'
  );
}

const BRIDGE_SYNC_MODE_KEY = 'entencenter_bridge_sync_mode';

function readStoredBridgeSyncMode(): SyncMode {
  try {
    const val = window.localStorage.getItem(BRIDGE_SYNC_MODE_KEY);
    if (val === 'every_start' || val === 'daily_first' || val === 'manual') {
      return val;
    }
  } catch {
    // ignore
  }
  return 'manual';
}

function buildBridgeStorageStats(items: NasMediaItem[], mountPath: string): NasStorageStats {
  const cachedVol = readLocalBridgeVolumeStats();
  let moviesCount = 0;
  let moviesBytes = 0;
  let seriesCount = 0;
  let episodesCount = 0;
  let seriesBytes = 0;
  let musicCount = 0;
  let musicBytes = 0;
  let videosCount = 0;
  let videosBytes = 0;
  let imagesCount = 0;
  let imagesBytes = 0;
  let otherFilesCount = 0;
  let otherFilesBytes = 0;

  for (const item of items) {
    const itemBytes = Math.max(0, item.uploadedByteSize ?? 0);
    if (item.kind === 'series') {
      seriesCount += 1;
      episodesCount += item.episodes?.length ?? Math.max(1, item.totalEpisodes ?? 1);
      seriesBytes += itemBytes;
    } else if (item.kind === 'movie') {
      moviesCount += 1;
      moviesBytes += itemBytes;
    } else if (item.kind === 'video') {
      videosCount += 1;
      videosBytes += itemBytes;
    } else if (item.kind === 'music') {
      musicCount += 1;
      musicBytes += itemBytes;
    } else if (item.kind === 'image') {
      imagesCount += 1;
      imagesBytes += itemBytes;
    } else {
      otherFilesCount += 1;
      otherFilesBytes += itemBytes;
    }
  }

  const bd = cachedVol?.mediaBreakdown;
  if (bd) {
    moviesCount = Math.max(moviesCount, bd.moviesCount);
    moviesBytes = Math.max(moviesBytes, bd.moviesBytes);
    seriesCount = Math.max(seriesCount, bd.seriesCount);
    seriesBytes = Math.max(seriesBytes, bd.seriesBytes);
    musicCount = Math.max(musicCount, bd.musicCount);
    musicBytes = Math.max(musicBytes, bd.musicBytes);
    videosCount = Math.max(videosCount, bd.videosCount);
    videosBytes = Math.max(videosBytes, bd.videosBytes);
    imagesCount = Math.max(imagesCount, bd.imagesCount);
    imagesBytes = Math.max(imagesBytes, bd.imagesBytes);
    otherFilesCount = Math.max(otherFilesCount, bd.otherCount);
    otherFilesBytes = Math.max(otherFilesBytes, bd.otherBytes);
  }

  const vaultBytes = 64 * 1024;
  const summedCatalogBytes =
    moviesBytes + seriesBytes + musicBytes + videosBytes + imagesBytes + otherFilesBytes + vaultBytes;
  const scannedTotalBytes = Math.max(cachedVol?.scannedTotalBytes ?? 0, summedCatalogBytes);
  const scannedFilesCount = Math.max(cachedVol?.scannedFilesCount ?? 0, items.length);

  const hasPhysicalVol = Boolean(cachedVol && cachedVol.volumeTotalBytes > 0);
  const totalBytes = hasPhysicalVol ? cachedVol!.volumeTotalBytes : 0;
  const freeBytes = hasPhysicalVol
    ? Math.min(totalBytes, Math.max(0, cachedVol!.volumeFreeBytes))
    : 0;
  const usedBytes = hasPhysicalVol
    ? cachedVol!.volumeUsedBytes > 0
      ? cachedVol!.volumeUsedBytes
      : Math.max(0, totalBytes - freeBytes)
    : scannedTotalBytes;

  const usedPercent =
    totalBytes > 0 ? Math.min(100, Math.round((usedBytes / totalBytes) * 1000) / 10) : 0;
  const freePercent =
    totalBytes > 0 ? Math.max(0, Math.round((freeBytes / totalBytes) * 1000) / 10) : 0;

  return {
    mountPath: mountPath || '/EntenCenter-Backend',
    totalBytes,
    usedBytes,
    freeBytes,
    usedPercent,
    freePercent,
    moviesCount: moviesCount + videosCount,
    moviesBytes: moviesBytes + videosBytes,
    seriesCount,
    episodesCount,
    seriesBytes,
    musicCount,
    musicBytes,
    videosCount,
    videosBytes,
    imagesCount,
    imagesBytes,
    otherFilesCount,
    otherFilesBytes,
    vaultBytes,
    scannedTotalBytes,
    scannedFilesCount,
    volumeSource: cachedVol?.volumeSource || (hasPhysicalVol ? 'SMB2 / FRITZ!NAS' : undefined),
    isPhysicalVolumeReported: hasPhysicalVol,
    measuredAt: cachedVol?.measuredAt || new Date().toISOString(),
  };
}

function buildBridgeStatistics(
  items: NasMediaItem[],
  persistedHistory?: BridgeWatchHistoryRecord[]
): WatchStatistics {
  const watchedItems = items.filter(
    (i) => (i.kind === 'movie' || i.kind === 'series') && isBridgeMediaItemWatched(i)
  );
  const activeIds = new Set(items.map((i) => i.id));
  const activeTitleKeys = new Set(
    items.map((i) => `${i.kind}:${i.title.trim().toLowerCase()}`)
  );
  const historyRecords = persistedHistory ?? readLocalBridgeWatchHistory();
  const deletedWatchedRecords = historyRecords.filter(
    (h) =>
      !h.unwatched &&
      (h.mediaType === 'movie' || h.mediaType === 'series') &&
      !activeIds.has(h.mediaId) &&
      !activeTitleKeys.has(`${h.mediaType}:${h.title.trim().toLowerCase()}`)
  );

  const completedTitles =
    watchedItems.filter((i) => {
      if (i.kind === 'series') {
        const totalEp = i.totalEpisodes ?? i.episodes?.length ?? 0;
        const watchedEp =
          i.episodes && i.episodes.length > 0
            ? i.episodes.filter((ep) => ep.watched).length
            : i.episodesWatchedCount ?? 0;
        return totalEp > 0 && watchedEp >= totalEp;
      }
      const totalDur = Math.max(1, i.totalDurationMinutes || 60);
      return Boolean(i.watchedWithoutDate) || (i.watchedMinutes ?? 0) >= totalDur * 0.82;
    }).length + deletedWatchedRecords.length;
  const activeSeriesCount = watchedItems.filter((i) => i.kind === 'series').length;

  const genreMinutes = new Map<string, number>();
  const addGenreMinutes = (genreRaw: string | undefined, mins: number) => {
    const tokens = (genreRaw || 'Allgemein')
      .split(/[&,\/]+/)
      .map((g) => g.trim())
      .filter(Boolean);
    const list = tokens.length > 0 ? tokens : ['Allgemein'];
    const share = Math.max(1, Math.round(mins / list.length));
    for (const g of list) {
      genreMinutes.set(g, (genreMinutes.get(g) ?? 0) + share);
    }
  };
  for (const i of watchedItems) {
    addGenreMinutes(i.genre, computeBridgeEffectiveWatchMinutes(i));
  }
  for (const h of deletedWatchedRecords) {
    addGenreMinutes(h.genre, Math.max(1, h.watchedMinutes || 42));
  }
  const genreTotal = Array.from(genreMinutes.values()).reduce((a, b) => a + b, 0) || 1;
  const genreBreakdown = Array.from(genreMinutes.entries())
    .map(([genre, mins]) => ({
      genre,
      hours: Math.round((mins / 60) * 10) / 10,
      percentage: Math.round((mins / genreTotal) * 100),
    }))
    .sort((a, b) => b.hours - a.hours);

  const historyById = new Map<string, BridgeWatchHistoryRecord>(
    historyRecords.map((h) => [h.mediaId, h])
  );
  const buildSnapshot = (
    src: Pick<
      NasMediaItem | BridgeWatchHistoryRecord,
      | 'originalTitle'
      | 'synopsis'
      | 'fsk'
      | 'codec'
      | 'director'
      | 'studio'
      | 'productionCountry'
      | 'cast'
      | 'totalDurationMinutes'
      | 'totalEpisodes'
      | 'seasons'
      | 'seriesStatus'
      | 'seriesStatusDetail'
      | 'nasPath'
      | 'audioTracks'
    >
  ) => ({
    ...(src.originalTitle ? { originalTitle: src.originalTitle } : {}),
    ...(src.synopsis ? { synopsis: src.synopsis } : {}),
    ...(src.fsk !== undefined ? { fsk: src.fsk } : {}),
    ...(src.codec ? { codec: src.codec } : {}),
    ...(src.director ? { director: src.director } : {}),
    ...(src.studio ? { studio: src.studio } : {}),
    ...(src.productionCountry ? { productionCountry: src.productionCountry } : {}),
    ...(src.cast && src.cast.length > 0 ? { cast: src.cast } : {}),
    ...(src.totalDurationMinutes ? { totalDurationMinutes: src.totalDurationMinutes } : {}),
    ...(src.totalEpisodes !== undefined ? { totalEpisodes: src.totalEpisodes } : {}),
    ...(src.seasons && src.seasons.length > 0 ? { seasons: src.seasons } : {}),
    ...(src.seriesStatus ? { seriesStatus: src.seriesStatus } : {}),
    ...(src.seriesStatusDetail ? { seriesStatusDetail: src.seriesStatusDetail } : {}),
    ...(src.nasPath ? { nasPath: src.nasPath } : {}),
    ...(src.audioTracks && src.audioTracks.length > 0 ? { audioTracks: src.audioTracks } : {}),
  });

  const activeHistoryRows: WatchStatistics['historyItems'] = watchedItems.flatMap((i) => {
    const isWithoutDate = Boolean(i.watchedWithoutDate) || !i.lastWatchedAt;
    const nasWatchedEps = i.episodes?.filter((ep) => ep.watched) ?? [];
    const extEpTotal =
      i.watchedExternalSeasons?.reduce((sum, s) => sum + Math.max(1, s.episodeCount), 0) ?? 0;
    const watchedEp =
      i.episodes && i.episodes.length > 0
        ? nasWatchedEps.length + extEpTotal
        : i.episodesWatchedCount ?? (i.kind === 'series' ? 1 : 0);
    const resolvedCover = resolveEffectiveMediaCoverUrl({
      id: i.id,
      kind: i.kind,
      coverUrl: i.coverUrl,
      customCoverUrl: i.customCoverUrl,
    });
    const baseRow = {
      mediaId: i.id,
      title: i.title,
      mediaType: i.kind,
      genre: i.genre || 'Allgemein',
      year: i.year,
      coverUrl: resolvedCover,
      deletedFromNas: false,
      userRating: normalizeMediaStarRating(i.userRating),
      userRatedAt: i.userRatedAt ?? null,
      ...buildSnapshot(i),
    };

    const persistedRec = historyById.get(i.id);
    const rawEpMap: Record<string, EpisodeWatchRecord> = {
      ...(persistedRec?.episodeWatches ?? {}),
      ...(i.episodeWatches ?? {}),
    };
    const epStatusMap = new Map(
      (i.episodes ?? []).map((ep) => [formatEpisodeWatchKey(ep.season, ep.episode), ep])
    );
    const individualEntries = Object.entries(rawEpMap)
      .filter(([k, epRec]) => {
        if (!epRec || epRec.unwatched) return false;
        const matched = epStatusMap.get(k);
        return !matched ? Boolean(epRec.completed) : matched.watched;
      })
      .map(([, epRec]) => epRec);

    const extSeasons = i.kind === 'series' ? (i.watchedExternalSeasons ?? []) : [];
    const buildExternalSeasonRows = (
      seasons: typeof extSeasons,
      avgRuntimeMin: number
    ): WatchStatistics['historyItems'] =>
      seasons.map((s) => {
        const epCount = Math.max(1, s.episodeCount);
        const sWithoutDate = Boolean(s.watchedWithoutDate || !s.watchedAt);
        return {
          ...baseRow,
          watchedMinutes: Math.max(1, epCount * avgRuntimeMin),
          episodesWatched: epCount,
          seasonNumber: s.season,
          episodeTitle: `Staffel ${s.season} (${epCount} ${epCount === 1 ? 'Folge' : 'Folgen'})`,
          isEpisodeEntry: false,
          timestamp: sWithoutDate ? null : (s.watchedAt ?? null),
          watchedWithoutDate: sWithoutDate,
        };
      });

    if (i.kind === 'series' && (individualEntries.length > 0 || extSeasons.length > 0)) {
      const epRows: WatchStatistics['historyItems'] = individualEntries.map((epRec) => {
        const epKey = formatEpisodeWatchKey(epRec.season, epRec.episode);
        const epMeta = epStatusMap.get(epKey);
        return {
          ...baseRow,
          watchedMinutes: Math.max(1, epRec.watchedMinutes || epMeta?.durationMinutes || 42),
          episodesWatched: 1,
          seasonNumber: epRec.season,
          episodeNumber: epRec.episode,
          episodeTitle: epRec.episodeTitle || epMeta?.title || `Folge ${epRec.episode}`,
          ...(epRec.episodeSummary || epMeta?.summary
            ? { episodeSummary: epRec.episodeSummary || epMeta?.summary }
            : {}),
          isEpisodeEntry: true,
          timestamp: epRec.watchedWithoutDate ? null : epRec.watchedAt,
          watchedWithoutDate: Boolean(epRec.watchedWithoutDate || !epRec.watchedAt),
        };
      });
      const avgExtMin = Math.max(20, i.totalDurationMinutes && (i.episodes?.length ?? 0) === 0 ? i.totalDurationMinutes : 42);
      const extRows = buildExternalSeasonRows(extSeasons, avgExtMin);
      epRows.push(...extRows);

      const coveredKeys = new Set(
        individualEntries.map((epRec) => formatEpisodeWatchKey(epRec.season, epRec.episode))
      );
      const remainingBulkEps = nasWatchedEps.filter(
        (ep) => !coveredKeys.has(formatEpisodeWatchKey(ep.season, ep.episode))
      ).length;
      if (remainingBulkEps > 0) {
        const attributedMin =
          individualEntries.reduce((s, r) => s + Math.max(1, r.watchedMinutes || 42), 0) +
          extRows.reduce((s, r) => s + Math.max(1, r.watchedMinutes || 42), 0);
        const residualMin = computeBridgeEffectiveWatchMinutes(i) - attributedMin;
        epRows.push({
          ...baseRow,
          watchedMinutes: residualMin > 0 ? residualMin : Math.max(1, remainingBulkEps * 42),
          episodesWatched: remainingBulkEps,
          isEpisodeEntry: false,
          timestamp: isWithoutDate ? null : i.lastWatchedAt,
          watchedWithoutDate: isWithoutDate,
        });
      }
      return epRows;
    }

    return [
      {
        ...baseRow,
        watchedMinutes: computeBridgeEffectiveWatchMinutes(i),
        episodesWatched: watchedEp,
        timestamp: isWithoutDate ? null : i.lastWatchedAt,
        watchedWithoutDate: isWithoutDate,
      },
    ];
  });

  const deletedHistoryRows: WatchStatistics['historyItems'] = deletedWatchedRecords.flatMap(
    (h) => {
      const baseDeleted = {
        mediaId: h.mediaId,
        title: h.title,
        mediaType: h.mediaType,
        genre: h.genre || 'Allgemein',
        year: h.year,
        coverUrl: resolveEffectiveMediaCoverUrl({
          id: h.mediaId,
          kind: h.mediaType,
          coverUrl: h.coverUrl,
        }),
        deletedFromNas: true,
        userRating: normalizeMediaStarRating(h.userRating),
        userRatedAt: h.userRatedAt ?? null,
        ...buildSnapshot(h),
      };
      const epEntries =
        h.mediaType === 'series' && h.episodeWatches
          ? Object.values(h.episodeWatches).filter((epRec) => Boolean(epRec && !epRec.unwatched && epRec.completed))
          : [];
      if (h.mediaType === 'series' && epEntries.length > 0) {
        const epRows: WatchStatistics['historyItems'] = epEntries.map((epRec) => ({
          ...baseDeleted,
          watchedMinutes: Math.max(1, epRec.watchedMinutes || 42),
          episodesWatched: 1,
          seasonNumber: epRec.season,
          episodeNumber: epRec.episode,
          episodeTitle: epRec.episodeTitle || `Folge ${epRec.episode}`,
          ...(epRec.episodeSummary ? { episodeSummary: epRec.episodeSummary } : {}),
          isEpisodeEntry: true,
          timestamp: epRec.watchedWithoutDate ? null : epRec.watchedAt,
          watchedWithoutDate: Boolean(epRec.watchedWithoutDate || !epRec.watchedAt),
        }));
        const remainingBulk = Math.max(0, (h.episodesWatched ?? 0) - epEntries.length);
        if (remainingBulk > 0) {
          const epSumMin = epEntries.reduce((s, r) => s + (r.watchedMinutes || 42), 0);
          epRows.push({
            ...baseDeleted,
            watchedMinutes: Math.max(1, (h.watchedMinutes || 42) - epSumMin),
            episodesWatched: remainingBulk,
            isEpisodeEntry: false,
            timestamp: h.watchedWithoutDate ? null : h.timestamp,
            watchedWithoutDate: Boolean(h.watchedWithoutDate || !h.timestamp),
          });
        }
        return epRows;
      }
      return [
        {
          ...baseDeleted,
          watchedMinutes: Math.max(1, h.watchedMinutes || 42),
          episodesWatched: h.episodesWatched ?? (h.mediaType === 'series' ? 1 : 0),
          timestamp: h.watchedWithoutDate ? null : h.timestamp,
          watchedWithoutDate: Boolean(h.watchedWithoutDate || !h.timestamp),
        },
      ];
    }
  );

  const historyItems = [...activeHistoryRows, ...deletedHistoryRows].sort((a, b) => {
    const ta = a.timestamp ? Date.parse(a.timestamp) : Number.NaN;
    const tb = b.timestamp ? Date.parse(b.timestamp) : Number.NaN;
    if (!Number.isNaN(ta) && !Number.isNaN(tb) && tb !== ta) return tb - ta;
    if (!Number.isNaN(tb) && Number.isNaN(ta)) return 1;
    if (!Number.isNaN(ta) && Number.isNaN(tb)) return -1;
    const titleCmp = a.title.localeCompare(b.title, 'de');
    if (titleCmp !== 0) return titleCmp;
    const sA = a.seasonNumber ?? 0;
    const sB = b.seasonNumber ?? 0;
    if (sA !== sB) return sB - sA;
    return (b.episodeNumber ?? 0) - (a.episodeNumber ?? 0);
  });

  const periodTrends = computeWatchPeriodTrends(historyItems);

  return {
    totals: {
      weekHours: periodTrends.totals.weekHours,
      monthHours: periodTrends.totals.monthHours,
      yearHours: periodTrends.totals.yearHours,
      completedTitles,
      activeSeriesCount,
    },
    weeklyTrend: periodTrends.weeklyTrend,
    monthlyTrend: periodTrends.monthlyTrend,
    yearlyTrend: periodTrends.yearlyTrend,
    genreBreakdown,
    historyItems,
  };
}

function buildBridgeRecommendations(
  items: NasMediaItem[],
  collections: NasSavedCollection[] = [],
  persistedHistory?: BridgeWatchHistoryRecord[],
  assistantStyle?: {
    toneStyle?: DuckAssistantToneStyle;
    openingWord?: string;
  }
): DuckRecommendationData {
  const watchedItems = items
    .filter((i) => (i.kind === 'movie' || i.kind === 'series') && isBridgeMediaItemWatched(i))
    .sort((a, b) => {
      const ta = a.lastWatchedAt ? Date.parse(a.lastWatchedAt) : Number.NaN;
      const tb = b.lastWatchedAt ? Date.parse(b.lastWatchedAt) : Number.NaN;
      if (!Number.isNaN(ta) && !Number.isNaN(tb)) return tb - ta;
      if (!Number.isNaN(tb)) return 1;
      if (!Number.isNaN(ta)) return -1;
      return a.title.localeCompare(b.title, 'de');
    });

  const activeIds = new Set(items.map((i) => i.id));
  const activeTitleKeys = new Set(
    items.map((i) => `${i.kind}:${i.title.trim().toLowerCase()}`)
  );
  const historyRecords = persistedHistory ?? readLocalBridgeWatchHistory();
  const deletedWatchedRecords = historyRecords.filter(
    (h) =>
      !h.unwatched &&
      (h.mediaType === 'movie' || h.mediaType === 'series') &&
      !activeIds.has(h.mediaId) &&
      !activeTitleKeys.has(`${h.mediaType}:${h.title.trim().toLowerCase()}`)
  );

  const activityHours: number[] = [];
  const activeWatchedItemsInput: ContentWatchedItemInput[] = watchedItems.map((w) => {
    const starRating = normalizeMediaStarRating(w.userRating);
    const totalEp = w.totalEpisodes ?? w.episodes?.length ?? 0;
    const watchedEp =
      w.episodes && w.episodes.length > 0
        ? w.episodes.filter((ep) => ep.watched).length +
          (w.watchedExternalSeasons?.reduce((sum, s) => sum + Math.max(1, s.episodeCount), 0) ?? 0)
        : w.episodesWatchedCount ?? 0;
    const totalDur = Math.max(1, w.totalDurationMinutes || 90);
    const isCompletedMovie =
      w.kind !== 'series' &&
      ((w.watchedMinutes ?? 0) >= totalDur * 0.82 || Boolean(w.watchedWithoutDate));
    const isCompletedSeries = w.kind === 'series' && totalEp > 0 && watchedEp >= totalEp;
    const isCompleted = isCompletedMovie || isCompletedSeries;
    const isInProgressSeries =
      !isCompleted && w.kind === 'series' && (watchedEp > 0 || (w.watchedMinutes ?? 0) > 0);

    if (w.lastWatchedAt) {
      const ts = Date.parse(w.lastWatchedAt);
      if (!Number.isNaN(ts)) {
        activityHours.push(new Date(ts).getHours());
      }
    }

    const recencyMultiplier = (() => {
      if (!w.lastWatchedAt) return 0.95;
      const ts = Date.parse(w.lastWatchedAt);
      if (Number.isNaN(ts)) return 0.95;
      const ageDays = Math.max(0, (Date.now() - ts) / (1000 * 60 * 60 * 24));
      if (ageDays <= 14) return 1.45;
      if (ageDays <= 45) return 1.2;
      if (ageDays <= 120) return 0.95;
      return 0.7;
    })();

    const rawWatchedMinutes = w.watchedMinutes ?? 0;
    const completionRatio =
      w.kind === 'series'
        ? totalEp > 0
          ? Math.min(1, watchedEp / totalEp)
          : Math.min(1, watchedEp / 6)
        : Math.min(1, (rawWatchedMinutes || (w.watchedWithoutDate ? totalDur : 0)) / totalDur);

    const isBingeOrRewatch =
      (w.kind === 'series' && (watchedEp >= 5 || (totalEp > 0 && watchedEp >= totalEp))) ||
      (isCompleted && (starRating ?? 0) >= 2);

    const isAbandonedEarly =
      starRating === null &&
      !isCompleted &&
      !w.watchedWithoutDate &&
      ((w.kind !== 'series' &&
        rawWatchedMinutes < 18 &&
        completionRatio < 0.22 &&
        recencyMultiplier <= 1.2) ||
        (w.kind === 'series' &&
          watchedEp <= 1 &&
          totalEp >= 4 &&
          rawWatchedMinutes < 25 &&
          recencyMultiplier <= 0.95));

    const engagementMinutes =
      w.kind === 'series'
        ? Math.max(isAbandonedEarly ? 12 : 30, rawWatchedMinutes, watchedEp * 42)
        : Math.max(isAbandonedEarly ? Math.max(4, rawWatchedMinutes) : 20, rawWatchedMinutes || totalDur);

    const completionFactor = isAbandonedEarly
      ? 0.25
      : isBingeOrRewatch
        ? 1.35
        : w.kind === 'series'
          ? watchedEp >= 3
            ? 1.25
            : 0.95
          : isCompletedMovie
            ? 1.25
            : rawWatchedMinutes < 12
              ? 0.65
              : 0.95;

    const episodeTexts = [
      ...Object.values(w.episodeWatches ?? {})
        .filter((ep) => Boolean(ep && !ep.unwatched))
        .map((ep) => `${ep.episodeTitle ?? ''} ${ep.episodeSummary ?? ''}`.trim()),
      ...(w.episodes ?? [])
        .filter((ep) => ep.watched)
        .map((ep) => `${ep.title ?? ''} ${ep.summary ?? ''}`.trim()),
    ].filter(Boolean);

    return {
      id: w.id,
      title: w.title,
      kind: w.kind === 'series' ? 'series' : 'movie',
      genre: w.genre,
      synopsis: w.synopsis || '',
      episodeTexts,
      moodTags: w.moodTags ?? [],
      cast: w.cast ?? [],
      director: w.director,
      studio: w.studio,
      productionCountry: w.productionCountry,
      year: w.year,
      starRating,
      engagementMinutes,
      recencyMultiplier,
      completionFactor,
      isCompleted,
      isInProgressSeries,
      totalEpisodes: totalEp,
      watchedEpisodes: watchedEp,
      lastWatchedAt: w.lastWatchedAt,
      watchedWithoutDate: w.watchedWithoutDate,
      isAbandonedEarly,
      isBingeOrRewatch,
      completionRatio,
    };
  });

  const deletedWatchedItemsInput: ContentWatchedItemInput[] = deletedWatchedRecords.map((h) => {
    const starRating = normalizeMediaStarRating(h.userRating);
    const totalEp = h.totalEpisodes ?? 0;
    const epEntries = Object.values(h.episodeWatches ?? {});
    const watchedEp = Math.max(h.episodesWatched ?? 0, epEntries.length);
    const totalDur = Math.max(1, h.totalDurationMinutes || 90);
    const isCompletedMovie =
      h.mediaType !== 'series' &&
      ((h.watchedMinutes ?? 0) >= totalDur * 0.82 || Boolean(h.watchedWithoutDate));
    const isCompletedSeries =
      h.mediaType === 'series' && totalEp > 0 && watchedEp >= totalEp;
    const isCompleted = isCompletedMovie || isCompletedSeries;
    const isInProgressSeries =
      !isCompleted &&
      h.mediaType === 'series' &&
      (watchedEp > 0 || (h.watchedMinutes ?? 0) > 0);

    const watchTsStr = h.watchedWithoutDate ? null : h.timestamp;
    if (watchTsStr) {
      const ts = Date.parse(watchTsStr);
      if (!Number.isNaN(ts)) {
        activityHours.push(new Date(ts).getHours());
      }
    }

    const recencyMultiplier = (() => {
      if (!watchTsStr) return 0.95;
      const ts = Date.parse(watchTsStr);
      if (Number.isNaN(ts)) return 0.95;
      const ageDays = Math.max(0, (Date.now() - ts) / (1000 * 60 * 60 * 24));
      if (ageDays <= 14) return 1.45;
      if (ageDays <= 45) return 1.2;
      if (ageDays <= 120) return 0.95;
      return 0.7;
    })();

    const rawWatchedMinutes = h.watchedMinutes ?? 0;
    const completionRatio =
      h.mediaType === 'series'
        ? totalEp > 0
          ? Math.min(1, watchedEp / totalEp)
          : Math.min(1, watchedEp / 6)
        : Math.min(
            1,
            (rawWatchedMinutes || (h.watchedWithoutDate ? totalDur : 0)) / totalDur
          );

    const isBingeOrRewatch =
      (h.mediaType === 'series' && (watchedEp >= 5 || (totalEp > 0 && watchedEp >= totalEp))) ||
      (isCompleted && (starRating ?? 0) >= 2);

    const isAbandonedEarly =
      starRating === null &&
      !isCompleted &&
      !h.watchedWithoutDate &&
      ((h.mediaType !== 'series' &&
        rawWatchedMinutes < 18 &&
        completionRatio < 0.22 &&
        recencyMultiplier <= 1.2) ||
        (h.mediaType === 'series' &&
          watchedEp <= 1 &&
          totalEp >= 4 &&
          rawWatchedMinutes < 25 &&
          recencyMultiplier <= 0.95));

    const engagementMinutes =
      h.mediaType === 'series'
        ? Math.max(isAbandonedEarly ? 12 : 30, rawWatchedMinutes, watchedEp * 42)
        : Math.max(
            isAbandonedEarly ? Math.max(4, rawWatchedMinutes) : 20,
            rawWatchedMinutes || totalDur
          );

    const completionFactor = isAbandonedEarly
      ? 0.25
      : isBingeOrRewatch
        ? 1.35
        : h.mediaType === 'series'
          ? watchedEp >= 3
            ? 1.25
            : 0.95
          : isCompletedMovie
            ? 1.25
            : rawWatchedMinutes < 12
              ? 0.65
              : 0.95;

    const episodeTexts = epEntries
      .map((ep) => `${ep.episodeTitle ?? ''} ${ep.episodeSummary ?? ''}`.trim())
      .filter(Boolean);

    return {
      id: h.mediaId,
      title: h.title,
      kind: h.mediaType === 'series' ? 'series' : 'movie',
      genre: h.genre || 'Allgemein',
      synopsis: h.synopsis || '',
      episodeTexts,
      moodTags: h.moodTags ?? [],
      cast: h.cast ?? [],
      director: h.director,
      studio: h.studio,
      productionCountry: h.productionCountry,
      year: h.year ?? new Date().getFullYear(),
      starRating,
      engagementMinutes,
      recencyMultiplier,
      completionFactor,
      isCompleted,
      isInProgressSeries,
      totalEpisodes: totalEp,
      watchedEpisodes: watchedEp,
      lastWatchedAt: watchTsStr,
      watchedWithoutDate: Boolean(h.watchedWithoutDate),
      isAbandonedEarly,
      isBingeOrRewatch,
      completionRatio,
    };
  });

  const watchedItemsInput: ContentWatchedItemInput[] = [
    ...activeWatchedItemsInput,
    ...deletedWatchedItemsInput,
  ].sort((a, b) => {
    const ta = a.lastWatchedAt ? Date.parse(a.lastWatchedAt) : Number.NaN;
    const tb = b.lastWatchedAt ? Date.parse(b.lastWatchedAt) : Number.NaN;
    if (!Number.isNaN(ta) && !Number.isNaN(tb)) return tb - ta;
    if (!Number.isNaN(tb)) return 1;
    if (!Number.isNaN(ta)) return -1;
    return a.title.localeCompare(b.title, 'de');
  });

  const mapBridgeCatalogItem = (item: NasMediaItem): ContentCatalogItemInput | null => {
    if (item.kind !== 'movie' && item.kind !== 'series') return null;
    const isWatched = isBridgeMediaItemWatched(item);
    const totalEp = item.totalEpisodes ?? item.episodes?.length ?? 0;
    const watchedEp =
      item.episodes && item.episodes.length > 0
        ? item.episodes.filter((ep) => ep.watched).length
        : item.episodesWatchedCount ?? 0;
    const isCompletedMovie =
      isWatched &&
      item.kind !== 'series' &&
      ((item.watchedMinutes ?? 0) >= Math.max(1, item.totalDurationMinutes || 90) * 0.82 ||
        Boolean(item.watchedWithoutDate));
    const isCompletedSeries =
      isWatched && item.kind === 'series' && totalEp > 0 && watchedEp >= totalEp;

    return {
      id: item.id,
      title: item.title,
      kind: item.kind,
      genre: item.genre,
      synopsis: item.synopsis || '',
      episodeTexts: (item.episodes ?? [])
        .map((ep) => `${ep.title ?? ''} ${ep.summary ?? ''}`.trim())
        .filter(Boolean)
        .slice(0, 10),
      moodTags: item.moodTags ?? [],
      cast: item.cast ?? [],
      director: item.director,
      studio: item.studio,
      productionCountry: item.productionCountry,
      year: item.year,
      starRating: normalizeMediaStarRating(item.userRating),
      isWatched,
      watchedEpisodes: watchedEp,
      totalEpisodes: totalEp,
      isCompleted: isCompletedMovie || isCompletedSeries,
      inWatchlist: Boolean(item.inWatchlist),
      isFavorite: false,
      isMuted: false,
    };
  };

  const catalogItemsInput = items
    .map(mapBridgeCatalogItem)
    .filter((entry): entry is ContentCatalogItemInput => entry !== null);
  const byId = new Map(catalogItemsInput.map((c) => [c.id, c]));

  const watchlistItemsInput = catalogItemsInput.filter((c) => c.inWatchlist);
  const collectionItemsInput: ContentCatalogItemInput[] = [];
  for (const col of collections) {
    for (const mId of col.mediaIds) {
      const matched = byId.get(mId);
      if (matched) collectionItemsInput.push(matched);
    }
  }
  const collectionsMeta = collections.map((col) => ({
    title: col.title,
    criteriaSummary: col.criteriaSummary,
    mediaIds: col.mediaIds,
  }));

  const storedStylePrefs = assistantStyle ? null : readStoredPreferences();
  const resolvedToneStyle = normalizeDuckAssistantToneStyle(
    assistantStyle?.toneStyle ?? storedStylePrefs?.duckAssistantToneStyle
  );
  const resolvedOpeningWord = normalizeDuckAssistantOpeningWord(
    assistantStyle?.openingWord ?? storedStylePrefs?.duckAssistantOpeningWord
  );

  return buildContentAwareRecommendations({
    watchedItems: watchedItemsInput,
    catalogItems: catalogItemsInput,
    watchlistItems: watchlistItemsInput,
    collectionItems: collectionItemsInput,
    collectionsMeta,
    activityHours,
    savedCollectionsCount: collections.length,
    assistantToneStyle: resolvedToneStyle,
    assistantOpeningWord: resolvedOpeningWord,
  }).recommendation;
}

interface StoredSession {
  token: string;
  user: NasUser;
}

function readStoredSession(): StoredSession | null {
  try {
    const raw =
      window.localStorage.getItem(SESSION_STORAGE_KEY) ??
      window.localStorage.getItem(LEGACY_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (
      typeof parsed?.token === 'string' &&
      parsed.token.length > 0 &&
      parsed.user &&
      typeof parsed.user.username === 'string'
    ) {
      const u = parsed.user as Partial<NasUser>;
      const safeUsername = parsed.user.username;
      return {
        token: parsed.token,
        user: {
          ...parsed.user,
          id: typeof u.id === 'string' && u.id ? u.id : `user-${safeUsername}`,
          username: safeUsername,
          displayName:
            typeof u.displayName === 'string' && u.displayName.trim()
              ? u.displayName
              : safeUsername,
          role: u.role === 'admin' ? 'admin' : 'family',
          fskLimit:
            u.fskLimit === 0 ||
            u.fskLimit === 6 ||
            u.fskLimit === 12 ||
            u.fskLimit === 16 ||
            u.fskLimit === 18
              ? u.fskLimit
              : 18,
          avatarColor:
            typeof u.avatarColor === 'string' && u.avatarColor ? u.avatarColor : '#F59E0B',
          createdAt:
            typeof u.createdAt === 'string' && u.createdAt
              ? u.createdAt
              : new Date().toISOString(),
        },
      };
    }
  } catch {
    // Ungültige gespeicherte Daten ignorieren
  }
  return null;
}

function persistStoredSession(token: string, user: NasUser): void {
  try {
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ token, user }));
    window.localStorage.removeItem(LEGACY_SESSION_STORAGE_KEY);
  } catch {
    // Speicherfehler ignorieren
  }
}

function clearStoredSession(): void {
  try {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
    window.localStorage.removeItem(LEGACY_SESSION_STORAGE_KEY);
    clearAllServerViewSnapshots();
  } catch {
    // Speicherfehler ignorieren
  }
}

const SERVER_VIEW_SNAPSHOT_PREFIX = 'entencenter_server_snapshot_v1_';
const BRIDGE_RECS_CACHE_PREFIX = 'entencenter_bridge_recs_v1_';

interface ServerViewSnapshotPayload {
  savedAt: string;
  items: NasMediaItem[];
  recommendations: DuckRecommendationData | null;
  savedCollections: NasSavedCollection[];
  calendarReleases?: CalendarRelease[];
  filmStarts?: FilmStartRelease[];
}

function clearAllServerViewSnapshots(): void {
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(SERVER_VIEW_SNAPSHOT_PREFIX)) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => window.localStorage.removeItem(k));
  } catch {
    // Speicherfehler ignorieren
  }
}

function rewriteApiNasUrlToken(rawUrl: string | undefined, activeToken: string): string | undefined {
  if (!rawUrl || !rawUrl.includes('/api/nas/')) return rawUrl;
  const tokenParam = `token=${encodeURIComponent(activeToken)}`;
  if (/([?&])token=[^&]*/.test(rawUrl)) {
    return rawUrl.replace(/([?&])token=[^&]*/, `$1${tokenParam}`);
  }
  return `${rawUrl}${rawUrl.includes('?') ? '&' : '?'}${tokenParam}`;
}

function refreshSnapshotItemsForToken(
  items: NasMediaItem[],
  activeToken: string
): NasMediaItem[] {
  return items.map((item) => ({
    ...item,
    coverUrl: rewriteApiNasUrlToken(item.coverUrl, activeToken) ?? item.coverUrl,
    customCoverUrl: rewriteApiNasUrlToken(item.customCoverUrl, activeToken),
    mediaUrl: rewriteApiNasUrlToken(item.mediaUrl, activeToken),
    episodes: item.episodes?.map((ep) => ({
      ...ep,
      screenshotUrl: rewriteApiNasUrlToken(ep.screenshotUrl, activeToken) ?? ep.screenshotUrl,
    })),
  }));
}

function compactItemsForServerSnapshot(items: NasMediaItem[]): NasMediaItem[] {
  return items.map((item) => {
    const isStartedSeries =
      item.kind === 'series' &&
      (item.episodesWatchedCount > 0 ||
        item.watchedMinutes > 0 ||
        Boolean(item.lastWatchedAt) ||
        Boolean(item.episodeWatches && Object.keys(item.episodeWatches).length > 0));
    return {
      ...item,
      coverCandidates: undefined,
      synopsis:
        item.synopsis && item.synopsis.length > 240
          ? `${item.synopsis.slice(0, 237)}...`
          : item.synopsis,
      episodes: isStartedSeries ? item.episodes : undefined,
    };
  });
}

function readServerViewSnapshot(
  username: string | null | undefined,
  activeToken: string
): ServerViewSnapshotPayload | null {
  const cleanUser = (username ?? '').trim().toLowerCase();
  if (!cleanUser) return null;
  try {
    const raw = window.localStorage.getItem(`${SERVER_VIEW_SNAPSHOT_PREFIX}${cleanUser}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ServerViewSnapshotPayload>;
    if (!Array.isArray(parsed?.items) || parsed.items.length === 0) return null;
    const validItems = parsed.items.filter(
      (item): item is NasMediaItem =>
        Boolean(item && typeof item === 'object' && typeof item.id === 'string' && typeof item.title === 'string')
    );
    if (validItems.length === 0) return null;
    return {
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : '',
      items: refreshSnapshotItemsForToken(validItems, activeToken),
      recommendations:
        parsed.recommendations && typeof parsed.recommendations === 'object'
          ? parsed.recommendations
          : null,
      savedCollections: Array.isArray(parsed.savedCollections) ? parsed.savedCollections : [],
      calendarReleases: Array.isArray(parsed.calendarReleases)
        ? parsed.calendarReleases
            .filter((rel): rel is CalendarRelease => Boolean(rel && typeof rel === 'object' && rel.id))
            .map((rel) => ({
              ...rel,
              coverUrl: rewriteApiNasUrlToken(rel.coverUrl, activeToken) ?? rel.coverUrl,
            }))
        : undefined,
      filmStarts: Array.isArray(parsed.filmStarts)
        ? parsed.filmStarts
            .filter((rel): rel is FilmStartRelease => Boolean(rel && typeof rel === 'object' && rel.id))
            .map((rel) => ({
              ...rel,
              coverUrl: rewriteApiNasUrlToken(rel.coverUrl, activeToken) ?? rel.coverUrl,
              posterUrl: rewriteApiNasUrlToken(rel.posterUrl, activeToken) ?? rel.posterUrl,
            }))
        : undefined,
    };
  } catch {
    return null;
  }
}

function writeServerViewSnapshot(
  username: string | null | undefined,
  payload: {
    items: NasMediaItem[];
    recommendations: DuckRecommendationData | null;
    savedCollections: NasSavedCollection[];
    calendarReleases?: CalendarRelease[];
    filmStarts?: FilmStartRelease[];
  }
): void {
  const cleanUser = (username ?? '').trim().toLowerCase();
  if (!cleanUser || payload.items.length === 0) return;
  const key = `${SERVER_VIEW_SNAPSHOT_PREFIX}${cleanUser}`;
  try {
    const compact = compactItemsForServerSnapshot(payload.items);
    const compactCal = payload.calendarReleases
      ?.slice(0, 60)
      .map((rel) => ({
        ...rel,
        synopsis:
          rel.synopsis && rel.synopsis.length > 180
            ? `${rel.synopsis.slice(0, 177)}...`
            : rel.synopsis,
      }));
    const compactFilms = payload.filmStarts
      ?.slice(0, 60)
      .map((rel) => ({
        ...rel,
        synopsis:
          rel.synopsis && rel.synopsis.length > 180
            ? `${rel.synopsis.slice(0, 177)}...`
            : rel.synopsis,
      }));
    const fullBody: ServerViewSnapshotPayload = {
      savedAt: new Date().toISOString(),
      items: compact,
      recommendations: payload.recommendations,
      savedCollections: payload.savedCollections,
      ...(compactCal && compactCal.length > 0 ? { calendarReleases: compactCal } : {}),
      ...(compactFilms && compactFilms.length > 0 ? { filmStarts: compactFilms } : {}),
    };
    const serialized = JSON.stringify(fullBody);
    if (serialized.length <= 1_600_000) {
      window.localStorage.setItem(key, serialized);
      return;
    }
    const trimmedBody: ServerViewSnapshotPayload = {
      ...fullBody,
      items: compact.slice(0, 180),
    };
    window.localStorage.setItem(key, JSON.stringify(trimmedBody));
  } catch {
    // Speicherlimit überschritten -> stillschweigend ignorieren
  }
}

function readBridgeRecommendationsCache(
  username: string | null | undefined
): DuckRecommendationData | null {
  const cleanUser = (username ?? '').trim().toLowerCase();
  if (!cleanUser) return null;
  try {
    const raw = window.localStorage.getItem(`${BRIDGE_RECS_CACHE_PREFIX}${cleanUser}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DuckRecommendationData> | null;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.items)) return null;
    return parsed as DuckRecommendationData;
  } catch {
    return null;
  }
}

function writeBridgeRecommendationsCache(
  username: string | null | undefined,
  recs: DuckRecommendationData | null
): void {
  const cleanUser = (username ?? '').trim().toLowerCase();
  if (!cleanUser || !recs) return;
  try {
    window.localStorage.setItem(`${BRIDGE_RECS_CACHE_PREFIX}${cleanUser}`, JSON.stringify(recs));
  } catch {
    // Speicherfehler ignorieren
  }
}

interface EntenDpadHeaderIndicatorProps {
  isTv: boolean;
  isAndroidTv: boolean;
  isGoogleTv: boolean;
  isTouch: boolean;
  playerOpen: boolean;
}

type DpadIndicatorDir = 'up' | 'down' | 'left' | 'right' | 'enter';

const DPAD_CHIP_BASE = 'w-5 h-5 rounded border flex items-center justify-center ';
const DPAD_OK_CHIP_BASE =
  'px-1.5 h-5 rounded border text-[10px] font-bold tracking-wide flex items-center justify-center ';
const DPAD_CHIP_IDLE = 'bg-slate-900/80 text-slate-500 border-slate-800';
const DPAD_CHIP_TRAIL = 'bg-amber-400/20 text-amber-300 border-amber-400/45';
const DPAD_CHIP_BURST = 'bg-amber-400 text-slate-950 border-amber-300';

const DPAD_DIR_LABELS: Record<DpadIndicatorDir, string> = {
  up: 'Hoch',
  down: 'Runter',
  left: 'Links',
  right: 'Rechts',
  enter: 'Auswahl',
};

const EntenDpadHeaderIndicator = React.memo<EntenDpadHeaderIndicatorProps>(
  ({ isTv, isAndroidTv, isGoogleTv, isTouch, playerOpen }) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const leftChipRef = useRef<HTMLSpanElement | null>(null);
    const upChipRef = useRef<HTMLSpanElement | null>(null);
    const okChipRef = useRef<HTMLSpanElement | null>(null);
    const downChipRef = useRef<HTMLSpanElement | null>(null);
    const rightChipRef = useRef<HTMLSpanElement | null>(null);
    const labelRef = useRef<HTMLSpanElement | null>(null);

    const applyIndicatorDom = useCallback(
      (dir: DpadIndicatorDir | null, moved: boolean, burst: boolean) => {
        const container = containerRef.current;
        if (container) {
          container.classList.toggle('border-amber-400/70', burst);
          container.classList.toggle('border-slate-800/90', !burst);
        }

        const applyChip = (el: HTMLSpanElement | null, target: DpadIndicatorDir) => {
          if (!el) return;
          const base = target === 'enter' ? DPAD_OK_CHIP_BASE : DPAD_CHIP_BASE;
          const stateClass =
            dir === target ? (burst ? DPAD_CHIP_BURST : DPAD_CHIP_TRAIL) : DPAD_CHIP_IDLE;
          const nextClass = base + stateClass;
          if (el.className !== nextClass) {
            el.className = nextClass;
          }
        };

        applyChip(leftChipRef.current, 'left');
        applyChip(upChipRef.current, 'up');
        applyChip(okChipRef.current, 'enter');
        applyChip(downChipRef.current, 'down');
        applyChip(rightChipRef.current, 'right');

        const labelEl = labelRef.current;
        if (labelEl) {
          const nextColor = burst ? 'text-amber-300' : 'text-slate-400';
          const nextLabelClass = `hidden xl:inline text-[11px] font-semibold min-w-[4.75rem] ${nextColor}`;
          if (labelEl.className !== nextLabelClass) {
            labelEl.className = nextLabelClass;
          }
          const nextText = dir
            ? `Fokus: ${DPAD_DIR_LABELS[dir]}${!moved ? ' (Rand)' : ''}`
            : 'Bereit';
          if (labelEl.textContent !== nextText) {
            labelEl.textContent = nextText;
          }
        }
      },
      []
    );

    useEffect(() => {
      if (playerOpen) {
        applyIndicatorDom(null, true, false);
        return;
      }

      let fadeTimerId: number | null = null;
      let rafId: number | null = null;
      let lastDir: DpadIndicatorDir | null = null;
      let lastMoved = true;
      let pendingDetail: { direction: DpadIndicatorDir; moved: boolean } | null = null;

      const handleDpadActivity = (ev: Event) => {
        const detail = (
          ev as CustomEvent<{
            direction?: DpadIndicatorDir;
            moved?: boolean;
          }>
        ).detail;
        if (!detail?.direction) return;
        pendingDetail = {
          direction: detail.direction,
          moved: detail.moved !== false,
        };
        if (rafId === null) {
          rafId = window.requestAnimationFrame(() => {
            rafId = null;
            const next = pendingDetail;
            if (!next) return;
            lastDir = next.direction;
            lastMoved = next.moved;
            applyIndicatorDom(next.direction, next.moved, true);
            if (fadeTimerId !== null) {
              window.clearTimeout(fadeTimerId);
            }
            fadeTimerId = window.setTimeout(() => {
              applyIndicatorDom(lastDir, lastMoved, false);
              fadeTimerId = null;
            }, 900);
          });
        }
      };

      window.addEventListener('entencenter-dpad-activity', handleDpadActivity);
      return () => {
        window.removeEventListener('entencenter-dpad-activity', handleDpadActivity);
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
        }
        if (fadeTimerId !== null) {
          window.clearTimeout(fadeTimerId);
        }
      };
    }, [playerOpen, applyIndicatorDom]);

    const tvLabel = isGoogleTv ? 'Google TV' : isAndroidTv || isTv ? 'Android TV' : 'D-Pad';

    return (
      <div
        ref={containerRef}
        aria-label={`EntenTheke D-Pad Navigation (${tvLabel})`}
        className={`${
          isTv ? 'flex' : isTouch ? 'hidden md:flex' : 'hidden md:flex'
        } items-center gap-2.5 px-2.5 py-1.5 rounded-lg bg-[#121722] border whitespace-nowrap shrink-0 border-slate-800/90`}
      >
        <span className="flex items-center gap-1.5 text-[11px] font-medium text-slate-300 pr-2 border-r border-slate-800">
          <Tv className={`w-3.5 h-3.5 shrink-0 ${isTv ? 'text-amber-400' : 'text-slate-400'}`} />
          <span>{tvLabel}</span>
        </span>
        <div className="flex items-center gap-1" aria-hidden="true">
          <span ref={leftChipRef} className={DPAD_CHIP_BASE + DPAD_CHIP_IDLE}>
            <ArrowLeft className="w-3 h-3" />
          </span>
          <span ref={upChipRef} className={DPAD_CHIP_BASE + DPAD_CHIP_IDLE}>
            <ArrowUp className="w-3 h-3" />
          </span>
          <span ref={okChipRef} className={DPAD_OK_CHIP_BASE + DPAD_CHIP_IDLE}>
            OK
          </span>
          <span ref={downChipRef} className={DPAD_CHIP_BASE + DPAD_CHIP_IDLE}>
            <ArrowDown className="w-3 h-3" />
          </span>
          <span ref={rightChipRef} className={DPAD_CHIP_BASE + DPAD_CHIP_IDLE}>
            <ArrowRight className="w-3 h-3" />
          </span>
        </div>
        <span
          ref={labelRef}
          className="hidden xl:inline text-[11px] font-semibold min-w-[4.75rem] text-slate-400"
        >
          Bereit
        </span>
      </div>
    );
  }
);
EntenDpadHeaderIndicator.displayName = 'EntenDpadHeaderIndicator';

export default function App() {
  // Dauerhafte Anmeldung: Sitzung oder lokaler Fallback-On-Device-Puffer bleibt erhalten,
  // außer der Nutzer hat sich explizit abgemeldet
  const [initialSession] = useState<StoredSession | null>(() => {
    if (hasExplicitLogoutFlag()) {
      return null;
    }
    const stored = readStoredSession();
    if (stored) return stored;
    const localBuf = readLocalOnboardingBuffer();
    if (localBuf) {
      return { token: localBuf.localToken, user: toNasUserFromBuffer(localBuf) };
    }
    return null;
  });
  const [token, setToken] = useState<string | null>(initialSession?.token ?? null);
  const [user, setUser] = useState<NasUser | null>(initialSession?.user ?? null);
  const currentUsernameRef = useRef<string | null>(initialSession?.user?.username ?? null);
  currentUsernameRef.current = user?.username ?? null;
  const activeServerNasConnectionRef = useRef<NasConnectionConfig | null>(null);
  const justAuthenticatedLoginRef = useRef<boolean>(false);
  const [nasLoginRedirectError, setNasLoginRedirectError] = useState<string | null>(null);
  const displayInfo = useDeviceDisplay();

  useEffect(() => {
    setMetadataSearchAuthToken(token);
  }, [token]);

  const isFallbackMode = isLocalFallbackToken(token);
  const [fallbackBuffer, setFallbackBuffer] = useState<LocalOnboardingBuffer | null>(() =>
    readLocalOnboardingBuffer()
  );
  const [fallbackServerInput, setFallbackServerInput] = useState<string>(
    () => readLocalOnboardingBuffer()?.serverUrl ?? ''
  );
  const [fallbackAutoCheck, setFallbackAutoCheck] = useState<boolean>(
    () => readLocalOnboardingBuffer()?.autoBackgroundCheck ?? true
  );
  const [fallbackSyncBusy, setFallbackSyncBusy] = useState(false);
  const [fallbackSyncError, setFallbackSyncError] = useState<string | null>(null);
  const [fallbackSyncNotice, setFallbackSyncNotice] = useState<string | null>(null);
  const [fallbackDiagnosis, setFallbackDiagnosis] = useState<NativeServerDiagnosis | null>(null);
  const [fallbackFritzUser, setFallbackFritzUser] = useState(
    () => readLocalOnboardingBuffer()?.nasConnection?.username ?? ''
  );
  const [fallbackFritzPass, setFallbackFritzPass] = useState(
    () =>
      readLocalOnboardingBuffer()?.nasConnection?.fritzPassword ??
      readLocalOnboardingBuffer()?.nasConnection?.secret ??
      ''
  );
  const [fallbackShowFritzPass, setFallbackShowFritzPass] = useState(false);
  const [fallbackFritzBusy, setFallbackFritzBusy] = useState(false);
  const [fallbackFritzResult, setFallbackFritzResult] = useState<string | null>(null);
  const [provisionedRevision, setProvisionedRevision] = useState(0);
  const [bridgeHealthStatus, setBridgeHealthStatus] = useState<
    'unknown' | 'online' | 'sleeping' | 'waking'
  >('unknown');
  const [bridgeTransportLabel, setBridgeTransportLabel] = useState<string | null>(null);
  const [nasMacInput, setNasMacInput] = useState<string>(() => readSavedNasMacAddress());
  const [nasWakeBusy, setNasWakeBusy] = useState(false);
  const [nasWakeFeedback, setNasWakeFeedback] = useState<string | null>(null);
  const [showWakeMacInput, setShowWakeMacInput] = useState(false);
  const autoWakeLastAttemptRef = useRef<number>(0);

  const fallbackHostCandidate =
    fallbackBuffer?.nasConnection?.host ||
    fallbackServerInput.trim() ||
    fallbackBuffer?.serverUrl ||
    fallbackDiagnosis?.resolvedIp ||
    fallbackDiagnosis?.host ||
    '';
  const matchedProvisionedEntry = useMemo(
    () =>
      readLocalProvisionedBackendForHost(fallbackHostCandidate) ??
      readAllLocalProvisionedBackends()[0] ??
      null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fallbackHostCandidate, provisionedRevision, fallbackBuffer]
  );
  const effectiveBridgeHost =
    cleanHostOnly(fallbackBuffer?.nasConnection?.host) ||
    cleanHostOnly(fallbackServerInput) ||
    cleanHostOnly(fallbackBuffer?.serverUrl) ||
    cleanHostOnly(matchedProvisionedEntry?.host) ||
    cleanHostOnly(fallbackDiagnosis?.resolvedIp || fallbackDiagnosis?.host);

  const isBridgeActive = Boolean(
    fallbackBuffer?.nasConnection?.storageBridgeMode ||
      fallbackBuffer?.nasConnection?.backendProvisioned ||
      fallbackBuffer?.nasConnection?.host ||
      matchedProvisionedEntry ||
      bridgeHealthStatus === 'online'
  );
  const [hydratedBackendPath, setHydratedBackendPath] = useState<string | null>(null);
  const [fallbackCardExpanded, setFallbackCardExpanded] = useState(false);
  const [manualSetupReopen, setManualSetupReopen] = useState(false);
  const [setupFinishBusy, setSetupFinishBusy] = useState(false);
  const [setupChecklistMissing, setSetupChecklistMissing] = useState<NasSetupMissingItem[]>([]);
  const [setupPromptDisplayName, setSetupPromptDisplayName] = useState<string>(
    () => readLocalOnboardingBuffer()?.user?.displayName ?? ''
  );
  const isSetupCompleted = Boolean(fallbackBuffer?.setupCompleted);
  const showSetupBanner = isFallbackMode && (!isSetupCompleted || manualSetupReopen);

  const activeBridgeTarget = useMemo(() => {
    const conn = fallbackBuffer?.nasConnection;
    const host = effectiveBridgeHost || cleanHostOnly(conn?.host);
    const password = fallbackFritzPass || conn?.fritzPassword || conn?.secret || '';
    if (!host || !password) return null;
    const protocol = conn?.protocol ?? matchedProvisionedEntry?.protocol ?? 'fritz_upnp';
    const useTls = protocol === 'smb' ? false : Boolean(conn?.useTls);
    const port = String(
      sanitizeNasPortForProtocol(
        protocol,
        conn?.port || (protocol === 'smb' ? '445' : useTls ? '443' : '80'),
        useTls
      )
    );
    return {
      protocol,
      host,
      port,
      shareOrPath: protocol === 'fritz_upnp' ? 'FRITZ.NAS' : conn?.shareOrPath || '/',
      username: (fallbackFritzUser.trim() || conn?.username || '').trim(),
      password,
      secret: password,
      fritzPassword: password,
      domainOrWorkgroup: conn?.domainOrWorkgroup,
      useTls,
    };
  }, [
    effectiveBridgeHost,
    fallbackBuffer?.nasConnection,
    fallbackFritzPass,
    fallbackFritzUser,
    matchedProvisionedEntry?.protocol,
  ]);

  const effectiveSyncedBackendPath =
    hydratedBackendPath ||
    fallbackBuffer?.syncedBackendPath ||
    fallbackBuffer?.nasConnection?.backendPath ||
    matchedProvisionedEntry?.backendPath ||
    null;

  const isNasStorageSynced = Boolean(
    isFallbackMode &&
      (isConfirmedStorageBridge(fallbackBuffer) ||
        hydratedBackendPath ||
        fallbackBuffer?.syncedBackendPath) &&
      !fallbackSyncError
  );

  const [provisionDialogOpen, setProvisionDialogOpen] = useState(false);
  const [provisionDialogTarget, setProvisionDialogTarget] =
    useState<NasBackendProvisionTarget | null>(null);
  const autoOpenedAppProvisionRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const syncFromStorage = () => {
      const latest = readLocalOnboardingBuffer();
      setFallbackBuffer(latest);
      setProvisionedRevision((r) => r + 1);
      if (latest?.setupCompleted) {
        setManualSetupReopen(false);
        setFallbackCardExpanded(false);
        setSetupChecklistMissing([]);
      }
      if (latest?.nasConnection?.host) {
        setFallbackServerInput((prev) => prev || latest.serverUrl || latest.nasConnection?.host || '');
        setFallbackFritzUser((prev) => prev || latest.nasConnection?.username || '');
        setFallbackFritzPass(
          (prev) =>
            prev || latest.nasConnection?.fritzPassword || latest.nasConnection?.secret || ''
        );
      }
    };
    window.addEventListener(LOCAL_BUFFER_UPDATED_EVENT, syncFromStorage);
    window.addEventListener('storage', syncFromStorage);
    return () => {
      window.removeEventListener(LOCAL_BUFFER_UPDATED_EVENT, syncFromStorage);
      window.removeEventListener('storage', syncFromStorage);
    };
  }, []);

  useEffect(() => {
    if (!fallbackSyncNotice || !isSetupCompleted) return;
    const timer = window.setTimeout(() => {
      setFallbackSyncNotice(null);
    }, 8000);
    return () => {
      window.clearTimeout(timer);
    };
  }, [fallbackSyncNotice, isSetupCompleted]);

  useEffect(() => {
    if (!effectiveBridgeHost) return;
    const savedMac = readSavedNasMacAddress(effectiveBridgeHost);
    if (savedMac) {
      setNasMacInput((prev) => prev || savedMac);
    }
  }, [effectiveBridgeHost]);

  useEffect(() => {
    if (!token || !isLocalFallbackToken(token) || fallbackFritzPass) return;
    let active = true;
    void hydrateSavedNasProfile().then((saved) => {
      if (!active || !saved) return;
      const hydratedPass =
        saved.nasConnection?.fritzPassword || saved.nasConnection?.secret || '';
      if (hydratedPass) {
        setFallbackFritzPass((prev) => prev || hydratedPass);
      }
      const hydratedUser = saved.nasConnection?.username || saved.fritzUsername || '';
      if (hydratedUser) {
        setFallbackFritzUser((prev) => prev || hydratedUser);
      }
    });
    return () => {
      active = false;
    };
  }, [token, fallbackFritzPass]);

  useEffect(() => {
    if (token) return;
    if (hasExplicitLogoutFlag()) return;
    let active = true;
    void hydrateLocalOnboardingBufferFromIndexedDb().then((recovered) => {
      if (!active || !recovered) return;
      const fallbackUser = toNasUserFromBuffer(recovered);
      setFallbackBuffer(recovered);
      setFallbackServerInput(recovered.serverUrl ?? '');
      setFallbackAutoCheck(recovered.autoBackgroundCheck ?? true);
      persistStoredSession(recovered.localToken, fallbackUser);
      setToken(recovered.localToken);
      setUser(fallbackUser);
    });
    return () => {
      active = false;
    };
  }, [token]);

  const [section, setSection] = useState<SectionId>('library');
  const [adminActiveTab, setAdminActiveTab] = useState<AdminSectionTab>('all');
  const [calendarMenuOpen, setCalendarMenuOpen] = useState(false);
  const [adminMenuOpen, setAdminMenuOpen] = useState(false);
  const [aboutMenuOpen, setAboutMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [sidebarExpanded, setSidebarExpanded] = useState<boolean>(() => !displayInfo.isTv);
  const prevSidebarIsTvRef = useRef<boolean>(displayInfo.isTv);

  useEffect(() => {
    if (prevSidebarIsTvRef.current !== displayInfo.isTv) {
      prevSidebarIsTvRef.current = displayInfo.isTv;
      setSidebarExpanded(!displayInfo.isTv);
    }
  }, [displayInfo.isTv]);

  const isDesktopSidebarCollapsed = !sidebarExpanded;

  useEffect(() => {
    if (section === 'calendar' || section === 'filmstarts') {
      setCalendarMenuOpen(true);
    }
    if (section === 'admin') {
      setAdminMenuOpen(true);
    }
    if (section === 'about-update') {
      setAboutMenuOpen(true);
    }
  }, [section]);

  const initialServerSnapshot = useMemo(() => {
    if (!initialSession || isLocalFallbackToken(initialSession.token)) return null;
    return readServerViewSnapshot(initialSession.user.username, initialSession.token);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [libraryItems, setLibraryItems] = useState<NasMediaItem[]>(
    () => initialServerSnapshot?.items ?? []
  );
  const libraryItemsRef = useRef<NasMediaItem[]>(libraryItems);
  libraryItemsRef.current = libraryItems;
  const inFlightWatchSyncPromisesRef = useRef<Set<Promise<void>>>(new Set());
  const [calendarReleases, setCalendarReleases] = useState<CalendarRelease[]>(
    () => initialServerSnapshot?.calendarReleases ?? []
  );
  const calendarReleasesRef = useRef<CalendarRelease[]>(calendarReleases);
  calendarReleasesRef.current = calendarReleases;
  const [calendarSources, setCalendarSources] = useState<FilmGroundSource[]>([]);
  const [calendarLastFetchedAt, setCalendarLastFetchedAt] = useState<string | null>(null);
  const [calendarFetchMethod, setCalendarFetchMethod] =
    useState<NonNullable<SeriesCalendarResponse['fetchMethod']>>('cache');
  const [calendarWarning, setCalendarWarning] = useState<string | null>(null);
  const [calendarRefreshing, setCalendarRefreshing] = useState(false);
  const [filmStarts, setFilmStarts] = useState<FilmStartRelease[]>(
    () => initialServerSnapshot?.filmStarts ?? []
  );
  const filmStartsRef = useRef<FilmStartRelease[]>(filmStarts);
  filmStartsRef.current = filmStarts;
  const [filmStartSources, setFilmStartSources] = useState<FilmGroundSource[]>([]);
  const [filmStartsLastFetchedAt, setFilmStartsLastFetchedAt] = useState<string | null>(null);
  const [filmStartsFetchMethod, setFilmStartsFetchMethod] =
    useState<FilmStartsResponse['fetchMethod']>('cache');
  const [filmStartsWarning, setFilmStartsWarning] = useState<string | null>(null);
  const [filmStartsLoading, setFilmStartsLoading] = useState(false);
  const [filmStartsRefreshing, setFilmStartsRefreshing] = useState(false);
  const [notifications, setNotifications] = useState<NasNotification[]>([]);
  const [statistics, setStatistics] = useState<WatchStatistics | null>(null);
  const [recommendations, setRecommendations] = useState<DuckRecommendationData | null>(
    () =>
      initialServerSnapshot?.recommendations ??
      (initialSession && isLocalFallbackToken(initialSession.token)
        ? readBridgeRecommendationsCache(initialSession.user.username)
        : null)
  );
  const [recommendationsLoading, setRecommendationsLoading] = useState(false);
  const recommendationsRef = useRef<DuckRecommendationData | null>(recommendations);
  recommendationsRef.current = recommendations;
  const [nasStorage, setNasStorage] = useState<NasStorageStats | null>(null);
  const [storageLoading, setStorageLoading] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [isDeviceOffline, setIsDeviceOffline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine === false : false
  );
  const [libraryError, setLibraryError] = useState<ClassifiedNetworkError | null>(null);
  const [libraryRetrying, setLibraryRetrying] = useState(false);
  const [libraryAutoRetryStatus, setLibraryAutoRetryStatus] = useState<string | null>(null);
  const [calendarLoading, setCalendarLoading] = useState(false);
  const [calendarError, setCalendarError] = useState<ClassifiedNetworkError | null>(null);
  const [calendarAutoRetryStatus, setCalendarAutoRetryStatus] = useState<string | null>(null);
  const [filmStartsError, setFilmStartsError] = useState<ClassifiedNetworkError | null>(null);
  const [filmStartsAutoRetryStatus, setFilmStartsAutoRetryStatus] = useState<string | null>(null);
  const [statisticsError, setStatisticsError] = useState<ClassifiedNetworkError | null>(null);
  const [downloadsLoading, setDownloadsLoading] = useState(false);
  const [downloadsError, setDownloadsError] = useState<ClassifiedNetworkError | null>(null);

  const [syncMode, setSyncMode] = useState<SyncMode>('manual');
  const [lastScanTs, setLastScanTs] = useState<string | null>(null);
  const [scanningNas, setScanningNas] = useState(false);
  const [enrichingMetadata, setEnrichingMetadata] = useState(false);
  const [batchEnrichingMetadata, setBatchEnrichingMetadata] = useState(false);
  const autoSecondaryEnrichSessionRef = useRef<boolean>(false);
  const autoScannedSessionRef = useRef(false);
  const bridgeEnrichInFlightRef = useRef(false);
  const lastSyncedSessionTokenRef = useRef<string | null>(null);
  const lastKnownCatalogUpdatedAtRef = useRef<string | null>(null);
  const lastKnownHistoryUpdatedAtRef = useRef<string | null>(null);
  const lastKnownPreferencesUpdatedAtRef = useRef<string | null>(null);
  const lastKnownFavoritesUpdatedAtRef = useRef<string | null>(null);
  const hasLoadedInitialServerDataRef = useRef(false);
  const lastLocalPreferencesWriteMsRef = useRef<number>(0);
  const lastLocalFavoritesWriteMsRef = useRef<number>(0);
  const serverPrefsRefreshInFlightRef = useRef(false);
  const serverFavoritesRefreshInFlightRef = useRef(false);
  const silentServerRefreshInFlightRef = useRef(false);
  const silentServerRefreshQueuedRef = useRef(false);
  const silentServerRefreshQueuedWatchOnlyRef = useRef(true);
  const silentServerRefreshDeferredTimerRef = useRef<number | null>(null);
  const bridgeRemoteSyncInFlightRef = useRef(false);
  const bridgeInitialHydrationInFlightRef = useRef(false);
  const lastBridgeRemoteSyncAtRef = useRef(0);
  const lastBridgeRecsInputSigRef = useRef('');
  const lastHiddenAtMsRef = useRef<number | null>(null);
  const lastWindowBlurAtMsRef = useRef<number | null>(null);
  const lastResumeSyncAtMsRef = useRef<number>(0);
  const lastDpadActivityMsRef = useRef(0);
  const lastBridgeCatalogRawRef = useRef<string | null>(null);
  const lastBridgeWalRawRef = useRef<string | null>(null);
  const lastBridgePrefsRawRef = useRef<string | null>(null);
  const lastBridgeFavoritesRawRef = useRef<string | null>(null);
  const lastBridgeUserDbRawRef = useRef<string | null>(null);
  const userDbRevisionRef = useRef<number>(0);
  const lastServerUserDbRevisionRef = useRef<number>(0);
  const serverUserDbSyncInFlightRef = useRef<boolean>(false);
  const bridgeSyncWsRef = useRef<WebSocket | null>(null);
  const bridgeSyncRoomKeyRef = useRef<string | null>(null);
  const lastBridgeRelayEventTsRef = useRef<string>(new Date(Date.now() - 120000).toISOString());
  const lastNavSyncTriggerMsRef = useRef<number>(0);
  const lastServerLibrarySigRef = useRef<string>('');
  const lastServerStatsSigRef = useRef<string>('');
  const lastServerRecsSigRef = useRef<string>('');
  const wsHadDisconnectRef = useRef<boolean>(false);

  const [activePlayerItem, setActivePlayerItem] = useState<NasMediaItem | null>(null);
  const [playerLaunchNonce, setPlayerLaunchNonce] = useState<number>(0);
  const [isPlayerMinimized, setIsPlayerMinimized] = useState<boolean>(false);
  const [miniPlayerState, setMiniPlayerState] = useState<MiniPlayerLiveState | null>(null);
  const miniPlayerControlRef = useRef<MiniPlayerControlHandle | null>(null);
  const [playerResumeSpec, setPlayerResumeSpec] = useState<{ sec: number; paused: boolean } | null>(
    null
  );
  const [openHandoverSheetSignal, setOpenHandoverSheetSignal] = useState<number>(0);

  const myDeviceId = useMemo(() => {
    if (typeof window === 'undefined') return 'device-web';
    const storageKey = 'entencenter_device_id';
    try {
      const existing = window.localStorage.getItem(storageKey);
      if (existing && existing.trim()) return existing.trim();
      const generated =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `dev-${crypto.randomUUID()}`
          : `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      window.localStorage.setItem(storageKey, generated);
      return generated;
    } catch {
      return `dev-${Math.random().toString(36).slice(2, 10)}`;
    }
  }, []);

  const myDeviceKind: PlaybackDeviceKind = useMemo(() => {
    if (displayInfo.isTv) return 'tv';
    if (displayInfo.deviceForm === 'tablet') return 'tablet';
    if (displayInfo.deviceForm === 'phone') return 'mobile';
    return 'desktop';
  }, [displayInfo.deviceForm, displayInfo.isTv]);

  const myDeviceName = useMemo(() => {
    if (displayInfo.isGoogleTv) return 'Google TV';
    if (displayInfo.isAndroidTv || displayInfo.isTv) return 'Android TV';
    if (displayInfo.deviceForm === 'tablet') {
      return isNativeAndroidShell() ? 'Android Tablet' : 'Tablet-Browser';
    }
    if (displayInfo.deviceForm === 'phone') {
      return isNativeAndroidShell() ? 'Android Handy' : 'Smartphone-Browser';
    }
    return 'Desktop-Browser';
  }, [displayInfo.deviceForm, displayInfo.isAndroidTv, displayInfo.isGoogleTv, displayInfo.isTv]);

  const [householdDevices, setHouseholdDevices] = useState<HouseholdDevicePresence[]>([]);
  const [incomingHandover, setIncomingHandover] = useState<PlaybackHandoverPayload | null>(null);
  const dismissedHandoverIdsRef = useRef<Set<string>>(new Set());
  const [handoverBannerNotice, setHandoverBannerNotice] = useState<string | null>(null);
  const deviceRegistrationPayloadRef = useRef<{
    deviceId: string;
    deviceName: string;
    deviceKind: PlaybackDeviceKind;
    isTv: boolean;
    activeMediaId: string | null;
    activeMediaTitle: string | null;
    activeMediaKind: MediaKind | null;
    positionSec: number;
    status: 'playing' | 'paused' | 'idle';
  }>({
    deviceId: 'device-web',
    deviceName: 'Desktop-Browser',
    deviceKind: 'desktop',
    isTv: false,
    activeMediaId: null,
    activeMediaTitle: null,
    activeMediaKind: null,
    positionSec: 0,
    status: 'idle',
  });
  deviceRegistrationPayloadRef.current = {
    deviceId: myDeviceId,
    deviceName: myDeviceName,
    deviceKind: myDeviceKind,
    isTv: displayInfo.isTv,
    activeMediaId: activePlayerItem?.id ?? null,
    activeMediaTitle: activePlayerItem?.title ?? null,
    activeMediaKind: activePlayerItem?.kind ?? null,
    positionSec: Math.max(0, Math.round(miniPlayerState?.currentSec ?? 0)),
    status: activePlayerItem ? (miniPlayerState?.isPlaying ? 'playing' : 'paused') : 'idle',
  };
  const applyPlaybackHandoverRef = useRef<(handover: PlaybackHandoverPayload) => void>(() => {});
  const [googleTvState, setGoogleTvState] = useState<GoogleTvStateResponse | null>(null);
  const [googleTvNativeStatus, setGoogleTvNativeStatus] = useState<GoogleTvNativeChannelStatus>(() =>
    getNativeTvHomeChannelsStatus()
  );
  const [pendingTvChannelApproval, setPendingTvChannelApproval] = useState<{
    channelKey: HomeRowKey;
    label: string;
    remainingKeys: HomeRowKey[];
    statusNotice?: string | null;
    unsupportedSystemDialog?: boolean;
    declinedOrMissing?: boolean;
    waitingForSystemDialog?: boolean;
  } | null>(null);
  const autoPromptedTvApprovalKeysRef = useRef<Set<string>>(new Set());
  const refreshGoogleTvStateRef = useRef<() => Promise<GoogleTvStateResponse | null>>(async () => null);
  const [design5BlockedTiles, setDesign5BlockedTiles] = useState<Design5TileId[]>([]);
  const [design5AdminDefaultLayout, setDesign5AdminDefaultLayout] = useState<Design5Config | null>(null);
  const refreshDesign5StateRef = useRef<() => Promise<void>>(async () => {});
  const [playbackHistory, setPlaybackHistory] = useState<NasMediaItem[]>([]);
  const playbackHistoryRef = useRef<NasMediaItem[]>(playbackHistory);
  playbackHistoryRef.current = playbackHistory;
  const [shuffleEnabled, setShuffleEnabled] = useState<boolean>(false);
  const [repeatMode, setRepeatMode] = useState<'off' | 'all' | 'one'>('off');
  const [musicPlaylists, setMusicPlaylists] = useState<NasMusicPlaylist[]>(() =>
    readLocalMusicPlaylists()
  );
  const [slideshowModalState, setSlideshowModalState] = useState<{
    open: boolean;
    images: NasMediaItem[];
    initialIndex: number;
    albumTitle?: string | null;
    musicItemId?: string | null;
  }>({ open: false, images: [], initialIndex: 0, albumTitle: null, musicItemId: undefined });
  const [tvQrModalState, setTvQrModalState] = useState<{
    open: boolean;
    fieldLabel: string;
    initialText?: string;
    onText: (txt: string) => void;
    onSubmit?: () => void;
  } | null>(null);
  const [offlineDownloadsList, setOfflineDownloadsList] = useState<OfflineDownloadEntry[]>([]);
  const [offlineProgressMap, setOfflineProgressMap] = useState<
    Record<string, OfflineDownloadProgress>
  >({});
  const [deviceStorageConsent, setDeviceStorageConsent] = useState<DeviceStorageConsentState>(() =>
    getDeviceStorageConsent()
  );
  const [storageStatusMessage, setStorageStatusMessage] = useState<string | null>(null);
  const [storagePermissionPrompt, setStoragePermissionPrompt] = useState<{
    open: boolean;
    itemLabel?: string;
    pendingAction: (() => Promise<void>) | null;
  }>({ open: false, pendingAction: null });
  const activeOfflineBlobUrlRef = useRef<string | null>(null);
  const [homeResetSignal, setHomeResetSignal] = useState(0);
  const [externalAudioItem, setExternalAudioItem] = useState<NasMediaItem | null>(null);
  const [copiedAudioPath, setCopiedAudioPath] = useState(false);
  const [playbackQueue, setPlaybackQueue] = useState<PlaybackQueueItem[]>([]);
  const playbackQueueRef = useRef<PlaybackQueueItem[]>(playbackQueue);
  playbackQueueRef.current = playbackQueue;
  const [endlessMixNotice, setEndlessMixNotice] = useState<string | null>(null);
  const endlessMixNoticeTimerRef = useRef<number | null>(null);
  const recentEndlessMixIdsRef = useRef<string[]>([]);
  const [savedCollections, setSavedCollections] = useState<NasSavedCollection[]>(() =>
    readScopedCollections(initialSession?.user?.username)
  );
  const savedCollectionsRef = useRef<NasSavedCollection[]>(savedCollections);
  savedCollectionsRef.current = savedCollections;
  const [preferences, setPreferences] = useState<UserPreferences>(() =>
    readStoredPreferences(initialSession?.user?.username)
  );
  const preferencesRef = useRef<UserPreferences>(preferences);
  preferencesRef.current = preferences;
  const preferencesSignatureRef = useRef<string>(buildPreferencesSignature(preferences));
  preferencesSignatureRef.current = buildPreferencesSignature(preferences);

  const refreshRecommendationsSilentlyRef = useRef<(() => Promise<void>) | null>(null);

  const applyRemoteSyncedPreferences = useCallback(
    (incomingRaw: Partial<UserPreferences> | UserPreferences | null | undefined, remoteUpdatedAt?: string | null) => {
      if (!incomingRaw) return false;
      const activeUser = currentUsernameRef.current ?? readActiveSyncUsername();
      const normalized = normalizeUserPreferences({
        ...incomingRaw,
        ...(remoteUpdatedAt && !incomingRaw.updatedAt ? { updatedAt: remoteUpdatedAt } : {}),
      });
      const effectiveUpdatedAt = normalized.updatedAt ?? remoteUpdatedAt ?? null;
      if (effectiveUpdatedAt) {
        lastKnownPreferencesUpdatedAtRef.current = effectiveUpdatedAt;
        persistStoredPreferencesUpdatedAt(effectiveUpdatedAt, activeUser);
      }
      const nextSig = buildPreferencesSignature(normalized);
      if (nextSig === preferencesSignatureRef.current) {
        return false;
      }
      const prevPrefs = preferencesRef.current;
      const assistantStyleChanged =
        normalizeDuckAssistantToneStyle(prevPrefs.duckAssistantToneStyle) !==
          normalizeDuckAssistantToneStyle(normalized.duckAssistantToneStyle) ||
        normalizeDuckAssistantOpeningWord(prevPrefs.duckAssistantOpeningWord) !==
          normalizeDuckAssistantOpeningWord(normalized.duckAssistantOpeningWord);
      preferencesSignatureRef.current = nextSig;
      persistStoredPreferences(normalized, activeUser);
      if (normalized.calendarDisplaySettings) {
        const curDisplay = readStoredCalendarDisplaySettings();
        if (
          curDisplay.newSeries !== normalized.calendarDisplaySettings.newSeries ||
          curDisplay.newSeasons !== normalized.calendarDisplaySettings.newSeasons ||
          curDisplay.newEpisodes !== normalized.calendarDisplaySettings.newEpisodes
        ) {
          saveStoredCalendarDisplaySettings(normalized.calendarDisplaySettings);
        }
      }
      setPreferences(normalized);
      if (assistantStyleChanged) {
        void refreshRecommendationsSilentlyRef.current?.();
      }
      return true;
    },
    []
  );

  // Benutzerwechsel: kanonischen Scope sofort umschalten & Legacy-Globalcaches isolieren
  useEffect(() => {
    const cleanUser = user?.username?.trim();
    if (!cleanUser) return;
    const prevActive = readActiveSyncUsername();
    const nextSafe = cleanUser.toLowerCase().replace(/[^\w.-]/g, '_') || 'admin';
    if (prevActive && prevActive !== nextSafe) {
      clearGlobalLegacyCachesForUserSwitch();
    }
    setActiveSyncUsername(cleanUser);
    lastBridgeUserDbRawRef.current = null;
    userDbRevisionRef.current = 0;
    lastServerUserDbRevisionRef.current = 0;
    const localDb = readLocalUserCanonicalDb(cleanUser);
    if (localDb) {
      hydrateLocalDeviceCachesFromUserDb(localDb);
      userDbRevisionRef.current = localDb.revision;
      savedCollectionsRef.current = localDb.collections;
      setSavedCollections(localDb.collections);
      if (localDb.preferencesUpdatedAt) {
        applyRemoteSyncedPreferences(localDb.preferences, localDb.preferencesUpdatedAt);
      }
    } else {
      const scopedPrefs = readStoredPreferences(cleanUser);
      applyRemoteSyncedPreferences(scopedPrefs, scopedPrefs.updatedAt ?? readStoredPreferencesUpdatedAt(cleanUser));
      const scopedCols = readScopedCollections(cleanUser);
      savedCollectionsRef.current = scopedCols;
      setSavedCollections(scopedCols);
    }
  }, [user?.username, token, applyRemoteSyncedPreferences]);

  // Native Android Google-TV Kanal-Bestätigungsergebnis direkt im Dialog auswerten
  useEffect(() => {
    const handleNativeTvApprovalEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<{
        channelKey?: string;
        approved?: boolean;
        unsupportedSystemDialog?: boolean;
        reason?: string;
      }>).detail;
      const nextNativeStatus = getNativeTvHomeChannelsStatus();
      setGoogleTvNativeStatus(nextNativeStatus);
      const activeKey = detail?.channelKey as HomeRowKey | undefined;
      setPendingTvChannelApproval((current) => {
        if (!current) return null;
        if (activeKey && activeKey !== current.channelKey) {
          return current;
        }
        if (detail?.approved) {
          if (current.remainingKeys.length > 0) {
            const nextKey = current.remainingKeys[0];
            autoPromptedTvApprovalKeysRef.current.add(nextKey);
            return {
              channelKey: nextKey,
              label: HOME_ROW_TEXT_META[nextKey]?.label ?? nextKey,
              remainingKeys: current.remainingKeys.slice(1),
            };
          }
          return null;
        }
        const reason = detail?.reason;
        const isUnsupported = Boolean(
          detail?.unsupportedSystemDialog ||
            reason === 'unsupported_system_dialog' ||
            reason === 'activity_not_found'
        );
        const noticeText =
          reason === 'missing_channel'
            ? `Der Kanal „${current.label}“ wurde auf diesem TV-Gerät noch nicht angelegt. Speichere deine Kanalauswahl kurz erneut und probiere es noch einmal.`
            : isUnsupported
              ? `Dieser Google-TV-Startbildschirm unterstützt den automatischen System-Dialog nicht. Öffne den TV-Startbildschirm über den Button unten und aktiviere „${current.label}“ dort unter „Kanäle anpassen“.`
              : `Die TV-Bestätigung für „${current.label}“ wurde noch nicht abgeschlossen. Du kannst den Dialog erneut öffnen oder die Rubrik direkt auf dem Google-TV-Startbildschirm aktivieren.`;
        return {
          ...current,
          waitingForSystemDialog: false,
          unsupportedSystemDialog: isUnsupported,
          declinedOrMissing: !isUnsupported,
          statusNotice: noticeText,
        };
      });
    };
    window.addEventListener('entencenter-tv-channel-approval', handleNativeTvApprovalEvent);
    return () => {
      window.removeEventListener('entencenter-tv-channel-approval', handleNativeTvApprovalEvent);
    };
  }, []);

  const batteryTelemetry = useDeviceBatteryTelemetry();
  const batterySaverStatus = useMemo(
    () =>
      evaluateBatterySaverStatus(
        preferences.batterySaver ?? DEFAULT_BATTERY_SAVER_CONFIG,
        batteryTelemetry
      ),
    [preferences.batterySaver, batteryTelemetry]
  );
  const batterySaverReducePollingRef = useRef<boolean>(batterySaverStatus.reduceUiPolling);
  batterySaverReducePollingRef.current = batterySaverStatus.reduceUiPolling;
  const batterySaverPauseSyncRef = useRef<boolean>(batterySaverStatus.pauseBackgroundSync);
  batterySaverPauseSyncRef.current = batterySaverStatus.pauseBackgroundSync;
  const userRoleRef = useRef<NasUser['role'] | null>(user?.role ?? null);
  userRoleRef.current = user?.role ?? null;

  useEffect(() => {
    publishBatterySaverRuntime(batterySaverStatus);
  }, [batterySaverStatus]);

  const [autoThemeNowMs, setAutoThemeNowMs] = useState<number>(() => Date.now());
  const [assistantAvatarUrl, setAssistantAvatarUrl] = useState<string>(
    DEFAULT_ASSISTANT_AVATAR_URL
  );

  const offlineDownloadsMap = useMemo(() => {
    const map: Record<string, OfflineDownloadEntry> = {};
    for (const entry of offlineDownloadsList) {
      map[entry.downloadKey] = entry;
    }
    return map;
  }, [offlineDownloadsList]);

  const refreshOfflineDownloads = useCallback(async () => {
    try {
      const entries = await listOfflineDownloads();
      setOfflineDownloadsList(entries);
    } catch {
      // IndexedDB im aktuellen Browser-Kontext ggf. nicht verfügbar
    }
  }, []);

  useEffect(() => {
    void refreshOfflineDownloads();
    setDeviceStorageConsent(getDeviceStorageConsent());
    const handleNativeStorageConsent = () => {
      setDeviceStorageConsent(getDeviceStorageConsent());
    };
    window.addEventListener('entencenter-storage-consent', handleNativeStorageConsent);
    return () => {
      window.removeEventListener('entencenter-storage-consent', handleNativeStorageConsent);
      if (activeOfflineBlobUrlRef.current) {
        URL.revokeObjectURL(activeOfflineBlobUrlRef.current);
        activeOfflineBlobUrlRef.current = null;
      }
    };
  }, [refreshOfflineDownloads]);

  const autoThemeConfigRef = useRef(preferences.autoTheme);
  autoThemeConfigRef.current = preferences.autoTheme;
  const preferencesThemeRef = useRef(preferences.theme);
  preferencesThemeRef.current = preferences.theme;
  const lastAutoThemeSignatureRef = useRef<string>('');

  useEffect(() => {
    const mode = preferences.autoTheme?.mode ?? 'off';
    if (mode === 'off') {
      lastAutoThemeSignatureRef.current = '';
      return;
    }
    const checkMs = batterySaverStatus.reduceUiPolling ? 120000 : 30000;
    let timerId: number | null = null;

    const evaluateAndCommitIfChanged = () => {
      const nowMs = Date.now();
      const nextEval = evaluateAutoTheme(
        autoThemeConfigRef.current,
        new Date(nowMs),
        preferencesThemeRef.current
      );
      const nextSig = `${nextEval.isAutoActive ? '1' : '0'}|${nextEval.phase}|${nextEval.targetTheme}`;
      if (lastAutoThemeSignatureRef.current !== nextSig) {
        lastAutoThemeSignatureRef.current = nextSig;
        setAutoThemeNowMs(nowMs);
      }
    };

    const startAutoThemeTimer = () => {
      if (timerId !== null || document.visibilityState === 'hidden') return;
      evaluateAndCommitIfChanged();
      timerId = window.setInterval(() => {
        if (document.visibilityState !== 'hidden') {
          if (document.documentElement.dataset.fullscreenPlayer === 'true') {
            return;
          }
          if (document.documentElement.dataset.isTv === 'true' && isTvRemoteBusy(4000)) {
            return;
          }
          evaluateAndCommitIfChanged();
        }
      }, checkMs);
    };

    const stopAutoThemeTimer = () => {
      if (timerId !== null) {
        window.clearInterval(timerId);
        timerId = null;
      }
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'hidden') {
        stopAutoThemeTimer();
      } else {
        evaluateAndCommitIfChanged();
        startAutoThemeTimer();
      }
    };

    startAutoThemeTimer();
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    return () => {
      stopAutoThemeTimer();
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [preferences.autoTheme, preferences.theme, batterySaverStatus.reduceUiPolling]);

  const autoThemeEvaluation = useMemo(
    () =>
      evaluateAutoTheme(
        preferences.autoTheme,
        new Date(autoThemeNowMs),
        preferences.theme
      ),
    [preferences.autoTheme, preferences.theme, autoThemeNowMs]
  );

  const hasExplicitTvTheme = Boolean(displayInfo.isTv && preferences.tvTheme);
  const resolvedTargetTheme: ThemePresetId = hasExplicitTvTheme
    ? (preferences.tvTheme as ThemePresetId)
    : autoThemeEvaluation.targetTheme;

  const customActiveForDevice = useMemo(() => {
    const activeFor = preferences.customTheme?.activeFor ?? 'none';
    if (activeFor === 'none') return 'none' as const;
    if (hasExplicitTvTheme) {
      return isThemeInCustomGroup(resolvedTargetTheme, activeFor) ? activeFor : ('none' as const);
    }
    return autoThemeEvaluation.isAutoActive ? ('none' as const) : activeFor;
  }, [
    autoThemeEvaluation.isAutoActive,
    hasExplicitTvTheme,
    preferences.customTheme?.activeFor,
    resolvedTargetTheme,
  ]);

  const isDesign3 = useMemo(
    () => resolvedTargetTheme === 'obsidian-gold' || customActiveForDevice === 'design3',
    [resolvedTargetTheme, customActiveForDevice]
  );

  const isDesign4 = useMemo(
    () => resolvedTargetTheme === 'nachtviolett' && customActiveForDevice === 'none',
    [resolvedTargetTheme, customActiveForDevice]
  );

  const isDesign5 = useMemo(
    () => resolvedTargetTheme === 'design5' || customActiveForDevice === 'design5',
    [resolvedTargetTheme, customActiveForDevice]
  );

  const effectiveDesktopSidebarCollapsed =
    (isDesign4 && displayInfo.isTv) || isDesktopSidebarCollapsed;

  const resolvedCalendarScopes = useMemo(
    () => resolveCalendarNotificationSettings(preferences),
    [preferences]
  );

  const resolvedHomeSectionOrder = useMemo(
    () =>
      displayInfo.isTv && preferences.tvHomeSectionOrder?.length
        ? preferences.tvHomeSectionOrder
        : preferences.homeSectionOrder,
    [displayInfo.isTv, preferences.tvHomeSectionOrder, preferences.homeSectionOrder]
  );

  const resolvedHiddenHomeSections = useMemo(
    () =>
      displayInfo.isTv && Array.isArray(preferences.tvHiddenHomeSections)
        ? preferences.tvHiddenHomeSections
        : (preferences.hiddenHomeSections ?? EMPTY_STRING_ARRAY),
    [displayInfo.isTv, preferences.tvHiddenHomeSections, preferences.hiddenHomeSections]
  );

  const resolvedFavoritePhotoIds = preferences.favoritePhotoIds ?? EMPTY_STRING_ARRAY;

  useEffect(() => {
    const root = document.documentElement;
    const designVariant: 'default' | 'design3' | 'design4' | 'design5' = isDesign5
      ? 'design5'
      : isDesign4
        ? 'design4'
        : isDesign3
          ? 'design3'
          : 'default';
    root.dataset.theme = resolvedTargetTheme;
    root.dataset.designVariant = designVariant;
    root.dataset.reduceMotion = preferences.reduceAnimations ? 'true' : 'false';
    if (isDesign4) {
      applyDesign4CssVars(preferences.design4Colors);
    } else {
      clearDesign4CssVars();
    }
    if (isDesign5) {
      const customD5Palette =
        customActiveForDevice === 'design5' ? preferences.customTheme?.design5 : null;
      applyDesign5CssVars(preferences.design5Config, customD5Palette);
      writeDesign5EarlyThemeCache(
        true,
        resolvedTargetTheme,
        preferences.design5Config,
        customD5Palette
      );
    } else {
      clearDesign5CssVars();
      writeDesign5EarlyThemeCache(false, resolvedTargetTheme, null, null);
    }
    writeEarlyThemeCache(
      resolvedTargetTheme,
      designVariant === 'design5' ? 'default' : designVariant,
      preferences.design4Colors
    );
    const custom = preferences.customTheme;
    if (
      custom &&
      (customActiveForDevice === 'design1' ||
        customActiveForDevice === 'design2' ||
        customActiveForDevice === 'design3' ||
        customActiveForDevice === 'design5')
    ) {
      const activePalette =
        customActiveForDevice === 'design5'
          ? (custom.design5 ?? DEFAULT_DESIGN5_CUSTOM_PALETTE)
          : customActiveForDevice === 'design3'
            ? custom.design3
            : customActiveForDevice === 'design2'
              ? custom.design2
              : custom.design1;
      root.dataset.customTheme = customActiveForDevice;
      root.style.setProperty('--mc-custom-bg', activePalette.background);
      root.style.setProperty('--mc-custom-sidebar', activePalette.sidebar);
      root.style.setProperty('--mc-custom-surface', activePalette.surface);
      root.style.setProperty('--mc-custom-accent', activePalette.accent);
      root.style.setProperty('--mc-custom-text', activePalette.text);
      root.style.setProperty('--mc-custom-border', activePalette.border);
    } else {
      delete root.dataset.customTheme;
      root.style.removeProperty('--mc-custom-bg');
      root.style.removeProperty('--mc-custom-sidebar');
      root.style.removeProperty('--mc-custom-surface');
      root.style.removeProperty('--mc-custom-accent');
      root.style.removeProperty('--mc-custom-text');
      root.style.removeProperty('--mc-custom-border');
    }
  }, [
    resolvedTargetTheme,
    customActiveForDevice,
    preferences.customTheme,
    preferences.design4Colors,
    preferences.design5Config,
    preferences.reduceAnimations,
    isDesign3,
    isDesign4,
    isDesign5,
  ]);

  // Device display & TV overscan CSS vars are synced automatically via useDeviceDisplay() above.

  useEffect(() => {
    if (section === 'admin' && user?.role !== 'admin') {
      setSection('library');
    }
  }, [section, user?.role]);

  const scrollViewportToTop = useCallback(() => {
    if (window.scrollY > 0 || document.documentElement.scrollTop > 0) {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    }
  }, []);

  useEffect(() => {
    scrollViewportToTop();
  }, [section, homeResetSignal, scrollViewportToTop]);

  const [pendingLibraryDetail, setPendingLibraryDetail] = useState<{
    mediaId: string;
    season?: number;
    nonce: number;
  } | null>(null);
  const [sidebarAskDuckQuery, setSidebarAskDuckQuery] = useState('');
  const [pendingAskDuckRequest, setPendingAskDuckRequest] = useState<{
    query: string;
    triggerVoice?: boolean;
    nonce: number;
  } | null>(null);

  const sectionRef = useRef<SectionId>(section);
  sectionRef.current = section;
  const tvSectionFocusRafRef = useRef<number | null>(null);
  const [profileMounted, setProfileMounted] = useState<boolean>(() => section === 'profile');

  const navigateToSection = useCallback(
    (targetSection: SectionId, closeMobile = false) => {
      const prevSection = sectionRef.current;
      if (tvSectionFocusRafRef.current !== null) {
        window.cancelAnimationFrame(tvSectionFocusRafRef.current);
        tvSectionFocusRafRef.current = null;
      }
      setNotificationsOpen(false);
      setNasStatusMenuOpen(false);
      preloadSectionChunk(targetSection);
      if (targetSection === 'profile') {
        setProfileMounted(true);
      }
      setSection(targetSection);
      if (targetSection === 'library') {
        setHomeResetSignal((n) => n + 1);
      }
      if (closeMobile) {
        setMobileMenuOpen(false);
      }
      scrollViewportToTop();
      if (
        typeof document !== 'undefined' &&
        document.documentElement.dataset.isTv === 'true' &&
        targetSection !== prevSection
      ) {
        let attempts = 0;
        const handoffFocus = () => {
          tvSectionFocusRafRef.current = null;
          if (sectionRef.current !== targetSection) return;
          if (findTopVisibleModalDialog()) return;
          const scope =
            targetSection === 'library'
              ? document.querySelector<HTMLElement>('[data-ententheke-root="true"]')
              : (() => {
                  const main = document.querySelector<HTMLElement>('main[data-app-main="true"]');
                  if (!main) return null;
                  for (let i = 0; i < main.children.length; i++) {
                    const ch = main.children[i];
                    if (
                      ch instanceof HTMLElement &&
                      !ch.hidden &&
                      !ch.classList.contains('hidden') &&
                      ch.dataset.dpInactiveView !== 'true' &&
                      ch.getClientRects().length > 0
                    ) {
                      return ch;
                    }
                  }
                  return main;
                })();
          if (!scope) return;
          const active = document.activeElement;
          if (active instanceof HTMLElement && scope.contains(active)) return;
          const isSkeleton =
            scope.getAttribute('aria-busy') === 'true' ||
            Boolean(scope.firstElementChild?.getAttribute('aria-busy') === 'true');
          const first = isSkeleton ? null : pickInitialSpatialElementInScope(scope);
          if (first) {
            focusSpatialElement(first, true);
            return;
          }
          if (attempts < 10) {
            attempts++;
            tvSectionFocusRafRef.current = window.requestAnimationFrame(handoffFocus);
          }
        };
        tvSectionFocusRafRef.current = window.requestAnimationFrame(handoffFocus);
      }
    },
    [scrollViewportToTop]
  );

  // Echtzeit-Verbindungsstatus zum NAS (WebSocket mit automatischem Polling-Fallback)
  const [nasConnStatus, setNasConnStatus] = useState<
    'connecting' | 'connected' | 'reconnecting' | 'offline'
  >('connecting');
  const [nasTransport, setNasTransport] = useState<'websocket' | 'polling'>('websocket');
  const [nasLatencyMs, setNasLatencyMs] = useState<number | null>(null);
  const [nasCatalogCount, setNasCatalogCount] = useState<number | null>(null);
  const [nasMountPath, setNasMountPath] = useState<string>('/mnt/nas/.entencenter');
  const [nasLastHeartbeat, setNasLastHeartbeat] = useState<string | null>(null);
  const nasLastHeartbeatRef = useRef<string | null>(null);
  const [nasStatusMenuOpen, setNasStatusMenuOpen] = useState(false);
  const nasStatusMenuOpenRef = useRef(false);
  nasStatusMenuOpenRef.current = nasStatusMenuOpen;

  const updateNasLatency = useCallback((nextMs: number | null) => {
    setNasLatencyMs((prev) => {
      if (nextMs === prev) return prev;
      if (nextMs === null || prev === null || nasStatusMenuOpenRef.current) return nextMs;
      const isTv = typeof document !== 'undefined' && document.documentElement.dataset.isTv === 'true';
      const minDelta = isTv ? 120 : 25;
      return Math.abs(nextMs - prev) >= minDelta ? nextMs : prev;
    });
  }, []);

  useEffect(() => {
    if (nasStatusMenuOpen && nasLastHeartbeatRef.current) {
      setNasLastHeartbeat(nasLastHeartbeatRef.current);
    }
  }, [nasStatusMenuOpen]);
  const [nasDeepDiagTarget, setNasDeepDiagTarget] = useState<string>('');
  const [nasDeepDiagLoading, setNasDeepDiagLoading] = useState(false);
  const [nasDeepDiagResult, setNasDeepDiagResult] = useState<DeepNetworkDiagnosticsResult | null>(
    null
  );
  const [nasDeepDiagError, setNasDeepDiagError] = useState<string | null>(null);
  const [appPreferredAltPort, setAppPreferredAltPort] = useState<number>(() =>
    getPreferredAlternativePort()
  );
  const [appAutoPortFallback, setAppAutoPortFallback] = useState<boolean>(() =>
    getAutoPortFallbackEnabled()
  );
  const [appPortScanBusy, setAppPortScanBusy] = useState(false);
  const [appPortScanResult, setAppPortScanResult] = useState<AlternativePortScanResult | null>(
    null
  );
  const [sharedNasCert, setSharedNasCert] = useState<NasSecurityCertificateInfo | null>(
    () => getStoredSharedNasCertificate()?.certificate ?? null
  );
  const wsRef = useRef<WebSocket | null>(null);
  const [smartHomeState, setSmartHomeState] = useState<SmartHomeRemoteState | null>(null);
  const lastSmartHomeJsonRef = useRef<string>('');
  const updateSmartHomeStateIfChanged = useCallback((nextState: SmartHomeRemoteState | null) => {
    if (!nextState) return;
    const serialized = JSON.stringify(nextState);
    if (serialized === lastSmartHomeJsonRef.current) return;
    lastSmartHomeJsonRef.current = serialized;
    setSmartHomeState(nextState);
  }, []);
  const lastSmartHomeSeqRef = useRef<number | null>(null);

  const lastQuickJumpAtRef = useRef(0);
  const quickJumpLongPressTriggeredRef = useRef(false);
  const sectionHistoryRef = useRef<SectionId[]>([]);
  const poppingSectionHistoryRef = useRef(false);
  const prevTrackedSectionRef = useRef<SectionId>(section);
  const ignoreSyntheticBackEventRef = useRef(false);

  const tvBackContextRef = useRef({
    token,
    user,
    section,
    isTv: displayInfo.isTv,
    tvBackLongPressMode: preferences.tvBackLongPressMode ?? 'off',
    activePlayerItem,
    isPlayerMinimized,
    slideshowOpen: slideshowModalState.open,
    tvQrOpen: Boolean(tvQrModalState?.open),
    storagePromptOpen: storagePermissionPrompt.open,
    externalAudioOpen: Boolean(externalAudioItem),
    provisionDialogOpen,
    mobileMenuOpen,
    nasStatusMenuOpen,
    notificationsOpen,
  });
  tvBackContextRef.current = {
    token,
    user,
    section,
    isTv: displayInfo.isTv,
    tvBackLongPressMode: preferences.tvBackLongPressMode ?? 'off',
    activePlayerItem,
    isPlayerMinimized,
    slideshowOpen: slideshowModalState.open,
    tvQrOpen: Boolean(tvQrModalState?.open),
    storagePromptOpen: storagePermissionPrompt.open,
    externalAudioOpen: Boolean(externalAudioItem),
    provisionDialogOpen,
    mobileMenuOpen,
    nasStatusMenuOpen,
    notificationsOpen,
  };

  useEffect(() => {
    try {
      const bridge = (
        window as Window & {
          EntenCenterAndroid?: {
            setTvBackLongPressEnabled?: (enabled: boolean) => boolean;
          };
        }
      ).EntenCenterAndroid;
      bridge?.setTvBackLongPressEnabled?.(preferences.tvBackLongPressMode === 'fast');
    } catch {
      // ignore bridge errors outside native Android shell
    }
  }, [preferences.tvBackLongPressMode]);

  useEffect(() => {
    const prev = prevTrackedSectionRef.current;
    if (prev !== section) {
      if (poppingSectionHistoryRef.current) {
        poppingSectionHistoryRef.current = false;
      } else {
        const hist = sectionHistoryRef.current;
        if (hist[hist.length - 1] !== prev) {
          hist.push(prev);
          if (hist.length > 20) {
            hist.shift();
          }
        }
      }
      prevTrackedSectionRef.current = section;
      resetSpatialTvScrollCache();
    }
  }, [section]);

  const triggerQuickJumpHome = useCallback(() => {
    const now = Date.now();
    if (now - lastQuickJumpAtRef.current < 300) {
      return;
    }
    lastQuickJumpAtRef.current = now;
    sectionHistoryRef.current = [];
    resetSpatialTvScrollCache();

    setActivePlayerItem(null);
    setExternalAudioItem(null);
    setProvisionDialogOpen(false);
    setStoragePermissionPrompt({ open: false, pendingAction: null });
    setMobileMenuOpen(false);
    setNotificationsOpen(false);
    setNasStatusMenuOpen(false);
    setSection('library');
    setHomeResetSignal((n) => n + 1);
    scrollViewportToTop();

    if (displayInfo.isTv) {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          const entenRoot = document.querySelector<HTMLElement>('[data-ententheke-root="true"]');
          if (!entenRoot) return;
          const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          const sidebar = document.querySelector<HTMLElement>('aside[data-app-sidebar="desktop"]');
          if (!active || active === document.body || (!entenRoot.contains(active) && !sidebar?.contains(active))) {
            const first = pickInitialSpatialElementInScope(entenRoot);
            if (first) {
              focusSpatialElement(first, true);
            }
          }
        });
      });
    }
  }, [displayInfo.isTv, scrollViewportToTop]);

  const handleTvBackStepRef = useRef<() => boolean>(() => false);
  handleTvBackStepRef.current = (): boolean => {
    const ctx = tvBackContextRef.current;
    const win = window as Window & {
      __entencenterPlayerBackStep?: () => boolean;
      __entencenterLibraryBackStep?: () => boolean;
      __entencenterSlideshowBackStep?: () => boolean;
      __entencenterTvQrBackStep?: () => boolean;
    };

    // 1. Aktive TV-Eingabe in beliebigem Textfeld zuerst beenden
    const activeEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (isTvTextInputControl(activeEl) && activeEl.dataset.tvInputActive === 'true') {
      deactivateTvTextInput(activeEl);
      return true;
    }

    // Hilfsfunktion: beliebigen modalen Dialog schrittweise schließen
    const closeGenericTopDialog = (dialog: HTMLElement): boolean => {
      const closeBtn = dialog.querySelector<HTMLButtonElement>(
        'button[aria-label*="schließen" i], button[aria-label*="Schließen"], button[aria-label*="Abbrechen"], button[aria-label*="Close" i]'
      );
      if (closeBtn) {
        closeBtn.click();
        return true;
      }
      ignoreSyntheticBackEventRef.current = true;
      try {
        window.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
        );
      } finally {
        ignoreSyntheticBackEventRef.current = false;
      }
      return true;
    };

    // Nicht eingeloggt (LoginScreen): offene Modals schließen, sonst App auf Root verlassen
    if (!ctx.token || !ctx.user) {
      const dialogs = Array.from(
        document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')
      );
      const topDialog = dialogs.length > 0 ? dialogs[dialogs.length - 1] : null;
      if (topDialog) {
        return closeGenericTopDialog(topDialog);
      }
      return false;
    }

    // 2. QR-Eingabemodal
    if (ctx.tvQrOpen) {
      if (win.__entencenterTvQrBackStep) {
        return Boolean(win.__entencenterTvQrBackStep());
      }
      setTvQrModalState(null);
      return true;
    }

    // 3. Interner Media-Player (Sub-Menü -> Player schließen)
    if (ctx.activePlayerItem && !ctx.isPlayerMinimized) {
      if (win.__entencenterPlayerBackStep) {
        return Boolean(win.__entencenterPlayerBackStep());
      }
      setActivePlayerItem(null);
      return true;
    }

    // 4. Foto-Diashow (Einstellungen -> EXIF -> Zoom -> Schließen)
    if (ctx.slideshowOpen) {
      if (win.__entencenterSlideshowBackStep) {
        return Boolean(win.__entencenterSlideshowBackStep());
      }
      setSlideshowModalState((prev) => ({ ...prev, open: false }));
      return true;
    }

    // 5. App-weite Overlays & Menüs
    if (ctx.storagePromptOpen) {
      setStoragePermissionPrompt({ open: false, pendingAction: null });
      return true;
    }
    if (ctx.externalAudioOpen) {
      setExternalAudioItem(null);
      return true;
    }
    if (ctx.provisionDialogOpen) {
      setProvisionDialogOpen(false);
      return true;
    }
    if (ctx.mobileMenuOpen) {
      setMobileMenuOpen(false);
      return true;
    }
    if (ctx.nasStatusMenuOpen) {
      setNasStatusMenuOpen(false);
      return true;
    }
    if (ctx.notificationsOpen) {
      setNotificationsOpen(false);
      return true;
    }

    // 6. Modale Dialoge (entweder EntenTheke-intern oder Kalender/FilmStarts/Statistik/Admin/Profil)
    const entenRoot = document.querySelector<HTMLElement>('[data-ententheke-root="true"]');
    const allDialogs = Array.from(
      document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')
    );
    const topDialog = allDialogs.length > 0 ? allDialogs[allDialogs.length - 1] : null;
    if (topDialog) {
      if (entenRoot && entenRoot.contains(topDialog)) {
        if (win.__entencenterLibraryBackStep) {
          return Boolean(win.__entencenterLibraryBackStep());
        }
      }
      return closeGenericTopDialog(topDialog);
    }

    // 7. EntenTheke-Stufen (Filter, Suche, Album/Künstler/Musik-Tab, Kategorie -> Startseite -> Top)
    if (ctx.section === 'library') {
      if (win.__entencenterLibraryBackStep && win.__entencenterLibraryBackStep()) {
        return true;
      }
      return false;
    }

    // 8. Andere Hauptbereiche (Kalender, FilmStarts, Statistik, Downloads, Admin, Profil, ...): 1 Schritt zurück
    let prevSection: SectionId = 'library';
    while (sectionHistoryRef.current.length > 0) {
      const candidate = sectionHistoryRef.current.pop();
      if (candidate && candidate !== ctx.section) {
        prevSection = candidate;
        break;
      }
    }
    poppingSectionHistoryRef.current = true;
    resetSpatialTvScrollCache();
    setSection(prevSection);
    scrollViewportToTop();
    if (ctx.isTv) {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          const scope =
            (prevSection === 'library'
              ? document.querySelector<HTMLElement>('[data-ententheke-root="true"]')
              : document.querySelector<HTMLElement>('main[data-app-main="true"]')) ??
            document.querySelector<HTMLElement>('main[data-app-main="true"]');
          if (!scope) return;
          const first = pickInitialSpatialElementInScope(scope);
          if (first) {
            focusSpatialElement(first, true);
          }
        });
      });
    }
    return true;
  };

  // Einheitliche Schritt-für-Schritt Zurück-Navigation + Android-TV Long-Press Quick-Jump zur EntenTheke
  useEffect(() => {
    const win = window as Window & {
      __entencenterHandleTvBackStep?: () => boolean;
      __entencenterUnifiedBackCaptureActive?: boolean;
    };
    const backStepFn = () => handleTvBackStepRef.current();
    win.__entencenterHandleTvBackStep = backStepFn;
    win.__entencenterUnifiedBackCaptureActive = true;

    const handleNativeQuickJump = () => {
      if (!tvBackContextRef.current.token || !tvBackContextRef.current.user) return;
      triggerQuickJumpHome();
    };

    let holdTimer: number | null = null;
    let trackedKey: string | null = null;

    const clearHoldTimer = () => {
      if (holdTimer !== null) {
        window.clearTimeout(holdTimer);
        holdTimer = null;
      }
      trackedKey = null;
    };

    const isEditableElement = (el: HTMLElement | null): boolean => {
      if (!el) return false;
      const tag = el.tagName.toLowerCase();
      if (tag === 'input') {
        const type = ((el as HTMLInputElement).type || 'text').toLowerCase();
        if (
          type === 'button' ||
          type === 'submit' ||
          type === 'reset' ||
          type === 'checkbox' ||
          type === 'radio' ||
          type === 'range'
        ) {
          return false;
        }
        return true;
      }
      return tag === 'textarea' || tag === 'select' || Boolean(el.isContentEditable);
    };

    const isBackLongPressCandidate = (e: KeyboardEvent): boolean => {
      const ctx = tvBackContextRef.current;
      if (!ctx.token || !ctx.user) return false;
      if (e.metaKey || e.ctrlKey || e.altKey) return false;
      if (ctx.isTv && ctx.tvBackLongPressMode !== 'fast') return false;
      if (e.key === 'GoBack' || e.key === 'BrowserBack') return true;
      if (ctx.isTv && e.key === 'Escape') {
        const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        return !isEditableElement(active);
      }
      return false;
    };

    const isUnifiedBackKey = (e: KeyboardEvent): boolean => {
      if (e.metaKey || e.ctrlKey || e.altKey) return false;
      if (e.key === 'Escape' || e.key === 'GoBack' || e.key === 'BrowserBack') return true;
      if (tvBackContextRef.current.isTv && e.key === 'Backspace') {
        const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        return !isEditableElement(active);
      }
      return false;
    };

    const handleUnifiedBackKeyDown = (e: KeyboardEvent) => {
      if (ignoreSyntheticBackEventRef.current) return;
      if (!isUnifiedBackKey(e)) return;

      if (tvBackContextRef.current.isTv) {
        markTvRemoteActivity();
        lastDpadActivityMsRef.current = performance.now();
      }

      if (quickJumpLongPressTriggeredRef.current && trackedKey === e.key) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        return;
      }

      if (e.repeat) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        return;
      }

      if (isBackLongPressCandidate(e)) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        clearHoldTimer();
        quickJumpLongPressTriggeredRef.current = false;
        trackedKey = e.key;
        holdTimer = window.setTimeout(() => {
          holdTimer = null;
          quickJumpLongPressTriggeredRef.current = true;
          triggerQuickJumpHome();
        }, 280);
        return;
      }

      if (handleTvBackStepRef.current()) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
      }
    };

    const handleUnifiedBackKeyUp = (e: KeyboardEvent) => {
      const wasTracked = trackedKey === e.key;
      const wasTriggered = quickJumpLongPressTriggeredRef.current;
      const isCandidate = wasTracked || isBackLongPressCandidate(e);
      if (isCandidate) {
        clearHoldTimer();
      }
      if (!isCandidate) return;

      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();

      if (wasTriggered) {
        quickJumpLongPressTriggeredRef.current = false;
        return;
      }
      handleTvBackStepRef.current();
    };

    const resetHoldState = () => {
      clearHoldTimer();
      quickJumpLongPressTriggeredRef.current = false;
    };

    window.addEventListener('entencenter-quick-jump-home', handleNativeQuickJump);
    window.addEventListener('keydown', handleUnifiedBackKeyDown, { capture: true });
    window.addEventListener('keyup', handleUnifiedBackKeyUp, { capture: true });
    window.addEventListener('blur', resetHoldState);
    document.addEventListener('visibilitychange', resetHoldState);

    return () => {
      clearHoldTimer();
      quickJumpLongPressTriggeredRef.current = false;
      if (win.__entencenterHandleTvBackStep === backStepFn) {
        delete win.__entencenterHandleTvBackStep;
      }
      delete win.__entencenterUnifiedBackCaptureActive;
      window.removeEventListener('entencenter-quick-jump-home', handleNativeQuickJump);
      window.removeEventListener('keydown', handleUnifiedBackKeyDown, { capture: true });
      window.removeEventListener('keyup', handleUnifiedBackKeyUp, { capture: true });
      window.removeEventListener('blur', resetHoldState);
      document.removeEventListener('visibilitychange', resetHoldState);
    };
  }, [triggerQuickJumpHome]);

  const dpadShellStateRef = useRef({
    token,
    user,
    activePlayerItem,
    isPlayerMinimized,
    mobileMenuOpen,
    section,
  });
  dpadShellStateRef.current = {
    token,
    user,
    activePlayerItem,
    isPlayerMinimized,
    mobileMenuOpen,
    section,
  };

  // Unified capture-phase D-Pad & keyboard navigation across Sidebar, Header, Modals, Library, and all sub-views
  useEffect(() => {
    const KEY_TO_DIRECTION: Record<string, SpatialDirection> = {
      ArrowUp: 'up',
      ArrowDown: 'down',
      ArrowLeft: 'left',
      ArrowRight: 'right',
    };

    const resolveVisibleMainScope = (mainEl: HTMLElement | null): HTMLElement | null => {
      if (!mainEl) return null;
      const children = mainEl.children;
      let activeChild: HTMLElement | null = null;
      let visibleCount = 0;
      for (let i = 0; i < children.length; i++) {
        const ch = children[i];
        if (!(ch instanceof HTMLElement)) continue;
        if (
          ch.hidden ||
          ch.classList.contains('hidden') ||
          ch.dataset.dpInactiveView === 'true' ||
          ch.getAttribute('aria-hidden') === 'true'
        ) {
          continue;
        }
        if (ch.getClientRects().length === 0) continue;
        visibleCount++;
        if (visibleCount > 1) return mainEl;
        activeChild = ch;
      }
      return activeChild ?? mainEl;
    };

    const handleAppShellDpad = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;

      const isTvMode = document.documentElement.dataset.isTv === 'true';
      const direction = KEY_TO_DIRECTION[e.key];
      const isEnter = e.key === 'Enter' || e.key === 'NumpadEnter' || e.key === 'Select';
      const isBackKey = e.key === 'Escape' || e.key === 'GoBack' || e.key === 'BrowserBack';
      if (!direction && !isEnter) {
        if (isTvMode && isBackKey) {
          lastDpadActivityMsRef.current = markTvRemoteActivity();
        }
        return;
      }

      if (isTvMode) {
        lastDpadActivityMsRef.current = markTvRemoteActivity();
      } else {
        lastDpadActivityMsRef.current = performance.now();
      }

      const shell = dpadShellStateRef.current;
      if (!shell.token || !shell.user || (shell.activePlayerItem && !shell.isPlayerMinimized)) {
        return;
      }

      const activeEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      if (shouldYieldNavigationKey(activeEl, direction ?? 'enter')) return;

      const win = window as Window & {
        __entencenterHandleLibraryDpad?: (ev: KeyboardEvent) => boolean;
      };

      const entenRoot = shell.section === 'library' ? getCachedEntenRoot() : null;

      if (
        !shell.mobileMenuOpen &&
        shell.section === 'library' &&
        activeEl &&
        entenRoot?.contains(activeEl) &&
        win.__entencenterHandleLibraryDpad?.(e)
      ) {
        return;
      }

      const allDialogs = collectVisibleModalDialogsPruned();
      const topDialog = allDialogs.length > 0 ? allDialogs[allDialogs.length - 1] : null;

      // 1. If an EntenTheke-owned modal is on top, MediaLibraryView handles it synchronously
      if (topDialog && entenRoot && entenRoot.contains(topDialog)) {
        win.__entencenterHandleLibraryDpad?.(e);
        return;
      }

      if (
        isTvMode &&
        isEnter &&
        isTvTextInputControl(activeEl) &&
        activeEl.dataset.tvInputActive !== 'true' &&
        (!entenRoot || !entenRoot.contains(activeEl))
      ) {
        e.preventDefault();
        activateTvTextInput(activeEl);
        return;
      }

      if (direction && shouldThrottleSpatialRepeat(e)) {
        e.preventDefault();
        return;
      }

      // 2. If any other modal dialog (NAS status, Storage consent, Calendar/Admin/Profile modal) is open
      if (topDialog) {
        if (direction) {
          const currentInDialog = activeEl && topDialog.contains(activeEl) ? activeEl : null;
          const next = findNextSpatialElement(currentInDialog, direction, topDialog);
          if (next) {
            e.preventDefault();
            focusSpatialElement(next, isTvMode || e.repeat);
          } else if (isTvMode) {
            e.preventDefault();
          }
          return;
        }
        if (!activeEl || !topDialog.contains(activeEl)) {
          const first = pickInitialSpatialElementInScope(topDialog);
          if (first) {
            e.preventDefault();
            focusSpatialElement(first, isTvMode || e.repeat);
          }
          return;
        }
        if (e.key === 'Select') {
          e.preventDefault();
          activeEl.click();
        }
        return;
      }

      // 3. Mobile navigation drawer
      const mobileSidebar = shell.mobileMenuOpen
        ? document.querySelector<HTMLElement>('aside[data-app-sidebar="mobile"]')
        : null;
      if (shell.mobileMenuOpen && mobileSidebar) {
        if (direction) {
          const cur = activeEl && mobileSidebar.contains(activeEl) ? activeEl : null;
          const next = findNextSpatialElement(cur, direction, mobileSidebar);
          if (next) {
            e.preventDefault();
            focusSpatialElement(next, isTvMode || e.repeat);
          } else if (isTvMode) {
            e.preventDefault();
          }
          return;
        }
        if (!activeEl || !mobileSidebar.contains(activeEl)) {
          const first = findCrossRegionSpatialTarget(null, mobileSidebar, true);
          if (first) {
            e.preventDefault();
            focusSpatialElement(first, isTvMode || e.repeat);
          }
          return;
        }
        if (e.key === 'Select') {
          e.preventDefault();
          activeEl.click();
        }
        return;
      }

      const desktopSidebar = getCachedDesktopSidebar();
      const headerEl = getCachedAppHeader();
      const mainEl = getCachedAppMain();
      let cachedMainScope: HTMLElement | null | undefined;
      const getActiveMainScope = (): HTMLElement | null => {
        if (cachedMainScope === undefined) {
          cachedMainScope = resolveVisibleMainScope(mainEl);
        }
        return cachedMainScope;
      };

      const inSidebar = Boolean(activeEl && desktopSidebar?.contains(activeEl));
      const inHeader = Boolean(activeEl && headerEl?.contains(activeEl));

      // 4. Sidebar navigation (works on all sections including EntenTheke)
      if (inSidebar && desktopSidebar) {
        if (direction === 'right') {
          if (
            shell.section === 'library' &&
            entenRoot &&
            win.__entencenterHandleLibraryDpad?.(e)
          ) {
            return;
          }
          const target = findCrossRegionSpatialTarget(activeEl, getActiveMainScope(), false);
          if (target) {
            e.preventDefault();
            focusSpatialElement(target, isTvMode || e.repeat);
          } else if (isTvMode) {
            e.preventDefault();
          }
          return;
        }
        if (direction) {
          const next = findNextSpatialElement(activeEl, direction, desktopSidebar);
          if (next) {
            e.preventDefault();
            focusSpatialElement(next, isTvMode || e.repeat);
          } else if (isTvMode) {
            e.preventDefault();
          }
          return;
        }
        if (e.key === 'Select' && activeEl) {
          e.preventDefault();
          activeEl.click();
        }
        return;
      }

      // 5. Header navigation (works on all sections including EntenTheke)
      if (inHeader && headerEl) {
        if (direction === 'down') {
          const target = findCrossRegionSpatialTarget(activeEl, getActiveMainScope(), false);
          if (target) {
            e.preventDefault();
            focusSpatialElement(target, isTvMode || e.repeat);
            if (!isTvMode && shell.section === 'library' && entenRoot?.contains(target)) {
              window.dispatchEvent(
                new CustomEvent('entencenter-dpad-activity', {
                  detail: { direction: 'down', moved: true },
                })
              );
            }
          } else if (isTvMode) {
            e.preventDefault();
          }
          return;
        }
        if (direction === 'left') {
          const next = findNextSpatialElement(activeEl, 'left', headerEl);
          if (next) {
            e.preventDefault();
            focusSpatialElement(next, isTvMode || e.repeat);
            return;
          }
          const sidebarTarget = findCrossRegionSpatialTarget(activeEl, desktopSidebar, true);
          if (sidebarTarget) {
            e.preventDefault();
            focusSpatialElement(sidebarTarget, isTvMode || e.repeat);
          } else if (isTvMode) {
            e.preventDefault();
          }
          return;
        }
        if (direction) {
          const next = findNextSpatialElement(activeEl, direction, headerEl);
          if (next) {
            e.preventDefault();
            focusSpatialElement(next, isTvMode || e.repeat);
          } else if (isTvMode) {
            e.preventDefault();
          }
          return;
        }
        if (e.key === 'Select' && activeEl) {
          e.preventDefault();
          activeEl.click();
        }
        return;
      }

      // If EntenTheke is active and focus was on body/neutral, let MediaLibraryView handle it
      if (
        shell.section === 'library' &&
        entenRoot &&
        !entenRoot.hidden &&
        entenRoot.dataset.dpInactiveView !== 'true' &&
        win.__entencenterHandleLibraryDpad?.(e)
      ) {
        return;
      }

      // 6. All other <main> views (Downloads, Calendar, FilmStarts, Statistics, Notifications, Assistant, Vision, Profile, Admin, Update)
      const activeMainScope = getActiveMainScope();
      if (activeMainScope) {
        if (direction) {
          const curInMain = activeEl && activeMainScope.contains(activeEl) ? activeEl : null;
          const next = findNextSpatialElement(curInMain, direction, activeMainScope);
          if (next) {
            e.preventDefault();
            focusSpatialElement(next, isTvMode || e.repeat);
            return;
          }
          if (direction === 'left') {
            const sidebarTarget = findCrossRegionSpatialTarget(curInMain, desktopSidebar, true);
            if (sidebarTarget) {
              e.preventDefault();
              focusSpatialElement(sidebarTarget, isTvMode || e.repeat);
              return;
            }
          } else if (direction === 'up') {
            const headerTarget = findCrossRegionSpatialTarget(curInMain, headerEl, false);
            if (headerTarget) {
              e.preventDefault();
              focusSpatialElement(headerTarget, isTvMode || e.repeat);
              return;
            }
          }
          if (isTvMode) {
            e.preventDefault();
          }
          return;
        }

        if (!activeEl || !activeMainScope.contains(activeEl)) {
          const first = pickInitialSpatialElementInScope(activeMainScope);
          if (first) {
            e.preventDefault();
            focusSpatialElement(first, isTvMode || e.repeat);
          }
          return;
        }

        if (e.key === 'Select') {
          e.preventDefault();
          activeEl.click();
        }
      }
    };

    window.addEventListener('keydown', handleAppShellDpad, { capture: true });
    return () => window.removeEventListener('keydown', handleAppShellDpad, { capture: true });
  }, []);

  useEffect(() => {
    const handleTvInputPointerDown = (e: PointerEvent) => {
      if (document.documentElement.dataset.isTv !== 'true') return;
      const target = e.target instanceof Element ? e.target : null;
      if (target && isTvTextInputControl(target) && target.dataset.tvInputActive !== 'true') {
        activateTvTextInput(target);
      }
    };
    window.addEventListener('pointerdown', handleTvInputPointerDown, true);
    return () => window.removeEventListener('pointerdown', handleTvInputPointerDown, true);
  }, []);

  const authHeaders = useMemo((): Record<string, string> => {
    if (!token) return {};
    return { Authorization: `Bearer ${token}` };
  }, [token]);

  const mapCalendarReleases = useCallback(
    (list: CalendarRelease[]): CalendarRelease[] =>
      list.map((rel) => ({
        ...rel,
        coverUrl: resolveEffectiveMediaCoverUrl({
          id: rel.id,
          kind: 'series',
          coverUrl: rel.coverUrl,
          coverKey: rel.coverKey,
        }),
      })),
    []
  );

  const applySeriesCalendarPayload = useCallback(
    (data: SeriesCalendarResponse) => {
      const nextReleases = mapCalendarReleases(data.releases ?? []);
      calendarReleasesRef.current = nextReleases;
      setCalendarReleases(nextReleases);
      if (Array.isArray(data.alerts)) {
        setNotifications(data.alerts);
      }
      if (data.sources !== undefined) {
        setCalendarSources(data.sources);
      }
      if (data.lastFetchedAt !== undefined) {
        setCalendarLastFetchedAt(data.lastFetchedAt ?? null);
      }
      if (data.fetchMethod !== undefined) {
        setCalendarFetchMethod(data.fetchMethod ?? 'cache');
      }
      if (data.fetchWarning !== undefined) {
        setCalendarWarning(data.fetchWarning ?? null);
      }
    },
    [mapCalendarReleases]
  );

  const applyFilmStartsPayload = useCallback((data: FilmStartsResponse) => {
    const nextFilms = (data.releases ?? []).map((rel) => ({
      ...rel,
      coverUrl: resolveEffectiveMediaCoverUrl({
        id: rel.id,
        kind: 'movie',
        coverUrl: rel.coverUrl ?? rel.posterUrl,
        coverKey: rel.coverKey,
      }),
    }));
    filmStartsRef.current = nextFilms;
    setFilmStarts(nextFilms);
    setFilmStartSources(data.sources ?? []);
    setFilmStartsLastFetchedAt(data.lastFetchedAt ?? null);
    setFilmStartsFetchMethod(data.fetchMethod ?? 'cache');
    setFilmStartsWarning(data.fetchWarning ?? null);
    if (Array.isArray(data.alerts)) {
      setNotifications(data.alerts);
    }
  }, []);

  const loadFilmStarts = useCallback(
    async (activeToken: string) => {
      setFilmStartsLoading(true);
      setFilmStartsAutoRetryStatus(null);
      try {
        const data = await retryWithBackoff(
          async () => {
            const res = await fetchWithTimeout(
              '/api/nas/filmstarts',
              { headers: { Authorization: `Bearer ${activeToken}` } },
              12000
            );
            if (!res.ok) {
              throw new HttpStatusError(
                res.status,
                res.status === 401
                  ? 'Anmeldung abgelaufen (Token ungültig)'
                  : `Filmstarts HTTP ${res.status}`
              );
            }
            return (await res.json()) as FilmStartsResponse;
          },
          {
            contextLabel: 'Filmstarts DE',
            onRetryScheduled: (info) => {
              setFilmStartsAutoRetryStatus(
                `Automatischer Wiederholungsversuch ${info.attempt}/${info.maxAttempts} in ${Math.round(info.delayMs / 1000)} Sek.…`
              );
            },
          }
        );
        setFilmStartsError(null);
        setFilmStartsAutoRetryStatus(null);
        applyFilmStartsPayload(data);
      } catch (err) {
        const classified = classifyNetworkError(err, 'Filmstarts DE');
        setFilmStartsError(classified);
        setFilmStartsAutoRetryStatus(null);
        if (classified.category === 'offline') {
          setIsDeviceOffline(true);
        }
      } finally {
        setFilmStartsLoading(false);
      }
    },
    [applyFilmStartsPayload]
  );

  const abortToNasConfigLogin = useCallback((reasonMessage: string) => {
    autoScannedSessionRef.current = false;
    autoSecondaryEnrichSessionRef.current = false;
    justAuthenticatedLoginRef.current = false;
    userRoleRef.current = null;
    setExplicitLogoutFlag(true);
    clearStoredSession();
    setToken(null);
    setUser(null);
    setNasConnStatus('offline');
    setNasLoginRedirectError(reasonMessage);
  }, []);

  const handleReauthFromError = useCallback(() => {
    abortToNasConfigLogin(
      'Deine Anmeldung ist abgelaufen (Token ungültig). Bitte melde dich erneut an.'
    );
  }, [abortToNasConfigLogin]);

  const resolveLiveBridgeTargetAndRootRef = useRef<
    (allowProfileHydrate?: boolean) => Promise<{
      bridgeTarget: NasFileBridgeTarget | null;
      backendRoot: string;
      effectiveUsername: string;
      safeBridgeUser: string;
      roomKey: string | null;
    }>
  >(async () => ({
    bridgeTarget: null,
    backendRoot: '/EntenCenter-Backend',
    effectiveUsername: 'admin',
    safeBridgeUser: 'admin',
    roomKey: null,
  }));

  const notifyBridgePeersRef = useRef<
    (
      type: BridgeSyncRelayClientEvent['type'],
      payload: Omit<BridgeSyncRelayClientEvent, 'id' | 'type' | 'roomKey' | 'senderDeviceId'>,
      options?: { keepalive?: boolean; roomKey?: string | null }
    ) => void
  >(() => {});

  const applyCanonicalUserDbToUi = useCallback(
    (
      incomingDb: UserCanonicalDatabase,
      options?: {
        forcePrefs?: boolean;
        forceFavorites?: boolean;
        baseCatalog?: NasMediaItem[];
        bridgeTarget?: NasFileBridgeTarget | null;
        backendRoot?: string;
        activeToken?: string;
        suppressRecsAndStats?: boolean;
      }
    ): {
      items: NasMediaItem[];
      db: UserCanonicalDatabase;
    } => {
      const normalizedDb = hydrateLocalDeviceCachesFromUserDb(incomingDb);
      userDbRevisionRef.current = normalizedDb.revision;
      if (normalizedDb.revision > 0) {
        lastBridgeUserDbRawRef.current = JSON.stringify(normalizedDb);
      }

      // 1. Preferences (wenn neuer oder explizit angefordert)
      let activePrefs = preferencesRef.current;
      const canOverwritePrefs =
        options?.forcePrefs ||
        Date.now() - lastLocalPreferencesWriteMsRef.current >= 1800;
      if (canOverwritePrefs && (normalizedDb.preferencesUpdatedAt || options?.forcePrefs)) {
        const localPrefsTs = readStoredPreferencesUpdatedAt(normalizedDb.username);
        const localMs = localPrefsTs ? Date.parse(localPrefsTs) : NaN;
        const remoteMs = normalizedDb.preferencesUpdatedAt
          ? Date.parse(normalizedDb.preferencesUpdatedAt)
          : NaN;
        const shouldApplyPrefs =
          options?.forcePrefs ||
          !localPrefsTs ||
          (Number.isFinite(remoteMs) && (!Number.isFinite(localMs) || remoteMs >= localMs));
        if (shouldApplyPrefs) {
          applyRemoteSyncedPreferences(
            normalizedDb.preferences,
            normalizedDb.preferencesUpdatedAt || normalizedDb.preferences.updatedAt || null
          );
          activePrefs = normalizeUserPreferences({
            ...normalizedDb.preferences,
            ...(normalizedDb.preferencesUpdatedAt
              ? { updatedAt: normalizedDb.preferencesUpdatedAt }
              : {}),
          });
        }
      }

      // 2. Collections
      savedCollectionsRef.current = normalizedDb.collections;
      setSavedCollections(normalizedDb.collections);

      // 3. Katalog + Watchlist + WatchHistory + Ratings zusammenführen
      const rawCatalog =
        options?.baseCatalog ??
        (libraryItemsRef.current.length > 0
          ? libraryItemsRef.current
          : groupAndNormalizeNasCatalog(readLocalBridgeCatalog()).items);
      const withWatchlist = applyUserWatchlistToItems(rawCatalog, normalizedDb.watchlist);
      const withState = applyBridgeHistoryWatchStateToItems(
        applyBridgeHistoryRatingsToItems(withWatchlist, normalizedDb.watchHistory),
        normalizedDb.watchHistory
      );
      const targetForUrls = options?.bridgeTarget ?? activeBridgeTarget;
      const tok = options?.activeToken ?? token ?? undefined;
      const decorated = withState.map((item) => ({
        ...item,
        coverUrl: resolveEffectiveMediaCoverUrl(item),
        uploadedMimeType:
          item.uploadedMimeType ||
          (item.nasPath ? inferMimeTypeFromPath(item.nasPath) : undefined),
        mediaUrl: resolvePlayableNasMediaUrl(item, targetForUrls, tok) ?? item.mediaUrl,
      }));
      saveLocalBridgeCatalog(stripEphemeralMediaUrlForCatalog(decorated));

      const prevSig = computeLibraryStateSignature(libraryItemsRef.current);
      const nextSig = computeLibraryStateSignature(decorated);
      if (nextSig !== prevSig || options?.baseCatalog) {
        libraryItemsRef.current = decorated;
        setLibraryItems(decorated);
        setNasCatalogCount(decorated.length);
        if (options?.backendRoot) {
          setNasStorage(buildBridgeStorageStats(decorated, options.backendRoot));
        }
      }

      // 4. Favoriten & Serienkalender / Filmstarts
      const canOverwriteFav =
        options?.forceFavorites ||
        Date.now() - lastLocalFavoritesWriteMsRef.current >= 1800;
      const calScopes = resolveCalendarNotificationSettings(activePrefs);
      const filmMode = activePrefs.filmNotificationMode ?? 'favorites';
      if (canOverwriteFav) {
        const favSynced = syncBridgeFavoritesCachesFromUserDb(
          normalizedDb,
          decorated,
          calScopes,
          filmMode
        );
        if (calendarReleasesRef.current.length > 0) {
          const reEvaluated = applyFavoriteRulesToCalendarReleases(
            calendarReleasesRef.current,
            decorated,
            calScopes
          );
          const curCal = mapCalendarReleases(reEvaluated.releases);
          calendarReleasesRef.current = curCal;
          setCalendarReleases(curCal);
        } else if (favSynced.calendar.releases.length > 0) {
          applySeriesCalendarPayload(favSynced.calendar);
        }
        if (filmStartsRef.current.length > 0) {
          const reEvaluatedFilms = applyFavoriteRulesToFilmStarts(
            filmStartsRef.current,
            decorated,
            filmMode
          );
          const mappedFilms = reEvaluatedFilms.releases.map((rel) => ({
            ...rel,
            coverUrl: resolveEffectiveMediaCoverUrl({
              id: rel.id,
              kind: 'movie',
              coverUrl: rel.coverUrl ?? rel.posterUrl,
              coverKey: rel.coverKey,
            }),
          }));
          filmStartsRef.current = mappedFilms;
          setFilmStarts(mappedFilms);
        } else if (favSynced.filmStarts) {
          applyFilmStartsPayload(favSynced.filmStarts);
        }
      }

      // 5. Statistik & Enten-Empfehlungen
      if (!options?.suppressRecsAndStats) {
        setStatistics(buildBridgeStatistics(decorated, normalizedDb.watchHistory));
        setRecommendations(
          buildBridgeRecommendations(
            decorated,
            normalizedDb.collections,
            normalizedDb.watchHistory,
            {
              toneStyle: activePrefs.duckAssistantToneStyle,
              openingWord: activePrefs.duckAssistantOpeningWord,
            }
          )
        );
      }

      return { items: decorated, db: normalizedDb };
    },
    [
      activeBridgeTarget,
      applyFilmStartsPayload,
      applyRemoteSyncedPreferences,
      applySeriesCalendarPayload,
      mapCalendarReleases,
      token,
    ]
  );

  const commitCanonicalBridgeUserDb = useCallback(
    async (options: {
      mutate: (current: UserCanonicalDatabase) => UserCanonicalDatabase;
      preferLocalSections?: CanonicalDbSectionName[];
      mirrorLegacyFiles?: boolean;
      keepalive?: boolean;
      skipRelayBroadcast?: boolean;
      mediaId?: string;
      nasPath?: string;
      title?: string;
      kind?: string;
      historyRecord?: BridgeWatchHistoryRecord;
      walEvent?: BridgeWatchWalEvent;
    }): Promise<{ ok: boolean; db: UserCanonicalDatabase; remoteWritten: boolean }> => {
      const effectiveUsername = resolveCanonicalUsername(
        user?.username,
        currentUsernameRef.current,
        fallbackBuffer?.user?.username,
        readStoredSession()?.user?.username
      );
      const currentDb = buildCanonicalDbFromLocalDeviceCaches(effectiveUsername);
      const mutated = normalizeUserCanonicalDatabase(options.mutate(currentDb), effectiveUsername);
      hydrateLocalDeviceCachesFromUserDb(mutated);

      const resolved = await resolveLiveBridgeTargetAndRootRef.current(true);
      const writeRes = await writeUserCanonicalDbWithMergeOnNas({
        target: resolved.bridgeTarget,
        backendRoot: resolved.backendRoot,
        username: effectiveUsername,
        localDb: mutated,
        preferLocalSections: options.preferLocalSections,
        mirrorLegacyFiles: options.mirrorLegacyFiles,
        keepalive: options.keepalive,
      });

      userDbRevisionRef.current = writeRes.db.revision;
      lastBridgeUserDbRawRef.current = JSON.stringify(writeRes.db);
      if (
        writeRes.remoteWritten &&
        writeRes.db.revision > mutated.revision + 1 &&
        !options.keepalive
      ) {
        applyCanonicalUserDbToUi(writeRes.db, {
          bridgeTarget: resolved.bridgeTarget,
          backendRoot: resolved.backendRoot,
          activeToken: token ?? undefined,
          suppressRecsAndStats: options.mirrorLegacyFiles === false,
        });
      }
      if (resolved.bridgeTarget && !options.skipRelayBroadcast) {
        notifyBridgePeersRef.current(
          'bridge:user_db_updated',
          {
            updatedAt: writeRes.db.updatedAt,
            revision: writeRes.db.revision,
            mediaId: options.mediaId,
            nasPath: options.nasPath,
            title: options.title,
            kind: options.kind,
            historyRecord: options.historyRecord,
            walEvent: options.walEvent,
          },
          { keepalive: options.keepalive, roomKey: resolved.roomKey }
        );
      }
      return writeRes;
    },
    [applyCanonicalUserDbToUi, fallbackBuffer?.user?.username, token, user?.username]
  );

  const applyServerUserDbPayload = useCallback(
    (incomingRaw: unknown) => {
      if (!incomingRaw || typeof incomingRaw !== 'object') return;
      const usernameHint =
        currentUsernameRef.current ??
        readStoredSession()?.user?.username ??
        readActiveSyncUsername();
      const normalized = normalizeUserCanonicalDatabase(incomingRaw, usernameHint);
      if (
        normalized.revision > 0 &&
        normalized.revision < lastServerUserDbRevisionRef.current
      ) {
        return;
      }
      lastServerUserDbRevisionRef.current = Math.max(
        lastServerUserDbRevisionRef.current,
        normalized.revision
      );
      hydrateLocalDeviceCachesFromUserDb(normalized);
      savedCollectionsRef.current = normalized.collections;
      setSavedCollections(normalized.collections);
      if (
        normalized.preferencesUpdatedAt &&
        Date.now() - lastLocalPreferencesWriteMsRef.current >= 1200
      ) {
        applyRemoteSyncedPreferences(
          normalized.preferences,
          normalized.preferencesUpdatedAt
        );
      }
      if (libraryItemsRef.current.length > 0) {
        const syncedWatchlist = applyUserWatchlistToItems(
          libraryItemsRef.current,
          normalized.watchlist
        );
        const syncedItems = applyBridgeHistoryRatingsToItems(
          syncedWatchlist,
          normalized.watchHistory
        );
        if (
          computeLibraryStateSignature(syncedItems) !==
          computeLibraryStateSignature(libraryItemsRef.current)
        ) {
          libraryItemsRef.current = syncedItems;
          setLibraryItems(syncedItems);
        }
      }
    },
    [applyRemoteSyncedPreferences]
  );

  const refreshServerUserDbSilently = useCallback(
    async (activeToken: string, expectedRevision?: number) => {
      if (!activeToken || isLocalFallbackToken(activeToken)) return;
      if (serverUserDbSyncInFlightRef.current) return;
      if (
        typeof expectedRevision === 'number' &&
        expectedRevision > 0 &&
        expectedRevision <= lastServerUserDbRevisionRef.current
      ) {
        return;
      }
      serverUserDbSyncInFlightRef.current = true;
      try {
        const res = await fetch('/api/nas/user-db', {
          headers: { Authorization: `Bearer ${activeToken}` },
          cache: 'no-store',
        });
        if (!res.ok) return;
        const data = (await res.json()) as UserCanonicalDatabase;
        applyServerUserDbPayload(data);
      } catch {
        // Hintergrund-Sync toleriert temporäre Lesefehler
      } finally {
        serverUserDbSyncInFlightRef.current = false;
      }
    },
    [applyServerUserDbPayload]
  );

  const loadAllNasData = useCallback(
    async (activeToken: string, options?: { silent?: boolean; watchStateOnly?: boolean }) => {
      const silent = Boolean(options?.silent);
      const watchStateOnly = Boolean(options?.watchStateOnly);
      const wasFreshLogin = justAuthenticatedLoginRef.current;
      if (wasFreshLogin) {
        justAuthenticatedLoginRef.current = false;
      }
      if (isLocalFallbackToken(activeToken)) {
        const buf = readLocalOnboardingBuffer();
        let conn = buf?.nasConnection;
        let pass = conn?.fritzPassword || conn?.secret || '';
        if (!pass) {
          const savedProfile = await hydrateSavedNasProfile().catch(() => null);
          if (savedProfile?.nasConnection) {
            const savedPass =
              savedProfile.nasConnection.fritzPassword ||
              savedProfile.nasConnection.secret ||
              '';
            if (savedPass) {
              pass = savedPass;
              conn = { ...(conn ?? {}), ...savedProfile.nasConnection };
            }
          }
        }
        const provisionedForHost =
          readLocalProvisionedBackendForHost(conn?.host || buf?.serverUrl || '') ??
          readAllLocalProvisionedBackends()[0] ??
          null;
        const targetHost =
          cleanHostOnly(conn?.host) ||
          cleanHostOnly(buf?.serverUrl) ||
          cleanHostOnly(provisionedForHost?.host) ||
          '';
        const bridgeProto = conn?.protocol ?? provisionedForHost?.protocol ?? 'fritz_upnp';
        const bridgeUseTls = bridgeProto === 'smb' ? false : Boolean(conn?.useTls);
        const bridgePort = String(
          sanitizeNasPortForProtocol(
            bridgeProto,
            conn?.port || (bridgeProto === 'smb' ? '445' : bridgeUseTls ? '443' : '80'),
            bridgeUseTls
          )
        );
        const bridgeTargetForLoad =
          targetHost && pass
            ? {
                protocol: bridgeProto,
                host: targetHost,
                port: bridgePort,
                shareOrPath: bridgeProto === 'fritz_upnp' ? 'FRITZ.NAS' : conn?.shareOrPath || '/',
                username: (conn?.username || '').trim(),
                password: pass,
                secret: pass,
                fritzPassword: pass,
                domainOrWorkgroup: conn?.domainOrWorkgroup,
                useTls: bridgeUseTls,
              }
            : null;

        const decorateBridgeItems = (items: NasMediaItem[]): NasMediaItem[] =>
          items.map((item) => {
            const fallbackCover = resolveEffectiveMediaCoverUrl(item);
            const resolvedUrl = resolvePlayableNasMediaUrl(item, bridgeTargetForLoad, activeToken);
            const inferredMime =
              item.uploadedMimeType ||
              (item.nasPath ? inferMimeTypeFromPath(item.nasPath) : undefined);
            return {
              ...item,
              coverUrl: fallbackCover,
              uploadedMimeType: inferredMime,
              mediaUrl: resolvedUrl ?? item.mediaUrl,
            };
          });

        const currentBridgeUsername = resolveCanonicalUsername(
          currentUsernameRef.current,
          buf?.user?.username,
          readStoredSession()?.user?.username
        );
        setActiveSyncUsername(currentBridgeUsername);
        const localCanonicalDb = readLocalUserCanonicalDb(currentBridgeUsername);
        if (localCanonicalDb) {
          hydrateLocalDeviceCachesFromUserDb(localCanonicalDb);
          userDbRevisionRef.current = localCanonicalDb.revision;
        }
        const rawLocalCatalog = readLocalBridgeCatalog();
        const { items: normalizedLocalCatalog, changed: localCatalogChanged } =
          groupAndNormalizeNasCatalog(rawLocalCatalog);
        const existingLocalBridgeHistory =
          localCanonicalDb && localCanonicalDb.watchHistory.length > 0
            ? localCanonicalDb.watchHistory
            : readLocalBridgeWatchHistory(currentBridgeUsername);
        const catalogWithWatchlist = localCanonicalDb
          ? applyUserWatchlistToItems(normalizedLocalCatalog, localCanonicalDb.watchlist)
          : normalizedLocalCatalog;
        const catalogWithPersistedState = applyBridgeHistoryWatchStateToItems(
          applyBridgeHistoryRatingsToItems(catalogWithWatchlist, existingLocalBridgeHistory),
          existingLocalBridgeHistory
        );
        if (localCatalogChanged || localCanonicalDb) {
          saveLocalBridgeCatalog(stripEphemeralMediaUrlForCatalog(catalogWithPersistedState));
        }
        const initialBridgeItems = decorateBridgeItems(catalogWithPersistedState);
        const initialMountPath =
          buf?.syncedBackendPath ||
          conn?.backendPath ||
          provisionedForHost?.backendPath ||
          '/EntenCenter-Backend';
        const initialCollections =
          localCanonicalDb && localCanonicalDb.revision > 0
            ? localCanonicalDb.collections
            : readScopedCollections(currentBridgeUsername);
        const cachedBridgeRecs = readBridgeRecommendationsCache(currentBridgeUsername);
        const prefsNow =
          localCanonicalDb?.preferencesUpdatedAt
            ? normalizeUserPreferences(localCanonicalDb.preferences)
            : preferencesRef.current ?? readStoredPreferences(currentBridgeUsername);
        if (localCanonicalDb?.preferencesUpdatedAt) {
          applyRemoteSyncedPreferences(
            localCanonicalDb.preferences,
            localCanonicalDb.preferencesUpdatedAt
          );
        }
        const isTvRuntime =
          typeof document !== 'undefined' && document.documentElement.dataset.isTv === 'true';
        const topVisibleSections = resolveTopVisibleHomeSections(prefsNow, isTvRuntime, 6);
        const calScopes = resolveCalendarNotificationSettings(prefsNow);
        const filmMode = prefsNow.filmNotificationMode ?? 'favorites';

        const computeAndApplyBridgeRecs = (
          recItems: NasMediaItem[],
          recCollections: NasSavedCollection[],
          recHistory?: BridgeWatchHistoryRecord[]
        ) => {
          const curPrefs = preferencesRef.current ?? prefsNow;
          const toneStyle = curPrefs.duckAssistantToneStyle;
          const openingWord = curPrefs.duckAssistantOpeningWord;
          const recSig = `${computeLibraryStateSignature(recItems)}#${recCollections.length}#${toneStyle ?? ''}#${openingWord ?? ''}`;
          if (recSig === lastBridgeRecsInputSigRef.current && recommendationsRef.current) {
            return;
          }
          lastBridgeRecsInputSigRef.current = recSig;
          const computed = buildBridgeRecommendations(
            recItems,
            recCollections,
            recHistory,
            { toneStyle, openingWord }
          );
          setRecommendations(computed);
          writeBridgeRecommendationsCache(currentBridgeUsername, computed);
        };

        libraryItemsRef.current = initialBridgeItems;
        setLibraryItems(initialBridgeItems);
        if (cachedBridgeRecs && !recommendationsRef.current) {
          setRecommendations(cachedBridgeRecs);
        } else if (
          (!recommendationsRef.current || !cachedBridgeRecs) &&
          topVisibleSections.includes('recommendations')
        ) {
          computeAndApplyBridgeRecs(
            initialBridgeItems,
            initialCollections,
            existingLocalBridgeHistory
          );
        }

        // Sichtbare Kalender/Filmstarts-Daten (z. B. Enten-Radar ganz oben) sofort synchron aus Cache hydrieren
        const cachedCalImmediate = readCachedSeriesCalendarBridge(initialBridgeItems, calScopes);
        if (cachedCalImmediate.releases.length > 0) {
          applySeriesCalendarPayload(cachedCalImmediate);
        }
        const cachedFilmsImmediate = readCachedFilmstartsBridge(initialBridgeItems, filmMode);
        if (cachedFilmsImmediate) {
          applyFilmStartsPayload(cachedFilmsImmediate);
        }

        setNasCatalogCount(initialBridgeItems.length);
        setNasMountPath(initialMountPath);
        setSavedCollections(initialCollections);
        savedCollectionsRef.current = initialCollections;
        setSyncMode(readStoredBridgeSyncMode());
        setLibraryError(null);
        setLibraryAutoRetryStatus(null);
        setLoadingData(false);

        const currentBridgeRole = userRoleRef.current ?? buf?.user?.role ?? null;
        const isBridgeAdmin = currentBridgeRole === 'admin';
        const isRadarInTopVisible = topVisibleSections.includes('duck_radar');

        const startBridgeLiveRadarFetches = () => {
          if (
            !batterySaverPauseSyncRef.current ||
            cachedCalImmediate.releases.length === 0 ||
            !hasExtendedSeriesCalendarCoverage(cachedCalImmediate.releases)
          ) {
            void fetchLiveSeriesCalendarBridge(initialBridgeItems, calScopes)
              .then((liveCal) => {
                if (liveCal.releases.length > 0) {
                  applySeriesCalendarPayload(liveCal);
                }
              })
              .catch(() => null);
          }
          if (
            !batterySaverPauseSyncRef.current ||
            !cachedFilmsImmediate ||
            !hasExtendedFilmStartsCoverage(cachedFilmsImmediate.releases)
          ) {
            setFilmStartsLoading(true);
            void fetchLiveFilmstartsBridge(initialBridgeItems, filmMode)
              .then((liveFilms) => {
                applyFilmStartsPayload(liveFilms);
              })
              .catch(() => null)
              .finally(() => setFilmStartsLoading(false));
          }
        };

        if (isRadarInTopVisible && (cachedCalImmediate.releases.length === 0 || !cachedFilmsImmediate)) {
          startBridgeLiveRadarFetches();
        }

        // Sekundäre Berechnungen (Statistiken, Enten-Empfehlungen, Verlaufssync)
        // bewusst nach dem ersten Sichtbarkeits-Paint ausführen, damit Cover & Hauptbereich zuerst laden.
        window.setTimeout(() => {
          const initialBridgeHistory = syncBridgeWatchHistoryFromItems(catalogWithPersistedState, {
            username: currentBridgeUsername,
            markMissingAsDeleted: true,
          });
          setNasStorage(buildBridgeStorageStats(initialBridgeItems, initialMountPath));
          setStatistics(buildBridgeStatistics(initialBridgeItems, initialBridgeHistory));
          computeAndApplyBridgeRecs(initialBridgeItems, initialCollections, initialBridgeHistory);

          const cachedAdminBroadcasts = readBridgeAdminBroadcasts();
          if (cachedAdminBroadcasts.length > 0) {
            applyBridgeAdminBroadcastsToNotifications(cachedAdminBroadcasts);
          }
          let nextBridgeNotifications = consolidateBridgeUnreadNasAddedNotifications();
          if (isBridgeAdmin) {
            const cachedErrorReports = readBridgeAdminErrorReports();
            if (cachedErrorReports.length > 0) {
              nextBridgeNotifications = applyBridgeErrorReportsToNotifications(cachedErrorReports);
            }
          } else {
            nextBridgeNotifications = nextBridgeNotifications.filter(
              (n) =>
                (n.triggerType !== 'media_error_report' && !n.isErrorReport) ||
                n.reportedBy === currentBridgeUsername
            );
          }
          setNotifications(nextBridgeNotifications);

          if (!(isRadarInTopVisible && (cachedCalImmediate.releases.length === 0 || !cachedFilmsImmediate))) {
            const liveFetchDelayMs =
              isRadarInTopVisible || cachedCalImmediate.releases.length === 0 || !cachedFilmsImmediate
                ? 80
                : 1100;
            window.setTimeout(startBridgeLiveRadarFetches, liveFetchDelayMs);
          }
        }, 90);

        const triggerBridgeCatalogEnrichment = (
          sourceItems: NasMediaItem[],
          backendRootPath: string
        ) => {
          if (!isBridgeAdmin || bridgeEnrichInFlightRef.current || batterySaverPauseSyncRef.current) return;
          const hasUnenriched = sourceItems.some(
            (it) =>
              it.kind !== 'image' &&
              it.kind !== 'other' &&
              ((!it.customCoverUrl && isPlaceholderCoverUrl(it.coverUrl)) ||
                !it.synopsis ||
                it.synopsis.startsWith('Beim NAS-Ordnerscan'))
          );
          if (!hasUnenriched) return;
          bridgeEnrichInFlightRef.current = true;
          void (async () => {
            try {
              const isTvEnrich = document.documentElement.dataset.isTv === 'true';
              // Kurz warten, damit sichtbare Startseiten-Cover zuerst ohne Bandbreitenkonkurrenz laden
              await new Promise((resolve) => window.setTimeout(resolve, isTvEnrich ? 2000 : 1200));
              let workingCatalog = sourceItems;
              let pendingDecorated: NasMediaItem[] | null = null;
              let lastBatchDirty = false;
              for (let batchIdx = 0; batchIdx < 12; batchIdx++) {
                if (batterySaverPauseSyncRef.current) break;
                if (document.documentElement.dataset.fullscreenPlayer === 'true') break;
                if (isTvEnrich) {
                  let waitedMs = 0;
                  while (isTvRemoteBusy(9000) && waitedMs < 24000) {
                    if (
                      batterySaverPauseSyncRef.current ||
                      document.documentElement.dataset.fullscreenPlayer === 'true'
                    ) {
                      break;
                    }
                    await new Promise((resolve) => window.setTimeout(resolve, 900));
                    waitedMs += 900;
                  }
                  if (
                    batterySaverPauseSyncRef.current ||
                    document.documentElement.dataset.fullscreenPlayer === 'true' ||
                    isTvRemoteBusy(9000)
                  ) {
                    break;
                  }
                }
                const res = await enrichNasCatalogFromInternet(workingCatalog, 24);
                const isDoneAfterBatch =
                  res.enrichedCount === 0 || res.remainingCount === 0 || batchIdx === 11;
                if (res.enrichedCount > 0) {
                  workingCatalog = groupAndNormalizeNasCatalog(res.items).items;
                  const cleanEnriched = stripEphemeralMediaUrlForCatalog(workingCatalog);
                  lastBatchDirty = true;
                  pendingDecorated = decorateBridgeItems(cleanEnriched);
                  // Batch 0 sofort sichtbar machen, danach nur noch alle 3 Batches oder beim Abschluss aktualisieren
                  if (batchIdx === 0 || batchIdx % 3 === 2 || isDoneAfterBatch) {
                    saveLocalBridgeCatalog(cleanEnriched);
                    setLibraryItems(pendingDecorated);
                    setNasCatalogCount(pendingDecorated.length);
                    pendingDecorated = null;
                    lastBatchDirty = false;
                  }
                  if (bridgeTargetForLoad && (isDoneAfterBatch || batchIdx % 3 === 2)) {
                    void writeFileToNasBridge({
                      ...bridgeTargetForLoad,
                      targetPath: `${backendRootPath.replace(/\/+$/, '')}/config/catalog.json`,
                      content: JSON.stringify(cleanEnriched),
                      contentType: 'application/json; charset=utf-8',
                    }).catch(() => null);
                  }
                }
                if (isDoneAfterBatch) {
                  break;
                }
                await new Promise((resolve) => window.setTimeout(resolve, isTvEnrich ? 1100 : 250));
              }
              if (lastBatchDirty && pendingDecorated) {
                saveLocalBridgeCatalog(stripEphemeralMediaUrlForCatalog(workingCatalog));
                setLibraryItems(pendingDecorated);
                setNasCatalogCount(pendingDecorated.length);
              }
            } catch {
              // Fehler still tolerieren
            } finally {
              bridgeEnrichInFlightRef.current = false;
            }
          })();
        };

        // IndexedDB-Katalog nachladen, falls localStorage (5 MB Limit) bei großen NAS-Beständen beschnitten wurde
        void hydrateLocalBridgeCatalogFromIndexedDb()
          .then((idbItems) => {
            if (!idbItems || idbItems.length === 0) return;
            const groupedIdb = groupAndNormalizeNasCatalog(idbItems).items;
            if (groupedIdb.length > libraryItemsRef.current.length) {
              const latestHist = readLocalBridgeWatchHistory(currentBridgeUsername);
              const syncedIdb = applyBridgeHistoryWatchStateToItems(
                applyBridgeHistoryRatingsToItems(groupedIdb, latestHist),
                latestHist
              );
              const decoratedIdb = decorateBridgeItems(syncedIdb);
              libraryItemsRef.current = decoratedIdb;
              setLibraryItems(decoratedIdb);
              setNasCatalogCount(decoratedIdb.length);
              setNasStorage(buildBridgeStorageStats(decoratedIdb, initialMountPath));
              setStatistics(buildBridgeStatistics(decoratedIdb, latestHist));
              computeAndApplyBridgeRecs(decoratedIdb, savedCollectionsRef.current, latestHist);
              triggerBridgeCatalogEnrichment(decoratedIdb, initialMountPath);
            }
          })
          .catch(() => null);

        if (bridgeTargetForLoad) {
          bridgeInitialHydrationInFlightRef.current = true;
          lastBridgeRemoteSyncAtRef.current = Date.now();
          const preferredBackend =
            buf?.syncedBackendPath ||
            conn?.backendPath ||
            provisionedForHost?.backendPath ||
            '/EntenCenter-Backend';
          const effectiveUsername =
            currentUsernameRef.current ||
            buf?.user?.username ||
            readStoredSession()?.user?.username ||
            'admin';
          void discoverAndHydrateBackendFromNasBridge({
            target: bridgeTargetForLoad,
            username: effectiveUsername,
            preferredBackendPath: preferredBackend,
          })
            .then(async (discovered) => {
              if (!discovered.found) {
                if (wasFreshLogin) {
                  const health = await probeBridgeNasHealth({
                    host: targetHost,
                    port: bridgePort,
                    scope: buf?.connectionScope === 'internet' ? 'internet' : 'lan',
                  }).catch(() => null);
                  const directCheck =
                    bridgeProto === 'fritz_upnp' || Boolean(conn?.fritzPassword)
                      ? await fritzBoxDirectLoginWithSession({
                          host: targetHost,
                          port: bridgePort,
                          useTls: bridgeUseTls,
                          username: bridgeTargetForLoad.username,
                          password: bridgeTargetForLoad.password,
                          allowLocalSelfSignedTls: true,
                          forceRefresh: false,
                          verifyBrowseTree: true,
                        }).catch(() => null)
                      : null;
                  const reachableAndAuthed =
                    directCheck !== null ? directCheck.ok : Boolean(health?.ok && health.status === 'online');
                  if (!reachableAndAuthed) {
                    abortToNasConfigLogin(
                      directCheck?.requiresAuth && !directCheck.ok
                        ? 'Die gespeicherten NAS-Anmeldeinformationen wurden abgelehnt. Bitte aktualisiere deine NAS-Daten und Anmeldedaten.'
                        : `Mit den gespeicherten NAS-Daten konnte keine Verbindung zu „${targetHost}“ hergestellt werden. Bitte überprüfe Server-Adresse, NAS-Daten und Anmeldeinformationen.`
                    );
                    return;
                  }
                }
                triggerBridgeCatalogEnrichment(initialBridgeItems, initialMountPath);
                return;
              }
              void saveActiveNasProfile({
                authMode: 'bridge',
                serverUrl: buf?.serverUrl || getNasBaseUrl(),
                connectionScope: buf?.connectionScope,
                appUsername: effectiveUsername,
                appDisplayName: buf?.user?.displayName,
                nasConnection: conn
                  ? {
                      ...conn,
                      backendPath: discovered.backendPath,
                      backendProvisioned: true,
                      storageBridgeMode: true,
                    }
                  : {
                      protocol: bridgeProto,
                      host: targetHost,
                      port: bridgePort,
                      shareOrPath: bridgeTargetForLoad.shareOrPath,
                      username: bridgeTargetForLoad.username,
                      secret: pass,
                      fritzUsername: bridgeTargetForLoad.username,
                      fritzPassword: pass,
                      useTls: bridgeUseTls,
                      backendPath: discovered.backendPath,
                      backendProvisioned: true,
                      storageBridgeMode: true,
                    },
                syncedBackendPath: discovered.backendPath,
                preserveExistingSecrets: true,
              });
              setHydratedBackendPath(discovered.backendPath);
              setNasMountPath(discovered.backendPath);
              setBridgeHealthStatus('online');
              setNasConnStatus('connected');
              setNasLastHeartbeat(new Date().toISOString());
              saveLocalProvisionedBackendFolder(
                targetHost,
                bridgeProto,
                discovered.backendPath
              );
              if (discovered.scanFolderSettings) {
                saveLocalBridgeScanSettings(discovered.scanFolderSettings);
              }
              if (discovered.pathSettings) {
                saveLocalBridgePathSettings(discovered.pathSettings);
              }
              let latestItems = initialBridgeItems;

              // 1. Kanonische Pro-Benutzer-Datenbank (users/<user>/user-db.json) + WAL laden
              const hasRemoteCatalogFile =
                Array.isArray(discovered.catalog) &&
                (discovered.catalog.length > 0 ||
                  discovered.verifiedFiles.some((vf) => vf.endsWith('/config/catalog.json')));

              let remoteUserDbRes: {
                db: UserCanonicalDatabase | null;
                raw: string | null;
                migratedFromLegacy: boolean;
              };
              if (discovered.userDb) {
                remoteUserDbRes = {
                  db: discovered.userDb,
                  raw: discovered.userDbRaw ?? JSON.stringify(discovered.userDb),
                  migratedFromLegacy: false,
                };
              } else {
                remoteUserDbRes = await readUserCanonicalDbFromBridge({
                  target: bridgeTargetForLoad,
                  backendRoot: discovered.backendPath,
                  username: effectiveUsername,
                  seedFromLegacy: true,
                  seedCatalog: hasRemoteCatalogFile ? discovered.catalog ?? null : null,
                }).catch(() => ({ db: null, raw: null, migratedFromLegacy: false }));
              }

              let walRawStartup: string | null = discovered.walRaw ?? null;
              if (!walRawStartup) {
                const walResStartup = await readFileFromNasBridge({
                  ...bridgeTargetForLoad,
                  targetPath: `${discovered.backendPath}/wal/watch-state.json`,
                }).catch(() => null);
                if (walResStartup?.ok && walResStartup.content) {
                  walRawStartup = walResStartup.content;
                }
              }
              if (walRawStartup) {
                lastBridgeWalRawRef.current = walRawStartup;
              }

              // Lokale kanonische DB nur als Basis heranziehen, wenn sie tatsächlich Daten enthält
              const existingLocalUserDb = readLocalUserCanonicalDb(effectiveUsername);
              const localBuiltDb = existingLocalUserDb
                ? existingLocalUserDb
                : buildCanonicalDbFromLocalDeviceCaches(effectiveUsername);

              let mergedCanonicalDb = remoteUserDbRes.db
                ? mergeUserCanonicalDatabases(localBuiltDb, remoteUserDbRes.db, {
                    preferLocal: false,
                  })
                : localBuiltDb;

              // Falls ein anderer Client nur über Legacy watch-history-*.json geschrieben hat, ebenfalls einmischen
              if (Array.isArray(discovered.watchHistory) && discovered.watchHistory.length > 0) {
                mergedCanonicalDb = normalizeUserCanonicalDatabase(
                  {
                    ...mergedCanonicalDb,
                    watchHistory: mergeBridgeWatchHistoryRecords(
                      discovered.watchHistory,
                      mergedCanonicalDb.watchHistory
                    ),
                  },
                  effectiveUsername
                );
              }
              if (walRawStartup) {
                const preWal = mergeBridgeWalEventsIntoHistory(
                  walRawStartup,
                  mergedCanonicalDb.watchHistory,
                  latestItems,
                  { username: effectiveUsername }
                );
                if (preWal.changed) {
                  mergedCanonicalDb = normalizeUserCanonicalDatabase(
                    { ...mergedCanonicalDb, watchHistory: preWal.history },
                    effectiveUsername
                  );
                }
              }

              if (hasRemoteCatalogFile && discovered.catalog) {
                const prevIds = new Set(rawLocalCatalog.map((it) => it.id));
                const prevPaths = new Set(
                  rawLocalCatalog
                    .flatMap((it) => [
                      it.nasPath ? normalizeNasScanComparisonPath(it.nasPath) : '',
                      ...(it.episodes ?? []).map((ep) =>
                        ep.nasPath ? normalizeNasScanComparisonPath(ep.nasPath) : ''
                      ),
                    ])
                    .filter(Boolean)
                );
                const reconciled = reconcileLocalBridgeCatalogWithRemote(
                  discovered.catalog,
                  effectiveUsername,
                  {
                    skipLocalPersist: true,
                    remoteHistory: mergedCanonicalDb.watchHistory,
                    watchlistState: mergedCanonicalDb.watchlist,
                    authoritativeRemoteCatalog: true,
                  }
                );
                if (rawLocalCatalog.length > 0) {
                  const newlySyncedItems = reconciled.filter((it) => {
                    if (!prevIds.has(it.id)) {
                      const ownPath = it.nasPath
                        ? normalizeNasScanComparisonPath(it.nasPath)
                        : '';
                      if (ownPath && prevPaths.has(ownPath)) return false;
                      return true;
                    }
                    return (it.episodes ?? []).some((ep) => {
                      const epPath = ep.nasPath
                        ? normalizeNasScanComparisonPath(ep.nasPath)
                        : '';
                      return Boolean(epPath && !prevPaths.has(epPath));
                    });
                  });
                  if (newlySyncedItems.length > 0) {
                    const updatedAlerts = notifyBridgeNewNasItems(
                      newlySyncedItems,
                      buf?.user?.fskLimit ?? 18
                    );
                    setNotifications(
                      isBridgeAdmin
                        ? updatedAlerts
                        : updatedAlerts.filter(
                            (n) =>
                              (n.triggerType !== 'media_error_report' && !n.isErrorReport) ||
                              n.reportedBy === effectiveUsername
                          )
                    );
                  }
                }
                latestItems = decorateBridgeItems(reconciled);
              }

              if (walRawStartup) {
                const postWal = mergeBridgeWalEventsIntoHistory(
                  walRawStartup,
                  mergedCanonicalDb.watchHistory,
                  latestItems,
                  { username: effectiveUsername }
                );
                if (postWal.changed) {
                  mergedCanonicalDb = normalizeUserCanonicalDatabase(
                    { ...mergedCanonicalDb, watchHistory: postWal.history },
                    effectiveUsername
                  );
                }
              }

              if (!mergedCanonicalDb.watchlist.updatedAt && latestItems.some((it) => it.inWatchlist)) {
                mergedCanonicalDb = normalizeUserCanonicalDatabase(
                  {
                    ...mergedCanonicalDb,
                    watchlist: buildUserWatchlistStateFromCatalog(
                      latestItems,
                      mergedCanonicalDb.watchlist
                    ),
                  },
                  effectiveUsername
                );
              }

              // Gesamten Zustand aus der einen kanonischen Nutzer-Datenbank auf alle UI-Bereiche anwenden
              const applied = applyCanonicalUserDbToUi(mergedCanonicalDb, {
                baseCatalog: latestItems,
                bridgeTarget: bridgeTargetForLoad,
                backendRoot: discovered.backendPath,
                activeToken,
                forcePrefs: Boolean(remoteUserDbRes.db?.preferencesUpdatedAt),
                forceFavorites: Boolean(remoteUserDbRes.db?.favorites.updatedAt),
              });
              latestItems = applied.items;
              mergedCanonicalDb = applied.db;

              const hasLocalDataToPersist = Boolean(
                remoteUserDbRes.migratedFromLegacy ||
                  (!remoteUserDbRes.db &&
                    (mergedCanonicalDb.watchHistory.length > 0 ||
                      mergedCanonicalDb.watchlist.ids.length > 0 ||
                      mergedCanonicalDb.collections.length > 0 ||
                      mergedCanonicalDb.favorites.updatedAt ||
                      mergedCanonicalDb.preferencesUpdatedAt))
              );
              if (hasLocalDataToPersist) {
                void writeUserCanonicalDbWithMergeOnNas({
                  target: bridgeTargetForLoad,
                  backendRoot: discovered.backendPath,
                  username: effectiveUsername,
                  localDb: mergedCanonicalDb,
                  mirrorLegacyFiles: false,
                })
                  .then((wRes) => {
                    if (wRes.ok) {
                      userDbRevisionRef.current = wRes.db.revision;
                      lastBridgeUserDbRawRef.current = JSON.stringify(wRes.db);
                    }
                  })
                  .catch(() => null);
              }

              setNasStorage(buildBridgeStorageStats(latestItems, discovered.backendPath));
              triggerBridgeCatalogEnrichment(latestItems, discovered.backendPath);
              window.setTimeout(() => {
                // Echte Volume-Kapazität & Admin-Mitteilungen verzögert abfragen
                void fetchNasStorageStatsBridge(bridgeTargetForLoad)
                  .then((volStats) => {
                    if (volStats) {
                      setNasStorage(buildBridgeStorageStats(latestItems, discovered.backendPath));
                    }
                  })
                  .catch(() => null);
                void readFileFromNasBridge({
                  ...bridgeTargetForLoad,
                  targetPath: `${discovered.backendPath}/config/admin-broadcasts.json`,
                })
                  .then((res) => {
                    if (!res?.ok || !res.content) return;
                    const parsed = JSON.parse(
                      res.content
                    ) as AdminBroadcastNotificationSummary[];
                    if (Array.isArray(parsed)) {
                      const saved = saveBridgeAdminBroadcasts(parsed);
                      const appliedBroadcasts = applyBridgeAdminBroadcastsToNotifications(saved);
                      setNotifications(
                        isBridgeAdmin
                          ? appliedBroadcasts
                          : appliedBroadcasts.filter(
                              (n) =>
                                (n.triggerType !== 'media_error_report' && !n.isErrorReport) ||
                                n.reportedBy === effectiveUsername
                            )
                      );
                    }
                  })
                  .catch(() => null);
                void readFileFromNasBridge({
                  ...bridgeTargetForLoad,
                  targetPath: `${discovered.backendPath}/config/admin-error-reports.json`,
                })
                  .then((res) => {
                    if (!res?.ok || !res.content) return;
                    const parsed = JSON.parse(res.content) as NasNotification[];
                    if (Array.isArray(parsed)) {
                      if (isBridgeAdmin) {
                        const savedReports = saveBridgeAdminErrorReports(parsed);
                        setNotifications(applyBridgeErrorReportsToNotifications(savedReports));
                      } else {
                        const syncedOwn = applyBridgeErrorReportsToNotifications(parsed, {
                          onlyReporterUsername: effectiveUsername,
                        });
                        setNotifications(
                          syncedOwn.filter(
                            (n) =>
                              (n.triggerType !== 'media_error_report' && !n.isErrorReport) ||
                              n.reportedBy === effectiveUsername
                          )
                        );
                      }
                    }
                  })
                  .catch(() => null);
              }, 750);

              const latestBuf = readLocalOnboardingBuffer();
              if (
                latestBuf &&
                (discovered.hasProfile || discovered.hasManifest || discovered.hasConfig)
              ) {
                const completeness = evaluateNasSetupCompleteness({
                  buffer: latestBuf,
                  overrideHost: targetHost,
                  overrideUsername: bridgeTargetForLoad.username,
                  overridePassword: bridgeTargetForLoad.password,
                  overrideBackendPath: discovered.backendPath,
                  connectionOnline: true,
                  remoteBackendVerified: true,
                });
                const wasAlreadyCompleted = Boolean(latestBuf.setupCompleted);
                const shouldAutoComplete = completeness.complete;
                if (
                  latestBuf.mode !== 'storage_bridge_active' ||
                  !latestBuf.nasSyncedAt ||
                  latestBuf.syncedBackendPath !== discovered.backendPath ||
                  (shouldAutoComplete && !latestBuf.setupCompleted)
                ) {
                  if (shouldAutoComplete) {
                    void markNasSetupCompleted({
                      buffer: latestBuf,
                      backendPath: discovered.backendPath,
                      host: targetHost,
                      username: bridgeTargetForLoad.username,
                      password: bridgeTargetForLoad.password,
                      autoCompleted: true,
                    }).then((done) => {
                      if (done.buffer) {
                        setFallbackBuffer(done.buffer);
                        setFallbackCardExpanded(false);
                        setManualSetupReopen(false);
                        setSetupChecklistMissing([]);
                        if (!wasAlreadyCompleted) {
                          setFallbackSyncNotice(
                            `Einrichtung automatisch abgeschlossen — ${targetHost} (${discovered.backendPath}) ist aktiv.`
                          );
                        }
                      }
                    });
                  } else {
                    const updatedBuf: LocalOnboardingBuffer = {
                      ...latestBuf,
                      mode: 'storage_bridge_active',
                      nasSyncedAt: latestBuf.nasSyncedAt || new Date().toISOString(),
                      syncedBackendPath: discovered.backendPath,
                      nasConnection: latestBuf.nasConnection
                        ? {
                            ...latestBuf.nasConnection,
                            backendPath: discovered.backendPath,
                            backendProvisioned: true,
                            storageBridgeMode: true,
                          }
                        : latestBuf.nasConnection,
                      updatedAt: new Date().toISOString(),
                    };
                    writeLocalOnboardingBuffer(updatedBuf);
                    setFallbackBuffer(updatedBuf);
                  }
                }
              }
            })
            .catch(() => null)
            .finally(() => {
              bridgeInitialHydrationInFlightRef.current = false;
              lastBridgeRemoteSyncAtRef.current = Date.now();
            });
        } else {
          if (wasFreshLogin && hasSavedNasConnectionData()) {
            const fallbackHost = targetHost || cleanHostOnly(getNasBaseUrl());
            const health = fallbackHost
              ? await probeBridgeNasHealth({
                  host: fallbackHost,
                  port: bridgePort,
                  scope: buf?.connectionScope === 'internet' ? 'internet' : 'lan',
                }).catch(() => null)
              : null;
            if (!health?.ok || health.status !== 'online' || !pass) {
              abortToNasConfigLogin(
                'Mit den gespeicherten NAS-Daten konnte keine Verbindung zum NAS hergestellt werden. Bitte überprüfe deine NAS-Daten und Anmeldeinformationen.'
              );
              return;
            }
          }
          bridgeInitialHydrationInFlightRef.current = false;
          triggerBridgeCatalogEnrichment(initialBridgeItems, initialMountPath);
        }
        return;
      }
      const snapshotUsername =
        currentUsernameRef.current ?? readStoredSession()?.user?.username ?? null;
      let hasWarmServerSnapshot = libraryItemsRef.current.length > 0;
      if (!silent && !hasLoadedInitialServerDataRef.current && !hasWarmServerSnapshot) {
        const snapshot = readServerViewSnapshot(snapshotUsername, activeToken);
        if (snapshot && snapshot.items.length > 0) {
          hasWarmServerSnapshot = true;
          libraryItemsRef.current = snapshot.items;
          setLibraryItems(snapshot.items);
          if (snapshot.recommendations) {
            setRecommendations(snapshot.recommendations);
          }
          if (snapshot.savedCollections.length > 0) {
            setSavedCollections(snapshot.savedCollections);
          }
          if (snapshot.calendarReleases && snapshot.calendarReleases.length > 0) {
            calendarReleasesRef.current = snapshot.calendarReleases;
            setCalendarReleases(snapshot.calendarReleases);
          }
          if (snapshot.filmStarts && snapshot.filmStarts.length > 0) {
            filmStartsRef.current = snapshot.filmStarts;
            setFilmStarts(snapshot.filmStarts);
          }
        }
      }
      if (!silent && !hasWarmServerSnapshot) {
        setLoadingData(true);
      } else if (!silent) {
        setLoadingData(false);
      }
      const headers = { Authorization: `Bearer ${activeToken}` };
      const isCurrentSession = () => lastSyncedSessionTokenRef.current === activeToken;
      const isTvRuntime =
        typeof document !== 'undefined' && document.documentElement.dataset.isTv === 'true';
      const topVisibleSections = resolveTopVisibleHomeSections(
        preferencesRef.current,
        isTvRuntime,
        6
      );
      const preloadRadarInPhase1 = !watchStateOnly && topVisibleSections.includes('duck_radar');
      try {
        // Phase 1 (Sofort): Alle für den sichtbaren Bereich nötigen Daten (inkl. Empfehlungen und Enten-Radar, falls oben angeordnet) sofort parallel laden
        const recPromise = fetch('/api/nas/recommendations', { headers, cache: 'no-store' }).catch(
          () => null
        );
        const prefPromise = watchStateOnly
          ? Promise.resolve(null)
          : fetch('/api/nas/preferences', { headers, cache: 'no-store' }).catch(() => null);
        const userDbPromise = fetch('/api/nas/user-db', { headers, cache: 'no-store' }).catch(
          () => null
        );
        void userDbPromise.then(async (userDbRes) => {
          if (!isCurrentSession() || !userDbRes || !userDbRes.ok) return;
          const userDbData = (await userDbRes.json().catch(() => null)) as
            | UserCanonicalDatabase
            | null;
          if (!isCurrentSession() || !userDbData) return;
          applyServerUserDbPayload(userDbData);
        });

        const consumeServerCalendarPromise = (calPromiseArg: Promise<Response | null>) => {
          void calPromiseArg
            .then(async (calRes) => {
              if (!isCurrentSession() || !calRes) return;
              if (!calRes.ok) {
                setCalendarError(
                  classifyNetworkError(new HttpStatusError(calRes.status), 'Serienkalender')
                );
                return;
              }
              const calData = (await calRes.json()) as SeriesCalendarResponse;
              if (!isCurrentSession()) return;
              setCalendarError(null);
              applySeriesCalendarPayload(calData);
              if (libraryItemsRef.current.length > 0) {
                writeServerViewSnapshot(currentUsernameRef.current ?? snapshotUsername, {
                  items: libraryItemsRef.current,
                  recommendations: recommendationsRef.current,
                  savedCollections: savedCollectionsRef.current,
                  calendarReleases: calendarReleasesRef.current,
                  filmStarts: filmStartsRef.current,
                });
              }
              const calAgeMs = calData.lastFetchedAt
                ? Date.now() - Date.parse(calData.lastFetchedAt)
                : Number.POSITIVE_INFINITY;
              const calNeedsExtendedRefresh =
                calData.releases.length === 0 ||
                Number.isNaN(calAgeMs) ||
                calAgeMs > 6 * 60 * 60 * 1000 ||
                !hasExtendedSeriesCalendarCoverage(calData.releases);
              if (!watchStateOnly && !batterySaverPauseSyncRef.current && calNeedsExtendedRefresh) {
                void fetch('/api/nas/calendar/refresh', {
                  method: 'POST',
                  headers,
                })
                  .then(async (refreshRes) => {
                    if (!isCurrentSession() || !refreshRes.ok) return;
                    const freshCal = (await refreshRes.json()) as SeriesCalendarResponse;
                    if (!isCurrentSession()) return;
                    setCalendarError(null);
                    applySeriesCalendarPayload(freshCal);
                  })
                  .catch(() => null);
              }
            })
            .finally(() => {
              if (isCurrentSession()) {
                setCalendarLoading(false);
              }
            });
        };

        if (preloadRadarInPhase1) {
          setCalendarLoading(true);
          const phase1CalPromise = fetchWithTimeout(
            '/api/nas/calendar',
            { headers, cache: 'no-store' },
            12000
          ).catch((err) => {
            if (isCurrentSession()) {
              setCalendarError(classifyNetworkError(err, 'Serienkalender'));
            }
            return null;
          });
          consumeServerCalendarPromise(phase1CalPromise);
          void loadFilmStarts(activeToken).then(() => {
            if (isCurrentSession() && libraryItemsRef.current.length > 0) {
              writeServerViewSnapshot(currentUsernameRef.current ?? snapshotUsername, {
                items: libraryItemsRef.current,
                recommendations: recommendationsRef.current,
                savedCollections: savedCollectionsRef.current,
                calendarReleases: calendarReleasesRef.current,
                filmStarts: filmStartsRef.current,
              });
            }
          });
        }

        if (!silent && !recommendationsRef.current) {
          setRecommendationsLoading(true);
        }
        if (!silent) {
          setLibraryAutoRetryStatus(null);
        }

        void prefPromise.then(async (prefRes) => {
          if (!isCurrentSession() || !prefRes || !prefRes.ok) return;
          const prefData = (await prefRes.json()) as UserPreferences;
          if (!isCurrentSession()) return;
          if (Date.now() - lastLocalPreferencesWriteMsRef.current >= 1500) {
            applyRemoteSyncedPreferences(prefData, prefData.updatedAt ?? null);
          }
        });

        void recPromise
          .then(async (recRes) => {
            if (!isCurrentSession() || !recRes || !recRes.ok) return;
            const recData = (await recRes.json()) as DuckRecommendationData;
            if (!isCurrentSession()) return;
            const nextRecsSig = JSON.stringify(recData);
            if (nextRecsSig !== lastServerRecsSigRef.current) {
              lastServerRecsSigRef.current = nextRecsSig;
              setRecommendations(recData);
              if (libraryItemsRef.current.length > 0) {
                writeServerViewSnapshot(currentUsernameRef.current ?? snapshotUsername, {
                  items: libraryItemsRef.current,
                  recommendations: recData,
                  savedCollections: savedCollectionsRef.current,
                  calendarReleases: calendarReleasesRef.current,
                  filmStarts: filmStartsRef.current,
                });
              }
            }
          })
          .finally(() => {
            if (!silent && isCurrentSession()) {
              setRecommendationsLoading(false);
            }
          });

        const libRes = await retryWithBackoff(
          async () => {
            const res = await fetchWithTimeout(
              `/api/nas/library${!silent ? '?sync=1' : ''}`,
              { headers, cache: 'no-store' },
              12000
            );
            if (!res.ok) {
              throw new HttpStatusError(
                res.status,
                res.status === 401
                  ? 'Anmeldung abgelaufen (Token ungültig)'
                  : `NAS-Mediathek HTTP ${res.status}`
              );
            }
            return res;
          },
          {
            contextLabel: 'Mediathek',
            shouldRetry: (classified) =>
              !wasFreshLogin &&
              classified.retryable &&
              !classified.requiresReauth &&
              classified.category !== 'offline',
            onRetryScheduled: (info) => {
              if (!silent && isCurrentSession()) {
                setLibraryAutoRetryStatus(
                  `Automatischer Wiederholungsversuch ${info.attempt}/${info.maxAttempts} in ${Math.round(info.delayMs / 1000)} Sek.…`
                );
              }
            },
          }
        );

        setLibraryError(null);
        setLibraryAutoRetryStatus(null);

        const tokenSuffix = `token=${encodeURIComponent(activeToken)}`;
        const withToken = (rawUrl?: string) => {
          if (!rawUrl) return undefined;
          const resolved = resolveNasUrl(rawUrl);
          return `${resolved}${resolved.includes('?') ? '&' : '?'}${tokenSuffix}`;
        };
        const resolveCoverWithToken = (rawUrl?: string) => {
          if (!rawUrl) return undefined;
          if (rawUrl.startsWith('/assets/')) return rawUrl;
          if (/^https?:\/\//i.test(rawUrl) && !rawUrl.includes('/api/nas/')) {
            return rawUrl;
          }
          return withToken(rawUrl);
        };

        if (libRes.ok) {
          const libData = (await libRes.json()) as { items: ServerLibraryItem[] };
          const mappedItems: NasMediaItem[] = libData.items.map((item) => {
            const resolvedCustomCover = resolveCoverWithToken(item.customCoverUrl);
            const resolvedItemCover = resolveCoverWithToken(item.coverUrl);
            const resolvedCandidates = item.coverCandidates?.map(
              (c) => resolveCoverWithToken(c) ?? c
            );
            const resolvedCover = resolveEffectiveMediaCoverUrl({
              id: item.id,
              kind: item.kind,
              coverUrl: resolvedItemCover,
              customCoverUrl: resolvedCustomCover,
              coverKey: item.coverKey,
            });
            return {
              ...item,
              coverUrl: resolvedCover,
              customCoverUrl: resolvedCustomCover,
              ...(resolvedCandidates ? { coverCandidates: resolvedCandidates } : {}),
              mediaUrl: withToken(item.mediaUrl),
              episodes: item.episodes?.map((ep) => ({
                ...ep,
                screenshotUrl:
                  resolveCoverWithToken(ep.screenshotUrl) ||
                  (ep.screenshotKey
                    ? MARCENTE_ASSETS[ep.screenshotKey as keyof typeof MARCENTE_ASSETS] ??
                      resolvedCover
                    : resolvedCover),
              })),
            };
          });
          const nextLibSig = computeLibraryStateSignature(mappedItems);
          const hadPreloadedItems = libraryItemsRef.current.length > 0;
          if (!hasLoadedInitialServerDataRef.current || nextLibSig !== lastServerLibrarySigRef.current) {
            lastServerLibrarySigRef.current = nextLibSig;
            libraryItemsRef.current = mappedItems;
            if (hadPreloadedItems) {
              startTransition(() => {
                setLibraryItems(mappedItems);
              });
            } else {
              setLibraryItems(mappedItems);
            }
          }
          hasLoadedInitialServerDataRef.current = true;
          if (!silent) {
            setLoadingData(false);
          }
          writeServerViewSnapshot(currentUsernameRef.current ?? snapshotUsername, {
            items: mappedItems,
            recommendations: recommendationsRef.current,
            savedCollections: savedCollectionsRef.current,
            calendarReleases: calendarReleasesRef.current,
            filmStarts: filmStartsRef.current,
          });

          // Sekundärer TMDB-Fetcher im Hintergrund für NAS-Einträge (nur Admin, verzögert nach Sichtbereich)
          if (
            !watchStateOnly &&
            userRoleRef.current === 'admin' &&
            !autoSecondaryEnrichSessionRef.current &&
            !batterySaverPauseSyncRef.current
          ) {
            const incompleteItems = mappedItems.filter((it) => isInternalNasMetadataIncomplete(it));
            if (incompleteItems.length > 0) {
              autoSecondaryEnrichSessionRef.current = true;
              const reqHeaders = { Authorization: `Bearer ${activeToken}` };
              window.setTimeout(() => {
                if (!isCurrentSession()) return;
                void runServerSecondaryTmdbEnrichment(reqHeaders, {
                  itemIds: incompleteItems.slice(0, 16).map((it) => it.id),
                  maxItems: 16,
                })
                  .then(async (srvRes) => {
                    if (!isCurrentSession()) return;
                    if (srvRes.updatedItems.length > 0) {
                      const updatedMap = new Map(
                        srvRes.updatedItems.map((u) => {
                          const nextCustom = resolveCoverWithToken(u.customCoverUrl);
                          const nextItemCover = resolveCoverWithToken(u.coverUrl);
                          const resolvedCover = resolveEffectiveMediaCoverUrl({
                            id: u.id,
                            kind: u.kind,
                            coverUrl: nextItemCover,
                            customCoverUrl: nextCustom,
                            coverKey: u.coverKey,
                          });
                          return [
                            u.id,
                            {
                              ...u,
                              customCoverUrl: nextCustom,
                              coverUrl: resolvedCover,
                              ...(u.coverCandidates
                                ? {
                                    coverCandidates: u.coverCandidates.map(
                                      (c) => resolveCoverWithToken(c) ?? c
                                    ),
                                  }
                                : {}),
                              mediaUrl: withToken(u.mediaUrl),
                              episodes: u.episodes?.map((ep) => ({
                                ...ep,
                                screenshotUrl:
                                  resolveCoverWithToken(ep.screenshotUrl) ||
                                  (ep.screenshotKey
                                    ? MARCENTE_ASSETS[ep.screenshotKey as keyof typeof MARCENTE_ASSETS] ??
                                      resolvedCover
                                    : resolvedCover),
                              })),
                            },
                          ];
                        })
                      );
                      setLibraryItems((prev) => prev.map((it) => updatedMap.get(it.id) ?? it));
                    } else if (!srvRes.tmdbConfigured) {
                      if (document.documentElement.dataset.isTv === 'true' && isTvRemoteBusy(4000)) {
                        let waitedMs = 0;
                        while (isTvRemoteBusy(4000) && waitedMs < 16000) {
                          await new Promise((r) => window.setTimeout(r, 600));
                          waitedMs += 600;
                        }
                      }
                      const fallbackBatch = await runSecondaryTmdbMetadataBatch(incompleteItems, {
                        maxItems: 10,
                      });
                      if (fallbackBatch.enrichedCount > 0) {
                        const fbMap = new Map(fallbackBatch.items.map((u) => [u.id, u]));
                        setLibraryItems((prev) => prev.map((it) => fbMap.get(it.id) ?? it));
                      }
                    }
                  })
                  .catch(() => null);
              }, 1400);
            }
          }
        } else if (!silent) {
          setLoadingData(false);
        }

        // Phase 2 (Nachlaufend): Nicht unmittelbar sichtbare Endpunkte nach erstem Render & Cover-Queue laden
        const startPhase2BackgroundEndpoints = () => {
          if (!isCurrentSession()) return;

          const statusPromise = fetch('/api/nas/status', { headers, cache: 'no-store' }).catch(
            () => null
          );
          if (!watchStateOnly && !preloadRadarInPhase1) {
            setCalendarLoading(true);
          }
          const statPromise = fetchWithTimeout('/api/nas/statistics', { headers, cache: 'no-store' }, 12000).catch(
            (err) => {
              if (isCurrentSession()) {
                setStatisticsError(classifyNetworkError(err, 'Statistiken'));
              }
              return null;
            }
          );
          const calPromise =
            watchStateOnly || preloadRadarInPhase1
              ? Promise.resolve(null)
              : fetchWithTimeout('/api/nas/calendar', { headers, cache: 'no-store' }, 12000).catch(
                  (err) => {
                    if (isCurrentSession()) {
                      setCalendarError(classifyNetworkError(err, 'Serienkalender'));
                    }
                    return null;
                  }
                );
          const syncPromise = watchStateOnly
            ? Promise.resolve(null)
            : fetch('/api/nas/sync/settings', { headers, cache: 'no-store' }).catch(() => null);
          const storagePromise = watchStateOnly
            ? Promise.resolve(null)
            : fetch('/api/nas/storage', { headers, cache: 'no-store' }).catch(() => null);
          const colPromise = watchStateOnly
            ? Promise.resolve(null)
            : fetch('/api/nas/collections', { headers, cache: 'no-store' }).catch(() => null);
          const connPromise = watchStateOnly
            ? Promise.resolve(null)
            : fetch('/api/nas/connection', { headers, cache: 'no-store' }).catch(() => null);
          const playlistsPromise = watchStateOnly
            ? Promise.resolve(null)
            : fetch('/api/nas/playlists', { headers, cache: 'no-store' }).catch(() => null);

          if (!silent && !preloadRadarInPhase1) {
            void loadFilmStarts(activeToken).then(() => {
              if (isCurrentSession() && libraryItemsRef.current.length > 0) {
                writeServerViewSnapshot(currentUsernameRef.current ?? snapshotUsername, {
                  items: libraryItemsRef.current,
                  recommendations: recommendationsRef.current,
                  savedCollections: savedCollectionsRef.current,
                  calendarReleases: calendarReleasesRef.current,
                  filmStarts: filmStartsRef.current,
                });
              }
            });
          }

          void statusPromise.then(async (statusRes) => {
            if (!isCurrentSession() || !statusRes || !statusRes.ok) return;
            const statusPayload = (await statusRes.json().catch(() => null)) as {
              catalogUpdatedAt?: string | null;
              historyUpdatedAt?: string | null;
              preferencesUpdatedAt?: string | null;
              favoritesUpdatedAt?: string | null;
            } | null;
            if (!isCurrentSession()) return;
            if (statusPayload?.catalogUpdatedAt) {
              lastKnownCatalogUpdatedAtRef.current = statusPayload.catalogUpdatedAt;
            }
            if (statusPayload?.historyUpdatedAt) {
              lastKnownHistoryUpdatedAtRef.current = statusPayload.historyUpdatedAt;
            }
            if (statusPayload?.preferencesUpdatedAt) {
              lastKnownPreferencesUpdatedAtRef.current = statusPayload.preferencesUpdatedAt;
            }
            if (statusPayload?.favoritesUpdatedAt) {
              lastKnownFavoritesUpdatedAtRef.current = statusPayload.favoritesUpdatedAt;
            }
          });

          void connPromise.then(async (connRes) => {
            if (!isCurrentSession() || !connRes || !connRes.ok) return;
            const connPayload = (await connRes.json().catch(() => null)) as {
              connection?: NasConnectionConfig;
            } | null;
            if (!isCurrentSession()) return;
            if (connPayload?.connection) {
              activeServerNasConnectionRef.current = connPayload.connection;
              void saveActiveNasProfile({
                authMode: 'server',
                serverUrl: getNasBaseUrl(),
                nasConnection: connPayload.connection,
                preserveExistingSecrets: true,
              });
            }
          });

          if (!watchStateOnly && !preloadRadarInPhase1) {
            consumeServerCalendarPromise(calPromise);
          }

          void statPromise.then(async (statRes) => {
            if (!isCurrentSession() || !statRes) return;
            if (!statRes.ok) {
              setStatisticsError(
                classifyNetworkError(new HttpStatusError(statRes.status), 'Statistiken')
              );
              return;
            }
            const statData = (await statRes.json()) as WatchStatistics;
            if (!isCurrentSession()) return;
            setStatisticsError(null);
            const nextStats: WatchStatistics = {
              ...statData,
              historyItems: statData.historyItems.map((entry) => ({
                ...entry,
                coverUrl: resolveEffectiveMediaCoverUrl({
                  id: entry.mediaId,
                  kind: entry.mediaType,
                  coverUrl: entry.coverUrl,
                  coverKey: entry.coverKey,
                }),
              })),
            };
            const nextStatsSig = JSON.stringify(nextStats);
            if (nextStatsSig !== lastServerStatsSigRef.current) {
              lastServerStatsSigRef.current = nextStatsSig;
              setStatistics(nextStats);
            }
          });

          void storagePromise.then(async (storageRes) => {
            if (!isCurrentSession() || !storageRes || !storageRes.ok) return;
            const storageData = (await storageRes.json()) as NasStorageStats;
            if (!isCurrentSession()) return;
            setNasStorage(storageData);
          });

          void colPromise.then(async (colRes) => {
            if (!isCurrentSession() || !colRes || !colRes.ok) return;
            const colData = (await colRes.json()) as { collections: NasSavedCollection[] };
            if (!isCurrentSession()) return;
            const nextCols = colData.collections ?? [];
            setSavedCollections(nextCols);
            if (libraryItemsRef.current.length > 0) {
              writeServerViewSnapshot(currentUsernameRef.current ?? snapshotUsername, {
                items: libraryItemsRef.current,
                recommendations: recommendationsRef.current,
                savedCollections: nextCols,
                calendarReleases: calendarReleasesRef.current,
                filmStarts: filmStartsRef.current,
              });
            }
          });

          void playlistsPromise.then(async (playlistsRes) => {
            if (!isCurrentSession() || !playlistsRes || !playlistsRes.ok) return;
            const plData = (await playlistsRes.json().catch(() => ({}))) as {
              playlists?: NasMusicPlaylist[];
            };
            if (!isCurrentSession()) return;
            if (Array.isArray(plData.playlists)) {
              setMusicPlaylists(saveLocalMusicPlaylists(plData.playlists));
            }
          });

          void syncPromise.then(async (syncRes) => {
            if (!isCurrentSession() || !syncRes || !syncRes.ok) return;
            const syncData = (await syncRes.json()) as {
              syncMode: SyncMode;
              lastScanTimestamp: string | null;
              assistantAvatarUrl?: string;
            };
            if (!isCurrentSession()) return;
            setSyncMode(syncData.syncMode);
            setLastScanTs(syncData.lastScanTimestamp);
            if (syncData.assistantAvatarUrl) {
              setAssistantAvatarUrl(resolveAssistantAvatarSrc(syncData.assistantAvatarUrl));
            }

            // Automatisches Scannen im Hintergrund ausführen, ohne das Laden der Startseite zu blockieren
            if (
              userRoleRef.current === 'admin' &&
              !autoScannedSessionRef.current &&
              syncData.syncMode !== 'manual' &&
              !batterySaverPauseSyncRef.current
            ) {
              const todayDate = new Date().toISOString().slice(0, 10);
              const lastDate = syncData.lastScanTimestamp
                ? syncData.lastScanTimestamp.slice(0, 10)
                : null;
              const shouldScan =
                syncData.syncMode === 'every_start' ||
                (syncData.syncMode === 'daily_first' && lastDate !== todayDate);

              autoScannedSessionRef.current = true;
              if (shouldScan) {
                window.setTimeout(() => {
                  if (!isCurrentSession()) return;
                  void fetch('/api/nas/sync/run', {
                    method: 'POST',
                    headers,
                  })
                    .then(async (autoRunRes) => {
                      if (!isCurrentSession() || !autoRunRes.ok) return;
                      const autoData = (await autoRunRes.json()) as {
                        lastScanTimestamp: string;
                        alerts?: NasNotification[];
                        newlyAddedCount?: number;
                        discoveredFilesCount?: number;
                        removedCount?: number;
                        removedEpisodesCount?: number;
                      };
                      setLastScanTs(autoData.lastScanTimestamp);
                      if (Array.isArray(autoData.alerts)) {
                        setNotifications(autoData.alerts);
                      }
                      if (
                        (autoData.discoveredFilesCount ?? 0) > 0 ||
                        (autoData.removedCount ?? 0) > 0 ||
                        (autoData.removedEpisodesCount ?? 0) > 0
                      ) {
                        void loadAllNasData(activeToken, { silent: true });
                      }
                    })
                    .catch(() => null);
                }, 350);
              }
            }
          });
        };

        if (silent) {
          startPhase2BackgroundEndpoints();
        } else {
          window.setTimeout(startPhase2BackgroundEndpoints, 90);
        }
      } catch (err) {
        if (wasFreshLogin) {
          const classified = classifyNetworkError(err, 'NAS-Anmeldung');
          abortToNasConfigLogin(
            classified.statusCode === 401
              ? 'Anmeldung mit den gespeicherten NAS-Daten abgelehnt. Bitte NAS-Daten und Anmeldeinformationen neu eingeben.'
              : 'Mit den gespeicherten NAS-Daten konnte keine Verbindung zum NAS hergestellt werden. Bitte NAS-Daten und Anmeldeinformationen überprüfen.'
          );
          return;
        }
        const classified = classifyNetworkError(err, 'Mediathek');
        setLibraryError(classified);
        setLibraryAutoRetryStatus(null);
        setStatisticsError((prev) => prev ?? classified);
        if (classified.category === 'offline') {
          setIsDeviceOffline(true);
        }
      } finally {
        if (!silent) {
          setLoadingData(false);
        }
      }
    },
    [
      abortToNasConfigLogin,
      applyFilmStartsPayload,
      applyRemoteSyncedPreferences,
      applySeriesCalendarPayload,
      loadFilmStarts,
    ]
  );

  const handleRetryLibraryLoad = useCallback(async () => {
    if (!token || libraryRetrying) return;
    setLibraryRetrying(true);
    setLibraryAutoRetryStatus(null);
    try {
      await loadAllNasData(token);
    } finally {
      setLibraryRetrying(false);
    }
  }, [libraryRetrying, loadAllNasData, token]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => {
      setIsDeviceOffline(false);
      setLibraryError((prev) => (prev?.category === 'offline' ? null : prev));
      setCalendarError((prev) => (prev?.category === 'offline' ? null : prev));
      setFilmStartsError((prev) => (prev?.category === 'offline' ? null : prev));
      setStatisticsError((prev) => (prev?.category === 'offline' ? null : prev));
      setDownloadsError((prev) => (prev?.category === 'offline' ? null : prev));
      if (token) {
        void loadAllNasData(token, { silent: true });
      }
    };
    const handleOffline = () => {
      setIsDeviceOffline(true);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [loadAllNasData, token]);

  const refreshRecommendationsSilently = useCallback(async () => {
    if (!token) return;
    if (isLocalFallbackToken(token)) {
      const localCat = readLocalBridgeCatalog();
      const baseCatalog =
        libraryItemsRef.current.length > 0 && libraryItemsRef.current.length >= localCat.length
          ? libraryItemsRef.current
          : localCat;
      const bridgeUsername = fallbackBuffer?.user?.username || user?.username || null;
      setRecommendations(
        buildBridgeRecommendations(
          baseCatalog,
          savedCollections,
          readLocalBridgeWatchHistory(bridgeUsername),
          {
            toneStyle: preferencesRef.current.duckAssistantToneStyle,
            openingWord: preferencesRef.current.duckAssistantOpeningWord,
          }
        )
      );
      return;
    }
    try {
      const res = await fetch('/api/nas/recommendations', {
        headers: authHeaders,
      });
      if (res.ok) {
        const data = (await res.json()) as DuckRecommendationData;
        setRecommendations(data);
      }
    } catch {
      // Stiller Hintergrund-Abgleich ohne UI-Unterbrechung
    }
  }, [token, authHeaders, savedCollections, fallbackBuffer?.user?.username, user?.username]);

  refreshRecommendationsSilentlyRef.current = refreshRecommendationsSilently;

  const handleRefreshRecommendations = useCallback(async () => {
    if (!token || recommendationsLoading) return;
    setRecommendationsLoading(true);
    try {
      if (isLocalFallbackToken(token)) {
        const localCat = readLocalBridgeCatalog();
        const baseCatalog =
          libraryItemsRef.current.length > 0 && libraryItemsRef.current.length >= localCat.length
            ? libraryItemsRef.current
            : localCat;
        const bridgeUsername = fallbackBuffer?.user?.username || user?.username || null;
        setRecommendations(
          buildBridgeRecommendations(
            baseCatalog,
            savedCollections,
            readLocalBridgeWatchHistory(bridgeUsername),
            {
              toneStyle: preferencesRef.current.duckAssistantToneStyle,
              openingWord: preferencesRef.current.duckAssistantOpeningWord,
            }
          )
        );
        return;
      }
      const res = await fetch('/api/nas/recommendations?refresh=1', {
        headers: authHeaders,
      });
      if (res.ok) {
        const data = (await res.json()) as DuckRecommendationData;
        setRecommendations(data);
      }
    } finally {
      setRecommendationsLoading(false);
    }
  }, [
    token,
    recommendationsLoading,
    authHeaders,
    savedCollections,
    fallbackBuffer?.user?.username,
    user?.username,
  ]);

  const handleAskDuck = useCallback(
    async (query: string, mode: AskDuckMode = 'auto'): Promise<AskDuckResponse> => {
      if (!token) {
        throw new Error('Bitte melde dich zuerst auf dem NAS an.');
      }
      const runBridgeFallback = (): AskDuckResponse => {
        const activeCatalog =
          libraryItems.length > 0 ? libraryItems : readLocalBridgeCatalog();
        const effectiveFsk = user?.fskLimit ?? 18;
        const result = runLocalBridgeAskDuckSearch(query, activeCatalog, mode, effectiveFsk);
        void refreshRecommendationsSilently();
        return result;
      };

      if (isLocalFallbackToken(token)) {
        return runBridgeFallback();
      }

      try {
        const res = await fetch('/api/nas/ask-duck', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...authHeaders,
          },
          body: JSON.stringify({ query, mode }),
        });
        const contentType = res.headers.get('content-type') || '';
        const rawText = await res.text();
        if (
          !contentType.toLowerCase().includes('application/json') ||
          rawText.trimStart().startsWith('<')
        ) {
          return runBridgeFallback();
        }
        const data = JSON.parse(rawText) as AskDuckResponse & { error?: string };
        if (!res.ok) {
          throw new Error(data.error || 'Die NAS-Suche konnte nicht ausgeführt werden.');
        }
        void refreshRecommendationsSilently();
        return data;
      } catch (err) {
        if (libraryItems.length > 0) {
          return runBridgeFallback();
        }
        throw err instanceof Error
          ? err
          : new Error('Die NAS-Suche konnte nicht ausgeführt werden.');
      }
    },
    [
      token,
      authHeaders,
      libraryItems,
      user?.fskLimit,
      refreshRecommendationsSilently,
    ]
  );

  const handleSaveCollection = useCallback(
    async (payload: {
      collectionType: AskDuckCollectionType;
      title: string;
      criteriaSummary: string;
      createdByPrompt: string;
      mediaIds: string[];
    }): Promise<NasSavedCollection> => {
      if (!token) {
        throw new Error('Bitte melde dich zuerst auf dem NAS an.');
      }
      if (isLocalFallbackToken(token)) {
        const { collection, collections } = addLocalBridgeCollection(payload);
        savedCollectionsRef.current = collections;
        setSavedCollections(collections);
        setRecommendations(
          buildBridgeRecommendations(
            libraryItemsRef.current.length > 0 ? libraryItemsRef.current : readLocalBridgeCatalog(),
            collections
          )
        );
        void commitCanonicalBridgeUserDb({
          preferLocalSections: ['collections'],
          mirrorLegacyFiles: true,
          mutate: (db) => {
            const nextDeleted = { ...db.collectionsDeletedIds };
            delete nextDeleted[collection.id];
            return {
              ...db,
              collections,
              collectionsDeletedIds: nextDeleted,
              collectionsUpdatedAt: new Date().toISOString(),
            };
          },
        }).catch(() => null);
        return collection;
      }
      const res = await fetch('/api/nas/collections', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify(payload),
      });
      const rawText = await res.text();
      if (rawText.trimStart().startsWith('<')) {
        const { collection, collections } = addLocalBridgeCollection(payload);
        setSavedCollections(collections);
        return collection;
      }
      const data = JSON.parse(rawText) as {
        collection?: NasSavedCollection;
        collections?: NasSavedCollection[];
        error?: string;
      };
      if (!res.ok || !data.collection) {
        throw new Error(data.error || 'Sammlung konnte nicht gespeichert werden.');
      }
      if (Array.isArray(data.collections)) {
        savedCollectionsRef.current = data.collections;
        setSavedCollections(data.collections);
      }
      void refreshRecommendationsSilently();
      return data.collection;
    },
    [
      token,
      authHeaders,
      commitCanonicalBridgeUserDb,
      refreshRecommendationsSilently,
    ]
  );

  const handleDeleteCollection = useCallback(
    async (collectionId: string) => {
      if (!token) return;
      if (isLocalFallbackToken(token)) {
        const collections = deleteLocalBridgeCollection(collectionId);
        savedCollectionsRef.current = collections;
        setSavedCollections(collections);
        setRecommendations(
          buildBridgeRecommendations(
            libraryItemsRef.current.length > 0 ? libraryItemsRef.current : readLocalBridgeCatalog(),
            collections
          )
        );
        const delTs = new Date().toISOString();
        void commitCanonicalBridgeUserDb({
          preferLocalSections: ['collections'],
          mirrorLegacyFiles: true,
          mutate: (db) => ({
            ...db,
            collections,
            collectionsDeletedIds: {
              ...db.collectionsDeletedIds,
              [collectionId]: delTs,
            },
            collectionsUpdatedAt: delTs,
          }),
        }).catch(() => null);
        return;
      }
      const res = await fetch(`/api/nas/collections/${encodeURIComponent(collectionId)}`, {
        method: 'DELETE',
        headers: authHeaders,
      });
      if (res.ok) {
        const rawText = await res.text();
        if (!rawText.trimStart().startsWith('<')) {
          const data = JSON.parse(rawText) as { collections?: NasSavedCollection[] };
          if (Array.isArray(data.collections)) {
            savedCollectionsRef.current = data.collections;
            setSavedCollections(data.collections);
          }
        }
      }
    },
    [token, authHeaders, commitCanonicalBridgeUserDb]
  );

  const handleRefreshStorageImpl = async () => {
    if (!token || storageLoading) return;
    setStorageLoading(true);
    try {
      if (isLocalFallbackToken(token)) {
        const items = readLocalBridgeCatalog();
        const activeMount =
          effectiveSyncedBackendPath ||
          fallbackBuffer?.nasConnection?.backendPath ||
          matchedProvisionedEntry?.backendPath ||
          nasMountPath ||
          '/EntenCenter-Backend';
        if (activeBridgeTarget) {
          await fetchNasStorageStatsBridge(activeBridgeTarget).catch(() => null);
          const discovered = await discoverAndHydrateBackendFromNasBridge({
            target: activeBridgeTarget,
            username: fallbackBuffer?.user?.username || user?.username || 'admin',
            preferredBackendPath: activeMount,
          }).catch(() => null);
          if (discovered?.found) {
            const bridgeUser = fallbackBuffer?.user?.username || user?.username || 'admin';
            const hasRemoteCatalogFile =
              Array.isArray(discovered.catalog) &&
              (discovered.catalog.length > 0 ||
                discovered.verifiedFiles.some((vf) => vf.endsWith('/config/catalog.json')));
            const merged =
              hasRemoteCatalogFile && discovered.catalog
                ? reconcileLocalBridgeCatalogWithRemote(discovered.catalog, bridgeUser)
                : items;
            setNasStorage(buildBridgeStorageStats(merged, discovered.backendPath));
            setNasCatalogCount(merged.length);
            setNasMountPath(discovered.backendPath);
            setHydratedBackendPath(discovered.backendPath);
            setStatistics(buildBridgeStatistics(merged));
            setRecommendations(buildBridgeRecommendations(merged, savedCollections));
            return;
          }
        }
        setNasStorage(buildBridgeStorageStats(items, activeMount));
        setNasCatalogCount(items.length);
        setStatistics(buildBridgeStatistics(items));
        setRecommendations(buildBridgeRecommendations(items, savedCollections));
        return;
      }
      const res = await fetch('/api/nas/storage', {
        headers: authHeaders,
      });
      if (res.ok) {
        const data = (await res.json()) as NasStorageStats;
        setNasStorage(data);
      }
    } finally {
      setStorageLoading(false);
    }
  };
  const handleRefreshStorageRef = useRef(handleRefreshStorageImpl);
  handleRefreshStorageRef.current = handleRefreshStorageImpl;
  const handleRefreshStorage = useCallback(() => handleRefreshStorageRef.current(), []);

  useEffect(() => {
    if (lastSyncedSessionTokenRef.current !== token) {
      lastSyncedSessionTokenRef.current = token;
      lastKnownCatalogUpdatedAtRef.current = null;
      lastKnownHistoryUpdatedAtRef.current = null;
      lastKnownPreferencesUpdatedAtRef.current = null;
      lastKnownFavoritesUpdatedAtRef.current = null;
      lastLocalFavoritesWriteMsRef.current = 0;
      lastBridgePrefsRawRef.current = null;
      lastBridgeFavoritesRawRef.current = null;
      hasLoadedInitialServerDataRef.current = false;
      lastBridgeRemoteSyncAtRef.current = 0;
    }
    if (token) {
      loadAllNasData(token);
      if (!isLocalFallbackToken(token)) {
        void refreshSharedNasCertificateFromNas().then((cert) => {
          setSharedNasCert(cert);
        });
      }
    }
  }, [token, loadAllNasData]);

  const triggerSilentServerSync = useCallback(
    (activeToken: string, watchStateOnly = false, bypassIdleGuard = false) => {
      if (!activeToken || isLocalFallbackToken(activeToken)) return;
      const isTvMode = typeof document !== 'undefined' && document.documentElement.dataset.isTv === 'true';
      const idleWindowMs = bypassIdleGuard ? 0 : isTvMode ? 4000 : 1200;
      const msSinceRemote = isTvMode
        ? Math.min(getMsSinceTvRemoteActivity(), performance.now() - lastDpadActivityMsRef.current)
        : performance.now() - lastDpadActivityMsRef.current;
      if (!bypassIdleGuard && msSinceRemote < idleWindowMs) {
        if (silentServerRefreshDeferredTimerRef.current !== null) {
          window.clearTimeout(silentServerRefreshDeferredTimerRef.current);
        }
        silentServerRefreshDeferredTimerRef.current = window.setTimeout(() => {
          silentServerRefreshDeferredTimerRef.current = null;
          triggerSilentServerSync(activeToken, watchStateOnly, false);
        }, Math.max(250, idleWindowMs + 150 - Math.round(msSinceRemote)));
        return;
      }
      if (silentServerRefreshInFlightRef.current) {
        silentServerRefreshQueuedRef.current = true;
        silentServerRefreshQueuedWatchOnlyRef.current =
          silentServerRefreshQueuedWatchOnlyRef.current && watchStateOnly;
        return;
      }
      silentServerRefreshInFlightRef.current = true;
      silentServerRefreshQueuedRef.current = false;
      silentServerRefreshQueuedWatchOnlyRef.current = true;
      void loadAllNasData(activeToken, { silent: true, watchStateOnly }).finally(() => {
        silentServerRefreshInFlightRef.current = false;
        if (silentServerRefreshQueuedRef.current) {
          const nextWatchOnly = silentServerRefreshQueuedWatchOnlyRef.current;
          silentServerRefreshQueuedRef.current = false;
          silentServerRefreshQueuedWatchOnlyRef.current = true;
          triggerSilentServerSync(activeToken, nextWatchOnly, bypassIdleGuard);
        }
      });
    },
    [loadAllNasData]
  );

  const refreshServerPreferencesSilently = useCallback(
    async (activeToken: string, expectedUpdatedAt?: string | null) => {
      if (!activeToken || isLocalFallbackToken(activeToken)) return;
      if (Date.now() - lastLocalPreferencesWriteMsRef.current < 1200) {
        if (expectedUpdatedAt) {
          lastKnownPreferencesUpdatedAtRef.current = expectedUpdatedAt;
        }
        return;
      }
      if (serverPrefsRefreshInFlightRef.current) return;
      serverPrefsRefreshInFlightRef.current = true;
      try {
        const res = await fetch('/api/nas/preferences', {
          headers: { Authorization: `Bearer ${activeToken}` },
          cache: 'no-store',
        });
        if (!res.ok) return;
        const prefData = (await res.json()) as UserPreferences;
        applyRemoteSyncedPreferences(
          prefData,
          expectedUpdatedAt ?? prefData.updatedAt ?? null
        );
      } catch {
        // Hintergrund-Sync toleriert temporäre Lesefehler
      } finally {
        serverPrefsRefreshInFlightRef.current = false;
      }
    },
    [applyRemoteSyncedPreferences]
  );

  const refreshServerFavoritesSilently = useCallback(
    async (activeToken: string, expectedUpdatedAt?: string | null) => {
      if (!activeToken || isLocalFallbackToken(activeToken)) return;
      if (Date.now() - lastLocalFavoritesWriteMsRef.current < 1200) {
        if (expectedUpdatedAt) {
          lastKnownFavoritesUpdatedAtRef.current = expectedUpdatedAt;
        }
        return;
      }
      if (serverFavoritesRefreshInFlightRef.current) return;
      serverFavoritesRefreshInFlightRef.current = true;
      const reqHeaders = { Authorization: `Bearer ${activeToken}` };
      try {
        const [calRes, filmRes, notifRes] = await Promise.all([
          fetch('/api/nas/calendar', { headers: reqHeaders, cache: 'no-store' }).catch(() => null),
          fetch('/api/nas/filmstarts', { headers: reqHeaders, cache: 'no-store' }).catch(
            () => null
          ),
          fetch('/api/nas/notifications', { headers: reqHeaders, cache: 'no-store' }).catch(
            () => null
          ),
        ]);
        if (calRes?.ok) {
          const calData = (await calRes.json()) as SeriesCalendarResponse;
          applySeriesCalendarPayload(calData);
        }
        if (filmRes?.ok) {
          const filmData = (await filmRes.json()) as FilmStartsResponse;
          applyFilmStartsPayload(filmData);
        }
        if (notifRes?.ok) {
          const notifData = (await notifRes.json()) as { alerts?: NasNotification[] };
          if (Array.isArray(notifData.alerts)) {
            setNotifications(notifData.alerts);
          }
        }
        if (expectedUpdatedAt) {
          lastKnownFavoritesUpdatedAtRef.current = expectedUpdatedAt;
        }
      } catch {
        // Hintergrund-Sync toleriert temporäre Lesefehler
      } finally {
        serverFavoritesRefreshInFlightRef.current = false;
      }
    },
    [applyFilmStartsPayload, applySeriesCalendarPayload]
  );

  const syncServerIfRevisionChanged = useCallback(
    (
      activeToken: string,
      nextCatalogTs?: string | null,
      nextHistoryTs?: string | null,
      forceRefresh = false,
      nextPreferencesTs?: string | null,
      forcePrefsRefresh = false,
      watchStateOnlyHint = false,
      bypassIdleGuard = false,
      nextFavoritesTs?: string | null,
      forceFavoritesRefresh = false,
      nextUserDbRevision?: number
    ) => {
      if (!activeToken || isLocalFallbackToken(activeToken)) return;
      const hasBaseline = hasLoadedInitialServerDataRef.current;
      const catalogChanged = Boolean(
        nextCatalogTs &&
          (hasBaseline || lastKnownCatalogUpdatedAtRef.current !== null) &&
          nextCatalogTs !== lastKnownCatalogUpdatedAtRef.current
      );
      const historyChanged = Boolean(
        nextHistoryTs &&
          (hasBaseline || lastKnownHistoryUpdatedAtRef.current !== null) &&
          nextHistoryTs !== lastKnownHistoryUpdatedAtRef.current
      );
      const prefsChanged = Boolean(
        nextPreferencesTs &&
          nextPreferencesTs !== lastKnownPreferencesUpdatedAtRef.current
      );
      const favoritesChanged = Boolean(
        nextFavoritesTs &&
          (hasBaseline || lastKnownFavoritesUpdatedAtRef.current !== null) &&
          nextFavoritesTs !== lastKnownFavoritesUpdatedAtRef.current
      );
      const userDbChanged = Boolean(
        typeof nextUserDbRevision === 'number' &&
          nextUserDbRevision > 0 &&
          nextUserDbRevision !== lastServerUserDbRevisionRef.current
      );
      if (nextCatalogTs) {
        lastKnownCatalogUpdatedAtRef.current = nextCatalogTs;
      }
      if (nextHistoryTs) {
        lastKnownHistoryUpdatedAtRef.current = nextHistoryTs;
      }
      if (nextFavoritesTs && !favoritesChanged && !forceFavoritesRefresh) {
        lastKnownFavoritesUpdatedAtRef.current = nextFavoritesTs;
      }
      if (forceRefresh || catalogChanged || historyChanged) {
        const useFastWatchSync =
          !catalogChanged && (watchStateOnlyHint || (historyChanged && !forceRefresh));
        triggerSilentServerSync(activeToken, useFastWatchSync, bypassIdleGuard);
      }
      if (forcePrefsRefresh || prefsChanged) {
        void refreshServerPreferencesSilently(activeToken, nextPreferencesTs ?? null);
      }
      if (forceFavoritesRefresh || favoritesChanged) {
        void refreshServerFavoritesSilently(activeToken, nextFavoritesTs ?? null);
      }
      if (userDbChanged || forceRefresh || forcePrefsRefresh || forceFavoritesRefresh) {
        void refreshServerUserDbSilently(activeToken, nextUserDbRevision);
        if (
          userDbChanged &&
          lastServerUserDbRevisionRef.current > 0 &&
          !catalogChanged &&
          !historyChanged &&
          !forceRefresh
        ) {
          triggerSilentServerSync(activeToken, true, bypassIdleGuard);
        }
        // A history-only push already refreshes playback/history data above.
        // Favorites have their own revision; do not reload calendar, film starts,
        // notifications and favorites for a playback-position checkpoint.
        if (
          userDbChanged &&
          !watchStateOnlyHint &&
          !favoritesChanged &&
          !forceFavoritesRefresh
        ) {
          void refreshServerFavoritesSilently(activeToken, nextFavoritesTs ?? null);
        }
      }
    },
    [
      refreshServerFavoritesSilently,
      refreshServerPreferencesSilently,
      refreshServerUserDbSilently,
      triggerSilentServerSync,
    ]
  );

  const resolveLiveBridgeTargetAndRoot = useCallback(
    async (allowProfileHydrate = false) => {
      const buf = readLocalOnboardingBuffer();
      let conn = buf?.nasConnection;
      let pass = fallbackFritzPass || conn?.fritzPassword || conn?.secret || '';
      if (!pass && allowProfileHydrate) {
        const savedProfile = await hydrateSavedNasProfile().catch(() => null);
        if (savedProfile?.nasConnection) {
          const savedPass =
            savedProfile.nasConnection.fritzPassword ||
            savedProfile.nasConnection.secret ||
            '';
          if (savedPass) {
            pass = savedPass;
            conn = { ...(conn ?? {}), ...savedProfile.nasConnection };
          }
        }
      }
      const provisioned =
        readLocalProvisionedBackendForHost(conn?.host || buf?.serverUrl || '') ??
        readAllLocalProvisionedBackends()[0] ??
        null;
      const targetHost =
        cleanHostOnly(conn?.host) ||
        cleanHostOnly(buf?.serverUrl) ||
        cleanHostOnly(provisioned?.host) ||
        effectiveBridgeHost ||
        '';
      const backendRoot = (
        hydratedBackendPath ||
        buf?.syncedBackendPath ||
        conn?.backendPath ||
        provisioned?.backendPath ||
        '/EntenCenter-Backend'
      ).replace(/\/+$/, '');
      const effectiveUsername = resolveCanonicalUsername(
        user?.username,
        currentUsernameRef.current,
        buf?.user?.username,
        readStoredSession()?.user?.username
      );
      const safeBridgeUser =
        effectiveUsername.trim().toLowerCase().replace(/[^\w.-]/g, '_') || 'admin';
      if (!targetHost || !pass) {
        return {
          bridgeTarget: activeBridgeTarget,
          backendRoot,
          effectiveUsername,
          safeBridgeUser,
          roomKey: activeBridgeTarget
            ? computeBridgeSyncRoomKey(
                activeBridgeTarget.host,
                backendRoot,
                effectiveUsername,
                activeBridgeTarget.password
              )
            : null,
        };
      }
      const bridgeProto = conn?.protocol ?? provisioned?.protocol ?? 'fritz_upnp';
      const bridgeUseTls = bridgeProto === 'smb' ? false : Boolean(conn?.useTls);
      const bridgePort = String(
        sanitizeNasPortForProtocol(
          bridgeProto,
          conn?.port || (bridgeProto === 'smb' ? '445' : bridgeUseTls ? '443' : '80'),
          bridgeUseTls
        )
      );
      const bridgeTarget = {
        protocol: bridgeProto,
        host: targetHost,
        port: bridgePort,
        shareOrPath: bridgeProto === 'fritz_upnp' ? 'FRITZ.NAS' : conn?.shareOrPath || '/',
        username: (fallbackFritzUser.trim() || conn?.username || '').trim(),
        password: pass,
        secret: pass,
        fritzPassword: pass,
        domainOrWorkgroup: conn?.domainOrWorkgroup,
        useTls: bridgeUseTls,
      };
      return {
        bridgeTarget,
        backendRoot,
        effectiveUsername,
        safeBridgeUser,
        roomKey: computeBridgeSyncRoomKey(
          bridgeTarget.host,
          backendRoot,
          effectiveUsername,
          bridgeTarget.password
        ),
      };
    },
    [
      activeBridgeTarget,
      effectiveBridgeHost,
      fallbackFritzPass,
      fallbackFritzUser,
      hydratedBackendPath,
      user?.username,
    ]
  );
  resolveLiveBridgeTargetAndRootRef.current = resolveLiveBridgeTargetAndRoot;

  const notifyBridgePeers = useCallback(
    (
      type: BridgeSyncRelayClientEvent['type'],
      payload: Omit<BridgeSyncRelayClientEvent, 'id' | 'type' | 'roomKey' | 'senderDeviceId'>,
      options?: { keepalive?: boolean; roomKey?: string | null }
    ) => {
      const roomKey = options?.roomKey || bridgeSyncRoomKeyRef.current;
      if (!roomKey) return;
      const event: BridgeSyncRelayClientEvent = {
        id: `br_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        type,
        roomKey,
        senderDeviceId: myDeviceId,
        ...payload,
      };
      if (event.updatedAt) {
        lastBridgeRelayEventTsRef.current = event.updatedAt;
      }
      const sock = bridgeSyncWsRef.current;
      if (sock && sock.readyState === WebSocket.OPEN) {
        try {
          sock.send(
            JSON.stringify({
              type: 'bridge:notify',
              roomKey,
              event,
            })
          );
        } catch {
          // HTTP-Fallback folgt direkt unten
        }
      }
      void publishBridgeSyncEventHttp(roomKey, event, {
        keepalive: Boolean(options?.keepalive),
      });
    },
    [myDeviceId]
  );
  notifyBridgePeersRef.current = notifyBridgePeers;

  const applyIncomingBridgeRelayEvent = useCallback(
    (ev: BridgeSyncRelayClientEvent) => {
      if (!ev || (ev.senderDeviceId && ev.senderDeviceId === myDeviceId)) return;
      if (ev.updatedAt) {
        lastBridgeRelayEventTsRef.current = ev.updatedAt;
      }
      if (
        ev.type === 'bridge:user_db_updated' ||
        ev.type === 'bridge:preferences_updated' ||
        ev.type === 'bridge:favorites_updated' ||
        ev.type === 'bridge:catalog_updated'
      ) {
        lastBridgeRemoteSyncAtRef.current = 0;
      }
      const buf = readLocalOnboardingBuffer();
      const effectiveUsername = resolveCanonicalUsername(
        user?.username,
        currentUsernameRef.current,
        buf?.user?.username,
        readStoredSession()?.user?.username
      );
      const localCatalog = readLocalBridgeCatalog();
      const currentItems =
        libraryItemsRef.current.length > 0
          ? libraryItemsRef.current
          : groupAndNormalizeNasCatalog(localCatalog).items;
      let mergedHistory = readLocalBridgeWatchHistory(effectiveUsername);
      let updatedFromEvent = false;

      if (ev.historyRecord && ev.historyRecord.mediaId && ev.historyRecord.title) {
        mergedHistory = mergeBridgeWatchHistoryRecords([ev.historyRecord], mergedHistory);
        updatedFromEvent = true;
      } else if (ev.walEvent && ev.walEvent.mediaId) {
        const walApplied = mergeBridgeWalEventsIntoHistory(
          JSON.stringify([ev.walEvent]),
          mergedHistory,
          currentItems,
          { username: effectiveUsername }
        );
        if (walApplied.changed) {
          mergedHistory = walApplied.history;
          updatedFromEvent = true;
        }
      }

      if (updatedFromEvent) {
        const savedHist = saveLocalBridgeWatchHistory(mergedHistory, effectiveUsername);
        const curDb = buildCanonicalDbFromLocalDeviceCaches(effectiveUsername);
        const nextDb = normalizeUserCanonicalDatabase(
          {
            ...curDb,
            watchHistory: savedHist,
            watchHistoryUpdatedAt: ev.updatedAt || new Date().toISOString(),
          },
          effectiveUsername
        );
        applyCanonicalUserDbToUi(nextDb, {
          baseCatalog: currentItems,
          bridgeTarget: activeBridgeTarget,
          activeToken: token ?? undefined,
        });
      }
    },
    [activeBridgeTarget, applyCanonicalUserDbToUi, myDeviceId, token, user?.username]
  );

  const syncBridgeCatalogAndHistoryFromRemote = useCallback(
    async (force = false) => {
      if (!token || !isLocalFallbackToken(token) || batterySaverPauseSyncRef.current) return;
      if (bridgeInitialHydrationInFlightRef.current) return;
      const nowMs = Date.now();
      if (!force && nowMs - lastBridgeRemoteSyncAtRef.current < 2500) return;
      const isTvMode = typeof document !== 'undefined' && document.documentElement.dataset.isTv === 'true';
      if (
        !force &&
        (isTvMode
          ? isTvRemoteBusy(6000)
          : performance.now() - lastDpadActivityMsRef.current < 1500)
      ) {
        return;
      }
      if (bridgeRemoteSyncInFlightRef.current) return;

      const resolved = await resolveLiveBridgeTargetAndRoot(true);
      const { bridgeTarget, backendRoot, effectiveUsername } = resolved;
      if (!bridgeTarget) return;

      bridgeRemoteSyncInFlightRef.current = true;
      lastBridgeRemoteSyncAtRef.current = nowMs;
      try {
        const [catRes, remoteUserDbRes, walRes] = await Promise.all([
          readFileFromNasBridge({
            ...bridgeTarget,
            targetPath: `${backendRoot}/config/catalog.json`,
          }).catch(() => null),
          readUserCanonicalDbFromBridge({
            target: bridgeTarget,
            backendRoot,
            username: effectiveUsername,
            seedFromLegacy: true,
          }).catch(() => ({
            db: null,
            raw: null,
            migratedFromLegacy: false,
            prefRaw: null,
            favRaw: null,
            histRaw: null,
          })),
          readFileFromNasBridge({
            ...bridgeTarget,
            targetPath: `${backendRoot}/wal/watch-state.json`,
          }).catch(() => null),
        ]);

        const catRaw = catRes?.ok && catRes.content ? catRes.content : null;
        const walRaw = walRes?.ok && walRes.content ? walRes.content : null;
        const userDbRaw = remoteUserDbRes.raw ?? null;

        const catChanged = catRaw !== null && catRaw !== lastBridgeCatalogRawRef.current;
        const walChanged = walRaw !== null && walRaw !== lastBridgeWalRawRef.current;
        const userDbChanged =
          (userDbRaw !== null && userDbRaw !== lastBridgeUserDbRawRef.current) ||
          remoteUserDbRes.migratedFromLegacy;

        if (!catChanged && !walChanged && !userDbChanged && !force) {
          return;
        }
        if (
          !catChanged &&
          !walChanged &&
          !userDbChanged &&
          lastBridgeUserDbRawRef.current !== null &&
          lastBridgeCatalogRawRef.current !== null
        ) {
          return;
        }

        if (catRaw !== null) {
          lastBridgeCatalogRawRef.current = catRaw;
        }
        if (walRaw !== null) {
          lastBridgeWalRawRef.current = walRaw;
        }
        if (userDbRaw !== null) {
          lastBridgeUserDbRawRef.current = userDbRaw;
        }

        const preferLocalSections: CanonicalDbSectionName[] = [];
        if (Date.now() - lastLocalPreferencesWriteMsRef.current < 2500) {
          preferLocalSections.push('preferences');
        }
        if (Date.now() - lastLocalFavoritesWriteMsRef.current < 2500) {
          preferLocalSections.push('favorites');
        }

        const localDb = buildCanonicalDbFromLocalDeviceCaches(effectiveUsername);
        let mergedDb = remoteUserDbRes.db
          ? mergeUserCanonicalDatabases(localDb, remoteUserDbRes.db, {
              preferLocalSections,
            })
          : localDb;

        let workingItems = groupAndNormalizeNasCatalog(readLocalBridgeCatalog()).items;
        if (catRaw) {
          try {
            const parsedCatalog = JSON.parse(catRaw) as NasMediaItem[];
            if (Array.isArray(parsedCatalog)) {
              workingItems = reconcileLocalBridgeCatalogWithRemote(
                parsedCatalog,
                effectiveUsername,
                {
                  skipLocalPersist: true,
                  remoteHistory: mergedDb.watchHistory,
                  watchlistState: mergedDb.watchlist,
                  authoritativeRemoteCatalog: true,
                }
              );
            }
          } catch {
            // Ungültigen Remote-Katalog ignorieren
          }
        }

        if (walRaw) {
          const walApplied = mergeBridgeWalEventsIntoHistory(
            walRaw,
            mergedDb.watchHistory,
            workingItems,
            { username: effectiveUsername }
          );
          if (walApplied.changed) {
            mergedDb = normalizeUserCanonicalDatabase(
              { ...mergedDb, watchHistory: walApplied.history },
              effectiveUsername
            );
          }
        }

        const applied = applyCanonicalUserDbToUi(mergedDb, {
          baseCatalog: workingItems,
          bridgeTarget,
          backendRoot,
          activeToken: token,
          forcePrefs:
            Boolean(remoteUserDbRes.db?.preferencesUpdatedAt) &&
            !preferLocalSections.includes('preferences'),
          forceFavorites:
            Boolean(remoteUserDbRes.db?.favorites.updatedAt) &&
            !preferLocalSections.includes('favorites'),
        });

        const needsWriteBack =
          remoteUserDbRes.migratedFromLegacy ||
          (!remoteUserDbRes.db &&
            (applied.db.watchHistory.length > 0 ||
              applied.db.watchlist.ids.length > 0 ||
              applied.db.collections.length > 0 ||
              Boolean(applied.db.favorites.updatedAt) ||
              Boolean(applied.db.preferencesUpdatedAt)));
        if (needsWriteBack) {
          void writeUserCanonicalDbWithMergeOnNas({
            target: bridgeTarget,
            backendRoot,
            username: effectiveUsername,
            localDb: applied.db,
            preferLocalSections,
            mirrorLegacyFiles: false,
          })
            .then((wRes) => {
              if (wRes.ok) {
                userDbRevisionRef.current = wRes.db.revision;
                lastBridgeUserDbRawRef.current = JSON.stringify(wRes.db);
              }
            })
            .catch(() => null);
        }
      } catch {
        // Hintergrund-Sync toleriert temporäre Lesefehler
      } finally {
        bridgeRemoteSyncInFlightRef.current = false;
      }
    },
    [
      token,
      resolveLiveBridgeTargetAndRoot,
      applyCanonicalUserDbToUi,
    ]
  );

  // Echtzeit-NAS-Verbindungsüberwachung (WebSocket + automatischer Polling-Fallback)
  const pollNasStatusOnce = useCallback(
    async (activeToken: string, bypassIdleGuard = false): Promise<boolean> => {
      const startMs = performance.now();
      try {
        const res = await fetch('/api/nas/status', {
          headers: { Authorization: `Bearer ${activeToken}` },
          cache: 'no-store',
        });
        if (!res.ok) {
          setNasLatencyMs(null);
          setNasConnStatus('offline');
          return false;
        }
        const data = (await res.json()) as {
          status?: string;
          mountPath?: string;
          catalogCount?: number;
          lastScanTimestamp?: string | null;
          catalogUpdatedAt?: string | null;
          historyUpdatedAt?: string | null;
          preferencesUpdatedAt?: string | null;
          favoritesUpdatedAt?: string | null;
          userDbRevision?: number;
          assistantAvatarUrl?: string;
          smartHomeState?: SmartHomeRemoteState;
          serverTime?: string;
        };
        const rtt = Math.max(1, Math.round(performance.now() - startMs));
        updateNasLatency(rtt);
        setNasTransport('polling');
        setNasConnStatus(data.status === 'online' ? 'connected' : 'reconnecting');
        if (data.mountPath) setNasMountPath(data.mountPath);
        if (typeof data.catalogCount === 'number') setNasCatalogCount(data.catalogCount);
        if (data.lastScanTimestamp) setLastScanTs(data.lastScanTimestamp);
        if (data.assistantAvatarUrl) setAssistantAvatarUrl(resolveAssistantAvatarSrc(data.assistantAvatarUrl));
        if (data.smartHomeState) updateSmartHomeStateIfChanged(data.smartHomeState);
        const nextHb = data.serverTime ?? new Date().toISOString();
        nasLastHeartbeatRef.current = nextHb;
        if (nasStatusMenuOpenRef.current) {
          setNasLastHeartbeat(nextHb);
        }
        syncServerIfRevisionChanged(
          activeToken,
          data.catalogUpdatedAt,
          data.historyUpdatedAt,
          false,
          data.preferencesUpdatedAt,
          false,
          false,
          bypassIdleGuard,
          data.favoritesUpdatedAt,
          false,
          data.userDbRevision
        );
        return true;
      } catch {
        setNasConnStatus('offline');
        return false;
      }
    },
    [syncServerIfRevisionChanged, updateSmartHomeStateIfChanged]
  );

  const handleWakeNasDevice = useCallback(
    async (silent = false): Promise<boolean> => {
      const targetHost =
        effectiveBridgeHost ||
        cleanHostOnly(nasDeepDiagTarget) ||
        cleanHostOnly(getEffectiveNasOrigin()) ||
        'fritz.box';
      if (!targetHost) return false;
      if (!silent) {
        setNasWakeBusy(true);
        setNasWakeFeedback(null);
      }
      setBridgeHealthStatus('waking');
      try {
        const wakeRes = await wakeNasFromSleep({
          host: targetHost,
          username:
            fallbackFritzUser.trim() || fallbackBuffer?.nasConnection?.username || '',
          password:
            fallbackFritzPass ||
            fallbackBuffer?.nasConnection?.fritzPassword ||
            fallbackBuffer?.nasConnection?.secret ||
            fallbackBuffer?.user.password ||
            '',
          macAddress: nasMacInput.trim() || readSavedNasMacAddress(targetHost) || null,
          useTls: fallbackBuffer?.nasConnection?.useTls,
          scope: fallbackBuffer?.connectionScope === 'internet' ? 'internet' : 'lan',
        });
        if (wakeRes.discoveredMac) {
          saveNasMacAddress(targetHost, wakeRes.discoveredMac);
          setNasMacInput(wakeRes.discoveredMac);
        }
        setNasWakeFeedback(wakeRes.message);
        if (wakeRes.ok) {
          setBridgeHealthStatus('online');
          setNasConnStatus('connected');
          setNasLatencyMs(wakeRes.latencyMs ?? null);
          setBridgeTransportLabel(
            wakeRes.transportLabel ||
              (wakeRes.fritzWebReady ? 'FRITZ!NAS Direkt (Storage-Bridge)' : 'NAS Storage-Bridge')
          );
          const mount =
            fallbackBuffer?.nasConnection?.backendPath || matchedProvisionedEntry?.backendPath;
          if (mount) setNasMountPath(mount);
          setNasLastHeartbeat(new Date().toISOString());
          return true;
        }
        setBridgeHealthStatus(wakeRes.status === 'waking' ? 'waking' : 'sleeping');
        setNasConnStatus('offline');
        return false;
      } finally {
        if (!silent) {
          setNasWakeBusy(false);
        }
      }
    },
    [
      effectiveBridgeHost,
      fallbackBuffer,
      fallbackFritzPass,
      fallbackFritzUser,
      matchedProvisionedEntry?.backendPath,
      nasDeepDiagTarget,
      nasMacInput,
    ]
  );

  const probeBridgeStatusOnce = useCallback(
    async (allowAutoWake = true): Promise<boolean> => {
      const targetHost =
        effectiveBridgeHost || cleanHostOnly(nasDeepDiagTarget);
      if (!targetHost) {
        setBridgeHealthStatus('unknown');
        setNasConnStatus('offline');
        setNasLatencyMs(null);
        return false;
      }
      const health = await probeBridgeNasHealth({
        host: targetHost,
        port: fallbackBuffer?.nasConnection?.port,
        scope: fallbackBuffer?.connectionScope === 'internet' ? 'internet' : 'lan',
      }).catch(() => null);

      if (health?.discoveredMac) {
        saveNasMacAddress(targetHost, health.discoveredMac);
        setNasMacInput((prev) => prev || health.discoveredMac || '');
      }

      if (health?.ok && health.status === 'online') {
        setBridgeHealthStatus('online');
        setNasConnStatus('connected');
        setNasLatencyMs(health.latencyMs ?? null);
        setBridgeTransportLabel(
          health.transportLabel ||
            (health.fritzDetected ? 'FRITZ!NAS Direkt (SMB :445 + Web)' : 'Storage-Bridge Direkt')
        );
        const mount =
          fallbackBuffer?.nasConnection?.backendPath || matchedProvisionedEntry?.backendPath;
        if (mount) setNasMountPath(mount);
        setNasLastHeartbeat(new Date().toISOString());
        return true;
      }

      if (allowAutoWake && Date.now() - autoWakeLastAttemptRef.current > 45000) {
        autoWakeLastAttemptRef.current = Date.now();
        const woke = await handleWakeNasDevice(true);
        if (woke) return true;
      }

      setBridgeHealthStatus('sleeping');
      setNasConnStatus('offline');
      setNasLatencyMs(null);
      return false;
    },
    [
      effectiveBridgeHost,
      fallbackBuffer?.connectionScope,
      fallbackBuffer?.nasConnection?.backendPath,
      fallbackBuffer?.nasConnection?.port,
      handleWakeNasDevice,
      matchedProvisionedEntry?.backendPath,
      nasDeepDiagTarget,
    ]
  );

  useEffect(() => {
    if (!token) {
      wsRef.current?.close();
      wsRef.current = null;
      setNasConnStatus('offline');
      setNasLatencyMs(null);
      return;
    }

    if (isLocalFallbackToken(token)) {
      wsRef.current?.close();
      wsRef.current = null;
      const knownMount =
        fallbackBuffer?.nasConnection?.backendPath || matchedProvisionedEntry?.backendPath;
      if (knownMount) {
        setNasMountPath(knownMount);
      }
      if (!effectiveBridgeHost) {
        bridgeSyncWsRef.current?.close();
        bridgeSyncWsRef.current = null;
        bridgeSyncRoomKeyRef.current = null;
        setNasConnStatus('offline');
        setNasLatencyMs(null);
        return;
      }
      let disposedBridge = false;
      let bridgeTimer: number | null = null;
      let bridgeWsReconnectTimer: number | null = null;
      let bridgeWsPingTimer: number | null = null;
      let bridgeWsAttempt = 0;

      const clearBridgeWsTimers = () => {
        if (bridgeWsReconnectTimer !== null) {
          window.clearTimeout(bridgeWsReconnectTimer);
          bridgeWsReconnectTimer = null;
        }
        if (bridgeWsPingTimer !== null) {
          window.clearTimeout(bridgeWsPingTimer);
          bridgeWsPingTimer = null;
        }
      };

      const fetchMissedBridgeRelayEvents = async () => {
        const roomKey = bridgeSyncRoomKeyRef.current;
        if (!roomKey || disposedBridge) return;
        try {
          const url = resolveNasUrl(
            `/api/nas/bridge-sync/events?roomKey=${encodeURIComponent(roomKey)}&deviceId=${encodeURIComponent(myDeviceId)}&sinceTs=${encodeURIComponent(lastBridgeRelayEventTsRef.current)}`
          );
          const res = await fetch(url, { cache: 'no-store' });
          if (!res.ok) return;
          const payload = (await res.json()) as { events?: BridgeSyncRelayClientEvent[] };
          if (Array.isArray(payload.events) && payload.events.length > 0) {
            for (const ev of payload.events) {
              applyIncomingBridgeRelayEvent(ev);
            }
            void syncBridgeCatalogAndHistoryFromRemote(true);
          }
        } catch {
          // HTTP-Relay-Fallback toleriert offline/Server-Bridge-Pause
        }
      };

      const connectBridgeSyncWebSocket = async () => {
        if (disposedBridge) return;
        const resolved = await resolveLiveBridgeTargetAndRoot(true);
        if (disposedBridge || !resolved.roomKey) return;
        const roomKey = resolved.roomKey;
        bridgeSyncRoomKeyRef.current = roomKey;
        if (
          bridgeSyncWsRef.current &&
          (bridgeSyncWsRef.current.readyState === WebSocket.OPEN ||
            bridgeSyncWsRef.current.readyState === WebSocket.CONNECTING)
        ) {
          return;
        }
        clearBridgeWsTimers();
        let socket: WebSocket;
        try {
          const wsUrl = resolveNasWsUrl(
            `/ws/bridge-sync?roomKey=${encodeURIComponent(roomKey)}&deviceId=${encodeURIComponent(myDeviceId)}&sinceTs=${encodeURIComponent(lastBridgeRelayEventTsRef.current)}`
          );
          socket = new WebSocket(wsUrl);
          bridgeSyncWsRef.current = socket;
        } catch {
          return;
        }

        const scheduleBridgePing = () => {
          if (disposedBridge) return;
          if (bridgeWsPingTimer !== null) window.clearTimeout(bridgeWsPingTimer);
          const pingMs = batterySaverReducePollingRef.current ? 60000 : 25000;
          bridgeWsPingTimer = window.setTimeout(() => {
            if (!disposedBridge && socket.readyState === WebSocket.OPEN) {
              socket.send(JSON.stringify({ type: 'ping', clientTs: performance.now() }));
              scheduleBridgePing();
            }
          }, pingMs);
        };

        socket.onopen = () => {
          if (disposedBridge) {
            socket.close();
            return;
          }
          bridgeWsAttempt = 0;
          try {
            socket.send(
              JSON.stringify({
                type: 'bridge:register',
                roomKey,
                deviceId: myDeviceId,
                sinceTs: lastBridgeRelayEventTsRef.current,
              })
            );
          } catch {
            // ignore
          }
          scheduleBridgePing();
          void fetchMissedBridgeRelayEvents();
          if (
            !bridgeInitialHydrationInFlightRef.current &&
            Date.now() - lastBridgeRemoteSyncAtRef.current >= 4500
          ) {
            void syncBridgeCatalogAndHistoryFromRemote(false);
          }
        };

        socket.onmessage = (event) => {
          if (disposedBridge) return;
          try {
            const msg = JSON.parse(String(event.data)) as {
              type?: string;
              event?: BridgeSyncRelayClientEvent;
            };
            if (msg.type === 'bridge:event' && msg.event) {
              applyIncomingBridgeRelayEvent(msg.event);
              void syncBridgeCatalogAndHistoryFromRemote(true);
            }
          } catch {
            // ignore invalid WS payload
          }
        };

        const scheduleBridgeWsReconnect = () => {
          clearBridgeWsTimers();
          if (disposedBridge) return;
          if (bridgeSyncWsRef.current === socket) {
            bridgeSyncWsRef.current = null;
          }
          const delayMs = Math.min(20000, 1500 * Math.pow(1.6, bridgeWsAttempt));
          bridgeWsAttempt = Math.min(bridgeWsAttempt + 1, 6);
          bridgeWsReconnectTimer = window.setTimeout(() => {
            if (!disposedBridge && document.visibilityState !== 'hidden') {
              void connectBridgeSyncWebSocket();
            }
          }, delayMs);
        };

        socket.onclose = scheduleBridgeWsReconnect;
        socket.onerror = () => {
          try {
            socket.close();
          } catch {
            // ignore
          }
        };
      };

      const runCheck = () => {
        if (disposedBridge || document.visibilityState === 'hidden') return;
        if (document.documentElement.dataset.fullscreenPlayer === 'true') return;
        if (document.documentElement.dataset.isTv === 'true' && isTvRemoteBusy(6000)) {
          return;
        }
        const bridgeWsOpen = bridgeSyncWsRef.current?.readyState === WebSocket.OPEN;
        if (!bridgeWsOpen) {
          void fetchMissedBridgeRelayEvents();
        }
        const syncReconcileMinGapMs = bridgeWsOpen ? 180000 : 45000;
        void probeBridgeStatusOnce(true).then((online) => {
          if (
            online &&
            !disposedBridge &&
            document.documentElement.dataset.fullscreenPlayer !== 'true' &&
            Date.now() - lastBridgeRemoteSyncAtRef.current >= syncReconcileMinGapMs
          ) {
            void syncBridgeCatalogAndHistoryFromRemote(false);
          }
        });
      };
      const triggerBridgeResumeSync = (forceSync: boolean) => {
        if (disposedBridge) return;
        const now = Date.now();
        if (now - lastResumeSyncAtMsRef.current < 1500) {
          return;
        }
        lastResumeSyncAtMsRef.current = now;
        lastHiddenAtMsRef.current = null;
        lastWindowBlurAtMsRef.current = null;
        if (bridgeTimer === null) {
          scheduleBridgeCheck();
        }
        if (!bridgeSyncWsRef.current || bridgeSyncWsRef.current.readyState === WebSocket.CLOSED) {
          bridgeWsAttempt = 0;
          void connectBridgeSyncWebSocket();
        }
        void fetchMissedBridgeRelayEvents();
        void syncBridgeCatalogAndHistoryFromRemote(forceSync);
        void probeBridgeStatusOnce(true);
      };
      const handleBridgeResume = () => {
        if (disposedBridge) return;
        if (document.visibilityState === 'hidden') {
          lastHiddenAtMsRef.current = Date.now();
          if (bridgeTimer !== null) {
            window.clearTimeout(bridgeTimer);
            bridgeTimer = null;
          }
          return;
        }
        triggerBridgeResumeSync(true);
      };
      const handleBridgeWindowBlur = () => {
        lastWindowBlurAtMsRef.current = Date.now();
      };
      const handleBridgeWindowFocus = () => {
        if (disposedBridge || document.visibilityState === 'hidden') return;
        const now = Date.now();
        const blurDurationMs =
          lastWindowBlurAtMsRef.current !== null ? now - lastWindowBlurAtMsRef.current : 0;
        const wasHidden = lastHiddenAtMsRef.current !== null;
        lastWindowBlurAtMsRef.current = null;
        if (!wasHidden && blurDurationMs < 1500 && now - lastResumeSyncAtMsRef.current < 15000) {
          return;
        }
        triggerBridgeResumeSync(wasHidden || blurDurationMs > 1500);
      };
      const handleBridgeLifecycle = (ev: Event) => {
        const detail = (ev as CustomEvent<{ phase?: string }>).detail;
        if (detail?.phase === 'background') {
          lastHiddenAtMsRef.current = Date.now();
          return;
        }
        if (detail?.phase === 'foreground') {
          triggerBridgeResumeSync(true);
        }
      };
      const scheduleBridgeCheck = () => {
        if (disposedBridge || bridgeTimer !== null || document.visibilityState === 'hidden') return;
        const isTvPoll = document.documentElement.dataset.isTv === 'true';
        const intervalMs = batterySaverReducePollingRef.current
          ? isTvPoll
            ? 120000
            : 90000
          : isTvPoll
            ? 45000
            : 20000;
        bridgeTimer = window.setTimeout(() => {
          bridgeTimer = null;
          if (disposedBridge || document.visibilityState === 'hidden') return;
          if (document.documentElement.dataset.isTv === 'true' && isTvRemoteBusy(5000)) {
            scheduleBridgeCheck();
            return;
          }
          runCheck();
          scheduleBridgeCheck();
        }, intervalMs);
      };
      void connectBridgeSyncWebSocket();
      const initialRunCheckTimer = window.setTimeout(() => {
        if (!disposedBridge && !bridgeInitialHydrationInFlightRef.current) {
          runCheck();
        }
      }, 4500);
      scheduleBridgeCheck();
      document.addEventListener('visibilitychange', handleBridgeResume);
      window.addEventListener('blur', handleBridgeWindowBlur);
      window.addEventListener('focus', handleBridgeWindowFocus);
      window.addEventListener('pageshow', handleBridgeResume);
      window.addEventListener('online', handleBridgeResume);
      window.addEventListener('entencenter-app-lifecycle', handleBridgeLifecycle);
      return () => {
        disposedBridge = true;
        window.clearTimeout(initialRunCheckTimer);
        if (bridgeTimer !== null) window.clearTimeout(bridgeTimer);
        clearBridgeWsTimers();
        if (bridgeSyncWsRef.current) {
          bridgeSyncWsRef.current.close();
          bridgeSyncWsRef.current = null;
        }
        document.removeEventListener('visibilitychange', handleBridgeResume);
        window.removeEventListener('blur', handleBridgeWindowBlur);
        window.removeEventListener('focus', handleBridgeWindowFocus);
        window.removeEventListener('pageshow', handleBridgeResume);
        window.removeEventListener('online', handleBridgeResume);
        window.removeEventListener('entencenter-app-lifecycle', handleBridgeLifecycle);
      };
    }

    bridgeSyncWsRef.current?.close();
    bridgeSyncWsRef.current = null;
    bridgeSyncRoomKeyRef.current = null;

    let disposed = false;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;
    let pollingTimer: number | null = null;
    let retryAttempt = 0;

    const clearTimers = () => {
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (pingTimer !== null) {
        window.clearTimeout(pingTimer);
        pingTimer = null;
      }
      if (pollingTimer !== null) {
        window.clearTimeout(pollingTimer);
        pollingTimer = null;
      }
    };

    const startPollingFallback = () => {
      if (disposed || pollingTimer !== null || document.visibilityState === 'hidden') return;
      void pollNasStatusOnce(token);
      const scheduleNextPoll = () => {
        if (disposed || document.visibilityState === 'hidden') return;
        const isTvPoll = document.documentElement.dataset.isTv === 'true';
        const pollMs = batterySaverReducePollingRef.current
          ? isTvPoll
            ? 90000
            : 75000
          : isTvPoll
            ? 25000
            : 10000;
        pollingTimer = window.setTimeout(() => {
          pollingTimer = null;
          if (disposed || document.visibilityState === 'hidden') return;
          if (document.documentElement.dataset.fullscreenPlayer === 'true') {
            scheduleNextPoll();
            return;
          }
          if (document.documentElement.dataset.isTv === 'true' && isTvRemoteBusy(5000)) {
            scheduleNextPoll();
            return;
          }
          void pollNasStatusOnce(token);
          scheduleNextPoll();
        }, pollMs);
      };
      scheduleNextPoll();
    };

    const connectWebSocket = () => {
      if (disposed) return;
      setNasConnStatus((prev) => (prev === 'connected' ? 'connected' : 'connecting'));

      const wsUrl = resolveNasWsUrl(`/ws/nas-status?token=${encodeURIComponent(token)}`);

      let socket: WebSocket;
      try {
        socket = new WebSocket(wsUrl);
      } catch {
        startPollingFallback();
        return;
      }
      wsRef.current = socket;

      socket.onopen = () => {
        if (disposed) {
          socket.close();
          return;
        }
        retryAttempt = 0;
        if (pollingTimer !== null) {
          window.clearTimeout(pollingTimer);
          pollingTimer = null;
        }
        setNasTransport('websocket');
        setNasConnStatus('connected');

        const sendPing = () => {
          if (
            document.visibilityState !== 'hidden' &&
            document.documentElement.dataset.fullscreenPlayer !== 'true' &&
            socket.readyState === WebSocket.OPEN
          ) {
            socket.send(JSON.stringify({ type: 'ping', clientTs: performance.now() }));
          }
        };

        const scheduleNextPing = () => {
          if (
            disposed ||
            pingTimer !== null ||
            socket.readyState !== WebSocket.OPEN ||
            document.visibilityState === 'hidden'
          ) {
            return;
          }
          const pingMs = batterySaverReducePollingRef.current ? 60000 : 25000;
          pingTimer = window.setTimeout(() => {
            pingTimer = null;
            if (disposed || document.visibilityState === 'hidden') return;
            sendPing();
            scheduleNextPing();
          }, pingMs);
        };

        sendPing();
        if (pingTimer !== null) {
          window.clearTimeout(pingTimer);
          pingTimer = null;
        }
        scheduleNextPing();

        if (socket.readyState === WebSocket.OPEN) {
          socket.send(
            JSON.stringify({
              type: 'device:register',
              ...deviceRegistrationPayloadRef.current,
            })
          );
        }
        if (wsHadDisconnectRef.current && hasLoadedInitialServerDataRef.current) {
          wsHadDisconnectRef.current = false;
          void pollNasStatusOnce(token, true);
        }
      };

      socket.onmessage = (event) => {
        if (disposed) return;
        try {
          const msg = JSON.parse(String(event.data)) as {
            type?: string;
            clientTs?: number;
            status?: string;
            mountPath?: string;
            catalogCount?: number;
            lastScanTimestamp?: string | null;
            catalogUpdatedAt?: string | null;
            historyUpdatedAt?: string | null;
            preferencesUpdatedAt?: string | null;
            favoritesUpdatedAt?: string | null;
            userDbRevision?: number;
            assistantAvatarUrl?: string;
            smartHomeState?: SmartHomeRemoteState;
            remoteState?: SmartHomeRemoteState;
            serverTime?: string;
            devices?: HouseholdDevicePresence[];
            handover?: PlaybackHandoverPayload | null;
            handoverId?: string;
          };

          if ((msg.type === 'devices:list' || msg.type === 'devices:update') && Array.isArray(msg.devices)) {
            setHouseholdDevices(msg.devices);
            return;
          }
          if (msg.type === 'playback:handover' || msg.type === 'playback:handover_state') {
            const incoming = msg.handover ?? null;
            if (!incoming) {
              setIncomingHandover(null);
              return;
            }
            if (incoming.fromDeviceId === myDeviceId && incoming.targetDeviceId !== myDeviceId) {
              return;
            }
            if (dismissedHandoverIdsRef.current.has(incoming.handoverId)) {
              return;
            }
            if (incoming.targetDeviceId === myDeviceId && msg.type === 'playback:handover') {
              applyPlaybackHandoverRef.current(incoming);
            } else {
              setIncomingHandover(incoming);
            }
            return;
          }
          if (msg.type === 'playback:handover_cleared') {
            setIncomingHandover((prev) =>
              prev && (!msg.handoverId || prev.handoverId === msg.handoverId) ? null : prev
            );
            return;
          }

          if (msg.type === 'smarthome:state' && msg.remoteState) {
            updateSmartHomeStateIfChanged(msg.remoteState);
            return;
          }
          if (msg.smartHomeState) {
            updateSmartHomeStateIfChanged(msg.smartHomeState);
          }
          if (msg.type === 'pong' && typeof msg.clientTs === 'number') {
            updateNasLatency(Math.max(1, Math.round(performance.now() - msg.clientTs)));
          }
          setNasTransport('websocket');
          if (msg.status) {
            setNasConnStatus(msg.status === 'online' ? 'connected' : 'reconnecting');
          }
          if (msg.mountPath) setNasMountPath(msg.mountPath);
          if (typeof msg.catalogCount === 'number') setNasCatalogCount(msg.catalogCount);
          if (msg.lastScanTimestamp) setLastScanTs(msg.lastScanTimestamp);
          if (msg.assistantAvatarUrl) setAssistantAvatarUrl(resolveAssistantAvatarSrc(msg.assistantAvatarUrl));
          const nextWsHb = msg.serverTime ?? new Date().toISOString();
          nasLastHeartbeatRef.current = nextWsHb;
          if (nasStatusMenuOpenRef.current) {
            setNasLastHeartbeat(nextWsHb);
          }

          const isExplicitHistoryOnlyPush = msg.type === 'nas:history_updated';
          const isExplicitCatalogOrHistoryPush =
            msg.type === 'nas:catalog_updated' ||
            msg.type === 'nas:history_updated' ||
            msg.type === 'nas:scan_completed';
          const isExplicitPreferencesPush = msg.type === 'nas:preferences_updated';
          const isExplicitFavoritesPush = msg.type === 'nas:favorites_updated';
          const isExplicitUserDbPush = msg.type === 'nas:user_db_updated';
          if (
            msg.catalogUpdatedAt ||
            msg.historyUpdatedAt ||
            msg.preferencesUpdatedAt ||
            msg.favoritesUpdatedAt ||
            typeof msg.userDbRevision === 'number' ||
            isExplicitCatalogOrHistoryPush ||
            isExplicitPreferencesPush ||
            isExplicitFavoritesPush ||
            isExplicitUserDbPush
          ) {
            syncServerIfRevisionChanged(
              token,
              msg.catalogUpdatedAt,
              msg.historyUpdatedAt,
              isExplicitCatalogOrHistoryPush,
              msg.preferencesUpdatedAt,
              isExplicitPreferencesPush,
              isExplicitHistoryOnlyPush,
              false,
              msg.favoritesUpdatedAt,
              isExplicitFavoritesPush,
              msg.userDbRevision
            );
          }

          if (msg.type === 'nas:google_tv_updated' || isExplicitPreferencesPush || isExplicitUserDbPush) {
            void refreshGoogleTvStateRef.current();
          }

          if (msg.type === 'nas:design5_updated' || isExplicitPreferencesPush || isExplicitUserDbPush) {
            void refreshDesign5StateRef.current();
          }

          if (
            msg.type === 'nas:notifications_updated' ||
            msg.type === 'nas:scan_completed'
          ) {
            void fetch('/api/nas/notifications', {
              headers: { Authorization: `Bearer ${token}` },
              cache: 'no-store',
            })
              .then((r) => (r.ok ? r.json() : null))
              .then((data: { alerts?: NasNotification[] } | null) => {
                if (data && Array.isArray(data.alerts)) {
                  setNotifications(data.alerts);
                }
              })
              .catch(() => {});
          }

          if (msg.type === 'nas:security_certificate_updated') {
            void refreshSharedNasCertificateFromNas().then((cert) => {
              setSharedNasCert(cert);
            });
          }

          if (msg.type === 'nas:cloud_vault_updated' && user?.role === 'admin') {
            void import('./lib/googleDriveBackup')
              .then(
                async ({
                  clearInMemoryDriveToken,
                  getInMemoryDriveToken,
                  GoogleDriveAuthExpiredError,
                  uploadEncryptedCloudVaultFile,
                }) => {
                  const driveToken = getInMemoryDriveToken();
                  if (!driveToken) return;
                  try {
                    const r = await fetch('/api/nas/admin/user-storage/cloud-envelope', {
                      method: 'POST',
                      headers: { Authorization: `Bearer ${token}` },
                    });
                    const data = r.ok
                      ? ((await r.json()) as {
                          config?: UserDataStorageConfig;
                          envelope?: EncryptedCloudVaultEnvelope;
                        })
                      : null;
                    if (
                      data?.config?.mode === 'cloud' &&
                      data.config.cloudProvider === 'google_drive' &&
                      data.config.cloudRemoteFileId &&
                      data.envelope
                    ) {
                      const uploaded = await uploadEncryptedCloudVaultFile(
                        driveToken,
                        data.envelope,
                        data.config.cloudRemoteFileId
                      );
                      await fetch('/api/nas/admin/user-storage/cloud-sync-ack', {
                        method: 'POST',
                        headers: {
                          'Content-Type': 'application/json',
                          Authorization: `Bearer ${token}`,
                        },
                        body: JSON.stringify({
                          cloudRemoteFileId: uploaded.id,
                          encryptedAt: data.envelope.encryptedAt,
                        }),
                      });
                    }
                  } catch (err) {
                    if (err instanceof GoogleDriveAuthExpiredError) {
                      clearInMemoryDriveToken();
                    }
                  }
                }
              )
              .catch(() => {});
          }
        } catch {
          // Ungültige Nachricht ignorieren
        }
      };

      socket.onclose = () => {
        if (wsRef.current === socket) {
          wsRef.current = null;
        }
        if (pingTimer !== null) {
          window.clearTimeout(pingTimer);
          pingTimer = null;
        }
        if (disposed) return;

        wsHadDisconnectRef.current = true;
        setNasConnStatus('reconnecting');
        startPollingFallback();

        const baseReconnect = batterySaverReducePollingRef.current ? 8000 : 3000;
        const maxReconnect = batterySaverReducePollingRef.current ? 90000 : 30000;
        const delayMs = Math.min(maxReconnect, baseReconnect * Math.pow(2, retryAttempt));
        retryAttempt += 1;
        reconnectTimer = window.setTimeout(() => {
          if (!disposed && document.visibilityState !== 'hidden') {
            connectWebSocket();
          }
        }, delayMs);
      };

      socket.onerror = () => {
        // onclose kümmert sich um Fallback und Reconnect
      };
    };

    const triggerForegroundServerSync = (forceWatchSync = false) => {
      if (disposed) return;
      const now = Date.now();
      if (!forceWatchSync && now - lastResumeSyncAtMsRef.current < 500) {
        return;
      }
      lastResumeSyncAtMsRef.current = now;
      const hiddenDurationMs =
        lastHiddenAtMsRef.current !== null ? now - lastHiddenAtMsRef.current : 0;
      lastHiddenAtMsRef.current = null;
      lastWindowBlurAtMsRef.current = null;
      const activeSocket = wsRef.current;
      void pollNasStatusOnce(token, true);
      if (forceWatchSync || hiddenDurationMs > 1500 || !hasLoadedInitialServerDataRef.current) {
        triggerSilentServerSync(token, true, true);
      }
      if (activeSocket && activeSocket.readyState === WebSocket.OPEN) {
        activeSocket.send(JSON.stringify({ type: 'ping', clientTs: performance.now() }));
        if (pingTimer === null) {
          const pingMs = batterySaverReducePollingRef.current ? 60000 : 25000;
          pingTimer = window.setTimeout(() => {
            pingTimer = null;
            if (!disposed && document.visibilityState !== 'hidden' && activeSocket.readyState === WebSocket.OPEN) {
              activeSocket.send(JSON.stringify({ type: 'ping', clientTs: performance.now() }));
            }
          }, pingMs);
        }
      } else {
        if (!activeSocket || activeSocket.readyState === WebSocket.CLOSED) {
          retryAttempt = 0;
          connectWebSocket();
        }
      }
    };

    const handleVisibilityChange = () => {
      if (disposed) return;
      if (document.visibilityState === 'hidden') {
        lastHiddenAtMsRef.current = Date.now();
        if (pollingTimer !== null) {
          window.clearTimeout(pollingTimer);
          pollingTimer = null;
        }
        if (pingTimer !== null) {
          window.clearTimeout(pingTimer);
          pingTimer = null;
        }
        return;
      }
      triggerForegroundServerSync(false);
    };

    const handleServerWindowBlur = () => {
      lastWindowBlurAtMsRef.current = Date.now();
    };

    const handleServerWindowFocus = () => {
      if (disposed || document.visibilityState === 'hidden') return;
      const now = Date.now();
      const blurDurationMs =
        lastWindowBlurAtMsRef.current !== null ? now - lastWindowBlurAtMsRef.current : 0;
      const wasHidden = lastHiddenAtMsRef.current !== null;
      lastWindowBlurAtMsRef.current = null;
      if (!wasHidden && blurDurationMs < 1500 && now - lastResumeSyncAtMsRef.current < 15000) {
        return;
      }
      triggerForegroundServerSync(wasHidden || blurDurationMs > 1500);
    };

    const handleServerPageshowOrOnline = () => {
      triggerForegroundServerSync(true);
    };

    const handleServerAppLifecycle = (ev: Event) => {
      const detail = (ev as CustomEvent<{ phase?: string }>).detail;
      if (detail?.phase === 'background') {
        lastHiddenAtMsRef.current = Date.now();
        return;
      }
      if (detail?.phase === 'foreground') {
        triggerForegroundServerSync(true);
      }
    };

    connectWebSocket();
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleServerWindowBlur);
    window.addEventListener('focus', handleServerWindowFocus);
    window.addEventListener('pageshow', handleServerPageshowOrOnline);
    window.addEventListener('online', handleServerPageshowOrOnline);
    window.addEventListener('entencenter-app-lifecycle', handleServerAppLifecycle);

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleServerWindowBlur);
      window.removeEventListener('focus', handleServerWindowFocus);
      window.removeEventListener('pageshow', handleServerPageshowOrOnline);
      window.removeEventListener('online', handleServerPageshowOrOnline);
      window.removeEventListener('entencenter-app-lifecycle', handleServerAppLifecycle);
      if (silentServerRefreshDeferredTimerRef.current !== null) {
        window.clearTimeout(silentServerRefreshDeferredTimerRef.current);
        silentServerRefreshDeferredTimerRef.current = null;
      }
      clearTimers();
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [
    token,
    myDeviceId,
    pollNasStatusOnce,
    syncServerIfRevisionChanged,
    triggerSilentServerSync,
    syncBridgeCatalogAndHistoryFromRemote,
    resolveLiveBridgeTargetAndRoot,
    applyIncomingBridgeRelayEvent,
    probeBridgeStatusOnce,
    effectiveBridgeHost,
    fallbackBuffer?.nasConnection?.backendPath,
    matchedProvisionedEntry?.backendPath,
  ]);

  // Bei Ansichtswechsel (z. B. Startseite <-> Statistik / Verlauf <-> Profil) frischen Abgleich erst nach UI-Paint anstoßen
  useEffect(() => {
    if (!token) return;
    if (
      section !== 'library' &&
      section !== 'statistics' &&
      section !== 'profile' &&
      section !== 'calendar' &&
      section !== 'filmstarts'
    ) {
      return;
    }
    if (document.documentElement.dataset.fullscreenPlayer === 'true') return;
    const isTvView = document.documentElement.dataset.isTv === 'true';
    let cancelled = false;
    let timerId: number | null = null;
    const runNavSync = () => {
      if (cancelled || document.visibilityState === 'hidden') return;
      if (document.documentElement.dataset.fullscreenPlayer === 'true') return;
      if (isTvView && isTvRemoteBusy(3000)) {
        timerId = window.setTimeout(runNavSync, 1200);
        return;
      }
      const now = Date.now();
      if (now - lastNavSyncTriggerMsRef.current < 2500) return;
      lastNavSyncTriggerMsRef.current = now;
      if (isLocalFallbackToken(token)) {
        const roomKey = bridgeSyncRoomKeyRef.current;
        if (roomKey) {
          void fetch(
            resolveNasUrl(
              `/api/nas/bridge-sync/events?roomKey=${encodeURIComponent(roomKey)}&deviceId=${encodeURIComponent(myDeviceId)}&sinceTs=${encodeURIComponent(lastBridgeRelayEventTsRef.current)}`
            ),
            { cache: 'no-store' }
          )
            .then((res) => (res.ok ? res.json() : null))
            .then((payload: { events?: BridgeSyncRelayClientEvent[] } | null) => {
              if (Array.isArray(payload?.events)) {
                for (const ev of payload.events) {
                  applyIncomingBridgeRelayEvent(ev);
                }
              }
            })
            .catch(() => null);
        }
        void syncBridgeCatalogAndHistoryFromRemote(true);
      } else {
        void pollNasStatusOnce(token, true);
      }
    };
    timerId = window.setTimeout(runNavSync, isTvView ? 1100 : 600);
    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [
    section,
    token,
    myDeviceId,
    applyIncomingBridgeRelayEvent,
    syncBridgeCatalogAndHistoryFromRemote,
    pollNasStatusOnce,
  ]);

  // Eingehende Smart-Home-Befehle (Google Home / Alexa) auf aktive App-Wiedergabe anwenden
  useEffect(() => {
    if (!smartHomeState) return;
    if (lastSmartHomeSeqRef.current === null) {
      lastSmartHomeSeqRef.current = smartHomeState.commandSeq;
      return;
    }
    if (smartHomeState.commandSeq === lastSmartHomeSeqRef.current) return;
    lastSmartHomeSeqRef.current = smartHomeState.commandSeq;

    if (!smartHomeState.powerOn) {
      setActivePlayerItem(null);
      return;
    }

    if (smartHomeState.activeMediaId && smartHomeState.playbackState === 'PLAYING') {
      const target = libraryItems.find((item) => item.id === smartHomeState.activeMediaId);
      if (target) {
        setActivePlayerItem((prev) => (prev?.id === target.id ? prev : target));
      }
    }
  }, [smartHomeState, libraryItems]);

  const handleManualStatusCheck = async () => {
    if (!token) return;
    if (isLocalFallbackToken(token)) {
      await probeBridgeStatusOnce(true);
      await handleSyncFallbackBufferToNas(false);
      return;
    }
    const activeSocket = wsRef.current;
    if (activeSocket && activeSocket.readyState === WebSocket.OPEN) {
      activeSocket.send(JSON.stringify({ type: 'ping', clientTs: performance.now() }));
    } else {
      await pollNasStatusOnce(token);
    }
  };

  const handleRunDeepNetworkDiagnostics = useCallback(
    async (overrideTarget?: string) => {
      if (nasDeepDiagLoading) return;
      const effectiveTarget = (
        overrideTarget ??
        (nasDeepDiagTarget.trim() || fallbackServerInput.trim() || getEffectiveNasOrigin())
      ).trim();

      setNasDeepDiagLoading(true);
      setNasDeepDiagError(null);
      try {
        const res = await runDeepNetworkDiagnostics({
          targetUrl: effectiveTarget,
          authToken: token,
          bridgeContext:
            isBridgeActive || isNasStorageSynced
              ? {
                  active: isNasStorageSynced || isBridgeActive,
                  synced: isNasStorageSynced,
                  backendPath: effectiveSyncedBackendPath,
                  host: effectiveBridgeHost || undefined,
                  transportLabel:
                    fallbackBuffer?.nasConnection?.protocol === 'fritz_upnp'
                      ? 'FRITZ!NAS / SMB2 (:445 + Web)'
                      : fallbackBuffer?.nasConnection?.protocol
                        ? `${fallbackBuffer.nasConnection.protocol.toUpperCase()} Storage-Bridge`
                        : undefined,
                }
              : undefined,
        });
        setNasDeepDiagResult(res);
      } catch (err) {
        setNasDeepDiagError(
          err instanceof Error
            ? err.message
            : 'Tiefergehende Netzwerkanalyse konnte nicht durchgeführt werden.'
        );
      } finally {
        setNasDeepDiagLoading(false);
      }
    },
    [
      effectiveBridgeHost,
      effectiveSyncedBackendPath,
      fallbackBuffer?.nasConnection?.protocol,
      fallbackServerInput,
      isBridgeActive,
      isNasStorageSynced,
      matchedProvisionedEntry?.protocol,
      nasDeepDiagLoading,
      nasDeepDiagTarget,
      token,
    ]
  );

  const handleRunAppPortScan = useCallback(
    async (overrideTarget?: string) => {
      if (appPortScanBusy) return;
      const effectiveTarget = (
        overrideTarget ??
        (nasDeepDiagTarget.trim() || fallbackServerInput.trim() || getEffectiveNasOrigin())
      ).trim();
      setAppPortScanBusy(true);
      setNasDeepDiagError(null);
      try {
        const res = await scanAlternativeNasPorts(effectiveTarget, {
          preferredAltPort: appPreferredAltPort,
          authToken: token,
        });
        setAppPortScanResult(res);
        if (res.recommendedPort && res.recommendedPort !== 3000) {
          setAppPreferredAltPort(res.recommendedPort);
          setPreferredAlternativePort(res.recommendedPort);
        }
      } catch (err) {
        setNasDeepDiagError(
          err instanceof Error
            ? err.message
            : 'Automatischer Port-Scan konnte nicht ausgeführt werden.'
        );
      } finally {
        setAppPortScanBusy(false);
      }
    },
    [appPortScanBusy, appPreferredAltPort, fallbackServerInput, nasDeepDiagTarget, token]
  );

  const handleAdoptAppScannedUrl = useCallback(
    (url: string, portNum?: number) => {
      const normalized = normalizeNasBaseUrl(url) || url;
      setNasBaseUrl(normalized);
      setFallbackServerInput(normalized);
      setNasDeepDiagTarget(normalized);
      if (portNum && portNum !== 3000) {
        setAppPreferredAltPort(portNum);
        setPreferredAlternativePort(portNum);
      }
      const current = fallbackBuffer ?? readLocalOnboardingBuffer();
      if (current) {
        const updated: LocalOnboardingBuffer = {
          ...current,
          serverUrl: normalized,
          connectionScope: isLocalOrLanHost(normalized) ? 'lan' : 'internet',
          updatedAt: new Date().toISOString(),
        };
        writeLocalOnboardingBuffer(updated);
        setFallbackBuffer(updated);
      }
      setFallbackSyncError(null);
      setFallbackSyncNotice(`Neuer NAS-Endpunkt übernommen: ${normalized}`);
    },
    [fallbackBuffer]
  );

  const justAuthenticatedTokenRef = useRef<string | null>(null);

  useEffect(() => {
    if (!token || isLocalFallbackToken(token)) return;
    if (justAuthenticatedTokenRef.current === token) {
      justAuthenticatedTokenRef.current = null;
      return;
    }
    let cancelled = false;
    fetch('/api/nas/session', {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    })
      .then(async (res) => {
        if (cancelled) return;
        if (res.ok) {
          const data = (await res.json()) as { user: NasUser };
          setUser(data.user);
          persistStoredSession(token, data.user);
        } else if (res.status === 401 || res.status === 404) {
          clearStoredSession();
          setToken(null);
          setUser(null);
        }
      })
      .catch(() => {
        // Bei Netzwerk-/Server-Ausfall angemeldet bleiben (keine automatische Abmeldung)
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleSyncFallbackBufferToNas = useCallback(
    async (silent = false) => {
      const current = fallbackBuffer ?? readLocalOnboardingBuffer();
      if (!current || fallbackSyncBusy) return;
      if (!silent) {
        setFallbackSyncError(null);
        setFallbackDiagnosis(null);
      }
      setFallbackSyncBusy(true);
      try {
        const res = await testAndTransferLocalBufferToNas({
          buffer: current,
          overrideServerUrl: fallbackServerInput.trim() || current.serverUrl,
          overrideFritzCreds: {
            username: fallbackFritzUser.trim() || undefined,
            password: fallbackFritzPass || undefined,
          },
        });
        if (res.ok && res.token && res.user) {
          justAuthenticatedTokenRef.current = res.token;
          persistStoredSession(res.token, res.user);
          setToken(res.token);
          setUser(res.user);
          setFallbackDiagnosis(null);
          if (!isLocalFallbackToken(res.token)) {
            setFallbackSyncError(null);
            setFallbackBuffer(null);
            setFallbackSyncNotice(
              'NAS-Verbindung erfolgreich! Lokale Daten wurden übertragen und der Initial-Puffer automatisch gelöscht.'
            );
          } else {
            const refreshedBuf = readLocalOnboardingBuffer();
            if (refreshedBuf) setFallbackBuffer(refreshedBuf);
            setBridgeHealthStatus('online');
            setNasConnStatus('connected');
            if (typeof res.latencyMs === 'number') {
              setNasLatencyMs(res.latencyMs);
            }
            if (res.bridgeTransportLabel) {
              setBridgeTransportLabel(res.bridgeTransportLabel);
            }
            const mount =
              res.syncedBackendPath ||
              refreshedBuf?.syncedBackendPath ||
              refreshedBuf?.nasConnection?.backendPath ||
              matchedProvisionedEntry?.backendPath ||
              '/EntenCenter-Backend';
            setNasMountPath(mount);
            setHydratedBackendPath(mount);
            setNasLastHeartbeat(new Date().toISOString());
            if (res.remoteWriteVerified) {
              setFallbackSyncError(null);
              setFallbackCardExpanded(false);
              setManualSetupReopen(false);
              setSetupChecklistMissing([]);
              setFallbackSyncNotice(
                refreshedBuf?.setupCompleted
                  ? `Einrichtung abgeschlossen & abgeglichen (${mount} · ${res.resolvedServerUrl ?? effectiveBridgeHost}).`
                  : res.alreadySyncedOnNas
                    ? `NAS-Backend unter ${mount} erkannt & abgeglichen (${res.transferredFilesCount ?? 0} Dateien verifiziert · ${res.resolvedServerUrl ?? effectiveBridgeHost}).`
                    : `${res.wokeUp ? 'NAS geweckt & ' : ''}Daten erfolgreich auf das NAS übertragen (${res.transferredFilesCount ?? 0} Dateien unter ${mount} verifiziert · ${res.resolvedServerUrl ?? effectiveBridgeHost}).`
              );
              if (refreshedBuf) {
                void loadAllNasData(res.token);
              }
            } else {
              setFallbackSyncError(
                res.remoteWriteWarning ||
                  'FRITZ!NAS ist erreichbar, aber das Schreiben der Dateien wurde abgelehnt. Bitte Schreibrechte im FRITZ!Box-Benutzer & SMB2 prüfen.'
              );
              setFallbackSyncNotice(
                `NAS erreichbar (${res.resolvedServerUrl ?? effectiveBridgeHost}${typeof res.latencyMs === 'number' ? ` · ${res.latencyMs} ms` : ''}), Dateischreiben noch ausstehend.`
              );
            }
          }
          return;
        }
        if (res.diagnosis) {
          setFallbackDiagnosis(res.diagnosis);
          const diagHost = res.diagnosis.resolvedIp || res.diagnosis.host;
          if (!silent && (res.diagnosis.detectedPureNas || res.diagnosis.detectedFritzBox)) {
            setFallbackSyncError(null);
            setFallbackSyncNotice(
              `Speicher-NAS unter ${diagHost} aktiv (kein :3000 EntenCenter-Backend gefunden). Die Verbindung bleibt erhalten — wähle oder erstelle jetzt den Backend-Pfad in der NAS-Dateistruktur.`
            );
            const alreadyProvisioned = Boolean(
              current.nasConnection?.backendProvisioned || matchedProvisionedEntry
            );
            if (diagHost && !alreadyProvisioned && !autoOpenedAppProvisionRef.current.has(diagHost)) {
              autoOpenedAppProvisionRef.current.add(diagHost);
              const firstSvc = res.diagnosis.openNasServices?.[0];
              const targetProto =
                firstSvc?.protocol ||
                (res.diagnosis.detectedFritzBox ? 'fritz_upnp' : current.nasConnection?.protocol || 'smb');
              const targetUseTls =
                targetProto === 'smb'
                  ? false
                  : firstSvc?.scheme === 'https' ||
                    (!res.diagnosis.fritzBoxInfo?.httpAvailable &&
                      (res.diagnosis.fritzBoxInfo?.httpsAvailable || Boolean(current.nasConnection?.useTls)));
              setProvisionDialogTarget({
                host: diagHost,
                protocol: targetProto,
                port: String(
                  sanitizeNasPortForProtocol(
                    targetProto,
                    firstSvc?.port ||
                      current.nasConnection?.port ||
                      (res.diagnosis.fritzBoxInfo?.httpAvailable ? '80' : '443'),
                    targetUseTls
                  )
                ),
                useTls: targetUseTls,
                username: fallbackFritzUser.trim() || current.nasConnection?.username || '',
                secret: current.nasConnection?.secret || fallbackFritzPass || '',
                fritzPassword:
                  fallbackFritzPass ||
                  current.nasConnection?.fritzPassword ||
                  current.nasConnection?.secret ||
                  undefined,
                requiresAuth: Boolean(
                  res.diagnosis.fritzBoxInfo?.requiresAuth || res.diagnosis.detectedFritzBox
                ),
                shareOrPath:
                  current.nasConnection?.backendPath ||
                  current.nasConnection?.shareOrPath ||
                  (res.diagnosis.detectedFritzBox ? '/FRITZ' : '/'),
                friendlyName:
                  res.diagnosis.fritzBoxInfo?.friendlyName ||
                  (res.diagnosis.detectedFritzBox ? `FRITZ!NAS (${diagHost})` : `NAS (${diagHost})`),
                serverBaseUrl:
                  fallbackServerInput.trim() || current.serverUrl || normalizeNasBaseUrl(diagHost) || '',
              });
              setProvisionDialogOpen(true);
            }
            return;
          }
        }
        const refreshed = readLocalOnboardingBuffer();
        if (refreshed) {
          setFallbackBuffer(refreshed);
        }
        if (!silent) {
          setFallbackSyncError(res.error || 'NAS-Server noch nicht erreichbar.');
        }
      } finally {
        setFallbackSyncBusy(false);
      }
    },
    [fallbackBuffer, fallbackFritzPass, fallbackFritzUser, fallbackServerInput, fallbackSyncBusy]
  );

  const openAppProvisionDialog = useCallback(
    (overrides?: Partial<NasBackendProvisionTarget>) => {
      const current = fallbackBuffer ?? readLocalOnboardingBuffer();
      const rawHost =
        overrides?.host ||
        fallbackDiagnosis?.resolvedIp ||
        fallbackDiagnosis?.host ||
        current?.nasConnection?.host ||
        fallbackServerInput.trim() ||
        current?.serverUrl ||
        'fritz.box';
      const cleanedHost = rawHost
        .replace(/^https?:\/\//i, '')
        .split('/')[0]
        .split(':')[0] || 'fritz.box';
      const firstSvc = fallbackDiagnosis?.openNasServices?.[0];
      const detectedFritz = Boolean(
        fallbackDiagnosis?.detectedFritzBox ||
          fallbackDiagnosis?.fritzBoxInfo?.detected ||
          cleanedHost.toLowerCase().includes('fritz') ||
          cleanedHost.startsWith('192.168.178.')
      );
      const openProto =
        overrides?.protocol ||
        firstSvc?.protocol ||
        current?.nasConnection?.protocol ||
        (detectedFritz ? 'fritz_upnp' : 'smb');
      const openUseTls =
        openProto === 'smb'
          ? false
          : overrides?.useTls ??
            (firstSvc
              ? firstSvc.scheme === 'https'
              : fallbackDiagnosis?.fritzBoxInfo?.httpAvailable === false &&
                  fallbackDiagnosis?.fritzBoxInfo?.httpsAvailable
                ? true
                : current?.nasConnection?.useTls ?? false);
      setProvisionDialogTarget({
        host: cleanedHost,
        protocol: openProto,
        port: String(
          sanitizeNasPortForProtocol(
            openProto,
            overrides?.port ||
              firstSvc?.port ||
              current?.nasConnection?.port ||
              (detectedFritz ? (openUseTls ? '443' : '80') : '445'),
            openUseTls
          )
        ),
        useTls: openUseTls,
        username: overrides?.username ?? (fallbackFritzUser.trim() || current?.nasConnection?.username || ''),
        secret: overrides?.secret ?? (current?.nasConnection?.secret || fallbackFritzPass || ''),
        fritzPassword:
          overrides?.fritzPassword ??
          (fallbackFritzPass ||
            current?.nasConnection?.fritzPassword ||
            current?.nasConnection?.secret ||
            undefined),
        requiresAuth:
          overrides?.requiresAuth ??
          Boolean(fallbackDiagnosis?.fritzBoxInfo?.requiresAuth || detectedFritz),
        shareOrPath:
          overrides?.shareOrPath ||
          current?.nasConnection?.backendPath ||
          current?.nasConnection?.shareOrPath ||
          (detectedFritz ? '/FRITZ' : '/'),
        friendlyName:
          overrides?.friendlyName ||
          fallbackDiagnosis?.fritzBoxInfo?.friendlyName ||
          `NAS (${cleanedHost})`,
        serverBaseUrl:
          overrides?.serverBaseUrl ||
          fallbackServerInput.trim() ||
          current?.serverUrl ||
          normalizeNasBaseUrl(cleanedHost) ||
          '',
      });
      setProvisionDialogOpen(true);
    },
    [fallbackBuffer, fallbackDiagnosis, fallbackFritzPass, fallbackFritzUser, fallbackServerInput]
  );

  const handleAdoptFallbackPureNas = useCallback(
    (
      diag: NativeServerDiagnosis,
      svc: NonNullable<NativeServerDiagnosis['openNasServices']>[number]
    ) => {
      const current = fallbackBuffer ?? readLocalOnboardingBuffer();
      if (!current) return;
      const host = diag.resolvedIp || diag.host || '';
      if (!host) return;
      const adoptedUseTls =
        svc.protocol === 'smb'
          ? false
          : svc.scheme
            ? svc.scheme === 'https'
            : current.nasConnection?.useTls ?? true;
      const adoptedPort = String(
        sanitizeNasPortForProtocol(svc.protocol, svc.port, adoptedUseTls)
      );
      const nextNasConn: NasRegistrationConnectionPayload = {
        ...(current.nasConnection ?? {
          protocol: svc.protocol,
          host,
          port: adoptedPort,
          shareOrPath: svc.path || '/Medien',
          username: '',
          secret: '',
          useTls: adoptedUseTls,
        }),
        protocol: svc.protocol,
        host,
        port: adoptedPort,
        shareOrPath: svc.path || current.nasConnection?.shareOrPath || '/Medien',
        useTls: adoptedUseTls,
      };
      const updated: LocalOnboardingBuffer = {
        ...current,
        nasConnection: nextNasConn,
        updatedAt: new Date().toISOString(),
      };
      writeLocalOnboardingBuffer(updated);
      setFallbackBuffer(updated);
      setFallbackSyncError(null);
      setFallbackSyncNotice(
        `NAS-Freigabe (${svc.label} auf ${host}:${svc.port}) im Puffer gespeichert. Verbinde nun deinen EntenCenter-Server (:3000), um sie automatisch zu übertragen.`
      );
    },
    [fallbackBuffer]
  );

  const handleCompleteSetupAndExit = useCallback(
    async (forceIgnoreMissing = false) => {
      const current = fallbackBuffer ?? readLocalOnboardingBuffer();
      if (!current || setupFinishBusy) return;
      setSetupFinishBusy(true);
      setFallbackSyncError(null);
      try {
        const enteredHost =
          cleanHostOnly(fallbackServerInput) ||
          cleanHostOnly(current.nasConnection?.host) ||
          cleanHostOnly(current.serverUrl) ||
          cleanHostOnly(effectiveBridgeHost);
        const enteredUser = (fallbackFritzUser || current.nasConnection?.username || '').trim();
        const enteredPass =
          fallbackFritzPass ||
          current.nasConnection?.fritzPassword ||
          current.nasConnection?.secret ||
          '';
        const enteredDisplayName =
          (setupPromptDisplayName || current.user.displayName || current.user.username).trim();

        const patchedBuf: LocalOnboardingBuffer = {
          ...current,
          serverUrl: fallbackServerInput.trim()
            ? normalizeNasBaseUrl(fallbackServerInput) || fallbackServerInput.trim()
            : current.serverUrl,
          user: {
            ...current.user,
            displayName: enteredDisplayName || current.user.username,
          },
          nasConnection: current.nasConnection
            ? {
                ...current.nasConnection,
                host: enteredHost || current.nasConnection.host,
                username: enteredUser,
                secret: enteredPass || current.nasConnection.secret,
                fritzUsername: enteredUser,
                fritzPassword: enteredPass || current.nasConnection.fritzPassword,
              }
            : enteredHost
              ? {
                  protocol: 'fritz_upnp',
                  host: enteredHost,
                  port: '80',
                  shareOrPath: 'FRITZ.NAS',
                  username: enteredUser,
                  secret: enteredPass,
                  fritzUsername: enteredUser,
                  fritzPassword: enteredPass,
                  useTls: false,
                  storageBridgeMode: true,
                }
              : null,
          updatedAt: new Date().toISOString(),
        };
        writeLocalOnboardingBuffer(patchedBuf);
        setFallbackBuffer(patchedBuf);

        let connectionOnline =
          nasConnStatus === 'connected' || bridgeHealthStatus === 'online';
        let remoteBackendVerified = Boolean(
          hydratedBackendPath ||
            patchedBuf.nasSyncedAt ||
            patchedBuf.syncedBackendPath ||
            patchedBuf.nasConnection?.backendProvisioned
        );
        let resolvedMount =
          effectiveSyncedBackendPath ||
          patchedBuf.syncedBackendPath ||
          patchedBuf.nasConnection?.backendPath ||
          '/EntenCenter-Backend';

        if (!forceIgnoreMissing && enteredHost && enteredPass) {
          const transferRes = await testAndTransferLocalBufferToNas({
            buffer: patchedBuf,
            overrideServerUrl: fallbackServerInput.trim() || patchedBuf.serverUrl || enteredHost,
            overrideFritzCreds: {
              username: enteredUser || undefined,
              password: enteredPass,
            },
          }).catch(() => null);

          if (transferRes?.ok && transferRes.token && transferRes.user) {
            if (!isLocalFallbackToken(transferRes.token)) {
              persistStoredSession(transferRes.token, transferRes.user);
              setToken(transferRes.token);
              setUser(transferRes.user);
              setFallbackBuffer(null);
              setManualSetupReopen(false);
              setFallbackCardExpanded(false);
              setSetupChecklistMissing([]);
              setFallbackSyncNotice('Einrichtung abgeschlossen! Daten direkt aufs NAS übertragen.');
              return;
            }
            connectionOnline = true;
            if (transferRes.remoteWriteVerified) {
              remoteBackendVerified = true;
            }
            if (transferRes.syncedBackendPath) {
              resolvedMount = transferRes.syncedBackendPath;
              setHydratedBackendPath(resolvedMount);
              setNasMountPath(resolvedMount);
            }
            if (typeof transferRes.latencyMs === 'number') {
              setNasLatencyMs(transferRes.latencyMs);
            }
            setBridgeHealthStatus('online');
            setNasConnStatus('connected');
          }
        }

        const latestBuf = readLocalOnboardingBuffer() ?? patchedBuf;
        const completeness = evaluateNasSetupCompleteness({
          buffer: latestBuf,
          overrideHost: enteredHost,
          overrideUsername: enteredUser,
          overridePassword: enteredPass,
          overrideDisplayName: enteredDisplayName,
          overrideBackendPath: resolvedMount,
          connectionOnline,
          remoteBackendVerified,
        });

        if (!completeness.complete && !forceIgnoreMissing) {
          setSetupChecklistMissing(completeness.missing);
          setFallbackCardExpanded(true);
          setManualSetupReopen(true);
          setFallbackSyncError(
            `Für den Abschluss der Einrichtung fehlen noch ${completeness.missing.length} Angabe(n). Bitte unten ergänzen oder prüfen.`
          );
          return;
        }

        const done = await markNasSetupCompleted({
          buffer: latestBuf,
          backendPath: completeness.resolvedBackendPath || resolvedMount,
          host: completeness.resolvedHost || enteredHost,
          username: enteredUser,
          password: enteredPass,
          displayName: enteredDisplayName,
          autoCompleted: false,
        });
        if (done.buffer) {
          setFallbackBuffer(done.buffer);
          const nextUser = toNasUserFromBuffer(done.buffer);
          setUser(nextUser);
          persistStoredSession(done.buffer.localToken, nextUser);
        }
        setSetupChecklistMissing([]);
        setFallbackSyncError(null);
        setFallbackCardExpanded(false);
        setManualSetupReopen(false);
        setFallbackSyncNotice(
          `Einrichtung abgeschlossen & Bridge-Modus beendet (${completeness.resolvedHost || enteredHost} · ${completeness.resolvedBackendPath || resolvedMount}).`
        );
      } finally {
        setSetupFinishBusy(false);
      }
    },
    [
      bridgeHealthStatus,
      effectiveBridgeHost,
      effectiveSyncedBackendPath,
      fallbackBuffer,
      fallbackFritzPass,
      fallbackFritzUser,
      fallbackServerInput,
      hydratedBackendPath,
      nasConnStatus,
      setupFinishBusy,
      setupPromptDisplayName,
    ]
  );

  // Automatisierter Abschluss sobald FRITZ!NAS online + EntenCenter-Backend verifiziert + Zugangsdaten vorhanden sind
  useEffect(() => {
    if (!isFallbackMode || isSetupCompleted || !fallbackBuffer) return;
    const connectionOnline = nasConnStatus === 'connected' || bridgeHealthStatus === 'online';
    const backendVerified = Boolean(
      hydratedBackendPath ||
        (fallbackBuffer.nasSyncedAt &&
          (fallbackBuffer.syncedBackendPath || fallbackBuffer.nasConnection?.backendPath))
    );
    if (!connectionOnline || !backendVerified) return;
    const completeness = evaluateNasSetupCompleteness({
      buffer: fallbackBuffer,
      overrideHost: effectiveBridgeHost,
      overrideUsername: fallbackFritzUser,
      overridePassword: fallbackFritzPass,
      overrideBackendPath: effectiveSyncedBackendPath || undefined,
      connectionOnline,
      remoteBackendVerified: backendVerified,
    });
    if (!completeness.complete) return;
    let cancelled = false;
    void markNasSetupCompleted({
      buffer: fallbackBuffer,
      backendPath: completeness.resolvedBackendPath,
      host: completeness.resolvedHost,
      username: fallbackFritzUser.trim() || fallbackBuffer.nasConnection?.username,
      password:
        fallbackFritzPass ||
        fallbackBuffer.nasConnection?.fritzPassword ||
        fallbackBuffer.nasConnection?.secret,
      autoCompleted: true,
    }).then((done) => {
      if (cancelled || !done.buffer) return;
      setFallbackBuffer(done.buffer);
      setFallbackCardExpanded(false);
      setManualSetupReopen(false);
      setSetupChecklistMissing([]);
      setFallbackSyncError(null);
      setFallbackSyncNotice(
        `Einrichtung automatisch abgeschlossen & Bridge-Modus beendet (${completeness.resolvedHost} · ${completeness.resolvedBackendPath}).`
      );
    });
    return () => {
      cancelled = true;
    };
  }, [
    bridgeHealthStatus,
    effectiveBridgeHost,
    effectiveSyncedBackendPath,
    fallbackBuffer,
    fallbackFritzPass,
    fallbackFritzUser,
    hydratedBackendPath,
    isFallbackMode,
    isSetupCompleted,
    nasConnStatus,
  ]);

  // Automatisierter Background-Check im lokalen Fallback-Modus (nur solange Daten noch nicht aufs NAS übertragen wurden)
  useEffect(() => {
    if (
      !isFallbackMode ||
      isSetupCompleted ||
      !fallbackAutoCheck ||
      !fallbackBuffer ||
      isNasStorageSynced ||
      batterySaverStatus.pauseBackgroundSync
    ) {
      return;
    }
    const effectiveTarget = (fallbackServerInput.trim() || fallbackBuffer.serverUrl || '').trim();
    if (isNativeAndroidShell() && !effectiveTarget) {
      return;
    }
    let cancelled = false;
    let attempt = 0;
    let timerId: number | null = null;
    const scheduleNext = () => {
      if (cancelled) return;
      const delayMs = Math.min(60000, 10000 * Math.pow(2, attempt));
      attempt = Math.min(attempt + 1, 3);
      timerId = window.setTimeout(() => {
        if (cancelled) return;
        if (
          document.visibilityState !== 'hidden' &&
          !fallbackSyncBusy &&
          document.documentElement.dataset.fullscreenPlayer !== 'true' &&
          !(document.documentElement.dataset.isTv === 'true' && isTvRemoteBusy(4000))
        ) {
          void handleSyncFallbackBufferToNas(true);
        }
        scheduleNext();
      }, delayMs);
    };
    scheduleNext();
    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [
    batterySaverStatus.pauseBackgroundSync,
    fallbackAutoCheck,
    fallbackBuffer,
    fallbackServerInput,
    fallbackSyncBusy,
    handleSyncFallbackBufferToNas,
    isFallbackMode,
    isNasStorageSynced,
    isSetupCompleted,
  ]);

  // Nachholen eines aufgeschobenen Auto-Scans, sobald der Energiesparmodus Hintergrund-Sync wieder freigibt (nur Admin)
  useEffect(() => {
    if (
      !token ||
      user?.role !== 'admin' ||
      isLocalFallbackToken(token) ||
      syncMode === 'manual' ||
      autoScannedSessionRef.current ||
      batterySaverStatus.pauseBackgroundSync
    ) {
      return;
    }
    const todayDate = new Date().toISOString().slice(0, 10);
    const lastDate = lastScanTs ? lastScanTs.slice(0, 10) : null;
    const shouldScan =
      syncMode === 'every_start' || (syncMode === 'daily_first' && lastDate !== todayDate);
    autoScannedSessionRef.current = true;
    if (!shouldScan) return;
    void fetch('/api/nas/sync/run', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            lastScanTimestamp?: string;
            alerts?: NasNotification[];
            discoveredFilesCount?: number;
            removedCount?: number;
            removedEpisodesCount?: number;
          } | null
        ) => {
          if (data?.lastScanTimestamp) {
            setLastScanTs(data.lastScanTimestamp);
          }
          if (Array.isArray(data?.alerts)) {
            setNotifications(data.alerts);
          }
          if (
            (data?.discoveredFilesCount ?? 0) > 0 ||
            (data?.removedCount ?? 0) > 0 ||
            (data?.removedEpisodesCount ?? 0) > 0
          ) {
            void loadAllNasData(token, { silent: true });
          }
        }
      )
      .catch(() => null);
  }, [token, user?.role, syncMode, lastScanTs, batterySaverStatus.pauseBackgroundSync]);

  const handleAuthenticated = (newToken: string, loggedInUser: NasUser) => {
    autoScannedSessionRef.current = false;
    autoSecondaryEnrichSessionRef.current = false;
    userRoleRef.current = loggedInUser.role;
    justAuthenticatedLoginRef.current = true;
    setNasLoginRedirectError(null);
    setExplicitLogoutFlag(false);
    const currentBuf = isLocalFallbackToken(newToken) ? readLocalOnboardingBuffer() : null;
    if (isLocalFallbackToken(newToken)) {
      setFallbackBuffer(currentBuf);
      setFallbackServerInput(currentBuf?.serverUrl ?? '');
      setFallbackAutoCheck(currentBuf?.autoBackgroundCheck ?? true);
      setFallbackSyncError(null);
    } else {
      setFallbackBuffer(null);
      setFallbackSyncError(null);
    }
    void saveActiveNasProfile({
      authMode: isLocalFallbackToken(newToken) ? 'bridge' : 'server',
      serverUrl: currentBuf?.serverUrl || getNasBaseUrl(),
      connectionScope: currentBuf?.connectionScope,
      preferredAltPort: appPreferredAltPort,
      autoPortFallback: appAutoPortFallback,
      appUsername: loggedInUser.username,
      appDisplayName: loggedInUser.displayName,
      nasConnection: currentBuf?.nasConnection ?? activeServerNasConnectionRef.current ?? undefined,
      syncedBackendPath: currentBuf?.syncedBackendPath ?? undefined,
      nasMacAddress: nasMacInput.trim() || undefined,
      preserveExistingSecrets: true,
    });
    justAuthenticatedTokenRef.current = newToken;
    persistStoredSession(newToken, loggedInUser);
    setToken(newToken);
    setUser(loggedInUser);
    setSection('library');
    setHomeResetSignal((n) => n + 1);
    scrollViewportToTop();
  };

  const handleManualLogout = () => {
    const activeTokenNow = token;
    const isBridgeSession = Boolean(activeTokenNow && isLocalFallbackToken(activeTokenNow));
    const latestBuf = isBridgeSession ? readLocalOnboardingBuffer() : null;
    const activeConn = latestBuf?.nasConnection ?? activeServerNasConnectionRef.current;
    const activeHost =
      cleanHostOnly(activeConn?.host) ||
      effectiveBridgeHost ||
      cleanHostOnly(fallbackServerInput) ||
      cleanHostOnly(getNasBaseUrl());
    const activeServerUrl =
      fallbackServerInput.trim() || latestBuf?.serverUrl || getNasBaseUrl();
    const effectivePass =
      fallbackFritzPass ||
      latestBuf?.nasConnection?.fritzPassword ||
      latestBuf?.nasConnection?.secret ||
      '';
    const effectiveUser =
      fallbackFritzUser.trim() ||
      latestBuf?.nasConnection?.username ||
      activeConn?.username ||
      '';

    void saveActiveNasProfile({
      authMode: isBridgeSession ? 'bridge' : 'server',
      serverUrl: activeServerUrl,
      connectionScope: latestBuf?.connectionScope,
      preferredAltPort: appPreferredAltPort,
      autoPortFallback: appAutoPortFallback,
      appUsername: user?.username || latestBuf?.user?.username,
      appDisplayName: user?.displayName || latestBuf?.user?.displayName,
      nasConnection: activeConn
        ? {
            ...activeConn,
            host: activeConn.host || activeHost,
            username: effectiveUser || activeConn.username,
            secret:
              ('secret' in activeConn ? activeConn.secret : '') || effectivePass,
            fritzPassword:
              ('fritzPassword' in activeConn ? activeConn.fritzPassword : undefined) ||
              (fallbackFritzPass || undefined),
            fritzUsername: effectiveUser || activeConn.username,
            backendPath: effectiveSyncedBackendPath || activeConn.backendPath,
            storageBridgeMode: isBridgeSession
              ? true
              : activeConn.storageBridgeMode,
          }
        : activeHost
          ? {
              protocol: matchedProvisionedEntry?.protocol ?? 'fritz_upnp',
              host: activeHost,
              port: matchedProvisionedEntry?.protocol === 'smb' ? '445' : '80',
              shareOrPath:
                matchedProvisionedEntry?.protocol === 'fritz_upnp' ? 'FRITZ.NAS' : '/Medien',
              username: effectiveUser,
              secret: effectivePass,
              fritzUsername: effectiveUser,
              fritzPassword: effectivePass || undefined,
              backendPath: effectiveSyncedBackendPath || undefined,
              storageBridgeMode: isBridgeSession,
            }
          : undefined,
      syncedBackendPath: effectiveSyncedBackendPath,
      nasMacAddress:
        nasMacInput.trim() ||
        (activeHost ? readSavedNasMacAddress(activeHost) : '') ||
        undefined,
      fritzHost:
        activeConn?.protocol === 'fritz_upnp' || fallbackFritzUser || fallbackFritzPass
          ? activeConn?.host || activeHost
          : undefined,
      fritzUsername: effectiveUser || undefined,
      fritzPassword: effectivePass || undefined,
      fritzUseTls:
        activeConn?.protocol === 'fritz_upnp' ? Boolean(activeConn.useTls) : undefined,
      preserveExistingSecrets: true,
    });

    autoScannedSessionRef.current = false;
    autoSecondaryEnrichSessionRef.current = false;
    justAuthenticatedLoginRef.current = false;
    activeServerNasConnectionRef.current = null;
    lastKnownCatalogUpdatedAtRef.current = null;
    lastKnownHistoryUpdatedAtRef.current = null;
    lastKnownPreferencesUpdatedAtRef.current = null;
    lastKnownFavoritesUpdatedAtRef.current = null;
    hasLoadedInitialServerDataRef.current = false;
    lastLocalPreferencesWriteMsRef.current = 0;
    lastLocalFavoritesWriteMsRef.current = 0;
    lastBridgePrefsRawRef.current = null;
    lastBridgeFavoritesRawRef.current = null;
    lastBridgeUserDbRawRef.current = null;
    userDbRevisionRef.current = 0;
    lastServerUserDbRevisionRef.current = 0;
    setActiveSyncUsername(null);
    clearGlobalLegacyCachesForUserSwitch();
    userRoleRef.current = null;
    setExplicitLogoutFlag(true);
    setNasLoginRedirectError(null);
    clearStoredSession();
    setToken(null);
    setUser(null);
    setSection('library');
    setHomeResetSignal((n) => n + 1);
    setLibraryItems([]);
    setCalendarReleases([]);
    setFilmStarts([]);
    setFilmStartSources([]);
    setFilmStartsLastFetchedAt(null);
    setFilmStartsWarning(null);
    setNotifications([]);
    setStatistics(null);
    setRecommendations(null);
    setSavedCollections([]);
    setActivePlayerItem(null);
    controlNativeInAppVideoPlayback({ action: 'stop' });
    notifyNativeInternalMediaPlayerOpen(false);
    setNotificationsOpen(false);
    setNasStatusMenuOpen(false);
    setAssistantAvatarUrl(DEFAULT_ASSISTANT_AVATAR_URL);
  };

  const handleSyncProgress = async (
    mediaId: string,
    watchedMinutes: number,
    incrementEpisode = false,
    options?: {
      keepPlayerOpen?: boolean;
      completed?: boolean;
      season?: number;
      episode?: number;
      episodeTitle?: string;
      keepalive?: boolean;
      watchedSeconds?: number;
      positionUpdatedAtMs?: number;
    }
  ) => {
    if (!token) return;
    const syncTask = (async () => {
      const syncedItem = activePlayerItem?.id === mediaId ? activePlayerItem : undefined;
      const activeEp =
        options?.season !== undefined && options?.episode !== undefined
          ? {
              season: options.season,
              episode: options.episode,
              title:
                options.episodeTitle ??
                syncedItem?.currentEpisode?.title ??
                `Folge ${options.episode}`,
              durationMinutes:
                syncedItem?.currentEpisode?.durationMinutes ??
                syncedItem?.totalDurationMinutes ??
                42,
            }
          : syncedItem?.currentEpisode;
      const syncedNasPath = syncedItem?.nasPath;
      const nowIso = new Date().toISOString();
      const applyProgressUpdate = (item: NasMediaItem): NasMediaItem => {
        if (item.id !== mediaId) return item;
        if (item.kind === 'series') {
          const playedS = activeEp?.season ?? item.currentEpisode?.season ?? 1;
          const playedE = activeEp?.episode ?? item.currentEpisode?.episode ?? 1;
          const epKey = formatEpisodeWatchKey(playedS, playedE);
          const matchedEp = item.episodes?.find(
            (ep) => ep.season === playedS && ep.episode === playedE
          );
          const epDuration = Math.max(
            1,
            activeEp?.durationMinutes || matchedEp?.durationMinutes || item.totalDurationMinutes || 42
          );
          const epCompleted = Boolean(
            incrementEpisode ||
              options?.completed ||
              (watchedMinutes > 0 && watchedMinutes >= epDuration * 0.95)
          );
          const nextEpisodes =
            item.episodes && item.episodes.length > 0
              ? item.episodes.map((ep) =>
                  ep.season === playedS && ep.episode === playedE && epCompleted
                    ? { ...ep, watched: true, watchedAt: nowIso, watchedWithoutDate: false }
                    : ep
                )
              : item.episodes;
          const nextEpisodeWatches: Record<string, EpisodeWatchRecord> = {
            ...(item.episodeWatches ?? {}),
            ...(epCompleted || watchedMinutes > 0
              ? {
                  [epKey]: {
                    season: playedS,
                    episode: playedE,
                    episodeTitle: activeEp?.title || matchedEp?.title || `Folge ${playedE}`,
                    episodeSummary: matchedEp?.summary,
                    watchedMinutes: epCompleted
                      ? epDuration
                      : Math.max(1, watchedMinutes || epDuration),
                    watchedSeconds: epCompleted
                      ? epDuration * 60
                      : Math.max(0, Math.min(epDuration * 60, options?.watchedSeconds ?? watchedMinutes * 60)),
                    watchedAt: nowIso,
                    watchedWithoutDate: false,
                    completed: epCompleted || Boolean(item.episodeWatches?.[epKey]?.completed),
                    unwatched: false,
                    updatedAt: nowIso,
                  },
                }
              : {}),
          };
          const nasWatchedCount = nextEpisodes
            ? nextEpisodes.filter((ep) => ep.watched).length
            : epCompleted
              ? (item.episodesWatchedCount ?? 0) + 1
              : item.episodesWatchedCount;
          const extCount =
            item.watchedExternalSeasons?.reduce((s, ex) => s + Math.max(1, ex.episodeCount), 0) ?? 0;
          const sortedEpisodes = nextEpisodes
            ? [...nextEpisodes].sort((a, b) => a.season - b.season || a.episode - b.episode)
            : [];
          const nextUnwatched = sortedEpisodes.find((ep) => !ep.watched);
          const nextCurEp = epCompleted
            ? nextUnwatched
              ? {
                  season: nextUnwatched.season,
                  episode: nextUnwatched.episode,
                  title: nextUnwatched.title,
                  durationMinutes: nextUnwatched.durationMinutes,
                }
              : sortedEpisodes.length > 0
                ? {
                    season: sortedEpisodes[sortedEpisodes.length - 1].season,
                    episode: sortedEpisodes[sortedEpisodes.length - 1].episode,
                    title: sortedEpisodes[sortedEpisodes.length - 1].title,
                    durationMinutes: sortedEpisodes[sortedEpisodes.length - 1].durationMinutes,
                  }
                : item.currentEpisode
                  ? { ...item.currentEpisode, episode: item.currentEpisode.episode + 1 }
                  : undefined
            : activeEp ?? item.currentEpisode;
          const nextEpKey = nextCurEp
            ? formatEpisodeWatchKey(nextCurEp.season, nextCurEp.episode)
            : null;
          const advancedToDifferentEpisode =
            epCompleted &&
            Boolean(nextCurEp && (nextCurEp.season !== playedS || nextCurEp.episode !== playedE));
          const nextWatchedMinutes = epCompleted
            ? advancedToDifferentEpisode
              ? nextEpKey
                ? nextEpisodeWatches[nextEpKey]?.watchedMinutes ?? 0
                : 0
              : epDuration
            : Math.max(0, Math.min(epDuration, watchedMinutes));
          return {
            ...item,
            episodes: nextEpisodes,
            ...(Object.keys(nextEpisodeWatches).length > 0
              ? { episodeWatches: nextEpisodeWatches }
              : {}),
            watchedMinutes: nextWatchedMinutes,
            watchedSeconds: epCompleted
              ? (nextCurEp ? nextEpisodeWatches[nextEpKey ?? '']?.watchedSeconds ?? 0 : 0)
              : Math.max(0, Math.min(epDuration * 60, options?.watchedSeconds ?? watchedMinutes * 60)),
            episodesWatchedCount: nasWatchedCount + extCount,
            lastWatchedAt: nowIso,
            watchedWithoutDate: false,
            watchUpdatedAt: nowIso,
            currentEpisode: nextCurEp,
          };
        }
        const itemTotalDur = Math.max(
          1,
          item.totalDurationMinutes || (watchedMinutes > 0 ? watchedMinutes : 90)
        );
        const movieCompleted = Boolean(
          options?.completed || (watchedMinutes > 0 && watchedMinutes >= itemTotalDur * 0.95)
        );
        return {
          ...item,
          watchedMinutes: movieCompleted
            ? itemTotalDur
            : Math.max(0, Math.min(itemTotalDur, watchedMinutes)),
          watchedSeconds: movieCompleted
            ? itemTotalDur * 60
            : Math.max(0, Math.min(itemTotalDur * 60, options?.watchedSeconds ?? watchedMinutes * 60)),
          lastWatchedAt: nowIso,
          watchedWithoutDate: false,
          watchUpdatedAt: nowIso,
        };
      };

      if (isLocalFallbackToken(token)) {
        const localCatalog = readLocalBridgeCatalog();
        const memCatalog = libraryItemsRef.current;
        const baseCatalog =
          memCatalog.length > 0 && memCatalog.length >= localCatalog.length
            ? memCatalog
            : localCatalog.length > 0
              ? localCatalog
              : memCatalog;
        const updatedCatalog = baseCatalog.map(applyProgressUpdate);
        const cleanCatalog = stripEphemeralMediaUrlForCatalog(updatedCatalog);
        saveLocalBridgeCatalog(cleanCatalog);
        const bridgeUsername = resolveCanonicalUsername(
          user?.username,
          currentUsernameRef.current,
          fallbackBuffer?.user?.username,
          readStoredSession()?.user?.username
        );
        let updatedHistory = syncBridgeWatchHistoryFromItems(cleanCatalog, {
          username: bridgeUsername,
          markMissingAsDeleted: true,
        });
        let nextLiveItems =
          memCatalog.length > 0
            ? memCatalog.map(applyProgressUpdate)
            : updatedCatalog;
        libraryItemsRef.current = nextLiveItems;
        setLibraryItems(nextLiveItems);
        const isMidPlaybackKeepOpenTick = Boolean(
          options?.keepPlayerOpen && !options?.completed && !incrementEpisode
        );
        if (!isMidPlaybackKeepOpenTick) {
          setStatistics(buildBridgeStatistics(nextLiveItems, updatedHistory));
          setRecommendations(buildBridgeRecommendations(nextLiveItems, savedCollections));
        }
        const updatedTargetItem = updatedCatalog.find((c) => c.id === mediaId);
        setActivePlayerItem((prev) => {
          if (!prev || prev.id !== mediaId || (syncedNasPath && prev.nasPath !== syncedNasPath)) {
            return prev;
          }
          if (options?.keepPlayerOpen) {
            return {
              ...prev,
              watchedMinutes,
              watchedSeconds: options?.watchedSeconds ?? watchedMinutes * 60,
            };
          }
          return {
            ...prev,
            watchedMinutes,
            watchedSeconds: options?.watchedSeconds ?? watchedMinutes * 60,
            currentEpisode:
              incrementEpisode && updatedTargetItem?.currentEpisode
                ? updatedTargetItem.currentEpisode
                : incrementEpisode && prev.currentEpisode
                  ? { ...prev.currentEpisode, episode: prev.currentEpisode.episode + 1 }
                  : prev.currentEpisode,
          };
        });

        const bridgeResolved = await resolveLiveBridgeTargetAndRoot(true);
        const targetHistoryRec = updatedHistory.find((h) => h.mediaId === mediaId);
        const walEvent: BridgeWatchWalEvent = {
          id: `wal_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          username: bridgeResolved.safeBridgeUser,
          mediaId,
          nasPath: updatedTargetItem?.nasPath ?? syncedNasPath,
          title: updatedTargetItem?.title ?? syncedItem?.title,
          kind: updatedTargetItem?.kind ?? syncedItem?.kind,
          watchedMinutes,
          incrementEpisode,
          completed: Boolean(options?.completed),
          season: activeEp?.season,
          episode: activeEp?.episode,
          episodeTitle: activeEp?.title,
          updatedAt: nowIso,
          historyRecord: targetHistoryRec,
        };
        const keepaliveFlag = Boolean(options?.keepalive);

        const canonicalCommit = await commitCanonicalBridgeUserDb({
          preferLocalSections: ['watchHistory'],
          mirrorLegacyFiles: !isMidPlaybackKeepOpenTick,
          keepalive: keepaliveFlag,
          mediaId,
          nasPath: updatedTargetItem?.nasPath ?? syncedNasPath,
          title: updatedTargetItem?.title ?? syncedItem?.title,
          kind: updatedTargetItem?.kind ?? syncedItem?.kind,
          historyRecord: targetHistoryRec,
          walEvent,
          mutate: (db) => ({
            ...db,
            watchHistory: updatedHistory,
            watchHistoryUpdatedAt: nowIso,
          }),
        });
        updatedHistory = canonicalCommit.db.watchHistory;
        if (canonicalCommit.db.watchHistory.length > 0) {
          const syncedItems = applyBridgeHistoryWatchStateToItems(
            applyBridgeHistoryRatingsToItems(cleanCatalog, updatedHistory),
            updatedHistory
          );
          saveLocalBridgeCatalog(stripEphemeralMediaUrlForCatalog(syncedItems));
          nextLiveItems = syncedItems.map((item) => ({
            ...item,
            coverUrl: resolveEffectiveMediaCoverUrl(item),
            uploadedMimeType:
              item.uploadedMimeType ||
              (item.nasPath ? inferMimeTypeFromPath(item.nasPath) : undefined),
            mediaUrl:
              resolvePlayableNasMediaUrl(item, bridgeResolved.bridgeTarget, token) ?? item.mediaUrl,
          }));
          libraryItemsRef.current = nextLiveItems;
          setLibraryItems(nextLiveItems);
          if (!isMidPlaybackKeepOpenTick) {
            setStatistics(buildBridgeStatistics(nextLiveItems, updatedHistory));
            setRecommendations(
              buildBridgeRecommendations(nextLiveItems, canonicalCommit.db.collections, updatedHistory)
            );
          }
        }

        if (bridgeResolved.bridgeTarget) {
          const { bridgeTarget, backendRoot } = bridgeResolved;
          let remoteWalRaw = lastBridgeWalRawRef.current;
          if (!isMidPlaybackKeepOpenTick || !remoteWalRaw) {
            const remoteWalRes = await readFileFromNasBridge({
              ...bridgeTarget,
              targetPath: `${backendRoot}/wal/watch-state.json`,
            }).catch(() => null);
            if (remoteWalRes?.ok && remoteWalRes.content) {
              remoteWalRaw = remoteWalRes.content;
            }
          }
          const walArray = appendBridgeWatchWalEvents(remoteWalRaw, walEvent);
          const walContent = JSON.stringify(walArray);
          lastBridgeWalRawRef.current = walContent;
          await writeFileToNasBridge({
            ...bridgeTarget,
            targetPath: `${backendRoot}/wal/watch-state.json`,
            content: walContent,
            contentType: 'application/json; charset=utf-8',
            keepalive: keepaliveFlag,
          }).catch(() => null);

          if (!isMidPlaybackKeepOpenTick) {
            const cleanCatalogForWrite = stripEphemeralMediaUrlForCatalog(nextLiveItems);
            const catalogContent = JSON.stringify(cleanCatalogForWrite);
            lastBridgeCatalogRawRef.current = catalogContent;
            await writeFileToNasBridge({
              ...bridgeTarget,
              targetPath: `${backendRoot}/config/catalog.json`,
              content: catalogContent,
              contentType: 'application/json; charset=utf-8',
            }).catch(() => null);
          }
        }
        return;
      }
      const res = await fetch('/api/nas/watch-state', {
        method: 'POST',
        keepalive: options?.keepalive ?? true,
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({
          mediaId,
          watchedMinutes,
          incrementEpisode,
          completed: Boolean(options?.completed),
          season: activeEp?.season,
          episode: activeEp?.episode,
          episodeTitle: activeEp?.title,
          watchedSeconds: options?.watchedSeconds,
          positionUpdatedAtMs: options?.positionUpdatedAtMs,
        }),
      });
      if (res.ok) {
        const payload = (await res.json().catch(() => null)) as {
          historyUpdatedAt?: string | null;
        } | null;
        if (payload?.historyUpdatedAt) {
          lastKnownHistoryUpdatedAtRef.current = payload.historyUpdatedAt;
        }
        setLibraryItems((prev) => {
          const next = prev.map(applyProgressUpdate);
          libraryItemsRef.current = next;
          return next;
        });
        const needsServerWatchRefresh = Boolean(
          options?.completed || incrementEpisode || !options?.keepPlayerOpen
        );
        if (needsServerWatchRefresh) {
          await loadAllNasData(token, { silent: true, watchStateOnly: true });
        }
        setActivePlayerItem((prev) => {
          if (!prev || prev.id !== mediaId || (syncedNasPath && prev.nasPath !== syncedNasPath)) {
            return prev;
          }
          if (options?.keepPlayerOpen) {
            return {
              ...prev,
              watchedMinutes,
              watchedSeconds: options?.watchedSeconds ?? watchedMinutes * 60,
            };
          }
          return {
            ...prev,
            watchedMinutes,
            watchedSeconds: options?.watchedSeconds ?? watchedMinutes * 60,
            currentEpisode:
              incrementEpisode && prev.currentEpisode
                ? { ...prev.currentEpisode, episode: prev.currentEpisode.episode + 1 }
                : prev.currentEpisode,
          };
        });
      }
    })();

    inFlightWatchSyncPromisesRef.current.add(syncTask);
    try {
      await syncTask;
    } finally {
      inFlightWatchSyncPromisesRef.current.delete(syncTask);
    }
  };

  const handleMarkWatchedState = useCallback(
    async (
      mediaId: string,
      scope: 'item' | 'season' | 'episode',
      watched: boolean,
      episode?: { season: number; episode: number },
      options?: MarkWatchedDateOptions
    ) => {
      if (!token) return;
      const resolvedSeason = options?.season ?? episode?.season;
      const effectiveEpRef =
        episode ?? (resolvedSeason ? { season: resolvedSeason, episode: 0 } : undefined);

      if (isLocalFallbackToken(token)) {
        const isWithoutDate =
          options?.dateMode === 'without_date' || options?.watchedAt === null;
        const resolvedIso = isWithoutDate
          ? null
          : options?.watchedAt && !Number.isNaN(Date.parse(options.watchedAt))
            ? new Date(options.watchedAt).toISOString()
            : new Date().toISOString();
        const markNowIso = new Date().toISOString();

        const applyWatchedUpdate = (item: NasMediaItem): NasMediaItem => {
          if (item.id !== mediaId) return item;
          if (scope === 'episode' && episode && item.episodes && item.episodes.length > 0) {
            const epKey = formatEpisodeWatchKey(episode.season, episode.episode);
            const targetEp = item.episodes.find(
              (ep) => ep.season === episode.season && ep.episode === episode.episode
            );
            const nextEpisodes = item.episodes.map((ep) =>
              ep.season === episode.season && ep.episode === episode.episode
                ? {
                    ...ep,
                    watched,
                    ...(watched
                      ? { watchedAt: resolvedIso, watchedWithoutDate: isWithoutDate }
                      : { watchedAt: undefined, watchedWithoutDate: undefined }),
                  }
                : ep
            );
            const nextEpisodeWatches: Record<string, EpisodeWatchRecord> = {
              ...(item.episodeWatches ?? {}),
            };
            if (watched && targetEp) {
              nextEpisodeWatches[epKey] = {
                season: episode.season,
                episode: episode.episode,
                episodeTitle: targetEp.title,
                episodeSummary: targetEp.summary,
                watchedMinutes: Math.max(1, targetEp.durationMinutes || item.totalDurationMinutes || 42),
                watchedAt: resolvedIso,
                watchedWithoutDate: isWithoutDate,
                completed: true,
                unwatched: false,
                updatedAt: markNowIso,
              };
            } else {
              nextEpisodeWatches[epKey] = {
                season: episode.season,
                episode: episode.episode,
                episodeTitle: targetEp?.title || nextEpisodeWatches[epKey]?.episodeTitle || `Folge ${episode.episode}`,
                episodeSummary: targetEp?.summary || nextEpisodeWatches[epKey]?.episodeSummary,
                watchedMinutes: 0,
                watchedAt: null,
                watchedWithoutDate: false,
                completed: false,
                unwatched: true,
                updatedAt: markNowIso,
              };
            }
            const nasWatchedCount = nextEpisodes.filter((ep) => Boolean(ep.watched)).length;
            const extSeasons = item.watchedExternalSeasons ?? [];
            const extWatchedCount = extSeasons.reduce(
              (sum, s) => sum + Math.max(1, s.episodeCount),
              0
            );
            const totalWatchedCount = nasWatchedCount + extWatchedCount;
            const nextUnwatched = nextEpisodes.find((ep) => !ep.watched) ?? nextEpisodes[0];
            const totalMin = Math.max(1, item.totalDurationMinutes || nextEpisodes.length * 42);
            const nasMinutes =
              nasWatchedCount > 0
                ? Math.max(1, Math.round((nasWatchedCount / nextEpisodes.length) * totalMin))
                : 0;
            const nextMinutes = nasMinutes + extWatchedCount * 42;
            const latestEpTimestamp =
              totalWatchedCount > 0
                ? pickLatestWatchTimestamp([
                    ...Object.values(nextEpisodeWatches)
                      .filter((ew) => ew && !ew.unwatched)
                      .map((ew) => ({
                        watchedAt: ew.watchedAt,
                        watchedWithoutDate: ew.watchedWithoutDate,
                      })),
                    ...(item.watchedExternalSeasons ?? []).map((s) => ({
                      watchedAt: s.watchedAt,
                      watchedWithoutDate: s.watchedWithoutDate,
                    })),
                  ])
                : { lastWatchedAt: null, watchedWithoutDate: false };
            const nextLastWatchedAt =
              latestEpTimestamp.lastWatchedAt ??
              (watched ? resolvedIso : totalWatchedCount > 0 ? item.lastWatchedAt : null);
            const nextWithoutDate =
              totalWatchedCount > 0
                ? latestEpTimestamp.watchedWithoutDate && !nextLastWatchedAt
                : false;
            return {
              ...item,
              episodes: nextEpisodes,
              episodeWatches:
                Object.keys(nextEpisodeWatches).length > 0 ? nextEpisodeWatches : undefined,
              episodesWatchedCount: totalWatchedCount,
              totalEpisodes: nextEpisodes.length,
              watchedMinutes: nextMinutes,
              lastWatchedAt: nextLastWatchedAt,
              watchedWithoutDate: nextWithoutDate,
              watchUpdatedAt: markNowIso,
              currentEpisode: nextUnwatched
                ? {
                    season: nextUnwatched.season,
                    episode: nextUnwatched.episode,
                    title: nextUnwatched.title,
                    durationMinutes: nextUnwatched.durationMinutes,
                  }
                : item.currentEpisode,
            };
          }

          if (scope === 'season' && typeof resolvedSeason === 'number' && resolvedSeason >= 1) {
            const currentEpisodes = item.episodes ?? [];
            const nasSeasonEps = currentEpisodes.filter((ep) => ep.season === resolvedSeason);
            const nextEpisodes =
              currentEpisodes.length > 0
                ? currentEpisodes.map((ep) =>
                    ep.season === resolvedSeason
                      ? {
                          ...ep,
                          watched,
                          ...(watched
                            ? { watchedAt: resolvedIso, watchedWithoutDate: isWithoutDate }
                            : { watchedAt: undefined, watchedWithoutDate: undefined }),
                        }
                      : ep
                  )
                : currentEpisodes;

            const nextEpisodeWatches: Record<string, EpisodeWatchRecord> = {
              ...(item.episodeWatches ?? {}),
            };
            for (const ep of nasSeasonEps) {
              const epKey = formatEpisodeWatchKey(ep.season, ep.episode);
              if (watched) {
                const prevEp = nextEpisodeWatches[epKey];
                nextEpisodeWatches[epKey] = {
                  season: ep.season,
                  episode: ep.episode,
                  episodeTitle: ep.title,
                  episodeSummary: ep.summary,
                  watchedMinutes: Math.max(1, ep.durationMinutes || item.totalDurationMinutes || 42),
                  watchedAt: prevEp && !prevEp.unwatched ? (prevEp.watchedAt ?? resolvedIso) : resolvedIso,
                  watchedWithoutDate: prevEp && !prevEp.unwatched ? prevEp.watchedWithoutDate : isWithoutDate,
                  completed: true,
                  unwatched: false,
                  updatedAt: markNowIso,
                };
              } else {
                nextEpisodeWatches[epKey] = {
                  season: ep.season,
                  episode: ep.episode,
                  episodeTitle: ep.title,
                  episodeSummary: ep.summary,
                  watchedMinutes: 0,
                  watchedAt: null,
                  watchedWithoutDate: false,
                  completed: false,
                  unwatched: true,
                  updatedAt: markNowIso,
                };
              }
            }
            if (!watched) {
              for (const [k, rec] of Object.entries(nextEpisodeWatches)) {
                if (rec.season === resolvedSeason && !rec.unwatched) {
                  nextEpisodeWatches[k] = {
                    ...rec,
                    watchedMinutes: 0,
                    watchedAt: null,
                    watchedWithoutDate: false,
                    completed: false,
                    unwatched: true,
                    updatedAt: markNowIso,
                  };
                }
              }
            }

            let nextExtSeasons = [...(item.watchedExternalSeasons ?? [])];
            if (watched) {
              const extCount =
                nasSeasonEps.length === 0
                  ? Math.max(1, options?.seasonEpisodeCount ?? 8)
                  : typeof options?.seasonEpisodeCount === 'number' &&
                      options.seasonEpisodeCount > nasSeasonEps.length
                    ? options.seasonEpisodeCount - nasSeasonEps.length
                    : 0;
              if (extCount > 0) {
                nextExtSeasons = nextExtSeasons.filter((s) => s.season !== resolvedSeason);
                nextExtSeasons.push({
                  season: resolvedSeason,
                  episodeCount: extCount,
                  watchedAt: resolvedIso,
                  watchedWithoutDate: isWithoutDate,
                });
                nextExtSeasons.sort((a, b) => a.season - b.season);
              }
            } else {
              nextExtSeasons = nextExtSeasons.filter((s) => s.season !== resolvedSeason);
            }

            const nasWatchedCount = nextEpisodes.filter((ep) => Boolean(ep.watched)).length;
            const extWatchedCount = nextExtSeasons.reduce(
              (sum, s) => sum + Math.max(1, s.episodeCount),
              0
            );
            const totalWatchedCount = nasWatchedCount + extWatchedCount;
            const nextUnwatched = nextEpisodes.find((ep) => !ep.watched) ?? nextEpisodes[0];
            const totalNasMin = Math.max(
              1,
              item.totalDurationMinutes || Math.max(1, nextEpisodes.length) * 42
            );
            const nasMinutes =
              nasWatchedCount > 0 && nextEpisodes.length > 0
                ? Math.max(1, Math.round((nasWatchedCount / nextEpisodes.length) * totalNasMin))
                : 0;
            const avgExtRuntime = Math.max(20, options?.seasonRuntimeMinutes ?? 42);
            const nextMinutes =
              totalWatchedCount > 0 ? nasMinutes + extWatchedCount * avgExtRuntime : 0;
            const latestSeasonTimestamp =
              totalWatchedCount > 0
                ? pickLatestWatchTimestamp([
                    ...Object.values(nextEpisodeWatches)
                      .filter((ew) => ew && !ew.unwatched)
                      .map((ew) => ({
                        watchedAt: ew.watchedAt,
                        watchedWithoutDate: ew.watchedWithoutDate,
                      })),
                    ...nextExtSeasons.map((s) => ({
                      watchedAt: s.watchedAt,
                      watchedWithoutDate: s.watchedWithoutDate,
                    })),
                  ])
                : { lastWatchedAt: null, watchedWithoutDate: false };
            const nextLastWatchedAt =
              latestSeasonTimestamp.lastWatchedAt ??
              (watched ? resolvedIso : totalWatchedCount > 0 ? item.lastWatchedAt : null);
            const nextWithoutDate =
              totalWatchedCount > 0
                ? latestSeasonTimestamp.watchedWithoutDate && !nextLastWatchedAt
                : false;

            return {
              ...item,
              episodes: nextEpisodes,
              episodeWatches:
                Object.keys(nextEpisodeWatches).length > 0 ? nextEpisodeWatches : undefined,
              watchedExternalSeasons: nextExtSeasons,
              episodesWatchedCount: totalWatchedCount,
              totalEpisodes: nextEpisodes.length,
              watchedMinutes: nextMinutes,
              lastWatchedAt: nextLastWatchedAt,
              watchedWithoutDate: nextWithoutDate,
              watchUpdatedAt: markNowIso,
              currentEpisode: nextUnwatched
                ? {
                    season: nextUnwatched.season,
                    episode: nextUnwatched.episode,
                    title: nextUnwatched.title,
                    durationMinutes: nextUnwatched.durationMinutes,
                  }
                : item.currentEpisode,
            };
          }

          const nextMinutes = watched ? Math.max(1, item.totalDurationMinutes || 60) : 0;
          const nextEpisodes =
            item.episodes && item.episodes.length > 0
              ? item.episodes.map((ep) => ({
                  ...ep,
                  watched,
                  ...(watched
                    ? { watchedAt: resolvedIso, watchedWithoutDate: isWithoutDate }
                    : { watchedAt: undefined, watchedWithoutDate: undefined }),
                }))
              : item.episodes;
          const nextEpisodeWatches: Record<string, EpisodeWatchRecord> | undefined =
            watched && item.kind === 'series' && nextEpisodes && nextEpisodes.length > 0
              ? Object.fromEntries(
                  nextEpisodes.map((ep) => [
                    formatEpisodeWatchKey(ep.season, ep.episode),
                    {
                      season: ep.season,
                      episode: ep.episode,
                      episodeTitle: ep.title,
                      episodeSummary: ep.summary,
                      watchedMinutes: Math.max(1, ep.durationMinutes || item.totalDurationMinutes || 42),
                      watchedAt: resolvedIso,
                      watchedWithoutDate: isWithoutDate,
                      completed: true,
                      unwatched: false,
                      updatedAt: markNowIso,
                    },
                  ])
                )
              : undefined;
          const nextExtSeasons = watched ? item.watchedExternalSeasons : [];
          const extCount = (nextExtSeasons ?? []).reduce(
            (sum, s) => sum + Math.max(1, s.episodeCount),
            0
          );
          return {
            ...item,
            watchedMinutes: nextMinutes,
            lastWatchedAt: watched ? resolvedIso : null,
            watchedWithoutDate: watched ? isWithoutDate : false,
            watchUpdatedAt: markNowIso,
            episodes: nextEpisodes,
            episodeWatches: nextEpisodeWatches,
            watchedExternalSeasons: nextExtSeasons,
            episodesWatchedCount:
              item.kind === 'series'
                ? watched
                  ? (item.totalEpisodes ?? nextEpisodes?.length ?? 1) + extCount
                  : 0
                : item.episodesWatchedCount,
            ...(item.kind === 'series' && !watched && nextEpisodes?.[0]
              ? {
                  currentEpisode: {
                    season: nextEpisodes[0].season,
                    episode: nextEpisodes[0].episode,
                    title: nextEpisodes[0].title,
                    durationMinutes: nextEpisodes[0].durationMinutes,
                  },
                }
              : {}),
          };
        };

        const localCatalog = readLocalBridgeCatalog();
        const memCatalog = libraryItemsRef.current;
        const baseCatalog =
          memCatalog.length > 0 && memCatalog.length >= localCatalog.length
            ? memCatalog
            : localCatalog.length > 0
              ? localCatalog
              : memCatalog;
        const updatedCatalog = baseCatalog.map(applyWatchedUpdate);
        const cleanCatalog = stripEphemeralMediaUrlForCatalog(updatedCatalog);
        saveLocalBridgeCatalog(cleanCatalog);
        const bridgeUsername = resolveCanonicalUsername(
          user?.username,
          currentUsernameRef.current,
          fallbackBuffer?.user?.username,
          readStoredSession()?.user?.username
        );
        const updatedTargetItem = updatedCatalog.find((it) => it.id === mediaId);
        const targetStillWatched = updatedTargetItem
          ? isBridgeMediaItemWatched(updatedTargetItem)
          : false;
        let updatedHistory = syncBridgeWatchHistoryFromItems(cleanCatalog, {
          username: bridgeUsername,
          markMissingAsDeleted: true,
        });
        if (!targetStillWatched && updatedTargetItem) {
          const withoutRemoved = updatedHistory.filter((h) => h.mediaId !== mediaId);
          updatedHistory = saveLocalBridgeWatchHistory(
            [
              ...withoutRemoved,
              {
                mediaId: updatedTargetItem.id,
                title: updatedTargetItem.title,
                ...(updatedTargetItem.originalTitle
                  ? { originalTitle: updatedTargetItem.originalTitle }
                  : {}),
                mediaType: updatedTargetItem.kind,
                genre: updatedTargetItem.genre || 'Allgemein',
                year: updatedTargetItem.year,
                coverUrl: updatedTargetItem.coverUrl,
                watchedMinutes: 0,
                episodesWatched: 0,
                watchedEpisodeKeys: [],
                timestamp: null,
                watchedWithoutDate: false,
                unwatched: true,
                fsk: updatedTargetItem.fsk,
                deletedFromNas: false,
                updatedAt: markNowIso,
              },
            ],
            bridgeUsername
          );
        }
        let nextLiveItems =
          memCatalog.length > 0 ? memCatalog.map(applyWatchedUpdate) : updatedCatalog;
        libraryItemsRef.current = nextLiveItems;
        setLibraryItems(nextLiveItems);
        setStatistics(buildBridgeStatistics(nextLiveItems, updatedHistory));
        setRecommendations(
          buildBridgeRecommendations(nextLiveItems, savedCollectionsRef.current, updatedHistory)
        );
        const bridgeResolved = await resolveLiveBridgeTargetAndRoot(true);
        const targetHistoryRec = updatedHistory.find((h) => h.mediaId === mediaId);
        const walEvent: BridgeWatchWalEvent = {
          id: `wal_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          username: bridgeResolved.safeBridgeUser,
          mediaId,
          nasPath: updatedTargetItem?.nasPath,
          title: updatedTargetItem?.title,
          kind: updatedTargetItem?.kind,
          watchedMinutes: updatedTargetItem?.watchedMinutes ?? 0,
          completed: watched && scope === 'item',
          unwatched: !targetStillWatched,
          season: resolvedSeason,
          episode: episode?.episode,
          updatedAt: markNowIso,
          historyRecord: targetHistoryRec,
        };
        const canonicalCommit = await commitCanonicalBridgeUserDb({
          preferLocalSections: ['watchHistory'],
          mirrorLegacyFiles: true,
          keepalive: true,
          mediaId,
          nasPath: updatedTargetItem?.nasPath,
          title: updatedTargetItem?.title,
          kind: updatedTargetItem?.kind,
          historyRecord: targetHistoryRec,
          walEvent,
          mutate: (db) => ({
            ...db,
            watchHistory: updatedHistory,
            watchHistoryUpdatedAt: markNowIso,
          }),
        });
        updatedHistory = canonicalCommit.db.watchHistory;
        if (updatedHistory.length > 0) {
          const mergedItems = applyBridgeHistoryWatchStateToItems(
            applyBridgeHistoryRatingsToItems(cleanCatalog, updatedHistory),
            updatedHistory
          );
          saveLocalBridgeCatalog(stripEphemeralMediaUrlForCatalog(mergedItems));
          nextLiveItems = mergedItems.map((item) => ({
            ...item,
            coverUrl: resolveEffectiveMediaCoverUrl(item),
            uploadedMimeType:
              item.uploadedMimeType ||
              (item.nasPath ? inferMimeTypeFromPath(item.nasPath) : undefined),
            mediaUrl:
              resolvePlayableNasMediaUrl(item, bridgeResolved.bridgeTarget, token) ?? item.mediaUrl,
          }));
          libraryItemsRef.current = nextLiveItems;
          setLibraryItems(nextLiveItems);
          setStatistics(buildBridgeStatistics(nextLiveItems, updatedHistory));
          setRecommendations(
            buildBridgeRecommendations(nextLiveItems, canonicalCommit.db.collections, updatedHistory)
          );
        }
        if (bridgeResolved.bridgeTarget) {
          const { bridgeTarget, backendRoot } = bridgeResolved;
          const remoteWalRes = await readFileFromNasBridge({
            ...bridgeTarget,
            targetPath: `${backendRoot}/wal/watch-state.json`,
          }).catch(() => null);
          const remoteWalRaw =
            remoteWalRes?.ok && remoteWalRes.content
              ? remoteWalRes.content
              : lastBridgeWalRawRef.current;
          const walArray = appendBridgeWatchWalEvents(remoteWalRaw, walEvent);
          const cleanCatalogForWrite = stripEphemeralMediaUrlForCatalog(nextLiveItems);
          const catalogContent = JSON.stringify(cleanCatalogForWrite);
          const walContent = JSON.stringify(walArray);
          lastBridgeCatalogRawRef.current = catalogContent;
          lastBridgeWalRawRef.current = walContent;

          await Promise.allSettled([
            writeFileToNasBridge({
              ...bridgeTarget,
              targetPath: `${backendRoot}/config/catalog.json`,
              content: catalogContent,
              contentType: 'application/json; charset=utf-8',
            }).catch(() => null),
            writeFileToNasBridge({
              ...bridgeTarget,
              targetPath: `${backendRoot}/wal/watch-state.json`,
              content: walContent,
              contentType: 'application/json; charset=utf-8',
            }).catch(() => null),
          ]);
        }
        void updateOfflineDownloadWatchedState(mediaId, scope, watched, effectiveEpRef)
          .then(() => refreshOfflineDownloads())
          .catch(() => null);
        return;
      }
      const res = await fetch('/api/nas/watch-state/mark', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({
          mediaId,
          scope,
          watched,
          season: resolvedSeason,
          episode: episode?.episode,
          seasonEpisodeCount: options?.seasonEpisodeCount,
          seasonRuntimeMinutes: options?.seasonRuntimeMinutes,
          watchedAt: options?.watchedAt,
          dateMode: options?.dateMode,
        }),
      });
      if (res.ok) {
        await loadAllNasData(token, { silent: true, watchStateOnly: true });
        void updateOfflineDownloadWatchedState(mediaId, scope, watched, effectiveEpRef)
          .then(() => refreshOfflineDownloads())
          .catch(() => null);
      }
    },
    [
      token,
      authHeaders,
      commitCanonicalBridgeUserDb,
      loadAllNasData,
      refreshOfflineDownloads,
      resolveLiveBridgeTargetAndRoot,
      fallbackBuffer?.user?.username,
      user?.username,
    ]
  );

  const buildPlayableMediaItem = (
    item: NasMediaItem,
    episode?: NasSeriesEpisode
  ): NasMediaItem => {
    if (!episode) return item;
    const epKey = formatEpisodeWatchKey(episode.season, episode.episode);
    const epWatch = item.episodeWatches?.[epKey];
    const epDur = Math.max(1, episode.durationMinutes || item.totalDurationMinutes || 42);
    const matchesCurrentEp =
      item.currentEpisode?.season === episode.season &&
      item.currentEpisode?.episode === episode.episode;
    const rawSavedMin = episode.watched
      ? 0
      : epWatch && epWatch.watchedMinutes > 0
        ? epWatch.watchedMinutes
        : matchesCurrentEp && item.watchedMinutes > 0
          ? item.watchedMinutes
          : 0;
    const rawSavedSec = episode.watched
      ? 0
      : epWatch && typeof epWatch.watchedSeconds === 'number'
        ? epWatch.watchedSeconds
        : matchesCurrentEp && typeof item.watchedSeconds === 'number'
          ? item.watchedSeconds
          : rawSavedMin * 60;
    const resumeMin = rawSavedMin >= epDur * 0.95 ? 0 : Math.max(0, rawSavedMin);
    const resumeSec = rawSavedMin >= epDur * 0.95 ? 0 : Math.max(0, rawSavedSec);
    return {
      ...item,
      nasPath: episode.nasPath,
      watchedMinutes: resumeMin,
      watchedSeconds: resumeSec,
      totalDurationMinutes: episode.durationMinutes,
      currentEpisode: {
        season: episode.season,
        episode: episode.episode,
        title: episode.title,
        durationMinutes: episode.durationMinutes,
      },
    };
  };

  const syncActiveMediaToSmartHome = useCallback(
    async (
      mediaId: string | null,
      title: string | null,
      playbackState: 'PLAYING' | 'PAUSED' | 'IDLE'
    ) => {
      if (!token) return;
      try {
        const res = await fetch('/api/nas/smarthome/active-media', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ mediaId, title, playbackState }),
        });
        if (res.ok) {
          const data = (await res.json()) as { remoteState?: SmartHomeRemoteState };
          if (data.remoteState) {
            lastSmartHomeSeqRef.current = data.remoteState.commandSeq;
            updateSmartHomeStateIfChanged(data.remoteState);
          }
        }
      } catch {
        // Still tolerieren
      }
    },
    [token]
  );

  const enrichPlayableItemWithStreamUrl = useCallback(
    (rawItem: NasMediaItem, forceRefresh = false): NasMediaItem => {
      const resolvedUrl = resolvePlayableNasMediaUrl(rawItem, activeBridgeTarget, token, {
        forceRefresh,
      });
      const inferredMime =
        rawItem.uploadedMimeType ||
        (rawItem.nasPath ? inferMimeTypeFromPath(rawItem.nasPath) : undefined);
      return {
        ...rawItem,
        uploadedMimeType: inferredMime,
        mediaUrl: resolvedUrl ?? rawItem.mediaUrl,
      };
    },
    [activeBridgeTarget, token]
  );

  const setActivePlayerWithBlobCleanup = useCallback((nextItem: NasMediaItem | null) => {
    const prevUrl = activeOfflineBlobUrlRef.current;
    const nextUrl = nextItem?.mediaUrl?.startsWith('blob:') ? nextItem.mediaUrl : null;
    if (prevUrl && prevUrl !== nextUrl) {
      URL.revokeObjectURL(prevUrl);
    }
    activeOfflineBlobUrlRef.current = nextUrl;
    if (!nextItem) {
      controlNativeInAppVideoPlayback({ action: 'release' });
      notifyNativeInternalMediaPlayerOpen(false);
      setNativePlayerImmersiveFullscreen(false);
      void exitBrowserImmersiveFullscreen();
      setIsPlayerMinimized(false);
      setMiniPlayerState(null);
    } else {
      setPlayerLaunchNonce((n) => n + 1);
      if (nextItem.kind !== 'music') {
        setIsPlayerMinimized(false);
        if (
          !isNativeAndroidShell() &&
          (displayInfo.isTouch ||
            displayInfo.deviceForm === 'tablet' ||
            displayInfo.deviceForm === 'phone')
        ) {
          void requestBrowserImmersiveFullscreen();
        }
      }
    }
    setActivePlayerItem((prev) => {
      if (prev && nextItem && prev.id !== nextItem.id) {
        setPlaybackHistory((hist) => [...hist.slice(-29), prev]);
      }
      return nextItem;
    });
  }, [displayInfo.deviceForm, displayInfo.isTouch]);

  const handlePlayOfflineEntry = useCallback(
    async (entry: OfflineDownloadEntry) => {
      const resolvedBlob = await getOfflineBlobUrl(entry.downloadKey).catch(() => null);
      const snapshot = entry.mediaSnapshot;
      const playableOffline: NasMediaItem = {
        ...snapshot,
        mediaUrl: resolvedBlob?.url,
        isOfflinePlayback: true,
      };
      setPlayerResumeSpec(null);
      setIsPlayerMinimized(false);
      setActivePlayerWithBlobCleanup(playableOffline);
      void syncActiveMediaToSmartHome(playableOffline.id, playableOffline.title, 'PLAYING');
    },
    [setActivePlayerWithBlobCleanup, syncActiveMediaToSmartHome]
  );

  const handlePlayOffline = useCallback(
    (item: NasMediaItem, episode?: NasSeriesEpisode) => {
      const key = makeOfflineDownloadKey(item.id, episode);
      const entry = offlineDownloadsMap[key];
      if (entry) {
        void handlePlayOfflineEntry(entry);
        return;
      }
      const fallbackPlayable: NasMediaItem = {
        ...buildPlayableMediaItem(item, episode),
        isOfflinePlayback: true,
      };
      setActivePlayerWithBlobCleanup(fallbackPlayable);
      void syncActiveMediaToSmartHome(fallbackPlayable.id, fallbackPlayable.title, 'PLAYING');
    },
    [
      handlePlayOfflineEntry,
      offlineDownloadsMap,
      setActivePlayerWithBlobCleanup,
      syncActiveMediaToSmartHome,
    ]
  );

  const executeOfflineDownload = useCallback(
    async (item: NasMediaItem, episode?: NasSeriesEpisode) => {
      const playable = enrichPlayableItemWithStreamUrl(buildPlayableMediaItem(item, episode));
      const key = makeOfflineDownloadKey(item.id, episode);
      try {
        await downloadMediaForOffline({
          item,
          episode,
          streamUrl: playable.mediaUrl,
          onProgress: (progress) => {
            setOfflineProgressMap((prev) => ({
              ...prev,
              [progress.downloadKey]: progress,
            }));
          },
        });
        setOfflineProgressMap((prev) => {
          const next = { ...prev };
          delete next[key];
          return next;
        });
        await refreshOfflineDownloads();
      } catch (err) {
        setOfflineProgressMap((prev) => ({
          ...prev,
          [key]: {
            downloadKey: key,
            mediaId: item.id,
            title: episode ? `${item.title} · S${episode.season}E${episode.episode}` : item.title,
            status: 'error',
            loadedBytes: 0,
            totalBytes: null,
            percent: null,
            error:
              err instanceof Error
                ? err.message
                : 'Datei konnte nicht offline gespeichert werden.',
          },
        }));
      }
    },
    [enrichPlayableItemWithStreamUrl, refreshOfflineDownloads]
  );

  const handleApproveDeviceStorage = useCallback(async () => {
    try {
      const next = await approveDeviceAppStorage();
      setDeviceStorageConsent(next);
      setStorageStatusMessage(
        next.persistedStorage
          ? 'Gerätezugriff bestätigt und dauerhafter Speicher reserviert.'
          : 'Gerätezugriff für EntenCenter bestätigt.'
      );
      const pending = storagePermissionPrompt.pendingAction;
      setStoragePermissionPrompt({ open: false, pendingAction: null });
      if (pending) {
        await pending();
      }
    } catch (err) {
      setDeviceStorageConsent(getDeviceStorageConsent());
      setStorageStatusMessage(
        err instanceof Error
          ? err.message
          : 'Gerätezugriff wurde nicht genehmigt.'
      );
    }
  }, [storagePermissionPrompt]);

  const handlePickDeviceFolder = useCallback(async () => {
    try {
      const next = await pickAndAuthorizeDeviceFolder();
      setDeviceStorageConsent(next);
      setStorageStatusMessage(`Speicherort „${next.folderLabel}“ freigegeben.`);
      const pending = storagePermissionPrompt.pendingAction;
      setStoragePermissionPrompt({ open: false, pendingAction: null });
      if (pending) {
        await pending();
      }
    } catch (err) {
      setStorageStatusMessage(
        err instanceof Error ? err.message : 'Speicherordner-Freigabe abgebrochen.'
      );
    }
  }, [storagePermissionPrompt]);

  const handleRescanDeviceStorage = useCallback(async () => {
    setDownloadsLoading(true);
    setDownloadsError(null);
    try {
      const status = await verifyAndSyncAuthorizedDeviceFolder();
      await refreshOfflineDownloads();
      setStorageStatusMessage(
        status.folderName
          ? `Speicherordner „${status.folderName}“ geprüft (${status.fileCount} Dateien vorhanden).`
          : 'Gerätespeicher und Offline-Übersicht synchronisiert.'
      );
    } catch (err) {
      setDownloadsError(classifyNetworkError(err, 'Offline-Downloads'));
    } finally {
      setDownloadsLoading(false);
    }
  }, [refreshOfflineDownloads]);

  const handleRevokeDeviceStorage = useCallback(async () => {
    const next = await revokeDeviceStorageConsent();
    setDeviceStorageConsent(next);
    setStorageStatusMessage(null);
  }, []);

  const handleDownloadOffline = useCallback(
    async (item: NasMediaItem, episode?: NasSeriesEpisode) => {
      if (!deviceStorageConsent.granted) {
        setStoragePermissionPrompt({
          open: true,
          itemLabel: episode
            ? `${item.title} · S${String(episode.season).padStart(2, '0')}E${String(episode.episode).padStart(2, '0')}`
            : item.title,
          pendingAction: () => executeOfflineDownload(item, episode),
        });
        return;
      }
      await executeOfflineDownload(item, episode);
    },
    [deviceStorageConsent.granted, executeOfflineDownload]
  );

  const handleDownloadSeasonOffline = useCallback(
    async (item: NasMediaItem, season: number) => {
      const runSeason = async () => {
        const seasonEpisodes = (item.episodes ?? []).filter((ep) => ep.season === season);
        for (const ep of seasonEpisodes) {
          const key = makeOfflineDownloadKey(item.id, ep);
          if (!offlineDownloadsMap[key]) {
            await executeOfflineDownload(item, ep);
          }
        }
      };
      if (!deviceStorageConsent.granted) {
        setStoragePermissionPrompt({
          open: true,
          itemLabel: `${item.title} (Staffel ${season})`,
          pendingAction: runSeason,
        });
        return;
      }
      await runSeason();
    },
    [deviceStorageConsent.granted, executeOfflineDownload, offlineDownloadsMap]
  );

  const handleToggleOfflineWatched = useCallback(
    async (entry: OfflineDownloadEntry, watched: boolean) => {
      const scope = entry.kind === 'series' && entry.episode ? 'episode' : 'item';
      const epRef =
        entry.kind === 'series' && entry.episode
          ? { season: entry.episode.season, episode: entry.episode.episode }
          : undefined;
      await updateOfflineDownloadWatchedState(entry.mediaId, scope, watched, epRef).catch(
        () => null
      );
      await handleMarkWatchedState(entry.mediaId, scope, watched, epRef, {
        dateMode: 'now',
        watchedAt: new Date().toISOString(),
      }).catch(() => null);
      await refreshOfflineDownloads();
    },
    [handleMarkWatchedState, refreshOfflineDownloads]
  );

  const handleDeleteOffline = useCallback(
    async (downloadKey: string) => {
      await deleteOfflineDownload(downloadKey).catch(() => null);
      setOfflineProgressMap((prev) => {
        if (!(downloadKey in prev)) return prev;
        const next = { ...prev };
        delete next[downloadKey];
        return next;
      });
      await refreshOfflineDownloads();
    },
    [refreshOfflineDownloads]
  );

  const handleDeleteSeriesOffline = useCallback(
    async (mediaId: string) => {
      await deleteSeriesOfflineDownloads(mediaId).catch(() => null);
      await refreshOfflineDownloads();
    },
    [refreshOfflineDownloads]
  );

  const handleClearAllOffline = useCallback(async () => {
    await clearAllOfflineDownloads().catch(() => null);
    setOfflineProgressMap({});
    await refreshOfflineDownloads();
  }, [refreshOfflineDownloads]);

  const handlePlayItem = useCallback(
    (item: NasMediaItem, episode?: NasSeriesEpisode) => {
      const latestItem = libraryItemsRef.current.find((m) => m.id === item.id) ?? item;
      const requestedEpisode = episode;
      const matchedLatestEpisode =
        requestedEpisode && latestItem.episodes?.length
          ? latestItem.episodes.find(
              (ep) =>
                ep.season === requestedEpisode.season && ep.episode === requestedEpisode.episode
            ) ?? requestedEpisode
          : requestedEpisode;
      const targetEpisode =
        matchedLatestEpisode ??
        (latestItem.kind === 'series' && latestItem.episodes?.length && latestItem.currentEpisode
          ? latestItem.episodes.find(
              (ep) =>
                ep.season === latestItem.currentEpisode?.season &&
                ep.episode === latestItem.currentEpisode?.episode
            )
          : undefined);
      const offlineKey = makeOfflineDownloadKey(latestItem.id, targetEpisode ?? matchedLatestEpisode);
      const offlineEntry = offlineDownloadsMap[offlineKey];
      if (offlineEntry) {
        void handlePlayOfflineEntry(offlineEntry);
        return;
      }

      const playable = enrichPlayableItemWithStreamUrl(
        buildPlayableMediaItem(latestItem, matchedLatestEpisode),
        true
      );
      if (playable.kind === 'music' && preferences.audioPlayerMode === 'external') {
        setCopiedAudioPath(false);
        setExternalAudioItem(playable);
        return;
      }
      setPlayerResumeSpec(null);
      setIsPlayerMinimized(false);
      setActivePlayerWithBlobCleanup(playable);
      void syncActiveMediaToSmartHome(playable.id, playable.title, 'PLAYING');
    },
    [
      enrichPlayableItemWithStreamUrl,
      handlePlayOfflineEntry,
      offlineDownloadsMap,
      preferences.audioPlayerMode,
      setActivePlayerWithBlobCleanup,
      syncActiveMediaToSmartHome,
    ]
  );

  const applyPlaybackHandover = useCallback(
    (handover: PlaybackHandoverPayload) => {
      const targetMedia = libraryItemsRef.current.find((m) => m.id === handover.mediaId);
      if (!targetMedia) {
        setIncomingHandover(handover);
        setHandoverBannerNotice(
          `Übergabe für „${handover.mediaTitle}“ wartet noch auf den Mediathek-Abgleich.`
        );
        return;
      }
      const matchedEp =
        handover.episodeSeason !== undefined &&
        handover.episodeNumber !== undefined &&
        targetMedia.episodes?.length
          ? targetMedia.episodes.find(
              (ep) =>
                ep.season === handover.episodeSeason && ep.episode === handover.episodeNumber
            )
          : undefined;
      const built = buildPlayableMediaItem(targetMedia, matchedEp);
      const playable = enrichPlayableItemWithStreamUrl(built, true);
      const resumeSec = Math.max(0, Math.floor(handover.positionSec || 0));
      setPlayerResumeSpec({
        sec: resumeSec,
        paused: handover.status === 'paused',
      });
      setIsPlayerMinimized(false);
      setActivePlayerWithBlobCleanup(playable);
      void syncActiveMediaToSmartHome(
        playable.id,
        playable.title,
        handover.status === 'paused' ? 'PAUSED' : 'PLAYING'
      );
      dismissedHandoverIdsRef.current.add(handover.handoverId);
      setIncomingHandover(null);
      const mm = Math.floor(resumeSec / 60);
      const ss = String(resumeSec % 60).padStart(2, '0');
      setHandoverBannerNotice(
        `Wiedergabe von ${handover.fromDeviceName} bei ${mm}:${ss} übernommen.`
      );
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'handover:ack',
            handoverId: handover.handoverId,
            consume: true,
          })
        );
      }
      if (token && !isLocalFallbackToken(token)) {
        void clearPlaybackHandover(token);
      }
    },
    [enrichPlayableItemWithStreamUrl, setActivePlayerWithBlobCleanup, syncActiveMediaToSmartHome, token]
  );
  applyPlaybackHandoverRef.current = applyPlaybackHandover;

  useEffect(() => {
    if (!token || isLocalFallbackToken(token)) {
      setHouseholdDevices([]);
      setIncomingHandover(null);
      return;
    }
    let cancelled = false;
    void fetchPlaybackDevicesAndHandover(token)
      .then(({ devices, handover }) => {
        if (cancelled) return;
        setHouseholdDevices(devices);
        if (
          handover &&
          !dismissedHandoverIdsRef.current.has(handover.handoverId) &&
          (handover.fromDeviceId !== myDeviceId || handover.targetDeviceId === myDeviceId)
        ) {
          setIncomingHandover(handover);
        }
      })
      .catch(() => null);
    return () => {
      cancelled = true;
    };
  }, [myDeviceId, token]);

  useEffect(() => {
    if (!incomingHandover || libraryItems.length === 0) return;
    if (incomingHandover.targetDeviceId === myDeviceId) {
      applyPlaybackHandover(incomingHandover);
    }
  }, [applyPlaybackHandover, incomingHandover, libraryItems.length, myDeviceId]);

  useEffect(() => {
    if (!token || isLocalFallbackToken(token)) return;
    const sendPresence = () => {
      if (document.visibilityState === 'hidden') return;
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'device:playback',
            ...deviceRegistrationPayloadRef.current,
          })
        );
      }
    };
    sendPresence();
    if (!activePlayerItem) return;
    const presenceIntervalMs = displayInfo.isTv ? 45000 : 20000;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      if (document.documentElement.dataset.isTv === 'true' && isTvRemoteBusy(4000)) return;
      sendPresence();
    }, presenceIntervalMs);
    return () => {
      window.clearInterval(timer);
    };
  }, [
    activePlayerItem,
    displayInfo.isTv,
    miniPlayerState?.isPlaying,
    myDeviceKind,
    myDeviceName,
    token,
  ]);

  useEffect(() => {
    if (!handoverBannerNotice) return;
    const timer = window.setTimeout(() => setHandoverBannerNotice(null), 6000);
    return () => window.clearTimeout(timer);
  }, [handoverBannerNotice]);

  const handlePlayItemRef = useRef(handlePlayItem);
  handlePlayItemRef.current = handlePlayItem;

  const handleAdminAssistantAvatarUpdated = useCallback((nextAvatarUrl: string) => {
    setAssistantAvatarUrl(nextAvatarUrl);
  }, []);

  const handleAdminNotificationsBroadcasted = useCallback(() => {
    if (!token) return;
    if (isLocalFallbackToken(token)) {
      const nextAlerts = readBridgeNotifications();
      setNotifications((prev) => {
        if (
          prev.length === nextAlerts.length &&
          prev.every(
            (item, idx) =>
              item.id === nextAlerts[idx]?.id &&
              item.read === nextAlerts[idx]?.read &&
              item.createdAt === nextAlerts[idx]?.createdAt &&
              item.info === nextAlerts[idx]?.info &&
              item.seriesTitle === nextAlerts[idx]?.seriesTitle
          )
        ) {
          return prev;
        }
        return nextAlerts;
      });
      return;
    }
    void fetch('/api/nas/notifications', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { alerts?: NasNotification[] } | null) => {
        if (data && Array.isArray(data.alerts)) {
          const nextAlerts = data.alerts;
          setNotifications((prev) => {
            if (
              prev.length === nextAlerts.length &&
              prev.every(
                (item, idx) =>
                  item.id === nextAlerts[idx]?.id &&
                  item.read === nextAlerts[idx]?.read &&
                  item.createdAt === nextAlerts[idx]?.createdAt &&
                  item.info === nextAlerts[idx]?.info &&
                  item.seriesTitle === nextAlerts[idx]?.seriesTitle
              )
            ) {
              return prev;
            }
            return nextAlerts;
          });
        }
      })
      .catch(() => {});
  }, [token]);

  const handleAdminProfileUpdated = useCallback(
    (newToken: string, updatedUser: NasUser) => {
      justAuthenticatedTokenRef.current = newToken;
      persistStoredSession(newToken, updatedUser);
      setToken(newToken);
      setUser(updatedUser);
      void loadAllNasData(newToken);
    },
    [loadAllNasData]
  );

  const handleAdminNasItemsAdded = useCallback(() => {
    if (!token) return;
    if (isLocalFallbackToken(token)) {
      setNotifications(consolidateBridgeUnreadNasAddedNotifications());
    }
    void loadAllNasData(token);
  }, [loadAllNasData, token]);

  const handleOpenMediaFromNotification = useCallback(
    (target: { mediaId?: string; title: string; kind?: MediaKind }) => {
      const normalizedTitle = target.title.trim().toLowerCase();
      const match =
        (target.mediaId ? libraryItemsRef.current.find((it) => it.id === target.mediaId) : undefined) ??
        libraryItemsRef.current.find(
          (it) =>
            (!target.kind || it.kind === target.kind) &&
            it.title.trim().toLowerCase() === normalizedTitle
        ) ??
        libraryItemsRef.current.find((it) => it.title.trim().toLowerCase() === normalizedTitle);

      if (!match) {
        setFallbackSyncNotice(
          `„${target.title}“ ist aktuell nicht mehr im aktiven NAS-Katalog vorhanden.`
        );
        return;
      }

      setPendingLibraryDetail({ mediaId: match.id, nonce: Date.now() });
      setSection('library');
      setNotificationsOpen(false);
    },
    []
  );

  const handleAdminPlayMediaId = useCallback((mediaId: string) => {
    const match = libraryItemsRef.current.find((item) => item.id === mediaId);
    if (match) handlePlayItemRef.current(match);
  }, []);

  const handleLaunchExternalM3u = (item: NasMediaItem) => {
    if (isNativeAndroidShell() && item.mediaUrl) {
      const mime =
        item.uploadedMimeType || inferMimeTypeFromPath(item.nasPath || item.title) || 'audio/*';
      if (openNativeExternalPlayer(item.mediaUrl, mime, item.title)) {
        return;
      }
    }
    const durationSec = Math.max(60, (item.totalDurationMinutes || 3) * 60);
    const streamOrPath = item.mediaUrl || item.nasPath;
    const playlist = `#EXTM3U\n#EXTINF:${durationSec},${item.title}\n${streamOrPath}\n`;
    const blob = new Blob([playlist], { type: 'audio/x-mpegurl;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeName = item.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/gi, '_')
      .replace(/^_+|_+$/g, '');
    link.href = url;
    link.download = `${safeName || 'entencenter_audio'}.m3u`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleCopyExternalAudioPath = async (nasPath: string) => {
    try {
      await navigator.clipboard.writeText(nasPath);
      setCopiedAudioPath(true);
      window.setTimeout(() => setCopiedAudioPath(false), 2000);
    } catch {
      // Zwischenablage ggf. eingeschränkt
    }
  };

  const handleAddToQueue = useCallback((item: NasMediaItem, episode?: NasSeriesEpisode) => {
    const playable = buildPlayableMediaItem(item, episode);
    const queueEntry: PlaybackQueueItem = {
      queueId: `q-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      media: playable,
    };
    setPlaybackQueue((prev) => [...prev, queueEntry]);
  }, []);

  const handlePrependPlayNext = useCallback(
    (item: NasMediaItem, episode?: NasSeriesEpisode) => {
      const playable = enrichPlayableItemWithStreamUrl(buildPlayableMediaItem(item, episode), true);
      if (!activePlayerItem) {
        setActivePlayerWithBlobCleanup(playable);
        void syncActiveMediaToSmartHome(playable.id, playable.title, 'PLAYING');
        return;
      }
      const queueEntry: PlaybackQueueItem = {
        queueId: `q-next-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        media: playable,
      };
      setPlaybackQueue((prev) => [queueEntry, ...prev]);
    },
    [activePlayerItem, enrichPlayableItemWithStreamUrl, setActivePlayerWithBlobCleanup, syncActiveMediaToSmartHome]
  );

  const handleRemoveFromQueue = (queueId: string) => {
    setPlaybackQueue((prev) => prev.filter((q) => q.queueId !== queueId));
  };

  const handleClearQueue = () => {
    setPlaybackQueue([]);
  };

  const handleMoveQueueItem = (queueId: string, direction: 'up' | 'down') => {
    setPlaybackQueue((prev) => {
      const idx = prev.findIndex((q) => q.queueId === queueId);
      if (idx < 0) return prev;
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(targetIdx, 0, moved);
      return copy;
    });
  };

  const handleMoveQueueItemToFront = useCallback((queueId: string) => {
    setPlaybackQueue((prev) => {
      const idx = prev.findIndex((q) => q.queueId === queueId);
      if (idx <= 0) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.unshift(moved);
      return copy;
    });
  }, []);

  const showEndlessMixNotice = useCallback((message: string) => {
    setEndlessMixNotice(message);
    if (endlessMixNoticeTimerRef.current !== null) {
      window.clearTimeout(endlessMixNoticeTimerRef.current);
    }
    endlessMixNoticeTimerRef.current = window.setTimeout(() => {
      setEndlessMixNotice(null);
      endlessMixNoticeTimerRef.current = null;
    }, 6500);
  }, []);

  const tryStartEndlessMix = useCallback(
    (seedItem: NasMediaItem | null | undefined, startFirstImmediately: boolean): boolean => {
      if (!seedItem || seedItem.kind !== 'music') return false;
      const excludeIds = new Set<string>([
        seedItem.id,
        ...playbackHistoryRef.current.slice(-18).map((h) => h.id),
        ...playbackQueueRef.current.map((q) => q.media.id),
        ...recentEndlessMixIdsRef.current.slice(-16),
      ]);
      const pick = pickEndlessMixTracks(seedItem, libraryItemsRef.current, excludeIds, 6);
      if (pick.tracks.length === 0) return false;

      const ts = Date.now();
      recentEndlessMixIdsRef.current = [
        ...recentEndlessMixIdsRef.current.slice(-24),
        ...pick.tracks.map((t) => t.id),
      ];

      if (startFirstImmediately) {
        const [first, ...rest] = pick.tracks;
        const enrichedFirst = enrichPlayableItemWithStreamUrl(first, true);
        setPlaybackQueue(
          rest.map((track, idx) => ({
            queueId: `q-mix-${ts}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
            media: track,
          }))
        );
        setActivePlayerWithBlobCleanup(enrichedFirst);
        void syncActiveMediaToSmartHome(enrichedFirst.id, enrichedFirst.title, 'PLAYING');
      } else {
        setPlaybackQueue((prev) => [
          ...prev,
          ...pick.tracks.map((track, idx) => ({
            queueId: `q-mix-${ts}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
            media: track,
          })),
        ]);
      }

      showEndlessMixNotice(
        `${pick.reason} · ${pick.tracks.length} passende Titel ${
          startFirstImmediately ? 'gestartet & eingereiht' : 'hinzugefügt'
        }`
      );
      return true;
    },
    [enrichPlayableItemWithStreamUrl, setActivePlayerWithBlobCleanup, showEndlessMixNotice, syncActiveMediaToSmartHome]
  );

  const handleFillEndlessMixNow = useCallback(() => {
    if (!activePlayerItem || activePlayerItem.kind !== 'music') return;
    tryStartEndlessMix(activePlayerItem, false);
  }, [activePlayerItem, tryStartEndlessMix]);

  const handlePlaybackEnded = useCallback(
    (allowAutoAdvance = true) => {
      if (
        allowAutoAdvance &&
        activePlayerItem?.kind === 'music' &&
        repeatMode === 'off' &&
        preferencesRef.current.playerEndlessMixEnabled !== false &&
        playbackQueueRef.current.length === 0
      ) {
        if (tryStartEndlessMix(activePlayerItem, true)) {
          return;
        }
      }
      setActivePlayerWithBlobCleanup(null);
      void syncActiveMediaToSmartHome(null, null, 'IDLE');
      setSection('library');
      setHomeResetSignal((n) => n + 1);
    },
    [
      activePlayerItem,
      repeatMode,
      setActivePlayerWithBlobCleanup,
      syncActiveMediaToSmartHome,
      tryStartEndlessMix,
    ]
  );

  const handlePlayNextInQueue = useCallback(() => {
    const currentQueue = playbackQueueRef.current;
    if (currentQueue.length === 0) {
      if (repeatMode === 'all' && activePlayerItem) {
        const replayList = [...playbackHistoryRef.current, activePlayerItem].map((m) => ({
          ...m,
          watchedMinutes: 0,
        }));
        const [first, ...rest] = replayList;
        if (first) {
          setPlaybackHistory([]);
          setPlaybackQueue(
            rest.map((m, idx) => ({
              queueId: `q-rep-${Date.now()}-${idx}`,
              media: m,
            }))
          );
          setActivePlayerWithBlobCleanup(enrichPlayableItemWithStreamUrl(first, true));
          return;
        }
      }
      if (
        activePlayerItem?.kind === 'music' &&
        repeatMode === 'off' &&
        preferences.playerEndlessMixEnabled !== false
      ) {
        if (tryStartEndlessMix(activePlayerItem, true)) {
          return;
        }
      }
      setActivePlayerWithBlobCleanup(null);
      setSection('library');
      setHomeResetSignal((n) => n + 1);
      return;
    }

    const nextIdx = shuffleEnabled ? Math.floor(Math.random() * currentQueue.length) : 0;
    const target = currentQueue[nextIdx];
    const remaining = currentQueue.filter((_, idx) => idx !== nextIdx);
    setPlaybackQueue(remaining);
    setActivePlayerWithBlobCleanup(enrichPlayableItemWithStreamUrl(target.media, true));
  }, [
    repeatMode,
    activePlayerItem,
    shuffleEnabled,
    preferences.playerEndlessMixEnabled,
    enrichPlayableItemWithStreamUrl,
    setActivePlayerWithBlobCleanup,
    tryStartEndlessMix,
  ]);

  const handlePlayPreviousInQueue = useCallback(() => {
    setPlaybackHistory((prev) => {
      if (prev.length === 0) return prev;
      const previousItem = prev[prev.length - 1];
      if (activePlayerItem) {
        const entry: PlaybackQueueItem = {
          queueId: `q-prev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          media: activePlayerItem,
        };
        setPlaybackQueue((q) => [entry, ...q]);
      }
      setActivePlayerWithBlobCleanup(enrichPlayableItemWithStreamUrl(previousItem, true));
      return prev.slice(0, -1);
    });
  }, [activePlayerItem, enrichPlayableItemWithStreamUrl, setActivePlayerWithBlobCleanup]);

  const handlePlayDirectSeriesEpisode = useCallback(
    (seriesItem: NasMediaItem, episode: NasSeriesEpisode) => {
      const latestSeriesItem =
        libraryItemsRef.current.find((m) => m.id === seriesItem.id) ?? seriesItem;
      const latestEpisode =
        latestSeriesItem.episodes?.find(
          (ep) => ep.season === episode.season && ep.episode === episode.episode
        ) ?? episode;
      const playable = enrichPlayableItemWithStreamUrl(
        buildPlayableMediaItem(latestSeriesItem, latestEpisode),
        true
      );
      setActivePlayerWithBlobCleanup(playable);
      void syncActiveMediaToSmartHome(playable.id, playable.title, 'PLAYING');
    },
    [enrichPlayableItemWithStreamUrl, setActivePlayerWithBlobCleanup, syncActiveMediaToSmartHome]
  );

  const handleToggleShuffle = useCallback(() => {
    setShuffleEnabled((prev) => !prev);
  }, []);

  const handleCycleRepeatMode = useCallback(() => {
    setRepeatMode((prev) => (prev === 'off' ? 'all' : prev === 'all' ? 'one' : 'off'));
  }, []);

  const handleTurnOffSmartHomeLights = useCallback(async () => {
    if (!token || isLocalFallbackToken(token)) return;
    try {
      await fetch('/api/nas/smarthome/command', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ source: 'app', action: 'power', powerOn: false }),
      });
    } catch {
      // ignore if smart home bridge is not paired
    }
  }, [token]);

  const handlePlayQueueIndex = (index: number) => {
    setPlaybackQueue((prev) => {
      const target = prev[index];
      if (!target) return prev;
      setActivePlayerWithBlobCleanup(enrichPlayableItemWithStreamUrl(target.media, true));
      return prev.filter((_, i) => i !== index);
    });
  };

  const handleStartPlaylist = useCallback(
    (playlistItems: NasMediaItem[]) => {
      const playable = playlistItems
        .filter(
          (it) =>
            it.kind === 'movie' ||
            it.kind === 'series' ||
            it.kind === 'music' ||
            it.kind === 'video' ||
            it.kind === 'image'
        )
        .map((it) => {
          if (it.kind === 'series' && it.episodes?.length) {
            const nextUnwatched = it.episodes.find((ep) => !ep.watched) ?? it.episodes[0];
            return enrichPlayableItemWithStreamUrl(buildPlayableMediaItem(it, nextUnwatched), true);
          }
          return enrichPlayableItemWithStreamUrl(it, true);
        });
      if (playable.length === 0) return;

      if (
        playable.length === 1 &&
        playable[0].kind === 'music' &&
        preferences.audioPlayerMode === 'external'
      ) {
        setCopiedAudioPath(false);
        setExternalAudioItem(playable[0]);
        return;
      }

      const [first, ...rest] = playable;
      const timestamp = Date.now();
      setPlaybackQueue(
        rest.map((media, idx) => ({
          queueId: `q-pl-${timestamp}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          media,
        }))
      );
      setActivePlayerWithBlobCleanup(first);
    },
    [enrichPlayableItemWithStreamUrl, preferences.audioPlayerMode, setActivePlayerWithBlobCleanup]
  );

  // Musik-Playlists Verwaltung (/api/nas/playlists + lokaler Fallback)
  const saveSinglePlaylistServerOrLocal = useCallback(
    async (playlist: NasMusicPlaylist) => {
      setMusicPlaylists((prev) => {
        const idx = prev.findIndex((p) => p.id === playlist.id);
        const next = idx >= 0 ? prev.map((p, i) => (i === idx ? playlist : p)) : [playlist, ...prev];
        return saveLocalMusicPlaylists(next);
      });
      if (!token || isLocalFallbackToken(token)) return;
      try {
        const res = await fetch('/api/nas/playlists', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(playlist),
        });
        if (res.ok) {
          const data = (await res.json().catch(() => ({}))) as { playlists?: NasMusicPlaylist[] };
          if (Array.isArray(data.playlists)) {
            setMusicPlaylists(saveLocalMusicPlaylists(data.playlists));
          }
        }
      } catch {
        // local cache remains updated
      }
    },
    [token]
  );

  const handleCreateMusicPlaylist = useCallback(
    async (name: string, initialMediaIds: string[] = []) => {
      const now = new Date().toISOString();
      const created: NasMusicPlaylist = {
        id: `pl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: name.trim(),
        itemIds: initialMediaIds,
        createdAt: now,
        updatedAt: now,
      };
      await saveSinglePlaylistServerOrLocal(created);
    },
    [saveSinglePlaylistServerOrLocal]
  );

  const handleDeleteMusicPlaylist = useCallback(
    async (playlistId: string) => {
      setMusicPlaylists((prev) => saveLocalMusicPlaylists(prev.filter((p) => p.id !== playlistId)));
      if (!token || isLocalFallbackToken(token)) return;
      try {
        const res = await fetch(`/api/nas/playlists/${encodeURIComponent(playlistId)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = (await res.json().catch(() => ({}))) as { playlists?: NasMusicPlaylist[] };
          if (Array.isArray(data.playlists)) {
            setMusicPlaylists(saveLocalMusicPlaylists(data.playlists));
          }
        }
      } catch {
        // local state updated
      }
    },
    [token]
  );

  const handleAddTrackToMusicPlaylist = useCallback(
    async (playlistId: string, mediaId: string) => {
      const target = musicPlaylists.find((p) => p.id === playlistId);
      if (!target || target.itemIds.includes(mediaId)) return;
      await saveSinglePlaylistServerOrLocal({
        ...target,
        itemIds: [...target.itemIds, mediaId],
        updatedAt: new Date().toISOString(),
      });
    },
    [musicPlaylists, saveSinglePlaylistServerOrLocal]
  );

  const handleRemoveTrackFromMusicPlaylist = useCallback(
    async (playlistId: string, mediaId: string) => {
      const target = musicPlaylists.find((p) => p.id === playlistId);
      if (!target) return;
      await saveSinglePlaylistServerOrLocal({
        ...target,
        itemIds: target.itemIds.filter((id) => id !== mediaId),
        updatedAt: new Date().toISOString(),
      });
    },
    [musicPlaylists, saveSinglePlaylistServerOrLocal]
  );

  const handlePlayMusicPlaylist = useCallback(
    (playlist: NasMusicPlaylist) => {
      const tracks = playlist.itemIds
        .map((id) => libraryItems.find((m) => m.id === id))
        .filter((m): m is NasMediaItem => Boolean(m));
      if (tracks.length > 0) {
        handleStartPlaylist(tracks);
      }
    },
    [libraryItems, handleStartPlaylist]
  );

  const resolveLauncherReachableCoverUrl = useCallback((it: NasMediaItem): string => {
    const raw = resolveEffectiveMediaCoverUrl(it);
    if (!raw) return '';
    if (raw.startsWith('/api/nas/')) {
      const nasOrigin = getNasBaseUrl();
      if (nasOrigin) {
        return `${nasOrigin.replace(/\/+$/, '')}${raw}`;
      }
    }
    return raw;
  }, []);

  const googleTvSelectedChannelsKey = (preferences.googleTvSelectedChannels ?? []).join('|');

  const refreshGoogleTvState = useCallback(async () => {
    if (!token || !user?.username) {
      setGoogleTvState(null);
      return null;
    }
    try {
      const state = await fetchGoogleTvStateApi({
        token,
        deviceId: myDeviceId,
        deviceName: myDeviceName,
        deviceKind: myDeviceKind,
        isTv: displayInfo.isTv,
        actingUsername: user.username,
        actingDisplayName: user.displayName,
        actingFskLimit: user.fskLimit,
        actingSelectedChannels: preferences.googleTvSelectedChannels,
      });
      if (state) {
        setGoogleTvState(state);
      }
      return state;
    } catch {
      return null;
    }
  }, [
    displayInfo.isTv,
    googleTvSelectedChannelsKey,
    myDeviceId,
    myDeviceKind,
    myDeviceName,
    token,
    user?.displayName,
    user?.fskLimit,
    user?.username,
  ]);
  refreshGoogleTvStateRef.current = refreshGoogleTvState;

  useEffect(() => {
    if (!token || !user?.username) {
      setGoogleTvState(null);
      return;
    }
    void refreshGoogleTvState();
  }, [refreshGoogleTvState, token, user?.username]);

  const refreshDesign5State = useCallback(async () => {
    if (!token || !user || isLocalFallbackToken(token)) {
      setDesign5BlockedTiles([]);
      setDesign5AdminDefaultLayout(null);
      return;
    }
    try {
      const r = await nasFetch('/api/nas/design5/state', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      if (!r.ok) return;
      const data = (await r.json()) as {
        blockedTiles?: Design5TileId[];
        defaultLayout?: Design5Config | null;
      };
      setDesign5BlockedTiles(Array.isArray(data.blockedTiles) ? data.blockedTiles : []);
      setDesign5AdminDefaultLayout(
        data.defaultLayout ? normalizeDesign5Config(data.defaultLayout) : null
      );
    } catch {
      // ignoriere vorübergehenden Fehler
    }
  }, [token, user]);
  refreshDesign5StateRef.current = refreshDesign5State;

  useEffect(() => {
    void refreshDesign5State();
  }, [refreshDesign5State]);

  useEffect(() => {
    if (!isNativeAndroidShell()) return;
    const onChannelApprovalEvent = () => {
      const nextStatus = getNativeTvHomeChannelsStatus();
      setGoogleTvNativeStatus(nextStatus);
    };
    window.addEventListener('entencenter-tv-channel-approval', onChannelApprovalEvent);
    return () => {
      window.removeEventListener('entencenter-tv-channel-approval', onChannelApprovalEvent);
    };
  }, []);

  // Android TV Startbildschirm-Kanal „Weiterschauen“ (Systemreihe, außerhalb des 4-Rubriken-Limits, verzögert & Delta-optimiert)
  useEffect(() => {
    if (
      !token ||
      !user ||
      !isNativeAndroidShell() ||
      !displayInfo.isTv ||
      libraryItems.length === 0 ||
      Boolean(libraryError) ||
      isDeviceOffline
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      const fsk = user.fskLimit ?? 18;
      const continueItems = libraryItems
        .filter((it) => Number(it.fsk ?? 0) <= fsk)
        .filter((it) => {
          if (it.kind !== 'movie' && it.kind !== 'series' && it.kind !== 'video') return false;
          if (it.kind === 'series') {
            const eps = it.episodes ?? [];
            const hasWatchedMap = Boolean(
              it.episodeWatches &&
                Object.values(it.episodeWatches).some((rec) => Boolean(rec) && !rec.unwatched)
            );
            const started =
              getItemEffectiveWatchMs(it) > 0 ||
              Boolean(it.watchedWithoutDate) ||
              it.episodesWatchedCount > 0 ||
              it.watchedMinutes > 0 ||
              eps.some((ep) => isAppSeriesEpisodeWatched(it, ep)) ||
              hasWatchedMap;
            if (!started) return false;
            return eps.length > 0
              ? eps.some((ep) => !isAppSeriesEpisodeWatched(it, ep))
              : (it.totalEpisodes ?? 0) > it.episodesWatchedCount;
          }
          if (it.watchedWithoutDate) return false;
          const effectiveDur = Math.max(1, it.totalDurationMinutes || 90);
          return it.watchedMinutes > 0 && it.watchedMinutes < effectiveDur * 0.95;
        })
        .sort((a, b) => getItemEffectiveWatchMs(b) - getItemEffectiveWatchMs(a))
        .slice(0, 8)
        .map((it) => ({
          mediaId: it.id,
          title: it.title,
          subtitle:
            it.kind === 'series' && it.currentEpisode
              ? `S${String(it.currentEpisode.season).padStart(2, '0')}E${String(
                  it.currentEpisode.episode
                ).padStart(2, '0')} · ${it.currentEpisode.title}`
              : `${it.year} · ${it.genre}`,
          description: it.synopsis || `${it.genre} · EntenCenter NAS`,
          coverUrl: resolveLauncherReachableCoverUrl(it),
          kind: it.kind,
          watchedMinutes: it.watchedMinutes,
          totalDurationMinutes: it.totalDurationMinutes,
          lastEngagementMs:
            getItemEffectiveWatchMs(it) || Date.parse(it.addedAt || '') || 1700000000000,
          season: it.currentEpisode?.season,
          episode: it.currentEpisode?.episode,
        }));
      syncNativeTvWatchNext(continueItems);
    }, 1800);
    return () => {
      window.clearTimeout(timer);
    };
  }, [
    displayInfo.isTv,
    isDeviceOffline,
    libraryError,
    libraryItems,
    resolveLauncherReachableCoverUrl,
    token,
    user,
  ]);

  // Google TV Startbildschirm-Kanäle (max. 4 Rubriken, 10–20 Karten je Kanal, Vorrang-Nutzer-gesteuert, verzögert vom App-Start)
  useEffect(() => {
    if (
      !token ||
      !user ||
      !isNativeAndroidShell() ||
      !displayInfo.isTv ||
      libraryItems.length === 0 ||
      Boolean(libraryError) ||
      isDeviceOffline
    ) {
      return;
    }

    const timer = window.setTimeout(() => {
      const blockedSet = new Set<HomeRowKey>(googleTvState?.blockedRubrics ?? []);
      const effectiveChannelKeys: HomeRowKey[] = googleTvState
        ? normalizeGoogleTvSelectedChannels(
            googleTvState.effectiveChannels,
            googleTvState.blockedRubrics
          )
        : normalizeGoogleTvSelectedChannels(preferences.googleTvSelectedChannels);

      const priorityFsk =
        googleTvState?.priorityUserFskLimit !== undefined
          ? googleTvState.priorityUserFskLimit
          : (user.fskLimit ?? 18);
      const allowedItems = libraryItems.filter((it) => Number(it.fsk ?? 0) <= priorityFsk);
      const priorityWatchlistSet =
        googleTvState?.priorityWatchlistIds && googleTvState.priorityWatchlistIds.length > 0
          ? new Set(googleTvState.priorityWatchlistIds)
          : null;
      const priorityHistoryMap = googleTvState?.priorityHistoryMap ?? null;

      const toCard = (it: NasMediaItem, idxFallbackMs: number): GoogleTvChannelCard => ({
        mediaId: it.id,
        title: it.title,
        subtitle:
          it.kind === 'series' && it.currentEpisode
            ? `S${String(it.currentEpisode.season).padStart(2, '0')}E${String(
                it.currentEpisode.episode
              ).padStart(2, '0')} · ${it.currentEpisode.title}`
            : [it.year ? String(it.year) : '', it.genre].filter(Boolean).join(' · ') ||
              'EntenCenter NAS',
        description: it.synopsis || `${it.genre || 'NAS-Mediathek'} · EntenCenter`,
        coverUrl: resolveLauncherReachableCoverUrl(it),
        kind: it.kind,
        ...(it.kind === 'series' && it.currentEpisode
          ? {
              season: it.currentEpisode.season,
              episode: it.currentEpisode.episode,
            }
          : {}),
        lastEngagementMs:
          getItemEffectiveWatchMs(it) || Date.parse(it.addedAt || '') || idxFallbackMs,
      });

      const selectItemsForRubric = (key: HomeRowKey): NasMediaItem[] => {
        switch (key) {
          case 'movie':
            return allowedItems.filter((it) => it.kind === 'movie');
          case 'series':
            return allowedItems.filter((it) => it.kind === 'series');
          case 'music':
            return allowedItems.filter((it) => it.kind === 'music');
          case 'image':
            return allowedItems.filter((it) => it.kind === 'image');
          case 'video':
            return allowedItems.filter((it) => it.kind === 'video');
          case 'other':
            return allowedItems.filter((it) => it.kind === 'other');
          case 'watchlist':
            return allowedItems.filter((it) =>
              priorityWatchlistSet ? priorityWatchlistSet.has(it.id) : Boolean(it.inWatchlist)
            );
          case 'recently_added':
            return [...allowedItems].sort(
              (a, b) => Date.parse(b.addedAt || '') - Date.parse(a.addedAt || '')
            );
          case 'recent': {
            if (priorityHistoryMap) {
              return allowedItems
                .filter((it) => {
                  const rec = priorityHistoryMap[it.id];
                  return Boolean(rec && rec.watchedMinutes > 0);
                })
                .sort((a, b) => {
                  const tB = Date.parse(priorityHistoryMap[b.id]?.updatedAt || '') || 0;
                  const tA = Date.parse(priorityHistoryMap[a.id]?.updatedAt || '') || 0;
                  return tB - tA;
                });
            }
            return allowedItems
              .filter(
                (it) =>
                  getItemEffectiveWatchMs(it) > 0 ||
                  it.watchedMinutes > 0 ||
                  it.episodesWatchedCount > 0 ||
                  Boolean(it.watchedWithoutDate)
              )
              .sort((a, b) => getItemEffectiveWatchMs(b) - getItemEffectiveWatchMs(a));
          }
          case 'recommendations': {
            const recIds = (recommendations?.items ?? []).map((r) => r.mediaId);
            const recOrderMap = new Map(recIds.map((id, i) => [id, i]));
            const matched = allowedItems
              .filter((it) => recOrderMap.has(it.id))
              .sort((a, b) => (recOrderMap.get(a.id) ?? 999) - (recOrderMap.get(b.id) ?? 999));
            return matched.length >= 10
              ? matched
              : [
                  ...matched,
                  ...allowedItems.filter(
                    (it) => !recOrderMap.has(it.id) && (it.kind === 'movie' || it.kind === 'series')
                  ),
                ];
          }
          case 'duck_radar': {
            const calMatchedTitles = new Set(
              calendarReleases.map((c) => c.seriesTitle.toLowerCase())
            );
            const filmMatchedTitles = new Set(filmStarts.map((f) => f.title.toLowerCase()));
            const matched = allowedItems.filter(
              (it) =>
                calMatchedTitles.has(it.title.toLowerCase()) ||
                filmMatchedTitles.has(it.title.toLowerCase())
            );
            return matched.length > 0
              ? [
                  ...matched,
                  ...allowedItems.filter(
                    (it) =>
                      !matched.some((m) => m.id === it.id) &&
                      (it.kind === 'series' || it.kind === 'movie')
                  ),
                ]
              : allowedItems.filter((it) => it.kind === 'series' || it.kind === 'movie');
          }
          default:
            return [];
        }
      };

      const channelPayloads: GoogleTvChannelPayload[] = effectiveChannelKeys
        .filter((key) => !blockedSet.has(key))
        .slice(0, 4)
        .map((channelKey) => {
          const picked = selectItemsForRubric(channelKey).slice(0, GOOGLE_TV_MAX_CARDS);
          return {
            channelKey,
            channelTitle: HOME_ROW_TEXT_META[channelKey]?.label ?? channelKey,
            cards: picked.map((it, idx) =>
              toCard(it, 1700000000000 + (GOOGLE_TV_MAX_CARDS - idx) * 1000)
            ),
          };
        })
        .filter((ch) => ch.cards.length > 0);

      const synced = syncNativeTvHomeChannels({
        nasReachable: !libraryError && !isDeviceOffline,
        deviceId: myDeviceId,
        channels: channelPayloads,
      });

      if (synced) {
        void reportGoogleTvPublishedChannelsApi({
          token,
          deviceId: myDeviceId,
          channelKeys: channelPayloads.map((c) => c.channelKey),
        }).catch(() => {});

        window.setTimeout(() => {
          const nativeStatus = getNativeTvHomeChannelsStatus();
          setGoogleTvNativeStatus(nativeStatus);
          const nextPending = nativeStatus.pendingApprovalKeys.filter(
            (k) =>
              !nativeStatus.declinedChannelKeys.includes(k) &&
              !autoPromptedTvApprovalKeysRef.current.has(k)
          );
          if (nextPending.length > 0 && !pendingTvChannelApproval) {
            const firstKey = nextPending[0] as HomeRowKey;
            autoPromptedTvApprovalKeysRef.current.add(firstKey);
            setPendingTvChannelApproval({
              channelKey: firstKey,
              label: HOME_ROW_TEXT_META[firstKey]?.label ?? firstKey,
              remainingKeys: nextPending.slice(1) as HomeRowKey[],
            });
          }
        }, 1600);
      }
    }, 2800);

    return () => {
      window.clearTimeout(timer);
    };
  }, [
    calendarReleases,
    displayInfo.isTv,
    filmStarts,
    googleTvState,
    isDeviceOffline,
    libraryError,
    libraryItems,
    myDeviceId,
    pendingTvChannelApproval,
    preferences.googleTvSelectedChannels,
    recommendations?.items,
    resolveLauncherReachableCoverUrl,
    token,
    user,
  ]);

  // Android-Startbildschirm-Widgets mit aktuellen FSK-gefilterten Inhalten versorgen
  useEffect(() => {
    if (!token || !user || !isNativeAndroidShell()) return;
    const fsk = user.fskLimit ?? 18;
    const allowed = libraryItems.filter((it) => Number(it.fsk ?? 0) <= fsk);

    const calcProgressPct = (it: NasMediaItem): number => {
      if (it.kind === 'series') {
        const eps = it.episodes ?? [];
        if (eps.length > 0) {
          const watchedCount = eps.filter((ep) => isAppSeriesEpisodeWatched(it, ep)).length;
          return Math.min(100, Math.max(0, Math.round((watchedCount / eps.length) * 100)));
        }
        return 0;
      }
      if (it.totalDurationMinutes > 0 && it.watchedMinutes > 0) {
        return Math.min(100, Math.max(1, Math.round((it.watchedMinutes / it.totalDurationMinutes) * 100)));
      }
      return 0;
    };

    const formatWidgetSub = (it: NasMediaItem): string => {
      if (it.kind === 'series' && it.currentEpisode) {
        return `S${String(it.currentEpisode.season).padStart(2, '0')}E${String(
          it.currentEpisode.episode
        ).padStart(2, '0')} · ${it.currentEpisode.title}`;
      }
      return [it.year ? String(it.year) : '', it.genre].filter(Boolean).join(' · ') || 'EntenCenter NAS';
    };

    const continueWatching = allowed
      .filter((it) => {
        if (it.kind !== 'movie' && it.kind !== 'series' && it.kind !== 'video') return false;
        if (it.kind === 'series') {
          const eps = it.episodes ?? [];
          const hasWatchedMap = Boolean(
            it.episodeWatches &&
              Object.values(it.episodeWatches).some((rec) => Boolean(rec) && !rec.unwatched)
          );
          const started =
            getItemEffectiveWatchMs(it) > 0 ||
            Boolean(it.watchedWithoutDate) ||
            it.episodesWatchedCount > 0 ||
            it.watchedMinutes > 0 ||
            eps.some((ep) => isAppSeriesEpisodeWatched(it, ep)) ||
            hasWatchedMap;
          if (!started) return false;
          return eps.length > 0
            ? eps.some((ep) => !isAppSeriesEpisodeWatched(it, ep))
            : (it.totalEpisodes ?? 0) > it.episodesWatchedCount;
        }
        if (it.watchedWithoutDate) return false;
        const effectiveDur = Math.max(1, it.totalDurationMinutes || 90);
        return it.watchedMinutes > 0 && it.watchedMinutes < effectiveDur * 0.95;
      })
      .sort((a, b) => getItemEffectiveWatchMs(b) - getItemEffectiveWatchMs(a))
      .slice(0, 6)
      .map((it) => ({
        id: it.id,
        title: it.title,
        subtitle: formatWidgetSub(it),
        kind: it.kind,
        progressPct: calcProgressPct(it),
      }));

    const movies = allowed
      .filter((it) => it.kind === 'movie')
      .sort((a, b) => {
        const tsA = getItemEffectiveWatchMs(a) || Date.parse(a.addedAt || '') || 0;
        const tsB = getItemEffectiveWatchMs(b) || Date.parse(b.addedAt || '') || 0;
        return tsB - tsA;
      })
      .slice(0, 6)
      .map((it) => ({
        id: it.id,
        title: it.title,
        subtitle: formatWidgetSub(it),
        kind: it.kind,
        progressPct: calcProgressPct(it),
      }));

    const series = allowed
      .filter((it) => it.kind === 'series')
      .sort((a, b) => {
        const tsA = getItemEffectiveWatchMs(a) || Date.parse(a.addedAt || '') || 0;
        const tsB = getItemEffectiveWatchMs(b) || Date.parse(b.addedAt || '') || 0;
        return tsB - tsA;
      })
      .slice(0, 6)
      .map((it) => ({
        id: it.id,
        title: it.title,
        subtitle: formatWidgetSub(it),
        kind: it.kind,
        progressPct: calcProgressPct(it),
      }));

    syncNativeAndroidWidgets({
      continueWatching,
      movies,
      series,
      totalCount: allowed.length,
    });
  }, [token, user, libraryItems]);

  useEffect(() => {
    if (!token || !user || libraryItems.length === 0) return;
    const launchDeepLinkTarget = (target: NativeTvDeepLinkTarget | null | undefined) => {
      const mediaId = target?.mediaId?.trim();
      if (!mediaId) return;
      const match = libraryItemsRef.current.find((it) => it.id === mediaId);
      if (match) {
        const matchedEpisode =
          target?.season != null && target?.episode != null && match.episodes?.length
            ? match.episodes.find(
                (ep) => ep.season === target.season && ep.episode === target.episode
              )
            : undefined;
        setSection('library');
        handlePlayItemRef.current(match, matchedEpisode);
      }
    };
    launchDeepLinkTarget(consumePendingNativeTvDeepLink());
    const onDeepLink = (ev: Event) => {
      const detail = (ev as CustomEvent<NativeTvDeepLinkTarget>).detail;
      launchDeepLinkTarget(detail);
    };
    window.addEventListener('entencenter-tv-deeplink', onDeepLink);
    return () => {
      window.removeEventListener('entencenter-tv-deeplink', onDeepLink);
    };
  }, [token, user, libraryItems.length]);

  const handleToggleWatchlist = useCallback(
    async (mediaId: string) => {
      if (!token) return;
      if (isLocalFallbackToken(token)) {
        const localCatalog = readLocalBridgeCatalog();
        const memItem = libraryItemsRef.current.find((it) => it.id === mediaId);
        const catItem = localCatalog.find((it) => it.id === mediaId);
        const targetItem = memItem ?? catItem ?? { id: mediaId };
        const nextDesired = !(memItem?.inWatchlist ?? catItem?.inWatchlist);

        const updatedCatalog = localCatalog.map((item) =>
          item.id === mediaId ? { ...item, inWatchlist: nextDesired } : item
        );
        const cleanCatalog = stripEphemeralMediaUrlForCatalog(updatedCatalog);
        saveLocalBridgeCatalog(cleanCatalog);
        const nextLive = libraryItemsRef.current.map((item) =>
          item.id === mediaId ? { ...item, inWatchlist: nextDesired } : item
        );
        libraryItemsRef.current = nextLive;
        setLibraryItems(nextLive);
        setRecommendations(
          buildBridgeRecommendations(cleanCatalog, savedCollectionsRef.current)
        );
        void commitCanonicalBridgeUserDb({
          preferLocalSections: ['watchlist'],
          mirrorLegacyFiles: false,
          mediaId,
          nasPath: 'nasPath' in targetItem ? targetItem.nasPath : undefined,
          mutate: (db) => ({
            ...db,
            watchlist: applyWatchlistToggleToDbState(db.watchlist, targetItem, nextDesired),
          }),
        }).catch(() => null);
        return;
      }
      setLibraryItems((prev) =>
        prev.map((item) =>
          item.id === mediaId ? { ...item, inWatchlist: !item.inWatchlist } : item
        )
      );
      try {
        const res = await fetch('/api/nas/watchlist', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...authHeaders,
          },
          body: JSON.stringify({ mediaId }),
        });
        if (res.ok) {
          const data = (await res.json()) as { watchlistIds: string[] };
          const idSet = new Set(data.watchlistIds);
          setLibraryItems((prev) =>
            prev.map((item) => ({ ...item, inWatchlist: idSet.has(item.id) }))
          );
          void refreshRecommendationsSilently();
          void refreshServerUserDbSilently(token);
        } else {
          await loadAllNasData(token);
        }
      } catch {
        await loadAllNasData(token);
      }
    },
    [
      token,
      authHeaders,
      commitCanonicalBridgeUserDb,
      refreshRecommendationsSilently,
      refreshServerUserDbSilently,
      loadAllNasData,
    ]
  );

  const handleBatchAddWatchlist = useCallback(
    async (mediaIds: string[]): Promise<number> => {
      if (!token || mediaIds.length === 0) return 0;
      if (isLocalFallbackToken(token)) {
        const idSet = new Set(mediaIds);
        let addedCount = 0;
        const localCatalog = readLocalBridgeCatalog();
        const targetItems: Array<{ id: string; nasPath?: string }> = [];
        const updatedCatalog = localCatalog.map((item) => {
          if (!idSet.has(item.id)) return item;
          targetItems.push({ id: item.id, nasPath: item.nasPath });
          if (item.inWatchlist) return item;
          addedCount += 1;
          return { ...item, inWatchlist: true };
        });
        const cleanCatalog = stripEphemeralMediaUrlForCatalog(updatedCatalog);
        saveLocalBridgeCatalog(cleanCatalog);
        const nextLive = libraryItemsRef.current.map((item) => {
          if (!idSet.has(item.id)) return item;
          if (!targetItems.some((t) => t.id === item.id)) {
            targetItems.push({ id: item.id, nasPath: item.nasPath });
          }
          return { ...item, inWatchlist: true };
        });
        libraryItemsRef.current = nextLive;
        setLibraryItems(nextLive);
        setRecommendations(
          buildBridgeRecommendations(cleanCatalog, savedCollectionsRef.current)
        );
        void commitCanonicalBridgeUserDb({
          preferLocalSections: ['watchlist'],
          mirrorLegacyFiles: false,
          mutate: (db) => ({
            ...db,
            watchlist: applyWatchlistBatchAddToDbState(
              db.watchlist,
              targetItems.length > 0 ? targetItems : mediaIds.map((id) => ({ id }))
            ),
          }),
        }).catch(() => null);
        return addedCount;
      }
      const res = await fetch('/api/nas/watchlist/batch', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({ mediaIds }),
      });
      if (!res.ok) {
        throw new Error('Watchlist-Einträge konnten nicht übernommen werden.');
      }
      const data = (await res.json()) as { addedCount: number; watchlistIds: string[] };
      const idSet = new Set(data.watchlistIds);
      setLibraryItems((prev) =>
        prev.map((item) => ({ ...item, inWatchlist: idSet.has(item.id) }))
      );
      void refreshRecommendationsSilently();
      void refreshServerUserDbSilently(token);
      return data.addedCount;
    },
    [
      token,
      authHeaders,
      commitCanonicalBridgeUserDb,
      refreshRecommendationsSilently,
      refreshServerUserDbSilently,
    ]
  );

  const handleRefreshSeriesCalendar = async () => {
    if (!token || calendarRefreshing) return;
    setCalendarRefreshing(true);
    setCalendarWarning(null);
    setCalendarAutoRetryStatus(null);
    try {
      if (isLocalFallbackToken(token)) {
        const data = await retryWithBackoff(
          () =>
            fetchLiveSeriesCalendarBridge(
              libraryItems,
              resolveCalendarNotificationSettings(preferences)
            ),
          {
            contextLabel: 'Serienkalender',
            onRetryScheduled: (info) => {
              setCalendarAutoRetryStatus(
                `Automatischer Wiederholungsversuch ${info.attempt}/${info.maxAttempts} in ${Math.round(info.delayMs / 1000)} Sek.…`
              );
            },
          }
        );
        setCalendarError(null);
        setCalendarAutoRetryStatus(null);
        applySeriesCalendarPayload(data);
        return;
      }
      const data = await retryWithBackoff(
        async () => {
          const res = await fetchWithTimeout(
            '/api/nas/calendar/refresh',
            { method: 'POST', headers: authHeaders },
            15000
          );
          if (!res.ok) {
            const errData = (await res.json().catch(() => ({}))) as { error?: string };
            throw new HttpStatusError(
              res.status,
              errData.error || `Serienkalender HTTP ${res.status}`
            );
          }
          return (await res.json()) as SeriesCalendarResponse;
        },
        {
          contextLabel: 'Serienkalender',
          onRetryScheduled: (info) => {
            setCalendarAutoRetryStatus(
              `Automatischer Wiederholungsversuch ${info.attempt}/${info.maxAttempts} in ${Math.round(info.delayMs / 1000)} Sek.…`
            );
          },
        }
      );
      setCalendarError(null);
      setCalendarAutoRetryStatus(null);
      applySeriesCalendarPayload(data);
    } catch (err) {
      const classified = classifyNetworkError(err, 'Serienkalender');
      setCalendarError(classified);
      setCalendarAutoRetryStatus(null);
      setCalendarWarning(classified.message);
      if (classified.category === 'offline') {
        setIsDeviceOffline(true);
      }
    } finally {
      setCalendarRefreshing(false);
    }
  };

  const persistBridgePreferencesToNas = useCallback(
    async (nextPrefs: UserPreferences): Promise<{ ok: boolean; remoteWritten: boolean }> => {
      const updatedAt = nextPrefs.updatedAt || new Date().toISOString();
      const activeUsername = resolveCanonicalUsername(
        user?.username,
        currentUsernameRef.current,
        fallbackBuffer?.user?.username,
        readStoredSession()?.user?.username
      );
      persistStoredPreferencesUpdatedAt(updatedAt, activeUsername);
      persistStoredPreferences(nextPrefs, activeUsername);
      lastBridgePrefsRawRef.current = JSON.stringify(nextPrefs, null, 2);
      try {
        const writeRes = await commitCanonicalBridgeUserDb({
          preferLocalSections: ['preferences'],
          mirrorLegacyFiles: true,
          mutate: (db) => ({
            ...db,
            preferences: normalizeUserPreferences({ ...nextPrefs, updatedAt }),
            preferencesUpdatedAt: updatedAt,
          }),
        });
        return { ok: writeRes.ok, remoteWritten: writeRes.remoteWritten };
      } catch {
        // Hintergrund-Write toleriert Offline-Phase
        return { ok: false, remoteWritten: false };
      }
    },
    [
      commitCanonicalBridgeUserDb,
      fallbackBuffer?.user?.username,
      user?.username,
    ]
  );

  const persistBridgeFavoritesToNas = useCallback(async () => {
    const activeUsername = resolveCanonicalUsername(
      user?.username,
      currentUsernameRef.current,
      fallbackBuffer?.user?.username,
      readStoredSession()?.user?.username
    );
    const snap = readBridgeFavoritesSnapshot();
    const localCanon = readLocalUserCanonicalDb(activeUsername);
    const latestFavs =
      localCanon?.favorites ??
      buildCanonicalDbFromLocalDeviceCaches(activeUsername).favorites;
    lastBridgeFavoritesRawRef.current = JSON.stringify(snap, null, 2);
    try {
      await commitCanonicalBridgeUserDb({
        preferLocalSections: ['favorites'],
        mirrorLegacyFiles: true,
        mutate: (db) => ({
          ...db,
          favorites: latestFavs,
        }),
      });
    } catch {
      // Hintergrund-Write toleriert Offline-Phase
    }
  }, [
    commitCanonicalBridgeUserDb,
    fallbackBuffer?.user?.username,
    user?.username,
  ]);

  const handlePersistProfilePreferences = useCallback(
    async (
      updatedPrefs: UserPreferences
    ): Promise<{ ok: boolean; remoteCommitted?: boolean; error?: string }> => {
      const nowIso = updatedPrefs.updatedAt || new Date().toISOString();
      const stamped = normalizeUserPreferences({ ...updatedPrefs, updatedAt: nowIso });
      const activeUsername = resolveCanonicalUsername(
        user?.username,
        currentUsernameRef.current,
        fallbackBuffer?.user?.username,
        readStoredSession()?.user?.username
      );
      lastLocalPreferencesWriteMsRef.current = Date.now();
      lastKnownPreferencesUpdatedAtRef.current = nowIso;
      persistStoredPreferencesUpdatedAt(nowIso, activeUsername);
      persistStoredPreferences(stamped, activeUsername);
      if (stamped.calendarDisplaySettings) {
        saveStoredCalendarDisplaySettings(stamped.calendarDisplaySettings);
      }
      preferencesRef.current = stamped;
      setPreferences(stamped);

      if (!token) {
        return { ok: true, remoteCommitted: false };
      }
      if (isLocalFallbackToken(token)) {
        const res = await persistBridgePreferencesToNas(stamped);
        return { ok: true, remoteCommitted: res.remoteWritten };
      }
      try {
        const res = await fetch('/api/nas/preferences', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', ...authHeaders },
          body: JSON.stringify(stamped),
        });
        if (!res.ok) {
          const errBody = (await res.json().catch(() => ({}))) as { error?: string };
          return {
            ok: false,
            remoteCommitted: false,
            error: errBody.error || `Einstellungen HTTP ${res.status}`,
          };
        }
        const saved = (await res.json()) as UserPreferences;
        const savedTs = saved.updatedAt ?? nowIso;
        lastKnownPreferencesUpdatedAtRef.current = savedTs;
        persistStoredPreferencesUpdatedAt(savedTs, activeUsername);
        persistStoredPreferences(saved, activeUsername);
        preferencesRef.current = saved;
        setPreferences(saved);
        void refreshServerUserDbSilently(token);
        return { ok: true, remoteCommitted: true };
      } catch (err) {
        return {
          ok: false,
          remoteCommitted: false,
          error:
            err instanceof Error
              ? err.message
              : 'Einstellungen konnten nicht mit dem NAS synchronisiert werden.',
        };
      }
    },
    [
      authHeaders,
      fallbackBuffer?.user?.username,
      persistBridgePreferencesToNas,
      refreshServerUserDbSilently,
      token,
      user?.username,
    ]
  );

  const handleToggleFavorite = async (
    seriesTitle: string,
    action: 'pin' | 'mute' | 'auto'
  ) => {
    if (!token) return;
    lastLocalFavoritesWriteMsRef.current = Date.now();
    if (isLocalFallbackToken(token)) {
      const next = toggleSeriesFavoriteBridge(
        seriesTitle,
        action,
        libraryItems,
        resolveCalendarNotificationSettings(preferences)
      );
      applySeriesCalendarPayload(next);
      void persistBridgeFavoritesToNas();
      return;
    }
    const res = await fetch('/api/nas/calendar/favorite', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({ seriesTitle, action }),
    });
    if (res.ok) {
      const data = (await res.json()) as SeriesCalendarResponse;
      applySeriesCalendarPayload(data);
    }
  };

  const handleSimulateReleaseNow = async (releaseId: string) => {
    if (!token) return;
    if (isLocalFallbackToken(token)) {
      const next = simulateSeriesReleaseBridge(
        releaseId,
        libraryItems,
        resolveCalendarNotificationSettings(preferences)
      );
      applySeriesCalendarPayload(next);
      setNotificationsOpen(true);
      return;
    }
    const res = await fetch('/api/nas/calendar/release-now', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({ releaseId }),
    });
    if (res.ok) {
      const data = (await res.json()) as SeriesCalendarResponse;
      applySeriesCalendarPayload(data);
      setNotificationsOpen(true);
    }
  };

  const handleSearchSeriesOnline = async (query: string): Promise<SeriesLookupCandidate[]> => {
    if (!token) return [];
    if (isLocalFallbackToken(token)) {
      return searchSeriesOnlineBridge(query);
    }
    const res = await fetch('/api/nas/calendar/search-series', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({ query }),
    });
    if (!res.ok) {
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(payload.error || 'Online-Seriensuche fehlgeschlagen.');
    }
    const data = (await res.json()) as { candidates?: SeriesLookupCandidate[] };
    return data.candidates ?? [];
  };

  const handleAddManualSeries = async (input: ManualSeriesInput) => {
    if (!token) return;
    lastLocalFavoritesWriteMsRef.current = Date.now();
    if (isLocalFallbackToken(token)) {
      const next = addManualSeriesBridge(
        input,
        libraryItems,
        resolveCalendarNotificationSettings(preferences)
      );
      applySeriesCalendarPayload(next);
      void persistBridgeFavoritesToNas();
      return;
    }
    const res = await fetch('/api/nas/calendar/manual-series', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify(input),
    });
    if (res.ok) {
      const data = (await res.json()) as SeriesCalendarResponse;
      applySeriesCalendarPayload(data);
    }
  };

  const handleDeleteManualSeries = async (releaseId: string) => {
    if (!token) return;
    lastLocalFavoritesWriteMsRef.current = Date.now();
    if (isLocalFallbackToken(token)) {
      const next = deleteManualSeriesBridge(
        releaseId,
        libraryItems,
        resolveCalendarNotificationSettings(preferences)
      );
      applySeriesCalendarPayload(next);
      void persistBridgeFavoritesToNas();
      return;
    }
    const res = await fetch(`/api/nas/calendar/manual-series/${encodeURIComponent(releaseId)}`, {
      method: 'DELETE',
      headers: authHeaders,
    });
    if (res.ok) {
      const data = (await res.json()) as SeriesCalendarResponse;
      applySeriesCalendarPayload(data);
    }
  };

  const handleUpdateCalendarNotificationScopes = async (
    nextScopes: CalendarNotificationSettings
  ) => {
    if (!token) return;
    const legacyMode = toLegacyCalendarNotificationMode(nextScopes);
    const nowIso = new Date().toISOString();
    lastLocalPreferencesWriteMsRef.current = Date.now();
    if (isLocalFallbackToken(token)) {
      const updatedPrefs: UserPreferences = {
        ...preferences,
        calendarSeriesStartsScope: nextScopes.seriesStartsScope,
        calendarNewEpisodesScope: nextScopes.newEpisodesScope,
        calendarNotificationMode: legacyMode,
        updatedAt: nowIso,
      };
      persistStoredPreferencesUpdatedAt(nowIso);
      persistStoredPreferences(updatedPrefs);
      setPreferences(updatedPrefs);
      void persistBridgePreferencesToNas(updatedPrefs);
      const next = readCachedSeriesCalendarBridge(libraryItems, nextScopes);
      applySeriesCalendarPayload(next);
      return;
    }
    const res = await fetch('/api/nas/preferences', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({
        calendarSeriesStartsScope: nextScopes.seriesStartsScope,
        calendarNewEpisodesScope: nextScopes.newEpisodesScope,
        calendarNotificationMode: legacyMode,
      }),
    });
    if (res.ok) {
      const savedPrefs = (await res.json()) as UserPreferences;
      if (savedPrefs.updatedAt) {
        lastKnownPreferencesUpdatedAtRef.current = savedPrefs.updatedAt;
        persistStoredPreferencesUpdatedAt(savedPrefs.updatedAt);
      }
      persistStoredPreferences(savedPrefs);
      setPreferences(savedPrefs);
      const calRes = await fetch('/api/nas/calendar', { headers: authHeaders });
      if (calRes.ok) {
        const calData = (await calRes.json()) as SeriesCalendarResponse;
        applySeriesCalendarPayload(calData);
      }
    }
  };

  const handleUpdateFilmNotificationMode = async (mode: FilmNotificationMode) => {
    if (!token) return;
    const nowIso = new Date().toISOString();
    lastLocalPreferencesWriteMsRef.current = Date.now();
    if (isLocalFallbackToken(token)) {
      const updatedPrefs: UserPreferences = {
        ...preferences,
        filmNotificationMode: mode,
        updatedAt: nowIso,
      };
      persistStoredPreferencesUpdatedAt(nowIso);
      persistStoredPreferences(updatedPrefs);
      setPreferences(updatedPrefs);
      void persistBridgePreferencesToNas(updatedPrefs);
      const next = readCachedFilmstartsBridge(libraryItems, mode);
      if (next) {
        applyFilmStartsPayload(next);
      }
      return;
    }
    const res = await fetch('/api/nas/preferences', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({ filmNotificationMode: mode }),
    });
    if (res.ok) {
      const savedPrefs = (await res.json()) as UserPreferences;
      if (savedPrefs.updatedAt) {
        lastKnownPreferencesUpdatedAtRef.current = savedPrefs.updatedAt;
        persistStoredPreferencesUpdatedAt(savedPrefs.updatedAt);
      }
      persistStoredPreferences(savedPrefs);
      setPreferences(savedPrefs);
      const filmRes = await fetch('/api/nas/filmstarts', { headers: authHeaders });
      if (filmRes.ok) {
        const filmData = (await filmRes.json()) as FilmStartsResponse;
        applyFilmStartsPayload(filmData);
      }
    }
  };

  const handleUpdateEntenPlayerPreferences = useCallback(
    async (patch: Partial<UserPreferences>): Promise<boolean> => {
      const nowIso = new Date().toISOString();
      const updatedPrefs: UserPreferences = {
        ...preferencesRef.current,
        ...patch,
        updatedAt: nowIso,
      };
      preferencesRef.current = updatedPrefs;
      lastLocalPreferencesWriteMsRef.current = Date.now();
      persistStoredPreferencesUpdatedAt(nowIso);
      persistStoredPreferences(updatedPrefs);
      setPreferences(updatedPrefs);
      if (!token) return true;
      if (isLocalFallbackToken(token)) {
        void persistBridgePreferencesToNas(updatedPrefs);
        return true;
      }
      try {
        const res = await fetch('/api/nas/preferences', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', ...authHeaders },
          body: JSON.stringify(updatedPrefs),
        });
        if (res.ok) {
          const savedPrefs = (await res.json()) as UserPreferences;
          if (savedPrefs.updatedAt) {
            lastKnownPreferencesUpdatedAtRef.current = savedPrefs.updatedAt;
            persistStoredPreferencesUpdatedAt(savedPrefs.updatedAt);
          }
          preferencesRef.current = savedPrefs;
          persistStoredPreferences(savedPrefs);
          setPreferences(savedPrefs);
          return true;
        }
      } catch {
        // Lokal bleibt aktiv, falls NAS kurzzeitig nicht erreichbar
      }
      return false;
    },
    [authHeaders, persistBridgePreferencesToNas, token]
  );

  const handleRefreshFilmStarts = async () => {
    if (!token || filmStartsRefreshing) return;
    setFilmStartsRefreshing(true);
    setFilmStartsWarning(null);
    setFilmStartsAutoRetryStatus(null);
    try {
      if (isLocalFallbackToken(token)) {
        const data = await retryWithBackoff(
          () =>
            fetchLiveFilmstartsBridge(
              libraryItems,
              preferences.filmNotificationMode ?? 'favorites'
            ),
          {
            contextLabel: 'Filmstarts DE',
            onRetryScheduled: (info) => {
              setFilmStartsAutoRetryStatus(
                `Automatischer Wiederholungsversuch ${info.attempt}/${info.maxAttempts} in ${Math.round(info.delayMs / 1000)} Sek.…`
              );
            },
          }
        );
        setFilmStartsError(null);
        setFilmStartsAutoRetryStatus(null);
        applyFilmStartsPayload(data);
        return;
      }
      const data = await retryWithBackoff(
        async () => {
          const res = await fetchWithTimeout(
            '/api/nas/filmstarts/refresh',
            { method: 'POST', headers: authHeaders },
            15000
          );
          if (!res.ok) {
            const errData = (await res.json().catch(() => ({}))) as { error?: string };
            throw new HttpStatusError(
              res.status,
              errData.error || `Filmstarts HTTP ${res.status}`
            );
          }
          return (await res.json()) as FilmStartsResponse;
        },
        {
          contextLabel: 'Filmstarts DE',
          onRetryScheduled: (info) => {
            setFilmStartsAutoRetryStatus(
              `Automatischer Wiederholungsversuch ${info.attempt}/${info.maxAttempts} in ${Math.round(info.delayMs / 1000)} Sek.…`
            );
          },
        }
      );
      setFilmStartsError(null);
      setFilmStartsAutoRetryStatus(null);
      applyFilmStartsPayload(data);
    } catch (err) {
      const classified = classifyNetworkError(err, 'Filmstarts DE');
      setFilmStartsError(classified);
      setFilmStartsAutoRetryStatus(null);
      setFilmStartsWarning(classified.message);
      if (classified.category === 'offline') {
        setIsDeviceOffline(true);
      }
    } finally {
      setFilmStartsRefreshing(false);
    }
  };

  const handleRetryFilmStartsLoad = useCallback(() => {
    if (!token) return;
    if (isLocalFallbackToken(token)) {
      void handleRefreshFilmStarts();
      return;
    }
    void loadFilmStarts(token);
  }, [handleRefreshFilmStarts, loadFilmStarts, token]);

  const handleToggleFilmFavorite = async (
    filmTitle: string,
    action: 'pin' | 'unpin' | 'mute'
  ) => {
    if (!token) return;
    lastLocalFavoritesWriteMsRef.current = Date.now();
    if (isLocalFallbackToken(token)) {
      const data = toggleFilmFavoriteBridge(
        filmTitle,
        action,
        libraryItems,
        preferences.filmNotificationMode ?? 'favorites'
      );
      applyFilmStartsPayload(data);
      void persistBridgeFavoritesToNas();
      return;
    }
    const res = await fetch('/api/nas/filmstarts/favorite', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({ filmTitle, action }),
    });
    if (res.ok) {
      const data = (await res.json()) as FilmStartsResponse;
      applyFilmStartsPayload(data);
    }
  };

  const handleSimulateFilmReleaseNow = async (filmId: string) => {
    if (!token) return;
    if (isLocalFallbackToken(token)) {
      const data = simulateFilmReleaseBridge(
        filmId,
        libraryItems,
        preferences.filmNotificationMode ?? 'favorites'
      );
      if (data) {
        applyFilmStartsPayload(data);
        setNotificationsOpen(true);
      }
      return;
    }
    const res = await fetch('/api/nas/filmstarts/release-now', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({ filmId }),
    });
    if (res.ok) {
      const data = (await res.json()) as FilmStartsResponse;
      applyFilmStartsPayload(data);
      setNotificationsOpen(true);
    }
  };

  const handleMarkNotificationsRead = async (notificationId?: string) => {
    if (!token) return;
    if (isLocalFallbackToken(token)) {
      setNotifications(markBridgeNotificationsRead(notificationId));
      return;
    }
    const res = await fetch('/api/nas/notifications/read', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({ notificationId }),
    });
    if (res.ok) {
      const data = (await res.json()) as { alerts: NasNotification[] };
      setNotifications(data.alerts);
    }
  };

  const handleDeleteNotification = async (notificationId: string) => {
    if (!token) return;
    if (isLocalFallbackToken(token)) {
      setNotifications(deleteBridgeNotification(notificationId));
      return;
    }
    const res = await fetch('/api/nas/notifications/delete-batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({ notificationIds: [notificationId] }),
    });
    if (res.ok) {
      const data = (await res.json()) as { alerts: NasNotification[] };
      setNotifications(data.alerts);
      return;
    }
    const fallbackRes = await fetch(
      `/api/nas/notifications/${encodeURIComponent(notificationId)}`,
      {
        method: 'DELETE',
        headers: authHeaders,
      }
    );
    if (fallbackRes.ok) {
      const data = (await fallbackRes.json()) as { alerts: NasNotification[] };
      setNotifications(data.alerts);
    }
  };

  const handleDeleteAllNotifications = async () => {
    if (!token) return;
    if (isLocalFallbackToken(token)) {
      setNotifications(deleteAllBridgeNotifications());
      return;
    }
    const res = await fetch('/api/nas/notifications', {
      method: 'DELETE',
      headers: authHeaders,
    });
    if (res.ok) {
      const data = (await res.json()) as { alerts: NasNotification[] };
      setNotifications(data.alerts);
    }
  };

  const handleDeleteNotificationsBatch = async (notificationIds: string[]) => {
    if (!token || notificationIds.length === 0) return;
    if (isLocalFallbackToken(token)) {
      setNotifications(deleteBridgeNotificationsBatch(notificationIds));
      return;
    }
    const res = await fetch('/api/nas/notifications/delete-batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({ notificationIds }),
    });
    if (res.ok) {
      const data = (await res.json()) as { alerts: NasNotification[] };
      setNotifications(data.alerts);
    }
  };

  const handleUpdateSyncModeImpl = async (nextMode: SyncMode) => {
    if (!token || userRoleRef.current !== 'admin') return;
    setSyncMode(nextMode);
    if (isLocalFallbackToken(token)) {
      try {
        window.localStorage.setItem(BRIDGE_SYNC_MODE_KEY, nextMode);
      } catch {
        // ignore
      }
      if (activeBridgeTarget) {
        const backendRoot = (effectiveSyncedBackendPath || '/EntenCenter-Backend').replace(
          /\/+$/,
          ''
        );
        void writeFileToNasBridge({
          ...activeBridgeTarget,
          targetPath: `${backendRoot}/config/sync-mode.json`,
          content: JSON.stringify(
            { syncMode: nextMode, updatedAt: new Date().toISOString() },
            null,
            2
          ),
          contentType: 'application/json; charset=utf-8',
        }).catch(() => null);
      }
      return;
    }
    await fetch('/api/nas/sync/mode', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({ syncMode: nextMode }),
    });
  };
  const handleUpdateSyncModeRef = useRef(handleUpdateSyncModeImpl);
  handleUpdateSyncModeRef.current = handleUpdateSyncModeImpl;
  const handleUpdateSyncMode = useCallback(
    (nextMode: SyncMode) => handleUpdateSyncModeRef.current(nextMode),
    []
  );

  const handleRunNasScanImpl = async () => {
    if (!token || scanningNas || userRoleRef.current !== 'admin') return;
    setScanningNas(true);
    try {
      if (isLocalFallbackToken(token)) {
        const currentBuf = fallbackBuffer ?? readLocalOnboardingBuffer();
        const conn = currentBuf?.nasConnection;
        let scanCfg = readLocalBridgeScanSettings();
        const effectivePass = fallbackFritzPass || conn?.fritzPassword || conn?.secret || '';
        const scanHost = conn?.host || effectiveBridgeHost || '';
        if (!scanHost || !effectivePass) {
          setFallbackSyncError(
            'Für den NAS-Scan werden Hostname/IP und NAS-Zugangsdaten (Benutzername/Passwort) benötigt.'
          );
          return;
        }
        const scanProto = conn?.protocol ?? matchedProvisionedEntry?.protocol ?? 'fritz_upnp';
        const scanUseTls = scanProto === 'smb' ? false : Boolean(conn?.useTls);
        const scanPort = String(
          sanitizeNasPortForProtocol(
            scanProto,
            conn?.port || (scanProto === 'smb' ? '445' : scanUseTls ? '443' : '80'),
            scanUseTls
          )
        );
        const scanTarget = {
          protocol: scanProto,
          host: scanHost,
          port: scanPort,
          shareOrPath: scanProto === 'fritz_upnp' ? 'FRITZ.NAS' : conn?.shareOrPath || '/',
          username: (fallbackFritzUser.trim() || conn?.username || '').trim(),
          password: effectivePass,
          secret: effectivePass,
          fritzPassword: effectivePass,
          domainOrWorkgroup: conn?.domainOrWorkgroup,
          useTls: scanUseTls,
        };
        const backendRootForPreSync = (
          hydratedBackendPath ||
          currentBuf?.syncedBackendPath ||
          matchedProvisionedEntry?.backendPath ||
          conn?.backendPath ||
          '/EntenCenter-Backend'
        ).replace(/\/+$/, '');

        if (!scanCfg.updatedAt) {
          const remoteScanCfgRes = await readFileFromNasBridge({
            ...scanTarget,
            targetPath: `${backendRootForPreSync}/config/scan-folders.json`,
          }).catch(() => null);
          if (remoteScanCfgRes?.ok && remoteScanCfgRes.content) {
            try {
              const parsedCfg = JSON.parse(remoteScanCfgRes.content) as Partial<NasScanFolderSettings>;
              const normalizedCfg: NasScanFolderSettings = {
                scanMode: parsedCfg.scanMode === 'selected' ? 'selected' : 'all',
                selectedFolders: Array.isArray(parsedCfg.selectedFolders)
                  ? parsedCfg.selectedFolders
                  : [],
                updatedAt: typeof parsedCfg.updatedAt === 'string' ? parsedCfg.updatedAt : null,
                updatedBy: typeof parsedCfg.updatedBy === 'string' ? parsedCfg.updatedBy : null,
              };
              saveLocalBridgeScanSettings(normalizedCfg);
              scanCfg = normalizedCfg;
            } catch {
              // Lokale Konfiguration behalten
            }
          }
        }

        const scanRes = await scanNasMediaFoldersBridge({
          target: scanTarget,
          scanMode: scanCfg.scanMode,
          folders: scanCfg.selectedFolders,
        });
        if (scanRes.ok) {
          const bridgeUsername =
            user?.username ||
            currentUsernameRef.current ||
            currentBuf?.user?.username ||
            readStoredSession()?.user?.username ||
            'admin';
          const safePreUser =
            bridgeUsername.trim().toLowerCase().replace(/[^\w.-]/g, '_') || 'admin';
          const [remotePreCatalogRes, remotePreHistPrimary, remotePreWalRes] = await Promise.all([
            readFileFromNasBridge({
              ...scanTarget,
              targetPath: `${backendRootForPreSync}/config/catalog.json`,
            }).catch(() => null),
            readFileFromNasBridge({
              ...scanTarget,
              targetPath: `${backendRootForPreSync}/config/watch-history-${safePreUser}.json`,
            }).catch(() => null),
            readFileFromNasBridge({
              ...scanTarget,
              targetPath: `${backendRootForPreSync}/wal/watch-state.json`,
            }).catch(() => null),
          ]);
          const remotePreDbRes = await readUserCanonicalDbFromBridge({
            target: scanTarget,
            backendRoot: backendRootForPreSync,
            username: bridgeUsername,
            seedFromLegacy: true,
          }).catch(() => ({ db: null, raw: null, migratedFromLegacy: false }));
          let remotePreHistRes = remotePreHistPrimary;
          if (
            (!remotePreHistRes?.ok || !remotePreHistRes.content) &&
            safePreUser !== bridgeUsername
          ) {
            remotePreHistRes = await readFileFromNasBridge({
              ...scanTarget,
              targetPath: `${backendRootForPreSync}/config/watch-history-${bridgeUsername}.json`,
            }).catch(() => null);
          }

          let preRemoteHistory = readLocalBridgeWatchHistory(bridgeUsername);
          if (remotePreDbRes.db && remotePreDbRes.db.watchHistory.length > 0) {
            preRemoteHistory = mergeBridgeWatchHistoryRecords(
              remotePreDbRes.db.watchHistory,
              preRemoteHistory
            );
          }
          if (remotePreHistRes?.ok && remotePreHistRes.content) {
            try {
              const parsedPreHist = JSON.parse(
                remotePreHistRes.content
              ) as BridgeWatchHistoryRecord[];
              if (Array.isArray(parsedPreHist)) {
                preRemoteHistory = mergeBridgeWatchHistoryRecords(parsedPreHist, preRemoteHistory);
              }
            } catch {
              // ignore invalid remote pre-history
            }
          }
          const preWatchlistState =
            remotePreDbRes.db?.watchlist ??
            readLocalUserCanonicalDb(bridgeUsername)?.watchlist ??
            null;
          const localBeforeRemotePre = readLocalBridgeCatalog();
          const preLocalIds = new Set(localBeforeRemotePre.map((it) => it.id));
          const preLocalPaths = new Set(
            localBeforeRemotePre
              .flatMap((it) => [
                it.nasPath ? normalizeNasScanComparisonPath(it.nasPath) : '',
                ...(it.episodes ?? []).map((ep) =>
                  ep.nasPath ? normalizeNasScanComparisonPath(ep.nasPath) : ''
                ),
              ])
              .filter(Boolean)
          );
          const remoteAddedPaths = new Set<string>();
          if (remotePreCatalogRes?.ok && remotePreCatalogRes.content) {
            try {
              const parsedRemotePre = JSON.parse(remotePreCatalogRes.content) as NasMediaItem[];
              if (Array.isArray(parsedRemotePre) && parsedRemotePre.length > 0) {
                const preMerged = reconcileLocalBridgeCatalogWithRemote(
                  parsedRemotePre,
                  bridgeUsername,
                  {
                    remoteHistory: preRemoteHistory,
                    watchlistState: preWatchlistState,
                    authoritativeRemoteCatalog: true,
                  }
                );
                if (localBeforeRemotePre.length > 0) {
                  for (const it of preMerged) {
                    const mainP = it.nasPath ? normalizeNasScanComparisonPath(it.nasPath) : '';
                    if (!preLocalIds.has(it.id) && mainP && !preLocalPaths.has(mainP)) {
                      remoteAddedPaths.add(mainP);
                    }
                    for (const ep of it.episodes ?? []) {
                      const epP = ep.nasPath ? normalizeNasScanComparisonPath(ep.nasPath) : '';
                      if (epP && !preLocalPaths.has(epP)) {
                        remoteAddedPaths.add(epP);
                      }
                    }
                  }
                }
              }
            } catch {
              // Lokaler Stand bleibt Fallback
            }
          }

          let rawExistingCatalog = readLocalBridgeCatalog();
          if (rawExistingCatalog.length === 0) {
            rawExistingCatalog = await hydrateLocalBridgeCatalogFromIndexedDb();
          }
          if (remotePreWalRes?.ok && remotePreWalRes.content) {
            const walAppliedPre = mergeBridgeWalEventsIntoHistory(
              remotePreWalRes.content,
              preRemoteHistory,
              rawExistingCatalog
            );
            preRemoteHistory = walAppliedPre.history;
          }
          preRemoteHistory = saveLocalBridgeWatchHistory(preRemoteHistory, bridgeUsername);
          rawExistingCatalog = applyBridgeHistoryWatchStateToItems(
            applyBridgeHistoryRatingsToItems(
              preWatchlistState
                ? applyUserWatchlistToItems(rawExistingCatalog, preWatchlistState)
                : rawExistingCatalog,
              preRemoteHistory
            ),
            preRemoteHistory
          );

          const existing = rawExistingCatalog.map((it) => {
            if (!it.nasPath) return it;
            const inferredMime = it.uploadedMimeType || inferMimeTypeFromPath(it.nasPath);
            const fallbackName = it.uploadedFileName || it.nasPath.split('/').pop() || undefined;
            return {
              ...it,
              uploadedFileName: fallbackName,
              uploadedMimeType: inferredMime,
            };
          });
          // Vor dem Abgleich alle bereits gesehenen Titel in der löschresistenten Historie sichern
          syncBridgeWatchHistoryFromItems(existing, { username: bridgeUsername });

          const knownPaths = new Set<string>();
          for (const it of existing) {
            if (it.nasPath) knownPaths.add(normalizeNasScanComparisonPath(it.nasPath));
            if (Array.isArray(it.episodes)) {
              for (const ep of it.episodes) {
                if (ep.nasPath) knownPaths.add(normalizeNasScanComparisonPath(ep.nasPath));
              }
            }
          }
          const scanNowIso = new Date().toISOString();
          const discoveredItems: NasMediaItem[] = [];
          for (const f of scanRes.files) {
            if (knownPaths.has(normalizeNasScanComparisonPath(f.path))) continue;
            const resolvedKind = classifyMediaKind(f.name, f.dirPath, f.inferredKind);
            const fallbackCoverUrl = resolveFallbackPosterForKind(resolvedKind);
            const mimeType = inferMimeTypeFromPath(f.name);
            const baseItem: NasMediaItem = {
              id: `nas-scan-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              tmdbId: 0,
              tmdbVerified: false,
              title: f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || f.name,
              kind: resolvedKind,
              genre:
                resolvedKind === 'series'
                  ? 'Serie'
                  : resolvedKind === 'movie'
                    ? 'Film'
                    : resolvedKind === 'video'
                      ? 'Video'
                      : 'Medien',
              year: new Date().getFullYear(),
              coverUrl: fallbackCoverUrl,
              synopsis: `Beim NAS-Ordnerscan in „${f.dirPath}“ entdeckt (${f.name}).`,
              codec: resolvedKind === 'image' ? 'Bild' : resolvedKind === 'music' ? 'Audio' : 'Video-Stream',
              audioTracks: resolvedKind === 'image' || resolvedKind === 'other' ? [] : ['Deutsch'],
              subtitles: [],
              totalDurationMinutes: resolvedKind === 'movie' ? 105 : 42,
              watchedMinutes: 0,
              episodesWatchedCount: 0,
              lastWatchedAt: null,
              addedAt: scanNowIso,
              metadataUpdatedAt: scanNowIso,
              nasPath: f.path,
              fileFormat: f.name.split('.').pop()?.toUpperCase() || 'FILE',
              fileSize:
                f.sizeBytes > 1024 * 1024
                  ? `${(f.sizeBytes / (1024 * 1024)).toFixed(1)} MB`
                  : `${Math.max(1, Math.round(f.sizeBytes / 1024))} KB`,
              inWatchlist: false,
              fsk: 0,
              uploadedFileName: f.name,
              uploadedMimeType: mimeType,
              uploadedByteSize: f.sizeBytes > 0 ? f.sizeBytes : undefined,
            };
            discoveredItems.push(baseItem);
          }

          const reconciledScan = reconcileBridgeCatalogWithScan({
            existingItems: stripEphemeralMediaUrlForCatalog(existing),
            discoveredItems,
            scanFiles: scanRes.files,
            scannedFolders: scanRes.scannedFolders,
            scanMode: scanCfg.scanMode,
            truncated: scanRes.truncated,
          });
          const enrichedScan = await enrichNasCatalogFromInternet(reconciledScan.items, 36).catch(() => ({
            items: reconciledScan.items,
            enrichedCount: 0,
            remainingCount: 0,
          }));
          let cleanMerged = groupAndNormalizeNasCatalog(
            stripEphemeralMediaUrlForCatalog(enrichedScan.items)
          ).items;
          const scanHistorySynced = syncBridgeWatchHistoryFromItems(cleanMerged, {
            username: bridgeUsername,
            markMissingAsDeleted: true,
            removedItems: reconciledScan.removedItems,
          });
          let mergedScanHistory = mergeBridgeWatchHistoryRecords(
            preRemoteHistory,
            scanHistorySynced
          );
          if (remotePreWalRes?.ok && remotePreWalRes.content) {
            const walAppliedScan = mergeBridgeWalEventsIntoHistory(
              remotePreWalRes.content,
              mergedScanHistory,
              cleanMerged,
              { username: bridgeUsername }
            );
            mergedScanHistory = walAppliedScan.history;
          }
          let updatedHistory = saveLocalBridgeWatchHistory(mergedScanHistory, bridgeUsername);
          const scanDbAfter = await commitCanonicalBridgeUserDb({
            preferLocalSections: ['watchHistory'],
            mirrorLegacyFiles: true,
            skipRelayBroadcast: true,
            mutate: (db) => {
              const baseWatchHistory = mergeBridgeWatchHistoryRecords(
                updatedHistory,
                db.watchHistory
              );
              const nextDb = remotePreDbRes.db
                ? mergeUserCanonicalDatabases(
                    { ...db, watchHistory: baseWatchHistory },
                    remotePreDbRes.db
                  )
                : { ...db, watchHistory: baseWatchHistory };
              return {
                ...nextDb,
                watchHistory: baseWatchHistory,
                watchHistoryUpdatedAt: new Date().toISOString(),
              };
            },
          });
          updatedHistory = scanDbAfter.db.watchHistory;
          cleanMerged = applyBridgeHistoryWatchStateToItems(
            applyBridgeHistoryRatingsToItems(
              applyUserWatchlistToItems(cleanMerged, scanDbAfter.db.watchlist),
              updatedHistory
            ),
            updatedHistory
          );
          saveLocalBridgeCatalog(cleanMerged);
          const existingIdsBeforeScan = new Set(existing.map((it) => it.id));
          const addedPathSet = new Set([
            ...reconciledScan.addedFilePaths,
            ...remoteAddedPaths,
          ]);
          let newlyAddedGrouped =
            addedPathSet.size > 0
              ? cleanMerged.filter((it) => {
                  if (!existingIdsBeforeScan.has(it.id)) return true;
                  const mainPath = it.nasPath
                    ? normalizeNasScanComparisonPath(it.nasPath)
                    : '';
                  if (mainPath && addedPathSet.has(mainPath)) return true;
                  return (it.episodes ?? []).some(
                    (ep) => ep.nasPath && addedPathSet.has(normalizeNasScanComparisonPath(ep.nasPath))
                  );
                })
              : [];
          if (addedPathSet.size > 0 && newlyAddedGrouped.length === 0 && discoveredItems.length > 0) {
            const fallbackGrouped = groupAndNormalizeNasCatalog(discoveredItems).items;
            newlyAddedGrouped = fallbackGrouped.filter((it) => {
              const mainPath = it.nasPath ? normalizeNasScanComparisonPath(it.nasPath) : '';
              if (mainPath && addedPathSet.has(mainPath)) return true;
              return (it.episodes ?? []).some(
                (ep) => ep.nasPath && addedPathSet.has(normalizeNasScanComparisonPath(ep.nasPath))
              );
            });
            if (newlyAddedGrouped.length === 0) {
              newlyAddedGrouped = fallbackGrouped;
            }
          }
          if (newlyAddedGrouped.length > 0) {
            const nextAlerts = notifyBridgeNewNasItems(
              newlyAddedGrouped,
              user?.fskLimit ?? 18
            );
            setNotifications(nextAlerts);
          }

          const playableList = cleanMerged.map((it) => ({
            ...it,
            mediaUrl: resolvePlayableNasMediaUrl(it, scanTarget, token) ?? it.mediaUrl,
          }));
          libraryItemsRef.current = playableList;
          setLibraryItems(playableList);

          const backendRoot = (
            hydratedBackendPath ||
            currentBuf?.syncedBackendPath ||
            matchedProvisionedEntry?.backendPath ||
            conn?.backendPath ||
            '/EntenCenter-Backend'
          ).replace(/\/+$/, '');
          saveLocalBridgeVolumeStats({
            host: scanHost,
            volumeTotalBytes: scanRes.volumeTotalBytes ?? 0,
            volumeFreeBytes: scanRes.volumeFreeBytes ?? 0,
            volumeUsedBytes: scanRes.volumeUsedBytes ?? 0,
            volumeSource: scanRes.volumeSource,
            scannedTotalBytes: scanRes.scannedTotalBytes ?? 0,
            scannedFilesCount: scanRes.scannedFilesCount ?? scanRes.files.length,
            mediaBreakdown: scanRes.mediaBreakdown,
            measuredAt: new Date().toISOString(),
          });
          const catalogWriteStr = JSON.stringify(cleanMerged);
          lastBridgeCatalogRawRef.current = catalogWriteStr;
          await writeFileToNasBridge({
            ...scanTarget,
            targetPath: `${backendRoot}/config/catalog.json`,
            content: catalogWriteStr,
            contentType: 'application/json; charset=utf-8',
          }).catch(() => null);
          await writeFileToNasBridge({
            ...scanTarget,
            targetPath: `${backendRoot}/wal/sync-wal.json`,
            content: JSON.stringify(
              {
                lastEvent: 'nas-media-scan',
                scannedAt: new Date().toISOString(),
                scannedFolders: scanRes.scannedFolders,
                discoveredCount: discoveredItems.length,
                removedTitlesCount: reconciledScan.removedTitlesCount,
                removedEpisodesCount: reconciledScan.removedEpisodesCount,
                totalCatalogCount: cleanMerged.length,
                scannedTotalBytes: scanRes.scannedTotalBytes ?? 0,
                volumeTotalBytes: scanRes.volumeTotalBytes ?? 0,
              },
              null,
              2
            ),
            contentType: 'application/json; charset=utf-8',
          }).catch(() => null);

          const scanRoomKey = computeBridgeSyncRoomKey(
            scanTarget.host,
            backendRoot,
            bridgeUsername,
            scanTarget.password
          );
          notifyBridgePeers(
            'bridge:catalog_updated',
            { updatedAt: new Date().toISOString() },
            { roomKey: scanRoomKey }
          );

          setLastScanTs(new Date().toISOString());
          setNasCatalogCount(cleanMerged.length);
          setNasStorage(buildBridgeStorageStats(cleanMerged, `/${backendRoot.replace(/^\/+/, '')}`));
          setStatistics(buildBridgeStatistics(cleanMerged, updatedHistory));
          setRecommendations(
            buildBridgeRecommendations(cleanMerged, scanDbAfter.db.collections, updatedHistory)
          );

          // Kalender & Filmstarts NAS-Abgleich aktualisieren
          const nextCal = readCachedSeriesCalendarBridge(
            playableList,
            resolveCalendarNotificationSettings(preferences)
          );
          if (nextCal.releases.length > 0) applySeriesCalendarPayload(nextCal);
          const nextFilms = readCachedFilmstartsBridge(
            playableList,
            preferences.filmNotificationMode ?? 'favorites'
          );
          if (nextFilms) applyFilmStartsPayload(nextFilms);

          const totalScannedBytesLabel =
            (scanRes.scannedTotalBytes ?? 0) > 1024 * 1024 * 1024
              ? ` (${((scanRes.scannedTotalBytes ?? 0) / (1024 * 1024 * 1024)).toFixed(1)} GB gesamt erfasst)`
              : '';
          const removedSummaryParts: string[] = [];
          if (reconciledScan.removedTitlesCount > 0) {
            removedSummaryParts.push(`${reconciledScan.removedTitlesCount} gelöschte Titel entfernt`);
          }
          if (reconciledScan.removedEpisodesCount > 0) {
            removedSummaryParts.push(`${reconciledScan.removedEpisodesCount} gelöschte Folgen entfernt`);
          }
          const removedNoticeSuffix =
            removedSummaryParts.length > 0 ? ` · ${removedSummaryParts.join(', ')}` : '';
          setFallbackSyncError(null);
          setFallbackSyncNotice(
            discoveredItems.length > 0
              ? `NAS gescannt (${scanRes.scannedFolders.length} Ordner): ${discoveredItems.length} neue Dateien erfasst (${cleanMerged.length} gruppierte Titel)${removedNoticeSuffix}${totalScannedBytesLabel}${enrichedScan.enrichedCount > 0 ? ` · ${enrichedScan.enrichedCount} Cover/Infos geladen` : ''}.`
              : `NAS gescannt (${scanRes.scannedFolders.length} Ordner): ${cleanMerged.length} Titel abgeglichen${removedNoticeSuffix}${totalScannedBytesLabel}.`
          );

          // Restliche Titel im Hintergrund weiter mit Covern & Serieninfos anreichern (im Sparmodus pausiert)
          if (
            enrichedScan.remainingCount > 0 &&
            !bridgeEnrichInFlightRef.current &&
            !batterySaverPauseSyncRef.current
          ) {
            bridgeEnrichInFlightRef.current = true;
            void (async () => {
              try {
                let working = cleanMerged;
                for (let b = 0; b < 10; b++) {
                  if (batterySaverPauseSyncRef.current) break;
                  const isTvScanEnrich = document.documentElement.dataset.isTv === 'true';
                  if (isTvScanEnrich) {
                    let waitedMs = 0;
                    while (isTvRemoteBusy(9000) && waitedMs < 24000) {
                      if (batterySaverPauseSyncRef.current) break;
                      await new Promise((r) => window.setTimeout(r, 900));
                      waitedMs += 900;
                    }
                    if (batterySaverPauseSyncRef.current || isTvRemoteBusy(9000)) break;
                  }
                  const nextBatch = await enrichNasCatalogFromInternet(working, 24);
                  if (nextBatch.enrichedCount > 0) {
                    working = groupAndNormalizeNasCatalog(
                      stripEphemeralMediaUrlForCatalog(nextBatch.items)
                    ).items;
                    saveLocalBridgeCatalog(working);
                    setLibraryItems(
                      working.map((it) => ({
                        ...it,
                        mediaUrl: resolvePlayableNasMediaUrl(it, scanTarget, token) ?? it.mediaUrl,
                      }))
                    );
                    if (nextBatch.remainingCount === 0 || b % 2 === 1) {
                      void writeFileToNasBridge({
                        ...scanTarget,
                        targetPath: `${backendRoot}/config/catalog.json`,
                        content: JSON.stringify(working),
                        contentType: 'application/json; charset=utf-8',
                      }).catch(() => null);
                    }
                  }
                  if (nextBatch.enrichedCount === 0 || nextBatch.remainingCount === 0) break;
                  await new Promise((r) => window.setTimeout(r, isTvScanEnrich ? 1100 : 250));
                }
              } finally {
                bridgeEnrichInFlightRef.current = false;
              }
            })();
          }
        } else if (scanRes.error) {
          setFallbackSyncError(scanRes.error);
        }
        return;
      }

      const res = await fetch('/api/nas/sync/run', {
        method: 'POST',
        headers: authHeaders,
      });
      if (res.ok) {
        const data = (await res.json()) as {
          lastScanTimestamp: string;
          alerts?: NasNotification[];
        };
        setLastScanTs(data.lastScanTimestamp);
        if (Array.isArray(data.alerts)) {
          setNotifications(data.alerts);
        }
        await loadAllNasData(token);
      }
    } finally {
      setScanningNas(false);
    }
  };
  const handleRunNasScanRef = useRef(handleRunNasScanImpl);
  handleRunNasScanRef.current = handleRunNasScanImpl;
  const handleRunNasScan = useCallback(() => handleRunNasScanRef.current(), []);

  const stripTokenParamForServer = useCallback((rawUrl?: string): string | undefined => {
    if (!rawUrl || !rawUrl.trim()) return undefined;
    const trimmed = rawUrl.trim();
    if (!trimmed.includes('/api/nas/')) return trimmed;
    const cleaned = trimmed
      .replace(/([?&])token=[^&#]*&?/i, '$1')
      .replace(/[?&]$/, '');
    return cleaned;
  }, []);

  const handleEnrichLibraryMetadata = useCallback(async () => {
    if (!token || enrichingMetadata || userRoleRef.current !== 'admin') return;
    setEnrichingMetadata(true);
    try {
      const nowIso = new Date().toISOString();
      if (isLocalFallbackToken(token)) {
        const currentCatalog = groupAndNormalizeNasCatalog(readLocalBridgeCatalog()).items;
        const secondaryRes = await runSecondaryTmdbMetadataBatch(currentCatalog, {
          maxItems: 36,
          forceGermanRefresh: true,
        });
        const musicResult = await enrichNasCatalogFromInternet(secondaryRes.items, 18, true);
        const totalChanged = secondaryRes.enrichedCount + musicResult.enrichedCount;
        if (totalChanged > 0) {
          const updatedIdSet = new Set(secondaryRes.updatedItemIds);
          const cleanEnriched = groupAndNormalizeNasCatalog(
            stripEphemeralMediaUrlForCatalog(musicResult.items)
          ).items.map((it) => (updatedIdSet.has(it.id) ? { ...it, metadataUpdatedAt: nowIso } : it));
          saveLocalBridgeCatalog(cleanEnriched);
          setLibraryItems(
            cleanEnriched.map((it) => ({
              ...it,
              mediaUrl: resolvePlayableNasMediaUrl(it, activeBridgeTarget, token) ?? it.mediaUrl,
            }))
          );
          setNasCatalogCount(cleanEnriched.length);
          if (activeBridgeTarget) {
            const backendRoot = (effectiveSyncedBackendPath || '/EntenCenter-Backend').replace(
              /\/+$/,
              ''
            );
            await Promise.allSettled([
              writeFileToNasBridge({
                ...activeBridgeTarget,
                targetPath: `${backendRoot}/config/catalog.json`,
                content: JSON.stringify(cleanEnriched),
                contentType: 'application/json; charset=utf-8',
              }),
              writeFileToNasBridge({
                ...activeBridgeTarget,
                targetPath: `${backendRoot}/wal/sync-wal.json`,
                content: JSON.stringify(
                  { lastEvent: 'metadata-enriched', updatedAt: nowIso, updatedCount: totalChanged },
                  null,
                  2
                ),
                contentType: 'application/json; charset=utf-8',
              }),
            ]);
          }
          setFallbackSyncNotice(
            `${totalChanged} Titel erfolgreich mit deutschen Infos & Online-Covern ergänzt.`
          );
        } else {
          setFallbackSyncNotice(
            'Alle erkannten Filme, Serien und Musiktitel besitzen bereits deutsche Infos & Cover.'
          );
        }
        return;
      }

      const prevById = new Map(libraryItems.map((it) => [it.id, it]));
      let workingItems = libraryItems;

      // 1. Serverseitiger sekundärer TMDB-Fetcher direkt über /api/nas/metadata/enrich-catalog
      const serverEnrich = await runServerSecondaryTmdbEnrichment(authHeaders, {
        maxItems: 36,
        forceGermanRefresh: true,
      });
      if (serverEnrich.updatedItems.length > 0) {
        const tokenSuffix = `token=${encodeURIComponent(token)}`;
        const withToken = (rawUrl?: string) => {
          if (!rawUrl) return undefined;
          const resolved = resolveNasUrl(rawUrl);
          return `${resolved}${resolved.includes('?') ? '&' : '?'}${tokenSuffix}`;
        };
        const updatedServerMap = new Map(
          serverEnrich.updatedItems.map((u) => {
            const nextCustom = withToken(u.customCoverUrl);
            const nextItemCover =
              u.coverUrl && /^https?:\/\//i.test(u.coverUrl)
                ? u.coverUrl
                : withToken(u.coverUrl);
            const resolvedCover = resolveEffectiveMediaCoverUrl({
              id: u.id,
              kind: u.kind,
              coverUrl: nextItemCover,
              customCoverUrl: nextCustom,
              coverKey: u.coverKey,
            });
            return [
              u.id,
              {
                ...u,
                coverUrl: resolvedCover,
                mediaUrl: withToken(u.mediaUrl),
                episodes: u.episodes?.map((ep) => ({
                  ...ep,
                  screenshotUrl: ep.screenshotUrl || resolvedCover,
                })),
              },
            ];
          })
        );
        workingItems = workingItems.map((it) => updatedServerMap.get(it.id) ?? it);
        setLibraryItems(workingItems);
      }

      // 2. Client-seitiger sekundärer Fetcher + Musik-Abgleich für verbleibende Lücken
      const secondaryRes = await runSecondaryTmdbMetadataBatch(workingItems, {
        maxItems: 36,
        forceGermanRefresh: true,
      });
      const musicResult = await enrichNasCatalogFromInternet(secondaryRes.items, 18, true);
      if (secondaryRes.enrichedCount > 0 || musicResult.enrichedCount > 0) {
        setLibraryItems(musicResult.items);
        const changedItems = musicResult.items.filter((next) => {
          const prev = prevById.get(next.id);
          return (
            prev &&
            (prev.title !== next.title ||
              prev.originalTitle !== next.originalTitle ||
              prev.synopsis !== next.synopsis ||
              prev.coverUrl !== next.coverUrl ||
              prev.tmdbId !== next.tmdbId ||
              prev.tmdbVerified !== next.tmdbVerified ||
              prev.genre !== next.genre ||
              prev.year !== next.year ||
              prev.releaseDate !== next.releaseDate ||
              prev.productionCountry !== next.productionCountry ||
              (prev.coverCandidates?.length ?? 0) !== (next.coverCandidates?.length ?? 0) ||
              (prev.episodes?.some((ep, idx) => ep.summary !== next.episodes?.[idx]?.summary || ep.title !== next.episodes?.[idx]?.title) ?? false))
          );
        });
        for (let i = 0; i < changedItems.length; i += 4) {
          const chunk = changedItems.slice(i, i + 4);
          await Promise.all(
            chunk.map((it) =>
              fetch(`/api/nas/library/items/${encodeURIComponent(it.id)}/metadata`, {
                method: 'PATCH',
                headers: {
                  'Content-Type': 'application/json',
                  ...authHeaders,
                },
                body: JSON.stringify({
                  title: it.title,
                  originalTitle: it.originalTitle,
                  year: it.year,
                  releaseDate: it.releaseDate,
                  genre: it.genre,
                  synopsis: it.synopsis,
                  coverUrl: stripTokenParamForServer(it.coverUrl),
                  coverCandidates: it.coverCandidates?.map((c) => stripTokenParamForServer(c) ?? c),
                  director: it.director,
                  studio: it.studio,
                  productionCountry: it.productionCountry,
                  cast: it.cast,
                  seriesStatus: it.seriesStatus,
                  fsk: it.fsk,
                  totalDurationMinutes: it.totalDurationMinutes,
                  tmdbId: it.tmdbId,
                  tmdbVerified: it.tmdbVerified,
                  episodes: it.episodes?.map((ep) => ({
                    ...ep,
                    screenshotUrl: stripTokenParamForServer(ep.screenshotUrl),
                  })),
                }),
              }).catch(() => null)
            )
          );
        }
      }
    } finally {
      setEnrichingMetadata(false);
    }
  }, [
    token,
    enrichingMetadata,
    activeBridgeTarget,
    effectiveSyncedBackendPath,
    libraryItems,
    authHeaders,
    stripTokenParamForServer,
  ]);

  const handleBatchRefreshSelectedMetadata = useCallback(
    async (
      mediaIds: string[]
    ): Promise<{
      enrichedCount: number;
      checkedCount: number;
      totalSelected: number;
      tmdbConfigured: boolean;
    }> => {
      const uniqueIds = Array.from(
        new Set(mediaIds.map((id) => id.trim()).filter(Boolean))
      );
      if (!token || uniqueIds.length === 0 || batchEnrichingMetadata || userRoleRef.current !== 'admin') {
        return {
          enrichedCount: 0,
          checkedCount: 0,
          totalSelected: uniqueIds.length,
          tmdbConfigured: false,
        };
      }

      setBatchEnrichingMetadata(true);
      try {
        const nowIso = new Date().toISOString();
        if (isLocalFallbackToken(token)) {
          const currentCatalog = groupAndNormalizeNasCatalog(readLocalBridgeCatalog()).items;
          const secondaryRes = await runSecondaryTmdbMetadataBatch(currentCatalog, {
            itemIds: uniqueIds,
            maxItems: uniqueIds.length,
            forceGermanRefresh: true,
            forceRefresh: true,
          });
          if (secondaryRes.enrichedCount > 0) {
            const updatedIdSet = new Set(secondaryRes.updatedItemIds);
            const cleanEnriched = groupAndNormalizeNasCatalog(
              stripEphemeralMediaUrlForCatalog(secondaryRes.items)
            ).items.map((it) => (updatedIdSet.has(it.id) ? { ...it, metadataUpdatedAt: nowIso } : it));
            saveLocalBridgeCatalog(cleanEnriched);
            setLibraryItems(
              cleanEnriched.map((it) => ({
                ...it,
                mediaUrl: resolvePlayableNasMediaUrl(it, activeBridgeTarget, token) ?? it.mediaUrl,
              }))
            );
            setNasCatalogCount(cleanEnriched.length);
            if (activeBridgeTarget) {
              const backendRoot = (effectiveSyncedBackendPath || '/EntenCenter-Backend').replace(
                /\/+$/,
                ''
              );
              await Promise.allSettled([
                writeFileToNasBridge({
                  ...activeBridgeTarget,
                  targetPath: `${backendRoot}/config/catalog.json`,
                  content: JSON.stringify(cleanEnriched),
                  contentType: 'application/json; charset=utf-8',
                }),
                writeFileToNasBridge({
                  ...activeBridgeTarget,
                  targetPath: `${backendRoot}/wal/sync-wal.json`,
                  content: JSON.stringify(
                    {
                      lastEvent: 'metadata-batch-refresh',
                      updatedAt: nowIso,
                      updatedCount: secondaryRes.enrichedCount,
                    },
                    null,
                    2
                  ),
                  contentType: 'application/json; charset=utf-8',
                }),
              ]);
            }
          }
          return {
            enrichedCount: secondaryRes.enrichedCount,
            checkedCount: secondaryRes.checkedCount,
            totalSelected: uniqueIds.length,
            tmdbConfigured: secondaryRes.tmdbMatchedCount > 0,
          };
        }

        const prevById = new Map(libraryItems.map((it) => [it.id, it]));
        let workingItems = [...libraryItems];
        const serverUpdatedIds = new Set<string>();
        let totalChecked = 0;
        let tmdbConfigured = false;

        const tokenSuffix = `token=${encodeURIComponent(token)}`;
        const withToken = (rawUrl?: string) => {
          if (!rawUrl) return undefined;
          const resolved = resolveNasUrl(rawUrl);
          return `${resolved}${resolved.includes('?') ? '&' : '?'}${tokenSuffix}`;
        };

        // 1. Serverseitiger TMDB-Batch-Abgleich in Chunks von bis zu 80 IDs
        for (let i = 0; i < uniqueIds.length; i += 80) {
          const idChunk = uniqueIds.slice(i, i + 80);
          const serverEnrich = await runServerSecondaryTmdbEnrichment(authHeaders, {
            itemIds: idChunk,
            maxItems: idChunk.length,
            forceGermanRefresh: true,
            forceRefresh: true,
          });
          if (serverEnrich.tmdbConfigured) {
            tmdbConfigured = true;
          }
          totalChecked += serverEnrich.totalChecked;
          if (serverEnrich.updatedItems.length > 0) {
            const updatedServerMap = new Map(
              serverEnrich.updatedItems.map((u) => {
                serverUpdatedIds.add(u.id);
                const nextCustom = withToken(u.customCoverUrl);
                const nextItemCover =
                  u.coverUrl && /^https?:\/\//i.test(u.coverUrl)
                    ? u.coverUrl
                    : withToken(u.coverUrl);
                const resolvedCover = resolveEffectiveMediaCoverUrl({
                  id: u.id,
                  kind: u.kind,
                  coverUrl: nextItemCover,
                  customCoverUrl: nextCustom,
                  coverKey: u.coverKey,
                });
                return [
                  u.id,
                  {
                    ...u,
                    coverUrl: resolvedCover,
                    mediaUrl: withToken(u.mediaUrl),
                    episodes: u.episodes?.map((ep) => ({
                      ...ep,
                      screenshotUrl: ep.screenshotUrl || resolvedCover,
                    })),
                  },
                ];
              })
            );
            workingItems = workingItems.map((it) => updatedServerMap.get(it.id) ?? it);
          }
        }

        if (serverUpdatedIds.size > 0) {
          setLibraryItems(workingItems);
        }

        // 2. Client-seitiger Fallback-Abgleich (Wikipedia DE / iTunes DE / TMDB-Suche) für nicht vom Server aktualisierte Auswahl
        const remainingIds = uniqueIds.filter((id) => !serverUpdatedIds.has(id));
        const allUpdatedIds = new Set<string>(serverUpdatedIds);

        if (remainingIds.length > 0) {
          const secondaryRes = await runSecondaryTmdbMetadataBatch(workingItems, {
            itemIds: remainingIds,
            maxItems: remainingIds.length,
            forceGermanRefresh: true,
            forceRefresh: true,
          });
          totalChecked = Math.max(totalChecked, serverUpdatedIds.size + secondaryRes.checkedCount);
          if (secondaryRes.tmdbMatchedCount > 0) {
            tmdbConfigured = true;
          }

          if (secondaryRes.enrichedCount > 0) {
            setLibraryItems(secondaryRes.items);
            const changedItems = secondaryRes.items.filter((next) => {
              if (!secondaryRes.updatedItemIds.includes(next.id)) return false;
              allUpdatedIds.add(next.id);
              const prev = prevById.get(next.id);
              return (
                prev &&
                (prev.title !== next.title ||
                  prev.originalTitle !== next.originalTitle ||
                  prev.synopsis !== next.synopsis ||
                  prev.coverUrl !== next.coverUrl ||
                  prev.tmdbId !== next.tmdbId ||
                  prev.tmdbVerified !== next.tmdbVerified ||
                  prev.genre !== next.genre ||
                  prev.year !== next.year ||
                  prev.releaseDate !== next.releaseDate ||
                  prev.director !== next.director ||
                  prev.studio !== next.studio ||
                  prev.productionCountry !== next.productionCountry ||
                  prev.fsk !== next.fsk ||
                  prev.seriesStatus !== next.seriesStatus ||
                  prev.totalDurationMinutes !== next.totalDurationMinutes ||
                  (prev.coverCandidates?.length ?? 0) !== (next.coverCandidates?.length ?? 0) ||
                  (prev.episodes?.some((ep, idx) => ep.summary !== next.episodes?.[idx]?.summary || ep.title !== next.episodes?.[idx]?.title) ?? false))
              );
            });
            for (let i = 0; i < changedItems.length; i += 4) {
              const chunk = changedItems.slice(i, i + 4);
              await Promise.all(
                chunk.map((it) =>
                  fetch(resolveNasUrl(`/api/nas/library/items/${encodeURIComponent(it.id)}/metadata`), {
                    method: 'PATCH',
                    headers: {
                      'Content-Type': 'application/json',
                      ...authHeaders,
                    },
                    body: JSON.stringify({
                      title: it.title,
                      originalTitle: it.originalTitle,
                      year: it.year,
                      releaseDate: it.releaseDate,
                      genre: it.genre,
                      synopsis: it.synopsis,
                      coverUrl: stripTokenParamForServer(it.coverUrl),
                      coverCandidates: it.coverCandidates?.map((c) => stripTokenParamForServer(c) ?? c),
                      director: it.director,
                      studio: it.studio,
                      productionCountry: it.productionCountry,
                      cast: it.cast,
                      seriesStatus: it.seriesStatus,
                      fsk: it.fsk,
                      totalDurationMinutes: it.totalDurationMinutes,
                      tmdbId: it.tmdbId,
                      tmdbVerified: it.tmdbVerified,
                      episodes: it.episodes?.map((ep) => ({
                        ...ep,
                        screenshotUrl: stripTokenParamForServer(ep.screenshotUrl),
                      })),
                    }),
                  }).catch(() => null)
                )
              );
            }
          }
        }

        return {
          enrichedCount: allUpdatedIds.size,
          checkedCount: totalChecked,
          totalSelected: uniqueIds.length,
          tmdbConfigured,
        };
      } finally {
        setBatchEnrichingMetadata(false);
      }
    },
    [
      token,
      batchEnrichingMetadata,
      activeBridgeTarget,
      effectiveSyncedBackendPath,
      libraryItems,
      authHeaders,
      stripTokenParamForServer,
    ]
  );

  const handleUpdateMediaMetadata = useCallback(
    async (mediaId: string, patch: Partial<NasMediaItem>) => {
      if (!token || userRoleRef.current !== 'admin') return;
      const nowIso = new Date().toISOString();
      const {
        nasPath: _ignoreNasPath,
        watchedMinutes: _ignoreWatchedMin,
        episodesWatchedCount: _ignoreEpWatched,
        uploadedByteSize: _ignoreBytes,
        inWatchlist: _ignoreWatchlist,
        ...safePatch
      } = patch;

      const serverSafePatch: Partial<NasMediaItem> = {
        ...safePatch,
        ...(safePatch.coverUrl !== undefined
          ? { coverUrl: stripTokenParamForServer(safePatch.coverUrl) ?? safePatch.coverUrl }
          : {}),
        ...(safePatch.customCoverUrl !== undefined
          ? {
              customCoverUrl:
                stripTokenParamForServer(safePatch.customCoverUrl) ?? safePatch.customCoverUrl,
            }
          : {}),
        ...(safePatch.coverCandidates !== undefined
          ? {
              coverCandidates: safePatch.coverCandidates.map(
                (c) => stripTokenParamForServer(c) ?? c
              ),
            }
          : {}),
        ...(safePatch.episodes !== undefined
          ? {
              episodes: safePatch.episodes.map((ep) => ({
                ...ep,
                screenshotUrl: stripTokenParamForServer(ep.screenshotUrl) ?? ep.screenshotUrl,
              })),
            }
          : {}),
        metadataUpdatedAt: nowIso,
      };

      const mergePatchSafely = (item: NasMediaItem): NasMediaItem => {
        if (item.id !== mediaId) return item;
        return {
          ...item,
          ...safePatch,
          metadataUpdatedAt: nowIso,
        };
      };

      if (isLocalFallbackToken(token)) {
        const updatedCatalog = readLocalBridgeCatalog().map(mergePatchSafely);
        const cleanCatalog = stripEphemeralMediaUrlForCatalog(updatedCatalog);
        saveLocalBridgeCatalog(cleanCatalog);
        setLibraryItems((prev) => prev.map(mergePatchSafely));
        const activeMount =
          effectiveSyncedBackendPath ||
          fallbackBuffer?.nasConnection?.backendPath ||
          matchedProvisionedEntry?.backendPath ||
          nasMountPath ||
          '/EntenCenter-Backend';
        setNasStorage(buildBridgeStorageStats(cleanCatalog, activeMount));
        setStatistics(buildBridgeStatistics(cleanCatalog));
        setRecommendations(buildBridgeRecommendations(cleanCatalog, savedCollections));
        if (activeBridgeTarget) {
          const backendRoot = activeMount.replace(/\/+$/, '');
          await Promise.allSettled([
            writeFileToNasBridge({
              ...activeBridgeTarget,
              targetPath: `${backendRoot}/config/catalog.json`,
              content: JSON.stringify(cleanCatalog),
              contentType: 'application/json; charset=utf-8',
            }),
            writeFileToNasBridge({
              ...activeBridgeTarget,
              targetPath: `${backendRoot}/wal/sync-wal.json`,
              content: JSON.stringify(
                { lastEvent: 'metadata-updated', mediaId, updatedAt: nowIso },
                null,
                2
              ),
              contentType: 'application/json; charset=utf-8',
            }),
          ]);
        }
        return;
      }

      setLibraryItems((prev) => prev.map(mergePatchSafely));
      try {
        const res = await fetch(`/api/nas/library/items/${encodeURIComponent(mediaId)}/metadata`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            ...authHeaders,
          },
          body: JSON.stringify(serverSafePatch),
        });
        if (res.ok) {
          const data = (await res.json().catch(() => null)) as { item?: NasMediaItem } | null;
          if (data?.item) {
            setLibraryItems((prev) =>
              prev.map((it) => (it.id === mediaId ? { ...it, ...data.item } : it))
            );
          }
        }
      } catch {
        // Lokaler State wurde bereits optimistisch aktualisiert
      }
    },
    [
      token,
      effectiveSyncedBackendPath,
      fallbackBuffer?.nasConnection?.backendPath,
      matchedProvisionedEntry?.backendPath,
      nasMountPath,
      activeBridgeTarget,
      authHeaders,
      savedCollections,
      stripTokenParamForServer,
    ]
  );

  const handleSelectExistingCover = useCallback(
    async (mediaId: string, coverUrl: string) => {
      if (!token) return;
      const targetItem = libraryItems.find((it) => it.id === mediaId);
      if (!targetItem) return;

      const existingSet = new Set(
        [
          targetItem.customCoverUrl,
          targetItem.coverUrl,
          ...(targetItem.coverCandidates ?? []),
        ].filter((u): u is string => Boolean(u && u.trim()))
      );
      if (!existingSet.has(coverUrl)) return;

      const nowIso = new Date().toISOString();
      if (isLocalFallbackToken(token)) {
        const applyCover = (item: NasMediaItem): NasMediaItem =>
          item.id === mediaId
            ? { ...item, coverUrl, customCoverUrl: coverUrl, metadataUpdatedAt: nowIso }
            : item;
        const updatedCatalog = readLocalBridgeCatalog().map(applyCover);
        const cleanCatalog = stripEphemeralMediaUrlForCatalog(updatedCatalog);
        saveLocalBridgeCatalog(cleanCatalog);
        setLibraryItems((prev) => prev.map(applyCover));
        if (activeBridgeTarget) {
          const activeMount =
            effectiveSyncedBackendPath ||
            fallbackBuffer?.nasConnection?.backendPath ||
            matchedProvisionedEntry?.backendPath ||
            nasMountPath ||
            '/EntenCenter-Backend';
          const backendRoot = activeMount.replace(/\/+$/, '');
          await Promise.allSettled([
            writeFileToNasBridge({
              ...activeBridgeTarget,
              targetPath: `${backendRoot}/config/catalog.json`,
              content: JSON.stringify(cleanCatalog),
              contentType: 'application/json; charset=utf-8',
            }),
            writeFileToNasBridge({
              ...activeBridgeTarget,
              targetPath: `${backendRoot}/wal/sync-wal.json`,
              content: JSON.stringify(
                { lastEvent: 'cover-selected', mediaId, updatedAt: nowIso },
                null,
                2
              ),
              contentType: 'application/json; charset=utf-8',
            }),
          ]);
        }
        return;
      }

      setLibraryItems((prev) =>
        prev.map((it) =>
          it.id === mediaId
            ? { ...it, coverUrl, customCoverUrl: coverUrl, metadataUpdatedAt: nowIso }
            : it
        )
      );

      try {
        const cleanCoverUrl = stripTokenParamForServer(coverUrl) ?? coverUrl;
        const res = await fetch(
          resolveNasUrl(`/api/nas/library/items/${encodeURIComponent(mediaId)}/select-cover`),
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...authHeaders,
            },
            body: JSON.stringify({ coverUrl: cleanCoverUrl }),
          }
        );
        if (res.ok) {
          const data = (await res.json().catch(() => null)) as { item?: NasMediaItem } | null;
          if (data?.item) {
            const tokenSuffix = `token=${encodeURIComponent(token)}`;
            const withTok = (rawUrl?: string) => {
              if (!rawUrl) return undefined;
              const resolved = resolveNasUrl(rawUrl);
              return `${resolved}${resolved.includes('?') ? '&' : '?'}${tokenSuffix}`;
            };
            const resolveCov = (rawUrl?: string) => {
              if (!rawUrl) return undefined;
              if (rawUrl.startsWith('/assets/')) return rawUrl;
              if (/^https?:\/\//i.test(rawUrl) && !rawUrl.includes('/api/nas/')) return rawUrl;
              return withTok(rawUrl);
            };
            const updatedServerItem: NasMediaItem = {
              ...data.item,
              customCoverUrl: resolveCov(data.item.customCoverUrl),
              coverUrl:
                resolveCov(data.item.customCoverUrl) ??
                resolveCov(data.item.coverUrl) ??
                coverUrl,
              ...(data.item.coverCandidates
                ? {
                    coverCandidates: data.item.coverCandidates.map(
                      (c) => resolveCov(c) ?? c
                    ),
                  }
                : {}),
              mediaUrl: withTok(data.item.mediaUrl),
            };
            setLibraryItems((prev) =>
              prev.map((it) => (it.id === mediaId ? { ...it, ...updatedServerItem } : it))
            );
          }
        }
      } catch {
        // Optimistische Auswahl beibehalten
      }
    },
    [
      token,
      libraryItems,
      activeBridgeTarget,
      effectiveSyncedBackendPath,
      fallbackBuffer?.nasConnection?.backendPath,
      matchedProvisionedEntry?.backendPath,
      nasMountPath,
      authHeaders,
    ]
  );

  const handleRateMedia = useCallback(
    async (mediaId: string, rating: MediaStarRating | null) => {
      if (!token) return;
      const targetItem = libraryItems.find((it) => it.id === mediaId);
      const normalizedRating = normalizeMediaStarRating(rating);
      if (normalizedRating !== null && targetItem && !isMediaItemEligibleForRating(targetItem)) {
        return;
      }

      const ratedAt = normalizedRating !== null ? new Date().toISOString() : null;

      if (isLocalFallbackToken(token)) {
        const applyRating = (item: NasMediaItem): NasMediaItem =>
          item.id === mediaId
            ? {
                ...item,
                userRating: normalizedRating,
                userRatedAt: ratedAt,
              }
            : item;

        const baseCatalog = readLocalBridgeCatalog();
        const updatedCatalog = baseCatalog.map(applyRating);
        const cleanCatalog = stripEphemeralMediaUrlForCatalog(updatedCatalog);
        saveLocalBridgeCatalog(cleanCatalog);

        const nextLiveItems = libraryItems.map(applyRating);
        setLibraryItems(nextLiveItems);

        const bridgeUsername = resolveCanonicalUsername(
          user?.username,
          currentUsernameRef.current,
          fallbackBuffer?.user?.username,
          readStoredSession()?.user?.username
        );
        const existingHist = readLocalBridgeWatchHistory(bridgeUsername);
        const rateNowIso = new Date().toISOString();
        const histWithRating = existingHist.map((rec) =>
          rec.mediaId === mediaId
            ? {
                ...rec,
                userRating: normalizedRating,
                userRatedAt: ratedAt,
                updatedAt: rateNowIso,
              }
            : rec
        );
        saveLocalBridgeWatchHistory(histWithRating, bridgeUsername);
        let syncedHistory = syncBridgeWatchHistoryFromItems(updatedCatalog, {
          username: bridgeUsername,
        });

        setStatistics(buildBridgeStatistics(nextLiveItems, syncedHistory));
        setRecommendations(
          buildBridgeRecommendations(nextLiveItems, savedCollectionsRef.current, syncedHistory)
        );

        const targetRec = syncedHistory.find((h) => h.mediaId === mediaId);
        const committed = await commitCanonicalBridgeUserDb({
          preferLocalSections: ['watchHistory'],
          mirrorLegacyFiles: true,
          mediaId,
          nasPath: targetItem?.nasPath,
          title: targetItem?.title,
          kind: targetItem?.kind,
          historyRecord: targetRec,
          mutate: (db) => ({
            ...db,
            watchHistory: syncedHistory,
            watchHistoryUpdatedAt: rateNowIso,
          }),
        });
        syncedHistory = committed.db.watchHistory;
        const bridgeResolved = await resolveLiveBridgeTargetAndRoot(true);
        if (bridgeResolved.bridgeTarget) {
          const { bridgeTarget, backendRoot } = bridgeResolved;
          const catalogStr = JSON.stringify(cleanCatalog);
          lastBridgeCatalogRawRef.current = catalogStr;
          void writeFileToNasBridge({
            ...bridgeTarget,
            targetPath: `${backendRoot}/config/catalog.json`,
            content: catalogStr,
            contentType: 'application/json; charset=utf-8',
          }).catch(() => null);
        }
        return;
      }

      setLibraryItems((prev) =>
        prev.map((it) =>
          it.id === mediaId ? { ...it, userRating: normalizedRating, userRatedAt: ratedAt } : it
        )
      );
      setStatistics((prev) =>
        prev
          ? {
              ...prev,
              historyItems: prev.historyItems.map((h) =>
                h.mediaId === mediaId
                  ? { ...h, userRating: normalizedRating, userRatedAt: ratedAt }
                  : h
              ),
            }
          : prev
      );

      try {
        const res = await fetch(
          resolveNasUrl(`/api/nas/library/items/${encodeURIComponent(mediaId)}/rating`),
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...authHeaders,
            },
            body: JSON.stringify({ rating: normalizedRating }),
          }
        );
        if (res.ok) {
          const data = (await res.json().catch(() => null)) as {
            userRating?: MediaStarRating | null;
            userRatedAt?: string | null;
          } | null;
          if (data) {
            const finalRating = normalizeMediaStarRating(data.userRating);
            const finalRatedAt = data.userRatedAt ?? null;
            setLibraryItems((prev) =>
              prev.map((it) =>
                it.id === mediaId
                  ? { ...it, userRating: finalRating, userRatedAt: finalRatedAt }
                  : it
              )
            );
            setStatistics((prev) =>
              prev
                ? {
                    ...prev,
                    historyItems: prev.historyItems.map((h) =>
                      h.mediaId === mediaId
                        ? { ...h, userRating: finalRating, userRatedAt: finalRatedAt }
                        : h
                    ),
                  }
                : prev
            );
          }
          void refreshRecommendationsSilently();
        }
      } catch {
        // Optimistische Bewertung bleibt erhalten
      }
    },
    [
      token,
      libraryItems,
      user?.username,
      savedCollections,
      activeBridgeTarget,
      effectiveSyncedBackendPath,
      fallbackBuffer?.nasConnection?.backendPath,
      matchedProvisionedEntry?.backendPath,
      nasMountPath,
      authHeaders,
      refreshRecommendationsSilently,
    ]
  );

  const handleReportMediaError = useCallback(
    async (payload: MediaErrorReportPayload) => {
      if (!token) {
        throw new Error('Bitte melde dich zuerst an, um einen Fehler zu melden.');
      }
      const option = MEDIA_ERROR_REASON_OPTIONS.find((opt) => opt.id === payload.reason);
      if (!option) {
        throw new Error('Bitte wähle eine gültige Fehlerkategorie aus.');
      }
      const cleanCustom = (payload.customMessage ?? '').trim();
      if (payload.reason === 'other') {
        if (!cleanCustom) {
          throw new Error('Bitte beschreibe den Fehler (maximal 300 Zeichen).');
        }
        if (cleanCustom.length > 300) {
          throw new Error('Die Fehlerbeschreibung darf maximal 300 Zeichen lang sein.');
        }
      }

      const targetItem = libraryItems.find((it) => it.id === payload.mediaId);
      const mediaTitle = targetItem?.title || payload.mediaId;
      const episodeCode =
        payload.episode && Number.isFinite(payload.episode.season) && Number.isFinite(payload.episode.episode)
          ? `S${String(Math.max(1, Math.trunc(payload.episode.season))).padStart(2, '0')}E${String(
              Math.max(1, Math.trunc(payload.episode.episode))
            ).padStart(2, '0')}`
          : undefined;
      const episodeTitle = payload.episode?.title?.trim();
      const reporter = user?.username || 'Benutzer';

      if (isLocalFallbackToken(token)) {
        const nowIso = new Date().toISOString();
        const reportId = `err_report_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const titleTarget = episodeCode ? `${mediaTitle} (${episodeCode})` : mediaTitle;
        const detailLines = [
          `Kategorie: ${option.label}`,
          episodeCode
            ? `Folge: ${episodeCode}${episodeTitle ? ` – ${episodeTitle}` : ''}`
            : `Medium: ${targetItem?.kind === 'series' ? 'Serie' : 'Film'}`,
          `Gemeldet von: ${reporter}`,
        ];
        if (payload.reason === 'other' && cleanCustom) {
          detailLines.push(`Beschreibung: ${cleanCustom}`);
        }
        const reportNotification: NasNotification = {
          id: reportId,
          seriesTitle: `[Fehlermeldung] ${titleTarget}`,
          info: detailLines.join('\n'),
          provider: 'EntenCenter Fehlermeldung',
          senderLabel: `Fehlermeldung · ${reporter}`,
          releaseDate: nowIso.slice(0, 10),
          releaseId: reportId,
          createdAt: nowIso,
          read: false,
          triggerType: 'media_error_report',
          isErrorReport: true,
          errorCategory: option.label,
          errorReason: payload.reason,
          errorStatus: 'open',
          ...(payload.reason === 'other' && cleanCustom ? { customMessage: cleanCustom } : {}),
          reportedMediaId: payload.mediaId,
          reportedMediaTitle: mediaTitle,
          ...(targetItem?.kind ? { reportedMediaKind: targetItem.kind } : {}),
          ...(episodeCode ? { reportedEpisodeCode: episodeCode } : {}),
          ...(episodeTitle ? { reportedEpisodeTitle: episodeTitle } : {}),
          reportedBy: reporter,
        };

        const activeMount =
          effectiveSyncedBackendPath ||
          fallbackBuffer?.nasConnection?.backendPath ||
          matchedProvisionedEntry?.backendPath ||
          nasMountPath ||
          '/EntenCenter-Backend';
        const backendRoot = activeMount.replace(/\/+$/, '');
        let mergedReports = [reportNotification, ...readBridgeAdminErrorReports()];

        if (activeBridgeTarget) {
          try {
            const existingRes = await readFileFromNasBridge({
              ...activeBridgeTarget,
              targetPath: `${backendRoot}/config/admin-error-reports.json`,
            });
            if (existingRes?.ok && existingRes.content) {
              const parsed = JSON.parse(existingRes.content) as NasNotification[];
              if (Array.isArray(parsed)) {
                mergedReports = [reportNotification, ...parsed];
              }
            }
          } catch {
            // Lokal gespeicherten Stand als Fallback verwenden
          }
          const savedReports = saveBridgeAdminErrorReports(mergedReports);
          await writeFileToNasBridge({
            ...activeBridgeTarget,
            targetPath: `${backendRoot}/config/admin-error-reports.json`,
            content: JSON.stringify(savedReports, null, 2),
            contentType: 'application/json; charset=utf-8',
          });
        } else {
          saveBridgeAdminErrorReports(mergedReports);
        }

        const syncedAlerts = applyBridgeErrorReportsToNotifications([reportNotification]);
        setNotifications(
          userRoleRef.current === 'admin'
            ? syncedAlerts
            : syncedAlerts.filter(
                (n) =>
                  (n.triggerType !== 'media_error_report' && !n.isErrorReport) ||
                  n.reportedBy === reporter
              )
        );
        return;
      }

      const res = await fetch(resolveNasUrl('/api/nas/media/report-error'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({
          mediaId: payload.mediaId,
          reason: payload.reason,
          ...(payload.reason === 'other' ? { customMessage: cleanCustom } : {}),
          ...(payload.episode ? { episode: payload.episode } : {}),
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
        alerts?: NasNotification[];
      } | null;
      if (!res.ok) {
        throw new Error(data?.error || 'Fehlermeldung konnte nicht an den Admin gesendet werden.');
      }
      if (Array.isArray(data?.alerts)) {
        setNotifications(data.alerts);
      }
    },
    [
      token,
      libraryItems,
      user?.username,
      activeBridgeTarget,
      effectiveSyncedBackendPath,
      fallbackBuffer?.nasConnection?.backendPath,
      matchedProvisionedEntry?.backendPath,
      nasMountPath,
      authHeaders,
    ]
  );

  const handleUpdateErrorReportStatusFromNotification = useCallback(
    async (reportId: string, nextStatus: MediaErrorReportStatus) => {
      if (!token || userRoleRef.current !== 'admin') return;
      if (isLocalFallbackToken(token)) {
        const updatedReports = updateBridgeAdminErrorReportStatus(
          reportId,
          nextStatus,
          user?.displayName || user?.username
        );
        setNotifications(applyBridgeErrorReportsToNotifications(updatedReports));
        if (activeBridgeTarget) {
          const backendRoot = (
            effectiveSyncedBackendPath ||
            fallbackBuffer?.nasConnection?.backendPath ||
            matchedProvisionedEntry?.backendPath ||
            nasMountPath ||
            '/EntenCenter-Backend'
          ).replace(/\/+$/, '');
          void writeFileToNasBridge({
            ...activeBridgeTarget,
            targetPath: `${backendRoot}/config/admin-error-reports.json`,
            content: JSON.stringify(updatedReports, null, 2),
            contentType: 'application/json; charset=utf-8',
          }).catch(() => null);
        }
        return;
      }

      const res = await fetch(
        resolveNasUrl(`/api/nas/admin/error-reports/${encodeURIComponent(reportId)}`),
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            ...authHeaders,
          },
          body: JSON.stringify({ status: nextStatus }),
        }
      );
      if (res.ok) {
        const notifRes = await fetch(resolveNasUrl('/api/nas/notifications'), {
          headers: authHeaders,
        });
        if (notifRes.ok) {
          const notifData = (await notifRes.json().catch(() => null)) as {
            alerts?: NasNotification[];
          } | null;
          if (Array.isArray(notifData?.alerts)) {
            setNotifications(notifData.alerts);
          }
        }
      }
    },
    [
      token,
      user?.displayName,
      user?.username,
      activeBridgeTarget,
      effectiveSyncedBackendPath,
      fallbackBuffer?.nasConnection?.backendPath,
      matchedProvisionedEntry?.backendPath,
      nasMountPath,
      authHeaders,
    ]
  );

  const handleOpenCalendarSection = useCallback(() => navigateToSection('calendar'), [navigateToSection]);
  const handleOpenFilmStartsSection = useCallback(() => navigateToSection('filmstarts'), [navigateToSection]);
  const handleOpenAssistantSection = useCallback(() => navigateToSection('chat'), [navigateToSection]);
  const handleOpenProfileSection = useCallback(() => navigateToSection('profile'), [navigateToSection]);
  const handleOpenDownloadsSection = useCallback(() => navigateToSection('downloads'), [navigateToSection]);
  const handleOpenStatisticsSection = useCallback(() => navigateToSection('statistics'), [navigateToSection]);
  const handleToggleDesign5Notifications = useCallback(
    () => setNotificationsOpen((o) => !o),
    []
  );
  const handleUpdateDesign5Config = useCallback(
    (nextConfig: Design5Config) => {
      void handleUpdateEntenPlayerPreferences({ design5Config: nextConfig });
    },
    [handleUpdateEntenPlayerPreferences]
  );
  const handleConsumePendingDetailRequest = useCallback(() => setPendingLibraryDetail(null), []);
  const handleConsumePendingAskDuckRequest = useCallback(() => setPendingAskDuckRequest(null), []);

  useEffect(() => {
    if (section === 'profile') {
      setProfileMounted(true);
    }
  }, [section]);

  // Idle preload of menu view bundles after login settles so switching to any menu never stalls.
  useEffect(() => {
    if (!token || !user?.username) return;
    let cancelled = false;
    const isTv = document.documentElement.dataset.isTv === 'true';
    const isAdminUser = user.role === 'admin';
    const queue: Array<() => Promise<unknown>> = [
      loadProfileView,
      loadMediaPlayerModal,
      loadSeriesCalendarView,
      loadFilmStartsView,
      loadStatisticsView,
      loadNotificationsView,
      loadDownloadsView,
      loadGeminiAssistantView,
      loadSystemUpdateView,
      ...(isAdminUser ? [loadAdminView] : []),
    ];
    let idx = 0;
    let timerId: number | null = null;
    const pump = () => {
      if (cancelled || idx >= queue.length) return;
      if (document.visibilityState === 'hidden' || isTvRemoteBusy(isTv ? 3500 : 1800)) {
        timerId = window.setTimeout(pump, isTv ? 1800 : 900);
        return;
      }
      const loadFn = queue[idx++];
      void loadFn().catch(() => null);
      if (idx < queue.length) {
        timerId = window.setTimeout(pump, isTv ? 650 : 250);
      }
    };
    timerId = window.setTimeout(pump, isTv ? 1800 : 700);
    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [token, user?.role, user?.username]);

  const handleProfileViewUpdated = useCallback(
    (newToken: string, updatedUser: NasUser) => {
      justAuthenticatedTokenRef.current = newToken;
      persistStoredSession(newToken, updatedUser);
      setToken(newToken);
      setUser(updatedUser);
      void loadAllNasData(newToken);
    },
    [loadAllNasData]
  );

  const handleProfilePreferencesUpdated = useCallback(
    (updatedPrefs: UserPreferences, opts?: { remoteCommitted?: boolean }) => {
      const activeUser = resolveCanonicalUsername(
        user?.username,
        currentUsernameRef.current,
        fallbackBuffer?.user?.username,
        readStoredSession()?.user?.username
      );
      lastLocalPreferencesWriteMsRef.current = Date.now();
      if (updatedPrefs.updatedAt) {
        lastKnownPreferencesUpdatedAtRef.current = updatedPrefs.updatedAt;
        persistStoredPreferencesUpdatedAt(updatedPrefs.updatedAt, activeUser);
      }
      if (updatedPrefs.calendarDisplaySettings) {
        saveStoredCalendarDisplaySettings(updatedPrefs.calendarDisplaySettings);
      }
      persistStoredPreferences(updatedPrefs, activeUser);
      setPreferences(updatedPrefs);
      if (opts?.remoteCommitted && token && isLocalFallbackToken(token)) {
        lastBridgePrefsRawRef.current = JSON.stringify(updatedPrefs, null, 2);
        void resolveLiveBridgeTargetAndRoot(false)
          .then(({ roomKey }) => {
            notifyBridgePeers(
              'bridge:user_db_updated',
              {
                updatedAt: updatedPrefs.updatedAt ?? new Date().toISOString(),
                revision: userDbRevisionRef.current,
              },
              { roomKey }
            );
          })
          .catch(() => null);
      }
    },
    [fallbackBuffer?.user?.username, resolveLiveBridgeTargetAndRoot, token, user?.username]
  );

  const handleProfileSmartHomeChange = useCallback(
    (next: SmartHomeRemoteState) => {
      lastSmartHomeSeqRef.current = next.commandSeq;
      updateSmartHomeStateIfChanged(next);
    },
    [updateSmartHomeStateIfChanged]
  );

  const handleRequestGoogleTvChannelConfirmation = useCallback((channelKey: HomeRowKey) => {
    setPendingTvChannelApproval({
      channelKey,
      label: HOME_ROW_TEXT_META[channelKey]?.label ?? channelKey,
      remainingKeys: [],
    });
  }, []);

  const handleProfileGoogleTvChannelsUpdated = useCallback(
    (nextChannels: HomeRowKey[]) => {
      if (nextChannels.length > 0 && !googleTvState?.priorityUsername && token && user?.username) {
        void claimGoogleTvDeviceDefaultApi({
          token,
          deviceId: myDeviceId,
          deviceName: myDeviceName,
          deviceKind: myDeviceKind,
          isTv: displayInfo.isTv,
          actingUsername: user.username,
        })
          .then(() => refreshGoogleTvState())
          .catch(() => {});
      } else {
        void refreshGoogleTvState();
      }
    },
    [
      displayInfo.isTv,
      googleTvState?.priorityUsername,
      myDeviceId,
      myDeviceKind,
      myDeviceName,
      refreshGoogleTvState,
      token,
      user?.username,
    ]
  );
  const handleStartPhotoSlideshow = useCallback(
    (
      imgs: NasMediaItem[],
      startIndex = 0,
      albumTitle: string | null = null,
      musicItemId?: string | null
    ) => {
      setSlideshowModalState({
        open: true,
        images: imgs,
        initialIndex: startIndex,
        albumTitle,
        musicItemId,
      });
    },
    []
  );

  const handleToggleFavoritePhoto = useCallback(
    (photoId: string) => {
      const cleanId = photoId.trim();
      if (!cleanId) return;
      const prevIds = normalizeFavoritePhotoIds(preferences.favoritePhotoIds);
      const exists = prevIds.includes(cleanId);
      const nextIds = exists
        ? prevIds.filter((id) => id !== cleanId)
        : [cleanId, ...prevIds];
      void handleUpdateEntenPlayerPreferences({ favoritePhotoIds: nextIds });
    },
    [handleUpdateEntenPlayerPreferences, preferences.favoritePhotoIds]
  );

  const handleCouplePhotoAlbumPlaylist = useCallback(
    (albumKey: string | null, musicItemId: string | null) => {
      const currentSlideshow = normalizePhotoSlideshowOptions(preferences.photoSlideshow);
      const nextSoundtracks = { ...(currentSlideshow.albumSoundtracks ?? {}) };
      const normalizedKey = normalizeSlideshowAlbumKey(albumKey);
      const cleanMusicId = musicItemId && musicItemId.trim() ? musicItemId.trim() : null;
      if (normalizedKey) {
        if (cleanMusicId) {
          nextSoundtracks[normalizedKey] = cleanMusicId;
        } else {
          delete nextSoundtracks[normalizedKey];
        }
      }
      const nextSlideshow = normalizePhotoSlideshowOptions({
        ...currentSlideshow,
        ...(normalizedKey ? {} : { musicItemId: cleanMusicId }),
        ...(cleanMusicId && normalizedKey ? { musicItemId: cleanMusicId } : {}),
        albumSoundtracks: nextSoundtracks,
      });
      void handleUpdateEntenPlayerPreferences({ photoSlideshow: nextSlideshow });
    },
    [handleUpdateEntenPlayerPreferences, preferences.photoSlideshow]
  );
  const handleOpenTvQrInput = useCallback(
    (target: {
      fieldLabel?: string;
      initialText?: string;
      onText: (text: string) => void;
      onSubmit?: () => void;
    }) => {
      setTvQrModalState({
        open: true,
        fieldLabel: target.fieldLabel || 'Texteingabe',
        initialText: target.initialText,
        onText: target.onText,
        onSubmit: target.onSubmit,
      });
    },
    []
  );
  const musicTracksForSlideshow = useMemo(
    () =>
      slideshowModalState.open
        ? libraryItems.filter((it) => it.kind === 'music')
        : EMPTY_MUSIC_TRACKS,
    [slideshowModalState.open, libraryItems]
  );

  const handleCollectBackupRestoreData = useCallback((): BackupRestoreData => {
    const watchlistItems = libraryItemsRef.current.filter((it) => it.inWatchlist);
    const watchlistMediaIds = watchlistItems.map((it) => it.id);
    const watchlistTitles = watchlistItems.map((it) => it.title);
    const favoriteSeries = Array.from(
      new Set(
        calendarReleases.filter((rel) => rel.favorite?.isFavorite).map((rel) => rel.seriesTitle)
      )
    );
    const favoriteFilms = Array.from(
      new Set(filmStarts.filter((film) => film.favorite?.isFavorite).map((film) => film.title))
    );
    const favoritePhotoIds = normalizeFavoritePhotoIds(preferencesRef.current.favoritePhotoIds);

    const historyByKey = new Map<string, BackupWatchHistoryEntry>();
    for (const item of libraryItemsRef.current) {
      const watchedEpKeys = new Set<string>();
      if (item.episodeWatches) {
        for (const [k, rec] of Object.entries(item.episodeWatches)) {
          if (rec && !rec.unwatched && rec.completed) {
            watchedEpKeys.add(k);
          }
        }
      }
      if (item.episodes) {
        for (const ep of item.episodes) {
          if (ep.watched) {
            watchedEpKeys.add(formatEpisodeWatchKey(ep.season, ep.episode));
          }
        }
      }
      const isWatched =
        item.watchedMinutes > 0 ||
        Boolean(item.lastWatchedAt) ||
        Boolean(item.watchedWithoutDate) ||
        watchedEpKeys.size > 0;
      if (!isWatched) continue;

      historyByKey.set(item.id, {
        mediaId: item.id,
        title: item.title,
        mediaType: item.kind,
        watchedMinutes: item.watchedMinutes,
        episodesWatchedCount: item.episodesWatchedCount ?? watchedEpKeys.size,
        watchedWithoutDate: Boolean(item.watchedWithoutDate),
        lastWatchedAt: item.lastWatchedAt ?? null,
        watchedEpisodeKeys: watchedEpKeys.size > 0 ? Array.from(watchedEpKeys) : undefined,
      });
    }

    if (statistics?.historyItems?.length) {
      for (const h of statistics.historyItems) {
        const existing = historyByKey.get(h.mediaId);
        if (!existing) {
          const epCode =
            h.isEpisodeEntry && h.seasonNumber !== undefined && h.episodeNumber !== undefined
              ? formatEpisodeWatchKey(h.seasonNumber, h.episodeNumber)
              : null;
          historyByKey.set(h.mediaId, {
            mediaId: h.mediaId,
            title: h.title,
            mediaType: h.mediaType,
            watchedMinutes: h.watchedMinutes,
            episodesWatchedCount: h.episodesWatched,
            watchedWithoutDate: Boolean(h.watchedWithoutDate),
            lastWatchedAt: h.timestamp ?? null,
            watchedEpisodeKeys: epCode ? [epCode] : undefined,
          });
        } else if (
          h.isEpisodeEntry &&
          h.seasonNumber !== undefined &&
          h.episodeNumber !== undefined
        ) {
          const epCode = formatEpisodeWatchKey(h.seasonNumber, h.episodeNumber);
          const mergedSet = new Set(existing.watchedEpisodeKeys ?? []);
          mergedSet.add(epCode);
          existing.watchedEpisodeKeys = Array.from(mergedSet);
        }
      }
    }

    return {
      watchlistMediaIds,
      watchlistTitles,
      favoriteSeries,
      favoriteFilms,
      favoritePhotoIds,
      watchHistory: Array.from(historyByKey.values()),
    };
  }, [calendarReleases, filmStarts, statistics?.historyItems]);

  const handleRestoreBackupPayload = useCallback(
    async (
      payload: ProfileBackupPayload | LocalPreRestoreSnapshot,
      options?: {
        skipPreSnapshot?: boolean;
        onProgress?: (stepLabel: string, percent: number) => void;
      }
    ): Promise<{ restoredCategories: string[]; warning?: string }> => {
      if (!token) {
        throw new Error('Keine aktive Sitzung für die Wiederherstellung vorhanden.');
      }

      const report = (percent: number, label: string) => {
        options?.onProgress?.(label, percent);
      };

      const isPreSnapshot = 'savedAt' in payload && !('schemaVersion' in payload);
      report(5, 'Sichere aktuellen Stand lokal…');

      if (!options?.skipPreSnapshot) {
        const currentRestoreData = handleCollectBackupRestoreData();
        saveLocalPreRestoreSnapshot({
          savedAt: new Date().toISOString(),
          username: user?.username ?? '',
          preferences: preferencesRef.current,
          watchlistMediaIds: currentRestoreData.watchlistMediaIds ?? [],
          favoriteSeries: currentRestoreData.favoriteSeries ?? [],
          favoriteFilms: currentRestoreData.favoriteFilms ?? [],
          favoritePhotoIds: currentRestoreData.favoritePhotoIds ?? [],
          watchHistory: currentRestoreData.watchHistory ?? [],
        });
      }

      const restoredCategories: string[] = [];
      const notes: string[] = [];

      // 1. Einstellungen wiederherstellen
      report(25, 'Stelle App-Einstellungen & Designs wieder her…');
      const incomingFavoritePhotoIds = isPreSnapshot
        ? payload.favoritePhotoIds
        : (payload.restoreData?.favoritePhotoIds ?? payload.preferences.favoritePhotoIds ?? []);
      const mergedPrefs = normalizeUserPreferences({
        ...payload.preferences,
        favoritePhotoIds: normalizeFavoritePhotoIds(incomingFavoritePhotoIds),
        updatedAt: new Date().toISOString(),
      });
      await handleUpdateEntenPlayerPreferences(mergedPrefs);
      restoredCategories.push('Einstellungen');

      // 2. Merkliste (Watchlist) wiederherstellen
      report(50, 'Stelle Merkliste wieder her…');
      const currentItems = libraryItemsRef.current;
      const byId = new Map(currentItems.map((it) => [it.id, it]));
      const byTitle = new Map(
        currentItems.map((it) => [it.title.trim().toLowerCase(), it])
      );

      const rawWatchlistIds = isPreSnapshot
        ? payload.watchlistMediaIds
        : (payload.restoreData?.watchlistMediaIds ?? []);
      const rawWatchlistTitles = isPreSnapshot
        ? []
        : (payload.restoreData?.watchlistTitles ?? payload.nasSummary?.watchlistTitles ?? []);

      const targetWatchlistIds = new Set<string>();
      for (const id of rawWatchlistIds) {
        if (byId.has(id)) targetWatchlistIds.add(id);
      }
      for (const title of rawWatchlistTitles) {
        const match = byTitle.get(title.trim().toLowerCase());
        if (match) targetWatchlistIds.add(match.id);
      }

      const currentWatchlistIds = new Set(
        currentItems.filter((it) => it.inWatchlist).map((it) => it.id)
      );
      const toAdd = Array.from(targetWatchlistIds).filter((id) => !currentWatchlistIds.has(id));
      const toRemove = Array.from(currentWatchlistIds).filter((id) => !targetWatchlistIds.has(id));

      if (isLocalFallbackToken(token)) {
        const updatedCatalog = readLocalBridgeCatalog().map((item) => ({
          ...item,
          inWatchlist: targetWatchlistIds.has(item.id),
        }));
        const cleanCatalog = stripEphemeralMediaUrlForCatalog(updatedCatalog);
        saveLocalBridgeCatalog(cleanCatalog);
        setLibraryItems((prev) =>
          prev.map((item) => ({ ...item, inWatchlist: targetWatchlistIds.has(item.id) }))
        );
        if (activeBridgeTarget) {
          const backendRoot = (effectiveSyncedBackendPath || '/EntenCenter-Backend').replace(
            /\/+$/,
            ''
          );
          await writeFileToNasBridge({
            ...activeBridgeTarget,
            targetPath: `${backendRoot}/config/catalog.json`,
            content: JSON.stringify(cleanCatalog),
            contentType: 'application/json; charset=utf-8',
          }).catch(() => null);
        }
      } else {
        if (toAdd.length > 0) {
          await fetchWithTimeout(
            '/api/nas/watchlist/batch',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', ...authHeaders },
              body: JSON.stringify({ mediaIds: toAdd }),
            },
            12000
          );
        }
        for (const remId of toRemove) {
          await fetchWithTimeout(
            '/api/nas/watchlist',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', ...authHeaders },
              body: JSON.stringify({ mediaId: remId, action: 'remove' }),
            },
            8000
          ).catch(() => null);
        }
        setLibraryItems((prev) =>
          prev.map((item) => ({ ...item, inWatchlist: targetWatchlistIds.has(item.id) }))
        );
      }
      restoredCategories.push(`Merkliste (${targetWatchlistIds.size} Titel)`);

      // 3. Favoriten (Serienkalender, Filmstarts, Foto-Favoriten) wiederherstellen
      report(72, 'Stelle Favoriten wieder her…');
      const targetFavSeries = new Set(
        (isPreSnapshot
          ? payload.favoriteSeries
          : (payload.restoreData?.favoriteSeries ?? payload.nasSummary?.favoriteSeries ?? [])
        ).map((s) => s.trim())
      );
      const targetFavFilms = new Set(
        (isPreSnapshot
          ? payload.favoriteFilms
          : (payload.restoreData?.favoriteFilms ?? [])
        ).map((s) => s.trim())
      );

      for (const rel of calendarReleases) {
        const shouldPin = targetFavSeries.has(rel.seriesTitle.trim());
        const currentlyPinned = Boolean(rel.favorite?.isFavorite);
        if (shouldPin && !currentlyPinned) {
          await handleToggleFavorite(rel.seriesTitle, 'pin').catch(() => null);
        } else if (!shouldPin && currentlyPinned && rel.favorite?.source === 'manual') {
          await handleToggleFavorite(rel.seriesTitle, 'auto').catch(() => null);
        }
      }
      for (const title of targetFavSeries) {
        const alreadyKnown = calendarReleases.some(
          (r) => r.seriesTitle.trim().toLowerCase() === title.toLowerCase()
        );
        if (!alreadyKnown && title) {
          await handleToggleFavorite(title, 'pin').catch(() => null);
        }
      }

      for (const film of filmStarts) {
        const shouldPin = targetFavFilms.has(film.title.trim());
        const currentlyPinned = Boolean(film.favorite?.isFavorite);
        if (shouldPin && !currentlyPinned) {
          await handleToggleFilmFavorite(film.title, 'pin').catch(() => null);
        } else if (!shouldPin && currentlyPinned) {
          await handleToggleFilmFavorite(film.title, 'unpin').catch(() => null);
        }
      }
      for (const title of targetFavFilms) {
        const alreadyKnown = filmStarts.some(
          (f) => f.title.trim().toLowerCase() === title.toLowerCase()
        );
        if (!alreadyKnown && title) {
          await handleToggleFilmFavorite(title, 'pin').catch(() => null);
        }
      }
      restoredCategories.push(
        `Favoriten (${targetFavSeries.size} Serien, ${targetFavFilms.size} Filme, ${mergedPrefs.favoritePhotoIds?.length ?? 0} Fotos)`
      );

      // 4. Verlauf wiederherstellen
      report(88, 'Stelle Sehverlauf wieder her…');
      const targetHistory = isPreSnapshot
        ? payload.watchHistory
        : (payload.restoreData?.watchHistory ?? []);

      if (targetHistory.length > 0) {
        let restoredHistoryCount = 0;
        let skippedHistoryCount = 0;

        for (const entry of targetHistory) {
          const matchedItem =
            (entry.mediaId ? byId.get(entry.mediaId) : undefined) ??
            byTitle.get(entry.title.trim().toLowerCase());
          if (!matchedItem) {
            skippedHistoryCount += 1;
            continue;
          }

          if (
            matchedItem.kind === 'series' &&
            entry.watchedEpisodeKeys &&
            entry.watchedEpisodeKeys.length > 0
          ) {
            for (const epKey of entry.watchedEpisodeKeys) {
              const epMatch = epKey.match(/S(\d+)E(\d+)/i);
              if (!epMatch) continue;
              const sNum = Number(epMatch[1]);
              const eNum = Number(epMatch[2]);
              await handleMarkWatchedState(
                matchedItem.id,
                'episode',
                true,
                { season: sNum, episode: eNum },
                {
                  dateMode: entry.watchedWithoutDate ? 'without_date' : 'custom',
                  watchedAt: entry.watchedWithoutDate ? null : (entry.lastWatchedAt ?? undefined),
                }
              ).catch(() => null);
            }
          } else {
            await handleMarkWatchedState(
              matchedItem.id,
              'item',
              true,
              undefined,
              {
                dateMode: entry.watchedWithoutDate ? 'without_date' : 'custom',
                watchedAt: entry.watchedWithoutDate ? null : (entry.lastWatchedAt ?? undefined),
              }
            ).catch(() => null);
          }
          restoredHistoryCount += 1;
        }
        restoredCategories.push(`Verlauf (${restoredHistoryCount} Titel)`);
        if (skippedHistoryCount > 0) {
          notes.push(
            `${skippedHistoryCount} Verlaufseinträge wurden übersprungen, da die Titel aktuell nicht auf dem NAS vorhanden sind.`
          );
        }
      } else if (!isPreSnapshot && payload.schemaVersion === '1.0') {
        notes.push(
          'Älteres Backup (v1.0): Einstellungen, Merkliste und Serien-Favoriten wurden übernommen; der detaillierte Einzelverlauf liegt erst ab v2.0 vor (aktueller Verlauf blieb erhalten).'
        );
      } else {
        restoredCategories.push('Verlauf (unverändert)');
      }

      report(96, 'Synchronisiere mit deinem NAS…');
      await loadAllNasData(token, { silent: true }).catch(() => null);
      report(100, 'Wiederherstellung abgeschlossen');

      return {
        restoredCategories,
        warning: notes.length > 0 ? notes.join(' ') : undefined,
      };
    },
    [
      activeBridgeTarget,
      authHeaders,
      calendarReleases,
      effectiveSyncedBackendPath,
      filmStarts,
      handleCollectBackupRestoreData,
      handleMarkWatchedState,
      handleToggleFavorite,
      handleToggleFilmFavorite,
      handleUpdateEntenPlayerPreferences,
      loadAllNasData,
      token,
      user?.username,
    ]
  );

  const handleSidebarAskDuckSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const trimmed = sidebarAskDuckQuery.trim();
      if (!trimmed) {
        setSection('library');
        setPendingAskDuckRequest({ query: '', nonce: Date.now() });
        scrollViewportToTop();
        return;
      }
      setSection('library');
      setPendingAskDuckRequest({ query: trimmed, nonce: Date.now() });
      scrollViewportToTop();
    },
    [sidebarAskDuckQuery, scrollViewportToTop]
  );

  const handleSidebarAskDuckVoice = useCallback(() => {
    setSection('library');
    setPendingAskDuckRequest({ query: '', triggerVoice: true, nonce: Date.now() });
    scrollViewportToTop();
  }, [scrollViewportToTop]);

  const playerFullscreenActive = Boolean(activePlayerItem && !isPlayerMinimized);
  const suspendMainShellDuringFullscreen =
    playerFullscreenActive && preferences.playerSuspendHomeDuringPlayback !== false;
  const savedMainScrollYRef = useRef<number>(0);
  const savedMainFocusMediaIdRef = useRef<string | null>(null);
  const wasMainShellSuspendedRef = useRef<boolean>(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (suspendMainShellDuringFullscreen) return;

    const handleScrollTrack = () => {
      savedMainScrollYRef.current = window.scrollY || window.pageYOffset || 0;
    };
    handleScrollTrack();
    window.addEventListener('scroll', handleScrollTrack, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScrollTrack);
    };
  }, [suspendMainShellDuringFullscreen]);

  useEffect(() => {
    const prevSuspended = wasMainShellSuspendedRef.current;
    wasMainShellSuspendedRef.current = suspendMainShellDuringFullscreen;
    if (!prevSuspended || suspendMainShellDuringFullscreen) return;

    const targetY = savedMainScrollYRef.current;
    const targetMediaId = savedMainFocusMediaIdRef.current;
    let raf2: number | null = null;
    const raf1 = window.requestAnimationFrame(() => {
      if (targetY > 0) {
        window.scrollTo({ top: targetY, left: 0, behavior: 'auto' });
      }
      raf2 = window.requestAnimationFrame(() => {
        if (targetY > 0) {
          window.scrollTo({ top: targetY, left: 0, behavior: 'auto' });
        }
        if (targetMediaId && document.documentElement.dataset.isTv === 'true') {
          const safeId =
            typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
              ? CSS.escape(targetMediaId)
              : targetMediaId.replace(/"/g, '\\"');
          const el =
            document.querySelector<HTMLElement>(`[data-mc-media-id="${safeId}"] button`) ??
            document.querySelector<HTMLElement>(`[data-mc-media-id="${safeId}"]`);
          if (el && el.isConnected) {
            try {
              el.focus({ preventScroll: true });
            } catch {
              el.focus();
            }
          }
        }
      });
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      if (raf2 !== null) window.cancelAnimationFrame(raf2);
    };
  }, [suspendMainShellDuringFullscreen]);

  const wasPlayerActiveOnExitRef = useRef<boolean>(false);
  const wasPlayerFullscreenOnExitRef = useRef<boolean>(false);
  const isPlayerActiveNow = Boolean(activePlayerItem);

  useEffect(() => {
    const prevActive = wasPlayerActiveOnExitRef.current;
    const prevFullscreen = wasPlayerFullscreenOnExitRef.current;
    wasPlayerActiveOnExitRef.current = isPlayerActiveNow;
    wasPlayerFullscreenOnExitRef.current = playerFullscreenActive;

    const exitedPlayer = prevActive && !isPlayerActiveNow;
    const exitedFullscreen = prevFullscreen && !playerFullscreenActive;
    if ((!exitedPlayer && !exitedFullscreen) || !token) return;

    let cancelled = false;
    void (async () => {
      const pendingSyncs = Array.from(inFlightWatchSyncPromisesRef.current);
      if (pendingSyncs.length > 0) {
        await Promise.allSettled(pendingSyncs);
      }
      if (cancelled || !token) return;

      if (isLocalFallbackToken(token)) {
        const bridgeUsername = fallbackBuffer?.user?.username || user?.username || 'admin';
        const localHistory = readLocalBridgeWatchHistory(bridgeUsername);
        const currentMem = libraryItemsRef.current;
        const localCat = readLocalBridgeCatalog();
        const baseCatalog =
          currentMem.length > 0 && currentMem.length >= localCat.length
            ? currentMem
            : localCat.length > 0
              ? localCat
              : currentMem;
        if (baseCatalog.length > 0) {
          const reconciledItems = applyBridgeHistoryWatchStateToItems(
            applyBridgeHistoryRatingsToItems(baseCatalog, localHistory),
            localHistory
          );
          const mergedHistory = syncBridgeWatchHistoryFromItems(reconciledItems, {
            username: bridgeUsername,
            markMissingAsDeleted: true,
          });
          libraryItemsRef.current = reconciledItems;
          setLibraryItems(reconciledItems);
          setStatistics(buildBridgeStatistics(reconciledItems, mergedHistory));
          setRecommendations(buildBridgeRecommendations(reconciledItems, savedCollections));
        }
        void syncBridgeCatalogAndHistoryFromRemote(true);
        return;
      }

      triggerSilentServerSync(token, true, true);
    })();

    return () => {
      cancelled = true;
    };
  }, [
    isPlayerActiveNow,
    playerFullscreenActive,
    token,
    fallbackBuffer?.user?.username,
    user?.username,
    savedCollections,
    triggerSilentServerSync,
    syncBridgeCatalogAndHistoryFromRemote,
  ]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.dataset.fullscreenPlayer = playerFullscreenActive ? 'true' : 'false';
    setNativePlayerImmersiveFullscreen(playerFullscreenActive);
    if (!playerFullscreenActive && !isNativeAndroidShell()) {
      void exitBrowserImmersiveFullscreen();
    }
    window.dispatchEvent(new Event('entencenter-fullscreen-player-change'));
    return () => {
      document.documentElement.dataset.fullscreenPlayer = 'false';
      setNativePlayerImmersiveFullscreen(false);
      window.dispatchEvent(new Event('entencenter-fullscreen-player-change'));
    };
  }, [playerFullscreenActive]);

  if (!token || !user) {
    return (
      <Suspense fallback={<AppSkeleton />}>
        <LoginScreen
          onAuthenticated={handleAuthenticated}
          initialNasFailureMessage={nasLoginRedirectError}
          onClearNasFailureMessage={() => setNasLoginRedirectError(null)}
        />
      </Suspense>
    );
  }

  const unreadCount = notifications.filter((n) => !n.read).length;

  type NavLeafItem = {
    id: SectionId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
    adminTab?: AdminSectionTab;
  };

  type NavGroupItem = {
    id: 'calendar-group' | 'admin-group' | 'about-group';
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    children: NavLeafItem[];
  };

  const navItems: Array<NavLeafItem | NavGroupItem> = [
    { id: 'library', label: 'EntenTheke', icon: Film },
    {
      id: 'downloads',
      label: 'Enten Download',
      icon: Download,
      badge: offlineDownloadsList.length > 0 ? offlineDownloadsList.length : undefined,
    },
    {
      id: 'calendar-group',
      label: 'Kalender',
      icon: CalendarDays,
      children: [
        { id: 'calendar', label: 'Serienkalender', icon: Tv },
        { id: 'filmstarts', label: 'Filmstarts', icon: Clapperboard },
      ],
    },
    { id: 'statistics', label: 'Statistiken', icon: BarChart3 },
    {
      id: 'notifications',
      label: 'Benachrichtigungen',
      icon: Bell,
      badge: unreadCount > 0 ? unreadCount : undefined,
    },
    { id: 'chat', label: 'Enten-Assistent', icon: MessageSquare },
    { id: 'vision', label: 'Bild-Scanner', icon: ScanSearch },
    { id: 'profile', label: 'Profil', icon: UserCog },
    ...(user.role === 'admin'
      ? [
          {
            id: 'admin-group' as const,
            label: 'Admin',
            icon: ShieldCheck,
            children: [
              { id: 'admin' as const, adminTab: 'all' as const, label: 'Alle Bereiche', icon: Layers },
              {
                id: 'admin' as const,
                adminTab: 'notifications' as const,
                label: 'Benachrichtigungen',
                icon: Bell,
              },
              {
                id: 'admin' as const,
                adminTab: 'errorReports' as const,
                label: 'Fehlermeldungen',
                icon: AlertTriangle,
              },
              {
                id: 'admin' as const,
                adminTab: 'assistant' as const,
                label: 'Enten-Assistent',
                icon: Sparkles,
              },
              {
                id: 'admin' as const,
                adminTab: 'content' as const,
                label: 'NAS-Inhalte & Upload',
                icon: HardDrive,
              },
              {
                id: 'admin' as const,
                adminTab: 'profiles' as const,
                label: 'Profile & FSK',
                icon: Users,
              },
              {
                id: 'admin' as const,
                adminTab: 'googleTv' as const,
                label: 'Google TV & Geräte',
                icon: Tv,
              },
              {
                id: 'admin' as const,
                adminTab: 'network' as const,
                label: 'Netzwerk-Konfig',
                icon: Network,
              },
              {
                id: 'admin' as const,
                adminTab: 'paths' as const,
                label: 'Pfad-Einstellungen',
                icon: FolderOpen,
              },
              {
                id: 'admin' as const,
                adminTab: 'tmdb' as const,
                label: 'TMDB API',
                icon: Clapperboard,
              },
              {
                id: 'admin' as const,
                adminTab: 'auth' as const,
                label: 'Anmeldewege',
                icon: KeyRound,
              },
              {
                id: 'admin' as const,
                adminTab: 'storage' as const,
                label: 'Nutzerdaten & Cloud',
                icon: Database,
              },
            ],
          },
        ]
      : []),
    {
      id: 'about-group',
      label: 'Über das EntenCenter',
      icon: Info,
      children: [{ id: 'about-update', label: 'Update', icon: Download }],
    },
  ];

  const renderNavItems = (isMobile: boolean) => {
    const iconOnly = !isMobile && effectiveDesktopSidebarCollapsed;
    return navItems.map((item) => {
      const Icon = item.icon;
      if ('children' in item) {
        const hasActiveChild = item.children.some((child) => child.id === section);
        const isOpen =
          item.id === 'about-group'
            ? aboutMenuOpen
            : item.id === 'admin-group'
              ? adminMenuOpen
              : calendarMenuOpen;
        const toggleOpen = () => {
          preloadNavGroupChunks(item.id);
          if (item.id === 'about-group') {
            setAboutMenuOpen((prev) => !prev);
          } else if (item.id === 'admin-group') {
            setAdminMenuOpen((prev) => !prev);
          } else {
            setCalendarMenuOpen((prev) => !prev);
          }
        };
        return (
          <div key={item.id} className="space-y-1">
            <button
              type="button"
              aria-expanded={isOpen}
              aria-label={item.label}
              title={item.label}
              onPointerEnter={() => preloadNavGroupChunks(item.id)}
              onPointerDown={() => preloadNavGroupChunks(item.id)}
              onTouchStart={() => preloadNavGroupChunks(item.id)}
              onFocus={() => preloadNavGroupChunksOnFocus(item.id, displayInfo.isTv)}
              onClick={toggleOpen}
              className={`relative w-full ${
                iconOnly
                  ? isDesign4 && displayInfo.isTv
                    ? 'h-14 px-2 rounded-2xl flex items-center justify-center'
                    : 'h-11 px-2 rounded-xl flex items-center justify-center'
                  : 'px-3.5 py-2.5 rounded-xl text-sm font-medium flex items-center justify-between gap-2 whitespace-nowrap'
              } transition-colors ${
                hasActiveChild
                  ? isDesign4
                    ? 'mc-d4-rail-btn-active font-semibold'
                    : isDesign3
                      ? 'mc-d3-nav-btn border-amber-400/50 text-amber-300'
                      : 'bg-amber-400/15 text-amber-300 border border-amber-400/30'
                  : isDesign4
                    ? 'text-[#B3B0CC] hover:text-white hover:bg-[#2A2350]/70'
                    : isDesign3
                      ? 'mc-d3-nav-btn text-slate-200 hover:text-white'
                      : isMobile
                        ? 'text-slate-300 hover:bg-slate-800'
                        : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
              }`}
            >
              {iconOnly ? (
                <>
                  <Icon className={`${isDesign4 && displayInfo.isTv ? 'w-6 h-6' : 'w-5 h-5'} shrink-0`} />
                  {isOpen ? (
                    <ChevronDown className="w-3 h-3 absolute right-1 bottom-1 opacity-75 pointer-events-none" />
                  ) : (
                    <ChevronRight className="w-3 h-3 absolute right-1 bottom-1 opacity-75 pointer-events-none" />
                  )}
                </>
              ) : (
                <>
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {isOpen ? (
                    <ChevronDown className="w-4 h-4 shrink-0 opacity-80" />
                  ) : (
                    <ChevronRight className="w-4 h-4 shrink-0 opacity-80" />
                  )}
                </>
              )}
            </button>

            {isOpen && (
              <div
                className={
                  iconOnly
                    ? 'mx-0.5 p-1 rounded-xl bg-slate-900/65 border border-slate-800/80 space-y-1'
                    : 'pl-3 ml-3.5 border-l border-slate-800/90 space-y-1'
                }
              >
                {item.children.map((child) => {
                  const ChildIcon = child.icon;
                  const childActive =
                    section === child.id &&
                    (child.adminTab === undefined || adminActiveTab === child.adminTab);
                  return (
                    <button
                      key={`${child.id}-${child.adminTab ?? child.label}`}
                      type="button"
                      aria-current={childActive ? 'page' : undefined}
                      aria-label={child.label}
                      title={child.label}
                      onPointerEnter={() => preloadSectionChunk(child.id)}
                      onPointerDown={() => preloadSectionChunk(child.id)}
                      onTouchStart={() => preloadSectionChunk(child.id)}
                      onFocus={() => preloadSectionChunkOnFocus(child.id, displayInfo.isTv)}
                      onClick={() => {
                        if (child.adminTab !== undefined) {
                          setAdminActiveTab(child.adminTab);
                        }
                        navigateToSection(child.id, isMobile);
                      }}
                      className={`w-full ${
                        iconOnly
                          ? isDesign4 && displayInfo.isTv
                            ? 'h-12 px-2 rounded-xl flex items-center justify-center'
                            : displayInfo.isTv
                              ? 'h-11 px-2 rounded-xl flex items-center justify-center'
                              : 'h-9 px-1.5 rounded-lg flex items-center justify-center'
                          : displayInfo.isTv
                            ? 'px-3.5 py-2.5 rounded-xl text-sm font-medium flex items-center gap-3 whitespace-nowrap'
                            : 'px-3 py-2 rounded-lg text-sm font-medium flex items-center gap-2.5 whitespace-nowrap'
                      } transition-colors ${
                        childActive
                          ? isDesign4
                            ? 'mc-d4-rail-btn-active font-semibold'
                            : isDesign3
                              ? 'mc-d3-nav-btn-active text-slate-950 font-semibold'
                              : 'bg-amber-400 text-slate-950 font-semibold'
                          : isDesign4
                            ? 'text-[#B3B0CC] hover:text-white hover:bg-[#2A2350]/70'
                            : isDesign3
                              ? 'text-slate-300 hover:text-amber-300 hover:bg-slate-800/60'
                              : isMobile
                                ? 'text-slate-300 hover:bg-slate-800'
                                : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
                      }`}
                    >
                      <ChildIcon className={`${displayInfo.isTv ? 'w-5 h-5' : 'w-4 h-4'} shrink-0`} />
                      {!iconOnly && <span>{child.label}</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      }

      const active = section === item.id;
      return (
        <button
          key={item.id}
          type="button"
          aria-current={active ? 'page' : undefined}
          aria-label={
            typeof item.badge === 'number' && item.badge > 0
              ? `${item.label} (${item.badge})`
              : item.label
          }
          title={item.label}
          onPointerEnter={() => preloadSectionChunk(item.id)}
          onPointerDown={() => preloadSectionChunk(item.id)}
          onTouchStart={() => preloadSectionChunk(item.id)}
          onFocus={() => preloadSectionChunkOnFocus(item.id, displayInfo.isTv)}
          onClick={() => navigateToSection(item.id, isMobile)}
          className={`relative w-full ${
            iconOnly
              ? isDesign4 && displayInfo.isTv
                ? 'h-14 px-2 rounded-2xl flex items-center justify-center'
                : displayInfo.isTv
                  ? 'h-12 px-2 rounded-xl flex items-center justify-center'
                  : 'h-11 px-2 rounded-xl flex items-center justify-center'
              : displayInfo.isTv
                ? 'px-4 py-3 rounded-xl text-base font-medium flex items-center justify-between gap-2 whitespace-nowrap'
                : 'px-3.5 py-2.5 rounded-xl text-sm font-medium flex items-center justify-between gap-2 whitespace-nowrap'
          } transition-colors ${
            active
              ? isDesign4
                ? 'mc-d4-rail-btn-active font-semibold'
                : isDesign3
                  ? 'mc-d3-nav-btn-active text-slate-950 font-semibold'
                  : 'bg-amber-400 text-slate-950 font-semibold'
              : isDesign4
                ? 'text-[#B3B0CC] hover:text-white hover:bg-[#2A2350]/70'
                : isDesign3
                  ? 'mc-d3-nav-btn text-slate-200 hover:text-white'
                  : isMobile
                    ? 'text-slate-300 hover:bg-slate-800'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
          }`}
        >
          {iconOnly ? (
            <Icon className={`${isDesign4 && displayInfo.isTv ? 'w-6 h-6' : 'w-5 h-5'} shrink-0`} />
          ) : (
            <span className="flex items-center gap-3 min-w-0">
              <Icon className={`${displayInfo.isTv ? 'w-5 h-5' : 'w-4 h-4'} shrink-0`} />
              <span>{item.label}</span>
            </span>
          )}
          {typeof item.badge === 'number' && item.badge > 0 && (
            <span
              className={
                iconOnly
                  ? `absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] leading-none flex items-center justify-center font-bold tabular-nums pointer-events-none ${
                      isDesign4
                        ? 'bg-[var(--mc-d4-accent)] text-[var(--mc-d4-on-accent)]'
                        : active
                          ? 'bg-slate-950 text-amber-300'
                          : 'bg-amber-400 text-slate-950'
                    }`
                  : `px-1.5 py-0.5 rounded text-[11px] font-semibold tabular-nums ${
                      isDesign4
                        ? 'bg-[var(--mc-d4-accent)] text-[var(--mc-d4-on-accent)]'
                        : active
                          ? 'bg-slate-950/20 text-slate-950'
                          : 'bg-amber-400/20 text-amber-300'
                    }`
              }
            >
              {item.badge}
            </span>
          )}
        </button>
      );
    });
  };

  const meta = SECTION_META[section];

  return (
    <div
      className={
        playerFullscreenActive
          ? 'min-h-screen bg-black text-slate-100'
          : 'min-h-screen bg-[#0B0E14] text-slate-100 flex pl-[var(--app-safe-left,0px)] pr-[var(--app-safe-right,0px)] pb-[calc(var(--app-safe-bottom,0px)+var(--app-bottom-clearance,0px))]'
      }
    >
      {!suspendMainShellDuringFullscreen && (
      <div className={playerFullscreenActive ? 'hidden' : 'contents'}>
      {/* Desktop / Android TV Sidebar (ausgeblendet auf Design 5 Startseite, dort reines Kachelraster) */}
      {!(isDesign5 && section === 'library') && (
      <aside
        data-app-sidebar="desktop"
        className={`${
          displayInfo.isTv
            ? isDesign4
              ? 'w-[calc(120px+var(--app-tv-d4-overscan-x,0px))] flex flex-col fixed inset-y-0 left-0 pl-[var(--app-tv-d4-overscan-x,0px)] pt-[var(--app-tv-d4-overscan-y,0px)]'
              : `${
                  effectiveDesktopSidebarCollapsed
                    ? 'w-[calc(5.25rem+var(--app-tv-overscan-x,0px))]'
                    : 'w-[calc(15.5rem+var(--app-tv-overscan-x,0px))] lg:w-[calc(17rem+var(--app-tv-overscan-x,0px))]'
                } flex flex-col fixed inset-y-0 left-0 pl-[var(--app-tv-overscan-x,0px)] pt-[var(--app-tv-overscan-y,0px)]`
            : `hidden lg:flex ${
                effectiveDesktopSidebarCollapsed ? 'lg:w-[4.5rem]' : 'lg:w-64'
              } lg:flex-col lg:fixed lg:inset-y-0`
        } bg-[#0F141E] border-r border-slate-800/80 ${
          displayInfo.isTv
            ? isDesign4
              ? 'pb-[calc(var(--app-safe-bottom,0px)+var(--app-bottom-clearance,0px)+var(--app-tv-d4-overscan-y,0px))]'
              : 'pb-[calc(var(--app-safe-bottom,0px)+var(--app-bottom-clearance,0px)+var(--app-tv-overscan-y,0px))]'
            : 'pb-[calc(var(--app-safe-bottom,0px)+var(--app-bottom-clearance,0px))]'
        }`}
      >
        <div
          className={`${
            displayInfo.isTv && displayInfo.tvScaleTier === 'compact' ? 'min-h-14' : 'min-h-16'
          } ${
            effectiveDesktopSidebarCollapsed
              ? 'px-2 py-3 flex-col justify-center gap-2'
              : 'px-4 flex-row justify-between gap-2'
          } pt-[calc(0.35rem+var(--app-top-clearance,0px))] pb-2 flex items-center border-b border-slate-800/80`}
        >
          <button
            type="button"
            onClick={() => navigateToSection('library')}
            title="Zur EntenTheke (Startseite)"
            aria-label="Zur EntenTheke (Startseite)"
            className={`flex items-center ${
              effectiveDesktopSidebarCollapsed
                ? 'justify-center p-1.5'
                : 'gap-3 text-left py-1 -mx-1 px-1 min-w-0'
            } ${
              isDesign4 ? 'rounded-2xl hover:bg-[#2A2350]/70' : 'rounded-lg hover:bg-slate-800/50'
            } transition-colors`}
          >
            <img
              src={MARCENTE_ASSETS.duckMascot}
              alt="EntenCenter Gummi-Ente"
              referrerPolicy="no-referrer"
              decoding="async"
              className={`${
                isDesign4 && displayInfo.isTv
                  ? 'w-12 h-12 rounded-2xl p-0.5 bg-[var(--mc-d4-accent)]/20 border-2 border-[var(--mc-d4-accent)]'
                  : displayInfo.isTv
                    ? 'w-10 h-10 rounded-lg border border-slate-700'
                    : isDesign4
                      ? 'w-9 h-9 rounded-xl p-0.5 bg-[var(--mc-d4-accent)]/20 border border-[var(--mc-d4-accent)]'
                      : 'w-9 h-9 rounded-lg border border-slate-700'
              } object-cover shrink-0`}
            />
            {!effectiveDesktopSidebarCollapsed && (
              <div className="min-w-0">
                <span className="block font-display text-lg font-bold tracking-tight text-white whitespace-nowrap truncate">
                  EntenCenter
                </span>
                {isDesign3 && (
                  <span className="block text-[10px] font-medium text-amber-300/85 truncate leading-tight">
                    Deine persönliche Medienzentrale
                  </span>
                )}
              </div>
            )}
          </button>

          {!(isDesign4 && displayInfo.isTv) && (
            <button
              type="button"
              onClick={() => setSidebarExpanded((prev) => !prev)}
              aria-expanded={!effectiveDesktopSidebarCollapsed}
              aria-label={effectiveDesktopSidebarCollapsed ? 'Menüleiste ausklappen' : 'Menüleiste einklappen'}
              title={effectiveDesktopSidebarCollapsed ? 'Menüleiste ausklappen' : 'Menüleiste einklappen'}
              className={`${
                effectiveDesktopSidebarCollapsed
                  ? `w-full ${displayInfo.isTv ? 'h-10' : 'h-8'} rounded-lg bg-[#0B0E14]/80 border border-slate-800/80 flex items-center justify-center`
                  : 'p-1.5 rounded-lg shrink-0'
              } text-slate-400 hover:text-white hover:bg-slate-800/60 transition-colors`}
            >
              {effectiveDesktopSidebarCollapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
          )}
        </div>

        <nav
          className={`flex-1 min-h-0 ${effectiveDesktopSidebarCollapsed ? 'px-2.5' : 'px-3'} ${
            displayInfo.isTv
              ? displayInfo.tvScaleTier === 'compact'
                ? 'py-2.5 space-y-1.5'
                : 'py-5 space-y-2'
              : isDesign3
                ? 'py-4 space-y-1.5'
                : 'py-5 space-y-1'
          } overflow-y-auto`}
          aria-label="Hauptnavigation"
        >
          {renderNavItems(false)}
        </nav>

        {/* Design 3: Kompaktes "Frag die Ente"-Dock links unter dem Menü */}
        {isDesign3 &&
          !effectiveDesktopSidebarCollapsed &&
          !displayInfo.isTv &&
          preferences.duckAssistantEnabled !== false && (
            <div className="px-3 pb-3">
              <form
                onSubmit={handleSidebarAskDuckSubmit}
                className="mc-d3-gold-frame rounded-2xl bg-[#111521]/95 border p-3 space-y-2.5"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src={assistantAvatarUrl}
                    alt="Frag die Ente"
                    referrerPolicy="no-referrer"
                    decoding="async"
                    className="w-9 h-9 rounded-full object-cover border border-amber-400/60 shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="font-display text-xs font-bold text-amber-300 truncate">
                      Frag die Ente
                    </p>
                    <p className="text-[10px] text-slate-300 leading-tight truncate">
                      Deine KI-Assistentin für alle Fragen
                    </p>
                  </div>
                </div>

                <input
                  type="text"
                  value={sidebarAskDuckQuery}
                  onChange={(e) => setSidebarAskDuckQuery(e.target.value)}
                  placeholder="Stelle deine Frage …"
                  aria-label="Frag die Ente Schnellsuche"
                  className="w-full px-3 py-2 rounded-xl bg-[#07090E] border border-slate-700/80 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                />

                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={handleSidebarAskDuckVoice}
                    title="Per Mikrofon fragen"
                    aria-label="Per Mikrofon fragen"
                    className="w-9 h-8 rounded-lg bg-[#07090E] hover:bg-slate-800 border border-slate-700/80 text-slate-300 hover:text-amber-300 flex items-center justify-center transition-colors"
                  >
                    <Mic className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSection('library');
                      setPendingAskDuckRequest({
                        query: sidebarAskDuckQuery.trim(),
                        nonce: Date.now(),
                      });
                    }}
                    className="text-[11px] font-medium text-slate-300 hover:text-amber-300 transition-colors truncate"
                  >
                    Alle Optionen
                  </button>
                  <button
                    type="submit"
                    aria-label="Ente fragen absenden"
                    title="Frage an die Ente senden"
                    className="w-9 h-8 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 flex items-center justify-center transition-colors shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </div>
              </form>
            </div>
          )}

        {/* Benutzer & manuelle Abmeldung */}
        <div className={`${effectiveDesktopSidebarCollapsed ? 'p-2.5' : 'p-4'} border-t border-slate-800/80`}>
          <div
            className={
              effectiveDesktopSidebarCollapsed
                ? 'flex flex-col items-center gap-2'
                : 'flex items-center justify-between gap-2'
            }
          >
            <button
              type="button"
              onPointerEnter={() => preloadSectionChunk('profile')}
              onPointerDown={() => preloadSectionChunk('profile')}
              onTouchStart={() => preloadSectionChunk('profile')}
              onFocus={() => preloadSectionChunkOnFocus('profile', displayInfo.isTv)}
              onClick={() => navigateToSection('profile')}
              title={`${user.displayName} (@${user.username}) · Profil`}
              aria-label={`Profil von ${user.displayName} bearbeiten`}
              className={`${
                effectiveDesktopSidebarCollapsed
                  ? 'p-1.5 rounded-2xl flex items-center justify-center'
                  : 'min-w-0 flex items-center gap-2.5 text-left rounded-lg px-2 py-1 -mx-2'
              } ${
                isDesign4
                  ? section === 'profile'
                    ? 'mc-d4-rail-btn-active'
                    : 'hover:bg-[#2A2350]/70'
                  : 'hover:bg-slate-800/60'
              } transition-colors`}
            >
              {user.avatarUrl ? (
                <img
                  src={resolveNasUrl(user.avatarUrl)}
                  alt={user.displayName}
                  referrerPolicy="no-referrer"
                  loading="lazy"
                  decoding="async"
                  className={`${
                    isDesign4 && displayInfo.isTv ? 'w-11 h-11' : 'w-8 h-8'
                  } rounded-full object-cover border ${
                    isDesign4 ? 'border-[#322A52]' : 'border-slate-700'
                  } shrink-0`}
                />
              ) : (
                <span
                  className={`${
                    isDesign4 && displayInfo.isTv ? 'w-11 h-11 text-base' : 'w-8 h-8 text-xs'
                  } rounded-full flex items-center justify-center font-display font-bold shrink-0 ${
                    isDesign4 ? 'mc-d4-avatar-bg border border-[var(--mc-d4-accent)]/40' : 'text-slate-950'
                  }`}
                  style={isDesign4 ? undefined : { backgroundColor: user.avatarColor || '#F59E0B' }}
                >
                  {(user.displayName || user.username).slice(0, 1).toUpperCase()}
                </span>
              )}
              {!effectiveDesktopSidebarCollapsed && (
                <div className="min-w-0">
                  <p className="text-xs font-medium text-white truncate">{user.displayName}</p>
                  <p className="text-[11px] text-slate-400 truncate tabular-nums">
                    @{user.username}
                    {(user.fskLimit ?? 18) < 18 ? ` · FSK ${user.fskLimit}` : ''} · Profil
                  </p>
                </div>
              )}
            </button>
            <button
              type="button"
              onClick={handleManualLogout}
              title="Selbst abmelden"
              aria-label="Abmelden"
              className={`${
                isDesign4 && displayInfo.isTv ? 'p-3 rounded-xl' : 'p-2 rounded-lg'
              } bg-[#0B0E14] hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white transition-colors shrink-0`}
            >
              <LogOut className={`${isDesign4 && displayInfo.isTv ? 'w-5 h-5' : 'w-4 h-4'}`} />
            </button>
          </div>
        </div>
      </aside>
      )}

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside
            data-app-sidebar="mobile"
            className="relative w-72 max-w-full bg-[#0F141E] border-r border-slate-800 flex flex-col z-10 pb-[calc(var(--app-safe-bottom,0px)+var(--app-bottom-clearance,0px))]"
          >
            <div className="min-h-16 px-5 pt-[calc(0.5rem+var(--app-top-clearance,0px))] pb-2 flex items-center justify-between border-b border-slate-800">
              <button
                type="button"
                onClick={() => navigateToSection('library', true)}
                title="Zur EntenTheke (Startseite)"
                className="flex items-center gap-3 text-left rounded-lg py-1 -mx-1 px-1 hover:bg-slate-800/50 transition-colors"
              >
                <img
                  src={MARCENTE_ASSETS.duckMascot}
                  alt="EntenCenter Gummi-Ente"
                  referrerPolicy="no-referrer"
                  decoding="async"
                  className="w-8 h-8 rounded-lg object-cover"
                />
                <span className="font-display text-lg font-bold text-white">EntenCenter</span>
              </button>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 text-slate-400 hover:text-white"
                aria-label="Menü schließen"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 min-h-0 p-3 space-y-1 overflow-y-auto" aria-label="Mobile Navigation">
              {renderNavItems(true)}
            </nav>
            <div className="p-4 border-t border-slate-800 space-y-3">
              <button
                type="button"
                onPointerEnter={() => preloadSectionChunk('profile')}
                onPointerDown={() => preloadSectionChunk('profile')}
                onTouchStart={() => preloadSectionChunk('profile')}
                onClick={() => navigateToSection('profile', true)}
                className="w-full flex items-center gap-2.5 text-left rounded-lg p-1.5 hover:bg-slate-800/60 transition-colors"
              >
                {user.avatarUrl ? (
                  <img
                    src={resolveNasUrl(user.avatarUrl)}
                    alt={user.displayName}
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    decoding="async"
                    className="w-8 h-8 rounded-full object-cover border border-slate-700 shrink-0"
                  />
                ) : (
                  <span
                    className="w-8 h-8 rounded-full flex items-center justify-center text-slate-950 font-display text-xs font-bold shrink-0"
                    style={{ backgroundColor: user.avatarColor || '#F59E0B' }}
                  >
                    {(user.displayName || user.username).slice(0, 1).toUpperCase()}
                  </span>
                )}
                <div className="min-w-0">
                  <p className="text-xs font-medium text-white truncate">{user.displayName}</p>
                  <p className="text-[11px] text-slate-400 truncate">@{user.username} · Profil</p>
                </div>
              </button>
              <button
                type="button"
                onClick={handleManualLogout}
                className="w-full py-2 px-3 rounded-lg bg-[#0B0E14] border border-slate-800 text-xs font-medium text-slate-200 flex items-center justify-center gap-2"
              >
                <LogOut className="w-4 h-4" />
                <span>Abmelden ({user.username})</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Hauptbereich */}
      <div
        className={`flex-1 ${
          isDesign5 && section === 'library'
            ? ''
            : displayInfo.isTv
              ? isDesign4
                ? 'pl-[calc(120px+var(--app-tv-d4-overscan-x,0px))]'
                : effectiveDesktopSidebarCollapsed
                  ? 'pl-[calc(5.25rem+var(--app-tv-overscan-x,0px))]'
                  : 'pl-[calc(15.5rem+var(--app-tv-overscan-x,0px))] lg:pl-[calc(17rem+var(--app-tv-overscan-x,0px))]'
              : effectiveDesktopSidebarCollapsed
                ? 'lg:pl-[4.5rem]'
                : 'lg:pl-64'
        } flex flex-col min-w-0`}
      >
        {/* Top Bar (ausgeblendet auf Design 5 Startseite; auf TV nicht sticky) */}
        {!(isDesign5 && section === 'library') && (
        <header
          data-app-header="true"
          className={`${
            displayInfo.isTv
              ? isDesign4
                ? 'min-h-16 pl-7 pr-[calc(1.75rem+var(--app-tv-d4-overscan-x,0px))] pt-[calc(0.65rem+var(--app-tv-d4-overscan-y,0px))] pb-3 relative'
                : displayInfo.tvScaleTier === 'compact'
                  ? 'min-h-14 pl-5 pr-[calc(1.25rem+var(--app-tv-overscan-x,0px))] pt-[calc(0.45rem+var(--app-tv-overscan-y,0px))] pb-2 relative'
                  : 'min-h-16 pl-6 pr-[calc(1.5rem+var(--app-tv-overscan-x,0px))] pt-[calc(0.55rem+var(--app-tv-overscan-y,0px))] pb-2.5 relative'
              : 'min-h-16 px-4 sm:px-8 pt-[calc(0.5rem+var(--app-top-clearance,0px))] pb-2.5 sticky top-0'
          } border-b border-slate-800/80 bg-[#0B0E14]/95 backdrop-blur-sm z-30 flex items-center justify-between gap-3 sm:gap-6`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className={`${displayInfo.isTv ? 'hidden' : 'lg:hidden'} p-2 rounded-lg bg-[#121722] border border-slate-800 text-slate-200`}
              aria-label="Navigation öffnen"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1
                className={`font-display font-semibold text-white truncate ${
                  displayInfo.isTv ? 'text-xl sm:text-2xl tracking-tight' : 'text-base sm:text-lg'
                }`}
              >
                {meta.title}
              </h1>
              {!displayInfo.isTv && (
                <p className="text-xs text-slate-400 truncate hidden sm:block">
                  {meta.subtitle}
                </p>
              )}
            </div>
          </div>

          {!displayInfo.isTv &&
            section === 'library' &&
            preferences.showHeaderDpadIndicator === true && (
            <EntenDpadHeaderIndicator
              isTv={displayInfo.isTv}
              isAndroidTv={displayInfo.isAndroidTv}
              isGoogleTv={displayInfo.isGoogleTv}
              isTouch={displayInfo.isTouch}
              playerOpen={Boolean(activePlayerItem)}
            />
          )}

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Oben rechts: Echtzeit-NAS-Verbindungsstatus */}
            <div className="relative flex items-center gap-1.5">
              {/* Echtzeit-NAS-Verbindungsstatus */}
              <div className="relative">
                <button
                  type="button"
                  role="status"
                  aria-live="polite"
                  aria-expanded={nasStatusMenuOpen}
                  aria-label="NAS-Verbindungsstatus anzeigen"
                  onClick={() => {
                    setNasStatusMenuOpen((o) => !o);
                    void handleManualStatusCheck();
                  }}
                  title={`NAS-Status: ${
                    nasWakeBusy || bridgeHealthStatus === 'waking'
                      ? 'Wecke NAS aus dem Ruhemodus…'
                      : nasConnStatus === 'connected'
                        ? isFallbackMode
                          ? isSetupCompleted
                            ? 'FRITZ!NAS Direkt Online'
                            : `${bridgeTransportLabel || 'FRITZ!NAS / Storage-Bridge Online'}`
                          : `Verbunden (${nasTransport === 'websocket' ? 'WebSocket' : 'Polling'})`
                        : bridgeHealthStatus === 'sleeping'
                          ? 'NAS möglicherweise im Ruhemodus — tippen zum Aufwecken'
                          : isFallbackMode && isBridgeActive
                            ? isSetupCompleted
                              ? 'NAS Direkt bereit'
                              : 'Storage-Bridge bereit'
                            : nasConnStatus === 'offline'
                              ? 'Offline'
                              : 'Verbinde...'
                  }`}
                  className={`px-2.5 py-2 rounded-lg bg-[#121722] hover:bg-slate-800 border text-xs font-medium flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                    nasConnStatus === 'connected' || bridgeHealthStatus === 'online'
                      ? 'border-emerald-500/35 text-slate-200'
                      : nasWakeBusy || bridgeHealthStatus === 'waking' || bridgeHealthStatus === 'sleeping'
                        ? 'border-amber-400/45 text-amber-200'
                        : nasConnStatus === 'offline'
                          ? 'border-rose-500/45 text-rose-200'
                          : 'border-amber-400/40 text-amber-200'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      nasConnStatus === 'connected' || bridgeHealthStatus === 'online'
                        ? 'bg-emerald-400'
                        : nasWakeBusy || bridgeHealthStatus === 'waking' || bridgeHealthStatus === 'sleeping'
                          ? 'bg-amber-400 animate-pulse'
                          : nasConnStatus === 'offline'
                            ? 'bg-rose-400'
                            : 'bg-amber-400'
                    }`}
                  />
                  {isFallbackMode && (nasConnStatus === 'connected' || bridgeHealthStatus === 'online') ? (
                    <HardDrive className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  ) : nasWakeBusy || bridgeHealthStatus === 'waking' ? (
                    <Power className="w-3.5 h-3.5 text-amber-400 animate-pulse shrink-0" />
                  ) : nasConnStatus === 'offline' ? (
                    <WifiOff className={`w-3.5 h-3.5 ${bridgeHealthStatus === 'sleeping' ? 'text-amber-400' : 'text-rose-400'} shrink-0`} />
                  ) : nasTransport === 'polling' ? (
                    <Activity className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  ) : (
                    <Wifi className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  )}
                  <span className="hidden xl:inline">
                    {nasWakeBusy || bridgeHealthStatus === 'waking'
                      ? 'Wecke NAS…'
                      : isFallbackMode && (nasConnStatus === 'connected' || bridgeHealthStatus === 'online')
                        ? fallbackBuffer?.nasConnection?.protocol === 'fritz_upnp' ||
                          effectiveBridgeHost.includes('fritz') ||
                          effectiveBridgeHost.startsWith('192.168.178.')
                          ? 'FRITZ!NAS Online'
                          : isSetupCompleted
                            ? 'NAS Online'
                            : 'Storage-Bridge'
                        : nasConnStatus === 'connected'
                          ? nasTransport === 'websocket'
                            ? 'NAS Live'
                            : 'NAS Polling'
                          : bridgeHealthStatus === 'sleeping'
                            ? 'NAS Ruhemodus'
                            : isFallbackMode && isBridgeActive
                              ? isSetupCompleted
                                ? 'NAS Bereit'
                                : 'Bridge Bereit'
                              : nasConnStatus === 'offline'
                                ? 'NAS Offline'
                                : 'Verbinde...'}
                  </span>
                  {nasLatencyMs !== null && (nasConnStatus === 'connected' || bridgeHealthStatus === 'online') && (
                    <span className="hidden md:inline font-mono text-[11px] text-slate-400 tabular-nums">
                      {nasLatencyMs} ms
                    </span>
                  )}
                </button>
              </div>
            </div>

            {batterySaverStatus.isActive && (
              <button
                type="button"
                onClick={() => setSection('profile')}
                title={`Energiesparmodus aktiv${
                  batterySaverStatus.telemetry.levelPercent !== null
                    ? ` (${batterySaverStatus.telemetry.levelPercent}%)`
                    : ''
                } · UI-Polling reduziert${
                  batterySaverStatus.pauseBackgroundSync ? ' & Hintergrund-Sync pausiert' : ''
                }`}
                className="px-2.5 py-2 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 border border-amber-400/45 text-xs font-medium text-amber-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <BatteryLow className="w-4 h-4 text-amber-400 shrink-0" />
                <span className="hidden xl:inline">Sparmodus</span>
                {batterySaverStatus.telemetry.levelPercent !== null && (
                  <span className="font-mono text-[11px] tabular-nums">
                    {batterySaverStatus.telemetry.levelPercent}%
                  </span>
                )}
              </button>
            )}

            {playbackQueue.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (!activePlayerItem) {
                    handlePlayNextInQueue();
                  }
                }}
                title="Warteschlange im Enten Player abspielen"
                className="px-3.5 py-2 rounded-lg bg-[#121722] hover:bg-slate-800 border border-amber-400/50 text-xs font-medium text-amber-300 flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                <ListVideo className="w-4 h-4 text-amber-400" />
                <span className="hidden sm:inline">Warteschlange</span>
                <span className="font-mono tabular-nums font-semibold">
                  ({playbackQueue.length})
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setNotificationsOpen((o) => !o)}
              className={`relative px-3.5 ${
                displayInfo.isTv ? 'min-h-[44px] py-2 text-sm' : 'py-2 text-xs'
              } rounded-lg bg-[#121722] hover:bg-slate-800 border border-slate-800 font-medium text-slate-200 flex items-center gap-2 transition-colors whitespace-nowrap shrink-0`}
            >
              <Bell className="w-4 h-4 text-amber-400" />
              <span className="hidden sm:inline">Benachrichtigungen</span>
              {unreadCount > 0 && (
                <span className="font-mono tabular-nums text-amber-400 font-semibold">
                  ({unreadCount})
                </span>
              )}
            </button>

            <LiveClockBadge variant="header" showDate={isDesign3} />

            {isDesign3 && (
              <button
                type="button"
                onPointerEnter={() => preloadSectionChunk('profile')}
                onPointerDown={() => preloadSectionChunk('profile')}
                onTouchStart={() => preloadSectionChunk('profile')}
                onClick={() => navigateToSection('profile')}
                aria-label="Profil & Design-Einstellungen öffnen"
                title="Profil & Design-Einstellungen"
                className="p-2 rounded-lg bg-[#121722] hover:bg-slate-800 border border-slate-800 text-amber-400 hover:text-amber-300 transition-colors shrink-0"
              >
                <Settings className="w-4 h-4" />
              </button>
            )}
          </div>
        </header>
        )}

        <OfflineStatusBanner
          visible={isDeviceOffline}
          onRetry={() => token && void handleRetryLibraryLoad()}
          retrying={libraryRetrying || loadingData}
        />

        {/* Benachrichtigungs-Panel */}
        {notificationsOpen && (
          <div className="border-b border-slate-800 bg-[#101520] px-4 sm:px-8 py-4">
            <div className="max-w-5xl mx-auto space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-sm font-semibold text-white tabular-nums">
                  Benachrichtigungen ({notifications.length})
                </h2>
                <div className="flex flex-wrap items-center gap-3">
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleMarkNotificationsRead()}
                      className="text-xs text-amber-400 hover:text-amber-300 flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      <span>Alle als gelesen markieren</span>
                    </button>
                  )}
                  {notifications.length > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteAllNotifications()}
                      className="text-xs text-rose-400 hover:text-rose-300 flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Alle löschen</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setSection('notifications');
                      setNotificationsOpen(false);
                    }}
                    className="text-xs text-amber-300 hover:text-amber-200 font-medium whitespace-nowrap shrink-0"
                  >
                    Verwalten
                  </button>
                  <button
                    type="button"
                    onClick={() => setNotificationsOpen(false)}
                    className="text-xs text-slate-400 hover:text-white whitespace-nowrap shrink-0"
                  >
                    Schließen
                  </button>
                </div>
              </div>

              {notifications.length === 0 ? (
                <p className="text-xs text-slate-400">
                  Aktuell keine Benachrichtigungen vorhanden. Sobald neue Inhalte auf dem NAS hinzugefügt werden oder favorisierte Serien starten, informiert dich der Enten-Assistent hier.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {notifications.map((n) => {
                    const isErrorNotif =
                      n.triggerType === 'media_error_report' || Boolean(n.isErrorReport);
                    return (
                      <div
                        key={n.id}
                        className={`p-3.5 rounded-lg border flex items-start justify-between gap-3 ${
                          isErrorNotif
                            ? n.read
                              ? 'bg-[#0B0E14] border-rose-500/35 opacity-85'
                              : 'bg-rose-500/10 border-rose-500/50'
                            : n.read
                              ? 'bg-[#0B0E14] border-slate-800/70 opacity-80'
                              : 'bg-[#121722] border-amber-400/40'
                        }`}
                      >
                        <div className="space-y-1.5 min-w-0 flex-1">
                          <div className="flex items-center gap-2 min-w-0">
                            {isErrorNotif && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/45 text-[10px] font-semibold uppercase tracking-wide text-rose-300 shrink-0">
                                <AlertTriangle className="w-3 h-3 text-rose-400" />
                                Fehlermeldung
                              </span>
                            )}
                            <p className="text-xs font-semibold text-white truncate">
                              {n.seriesTitle}
                            </p>
                          </div>
                          <p className="text-xs text-slate-300 whitespace-pre-line">{n.info}</p>

                          {isErrorNotif && (
                            <ErrorStatusIndicator status={n.errorStatus ?? 'open'} compact />
                          )}

                          {n.triggerType === 'duck_nas_added' &&
                            Array.isArray(n.categoryItems) &&
                            n.categoryItems.length > 0 && (
                              <div className="pt-1.5 mt-1 border-t border-slate-800/80 space-y-2">
                                {n.categoryItems.map((group) => {
                                  const entries: NasAddedCategoryEntry[] =
                                    Array.isArray(group.items) && group.items.length > 0
                                      ? group.items
                                      : group.titles.map((title) => ({ title }));
                                  return (
                                    <div key={group.kind} className="space-y-0.5">
                                      <p className="text-[11px] font-semibold text-amber-300 tabular-nums">
                                        {group.category} ({entries.length})
                                      </p>
                                      <ul className="text-xs text-slate-200 space-y-0.5 pl-3 list-disc marker:text-slate-500">
                                        {entries.map((entry, idx) => (
                                          <li key={`${group.kind}-${entry.mediaId ?? idx}`}>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handleOpenMediaFromNotification({
                                                  mediaId: entry.mediaId,
                                                  title: entry.title,
                                                  kind: group.kind,
                                                })
                                              }
                                              className="text-left text-slate-100 hover:text-amber-300 hover:underline transition-colors cursor-pointer"
                                            >
                                              {entry.title}
                                            </button>
                                          </li>
                                        ))}
                                      </ul>
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                          <p className="text-[11px] text-slate-400">
                            {n.senderLabel ?? n.provider} · {n.releaseDate} ·{' '}
                            {isErrorNotif
                              ? 'Fehlermeldung'
                              : n.triggerType === 'admin_broadcast'
                                ? n.messageType === 'maintenance'
                                  ? 'Admin · Wartung'
                                  : n.messageType === 'new_content'
                                    ? 'Admin · Neue Inhalte'
                                    : 'Admin · Allgemein'
                                : n.triggerType === 'duck_nas_added'
                                  ? 'Neue NAS-Inhalte'
                                  : n.triggerType === 'film_favorite_start'
                                    ? 'Filmstart-Favorit'
                                    : n.triggerType === 'auto_favorite'
                                      ? 'Auto-Favorit'
                                      : 'Manueller Favorit'}
                          </p>
                        </div>

                      <div className="flex flex-col items-end gap-2 shrink-0">
                        {!n.read && (
                          <button
                            type="button"
                            onClick={() => void handleMarkNotificationsRead(n.id)}
                            className="text-xs text-amber-400 hover:text-amber-300 whitespace-nowrap"
                          >
                            Gelesen
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleDeleteNotification(n.id)}
                          aria-label={`Benachrichtigung „${n.seriesTitle}“ löschen`}
                          className="text-xs text-slate-400 hover:text-rose-300 flex items-center gap-1 whitespace-nowrap"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Löschen</span>
                        </button>
                      </div>
                    </div>
                  );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Aktiver Inhaltsbereich */}
        <main
          data-app-main="true"
          className={`flex-1 ${
            isDesign5 && section === 'library'
              ? displayInfo.isTv
                ? 'p-0 w-full max-w-none'
                : 'px-4 sm:px-6 pt-4 pb-[calc(3rem+var(--app-bottom-clearance,0px))] space-y-5 max-w-[1680px]'
              : displayInfo.isTv
                ? isDesign4
                  ? 'pl-7 pr-[calc(1.75rem+var(--app-tv-d4-overscan-x,0px))] pt-[calc(1rem+var(--app-tv-d4-overscan-y,0px))] pb-[calc(1.75rem+var(--app-bottom-clearance,0px)+var(--app-tv-d4-overscan-y,0px))] space-y-5 max-w-[1680px]'
                  : displayInfo.tvScaleTier === 'compact'
                    ? 'pl-5 pr-[calc(1.25rem+var(--app-tv-overscan-x,0px))] pt-3 pb-[calc(1.25rem+var(--app-bottom-clearance,0px)+var(--app-tv-overscan-y,0px))] space-y-4 max-w-[1600px]'
                    : 'pl-7 pr-[calc(1.75rem+var(--app-tv-overscan-x,0px))] pt-4 pb-[calc(1.75rem+var(--app-bottom-clearance,0px)+var(--app-tv-overscan-y,0px))] space-y-5 max-w-[1600px]'
                : isDesign4
                  ? 'px-4 sm:px-8 pt-6 lg:pt-8 pb-[calc(6rem+var(--app-safe-bottom,0px)+var(--app-bottom-clearance,0px))] lg:pb-[calc(3rem+var(--app-bottom-clearance,0px))] space-y-6 max-w-7xl'
                  : 'px-4 sm:px-8 pt-8 pb-[calc(3rem+var(--app-bottom-clearance,0px))] space-y-6 max-w-7xl'
          } w-full mx-auto`}
        >
          {handoverBannerNotice && (
            <div
              role="status"
              className="rounded-xl bg-sky-500/10 border border-sky-400/40 px-4 py-3 text-xs text-sky-100 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2 min-w-0">
                <MonitorSmartphone className="w-4 h-4 text-sky-400 shrink-0" />
                <span>{handoverBannerNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setHandoverBannerNotice(null)}
                className="text-sky-300 hover:text-white text-[11px] font-medium shrink-0"
              >
                Schließen
              </button>
            </div>
          )}

          {incomingHandover && (
            <section
              aria-label="Wiedergabe von anderem Gerät weiterführen"
              className="rounded-2xl bg-[#121722] border border-amber-400/55 px-4 py-3.5 shadow-xl flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="w-10 h-10 rounded-xl bg-amber-400/15 border border-amber-400/45 text-amber-300 flex items-center justify-center shrink-0">
                  {incomingHandover.fromDeviceKind === 'tv' ? (
                    <Tv className="w-5 h-5" />
                  ) : incomingHandover.fromDeviceKind === 'tablet' ? (
                    <Tablet className="w-5 h-5" />
                  ) : incomingHandover.fromDeviceKind === 'mobile' ? (
                    <Smartphone className="w-5 h-5" />
                  ) : (
                    <Monitor className="w-5 h-5" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-amber-300 truncate">
                    Auf diesem Gerät weiterschauen · von {incomingHandover.fromDeviceName}
                  </p>
                  <p className="font-display text-sm sm:text-base font-semibold text-white truncate">
                    {incomingHandover.mediaTitle}
                    {incomingHandover.episodeSeason !== undefined &&
                    incomingHandover.episodeNumber !== undefined
                      ? ` · S${String(incomingHandover.episodeSeason).padStart(2, '0')}E${String(
                          incomingHandover.episodeNumber
                        ).padStart(2, '0')}`
                      : ''}
                    <span className="ml-2 font-mono text-xs text-slate-300 tabular-nums">
                      ({Math.floor((incomingHandover.positionSec || 0) / 60)}:
                      {String(Math.floor((incomingHandover.positionSec || 0) % 60)).padStart(2, '0')})
                    </span>
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => applyPlaybackHandover(incomingHandover)}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition-colors"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Jetzt übernehmen</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    dismissedHandoverIdsRef.current.add(incomingHandover.handoverId);
                    setIncomingHandover(null);
                    if (token && !isLocalFallbackToken(token)) {
                      void clearPlaybackHandover(token);
                    }
                  }}
                  aria-label="Übergabe verwerfen"
                  className="min-h-[42px] px-3 py-2 rounded-xl bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white text-xs font-medium transition-colors"
                >
                  Verwerfen
                </button>
              </div>
            </section>
          )}

          {fallbackSyncNotice && (
            <div
              role="status"
              className="rounded-xl bg-emerald-500/10 border border-emerald-500/40 px-4 py-3 text-xs text-emerald-200 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{fallbackSyncNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setFallbackSyncNotice(null)}
                className="text-emerald-300 hover:text-white text-[11px] font-medium shrink-0"
              >
                Schließen
              </button>
            </div>
          )}

          {showSetupBanner && isNasStorageSynced && !fallbackCardExpanded && (
            <section
              aria-label="NAS-Einrichtung bereit zum Abschluss"
              className="rounded-2xl bg-[#121722] border border-emerald-500/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="font-display text-xs sm:text-sm font-semibold text-white">
                  NAS / FRITZ!NAS synchronisiert ({effectiveBridgeHost || 'Direkt-Bridge'}
                  {nasLatencyMs !== null ? ` · ${nasLatencyMs} ms` : ''})
                </span>
                {effectiveSyncedBackendPath && (
                  <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-[10px] font-mono text-emerald-300">
                    {effectiveSyncedBackendPath}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={setupFinishBusy}
                  onClick={() => void handleCompleteSetupAndExit(false)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 disabled:opacity-60 text-slate-950 text-[11px] font-semibold flex items-center gap-1.5 transition-colors"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    {setupFinishBusy
                      ? 'Prüfe & schließe ab…'
                      : isSetupCompleted
                        ? 'Einrichtungs-Panel schließen'
                        : 'Profileinrichtung abschließen & beenden'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={fallbackSyncBusy}
                  onClick={() => void handleSyncFallbackBufferToNas(false)}
                  className="px-2.5 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-emerald-500/40 text-[11px] font-medium text-emerald-200 flex items-center gap-1.5 transition-colors"
                >
                  <RefreshCw className={`w-3 h-3 ${fallbackSyncBusy ? 'animate-spin' : ''}`} />
                  <span>Abgleichen</span>
                </button>
                <button
                  type="button"
                  onClick={() => openAppProvisionDialog()}
                  className="px-2.5 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-[11px] font-medium text-sky-200 flex items-center gap-1.5 transition-colors"
                >
                  <FolderTree className="w-3 h-3 text-sky-400" />
                  <span>Dateistruktur</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFallbackCardExpanded(true)}
                  className="px-2.5 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-300 transition-colors"
                >
                  Optionen
                </button>
              </div>
            </section>
          )}

          {showSetupBanner && (!isNasStorageSynced || fallbackCardExpanded) && (
            <section
              aria-label="NAS-Einrichtung und Verbindungstest"
              className={`rounded-2xl bg-[#121722] border p-4 sm:p-5 space-y-3 ${
                nasConnStatus === 'connected' || bridgeHealthStatus === 'online'
                  ? 'border-emerald-500/40'
                  : 'border-amber-400/45'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    {nasConnStatus === 'connected' || bridgeHealthStatus === 'online' ? (
                      <HardDrive className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : (
                      <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
                    )}
                    <h2 className="font-display text-sm sm:text-base font-semibold text-white">
                      {nasConnStatus === 'connected' || bridgeHealthStatus === 'online'
                        ? `NAS / FRITZ!NAS aktiv & online (${effectiveBridgeHost || 'Direkt-Bridge'}${nasLatencyMs !== null ? ` · ${nasLatencyMs} ms` : ''})`
                        : fallbackBuffer?.nasConnection?.storageBridgeMode ||
                            fallbackBuffer?.nasConnection?.backendProvisioned ||
                            matchedProvisionedEntry
                          ? 'NAS-Verbindung bereit — Einrichtung prüfen & abschließen'
                          : 'Lokaler Einrichtungs- & Fallback-Modus (On-Device-Puffer)'}
                    </h2>
                    {effectiveSyncedBackendPath && (
                      <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-[10px] font-mono text-emerald-300">
                        Backend-Pfad: {effectiveSyncedBackendPath}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-300">
                    {nasConnStatus === 'connected' || bridgeHealthStatus === 'online'
                      ? `Direkte Verbindung über ${bridgeTransportLabel || 'FRITZ!NAS / SMB2'} aktiv — kein EntenCenter-:3000-Server erforderlich. Klicke auf „Profileinrichtung abschließen & beenden“, um den Einrichtungs- und Bridge-Modus zu schließen.`
                      : 'Wenn dein NAS im Ruhemodus ist oder noch Angaben fehlen, kannst du diese hier ergänzen und danach die Einrichtung sauber abschließen.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={setupFinishBusy}
                    onClick={() => void handleCompleteSetupAndExit(false)}
                    className="px-3.5 py-1.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 disabled:opacity-60 text-slate-950 text-[11px] font-semibold flex items-center gap-1.5 transition-colors"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>
                      {setupFinishBusy
                        ? 'Prüfe & schließe ab…'
                        : 'Profileinrichtung abschließen & beenden'}
                    </span>
                  </button>
                  {(isNasStorageSynced || isSetupCompleted) && (
                    <button
                      type="button"
                      onClick={() => {
                        setFallbackCardExpanded(false);
                        if (isSetupCompleted) setManualSetupReopen(false);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-emerald-500/40 text-[11px] text-emerald-200 shrink-0"
                    >
                      {isSetupCompleted ? 'Schließen' : 'Einklappen'}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={nasWakeBusy}
                    onClick={() => void handleWakeNasDevice(false)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-60 border border-emerald-500/45 text-emerald-200 text-[11px] font-semibold flex items-center gap-1.5 transition-colors"
                  >
                    <Power className={`w-3.5 h-3.5 ${nasWakeBusy ? 'animate-spin' : ''}`} />
                    <span>{nasWakeBusy ? 'Wecke NAS…' : 'NAS aufwecken'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openAppProvisionDialog()}
                    className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-[11px] font-semibold flex items-center gap-1.5 transition-colors"
                  >
                    <FolderTree className="w-3.5 h-3.5" />
                    <span>NAS-Dateistruktur &amp; Backend anlegen</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (isNasStorageSynced || isBridgeActive) {
                        handleManualLogout();
                        return;
                      }
                      void clearLocalOnboardingBuffer().then(() => {
                        setFallbackBuffer(null);
                        handleManualLogout();
                      });
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-300 shrink-0"
                  >
                    {isNasStorageSynced || isBridgeActive
                      ? 'Abmelden'
                      : 'Puffer verwerfen & zurück'}
                  </button>
                </div>
              </div>
              {nasWakeFeedback && (
                <div className="rounded-lg bg-[#0B0E14] border border-emerald-500/35 px-3 py-2 text-[11px] text-emerald-200">
                  {nasWakeFeedback}
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={fallbackServerInput}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setFallbackServerInput(nextVal);
                    setFallbackSyncError(null);
                    if (fallbackBuffer) {
                      const updated = {
                        ...fallbackBuffer,
                        serverUrl: nextVal.trim() ? normalizeNasBaseUrl(nextVal) || nextVal.trim() : '',
                      };
                      writeLocalOnboardingBuffer(updated);
                      setFallbackBuffer(updated);
                    }
                  }}
                  placeholder="NAS-Adresse eingeben (z. B. http://192.168.178.50:3000 oder https://mein-nas.myfritz.net)"
                  aria-label="NAS-Server-Adresse für Verbindungstest"
                  className="flex-1 px-3 py-2 rounded-lg bg-[#0B0E14] border border-slate-800 text-xs sm:text-sm font-mono text-white placeholder:text-slate-600 focus:outline-none focus:border-amber-400"
                />
                <button
                  type="button"
                  disabled={fallbackSyncBusy}
                  onClick={() => void handleSyncFallbackBufferToNas(false)}
                  className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 text-xs font-semibold flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${fallbackSyncBusy ? 'animate-spin' : ''}`} />
                  <span>
                    {fallbackSyncBusy
                      ? 'Teste & übertrage…'
                      : 'Verbindung testen & aufs NAS übertragen'}
                  </span>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
                <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer w-fit">
                  <input
                    type="checkbox"
                    checked={fallbackAutoCheck}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setFallbackAutoCheck(next);
                      if (fallbackBuffer) {
                        const updated = { ...fallbackBuffer, autoBackgroundCheck: next };
                        writeLocalOnboardingBuffer(updated);
                        setFallbackBuffer(updated);
                      }
                    }}
                    className="accent-amber-400 rounded"
                  />
                  <span>Automatischer Background-Check alle 10 Sek. aktiv</span>
                </label>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Bevorzugter Ausweichport statt 3000"
                    value={appPreferredAltPort}
                    onChange={(e) => {
                      const next = Number(e.target.value) || 3001;
                      setAppPreferredAltPort(next);
                      setPreferredAlternativePort(next);
                    }}
                    className="px-2 py-1 rounded bg-[#0B0E14] border border-slate-700 text-[11px] font-mono text-amber-300"
                  >
                    {DEFAULT_ALTERNATIVE_PORTS.map((portNum) => (
                      <option key={portNum} value={portNum}>
                        Alt. :{portNum}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={appPortScanBusy}
                    onClick={() => void handleRunAppPortScan(fallbackServerInput.trim())}
                    className="px-2.5 py-1 rounded-lg bg-[#0B0E14] hover:bg-slate-800 disabled:opacity-60 border border-amber-400/45 text-[11px] font-medium text-amber-200 flex items-center gap-1.5 transition-colors"
                  >
                    <Radar className={`w-3.5 h-3.5 ${appPortScanBusy ? 'animate-spin' : ''}`} />
                    <span>{appPortScanBusy ? 'Scanne Ports…' : 'Port-Scan (Alt. zu :3000)'}</span>
                  </button>
                </div>
              </div>

              {appPortScanResult && (
                <div className="rounded-lg bg-[#0B0E14] border border-slate-800 p-2.5 space-y-1.5 text-[11px]">
                  <p className="text-slate-300">{appPortScanResult.summary}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {appPortScanResult.recommendedBaseUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          handleAdoptAppScannedUrl(
                            appPortScanResult.recommendedBaseUrl!,
                            appPortScanResult.recommendedPort ?? undefined
                          )
                        }
                        className="px-2 py-0.5 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/50 text-emerald-200 font-mono text-[10px] font-semibold"
                      >
                        Empfohlen übernehmen: {appPortScanResult.recommendedBaseUrl}
                      </button>
                    )}
                    {appPortScanResult.ports
                      .filter((p) => p.isEntenCenter || p.tcpOpen)
                      .map((p) => {
                        const entryUrl = `${p.scheme === 'https' ? 'https' : 'http'}://${appPortScanResult.hostname}:${p.port}`;
                        return (
                          <button
                            key={`fb-scan-${p.scheme}-${p.port}`}
                            type="button"
                            onClick={() => handleAdoptAppScannedUrl(entryUrl, p.port)}
                            className={`px-2 py-0.5 rounded border font-mono text-[10px] ${
                              p.isEntenCenter
                                ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-200'
                                : 'bg-[#121722] border-slate-700 text-amber-200'
                            }`}
                          >
                            {p.scheme}:{p.port}{' '}
                            {p.isEntenCenter
                              ? '✓ EntenCenter'
                              : p.httpStatus
                                ? `HTTP ${p.httpStatus}`
                                : 'offen'}
                          </button>
                        );
                      })}
                  </div>
                </div>
              )}

              {/* Immer erreichbare FRITZ!Box / NAS-Zugangsdaten (Passwort für die FRITZ!Box) */}
              {(fallbackDiagnosis?.detectedFritzBox ||
                fallbackDiagnosis?.fritzBoxInfo?.detected ||
                fallbackBuffer?.nasConnection?.protocol === 'fritz_upnp' ||
                fallbackServerInput.toLowerCase().includes('fritz') ||
                fallbackServerInput.includes('192.168.178.') ||
                setupChecklistMissing.some((m) => m.key === 'nas_credentials')) && (
                <div className="rounded-xl bg-[#0B0E14]/90 border border-sky-500/40 p-3 space-y-2 text-slate-200">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="text-[11px] font-semibold text-sky-200 flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-sky-400" />
                      <span>
                        {fallbackDiagnosis?.fritzBoxInfo?.friendlyName ||
                          `FRITZ!Box / FRITZ!NAS Zugangsdaten (${
                            fallbackDiagnosis?.resolvedIp ||
                            fallbackDiagnosis?.host ||
                            fallbackBuffer?.nasConnection?.host ||
                            'fritz.box'
                          })`}
                      </span>
                    </span>
                    <span className="text-[10px] font-mono text-sky-300">
                      {fallbackDiagnosis?.fritzBoxInfo?.requiresAuth
                        ? 'Zugangsdaten erforderlich'
                        : 'Challenge-Response & SMB2 (:445) bereit'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={fallbackFritzUser}
                      onChange={(e) => setFallbackFritzUser(e.target.value)}
                      placeholder="FRITZ!Box-Benutzername (leer = automatisch)"
                      aria-label="FRITZ!Box-Benutzername"
                      className="px-2.5 py-1.5 rounded bg-[#121722] border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
                    />
                    <div className="relative flex items-center">
                      <input
                        type={fallbackShowFritzPass ? 'text' : 'password'}
                        value={fallbackFritzPass}
                        onChange={(e) => setFallbackFritzPass(e.target.value)}
                        placeholder="Passwort für die FRITZ!Box"
                        aria-label="Passwort für die FRITZ!Box"
                        className="w-full pl-2.5 pr-8 py-1.5 rounded bg-[#121722] border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
                      />
                      <button
                        type="button"
                        onClick={() => setFallbackShowFritzPass((v) => !v)}
                        aria-label="FRITZ!Box-Passwort anzeigen"
                        className="absolute right-2 text-slate-400 hover:text-slate-200"
                      >
                        {fallbackShowFritzPass ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={fallbackFritzBusy}
                      onClick={async () => {
                        const rawTarget =
                          fallbackDiagnosis?.resolvedIp ||
                          fallbackDiagnosis?.host ||
                          fallbackBuffer?.nasConnection?.host ||
                          fallbackServerInput.trim() ||
                          'fritz.box';
                        const hostTarget = rawTarget
                          .replace(/^https?:\/\//i, '')
                          .split('/')[0]
                          .split(':')[0];
                        if (!hostTarget) return;
                        setFallbackFritzBusy(true);
                        setFallbackFritzResult(null);
                        try {
                          const directRes = await fritzBoxDirectLoginWithSession({
                            host: hostTarget,
                            port: fallbackDiagnosis?.fritzBoxInfo?.httpAvailable === false ? 443 : 80,
                            useTls: fallbackDiagnosis?.fritzBoxInfo?.httpAvailable === false,
                            username: fallbackFritzUser.trim(),
                            password: fallbackFritzPass,
                            allowLocalSelfSignedTls: true,
                            forceRefresh: true,
                            verifyBrowseTree: false,
                          });
                          const fallbackChallenge = !directRes.ok
                            ? await fritzBoxChallengeLoginNative({
                                host: hostTarget,
                                port: fallbackDiagnosis?.fritzBoxInfo?.httpAvailable === false ? 443 : 80,
                                useTls: fallbackDiagnosis?.fritzBoxInfo?.httpAvailable === false,
                                username: fallbackFritzUser.trim(),
                                password: fallbackFritzPass,
                                allowLocalSelfSignedTls: true,
                                forceRefresh: true,
                              })
                            : null;
                          const loginOk = Boolean(directRes.ok || fallbackChallenge?.ok);
                          const effectiveScheme =
                            directRes.effectiveScheme || fallbackChallenge?.effectiveScheme || 'http';
                          const effectivePort =
                            directRes.effectivePort || fallbackChallenge?.effectivePort || 80;
                          const sidPreview =
                            directRes.sidPreview || fallbackChallenge?.sidPreview || 'aktiv';
                          const httpFallback = Boolean(
                            directRes.httpsFallbackToHttp || fallbackChallenge?.httpsFallbackToHttp
                          );

                          if (loginOk) {
                            const current = fallbackBuffer ?? readLocalOnboardingBuffer();
                            if (current) {
                              const existingProto = current.nasConnection?.protocol ?? 'fritz_upnp';
                              const effectiveUseTls =
                                existingProto === 'smb' ? false : effectiveScheme === 'https';
                              const safePort = String(
                                sanitizeNasPortForProtocol(
                                  existingProto,
                                  existingProto === 'smb' ? '445' : effectivePort,
                                  effectiveUseTls
                                )
                              );
                              const updated: LocalOnboardingBuffer = {
                                ...current,
                                nasConnection: {
                                  ...(current.nasConnection ?? {
                                    protocol: 'fritz_upnp',
                                    host: hostTarget,
                                    port: safePort,
                                    shareOrPath: '/FRITZ',
                                    username: fallbackFritzUser.trim(),
                                    secret: fallbackFritzPass,
                                    useTls: effectiveUseTls,
                                  }),
                                  host: hostTarget,
                                  port: safePort,
                                  username: fallbackFritzUser.trim(),
                                  secret: fallbackFritzPass,
                                  fritzPassword: fallbackFritzPass,
                                  useTls: effectiveUseTls,
                                  storageBridgeMode: true,
                                },
                                updatedAt: new Date().toISOString(),
                              };
                              writeLocalOnboardingBuffer(updated);
                              setFallbackBuffer(updated);
                            }
                            setFallbackSyncError(null);
                            setFallbackFritzResult(
                              `FRITZ!Box Login OK (SID ${sidPreview}${
                                httpFallback ? ' · HTTP-Fallback :80' : ''
                              }) & Zugangsdaten im Puffer gespeichert.`
                            );
                          } else {
                            setFallbackFritzResult(
                              directRes.error ||
                                fallbackChallenge?.error ||
                                'FRITZ!Box Login fehlgeschlagen (Benutzername / Kennwort prüfen).'
                            );
                          }
                        } finally {
                          setFallbackFritzBusy(false);
                        }
                      }}
                      className="px-3 py-1.5 rounded bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-slate-950 text-[11px] font-semibold transition-colors"
                    >
                      {fallbackFritzBusy
                        ? 'Prüfe FRITZ!Box-Login…'
                        : 'FRITZ!Box-Zugangsdaten testen & puffern'}
                    </button>
                    {fallbackFritzResult && (
                      <span className="text-[11px] text-sky-200">{fallbackFritzResult}</span>
                    )}
                  </div>
                </div>
              )}

              {setupChecklistMissing.length > 0 && (
                <div className="rounded-xl bg-amber-500/10 border border-amber-400/50 p-3.5 space-y-2.5 text-xs text-amber-100">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-amber-200">
                        Noch fehlende Angaben für den Abschluss der Einrichtung
                      </p>
                      <p className="text-[11px] text-slate-300 mt-0.5">
                        Bitte ergänze die fehlenden Punkte unten und klicke erneut auf „Prüfen &amp; Einrichtung abschließen“.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSetupChecklistMissing([])}
                      className="text-[11px] text-slate-400 hover:text-white shrink-0"
                    >
                      Ausblenden
                    </button>
                  </div>

                  <ul className="space-y-1.5 text-[11px]">
                    {setupChecklistMissing.map((item) => (
                      <li
                        key={item.key}
                        className="rounded-lg bg-[#0B0E14] border border-amber-400/30 px-2.5 py-2"
                      >
                        <span className="font-semibold text-amber-300">{item.label}: </span>
                        <span className="text-slate-300">{item.detail}</span>
                      </li>
                    ))}
                  </ul>

                  {setupChecklistMissing.some((m) => m.key === 'profile') && (
                    <div className="space-y-1">
                      <label className="block text-[11px] text-slate-300">
                        Profil-Anzeigename
                      </label>
                      <input
                        type="text"
                        value={setupPromptDisplayName}
                        onChange={(e) => setSetupPromptDisplayName(e.target.value)}
                        placeholder="z. B. Marc"
                        className="w-full px-2.5 py-1.5 rounded bg-[#0B0E14] border border-slate-700 text-xs text-white"
                      />
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {setupChecklistMissing.some((m) => m.key === 'backend_path') && (
                      <button
                        type="button"
                        onClick={() => openAppProvisionDialog()}
                        className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-[11px] font-semibold flex items-center gap-1.5"
                      >
                        <FolderTree className="w-3.5 h-3.5" />
                        <span>Backend-Ordner auf NAS anlegen</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={setupFinishBusy}
                      onClick={() => void handleCompleteSetupAndExit(false)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 disabled:opacity-60 text-slate-950 text-[11px] font-semibold"
                    >
                      {setupFinishBusy ? 'Prüfe…' : 'Prüfen & Einrichtung abschließen'}
                    </button>
                    <button
                      type="button"
                      disabled={setupFinishBusy}
                      onClick={() => void handleCompleteSetupAndExit(true)}
                      className="px-3 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-300"
                    >
                      Trotzdem manuell abschließen &amp; beenden
                    </button>
                  </div>
                </div>
              )}

              {fallbackSyncError && (
                <div className="text-xs text-rose-200 bg-rose-950/50 border border-rose-800/70 rounded-lg px-3 py-2 space-y-2">
                  <p>{fallbackSyncError}</p>
                  {(fallbackDiagnosis?.detectedPureNas || fallbackDiagnosis?.detectedFritzBox) && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => openAppProvisionDialog()}
                        className="px-2.5 py-1 rounded bg-sky-500 hover:bg-sky-400 text-slate-950 text-[11px] font-semibold flex items-center gap-1 transition-colors"
                      >
                        <FolderTree className="w-3.5 h-3.5" />
                        <span>NAS-Dateistruktur öffnen &amp; Backend anlegen</span>
                      </button>
                      {fallbackDiagnosis.openNasServices?.map((svc) => (
                        <button
                          key={`adopt-fb-${svc.protocol}-${svc.port}`}
                          type="button"
                          onClick={() => handleAdoptFallbackPureNas(fallbackDiagnosis, svc)}
                          className="px-2.5 py-1 rounded bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-semibold transition-colors"
                        >
                          {svc.label} (:{svc.port}) im Puffer speichern
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          <div
            className={section === 'library' ? undefined : 'hidden'}
            aria-hidden={section !== 'library'}
            data-dp-inactive-view={section !== 'library' ? 'true' : undefined}
          >
            <MediaLibraryView
              items={libraryItems}
              loading={loadingData}
              recommendations={recommendations}
              recommendationsLoading={recommendationsLoading}
              calendarReleases={calendarReleases}
              filmStarts={filmStarts}
              calendarNotificationMode={preferences.calendarNotificationMode ?? 'favorites_all'}
              calendarSeriesStartsScope={resolvedCalendarScopes.seriesStartsScope}
              calendarNewEpisodesScope={resolvedCalendarScopes.newEpisodesScope}
              onUpdateCalendarNotificationScopes={handleUpdateCalendarNotificationScopes}
              filmNotificationMode={preferences.filmNotificationMode ?? 'favorites'}
              homeSectionOrder={resolvedHomeSectionOrder}
              hiddenHomeSections={resolvedHiddenHomeSections}
              showHomeCategoryTabs={preferences.showHomeCategoryTabs === true}
              showHomeFilterSearch={preferences.showHomeFilterSearch === true}
              audioPlayerMode={preferences.audioPlayerMode ?? 'internal'}
              duckAssistantEnabled={preferences.duckAssistantEnabled ?? true}
              assistantAvatarUrl={assistantAvatarUrl}
              userFskLimit={user.fskLimit ?? 18}
              homeResetSignal={homeResetSignal}
              savedCollections={savedCollections}
              onRefreshRecommendations={handleRefreshRecommendations}
              onAskDuck={handleAskDuck}
              onSaveCollection={handleSaveCollection}
              onDeleteCollection={handleDeleteCollection}
              onBatchAddWatchlist={handleBatchAddWatchlist}
              onStartPlaylist={handleStartPlaylist}
              onOpenCalendar={handleOpenCalendarSection}
              onOpenFilmStarts={handleOpenFilmStartsSection}
              onOpenAssistant={handleOpenAssistantSection}
              onOpenProfile={handleOpenProfileSection}
              onToggleWatchlist={handleToggleWatchlist}
              onAddToQueue={handleAddToQueue}
              onPlayItem={handlePlayItem}
              onMarkWatchedState={handleMarkWatchedState}
              isAdmin={user.role === 'admin'}
              onSelectExistingCover={handleSelectExistingCover}
              onRateMedia={handleRateMedia}
              onReportMediaError={handleReportMediaError}
              onUpdateMediaMetadata={
                user.role === 'admin' ? handleUpdateMediaMetadata : undefined
              }
              onEnrichMetadata={
                user.role === 'admin' ? handleEnrichLibraryMetadata : undefined
              }
              enrichingMetadata={enrichingMetadata}
              onBatchEnrichSelectedMetadata={
                user.role === 'admin' ? handleBatchRefreshSelectedMetadata : undefined
              }
              batchEnrichingMetadata={batchEnrichingMetadata}
              onRunNasScan={user.role === 'admin' ? handleRunNasScan : undefined}
              scanningNas={scanningNas}
              offlineDownloads={offlineDownloadsMap}
              offlineProgressMap={offlineProgressMap}
              onDownloadOffline={handleDownloadOffline}
              onDownloadSeasonOffline={handleDownloadSeasonOffline}
              onPlayOffline={handlePlayOffline}
              onDeleteOffline={handleDeleteOffline}
              batterySaverReducePolling={batterySaverStatus.reduceUiPolling}
              pendingDetailRequest={pendingLibraryDetail}
              onConsumePendingDetailRequest={handleConsumePendingDetailRequest}
              isDesign3={isDesign3}
              isDesign4={isDesign4}
              isDesign5={isDesign5}
              design3CategoryColors={preferences.design3CategoryColors}
              design5Config={preferences.design5Config}
              design5CustomPalette={
                customActiveForDevice === 'design5'
                  ? (preferences.customTheme?.design5 ?? DEFAULT_DESIGN5_CUSTOM_PALETTE)
                  : null
              }
              design5BlockedTiles={design5BlockedTiles}
              design5AdminDefaultLayout={design5AdminDefaultLayout}
              onUpdateDesign5Config={handleUpdateDesign5Config}
              userDisplayName={user.displayName || user.username}
              offlineDownloadsCount={offlineDownloadsList.length}
              onOpenDownloads={handleOpenDownloadsSection}
              onOpenStatistics={handleOpenStatisticsSection}
              onToggleNotifications={handleToggleDesign5Notifications}
              unreadNotificationsCount={unreadCount}
              pendingAskDuckRequest={pendingAskDuckRequest}
              onConsumePendingAskDuckRequest={handleConsumePendingAskDuckRequest}
              musicPlaylists={musicPlaylists}
              onCreateMusicPlaylist={handleCreateMusicPlaylist}
              onDeleteMusicPlaylist={handleDeleteMusicPlaylist}
              onAddTrackToMusicPlaylist={handleAddTrackToMusicPlaylist}
              onRemoveTrackFromMusicPlaylist={handleRemoveTrackFromMusicPlaylist}
              onPlayMusicPlaylist={handlePlayMusicPlaylist}
              onPrependPlayNext={handlePrependPlayNext}
              favoritePhotoIds={resolvedFavoritePhotoIds}
              onToggleFavoritePhoto={handleToggleFavoritePhoto}
              photoSlideshowOptions={preferences.photoSlideshow}
              onCouplePhotoAlbumPlaylist={handleCouplePhotoAlbumPlaylist}
              authToken={token}
              onStartPhotoSlideshow={handleStartPhotoSlideshow}
              onOpenTvQrInput={handleOpenTvQrInput}
              loadError={libraryError}
              onRetryLoad={handleRetryLibraryLoad}
              retryingLoad={libraryRetrying}
              autoRetryStatus={libraryAutoRetryStatus}
              onReauth={handleReauthFromError}
              reduceMotion={preferences.reduceAnimations === true}
            />
          </div>

          <Suspense fallback={<ViewLoadingFallback />}>
            {section === 'downloads' && (
              <DownloadsView
                downloads={offlineDownloadsList}
                catalogItems={libraryItems}
                progressMap={offlineProgressMap}
                storageConsent={deviceStorageConsent}
                storageStatusMessage={storageStatusMessage}
                onApproveDeviceStorage={() => void handleApproveDeviceStorage()}
                onPickDeviceFolder={() => void handlePickDeviceFolder()}
                onRescanStorage={() => void handleRescanDeviceStorage()}
                onRevokeStorageConsent={() => void handleRevokeDeviceStorage()}
                onPlayEntry={(entry) => void handlePlayOfflineEntry(entry)}
                onToggleWatched={(entry, watched) =>
                  void handleToggleOfflineWatched(entry, watched)
                }
                onDeleteEntry={(key) => void handleDeleteOffline(key)}
                onDeleteSeries={(mediaId) => void handleDeleteSeriesOffline(mediaId)}
                onClearAll={() => void handleClearAllOffline()}
                onGoToLibrary={() => setSection('library')}
                loading={downloadsLoading}
                rescanning={downloadsLoading}
                error={downloadsError}
                onRetryError={() => void handleRescanDeviceStorage()}
                retryingError={downloadsLoading}
                onReauth={handleReauthFromError}
                reduceMotion={preferences.reduceAnimations === true}
              />
            )}

            {section === 'calendar' && (
              <SeriesCalendarView
                releases={calendarReleases}
                sources={calendarSources}
                lastFetchedAt={calendarLastFetchedAt}
                fetchMethod={calendarFetchMethod}
                fetchWarning={calendarWarning}
                refreshing={calendarRefreshing}
                loading={calendarLoading}
                userFskLimit={user.fskLimit ?? 18}
                seriesStartsScope={
                  resolveCalendarNotificationSettings(preferences).seriesStartsScope
                }
                newEpisodesScope={
                  resolveCalendarNotificationSettings(preferences).newEpisodesScope
                }
                onUpdateNotificationScopes={handleUpdateCalendarNotificationScopes}
                onUpdateDisplaySettings={(nextDisplay) => {
                  void handleUpdateEntenPlayerPreferences({ calendarDisplaySettings: nextDisplay });
                }}
                onRefreshFromInternet={handleRefreshSeriesCalendar}
                onToggleFavorite={handleToggleFavorite}
                onSimulateReleaseNow={handleSimulateReleaseNow}
                onSearchSeriesOnline={handleSearchSeriesOnline}
                onAddManualSeries={handleAddManualSeries}
                onDeleteManualSeries={handleDeleteManualSeries}
                onPlayNasMediaId={(mediaId) => {
                  const match = libraryItems.find((item) => item.id === mediaId);
                  if (match) handlePlayItem(match);
                }}
                loadError={calendarError}
                onRetryLoad={() => void handleRefreshSeriesCalendar()}
                retryingLoad={calendarRefreshing}
                autoRetryStatus={calendarAutoRetryStatus}
                onReauth={handleReauthFromError}
                reduceMotion={preferences.reduceAnimations === true}
              />
            )}

            {section === 'filmstarts' && (
              <FilmStartsView
                releases={filmStarts}
                sources={filmStartSources}
                lastFetchedAt={filmStartsLastFetchedAt}
                fetchMethod={filmStartsFetchMethod}
                fetchWarning={filmStartsWarning}
                loading={filmStartsLoading}
                refreshing={filmStartsRefreshing}
                userFskLimit={user.fskLimit ?? 18}
                notificationMode={preferences.filmNotificationMode ?? 'favorites'}
                onUpdateNotificationMode={handleUpdateFilmNotificationMode}
                onRefreshFromInternet={handleRefreshFilmStarts}
                onToggleFavorite={handleToggleFilmFavorite}
                onSimulateReleaseNow={handleSimulateFilmReleaseNow}
                onPlayNasMediaId={(mediaId) => {
                  const match = libraryItems.find((item) => item.id === mediaId);
                  if (match) handlePlayItem(match);
                }}
                loadError={filmStartsError}
                onRetryLoad={handleRetryFilmStartsLoad}
                retryingLoad={filmStartsLoading || filmStartsRefreshing}
                autoRetryStatus={filmStartsAutoRetryStatus}
                onReauth={handleReauthFromError}
                reduceMotion={preferences.reduceAnimations === true}
              />
            )}

            {section === 'statistics' && (
              <StatisticsView
                stats={statistics}
                loading={loadingData}
                libraryItems={libraryItems}
                recommendations={recommendations}
                recommendationsLoading={recommendationsLoading}
                onRefreshRecommendations={handleRefreshRecommendations}
                onRateMedia={handleRateMedia}
                onPlayMediaId={(mediaId, episode) => {
                  const match = libraryItems.find((item) => item.id === mediaId);
                  if (!match) return;
                  const targetEp =
                    episode && match.episodes?.length
                      ? match.episodes.find(
                          (ep) => ep.season === episode.season && ep.episode === episode.episode
                        )
                      : undefined;
                  handlePlayItem(match, targetEp);
                }}
                onOpenInLibrary={(mediaId, season) => {
                  setPendingLibraryDetail({ mediaId, season, nonce: Date.now() });
                  setSection('library');
                }}
                error={statisticsError ?? libraryError}
                onRetry={handleRetryLibraryLoad}
                retrying={libraryRetrying || loadingData}
                autoRetryStatus={libraryAutoRetryStatus}
                onReauth={handleReauthFromError}
                reduceMotion={preferences.reduceAnimations === true}
              />
            )}

            {section === 'notifications' && (
              <NotificationsView
                notifications={notifications}
                isAdmin={user.role === 'admin'}
                onMarkRead={handleMarkNotificationsRead}
                onDeleteSingle={handleDeleteNotification}
                onDeleteBatch={handleDeleteNotificationsBatch}
                onDeleteAll={handleDeleteAllNotifications}
                onOpenMediaInfo={handleOpenMediaFromNotification}
                onUpdateErrorStatus={handleUpdateErrorReportStatusFromNotification}
              />
            )}

            {section === 'chat' && (
              <GeminiAssistantView
                key="chat"
                initialTab="chat"
                assistantAvatarUrl={assistantAvatarUrl}
              />
            )}

            {section === 'vision' && (
              <GeminiAssistantView
                key="vision"
                initialTab="vision"
                assistantAvatarUrl={assistantAvatarUrl}
              />
            )}

            {profileMounted && (
              <div
                className={section === 'profile' ? undefined : 'hidden'}
                aria-hidden={section !== 'profile'}
                data-dp-inactive-view={section !== 'profile' ? 'true' : undefined}
              >
                <ProfileView
                  user={user}
                  token={token}
                  preferences={preferences}
                  storage={nasStorage}
                  storageLoading={storageLoading}
                  onRefreshStorage={handleRefreshStorage}
                  syncMode={syncMode}
                  lastScanTs={lastScanTs}
                  scanningNas={scanningNas}
                  onUpdateSyncMode={handleUpdateSyncMode}
                  onRunNasScan={handleRunNasScan}
                  onProfileUpdated={handleProfileViewUpdated}
                  onPersistPreferences={handlePersistProfilePreferences}
                  onPreferencesUpdated={handleProfilePreferencesUpdated}
                  onRefreshRecommendations={refreshRecommendationsSilently}
                  libraryItems={section === 'profile' ? libraryItems : EMPTY_MUSIC_TRACKS}
                  smartHomeState={smartHomeState}
                  onSmartHomeStateChange={handleProfileSmartHomeChange}
                  batterySaverStatus={batterySaverStatus}
                  onCollectBackupRestoreData={handleCollectBackupRestoreData}
                  onRestoreBackupPayload={handleRestoreBackupPayload}
                  googleTvBlockedRubrics={googleTvState?.blockedRubrics ?? EMPTY_HOME_ROW_ARRAY}
                  googleTvDeviceState={googleTvState}
                  googleTvNativeStatus={googleTvNativeStatus}
                  onRequestGoogleTvChannelConfirmation={handleRequestGoogleTvChannelConfirmation}
                  onGoogleTvChannelsUpdated={handleProfileGoogleTvChannelsUpdated}
                />
              </div>
            )}

            {section === 'admin' && user.role === 'admin' && (
              <AdminView
                user={user}
                token={token}
                assistantAvatarUrl={assistantAvatarUrl}
                activeTab={adminActiveTab}
                onActiveTabChange={setAdminActiveTab}
                onAssistantAvatarUpdated={handleAdminAssistantAvatarUpdated}
                onNotificationsBroadcasted={handleAdminNotificationsBroadcasted}
                onProfileUpdated={handleAdminProfileUpdated}
                onNasItemsAdded={handleAdminNasItemsAdded}
                onPlayMediaId={handleAdminPlayMediaId}
                onDesign5Updated={(appliedDefaultLayout) => {
                  void refreshDesign5State();
                  if (appliedDefaultLayout) {
                    setPreferences((prev) =>
                      normalizeUserPreferences({
                        ...prev,
                        design5Config: appliedDefaultLayout,
                      })
                    );
                  }
                }}
              />
            )}

            {section === 'about-update' && <SystemUpdateView token={token} />}
          </Suspense>
        </main>
      </div>
      {isDesign4 && !displayInfo.isTv && (
        <nav
          aria-label="Untere Schnellnavigation"
          className="lg:hidden mc-d4-bottom-nav fixed bottom-0 inset-x-0 z-40 px-2 pt-1.5 pb-[calc(0.5rem+var(--app-safe-bottom,0px))] flex items-center justify-around gap-1 backdrop-blur-md"
        >
          {(
            [
              { id: 'library' as const, label: 'Start', icon: Film },
              { id: 'calendar' as const, label: 'Kalender', icon: CalendarDays },
              { id: 'chat' as const, label: 'Assistent', icon: MessageSquare },
              { id: 'profile' as const, label: 'Profil', icon: UserCog },
            ] as const
          ).map((tab) => {
            const TabIcon = tab.icon;
            const isTabActive = section === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={isTabActive ? 'page' : undefined}
                onPointerEnter={() => preloadSectionChunk(tab.id)}
                onPointerDown={() => preloadSectionChunk(tab.id)}
                onTouchStart={() => preloadSectionChunk(tab.id)}
                onClick={() => navigateToSection(tab.id)}
                className={`flex-1 max-w-[5.5rem] py-1.5 px-2 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                  isTabActive
                    ? 'mc-d4-rail-btn-active font-semibold'
                    : 'text-[#B3B0CC] hover:text-white'
                }`}
              >
                <TabIcon className="w-5 h-5 shrink-0" />
                <span className="truncate max-w-full">{tab.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Alle Menüpunkte öffnen"
            className={`flex-1 max-w-[5.5rem] py-1.5 px-2 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
              mobileMenuOpen
                ? 'mc-d4-rail-btn-active font-semibold'
                : 'text-[#B3B0CC] hover:text-white'
            }`}
          >
            <Menu className="w-5 h-5 shrink-0" />
            <span>Menü</span>
          </button>
        </nav>
      )}
      </div>
      )}

      {/* Integrierter Enten Player mit Warteschlange, Mini-Player, PiP, Sleep Timer & Smart Home Sync */}
      {activePlayerItem && (
        <AppErrorBoundary
          compact
          fallbackTitle="Player-Wiedergabe unterbrochen"
          fallbackDescription="Der interne Player ist auf einen unerwarteten Fehler gestoßen. Du kannst den Player sicher schließen und die Mediathek weiter nutzen."
          resetLabel="Player schließen"
          onReset={() => {
            setActivePlayerWithBlobCleanup(null);
            void syncActiveMediaToSmartHome(null, null, 'IDLE');
          }}
        >
          <Suspense fallback={null}>
            <MediaPlayerModal
              item={activePlayerItem}
              playbackInstanceKey={playerLaunchNonce}
              queue={playbackQueue}
              libraryItems={libraryItems}
              smartHomeState={smartHomeState}
              preferences={preferences}
              onUpdatePreferences={handleUpdateEntenPlayerPreferences}
              controlsTimeoutSec={preferences.playerControlsTimeoutSec ?? 3}
              seekBackwardSec={preferences.playerSeekBackwardSec ?? 30}
              seekForwardSec={preferences.playerSeekForwardSec ?? 30}
              batterySaverReducePolling={batterySaverStatus.reduceUiPolling}
              minimized={isPlayerMinimized}
              onToggleMinimize={() => setIsPlayerMinimized((prev) => !prev)}
              onMiniPlayerStateChange={setMiniPlayerState}
              miniPlayerControlRef={miniPlayerControlRef}
              shuffleEnabled={shuffleEnabled}
              onToggleShuffle={handleToggleShuffle}
              repeatMode={repeatMode}
              onCycleRepeatMode={handleCycleRepeatMode}
              authToken={token}
              onTurnOffSmartHomeLights={handleTurnOffSmartHomeLights}
              onClose={() => {
                setPlayerResumeSpec(null);
                setActivePlayerWithBlobCleanup(null);
                void syncActiveMediaToSmartHome(null, null, 'IDLE');
              }}
              onPlaybackEnded={handlePlaybackEnded}
              onSyncProgress={handleSyncProgress}
              onPlayNext={handlePlayNextInQueue}
              onPlayPrevious={handlePlayPreviousInQueue}
              canPlayPrevious={playbackHistory.length > 0}
              onPlayDirectEpisode={handlePlayDirectSeriesEpisode}
              onPlayLibraryItem={(nextMedia) => handlePlayItem(nextMedia)}
              onPlayQueueIndex={handlePlayQueueIndex}
              onAddToQueue={handleAddToQueue}
              onPrependPlayNext={handlePrependPlayNext}
              onRemoveFromQueue={handleRemoveFromQueue}
              onMoveQueueItem={handleMoveQueueItem}
              onMoveQueueItemToFront={handleMoveQueueItemToFront}
              onClearQueue={handleClearQueue}
              endlessMixNotice={endlessMixNotice}
              onFillEndlessMixNow={handleFillEndlessMixNow}
              onRefreshMediaUrl={(targetItem) =>
                enrichPlayableItemWithStreamUrl(targetItem, true).mediaUrl
              }
              initialResumeSec={playerResumeSpec?.sec ?? null}
              initialStartPaused={playerResumeSpec?.paused ?? false}
              handoverDevices={householdDevices}
              myDeviceId={myDeviceId}
              openHandoverSheetSignal={openHandoverSheetSignal}
              onSendHandover={async (targetDeviceId, opts) => {
                if (!activePlayerItem || !token || isLocalFallbackToken(token)) {
                  return false;
                }
                try {
                  await sendPlaybackHandover(token, {
                    fromDeviceId: myDeviceId,
                    fromDeviceName: myDeviceName,
                    fromDeviceKind: myDeviceKind,
                    targetDeviceId,
                    mediaId: activePlayerItem.id,
                    mediaTitle: activePlayerItem.title,
                    mediaKind: activePlayerItem.kind,
                    coverUrl: activePlayerItem.coverUrl,
                    episodeSeason: activePlayerItem.currentEpisode?.season,
                    episodeNumber: activePlayerItem.currentEpisode?.episode,
                    episodeTitle: activePlayerItem.currentEpisode?.title,
                    positionSec: Math.max(0, Math.round(opts.positionSec)),
                    status: opts.isPlaying ? 'playing' : 'paused',
                    playbackRate: opts.playbackRate,
                  });
                  if (opts.closeAfter) {
                    setPlayerResumeSpec(null);
                    setActivePlayerWithBlobCleanup(null);
                    void syncActiveMediaToSmartHome(null, null, 'IDLE');
                  }
                  return true;
                } catch {
                  return false;
                }
              }}
              onPlayWatchTogetherMedia={(mediaId, season, episode, resumeSec) => {
                const targetMedia = libraryItems.find((m) => m.id === mediaId);
                if (!targetMedia) return;
                const matchedEp =
                  season !== undefined && episode !== undefined && targetMedia.episodes?.length
                    ? targetMedia.episodes.find(
                        (ep) => ep.season === season && ep.episode === episode
                      )
                    : undefined;
                const built = buildPlayableMediaItem(targetMedia, matchedEp);
                const playable = enrichPlayableItemWithStreamUrl(built, true);
                setPlayerResumeSpec(
                  typeof resumeSec === 'number' && Number.isFinite(resumeSec) && resumeSec > 0
                    ? { sec: Math.floor(resumeSec), paused: false }
                    : null
                );
                setIsPlayerMinimized(false);
                setActivePlayerWithBlobCleanup(playable);
                void syncActiveMediaToSmartHome(playable.id, playable.title, 'PLAYING');
              }}
            />
          </Suspense>
        </AppErrorBoundary>
      )}

      {/* Persistenter Docked Audio Mini-Player beim Stöbern */}
      {activePlayerItem && isPlayerMinimized && activePlayerItem.kind === 'music' && (
        <div
          data-preserve-dark="true"
          className={`fixed ${
            isDesign4 && !displayInfo.isTv
              ? 'bottom-[calc(4.75rem+var(--app-safe-bottom,0px)+var(--app-bottom-clearance,0px))] lg:bottom-[calc(0.75rem+var(--app-safe-bottom,0px)+var(--app-bottom-clearance,0px))]'
              : 'bottom-[calc(0.75rem+var(--app-safe-bottom,0px)+var(--app-bottom-clearance,0px))]'
          } right-4 left-4 lg:left-72 z-40 rounded-2xl bg-[#121722]/95 backdrop-blur-md border border-amber-400/55 shadow-2xl px-3.5 py-2.5 flex items-center justify-between gap-3 text-white`}
        >
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <img
              src={resolveEffectiveMediaCoverUrl(activePlayerItem)}
              alt={activePlayerItem.title}
              referrerPolicy="no-referrer"
              className="w-11 h-11 rounded-xl object-cover border border-slate-700 shrink-0"
            />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-2 min-w-0">
                <Music className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <p className="text-xs sm:text-sm font-semibold text-white truncate">
                  {activePlayerItem.title}
                </p>
                {miniPlayerState && miniPlayerState.sleepMode !== 'off' && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-500/20 border border-indigo-400/40 text-[10px] font-mono text-indigo-200 shrink-0">
                    <Moon className="w-3 h-3" />
                    <span>
                      {miniPlayerState.sleepMode === 'end_of_item'
                        ? 'Ende'
                        : miniPlayerState.sleepMode === 'clock' && miniPlayerState.sleepTargetTimeLabel
                          ? `bis ${miniPlayerState.sleepTargetTimeLabel}`
                          : `${Math.max(1, Math.ceil((miniPlayerState.sleepRemainingSec ?? 60) / 60))}m`}
                    </span>
                  </span>
                )}
              </div>
              {miniPlayerState && (
                <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-amber-400 transition-all duration-300"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round(
                          (miniPlayerState.currentSec / Math.max(1, miniPlayerState.durationSec)) *
                            100
                        )
                      )}%`,
                    }}
                  />
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {playbackHistory.length > 0 && (
              <button
                type="button"
                onClick={() => miniPlayerControlRef.current?.prev()}
                aria-label="Vorheriger Titel"
                className="min-h-[40px] min-w-[40px] rounded-xl bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-slate-200 flex items-center justify-center"
              >
                <SkipBack className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => miniPlayerControlRef.current?.togglePlayPause()}
              aria-label={miniPlayerState?.isPlaying ? 'Pause' : 'Abspielen'}
              className="min-h-[40px] min-w-[40px] rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 flex items-center justify-center"
            >
              {miniPlayerState?.isPlaying ? (
                <Pause className="w-4 h-4" />
              ) : (
                <Play className="w-4 h-4 fill-current" />
              )}
            </button>
            {(playbackQueue.length > 0 ||
              repeatMode === 'all' ||
              (preferences.playerEndlessMixEnabled !== false && repeatMode === 'off')) && (
              <button
                type="button"
                onClick={() => miniPlayerControlRef.current?.next()}
                aria-label="Nächster Titel"
                className="min-h-[40px] min-w-[40px] rounded-xl bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-slate-200 flex items-center justify-center"
              >
                <SkipForward className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setIsPlayerMinimized(false);
                setOpenHandoverSheetSignal((prev) => prev + 1);
              }}
              aria-label="Auf anderem Gerät weiterführen"
              title="Auf TV / Tablet / Handy weiterführen"
              className="min-h-[40px] min-w-[40px] rounded-xl bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-sky-300 flex items-center justify-center"
            >
              <MonitorSmartphone className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setIsPlayerMinimized(false)}
              aria-label="Mini-Player vergrößern"
              title="Vollbild-Player öffnen"
              className="min-h-[40px] min-w-[40px] rounded-xl bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-amber-300 flex items-center justify-center"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => miniPlayerControlRef.current?.close()}
              aria-label="Mini-Player schließen"
              title="Wiedergabe beenden"
              className="min-h-[40px] min-w-[40px] rounded-xl bg-[#0B0E14] hover:bg-rose-950/60 border border-slate-700 text-slate-300 hover:text-rose-200 flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Foto-Diashow Vollbild-Modus (Lazy-Loaded bei Bedarf) */}
      {slideshowModalState.open && (
        <Suspense fallback={null}>
          <PhotoSlideshowModal
            open={slideshowModalState.open}
            authToken={token}
            albumTitle={slideshowModalState.albumTitle}
            images={slideshowModalState.images}
            initialIndex={slideshowModalState.initialIndex}
            initialMusicItemId={slideshowModalState.musicItemId}
            musicTracks={musicTracksForSlideshow}
            musicPlaylists={musicPlaylists}
            favoritePhotoIds={preferences.favoritePhotoIds ?? []}
            onToggleFavoritePhoto={handleToggleFavoritePhoto}
            replayGainEnabled={preferences.playerReplayGainEnabled !== false}
            initialOptions={preferences.photoSlideshow}
            onSaveOptions={(nextOptions) => {
              void handleUpdateEntenPlayerPreferences({ photoSlideshow: nextOptions });
            }}
            onClose={() => setSlideshowModalState((prev) => ({ ...prev, open: false }))}
          />
        </Suspense>
      )}

      {/* Handy QR-Tastatur Modal für Android TV / Browser (Lazy-Loaded bei Bedarf) */}
      {tvQrModalState?.open && (
        <Suspense fallback={null}>
          <TvQrInputModal
            open={tvQrModalState.open}
            authToken={token}
            fieldLabel={tvQrModalState.fieldLabel}
            initialText={tvQrModalState.initialText}
            onTextReceived={tvQrModalState.onText}
            onSubmitAction={tvQrModalState.onSubmit}
            onClose={() => setTvQrModalState(null)}
          />
        </Suspense>
      )}

      {/* Echtzeit-NAS-Verbindungsstatus & Netzwerkanalyse (Viewport-gesichertes Modal außerhalb des sticky Headers) */}
      {nasStatusMenuOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/65 flex items-start sm:items-center justify-center pl-[calc(0.5rem+var(--app-safe-left,0px))] pr-[calc(0.5rem+var(--app-safe-right,0px))] sm:pl-[calc(1rem+var(--app-safe-left,0px))] sm:pr-[calc(1rem+var(--app-safe-right,0px))] pt-[calc(0.75rem+var(--app-top-clearance,0px))] pb-[calc(0.75rem+var(--app-bottom-clearance,0px))] overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-label="NAS-Verbindung in Echtzeit"
          onClick={() => setNasStatusMenuOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full ${
              nasDeepDiagResult || nasDeepDiagLoading || nasDeepDiagError
                ? 'max-w-[min(44rem,calc(min(100vw,var(--app-vw,100vw))-1rem-var(--app-safe-left,0px)-var(--app-safe-right,0px)))]'
                : 'max-w-[min(24rem,calc(min(100vw,var(--app-vw,100vw))-1rem-var(--app-safe-left,0px)-var(--app-safe-right,0px)))]'
            } max-h-[calc(min(100dvh,var(--app-vh,100dvh))-1.5rem-var(--app-top-clearance,0px)-var(--app-bottom-clearance,0px))] bg-[#121722] border border-slate-700/90 rounded-2xl shadow-2xl overflow-hidden flex flex-col box-border`}
          >
            <div className="px-4 py-3 border-b border-slate-800 bg-[#0F141E] flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs sm:text-sm font-semibold text-white truncate">
                  NAS-Verbindung in Echtzeit
                </span>
                <span
                  className={`text-[11px] font-medium shrink-0 ${
                    nasConnStatus === 'connected' || bridgeHealthStatus === 'online'
                      ? 'text-emerald-400'
                      : nasWakeBusy || bridgeHealthStatus === 'waking' || bridgeHealthStatus === 'sleeping'
                        ? 'text-amber-300'
                        : nasConnStatus === 'offline'
                          ? 'text-rose-400'
                          : 'text-amber-300'
                  }`}
                >
                  {nasWakeBusy || bridgeHealthStatus === 'waking'
                    ? 'Wecke NAS…'
                    : isFallbackMode
                      ? nasConnStatus === 'connected' || bridgeHealthStatus === 'online'
                        ? isSetupCompleted
                          ? 'FRITZ!NAS Online'
                          : 'Bridge Online'
                        : bridgeHealthStatus === 'sleeping'
                          ? 'Ruhemodus'
                          : isNasStorageSynced || isBridgeActive
                            ? 'NAS Direkt'
                            : 'On-Device-Puffer'
                      : nasConnStatus === 'connected'
                        ? 'Verbunden'
                        : nasConnStatus === 'offline'
                          ? 'Offline'
                          : 'Wiederverbinden'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setNasStatusMenuOpen(false)}
                aria-label="NAS-Statusfenster schließen"
                className="p-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-white transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3.5 sm:p-4 space-y-2.5">
              <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2 text-slate-400">
                  <span>Kanal</span>
                  <span className="text-slate-200 font-medium text-right truncate">
                    {isFallbackMode
                      ? isSetupCompleted
                        ? 'FRITZ!NAS Direkt (SMB :445 + Web)'
                        : bridgeTransportLabel ||
                          (nasConnStatus === 'connected' || isBridgeActive
                            ? 'FRITZ!NAS / Storage-Bridge (Direkt)'
                            : 'On-Device-Puffer')
                      : nasTransport === 'websocket'
                        ? 'WebSocket (/ws/nas-status)'
                        : 'HTTP-Polling (Fallback)'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-400">
                  <span>Antwortzeit</span>
                  <span className="font-mono text-slate-200 tabular-nums">
                    {nasLatencyMs !== null ? `${nasLatencyMs} ms` : '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-slate-400">
                  <span>Heim-NAS</span>
                  <span
                    title={effectiveBridgeHost || getEffectiveNasOrigin()}
                    className="font-mono text-[11px] text-amber-300 truncate max-w-[185px]"
                  >
                    {(
                      effectiveBridgeHost ||
                      fallbackServerInput.trim() ||
                      getEffectiveNasOrigin()
                    ).replace(/^https?:\/\//, '')}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-slate-400">
                  <span>Mount-Pfad</span>
                  <span className="font-mono text-[11px] text-slate-300 truncate max-w-[175px]">
                    {fallbackBuffer?.nasConnection?.backendPath ||
                      matchedProvisionedEntry?.backendPath ||
                      nasMountPath}
                  </span>
                </div>
                {nasCatalogCount !== null && (
                  <div className="flex items-center justify-between text-slate-400">
                    <span>NAS-Katalog</span>
                    <span className="font-mono text-slate-200 tabular-nums">
                      {nasCatalogCount} Titel
                    </span>
                  </div>
                )}
                {nasLastHeartbeat && (
                  <div className="flex items-center justify-between text-slate-400">
                    <span>Letzter Check</span>
                    <span className="font-mono text-slate-200 tabular-nums">
                      {new Date(nasLastHeartbeat).toLocaleTimeString('de-DE')}
                    </span>
                  </div>
                )}
                {sharedNasCert && (
                  <div className="flex items-center justify-between gap-2 text-slate-400">
                    <span className="flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Zertifikat</span>
                    </span>
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span
                        title={`${sharedNasCert.subject} (${sharedNasCert.fingerprint256})`}
                        className="font-mono text-[11px] text-emerald-300 truncate max-w-[130px]"
                      >
                        {sharedNasCert.label || sharedNasCert.subject || 'NAS-Zertifikat'}
                      </span>
                      <a
                        href={resolveNasUrl('/api/nas/network/certificate/download')}
                        download={sharedNasCert.fileName || 'entencenter-nas-cert.pem'}
                        className="text-[10px] text-amber-300 hover:text-amber-200 underline shrink-0"
                      >
                        .pem
                      </a>
                    </span>
                  </div>
                )}
                {batterySaverStatus.isActive && (
                  <div className="flex items-center justify-between gap-2 text-amber-300 pt-1">
                    <span className="flex items-center gap-1">
                      <BatteryLow className="w-3.5 h-3.5 text-amber-400" />
                      <span>Energiesparmodus</span>
                    </span>
                    <span className="text-[11px] font-medium text-right">
                      {batterySaverStatus.reduceUiPolling ? 'Polling reduziert' : 'Polling normal'}
                      {batterySaverStatus.pauseBackgroundSync ? ' · Sync pausiert' : ''}
                    </span>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => void handleManualStatusCheck()}
                  className="w-full py-2 px-3 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-amber-300 flex items-center justify-center gap-1.5 transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Verbindung jetzt prüfen</span>
                </button>

                <button
                  type="button"
                  disabled={nasWakeBusy}
                  onClick={() => void handleWakeNasDevice(false)}
                  className="w-full py-2 px-3 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-60 border border-emerald-500/45 text-xs font-semibold text-emerald-200 flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Power className={`w-3.5 h-3.5 ${nasWakeBusy ? 'animate-spin' : ''}`} />
                  <span>
                    {nasWakeBusy
                      ? 'Wecke FRITZ!NAS / Speicher…'
                      : 'FRITZ!NAS aufwecken (Ruhemodus)'}
                  </span>
                </button>

                {isFallbackMode && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!isSetupCompleted) {
                        setNasStatusMenuOpen(false);
                        void handleCompleteSetupAndExit(false);
                      } else {
                        setManualSetupReopen(true);
                        setFallbackCardExpanded(true);
                        setNasStatusMenuOpen(false);
                      }
                    }}
                    className={`w-full py-2 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                      !isSetupCompleted
                        ? 'bg-emerald-400 hover:bg-emerald-300 border-emerald-400 text-slate-950'
                        : 'bg-[#0B0E14] hover:bg-slate-800 border-slate-700 text-slate-200'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>
                      {!isSetupCompleted
                        ? 'Profileinrichtung abschließen & beenden'
                        : 'NAS-Einrichtung & Backend-Optionen öffnen'}
                    </span>
                  </button>
                )}

                <div className="flex items-center justify-between text-[11px] text-slate-400 pt-0.5">
                  <button
                    type="button"
                    onClick={() => setShowWakeMacInput((v) => !v)}
                    className="hover:text-slate-200 underline"
                  >
                    {showWakeMacInput
                      ? 'MAC-Feld ausblenden'
                      : nasMacInput
                        ? `WoL-MAC: ${nasMacInput}`
                        : 'Optionale WoL-MAC hinterlegen'}
                  </button>
                </div>

                {showWakeMacInput && (
                  <input
                    type="text"
                    value={nasMacInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNasMacInput(val);
                      if (effectiveBridgeHost) {
                        saveNasMacAddress(effectiveBridgeHost, val);
                      }
                    }}
                    placeholder="MAC-Adresse (z. B. AA:BB:CC:DD:EE:FF)"
                    aria-label="Optionale NAS MAC-Adresse für Wake-on-LAN"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#0B0E14] border border-slate-700 text-[11px] font-mono text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
                  />
                )}

                {nasWakeFeedback && (
                  <p className="text-[11px] rounded-lg bg-[#0B0E14] border border-slate-800 px-2.5 py-1.5 text-slate-200">
                    {nasWakeFeedback}
                  </p>
                )}
              </div>

              <div className="pt-2 border-t border-slate-800/90 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="nas-deep-diag-target"
                    className="text-[11px] font-medium text-slate-400"
                  >
                    Ziel-Adresse für Analyse (optional)
                  </label>
                  {nasDeepDiagResult && (
                    <button
                      type="button"
                      onClick={() => {
                        setNasDeepDiagResult(null);
                        setNasDeepDiagError(null);
                      }}
                      className="text-[11px] text-slate-400 hover:text-white flex items-center gap-1"
                      title="Analyseergebnis ausblenden"
                    >
                      <X className="w-3 h-3" />
                      <span>Ausblenden</span>
                    </button>
                  )}
                </div>
                <input
                  id="nas-deep-diag-target"
                  type="text"
                  value={nasDeepDiagTarget}
                  onChange={(e) => setNasDeepDiagTarget(e.target.value)}
                  placeholder={
                    (fallbackServerInput.trim() || getEffectiveNasOrigin()).replace(
                      /^https?:\/\//,
                      ''
                    ) || 'z. B. http://192.168.178.69'
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#0B0E14] border border-slate-700/90 focus:border-amber-400/70 focus:outline-none text-xs font-mono text-slate-200 placeholder:text-slate-500"
                />
                <button
                  type="button"
                  disabled={nasDeepDiagLoading}
                  onClick={() => void handleRunDeepNetworkDiagnostics()}
                  className="w-full py-2 px-3 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-60 border border-amber-400/45 text-xs font-semibold text-amber-200 flex items-center justify-center gap-1.5 transition-colors"
                >
                  {nasDeepDiagLoading ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-300" />
                  ) : (
                    <Radar className="w-3.5 h-3.5 text-amber-300" />
                  )}
                  <span>
                    {nasDeepDiagLoading
                      ? 'Analysiere ICMP-Ping, Route & Ports...'
                      : 'Tiefergehende Netzwerkanalyse'}
                  </span>
                </button>

                <div className="rounded-lg bg-[#0B0E14] border border-slate-800 p-2 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <label
                      htmlFor="app-popover-alt-port"
                      className="text-[10px] font-medium text-slate-400"
                    >
                      Alt. Port zu :3000
                    </label>
                    <select
                      id="app-popover-alt-port"
                      value={appPreferredAltPort}
                      onChange={(e) => {
                        const next = Number(e.target.value) || 3001;
                        setAppPreferredAltPort(next);
                        setPreferredAlternativePort(next);
                      }}
                      className="px-1.5 py-0.5 rounded bg-[#121722] border border-slate-700 text-[10px] font-mono text-amber-300"
                    >
                      {DEFAULT_ALTERNATIVE_PORTS.map((portNum) => (
                        <option key={portNum} value={portNum}>
                          :{portNum}
                        </option>
                      ))}
                    </select>
                    <label className="inline-flex items-center gap-1 text-[10px] text-slate-400 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={appAutoPortFallback}
                        onChange={(e) => {
                          const next = e.target.checked;
                          setAppAutoPortFallback(next);
                          setAutoPortFallbackEnabled(next);
                        }}
                        className="accent-amber-400 rounded"
                      />
                      <span>Auto-Fallback</span>
                    </label>
                  </div>
                  <button
                    type="button"
                    disabled={appPortScanBusy}
                    onClick={() => void handleRunAppPortScan()}
                    className="w-full py-1.5 px-2.5 rounded-lg bg-[#121722] hover:bg-slate-800 disabled:opacity-60 border border-slate-700 text-[11px] font-medium text-amber-200 flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Radar className={`w-3.5 h-3.5 ${appPortScanBusy ? 'animate-spin' : ''}`} />
                    <span>
                      {appPortScanBusy ? 'Scanne Ausweichports…' : 'Port-Scan (Alt. zu :3000)'}
                    </span>
                  </button>
                  {appPortScanResult && (
                    <div className="space-y-1.5 pt-1 border-t border-slate-800/80 text-[10px]">
                      <p className="text-slate-300 leading-snug">{appPortScanResult.summary}</p>
                      <div className="flex flex-wrap gap-1">
                        {appPortScanResult.recommendedBaseUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              handleAdoptAppScannedUrl(
                                appPortScanResult.recommendedBaseUrl!,
                                appPortScanResult.recommendedPort ?? undefined
                              )
                            }
                            className="px-1.5 py-0.5 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/50 text-emerald-200 font-mono font-semibold"
                          >
                            Übernehmen: {appPortScanResult.recommendedBaseUrl}
                          </button>
                        )}
                        {appPortScanResult.ports
                          .filter((p) => p.isEntenCenter || p.tcpOpen)
                          .map((p) => {
                            const entryUrl = `${p.scheme === 'https' ? 'https' : 'http'}://${appPortScanResult.hostname}:${p.port}`;
                            return (
                              <button
                                key={`pop-scan-${p.scheme}-${p.port}`}
                                type="button"
                                onClick={() => handleAdoptAppScannedUrl(entryUrl, p.port)}
                                className={`px-1.5 py-0.5 rounded border font-mono ${
                                  p.isEntenCenter
                                    ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-200'
                                    : 'bg-[#121722] border-slate-700 text-amber-200'
                                }`}
                                title={p.label}
                              >
                                {p.scheme}:{p.port}{' '}
                                {p.isEntenCenter
                                  ? '✓'
                                  : p.httpStatus
                                    ? `HTTP ${p.httpStatus}`
                                    : 'offen'}
                              </button>
                            );
                          })}
                      </div>
                    </div>
                  )}
                </div>

                {nasDeepDiagError && (
                  <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <span>{nasDeepDiagError}</span>
                  </div>
                )}

                {nasDeepDiagResult && (
                  <div className="space-y-2.5 pt-1 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0B0E14] border border-slate-800 text-[11px]">
                      <span className="font-mono text-slate-200 truncate">
                        {nasDeepDiagResult.hostname}
                        {nasDeepDiagResult.resolvedIp &&
                        nasDeepDiagResult.resolvedIp !== nasDeepDiagResult.hostname
                          ? ` (${nasDeepDiagResult.resolvedIp})`
                          : ''}
                        :{nasDeepDiagResult.targetPort}
                      </span>
                      <span className="font-mono text-slate-400 tabular-nums">
                        {nasDeepDiagResult.scope === 'lan' ? 'LAN' : 'Remote'} ·{' '}
                        {nasDeepDiagResult.executedOn === 'android_native'
                          ? 'Android-Nativ'
                          : nasDeepDiagResult.executedOn === 'server'
                            ? 'Server'
                            : 'Browser'}{' '}
                        · {nasDeepDiagResult.durationMs} ms
                      </span>
                    </div>

                    {nasDeepDiagResult.fritzBoxInfo?.detected && (
                      <div className="p-2.5 rounded-lg bg-sky-500/10 border border-sky-500/45 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5 font-semibold text-sky-200">
                            <Wifi className="w-4 h-4 text-sky-400 shrink-0" />
                            <span>{nasDeepDiagResult.fritzBoxInfo.friendlyName}</span>
                          </div>
                          <span className="px-1.5 py-0.5 rounded bg-sky-950/80 border border-sky-500/35 font-mono text-[10px] text-sky-200">
                            /login_sid.lua aktiv
                            {nasDeepDiagResult.fritzBoxInfo.requiresAuth ? ' · Login nötig' : ''}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-200 leading-relaxed">
                          {nasDeepDiagResult.fritzBoxInfo.httpAvailable
                            ? 'HTTP (Port 80) erreichbar'
                            : 'HTTP (Port 80) nicht aktiv'}
                          {' · '}
                          {nasDeepDiagResult.fritzBoxInfo.httpsAvailable
                            ? 'HTTPS (Port 443) erreichbar'
                            : nasDeepDiagResult.fritzBoxInfo.httpsError
                              ? `HTTPS-Hinweis: ${nasDeepDiagResult.fritzBoxInfo.httpsError} (automatischer HTTP-Fallback im LAN aktiv)`
                              : 'HTTPS nicht aktiv (HTTP :80 wird automatisch genutzt)'}
                        </p>
                        {nasDeepDiagResult.fritzBoxInfo.requiresAuth && (
                          <p className="text-[11px] text-amber-200">
                            Vor dem Zugriff auf FRITZ!NAS werden die FRITZ!Box-Zugangsdaten
                            (Benutzername optional + Kennwort) benötigt.
                          </p>
                        )}
                      </div>
                    )}

                    {nasDeepDiagResult.http400Analysis?.detected && (() => {
                      const isFritzHttp400 =
                        Boolean(nasDeepDiagResult.fritzBoxInfo?.detected) &&
                        (nasDeepDiagResult.http400Analysis.port === 80 ||
                          nasDeepDiagResult.http400Analysis.port === 443);
                      return (
                        <div
                          className={`p-2.5 rounded-lg border space-y-1.5 ${
                            isFritzHttp400
                              ? 'bg-amber-500/10 border-amber-500/45'
                              : 'bg-rose-500/10 border-rose-500/50'
                          }`}
                        >
                          <div className="flex items-start gap-2">
                            <ShieldAlert
                              className={`w-4 h-4 shrink-0 mt-0.5 ${
                                isFritzHttp400 ? 'text-amber-400' : 'text-rose-400'
                              }`}
                            />
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center justify-between gap-1">
                                <span
                                  className={`font-semibold ${
                                    isFritzHttp400 ? 'text-amber-200' : 'text-rose-200'
                                  }`}
                                >
                                  {isFritzHttp400
                                    ? `FRITZ!Box Web/NAS auf Port ${nasDeepDiagResult.http400Analysis.port} (HTTP ${nasDeepDiagResult.http400Analysis.statusCode})`
                                    : `HTTP ${nasDeepDiagResult.http400Analysis.statusCode} auf Port ${nasDeepDiagResult.http400Analysis.port}`}
                                </span>
                                {nasDeepDiagResult.http400Analysis.serverHeader && (
                                  <span className="px-1.5 py-0.5 rounded bg-[#0B0E14] border border-slate-700 font-mono text-[10px] text-slate-200">
                                    Server: {nasDeepDiagResult.http400Analysis.serverHeader}
                                  </span>
                                )}
                              </div>
                              <p
                                className={`text-[11px] leading-relaxed ${
                                  isFritzHttp400 ? 'text-amber-100/90' : 'text-rose-100/90'
                                }`}
                              >
                                {nasDeepDiagResult.http400Analysis.summary}
                              </p>
                              <ul className="space-y-1 pt-0.5 text-[11px] text-slate-200">
                                {nasDeepDiagResult.http400Analysis.hints.map((hint, idx) => (
                                  <li key={idx} className="flex items-start gap-1.5">
                                    <span className="text-amber-300 font-mono shrink-0">
                                      {idx + 1}.
                                    </span>
                                    <span className="leading-relaxed">{hint}</span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    {(() => {
                      const visibleFindings = nasDeepDiagResult.http400Analysis?.detected
                        ? nasDeepDiagResult.findings.filter(
                            (f) => !/^HTTP_\d+_CONFLICT$/i.test(f.code)
                          )
                        : nasDeepDiagResult.findings;
                      return (
                        visibleFindings.length > 0 && (
                          <div className="space-y-1.5">
                            {visibleFindings.map((finding, idx) => {
                              const tone =
                                finding.severity === 'ok'
                                  ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
                                  : finding.severity === 'error'
                                    ? 'bg-rose-500/10 border-rose-500/35 text-rose-200'
                                    : finding.severity === 'warn'
                                      ? 'bg-amber-500/10 border-amber-500/35 text-amber-200'
                                      : 'bg-slate-800/70 border-slate-700 text-slate-200';
                              return (
                                <div
                                  key={`${finding.code}-${idx}`}
                                  className={`p-2 rounded-lg border text-[11px] space-y-0.5 ${tone}`}
                                >
                                  <div className="font-semibold flex items-center gap-1.5">
                                    {finding.severity === 'ok' ? (
                                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                    ) : finding.severity === 'info' ? (
                                      <Info className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                                    ) : (
                                      <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                    )}
                                    <span>{finding.title}</span>
                                  </div>
                                  <p className="text-slate-300 leading-snug">{finding.detail}</p>
                                  <p className="text-amber-200/95 leading-snug">
                                    Tipp: {finding.recommendation}
                                  </p>
                                </div>
                              );
                            })}
                          </div>
                        )
                      );
                    })()}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div className="p-2 rounded-lg bg-[#0B0E14] border border-slate-800 space-y-1">
                        <div className="flex items-center justify-between text-[11px] text-slate-400">
                          <span>
                            {nasDeepDiagResult.ping.method === 'icmp'
                              ? 'ICMP-Ping'
                              : 'TCP-SYN Ping'}
                          </span>
                          <span
                            className={
                              nasDeepDiagResult.ping.reachable
                                ? 'text-emerald-400 font-medium'
                                : 'text-rose-400 font-medium'
                            }
                          >
                            {nasDeepDiagResult.ping.reachable ? 'Erreichbar' : 'Verlust'}
                          </span>
                        </div>
                        <div className="font-mono text-[11px] text-slate-200 tabular-nums">
                          {nasDeepDiagResult.ping.received}/{nasDeepDiagResult.ping.sent} Pakete (
                          {nasDeepDiagResult.ping.packetLossPercent}% Verlust)
                        </div>
                        <div className="font-mono text-[11px] text-slate-400 tabular-nums">
                          {nasDeepDiagResult.ping.avgMs !== null
                            ? `${nasDeepDiagResult.ping.minMs ?? nasDeepDiagResult.ping.avgMs} / ${nasDeepDiagResult.ping.avgMs} / ${nasDeepDiagResult.ping.maxMs ?? nasDeepDiagResult.ping.avgMs} ms`
                            : 'Keine RTT-Werte'}
                        </div>
                      </div>

                      <div className="p-2 rounded-lg bg-[#0B0E14] border border-slate-800 space-y-1">
                        <div className="flex items-center justify-between text-[11px] text-slate-400">
                          <span>DNS & Gateway</span>
                          <span
                            className={
                              nasDeepDiagResult.dns.ok
                                ? 'text-emerald-400 font-medium'
                                : 'text-rose-400 font-medium'
                            }
                          >
                            {nasDeepDiagResult.dns.ok ? 'OK' : 'Fehler'}
                          </span>
                        </div>
                        <div className="font-mono text-[11px] text-slate-200 truncate">
                          IP: {nasDeepDiagResult.dns.resolvedIp || '—'}
                        </div>
                        <div className="font-mono text-[11px] text-slate-400 truncate">
                          GW: {nasDeepDiagResult.traceroute.gatewayIp || 'Direkt/Lokal'}
                        </div>
                      </div>
                    </div>

                    <div className="p-2 rounded-lg bg-[#0B0E14] border border-slate-800 space-y-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-medium text-slate-300 flex items-center gap-1.5">
                          <Terminal className="w-3.5 h-3.5 text-amber-400" />
                          <span>
                            Routen-Analyse ({nasDeepDiagResult.traceroute.method})
                          </span>
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400">
                        {nasDeepDiagResult.traceroute.summary}
                      </p>
                      {nasDeepDiagResult.traceroute.hops.length > 0 && (
                        <div className="space-y-1">
                          {nasDeepDiagResult.traceroute.hops.map((hop) => (
                            <div
                              key={hop.hop}
                              className="flex items-center justify-between gap-2 text-[11px] font-mono bg-[#121722]/90 px-2 py-1 rounded border border-slate-800/80"
                            >
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="text-slate-500 w-5 shrink-0">
                                  #{hop.hop}
                                </span>
                                <span
                                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                    hop.status === 'timeout'
                                      ? 'bg-rose-400'
                                      : hop.status === 'gateway'
                                        ? 'bg-amber-400'
                                        : 'bg-emerald-400'
                                  }`}
                                />
                                <span className="text-slate-200 truncate" title={hop.host}>
                                  {hop.host}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0 text-[10px]">
                                {hop.note && (
                                  <span className="text-slate-400 hidden sm:inline">
                                    {hop.note}
                                  </span>
                                )}
                                <span className="text-amber-300 tabular-nums">
                                  {hop.rttMs !== null ? `${hop.rttMs} ms` : '*'}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <Suspense fallback={null}>
                      <NetworkPortComparisonTable
                        result={nasDeepDiagResult}
                        storageBridgeActive={isNasStorageSynced || isBridgeActive}
                        backendPath={effectiveSyncedBackendPath}
                      />
                    </Suspense>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Externer Audio-Player Dialog (wenn in Profil → Audio „Externer Player“ gewählt ist) */}
      {externalAudioItem && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center pl-[calc(0.5rem+var(--app-safe-left,0px)+var(--app-tv-overscan-x,0px))] pr-[calc(0.5rem+var(--app-safe-right,0px)+var(--app-tv-overscan-x,0px))] sm:pl-[calc(1rem+var(--app-safe-left,0px)+var(--app-tv-overscan-x,0px))] sm:pr-[calc(1rem+var(--app-safe-right,0px)+var(--app-tv-overscan-x,0px))] pt-[calc(0.75rem+var(--app-top-clearance,0px)+var(--app-tv-overscan-y,0px))] pb-[calc(0.75rem+var(--app-bottom-clearance,0px)+var(--app-tv-overscan-y,0px))] overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-labelledby="external-audio-title"
          onClick={() => setExternalAudioItem(null)}
        >
          <div
            className="w-full max-w-[min(32rem,calc(min(100vw,var(--app-vw,100vw))-1rem-var(--app-safe-left,0px)-var(--app-safe-right,0px)-2*var(--app-tv-overscan-x,0px)))] max-h-[calc(min(100dvh,var(--app-vh,100dvh))-1.5rem-var(--app-top-clearance,0px)-var(--app-bottom-clearance,0px)-2*var(--app-tv-overscan-y,0px))] bg-[#121722] border border-slate-700/80 rounded-2xl overflow-hidden shadow-2xl flex flex-col box-border"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shrink-0 px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-800/80 bg-[#0F141E] flex items-center justify-between gap-3 min-w-0">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <span className="w-8 h-8 rounded-lg bg-amber-400/15 border border-amber-400/40 text-amber-400 flex items-center justify-center shrink-0">
                  <Headphones className="w-4 h-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-medium text-amber-400 truncate">
                    Externer Audio-Player aktiv
                  </p>
                  <h3
                    id="external-audio-title"
                    className="font-display text-base font-semibold text-white truncate"
                  >
                    {externalAudioItem.title}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setExternalAudioItem(null)}
                aria-label="Dialog schließen"
                className="p-2 rounded-lg bg-[#0B0E14] border border-slate-800 text-slate-400 hover:text-white shrink-0 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain p-4 sm:p-5 space-y-4">
              <div className="flex items-center gap-4 min-w-0">
                <img
                  src={externalAudioItem.coverUrl}
                  alt={externalAudioItem.title}
                  referrerPolicy="no-referrer"
                  loading="lazy"
                  decoding="async"
                  className="block w-auto h-auto max-w-20 max-h-24 rounded-xl object-contain border border-slate-800 bg-[#0B0E14] shrink-0"
                />
                <div className="min-w-0 flex-1 space-y-1 text-xs">
                  <p className="text-slate-200 font-medium truncate">
                    {externalAudioItem.genre} · {externalAudioItem.year}
                  </p>
                  <p className="text-slate-400 font-mono truncate tabular-nums">
                    {externalAudioItem.codec}
                    {externalAudioItem.fileSize ? ` · ${externalAudioItem.fileSize}` : ''}
                  </p>
                  <p className="text-slate-400 tabular-nums">
                    Laufzeit: {externalAudioItem.totalDurationMinutes} Min.
                  </p>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[#0B0E14] border border-slate-800/80 space-y-1.5 min-w-0">
                <p className="text-[11px] text-slate-400">NAS-Audiodatei</p>
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <p className="text-xs font-mono text-amber-300 truncate min-w-0 flex-1">
                    {externalAudioItem.nasPath}
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleCopyExternalAudioPath(externalAudioItem.nasPath)}
                    className="px-2.5 py-1 rounded-md bg-[#121722] hover:bg-slate-800 border border-slate-700 text-[11px] font-medium text-slate-200 flex items-center gap-1 shrink-0 whitespace-nowrap"
                  >
                    {copiedAudioPath ? (
                      <>
                        <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                        <span className="text-emerald-300">Kopiert</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3 text-amber-400" />
                        <span>Pfad kopieren</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => handleLaunchExternalM3u(externalAudioItem)}
                  className="flex-1 px-4 py-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold flex items-center justify-center gap-2 transition-colors max-w-full whitespace-normal text-center sm:whitespace-nowrap"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>In externem Player öffnen (.m3u)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const fallback = externalAudioItem;
                    setExternalAudioItem(null);
                    setActivePlayerItem(enrichPlayableItemWithStreamUrl(fallback));
                  }}
                  className="px-4 py-2.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 flex items-center justify-center gap-1.5 transition-colors max-w-full whitespace-normal text-center sm:whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>Intern abspielen</span>
                </button>
              </div>

              <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                <span>Einstellung aktiv: Profil → Audio → Externer Player</span>
                <button
                  type="button"
                  onClick={() => {
                    setExternalAudioItem(null);
                    setSection('profile');
                  }}
                  className="text-amber-400 hover:text-amber-300 font-medium whitespace-nowrap shrink-0"
                >
                  Im Profil ändern
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {provisionDialogOpen && (
        <Suspense fallback={null}>
          <NasBackendProvisionDialog
            open={provisionDialogOpen}
            target={provisionDialogTarget}
            onClose={() => setProvisionDialogOpen(false)}
            onProvisioned={(
              result: NasProvisionBackendResult,
              updatedCredentials: {
                username: string;
                secret: string;
                useTls: boolean;
                fritzPassword?: string;
              }
            ) => {
              const current = fallbackBuffer ?? readLocalOnboardingBuffer();
              const effectiveHost =
                result.host || provisionDialogTarget?.host || current?.nasConnection?.host || 'fritz.box';
              const effectiveProtocol =
                result.protocol || provisionDialogTarget?.protocol || current?.nasConnection?.protocol || 'fritz_upnp';
              saveLocalProvisionedBackendFolder(effectiveHost, effectiveProtocol, result.backendPath);
              if (updatedCredentials.username) {
                setFallbackFritzUser(updatedCredentials.username);
              }
              if (updatedCredentials.fritzPassword || updatedCredentials.secret) {
                setFallbackFritzPass(updatedCredentials.fritzPassword || updatedCredentials.secret);
              }
              if (current) {
                const safeProvisionPort = String(
                  sanitizeNasPortForProtocol(
                    effectiveProtocol,
                    provisionDialogTarget?.port ||
                      current.nasConnection?.port ||
                      (effectiveProtocol === 'fritz_upnp'
                        ? updatedCredentials.useTls
                          ? '443'
                          : '80'
                        : '445'),
                    updatedCredentials.useTls
                  )
                );
                const nowIso = new Date().toISOString();
                const hasFullSetup = Boolean(
                  result.remoteWriteOk &&
                    effectiveHost &&
                    (updatedCredentials.fritzPassword || updatedCredentials.secret) &&
                    current.user.username.trim()
                );
                const updated: LocalOnboardingBuffer = {
                  ...current,
                  mode: result.remoteWriteOk ? 'storage_bridge_active' : current.mode,
                  setupCompleted: hasFullSetup ? true : current.setupCompleted,
                  setupCompletedAt: hasFullSetup ? (current.setupCompletedAt || nowIso) : current.setupCompletedAt,
                  autoBackgroundCheck: hasFullSetup ? false : current.autoBackgroundCheck,
                  ...(result.remoteWriteOk
                    ? {
                        nasSyncedAt: current.nasSyncedAt || nowIso,
                        syncedBackendPath: result.backendPath,
                      }
                    : {}),
                  nasConnection: {
                    protocol: effectiveProtocol,
                    host: effectiveHost,
                    port: safeProvisionPort,
                    shareOrPath: result.backendPath,
                    username: updatedCredentials.username,
                    secret: updatedCredentials.secret,
                    fritzPassword: updatedCredentials.fritzPassword ?? current.nasConnection?.fritzPassword,
                    useTls: effectiveProtocol === 'smb' ? false : updatedCredentials.useTls,
                    backendPath: result.backendPath,
                    backendProvisioned: true,
                    storageBridgeMode: true,
                  },
                  updatedAt: nowIso,
                };
                writeLocalOnboardingBuffer(updated);
                setFallbackBuffer(updated);
                if (hasFullSetup) {
                  setManualSetupReopen(false);
                  setFallbackCardExpanded(false);
                  setSetupChecklistMissing([]);
                }
              }
              if (result.remoteWriteOk) {
                setHydratedBackendPath(result.backendPath);
                setNasMountPath(result.backendPath);
                setBridgeHealthStatus('online');
                setNasConnStatus('connected');
              }
              setFallbackSyncError(null);
              setFallbackSyncNotice(
                result.remoteWriteOk
                  ? `EntenCenter-Backend unter "${result.backendPath}" eingerichtet & Einrichtung abgeschlossen.`
                  : `EntenCenter-Backend unter "${result.backendPath}" vorgemerkt.`
              );
            }}
          />
        </Suspense>
      )}

      {storagePermissionPrompt.open && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center pl-[calc(0.5rem+var(--app-safe-left,0px))] pr-[calc(0.5rem+var(--app-safe-right,0px))] sm:pl-[calc(1rem+var(--app-safe-left,0px))] sm:pr-[calc(1rem+var(--app-safe-right,0px))] pt-[calc(0.75rem+var(--app-top-clearance,0px))] pb-[calc(0.75rem+var(--app-bottom-clearance,0px))] overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-labelledby="storage-consent-dialog-title"
        >
          <div className="w-full max-w-[min(32rem,calc(min(100vw,var(--app-vw,100vw))-1rem-var(--app-safe-left,0px)-var(--app-safe-right,0px)))] max-h-[calc(min(100dvh,var(--app-vh,100dvh))-1.5rem-var(--app-top-clearance,0px)-var(--app-bottom-clearance,0px))] overflow-y-auto overflow-x-hidden overscroll-contain rounded-2xl bg-[#121722] border border-amber-400/50 shadow-2xl p-4 sm:p-6 space-y-4 box-border">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-400/15 border border-amber-400/40 text-amber-400 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3
                    id="storage-consent-dialog-title"
                    className="font-display text-base font-semibold text-white"
                  >
                    Gerätezugriff &amp; Speicherort genehmigen
                  </h3>
                  {storagePermissionPrompt.itemLabel && (
                    <p className="text-xs text-amber-300 truncate max-w-xs">
                      {storagePermissionPrompt.itemLabel}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setStoragePermissionPrompt({ open: false, pendingAction: null })}
                aria-label="Dialog schließen"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Um Dateien offline auf deinem Gerät zu speichern, Zugriff auf den Speicherort zu
              erhalten und alle heruntergeladenen Medien in „Enten Download“ anzuzeigen und im
              internen Player abzuspielen, musst du den Zugriff einmalig bestätigen.
            </p>
            {storageStatusMessage && (
              <p className="text-xs text-amber-300 bg-amber-950/40 border border-amber-500/30 rounded-lg px-3 py-2">
                {storageStatusMessage}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setStoragePermissionPrompt({ open: false, pendingAction: null })}
                className="px-3.5 py-2 rounded-lg bg-[#0B0E14] border border-slate-700 text-xs font-medium text-slate-300 hover:text-white transition-colors"
              >
                Ablehnen
              </button>
              {supportsDirectoryPicker() && (
                <button
                  type="button"
                  onClick={() => void handlePickDeviceFolder()}
                  className="px-3.5 py-2 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 hover:border-amber-400/50 text-xs font-medium text-slate-100 flex items-center gap-1.5 transition-colors"
                >
                  <FolderOpen className="w-4 h-4 text-amber-400" />
                  <span>Ordner wählen</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleApproveDeviceStorage()}
                className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Zugriff genehmigen</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Vorab-Erklärung & Bestätigung für weitere Google-TV-Startbildschirm-Kanäle (Kanal 2–4) */}
      {pendingTvChannelApproval && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center pl-[calc(0.5rem+var(--app-safe-left,0px))] pr-[calc(0.5rem+var(--app-safe-right,0px))] sm:pl-[calc(1rem+var(--app-safe-left,0px))] sm:pr-[calc(1rem+var(--app-safe-right,0px))] pt-[calc(0.75rem+var(--app-top-clearance,0px))] pb-[calc(0.75rem+var(--app-bottom-clearance,0px))] overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-labelledby="google-tv-channel-confirm-title"
        >
          <div className="w-full max-w-[min(32rem,calc(min(100vw,var(--app-vw,100vw))-1rem-var(--app-safe-left,0px)-var(--app-safe-right,0px)))] max-h-[calc(min(100dvh,var(--app-vh,100dvh))-1.5rem-var(--app-top-clearance,0px)-var(--app-bottom-clearance,0px))] overflow-y-auto overflow-x-hidden overscroll-contain rounded-2xl bg-[#121722] border border-amber-400/50 shadow-2xl p-5 sm:p-6 space-y-4 box-border">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-400/15 border border-amber-400/40 text-amber-400 flex items-center justify-center shrink-0">
                  <Tv className="w-5 h-5" />
                </div>
                <div>
                  <h3
                    id="google-tv-channel-confirm-title"
                    className="font-display text-base font-semibold text-white"
                  >
                    Kanal auf Google TV hinzufügen
                  </h3>
                  <p className="text-xs text-amber-300 font-medium">
                    Rubrik: {pendingTvChannelApproval.label}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingTvChannelApproval(null)}
                aria-label="Dialog schließen"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs sm:text-sm text-slate-300 leading-relaxed">
              <p>
                Der erste Kanal von EntenCenter erscheint automatisch als Standardkanal auf deinem
                Google-TV-Startbildschirm. Jeder weitere Kanal (wie{' '}
                <strong className="text-white">„{pendingTvChannelApproval.label}“</strong>) muss aus
                Sicherheitsgründen einmalig von dir bestätigt werden.
              </p>
              <p className="text-xs text-slate-400">
                Im nächsten Schritt öffnet Android TV einen kurzen Systemdialog – wähle dort
                einfach „Hinzufügen“. Position und Reihenfolge der Kanäle kannst du danach jederzeit
                direkt auf dem Google-TV-Startbildschirm verschieben.
              </p>
              {pendingTvChannelApproval.statusNotice && (
                <div className="rounded-xl border border-amber-400/50 bg-amber-400/10 p-3 text-xs text-amber-200 leading-relaxed">
                  {pendingTvChannelApproval.statusNotice}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setPendingTvChannelApproval(null)}
                className="px-3.5 py-2 rounded-lg bg-[#0B0E14] border border-slate-700 text-xs font-medium text-slate-300 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
              >
                Später
              </button>
              {(pendingTvChannelApproval.unsupportedSystemDialog ||
                pendingTvChannelApproval.declinedOrMissing) && (
                <button
                  type="button"
                  onClick={() => {
                    const opened = openNativeTvLauncherHome();
                    if (!opened) {
                      setPendingTvChannelApproval((prev) =>
                        prev
                          ? {
                              ...prev,
                              statusNotice:
                                'Der TV-Startbildschirm konnte nicht direkt geöffnet werden. Drücke einfach auf die Home-Taste der Fernbedienung und wähle ganz unten „Kanäle anpassen“.',
                            }
                          : null
                      );
                    }
                  }}
                  className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-semibold text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                >
                  TV-Startbildschirm öffnen
                </button>
              )}
              <button
                type="button"
                autoFocus
                disabled={Boolean(pendingTvChannelApproval.waitingForSystemDialog)}
                onClick={() => {
                  const current = pendingTvChannelApproval;
                  setPendingTvChannelApproval((prev) =>
                    prev
                      ? {
                          ...prev,
                          waitingForSystemDialog: true,
                          statusNotice: null,
                        }
                      : null
                  );
                  const invoked = requestNativeTvChannelConfirmation(current.channelKey);
                  if (!invoked) {
                    setGoogleTvNativeStatus(getNativeTvHomeChannelsStatus());
                    setPendingTvChannelApproval((prev) =>
                      prev && prev.channelKey === current.channelKey
                        ? {
                            ...prev,
                            waitingForSystemDialog: false,
                            unsupportedSystemDialog: true,
                            statusNotice: `Dieser TV-Startbildschirm konnte keinen System-Dialog für „${current.label}“ öffnen. Öffne den TV-Startbildschirm über den Button „TV-Startbildschirm öffnen“ und aktiviere die Rubrik dort unter „Kanäle anpassen“.`,
                          }
                        : prev
                    );
                    return;
                  }
                  window.setTimeout(() => {
                    const updatedStatus = getNativeTvHomeChannelsStatus();
                    setGoogleTvNativeStatus(updatedStatus);
                    setPendingTvChannelApproval((prev) => {
                      if (!prev || prev.channelKey !== current.channelKey) return prev;
                      if (!prev.waitingForSystemDialog) return prev;
                      const stillPending = updatedStatus.pendingApprovalKeys.includes(
                        current.channelKey
                      );
                      if (!stillPending) {
                        if (prev.remainingKeys.length > 0) {
                          const nextKey = prev.remainingKeys[0];
                          autoPromptedTvApprovalKeysRef.current.add(nextKey);
                          return {
                            channelKey: nextKey,
                            label: HOME_ROW_TEXT_META[nextKey]?.label ?? nextKey,
                            remainingKeys: prev.remainingKeys.slice(1),
                          };
                        }
                        return null;
                      }
                      return {
                        ...prev,
                        waitingForSystemDialog: false,
                        unsupportedSystemDialog: true,
                        statusNotice: `Android TV hat für „${current.label}“ keinen Bestätigungsdialog geöffnet (Launcher-Beschränkung). Öffne den TV-Startbildschirm über „TV-Startbildschirm öffnen“ und aktiviere „${current.label}“ dort unter „Kanäle anpassen“.`,
                      };
                    });
                  }, 3200);
                }}
                className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
              >
                <Tv className="w-4 h-4" />
                <span>
                  {pendingTvChannelApproval.waitingForSystemDialog
                    ? 'Warte auf TV-Bestätigung…'
                    : 'Weiter zur TV-Bestätigung'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
