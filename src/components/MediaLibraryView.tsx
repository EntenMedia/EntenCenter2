import React, { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Search,
  Film,
  Tv,
  Clock,
  ArrowUpDown,
  LayoutGrid,
  ChevronLeft,
  ChevronRight,
  Pause,
  X,
  HardDrive,
  CheckCircle2,
  FolderOpen,
  Bookmark,
  Filter,
  ListPlus,
  Check,
  Sparkles,
  RefreshCw,
  CalendarDays,
  Bell,
  PlayCircle,
  MessageSquare,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Music,
  Video,
  FileText,
  SlidersHorizontal,
  PlusCircle,
  Ban,
  ShieldCheck,
  Mic,
  MicOff,
  Loader2,
  Building2,
  Users,
  Save,
  Trash2,
  ListVideo,
  Info,
  Clapperboard,
  Globe,
  Images,
  Calendar,
  Download,
  CheckSquare,
  AlertTriangle,
  Star,
  BarChart3,
  QrCode,
  Plus,
  SkipForward,
  Camera,
  Disc,
  Mic2,
  ZoomIn,
  ArrowLeft,
} from 'lucide-react';
import {
  DEFAULT_ASSISTANT_AVATAR_URL,
  MISSING_MEDIA_COVER_URL,
  resolveEffectiveMediaCoverUrl,
  resolveOptimalCoverUrl,
} from '../data/coverAssets';
import { AssistantAvatarImage } from './AssistantAvatarImage';
import { handleRetainedCoverLoad } from '../lib/coverImageCache';
import { StarRatingControl } from './StarRatingControl';
import {
  AskDuckCollectionType,
  AskDuckMode,
  AskDuckResponse,
  AudioPlayerMode,
  CalendarNotificationMode,
  CalendarNotificationScope,
  CalendarNotificationSettings,
  CalendarRelease,
  CustomThemePalette,
  DEFAULT_HOME_ROW_ORDER,
  DEFAULT_TV_HOME_ROW_ORDER,
  Design3CategoryColors,
  Design5Config,
  Design5TileId,
  DuckRecommendationData,
  FilmNotificationMode,
  FilmStartRelease,
  FskLevel,
  HomeRowKey,
  HomeToggleKey,
  MEDIA_ERROR_REASON_OPTIONS,
  MarkWatchedDateOptions,
  MediaErrorReason,
  MediaErrorReportPayload,
  MediaKind,
  MediaOnlineSearchCandidate,
  MediaStarRating,
  NasMediaItem,
  NasMusicPlaylist,
  NasSavedCollection,
  NasSeriesEpisode,
  OfflineDownloadEntry,
  OfflineDownloadProgress,
  PhotoExifInfo,
  PhotoSlideshowOptions,
  SeriesMissingSeasonInfo,
  isMediaItemEligibleForRating,
  normalizeDesign3CategoryColors,
  normalizeMediaStarRating,
} from '../types/marcente';
import { getMediaInfoCardLayout, useDeviceDisplay } from '../lib/deviceDisplay';
import {
  SpatialDirection,
  activateTvTextInput,
  collectVisibleModalDialogsPruned,
  deactivateTvTextInput,
  findCrossRegionSpatialTarget,
  findNextSpatialElement,
  focusSpatialElement,
  getCachedAppHeader,
  getCachedDesktopSidebar,
  getSpatialFocusables,
  isTvRemoteBusy,
  isTvTextInputControl,
  markTvRemoteActivity,
  pickInitialSpatialElementInScope,
  resetSpatialTvScrollCache,
  shouldThrottleSpatialRepeat,
  shouldYieldNavigationKey,
} from '../lib/spatialNav';
import { parseSeriesEpisodeInfo } from '../lib/mediaGrouping';
import { formatOfflineBytes, makeOfflineDownloadKey } from '../lib/offlineDownloadStore';
import { isLocalFallbackToken } from '../lib/localBufferStore';
import { nasFetch } from '../lib/nasClient';
import {
  classifySeriesCalendarRelease,
  matchesSeriesCalendarCategoryDisplay,
  useCalendarDisplaySettings,
} from '../lib/calendarDisplaySettings';
import {
  buildOnThisDayMemoryAlbums,
  extractPhotoAlbumFolder,
  formatExifCameraLabel,
  formatExifDateGerman,
  formatExifExposureLine,
  groupPhotosByFolderAlbum,
  normalizeSlideshowAlbumKey,
} from '../lib/photoAlbums';
import { groupMusicLibrary } from '../lib/musicLibrary';
import {
  applyEpisodeMetadataToNasEpisodes,
  cleanMediaTitleForLookup,
  fetchExtraCoverCandidatesForMedia,
  fetchMediaTrailersOnline,
  fetchSeriesEpisodesMetadataOnline,
  fetchSeriesMissingSeasonsFromInternet,
  isGenericFilmStartSynopsis,
  isPlaceholderEpisodeSummary,
  isWithinFilmStartsDisplayWindow,
  isWithinReleaseDisplayWindow,
  type MediaTrailerOption,
  searchMediaMetadataOnline,
} from '../lib/internetMediaService';
import {
  fetchSecondaryTmdbMetadataForItem,
  isInternalNasMetadataIncomplete,
} from '../lib/tmdbSecondaryMetadataFetcher';
import { AppSkeleton } from './AppSkeleton';
import { AppErrorBanner } from './AppErrorBanner';
import { Design5HomeGrid } from './Design5HomeGrid';
import { deriveDesign5Tokens } from '../lib/themeDesign5';

const DE_COLLATOR = new Intl.Collator('de');

export type EntenDpadDirection = SpatialDirection | 'enter';

export interface EntenDpadActivityDetail {
  direction: EntenDpadDirection;
  moved: boolean;
}

function emitEntenDpadActivity(
  direction: EntenDpadDirection,
  moved: boolean,
  isRepeat = false
): void {
  if (typeof window === 'undefined') return;
  if (document.documentElement.dataset.isTv === 'true') {
    markTvRemoteActivity();
    return;
  }
  if (isRepeat && moved) return;
  window.dispatchEvent(
    new CustomEvent<EntenDpadActivityDetail>('entencenter-dpad-activity', {
      detail: { direction, moved },
    })
  );
}

function isSeriesEpisodeWatched(item: NasMediaItem, ep: NasSeriesEpisode): boolean {
  const paddedKey = `S${String(Math.max(1, ep.season)).padStart(2, '0')}E${String(Math.max(0, ep.episode)).padStart(2, '0')}`;
  const unpaddedKey = `S${ep.season}E${ep.episode}`;
  const rec = item.episodeWatches?.[paddedKey] ?? item.episodeWatches?.[unpaddedKey];
  if (rec?.unwatched) return false;
  if (rec?.completed) return true;
  return Boolean(ep.watched);
}

function getSeriesEpisodeProgressPct(item: NasMediaItem, ep: NasSeriesEpisode): number {
  if (isSeriesEpisodeWatched(item, ep)) return 100;
  const paddedKey = `S${String(Math.max(1, ep.season)).padStart(2, '0')}E${String(Math.max(0, ep.episode)).padStart(2, '0')}`;
  const unpaddedKey = `S${ep.season}E${ep.episode}`;
  const rec = item.episodeWatches?.[paddedKey] ?? item.episodeWatches?.[unpaddedKey];
  if (!rec || rec.unwatched || !rec.watchedMinutes || rec.watchedMinutes <= 0) return 0;
  const dur = Math.max(1, ep.durationMinutes || item.totalDurationMinutes || 42);
  return Math.min(99, Math.max(4, Math.round((rec.watchedMinutes / dur) * 100)));
}

function getEffectiveItemLastWatchedMs(item: NasMediaItem): number {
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

function getEffectiveItemLastWatchedIso(item: NasMediaItem): string | null {
  let bestIso: string | null = null;
  let maxMs = 0;
  const pushTs = (iso?: string | null) => {
    if (!iso) return;
    const parsed = Date.parse(iso);
    if (!Number.isNaN(parsed) && parsed > maxMs) {
      maxMs = parsed;
      bestIso = iso;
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
  return bestIso;
}

interface MediaLibraryViewProps {
  items: NasMediaItem[];
  loading: boolean;
  recommendations: DuckRecommendationData | null;
  recommendationsLoading: boolean;
  calendarReleases: CalendarRelease[];
  filmStarts?: FilmStartRelease[];
  calendarNotificationMode?: CalendarNotificationMode;
  calendarSeriesStartsScope?: CalendarNotificationScope;
  calendarNewEpisodesScope?: CalendarNotificationScope;
  onUpdateCalendarNotificationScopes?: (settings: CalendarNotificationSettings) => Promise<void>;
  filmNotificationMode?: FilmNotificationMode;
  homeSectionOrder?: HomeRowKey[];
  hiddenHomeSections?: HomeToggleKey[];
  showHomeCategoryTabs?: boolean;
  showHomeFilterSearch?: boolean;
  audioPlayerMode?: AudioPlayerMode;
  duckAssistantEnabled?: boolean;
  assistantAvatarUrl?: string;
  userFskLimit?: FskLevel;
  homeResetSignal?: number;
  savedCollections?: NasSavedCollection[];
  onRefreshRecommendations: () => void;
  onAskDuck: (query: string, mode?: AskDuckMode) => Promise<AskDuckResponse>;
  onSaveCollection?: (payload: {
    collectionType: AskDuckCollectionType;
    title: string;
    criteriaSummary: string;
    createdByPrompt: string;
    mediaIds: string[];
  }) => Promise<NasSavedCollection>;
  onDeleteCollection?: (collectionId: string) => Promise<void> | void;
  onBatchAddWatchlist?: (mediaIds: string[]) => Promise<number>;
  onStartPlaylist?: (playlistItems: NasMediaItem[]) => void;
  onOpenCalendar: () => void;
  onOpenFilmStarts?: () => void;
  onOpenAssistant: () => void;
  onOpenProfile?: () => void;
  onPlayItem: (item: NasMediaItem, episode?: NasSeriesEpisode) => void;
  onToggleWatchlist: (mediaId: string) => void;
  onAddToQueue: (item: NasMediaItem, episode?: NasSeriesEpisode) => void;
  onMarkWatchedState: (
    mediaId: string,
    scope: 'item' | 'season' | 'episode',
    watched: boolean,
    episode?: { season: number; episode: number },
    options?: MarkWatchedDateOptions
  ) => void;
  isAdmin?: boolean;
  onSelectExistingCover?: (mediaId: string, coverUrl: string) => Promise<void> | void;
  onRateMedia?: (mediaId: string, rating: MediaStarRating | null) => Promise<void> | void;
  onReportMediaError?: (payload: MediaErrorReportPayload) => Promise<void>;
  onUpdateMediaMetadata?: (mediaId: string, patch: Partial<NasMediaItem>) => Promise<void> | void;
  onEnrichMetadata?: () => void;
  enrichingMetadata?: boolean;
  onBatchEnrichSelectedMetadata?: (mediaIds: string[]) => Promise<{
    enrichedCount: number;
    checkedCount: number;
    totalSelected: number;
    tmdbConfigured: boolean;
  }>;
  batchEnrichingMetadata?: boolean;
  onRunNasScan?: () => void;
  scanningNas?: boolean;
  offlineDownloads?: Record<string, OfflineDownloadEntry>;
  offlineProgressMap?: Record<string, OfflineDownloadProgress>;
  onDownloadOffline?: (item: NasMediaItem, episode?: NasSeriesEpisode) => void;
  onDownloadSeasonOffline?: (item: NasMediaItem, season: number) => void;
  onPlayOffline?: (item: NasMediaItem, episode?: NasSeriesEpisode) => void;
  onDeleteOffline?: (downloadKey: string) => void;
  batterySaverReducePolling?: boolean;
  pendingDetailRequest?: { mediaId: string; season?: number; nonce: number } | null;
  onConsumePendingDetailRequest?: () => void;
  isDesign3?: boolean;
  isDesign4?: boolean;
  isDesign5?: boolean;
  design3CategoryColors?: Design3CategoryColors;
  design5Config?: Design5Config | null;
  design5CustomPalette?: CustomThemePalette | null;
  design5BlockedTiles?: Design5TileId[];
  design5AdminDefaultLayout?: Design5Config | null;
  onUpdateDesign5Config?: (next: Design5Config) => Promise<void> | void;
  userDisplayName?: string;
  offlineDownloadsCount?: number;
  onOpenDownloads?: () => void;
  onOpenStatistics?: () => void;
  onToggleNotifications?: () => void;
  unreadNotificationsCount?: number;
  pendingAskDuckRequest?: { query: string; triggerVoice?: boolean; nonce: number } | null;
  onConsumePendingAskDuckRequest?: () => void;
  musicPlaylists?: NasMusicPlaylist[];
  onCreateMusicPlaylist?: (name: string, initialMediaIds?: string[]) => Promise<void> | void;
  onDeleteMusicPlaylist?: (playlistId: string) => Promise<void> | void;
  onAddTrackToMusicPlaylist?: (playlistId: string, mediaId: string) => Promise<void> | void;
  onRemoveTrackFromMusicPlaylist?: (playlistId: string, mediaId: string) => Promise<void> | void;
  onPlayMusicPlaylist?: (playlist: NasMusicPlaylist) => void;
  onPrependPlayNext?: (item: NasMediaItem, episode?: NasSeriesEpisode) => void;
  favoritePhotoIds?: string[];
  onToggleFavoritePhoto?: (photoId: string) => void;
  photoSlideshowOptions?: PhotoSlideshowOptions | null;
  onCouplePhotoAlbumPlaylist?: (albumKey: string | null, musicItemId: string | null) => void;
  onStartPhotoSlideshow?: (
    images: NasMediaItem[],
    startIndex?: number,
    albumTitle?: string | null,
    musicItemId?: string | null
  ) => void;
  authToken?: string | null;
  onOpenTvQrInput?: (target: {
    fieldLabel: string;
    initialText?: string;
    onText: (text: string) => void;
    onSubmit?: () => void;
  }) => void;
  loadError?: unknown;
  onRetryLoad?: () => void;
  retryingLoad?: boolean;
  autoRetryStatus?: string | null;
  onReauth?: () => void;
  reduceMotion?: boolean;
}

type MediaRowKey = Exclude<
  HomeRowKey,
  'tv_spotlight' | 'ask_duck' | 'recommendations' | 'duck_radar' | 'quick_tiles'
>;
type CategoryKey = 'all' | MediaRowKey;
type SortOption =
  | 'alpha_asc'
  | 'alpha_desc'
  | 'year_desc'
  | 'year_asc'
  | 'recent_desc'
  | 'added_desc'
  | 'duration_desc';

const SORT_LABELS: Record<SortOption, string> = {
  alpha_asc: 'Alphabetisch (A–Z)',
  alpha_desc: 'Alphabetisch (Z–A)',
  year_desc: 'Erscheinungsjahr (Neueste zuerst)',
  year_asc: 'Erscheinungsjahr (Älteste zuerst)',
  recent_desc: 'Zuletzt angesehen',
  added_desc: 'Zuletzt hinzugefügt',
  duration_desc: 'Laufzeit (Längste zuerst)',
};

const getCardKindLabel = (kind: MediaKind): string => {
  switch (kind) {
    case 'movie':
      return 'Film';
    case 'series':
      return 'Serie';
    case 'image':
      return 'Bild';
    case 'music':
      return 'Musik';
    case 'video':
      return 'Video';
    case 'other':
      return 'Sonstiges';
  }
};

const hexToRgba = (hex: string, alpha: number): string => {
  const cleaned = hex.replace('#', '');
  if (!/^[0-9A-Fa-f]{6}$/.test(cleaned)) return `rgba(251, 191, 36, ${alpha})`;
  const r = parseInt(cleaned.slice(0, 2), 16);
  const g = parseInt(cleaned.slice(2, 4), 16);
  const b = parseInt(cleaned.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

const getContrastingIconColor = (hex: string): string => {
  const cleaned = hex.replace('#', '');
  if (!/^[0-9A-Fa-f]{6}$/.test(cleaned)) return '#0B0E14';
  const r = parseInt(cleaned.slice(0, 2), 16) / 255;
  const g = parseInt(cleaned.slice(2, 4), 16) / 255;
  const b = parseInt(cleaned.slice(4, 6), 16) / 255;
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.58 ? '#0B0E14' : '#FFFFFF';
};

function getCleanEpisodeSummary(summary?: string | null): string {
  if (!summary) return '';
  const trimmed = summary.trim();
  if (!trimmed || isPlaceholderEpisodeSummary(trimmed)) return '';
  return trimmed;
}

const NOOP_DESIGN5_CONFIG_UPDATE = () => {};
const EMPTY_STRING_SET: ReadonlySet<string> = new Set();

function getNextUnwatchedEpisodeForItem(item: NasMediaItem): NasSeriesEpisode | undefined {
  if (item.kind !== 'series' || !item.episodes?.length) return undefined;
  let best: NasSeriesEpisode | undefined;
  for (let i = 0; i < item.episodes.length; i++) {
    const ep = item.episodes[i];
    if (isSeriesEpisodeWatched(item, ep)) continue;
    if (
      !best ||
      ep.season < best.season ||
      (ep.season === best.season && ep.episode < best.episode)
    ) {
      best = ep;
    }
  }
  return best;
}

interface MediaPosterCardProps {
  item: NasMediaItem;
  compactWidth: boolean;
  isTvLayout?: boolean;
  compactTv?: boolean;
  largeDesign3Tv?: boolean;
  isDesign4?: boolean;
  prioritizeImage?: boolean;
  eagerImage?: boolean;
  mode: 'default' | 'continue';
  nextUnwatched?: NasSeriesEpisode;
  isRecentlyQueued: boolean;
  isRecentlyNext?: boolean;
  audioPlayerMode: AudioPlayerMode;
  selectionMode?: boolean;
  isSelected?: boolean;
  onToggleSelect?: (mediaId: string) => void;
  onOpenDetail: (mediaId: string, intent?: 'auto' | 'play' | 'episodes') => void;
  detailIntent?: 'auto' | 'play' | 'episodes';
  onPlayItem: (item: NasMediaItem, episode?: NasSeriesEpisode) => void;
  onToggleWatchlist: (mediaId: string) => void;
  isPhotoFavorite?: boolean;
  onToggleFavoritePhoto?: (photoId: string) => void;
  onQueueAdd: (item: NasMediaItem, episode?: NasSeriesEpisode) => void;
  onQueuePlayNext?: (item: NasMediaItem, episode?: NasSeriesEpisode) => void;
  onMarkWatchedState: (
    mediaId: string,
    scope: 'item' | 'episode',
    watched: boolean,
    episode?: { season: number; episode: number },
    options?: MarkWatchedDateOptions
  ) => void;
}

const MediaPosterCard = React.memo<MediaPosterCardProps>(
  ({
    item,
    compactWidth,
    isTvLayout = false,
    compactTv = false,
    largeDesign3Tv = false,
    isDesign4 = false,
    prioritizeImage = false,
    eagerImage = false,
    mode,
    nextUnwatched,
    isRecentlyQueued,
    isRecentlyNext = false,
    audioPlayerMode,
    selectionMode = false,
    isSelected = false,
    onToggleSelect,
    onOpenDetail,
    detailIntent = 'auto',
    onPlayItem,
    onToggleWatchlist,
    isPhotoFavorite = false,
    onToggleFavoritePhoto,
    onQueueAdd,
    onQueuePlayNext,
    onMarkWatchedState,
  }) => {
    const isStreamable =
      item.kind === 'movie' ||
      item.kind === 'series' ||
      item.kind === 'music' ||
      item.kind === 'video';
    const effectiveDur = Math.max(
      1,
      item.totalDurationMinutes || (item.kind === 'series' ? 42 : 90)
    );
    const isMovieCompleted =
      item.kind === 'movie' &&
      (Boolean(item.watchedWithoutDate) || item.watchedMinutes >= effectiveDur * 0.95);
    const isSeriesCompleted =
      item.kind === 'series' &&
      ((item.episodes &&
        item.episodes.length > 0 &&
        item.episodes.every((ep) => isSeriesEpisodeWatched(item, ep))) ||
        (Boolean(item.totalEpisodes) &&
          (item.episodesWatchedCount ?? 0) >= (item.totalEpisodes ?? 0)));
    const isFullyWatched = isMovieCompleted || isSeriesCompleted;
    const episodeContinuePct =
      nextUnwatched ? getSeriesEpisodeProgressPct(item, nextUnwatched) : 0;
    const pct = isFullyWatched
      ? 100
      : episodeContinuePct > 0
        ? episodeContinuePct
        : Math.min(100, Math.round((item.watchedMinutes / effectiveDur) * 100));
    const rawDesign4ThumbSrc =
      isDesign4 && mode === 'continue' && nextUnwatched?.screenshotUrl
        ? nextUnwatched.screenshotUrl
        : resolveEffectiveMediaCoverUrl(item);
    const design4ThumbSrc = resolveOptimalCoverUrl(
      rawDesign4ThumbSrc,
      isDesign4 || (isTvLayout && largeDesign3Tv) ? 'card' : 'thumb'
    );
    const episodeCount = item.episodes?.length ?? item.totalEpisodes ?? 0;

    const handleCardOpen = () => {
      if (selectionMode && onToggleSelect) {
        onToggleSelect(item.id);
        return;
      }
      if (mode === 'continue' && (nextUnwatched || item.kind === 'movie')) {
        onPlayItem(item, nextUnwatched);
      } else {
        onOpenDetail(item.id, detailIntent);
      }
    };

    return (
      <article
        className={`mc-card-perf group ${
          isDesign4 ? 'mc-d4-row-card rounded-2xl' : 'bg-[#121722] rounded-xl'
        } border ${isTvLayout ? '' : 'overflow-hidden '}flex flex-col justify-between transition-colors min-w-0 max-w-full ${
          selectionMode && isSelected
            ? 'border-amber-400 ring-2 ring-amber-400/60'
            : isDesign4
              ? 'border-[#322B56]/90'
              : 'border-slate-800/80 hover:border-amber-400/60'
        } ${
          compactWidth
            ? isTvLayout
              ? isDesign4
                ? 'w-[var(--app-tv-d4-card-w,18.5rem)] shrink-0 snap-start'
                : largeDesign3Tv
                  ? 'w-[var(--app-tv-d3-card-w,18rem)] shrink-0 snap-start'
                  : 'w-[var(--app-tv-card-w,11rem)] shrink-0 snap-start'
              : isDesign4
                ? 'w-64 sm:w-72 max-w-[82vw] shrink-0 snap-start'
                : 'w-44 sm:w-56 max-w-[75vw] shrink-0 snap-start'
            : 'w-full'
        }`}
      >
        <div
          role="button"
          tabIndex={0}
          data-dp-card-primary="true"
          aria-pressed={selectionMode ? isSelected : undefined}
          onClick={handleCardOpen}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ' || e.key === 'Select') {
              e.preventDefault();
              if (e.key === 'Enter' || e.key === 'Select') {
                emitEntenDpadActivity('enter', true);
              }
              handleCardOpen();
            }
          }}
          className={`cursor-pointer focus:outline-none ${isDesign4 ? 'rounded-2xl' : 'rounded-xl'}`}
        >
          <div
            data-preserve-dark="true"
            className={`relative ${isDesign4 ? 'aspect-video rounded-t-2xl' : 'aspect-[3/4] rounded-t-xl'} overflow-hidden bg-slate-900`}
          >
            <img
              src={design4ThumbSrc}
              alt={item.title}
              referrerPolicy="no-referrer"
              loading={prioritizeImage || eagerImage ? 'eager' : 'lazy'}
              fetchPriority={prioritizeImage ? 'high' : undefined}
              decoding="async"
              onLoad={item.kind === 'image' ? undefined : handleRetainedCoverLoad}
              onError={(e) => {
                if (
                  (item.kind === 'movie' || item.kind === 'series') &&
                  e.currentTarget.dataset.coverFallbackApplied !== '1'
                ) {
                  e.currentTarget.dataset.coverFallbackApplied = '1';
                  e.currentTarget.src = MISSING_MEDIA_COVER_URL;
                }
              }}
              className={`w-full h-full object-cover ${
                isTvLayout
                  ? selectionMode && isSelected
                    ? 'brightness-95'
                    : ''
                  : `transition-transform duration-300 ${
                      selectionMode && isSelected ? 'scale-[1.02] brightness-95' : 'group-hover:scale-[1.03]'
                    }`
              }`}
            />
            {(!isTvLayout || isDesign4) && (
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
            )}
            {isDesign4 && isFullyWatched && (
              <span className="mc-d4-watched-pill absolute top-2.5 left-2.5 z-10 px-2.5 py-0.5 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 shadow">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>Gesehen</span>
              </span>
            )}

            {selectionMode ? (
              <>
                <span
                  aria-hidden="true"
                  className={`absolute top-3 left-3 w-8 h-8 rounded-lg flex items-center justify-center border shadow-md transition-colors ${
                    isSelected
                      ? 'bg-amber-400 border-amber-300 text-slate-950'
                      : 'bg-black/75 border-white/30 text-transparent group-hover:border-amber-400/70'
                  }`}
                >
                  <Check className="w-4 h-4 stroke-[2.75]" />
                </span>
                {isSelected && (
                  <span className="absolute top-3 right-3 px-2 py-1 rounded-md bg-amber-400 text-slate-950 text-[10px] font-bold tracking-wide shadow">
                    Ausgewählt
                  </span>
                )}
              </>
            ) : isTvLayout ? (
              /* TV-Design: Sauberes Poster ohne kleine Maus-/Touch-Eckenbuttons; OK öffnet Details bzw. Fortsetzen */
              <>
                {isFullyWatched && (
                  <span
                    aria-label="Gesehen"
                    className="absolute top-2.5 left-2.5 w-7 h-7 rounded-lg bg-emerald-500 text-slate-950 flex items-center justify-center"
                  >
                    <Check className="w-4 h-4 stroke-[2.75]" />
                  </span>
                )}
                {item.kind === 'image' && isPhotoFavorite ? (
                  <span
                    aria-label="Bestes Bild (Favorit)"
                    className="absolute top-2.5 right-2.5 w-7 h-7 rounded-lg bg-amber-400 text-slate-950 flex items-center justify-center"
                  >
                    <Star className="w-4 h-4 fill-current" />
                  </span>
                ) : item.inWatchlist ? (
                  <span
                    aria-label="Auf der Watchlist"
                    className="absolute top-2.5 right-2.5 w-7 h-7 rounded-lg bg-amber-400 text-slate-950 flex items-center justify-center"
                  >
                    <Bookmark className="w-4 h-4 fill-current" />
                  </span>
                ) : null}
                {mode === 'continue' && nextUnwatched ? (
                  <span className="absolute bottom-3 left-3 px-2 py-0.5 rounded bg-black/85 border border-amber-400/50 text-[11px] font-mono font-semibold text-amber-300 tabular-nums">
                    S{String(nextUnwatched.season).padStart(2, '0')}E
                    {String(nextUnwatched.episode).padStart(2, '0')}
                  </span>
                ) : mode === 'continue' && item.kind === 'movie' ? (
                  <span className="absolute bottom-3 left-3 px-2 py-0.5 rounded bg-black/85 border border-amber-400/50 text-[11px] font-mono font-semibold text-amber-300 tabular-nums">
                    Film · {Math.max(1, pct)}%
                  </span>
                ) : null}
              </>
            ) : (
              <>

            {item.kind === 'image' && onToggleFavoritePhoto && (
              <div
                className={`absolute ${
                  compactTv ? 'top-2 left-2' : 'top-3 left-3'
                } flex items-center`}
              >
                <button
                  type="button"
                  data-dp-skip-browse="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleFavoritePhoto(item.id);
                  }}
                  aria-pressed={isPhotoFavorite}
                  aria-label={
                    isPhotoFavorite
                      ? `${item.title} aus Foto-Favoriten entfernen`
                      : `${item.title} als bestes Bild markieren`
                  }
                  title={
                    isPhotoFavorite
                      ? 'Aus den besten Bildern entfernen'
                      : 'Als bestes Bild (Favorit) markieren'
                  }
                  className={`${
                    compactTv ? 'w-8 h-8' : 'w-9 h-9'
                  } rounded-full flex items-center justify-center border transition-colors shadow-md ${
                    isPhotoFavorite
                      ? 'bg-amber-400 border-amber-300 text-slate-950 hover:bg-amber-300'
                      : 'bg-black/75 border-white/15 text-slate-200 hover:text-amber-300 hover:border-amber-400/60'
                  }`}
                >
                  <Star className={`w-4 h-4 ${isPhotoFavorite ? 'fill-current' : ''}`} />
                </button>
              </div>
            )}

            {isStreamable && (
              <div
                className={`absolute ${
                  compactTv ? 'top-2 left-2' : 'top-3 left-3'
                } flex items-center gap-1.5`}
              >
                <button
                  type="button"
                  data-dp-skip-browse="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    onQueueAdd(item, nextUnwatched);
                  }}
                  aria-label={`${item.title} zur Warteschlange hinzufügen`}
                  title="Zur Warteschlange hinzufügen"
                  className={`${
                    compactTv ? 'w-8 h-8' : 'w-9 h-9'
                  } rounded-full flex items-center justify-center border transition-colors shadow-md ${
                    isRecentlyQueued
                      ? 'bg-emerald-500 border-emerald-400 text-slate-950'
                      : 'bg-black/75 border-white/15 text-slate-200 hover:text-amber-300 hover:border-amber-400/60'
                  }`}
                >
                  {isRecentlyQueued ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <ListPlus className="w-4 h-4" />
                  )}
                </button>
                {item.kind === 'music' && onQueuePlayNext && (
                  <button
                    type="button"
                    data-dp-skip-browse="true"
                    onClick={(e) => {
                      e.stopPropagation();
                      onQueuePlayNext(item, nextUnwatched);
                    }}
                    aria-label={`${item.title} als Nächstes abspielen`}
                    title="Als Nächstes abspielen"
                    className={`${
                      compactTv ? 'w-8 h-8' : 'w-9 h-9'
                    } rounded-full flex items-center justify-center border transition-colors shadow-md ${
                      isRecentlyNext
                        ? 'bg-emerald-500 border-emerald-400 text-slate-950'
                        : 'bg-black/75 border-white/15 text-amber-300 hover:bg-amber-400 hover:text-slate-950 hover:border-amber-300'
                    }`}
                  >
                    {isRecentlyNext ? (
                      <Check className="w-4 h-4" />
                    ) : (
                      <SkipForward className="w-4 h-4" />
                    )}
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              data-dp-skip-browse="true"
              onClick={(e) => {
                e.stopPropagation();
                onToggleWatchlist(item.id);
              }}
              aria-pressed={Boolean(item.inWatchlist)}
              aria-label={
                item.inWatchlist
                  ? `${item.title} von der Watchlist entfernen`
                  : `${item.title} zur Watchlist hinzufügen`
              }
              title={
                item.inWatchlist
                  ? 'Von Watchlist entfernen'
                  : 'Auf Watchlist setzen (später ansehen)'
              }
              className={`absolute ${
                compactTv ? 'top-2 right-2 w-8 h-8' : 'top-3 right-3 w-9 h-9'
              } rounded-full flex items-center justify-center border transition-colors shadow-md ${
                item.inWatchlist
                  ? 'bg-amber-400 border-amber-300 text-slate-950 hover:bg-amber-300'
                  : 'bg-black/75 border-white/15 text-slate-200 hover:text-amber-300 hover:border-amber-400/60'
              }`}
            >
              <Bookmark className={`w-4 h-4 ${item.inWatchlist ? 'fill-current' : ''}`} />
            </button>

            {isStreamable &&
            (Boolean(item.lastWatchedAt) ||
              Boolean(item.watchedWithoutDate) ||
              item.watchedMinutes > 0 ||
              item.episodesWatchedCount > 0 ||
              (item.watchedExternalSeasons?.length ?? 0) > 0) ? (
              <button
                type="button"
                data-dp-skip-browse="true"
                onClick={(e) => {
                  e.stopPropagation();
                  onMarkWatchedState(item.id, 'item', false);
                }}
                aria-label={`${item.title} als ungesehen markieren`}
                title={
                  item.kind === 'series'
                    ? 'Ganze Serie als ungesehen markieren'
                    : 'Als ungesehen markieren'
                }
                className={`absolute ${
                  compactTv ? 'bottom-2.5 left-2 w-8 h-8' : 'bottom-3.5 left-3 w-9 h-9'
                } rounded-full bg-black/75 border border-white/15 text-slate-200 hover:text-amber-300 hover:border-amber-400/60 flex items-center justify-center shadow-md transition-colors`}
              >
                <EyeOff className="w-4 h-4" />
              </button>
            ) : (
              (item.kind === 'movie' || item.kind === 'series') && (
                <button
                  type="button"
                  data-dp-skip-browse="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    onMarkWatchedState(item.id, 'item', true);
                  }}
                  aria-label={`${item.title} als gesehen markieren`}
                  title={
                    item.kind === 'series'
                      ? 'Ganze Serie als gesehen markieren'
                      : 'Als gesehen markieren'
                  }
                  className={`absolute ${
                    compactTv ? 'bottom-2.5 left-2 w-8 h-8' : 'bottom-3.5 left-3 w-9 h-9'
                  } rounded-full bg-black/75 border border-white/15 text-slate-200 hover:text-emerald-300 hover:border-emerald-400/60 flex items-center justify-center shadow-md transition-colors`}
                >
                  <Eye className="w-4 h-4" />
                </button>
              )
            )}

            {isStreamable ? (
              <button
                type="button"
                data-dp-skip-browse="true"
                onClick={(e) => {
                  e.stopPropagation();
                  onPlayItem(item, nextUnwatched);
                }}
                aria-label={
                  nextUnwatched
                    ? `${item.title} S${String(nextUnwatched.season).padStart(2, '0')}E${String(
                        nextUnwatched.episode
                      ).padStart(2, '0')} abspielen`
                    : item.kind === 'music' && audioPlayerMode === 'external'
                      ? `${item.title} im externen Player öffnen`
                      : `${item.title} abspielen`
                }
                title={
                  item.kind === 'music' && audioPlayerMode === 'external'
                    ? 'Im externen Audio-Player öffnen'
                    : 'Abspielen'
                }
                className={`absolute ${
                  compactTv ? 'bottom-2.5 right-2.5 w-9 h-9' : 'bottom-3.5 right-3.5 w-10 h-10'
                } rounded-full bg-amber-400 hover:bg-amber-300 text-slate-950 flex items-center justify-center shadow-lg transition-transform duration-200 group-hover:scale-105`}
              >
                <Play className="w-4 h-4 fill-current ml-0.5" />
              </button>
            ) : (
              <button
                type="button"
                data-dp-skip-browse="true"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenDetail(item.id);
                }}
                aria-label={`${item.title} öffnen`}
                title="Datei auf dem NAS ansehen"
                className={`absolute ${
                  compactTv ? 'bottom-2.5 right-2.5 w-9 h-9' : 'bottom-3.5 right-3.5 w-10 h-10'
                } rounded-full bg-amber-400 hover:bg-amber-300 text-slate-950 flex items-center justify-center shadow-lg transition-transform duration-200 group-hover:scale-105`}
              >
                <Eye className="w-4 h-4" />
              </button>
            )}
              </>
            )}

            {isStreamable && (item.watchedMinutes > 0 || pct > 0 || isFullyWatched) && (
              <div
                className={`absolute bottom-0 inset-x-0 ${
                  isTvLayout ? 'h-1.5' : 'h-1'
                } ${isDesign4 ? 'bg-[#090714]/85' : 'bg-slate-800'}`}
              >
                <div
                  className={
                    isDesign4
                      ? 'h-full transition-all'
                      : `h-full ${isFullyWatched ? 'bg-emerald-400' : 'bg-amber-400'}`
                  }
                  style={{
                    width: `${isFullyWatched ? 100 : Math.max(4, pct)}%`,
                    ...(isDesign4
                      ? {
                          backgroundColor: isFullyWatched
                            ? 'var(--mc-d4-watched)'
                            : 'var(--mc-d4-accent)',
                        }
                      : {}),
                  }}
                />
              </div>
            )}
          </div>

          <div
            className={`${
              largeDesign3Tv
                ? 'p-4'
                : isTvLayout
                  ? compactTv
                    ? 'p-3'
                    : 'p-4'
                  : compactTv
                    ? 'p-2.5'
                    : 'p-3 sm:p-3.5'
            } min-w-0`}
          >
            <h3
              className={`font-display ${
                largeDesign3Tv
                  ? compactTv
                    ? 'text-sm lg:text-base'
                    : 'text-base lg:text-lg'
                  : isTvLayout
                    ? compactTv
                      ? 'text-sm'
                      : 'text-base'
                    : compactTv
                      ? 'text-xs sm:text-sm'
                      : 'text-sm'
              } font-semibold text-white group-hover:text-amber-300 transition-colors truncate`}
            >
              {item.title}
            </h3>
            <div
              className={`flex items-center gap-1.5 ${
                largeDesign3Tv
                  ? compactTv
                    ? 'text-[11px] lg:text-xs mt-1'
                    : 'text-xs lg:text-sm mt-1.5'
                  : isTvLayout
                    ? 'text-xs mt-1.5'
                    : compactTv
                      ? 'text-[11px] mt-0.5'
                      : 'text-xs mt-1'
              } text-slate-400 min-w-0 overflow-hidden`}
            >
              <span className="shrink-0">{getCardKindLabel(item.kind)}</span>
              <span aria-hidden="true" className="shrink-0">·</span>
              <span className="tabular-nums shrink-0">{item.year}</span>
              {(item.kind === 'movie' || item.kind === 'series') && item.fsk !== undefined && (
                <>
                  <span aria-hidden="true" className="shrink-0">·</span>
                  <span className="tabular-nums text-slate-300 shrink-0">FSK {item.fsk}</span>
                </>
              )}
              <span aria-hidden="true" className="shrink-0">·</span>
              <span className="truncate min-w-0">{item.genre}</span>
            </div>

            {mode === 'continue' && nextUnwatched ? (
              (() => {
                const cleanNextSummary = getCleanEpisodeSummary(nextUnwatched.summary);
                return (
                  <div className={`${compactTv ? 'mt-1' : 'mt-2'} space-y-1 min-w-0`}>
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <p
                        className={`${
                          compactTv ? 'text-[11px]' : 'text-xs'
                        } text-amber-300 font-medium truncate tabular-nums`}
                      >
                        Folge S{String(nextUnwatched.season).padStart(2, '0')}E
                        {String(nextUnwatched.episode).padStart(2, '0')} · {nextUnwatched.title}
                      </p>
                      {!isTvLayout && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenDetail(item.id);
                          }}
                          className="text-[11px] text-slate-400 hover:text-white underline shrink-0"
                        >
                          Details
                        </button>
                      )}
                    </div>
                    {cleanNextSummary && (
                      <p className="text-[11px] text-slate-300 leading-snug line-clamp-2 break-words [overflow-wrap:anywhere]">
                        {cleanNextSummary}
                      </p>
                    )}
                  </div>
                );
              })()
            ) : mode === 'continue' && item.kind === 'movie' ? (
              <div className={`${compactTv ? 'mt-1' : 'mt-2'} space-y-1 min-w-0`}>
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <p
                    className={`${
                      compactTv ? 'text-[11px]' : 'text-xs'
                    } text-amber-300 font-medium truncate tabular-nums`}
                  >
                    Film · {item.watchedMinutes} / {effectiveDur} Min. (noch{' '}
                    {Math.max(1, effectiveDur - item.watchedMinutes)} Min.)
                  </p>
                  {!isTvLayout && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenDetail(item.id);
                      }}
                      className="text-[11px] text-slate-400 hover:text-white underline shrink-0"
                    >
                      Details
                    </button>
                  )}
                </div>
                {item.synopsis && (
                  <p className="text-[11px] text-slate-300 leading-snug line-clamp-2 break-words [overflow-wrap:anywhere]">
                    {item.synopsis}
                  </p>
                )}
              </div>
            ) : item.kind === 'series' ? (() => {
              let seasonCount = 1;
              if (item.episodes && item.episodes.length > 0) {
                let firstSeason = item.episodes[0].season;
                let hasMultiple = false;
                for (let i = 1; i < item.episodes.length; i++) {
                  if (item.episodes[i].season !== firstSeason) {
                    hasMultiple = true;
                    break;
                  }
                }
                if (hasMultiple) {
                  const seenSeasons = new Set<number>();
                  for (let i = 0; i < item.episodes.length; i++) {
                    seenSeasons.add(item.episodes[i].season);
                  }
                  seasonCount = seenSeasons.size;
                }
              }
              return (
                <p className="text-xs text-amber-300 mt-2 font-medium truncate tabular-nums">
                  {seasonCount} {seasonCount === 1 ? 'Staffel' : 'Staffeln'} · {episodeCount}{' '}
                  Folgen auf NAS
                  {item.seriesStatus === 'canceled' && (
                    <span className="text-rose-400 font-semibold"> · Eingestellt</span>
                  )}
                  {item.seriesStatus === 'ended' && (
                    <span className="text-sky-300 font-semibold"> · Beendet</span>
                  )}
                </p>
              );
            })() : item.kind === 'image' || item.kind === 'other' ? (
              <p className="text-xs text-slate-400 mt-2 truncate tabular-nums">
                {item.fileFormat ?? (item.kind === 'image' ? 'Bilddatei' : 'Datei')}
                {item.fileSize ? ` · ${item.fileSize}` : ''}
              </p>
            ) : (
              <p className="text-xs text-slate-400 mt-2 truncate tabular-nums">
                {item.totalDurationMinutes} Min.
                {item.fileFormat ? ` · ${item.fileFormat}` : ''}
              </p>
            )}
            {(item.kind === 'movie' || item.kind === 'series') &&
              normalizeMediaStarRating(item.userRating) !== null && (
                <p
                  className={`mt-1.5 text-[11px] font-medium flex items-center gap-1 tabular-nums ${
                    item.userRating === 0 ? 'text-rose-300' : 'text-amber-300'
                  }`}
                >
                  <Star
                    className={`w-3 h-3 shrink-0 ${
                      (item.userRating ?? 0) > 0 ? 'fill-current text-amber-400' : 'text-rose-400'
                    }`}
                  />
                  <span>Bewertung: {item.userRating}/3 Sterne</span>
                </p>
              )}
          </div>
        </div>
      </article>
    );
  }
);
MediaPosterCard.displayName = 'MediaPosterCard';

interface Design3ContinueCardProps {
  item: NasMediaItem;
  nextUnwatched?: NasSeriesEpisode;
  isD3TvRow: boolean;
  isTv: boolean;
  isCompactTv: boolean;
  prioritizeImage: boolean;
  eagerImage?: boolean;
  onPlayItem: (item: NasMediaItem, episode?: NasSeriesEpisode) => void;
  onOpenDetail: (mediaId: string, intent?: 'auto' | 'play' | 'episodes') => void;
}

const Design3ContinueCard = React.memo<Design3ContinueCardProps>(
  ({
    item,
    nextUnwatched,
    isD3TvRow,
    isTv,
    isCompactTv,
    prioritizeImage,
    eagerImage = false,
    onPlayItem,
    onOpenDetail,
  }) => {
    const epTotal = item.episodes?.length ?? item.totalEpisodes ?? 0;
    const epWatched = item.episodes
      ? item.episodes.filter((ep) => isSeriesEpisodeWatched(item, ep)).length
      : item.episodesWatchedCount;
    const remainingCount = Math.max(0, epTotal - epWatched);
    const effectiveItemDur = Math.max(
      1,
      item.totalDurationMinutes || (item.kind === 'series' ? 42 : 90)
    );
    const nextEpPaddedKey = nextUnwatched
      ? `S${String(Math.max(1, nextUnwatched.season)).padStart(2, '0')}E${String(Math.max(0, nextUnwatched.episode)).padStart(2, '0')}`
      : null;
    const nextEpUnpaddedKey = nextUnwatched
      ? `S${nextUnwatched.season}E${nextUnwatched.episode}`
      : null;
    const nextEpWatch =
      (nextEpPaddedKey ? item.episodeWatches?.[nextEpPaddedKey] : undefined) ??
      (nextEpUnpaddedKey ? item.episodeWatches?.[nextEpUnpaddedKey] : undefined);
    const nextEpPartialMin =
      nextEpWatch && !nextEpWatch.unwatched && !nextEpWatch.completed
        ? (nextEpWatch.watchedMinutes ?? 0)
        : 0;
    const pct =
      item.kind === 'series'
        ? nextEpPartialMin > 0
          ? Math.min(99, Math.max(1, Math.round((nextEpPartialMin / effectiveItemDur) * 100)))
          : epTotal > 0
            ? Math.min(99, Math.round((epWatched / epTotal) * 100))
            : 0
        : item.watchedMinutes > 0
          ? Math.min(99, Math.max(1, Math.round((item.watchedMinutes / effectiveItemDur) * 100)))
          : 0;
    const cleanNextSummary = getCleanEpisodeSummary(nextUnwatched?.summary);
    const movieContinueSummary = !nextUnwatched && item.kind === 'movie' ? item.synopsis : '';
    const thumbSrc = resolveOptimalCoverUrl(
      nextUnwatched?.screenshotUrl || resolveEffectiveMediaCoverUrl(item),
      isD3TvRow || isTv ? 'card' : 'thumb'
    );

    return (
      <article
        className={`mc-card-perf group ${
          isD3TvRow
            ? 'w-[var(--app-tv-d3-continue-w,26rem)]'
            : isTv
              ? 'w-[calc(var(--app-tv-card-w,12rem)*1.38)]'
              : 'w-64 sm:w-72'
        } shrink-0 snap-start rounded-xl bg-[#121622] border border-slate-800/85 hover:border-amber-400/65 overflow-hidden flex flex-col justify-between transition-colors`}
      >
        <div
          role="button"
          tabIndex={0}
          data-dp-card-primary="true"
          onClick={() => onPlayItem(item, nextUnwatched)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ' || e.key === 'Select') {
              e.preventDefault();
              onPlayItem(item, nextUnwatched);
            }
          }}
          className="cursor-pointer focus:outline-none"
        >
          <div
            data-preserve-dark="true"
            className="relative aspect-video overflow-hidden bg-slate-900"
          >
            <img
              src={thumbSrc}
              alt={item.title}
              referrerPolicy="no-referrer"
              loading={prioritizeImage || eagerImage ? 'eager' : 'lazy'}
              fetchPriority={prioritizeImage ? 'high' : undefined}
              decoding="async"
              onLoad={handleRetainedCoverLoad}
              onError={(e) => {
                if (e.currentTarget.dataset.coverFallbackApplied !== '1') {
                  e.currentTarget.dataset.coverFallbackApplied = '1';
                  e.currentTarget.src = resolveEffectiveMediaCoverUrl(item);
                }
              }}
              className={`w-full h-full object-cover ${
                isTv ? '' : 'group-hover:scale-[1.03] transition-transform duration-300'
              }`}
            />
            {!isTv && (
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />
            )}
            {nextUnwatched ? (
              <span
                className={`absolute top-3 right-3 px-2.5 py-1 rounded ${
                  isTv ? 'bg-[#07090E]' : 'bg-black/80'
                } border border-white/15 text-xs font-mono font-semibold text-white tabular-nums`}
              >
                S{nextUnwatched.season} E{nextUnwatched.episode}
              </span>
            ) : item.kind === 'movie' ? (
              <span
                className={`absolute top-3 right-3 px-2.5 py-1 rounded ${
                  isTv ? 'bg-[#07090E]' : 'bg-black/80'
                } border border-amber-400/35 text-xs font-mono font-semibold text-amber-300 tabular-nums`}
              >
                Film · {pct} %
              </span>
            ) : null}
            <span
              className={`absolute bottom-3 right-3 ${
                isD3TvRow ? 'w-11 h-11' : 'w-8 h-8'
              } rounded-full bg-amber-400 text-slate-950 flex items-center justify-center ${
                isTv ? '' : 'shadow-md group-hover:scale-105 transition-transform'
              }`}
            >
              <Play className={`${isD3TvRow ? 'w-5 h-5' : 'w-3.5 h-3.5'} fill-current ml-0.5`} />
            </span>
            <div className="absolute bottom-0 inset-x-0 h-1.5 bg-slate-800">
              <div
                className="h-full bg-amber-400"
                style={{ width: `${Math.max(4, pct)}%` }}
              />
            </div>
          </div>

          <div
            className={`${
              isD3TvRow ? (isCompactTv ? 'p-3 space-y-1' : 'p-4 space-y-1.5') : 'p-3 space-y-1'
            } min-w-0`}
          >
            <div className="flex items-center justify-between gap-2 min-w-0">
              <h4
                className={`font-display ${
                  isD3TvRow
                    ? isCompactTv
                      ? 'text-sm lg:text-base'
                      : 'text-base lg:text-lg'
                    : 'text-sm'
                } font-bold text-white group-hover:text-amber-300 truncate transition-colors`}
              >
                {item.title}
              </h4>
              <span
                className={`${
                  isD3TvRow ? 'text-xs lg:text-sm' : 'text-[11px]'
                } font-mono text-amber-300 tabular-nums shrink-0`}
              >
                {pct > 0 ? `${pct} %` : item.kind === 'series' ? `Noch ${remainingCount}` : 'Fortsetzen'}
              </span>
            </div>
            {nextUnwatched ? (
              <div className="flex items-center justify-between gap-2 min-w-0">
                <p
                  className={`${
                    isD3TvRow ? 'text-xs lg:text-sm' : 'text-[11px]'
                  } text-slate-300 truncate tabular-nums`}
                >
                  S{String(nextUnwatched.season).padStart(2, '0')}E
                  {String(nextUnwatched.episode).padStart(2, '0')} · {nextUnwatched.title}
                </p>
                {!isTv && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenDetail(item.id, 'play');
                    }}
                    className="text-xs text-amber-300 hover:text-amber-200 underline shrink-0"
                  >
                    Details
                  </button>
                )}
              </div>
            ) : item.kind === 'movie' ? (
              <div className="flex items-center justify-between gap-2 min-w-0">
                <p
                  className={`${
                    isD3TvRow ? 'text-xs lg:text-sm' : 'text-[11px]'
                  } text-slate-300 truncate tabular-nums`}
                >
                  Film · {item.watchedMinutes} / {effectiveItemDur} Min. · Noch{' '}
                  {Math.max(1, effectiveItemDur - item.watchedMinutes)} Min.
                </p>
                {!isTv && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenDetail(item.id, 'play');
                    }}
                    className="text-xs text-amber-300 hover:text-amber-200 underline shrink-0"
                  >
                    Details
                  </button>
                )}
              </div>
            ) : null}
            {(cleanNextSummary || movieContinueSummary) && (
              <p className={`${isD3TvRow ? 'text-xs' : 'text-[11px]'} text-slate-400 line-clamp-1`}>
                {cleanNextSummary || movieContinueSummary}
              </p>
            )}
          </div>
        </div>
      </article>
    );
  }
);
Design3ContinueCard.displayName = 'Design3ContinueCard';

interface HomeMediaRowSectionData {
  key: MediaRowKey;
  label: string;
  shortLabel: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  rowItems: NasMediaItem[];
}

interface HomeMediaRowSectionProps {
  row: HomeMediaRowSectionData;
  initialLimit: number;
  onRowLimitChange: (rowKey: MediaRowKey, nextLimit: number) => void;
  isTv: boolean;
  isCompactTv: boolean;
  isDesign3: boolean;
  isDesign4: boolean;
  isFirstSection: boolean;
  hasTopHomeControls: boolean;
  isAboveFoldMediaRow: boolean;
  eagerWave2?: boolean;
  rowColorHex: string;
  audioPlayerMode: AudioPlayerMode;
  isAdminSelectionMode: boolean;
  selectedBatchIds: ReadonlySet<string>;
  favoritePhotoSet: ReadonlySet<string>;
  recentlyQueuedKey: string | null;
  recentlyNextKey: string | null;
  onOpenCategory: (nextCategory: CategoryKey) => void;
  onToggleSelect: (mediaId: string) => void;
  onOpenDetail: (mediaId: string, intent?: 'auto' | 'play' | 'episodes') => void;
  onPlayItem: (item: NasMediaItem, episode?: NasSeriesEpisode) => void;
  onToggleWatchlist: (mediaId: string) => void;
  onToggleFavoritePhoto?: (photoId: string) => void;
  onQueueAdd: (item: NasMediaItem, episode?: NasSeriesEpisode) => void;
  onQueuePlayNext?: (item: NasMediaItem, episode?: NasSeriesEpisode) => void;
  onMarkWatchedState: (
    mediaId: string,
    scope: 'item' | 'episode',
    watched: boolean,
    episode?: { season: number; episode: number }
  ) => void;
  onStartPhotoSlideshow?: (
    images: NasMediaItem[],
    startIndex?: number,
    albumTitle?: string | null,
    musicItemId?: string | null
  ) => void;
  design3RowTrackRefs: React.RefObject<Record<string, HTMLDivElement | null>>;
  onScrollHorizontalTrackBy: (
    track: HTMLDivElement | null,
    dir: -1 | 1,
    rowKey?: MediaRowKey,
    totalCount?: number,
    expandRow?: (minNeeded: number) => void
  ) => void;
}

const HomeMediaRowSection = React.memo<HomeMediaRowSectionProps>(
  ({
    row,
    initialLimit,
    onRowLimitChange,
    isTv,
    isCompactTv,
    isDesign3,
    isDesign4,
    isFirstSection,
    hasTopHomeControls,
    isAboveFoldMediaRow,
    eagerWave2 = false,
    rowColorHex,
    audioPlayerMode,
    isAdminSelectionMode,
    selectedBatchIds,
    favoritePhotoSet,
    recentlyQueuedKey,
    recentlyNextKey,
    onOpenCategory,
    onToggleSelect,
    onOpenDetail,
    onPlayItem,
    onToggleWatchlist,
    onToggleFavoritePhoto,
    onQueueAdd,
    onQueuePlayNext,
    onMarkWatchedState,
    onStartPhotoSlideshow,
    design3RowTrackRefs,
    onScrollHorizontalTrackBy,
  }) => {
    const [rowLimit, setRowLimit] = useState<number>(() => initialLimit);
    const expandRafRef = useRef<number | null>(null);
    const expandTimerRef = useRef<number | null>(null);

    useEffect(() => {
      return () => {
        if (expandRafRef.current !== null) {
          window.cancelAnimationFrame(expandRafRef.current);
          expandRafRef.current = null;
        }
        if (expandTimerRef.current !== null) {
          window.clearTimeout(expandTimerRef.current);
          expandTimerRef.current = null;
        }
      };
    }, []);

    const expandLocalRowLimit = useCallback(
      (minNeeded: number) => {
        setRowLimit((prev) => {
          if (minNeeded <= prev || prev >= row.rowItems.length) return prev;
          const next = Math.min(
            row.rowItems.length,
            Math.max(prev + (isTv ? 6 : 16), minNeeded)
          );
          if (next === prev) return prev;
          onRowLimitChange(row.key, next);
          return next;
        });
      },
      [isTv, onRowLimitChange, row.key, row.rowItems.length]
    );

    const visibleRowItems = useMemo(
      () => (row.rowItems.length > rowLimit ? row.rowItems.slice(0, rowLimit) : row.rowItems),
      [row.rowItems, rowLimit]
    );

    const handleTrackFocusCapture = useCallback(
      (ev: React.FocusEvent<HTMLDivElement>) => {
        if (!isTv || visibleRowItems.length >= row.rowItems.length) {
          return;
        }
        const art = (ev.target as HTMLElement | null)?.closest('article');
        if (!art) return;
        let remaining = 0;
        let sib = art.nextElementSibling;
        while (sib && remaining < 3) {
          if (sib.tagName === 'ARTICLE') remaining++;
          sib = sib.nextElementSibling;
        }
        if (remaining < 3) {
          const nextLimit = visibleRowItems.length + 6;
          if (expandTimerRef.current !== null) {
            window.clearTimeout(expandTimerRef.current);
            expandTimerRef.current = null;
          }
          if (remaining === 0) {
            if (expandRafRef.current === null) {
              expandRafRef.current = window.requestAnimationFrame(() => {
                expandRafRef.current = null;
                startTransition(() => {
                  expandLocalRowLimit(nextLimit);
                });
              });
            }
          } else if (expandRafRef.current === null) {
            const scheduleIdleExpand = () => {
              expandTimerRef.current = window.setTimeout(() => {
                expandTimerRef.current = null;
                if (isTv && isTvRemoteBusy(280)) {
                  scheduleIdleExpand();
                  return;
                }
                startTransition(() => {
                  expandLocalRowLimit(nextLimit);
                });
              }, 160);
            };
            scheduleIdleExpand();
          }
        }
      },
      [isTv, visibleRowItems.length, row.rowItems.length, expandLocalRowLimit]
    );

    const handleTrackScroll = useCallback(
      (ev: React.UIEvent<HTMLDivElement>) => {
        if (isTv || visibleRowItems.length >= row.rowItems.length) {
          return;
        }
        const track = ev.currentTarget;
        if (track.scrollWidth - track.clientWidth - track.scrollLeft < 520) {
          startTransition(() => {
            expandLocalRowLimit(visibleRowItems.length + 16);
          });
        }
      },
      [isTv, visibleRowItems.length, row.rowItems.length, expandLocalRowLimit]
    );

    const wrapStage = (node: React.ReactNode, stageKey: string): React.ReactNode => {
      if (!isTv || isDesign4) return node;
      const minHeightClass = isFirstSection
        ? hasTopHomeControls
          ? 'min-h-[var(--app-tv-first-controls-section-h)]'
          : 'min-h-[var(--app-tv-first-section-h)]'
        : 'min-h-[var(--app-tv-section-h)]';
      return (
        <div
          key={stageKey}
          data-dp-tv-stage="true"
          className={`${minHeightClass} flex flex-col justify-center`}
        >
          {node}
        </div>
      );
    };

    const Icon = row.icon;
    const renderCards = (
      mode: 'default' | 'continue',
      detailIntent: 'auto' | 'play' | 'episodes',
      largeDesign3Tv: boolean
    ) =>
      visibleRowItems.map((item, cardIdx) => {
        const nextUnwatched =
          mode === 'continue' ? getNextUnwatchedEpisodeForItem(item) : undefined;
        const queuedKey = nextUnwatched
          ? `${item.id}-S${nextUnwatched.season}E${nextUnwatched.episode}`
          : item.id;
        return (
          <MediaPosterCard
            key={`${mode}-${item.id}`}
            item={item}
            compactWidth={true}
            isTvLayout={isTv}
            compactTv={isCompactTv}
            largeDesign3Tv={largeDesign3Tv}
            isDesign4={isDesign4}
            prioritizeImage={isAboveFoldMediaRow && cardIdx < (isTv ? 4 : 6)}
            eagerImage={
              (isAboveFoldMediaRow && cardIdx < (isTv ? 4 : 6)) ||
              (eagerWave2 && cardIdx < (isTv ? 6 : 8))
            }
            mode={mode}
            nextUnwatched={nextUnwatched}
            isRecentlyQueued={recentlyQueuedKey === queuedKey}
            isRecentlyNext={recentlyNextKey === queuedKey}
            audioPlayerMode={audioPlayerMode}
            selectionMode={isAdminSelectionMode}
            isSelected={isAdminSelectionMode && selectedBatchIds.has(item.id)}
            onToggleSelect={onToggleSelect}
            onOpenDetail={onOpenDetail}
            detailIntent={detailIntent}
            onPlayItem={onPlayItem}
            onToggleWatchlist={onToggleWatchlist}
            isPhotoFavorite={item.kind === 'image' && favoritePhotoSet.has(item.id)}
            onToggleFavoritePhoto={onToggleFavoritePhoto}
            onQueueAdd={onQueueAdd}
            onQueuePlayNext={onQueuePlayNext}
            onMarkWatchedState={onMarkWatchedState}
          />
        );
      });

    if (isDesign4) {
      return (
        <section
          data-dp-home-section="true"
          className={isTv ? 'space-y-3' : 'space-y-2.5'}
        >
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              data-dp-row-opener="true"
              onClick={() => onOpenCategory(row.key)}
              className="flex items-center gap-3 text-left group min-w-0"
            >
              <span className="w-9 h-9 rounded-xl bg-[#251F3D] border border-[var(--mc-d4-accent)]/40 text-[var(--mc-d4-accent)] flex items-center justify-center shrink-0">
                <Icon className="w-4 h-4" />
              </span>
              <h3 className="font-display text-lg sm:text-xl font-bold text-white truncate">
                {row.label}
              </h3>
              <span className="text-xs font-mono text-[#B3B0CC] tabular-nums shrink-0">
                ({row.rowItems.length})
              </span>
            </button>

            <div className="flex items-center gap-2 shrink-0">
              {row.key === 'image' && row.rowItems.length > 0 && onStartPhotoSlideshow && (
                <button
                  type="button"
                  onClick={() => onStartPhotoSlideshow(row.rowItems, 0)}
                  className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#1A1630] hover:bg-[#2A2350] border border-[#322B56] text-[var(--mc-d4-accent)] text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Images className="w-4 h-4" />
                  <span>Diashow</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onOpenCategory(row.key)}
                className="px-3 py-1.5 rounded-xl bg-[#1A1630] hover:bg-[#2A2350] border border-[#322B56] text-xs font-semibold text-[var(--mc-d4-accent)] flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
              >
                <span>Alle</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {row.rowItems.length === 0 ? (
            <div className="min-h-[140px] p-5 rounded-2xl bg-[#1A1630] border border-[#322B56] flex items-center justify-center text-sm text-[#B3B0CC]">
              Keine Einträge in der Kategorie „{row.label}“ gefunden.
            </div>
          ) : (
            <div
              data-dp-row-track="true"
              onFocusCapture={handleTrackFocusCapture}
              onScroll={handleTrackScroll}
              className={`relative flex overflow-x-auto snap-x ${
                isTv ? 'py-2 px-1.5 -mx-1.5 gap-5' : 'pb-3 gap-4'
              }`}
            >
              {renderCards(
                row.key === 'continue' ? 'continue' : 'default',
                row.key === 'series'
                  ? 'episodes'
                  : row.key === 'continue' || row.key === 'recent'
                    ? 'play'
                    : 'auto',
                false
              )}
            </div>
          )}
        </section>
      );
    }

    if (isDesign3) {
      const isContinueLandscape = row.key === 'continue';
      const isD3TvRow = isTv;
      const d3RowStageMinH = isFirstSection
        ? hasTopHomeControls
          ? 'min-h-[calc(var(--app-tv-first-controls-section-h,460px)-0.5rem)]'
          : 'min-h-[calc(var(--app-tv-first-section-h,540px)-0.5rem)]'
        : 'min-h-[calc(var(--app-tv-section-h,600px)-0.5rem)]';
      return wrapStage(
        <section
          data-dp-home-section="true"
          className={
            isD3TvRow
              ? `${d3RowStageMinH} flex flex-col justify-center ${
                  isCompactTv ? 'space-y-2.5 py-1' : 'space-y-4 py-2'
                }`
              : 'space-y-3'
          }
        >
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              data-dp-row-opener="true"
              onClick={() => onOpenCategory(row.key)}
              className="flex items-center gap-3 text-left group min-w-0"
            >
              <span
                className={`${
                  isD3TvRow ? (isCompactTv ? 'w-9 h-9' : 'w-11 h-11') : 'w-8 h-8'
                } rounded-xl border flex items-center justify-center shrink-0`}
                style={{
                  backgroundColor: hexToRgba(rowColorHex, 0.16),
                  borderColor: hexToRgba(rowColorHex, 0.45),
                  color: rowColorHex,
                }}
              >
                <Icon className={isD3TvRow && !isCompactTv ? 'w-5 h-5' : 'w-4 h-4'} />
              </span>
              <h3
                className={`font-display ${
                  isD3TvRow
                    ? isCompactTv
                      ? 'text-lg lg:text-2xl'
                      : 'text-xl lg:text-3xl'
                    : 'text-base sm:text-lg'
                } font-bold text-white group-hover:text-amber-300 transition-colors truncate`}
              >
                {isContinueLandscape ? 'Weiterschauen' : row.label}
              </h3>
              <span
                className={`${
                  isD3TvRow ? (isCompactTv ? 'text-xs lg:text-sm' : 'text-sm lg:text-base') : 'text-xs'
                } font-mono text-slate-400 tabular-nums shrink-0`}
              >
                ({row.rowItems.length})
              </span>
            </button>

            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              {row.key === 'image' && row.rowItems.length > 0 && onStartPhotoSlideshow && (
                <button
                  type="button"
                  onClick={() => onStartPhotoSlideshow(row.rowItems, 0)}
                  className={`${
                    isD3TvRow
                      ? isCompactTv
                        ? 'min-h-[36px] px-3 py-1.5 text-xs'
                        : 'min-h-[42px] px-4 py-2 text-sm'
                      : 'min-h-[34px] px-3 py-1 text-xs'
                  } rounded-xl bg-[#121622] hover:bg-amber-400 text-amber-300 hover:text-slate-950 border border-amber-400/50 font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap`}
                >
                  <Images className="w-4 h-4" />
                  <span>Diashow starten</span>
                </button>
              )}
              {!isTv && row.rowItems.length > 1 && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    data-dp-skip-browse="true"
                    onClick={() =>
                      onScrollHorizontalTrackBy(
                        design3RowTrackRefs.current[row.key] ?? null,
                        -1,
                        row.key,
                        row.rowItems.length,
                        expandLocalRowLimit
                      )
                    }
                    aria-label={`${row.label} nach links scrollen`}
                    className="w-7 h-7 rounded-lg bg-[#131722] hover:bg-slate-800 border border-slate-700/80 text-slate-200 flex items-center justify-center transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    data-dp-skip-browse="true"
                    onClick={() =>
                      onScrollHorizontalTrackBy(
                        design3RowTrackRefs.current[row.key] ?? null,
                        1,
                        row.key,
                        row.rowItems.length,
                        expandLocalRowLimit
                      )
                    }
                    aria-label={`${row.label} nach rechts scrollen`}
                    className="w-7 h-7 rounded-lg bg-[#131722] hover:bg-slate-800 border border-slate-700/80 text-slate-200 flex items-center justify-center transition-colors"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
              <button
                type="button"
                onClick={() => onOpenCategory(row.key)}
                className={`${
                  isD3TvRow
                    ? isCompactTv
                      ? 'min-h-[36px] px-3 py-1.5 rounded-xl bg-[#131722] border border-amber-400/35 text-xs'
                      : 'min-h-[42px] px-3.5 py-2 rounded-xl bg-[#131722] border border-amber-400/35 text-sm'
                    : 'text-xs'
                } font-medium text-amber-300 hover:text-amber-200 flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors`}
              >
                <span>Alle anzeigen</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {row.rowItems.length === 0 ? (
            <div
              className={`${
                isCompactTv ? 'min-h-[140px] p-4' : 'min-h-[180px] p-6'
              } rounded-xl bg-[#121622] border border-slate-800/80 flex items-center justify-center text-sm text-slate-400`}
            >
              Keine Einträge in der Kategorie „{row.label}“ gefunden.
            </div>
          ) : (
            <div
              ref={(el) => {
                design3RowTrackRefs.current[row.key] = el;
              }}
              data-dp-row-track="true"
              onFocusCapture={handleTrackFocusCapture}
              onScroll={handleTrackScroll}
              className={`relative flex overflow-x-auto snap-x ${isTv ? 'py-2 px-1.5 -mx-1.5' : 'scroll-smooth pb-3'} ${
                isD3TvRow
                  ? isCompactTv
                    ? 'gap-3.5'
                    : 'gap-5 lg:gap-6'
                  : isCompactTv
                    ? 'gap-3.5'
                    : 'gap-4'
              }`}
            >
              {isContinueLandscape
                ? visibleRowItems.map((item, cardIdx) => (
                    <Design3ContinueCard
                      key={`d3-continue-${item.id}`}
                      item={item}
                      nextUnwatched={getNextUnwatchedEpisodeForItem(item)}
                      isD3TvRow={isD3TvRow}
                      isTv={isTv}
                      isCompactTv={isCompactTv}
                      prioritizeImage={isAboveFoldMediaRow && cardIdx < 4}
                      eagerImage={
                        (isAboveFoldMediaRow && cardIdx < 4) ||
                        (eagerWave2 && cardIdx < (isTv ? 6 : 8))
                      }
                      onPlayItem={onPlayItem}
                      onOpenDetail={onOpenDetail}
                    />
                  ))
                : renderCards(
                    'default',
                    row.key === 'series'
                      ? 'episodes'
                      : row.key === 'recent'
                        ? 'play'
                        : 'auto',
                    isD3TvRow
                  )}
            </div>
          )}
        </section>,
        `tv-stage-d3-row-${row.key}`
      );
    }

    return wrapStage(
      <section
        data-dp-home-section="true"
        className={`flex flex-row items-stretch w-full ${
          isTv ? 'py-2' : ''
        } border-b border-slate-800/60 last:border-b-0 ${
          isCompactTv
            ? 'gap-3 pb-4'
            : isTv
              ? 'gap-5 pb-6'
              : 'gap-3 sm:gap-5 pb-8'
        }`}
      >
        {/* Linker Icon-Button direkt neben den Covern */}
        <button
          type="button"
          data-dp-row-opener="true"
          onClick={() => onOpenCategory(row.key)}
          aria-label={`${row.label} anzeigen (${row.rowItems.length} Titel)`}
          title={`${row.label} — ${row.subtitle}`}
          className={`${
            isTv
              ? isCompactTv
                ? 'w-32 p-3 gap-2'
                : 'w-40 xl:w-44 p-4 gap-3'
              : 'w-24 sm:w-32 p-3 sm:p-4 gap-2.5'
          } shrink-0 rounded-xl bg-[#121722] border border-slate-800/80 hover:border-amber-400/70 hover:bg-amber-400/5 flex flex-col items-center justify-center text-center transition-colors group`}
        >
          <span
            className={`${
              isCompactTv ? 'w-11 h-11' : isTv ? 'w-14 h-14' : 'w-12 h-12'
            } rounded-xl bg-amber-400/15 border border-amber-400/30 text-amber-400 group-hover:bg-amber-400 group-hover:text-slate-950 flex items-center justify-center transition-colors`}
          >
            <Icon className={isCompactTv ? 'w-5 h-5' : isTv ? 'w-7 h-7' : 'w-6 h-6'} />
          </span>
          <div className="min-w-0 w-full">
            <h3
              className={`font-display ${
                isTv ? 'text-sm xl:text-base' : 'text-xs sm:text-sm'
              } font-bold text-white group-hover:text-amber-300 transition-colors leading-tight`}
            >
              {row.label === 'Zuletzt angesehen' ? 'Zuletzt' : row.label}
            </h3>
            <p className={`${isTv ? 'text-xs' : 'text-[11px]'} font-mono text-slate-400 tabular-nums mt-1`}>
              {row.rowItems.length} {row.key === 'image' || row.key === 'other' ? 'Dateien' : 'Titel'}
            </p>
          </div>
          <span className={`inline-flex items-center gap-0.5 ${isTv ? 'text-xs' : 'text-[11px]'} font-medium text-amber-400 whitespace-nowrap`}>
            <span>Alle öffnen</span>
            <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
          </span>
        </button>

        {/* Rechte Seite des Bildschirms: Cover-Reihe */}
        <div className="flex-1 min-w-0 space-y-2">
          {row.key === 'image' && row.rowItems.length > 0 && onStartPhotoSlideshow && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => onStartPhotoSlideshow(row.rowItems, 0)}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#121722] hover:bg-amber-400 text-amber-300 hover:text-slate-950 border border-amber-400/50 text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                <Images className="w-3.5 h-3.5" />
                <span>Diashow starten</span>
              </button>
            </div>
          )}
          {row.rowItems.length === 0 ? (
            <div
              className={`h-full ${
                isCompactTv ? 'min-h-[140px] p-4' : 'min-h-[180px] p-6'
              } rounded-xl bg-[#121722] border border-slate-800/80 flex items-center justify-center text-xs text-slate-400`}
            >
              Keine Einträge in der Kategorie „{row.label}“ gefunden.
            </div>
          ) : (
            <div
              data-dp-row-track="true"
              onFocusCapture={handleTrackFocusCapture}
              onScroll={handleTrackScroll}
              className={`relative flex overflow-x-auto snap-x ${
                isTv ? 'py-2 px-1.5 -mx-1.5' : 'pb-3'
              } ${isCompactTv ? 'gap-3.5' : isTv ? 'gap-5' : 'gap-4'}`}
            >
              {renderCards(
                row.key === 'continue' ? 'continue' : 'default',
                row.key === 'series'
                  ? 'episodes'
                  : row.key === 'continue' || row.key === 'recent'
                    ? 'play'
                    : 'auto',
                false
              )}
            </div>
          )}
        </div>
      </section>,
      `tv-stage-row-${row.key}`
    );
  }
);
HomeMediaRowSection.displayName = 'HomeMediaRowSection';

interface RecommendedSpotlightEntry {
  item: NasMediaItem;
  reason: string;
  matchedSignals: string[];
  matchedThemes: string[];
  matchedReferenceTitles: string[];
}

interface RecommendationsSpotlightSectionProps {
  sectionRef: React.RefObject<HTMLElement | null>;
  isDesign3: boolean;
  isTv: boolean;
  isCompactTv: boolean;
  isFirstSection?: boolean;
  hasTopHomeControls?: boolean;
  isTvGateLocked: boolean;
  isTvGateUnlocked: boolean;
  onActivateTvGate: () => void;
  onCloseTvGate: (refocusOuter?: boolean) => void;
  onClearTvGateOnBlur: () => void;
  userDisplayName: string;
  assistantAvatarUrl: string;
  recommendations: DuckRecommendationData | null;
  recommendationsLoading: boolean;
  recommendedEntries: RecommendedSpotlightEntry[];
  fallbackHeroItem: NasMediaItem | null;
  batterySaverReducePolling: boolean;
  recentlyQueuedKey: string | null;
  onRefreshRecommendations: () => void;
  onPlayItem: (item: NasMediaItem, episode?: NasSeriesEpisode) => void;
  onOpenDetail: (mediaId: string, intent?: 'auto' | 'play' | 'episodes') => void;
  onOpenAssistant: () => void;
  onQueueAdd: (item: NasMediaItem, episode?: NasSeriesEpisode) => void;
  getNextUnwatchedEpisode: (item: NasMediaItem) => NasSeriesEpisode | undefined;
}

const RecommendationsSpotlightSection = React.memo<RecommendationsSpotlightSectionProps>(
  ({
    sectionRef,
    isDesign3,
    isTv,
    isCompactTv,
    isFirstSection = true,
    hasTopHomeControls = false,
    isTvGateLocked,
    isTvGateUnlocked,
    onActivateTvGate,
    onCloseTvGate,
    onClearTvGateOnBlur,
    userDisplayName,
    assistantAvatarUrl,
    recommendations,
    recommendationsLoading,
    recommendedEntries,
    fallbackHeroItem,
    batterySaverReducePolling,
    recentlyQueuedKey,
    onRefreshRecommendations,
    onPlayItem,
    onOpenDetail,
    onOpenAssistant,
    onQueueAdd,
    getNextUnwatchedEpisode,
  }) => {
    const [activeSlideIndex, setActiveSlideIndex] = useState<number>(0);
    const [isSliderPaused, setIsSliderPaused] = useState<boolean>(false);
    const [showRecommendationsInfo, setShowRecommendationsInfo] = useState<boolean>(false);
    const sliderHoverFocusPausedRef = useRef<boolean>(false);

    useEffect(() => {
      if (recommendedEntries.length === 0) {
        setActiveSlideIndex(0);
        return;
      }
      setActiveSlideIndex((prev) => prev % recommendedEntries.length);
    }, [recommendedEntries.length]);

    useEffect(() => {
      if (isSliderPaused || recommendedEntries.length <= 1) return;
      let timer: number | null = null;
      const intervalMs = batterySaverReducePolling ? 20000 : 5500;

      const startSlider = () => {
        if (timer !== null || document.visibilityState === 'hidden') return;
        timer = window.setInterval(() => {
          if (sliderHoverFocusPausedRef.current) return;
          if (isTv && isTvRemoteBusy(4000)) return;
          setActiveSlideIndex((prev) => (prev + 1) % recommendedEntries.length);
        }, intervalMs);
      };

      const stopSlider = () => {
        if (timer !== null) {
          window.clearInterval(timer);
          timer = null;
        }
      };

      const handleVisibility = () => {
        if (document.visibilityState === 'hidden') {
          stopSlider();
        } else {
          startSlider();
        }
      };

      startSlider();
      document.addEventListener('visibilitychange', handleVisibility);
      return () => {
        stopSlider();
        document.removeEventListener('visibilitychange', handleVisibility);
      };
    }, [isSliderPaused, recommendedEntries.length, batterySaverReducePolling, isTv]);

    const safeSlideIndex =
      recommendedEntries.length > 0 ? activeSlideIndex % recommendedEntries.length : 0;
    const currentRecommendedEntry = recommendedEntries[safeSlideIndex] ?? null;

    const handlePrevSlide = () => {
      if (recommendedEntries.length <= 1) return;
      setActiveSlideIndex(
        (prev) => (prev - 1 + recommendedEntries.length) % recommendedEntries.length
      );
    };

    const handleNextSlide = () => {
      if (recommendedEntries.length <= 1) return;
      setActiveSlideIndex((prev) => (prev + 1) % recommendedEntries.length);
    };

    const tvGateSectionProps = {
      'data-dp-tv-gate': isTv ? ('recommendations' as const) : undefined,
      'data-dp-tv-gate-locked': isTvGateLocked ? ('true' as const) : undefined,
      tabIndex: isTvGateLocked ? 0 : undefined,
      onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => {
        if (!isTvGateLocked) return;
        if (e.key === 'Enter' || e.key === 'NumpadEnter' || e.key === 'Select') {
          e.preventDefault();
          e.stopPropagation();
          onActivateTvGate();
        }
      },
      onClick: (e: React.MouseEvent<HTMLElement>) => {
        if (!isTvGateLocked) return;
        if (e.target === e.currentTarget) {
          onActivateTvGate();
        }
      },
      onBlurCapture: (e: React.FocusEvent<HTMLElement>) => {
        if (!isTvGateUnlocked) return;
        const nextTarget = e.relatedTarget;
        if (nextTarget instanceof Node && !e.currentTarget.contains(nextTarget)) {
          onClearTvGateOnBlur();
        }
      },
    };

    if (isDesign3) {
      const heroEntry =
        currentRecommendedEntry ??
        (fallbackHeroItem
          ? {
              item: fallbackHeroItem,
              reason:
                fallbackHeroItem.synopsis ||
                'Empfohlener Titel direkt aus deiner persönlichen EntenCenter-Mediathek.',
              matchedThemes: [] as string[],
              matchedReferenceTitles: [] as string[],
              matchedSignals: [] as string[],
            }
          : null);
      const heroGreeting = userDisplayName.trim()
        ? `Willkommen zurück, ${userDisplayName.trim()}!`
        : 'Willkommen zurück!';

      return (
        <section
          ref={sectionRef}
          data-dp-home-section="true"
          aria-label="Dein Enten Assistent empfiehlt"
          {...tvGateSectionProps}
          onMouseEnter={() => {
            sliderHoverFocusPausedRef.current = true;
          }}
          onMouseLeave={() => {
            sliderHoverFocusPausedRef.current = false;
          }}
          onFocusCapture={() => {
            sliderHoverFocusPausedRef.current = true;
          }}
          onBlurCapture={(e) => {
            sliderHoverFocusPausedRef.current = false;
            tvGateSectionProps.onBlurCapture(e);
          }}
          className="mc-d3-gold-frame relative rounded-2xl overflow-hidden border bg-[#0B0E16]"
        >
          {heroEntry ? (
            <div
              className={`relative ${
                isTv
                  ? isFirstSection
                    ? hasTopHomeControls
                      ? 'min-h-[calc(var(--app-tv-first-controls-section-h,460px)-0.5rem)]'
                      : 'min-h-[calc(var(--app-tv-first-section-h,540px)-0.5rem)]'
                    : 'min-h-[calc(var(--app-tv-section-h,600px)-0.5rem)]'
                  : 'min-h-[240px] sm:min-h-[270px]'
              } flex flex-col justify-between`}
            >
              {!isTv && (
                <>
                  <img
                    key={heroEntry.item.id}
                    src={resolveEffectiveMediaCoverUrl(heroEntry.item)}
                    alt={heroEntry.item.title}
                    referrerPolicy="no-referrer"
                    loading="eager"
                    fetchPriority="high"
                    decoding="async"
                    onLoad={handleRetainedCoverLoad}
                    onError={(e) => {
                      if (e.currentTarget.dataset.coverFallbackApplied !== '1') {
                        e.currentTarget.dataset.coverFallbackApplied = '1';
                        e.currentTarget.src = MISSING_MEDIA_COVER_URL;
                      }
                    }}
                    className="absolute inset-0 w-full h-full object-cover object-center opacity-55"
                  />
                  <div className="absolute inset-0 bg-gradient-to-r from-[#07090E] via-[#07090E]/90 to-[#07090E]/35" />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#07090E]/95 via-transparent to-[#07090E]/55" />
                </>
              )}

              <div
                className={`relative z-10 ${
                  isTv
                    ? isCompactTv
                      ? 'px-5 pt-4'
                      : 'px-7 lg:px-10 pt-5'
                    : 'px-5 sm:px-7 pt-5'
                } flex flex-wrap items-start justify-between gap-3`}
              >
                <div className="min-w-0 space-y-0.5">
                  <p
                    className={`font-display ${
                      isTv
                        ? isCompactTv
                          ? 'text-lg lg:text-xl'
                          : 'text-xl lg:text-2xl'
                        : 'text-base sm:text-lg'
                    } font-bold text-amber-300 tracking-tight`}
                  >
                    {heroGreeting}
                  </p>
                  <p
                    className={`${
                      isTv
                        ? isCompactTv
                          ? 'text-xs lg:text-sm'
                          : 'text-sm lg:text-base'
                        : 'text-xs sm:text-sm'
                    } text-slate-300`}
                  >
                    Hier deine Enten-Assistent Empfehlungen für heute:
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {isTv &&
                    (isTvGateUnlocked ? (
                      <button
                        type="button"
                        onClick={() => onCloseTvGate(true)}
                        className={`${
                          isCompactTv ? 'px-3 py-1.5 text-xs' : 'px-4 py-2 text-sm'
                        } rounded-lg bg-[#07090E] hover:bg-slate-800 border border-amber-400/60 font-semibold text-amber-300 transition-colors whitespace-nowrap shrink-0`}
                      >
                        Zurück
                      </button>
                    ) : (
                      <span className="px-3 py-1.5 rounded-lg bg-[#07090E] border border-amber-400/45 text-xs font-medium text-amber-300 whitespace-nowrap shrink-0">
                        OK: Öffnen · ↓ Weiter
                      </span>
                    ))}

                  {recommendedEntries.length > 1 && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setIsSliderPaused((prev) => !prev)}
                        title={isSliderPaused ? 'Auto-Slide fortsetzen' : 'Auto-Slide pausieren'}
                        aria-label={isSliderPaused ? 'Auto-Slide fortsetzen' : 'Auto-Slide pausieren'}
                        className={`${
                          isTv ? (isCompactTv ? 'w-9 h-9 bg-[#07090E]' : 'w-10 h-10 bg-[#07090E]') : 'w-8 h-8 bg-[#07090E]/85'
                        } rounded-full hover:bg-slate-800 border border-slate-700/80 text-slate-200 flex items-center justify-center transition-colors`}
                      >
                        {isSliderPaused ? (
                          <Play className={`${isTv ? 'w-4 h-4' : 'w-3.5 h-3.5'} fill-current`} />
                        ) : (
                          <Pause className={isTv ? 'w-4 h-4' : 'w-3.5 h-3.5'} />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={handlePrevSlide}
                        aria-label="Vorherige Empfehlung"
                        className={`${
                          isTv ? (isCompactTv ? 'w-9 h-9 bg-[#07090E]' : 'w-10 h-10 bg-[#07090E]') : 'w-8 h-8 bg-[#07090E]/85'
                        } rounded-full hover:bg-slate-800 border border-slate-700/80 text-slate-200 flex items-center justify-center transition-colors`}
                      >
                        <ChevronLeft className={isTv ? 'w-5 h-5' : 'w-4 h-4'} />
                      </button>
                      <button
                        type="button"
                        onClick={handleNextSlide}
                        aria-label="Nächste Empfehlung"
                        className={`${
                          isTv ? (isCompactTv ? 'w-9 h-9 bg-[#07090E]' : 'w-10 h-10 bg-[#07090E]') : 'w-8 h-8 bg-[#07090E]/85'
                        } rounded-full hover:bg-slate-800 border border-slate-700/80 text-slate-200 flex items-center justify-center transition-colors`}
                      >
                        <ChevronRight className={isTv ? 'w-5 h-5' : 'w-4 h-4'} />
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={onRefreshRecommendations}
                    disabled={recommendationsLoading}
                    title="Empfehlungen neu analysieren"
                    aria-label="Empfehlungen neu analysieren"
                    className={`${
                      isTv ? (isCompactTv ? 'w-9 h-9 bg-[#07090E]' : 'w-10 h-10 bg-[#07090E]') : 'w-8 h-8 bg-[#07090E]/85'
                    } rounded-full hover:bg-slate-800 border border-slate-700/80 text-amber-400 flex items-center justify-center transition-colors`}
                  >
                    <RefreshCw
                      className={`${isTv ? 'w-4 h-4' : 'w-3.5 h-3.5'} ${recommendationsLoading ? 'animate-spin' : ''}`}
                    />
                  </button>
                </div>
              </div>

              <div
                className={`relative z-10 ${
                  isTv
                    ? isCompactTv
                      ? 'px-5 py-3 flex flex-col md:flex-row md:items-center justify-between gap-4'
                      : 'px-7 lg:px-10 py-4 flex flex-col md:flex-row md:items-end justify-between gap-6'
                    : 'px-5 sm:px-7 py-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4'
                }`}
              >
                <div
                  className={`min-w-0 ${
                    isTv
                      ? isCompactTv
                        ? 'max-w-2xl space-y-1.5'
                        : 'max-w-3xl space-y-2.5'
                      : 'max-w-2xl space-y-2'
                  }`}
                >
                  <h2
                    className={`font-display ${
                      isTv
                        ? isCompactTv
                          ? 'text-2xl lg:text-3xl'
                          : 'text-3xl lg:text-5xl'
                        : 'text-2xl sm:text-3xl'
                    } font-bold text-white tracking-tight truncate`}
                  >
                    {heroEntry.item.title}
                  </h2>
                  <p
                    className={`${
                      isTv
                        ? isCompactTv
                          ? 'text-xs lg:text-sm'
                          : 'text-sm lg:text-base'
                        : 'text-xs sm:text-sm'
                    } text-slate-300 tabular-nums`}
                  >
                    {heroEntry.item.kind === 'series'
                      ? 'Serie'
                      : getCardKindLabel(heroEntry.item.kind)}
                    {heroEntry.item.kind === 'series' && heroEntry.item.episodes?.length
                      ? ` · ${new Set(heroEntry.item.episodes.map((e) => e.season)).size} Staffeln`
                      : ''}
                    {heroEntry.item.year ? ` · ${heroEntry.item.year}` : ''}
                    {heroEntry.item.genre ? ` · ${heroEntry.item.genre}` : ''}
                    {heroEntry.item.fsk !== undefined ? ` · FSK ${heroEntry.item.fsk}` : ''}
                  </p>
                  {heroEntry.reason && (
                    <p
                      className={`${
                        isTv
                          ? isCompactTv
                            ? 'text-xs lg:text-sm line-clamp-2'
                            : 'text-sm lg:text-base line-clamp-3'
                          : 'text-xs line-clamp-2'
                      } text-slate-200/90 leading-relaxed`}
                    >
                      {heroEntry.reason}
                    </p>
                  )}

                  <div
                    className={`flex flex-wrap items-center ${
                      isTv ? (isCompactTv ? 'gap-2.5 pt-1' : 'gap-3 pt-1.5') : 'gap-2.5 pt-1.5'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        onPlayItem(heroEntry.item, getNextUnwatchedEpisode(heroEntry.item))
                      }
                      className={`${
                        isTv
                          ? isCompactTv
                            ? 'min-h-[42px] px-4 py-2 text-sm'
                            : 'min-h-[48px] px-5 py-2.5 text-base'
                          : 'px-4 py-2 text-xs sm:text-sm shadow-md'
                      } rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0`}
                    >
                      <Play className={`${isTv && !isCompactTv ? 'w-5 h-5' : 'w-4 h-4'} fill-current`} />
                      <span>Jetzt anschauen</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenDetail(heroEntry.item.id, 'auto')}
                      className={`${
                        isTv
                          ? isCompactTv
                            ? 'min-h-[42px] px-4 py-2 text-sm bg-[#131722]'
                            : 'min-h-[48px] px-5 py-2.5 text-base bg-[#131722]'
                          : 'px-4 py-2 text-xs sm:text-sm bg-[#131722]/90'
                      } rounded-xl hover:bg-slate-800 border border-slate-700/80 font-medium text-white flex items-center gap-2 transition-colors whitespace-nowrap shrink-0`}
                    >
                      <Info className={`${isTv && !isCompactTv ? 'w-5 h-5' : 'w-4 h-4'} text-amber-400`} />
                      <span>Mehr Infos</span>
                    </button>
                    <button
                      type="button"
                      onClick={onOpenAssistant}
                      className={`${
                        isTv
                          ? isCompactTv
                            ? 'min-h-[42px] px-4 py-2 text-sm bg-[#131722]'
                            : 'min-h-[48px] px-5 py-2.5 text-sm lg:text-base bg-[#131722]'
                          : 'px-3.5 py-2 text-xs bg-[#131722]/85'
                      } rounded-xl hover:bg-slate-800 border border-slate-700/80 font-medium text-amber-300 flex items-center gap-2 transition-colors whitespace-nowrap shrink-0`}
                    >
                      <MessageSquare className={isTv && !isCompactTv ? 'w-5 h-5' : 'w-3.5 h-3.5'} />
                      <span>Assistent</span>
                    </button>
                  </div>
                </div>

                {isTv && (
                  <div
                    data-preserve-dark="true"
                    className={`hidden md:block shrink-0 rounded-2xl overflow-hidden border border-amber-400/40 bg-[#0B0E14] aspect-[3/4] ${
                      isCompactTv ? 'w-32 lg:w-40' : 'w-48 lg:w-64 xl:w-72'
                    }`}
                  >
                    <img
                      src={resolveEffectiveMediaCoverUrl(heroEntry.item)}
                      alt={heroEntry.item.title}
                      referrerPolicy="no-referrer"
                      loading="eager"
                      fetchPriority="high"
                      decoding="async"
                      onLoad={handleRetainedCoverLoad}
                      onError={(e) => {
                        if (e.currentTarget.dataset.coverFallbackApplied !== '1') {
                          e.currentTarget.dataset.coverFallbackApplied = '1';
                          e.currentTarget.src = MISSING_MEDIA_COVER_URL;
                        }
                      }}
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
              </div>

              {recommendedEntries.length > 1 && (
                <div
                  className={`relative z-10 ${
                    isTv
                      ? isCompactTv
                        ? 'px-5 pb-2.5 pt-2 bg-[#07090E]'
                        : 'px-7 lg:px-10 pb-3.5 pt-2.5 bg-[#07090E]'
                      : 'px-5 sm:px-7 pb-3 pt-2 bg-[#07090E]/75 backdrop-blur-sm'
                  } border-t border-slate-800/70 flex items-center justify-between gap-4`}
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    {recommendedEntries.map((entry, idx) => {
                      const isActive = idx === safeSlideIndex;
                      return (
                        <button
                          key={`d3-slide-${entry.item.id}`}
                          type="button"
                          onClick={() => setActiveSlideIndex(idx)}
                          aria-label={`Empfehlung ${idx + 1}: ${entry.item.title}`}
                          title={entry.item.title}
                          className={`h-1.5 rounded-full transition-all duration-300 shrink-0 ${
                            isActive
                              ? 'w-8 bg-amber-400'
                              : 'w-4 bg-slate-600/80 hover:bg-slate-400'
                          }`}
                        />
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-2.5 text-[11px] text-slate-400 shrink-0 tabular-nums">
                    {isSliderPaused && (
                      <span className="text-amber-300/90 hidden sm:inline">Pausiert</span>
                    )}
                    <span className="font-mono text-slate-200">
                      {safeSlideIndex + 1} / {recommendedEntries.length}
                    </span>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="p-6 text-xs text-slate-400">
              Keine passenden Empfehlungen verfügbar.
            </div>
          )}
        </section>
      );
    }

    return (
      <section
        ref={sectionRef}
        data-dp-home-section="true"
        aria-label="Dein Enten Assistent empfiehlt"
        {...tvGateSectionProps}
        className={`rounded-2xl border border-slate-800/80 bg-[#121722] ${
          isCompactTv ? 'p-4 gap-3.5' : 'p-6 sm:p-8 gap-5'
        } flex flex-col justify-between`}
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <AssistantAvatarImage
                src={assistantAvatarUrl}
                alt="EntenCenter Enten-Assistent"
                sizePx={48}
                className="w-12 h-12 rounded-xl object-cover border border-amber-400/40 shrink-0"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs font-medium text-amber-400">
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>Analyse deines Nutzungsverhaltens &amp; Sehverlaufs</span>
                </div>
                <h2 className="font-display text-xl sm:text-2xl font-bold text-white tracking-tight truncate">
                  Dein Enten Assistent empfiehlt
                </h2>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {isTv &&
                (isTvGateUnlocked ? (
                  <button
                    type="button"
                    onClick={() => onCloseTvGate(true)}
                    className="px-3 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-amber-400/60 text-xs font-semibold text-amber-300 transition-colors whitespace-nowrap shrink-0"
                  >
                    Zurück
                  </button>
                ) : (
                  <span className="px-2.5 py-1 rounded-lg bg-[#0B0E14] border border-amber-400/45 text-xs font-medium text-amber-300 whitespace-nowrap shrink-0">
                    OK: Öffnen · ↓ Weiter
                  </span>
                ))}
              <button
                type="button"
                onClick={onRefreshRecommendations}
                disabled={recommendationsLoading}
                className="px-3 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-amber-400 ${
                    recommendationsLoading ? 'animate-spin' : ''
                  }`}
                />
                <span>{recommendationsLoading ? 'Analysiere...' : 'Neu analysieren'}</span>
              </button>
              <button
                type="button"
                onClick={onOpenAssistant}
                className="px-3 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-800 text-xs font-medium text-amber-300 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Assistent</span>
              </button>
            </div>
          </div>

          <p className="text-sm text-slate-200 leading-relaxed">
            {recommendations?.duckSummary ??
              'Der Enten-Assistent wertet die konkreten Handlungen und Themen deiner angeschauten Filme und Serien sowie dein Nutzungsverhalten aus und empfiehlt dir darauf basierend passende Inhalte.'}
          </p>
          {recommendations?.analysis &&
            (recommendations.analysis.contentProfileSummary ||
              (recommendations.analysis.narrativeThemes?.length ?? 0) > 0 ||
              (recommendations.analysis.watchedContentInsights?.length ?? 0) > 0 ||
              (recommendations.analysis.threeStarFavorites?.length ?? 0) > 0) && (
              <div className="space-y-2">
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setShowRecommendationsInfo((prev) => !prev)}
                    aria-expanded={showRecommendationsInfo}
                    aria-controls="recommendations-content-info-panel"
                    title="Details zur Inhalts- & Themenanalyse ein- oder ausblenden"
                    className={`px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                      showRecommendationsInfo
                        ? 'bg-amber-400/15 border-amber-400/60 text-amber-300'
                        : 'bg-[#0B0E14] hover:bg-slate-800 border-slate-800 text-slate-300 hover:text-white'
                    }`}
                  >
                    <Info className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>Info</span>
                  </button>
                </div>

                {showRecommendationsInfo && (
                  <div
                    id="recommendations-content-info-panel"
                    className="rounded-xl border border-slate-800/80 bg-[#0B0E14]/70 px-3.5 py-2.5 space-y-1.5 text-[11px] text-slate-400 leading-relaxed"
                  >
                    {recommendations.analysis.contentProfileSummary && (
                      <p className="text-slate-300">
                        <span className="text-amber-300/95 font-medium">Inhaltlicher Fokus:</span>{' '}
                        {recommendations.analysis.contentProfileSummary}
                      </p>
                    )}
                    {(recommendations.analysis.narrativeThemes?.length ?? 0) > 0 && (
                      <p>
                        Erkannte Handlungsthemen:{' '}
                        <span className="text-slate-200 font-medium">
                          {recommendations.analysis.narrativeThemes!.slice(0, 5).join(' · ')}
                        </span>
                      </p>
                    )}
                    {(recommendations.analysis.watchedContentInsights?.length ?? 0) > 0 && (
                      <div className="flex flex-wrap gap-x-4 gap-y-1 pt-0.5">
                        {recommendations.analysis.watchedContentInsights!
                          .slice(0, isCompactTv ? 2 : 3)
                          .map((insight) => (
                            <span key={`insight-${insight.title}`} className="text-slate-400">
                              <span className="text-slate-200 font-medium">„{insight.title}“</span>
                              {insight.rating === 3 && (
                                <span className="text-amber-300 font-medium"> (3★)</span>
                              )}
                              {insight.themes.length > 0 && (
                                <span>: {insight.themes.slice(0, 2).join(', ')}</span>
                              )}
                            </span>
                          ))}
                      </div>
                    )}
                    {(recommendations.analysis.threeStarFavorites?.length ?? 0) > 0 &&
                      (recommendations.analysis.watchedContentInsights?.length ?? 0) === 0 && (
                        <p>
                          3-Sterne-Favoriten:{' '}
                          <span className="text-amber-300 font-medium">
                            {recommendations.analysis.threeStarFavorites!.slice(0, 3).join(', ')}
                          </span>
                        </p>
                      )}
                  </div>
                )}
              </div>
            )}
        </div>

        {currentRecommendedEntry ? (
          <div
            data-preserve-dark="true"
            onMouseEnter={() => {
              sliderHoverFocusPausedRef.current = true;
            }}
            onMouseLeave={() => {
              sliderHoverFocusPausedRef.current = false;
            }}
            onFocusCapture={() => {
              sliderHoverFocusPausedRef.current = true;
            }}
            onBlurCapture={() => {
              sliderHoverFocusPausedRef.current = false;
            }}
            className={`relative rounded-2xl overflow-hidden border border-slate-800 bg-[#0B0E14] ${
              isCompactTv ? 'min-h-[205px]' : 'min-h-[260px] sm:min-h-[280px]'
            } flex flex-col justify-between group`}
            aria-roledescription="carousel"
            aria-label="Dein Enten Assistent empfiehlt"
          >
              <img
              key={currentRecommendedEntry.item.id}
              src={resolveEffectiveMediaCoverUrl(currentRecommendedEntry.item)}
              alt={currentRecommendedEntry.item.title}
              referrerPolicy="no-referrer"
              loading="eager"
              decoding="async"
              fetchPriority="high"
              onLoad={handleRetainedCoverLoad}
              onError={(e) => {
                if (e.currentTarget.dataset.coverFallbackApplied !== '1') {
                  e.currentTarget.dataset.coverFallbackApplied = '1';
                  e.currentTarget.src = MISSING_MEDIA_COVER_URL;
                }
              }}
              className="absolute inset-0 w-full h-full object-cover object-center opacity-55 group-hover:scale-[1.02] transition-all duration-700"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#0B0E14] via-[#0B0E14]/90 to-[#0B0E14]/25" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0B0E14] via-transparent to-[#0B0E14]/40" />

            <div className="relative z-10 px-4 sm:px-5 pt-4 flex items-center justify-between gap-3">
              <p className="text-[11px] font-medium text-slate-300 truncate tabular-nums">
                <span className="text-amber-400 font-semibold">
                  Empfehlung {safeSlideIndex + 1} von {recommendedEntries.length}
                </span>{' '}
                · {currentRecommendedEntry.item.kind === 'series' ? 'Serie' : 'Film'} ·{' '}
                {currentRecommendedEntry.item.year} · {currentRecommendedEntry.item.genre}
              </p>

              {recommendedEntries.length > 1 && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsSliderPaused((prev) => !prev)}
                    title={isSliderPaused ? 'Auto-Slide fortsetzen' : 'Auto-Slide pausieren'}
                    aria-label={isSliderPaused ? 'Auto-Slide fortsetzen' : 'Auto-Slide pausieren'}
                    className="w-7 h-7 rounded-lg bg-[#0B0E14]/80 hover:bg-slate-800 border border-slate-700/80 text-slate-300 hover:text-white flex items-center justify-center transition-colors shrink-0"
                  >
                    {isSliderPaused ? (
                      <Play className="w-3.5 h-3.5 fill-current" />
                    ) : (
                      <Pause className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handlePrevSlide}
                    title="Vorherige Empfehlung"
                    aria-label="Vorherige Empfehlung"
                    className="w-7 h-7 rounded-lg bg-[#0B0E14]/80 hover:bg-slate-800 border border-slate-700/80 text-slate-300 hover:text-white flex items-center justify-center transition-colors shrink-0"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleNextSlide}
                    title="Nächste Empfehlung"
                    aria-label="Nächste Empfehlung"
                    className="w-7 h-7 rounded-lg bg-[#0B0E14]/80 hover:bg-slate-800 border border-slate-700/80 text-slate-300 hover:text-white flex items-center justify-center transition-colors shrink-0"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            <div className="relative z-10 px-4 sm:px-5 py-4 flex items-end gap-4">
              <button
                type="button"
                onClick={() => onOpenDetail(currentRecommendedEntry.item.id, 'auto')}
                className="hidden sm:block shrink-0 rounded-lg overflow-hidden border border-slate-700/80 shadow-xl focus:outline-none focus:ring-2 focus:ring-amber-400"
                aria-label={`${currentRecommendedEntry.item.title} Details öffnen`}
              >
                <img
                  src={resolveEffectiveMediaCoverUrl(currentRecommendedEntry.item)}
                  alt={currentRecommendedEntry.item.title}
                  referrerPolicy="no-referrer"
                  loading="eager"
                  decoding="async"
                  onLoad={handleRetainedCoverLoad}
                  onError={(e) => {
                    if (e.currentTarget.dataset.coverFallbackApplied !== '1') {
                      e.currentTarget.dataset.coverFallbackApplied = '1';
                      e.currentTarget.src = MISSING_MEDIA_COVER_URL;
                    }
                  }}
                  className="w-20 h-28 object-cover"
                />
              </button>

              <div className="min-w-0 flex-1 space-y-2">
                <h3 className="font-display text-xl sm:text-2xl font-bold text-white tracking-tight truncate">
                  {currentRecommendedEntry.item.title}
                </h3>
                <p className="text-xs sm:text-sm font-medium text-amber-300 line-clamp-3 leading-snug">
                  {currentRecommendedEntry.reason}
                </p>
                {(currentRecommendedEntry.matchedThemes.length > 0 ||
                  currentRecommendedEntry.matchedReferenceTitles.length > 0 ||
                  currentRecommendedEntry.matchedSignals.length > 0) && (
                  <p className="text-[11px] text-slate-300/90 truncate">
                    {currentRecommendedEntry.matchedThemes.length > 0 && (
                      <span>
                        Themen-Match:{' '}
                        <span className="text-slate-100 font-medium">
                          {currentRecommendedEntry.matchedThemes.slice(0, 2).join(' · ')}
                        </span>
                      </span>
                    )}
                    {currentRecommendedEntry.matchedThemes.length > 0 &&
                      currentRecommendedEntry.matchedReferenceTitles.length > 0 &&
                      ' · '}
                    {currentRecommendedEntry.matchedReferenceTitles.length > 0 && (
                      <span>
                        Bezug zu{' '}
                        {currentRecommendedEntry.matchedReferenceTitles
                          .slice(0, 2)
                          .map((t) => `„${t}“`)
                          .join(' & ')}
                      </span>
                    )}
                    {currentRecommendedEntry.matchedThemes.length === 0 &&
                      currentRecommendedEntry.matchedReferenceTitles.length === 0 &&
                      currentRecommendedEntry.matchedSignals.length > 0 && (
                        <span>
                          Analyse-Basis: {currentRecommendedEntry.matchedSignals.join(' · ')}
                        </span>
                      )}
                  </p>
                )}
                <p className="text-xs text-slate-300/90 line-clamp-2 leading-relaxed max-w-xl">
                  {currentRecommendedEntry.item.synopsis}
                </p>

                <div className="flex flex-wrap items-center gap-2 pt-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      onPlayItem(
                        currentRecommendedEntry.item,
                        getNextUnwatchedEpisode(currentRecommendedEntry.item)
                      )
                    }
                    className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Abspielen</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenDetail(currentRecommendedEntry.item.id, 'auto')}
                    className="px-3.5 py-2 rounded-lg bg-[#161B26]/90 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0"
                  >
                    Details
                  </button>
                  {(() => {
                    const targetEpisode = getNextUnwatchedEpisode(currentRecommendedEntry.item);
                    const qKey = targetEpisode
                      ? `${currentRecommendedEntry.item.id}-S${targetEpisode.season}E${targetEpisode.episode}`
                      : currentRecommendedEntry.item.id;
                    const isJustQueued = recentlyQueuedKey === qKey;
                    return (
                      <button
                        type="button"
                        onClick={() => onQueueAdd(currentRecommendedEntry.item, targetEpisode)}
                        className="px-3 py-2 rounded-lg bg-[#161B26]/90 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                      >
                        {isJustQueued ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            <span className="text-emerald-300">In Warteschlange</span>
                          </>
                        ) : (
                          <>
                            <ListPlus className="w-3.5 h-3.5 text-amber-400" />
                            <span>Zur Warteschlange</span>
                          </>
                        )}
                      </button>
                    );
                  })()}
                </div>
              </div>
            </div>

            <div className="relative z-10 px-4 sm:px-5 pb-3.5 pt-2 border-t border-slate-800/70 bg-[#0B0E14]/75 backdrop-blur-sm flex items-center justify-between gap-4">
              <div className="flex items-center gap-1.5 overflow-x-auto">
                {recommendedEntries.map((entry, idx) => {
                  const isActive = idx === safeSlideIndex;
                  return (
                    <button
                      key={`slide-dot-${entry.item.id}`}
                      type="button"
                      onClick={() => setActiveSlideIndex(idx)}
                      aria-label={`Empfehlung ${idx + 1}: ${entry.item.title}`}
                      title={entry.item.title}
                      className={`h-1.5 rounded-full transition-all duration-300 ${
                        isActive ? 'w-8 bg-amber-400' : 'w-4 bg-slate-600/80 hover:bg-slate-400'
                      }`}
                    />
                  );
                })}
              </div>
              <div className="flex items-center gap-2.5 text-[11px] text-slate-400 shrink-0 tabular-nums">
                {isSliderPaused && (
                  <span className="text-amber-300/90 hidden sm:inline">Pausiert</span>
                )}
                <span className="font-mono text-slate-200">
                  {safeSlideIndex + 1} / {recommendedEntries.length}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-6 rounded-xl bg-[#0B0E14] border border-slate-800/80 text-xs text-slate-400">
            Keine passenden Empfehlungen verfügbar.
          </div>
        )}
      </section>
    );
  }
);
RecommendationsSpotlightSection.displayName = 'RecommendationsSpotlightSection';

interface HomeSectionsFeedProps {
  loading: boolean;
  isTv: boolean;
  isCompactTv: boolean;
  isDesign3: boolean;
  isDesign4: boolean;
  hasTopHomeControls: boolean;
  visibleHomeSections: HomeRowKey[];
  initialAboveFoldSectionCount: number;
  initialExpanded: boolean;
  rowMap: Record<MediaRowKey, HomeMediaRowSectionData>;
  aboveFoldMediaRowKeys: ReadonlySet<MediaRowKey>;
  tvRowLimitsRef: React.RefObject<Partial<Record<MediaRowKey, number>>>;
  mountedCountRef: React.MutableRefObject<number>;
  ensureMountedRef: React.MutableRefObject<((minCount: number) => void) | null>;
  onExpandedChange: (expanded: boolean) => void;
  onRowLimitChange: (rowKey: MediaRowKey, nextLimit: number) => void;
  resolvedDesign3CategoryColors: Record<MediaRowKey, string>;
  audioPlayerMode: AudioPlayerMode;
  isAdminSelectionMode: boolean;
  selectedBatchIds: ReadonlySet<string>;
  favoritePhotoSet: ReadonlySet<string>;
  recentlyQueuedKey: string | null;
  recentlyNextKey: string | null;
  onOpenCategory: (nextCategory: CategoryKey) => void;
  onToggleSelect: (mediaId: string) => void;
  onOpenDetail: (mediaId: string, intent?: 'auto' | 'play' | 'episodes') => void;
  onPlayItem: (item: NasMediaItem, episode?: NasSeriesEpisode) => void;
  onToggleWatchlist: (mediaId: string) => void;
  onToggleFavoritePhoto?: (photoId: string) => void;
  onQueueAdd: (item: NasMediaItem, episode?: NasSeriesEpisode) => void;
  onQueuePlayNext?: (item: NasMediaItem, episode?: NasSeriesEpisode) => void;
  onMarkWatchedState: (
    mediaId: string,
    scope: 'item' | 'episode',
    watched: boolean,
    episode?: { season: number; episode: number }
  ) => void;
  onStartPhotoSlideshow?: (
    images: NasMediaItem[],
    startIndex?: number,
    albumTitle?: string | null,
    musicItemId?: string | null
  ) => void;
  design3RowTrackRefs: React.RefObject<Record<string, HTMLDivElement | null>>;
  onScrollHorizontalTrackBy: (
    track: HTMLDivElement | null,
    dir: -1 | 1,
    rowKey?: MediaRowKey,
    totalCount?: number,
    expandRow?: (minNeeded: number) => void
  ) => void;
  design4HeroNode: React.ReactNode;
  tvSpotlightNode: React.ReactNode;
  askDuckNode: React.ReactNode;
  recommendationsNode: React.ReactNode;
  duckRadarNode: React.ReactNode;
  quickTilesNode: React.ReactNode;
  d3BottomQuickActionsNode: React.ReactNode;
}

const HomeSectionsFeed = React.memo<HomeSectionsFeedProps>(
  ({
    loading,
    isTv,
    isCompactTv,
    isDesign3,
    isDesign4,
    hasTopHomeControls,
    visibleHomeSections,
    initialAboveFoldSectionCount,
    initialExpanded,
    rowMap,
    aboveFoldMediaRowKeys,
    tvRowLimitsRef,
    mountedCountRef,
    ensureMountedRef,
    onExpandedChange,
    onRowLimitChange,
    resolvedDesign3CategoryColors,
    audioPlayerMode,
    isAdminSelectionMode,
    selectedBatchIds,
    favoritePhotoSet,
    recentlyQueuedKey,
    recentlyNextKey,
    onOpenCategory,
    onToggleSelect,
    onOpenDetail,
    onPlayItem,
    onToggleWatchlist,
    onToggleFavoritePhoto,
    onQueueAdd,
    onQueuePlayNext,
    onMarkWatchedState,
    onStartPhotoSlideshow,
    design3RowTrackRefs,
    onScrollHorizontalTrackBy,
    design4HeroNode,
    tvSpotlightNode,
    askDuckNode,
    recommendationsNode,
    duckRadarNode,
    quickTilesNode,
    d3BottomQuickActionsNode,
  }) => {
    const [mountedHomeSectionCount, setMountedHomeSectionCount] = useState<number>(() =>
      initialExpanded
        ? Number.MAX_SAFE_INTEGER
        : Math.max(initialAboveFoldSectionCount, isTv ? 5 : 4)
    );
    const [wave2Ready, setWave2Ready] = useState<boolean>(false);
    const homeTailSentinelRef = useRef<HTMLDivElement | null>(null);
    const effectiveMountedSectionCount = Math.max(
      initialAboveFoldSectionCount,
      mountedHomeSectionCount
    );
    mountedCountRef.current = effectiveMountedSectionCount;

    const ensureMountedUpTo = useCallback(
      (minCount: number) => {
        setMountedHomeSectionCount((prev) => {
          const clamped = Math.min(visibleHomeSections.length, Math.max(prev, minCount));
          return clamped > prev ? clamped : prev;
        });
      },
      [visibleHomeSections.length]
    );

    useEffect(() => {
      ensureMountedRef.current = (minCount: number) => {
        startTransition(() => {
          ensureMountedUpTo(minCount);
        });
      };
      return () => {
        ensureMountedRef.current = null;
      };
    }, [ensureMountedRef, ensureMountedUpTo]);

    useEffect(() => {
      onExpandedChange(
        effectiveMountedSectionCount >= Math.max(1, visibleHomeSections.length)
      );
    }, [effectiveMountedSectionCount, visibleHomeSections.length, onExpandedChange]);

    // Wave 2 eager cover warm-up for rows after Movie/Series (excluding raw NAS image files).
    // Fires politely right after first paint so covers past "Serien" never stall until scroll.
    useEffect(() => {
      if (loading || visibleHomeSections.length === 0 || wave2Ready) {
        return;
      }
      let cancelled = false;
      let timerId: number | null = null;
      let idleId: number | null = null;
      const win = window as Window & {
        requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number;
        cancelIdleCallback?: (id: number) => void;
      };

      const trigger = () => {
        if (cancelled) return;
        if (isTv && isTvRemoteBusy(600)) {
          timerId = window.setTimeout(trigger, 320);
          return;
        }
        startTransition(() => {
          setWave2Ready(true);
        });
      };

      if (typeof win.requestIdleCallback === 'function') {
        idleId = win.requestIdleCallback(trigger, { timeout: isTv ? 450 : 220 });
      } else {
        timerId = window.setTimeout(trigger, isTv ? 260 : 120);
      }

      return () => {
        cancelled = true;
        if (timerId !== null) window.clearTimeout(timerId);
        if (idleId !== null && typeof win.cancelIdleCallback === 'function') {
          win.cancelIdleCallback(idleId);
        }
      };
    }, [loading, visibleHomeSections.length, wave2Ready, isTv]);

    useEffect(() => {
      if (loading || visibleHomeSections.length === 0) {
        return;
      }
      if (effectiveMountedSectionCount >= visibleHomeSections.length) {
        return;
      }
      if (isTv) {
        // On TV, politely mount remaining rows in small idle steps so D-Pad input stays
        // instant while rows past "Serien" are already mounted and warmed before scrolling.
        let cancelled = false;
        let timerId: number | null = null;
        const stepMount = () => {
          if (cancelled) return;
          if (document.visibilityState === 'hidden' || isTvRemoteBusy(700)) {
            timerId = window.setTimeout(stepMount, 450);
            return;
          }
          startTransition(() => {
            setMountedHomeSectionCount((prev) => {
              const base = Math.max(initialAboveFoldSectionCount, prev);
              const next = Math.min(visibleHomeSections.length, base + 2);
              return next > prev ? next : prev;
            });
          });
        };
        timerId = window.setTimeout(stepMount, 550);
        return () => {
          cancelled = true;
          if (timerId !== null) window.clearTimeout(timerId);
        };
      }
      let cancelled = false;
      const rafId = window.requestAnimationFrame(() => {
        if (cancelled) return;
        startTransition(() => {
          if (effectiveMountedSectionCount < visibleHomeSections.length) {
            setMountedHomeSectionCount(visibleHomeSections.length);
          }
        });
      });
      return () => {
        cancelled = true;
        window.cancelAnimationFrame(rafId);
      };
    }, [
      loading,
      visibleHomeSections.length,
      effectiveMountedSectionCount,
      initialAboveFoldSectionCount,
      isTv,
    ]);

    useEffect(() => {
      if (loading || effectiveMountedSectionCount >= visibleHomeSections.length) {
        return;
      }
      const sentinel = homeTailSentinelRef.current;
      if (!sentinel || typeof IntersectionObserver === 'undefined') return;
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            startTransition(() => {
              setMountedHomeSectionCount((prev) =>
                Math.min(
                  visibleHomeSections.length,
                  Math.max(initialAboveFoldSectionCount, prev) + (isTv ? 3 : 4)
                )
              );
            });
          }
        },
        { rootMargin: isTv ? '1400px 0px' : '900px 0px' }
      );
      observer.observe(sentinel);
      return () => observer.disconnect();
    }, [
      loading,
      effectiveMountedSectionCount,
      visibleHomeSections.length,
      initialAboveFoldSectionCount,
      isTv,
    ]);

    const mountedHomeSections = useMemo(
      () =>
        effectiveMountedSectionCount >= visibleHomeSections.length
          ? visibleHomeSections
          : visibleHomeSections.slice(0, effectiveMountedSectionCount),
      [visibleHomeSections, effectiveMountedSectionCount]
    );

    const firstVisibleHomeSectionKey = visibleHomeSections[0] ?? null;
    const defaultRowLimit = isTv ? 8 : 14;

    return (
      <div
        data-dp-home-feed="true"
        className={
          isDesign4
            ? isTv
              ? 'space-y-5'
              : 'space-y-6'
            : isCompactTv
              ? 'space-y-3'
              : isTv
                ? 'space-y-4'
                : 'space-y-8'
        }
      >
        {design4HeroNode}
        {mountedHomeSections.map((sectionKey) => {
          if (sectionKey === 'tv_spotlight') return tvSpotlightNode;
          if (sectionKey === 'ask_duck') return askDuckNode;
          if (sectionKey === 'recommendations') return recommendationsNode;
          if (sectionKey === 'duck_radar') return duckRadarNode;
          if (sectionKey === 'quick_tiles') return quickTilesNode;
          const row = rowMap[sectionKey];
          const isFirstSection = firstVisibleHomeSectionKey === sectionKey;
          const isAboveFoldMediaRow = aboveFoldMediaRowKeys.has(row.key);
          const initialRowLimit = tvRowLimitsRef.current[row.key] ?? defaultRowLimit;
          return (
            <HomeMediaRowSection
              key={row.key}
              row={row}
              initialLimit={initialRowLimit}
              onRowLimitChange={onRowLimitChange}
              isTv={isTv}
              isCompactTv={isCompactTv}
              isDesign3={isDesign3}
              isDesign4={isDesign4}
              isFirstSection={isFirstSection}
              hasTopHomeControls={hasTopHomeControls}
              isAboveFoldMediaRow={isAboveFoldMediaRow}
              eagerWave2={wave2Ready && row.key !== 'image'}
              rowColorHex={resolvedDesign3CategoryColors[row.key] ?? '#FBBF24'}
              audioPlayerMode={audioPlayerMode}
              isAdminSelectionMode={isAdminSelectionMode}
              selectedBatchIds={selectedBatchIds}
              favoritePhotoSet={favoritePhotoSet}
              recentlyQueuedKey={recentlyQueuedKey}
              recentlyNextKey={recentlyNextKey}
              onOpenCategory={onOpenCategory}
              onToggleSelect={onToggleSelect}
              onOpenDetail={onOpenDetail}
              onPlayItem={onPlayItem}
              onToggleWatchlist={onToggleWatchlist}
              onToggleFavoritePhoto={onToggleFavoritePhoto}
              onQueueAdd={onQueueAdd}
              onQueuePlayNext={onQueuePlayNext}
              onMarkWatchedState={onMarkWatchedState}
              onStartPhotoSlideshow={onStartPhotoSlideshow}
              design3RowTrackRefs={design3RowTrackRefs}
              onScrollHorizontalTrackBy={onScrollHorizontalTrackBy}
            />
          );
        })}
        {mountedHomeSections.length < visibleHomeSections.length && (
          <div ref={homeTailSentinelRef} aria-hidden="true" className="h-4 w-full" />
        )}
        {isDesign3 &&
          mountedHomeSections.length >= visibleHomeSections.length &&
          d3BottomQuickActionsNode}
      </div>
    );
  }
);
HomeSectionsFeed.displayName = 'HomeSectionsFeed';

const ALPHABET_INITIAL_LETTERS = [
  'A',
  'B',
  'C',
  'D',
  'E',
  'F',
  'G',
  'H',
  'I',
  'J',
  'K',
  'L',
  'M',
  'N',
  'O',
  'P',
  'Q',
  'R',
  'S',
  'T',
  'U',
  'V',
  'W',
  'X',
  'Y',
  'Z',
  '0-9',
] as const;

function getTitleInitialBucket(rawTitle?: string | null): string {
  const cleaned = (rawTitle ?? '').trim().replace(/^[\s"'„“‚‘«»()[\]{}¡¿]+/, '');
  if (!cleaned) return '0-9';
  const firstChar = cleaned[0];
  if (firstChar === 'ß') return 'S';
  const normalized = firstChar
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
  if (/^[A-Z]$/.test(normalized)) {
    return normalized;
  }
  return '0-9';
}

type PersistedLibraryUiState = {
  tvRowLimits: Partial<Record<MediaRowKey, number>>;
  selectedCategory: CategoryKey;
  selectedInitialLetter: string | null;
  selectedGenre: string;
  entityFilter: {
    kind: 'cast' | 'director' | 'studio';
    value: string;
  } | null;
  sortOption: SortOption;
  searchQuery: string;
  selectedPhotoAlbumKey: string | null;
  selectedMemoryAlbumKey: string | null;
  photoFilterFavoritesOnly: boolean;
  musicSubView: 'all' | 'artists' | 'albums' | 'playlists';
  selectedMusicArtistKey: string | null;
  selectedMusicAlbumKey: string | null;
  selectedMediaId: string | null;
  activeSeason: number;
  homeSectionsExpanded?: boolean;
};

let persistedLibraryUiState: PersistedLibraryUiState | null = null;
let lastObservedHomeResetSignal = 0;

const MediaLibraryViewComponent: React.FC<MediaLibraryViewProps> = ({
  items,
  loading,
  recommendations,
  recommendationsLoading,
  calendarReleases,
  filmStarts = [],
  calendarNotificationMode = 'favorites_all',
  calendarSeriesStartsScope,
  calendarNewEpisodesScope,
  filmNotificationMode = 'favorites',
  homeSectionOrder = DEFAULT_HOME_ROW_ORDER,
  hiddenHomeSections = [],
  showHomeCategoryTabs = false,
  showHomeFilterSearch = false,
  audioPlayerMode = 'internal',
  duckAssistantEnabled = true,
  assistantAvatarUrl = DEFAULT_ASSISTANT_AVATAR_URL,
  userFskLimit = 18,
  homeResetSignal = 0,
  savedCollections = [],
  onRefreshRecommendations,
  onAskDuck,
  onSaveCollection,
  onDeleteCollection,
  onBatchAddWatchlist,
  onStartPlaylist,
  onOpenCalendar,
  onOpenFilmStarts,
  onOpenAssistant,
  onOpenProfile,
  onPlayItem,
  onToggleWatchlist,
  onAddToQueue,
  onMarkWatchedState,
  isAdmin = false,
  onSelectExistingCover,
  onRateMedia,
  onReportMediaError,
  onUpdateMediaMetadata,
  onEnrichMetadata,
  enrichingMetadata = false,
  onBatchEnrichSelectedMetadata,
  batchEnrichingMetadata = false,
  onRunNasScan,
  scanningNas = false,
  offlineDownloads = {},
  offlineProgressMap = {},
  onDownloadOffline,
  onDownloadSeasonOffline,
  onPlayOffline,
  onDeleteOffline,
  batterySaverReducePolling = false,
  pendingDetailRequest = null,
  onConsumePendingDetailRequest,
  isDesign3 = false,
  isDesign4 = false,
  isDesign5 = false,
  design3CategoryColors,
  design5Config,
  design5CustomPalette,
  design5BlockedTiles = [],
  design5AdminDefaultLayout = null,
  onUpdateDesign5Config,
  userDisplayName = '',
  offlineDownloadsCount = 0,
  onOpenDownloads,
  onOpenStatistics,
  onToggleNotifications,
  unreadNotificationsCount = 0,
  pendingAskDuckRequest = null,
  onConsumePendingAskDuckRequest,
  musicPlaylists = [],
  onCreateMusicPlaylist,
  onDeleteMusicPlaylist,
  onAddTrackToMusicPlaylist,
  onRemoveTrackFromMusicPlaylist,
  onPlayMusicPlaylist,
  onPrependPlayNext,
  favoritePhotoIds = [],
  onToggleFavoritePhoto,
  photoSlideshowOptions = null,
  onCouplePhotoAlbumPlaylist,
  onStartPhotoSlideshow,
  authToken = null,
  onOpenTvQrInput,
  loadError = null,
  onRetryLoad,
  retryingLoad = false,
  autoRetryStatus = null,
  onReauth,
  reduceMotion = false,
}) => {
  const resolvedDesign3CategoryColors = useMemo(
    () => normalizeDesign3CategoryColors(design3CategoryColors),
    [design3CategoryColors]
  );
  const displayInfo = useDeviceDisplay();
  const isCompactTv = displayInfo.isTv && displayInfo.tvScaleTier === 'compact';
  const infoCardLayout = useMemo(
    () => getMediaInfoCardLayout(displayInfo, 'wide'),
    [displayInfo]
  );
  const initialUi = persistedLibraryUiState;
  const tvRowLimitsRef = useRef<Partial<Record<MediaRowKey, number>>>(
    initialUi?.tvRowLimits ?? {}
  );
  const initialHomeSectionsExpanded = Boolean(
    !displayInfo.isTv && initialUi?.homeSectionsExpanded
  );
  const homeSectionsExpandedRef = useRef<boolean>(initialHomeSectionsExpanded);
  const mountedHomeSectionCountRef = useRef<number>(
    displayInfo.isTv ? 5 : initialHomeSectionsExpanded ? Number.MAX_SAFE_INTEGER : 4
  );
  const visibleHomeSectionsCountRef = useRef<number>(0);
  const ensureHomeSectionsMountedRef = useRef<((minCount: number) => void) | null>(null);
  const handleHomeSectionsExpandedChange = useCallback((expanded: boolean) => {
    homeSectionsExpandedRef.current = expanded;
    if (persistedLibraryUiState) {
      persistedLibraryUiState.homeSectionsExpanded = expanded;
    }
  }, []);
  const initialCategoryGridLimit = displayInfo.isTv ? 12 : 36;
  const [categoryGridLimit, setCategoryGridLimit] = useState<number>(initialCategoryGridLimit);
  const categoryGridTailRef = useRef<HTMLDivElement | null>(null);
  const handleRowLimitChange = useCallback((rowKey: MediaRowKey, nextLimit: number) => {
    tvRowLimitsRef.current = { ...tvRowLimitsRef.current, [rowKey]: nextLimit };
  }, []);
  const preferredSeasonForMediaRef = useRef<{ mediaId: string; season: number } | null>(null);
  const duckRadarTrackRef = useRef<HTMLDivElement | null>(null);
  const duckRadarScrollRafRef = useRef<number | null>(null);
  const duckRadarIndexRef = useRef<number>(0);
  const [duckRadarIndex, setDuckRadarIndex] = useState(0);
  const design3RowTrackRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [selectedCategory, setSelectedCategory] = useState<CategoryKey>(
    () => initialUi?.selectedCategory ?? 'all'
  );
  const [selectedInitialLetter, setSelectedInitialLetter] = useState<string | null>(
    () => initialUi?.selectedInitialLetter ?? null
  );
  const prevSelectedCategoryRef = useRef<CategoryKey>(selectedCategory);
  const [selectedGenre, setSelectedGenre] = useState<string>(() => initialUi?.selectedGenre ?? 'all');
  const [entityFilter, setEntityFilter] = useState<{
    kind: 'cast' | 'director' | 'studio';
    value: string;
  } | null>(() => initialUi?.entityFilter ?? null);
  const [sortOption, setSortOption] = useState<SortOption>(() => initialUi?.sortOption ?? 'alpha_asc');
  const [searchQuery, setSearchQuery] = useState(() => initialUi?.searchQuery ?? '');
  const [newMusicPlaylistName, setNewMusicPlaylistName] = useState('');
  const [playlistFeedback, setPlaylistFeedback] = useState<string | null>(null);
  const [selectedPhotoAlbumKey, setSelectedPhotoAlbumKey] = useState<string | null>(
    () => initialUi?.selectedPhotoAlbumKey ?? null
  );
  const [selectedMemoryAlbumKey, setSelectedMemoryAlbumKey] = useState<string | null>(
    () => initialUi?.selectedMemoryAlbumKey ?? null
  );
  const [photoFilterFavoritesOnly, setPhotoFilterFavoritesOnly] = useState<boolean>(
    () => initialUi?.photoFilterFavoritesOnly ?? false
  );
  const [musicSubView, setMusicSubView] = useState<'all' | 'artists' | 'albums' | 'playlists'>(
    () => initialUi?.musicSubView ?? 'all'
  );
  const [selectedMusicArtistKey, setSelectedMusicArtistKey] = useState<string | null>(
    () => initialUi?.selectedMusicArtistKey ?? null
  );
  const [selectedMusicAlbumKey, setSelectedMusicAlbumKey] = useState<string | null>(
    () => initialUi?.selectedMusicAlbumKey ?? null
  );
  const [selectedPhotoExif, setSelectedPhotoExif] = useState<PhotoExifInfo | null>(null);
  const [selectedPhotoExifLoading, setSelectedPhotoExifLoading] = useState(false);
  const [selectedMediaId, setSelectedMediaId] = useState<string | null>(
    () => initialUi?.selectedMediaId ?? null
  );
  const [activeSeason, setActiveSeason] = useState<number>(() => initialUi?.activeSeason ?? 1);
  const detailOpenIntentRef = useRef<{
    mediaId: string;
    intent: 'auto' | 'play' | 'episodes';
  } | null>(null);
  const detailScrollRef = useRef<HTMLDivElement | null>(null);
  const lastPositionedTvDetailIdRef = useRef<string | null>(initialUi?.selectedMediaId ?? null);
  const lastOpenedSeasonMediaIdRef = useRef<string | null>(initialUi?.selectedMediaId ?? null);
  const [recentlyQueuedKey, setRecentlyQueuedKey] = useState<string | null>(null);
  const [recentlyNextKey, setRecentlyNextKey] = useState<string | null>(null);
  const [design5ChipFilter, setDesign5ChipFilter] = useState<
    'all' | 'new' | 'unwatched' | 'favorites'
  >('all');

  useEffect(() => {
    if (prevSelectedCategoryRef.current !== selectedCategory) {
      prevSelectedCategoryRef.current = selectedCategory;
      setSelectedInitialLetter(null);
      setDesign5ChipFilter('all');
    }
  }, [selectedCategory]);

  useEffect(() => {
    setCategoryGridLimit(initialCategoryGridLimit);
  }, [
    initialCategoryGridLimit,
    selectedCategory,
    selectedInitialLetter,
    selectedGenre,
    searchQuery,
    sortOption,
    design5ChipFilter,
    selectedPhotoAlbumKey,
    selectedMemoryAlbumKey,
    photoFilterFavoritesOnly,
    selectedMusicArtistKey,
    selectedMusicAlbumKey,
  ]);

  useEffect(() => {
    persistedLibraryUiState = {
      tvRowLimits: tvRowLimitsRef.current,
      selectedCategory,
      selectedInitialLetter,
      selectedGenre,
      entityFilter,
      sortOption,
      searchQuery,
      selectedPhotoAlbumKey,
      selectedMemoryAlbumKey,
      photoFilterFavoritesOnly,
      musicSubView,
      selectedMusicArtistKey,
      selectedMusicAlbumKey,
      selectedMediaId,
      activeSeason,
      homeSectionsExpanded: homeSectionsExpandedRef.current,
    };
  }, [
    selectedCategory,
    selectedInitialLetter,
    selectedGenre,
    entityFilter,
    sortOption,
    searchQuery,
    selectedPhotoAlbumKey,
    selectedMemoryAlbumKey,
    photoFilterFavoritesOnly,
    musicSubView,
    selectedMusicArtistKey,
    selectedMusicAlbumKey,
    selectedMediaId,
    activeSeason,
  ]);

  type TvSectionGateKey = 'ask_duck' | 'recommendations' | 'duck_radar';
  const [activeTvSectionGate, setActiveTvSectionGate] = useState<TvSectionGateKey | null>(null);
  const activeTvSectionGateRef = useRef<TvSectionGateKey | null>(null);
  activeTvSectionGateRef.current = activeTvSectionGate;
  const askDuckSectionRef = useRef<HTMLElement | null>(null);
  const recommendationsSectionRef = useRef<HTMLElement | null>(null);
  const duckRadarSectionRef = useRef<HTMLElement | null>(null);
  const askDuckInputRef = useRef<HTMLInputElement | null>(null);

  const getTvGateSectionElement = useCallback((key: TvSectionGateKey): HTMLElement | null => {
    if (key === 'ask_duck') return askDuckSectionRef.current;
    if (key === 'recommendations') return recommendationsSectionRef.current;
    return duckRadarSectionRef.current;
  }, []);

  const activateTvSectionGate = useCallback(
    (key: TvSectionGateKey) => {
      setActiveTvSectionGate(key);
      activeTvSectionGateRef.current = key;
      window.requestAnimationFrame(() => {
        const sectionEl = getTvGateSectionElement(key);
        if (!sectionEl || !sectionEl.isConnected) return;
        if (key === 'ask_duck' && askDuckInputRef.current && askDuckInputRef.current.isConnected) {
          focusSpatialElement(askDuckInputRef.current, true);
          activateTvTextInput(askDuckInputRef.current);
          return;
        }
        const initial = pickInitialSpatialElementInScope(sectionEl);
        if (initial) {
          focusSpatialElement(initial, true);
        }
      });
    },
    [getTvGateSectionElement]
  );

  const closeTvSectionGate = useCallback(
    (refocusOuter = true) => {
      const cur = activeTvSectionGateRef.current;
      if (!cur) return;
      setActiveTvSectionGate(null);
      activeTvSectionGateRef.current = null;
      if (!refocusOuter) return;
      window.requestAnimationFrame(() => {
        const sectionEl = getTvGateSectionElement(cur);
        if (sectionEl && sectionEl.isConnected) {
          focusSpatialElement(sectionEl, true);
        }
      });
    },
    [getTvGateSectionElement]
  );

  const activateTvSectionGateRef = useRef(activateTvSectionGate);
  activateTvSectionGateRef.current = activateTvSectionGate;
  const closeTvSectionGateRef = useRef(closeTvSectionGate);
  closeTvSectionGateRef.current = closeTvSectionGate;
  const handleLibraryBackStepRef = useRef<() => boolean>(() => false);
  handleLibraryBackStepRef.current = () => {
    const active = document.activeElement;
    if (
      active instanceof HTMLElement &&
      isTvTextInputControl(active) &&
      active.dataset.tvInputActive === 'true'
    ) {
      deactivateTvTextInput(active);
      return true;
    }
    if (trailerModalOpen) {
      setTrailerModalOpen(false);
      return true;
    }
    if (errorReportTarget) {
      setErrorReportTarget(null);
      return true;
    }
    if (watchDateTarget) {
      if (watchDateTarget.step === 'custom') {
        setWatchDateTarget((prev) => (prev ? { ...prev, step: 'choose' } : null));
      } else {
        setWatchDateTarget(null);
      }
      return true;
    }
    if (coverPickerOpen) {
      setCoverPickerOpen(false);
      return true;
    }
    if (manualSearchOpen) {
      setManualSearchOpen(false);
      return true;
    }
    if (selectedMediaId) {
      setSelectedMediaId(null);
      return true;
    }
    if (activeTvSectionGateRef.current) {
      closeTvSectionGateRef.current(true);
      return true;
    }
    if (showAskDuckInfo) {
      setShowAskDuckInfo(false);
      return true;
    }
    if (showRadarScopeInfo) {
      setShowRadarScopeInfo(false);
      return true;
    }
    if (selectionMode) {
      setSelectionMode(false);
      setSelectedBatchIds(new Set());
      return true;
    }
    if (entityFilter) {
      setEntityFilter(null);
      return true;
    }
    if (selectedCategory === 'image' && selectedPhotoAlbumKey) {
      setSelectedPhotoAlbumKey(null);
      return true;
    }
    if (selectedCategory === 'music') {
      if (selectedMusicAlbumKey) {
        setSelectedMusicAlbumKey(null);
        return true;
      }
      if (selectedMusicArtistKey) {
        setSelectedMusicArtistKey(null);
        return true;
      }
      if (musicSubView !== 'all') {
        setMusicSubView('all');
        return true;
      }
    }
    if (selectedGenre !== 'all') {
      setSelectedGenre('all');
      return true;
    }
    if (searchQuery.trim().length > 0) {
      setSearchQuery('');
      return true;
    }
    if (selectedInitialLetter !== null) {
      setSelectedInitialLetter(null);
      return true;
    }
    if (selectedCategory !== 'all') {
      resetSpatialTvScrollCache();
      setCategoryGridLimit(initialCategoryGridLimit);
      setSelectedCategory('all');
      window.scrollTo(0, 0);
      window.requestAnimationFrame(() => {
        const curRoot = libraryRootRef.current;
        if (!curRoot) return;
        const first = pickInitialSpatialElementInScope(curRoot);
        if (first) {
          focusSpatialElement(first, true);
        }
      });
      return true;
    }
    if (displayInfo.isTv && window.scrollY > 140) {
      resetSpatialTvScrollCache();
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
      const curRoot = libraryRootRef.current;
      if (curRoot) {
        const first = pickInitialSpatialElementInScope(curRoot);
        if (first) {
          focusSpatialElement(first, true);
        }
      }
      return true;
    }
    return false;
  };

  useEffect(() => {
    const win = window as Window & {
      __entencenterLibraryBackStep?: () => boolean;
    };
    const handler = () => handleLibraryBackStepRef.current();
    win.__entencenterLibraryBackStep = handler;
    return () => {
      if (win.__entencenterLibraryBackStep === handler) {
        delete win.__entencenterLibraryBackStep;
      }
    };
  }, []);

  useEffect(() => {
    if (!displayInfo.isTv) {
      setActiveTvSectionGate(null);
      activeTvSectionGateRef.current = null;
    }
  }, [displayInfo.isTv]);

  const getTvGateSectionProps = useCallback(
    (gateKey: TvSectionGateKey) => {
      const isTvGate = displayInfo.isTv;
      const isLocked = isTvGate && activeTvSectionGate !== gateKey;
      const isUnlocked = isTvGate && activeTvSectionGate === gateKey;
      return {
        'data-dp-tv-gate': isTvGate ? gateKey : undefined,
        'data-dp-tv-gate-locked': isLocked ? 'true' : undefined,
        tabIndex: isLocked ? 0 : undefined,
        onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => {
          if (!isLocked) return;
          if (e.key === 'Enter' || e.key === 'NumpadEnter' || e.key === 'Select') {
            e.preventDefault();
            e.stopPropagation();
            activateTvSectionGate(gateKey);
          }
        },
        onClick: (e: React.MouseEvent<HTMLElement>) => {
          if (!isLocked) return;
          if (e.target === e.currentTarget) {
            activateTvSectionGate(gateKey);
          }
        },
        onBlurCapture: (e: React.FocusEvent<HTMLElement>) => {
          if (!isUnlocked) return;
          const nextTarget = e.relatedTarget;
          if (nextTarget instanceof Node && !e.currentTarget.contains(nextTarget)) {
            startTransition(() => {
              setActiveTvSectionGate((cur) => (cur === gateKey ? null : cur));
            });
          }
        },
      };
    },
    [displayInfo.isTv, activeTvSectionGate, activateTvSectionGate]
  );

  const [askDuckQuery, setAskDuckQuery] = useState('');
  const [askDuckMode, setAskDuckMode] = useState<AskDuckMode>('auto');
  const [askDuckLoading, setAskDuckLoading] = useState(false);
  const [askDuckError, setAskDuckError] = useState<string | null>(null);
  const [askDuckResult, setAskDuckResult] = useState<AskDuckResponse | null>(null);
  const [askDuckActionFeedback, setAskDuckActionFeedback] = useState<string | null>(null);
  const [showAskDuckInfo, setShowAskDuckInfo] = useState(false);
  const [showRadarScopeInfo, setShowRadarScopeInfo] = useState(false);
  const [showDesign3RadarDetails, setShowDesign3RadarDetails] = useState(false);
  const [showDesign3AskDuckExpanded, setShowDesign3AskDuckExpanded] = useState(false);
  const [savingCollection, setSavingCollection] = useState(false);
  const [batchAddingWatchlist, setBatchAddingWatchlist] = useState(false);
  const [isVoiceListening, setIsVoiceListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [coverPickerOpen, setCoverPickerOpen] = useState(false);
  const [coverLoadingMore, setCoverLoadingMore] = useState(false);
  const [customCoverUrlInput, setCustomCoverUrlInput] = useState('');
  const [manualSearchOpen, setManualSearchOpen] = useState(false);
  const [manualSearchQuery, setManualSearchQuery] = useState('');
  const [manualSearchKind, setManualSearchKind] = useState<'movie' | 'series'>('movie');
  const [manualSearchLoading, setManualSearchLoading] = useState(false);
  const [manualSearchResults, setManualSearchResults] = useState<MediaOnlineSearchCandidate[]>([]);
  const [manualSearchFeedback, setManualSearchFeedback] = useState<string | null>(null);
  const [trailerModalOpen, setTrailerModalOpen] = useState(false);
  const [trailerLoading, setTrailerLoading] = useState(false);
  const [trailerError, setTrailerError] = useState<string | null>(null);
  const [trailerList, setTrailerList] = useState<MediaTrailerOption[]>([]);
  const [activeTrailerIdx, setActiveTrailerIdx] = useState(0);
  const [trailerTargetMedia, setTrailerTargetMedia] = useState<NasMediaItem | null>(null);
  const [watchDateTarget, setWatchDateTarget] = useState<{
    item: NasMediaItem;
    scope: 'item' | 'season' | 'episode';
    episode?: { season: number; episode: number; title?: string };
    seasonMeta?: {
      season: number;
      episodeCount?: number;
      runtimeMinutes?: number;
      releaseDate?: string | null;
      seasonTitle?: string;
    };
    step: 'choose' | 'custom';
  } | null>(null);
  const [missingSeasons, setMissingSeasons] = useState<SeriesMissingSeasonInfo[]>([]);
  const [missingSeasonsLoading, setMissingSeasonsLoading] = useState(false);
  const [activeMissingSeason, setActiveMissingSeason] = useState<number | null>(null);
  const [customWatchDate, setCustomWatchDate] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')}`;
  });
  const [customWatchTime, setCustomWatchTime] = useState<string>(() => {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(
      2,
      '0'
    )}`;
  });
  const [customWatchError, setCustomWatchError] = useState<string | null>(null);
  const [secondaryEnrichingId, setSecondaryEnrichingId] = useState<string | null>(null);
  const autoAttemptedSecondaryIdsRef = useRef<Set<string>>(new Set());
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedBatchIds, setSelectedBatchIds] = useState<Set<string>>(() => new Set());
  const [batchRefreshFeedback, setBatchRefreshFeedback] = useState<{
    message: string;
    tone: 'success' | 'info' | 'error';
  } | null>(null);
  const [errorReportTarget, setErrorReportTarget] = useState<{
    item: NasMediaItem;
    episode?: NasSeriesEpisode;
  } | null>(null);
  const [errorReportReason, setErrorReportReason] = useState<MediaErrorReason | null>(null);
  const [errorReportCustomText, setErrorReportCustomText] = useState('');
  const [errorReportSubmitting, setErrorReportSubmitting] = useState(false);
  const [errorReportFormError, setErrorReportFormError] = useState<string | null>(null);
  const [errorReportFeedback, setErrorReportFeedback] = useState<string | null>(null);
  const [offlineDeleteInfo, setOfflineDeleteInfo] = useState<string | null>(null);
  const speechRecRef = React.useRef<{
    stop: () => void;
    abort?: () => void;
  } | null>(null);
  const tvGridExpandTimerRef = useRef<number | null>(null);
  const tvGridExpandRafRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (tvGridExpandTimerRef.current !== null) {
        window.clearTimeout(tvGridExpandTimerRef.current);
        tvGridExpandTimerRef.current = null;
      }
      if (tvGridExpandRafRef.current !== null) {
        window.cancelAnimationFrame(tvGridExpandRafRef.current);
        tvGridExpandRafRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (homeResetSignal > 0 && homeResetSignal !== lastObservedHomeResetSignal) {
      lastObservedHomeResetSignal = homeResetSignal;
      persistedLibraryUiState = null;
      setSelectedCategory('all');
      setSelectedInitialLetter(null);
      setSelectedMediaId(null);
      setActiveMissingSeason(null);
      setCoverPickerOpen(false);
      setManualSearchOpen(false);
      setWatchDateTarget(null);
      setErrorReportTarget(null);
      setOfflineDeleteInfo(null);
      setShowAskDuckInfo(false);
      setSearchQuery('');
      setSelectedGenre('all');
      setEntityFilter(null);
      setSortOption('alpha_asc');
      setSelectionMode(false);
      setSelectedBatchIds(new Set());
      setBatchRefreshFeedback(null);
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
      window.requestAnimationFrame(() => {
        window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
      });
    }
  }, [homeResetSignal]);

  useEffect(() => {
    const validIds = new Set(items.map((it) => it.id));
    setSelectedBatchIds((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (validIds.has(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [items]);

  useEffect(() => {
    if (!showHomeFilterSearch) {
      setSelectedGenre('all');
      setSearchQuery('');
    }
  }, [showHomeFilterSearch]);

  useEffect(() => {
    duckRadarIndexRef.current = duckRadarIndex;
  }, [duckRadarIndex]);

  useEffect(() => {
    return () => {
      if (duckRadarScrollRafRef.current !== null) {
        window.cancelAnimationFrame(duckRadarScrollRafRef.current);
      }
    };
  }, []);

  const nativeVoiceReqIdRef = useRef<string | null>(null);
  const executeAskDuckRef = useRef<(rawText: string, modeOverride?: AskDuckMode) => Promise<void>>(
    async () => {}
  );
  const toggleVoiceSearchRef = useRef<() => void>(() => {});

  useEffect(() => {
    const onNativeVoiceResult = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          ok?: boolean;
          transcript?: string;
          cancelled?: boolean;
          error?: string;
          requestId?: string;
        }>
      ).detail;
      if (!detail || !nativeVoiceReqIdRef.current) return;
      if (detail.requestId && detail.requestId !== nativeVoiceReqIdRef.current) return;
      nativeVoiceReqIdRef.current = null;
      setIsVoiceListening(false);
      if (detail.ok && detail.transcript && detail.transcript.trim().length > 0) {
        const spoken = detail.transcript.trim();
        setVoiceError(null);
        setAskDuckQuery(spoken);
        void executeAskDuckRef.current(spoken);
      } else if (!detail.cancelled && detail.error) {
        setVoiceError(detail.error);
      }
    };
    window.addEventListener('entencenter-native-voice-result', onNativeVoiceResult);
    return () => {
      window.removeEventListener('entencenter-native-voice-result', onNativeVoiceResult);
      try {
        speechRecRef.current?.abort?.();
      } catch {
        // Ignorieren
      }
    };
  }, []);

  const executeAskDuck = async (rawText: string, modeOverride?: AskDuckMode) => {
    const trimmed = rawText.trim();
    if (!trimmed) {
      setAskDuckError('Bitte gib eine Frage oder ein Suchkriterium für die Ente ein.');
      return;
    }
    setAskDuckError(null);
    setAskDuckActionFeedback(null);
    setVoiceError(null);
    setAskDuckLoading(true);
    try {
      const response = await onAskDuck(trimmed, modeOverride ?? askDuckMode);
      setAskDuckResult(response);
    } catch (err) {
      setAskDuckError(
        err instanceof Error
          ? err.message
          : 'Die Suche über „Frag die Ente“ ist fehlgeschlagen.'
      );
    } finally {
      setAskDuckLoading(false);
    }
  };
  executeAskDuckRef.current = executeAskDuck;

  const handleAskDuckSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void executeAskDuck(askDuckQuery);
  };

  const handleToggleVoiceSearch = () => {
    setVoiceError(null);
    setAskDuckError(null);
    if (isVoiceListening && speechRecRef.current) {
      speechRecRef.current.stop();
      setIsVoiceListening(false);
      return;
    }

    const nativeBridge = (
      window as unknown as {
        EntenCenterAndroid?: {
          startNativeVoiceRecognition?: (lang?: string, requestId?: string) => boolean;
        };
      }
    ).EntenCenterAndroid;

    const tryNativeVoice = (): boolean => {
      if (typeof nativeBridge?.startNativeVoiceRecognition !== 'function') {
        return false;
      }
      const reqId = `askduck-${Date.now()}`;
      nativeVoiceReqIdRef.current = reqId;
      setIsVoiceListening(true);
      const started = nativeBridge.startNativeVoiceRecognition('de-DE', reqId);
      if (!started) {
        nativeVoiceReqIdRef.current = null;
        setIsVoiceListening(false);
        return false;
      }
      return true;
    };

    if (tryNativeVoice()) {
      return;
    }

    type SpeechRecognitionCtor = new () => {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      onresult: ((event: {
        results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }>;
      }) => void) | null;
      onerror: ((event: { error?: string }) => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
      abort: () => void;
    };

    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Recognition = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!Recognition) {
      setVoiceError(
        'Spracherkennung wird auf diesem Gerät leider nicht unterstützt. Nutze bitte die Texteingabe.'
      );
      return;
    }

    try {
      const rec = new Recognition();
      rec.lang = 'de-DE';
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      let latestTranscript = '';

      rec.onresult = (event) => {
        let combined = '';
        for (let i = 0; i < event.results.length; i += 1) {
          const item = event.results[i];
          if (item && item[0]?.transcript) {
            combined += item[0].transcript;
          }
        }
        latestTranscript = combined.trim();
        if (latestTranscript) {
          setAskDuckQuery(latestTranscript);
        }
      };

      rec.onerror = (event) => {
        setIsVoiceListening(false);
        if (
          (event.error === 'network' ||
            event.error === 'service-not-allowed' ||
            event.error === 'audio-capture') &&
          tryNativeVoice()
        ) {
          return;
        }
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setVoiceError('Mikrofonzugriff wurde blockiert. Bitte erlaube das Mikrofon in den App-/Browsereinstellungen.');
        } else if (event.error !== 'aborted' && event.error !== 'no-speech') {
          setVoiceError('Spracherkennung unterbrochen. Bitte versuche es erneut.');
        }
      };

      rec.onend = () => {
        setIsVoiceListening(false);
        if (latestTranscript.trim().length > 0) {
          void executeAskDuck(latestTranscript.trim());
        }
      };

      speechRecRef.current = rec;
      setIsVoiceListening(true);
      rec.start();
    } catch {
      setIsVoiceListening(false);
      setVoiceError('Mikrofon konnte nicht gestartet werden.');
    }
  };
  toggleVoiceSearchRef.current = handleToggleVoiceSearch;

  useEffect(() => {
    if (!pendingAskDuckRequest) return;
    setSelectedCategory('all');
    setShowDesign3AskDuckExpanded(true);
    const trimmed = pendingAskDuckRequest.query.trim();
    if (trimmed.length > 0) {
      setAskDuckQuery(trimmed);
      void executeAskDuckRef.current(trimmed);
    } else if (pendingAskDuckRequest.triggerVoice) {
      window.requestAnimationFrame(() => {
        toggleVoiceSearchRef.current();
      });
    } else {
      window.requestAnimationFrame(() => {
        askDuckInputRef.current?.focus();
        askDuckSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    }
    onConsumePendingAskDuckRequest?.();
  }, [pendingAskDuckRequest, onConsumePendingAskDuckRequest]);

  const getNextUnwatchedEpisode = useCallback((item: NasMediaItem): NasSeriesEpisode | undefined => {
    if (item.kind !== 'series' || !item.episodes?.length) return undefined;
    let best: NasSeriesEpisode | undefined;
    for (let i = 0; i < item.episodes.length; i++) {
      const ep = item.episodes[i];
      if (isSeriesEpisodeWatched(item, ep)) continue;
      if (
        !best ||
        ep.season < best.season ||
        (ep.season === best.season && ep.episode < best.episode)
      ) {
        best = ep;
      }
    }
    return best;
  }, []);

  const itemsRef = useRef<NasMediaItem[]>(items);
  itemsRef.current = items;

  const triggerQueueAdd = useCallback(
    (item: NasMediaItem, episode?: NasSeriesEpisode) => {
      onAddToQueue(item, episode);
      const key = episode ? `${item.id}-S${episode.season}E${episode.episode}` : item.id;
      setRecentlyQueuedKey(key);
      window.setTimeout(() => {
        setRecentlyQueuedKey((prev) => (prev === key ? null : prev));
      }, 1500);
    },
    [onAddToQueue]
  );

  const triggerQueuePlayNext = useCallback(
    (item: NasMediaItem, episode?: NasSeriesEpisode) => {
      if (!onPrependPlayNext) return;
      onPrependPlayNext(item, episode);
      const key = episode ? `${item.id}-S${episode.season}E${episode.episode}` : item.id;
      setRecentlyNextKey(key);
      setPlaylistFeedback(`„${item.title}“ wird als Nächstes abgespielt.`);
      window.setTimeout(() => {
        setRecentlyNextKey((prev) => (prev === key ? null : prev));
      }, 1500);
    },
    [onPrependPlayNext]
  );

  const selectedMedia = useMemo(
    () => items.find((i) => i.id === selectedMediaId) ?? null,
    [items, selectedMediaId]
  );

  useEffect(() => {
    setSelectedPhotoExif(selectedMedia?.exif ?? null);
    setSelectedPhotoExifLoading(false);
    if (
      !selectedMedia ||
      selectedMedia.kind !== 'image' ||
      selectedMedia.exif ||
      !authToken ||
      isLocalFallbackToken(authToken)
    ) {
      return;
    }
    let cancelled = false;
    setSelectedPhotoExifLoading(true);
    void nasFetch(`/api/nas/media/${encodeURIComponent(selectedMedia.id)}/exif`, {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then(async (res) => {
        if (!res.ok) return null;
        const data = (await res.json().catch(() => null)) as { exif?: PhotoExifInfo | null } | null;
        return data?.exif ?? null;
      })
      .then((exif) => {
        if (!cancelled) setSelectedPhotoExif(exif);
      })
      .catch(() => {
        if (!cancelled) setSelectedPhotoExif(null);
      })
      .finally(() => {
        if (!cancelled) setSelectedPhotoExifLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedMedia, authToken]);

  const availableSeasons = useMemo(() => {
    if (!selectedMedia?.episodes?.length) return [] as number[];
    return Array.from(new Set(selectedMedia.episodes.map((e) => e.season))).sort(
      (a, b) => a - b
    );
  }, [selectedMedia]);

  const availableCoverOptions = useMemo(() => {
    if (!selectedMedia) return [] as string[];
    const seen = new Set<string>();
    const out: string[] = [];
    const pushUrl = (raw?: string | null) => {
      if (!raw || !raw.trim()) return;
      const u = raw.trim();
      if (seen.has(u)) return;
      seen.add(u);
      out.push(u);
    };
    pushUrl(selectedMedia.customCoverUrl);
    pushUrl(selectedMedia.coverUrl);
    for (const c of selectedMedia.coverCandidates ?? []) {
      pushUrl(c);
    }
    return out;
  }, [selectedMedia]);

  const getDefaultSeasonForSeries = useCallback(
    (item: NasMediaItem, seasonsList?: number[]): number => {
      const seasons =
        seasonsList && seasonsList.length > 0
          ? seasonsList
          : item.episodes?.length
            ? Array.from(new Set(item.episodes.map((e) => e.season))).sort((a, b) => a - b)
            : [];
      const firstUnwatched = getNextUnwatchedEpisode(item);
      if (firstUnwatched) {
        return firstUnwatched.season;
      }
      if (
        item.currentEpisode &&
        (seasons.length === 0 || seasons.includes(item.currentEpisode.season))
      ) {
        return item.currentEpisode.season;
      }
      return seasons[0] ?? 1;
    },
    [getNextUnwatchedEpisode]
  );

  const openMediaDetail = useCallback(
    (mediaId: string, intent: 'auto' | 'play' | 'episodes' = 'auto') => {
      detailOpenIntentRef.current = { mediaId, intent };
      const match = itemsRef.current.find((i) => i.id === mediaId);
      if (match?.kind === 'series') {
        lastOpenedSeasonMediaIdRef.current = match.id;
        setActiveSeason(getDefaultSeasonForSeries(match));
      }
      setSelectedMediaId(mediaId);
    },
    [getDefaultSeasonForSeries]
  );

  useEffect(() => {
    if (!pendingDetailRequest?.mediaId) return;
    const match = items.find((i) => i.id === pendingDetailRequest.mediaId);
    if (!match) return;
    if (
      typeof pendingDetailRequest.season === 'number' &&
      pendingDetailRequest.season >= 1
    ) {
      preferredSeasonForMediaRef.current = {
        mediaId: match.id,
        season: pendingDetailRequest.season,
      };
      detailOpenIntentRef.current = { mediaId: match.id, intent: 'episodes' };
      lastOpenedSeasonMediaIdRef.current = match.id;
      setActiveSeason(pendingDetailRequest.season);
    } else {
      preferredSeasonForMediaRef.current = null;
      detailOpenIntentRef.current = { mediaId: match.id, intent: 'auto' };
      if (match.kind === 'series') {
        lastOpenedSeasonMediaIdRef.current = match.id;
        setActiveSeason(getDefaultSeasonForSeries(match));
      }
    }
    setSelectedMediaId(match.id);
    onConsumePendingDetailRequest?.();
  }, [pendingDetailRequest, items, onConsumePendingDetailRequest, getDefaultSeasonForSeries]);

  useEffect(() => {
    if (!selectedMedia) {
      lastOpenedSeasonMediaIdRef.current = null;
      return;
    }
    const pref = preferredSeasonForMediaRef.current;
    if (
      pref &&
      pref.mediaId === selectedMedia.id &&
      (availableSeasons.length === 0 || availableSeasons.includes(pref.season))
    ) {
      lastOpenedSeasonMediaIdRef.current = selectedMedia.id;
      setActiveSeason(pref.season);
      preferredSeasonForMediaRef.current = null;
      return;
    }
    if (lastOpenedSeasonMediaIdRef.current !== selectedMedia.id) {
      lastOpenedSeasonMediaIdRef.current = selectedMedia.id;
      if (selectedMedia.kind === 'series') {
        setActiveSeason(getDefaultSeasonForSeries(selectedMedia, availableSeasons));
      } else if (availableSeasons.length > 0) {
        setActiveSeason(availableSeasons[0]);
      }
    }
  }, [selectedMedia, availableSeasons, getDefaultSeasonForSeries]);

  useEffect(() => {
    if (!selectedMedia || selectedMedia.kind !== 'series') {
      setMissingSeasons([]);
      setMissingSeasonsLoading(false);
      setActiveMissingSeason(null);
      return;
    }
    let cancelled = false;
    setMissingSeasonsLoading(true);
    void fetchSeriesMissingSeasonsFromInternet(selectedMedia, calendarReleases, {
      offlineOnly: !isAdmin,
    })
      .then((res) => {
        if (cancelled) return;
        setMissingSeasons(res);
        setActiveMissingSeason((prev) =>
          prev !== null && res.some((s) => s.season === prev) ? prev : (res[0]?.season ?? null)
        );
      })
      .catch(() => {
        if (cancelled) return;
        setMissingSeasons([]);
        setActiveMissingSeason(null);
      })
      .finally(() => {
        if (!cancelled) {
          setMissingSeasonsLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [selectedMedia?.id, selectedMedia?.kind, selectedMedia?.episodes?.length, calendarReleases, isAdmin]);

  useEffect(() => {
    if (!isAdmin) {
      setSelectionMode(false);
      setSelectedBatchIds(new Set());
      setManualSearchOpen(false);
      setManualSearchResults([]);
      setManualSearchFeedback(null);
    }
  }, [isAdmin]);

  useEffect(() => {
    setErrorReportFeedback(null);
    setOfflineDeleteInfo(null);
    if (!selectedMediaId) {
      setCoverPickerOpen(false);
      setManualSearchOpen(false);
      setManualSearchResults([]);
      setManualSearchFeedback(null);
      setErrorReportTarget(null);
      setTrailerModalOpen(false);
      setTrailerLoading(false);
      setTrailerError(null);
      setTrailerList([]);
      setActiveTrailerIdx(0);
      setTrailerTargetMedia(null);
      return;
    }
    if (!selectedMedia) return;
    setCoverPickerOpen(false);
    setManualSearchOpen(false);
    setManualSearchResults([]);
    setManualSearchFeedback(null);
    setCustomCoverUrlInput(selectedMedia.customCoverUrl ?? '');
    const defaultKind: 'movie' | 'series' = selectedMedia.kind === 'series' ? 'series' : 'movie';
    setManualSearchKind(defaultKind);
    const defaultQuery =
      selectedMedia.kind === 'series'
        ? parseSeriesEpisodeInfo(selectedMedia.title, selectedMedia.nasPath).seriesTitle || selectedMedia.title
        : cleanMediaTitleForLookup(selectedMedia.title).query || selectedMedia.title;
    setManualSearchQuery(defaultQuery);

    if (
      isAdmin &&
      onUpdateMediaMetadata &&
      !autoAttemptedSecondaryIdsRef.current.has(selectedMedia.id) &&
      isInternalNasMetadataIncomplete(selectedMedia, { allowCountryBackfill: true })
    ) {
      autoAttemptedSecondaryIdsRef.current.add(selectedMedia.id);
      const targetId = selectedMedia.id;
      setSecondaryEnrichingId(targetId);
      void fetchSecondaryTmdbMetadataForItem(selectedMedia, { allowCountryBackfill: true })
        .then(async (res) => {
          if (!res.updated) return;
          const next = res.item;
          await onUpdateMediaMetadata(targetId, {
            tmdbId: next.tmdbId,
            title: next.title,
            originalTitle: next.originalTitle,
            kind: next.kind,
            year: next.year,
            releaseDate: next.releaseDate,
            genre: next.genre,
            synopsis: next.synopsis,
            coverUrl: next.coverUrl,
            coverCandidates: next.coverCandidates,
            director: next.director,
            studio: next.studio,
            productionCountry: next.productionCountry,
            cast: next.cast,
            seriesStatus: next.seriesStatus,
            fsk: next.fsk,
            totalDurationMinutes: next.totalDurationMinutes,
          });
        })
        .catch(() => null)
        .finally(() => {
          setSecondaryEnrichingId((cur) => (cur === targetId ? null : cur));
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMediaId]);

  const libraryRootRef = useRef<HTMLDivElement | null>(null);
  const lastBrowseFocusRef = useRef<HTMLElement | null>(null);
  const hadEntenModalOpenRef = useRef(false);

  useEffect(() => {
    if (!selectedMedia) {
      lastPositionedTvDetailIdRef.current = null;
    }
    const anyModalOpen = Boolean(
      selectedMedia || watchDateTarget || errorReportTarget || trailerModalOpen
    );
    const root = libraryRootRef.current;

    if (anyModalOpen) {
      if (!hadEntenModalOpenRef.current) {
        const active = document.activeElement;
        if (
          active instanceof HTMLElement &&
          root &&
          root.contains(active) &&
          !active.closest('[role="dialog"]')
        ) {
          lastBrowseFocusRef.current = active;
        }
      }
      hadEntenModalOpenRef.current = true;

      const rafId = window.requestAnimationFrame(() => {
        const curRoot = libraryRootRef.current;
        if (!curRoot) return;
        const dialogs = Array.from(
          curRoot.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')
        );
        const topDialog = dialogs[dialogs.length - 1];
        if (!topDialog) return;
        const active = document.activeElement;
        if (active instanceof HTMLElement && topDialog.contains(active)) return;

        const isTvMode = document.documentElement.dataset.isTv === 'true';
        const isMainInfoCard =
          Boolean(selectedMedia) &&
          topDialog.getAttribute('aria-labelledby') === 'library-detail-title';

        if (isTvMode && isMainInfoCard && selectedMedia) {
          const shouldInitialScroll = lastPositionedTvDetailIdRef.current !== selectedMedia.id;
          const recordedIntent =
            detailOpenIntentRef.current?.mediaId === selectedMedia.id
              ? detailOpenIntentRef.current.intent
              : 'auto';
          const hasSeriesProgress =
            selectedMedia.kind === 'series' &&
            (selectedMedia.watchedMinutes > 0 ||
              selectedMedia.episodesWatchedCount > 0 ||
              Boolean(selectedMedia.episodes?.some((ep) => ep.watched)));
          const hasNasEpisodes =
            selectedMedia.kind === 'series' && (selectedMedia.episodes?.length ?? 0) > 0;
          const effectiveTarget: 'play' | 'episodes' =
            selectedMedia.kind !== 'series'
              ? 'play'
              : !hasNasEpisodes
                ? 'play'
                : recordedIntent === 'episodes'
                  ? 'episodes'
                  : recordedIntent === 'play'
                    ? 'play'
                    : hasSeriesProgress
                      ? 'play'
                      : 'episodes';

          if (effectiveTarget === 'episodes') {
            const episodesSection = topDialog.querySelector<HTMLElement>(
              '[data-tv-episodes-section="true"]'
            );
            const episodeTarget =
              topDialog.querySelector<HTMLElement>('[data-tv-episode-default="true"]') ??
              topDialog.querySelector<HTMLElement>('[data-tv-episode-play="true"]');

            if (episodeTarget) {
              lastPositionedTvDetailIdRef.current = selectedMedia.id;
              if (shouldInitialScroll) {
                if (episodesSection) {
                  try {
                    episodesSection.scrollIntoView({
                      behavior: 'auto',
                      block: 'start',
                      inline: 'nearest',
                    });
                  } catch {
                    episodesSection.scrollIntoView();
                  }
                }
                const scrollBox = detailScrollRef.current;
                if (scrollBox) {
                  const sRect = scrollBox.getBoundingClientRect();
                  const tRect = episodeTarget.getBoundingClientRect();
                  if (tRect.top < sRect.top + 8 || tRect.bottom > sRect.bottom - 8) {
                    try {
                      episodeTarget.scrollIntoView({
                        behavior: 'auto',
                        block: 'center',
                        inline: 'nearest',
                      });
                    } catch {
                      episodeTarget.scrollIntoView();
                    }
                  }
                }
              }
              try {
                episodeTarget.focus({ preventScroll: true });
              } catch {
                episodeTarget.focus();
              }
              return;
            }
          }

          const playBtn = topDialog.querySelector<HTMLElement>('[data-tv-detail-play="true"]');
          if (playBtn) {
            lastPositionedTvDetailIdRef.current = selectedMedia.id;
            if (shouldInitialScroll) {
              try {
                playBtn.scrollIntoView({
                  behavior: 'auto',
                  block: 'center',
                  inline: 'nearest',
                });
              } catch {
                playBtn.scrollIntoView();
              }
            }
            try {
              playBtn.focus({ preventScroll: true });
            } catch {
              playBtn.focus();
            }
            return;
          }
        }

        const focusables = getSpatialFocusables(topDialog);
        if (focusables.length > 0) {
          // Prefer the primary action button inside the dialog body over the top-right close button when available
          const bodyPrimary = focusables.find(
            (el) =>
              el.getAttribute('aria-label') !== 'Menü schließen' &&
              el.getAttribute('aria-label') !== 'Dialog schließen' &&
              el.getAttribute('aria-label') !== 'Fehlermeldung schließen'
          );
          try {
            (bodyPrimary ?? focusables[0]).focus({ preventScroll: true });
          } catch {
            (bodyPrimary ?? focusables[0]).focus();
          }
        }
      });

      return () => {
        window.cancelAnimationFrame(rafId);
      };
    }

    if (hadEntenModalOpenRef.current) {
      hadEntenModalOpenRef.current = false;
      const prev = lastBrowseFocusRef.current;
      lastBrowseFocusRef.current = null;
      if (prev && prev.isConnected && root && root.contains(prev)) {
        const rafId = window.requestAnimationFrame(() => {
          try {
            prev.focus({ preventScroll: true });
          } catch {
            prev.focus();
          }
        });
        return () => {
          window.cancelAnimationFrame(rafId);
        };
      }
    }
  }, [selectedMedia, watchDateTarget, errorReportTarget]);

  useEffect(() => {
    const KEY_TO_DIRECTION: Record<string, SpatialDirection> = {
      ArrowUp: 'up',
      ArrowDown: 'down',
      ArrowLeft: 'left',
      ArrowRight: 'right',
    };

    const resolveActiveEntenScope = (root: HTMLElement): HTMLElement | null => {
      const allDialogs = collectVisibleModalDialogsPruned();
      if (allDialogs.length === 0) return root;
      for (let i = 0; i < allDialogs.length; i++) {
        if (!root.contains(allDialogs[i])) return null;
      }
      return allDialogs[allDialogs.length - 1];
    };

    let homeSectionExpandTimerRef: number | null = null;
    let homeSectionExpandRafRef: number | null = null;

    const handleGlobalDpadKeyDown = (e: KeyboardEvent): boolean => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return false;

      const root = libraryRootRef.current;
      if (!root || !root.isConnected) return false;
      const activeEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      if (
        !(activeEl && root.contains(activeEl)) &&
        root.getClientRects().length === 0
      ) {
        return false;
      }

      const isTvMode = document.documentElement.dataset.isTv === 'true';
      const direction = KEY_TO_DIRECTION[e.key];
      const isEnter = e.key === 'Enter' || e.key === 'NumpadEnter' || e.key === 'Select';
      if (!direction && !isEnter) return false;

      const scopeRoot = resolveActiveEntenScope(root);
      if (!scopeRoot) return false;

      const isOutsideRoot =
        activeEl !== null &&
        activeEl !== document.body &&
        activeEl !== document.documentElement &&
        !root.contains(activeEl);

      if (isOutsideRoot) {
        const isInSidebar = Boolean(activeEl.closest('aside'));
        if (direction === 'right' && isInSidebar && scopeRoot === root) {
          if (shouldThrottleSpatialRepeat(e)) {
            e.preventDefault();
            return true;
          }
          const first = pickInitialSpatialElementInScope(scopeRoot);
          if (first) {
            e.preventDefault();
            focusSpatialElement(first, isTvMode || e.repeat);
            emitEntenDpadActivity('right', true, e.repeat);
            return true;
          }
        }
        return false;
      }

      if (shouldYieldNavigationKey(activeEl, direction ?? 'enter')) {
        return false;
      }

      if (direction) {
        if (shouldThrottleSpatialRepeat(e)) {
          e.preventDefault();
          return true;
        }
        const currentInsideScope = activeEl && scopeRoot.contains(activeEl) ? activeEl : null;
        const nextTarget = findNextSpatialElement(currentInsideScope, direction, scopeRoot);
        if (nextTarget) {
          e.preventDefault();
          focusSpatialElement(nextTarget, isTvMode || e.repeat);
          emitEntenDpadActivity(direction, true, e.repeat);
          if (
            direction === 'down' &&
            scopeRoot === root &&
            mountedHomeSectionCountRef.current < visibleHomeSectionsCountRef.current
          ) {
            const targetSec = nextTarget.closest<HTMLElement>('[data-dp-home-section="true"]');
            if (targetSec) {
              const targetStage = targetSec.closest<HTMLElement>('[data-dp-tv-stage="true"]') ?? targetSec;
              let nextSecSib = targetStage.nextElementSibling;
              let remainingSections = 0;
              while (nextSecSib && remainingSections < 3) {
                if (
                  nextSecSib instanceof HTMLElement &&
                  (nextSecSib.dataset.dpHomeSection === 'true' ||
                    nextSecSib.dataset.dpTvStage === 'true' ||
                    nextSecSib.querySelector('[data-dp-home-section="true"]'))
                ) {
                  remainingSections++;
                }
                nextSecSib = nextSecSib.nextElementSibling;
              }
              if (remainingSections < 3) {
                const neededMin =
                  mountedHomeSectionCountRef.current + (3 - remainingSections);
                if (homeSectionExpandTimerRef !== null) {
                  window.clearTimeout(homeSectionExpandTimerRef);
                  homeSectionExpandTimerRef = null;
                }
                if (remainingSections === 0) {
                  if (homeSectionExpandRafRef === null) {
                    homeSectionExpandRafRef = window.requestAnimationFrame(() => {
                      homeSectionExpandRafRef = null;
                      ensureHomeSectionsMountedRef.current?.(neededMin);
                    });
                  }
                } else if (homeSectionExpandRafRef === null) {
                  const scheduleHomeExpand = () => {
                    homeSectionExpandTimerRef = window.setTimeout(() => {
                      homeSectionExpandTimerRef = null;
                      if (isTvMode && isTvRemoteBusy(280)) {
                        scheduleHomeExpand();
                        return;
                      }
                      ensureHomeSectionsMountedRef.current?.(neededMin);
                    }, 160);
                  };
                  scheduleHomeExpand();
                }
              }
            }
          }
          return true;
        }
        // Boundary transitions when in main browse view (not inside an open modal)
        if (scopeRoot === root && currentInsideScope) {
          if (direction === 'left') {
            const sidebar = getCachedDesktopSidebar();
            const sidebarTarget = findCrossRegionSpatialTarget(currentInsideScope, sidebar, true);
            if (sidebarTarget) {
              e.preventDefault();
              focusSpatialElement(sidebarTarget, isTvMode || e.repeat);
              emitEntenDpadActivity('left', true, e.repeat);
              return true;
            }
          } else if (direction === 'up') {
            const header = getCachedAppHeader();
            const headerTarget = findCrossRegionSpatialTarget(currentInsideScope, header, false);
            if (headerTarget) {
              e.preventDefault();
              focusSpatialElement(headerTarget, isTvMode || e.repeat);
              emitEntenDpadActivity('up', true, e.repeat);
              return true;
            }
          }
        }
        if (isTvMode) {
          e.preventDefault();
        }
        emitEntenDpadActivity(direction, false, e.repeat);
        return true;
      }

      if (!activeEl || !scopeRoot.contains(activeEl)) {
        const first = pickInitialSpatialElementInScope(scopeRoot);
        if (first) {
          e.preventDefault();
          focusSpatialElement(first, isTvMode || e.repeat);
          emitEntenDpadActivity('enter', true, e.repeat);
        }
        return true;
      }

      if (isTvMode && isTvTextInputControl(activeEl) && activeEl.dataset.tvInputActive !== 'true') {
        e.preventDefault();
        activateTvTextInput(activeEl);
        emitEntenDpadActivity('enter', true, e.repeat);
        return true;
      }

      if (activeEl.dataset.dpTvGateLocked === 'true') {
        const gateKey = activeEl.dataset.dpTvGate as TvSectionGateKey | undefined;
        if (gateKey === 'ask_duck' || gateKey === 'recommendations' || gateKey === 'duck_radar') {
          e.preventDefault();
          activateTvSectionGateRef.current(gateKey);
          emitEntenDpadActivity('enter', true, e.repeat);
          return true;
        }
      }

      emitEntenDpadActivity('enter', true, e.repeat);
      if (e.key === 'Select') {
        e.preventDefault();
        activeEl.click();
      }
      return true;
    };

    const win = window as Window & {
      __entencenterHandleLibraryDpad?: (ev: KeyboardEvent) => boolean;
    };
    win.__entencenterHandleLibraryDpad = handleGlobalDpadKeyDown;
    return () => {
      if (homeSectionExpandTimerRef !== null) {
        window.clearTimeout(homeSectionExpandTimerRef);
        homeSectionExpandTimerRef = null;
      }
      if (homeSectionExpandRafRef !== null) {
        window.cancelAnimationFrame(homeSectionExpandRafRef);
        homeSectionExpandRafRef = null;
      }
      if (win.__entencenterHandleLibraryDpad === handleGlobalDpadKeyDown) {
        delete win.__entencenterHandleLibraryDpad;
      }
    };
  }, []);

  useEffect(() => {
    if (!selectedMedia && !watchDateTarget && !errorReportTarget && !trailerModalOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const win = window as Window & {
        __entencenterUnifiedBackCaptureActive?: boolean;
      };
      if (win.__entencenterUnifiedBackCaptureActive) return;
      if (trailerModalOpen) {
        setTrailerModalOpen(false);
      } else if (errorReportTarget) {
        setErrorReportTarget(null);
      } else if (watchDateTarget) {
        setWatchDateTarget(null);
      } else {
        setSelectedMediaId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [selectedMedia, watchDateTarget, errorReportTarget, trailerModalOpen]);

  const handleSelectEntityFilter = useCallback(
    (kind: 'cast' | 'director' | 'studio', rawValue: string) => {
      const value = rawValue.trim();
      if (!value) return;
      setTrailerModalOpen(false);
      setSelectedMediaId(null);
      setSelectedCategory('all');
      setSelectedGenre('all');
      setEntityFilter({ kind, value });
    },
    []
  );

  const handleOpenTrailerForMedia = useCallback(async (media: NasMediaItem) => {
    setTrailerTargetMedia(media);
    setTrailerModalOpen(true);
    setTrailerLoading(true);
    setTrailerError(null);
    setTrailerList([]);
    setActiveTrailerIdx(0);
    try {
      const cleaned = cleanMediaTitleForLookup(media.title, media.nasPath);
      const res = await fetchMediaTrailersOnline({
        tmdbId: media.tmdbId,
        title: cleaned.query || media.title,
        year: media.year >= 1888 ? media.year : cleaned.yearHint,
        kind: media.kind === 'series' ? 'series' : media.kind === 'video' ? 'video' : 'movie',
      });
      if (res.trailers.length > 0) {
        setTrailerList(res.trailers);
      } else if (!res.tmdbConfigured) {
        setTrailerError(
          'Kein TMDB-Zugang konfiguriert. Hinterlege im Admin-Bereich einen TMDB-API-Key, um offizielle Trailer direkt zu laden.'
        );
      } else {
        setTrailerError(`Für „${media.title}“ wurde auf TMDB leider kein offizieller Trailer gefunden.`);
      }
    } catch {
      setTrailerError('Trailer konnten aktuell nicht von TMDB geladen werden.');
    } finally {
      setTrailerLoading(false);
    }
  }, []);

  const normalizeWatchTitle = useCallback((raw: string): string => {
    return raw
      .toLowerCase()
      .replace(/[^a-z0-9äöüß]+/g, ' ')
      .trim();
  }, []);

  const resolveReleaseWatchInfo = useCallback(
    (
      item: NasMediaItem,
      episode?: { season: number; episode: number },
      seasonMeta?: {
        season: number;
        episodeCount?: number;
        runtimeMinutes?: number;
        releaseDate?: string | null;
        seasonTitle?: string;
      }
    ): { iso: string; displayDate: string; sourceHint: string } => {
      const normTitle = normalizeWatchTitle(item.title);
      let rawDate: string | undefined;
      let isExactDate = false;

      if (seasonMeta && item.kind === 'series') {
        if (seasonMeta.releaseDate && /^\d{4}-\d{2}-\d{2}/.test(seasonMeta.releaseDate)) {
          rawDate = seasonMeta.releaseDate.slice(0, 10);
          isExactDate = true;
        } else {
          const seasonMatches = calendarReleases
            .filter(
              (rel) =>
                normalizeWatchTitle(rel.seriesTitle) === normTitle &&
                rel.seasonNumber === seasonMeta.season &&
                Boolean(rel.releaseDate)
            )
            .sort((a, b) => a.releaseDate.localeCompare(b.releaseDate));
          if (seasonMatches[0]?.releaseDate) {
            rawDate = seasonMatches[0].releaseDate.slice(0, 10);
            isExactDate = true;
          }
        }
      }

      if (!rawDate && episode && episode.episode > 0 && item.kind === 'series') {
        const epMatch = calendarReleases.find(
          (rel) =>
            normalizeWatchTitle(rel.seriesTitle) === normTitle &&
            rel.seasonNumber === episode.season &&
            rel.episodeNumber === episode.episode &&
            Boolean(rel.releaseDate)
        );
        if (epMatch?.releaseDate) {
          rawDate = epMatch.releaseDate;
          isExactDate = true;
        }
      }

      if (!rawDate && item.kind === 'movie') {
        if (item.releaseDate && /^\d{4}-\d{2}-\d{2}/.test(item.releaseDate)) {
          rawDate = item.releaseDate.slice(0, 10);
          isExactDate = true;
        } else {
          const filmMatch = filmStarts.find(
            (rel) => normalizeWatchTitle(rel.title) === normTitle
          );
          const candidateDate =
            filmMatch?.releaseDateDE || filmMatch?.releaseDate || filmMatch?.releaseDateAT;
          if (candidateDate && /^\d{4}-\d{2}-\d{2}/.test(candidateDate)) {
            rawDate = candidateDate.slice(0, 10);
            isExactDate = true;
          }
        }
      }

      if (!rawDate && item.kind === 'series') {
        if (item.releaseDate && /^\d{4}-\d{2}-\d{2}/.test(item.releaseDate)) {
          rawDate = item.releaseDate.slice(0, 10);
          isExactDate = true;
        } else {
          const seriesMatches = calendarReleases
            .filter(
              (rel) =>
                normalizeWatchTitle(rel.seriesTitle) === normTitle && Boolean(rel.releaseDate)
            )
            .sort((a, b) => a.releaseDate.localeCompare(b.releaseDate));
          const premiere =
            seriesMatches.find((r) => r.seasonNumber === 1 && r.episodeNumber === 1) ??
            seriesMatches[0];
          if (premiere?.releaseDate) {
            rawDate = premiere.releaseDate.slice(0, 10);
            isExactDate = true;
          }
        }
      }

      if (!rawDate) {
        const fallbackYear =
          item.year && item.year >= 1900 && item.year <= new Date().getFullYear() + 5
            ? item.year
            : new Date().getFullYear();
        rawDate = `${fallbackYear}-01-01`;
        isExactDate = false;
      }

      const [yStr, mStr, dStr] = rawDate.slice(0, 10).split('-');
      const y = Number(yStr) || new Date().getFullYear();
      const m = Number(mStr) || 1;
      const d = Number(dStr) || 1;
      const releaseDt = new Date(y, Math.max(0, m - 1), Math.max(1, d), 20, 0, 0);
      const formattedDate = releaseDt.toLocaleDateString('de-DE', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });

      return {
        iso: releaseDt.toISOString(),
        displayDate: `${formattedDate} · 20:00 Uhr`,
        sourceHint: isExactDate
          ? 'Hinterlegtes Release-Datum'
          : `Aus Erscheinungsjahr ${y} abgeleitet`,
      };
    },
    [calendarReleases, filmStarts, normalizeWatchTitle]
  );

  const requestMarkWatchedState = useCallback(
    (
      mediaId: string,
      scope: 'item' | 'season' | 'episode',
      watched: boolean,
      episode?: { season: number; episode: number },
      seasonMeta?: {
        season: number;
        episodeCount?: number;
        runtimeMinutes?: number;
        releaseDate?: string | null;
        seasonTitle?: string;
      }
    ) => {
      if (!watched) {
        onMarkWatchedState(
          mediaId,
          scope,
          false,
          episode,
          seasonMeta
            ? {
                season: seasonMeta.season,
                seasonEpisodeCount: seasonMeta.episodeCount,
                seasonRuntimeMinutes: seasonMeta.runtimeMinutes,
              }
            : undefined
        );
        return;
      }
      const targetItem = items.find((i) => i.id === mediaId);
      if (
        targetItem &&
        (targetItem.kind === 'movie' ||
          targetItem.kind === 'series' ||
          scope === 'episode' ||
          scope === 'season')
      ) {
        const now = new Date();
        setCustomWatchDate(
          `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
            now.getDate()
          ).padStart(2, '0')}`
        );
        setCustomWatchTime(
          `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(
            2,
            '0'
          )}`
        );
        setCustomWatchError(null);
        const epMatch =
          scope === 'episode' && episode
            ? targetItem.episodes?.find(
                (ep) => ep.season === episode.season && ep.episode === episode.episode
              )
            : undefined;
        setWatchDateTarget({
          item: targetItem,
          scope,
          episode: episode
            ? {
                season: episode.season,
                episode: episode.episode,
                title: epMatch?.title,
              }
            : undefined,
          seasonMeta,
          step: 'choose',
        });
        return;
      }
      onMarkWatchedState(mediaId, scope, true, episode, {
        watchedAt: new Date().toISOString(),
        dateMode: 'now',
        ...(seasonMeta
          ? {
              season: seasonMeta.season,
              seasonEpisodeCount: seasonMeta.episodeCount,
              seasonRuntimeMinutes: seasonMeta.runtimeMinutes,
            }
          : {}),
      });
    },
    [items, onMarkWatchedState]
  );

  const handleConfirmWatchNow = () => {
    if (!watchDateTarget) return;
    const epCoords = watchDateTarget.episode
      ? { season: watchDateTarget.episode.season, episode: watchDateTarget.episode.episode }
      : undefined;
    onMarkWatchedState(watchDateTarget.item.id, watchDateTarget.scope, true, epCoords, {
      watchedAt: new Date().toISOString(),
      dateMode: 'now',
      season: watchDateTarget.seasonMeta?.season,
      seasonEpisodeCount: watchDateTarget.seasonMeta?.episodeCount,
      seasonRuntimeMinutes: watchDateTarget.seasonMeta?.runtimeMinutes,
    });
    setWatchDateTarget(null);
  };

  const handleConfirmWatchAtRelease = () => {
    if (!watchDateTarget) return;
    const epCoords = watchDateTarget.episode
      ? { season: watchDateTarget.episode.season, episode: watchDateTarget.episode.episode }
      : undefined;
    const releaseInfo = resolveReleaseWatchInfo(
      watchDateTarget.item,
      epCoords,
      watchDateTarget.seasonMeta
    );
    onMarkWatchedState(watchDateTarget.item.id, watchDateTarget.scope, true, epCoords, {
      watchedAt: releaseInfo.iso,
      dateMode: 'release',
      season: watchDateTarget.seasonMeta?.season,
      seasonEpisodeCount: watchDateTarget.seasonMeta?.episodeCount,
      seasonRuntimeMinutes: watchDateTarget.seasonMeta?.runtimeMinutes,
    });
    setWatchDateTarget(null);
  };

  const handleConfirmWatchCustomDate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!watchDateTarget) return;
    const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(customWatchDate.trim());
    if (!dateMatch) {
      setCustomWatchError('Bitte wähle ein gültiges Datum aus.');
      return;
    }
    const timeStr = customWatchTime.trim() || '20:00';
    const timeMatch = /^(\d{2}):(\d{2})$/.exec(timeStr);
    if (!timeMatch) {
      setCustomWatchError('Bitte gib eine gültige Uhrzeit ein (HH:MM).');
      return;
    }
    const year = Number(dateMatch[1]);
    const month = Number(dateMatch[2]);
    const day = Number(dateMatch[3]);
    const hours = Number(timeMatch[1]);
    const minutes = Number(timeMatch[2]);
    const localDt = new Date(year, month - 1, day, hours, minutes, 0);
    if (Number.isNaN(localDt.getTime())) {
      setCustomWatchError('Das angegebene Datum konnte nicht verarbeitet werden.');
      return;
    }
    const epCoords = watchDateTarget.episode
      ? { season: watchDateTarget.episode.season, episode: watchDateTarget.episode.episode }
      : undefined;
    onMarkWatchedState(watchDateTarget.item.id, watchDateTarget.scope, true, epCoords, {
      watchedAt: localDt.toISOString(),
      dateMode: 'custom',
      season: watchDateTarget.seasonMeta?.season,
      seasonEpisodeCount: watchDateTarget.seasonMeta?.episodeCount,
      seasonRuntimeMinutes: watchDateTarget.seasonMeta?.runtimeMinutes,
    });
    setCustomWatchError(null);
    setWatchDateTarget(null);
  };

  const handleConfirmWatchWithoutDate = () => {
    if (!watchDateTarget) return;
    const epCoords = watchDateTarget.episode
      ? { season: watchDateTarget.episode.season, episode: watchDateTarget.episode.episode }
      : undefined;
    onMarkWatchedState(watchDateTarget.item.id, watchDateTarget.scope, true, epCoords, {
      watchedAt: null,
      dateMode: 'without_date',
      season: watchDateTarget.seasonMeta?.season,
      seasonEpisodeCount: watchDateTarget.seasonMeta?.episodeCount,
      seasonRuntimeMinutes: watchDateTarget.seasonMeta?.runtimeMinutes,
    });
    setCustomWatchError(null);
    setWatchDateTarget(null);
  };

  const openErrorReportDialog = (item: NasMediaItem, episode?: NasSeriesEpisode) => {
    setErrorReportTarget({ item, episode });
    setErrorReportReason(null);
    setErrorReportCustomText('');
    setErrorReportFormError(null);
    setErrorReportFeedback(null);
  };

  const handleSubmitErrorReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!errorReportTarget || !onReportMediaError || errorReportSubmitting) return;
    if (!errorReportReason) {
      setErrorReportFormError('Bitte eine Fehlerart auswählen.');
      return;
    }
    const cleanText = errorReportCustomText.trim();
    if (errorReportReason === 'other') {
      if (!cleanText) {
        setErrorReportFormError('Hier bitte Fehler eintragen.');
        return;
      }
      if (cleanText.length > 300) {
        setErrorReportFormError('Die Fehlerbeschreibung darf maximal 300 Zeichen lang sein.');
        return;
      }
    }

    setErrorReportSubmitting(true);
    setErrorReportFormError(null);
    try {
      await onReportMediaError({
        mediaId: errorReportTarget.item.id,
        reason: errorReportReason,
        ...(errorReportReason === 'other' ? { customMessage: cleanText } : {}),
        ...(errorReportTarget.episode
          ? {
              episode: {
                season: errorReportTarget.episode.season,
                episode: errorReportTarget.episode.episode,
                title: errorReportTarget.episode.title,
              },
            }
          : {}),
      });
      const epLabel = errorReportTarget.episode
        ? ` (S${String(errorReportTarget.episode.season).padStart(2, '0')}E${String(
            errorReportTarget.episode.episode
          ).padStart(2, '0')})`
        : '';
      setErrorReportTarget(null);
      setErrorReportReason(null);
      setErrorReportCustomText('');
      setErrorReportFeedback(
        `Fehlermeldung zu „${errorReportTarget.item.title}“${epLabel} wurde an den Admin gesendet.`
      );
    } catch (err) {
      setErrorReportFormError(
        err instanceof Error && err.message
          ? err.message
          : 'Fehlermeldung konnte nicht gesendet werden.'
      );
    } finally {
      setErrorReportSubmitting(false);
    }
  };

  const handleLoadMoreCoversForSelected = async () => {
    if (!isAdmin || !selectedMedia || coverLoadingMore) return;
    setCoverLoadingMore(true);
    try {
      const titleForLookup =
        selectedMedia.kind === 'series'
          ? parseSeriesEpisodeInfo(selectedMedia.title, selectedMedia.nasPath).seriesTitle || selectedMedia.title
          : selectedMedia.title;
      const fetched = await fetchExtraCoverCandidatesForMedia(titleForLookup, selectedMedia.kind);
      const merged = Array.from(new Set([...availableCoverOptions, ...fetched]));
      if (merged.length > 0 && onUpdateMediaMetadata) {
        await onUpdateMediaMetadata(selectedMedia.id, {
          coverCandidates: merged,
        });
      }
    } finally {
      setCoverLoadingMore(false);
    }
  };

  const handleSelectCoverForSelected = async (coverUrl: string) => {
    if (!selectedMedia) return;
    if (!isAdmin) {
      if (!availableCoverOptions.includes(coverUrl)) return;
      if (onSelectExistingCover) {
        await onSelectExistingCover(selectedMedia.id, coverUrl);
      }
      return;
    }
    if (onUpdateMediaMetadata) {
      const mergedCandidates = Array.from(new Set([coverUrl, ...availableCoverOptions]));
      await onUpdateMediaMetadata(selectedMedia.id, {
        coverUrl,
        customCoverUrl: coverUrl,
        coverCandidates: mergedCandidates,
      });
      setCustomCoverUrlInput(coverUrl);
      return;
    }
    if (onSelectExistingCover && availableCoverOptions.includes(coverUrl)) {
      await onSelectExistingCover(selectedMedia.id, coverUrl);
    }
  };

  const handleChangeKindForSelected = async (nextKind: MediaKind) => {
    if (!isAdmin || !selectedMedia || !onUpdateMediaMetadata || selectedMedia.kind === nextKind) return;
    await onUpdateMediaMetadata(selectedMedia.id, {
      kind: nextKind,
      manualKindLock: true,
      genre:
        selectedMedia.genre === 'Medien' || selectedMedia.genre === 'Video' || selectedMedia.genre === 'Film' || selectedMedia.genre === 'Serie'
          ? nextKind === 'series'
            ? 'Serie'
            : nextKind === 'movie'
              ? 'Film'
              : 'Video'
          : selectedMedia.genre,
    });
    if (nextKind === 'series' || nextKind === 'movie') {
      setManualSearchKind(nextKind);
    }
  };

  const handleRunManualOnlineSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!isAdmin || !selectedMedia || manualSearchLoading) return;
    const raw = manualSearchQuery.trim();
    if (raw.length < 2) {
      setManualSearchFeedback('Bitte mindestens 2 Zeichen für die Suche eingeben.');
      return;
    }
    const cleanQuery =
      manualSearchKind === 'series'
        ? parseSeriesEpisodeInfo(raw).seriesTitle || cleanMediaTitleForLookup(raw).query || raw
        : cleanMediaTitleForLookup(raw).query || raw;

    setManualSearchLoading(true);
    setManualSearchFeedback(null);
    try {
      const hits = await searchMediaMetadataOnline(cleanQuery, manualSearchKind);
      setManualSearchResults(hits);
      if (hits.length === 0) {
        setManualSearchFeedback(`Keine passenden Online-Treffer für „${cleanQuery}“ gefunden.`);
      }
    } finally {
      setManualSearchLoading(false);
    }
  };

  const handleApplyManualOnlineCandidate = async (cand: MediaOnlineSearchCandidate) => {
    if (!isAdmin || !selectedMedia || !onUpdateMediaMetadata) return;
    const nextCover = cand.coverUrl || cand.coverCandidates[0] || selectedMedia.coverUrl;
    const mergedCovers = Array.from(
      new Set([
        ...(nextCover ? [nextCover] : []),
        ...cand.coverCandidates,
        ...availableCoverOptions,
      ])
    );
    const nowIso = new Date().toISOString();
    let updatedEpisodes: NasSeriesEpisode[] | undefined;
    let episodesEnrichedAt: string | undefined;

    if (cand.kind === 'series' && selectedMedia.episodes && selectedMedia.episodes.length > 0) {
      const seasons = Array.from(new Set(selectedMedia.episodes.map((ep) => ep.season)));
      const episodeMetaList = await fetchSeriesEpisodesMetadataOnline({
        tmdbId: cand.tmdbId,
        title: cand.title,
        seasons,
      });
      if (episodeMetaList.length > 0) {
        const mergedResult = applyEpisodeMetadataToNasEpisodes(
          selectedMedia.episodes,
          episodeMetaList
        );
        if (mergedResult.changed) {
          updatedEpisodes = mergedResult.episodes;
          episodesEnrichedAt = nowIso;
        }
      }
    }

    await onUpdateMediaMetadata(selectedMedia.id, {
      tmdbId: cand.tmdbId ?? selectedMedia.tmdbId,
      tmdbVerified: Boolean(cand.tmdbId && cand.tmdbId > 0),
      metadataUpdatedAt: nowIso,
      title: cand.title,
      originalTitle: cand.originalTitle,
      kind: cand.kind,
      manualKindLock: true,
      year: cand.year ?? selectedMedia.year,
      releaseDate: cand.releaseDate ?? selectedMedia.releaseDate,
      genre: cand.genre || selectedMedia.genre,
      synopsis: cand.synopsis || selectedMedia.synopsis,
      coverUrl: nextCover,
      customCoverUrl: nextCover,
      coverCandidates: mergedCovers,
      director: cand.director ?? selectedMedia.director,
      studio: cand.studio ?? selectedMedia.studio,
      productionCountry: cand.productionCountry ?? selectedMedia.productionCountry,
      cast: cand.cast && cand.cast.length > 0 ? cand.cast : selectedMedia.cast,
      seriesStatus:
        cand.kind === 'series'
          ? cand.seriesStatus ?? selectedMedia.seriesStatus
          : selectedMedia.seriesStatus,
      fsk: cand.fsk ?? selectedMedia.fsk,
      totalDurationMinutes:
        cand.kind === 'movie' && cand.durationMinutes
          ? cand.durationMinutes
          : selectedMedia.totalDurationMinutes,
      ...(updatedEpisodes ? { episodes: updatedEpisodes, episodesEnrichedAt } : {}),
    });
    setManualSearchOpen(false);
    setManualSearchFeedback(null);
  };

  const recommendedEntries = useMemo(() => {
    if (!recommendations?.items?.length) {
      const candidates = items.filter((i) => i.kind === 'movie' || i.kind === 'series');
      const isWatched = (i: NasMediaItem) =>
        Boolean(i.lastWatchedAt) ||
        Boolean(i.watchedWithoutDate) ||
        i.watchedMinutes > 0 ||
        i.episodesWatchedCount > 0;
      const ordered = [
        ...candidates.filter((i) => !isWatched(i)),
        ...candidates.filter((i) => isWatched(i)),
      ];
      const topSeries = ordered.filter((i) => i.kind === 'series').slice(0, 3);
      const topMovies = ordered.filter((i) => i.kind === 'movie').slice(0, 3);
      const pickedIds = new Set([...topSeries, ...topMovies].map((i) => i.id));
      const backfill = ordered.filter((i) => !pickedIds.has(i.id));

      const combined: NasMediaItem[] = [];
      for (let idx = 0; idx < 3; idx++) {
        if (topSeries[idx]) combined.push(topSeries[idx]);
        if (topMovies[idx]) combined.push(topMovies[idx]);
      }
      while (combined.length < 6 && backfill.length > 0) {
        const next = backfill.shift();
        if (next) combined.push(next);
      }

      return combined.slice(0, 6).map((item) => ({
        item,
        reason: `Empfohlen anhand der Handlung in deinem NAS-Katalog (${item.genre})`,
        matchedSignals: [] as string[],
        matchedThemes: [] as string[],
        matchedReferenceTitles: [] as string[],
      }));
    }
    return recommendations.items
      .map((rec) => {
        const match = items.find((i) => i.id === rec.mediaId);
        return match
          ? {
              item: match,
              reason: rec.reason,
              matchedSignals: rec.matchedSignals ?? [],
              matchedThemes: rec.matchedThemes ?? [],
              matchedReferenceTitles: rec.matchedReferenceTitles ?? [],
            }
          : null;
      })
      .filter(
        (
          entry
        ): entry is {
          item: NasMediaItem;
          reason: string;
          matchedSignals: string[];
          matchedThemes: string[];
          matchedReferenceTitles: string[];
        } => entry !== null
      );
  }, [recommendations, items]);

  const handleActivateRecommendationsGate = useCallback(
    () => activateTvSectionGate('recommendations'),
    [activateTvSectionGate]
  );

  const handleClearRecommendationsGateOnBlur = useCallback(() => {
    startTransition(() => {
      setActiveTvSectionGate((cur) => (cur === 'recommendations' ? null : cur));
    });
  }, []);

  const [calendarDisplaySettings] = useCalendarDisplaySettings();
  const filmFavoritesOnly = filmNotificationMode === 'favorites';

  const duckRadarSeriesStarts = useMemo(() => {
    return calendarReleases
      .filter((rel) => {
        if (!isWithinReleaseDisplayWindow(rel.releaseDate)) return false;
        if ((rel.fsk ?? 0) > userFskLimit) return false;
        const category = classifySeriesCalendarRelease(rel);
        if (category !== 'newSeries' && category !== 'newSeasons') return false;
        return matchesSeriesCalendarCategoryDisplay(rel, calendarDisplaySettings);
      })
      .sort((a, b) => a.releaseDate.localeCompare(b.releaseDate));
  }, [calendarReleases, userFskLimit, calendarDisplaySettings]);

  const duckRadarNewEpisodes = useMemo(() => {
    return calendarReleases
      .filter((rel) => {
        if (!isWithinReleaseDisplayWindow(rel.releaseDate)) return false;
        if ((rel.fsk ?? 0) > userFskLimit) return false;
        const category = classifySeriesCalendarRelease(rel);
        if (category !== 'newEpisodes' || !rel.isAvailableNow) return false;
        return matchesSeriesCalendarCategoryDisplay(rel, calendarDisplaySettings);
      })
      .sort((a, b) => b.releaseDate.localeCompare(a.releaseDate));
  }, [calendarReleases, userFskLimit, calendarDisplaySettings]);

  const duckRadarFilmStarts = useMemo(
    () =>
      filmStarts
        .filter((rel) => {
          if (!isWithinFilmStartsDisplayWindow(rel.releaseDate)) return false;
          if ((rel.fsk ?? 0) > userFskLimit) return false;
          if (filmFavoritesOnly && !rel.favorite.isFavorite) return false;
          return true;
        })
        .sort((a, b) => a.releaseDate.localeCompare(b.releaseDate)),
    [filmStarts, userFskLimit, filmFavoritesOnly]
  );

  const scrollDuckRadarToCard = (targetIndex: number) => {
    const clamped = Math.max(0, Math.min(2, targetIndex));
    setDuckRadarIndex(clamped);
    const track = duckRadarTrackRef.current;
    if (!track) return;
    if (track.scrollWidth <= track.clientWidth + 4) return;
    const cardEl = track.children.item(clamped) as HTMLElement | null;
    if (cardEl) {
      track.scrollTo({
        left: Math.max(0, cardEl.offsetLeft - track.offsetLeft),
        behavior: 'smooth',
      });
    }
  };

  const scrollHorizontalTrackBy = useCallback(
    (
      track: HTMLDivElement | null,
      dir: -1 | 1,
      rowKey?: MediaRowKey,
      totalCount?: number,
      expandRow?: (minNeeded: number) => void
    ) => {
      if (!track) return;
      if (dir === 1 && rowKey && typeof totalCount === 'number' && expandRow) {
        const currentRendered = track.children.length;
        if (currentRendered < totalCount) {
          expandRow(currentRendered + 16);
        }
      }
      const step = Math.max(240, Math.round(track.clientWidth * 0.78));
      track.scrollBy({ left: dir * step, behavior: 'smooth' });
    },
    []
  );

  // Precompute German locale collation rank ONCE per items array so category sorting runs integer math instead of 9x N*log(N) ICU calls.
  const titleRankMap = useMemo(() => {
    const sorted = [...items].sort((a, b) => DE_COLLATOR.compare(a.title, b.title));
    const map = new WeakMap<NasMediaItem, number>();
    for (let i = 0; i < sorted.length; i++) {
      map.set(sorted[i], i);
    }
    return map;
  }, [items]);

  const compareTitleRank = useCallback(
    (a: NasMediaItem, b: NasMediaItem): number => {
      const ra = titleRankMap.get(a);
      const rb = titleRankMap.get(b);
      if (ra !== undefined && rb !== undefined) return ra - rb;
      return DE_COLLATOR.compare(a.title, b.title);
    },
    [titleRankMap]
  );

  const sortItems = useCallback(
    (list: NasMediaItem[], mode: SortOption): NasMediaItem[] => {
      return [...list].sort((a, b) => {
        switch (mode) {
          case 'alpha_asc':
            return compareTitleRank(a, b);
          case 'alpha_desc':
            return compareTitleRank(b, a);
          case 'year_desc':
            return b.year - a.year || compareTitleRank(a, b);
          case 'year_asc':
            return a.year - b.year || compareTitleRank(a, b);
          case 'duration_desc':
            return b.totalDurationMinutes - a.totalDurationMinutes;
          case 'recent_desc': {
            const tsA = getEffectiveItemLastWatchedMs(a);
            const tsB = getEffectiveItemLastWatchedMs(b);
            if (tsA === 0 && tsB === 0) {
              return compareTitleRank(a, b);
            }
            if (tsA === 0) return 1;
            if (tsB === 0) return -1;
            return tsB - tsA || compareTitleRank(a, b);
          }
          case 'added_desc': {
            const aParsed = a.addedAt ? Date.parse(a.addedAt) : Number.NaN;
            const bParsed = b.addedAt ? Date.parse(b.addedAt) : Number.NaN;
            const aMs = Number.isFinite(aParsed) ? aParsed : 0;
            const bMs = Number.isFinite(bParsed) ? bParsed : 0;
            if (aMs === 0 && bMs === 0) {
              return b.year - a.year || compareTitleRank(a, b);
            }
            if (aMs === 0) return 1;
            if (bMs === 0) return -1;
            if (bMs !== aMs) return bMs - aMs;
            return compareTitleRank(a, b);
          }
        }
      });
    },
    [compareTitleRank]
  );

  const availableGenres = useMemo(() => {
    const genreSet = new Set<string>();
    items.forEach((item) => {
      item.genre
        .split('&')
        .map((part) => part.trim())
        .filter(Boolean)
        .forEach((part) => genreSet.add(part));
    });
    return Array.from(genreSet).sort((a, b) => DE_COLLATOR.compare(a, b));
  }, [items]);

  const searchedItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q && selectedGenre === 'all' && !entityFilter) {
      return items;
    }
    const filterNeedle = entityFilter?.value.trim().toLowerCase() ?? '';
    return items.filter((item) => {
      if (entityFilter && filterNeedle) {
        if (entityFilter.kind === 'cast') {
          const castMatches = (item.cast ?? []).some((member) => {
            const norm = member.trim().toLowerCase();
            return norm === filterNeedle || norm.includes(filterNeedle);
          });
          if (!castMatches) return false;
        } else if (entityFilter.kind === 'director') {
          const dirTokens = (item.director ?? '')
            .split(/[,;/]+/)
            .map((part) => part.trim().toLowerCase())
            .filter(Boolean);
          const dirMatches =
            dirTokens.some((d) => d === filterNeedle || d.includes(filterNeedle)) ||
            (item.director ?? '').toLowerCase().includes(filterNeedle);
          if (!dirMatches) return false;
        } else if (entityFilter.kind === 'studio') {
          const studioTokens = (item.studio ?? '')
            .split(/[,;/]+/)
            .map((part) => part.trim().toLowerCase())
            .filter(Boolean);
          const studioMatches =
            studioTokens.some((s) => s === filterNeedle || s.includes(filterNeedle)) ||
            (item.studio ?? '').toLowerCase().includes(filterNeedle);
          if (!studioMatches) return false;
        }
      }
      const matchesGenre =
        selectedGenre === 'all' ||
        item.genre
          .split('&')
          .map((part) => part.trim().toLowerCase())
          .includes(selectedGenre.toLowerCase());
      if (!matchesGenre) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.genre.toLowerCase().includes(q) ||
        item.synopsis.toLowerCase().includes(q) ||
        (item.director ?? '').toLowerCase().includes(q) ||
        (item.studio ?? '').toLowerCase().includes(q) ||
        (item.cast ?? []).some((c) => c.toLowerCase().includes(q))
      );
    });
  }, [items, searchQuery, selectedGenre, entityFilter]);

  const entityFilteredItems = useMemo(
    () => (entityFilter ? sortItems(searchedItems, sortOption) : []),
    [entityFilter, searchedItems, sortOption]
  );

  const movies = useMemo(
    () => sortItems(searchedItems.filter((i) => i.kind === 'movie'), sortOption),
    [searchedItems, sortOption]
  );

  const series = useMemo(
    () => sortItems(searchedItems.filter((i) => i.kind === 'series'), sortOption),
    [searchedItems, sortOption]
  );

  const continueItems = useMemo(
    () =>
      sortItems(
        searchedItems.filter((i) => {
          if (i.kind === 'series') {
            const hasWatchedEpisodeMap = Boolean(
              i.episodeWatches &&
                Object.values(i.episodeWatches).some((rec) => Boolean(rec) && !rec.unwatched)
            );
            const started =
              Boolean(getEffectiveItemLastWatchedIso(i)) ||
              Boolean(i.watchedWithoutDate) ||
              i.episodesWatchedCount > 0 ||
              i.watchedMinutes > 0 ||
              Boolean(i.episodes?.some((ep) => isSeriesEpisodeWatched(i, ep))) ||
              hasWatchedEpisodeMap;
            if (!started) return false;
            if (i.episodes && i.episodes.length > 0) {
              return i.episodes.some((ep) => !isSeriesEpisodeWatched(i, ep));
            }
            if ((i.totalEpisodes ?? 0) > 0) {
              return (i.totalEpisodes ?? 0) > i.episodesWatchedCount;
            }
            return i.watchedMinutes > 0 || Boolean(i.currentEpisode && !i.watchedWithoutDate);
          }
          if (i.kind === 'movie') {
            if (i.watchedWithoutDate) return false;
            const effectiveDur = Math.max(1, i.totalDurationMinutes || 90);
            return i.watchedMinutes > 0 && i.watchedMinutes < effectiveDur * 0.95;
          }
          return false;
        }),
        sortOption === 'alpha_asc' ? 'recent_desc' : sortOption
      ),
    [searchedItems, sortOption]
  );

  const recentlyWatched = useMemo(
    () =>
      sortItems(
        searchedItems.filter((i) => {
          if (getEffectiveItemLastWatchedMs(i) > 0) return true;
          if (i.kind === 'movie' || i.kind === 'series' || i.kind === 'video') {
            return (
              Boolean(i.watchedWithoutDate) ||
              i.episodesWatchedCount > 0 ||
              i.watchedMinutes > 0 ||
              Boolean(i.episodes?.some((ep) => isSeriesEpisodeWatched(i, ep))) ||
              Boolean(
                i.episodeWatches &&
                  Object.values(i.episodeWatches).some((rec) => Boolean(rec) && !rec.unwatched)
              )
            );
          }
          return false;
        }),
        sortOption === 'alpha_asc' ? 'recent_desc' : sortOption
      ),
    [searchedItems, sortOption]
  );

  const watchlistItems = useMemo(
    () => sortItems(searchedItems.filter((i) => Boolean(i.inWatchlist)), sortOption),
    [searchedItems, sortOption]
  );

  const recentlyAdded = useMemo(() => {
    const parseAddedMs = (iso?: string): number => {
      if (!iso) return 0;
      const ms = Date.parse(iso);
      return Number.isFinite(ms) ? ms : 0;
    };
    const compareNewest = (a: NasMediaItem, b: NasMediaItem): number => {
      const aMs = parseAddedMs(a.addedAt);
      const bMs = parseAddedMs(b.addedAt);
      if (bMs !== aMs) return bMs - aMs;
      if (b.year !== a.year) return b.year - a.year;
      return compareTitleRank(a, b);
    };
    const newest: NasMediaItem[] = [];
    for (let idx = 0; idx < searchedItems.length; idx++) {
      const candidate = searchedItems[idx];
      if (newest.length < 60) {
        newest.push(candidate);
        newest.sort(compareNewest);
      } else if (compareNewest(candidate, newest[newest.length - 1]) < 0) {
        newest[newest.length - 1] = candidate;
        newest.sort(compareNewest);
      }
    }
    if (sortOption === 'alpha_asc' || sortOption === 'added_desc') {
      return newest;
    }
    return sortItems(newest, sortOption);
  }, [searchedItems, sortOption, compareTitleRank, sortItems]);

  const images = useMemo(
    () => sortItems(searchedItems.filter((i) => i.kind === 'image'), sortOption),
    [searchedItems, sortOption]
  );

  const favoritePhotoSet = useMemo(() => new Set(favoritePhotoIds), [favoritePhotoIds]);
  const favoritePhotos = useMemo(
    () => (selectedCategory === 'image' ? images.filter((img) => favoritePhotoSet.has(img.id)) : []),
    [selectedCategory, images, favoritePhotoSet]
  );
  const memoryAlbums = useMemo(
    () => (selectedCategory === 'image' ? buildOnThisDayMemoryAlbums(images) : []),
    [selectedCategory, images]
  );
  const activeMemoryAlbum = useMemo(
    () =>
      selectedMemoryAlbumKey
        ? memoryAlbums.find((alb) => alb.id === selectedMemoryAlbumKey) ?? null
        : null,
    [memoryAlbums, selectedMemoryAlbumKey]
  );

  const photoAlbums = useMemo(
    () => (selectedCategory === 'image' ? groupPhotosByFolderAlbum(images) : []),
    [selectedCategory, images]
  );
  const activePhotoAlbum = useMemo(
    () =>
      selectedPhotoAlbumKey
        ? photoAlbums.find((alb) => alb.id === selectedPhotoAlbumKey) ?? null
        : null,
    [photoAlbums, selectedPhotoAlbumKey]
  );

  const resolveCoupledSoundtrackId = useCallback(
    (albumTitleOrKey?: string | null): string => {
      const normalizedKey = normalizeSlideshowAlbumKey(albumTitleOrKey);
      const map = photoSlideshowOptions?.albumSoundtracks;
      if (normalizedKey && map && typeof map[normalizedKey] === 'string') {
        return map[normalizedKey];
      }
      return photoSlideshowOptions?.musicItemId ?? '';
    },
    [photoSlideshowOptions]
  );

  const musicItems = useMemo(
    () => sortItems(searchedItems.filter((i) => i.kind === 'music'), sortOption),
    [searchedItems, sortOption]
  );

  const musicCatalog = useMemo(
    () => (selectedCategory === 'music' ? groupMusicLibrary(musicItems) : { artists: [], albums: [] }),
    [selectedCategory, musicItems]
  );
  const activeMusicArtist = useMemo(
    () =>
      selectedMusicArtistKey
        ? musicCatalog.artists.find((ar) => ar.id === selectedMusicArtistKey) ?? null
        : null,
    [musicCatalog.artists, selectedMusicArtistKey]
  );
  const activeMusicAlbum = useMemo(
    () =>
      selectedMusicAlbumKey
        ? musicCatalog.albums.find((al) => al.id === selectedMusicAlbumKey) ?? null
        : null,
    [musicCatalog.albums, selectedMusicAlbumKey]
  );

  const standaloneVideos = useMemo(
    () => sortItems(searchedItems.filter((i) => i.kind === 'video'), sortOption),
    [searchedItems, sortOption]
  );

  const otherFiles = useMemo(
    () => sortItems(searchedItems.filter((i) => i.kind === 'other'), sortOption),
    [searchedItems, sortOption]
  );

  useEffect(() => {
    if (selectedCategory !== 'image') {
      if (selectedPhotoAlbumKey !== null) setSelectedPhotoAlbumKey(null);
      if (selectedMemoryAlbumKey !== null) setSelectedMemoryAlbumKey(null);
      if (photoFilterFavoritesOnly) setPhotoFilterFavoritesOnly(false);
    }
    if (selectedCategory !== 'music') {
      if (selectedMusicArtistKey !== null) setSelectedMusicArtistKey(null);
      if (selectedMusicAlbumKey !== null) setSelectedMusicAlbumKey(null);
      if (musicSubView !== 'all') setMusicSubView('all');
    }
  }, [
    selectedCategory,
    selectedPhotoAlbumKey,
    selectedMemoryAlbumKey,
    photoFilterFavoritesOnly,
    selectedMusicArtistKey,
    selectedMusicAlbumKey,
    musicSubView,
  ]);

  const focusedItems = useMemo(() => {
    if (selectedCategory === 'movie') return movies;
    if (selectedCategory === 'series') return series;
    if (selectedCategory === 'continue') return continueItems;
    if (selectedCategory === 'recent') return recentlyWatched;
    if (selectedCategory === 'watchlist') return watchlistItems;
    if (selectedCategory === 'recently_added') return recentlyAdded;
    if (selectedCategory === 'image') {
      if (photoFilterFavoritesOnly) return favoritePhotos;
      if (activeMemoryAlbum) return activeMemoryAlbum.photos;
      if (activePhotoAlbum) return activePhotoAlbum.photos;
      return images;
    }
    if (selectedCategory === 'music') {
      if (activeMusicAlbum) return activeMusicAlbum.tracks;
      if (activeMusicArtist) return activeMusicArtist.tracks;
      return musicItems;
    }
    if (selectedCategory === 'video') return standaloneVideos;
    if (selectedCategory === 'other') return otherFiles;
    return [];
  }, [
    selectedCategory,
    movies,
    series,
    continueItems,
    recentlyWatched,
    watchlistItems,
    recentlyAdded,
    images,
    favoritePhotos,
    photoFilterFavoritesOnly,
    activeMemoryAlbum,
    activePhotoAlbum,
    musicItems,
    activeMusicAlbum,
    activeMusicArtist,
    standaloneVideos,
    otherFiles,
  ]);

  const activeCategoryLetterCounts = useMemo(() => {
    const counts = new Map<string, number>();
    if (selectedCategory === 'all') return counts;
    let namesToCount: string[] = [];
    if (
      selectedCategory === 'music' &&
      musicSubView === 'artists' &&
      !activeMusicArtist &&
      !activeMusicAlbum
    ) {
      namesToCount = musicCatalog.artists.map((a) => a.artist);
    } else if (
      selectedCategory === 'music' &&
      musicSubView === 'albums' &&
      !activeMusicAlbum
    ) {
      namesToCount = musicCatalog.albums
        .filter(
          (alb) =>
            !activeMusicArtist ||
            alb.artist.toLowerCase() === activeMusicArtist.artist.toLowerCase()
        )
        .map((alb) => alb.album);
    } else if (selectedCategory === 'music' && musicSubView === 'playlists') {
      namesToCount = musicPlaylists.map((pl) => pl.name);
    } else {
      namesToCount = focusedItems.map((it) => it.title);
    }
    for (const rawName of namesToCount) {
      const bucket = getTitleInitialBucket(rawName);
      counts.set(bucket, (counts.get(bucket) ?? 0) + 1);
    }
    return counts;
  }, [
    selectedCategory,
    musicSubView,
    activeMusicArtist,
    activeMusicAlbum,
    musicCatalog.artists,
    musicCatalog.albums,
    musicPlaylists,
    focusedItems,
  ]);

  const letterSourceTotalCount = useMemo(() => {
    if (selectedCategory === 'all') return 0;
    if (
      selectedCategory === 'music' &&
      musicSubView === 'artists' &&
      !activeMusicArtist &&
      !activeMusicAlbum
    ) {
      return musicCatalog.artists.length;
    }
    if (selectedCategory === 'music' && musicSubView === 'albums' && !activeMusicAlbum) {
      return musicCatalog.albums.filter(
        (alb) =>
          !activeMusicArtist ||
          alb.artist.toLowerCase() === activeMusicArtist.artist.toLowerCase()
      ).length;
    }
    if (selectedCategory === 'music' && musicSubView === 'playlists') {
      return musicPlaylists.length;
    }
    return focusedItems.length;
  }, [
    selectedCategory,
    musicSubView,
    activeMusicArtist,
    activeMusicAlbum,
    musicCatalog.artists.length,
    musicCatalog.albums,
    musicPlaylists.length,
    focusedItems.length,
  ]);

  const displayedCategoryItems = useMemo(() => {
    if (!selectedInitialLetter) return focusedItems;
    return focusedItems.filter(
      (it) => getTitleInitialBucket(it.title) === selectedInitialLetter
    );
  }, [focusedItems, selectedInitialLetter]);

  const design5Tokens = useMemo(
    () => deriveDesign5Tokens(design5Config, design5CustomPalette),
    [design5Config, design5CustomPalette]
  );

  const design5ImageAlbumsCount = useMemo(
    () =>
      isDesign5 && selectedCategory === 'all'
        ? groupPhotosByFolderAlbum(images).length
        : photoAlbums.length,
    [isDesign5, selectedCategory, images, photoAlbums.length]
  );

  const recentlyAddedIdSet = useMemo(
    () => new Set(recentlyAdded.map((r) => r.id)),
    [recentlyAdded]
  );

  const design5FilteredCategoryItems = useMemo(() => {
    if (!isDesign5 || design5ChipFilter === 'all') return displayedCategoryItems;
    const twoWeeksAgoMs = Date.now() - 14 * 24 * 60 * 60 * 1000;
    return displayedCategoryItems.filter((item) => {
      if (design5ChipFilter === 'new') {
        if (recentlyAddedIdSet.has(item.id)) return true;
        const ts = item.addedAt ? Date.parse(item.addedAt) : 0;
        return ts > 0 && ts >= twoWeeksAgoMs;
      }
      if (design5ChipFilter === 'unwatched') {
        if (item.kind === 'series') {
          if (item.episodes && item.episodes.length > 0) {
            return item.episodes.some((ep) => !isSeriesEpisodeWatched(item, ep));
          }
          return (item.episodesWatchedCount ?? 0) < (item.totalEpisodes ?? 1);
        }
        if (item.kind === 'movie' || item.kind === 'video') {
          const dur = Math.max(1, item.totalDurationMinutes || 90);
          return !item.watchedWithoutDate && (item.watchedMinutes ?? 0) < dur * 0.95;
        }
        return !item.watchedWithoutDate;
      }
      // favorites
      return (
        Boolean(item.inWatchlist) ||
        (item.userRating ?? 0) >= 4 ||
        favoritePhotoSet.has(item.id)
      );
    });
  }, [isDesign5, design5ChipFilter, displayedCategoryItems, recentlyAddedIdSet, favoritePhotoSet]);

  const hiddenSet = useMemo(
    () => new Set<HomeToggleKey>(hiddenHomeSections),
    [hiddenHomeSections]
  );

  const pendingCategoryFocusRef = useRef<CategoryKey | null>(null);

  const openCategory = useCallback(
    (nextCategory: CategoryKey) => {
      resetSpatialTvScrollCache();
      setCategoryGridLimit(initialCategoryGridLimit);
      setSelectedInitialLetter(null);
      setDesign5ChipFilter('all');
      pendingCategoryFocusRef.current = displayInfo.isTv ? nextCategory : null;
      setSelectedCategory(nextCategory);
      window.scrollTo(0, 0);
    },
    [displayInfo.isTv, initialCategoryGridLimit]
  );

  useEffect(() => {
    const targetCat = pendingCategoryFocusRef.current;
    if (!targetCat || targetCat !== selectedCategory) return;
    pendingCategoryFocusRef.current = null;
    if (!displayInfo.isTv) return;
    const rafId = window.requestAnimationFrame(() => {
      const curRoot = libraryRootRef.current;
      if (!curRoot || !curRoot.isConnected) return;
      if (selectedCategory === 'all') {
        const firstHome = pickInitialSpatialElementInScope(curRoot);
        if (firstHome) {
          focusSpatialElement(firstHome, true);
        }
        return;
      }
      const firstCard = curRoot.querySelector<HTMLElement>(
        '[data-dp-grid="true"] [data-dp-card-primary="true"]'
      );
      const target = firstCard ?? pickInitialSpatialElementInScope(curRoot);
      if (target) {
        focusSpatialElement(target, true);
      }
    });
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [selectedCategory, displayInfo.isTv]);

  useEffect(() => {
    if (!isDesign5 && selectedCategory !== 'all' && hiddenSet.has(selectedCategory)) {
      openCategory('all');
    }
  }, [isDesign5, selectedCategory, hiddenSet, openCategory]);

  const normalizedOrder = useMemo(() => {
    const baseOrder = displayInfo.isTv ? DEFAULT_TV_HOME_ROW_ORDER : DEFAULT_HOME_ROW_ORDER;
    const validKeys = new Set<HomeRowKey>(baseOrder);
    const seen = new Set<HomeRowKey>();
    const list: HomeRowKey[] = [];
    for (const key of homeSectionOrder) {
      if (validKeys.has(key) && !seen.has(key)) {
        seen.add(key);
        list.push(key);
      }
    }
    const prependMissing: HomeRowKey[] = [];
    for (const key of baseOrder) {
      if (!seen.has(key)) {
        seen.add(key);
        if (key === 'tv_spotlight') {
          prependMissing.unshift(key);
          continue;
        }
        if (key === 'ask_duck' || key === 'recommendations') {
          prependMissing.push(key);
          continue;
        }
        if (key === 'duck_radar') {
          const recIdx = list.indexOf('recommendations');
          if (recIdx >= 0) {
            list.splice(recIdx + 1, 0, key);
            continue;
          }
          prependMissing.push(key);
          continue;
        }
        if (key === 'quick_tiles') {
          const radarIdx = list.indexOf('duck_radar');
          if (radarIdx >= 0) {
            list.splice(radarIdx + 1, 0, key);
            continue;
          }
          const recIdx = list.indexOf('recommendations');
          if (recIdx >= 0) {
            list.splice(recIdx + 1, 0, key);
            continue;
          }
          prependMissing.push(key);
          continue;
        }
        if (key === 'recently_added') {
          const wlIdx = list.indexOf('watchlist');
          if (wlIdx >= 0) {
            list.splice(wlIdx + 1, 0, key);
            continue;
          }
        }
        list.push(key);
      }
    }
    if (prependMissing.length > 0) {
      list.unshift(...prependMissing);
    }
    return list;
  }, [homeSectionOrder, displayInfo.isTv]);

  const getMediaKindLabel = (kind: MediaKind): string => {
    switch (kind) {
      case 'movie':
        return 'Film';
      case 'series':
        return 'Serie';
      case 'image':
        return 'Bild';
      case 'music':
        return 'Musik';
      case 'video':
        return 'Video';
      case 'other':
        return 'Sonstiges';
    }
  };

  const getMediaDetailBadge = (kind: MediaKind): string => {
    switch (kind) {
      case 'movie':
        return 'NAS-Film';
      case 'series':
        return 'NAS-Serie';
      case 'image':
        return 'NAS-Bilddatei';
      case 'music':
        return 'NAS-Musikdatei';
      case 'video':
        return 'NAS-Videodatei';
      case 'other':
        return 'NAS-Dokument / Sonstiges';
    }
  };

  const toggleBatchSelect = useCallback((mediaId: string) => {
    setSelectedBatchIds((prev) => {
      const next = new Set(prev);
      if (next.has(mediaId)) {
        next.delete(mediaId);
      } else {
        next.add(mediaId);
      }
      return next;
    });
  }, []);

  const handleCardMarkWatchedState = useCallback(
    (
      mediaId: string,
      scope: 'item' | 'episode',
      watched: boolean,
      episode?: { season: number; episode: number }
    ) => {
      requestMarkWatchedState(mediaId, scope, watched, episode);
    },
    [requestMarkWatchedState]
  );

  const handleDesign5PlayContinue = useCallback(
    (item: NasMediaItem) => {
      const nextEp = item.kind === 'series' ? getNextUnwatchedEpisode(item) : undefined;
      onPlayItem(item, nextEp);
    },
    [getNextUnwatchedEpisode, onPlayItem]
  );

  const renderPosterCard = (
    item: NasMediaItem,
    compactWidth = false,
    mode: 'default' | 'continue' = 'default',
    detailIntent: 'auto' | 'play' | 'episodes' = 'auto',
    largeDesign3Tv = false,
    prioritizeImage = false
  ) => {
    const nextUnwatched = mode === 'continue' ? getNextUnwatchedEpisode(item) : undefined;
    const queuedKey = nextUnwatched
      ? `${item.id}-S${nextUnwatched.season}E${nextUnwatched.episode}`
      : item.id;
    return (
      <MediaPosterCard
        key={`${mode}-${item.id}`}
        item={item}
        compactWidth={compactWidth}
        isTvLayout={displayInfo.isTv}
        compactTv={isCompactTv}
        largeDesign3Tv={largeDesign3Tv}
        isDesign4={isDesign4}
        prioritizeImage={prioritizeImage}
        mode={mode}
        nextUnwatched={nextUnwatched}
        isRecentlyQueued={recentlyQueuedKey === queuedKey}
        isRecentlyNext={recentlyNextKey === queuedKey}
        audioPlayerMode={audioPlayerMode}
        selectionMode={isAdmin && selectionMode}
        isSelected={selectedBatchIds.has(item.id)}
        onToggleSelect={toggleBatchSelect}
        onOpenDetail={openMediaDetail}
        detailIntent={detailIntent}
        onPlayItem={onPlayItem}
        onToggleWatchlist={onToggleWatchlist}
        isPhotoFavorite={item.kind === 'image' && favoritePhotoSet.has(item.id)}
        onToggleFavoritePhoto={onToggleFavoritePhoto}
        onQueueAdd={triggerQueueAdd}
        onQueuePlayNext={onPrependPlayNext ? triggerQueuePlayNext : undefined}
        onMarkWatchedState={handleCardMarkWatchedState}
      />
    );
  };

  const rowMap = useMemo<
    Record<
      MediaRowKey,
      {
        key: MediaRowKey;
        label: string;
        shortLabel: string;
        subtitle: string;
        icon: React.ComponentType<{ className?: string }>;
        rowItems: NasMediaItem[];
      }
    >
  >(
    () => ({
      movie: {
        key: 'movie',
        label: 'Filme',
        shortLabel: 'Filme',
        subtitle: 'Kino & Dokus vom NAS',
        icon: Film,
        rowItems: movies,
      },
      series: {
        key: 'series',
        label: 'Serien',
        shortLabel: 'Serien',
        subtitle: 'Staffeln & Episoden',
        icon: Tv,
        rowItems: series,
      },
      continue: {
        key: 'continue',
        label: 'Weiterschauen',
        shortLabel: 'Weiterschauen',
        subtitle: 'Angefangene Filme & Serien fortsetzen',
        icon: PlayCircle,
        rowItems: continueItems,
      },
      recent: {
        key: 'recent',
        label: 'Zuletzt angesehen',
        shortLabel: 'Zuletzt',
        subtitle: 'Verlauf vom NAS',
        icon: Clock,
        rowItems: recentlyWatched,
      },
      watchlist: {
        key: 'watchlist',
        label: 'Watchlist',
        shortLabel: 'Watchlist',
        subtitle: 'Für später vorgemerkt',
        icon: Bookmark,
        rowItems: watchlistItems,
      },
      recently_added: {
        key: 'recently_added',
        label: 'Zuletzt hinzugefügt',
        shortLabel: 'Hinzugefügt',
        subtitle: 'Neu auf dem NAS eingelesen',
        icon: PlusCircle,
        rowItems: recentlyAdded,
      },
      image: {
        key: 'image',
        label: 'Bilder',
        shortLabel: 'Bilder',
        subtitle: 'Alle Bilddateien vom NAS',
        icon: ImageIcon,
        rowItems: images,
      },
      music: {
        key: 'music',
        label: 'Musik',
        shortLabel: 'Musik',
        subtitle: 'MP3, FLAC & Audiodateien',
        icon: Music,
        rowItems: musicItems,
      },
      video: {
        key: 'video',
        label: 'Video',
        shortLabel: 'Video',
        subtitle: 'Clips & Aufnahmen (ohne Filme/Serien)',
        icon: Video,
        rowItems: standaloneVideos,
      },
      other: {
        key: 'other',
        label: 'Sonstiges',
        shortLabel: 'Sonstiges',
        subtitle: 'PDFs, Dokumente & Archive',
        icon: FileText,
        rowItems: otherFiles,
      },
    }),
    [
      movies,
      series,
      continueItems,
      recentlyWatched,
      watchlistItems,
      recentlyAdded,
      images,
      musicItems,
      standaloneVideos,
      otherFiles,
    ]
  );

  const categoryRows = useMemo(
    () =>
      normalizedOrder
        .filter(
          (key): key is MediaRowKey =>
            key !== 'tv_spotlight' &&
            key !== 'ask_duck' &&
            key !== 'recommendations' &&
            key !== 'duck_radar' &&
            key !== 'quick_tiles'
        )
        .map((key) => rowMap[key])
        .filter((row) => !hiddenSet.has(row.key)),
    [normalizedOrder, rowMap, hiddenSet]
  );

  const tvSpotlightItem = useMemo(() => {
    const candidates = [
      continueItems[0],
      watchlistItems.find((it) => it.kind === 'movie' || it.kind === 'series'),
      recentlyAdded.find((it) => it.kind === 'movie' || it.kind === 'series'),
      movies[0],
      series[0],
      watchlistItems[0],
    ];
    return candidates.find((it): it is NasMediaItem => Boolean(it)) ?? null;
  }, [continueItems, watchlistItems, recentlyAdded, movies, series]);

  const tvSpotlightEpisode = useMemo(() => {
    if (!tvSpotlightItem || tvSpotlightItem.kind !== 'series') return undefined;
    return getNextUnwatchedEpisode(tvSpotlightItem) ?? tvSpotlightItem.episodes?.[0];
  }, [tvSpotlightItem, getNextUnwatchedEpisode]);

  const design4HeroItem = useMemo(
    () => tvSpotlightItem ?? movies[0] ?? series[0] ?? items[0] ?? null,
    [tvSpotlightItem, movies, series, items]
  );

  const design4HeroEpisode = useMemo(() => {
    if (!design4HeroItem || design4HeroItem.kind !== 'series') return undefined;
    return getNextUnwatchedEpisode(design4HeroItem) ?? design4HeroItem.episodes?.[0];
  }, [design4HeroItem, getNextUnwatchedEpisode]);

  const visibleHomeSections = useMemo(
    () =>
      normalizedOrder.filter(
        (key) =>
          !hiddenSet.has(key) &&
          (key !== 'tv_spotlight' || (!isDesign4 && displayInfo.isTv && Boolean(tvSpotlightItem))) &&
          (key !== 'quick_tiles' || isDesign3) &&
          (duckAssistantEnabled || (key !== 'ask_duck' && key !== 'recommendations'))
      ),
    [normalizedOrder, hiddenSet, displayInfo.isTv, tvSpotlightItem, isDesign3, isDesign4, duckAssistantEnabled]
  );
  visibleHomeSectionsCountRef.current = visibleHomeSections.length;

  const initialAboveFoldSectionCount = useMemo(() => {
    const baseCount = displayInfo.isTv ? 5 : 5;
    const firstFour = visibleHomeSections.slice(0, 4);
    const hasHiddenDesktopAskDuck =
      !displayInfo.isTv &&
      isDesign3 &&
      firstFour.includes('ask_duck') &&
      !showDesign3AskDuckExpanded &&
      !askDuckResult &&
      !askDuckLoading &&
      !askDuckError &&
      !askDuckActionFeedback;
    let count = hasHiddenDesktopAskDuck ? 6 : baseCount;
    // Dynamically include at least the first 2 media rows (e.g. Filme + Serien)
    // so TV spotlights or header widgets never split or stall before Serien.
    let mediaRowsSeen = 0;
    for (let i = 0; i < visibleHomeSections.length && i < 8; i++) {
      if (visibleHomeSections[i] in rowMap) {
        mediaRowsSeen++;
        if (mediaRowsSeen >= 2) {
          count = Math.max(count, i + 1);
          break;
        }
      }
    }
    return count;
  }, [
    displayInfo.isTv,
    visibleHomeSections,
    rowMap,
    isDesign3,
    showDesign3AskDuckExpanded,
    askDuckResult,
    askDuckLoading,
    askDuckError,
    askDuckActionFeedback,
  ]);

  const aboveFoldMediaRowKeys = useMemo(() => {
    const rowSet = new Set<MediaRowKey>();
    const topSlice = visibleHomeSections.slice(0, initialAboveFoldSectionCount);
    const maxRows = 2;
    for (const key of topSlice) {
      if (key in rowMap) {
        rowSet.add(key as MediaRowKey);
        if (rowSet.size >= maxRows) break;
      }
    }
    return rowSet;
  }, [visibleHomeSections, initialAboveFoldSectionCount, rowMap]);

  const activeCategoryTotalCount = isDesign5
    ? design5FilteredCategoryItems.length
    : displayedCategoryItems.length;

  useEffect(() => {
    if (
      loading ||
      selectedCategory === 'all' ||
      categoryGridLimit >= activeCategoryTotalCount
    ) {
      return;
    }
    const sentinel = categoryGridTailRef.current;
    if (!sentinel || typeof IntersectionObserver === 'undefined') return;
    const step = displayInfo.isTv ? 12 : 24;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          startTransition(() => {
            setCategoryGridLimit((prev) =>
              Math.min(activeCategoryTotalCount, prev + step)
            );
          });
        }
      },
      { rootMargin: displayInfo.isTv ? '420px 0px' : '600px 0px' }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [
    loading,
    selectedCategory,
    categoryGridLimit,
    activeCategoryTotalCount,
    displayInfo.isTv,
  ]);

  const visibleSelectableIds = useMemo(() => {
    if (!isAdmin || !selectionMode) return [];
    if (selectedCategory !== 'all') {
      return displayedCategoryItems.map((it) => it.id);
    }
    const idSet = new Set<string>();
    categoryRows.forEach((row) => {
      row.rowItems.forEach((it) => idSet.add(it.id));
    });
    return Array.from(idSet);
  }, [isAdmin, selectionMode, selectedCategory, displayedCategoryItems, categoryRows]);

  const fallbackRecommendationHeroItem = useMemo(
    () => tvSpotlightItem ?? movies[0] ?? series[0] ?? items[0] ?? null,
    [tvSpotlightItem, movies, series, items]
  );

  if (loading && items.length === 0 && !(isDesign5 && selectedCategory === 'all' && !entityFilter)) {
    return (
      <AppSkeleton
        variant="library"
        isTv={displayInfo.isTv}
        reduceMotion={reduceMotion}
      />
    );
  }

  if (loadError && items.length === 0 && !(isDesign5 && selectedCategory === 'all' && !entityFilter)) {
    return (
      <AppErrorBanner
        error={loadError}
        contextLabel="EntenTheke"
        onRetry={onRetryLoad}
        retrying={retryingLoad}
        autoRetryStatus={autoRetryStatus}
        onReauth={onReauth}
      />
    );
  }

  const handleToggleSelectionMode = () => {
    if (!isAdmin) return;
    if (selectionMode) {
      setSelectionMode(false);
      setSelectedBatchIds(new Set());
    } else {
      setSelectionMode(true);
      setBatchRefreshFeedback(null);
    }
  };

  const handleSelectAllVisible = () => {
    setSelectedBatchIds((prev) => {
      const next = new Set(prev);
      visibleSelectableIds.forEach((id) => next.add(id));
      return next;
    });
  };

  const handleClearBatchSelection = () => {
    setSelectedBatchIds(new Set());
  };

  const handleRunBatchMetadataRefresh = async () => {
    if (!isAdmin || !onBatchEnrichSelectedMetadata || selectedBatchIds.size === 0 || batchEnrichingMetadata) {
      return;
    }
    const selectedIds = Array.from(selectedBatchIds);
    const eligibleCount = selectedIds.filter((id) => {
      const found = items.find((it) => it.id === id);
      return found && (found.kind === 'movie' || found.kind === 'series' || found.kind === 'video');
    }).length;

    setBatchRefreshFeedback(null);
    try {
      const result = await onBatchEnrichSelectedMetadata(selectedIds);
      if (eligibleCount === 0) {
        setBatchRefreshFeedback({
          message: 'TMDB-Metadaten sind nur für Filme, Serien und Videos verfügbar.',
          tone: 'info',
        });
      } else if (result.enrichedCount > 0) {
        setBatchRefreshFeedback({
          message: `${result.enrichedCount} von ${result.totalSelected} ausgewählten Medien über TMDB (de-DE) aktualisiert.`,
          tone: 'success',
        });
      } else if (!result.tmdbConfigured) {
        setBatchRefreshFeedback({
          message:
            'Keine neuen deutschen Treffer über Fallback-Quellen gefunden (für direkte TMDB-Abfragen TMDB_API_KEY auf dem Server hinterlegen).',
          tone: 'info',
        });
      } else {
        setBatchRefreshFeedback({
          message: `Alle ${result.totalSelected} ausgewählten Medien sind über TMDB bereits aktuell.`,
          tone: 'info',
        });
      }
    } catch {
      setBatchRefreshFeedback({
        message: 'TMDB-Batch-Abgleich konnte nicht abgeschlossen werden.',
        tone: 'error',
      });
    }
  };

  const renderAskDuckSection = () => {
    const resolvedMatches = (askDuckResult?.matches ?? [])
      .map((match) => {
        const mediaItem = items.find((it) => it.id === match.mediaId);
        if (!mediaItem) return null;
        return { mediaItem, reason: match.reason };
      })
      .filter((entry): entry is { mediaItem: NasMediaItem; reason: string } => entry !== null);

    const resolvedMediaItems = resolvedMatches.map((m) => m.mediaItem);
    const playableMatchItems = resolvedMediaItems.filter(
      (it) =>
        it.kind === 'movie' ||
        it.kind === 'series' ||
        it.kind === 'music' ||
        it.kind === 'video' ||
        it.kind === 'image'
    );

    const handleSaveCuratedCollection = async (targetType: AskDuckCollectionType) => {
      if (!onSaveCollection || !askDuckResult || resolvedMediaItems.length === 0) return;
      setSavingCollection(true);
      setAskDuckActionFeedback(null);
      try {
        const suggestion = askDuckResult.collectionSuggestion;
        const fallbackPrefix = targetType === 'watchlist' ? 'Watchlist' : 'Playlist';
        const created = await onSaveCollection({
          collectionType: targetType,
          title:
            suggestion && suggestion.collectionType === targetType
              ? suggestion.title
              : `${fallbackPrefix}: ${askDuckResult.query.slice(0, 48)}`,
          criteriaSummary:
            suggestion?.criteriaSummary ??
            `${askDuckResult.appliedScopeLabel} · ${resolvedMediaItems.length} Einträge`,
          createdByPrompt: askDuckResult.query,
          mediaIds: resolvedMediaItems.map((m) => m.id),
        });
        setAskDuckActionFeedback(
          `„${created.title}“ auf dem NAS gespeichert (${created.mediaIds.length} Einträge).`
        );
      } catch (err) {
        setAskDuckError(
          err instanceof Error ? err.message : 'Sammlung konnte nicht gespeichert werden.'
        );
      } finally {
        setSavingCollection(false);
      }
    };

    const handleAddAllToNasWatchlist = async (mediaIds: string[]) => {
      if (!onBatchAddWatchlist || mediaIds.length === 0) return;
      setBatchAddingWatchlist(true);
      setAskDuckActionFeedback(null);
      try {
        const added = await onBatchAddWatchlist(mediaIds);
        setAskDuckActionFeedback(
          added > 0
            ? `${added} neue ${added === 1 ? 'Eintrag' : 'Einträge'} direkt in deine NAS-Watchlist übernommen.`
            : 'Alle ausgewählten Einträge befinden sich bereits auf deiner NAS-Watchlist.'
        );
      } catch (err) {
        setAskDuckError(
          err instanceof Error ? err.message : 'Watchlist konnte nicht aktualisiert werden.'
        );
      } finally {
        setBatchAddingWatchlist(false);
      }
    };

    const handleQueueAllPlayable = (list: NasMediaItem[]) => {
      let queued = 0;
      for (const it of list) {
        if (
          it.kind === 'movie' ||
          it.kind === 'series' ||
          it.kind === 'music' ||
          it.kind === 'video' ||
          it.kind === 'image'
        ) {
          onAddToQueue(it, getNextUnwatchedEpisode(it));
          queued += 1;
        }
      }
      if (queued > 0) {
        setAskDuckActionFeedback(`${queued} Einträge zur Wiedergabe-Warteschlange hinzugefügt.`);
      }
    };

    const modeTabs: Array<{ id: AskDuckMode; label: string }> = [
      { id: 'auto', label: 'Suche & Smart-KI' },
      { id: 'watchlist', label: 'Watchlist erstellen' },
      { id: 'playlist', label: 'Playlist erstellen' },
    ];

    const quickExamples: Array<{ text: string; mode: AskDuckMode }> = [
      { text: 'Science-Fiction mit etwas Comedy-Anteil', mode: 'auto' },
      { text: 'Ich suche den Film, der Thriller und Krimi beinhaltet', mode: 'auto' },
      {
        text: 'Herbst-Playlist für Musik und Bilder nach Stimmung ruhig',
        mode: 'playlist',
      },
      {
        text: 'Watchlist für Filme und Serien im Stil Neo-Noir oder Nordic Noir',
        mode: 'watchlist',
      },
      {
        text: 'Künstler Bjarne Mädel, Nordlicht Philharmonie oder Jan Martens',
        mode: 'playlist',
      },
    ];

    const isD3TvAskDuck = Boolean(isDesign3 && displayInfo.isTv);
    const isAskDuckFirst = firstVisibleHomeSectionKey === 'ask_duck';
    const askDuckStageMinH = isAskDuckFirst
      ? hasTopHomeControls
        ? 'min-h-[calc(var(--app-tv-first-controls-section-h,460px)-0.5rem)]'
        : 'min-h-[calc(var(--app-tv-first-section-h,540px)-0.5rem)]'
      : 'min-h-[calc(var(--app-tv-section-h,600px)-0.5rem)]';
    return (
      <section
        key="ask_duck"
        ref={askDuckSectionRef}
        data-dp-home-section="true"
        aria-label="Frag die Ente"
        {...getTvGateSectionProps('ask_duck')}
        className={`rounded-2xl border border-slate-800/80 bg-[#121722] ${
          isD3TvAskDuck
            ? `${askDuckStageMinH} flex flex-col justify-center ${
                isCompactTv ? 'p-4 space-y-3' : 'p-6 lg:p-8 space-y-4'
              }`
            : isCompactTv
              ? 'p-4 space-y-3.5'
              : 'p-6 sm:p-8 space-y-5'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div
            className={`flex items-center ${
              isD3TvAskDuck ? (isCompactTv ? 'gap-3.5' : 'gap-4') : 'gap-3.5'
            } min-w-0`}
          >
            <AssistantAvatarImage
              src={assistantAvatarUrl}
              alt="Frag die Ente"
              sizePx={isD3TvAskDuck ? (isCompactTv ? 48 : 60) : 48}
              className={`${
                isD3TvAskDuck ? (isCompactTv ? 'w-12 h-12' : 'w-14 h-14') : 'w-12 h-12'
              } rounded-xl object-cover border border-amber-400/40 shrink-0`}
            />
            <div className="min-w-0">
              <div
                className={`flex items-center gap-2 ${
                  isD3TvAskDuck && !isCompactTv ? 'text-sm' : 'text-xs'
                } font-medium text-amber-400`}
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                <span className="truncate">Suche, Watchlisten &amp; Playlisten per Sprache oder Text</span>
              </div>
              <h2
                className={`font-display ${
                  isD3TvAskDuck
                    ? isCompactTv
                      ? 'text-xl lg:text-2xl'
                      : 'text-2xl lg:text-3xl'
                    : 'text-xl sm:text-2xl'
                } font-bold text-white tracking-tight truncate`}
              >
                Frag die Ente
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 max-w-full">
            {displayInfo.isTv && (
              activeTvSectionGate === 'ask_duck' ? (
                <button
                  type="button"
                  onClick={() => closeTvSectionGate(true)}
                  className="px-3 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-amber-400/60 text-xs font-semibold text-amber-300 transition-colors whitespace-nowrap shrink-0"
                >
                  Zurück
                </button>
              ) : (
                <span className="px-2.5 py-1 rounded-lg bg-[#0B0E14] border border-amber-400/45 text-xs font-medium text-amber-300 whitespace-nowrap shrink-0">
                  OK: Öffnen · ↓ Weiter
                </span>
              )
            )}

            <div
              role="tablist"
              aria-label="Frag die Ente Modus"
              className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#0B0E14] border border-slate-800 max-w-full"
            >
              {modeTabs.map((tab) => {
                const active = askDuckMode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setAskDuckMode(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-amber-400 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
            {isDesign3 && !displayInfo.isTv && showDesign3AskDuckExpanded && !askDuckResult && (
              <button
                type="button"
                onClick={() => setShowDesign3AskDuckExpanded(false)}
                className="px-3 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                Ausblenden
              </button>
            )}
          </div>
        </div>

        <form onSubmit={handleAskDuckSubmit} className={isCompactTv ? 'space-y-2' : 'space-y-3'}>
          <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2.5">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={askDuckInputRef}
                type="text"
                value={askDuckQuery}
                onChange={(e) => setAskDuckQuery(e.target.value)}
                placeholder={
                  askDuckMode === 'watchlist'
                    ? 'z. B. Watchlist für Filme & Serien: Nordic Noir, Herbst oder Bjarne Mädel...'
                    : askDuckMode === 'playlist'
                      ? 'z. B. Herbst-Playlist für Musik & Bilder nach Stimmung ruhig oder Jazz...'
                      : 'z. B. Science-Fiction mit Comedy-Anteil, Künstler, Stimmung oder Herbst-Playlist...'
                }
                aria-label="Frag die Ente Suchfeld"
                className={`w-full pl-11 pr-10 ${
                  isD3TvAskDuck && !isCompactTv ? 'py-3.5 text-base' : 'py-2.5 text-sm'
                } bg-[#0B0E14] border border-slate-700/80 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-amber-400 transition-colors`}
              />
              {askDuckQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setAskDuckQuery('');
                    setAskDuckResult(null);
                    setAskDuckError(null);
                    setAskDuckActionFeedback(null);
                  }}
                  aria-label="Suchfeld leeren"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleToggleVoiceSearch}
                aria-pressed={isVoiceListening}
                title={
                  isVoiceListening
                    ? 'Spracheingabe stoppen'
                    : 'Per Mikrofon suchen (Deutsch)'
                }
                className={`${
                  isD3TvAskDuck
                    ? isCompactTv
                      ? 'min-h-[42px] px-4 py-2 text-xs'
                      : 'min-h-[48px] px-5 py-2.5 text-sm'
                    : 'px-4 py-3 text-xs'
                } rounded-xl border font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                  isVoiceListening
                    ? 'bg-rose-500/20 border-rose-400 text-rose-200'
                    : 'bg-[#0B0E14] hover:bg-slate-800 border-slate-700/80 text-slate-200 hover:border-amber-400/60'
                }`}
              >
                {isVoiceListening ? (
                  <>
                    <MicOff className="w-4 h-4 text-rose-300" />
                    <span>Höre zu… (Stopp)</span>
                  </>
                ) : (
                  <>
                    <Mic className="w-4 h-4 text-amber-400" />
                    <span>Voice</span>
                  </>
                )}
              </button>

              <button
                type="submit"
                disabled={askDuckLoading}
                className={`${
                  isD3TvAskDuck
                    ? isCompactTv
                      ? 'min-h-[42px] px-4 py-2 text-xs'
                      : 'min-h-[48px] px-6 py-2.5 text-sm'
                    : 'px-5 py-3 text-xs'
                } rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0`}
              >
                {askDuckLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Kuratiere auf NAS…</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>
                      {askDuckMode === 'watchlist'
                        ? 'Watchlist erstellen'
                        : askDuckMode === 'playlist'
                          ? 'Playlist erstellen'
                          : 'Ente fragen'}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setShowAskDuckInfo((prev) => !prev)}
              aria-expanded={showAskDuckInfo}
              aria-controls="ask-duck-info-panel"
              title="Hinweise & Beispiele ein- oder ausblenden"
              className={`px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                showAskDuckInfo
                  ? 'bg-amber-400/15 border-amber-400/60 text-amber-300'
                  : 'bg-[#0B0E14] hover:bg-slate-800 border-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              <Info className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>Info</span>
            </button>
          </div>

          {showAskDuckInfo && (
            <div
              id="ask-duck-info-panel"
              className="p-3.5 rounded-xl bg-[#0B0E14] border border-slate-800/80 space-y-2.5"
            >
              <p className="text-xs text-slate-400 leading-relaxed">
                Finde Titel oder lass dir komplette{' '}
                <strong className="text-slate-200">Watchlisten &amp; Playlisten</strong> für{' '}
                <span className="text-slate-200">Filme, Serien, Musik &amp; Bilder</span> erstellen
                — nach{' '}
                <span className="text-slate-200">
                  Genres, Stilrichtungen, Künstlern/Schauspielern, Stimmungen oder Jahreszeiten
                </span>{' '}
                (z. B. Frühling, Sommer, Herbst, Winter).
              </p>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-slate-500">Beispiele:</span>
                {quickExamples.map((example) => (
                  <button
                    key={example.text}
                    type="button"
                    onClick={() => {
                      setAskDuckMode(example.mode);
                      setAskDuckQuery(example.text);
                      void executeAskDuck(example.text, example.mode);
                    }}
                    className="max-w-full px-2.5 py-1 rounded-lg bg-[#121722] hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-amber-300 transition-colors text-left"
                  >
                    {example.text}
                  </button>
                ))}
              </div>
            </div>
          )}
        </form>

        {voiceError && (
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-400/40 text-xs text-amber-200">
            {voiceError}
          </div>
        )}

        {askDuckError && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/40 text-xs text-rose-200">
            {askDuckError}
          </div>
        )}

        {askDuckActionFeedback && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-400/40 text-xs text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
            <span>{askDuckActionFeedback}</span>
          </div>
        )}

        {askDuckLoading && (
          <AppSkeleton variant="list" count={2} reduceMotion={reduceMotion} />
        )}

        {!askDuckLoading && askDuckResult && (
          <div className="pt-4 border-t border-slate-800/80 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1.5 min-w-0 flex-1">
                {askDuckResult.collectionSuggestion && (
                  <h3 className="font-display text-base sm:text-lg font-bold text-amber-300">
                    {askDuckResult.collectionSuggestion.title}
                  </h3>
                )}
                <p className="text-sm text-slate-100 leading-relaxed">
                  {askDuckResult.duckAnswer}
                </p>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 tabular-nums">
                  <span>Bereich: {askDuckResult.appliedScopeLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {resolvedMatches.length}{' '}
                    {resolvedMatches.length === 1 ? 'Eintrag' : 'Einträge'}
                  </span>
                  {askDuckResult.collectionSuggestion?.criteriaSummary && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-slate-300">
                        {askDuckResult.collectionSuggestion.criteriaSummary}
                      </span>
                    </>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setAskDuckResult(null);
                  setAskDuckActionFeedback(null);
                  setShowDesign3AskDuckExpanded(false);
                }}
                className="px-3 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                Ergebnis schließen
              </button>
            </div>

            {resolvedMatches.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {playableMatchItems.length > 0 && onStartPlaylist && (
                  <button
                    type="button"
                    onClick={() => onStartPlaylist(playableMatchItems)}
                    className="px-3.5 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Playlist abspielen ({playableMatchItems.length})</span>
                  </button>
                )}

                {onBatchAddWatchlist && (
                  <button
                    type="button"
                    disabled={batchAddingWatchlist}
                    onClick={() =>
                      void handleAddAllToNasWatchlist(resolvedMediaItems.map((m) => m.id))
                    }
                    className="px-3.5 py-2 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700/80 text-xs font-medium text-slate-200 hover:text-amber-300 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
                  >
                    <Bookmark className="w-3.5 h-3.5 text-amber-400" />
                    <span>
                      {batchAddingWatchlist ? 'Übernehme…' : 'Alle auf NAS-Watchlist'}
                    </span>
                  </button>
                )}

                {onSaveCollection && (
                  <>
                    <button
                      type="button"
                      disabled={savingCollection}
                      onClick={() =>
                        void handleSaveCuratedCollection(
                          askDuckResult.collectionSuggestion?.collectionType ??
                            (askDuckResult.intent === 'watchlist' ? 'watchlist' : 'playlist')
                        )
                      }
                      className="px-3.5 py-2 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700/80 text-xs font-medium text-slate-200 hover:text-amber-300 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
                    >
                      <Save className="w-3.5 h-3.5 text-amber-400" />
                      <span>
                        {savingCollection
                          ? 'Speichere…'
                          : askDuckResult.intent === 'watchlist'
                            ? 'Watchlist auf NAS speichern'
                            : 'Playlist auf NAS speichern'}
                      </span>
                    </button>
                  </>
                )}

                {playableMatchItems.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleQueueAllPlayable(playableMatchItems)}
                    className="px-3.5 py-2 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 hover:text-white flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    <ListPlus className="w-3.5 h-3.5" />
                    <span>Alle in Warteschlange</span>
                  </button>
                )}
              </div>
            )}

            {resolvedMatches.length === 0 ? (
              <div className="p-5 rounded-xl bg-[#0B0E14] border border-slate-800/80 text-xs text-slate-400">
                Keine passenden Inhalte für diese Kombination auf deinem NAS gefunden. Probiere
                einen anderen Künstler, eine Jahreszeit, ein Genre oder eine Stimmung.
              </div>
            ) : (
              <div
                className={`grid grid-cols-1 md:grid-cols-2 gap-3 ${
                  isD3TvAskDuck
                    ? 'max-h-[calc(var(--app-tv-section-h,560px)*0.48)] overflow-y-auto pr-1'
                    : ''
                }`}
              >
                {resolvedMatches.map(({ mediaItem, reason }) => {
                  const canPlayInModal =
                    mediaItem.kind === 'movie' ||
                    mediaItem.kind === 'series' ||
                    mediaItem.kind === 'music' ||
                    mediaItem.kind === 'video' ||
                    mediaItem.kind === 'image';
                  return (
                    <article
                      key={`ask-duck-${mediaItem.id}`}
                      className="p-4 rounded-xl bg-[#0B0E14] border border-slate-800/80 hover:border-amber-400/50 transition-colors flex gap-4"
                    >
                      <button
                        type="button"
                        onClick={() => openMediaDetail(mediaItem.id, 'auto')}
                        className="w-20 h-28 rounded-lg overflow-hidden border border-slate-800 bg-slate-900 shrink-0 focus:outline-none focus:ring-2 focus:ring-amber-400"
                        aria-label={`${mediaItem.title} Details öffnen`}
                      >
                        <img
                          src={resolveEffectiveMediaCoverUrl(mediaItem)}
                          alt={mediaItem.title}
                          referrerPolicy="no-referrer"
                          loading="eager"
                          decoding="async"
                          onLoad={handleRetainedCoverLoad}
                          onError={(e) => {
                            if (
                              (mediaItem.kind === 'movie' || mediaItem.kind === 'series') &&
                              e.currentTarget.dataset.coverFallbackApplied !== '1'
                            ) {
                              e.currentTarget.dataset.coverFallbackApplied = '1';
                              e.currentTarget.src = MISSING_MEDIA_COVER_URL;
                            }
                          }}
                          className="w-full h-full object-cover"
                        />
                      </button>

                      <div className="min-w-0 flex-1 flex flex-col justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 text-[11px] text-slate-400 tabular-nums">
                            <span className="text-amber-400 font-medium">
                              {getMediaKindLabel(mediaItem.kind)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{mediaItem.year}</span>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{mediaItem.genre}</span>
                            {mediaItem.seasons && mediaItem.seasons.length > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="truncate text-slate-300">
                                  {mediaItem.seasons.slice(0, 2).join('/')}
                                </span>
                              </>
                            )}
                          </div>

                          <h3 className="font-display text-sm font-bold text-white truncate">
                            {mediaItem.title}
                          </h3>

                          <p className="text-xs text-amber-200/95 leading-snug line-clamp-2">
                            {reason}
                          </p>

                          {(mediaItem.studio || (mediaItem.cast && mediaItem.cast.length > 0)) && (
                            <p className="text-[11px] text-slate-400 truncate">
                              {mediaItem.studio ? mediaItem.studio : ''}
                              {mediaItem.studio && mediaItem.cast?.length ? ' · ' : ''}
                              {mediaItem.cast?.length ? mediaItem.cast.slice(0, 2).join(', ') : ''}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {canPlayInModal && (
                            <button
                              type="button"
                              onClick={() =>
                                onPlayItem(mediaItem, getNextUnwatchedEpisode(mediaItem))
                              }
                              className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                            >
                              <Play className="w-3 h-3 fill-current" />
                              <span>
                                {mediaItem.kind === 'image' ? 'Ansehen' : 'Abspielen'}
                              </span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onToggleWatchlist(mediaItem.id)}
                            className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                              mediaItem.inWatchlist
                                ? 'bg-amber-400/15 border-amber-400/50 text-amber-300'
                                : 'bg-[#121722] hover:bg-slate-800 border-slate-800 text-slate-300'
                            }`}
                          >
                            <Bookmark
                              className={`w-3 h-3 ${mediaItem.inWatchlist ? 'fill-current' : ''}`}
                            />
                            <span>{mediaItem.inWatchlist ? 'Vorgemerkt' : 'Merken'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openMediaDetail(mediaItem.id, 'auto')}
                            className="px-3 py-1.5 rounded-lg bg-[#121722] hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0"
                          >
                            Details
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {savedCollections.length > 0 && (
          <div className="pt-4 border-t border-slate-800/80 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                <ListVideo className="w-4 h-4 text-amber-400 shrink-0" />
                <span>Gespeicherte Enten-Watchlisten &amp; Playlisten</span>
              </div>
              <span className="text-xs text-slate-400 tabular-nums">
                {savedCollections.length} gespeichert
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {savedCollections.map((col) => {
                const colItems = col.mediaIds
                  .map((id) => items.find((it) => it.id === id))
                  .filter((it): it is NasMediaItem => Boolean(it));
                const kindCounts = Array.from(
                  new Set(colItems.map((it) => getMediaKindLabel(it.kind)))
                );

                return (
                  <div
                    key={col.id}
                    className="p-4 rounded-xl bg-[#0B0E14] border border-slate-800/80 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 text-[11px] text-slate-400 tabular-nums">
                        <span className="text-amber-400 font-semibold">
                          {col.collectionType === 'watchlist' ? 'Watchlist' : 'Playlist'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{colItems.length} Einträge</span>
                        {kindCounts.length > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{kindCounts.join(', ')}</span>
                          </>
                        )}
                      </div>
                      <h4 className="font-display text-sm font-bold text-white truncate">
                        {col.title}
                      </h4>
                      <p className="text-xs text-slate-400 line-clamp-1">
                        {col.criteriaSummary}
                      </p>
                      {colItems.length > 0 && (
                        <p className="text-[11px] text-slate-500 truncate">
                          {colItems.map((i) => i.title).join(' · ')}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {colItems.length > 0 && onStartPlaylist && (
                        <button
                          type="button"
                          onClick={() => onStartPlaylist(colItems)}
                          className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                        >
                          <Play className="w-3 h-3 fill-current" />
                          <span>Abspielen</span>
                        </button>
                      )}
                      {colItems.length > 0 && onBatchAddWatchlist && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleAddAllToNasWatchlist(colItems.map((it) => it.id))
                          }
                          className="px-3 py-1.5 rounded-lg bg-[#121722] hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-200 hover:text-amber-300 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                        >
                          <Bookmark className="w-3 h-3 text-amber-400" />
                          <span>Auf NAS-Watchlist</span>
                        </button>
                      )}
                      {onDeleteCollection && (
                        <button
                          type="button"
                          onClick={() => void onDeleteCollection(col.id)}
                          aria-label={`${col.title} löschen`}
                          className="px-2.5 py-1.5 rounded-lg bg-[#121722] hover:bg-rose-500/15 border border-slate-800 hover:border-rose-500/40 text-xs font-medium text-slate-400 hover:text-rose-300 flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ml-auto"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Löschen</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>
    );
  };

  const renderRecommendationsSection = (isFirstSection = true) => (
    <RecommendationsSpotlightSection
      key="recommendations"
      sectionRef={recommendationsSectionRef}
      isDesign3={isDesign3}
      isTv={displayInfo.isTv}
      isCompactTv={isCompactTv}
      isFirstSection={isFirstSection}
      hasTopHomeControls={hasTopHomeControls}
      isTvGateLocked={displayInfo.isTv && activeTvSectionGate !== 'recommendations'}
      isTvGateUnlocked={displayInfo.isTv && activeTvSectionGate === 'recommendations'}
      onActivateTvGate={handleActivateRecommendationsGate}
      onCloseTvGate={closeTvSectionGate}
      onClearTvGateOnBlur={handleClearRecommendationsGateOnBlur}
      userDisplayName={userDisplayName}
      assistantAvatarUrl={assistantAvatarUrl}
      recommendations={recommendations}
      recommendationsLoading={recommendationsLoading}
      recommendedEntries={recommendedEntries}
      fallbackHeroItem={fallbackRecommendationHeroItem}
      batterySaverReducePolling={batterySaverReducePolling}
      recentlyQueuedKey={recentlyQueuedKey}
      onRefreshRecommendations={onRefreshRecommendations}
      onPlayItem={onPlayItem}
      onOpenDetail={openMediaDetail}
      onOpenAssistant={onOpenAssistant}
      onQueueAdd={triggerQueueAdd}
      getNextUnwatchedEpisode={getNextUnwatchedEpisode}
    />
  );

  const renderDuckRadarSection = () => {
    const newSeriesDisplayLabel =
      calendarDisplaySettings.newSeries === 'favorites' ? 'Nur Favoriten' : 'Alles';
    const newSeasonsDisplayLabel =
      calendarDisplaySettings.newSeasons === 'favorites' ? 'Nur Favoriten' : 'Alles';
    const newEpisodesDisplayLabel =
      calendarDisplaySettings.newEpisodes === 'favorites' ? 'Nur Favoriten' : 'Alles';
    const filmNotifLabel = filmFavoritesOnly ? 'Nur für Favoriten' : 'Alle';

    const radarCardTabs = [
      { idx: 0, label: 'Serienstarts', count: duckRadarSeriesStarts.length },
      { idx: 1, label: 'Neue Folgen', count: duckRadarNewEpisodes.length },
      { idx: 2, label: 'Filmstarts', count: duckRadarFilmStarts.length },
    ];

    if (isDesign3) {
      const nextSeriesStart = duckRadarSeriesStarts[0];
      const nextEpisode = duckRadarNewEpisodes[0];
      const nextFilmStart = duckRadarFilmStarts[0];

      const isD3TvRadar = displayInfo.isTv;
      const isRadarFirst = firstVisibleHomeSectionKey === 'duck_radar';
      const radarStageMinH = isRadarFirst
        ? hasTopHomeControls
          ? 'min-h-[calc(var(--app-tv-first-controls-section-h,460px)-0.5rem)]'
          : 'min-h-[calc(var(--app-tv-first-section-h,540px)-0.5rem)]'
        : 'min-h-[calc(var(--app-tv-section-h,600px)-0.5rem)]';
      return (
        <section
          key="duck_radar"
          ref={duckRadarSectionRef}
          data-dp-home-section="true"
          aria-label="Enten-Radar"
          {...getTvGateSectionProps('duck_radar')}
          className={`rounded-2xl border border-slate-800/85 ${
            isD3TvRadar
              ? `bg-[#0D111A] ${radarStageMinH} flex flex-col justify-between ${
                  isCompactTv ? 'p-4 space-y-3.5' : 'p-6 lg:p-8 space-y-5'
                }`
              : 'bg-[#0D111A]/90 p-4 sm:p-5 space-y-4'
          }`}
        >
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 min-w-0">
                <span
                  className={`${
                    isD3TvRadar
                      ? isCompactTv
                        ? 'w-9 h-9 rounded-xl'
                        : 'w-11 h-11 rounded-xl'
                      : 'w-7 h-7 rounded-lg'
                  } bg-amber-400/15 border border-amber-400/35 text-amber-400 flex items-center justify-center shrink-0`}
                >
                  <Sparkles className={isD3TvRadar && !isCompactTv ? 'w-6 h-6' : 'w-4 h-4'} />
                </span>
                <h2
                  className={`font-display ${
                    isD3TvRadar
                      ? isCompactTv
                        ? 'text-xl lg:text-2xl'
                        : 'text-2xl lg:text-3xl'
                      : 'text-base sm:text-lg'
                  } font-bold text-white`}
                >
                  Enten-Radar
                </h2>
                <button
                  type="button"
                  onClick={() => setShowRadarScopeInfo((prev) => !prev)}
                  aria-expanded={showRadarScopeInfo}
                  aria-controls="duck-radar-info-panel-d3"
                  title="Anzeige-Informationen zu Enten-Radar anzeigen"
                  className={`${
                    isD3TvRadar
                      ? isCompactTv
                        ? 'min-h-[36px] px-3 py-1.5 text-xs'
                        : 'min-h-[40px] px-3.5 py-2 text-xs lg:text-sm'
                      : 'px-2.5 py-1 text-[11px]'
                  } rounded-lg border font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                    showRadarScopeInfo
                      ? 'bg-amber-400/15 border-amber-400/60 text-amber-300'
                      : 'bg-[#131722] hover:bg-slate-800 border-slate-700/80 text-slate-300 hover:text-white'
                  }`}
                >
                  <Info className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>Info</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {displayInfo.isTv && (
                  activeTvSectionGate === 'duck_radar' ? (
                    <button
                      type="button"
                      onClick={() => closeTvSectionGate(true)}
                      className="px-3.5 py-1.5 rounded-lg bg-[#07090E] hover:bg-slate-800 border border-amber-400/60 text-xs sm:text-sm font-semibold text-amber-300 transition-colors whitespace-nowrap shrink-0"
                    >
                      Zurück
                    </button>
                  ) : (
                    <span className="px-2.5 py-1 rounded-lg bg-[#07090E] border border-amber-400/45 text-xs font-medium text-amber-300 whitespace-nowrap shrink-0">
                      OK: Öffnen · ↓ Weiter
                    </span>
                  )
                )}

                <button
                  type="button"
                  onClick={() => setShowDesign3RadarDetails((prev) => !prev)}
                  aria-expanded={showDesign3RadarDetails}
                  className={`${
                    isD3TvRadar
                      ? isCompactTv
                        ? 'min-h-[36px] px-3 py-1.5 text-xs'
                        : 'min-h-[42px] px-3.5 py-2 text-xs lg:text-sm'
                      : 'px-2.5 py-1 text-[11px]'
                  } rounded-lg bg-[#131722] hover:bg-slate-800 border border-slate-700/80 font-medium text-slate-200 transition-colors whitespace-nowrap`}
                >
                  {showDesign3RadarDetails ? 'Listen ausblenden' : 'Vorschau-Listen'}
                </button>
              </div>
            </div>

            {showRadarScopeInfo && (
              <div
                id="duck-radar-info-panel-d3"
                className="p-3 rounded-xl bg-[#07090E]/90 border border-slate-800/80 flex flex-wrap items-center gap-2"
              >
                <span className={`px-2.5 py-1 rounded-md bg-[#121722] border border-slate-800 ${isD3TvRadar ? 'text-xs' : 'text-[11px]'} text-slate-300`}>
                  1. Neue Serien:{' '}
                  <strong className="text-amber-300 font-medium">{newSeriesDisplayLabel}</strong>
                </span>
                <span className={`px-2.5 py-1 rounded-md bg-[#121722] border border-slate-800 ${isD3TvRadar ? 'text-xs' : 'text-[11px]'} text-slate-300`}>
                  2. Neue Staffeln:{' '}
                  <strong className="text-amber-300 font-medium">{newSeasonsDisplayLabel}</strong>
                </span>
                <span className={`px-2.5 py-1 rounded-md bg-[#121722] border border-slate-800 ${isD3TvRadar ? 'text-xs' : 'text-[11px]'} text-slate-300`}>
                  3. Neue Folgen:{' '}
                  <strong className="text-amber-300 font-medium">{newEpisodesDisplayLabel}</strong>
                </span>
                <span className={`px-2.5 py-1 rounded-md bg-[#121722] border border-slate-800 ${isD3TvRadar ? 'text-xs' : 'text-[11px]'} text-slate-300`}>
                  Filmstarts: <strong className="text-amber-300 font-medium">{filmNotifLabel}</strong>
                </span>
              </div>
            )}
          </div>

          {/* 3 Highlight-Karten (fixe 3er-Anordnung ohne horizontales Scrollen) */}
          <div
            data-dp-structural-grid="true"
            className={`relative grid grid-cols-1 ${
              isD3TvRadar
                ? isCompactTv
                  ? 'md:grid-cols-3 gap-3.5 flex-1 items-stretch'
                  : 'md:grid-cols-3 gap-5 flex-1 items-stretch'
                : 'sm:grid-cols-3 gap-3.5'
            }`}
          >
            <button
              type="button"
              onClick={onOpenCalendar}
              className={`w-full relative overflow-hidden rounded-2xl border border-violet-400/35 ${
                isD3TvRadar
                  ? `bg-[#16132B] ${
                      isCompactTv
                        ? 'min-h-[165px] p-4 gap-3'
                        : 'min-h-[210px] lg:min-h-[280px] p-5 lg:p-6 gap-4'
                    }`
                  : 'bg-gradient-to-br from-violet-700/40 via-indigo-900/35 to-[#121622] min-h-[144px] p-4 gap-3.5 transition-colors'
              } text-left flex flex-col justify-between hover:border-violet-300/70 group`}
            >
              <div className="flex items-center gap-3 w-full min-w-0">
                <span
                  className={`${
                    isD3TvRadar ? (isCompactTv ? 'w-11 h-11' : 'w-13 h-13') : 'w-10 h-10'
                  } rounded-xl bg-violet-500/25 border border-violet-400/40 text-violet-200 flex items-center justify-center shrink-0`}
                >
                  <CalendarDays className={isD3TvRadar && !isCompactTv ? 'w-6 h-6' : 'w-5 h-5'} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2 min-w-0">
                    <span
                      className={`font-display ${
                        isD3TvRadar
                          ? isCompactTv
                            ? 'text-3xl'
                            : 'text-4xl lg:text-5xl'
                          : 'text-2xl'
                      } font-bold text-white tabular-nums leading-none shrink-0`}
                    >
                      {duckRadarSeriesStarts.length}
                    </span>
                    <span
                      className={`${
                        isD3TvRadar
                          ? isCompactTv
                            ? 'text-sm'
                            : 'text-base lg:text-lg'
                          : 'text-xs sm:text-sm'
                      } font-semibold text-violet-200 flex items-center gap-1 min-w-0`}
                    >
                      <span className="truncate">Serienstarts</span>
                      <ChevronRight className="w-4 h-4 shrink-0 group-hover:translate-x-0.5 transition-transform" />
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 w-full min-w-0 pt-2.5 border-t border-white/10">
                {nextSeriesStart?.coverUrl && (
                  <img
                    src={nextSeriesStart.coverUrl}
                    alt=""
                    aria-hidden="true"
                    referrerPolicy="no-referrer"
                    loading="eager"
                    decoding="async"
                    onLoad={handleRetainedCoverLoad}
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                    className={`${
                      isD3TvRadar ? (isCompactTv ? 'w-12 aspect-[2/3]' : 'w-16 lg:w-20 aspect-[2/3]') : 'w-11 h-16'
                    } rounded-lg object-cover border border-white/15 shrink-0`}
                  />
                )}
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p
                    className={`${
                      isD3TvRadar && !isCompactTv ? 'text-sm lg:text-base' : 'text-xs'
                    } font-medium text-slate-100 line-clamp-2 break-words`}
                  >
                    {nextSeriesStart ? nextSeriesStart.seriesTitle : 'Serienkalender öffnen'}
                  </p>
                  {nextSeriesStart && (
                    <p
                      className={`${
                        isD3TvRadar && !isCompactTv ? 'text-xs lg:text-sm' : 'text-[11px]'
                      } text-violet-200/85 truncate tabular-nums`}
                    >
                      {nextSeriesStart.releaseDate} · {nextSeriesStart.provider}
                    </p>
                  )}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={onOpenCalendar}
              className={`w-full relative overflow-hidden rounded-2xl border border-emerald-400/35 ${
                isD3TvRadar
                  ? `bg-[#0F1E1E] ${
                      isCompactTv
                        ? 'min-h-[165px] p-4 gap-3'
                        : 'min-h-[210px] lg:min-h-[280px] p-5 lg:p-6 gap-4'
                    }`
                  : 'bg-gradient-to-br from-emerald-600/35 via-teal-950/35 to-[#121622] min-h-[144px] p-4 gap-3.5 transition-colors'
              } text-left flex flex-col justify-between hover:border-emerald-300/70 group`}
            >
              <div className="flex items-center gap-3 w-full min-w-0">
                <span
                  className={`${
                    isD3TvRadar ? (isCompactTv ? 'w-11 h-11' : 'w-13 h-13') : 'w-10 h-10'
                  } rounded-xl bg-emerald-500/25 border border-emerald-400/40 text-emerald-200 flex items-center justify-center shrink-0`}
                >
                  <Play className={`${isD3TvRadar && !isCompactTv ? 'w-6 h-6' : 'w-5 h-5'} fill-current`} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2 min-w-0">
                    <span
                      className={`font-display ${
                        isD3TvRadar
                          ? isCompactTv
                            ? 'text-3xl'
                            : 'text-4xl lg:text-5xl'
                          : 'text-2xl'
                      } font-bold text-white tabular-nums leading-none shrink-0`}
                    >
                      {duckRadarNewEpisodes.length}
                    </span>
                    <span
                      className={`${
                        isD3TvRadar
                          ? isCompactTv
                            ? 'text-sm'
                            : 'text-base lg:text-lg'
                          : 'text-xs sm:text-sm'
                      } font-semibold text-emerald-200 flex items-center gap-1 min-w-0`}
                    >
                      <span className="truncate">Neue Folgen</span>
                      <ChevronRight className="w-4 h-4 shrink-0 group-hover:translate-x-0.5 transition-transform" />
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 w-full min-w-0 pt-2.5 border-t border-white/10">
                {nextEpisode?.coverUrl && (
                  <img
                    src={nextEpisode.coverUrl}
                    alt=""
                    aria-hidden="true"
                    referrerPolicy="no-referrer"
                    loading="eager"
                    decoding="async"
                    onLoad={handleRetainedCoverLoad}
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                    className={`${
                      isD3TvRadar ? (isCompactTv ? 'w-12 aspect-[2/3]' : 'w-16 lg:w-20 aspect-[2/3]') : 'w-11 h-16'
                    } rounded-lg object-cover border border-white/15 shrink-0`}
                  />
                )}
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p
                    className={`${
                      isD3TvRadar && !isCompactTv ? 'text-sm lg:text-base' : 'text-xs'
                    } font-medium text-slate-100 line-clamp-2 break-words`}
                  >
                    {nextEpisode ? nextEpisode.seriesTitle : 'Neue Episoden im Kalender'}
                  </p>
                  {nextEpisode && (
                    <p
                      className={`${
                        isD3TvRadar && !isCompactTv ? 'text-xs lg:text-sm' : 'text-[11px]'
                      } text-emerald-200/85 truncate tabular-nums`}
                    >
                      S{String(nextEpisode.seasonNumber).padStart(2, '0')}E
                      {String(nextEpisode.episodeNumber).padStart(2, '0')} ·{' '}
                      {nextEpisode.releaseDate}
                    </p>
                  )}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onOpenFilmStarts?.()}
              className={`w-full relative overflow-hidden rounded-2xl border border-amber-400/40 ${
                isD3TvRadar
                  ? `bg-[#1E1710] ${
                      isCompactTv
                        ? 'min-h-[165px] p-4 gap-3'
                        : 'min-h-[210px] lg:min-h-[280px] p-5 lg:p-6 gap-4'
                    }`
                  : 'bg-gradient-to-br from-amber-600/35 via-amber-950/30 to-[#121622] min-h-[144px] p-4 gap-3.5 transition-colors'
              } text-left flex flex-col justify-between hover:border-amber-300/75 group`}
            >
              <div className="flex items-center gap-3 w-full min-w-0">
                <span
                  className={`${
                    isD3TvRadar ? (isCompactTv ? 'w-11 h-11' : 'w-13 h-13') : 'w-10 h-10'
                  } rounded-xl bg-amber-500/25 border border-amber-400/45 text-amber-200 flex items-center justify-center shrink-0`}
                >
                  <Clapperboard className={isD3TvRadar && !isCompactTv ? 'w-6 h-6' : 'w-5 h-5'} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2 min-w-0">
                    <span
                      className={`font-display ${
                        isD3TvRadar
                          ? isCompactTv
                            ? 'text-3xl'
                            : 'text-4xl lg:text-5xl'
                          : 'text-2xl'
                      } font-bold text-white tabular-nums leading-none shrink-0`}
                    >
                      {duckRadarFilmStarts.length}
                    </span>
                    <span
                      className={`${
                        isD3TvRadar
                          ? isCompactTv
                            ? 'text-sm'
                            : 'text-base lg:text-lg'
                          : 'text-xs sm:text-sm'
                      } font-semibold text-amber-200 flex items-center gap-1 min-w-0`}
                    >
                      <span className="truncate">Filmstarts</span>
                      <ChevronRight className="w-4 h-4 shrink-0 group-hover:translate-x-0.5 transition-transform" />
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 w-full min-w-0 pt-2.5 border-t border-white/10">
                {(nextFilmStart?.coverUrl || nextFilmStart?.posterUrl) && (
                  <img
                    src={nextFilmStart.coverUrl || nextFilmStart.posterUrl}
                    alt=""
                    aria-hidden="true"
                    referrerPolicy="no-referrer"
                    loading="eager"
                    decoding="async"
                    onLoad={handleRetainedCoverLoad}
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                    className={`${
                      isD3TvRadar ? (isCompactTv ? 'w-12 aspect-[2/3]' : 'w-16 lg:w-20 aspect-[2/3]') : 'w-11 h-16'
                    } rounded-lg object-cover border border-white/15 shrink-0`}
                  />
                )}
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p
                    className={`${
                      isD3TvRadar && !isCompactTv ? 'text-sm lg:text-base' : 'text-xs'
                    } font-medium text-slate-100 line-clamp-2 break-words`}
                  >
                    {nextFilmStart ? nextFilmStart.title : 'Aktuelle Filmstarts öffnen'}
                  </p>
                  {nextFilmStart && (
                    <p
                      className={`${
                        isD3TvRadar && !isCompactTv ? 'text-xs lg:text-sm' : 'text-[11px]'
                      } text-amber-200/85 truncate tabular-nums`}
                    >
                      {nextFilmStart.releaseDate} · {nextFilmStart.channel}
                    </p>
                  )}
                  {nextFilmStart &&
                    !isCompactTv &&
                    !isGenericFilmStartSynopsis(nextFilmStart.synopsis) && (
                      <p className="text-[11px] text-slate-300/90 line-clamp-1">
                        {nextFilmStart.synopsis}
                      </p>
                    )}
                </div>
              </div>
            </button>
          </div>

          {showDesign3RadarDetails && (
            <div
              data-dp-structural-grid="true"
              className="relative pt-2 border-t border-slate-800/80 grid grid-cols-1 md:grid-cols-3 gap-3 max-h-[calc(var(--app-tv-section-h,560px)*0.34)] overflow-y-auto"
            >
              <div className="rounded-xl bg-[#07090E]/80 border border-slate-800/80 p-3 space-y-2">
                <p className="text-xs font-semibold text-violet-300">Nächste Serienstarts</p>
                {duckRadarSeriesStarts.length === 0 ? (
                  <p className="text-[11px] text-slate-400">Keine Einträge vorhanden.</p>
                ) : (
                  duckRadarSeriesStarts.slice(0, 3).map((rel) => (
                    <button
                      key={`d3-list-start-${rel.id}`}
                      type="button"
                      onClick={onOpenCalendar}
                      className="w-full text-left p-2 rounded-lg bg-[#121622] hover:bg-slate-800 border border-slate-800/80 transition-colors"
                    >
                      <p className="text-xs font-medium text-white truncate">{rel.seriesTitle}</p>
                      <p className="text-[11px] text-slate-400 truncate tabular-nums">
                        S{String(rel.seasonNumber).padStart(2, '0')}E
                        {String(rel.episodeNumber).padStart(2, '0')} · {rel.releaseDate} ·{' '}
                        {rel.provider}
                      </p>
                    </button>
                  ))
                )}
              </div>

              <div className="rounded-xl bg-[#07090E]/80 border border-slate-800/80 p-3 space-y-2">
                <p className="text-xs font-semibold text-emerald-300">Neue Folgen</p>
                {duckRadarNewEpisodes.length === 0 ? (
                  <p className="text-[11px] text-slate-400">Keine Einträge vorhanden.</p>
                ) : (
                  duckRadarNewEpisodes.slice(0, 3).map((rel) => (
                    <button
                      key={`d3-list-ep-${rel.id}`}
                      type="button"
                      onClick={onOpenCalendar}
                      className="w-full text-left p-2 rounded-lg bg-[#121622] hover:bg-slate-800 border border-slate-800/80 transition-colors"
                    >
                      <p className="text-xs font-medium text-white truncate">{rel.seriesTitle}</p>
                      <p className="text-[11px] text-slate-400 truncate tabular-nums">
                        S{String(rel.seasonNumber).padStart(2, '0')}E
                        {String(rel.episodeNumber).padStart(2, '0')} — {rel.episodeTitle}
                      </p>
                    </button>
                  ))
                )}
              </div>

              <div className="rounded-xl bg-[#07090E]/80 border border-slate-800/80 p-3 space-y-2">
                <p className="text-xs font-semibold text-amber-300">Filmstarts</p>
                {duckRadarFilmStarts.length === 0 ? (
                  <p className="text-[11px] text-slate-400">Keine Einträge vorhanden.</p>
                ) : (
                  duckRadarFilmStarts.slice(0, 3).map((film) => (
                    <button
                      key={`d3-list-film-${film.id}`}
                      type="button"
                      onClick={() => onOpenFilmStarts?.()}
                      className="w-full text-left p-2 rounded-lg bg-[#121622] hover:bg-slate-800 border border-slate-800/80 transition-colors"
                    >
                      <p className="text-xs font-medium text-white truncate">{film.title}</p>
                      <p className="text-[11px] text-slate-400 truncate tabular-nums">
                        {film.releaseDate} · {film.channel}
                      </p>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </section>
      );
    }

    return (
      <section
        key="duck_radar"
        ref={duckRadarSectionRef}
        data-dp-home-section="true"
        aria-label="Enten-Radar Slider"
        {...getTvGateSectionProps('duck_radar')}
        className={`rounded-2xl border border-slate-800/80 bg-[#0F141E] ${
          isCompactTv ? 'p-4 space-y-3.5' : 'p-6 sm:p-8 space-y-5'
        }`}
      >
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-amber-400 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Serienkalender &amp; Filmstarts im Überblick</span>
              </p>
              <div className="flex flex-wrap items-center gap-2.5 mt-0.5">
                <h2 className="font-display text-lg sm:text-xl font-bold text-white">
                  Enten-Radar
                </h2>
                <button
                  type="button"
                  onClick={() => setShowRadarScopeInfo((prev) => !prev)}
                  aria-expanded={showRadarScopeInfo}
                  aria-controls="duck-radar-info-panel"
                  title="Anzeige-Informationen zu Enten-Radar anzeigen"
                  className={`px-2.5 py-1 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                    showRadarScopeInfo
                      ? 'bg-amber-400/15 border-amber-400/60 text-amber-300'
                      : 'bg-[#121722] hover:bg-slate-800 border-slate-800 text-slate-300 hover:text-white'
                  }`}
                >
                  <Info className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>Info</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {displayInfo.isTv && (
                activeTvSectionGate === 'duck_radar' ? (
                  <button
                    type="button"
                    onClick={() => closeTvSectionGate(true)}
                    className="px-3 py-1.5 rounded-lg bg-[#121722] hover:bg-slate-800 border border-amber-400/60 text-xs font-semibold text-amber-300 transition-colors whitespace-nowrap shrink-0"
                  >
                    Zurück
                  </button>
                ) : (
                  <span className="px-2.5 py-1 rounded-lg bg-[#121722] border border-amber-400/45 text-xs font-medium text-amber-300 whitespace-nowrap shrink-0">
                    OK: Öffnen · ↓ Weiter
                  </span>
                )
              )}
              <div className="hidden sm:flex items-center gap-1 bg-[#121722] border border-slate-800 rounded-lg p-1">
                {radarCardTabs.map((tab) => (
                  <button
                    key={tab.idx}
                    type="button"
                    onClick={() => scrollDuckRadarToCard(tab.idx)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap tabular-nums ${
                      duckRadarIndex === tab.idx
                        ? 'bg-amber-400 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {tab.idx + 1}. {tab.label} ({tab.count})
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => scrollDuckRadarToCard((duckRadarIndex + 2) % 3)}
                  aria-label="Vorherige Enten-Radar-Karte"
                  className="w-8 h-8 rounded-lg bg-[#121722] hover:bg-slate-800 border border-slate-800 text-slate-200 flex items-center justify-center transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollDuckRadarToCard((duckRadarIndex + 1) % 3)}
                  aria-label="Nächste Enten-Radar-Karte"
                  className="w-8 h-8 rounded-lg bg-[#121722] hover:bg-slate-800 border border-slate-800 text-slate-200 flex items-center justify-center transition-colors"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {showRadarScopeInfo && (
            <div
              id="duck-radar-info-panel"
              className="p-3 rounded-xl bg-[#0B0E14] border border-slate-800/80 flex flex-wrap items-center gap-2"
            >
              <span className="px-2.5 py-1 rounded-md bg-[#121722] border border-slate-800 text-[11px] text-slate-300">
                1. Neue Serien:{' '}
                <strong className="text-amber-300 font-medium">{newSeriesDisplayLabel}</strong>
              </span>
              <span className="px-2.5 py-1 rounded-md bg-[#121722] border border-slate-800 text-[11px] text-slate-300">
                2. Neue Staffeln:{' '}
                <strong className="text-amber-300 font-medium">{newSeasonsDisplayLabel}</strong>
              </span>
              <span className="px-2.5 py-1 rounded-md bg-[#121722] border border-slate-800 text-[11px] text-slate-300">
                3. Neue Folgen:{' '}
                <strong className="text-amber-300 font-medium">{newEpisodesDisplayLabel}</strong>
              </span>
              <span className="px-2.5 py-1 rounded-md bg-[#121722] border border-slate-800 text-[11px] text-slate-300">
                Filmstarts: <strong className="text-amber-300 font-medium">{filmNotifLabel}</strong>
              </span>
            </div>
          )}
        </div>

        {/* Horizontaler Slider mit den drei Enten-Radar-Karten */}
        <div
          ref={duckRadarTrackRef}
          onScroll={(e) => {
            const container = e.currentTarget;
            if (duckRadarScrollRafRef.current !== null) return;
            duckRadarScrollRafRef.current = window.requestAnimationFrame(() => {
              duckRadarScrollRafRef.current = null;
              if (!container.isConnected) return;
              const children = container.children;
              if (children.length === 0) return;
              let closestIdx = 0;
              let bestDist = Number.POSITIVE_INFINITY;
              const targetOffset = container.offsetLeft + container.scrollLeft;
              for (let idx = 0; idx < children.length; idx++) {
                const child = children[idx] as HTMLElement;
                const dist = Math.abs(child.offsetLeft - targetOffset);
                if (dist < bestDist) {
                  bestDist = dist;
                  closestIdx = idx;
                }
              }
              if (duckRadarIndexRef.current !== closestIdx) {
                setDuckRadarIndex(closestIdx);
              }
            });
          }}
          className="flex gap-4 overflow-x-auto pb-2 snap-x snap-mandatory scroll-smooth"
        >
          {/* Karte 1: Serienstarts aus dem Serienkalender */}
          <article className="w-[88%] sm:w-[70%] lg:w-[46%] xl:w-[38%] shrink-0 snap-start rounded-xl bg-[#121722] border border-slate-800/90 p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-amber-400/15 border border-amber-400/35 text-amber-400 flex items-center justify-center shrink-0">
                    <Tv className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-amber-400">1 · Serienkalender</p>
                    <h3 className="font-display text-sm sm:text-base font-bold text-white truncate">
                      Serienstarts
                    </h3>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-md bg-[#0B0E14] border border-slate-800 font-mono text-[11px] text-amber-300 tabular-nums shrink-0">
                  {duckRadarSeriesStarts.length}
                </span>
              </div>

              {duckRadarSeriesStarts.length === 0 ? (
                <p className="text-xs text-slate-400 py-4">
                  {calendarDisplaySettings.newSeries === 'favorites' ||
                  calendarDisplaySettings.newSeasons === 'favorites'
                    ? 'Aktuell keine favorisierten Serien-Neustarts oder Staffelstarts im Serienkalender.'
                    : 'Aktuell keine Serien-Neustarts oder Staffelstarts im Serienkalender eingetragen.'}
                </p>
              ) : (
                <div className="space-y-2">
                  {duckRadarSeriesStarts.slice(0, 3).map((rel) => {
                    const matchedNasItem = rel.nasMatch.nasMediaId
                      ? items.find((it) => it.id === rel.nasMatch.nasMediaId)
                      : undefined;
                    return (
                      <div
                        key={`dr-start-${rel.id}`}
                        className="p-2.5 rounded-lg bg-[#0B0E14] border border-slate-800/80 hover:border-amber-400/50 transition-colors flex items-center gap-3"
                      >
                        <img
                          src={rel.coverUrl || MISSING_MEDIA_COVER_URL}
                          alt={rel.seriesTitle}
                          referrerPolicy="no-referrer"
                          loading="eager"
                          decoding="async"
                          onLoad={handleRetainedCoverLoad}
                          onError={(e) => {
                            if (e.currentTarget.dataset.coverFallbackApplied !== '1') {
                              e.currentTarget.dataset.coverFallbackApplied = '1';
                              e.currentTarget.src = MISSING_MEDIA_COVER_URL;
                            }
                          }}
                          className="w-9 h-12 rounded object-cover shrink-0 border border-slate-800"
                        />
                        <button
                          type="button"
                          onClick={onOpenCalendar}
                          className="min-w-0 flex-1 text-left"
                        >
                          <p className="text-xs font-semibold text-white truncate">
                            {rel.seriesTitle}
                          </p>
                          <p className="text-[11px] text-amber-300 truncate tabular-nums">
                            Start S{String(rel.seasonNumber).padStart(2, '0')}E
                            {String(rel.episodeNumber).padStart(2, '0')} · {rel.releaseDate}
                          </p>
                          <p className="text-[11px] text-slate-400 truncate">
                            {rel.provider}
                            {rel.nasMatch.availableOnNas ? ' · Auf NAS' : ''}
                          </p>
                        </button>
                        {matchedNasItem && (
                          <button
                            type="button"
                            onClick={() => onPlayItem(matchedNasItem)}
                            title={`${rel.seriesTitle} im Enten Player starten`}
                            aria-label={`${rel.seriesTitle} abspielen`}
                            className="w-8 h-8 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 flex items-center justify-center shrink-0 transition-colors"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onOpenCalendar}
              className="w-full py-2 px-3 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-amber-300 flex items-center justify-center gap-1.5 transition-colors"
            >
              <CalendarDays className="w-3.5 h-3.5" />
              <span>Alle Serienstarts im Serienkalender</span>
            </button>
          </article>

          {/* Karte 2: Neue Folgen aus dem Serienkalender */}
          <article className="w-[88%] sm:w-[70%] lg:w-[46%] xl:w-[38%] shrink-0 snap-start rounded-xl bg-[#121722] border border-slate-800/90 p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-amber-400/15 border border-amber-400/35 text-amber-400 flex items-center justify-center shrink-0">
                    <Bell className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-amber-400">2 · Serienkalender</p>
                    <h3 className="font-display text-sm sm:text-base font-bold text-white truncate">
                      Neue Folgen
                    </h3>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-md bg-[#0B0E14] border border-slate-800 font-mono text-[11px] text-amber-300 tabular-nums shrink-0">
                  {duckRadarNewEpisodes.length}
                </span>
              </div>

              {duckRadarNewEpisodes.length === 0 ? (
                <p className="text-xs text-slate-400 py-4">
                  {calendarDisplaySettings.newEpisodes === 'favorites'
                    ? 'Aktuell keine neuen Folgen deiner favorisierten Serien verfügbar.'
                    : 'Aktuell keine neuen Folgen im Serienkalender verfügbar.'}
                </p>
              ) : (
                <div className="space-y-2">
                  {duckRadarNewEpisodes.slice(0, 3).map((rel) => {
                    const matchedNasItem = rel.nasMatch.nasMediaId
                      ? items.find((it) => it.id === rel.nasMatch.nasMediaId)
                      : undefined;
                    return (
                      <div
                        key={`dr-ep-${rel.id}`}
                        className="p-2.5 rounded-lg bg-[#0B0E14] border border-slate-800/80 hover:border-amber-400/50 transition-colors flex items-center gap-3"
                      >
                        <img
                          src={rel.coverUrl || MISSING_MEDIA_COVER_URL}
                          alt={rel.seriesTitle}
                          referrerPolicy="no-referrer"
                          loading="eager"
                          decoding="async"
                          onLoad={handleRetainedCoverLoad}
                          onError={(e) => {
                            if (e.currentTarget.dataset.coverFallbackApplied !== '1') {
                              e.currentTarget.dataset.coverFallbackApplied = '1';
                              e.currentTarget.src = MISSING_MEDIA_COVER_URL;
                            }
                          }}
                          className="w-9 h-12 rounded object-cover shrink-0 border border-slate-800"
                        />
                        <button
                          type="button"
                          onClick={onOpenCalendar}
                          className="min-w-0 flex-1 text-left"
                        >
                          <p className="text-xs font-semibold text-white truncate">
                            {rel.seriesTitle}
                          </p>
                          <p className="text-[11px] text-amber-300 truncate tabular-nums">
                            S{String(rel.seasonNumber).padStart(2, '0')}E
                            {String(rel.episodeNumber).padStart(2, '0')} — {rel.episodeTitle}
                          </p>
                          <p className="text-[11px] text-slate-400 truncate">
                            {rel.provider} · {rel.releaseDate}
                            {rel.nasMatch.availableOnNas ? ' · Auf NAS' : ''}
                          </p>
                        </button>
                        {matchedNasItem && (
                          <button
                            type="button"
                            onClick={() => onPlayItem(matchedNasItem)}
                            title={`${rel.seriesTitle} im Enten Player starten`}
                            aria-label={`${rel.seriesTitle} abspielen`}
                            className="w-8 h-8 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 flex items-center justify-center shrink-0 transition-colors"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onOpenCalendar}
              className="w-full py-2 px-3 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-amber-300 flex items-center justify-center gap-1.5 transition-colors"
            >
              <CalendarDays className="w-3.5 h-3.5" />
              <span>Alle neuen Folgen im Serienkalender</span>
            </button>
          </article>

          {/* Karte 3: Filmstarts aus Filmstarts */}
          <article className="w-[88%] sm:w-[70%] lg:w-[46%] xl:w-[38%] shrink-0 snap-start rounded-xl bg-[#121722] border border-slate-800/90 p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-amber-400/15 border border-amber-400/35 text-amber-400 flex items-center justify-center shrink-0">
                    <Clapperboard className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-amber-400">3 · Filmstarts</p>
                    <h3 className="font-display text-sm sm:text-base font-bold text-white truncate">
                      Filmstarts
                    </h3>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-md bg-[#0B0E14] border border-slate-800 font-mono text-[11px] text-amber-300 tabular-nums shrink-0">
                  {duckRadarFilmStarts.length}
                </span>
              </div>

              {duckRadarFilmStarts.length === 0 ? (
                <p className="text-xs text-slate-400 py-4">
                  {filmFavoritesOnly && filmStarts.length > 0
                    ? 'Aktuell keine favorisierten Filmstarts markiert. Markiere Titel unter Filmstarts als Favorit.'
                    : 'Aktuell noch keine Filmstarts geladen. Öffne Filmstarts, um aktuelle Kinostarts & Streaming-Filme abzurufen.'}
                </p>
              ) : (
                <div className="space-y-2">
                  {duckRadarFilmStarts.slice(0, 3).map((film) => {
                    const matchedNasItem = film.nasMatch.nasMediaId
                      ? items.find((it) => it.id === film.nasMatch.nasMediaId)
                      : undefined;
                    const thumbUrl = film.coverUrl || film.posterUrl;
                    return (
                      <div
                        key={`dr-film-${film.id}`}
                        className="p-2.5 rounded-lg bg-[#0B0E14] border border-slate-800/80 hover:border-amber-400/50 transition-colors flex items-center gap-3"
                      >
                        <img
                          src={thumbUrl || MISSING_MEDIA_COVER_URL}
                          alt={film.title}
                          referrerPolicy="no-referrer"
                          loading="eager"
                          decoding="async"
                          onLoad={handleRetainedCoverLoad}
                          onError={(e) => {
                            if (e.currentTarget.dataset.coverFallbackApplied !== '1') {
                              e.currentTarget.dataset.coverFallbackApplied = '1';
                              e.currentTarget.src = MISSING_MEDIA_COVER_URL;
                            }
                          }}
                          className="w-9 h-12 rounded object-cover shrink-0 border border-slate-800"
                        />
                        <button
                          type="button"
                          onClick={() => onOpenFilmStarts?.()}
                          className="min-w-0 flex-1 text-left"
                        >
                          <p className="text-xs font-semibold text-white truncate">{film.title}</p>
                          <p className="text-[11px] text-amber-300 truncate tabular-nums">
                            {film.releaseDate} · {film.channel}
                          </p>
                          <p className="text-[11px] text-slate-400 truncate">
                            {film.providerOrDistributor}
                            {film.nasMatch.availableOnNas ? ' · Auf NAS' : ''}
                          </p>
                          {!isGenericFilmStartSynopsis(film.synopsis) && (
                            <p
                              className="text-[11px] text-slate-300 line-clamp-1 mt-0.5"
                              title={film.synopsis}
                            >
                              {film.synopsis}
                            </p>
                          )}
                        </button>
                        {matchedNasItem && (
                          <button
                            type="button"
                            onClick={() => onPlayItem(matchedNasItem)}
                            title={`${film.title} im Enten Player starten`}
                            aria-label={`${film.title} abspielen`}
                            className="w-8 h-8 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 flex items-center justify-center shrink-0 transition-colors"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => onOpenFilmStarts?.()}
              className="w-full py-2 px-3 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-amber-300 flex items-center justify-center gap-1.5 transition-colors"
            >
              <Clapperboard className="w-3.5 h-3.5" />
              <span>Alle Filmstarts öffnen</span>
            </button>
          </article>
        </div>

        {/* Mobile / Touch Slide-Indikator */}
        <div className="flex items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-1.5">
            {radarCardTabs.map((tab) => (
              <button
                key={`dot-${tab.idx}`}
                type="button"
                onClick={() => scrollDuckRadarToCard(tab.idx)}
                aria-label={`${tab.label} anzeigen`}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  duckRadarIndex === tab.idx
                    ? 'w-8 bg-amber-400'
                    : 'w-4 bg-slate-700 hover:bg-slate-500'
                }`}
              />
            ))}
          </div>
          <span className="text-[11px] font-mono text-slate-400 tabular-nums">
            {duckRadarIndex + 1} / 3 · {radarCardTabs[duckRadarIndex]?.label}
          </span>
        </div>
      </section>
    );
  };

  const renderDesign3CategoryQuickTiles = () => {
    const preferredOrder: MediaRowKey[] = [
      'movie',
      'series',
      'continue',
      'watchlist',
      'music',
      'image',
      'video',
      'recently_added',
      'recent',
      'other',
    ];
    const rowByKey = new Map(categoryRows.map((r) => [r.key, r]));
    const orderedTiles = preferredOrder
      .map((k) => rowByKey.get(k))
      .filter((r): r is NonNullable<typeof r> => Boolean(r))
      .filter((r) => r.rowItems.length > 0 || r.key === 'movie' || r.key === 'series' || r.key === 'watchlist')
      .slice(0, 6);

    if (orderedTiles.length === 0) return null;

    const isD3TvTiles = displayInfo.isTv;
    const isTilesFirst = firstVisibleHomeSectionKey === 'quick_tiles';
    const tilesStageMinH = isTilesFirst
      ? hasTopHomeControls
        ? 'min-h-[calc(var(--app-tv-first-controls-section-h,460px)-0.5rem)]'
        : 'min-h-[calc(var(--app-tv-first-section-h,540px)-0.5rem)]'
      : 'min-h-[calc(var(--app-tv-section-h,600px)-0.5rem)]';
    return (
      <section
        key="quick_tiles"
        aria-label="Rubriken Schnellzugriff"
        data-dp-home-section="true"
        className={
          isD3TvTiles
            ? `${tilesStageMinH} flex flex-col justify-between ${
                isCompactTv ? 'py-1 space-y-3' : 'py-2 space-y-4'
              }`
            : 'space-y-3'
        }
      >
        {isD3TvTiles && (
          <div className="flex items-center justify-between gap-3">
            <h2
              className={`font-display ${
                isCompactTv ? 'text-xl lg:text-2xl' : 'text-2xl lg:text-3xl'
              } font-bold text-white tracking-tight`}
            >
              Rubriken Schnellzugriff
            </h2>
          </div>
        )}

        <div
          data-dp-structural-grid="true"
          className={
            isD3TvTiles
              ? `relative grid grid-cols-2 md:grid-cols-3 ${
                  isCompactTv ? 'gap-3' : 'gap-4 lg:gap-5'
                } flex-1 items-stretch`
              : 'relative grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3'
          }
        >
          {orderedTiles.map((row) => {
            const Icon = row.icon;
            const tileHex = resolvedDesign3CategoryColors[row.key] ?? '#818CF8';
            return (
              <button
                key={`d3-tile-${row.key}`}
                type="button"
                onClick={() => openCategory(row.key)}
                style={
                  isD3TvTiles
                    ? {
                        backgroundColor: '#121622',
                        borderColor: hexToRgba(tileHex, 0.55),
                      }
                    : {
                        backgroundImage: `linear-gradient(135deg, ${hexToRgba(tileHex, 0.26)} 0%, ${hexToRgba(tileHex, 0.08)} 48%, #121622 100%)`,
                        borderColor: hexToRgba(tileHex, 0.45),
                      }
                }
                className={`min-w-0 rounded-2xl border ${
                  isD3TvTiles
                    ? isCompactTv
                      ? 'p-4 min-h-[120px] gap-2.5'
                      : 'p-5 lg:p-6 min-h-[155px] lg:min-h-[205px] gap-4'
                    : 'p-3.5 gap-3 transition-colors hover:brightness-110'
                } text-left flex flex-col justify-between group`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`${
                      isD3TvTiles
                        ? isCompactTv
                          ? 'w-10 h-10'
                          : 'w-12 h-12 lg:w-14 lg:h-14'
                        : 'w-10 h-10 shadow-sm'
                    } rounded-xl flex items-center justify-center shrink-0`}
                    style={{
                      backgroundColor: tileHex,
                      color: getContrastingIconColor(tileHex),
                    }}
                  >
                    <Icon className={isD3TvTiles && !isCompactTv ? 'w-6 h-6 lg:w-7 lg:h-7' : 'w-5 h-5'} />
                  </span>
                  <span
                    className={`${
                      isD3TvTiles
                        ? `${isCompactTv ? 'w-8 h-8' : 'w-10 h-10'} bg-[#0B0E14]`
                        : 'w-7 h-7 bg-black/40 group-hover:scale-105 transition-transform'
                    } rounded-full border border-white/15 flex items-center justify-center`}
                    style={{ color: tileHex }}
                  >
                    <Play className={`${isD3TvTiles && !isCompactTv ? 'w-4 h-4' : 'w-3.5 h-3.5'} fill-current ml-0.5`} />
                  </span>
                </div>
                <div className="min-w-0">
                  <p
                    className={`font-display ${
                      isD3TvTiles
                        ? isCompactTv
                          ? 'text-base lg:text-xl'
                          : 'text-lg lg:text-2xl'
                        : 'text-sm'
                    } font-bold text-white truncate`}
                  >
                    {row.shortLabel}
                  </p>
                  <p
                    className={`${
                      isD3TvTiles
                        ? isCompactTv
                          ? 'text-xs mt-0.5'
                          : 'text-sm lg:text-base mt-1'
                        : 'text-[11px]'
                    } text-slate-300 truncate tabular-nums`}
                  >
                    {row.rowItems.length}{' '}
                    {row.key === 'image' || row.key === 'other' ? 'Dateien' : 'Titel'}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    );
  };

  const renderDesign3BottomQuickActions = () => {
    const isD3TvBottom = displayInfo.isTv;
    const tvActionCardSpacing = isCompactTv
      ? 'p-4 min-h-[126px]'
      : 'p-5 lg:p-7 min-h-[155px] lg:min-h-[215px]';
    const tvActionIconWrap = isCompactTv ? 'w-11 h-11 rounded-xl' : 'w-13 h-13 lg:w-14 lg:h-14 rounded-xl';
    const tvActionTitleSize = isCompactTv ? 'text-base lg:text-xl' : 'text-lg lg:text-2xl';
    const tvActionSubSize = isCompactTv ? 'text-xs mt-0.5' : 'text-sm lg:text-base mt-1';
    return (
      <section
        aria-label="Schnellaktionen"
        data-dp-home-section="true"
        className={
          isD3TvBottom
            ? `min-h-[calc(var(--app-tv-section-h,600px)-0.5rem)] flex flex-col justify-between ${
                isCompactTv ? 'py-1 space-y-3' : 'py-2 space-y-4'
              }`
            : 'pt-2 space-y-3'
        }
      >
        {isD3TvBottom && (
          <h2
            className={`font-display ${
              isCompactTv ? 'text-xl lg:text-2xl' : 'text-2xl lg:text-3xl'
            } font-bold text-white tracking-tight`}
          >
            Schnellaktionen &amp; Werkzeuge
          </h2>
        )}
        <div
          data-dp-structural-grid="true"
          className={
            isD3TvBottom
              ? `relative grid grid-cols-2 ${
                  isCompactTv ? 'gap-3' : 'gap-4 lg:gap-5'
                } flex-1 items-stretch`
              : 'relative grid grid-cols-2 lg:grid-cols-4 gap-3.5'
          }
        >
          <button
            type="button"
            onClick={() => openCategory('watchlist')}
            className={`rounded-2xl border border-amber-400/40 hover:border-amber-300/75 ${
              isD3TvBottom
                ? `bg-[#181510] ${tvActionCardSpacing}`
                : 'bg-gradient-to-r from-amber-500/20 via-amber-900/20 to-[#121622] px-4 py-3.5 transition-colors'
            } flex items-center justify-between gap-3 text-left group`}
          >
            <div className={`flex items-center ${isD3TvBottom ? (isCompactTv ? 'gap-3.5' : 'gap-4') : 'gap-3'} min-w-0`}>
              <span
                className={`${
                  isD3TvBottom ? tvActionIconWrap : 'w-9 h-9 rounded-lg'
                } bg-amber-400/20 border border-amber-400/40 text-amber-300 flex items-center justify-center shrink-0`}
              >
                <Star className={`${isD3TvBottom && !isCompactTv ? 'w-6 h-6' : 'w-5 h-5'} fill-current`} />
              </span>
              <div className="min-w-0">
                <p
                  className={`font-display ${
                    isD3TvBottom ? tvActionTitleSize : 'text-sm'
                  } font-bold text-white truncate`}
                >
                  Meine Favoriten
                </p>
                <p
                  className={`${
                    isD3TvBottom ? tvActionSubSize : 'text-[11px]'
                  } text-slate-300 truncate tabular-nums`}
                >
                  {watchlistItems.length} Titel auf Watchlist
                </p>
              </div>
            </div>
            <ChevronRight
              className={`${
                isD3TvBottom && !isCompactTv ? 'w-6 h-6' : 'w-4 h-4'
              } text-amber-300 shrink-0 group-hover:translate-x-0.5 transition-transform`}
            />
          </button>

          <button
            type="button"
            onClick={onOpenCalendar}
            className={`rounded-2xl border border-sky-400/35 hover:border-sky-300/75 ${
              isD3TvBottom
                ? `bg-[#101824] ${tvActionCardSpacing}`
                : 'bg-gradient-to-r from-sky-500/20 via-indigo-950/25 to-[#121622] px-4 py-3.5 transition-colors'
            } flex items-center justify-between gap-3 text-left group`}
          >
            <div className={`flex items-center ${isD3TvBottom ? (isCompactTv ? 'gap-3.5' : 'gap-4') : 'gap-3'} min-w-0`}>
              <span
                className={`${
                  isD3TvBottom ? tvActionIconWrap : 'w-9 h-9 rounded-lg'
                } bg-sky-400/20 border border-sky-400/40 text-sky-300 flex items-center justify-center shrink-0`}
              >
                <CalendarDays className={isD3TvBottom && !isCompactTv ? 'w-6 h-6' : 'w-5 h-5'} />
              </span>
              <div className="min-w-0">
                <p
                  className={`font-display ${
                    isD3TvBottom ? tvActionTitleSize : 'text-sm'
                  } font-bold text-white truncate`}
                >
                  Serienkalender
                </p>
                <p
                  className={`${
                    isD3TvBottom ? tvActionSubSize : 'text-[11px]'
                  } text-slate-300 truncate tabular-nums`}
                >
                  {calendarReleases.length} Termine im Überblick
                </p>
              </div>
            </div>
            <ChevronRight
              className={`${
                isD3TvBottom && !isCompactTv ? 'w-6 h-6' : 'w-4 h-4'
              } text-sky-300 shrink-0 group-hover:translate-x-0.5 transition-transform`}
            />
          </button>

          <button
            type="button"
            onClick={() => onOpenDownloads?.()}
            disabled={!onOpenDownloads}
            className={`rounded-2xl border border-emerald-400/35 hover:border-emerald-300/75 ${
              isD3TvBottom
                ? `bg-[#0F1B17] ${tvActionCardSpacing}`
                : 'bg-gradient-to-r from-emerald-500/20 via-emerald-950/25 to-[#121622] px-4 py-3.5 transition-colors'
            } flex items-center justify-between gap-3 text-left group disabled:opacity-60`}
          >
            <div className={`flex items-center ${isD3TvBottom ? (isCompactTv ? 'gap-3.5' : 'gap-4') : 'gap-3'} min-w-0`}>
              <span
                className={`${
                  isD3TvBottom ? tvActionIconWrap : 'w-9 h-9 rounded-lg'
                } bg-emerald-400/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center shrink-0`}
              >
                <Download className={isD3TvBottom && !isCompactTv ? 'w-6 h-6' : 'w-5 h-5'} />
              </span>
              <div className="min-w-0">
                <p
                  className={`font-display ${
                    isD3TvBottom ? tvActionTitleSize : 'text-sm'
                  } font-bold text-white truncate`}
                >
                  Downloads
                </p>
                <p
                  className={`${
                    isD3TvBottom ? tvActionSubSize : 'text-[11px]'
                  } text-slate-300 truncate tabular-nums`}
                >
                  {offlineDownloadsCount} Offline-Inhalte
                </p>
              </div>
            </div>
            <ChevronRight
              className={`${
                isD3TvBottom && !isCompactTv ? 'w-6 h-6' : 'w-4 h-4'
              } text-emerald-300 shrink-0 group-hover:translate-x-0.5 transition-transform`}
            />
          </button>

          <button
            type="button"
            onClick={() => onOpenStatistics?.()}
            disabled={!onOpenStatistics}
            className={`rounded-2xl border border-violet-400/35 hover:border-violet-300/75 ${
              isD3TvBottom
                ? `bg-[#171324] ${tvActionCardSpacing}`
                : 'bg-gradient-to-r from-violet-500/20 via-purple-950/25 to-[#121622] px-4 py-3.5 transition-colors'
            } flex items-center justify-between gap-3 text-left group disabled:opacity-60`}
          >
            <div className={`flex items-center ${isD3TvBottom ? (isCompactTv ? 'gap-3.5' : 'gap-4') : 'gap-3'} min-w-0`}>
              <span
                className={`${
                  isD3TvBottom ? tvActionIconWrap : 'w-9 h-9 rounded-lg'
                } bg-violet-400/20 border border-violet-400/40 text-violet-300 flex items-center justify-center shrink-0`}
              >
                <BarChart3 className={isD3TvBottom && !isCompactTv ? 'w-6 h-6' : 'w-5 h-5'} />
              </span>
              <div className="min-w-0">
                <p
                  className={`font-display ${
                    isD3TvBottom ? tvActionTitleSize : 'text-sm'
                  } font-bold text-white truncate`}
                >
                  Statistiken
                </p>
                <p
                  className={`${
                    isD3TvBottom ? tvActionSubSize : 'text-[11px]'
                  } text-slate-300 truncate`}
                >
                  Sehverlauf &amp; Auswertung
                </p>
              </div>
            </div>
            <ChevronRight
              className={`${
                isD3TvBottom && !isCompactTv ? 'w-6 h-6' : 'w-4 h-4'
              } text-violet-300 shrink-0 group-hover:translate-x-0.5 transition-transform`}
            />
          </button>
        </div>
      </section>
    );
  };

  const hasTopHomeControls = Boolean(
    showHomeCategoryTabs ||
      showHomeFilterSearch ||
      (isAdmin &&
        (Boolean(onRunNasScan) ||
          (onEnrichMetadata && items.length > 0) ||
          (onBatchEnrichSelectedMetadata && items.length > 0)))
  );
  const firstVisibleHomeSectionKey = visibleHomeSections[0] ?? null;
  const wrapTvSectionStage = (
    node: React.ReactNode,
    stageKey: string,
    isFirst = false
  ): React.ReactNode => {
    if (!node || !displayInfo.isTv || isDesign4) return node;
    const minHeightClass = isFirst
      ? hasTopHomeControls
        ? 'min-h-[var(--app-tv-first-controls-section-h)]'
        : 'min-h-[var(--app-tv-first-section-h)]'
      : 'min-h-[var(--app-tv-section-h)]';
    return (
      <div
        key={stageKey}
        data-dp-tv-stage="true"
        className={`${minHeightClass} flex flex-col justify-center`}
      >
        {node}
      </div>
    );
  };

  return (
    <div
      ref={libraryRootRef}
      data-ententheke-root="true"
      className={isCompactTv ? 'space-y-4' : displayInfo.isTv ? 'space-y-5' : 'space-y-8'}
    >
      {Boolean(loadError) && items.length > 0 && (
        <AppErrorBanner
          compact
          error={loadError}
          contextLabel="EntenTheke"
          onRetry={onRetryLoad}
          retrying={retryingLoad}
          autoRetryStatus={autoRetryStatus}
          onReauth={onReauth}
        />
      )}

      {userFskLimit < 18 && !(isDesign5 && selectedCategory === 'all' && !entityFilter) && (
        <div
          role="status"
          className="px-4 py-3 rounded-xl bg-sky-950/35 border border-sky-500/40 text-xs text-sky-100 flex items-center gap-2.5"
        >
          <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0" />
          <span className="tabular-nums">
            <strong className="font-semibold text-sky-300">
              Altersfreigabe aktiv (Bis FSK {userFskLimit}):
            </strong>{' '}
            Dieses Profil zeigt ausschließlich Inhalte von FSK 0 bis FSK {userFskLimit} an.
          </span>
        </div>
      )}

      {/* Steuerleiste: Rubrikenauswahl sowie Suche, Genre-Filter & Sortierung + Cover/Info-Abruf & NAS-Scan */}
      {hasTopHomeControls && !(isDesign5 && !entityFilter) && (
        <div
          data-dp-home-controls="true"
          className={`flex flex-col md:flex-row md:items-center ${
            isCompactTv ? 'gap-2.5 pb-1.5' : 'gap-4 pb-2'
          } border-b border-slate-800/80 ${
            showHomeCategoryTabs ? 'justify-between' : 'md:justify-end'
          }`}
        >
          {showHomeCategoryTabs && (
            <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-[#121722] border border-slate-800/80 rounded-xl w-fit">
              {[
                { id: 'all' as const, label: displayInfo.isTv ? 'Startseite' : 'Startseite (Alle Reihen)', icon: LayoutGrid },
                ...categoryRows.map((row) => ({
                  id: row.key,
                  label: `${row.label} (${row.rowItems.length})`,
                  icon: row.icon,
                })),
              ].map((tab) => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => openCategory(tab.id)}
                    className={`${
                      displayInfo.isTv
                        ? 'min-h-[44px] px-4 py-2 text-sm gap-2 rounded-lg'
                        : 'px-3 py-1.5 text-xs gap-1.5 rounded-md'
                    } font-medium transition-colors flex items-center whitespace-nowrap shrink-0 ${
                      selectedCategory === tab.id
                        ? 'bg-amber-400 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
                    }`}
                  >
                    <span
                      className="inline-flex shrink-0"
                      style={
                        isDesign3 && selectedCategory !== tab.id && tab.id !== 'all'
                          ? { color: resolvedDesign3CategoryColors[tab.id] }
                          : undefined
                      }
                    >
                      <Icon className={displayInfo.isTv ? 'w-4 h-4' : 'w-3.5 h-3.5'} />
                    </span>
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            {showHomeFilterSearch && (
              <>
                <label className={`flex items-center gap-2 ${displayInfo.isTv ? 'text-sm' : 'text-xs'} text-slate-400`}>
                  <Filter className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Genre:</span>
                  <select
                    aria-label="Nach Genre filtern"
                    value={selectedGenre}
                    onChange={(e) => setSelectedGenre(e.target.value)}
                    className={`bg-[#121722] border border-slate-800/80 rounded-xl ${
                      displayInfo.isTv ? 'min-h-[44px] px-3.5 py-2 text-sm' : 'px-3 py-2 text-xs'
                    } text-white focus:outline-none focus:border-amber-400`}
                  >
                    <option value="all">Alle Genres</option>
                    {availableGenres.map((genre) => (
                      <option key={genre} value={genre}>
                        {genre}
                      </option>
                    ))}
                  </select>
                </label>

                <label className={`flex items-center gap-2 ${displayInfo.isTv ? 'text-sm' : 'text-xs'} text-slate-400`}>
                  <ArrowUpDown className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Sortierung:</span>
                  <select
                    value={sortOption}
                    onChange={(e) => setSortOption(e.target.value as SortOption)}
                    className={`bg-[#121722] border border-slate-800/80 rounded-xl ${
                      displayInfo.isTv ? 'min-h-[44px] px-3.5 py-2 text-sm' : 'px-3 py-2 text-xs'
                    } text-white focus:outline-none focus:border-amber-400`}
                  >
                    {(Object.keys(SORT_LABELS) as SortOption[]).map((key) => (
                      <option key={key} value={key}>
                        {SORT_LABELS[key]}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="flex items-center gap-1.5 w-full sm:w-auto">
                  <div className={`relative ${displayInfo.isTv ? 'flex-1 sm:w-64' : 'flex-1 sm:w-60'}`}>
                    <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Titel oder Genre suchen..."
                      className={`w-full pl-9 pr-4 bg-[#121722] border border-slate-800/80 rounded-xl ${
                        displayInfo.isTv ? 'min-h-[44px] py-2 text-sm' : 'py-2 text-xs'
                      } text-white placeholder-slate-500 focus:outline-none focus:border-amber-400 transition-colors`}
                    />
                  </div>
                  {onOpenTvQrInput && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenTvQrInput({
                          fieldLabel: 'Suche in der EntenTheke',
                          initialText: searchQuery,
                          onText: (txt) => setSearchQuery(txt),
                        })
                      }
                      title="Handy-Tastatur per QR-Code für Suche öffnen"
                      aria-label="Handy-Tastatur per QR-Code öffnen"
                      className={`${
                        displayInfo.isTv ? 'min-h-[44px] px-3 py-2 text-sm' : 'px-2.5 py-2 text-xs'
                      } rounded-xl bg-[#121722] hover:bg-slate-800 border border-slate-700 text-amber-300 font-medium flex items-center gap-1.5 shrink-0`}
                    >
                      <QrCode className="w-4 h-4 shrink-0" />
                      <span className="hidden sm:inline">QR</span>
                    </button>
                  )}
                </div>
              </>
            )}

            {isAdmin && onBatchEnrichSelectedMetadata && items.length > 0 && (
              <button
                type="button"
                onClick={handleToggleSelectionMode}
                disabled={batchEnrichingMetadata}
                aria-pressed={selectionMode}
                className={`${
                  displayInfo.isTv ? 'min-h-[44px] px-3.5 py-2 text-sm' : 'px-3 py-2 text-xs'
                } rounded-xl border font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 ${
                  selectionMode
                    ? 'bg-amber-400/15 border-amber-400/70 text-amber-300 hover:bg-amber-400/25'
                    : 'bg-[#121722] hover:bg-slate-800 border-slate-800/80 text-slate-200'
                }`}
              >
                <CheckSquare className="w-4 h-4 text-amber-400 shrink-0" />
                <span>{selectionMode ? 'Auswahl beenden' : 'Mehrfachauswahl'}</span>
              </button>
            )}

            {isAdmin && onEnrichMetadata && items.length > 0 && (
              <button
                type="button"
                onClick={onEnrichMetadata}
                disabled={enrichingMetadata || batchEnrichingMetadata || scanningNas}
                className={`${
                  displayInfo.isTv ? 'min-h-[44px] px-3.5 py-2 text-sm' : 'px-3 py-2 text-xs'
                } rounded-xl bg-[#121722] hover:bg-slate-800 border border-slate-800/80 font-medium text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60`}
              >
                <RefreshCw
                  className={`w-4 h-4 text-amber-400 ${enrichingMetadata ? 'animate-spin' : ''}`}
                />
                <span>{enrichingMetadata ? 'Lade Infos & Cover…' : 'Infos & Cover laden'}</span>
              </button>
            )}

            {isAdmin && onRunNasScan && (
              <button
                type="button"
                onClick={onRunNasScan}
                disabled={scanningNas || enrichingMetadata || batchEnrichingMetadata}
                className={`${
                  displayInfo.isTv ? 'min-h-[44px] px-4 py-2 text-sm' : 'px-3.5 py-2 text-xs'
                } rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60`}
              >
                {scanningNas ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <HardDrive className="w-4 h-4 shrink-0" />
                )}
                <span>{scanningNas ? 'Scanne NAS…' : 'NAS jetzt scannen'}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {((isAdmin && selectionMode) || batchRefreshFeedback) && (
        <div className="space-y-3">
          {isAdmin && selectionMode && (
            <div className="p-3.5 sm:px-4 rounded-xl bg-[#121722] border border-amber-400/40 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 shadow-lg">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-400/15 border border-amber-400/40 text-xs font-semibold text-amber-300 tabular-nums">
                  <CheckSquare className="w-3.5 h-3.5" />
                  <span>{selectedBatchIds.size} ausgewählt</span>
                </span>
                <span className="text-xs text-slate-400">
                  Klicke auf Medien-Cover, um sie für den TMDB-Metadaten-Abgleich auszuwählen.
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {visibleSelectableIds.length > 0 && (
                  <button
                    type="button"
                    onClick={handleSelectAllVisible}
                    disabled={batchEnrichingMetadata}
                    className="px-3 py-2 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap tabular-nums disabled:opacity-60"
                  >
                    Alle sichtbaren ({visibleSelectableIds.length})
                  </button>
                )}

                {selectedBatchIds.size > 0 && (
                  <button
                    type="button"
                    onClick={handleClearBatchSelection}
                    disabled={batchEnrichingMetadata}
                    className="px-3 py-2 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-300 transition-colors whitespace-nowrap disabled:opacity-60"
                  >
                    Auswahl leeren
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void handleRunBatchMetadataRefresh()}
                  disabled={selectedBatchIds.size === 0 || batchEnrichingMetadata || enrichingMetadata}
                  className="px-3.5 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {batchEnrichingMetadata ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>
                    {batchEnrichingMetadata
                      ? `Aktualisiere (${selectedBatchIds.size})…`
                      : `TMDB-Metadaten aktualisieren (${selectedBatchIds.size})`}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleToggleSelectionMode}
                  disabled={batchEnrichingMetadata}
                  aria-label="Mehrfachauswahl beenden"
                  className="p-2 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-slate-400 hover:text-white transition-colors disabled:opacity-60"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {batchRefreshFeedback && (
            <div
              role="status"
              className={`px-4 py-3 rounded-xl border text-xs flex items-center justify-between gap-3 ${
                batchRefreshFeedback.tone === 'success'
                  ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-100'
                  : batchRefreshFeedback.tone === 'error'
                    ? 'bg-rose-950/40 border-rose-500/40 text-rose-100'
                    : 'bg-sky-950/40 border-sky-500/40 text-sky-100'
              }`}
            >
              <span>{batchRefreshFeedback.message}</span>
              <button
                type="button"
                onClick={() => setBatchRefreshFeedback(null)}
                aria-label="Meldung schließen"
                className="text-slate-400 hover:text-white shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {entityFilter && (
        <div
          role="status"
          className="px-4 py-3 rounded-xl bg-amber-400/10 border border-amber-400/45 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {entityFilter.kind === 'director' ? (
              <Clapperboard className="w-4 h-4 text-amber-400 shrink-0" />
            ) : entityFilter.kind === 'studio' ? (
              <Building2 className="w-4 h-4 text-amber-400 shrink-0" />
            ) : (
              <Users className="w-4 h-4 text-amber-400 shrink-0" />
            )}
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-semibold text-white truncate">
                {entityFilter.kind === 'studio'
                  ? `Studio: ${entityFilter.value}`
                  : `Mehr mit ${entityFilter.value}`}
              </p>
              <p className="text-[11px] text-amber-200/85 tabular-nums">
                {entityFilter.kind === 'director'
                  ? 'Regie'
                  : entityFilter.kind === 'studio'
                    ? 'Produktionsstudio'
                    : 'Besetzung'}{' '}
                · {searchedItems.length} {searchedItems.length === 1 ? 'Titel' : 'Titel'} auf deinem NAS
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setEntityFilter(null)}
            className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 hover:text-white flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <X className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>Filter aufheben</span>
          </button>
        </div>
      )}

      {/* Startseiten-Ansicht: Empfehlungen, Enten-Radar & Cover-Reihen in frei konfigurierbarer Reihenfolge */}
      {entityFilter && selectedCategory === 'all' ? (
        entityFilteredItems.length === 0 ? (
          <div className="p-10 text-center bg-[#121722] border border-slate-800/80 rounded-2xl space-y-4">
            <Users className="w-8 h-8 text-amber-400 mx-auto" />
            <div className="space-y-1">
              <h3 className="font-display text-base font-semibold text-white">
                Keine weiteren Titel für „{entityFilter.value}“ gefunden
              </h3>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Auf dem NAS wurden aktuell keine zusätzlichen Filme oder Serien mit diesem Filter gefunden.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEntityFilter(null)}
              className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap"
            >
              Alle Titel anzeigen
            </button>
          </div>
        ) : (
          <div
            data-dp-grid="true"
            className={`relative grid grid-cols-1 min-[420px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 ${
              isCompactTv ? 'gap-3' : 'gap-3 sm:gap-5'
            }`}
          >
            {entityFilteredItems.map((item) =>
              renderPosterCard(item, false, 'default', 'auto')
            )}
          </div>
        )
      ) : selectedCategory === 'all' ? (
        isDesign5 ? (
          <Design5HomeGrid
            items={items}
            loading={loading}
            loadError={loadError}
            onRetryLoad={onRetryLoad}
            retryingLoad={retryingLoad}
            autoRetryStatus={autoRetryStatus}
            onReauth={onReauth}
            reduceMotion={reduceMotion}
            continueItems={continueItems}
            moviesCount={movies.length}
            seriesCount={series.length}
            musicCount={musicItems.length}
            imagesCount={images.length}
            imageAlbumsCount={design5ImageAlbumsCount}
            watchlistCount={watchlistItems.length}
            recentlyAddedCount={recentlyAdded.length}
            offlineDownloadsCount={offlineDownloadsCount}
            calendarReleases={calendarReleases}
            duckAssistantEnabled={duckAssistantEnabled}
            userDisplayName={userDisplayName}
            unreadNotificationsCount={unreadNotificationsCount}
            design5Config={design5Config}
            customPalette={design5CustomPalette}
            blockedTiles={design5BlockedTiles}
            adminDefaultLayout={design5AdminDefaultLayout}
            onUpdateDesign5Config={onUpdateDesign5Config ?? NOOP_DESIGN5_CONFIG_UPDATE}
            onOpenCategory={openCategory}
            onPlayContinueItem={handleDesign5PlayContinue}
            onOpenCalendar={onOpenCalendar}
            onOpenDownloads={onOpenDownloads}
            onOpenAssistant={onOpenAssistant}
            onOpenProfile={onOpenProfile}
            onToggleNotifications={onToggleNotifications}
          />
        ) : visibleHomeSections.length === 0 ? (
          <div className="p-10 text-center bg-[#121722] border border-slate-800/80 rounded-2xl space-y-4">
            <SlidersHorizontal className="w-8 h-8 text-amber-400 mx-auto" />
            <div className="space-y-1">
              <h3 className="font-display text-base font-semibold text-white">
                Alle Startseiten-Rubriken sind ausgeblendet
              </h3>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Du hast in deinen Profileinstellungen alle Menüpunkte für die Startseite
                ausgeblendet. Blende einzelne Rubriken jederzeit wieder ein.
              </p>
            </div>
            {onOpenProfile && (
              <button
                type="button"
                onClick={onOpenProfile}
                className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap"
              >
                Startseite im Profil einblenden
              </button>
            )}
          </div>
        ) : (() => {
          const design4HeroNode =
            isDesign4 && design4HeroItem
              ? (() => {
                  const heroProgressMin = design4HeroItem.watchedMinutes ?? 0;
                  const heroDur = Math.max(
                    1,
                    design4HeroItem.totalDurationMinutes ||
                      (design4HeroItem.kind === 'series' ? 42 : 90)
                  );
                  const heroCanContinue =
                    Boolean(design4HeroEpisode) ||
                    (!design4HeroItem.watchedWithoutDate &&
                      heroProgressMin > 0 &&
                      heroProgressMin < heroDur * 0.95);
                  return (
                    <section
                      data-dp-home-section="true"
                      aria-label="Design 4 Hero-Empfehlung"
                      className={`mc-d4-hero overflow-hidden grid grid-cols-1 md:grid-cols-12 items-center gap-5 ${
                        displayInfo.isTv
                          ? 'min-h-[var(--app-tv-d4-hero-h,280px)] p-6 lg:p-8'
                          : 'p-5 sm:p-7'
                      }`}
                    >
                      <div className="md:col-span-7 lg:col-span-8 flex flex-col justify-between gap-4 min-w-0">
                        <div className="space-y-2.5 min-w-0">
                          <p className="text-xs sm:text-sm font-semibold text-[var(--mc-d4-watched)] tracking-wide">
                            {design4HeroEpisode
                              ? `Weiterschauen · Staffel ${design4HeroEpisode.season}, Folge ${design4HeroEpisode.episode}`
                              : heroCanContinue
                                ? `Weiterschauen · ${heroProgressMin} / ${heroDur} Min.`
                                : 'Aktuelle Empfehlung'}
                          </p>
                          <h2 className="font-display font-bold text-2xl sm:text-3xl lg:text-4xl text-white tracking-tight text-balance">
                            {design4HeroItem.title}
                          </h2>
                          <p className="text-xs sm:text-sm text-[#B3B0CC] tabular-nums">
                            {getCardKindLabel(design4HeroItem.kind)} · {design4HeroItem.year}
                            {design4HeroItem.genre ? ` · ${design4HeroItem.genre}` : ''}
                            {design4HeroItem.fsk !== undefined ? ` · FSK ${design4HeroItem.fsk}` : ''}
                          </p>
                          {design4HeroItem.synopsis && (
                            <p className="text-sm sm:text-base text-[#CFCDE3] leading-relaxed line-clamp-2 max-w-2xl">
                              {design4HeroItem.synopsis}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-3 pt-1">
                          <button
                            type="button"
                            onClick={() => onPlayItem(design4HeroItem, design4HeroEpisode)}
                            className={`mc-d4-accent-btn ${
                              displayInfo.isTv
                                ? 'min-h-[52px] px-7 py-3 text-base'
                                : 'min-h-[44px] px-5 py-2.5 text-sm'
                            } rounded-xl font-bold flex items-center gap-2.5 transition-opacity hover:opacity-90 whitespace-nowrap shrink-0`}
                          >
                            <Play className="w-5 h-5 fill-current shrink-0" />
                            <span>{heroCanContinue ? 'Fortsetzen' : 'Abspielen'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              openMediaDetail(
                                design4HeroItem.id,
                                design4HeroItem.kind === 'series' ? 'episodes' : 'play'
                              )
                            }
                            className={`${
                              displayInfo.isTv
                                ? 'min-h-[52px] px-6 py-3 text-base'
                                : 'min-h-[44px] px-5 py-2.5 text-sm'
                            } rounded-xl bg-[#1A1630]/90 hover:bg-[#2A2350] border border-[#322B56] text-[#F1EFFA] font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0`}
                          >
                            <Info className="w-5 h-5 text-[var(--mc-d4-accent)] shrink-0" />
                            <span>Details</span>
                          </button>
                        </div>
                      </div>

                      <div className="hidden md:flex md:col-span-5 lg:col-span-4 justify-end">
                        <div className="w-full max-w-[340px] aspect-video rounded-2xl overflow-hidden border border-white/15 bg-[#090714] shadow-2xl">
                          <img
                            src={
                              design4HeroEpisode?.screenshotUrl ||
                              resolveEffectiveMediaCoverUrl(design4HeroItem)
                            }
                            alt={design4HeroItem.title}
                            referrerPolicy="no-referrer"
                            loading="eager"
                            decoding="async"
                            onLoad={handleRetainedCoverLoad}
                            className="w-full h-full object-cover"
                          />
                        </div>
                      </div>
                    </section>
                  );
                })()
              : null;

          const tvSpotlightNode =
            visibleHomeSections.includes('tv_spotlight') && displayInfo.isTv && tvSpotlightItem
              ? wrapTvSectionStage(
                  <section
                    key="tv_spotlight"
                    data-dp-home-section="true"
                    aria-label="TV-Spotlight Empfehlung"
                    className={`rounded-2xl border border-slate-800/90 bg-[#101622] overflow-hidden flex flex-col md:flex-row items-stretch ${
                      isDesign3
                        ? firstVisibleHomeSectionKey === 'tv_spotlight'
                          ? hasTopHomeControls
                            ? 'min-h-[calc(var(--app-tv-first-controls-section-h,460px)-0.5rem)]'
                            : 'min-h-[calc(var(--app-tv-first-section-h,540px)-0.5rem)]'
                          : 'min-h-[calc(var(--app-tv-section-h,600px)-0.5rem)]'
                        : ''
                    }`}
                  >
                    <div
                      className={`flex-1 min-w-0 flex flex-col justify-between ${
                        isCompactTv ? 'gap-3' : 'gap-4'
                      } ${
                        isDesign3
                          ? isCompactTv
                            ? 'p-4 lg:p-6'
                            : 'p-6 lg:p-9'
                          : isCompactTv
                            ? 'p-4'
                            : 'p-6 lg:p-8'
                      }`}
                    >
                      <div className="space-y-2 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-medium text-amber-400">
                          <Tv className="w-4 h-4 shrink-0" />
                          <span>
                            {tvSpotlightEpisode
                              ? `Weiterschauen · Staffel ${tvSpotlightEpisode.season}, Folge ${tvSpotlightEpisode.episode}`
                              : tvSpotlightItem.kind === 'movie' &&
                                  !tvSpotlightItem.watchedWithoutDate &&
                                  tvSpotlightItem.watchedMinutes > 0 &&
                                  tvSpotlightItem.watchedMinutes <
                                    Math.max(1, tvSpotlightItem.totalDurationMinutes || 90) * 0.95
                                ? `Weiterschauen · ${tvSpotlightItem.watchedMinutes} / ${Math.max(
                                    1,
                                    tvSpotlightItem.totalDurationMinutes || 90
                                  )} Min.`
                                : 'TV-Spotlight'}
                          </span>
                        </div>

                        <h2
                          className={`font-display font-bold text-white tracking-tight text-balance ${
                            isDesign3
                              ? isCompactTv
                                ? 'text-2xl lg:text-3xl'
                                : 'text-3xl lg:text-5xl'
                              : isCompactTv
                                ? 'text-2xl'
                                : 'text-2xl lg:text-4xl'
                          }`}
                        >
                          {tvSpotlightItem.title}
                        </h2>

                        <p className="text-xs sm:text-sm text-slate-300 tabular-nums">
                          {getCardKindLabel(tvSpotlightItem.kind)}
                          <span aria-hidden="true"> · </span>
                          {tvSpotlightItem.year}
                          {tvSpotlightItem.genre ? (
                            <>
                              <span aria-hidden="true"> · </span>
                              {tvSpotlightItem.genre}
                            </>
                          ) : null}
                          {tvSpotlightItem.fsk !== undefined ? (
                            <>
                              <span aria-hidden="true"> · </span>
                              FSK {tvSpotlightItem.fsk}
                            </>
                          ) : null}
                        </p>

                        {tvSpotlightItem.synopsis && (
                          <p
                            className={`text-slate-300/95 leading-relaxed max-w-2xl ${
                              isDesign3
                                ? isCompactTv
                                  ? 'text-xs lg:text-sm line-clamp-2'
                                  : 'text-sm lg:text-base line-clamp-3'
                                : isCompactTv
                                  ? 'text-sm line-clamp-2'
                                  : 'text-sm lg:text-base line-clamp-3'
                            }`}
                          >
                            {tvSpotlightItem.synopsis}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 pt-1">
                        <button
                          type="button"
                          onClick={() => onPlayItem(tvSpotlightItem, tvSpotlightEpisode)}
                          className={`${
                            isCompactTv
                              ? 'min-h-[42px] px-4 py-2 text-sm'
                              : 'min-h-[48px] px-6 py-2.5 text-sm lg:text-base'
                          } rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0`}
                        >
                          <Play
                            className={`${isCompactTv ? 'w-4 h-4' : 'w-5 h-5'} fill-current shrink-0`}
                          />
                          <span>
                            {tvSpotlightEpisode
                              ? 'Folge fortsetzen'
                              : tvSpotlightItem.kind === 'movie' &&
                                  !tvSpotlightItem.watchedWithoutDate &&
                                  tvSpotlightItem.watchedMinutes > 0 &&
                                  tvSpotlightItem.watchedMinutes <
                                    Math.max(1, tvSpotlightItem.totalDurationMinutes || 90) * 0.95
                                ? 'Film fortsetzen'
                                : 'Jetzt abspielen'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            openMediaDetail(
                              tvSpotlightItem.id,
                              tvSpotlightItem.kind === 'series'
                                ? tvSpotlightItem.watchedMinutes > 0 ||
                                  tvSpotlightItem.episodesWatchedCount > 0 ||
                                  Boolean(tvSpotlightItem.currentEpisode)
                                  ? 'play'
                                  : 'episodes'
                                : 'play'
                            )
                          }
                          className={`${
                            isCompactTv
                              ? 'min-h-[42px] px-4 py-2 text-sm'
                              : 'min-h-[48px] px-5 py-2.5 text-sm lg:text-base'
                          } rounded-xl bg-[#161E2E] hover:bg-slate-800 border border-slate-700 text-white font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0`}
                        >
                          <Info
                            className={`${isCompactTv ? 'w-4 h-4' : 'w-5 h-5'} text-amber-400 shrink-0`}
                          />
                          <span>
                            {tvSpotlightItem.kind === 'series' ? 'Details & Folgen' : 'Details'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onToggleWatchlist(tvSpotlightItem.id)}
                          aria-pressed={Boolean(tvSpotlightItem.inWatchlist)}
                          className={`${
                            isCompactTv
                              ? 'min-h-[42px] px-3.5 py-2 text-xs sm:text-sm'
                              : 'min-h-[48px] px-4 py-2.5 text-sm'
                          } rounded-xl border font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                            tvSpotlightItem.inWatchlist
                              ? 'bg-amber-400/15 border-amber-400 text-amber-300'
                              : 'bg-[#161E2E] hover:bg-slate-800 border-slate-700 text-slate-200'
                          }`}
                        >
                          <Bookmark
                            className={`w-4 h-4 shrink-0 ${
                              tvSpotlightItem.inWatchlist ? 'fill-current text-amber-400' : ''
                            }`}
                          />
                          <span>
                            {tvSpotlightItem.inWatchlist ? 'Auf Watchlist' : 'Watchlist'}
                          </span>
                        </button>
                      </div>
                    </div>

                    <div
                      data-preserve-dark="true"
                      className={`hidden md:flex items-center justify-end bg-[#0B0E14] relative shrink-0 ${
                        isDesign3
                          ? isCompactTv
                            ? 'w-44 p-3'
                            : 'w-60 lg:w-76 xl:w-88 p-5'
                          : isCompactTv
                            ? 'w-44 p-3'
                            : 'w-64 lg:w-72 p-4'
                      }`}
                    >
                      <img
                        src={resolveOptimalCoverUrl(resolveEffectiveMediaCoverUrl(tvSpotlightItem), 'card')}
                        alt={tvSpotlightItem.title}
                        referrerPolicy="no-referrer"
                        loading="eager"
                        decoding="async"
                        fetchPriority="high"
                        onLoad={handleRetainedCoverLoad}
                        onError={(e) => {
                          if (
                            (tvSpotlightItem.kind === 'movie' ||
                              tvSpotlightItem.kind === 'series') &&
                            e.currentTarget.dataset.coverFallbackApplied !== '1'
                          ) {
                            e.currentTarget.dataset.coverFallbackApplied = '1';
                            e.currentTarget.src = MISSING_MEDIA_COVER_URL;
                          }
                        }}
                        className={`w-full h-full ${
                          isDesign3
                            ? firstVisibleHomeSectionKey === 'tv_spotlight'
                              ? hasTopHomeControls
                                ? 'max-h-[calc(var(--app-tv-first-controls-section-h,460px)-2.5rem)]'
                                : 'max-h-[calc(var(--app-tv-first-section-h,540px)-3rem)]'
                              : 'max-h-[calc(var(--app-tv-section-h,600px)-3rem)]'
                            : 'max-h-64'
                        } object-contain rounded-xl border border-slate-800/80`}
                      />
                    </div>
                  </section>,
                  'tv-stage-spotlight',
                  firstVisibleHomeSectionKey === 'tv_spotlight'
                )
              : null;

          const askDuckNode = visibleHomeSections.includes('ask_duck')
            ? isDesign3 &&
              !displayInfo.isTv &&
              !showDesign3AskDuckExpanded &&
              !askDuckResult &&
              !askDuckLoading &&
              !askDuckError &&
              !askDuckActionFeedback
              ? (
                  <div key="ask_duck_mobile_wrap" className="lg:hidden">
                    {renderAskDuckSection()}
                  </div>
                )
              : wrapTvSectionStage(
                  renderAskDuckSection(),
                  'tv-stage-ask-duck',
                  firstVisibleHomeSectionKey === 'ask_duck'
                )
            : null;

          const recommendationsNode = visibleHomeSections.includes('recommendations')
            ? wrapTvSectionStage(
                renderRecommendationsSection(firstVisibleHomeSectionKey === 'recommendations'),
                'tv-stage-recommendations',
                firstVisibleHomeSectionKey === 'recommendations'
              )
            : null;

          const duckRadarNode = visibleHomeSections.includes('duck_radar')
            ? wrapTvSectionStage(
                renderDuckRadarSection(),
                'tv-stage-duck-radar',
                firstVisibleHomeSectionKey === 'duck_radar'
              )
            : null;

          const quickTilesNode =
            isDesign3 && visibleHomeSections.includes('quick_tiles')
              ? wrapTvSectionStage(
                  renderDesign3CategoryQuickTiles(),
                  'tv-stage-d3-quick-tiles',
                  firstVisibleHomeSectionKey === 'quick_tiles'
                )
              : null;

          const d3BottomQuickActionsNode = isDesign3
            ? wrapTvSectionStage(
                renderDesign3BottomQuickActions(),
                'tv-stage-d3-bottom-actions',
                false
              )
            : null;

          return (
            <HomeSectionsFeed
              loading={loading}
              isTv={displayInfo.isTv}
              isCompactTv={isCompactTv}
              isDesign3={isDesign3}
              isDesign4={isDesign4}
              hasTopHomeControls={hasTopHomeControls}
              visibleHomeSections={visibleHomeSections}
              initialAboveFoldSectionCount={initialAboveFoldSectionCount}
              initialExpanded={initialHomeSectionsExpanded}
              rowMap={rowMap}
              aboveFoldMediaRowKeys={aboveFoldMediaRowKeys}
              tvRowLimitsRef={tvRowLimitsRef}
              mountedCountRef={mountedHomeSectionCountRef}
              ensureMountedRef={ensureHomeSectionsMountedRef}
              onExpandedChange={handleHomeSectionsExpandedChange}
              onRowLimitChange={handleRowLimitChange}
              resolvedDesign3CategoryColors={resolvedDesign3CategoryColors}
              audioPlayerMode={audioPlayerMode}
              isAdminSelectionMode={isAdmin && selectionMode}
              selectedBatchIds={isAdmin && selectionMode ? selectedBatchIds : EMPTY_STRING_SET}
              favoritePhotoSet={favoritePhotoSet}
              recentlyQueuedKey={recentlyQueuedKey}
              recentlyNextKey={recentlyNextKey}
              onOpenCategory={openCategory}
              onToggleSelect={toggleBatchSelect}
              onOpenDetail={openMediaDetail}
              onPlayItem={onPlayItem}
              onToggleWatchlist={onToggleWatchlist}
              onToggleFavoritePhoto={onToggleFavoritePhoto}
              onQueueAdd={triggerQueueAdd}
              onQueuePlayNext={onPrependPlayNext ? triggerQueuePlayNext : undefined}
              onMarkWatchedState={handleCardMarkWatchedState}
              onStartPhotoSlideshow={onStartPhotoSlideshow}
              design3RowTrackRefs={design3RowTrackRefs}
              onScrollHorizontalTrackBy={scrollHorizontalTrackBy}
              design4HeroNode={design4HeroNode}
              tvSpotlightNode={tvSpotlightNode}
              askDuckNode={askDuckNode}
              recommendationsNode={recommendationsNode}
              duckRadarNode={duckRadarNode}
              quickTilesNode={quickTilesNode}
              d3BottomQuickActionsNode={d3BottomQuickActionsNode}
            />
          );
        })()
      ) : isDesign5 ? (
        /* Design 5 Rubrik-Ansicht: Titel + Zähler, Filter-Chips, gleichmäßiges Kachelraster (2:3 Filme/Serien, 1:1 Musik/Fotos) */
        (() => {
          const currentRowMeta = rowMap[selectedCategory];
          const isPortraitGrid =
            selectedCategory === 'movie' ||
            selectedCategory === 'series' ||
            selectedCategory === 'continue' ||
            selectedCategory === 'watchlist' ||
            selectedCategory === 'recently_added';
          const countWord =
            selectedCategory === 'music' || selectedCategory === 'image' ? 'Einträge' : 'Titel';
          const chipOptions: Array<{
            id: 'all' | 'new' | 'unwatched' | 'favorites';
            label: string;
          }> = [
            { id: 'all', label: 'Alle' },
            { id: 'new', label: 'Neu' },
            { id: 'unwatched', label: 'Ungesehen' },
            { id: 'favorites', label: 'Favoriten' },
          ];
          const gridAspectClass = isPortraitGrid ? 'aspect-[2/3]' : 'aspect-square';
          const fallbackPaletteColors = ['#2D4FA8', '#4B2A8F', '#6A35A8', '#3B3A9E', '#1F3F7A', '#2A5FB0'];

          return (
            <div
              className={
                displayInfo.isTv
                  ? 'px-[5%] py-[3.5%] space-y-5'
                  : 'space-y-5'
              }
            >
              {/* Kopfzeile Rubrik */}
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => openCategory('all')}
                    className={`mc-d5-tile ${
                      displayInfo.isTv ? 'min-h-[54px] px-5 py-2.5 text-[24px]' : 'min-h-[44px] px-4 py-2 text-sm'
                    } rounded-[20px] font-bold flex items-center gap-2 border transition-transform shrink-0`}
                    style={{
                      backgroundColor: design5Tokens.surface,
                      borderColor: design5Tokens.border,
                      color: design5Tokens.text,
                    }}
                  >
                    <ArrowLeft className={displayInfo.isTv ? 'w-6 h-6' : 'w-4 h-4'} />
                    <span>Zurück</span>
                  </button>

                  <h2
                    className={`font-display font-bold tracking-tight truncate ${
                      displayInfo.isTv ? 'text-[28px]' : 'text-xl sm:text-2xl'
                    }`}
                    style={{ color: design5Tokens.text }}
                  >
                    {currentRowMeta?.label ?? 'Rubrik'} · {design5FilteredCategoryItems.length} {countWord}
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {selectedCategory === 'image' && images.length > 0 && onStartPhotoSlideshow && (
                    <button
                      type="button"
                      onClick={() => onStartPhotoSlideshow(images, 0)}
                      className={`mc-d5-tile ${
                        displayInfo.isTv ? 'min-h-[50px] px-4 py-2 text-[24px]' : 'min-h-[40px] px-3.5 py-1.5 text-sm'
                      } rounded-[20px] font-semibold flex items-center gap-2 border`}
                      style={{
                        backgroundColor: design5Tokens.accent,
                        borderColor: design5Tokens.accent,
                        color: design5Tokens.onAccent,
                      }}
                    >
                      <Images className={displayInfo.isTv ? 'w-5 h-5' : 'w-4 h-4'} />
                      <span>Diashow</span>
                    </button>
                  )}

                  <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter-Chips">
                    {chipOptions.map((chip) => {
                      const activeChip = design5ChipFilter === chip.id;
                      return (
                        <button
                          key={chip.id}
                          type="button"
                          aria-pressed={activeChip}
                          onClick={() => setDesign5ChipFilter(chip.id)}
                          className={`mc-d5-tile ${
                            displayInfo.isTv
                              ? 'min-h-[50px] px-4 py-2 text-[24px]'
                              : 'min-h-[40px] px-3.5 py-1.5 text-sm'
                          } rounded-[20px] font-semibold border transition-colors whitespace-nowrap`}
                          style={
                            activeChip
                              ? {
                                  backgroundColor: design5Tokens.accent,
                                  borderColor: design5Tokens.accent,
                                  color: design5Tokens.onAccent,
                                }
                              : {
                                  backgroundColor: design5Tokens.surface,
                                  borderColor: design5Tokens.border,
                                  color: design5Tokens.text,
                                }
                          }
                        >
                          {chip.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {loading && design5FilteredCategoryItems.length === 0 ? (
                <div
                  aria-hidden="true"
                  className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4"
                >
                  {Array.from({ length: displayInfo.isTv ? 12 : 12 }).map((_, idx) => (
                    <div
                      key={`d5-cat-skel-${idx}`}
                      tabIndex={-1}
                      className={`${gridAspectClass} rounded-[20px] ${
                        reduceMotion ? '' : 'mc-skeleton-shimmer'
                      }`}
                      style={{
                        backgroundColor: design5Tokens.surface,
                        border: `1px solid ${design5Tokens.border}`,
                      }}
                    />
                  ))}
                </div>
              ) : loadError && design5FilteredCategoryItems.length === 0 ? (
                <AppErrorBanner
                  error={loadError}
                  contextLabel={currentRowMeta?.label ?? 'Rubrik'}
                  onRetry={onRetryLoad}
                  retrying={retryingLoad}
                  autoRetryStatus={autoRetryStatus}
                  onReauth={onReauth}
                />
              ) : design5FilteredCategoryItems.length === 0 ? (
                <div
                  className="p-8 rounded-[20px] border text-center space-y-4"
                  style={{
                    backgroundColor: design5Tokens.surface,
                    borderColor: design5Tokens.border,
                    color: design5Tokens.text,
                  }}
                >
                  <p className={displayInfo.isTv ? 'text-[24px] font-semibold' : 'text-base font-semibold'}>
                    Keine passenden Einträge für diesen Filter gefunden.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    {design5ChipFilter !== 'all' && (
                      <button
                        type="button"
                        onClick={() => setDesign5ChipFilter('all')}
                        className={`mc-d5-tile ${
                          displayInfo.isTv ? 'min-h-[50px] px-5 py-2 text-[24px]' : 'min-h-[42px] px-4 py-2 text-sm'
                        } rounded-[20px] font-bold`}
                        style={{
                          backgroundColor: design5Tokens.accent,
                          color: design5Tokens.onAccent,
                        }}
                      >
                        Alle anzeigen
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openCategory('all')}
                      className={`mc-d5-tile ${
                        displayInfo.isTv ? 'min-h-[50px] px-5 py-2 text-[24px]' : 'min-h-[42px] px-4 py-2 text-sm'
                      } rounded-[20px] font-semibold border`}
                      style={{
                        backgroundColor: design5Tokens.bg,
                        borderColor: design5Tokens.border,
                        color: design5Tokens.text,
                      }}
                    >
                      Zurück zur Startseite
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div
                    data-dp-grid="true"
                    onFocusCapture={(ev) => {
                      if (!displayInfo.isTv || categoryGridLimit >= design5FilteredCategoryItems.length) {
                        return;
                      }
                      const btn = (ev.target as HTMLElement | null)?.closest('button[data-dp-card-primary="true"]');
                      if (!btn) return;
                      let remaining = 0;
                      let sib = btn.nextElementSibling;
                      while (sib && remaining < 8) {
                        remaining++;
                        sib = sib.nextElementSibling;
                      }
                      if (remaining < 8) {
                        const maxLen = design5FilteredCategoryItems.length;
                        if (tvGridExpandTimerRef.current !== null) {
                          window.clearTimeout(tvGridExpandTimerRef.current);
                          tvGridExpandTimerRef.current = null;
                        }
                        if (remaining <= 1) {
                          if (tvGridExpandRafRef.current === null) {
                            tvGridExpandRafRef.current = window.requestAnimationFrame(() => {
                              tvGridExpandRafRef.current = null;
                              startTransition(() => {
                                setCategoryGridLimit((prev) => Math.min(maxLen, prev + 12));
                              });
                            });
                          }
                        } else if (tvGridExpandRafRef.current === null) {
                          tvGridExpandTimerRef.current = window.setTimeout(() => {
                            tvGridExpandTimerRef.current = null;
                            startTransition(() => {
                              setCategoryGridLimit((prev) => Math.min(maxLen, prev + 12));
                            });
                          }, 120);
                        }
                      }
                    }}
                    className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4"
                  >
                    {design5FilteredCategoryItems.slice(0, categoryGridLimit).map((item, idx) => {
                    const nextUnwatched =
                      selectedCategory === 'continue' ? getNextUnwatchedEpisode(item) : undefined;
                    const effectiveDur = Math.max(
                      1,
                      item.totalDurationMinutes || (item.kind === 'series' ? 42 : 90)
                    );
                    const isMovieDone =
                      item.kind === 'movie' &&
                      (Boolean(item.watchedWithoutDate) || item.watchedMinutes >= effectiveDur * 0.95);
                    const isSeriesDone =
                      item.kind === 'series' &&
                      ((item.episodes &&
                        item.episodes.length > 0 &&
                        item.episodes.every((ep) => isSeriesEpisodeWatched(item, ep))) ||
                        (Boolean(item.totalEpisodes) &&
                          (item.episodesWatchedCount ?? 0) >= (item.totalEpisodes ?? 0)));
                    const isDone = isMovieDone || isSeriesDone;
                    const epPct = nextUnwatched
                      ? getSeriesEpisodeProgressPct(item, nextUnwatched)
                      : 0;
                    const progressPct = isDone
                      ? 100
                      : epPct > 0
                        ? epPct
                        : Math.min(100, Math.round(((item.watchedMinutes ?? 0) / effectiveDur) * 100));
                    const coverUrl = resolveEffectiveMediaCoverUrl(item);
                    const hasRealCover =
                      Boolean(coverUrl) && coverUrl !== MISSING_MEDIA_COVER_URL;
                    const fallbackBg = fallbackPaletteColors[idx % fallbackPaletteColors.length];
                    const aspectClass =
                      item.kind === 'music' || item.kind === 'image' || item.kind === 'other'
                        ? 'aspect-square'
                        : isPortraitGrid
                          ? 'aspect-[2/3]'
                          : 'aspect-square';

                    return (
                      <button
                        key={`d5-item-${item.id}`}
                        type="button"
                        data-dp-card-primary="true"
                        onClick={() => {
                          if (selectedCategory === 'continue' && (nextUnwatched || item.kind === 'movie')) {
                            onPlayItem(item, nextUnwatched);
                          } else {
                            openMediaDetail(
                              item.id,
                              item.kind === 'series' ? 'episodes' : 'auto'
                            );
                          }
                        }}
                        className={`mc-d5-tile group relative ${aspectClass} w-full rounded-[20px] overflow-hidden border text-left flex flex-col justify-end transition-transform`}
                        style={{
                          backgroundColor: fallbackBg,
                          borderColor: design5Tokens.border,
                        }}
                      >
                        {hasRealCover ? (
                          <img
                            src={coverUrl}
                            alt={item.title}
                            referrerPolicy="no-referrer"
                            loading="eager"
                            decoding="async"
                            onLoad={handleRetainedCoverLoad}
                            onError={(e) => {
                              e.currentTarget.style.display = 'none';
                            }}
                            className="absolute inset-0 w-full h-full object-cover"
                          />
                        ) : null}

                        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent" />

                        {isDone && (
                          <span
                            className="absolute top-3 left-3 px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 shadow"
                            style={{
                              backgroundColor: design5Tokens.accent,
                              color: design5Tokens.onAccent,
                            }}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Gesehen</span>
                          </span>
                        )}

                        {!isDone && recentlyAddedIdSet.has(item.id) && (
                          <span
                            className="absolute top-3 right-3 px-2.5 py-1 rounded-lg text-xs font-bold shadow"
                            style={{
                              backgroundColor: design5Tokens.surface,
                              color: design5Tokens.accent,
                            }}
                          >
                            Neu
                          </span>
                        )}

                        <div className="relative z-10 p-3.5 w-full space-y-1.5">
                          <h3
                            className={`font-display font-bold text-white line-clamp-2 leading-tight ${
                              displayInfo.isTv ? 'text-[24px]' : 'text-sm sm:text-base'
                            }`}
                          >
                            {item.title}
                          </h3>
                          <p
                            className={`text-white/85 truncate tabular-nums ${
                              displayInfo.isTv ? 'text-[24px]' : 'text-xs'
                            }`}
                          >
                            {item.kind === 'series'
                              ? `${item.year} · ${
                                  new Set((item.episodes ?? []).map((e) => e.season)).size || 1
                                } St.`
                              : `${item.year}${item.genre ? ` · ${item.genre.split(',')[0]}` : ''}`}
                          </p>
                          {progressPct > 0 && progressPct < 100 && (
                            <div className="w-full h-1.5 rounded-full overflow-hidden bg-black/50">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${progressPct}%`,
                                  backgroundColor: design5Tokens.accent,
                                }}
                              />
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                  </div>
                  {categoryGridLimit < design5FilteredCategoryItems.length && (
                    <div ref={categoryGridTailRef} aria-hidden="true" className="h-4 w-full" />
                  )}
                </>
              )}
            </div>
          );
        })()
      ) : (
        /* Fokus-Ansicht einer einzelnen Kategorie: Links Icon-Buttons + Rechts komplettes Cover-Grid */
        <div className={`flex flex-row ${displayInfo.isTv ? 'gap-4 sm:gap-6' : 'gap-2.5 sm:gap-6'} items-start min-w-0`}>
          <aside
            className={`${
              displayInfo.isTv ? 'w-32 sm:w-40 p-2 sm:p-2.5 space-y-2' : 'w-20 sm:w-32 p-1.5 sm:p-2 space-y-2'
            } shrink-0 bg-[#121722] border border-slate-800/80 rounded-xl sticky ${
              displayInfo.isTv
                ? 'top-3 max-h-[calc(100dvh-1.5rem)] overflow-y-auto'
                : 'top-[calc(5.25rem+var(--app-top-clearance,0px))]'
            }`}
          >
            {categoryRows.map((row) => {
              const Icon = row.icon;
              const active = selectedCategory === row.key;
              return (
                <button
                  key={row.key}
                  type="button"
                  onClick={() => openCategory(row.key)}
                  className={`w-full ${
                    displayInfo.isTv ? 'min-h-[60px] p-3 rounded-xl gap-1.5' : 'p-2.5 rounded-lg gap-1.5'
                  } flex flex-col items-center justify-center text-center transition-colors ${
                    active
                      ? 'bg-amber-400 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
                  }`}
                >
                  <span
                    className="inline-flex shrink-0"
                    style={
                      isDesign3 && !active
                        ? { color: resolvedDesign3CategoryColors[row.key] }
                        : undefined
                    }
                  >
                    <Icon className={`${displayInfo.isTv ? 'w-6 h-6' : 'w-5 h-5'} shrink-0`} />
                  </span>
                  <span className={`${displayInfo.isTv ? 'text-sm' : 'text-xs'} font-medium truncate w-full`}>
                    {row.shortLabel}
                  </span>
                  <span
                    className={`${displayInfo.isTv ? 'text-xs' : 'text-[11px]'} font-mono tabular-nums ${
                      active ? 'text-slate-900' : 'text-slate-400'
                    }`}
                  >
                    {row.rowItems.length}
                  </span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => openCategory('all')}
              className={`w-full pt-2.5 border-t border-slate-800/80 px-2 py-2.5 flex flex-col items-center gap-1 ${
                displayInfo.isTv ? 'text-xs min-h-[48px]' : 'text-[11px]'
              } text-amber-400 hover:text-amber-300 font-medium`}
            >
              <LayoutGrid className="w-4 h-4" />
              <span>Alle Reihen</span>
            </button>
          </aside>

          <div className="flex-1 min-w-0 space-y-4">
            {/* A–Z Anfangsbuchstaben-Schnellauswahl für jede geöffnete Rubrik */}
            {(() => {
              const currentRowMeta = categoryRows.find((r) => r.key === selectedCategory);
              const CurrentRowIcon = currentRowMeta?.icon ?? LayoutGrid;
              const currentFilteredCount =
                selectedCategory === 'music' &&
                musicSubView === 'artists' &&
                !activeMusicArtist &&
                !activeMusicAlbum
                  ? selectedInitialLetter
                    ? musicCatalog.artists.filter(
                        (a) => getTitleInitialBucket(a.artist) === selectedInitialLetter
                      ).length
                    : musicCatalog.artists.length
                  : selectedCategory === 'music' &&
                      musicSubView === 'albums' &&
                      !activeMusicAlbum
                    ? selectedInitialLetter
                      ? musicCatalog.albums.filter(
                          (alb) =>
                            (!activeMusicArtist ||
                              alb.artist.toLowerCase() ===
                                activeMusicArtist.artist.toLowerCase()) &&
                            getTitleInitialBucket(alb.album) === selectedInitialLetter
                        ).length
                      : letterSourceTotalCount
                    : selectedCategory === 'music' && musicSubView === 'playlists'
                      ? selectedInitialLetter
                        ? musicPlaylists.filter(
                            (pl) => getTitleInitialBucket(pl.name) === selectedInitialLetter
                          ).length
                        : musicPlaylists.length
                      : displayedCategoryItems.length;

              return (
                <div
                  role="navigation"
                  aria-label="Nach Anfangsbuchstaben filtern"
                  className="p-2.5 sm:p-3.5 rounded-xl bg-[#121722] border border-slate-800/90 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-7 h-7 rounded-lg bg-amber-400/15 border border-amber-400/35 flex items-center justify-center shrink-0"
                        style={
                          isDesign3
                            ? {
                                backgroundColor: hexToRgba(
                                  resolvedDesign3CategoryColors[selectedCategory] ?? '#FBBF24',
                                  0.18
                                ),
                                borderColor: hexToRgba(
                                  resolvedDesign3CategoryColors[selectedCategory] ?? '#FBBF24',
                                  0.45
                                ),
                                color: resolvedDesign3CategoryColors[selectedCategory] ?? '#FBBF24',
                              }
                            : { color: '#FBBF24' }
                        }
                      >
                        <CurrentRowIcon className="w-4 h-4" />
                      </span>
                      <div className="min-w-0 flex flex-wrap items-baseline gap-x-2">
                        <h3 className="font-display text-sm sm:text-base font-bold text-white truncate">
                          {currentRowMeta?.label ?? 'Rubrik'}
                        </h3>
                        <span className="text-xs font-mono text-slate-400 tabular-nums">
                          {selectedInitialLetter
                            ? `Buchstabe „${selectedInitialLetter}“: ${currentFilteredCount} von ${letterSourceTotalCount}`
                            : `${letterSourceTotalCount} Einträge (alle auf einen Blick)`}
                        </span>
                      </div>
                    </div>

                    {selectedInitialLetter && (
                      <button
                        type="button"
                        onClick={() => setSelectedInitialLetter(null)}
                        className="px-2.5 py-1 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-[11px] font-semibold text-amber-300 flex items-center gap-1 transition-colors whitespace-nowrap"
                      >
                        <X className="w-3 h-3" />
                        <span>Alle zeigen</span>
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setSelectedInitialLetter(null)}
                      aria-pressed={selectedInitialLetter === null}
                      className={`${
                        displayInfo.isTv
                          ? 'min-h-[38px] px-3 text-sm'
                          : 'h-7 px-2.5 text-xs'
                      } rounded-lg border font-semibold transition-colors whitespace-nowrap ${
                        selectedInitialLetter === null
                          ? 'bg-amber-400 border-amber-300 text-slate-950'
                          : 'bg-[#0B0E14] hover:bg-slate-800 border-slate-700/80 text-slate-200 hover:border-amber-400/60'
                      }`}
                    >
                      Alle
                    </button>
                    {ALPHABET_INITIAL_LETTERS.map((letter) => {
                      const count = activeCategoryLetterCounts.get(letter) ?? 0;
                      const isActive = selectedInitialLetter === letter;
                      const hasMatches = count > 0;
                      return (
                        <button
                          key={letter}
                          type="button"
                          disabled={!hasMatches && !isActive}
                          aria-pressed={isActive}
                          title={
                            hasMatches
                              ? `${letter}: ${count} ${count === 1 ? 'Eintrag' : 'Einträge'}`
                              : `${letter}: Keine Einträge`
                          }
                          onClick={() =>
                            setSelectedInitialLetter((prev) => (prev === letter ? null : letter))
                          }
                          className={`${
                            displayInfo.isTv
                              ? 'min-h-[38px] min-w-[38px] px-2 text-sm'
                              : 'h-7 min-w-[28px] px-1.5 text-xs'
                          } rounded-lg border font-semibold tabular-nums transition-colors whitespace-nowrap ${
                            isActive
                              ? 'bg-amber-400 border-amber-300 text-slate-950'
                              : hasMatches
                                ? 'bg-[#0B0E14] hover:bg-slate-800 border-slate-700/80 text-slate-100 hover:border-amber-400/60'
                                : 'bg-[#0B0E14]/45 border-slate-800/60 text-slate-600 cursor-not-allowed'
                          }`}
                        >
                          {letter}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {selectedCategory === 'image' && images.length > 0 && (
              <div className="space-y-5">
                {(() => {
                  const activePhotoContextTitle = photoFilterFavoritesOnly
                    ? 'Beste Bilder (Favoriten)'
                    : activeMemoryAlbum
                      ? activeMemoryAlbum.title
                      : activePhotoAlbum
                        ? activePhotoAlbum.name
                        : null;
                  const activeCoupledMusicId = resolveCoupledSoundtrackId(activePhotoContextTitle);

                  return (
                    <div className="p-3.5 rounded-xl bg-[#121722] border border-slate-800/90 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-200 min-w-0">
                        <Images className="w-4 h-4 text-amber-400 shrink-0" />
                        <span className="truncate">
                          {photoFilterFavoritesOnly ? (
                            <>
                              <strong className="text-white">Beste Bilder (Favoriten)</strong> ·{' '}
                              <span className="tabular-nums">{favoritePhotos.length}</span>{' '}
                              {favoritePhotos.length === 1 ? 'Foto' : 'Fotos'}
                            </>
                          ) : activeMemoryAlbum ? (
                            <>
                              Erinnerung <strong className="text-white">{activeMemoryAlbum.title}</strong> ·{' '}
                              <span className="tabular-nums">{activeMemoryAlbum.photos.length}</span>{' '}
                              {activeMemoryAlbum.photos.length === 1 ? 'Foto' : 'Fotos'}
                            </>
                          ) : activePhotoAlbum ? (
                            <>
                              Album <strong className="text-white">{activePhotoAlbum.name}</strong> ·{' '}
                              <span className="tabular-nums">{activePhotoAlbum.photos.length}</span>{' '}
                              {activePhotoAlbum.photos.length === 1 ? 'Foto' : 'Fotos'}
                            </>
                          ) : (
                            <>
                              <strong className="text-white">{images.length} Fotos</strong> in{' '}
                              <strong className="text-amber-300">{photoAlbums.length}</strong>{' '}
                              {photoAlbums.length === 1 ? 'NAS-Ordner' : 'NAS-Ordnern'}
                              {favoritePhotos.length > 0
                                ? ` · ${favoritePhotos.length} Favoriten`
                                : ''}
                            </>
                          )}
                        </span>

                        {/* Filter-Tabs: Alle vs Beste Bilder */}
                        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#0B0E14] border border-slate-800">
                          <button
                            type="button"
                            onClick={() => setPhotoFilterFavoritesOnly(false)}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                              !photoFilterFavoritesOnly
                                ? 'bg-amber-400 text-slate-950 font-semibold'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            Alle ({images.length})
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedPhotoAlbumKey(null);
                              setSelectedMemoryAlbumKey(null);
                              setPhotoFilterFavoritesOnly(true);
                            }}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 transition-colors whitespace-nowrap ${
                              photoFilterFavoritesOnly
                                ? 'bg-amber-400 text-slate-950 font-semibold'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            <Star className={`w-3 h-3 ${photoFilterFavoritesOnly ? 'fill-current' : 'text-amber-400'}`} />
                            <span>Beste Bilder ({favoritePhotos.length})</span>
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {(activePhotoAlbum || activeMemoryAlbum || photoFilterFavoritesOnly) && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedPhotoAlbumKey(null);
                              setSelectedMemoryAlbumKey(null);
                              setPhotoFilterFavoritesOnly(false);
                            }}
                            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                            <span>Alle Alben</span>
                          </button>
                        )}

                        {onCouplePhotoAlbumPlaylist && (musicPlaylists.length > 0 || musicItems.length > 0) && (
                          <div className="inline-flex items-center gap-1.5 min-h-[38px] px-2.5 py-1 rounded-xl bg-[#0B0E14] border border-slate-700 text-xs">
                            <Music className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            <select
                              aria-label="Soundtrack-Playlist mit Diashow koppeln"
                              value={activeCoupledMusicId}
                              onChange={(e) =>
                                onCouplePhotoAlbumPlaylist(
                                  activePhotoContextTitle,
                                  e.target.value || null
                                )
                              }
                              className="bg-transparent text-xs text-slate-100 focus:outline-none max-w-[165px] sm:max-w-[210px] truncate cursor-pointer"
                            >
                              <option value="" className="bg-[#121722] text-slate-300">
                                Soundtrack koppeln…
                              </option>
                              {musicItems.length > 0 && (
                                <option value="random_all" className="bg-[#121722] text-slate-100">
                                  Zufällige NAS-Musik ({musicItems.length})
                                </option>
                              )}
                              {musicPlaylists.map((pl) => (
                                <option
                                  key={pl.id}
                                  value={`playlist:${pl.id}`}
                                  className="bg-[#121722] text-amber-300"
                                >
                                  Playlist: {pl.name} ({pl.itemIds.length})
                                </option>
                              ))}
                              {musicItems.slice(0, 120).map((tr) => (
                                <option key={tr.id} value={tr.id} className="bg-[#121722] text-slate-200">
                                  Titel: {tr.title}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}

                        {onStartPhotoSlideshow && displayedCategoryItems.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              onStartPhotoSlideshow(
                                displayedCategoryItems,
                                0,
                                activePhotoContextTitle,
                                activeCoupledMusicId || null
                              )
                            }
                            className={`${
                              displayInfo.isTv ? 'min-h-[44px] px-4 py-2 text-sm' : 'min-h-[38px] px-3.5 py-2 text-xs'
                            } rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap`}
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                            <span>
                              {activePhotoContextTitle ? 'Album-Diashow starten' : 'Diashow starten'}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* Automatische Erinnerungs-Alben („Heute vor X Jahren“) */}
                {selectedInitialLetter === null &&
                  !activePhotoAlbum &&
                  !activeMemoryAlbum &&
                  !photoFilterFavoritesOnly &&
                  memoryAlbums.length > 0 && (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-display text-sm font-bold text-white flex items-center gap-2">
                        <Calendar className="w-4 h-4 text-amber-400 shrink-0" />
                        <span>Heute vor X Jahren · Erinnerungs-Alben ({memoryAlbums.length})</span>
                      </h4>
                      <span className="text-[11px] text-slate-400">
                        Automatisch aus Aufnahmedatum &amp; Foto-Ordnern erstellt
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {memoryAlbums.map((mem) => {
                        const coupledId = resolveCoupledSoundtrackId(mem.title);
                        return (
                          <div
                            key={mem.id}
                            className="rounded-xl bg-[#121722] border border-slate-800/90 hover:border-amber-400/50 overflow-hidden flex flex-col transition-colors"
                          >
                            <button
                              type="button"
                              onClick={() => setSelectedMemoryAlbumKey(mem.id)}
                              className="relative aspect-[16/10] w-full bg-[#0B0E14] overflow-hidden text-left group"
                            >
                              <img
                                src={mem.coverUrl}
                                alt={mem.title}
                                referrerPolicy="no-referrer"
                                loading="eager"
                                decoding="async"
                                onLoad={handleRetainedCoverLoad}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                              />
                              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
                              <div className="absolute bottom-2.5 inset-x-3 space-y-0.5">
                                <p className="text-[11px] text-amber-300 font-medium truncate tabular-nums">
                                  {mem.kicker} · {mem.dateRangeLabel} · {mem.photos.length}{' '}
                                  {mem.photos.length === 1 ? 'Foto' : 'Fotos'}
                                </p>
                                <p className="text-sm font-bold text-white truncate">
                                  {mem.title}
                                </p>
                              </div>
                            </button>
                            <div className="p-2.5 space-y-2">
                              {(musicPlaylists.length > 0 || musicItems.length > 0) && onCouplePhotoAlbumPlaylist && (
                                <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0B0E14] border border-slate-800 text-[11px]">
                                  <Music className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                  <select
                                    aria-label={`Soundtrack für ${mem.title} koppeln`}
                                    value={coupledId}
                                    onChange={(e) =>
                                      onCouplePhotoAlbumPlaylist(mem.title, e.target.value || null)
                                    }
                                    className="flex-1 min-w-0 bg-transparent text-slate-200 focus:outline-none truncate cursor-pointer"
                                  >
                                    <option value="" className="bg-[#121722] text-slate-300">
                                      Eigene Musik-Playlist koppeln…
                                    </option>
                                    {musicItems.length > 0 && (
                                      <option value="random_all" className="bg-[#121722] text-slate-100">
                                        Zufällige NAS-Musik
                                      </option>
                                    )}
                                    {musicPlaylists.map((pl) => (
                                      <option
                                        key={pl.id}
                                        value={`playlist:${pl.id}`}
                                        className="bg-[#121722] text-amber-300"
                                      >
                                        Playlist: {pl.name}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              )}
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setSelectedMemoryAlbumKey(mem.id)}
                                  className="flex-1 min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center justify-center gap-1.5 whitespace-nowrap"
                                >
                                  <Calendar className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                  <span>Erinnerung öffnen</span>
                                </button>
                                {onStartPhotoSlideshow && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onStartPhotoSlideshow(
                                        mem.photos,
                                        0,
                                        mem.title,
                                        coupledId || null
                                      )
                                    }
                                    className="min-h-[38px] px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold flex items-center justify-center gap-1 whitespace-nowrap shrink-0"
                                  >
                                    <Play className="w-3.5 h-3.5 fill-current" />
                                    <span>Diashow</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {selectedInitialLetter === null &&
                  !activePhotoAlbum &&
                  !activeMemoryAlbum &&
                  !photoFilterFavoritesOnly &&
                  (photoAlbums.length > 0 || favoritePhotos.length > 0) && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="font-display text-sm font-bold text-white flex items-center gap-2">
                        <FolderOpen className="w-4 h-4 text-amber-400 shrink-0" />
                        <span>Foto-Alben nach NAS-Ordnern ({photoAlbums.length})</span>
                      </h4>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                      {favoritePhotos.length > 0 && (
                        <div className="rounded-xl bg-[#121722] border border-amber-400/50 overflow-hidden flex flex-col transition-colors">
                          <button
                            type="button"
                            onClick={() => setPhotoFilterFavoritesOnly(true)}
                            className="relative aspect-[16/10] w-full bg-[#0B0E14] overflow-hidden text-left group"
                          >
                            <img
                              src={resolveEffectiveMediaCoverUrl(favoritePhotos[0])}
                              alt="Beste Bilder (Favoriten)"
                              referrerPolicy="no-referrer"
                              loading="eager"
                              decoding="async"
                              onLoad={handleRetainedCoverLoad}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
                            <div className="absolute bottom-2.5 inset-x-3 space-y-0.5">
                              <p className="text-[11px] font-mono text-amber-300 tabular-nums flex items-center gap-1">
                                <Star className="w-3 h-3 fill-current" />
                                <span>Favoriten-Auswahl · {favoritePhotos.length} {favoritePhotos.length === 1 ? 'Foto' : 'Fotos'}</span>
                              </p>
                              <p className="text-xs sm:text-sm font-bold text-white truncate">
                                Beste Bilder (Favoriten)
                              </p>
                            </div>
                          </button>
                          <div className="p-2.5 space-y-2">
                            {(musicPlaylists.length > 0 || musicItems.length > 0) && onCouplePhotoAlbumPlaylist && (
                              <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[#0B0E14] border border-slate-800 text-[11px]">
                                <Music className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                <select
                                  aria-label="Soundtrack für Beste Bilder koppeln"
                                  value={resolveCoupledSoundtrackId('Beste Bilder (Favoriten)')}
                                  onChange={(e) =>
                                    onCouplePhotoAlbumPlaylist(
                                      'Beste Bilder (Favoriten)',
                                      e.target.value || null
                                    )
                                  }
                                  className="flex-1 min-w-0 bg-transparent text-slate-200 focus:outline-none truncate cursor-pointer"
                                >
                                  <option value="" className="bg-[#121722] text-slate-300">
                                    Soundtrack wählen…
                                  </option>
                                  {musicItems.length > 0 && (
                                    <option value="random_all" className="bg-[#121722] text-slate-100">
                                      Zufällige NAS-Musik
                                    </option>
                                  )}
                                  {musicPlaylists.map((pl) => (
                                    <option
                                      key={pl.id}
                                      value={`playlist:${pl.id}`}
                                      className="bg-[#121722] text-amber-300"
                                    >
                                      Playlist: {pl.name}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setPhotoFilterFavoritesOnly(true)}
                                className="flex-1 min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center justify-center gap-1.5 whitespace-nowrap"
                              >
                                <Star className="w-3.5 h-3.5 text-amber-400 shrink-0 fill-current" />
                                <span>Auswahl öffnen</span>
                              </button>
                              {onStartPhotoSlideshow && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onStartPhotoSlideshow(
                                      favoritePhotos,
                                      0,
                                      'Beste Bilder (Favoriten)',
                                      resolveCoupledSoundtrackId('Beste Bilder (Favoriten)') || null
                                    )
                                  }
                                  className="min-h-[38px] px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold flex items-center justify-center gap-1 whitespace-nowrap shrink-0"
                                >
                                  <Play className="w-3.5 h-3.5 fill-current" />
                                  <span>Diashow</span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      )}

                      {photoAlbums.map((album) => {
                        const coupledId = resolveCoupledSoundtrackId(album.name);
                        return (
                          <div
                            key={album.id}
                            className="rounded-xl bg-[#121722] border border-slate-800/90 hover:border-amber-400/50 overflow-hidden flex flex-col transition-colors"
                          >
                            <button
                              type="button"
                              onClick={() => setSelectedPhotoAlbumKey(album.id)}
                              className="relative aspect-[16/10] w-full bg-[#0B0E14] overflow-hidden text-left group"
                            >
                              <img
                                src={album.coverUrl}
                                alt={album.name}
                                referrerPolicy="no-referrer"
                                loading="eager"
                                decoding="async"
                                onLoad={handleRetainedCoverLoad}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                              />
                              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />
                              <div className="absolute bottom-2.5 inset-x-3 flex items-end justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="text-xs sm:text-sm font-bold text-white truncate">
                                    {album.name}
                                  </p>
                                  <p className="text-[11px] font-mono text-amber-300 tabular-nums">
                                    {album.photos.length} {album.photos.length === 1 ? 'Foto' : 'Fotos'}
                                  </p>
                                </div>
                              </div>
                            </button>
                            <div className="p-2.5 space-y-2">
                              {(musicPlaylists.length > 0 || musicItems.length > 0) && onCouplePhotoAlbumPlaylist && (
                                <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[#0B0E14] border border-slate-800 text-[11px]">
                                  <Music className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                  <select
                                    aria-label={`Soundtrack für Album ${album.name} koppeln`}
                                    value={coupledId}
                                    onChange={(e) =>
                                      onCouplePhotoAlbumPlaylist(album.name, e.target.value || null)
                                    }
                                    className="flex-1 min-w-0 bg-transparent text-slate-200 focus:outline-none truncate cursor-pointer"
                                  >
                                    <option value="" className="bg-[#121722] text-slate-300">
                                      Soundtrack wählen…
                                    </option>
                                    {musicItems.length > 0 && (
                                      <option value="random_all" className="bg-[#121722] text-slate-100">
                                        Zufällige NAS-Musik
                                      </option>
                                    )}
                                    {musicPlaylists.map((pl) => (
                                      <option
                                        key={pl.id}
                                        value={`playlist:${pl.id}`}
                                        className="bg-[#121722] text-amber-300"
                                      >
                                        Playlist: {pl.name}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              )}
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setSelectedPhotoAlbumKey(album.id)}
                                  className="flex-1 min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center justify-center gap-1.5 whitespace-nowrap"
                                >
                                  <FolderOpen className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                  <span>Album öffnen</span>
                                </button>
                                {onStartPhotoSlideshow && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onStartPhotoSlideshow(
                                        album.photos,
                                        0,
                                        album.name,
                                        coupledId || null
                                      )
                                    }
                                    title={`Diashow für „${album.name}“ starten`}
                                    className="min-h-[38px] px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold flex items-center justify-center gap-1 whitespace-nowrap shrink-0"
                                  >
                                    <Play className="w-3.5 h-3.5 fill-current" />
                                    <span>Diashow</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {selectedCategory === 'music' && (
              <div className="space-y-4">
                <div className="p-3 sm:p-4 rounded-xl bg-[#121722] border border-slate-800/90 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { id: 'all', label: `Alle Titel (${musicItems.length})` },
                          { id: 'artists', label: `Künstler (${musicCatalog.artists.length})` },
                          { id: 'albums', label: `Alben (${musicCatalog.albums.length})` },
                          { id: 'playlists', label: `Playlists (${musicPlaylists.length})` },
                        ] as const
                      ).map((tab) => {
                        const active = musicSubView === tab.id;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => {
                              setMusicSubView(tab.id);
                              if (tab.id === 'all' || tab.id === 'playlists') {
                                setSelectedMusicArtistKey(null);
                                setSelectedMusicAlbumKey(null);
                              }
                            }}
                            className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap ${
                              active
                                ? 'bg-amber-400 border-amber-300 text-slate-950'
                                : 'bg-[#0B0E14] hover:bg-slate-800 border-slate-700 text-slate-200'
                            }`}
                          >
                            {tab.label}
                          </button>
                        );
                      })}
                    </div>

                    {displayedCategoryItems.length > 0 && onStartPlaylist && (
                      <button
                        type="button"
                        onClick={() => onStartPlaylist(displayedCategoryItems)}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-amber-400/15 hover:bg-amber-400 text-amber-300 hover:text-slate-950 border border-amber-400/50 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Alle abspielen ({displayedCategoryItems.length})</span>
                      </button>
                    )}
                  </div>

                  {(activeMusicArtist || activeMusicAlbum) && (
                    <div className="p-3 rounded-xl bg-[#0B0E14] border border-amber-400/40 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0 text-xs">
                        {activeMusicAlbum ? (
                          <Disc className="w-4 h-4 text-amber-400 shrink-0" />
                        ) : (
                          <Mic2 className="w-4 h-4 text-amber-400 shrink-0" />
                        )}
                        <span className="text-slate-300 truncate">
                          {activeMusicAlbum ? (
                            <>
                              Album <strong className="text-white">{activeMusicAlbum.album}</strong>{' '}
                              · {activeMusicAlbum.artist} · {activeMusicAlbum.tracks.length} Titel
                            </>
                          ) : activeMusicArtist ? (
                            <>
                              Künstler{' '}
                              <strong className="text-white">{activeMusicArtist.artist}</strong> ·{' '}
                              {activeMusicArtist.albums.length}{' '}
                              {activeMusicArtist.albums.length === 1 ? 'Album' : 'Alben'} ·{' '}
                              {activeMusicArtist.tracks.length} Titel
                            </>
                          ) : null}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            const list = activeMusicAlbum?.tracks ?? activeMusicArtist?.tracks ?? [];
                            list.forEach((tr) => onAddToQueue(tr));
                            setPlaylistFeedback(`${list.length} Titel zur Warteschlange hinzugefügt.`);
                          }}
                          className="min-h-[36px] px-3 py-1 rounded-lg bg-[#121722] hover:bg-slate-800 border border-slate-700 text-xs text-slate-200 flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <ListPlus className="w-3.5 h-3.5 text-amber-400" />
                          <span>In Warteschlange</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedMusicAlbumKey(null);
                            setSelectedMusicArtistKey(null);
                          }}
                          className="min-h-[36px] px-3 py-1 rounded-lg bg-[#121722] hover:bg-slate-800 border border-slate-700 text-xs text-amber-300 flex items-center gap-1 whitespace-nowrap"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Filter aufheben</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {musicSubView === 'artists' && !activeMusicArtist && !activeMusicAlbum && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
                      {(selectedInitialLetter
                        ? musicCatalog.artists.filter(
                            (artistGroup) =>
                              getTitleInitialBucket(artistGroup.artist) === selectedInitialLetter
                          )
                        : musicCatalog.artists
                      ).map((artistGroup) => (
                        <div
                          key={artistGroup.id}
                          className="p-3 rounded-xl bg-[#0B0E14] border border-slate-800 hover:border-amber-400/50 flex items-center gap-3 transition-colors"
                        >
                          <img
                            src={artistGroup.coverUrl}
                            alt={artistGroup.artist}
                            referrerPolicy="no-referrer"
                            className="w-14 h-14 rounded-xl object-cover border border-slate-700 shrink-0"
                          />
                          <div className="flex-1 min-w-0 space-y-1">
                            <p className="text-xs sm:text-sm font-bold text-white truncate">
                              {artistGroup.artist}
                            </p>
                            <p className="text-[11px] font-mono text-slate-400 tabular-nums truncate">
                              {artistGroup.albums.length}{' '}
                              {artistGroup.albums.length === 1 ? 'Album' : 'Alben'} ·{' '}
                              {artistGroup.tracks.length} Titel
                              {artistGroup.totalDurationMinutes > 0
                                ? ` · ${artistGroup.totalDurationMinutes} Min.`
                                : ''}
                            </p>
                            <div className="flex items-center gap-1.5 pt-0.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedMusicArtistKey(artistGroup.id);
                                  setSelectedInitialLetter(null);
                                }}
                                className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#121722] hover:bg-slate-800 border border-slate-700 text-[11px] font-medium text-slate-200 whitespace-nowrap"
                              >
                                Titel öffnen
                              </button>
                              {onStartPlaylist && (
                                <button
                                  type="button"
                                  onClick={() => onStartPlaylist(artistGroup.tracks)}
                                  className="min-h-[32px] px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap"
                                >
                                  <Play className="w-3 h-3 fill-current" />
                                  <span>Abspielen</span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {musicSubView === 'albums' && !activeMusicAlbum && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
                      {musicCatalog.albums
                        .filter(
                          (alb) =>
                            (!activeMusicArtist ||
                              alb.artist.toLowerCase() === activeMusicArtist.artist.toLowerCase()) &&
                            (!selectedInitialLetter ||
                              getTitleInitialBucket(alb.album) === selectedInitialLetter)
                        )
                        .map((albumGroup) => (
                          <div
                            key={albumGroup.id}
                            className="p-3 rounded-xl bg-[#0B0E14] border border-slate-800 hover:border-amber-400/50 space-y-2.5 transition-colors"
                          >
                            <div className="flex items-center gap-3">
                              <img
                                src={albumGroup.coverUrl}
                                alt={albumGroup.album}
                                referrerPolicy="no-referrer"
                                className="w-14 h-14 rounded-xl object-cover border border-slate-700 shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="text-xs sm:text-sm font-bold text-white truncate">
                                  {albumGroup.album}
                                </p>
                                <p className="text-[11px] text-amber-300 truncate">
                                  {albumGroup.artist}
                                </p>
                                <p className="text-[11px] font-mono text-slate-400 tabular-nums">
                                  {albumGroup.tracks.length} Titel
                                  {albumGroup.totalDurationMinutes > 0
                                    ? ` · ${albumGroup.totalDurationMinutes} Min.`
                                    : ''}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedMusicAlbumKey(albumGroup.id);
                                  setSelectedInitialLetter(null);
                                }}
                                className="flex-1 min-h-[34px] px-2.5 py-1 rounded-lg bg-[#121722] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 whitespace-nowrap"
                              >
                                Titelliste
                              </button>
                              {onStartPlaylist && (
                                <button
                                  type="button"
                                  onClick={() => onStartPlaylist(albumGroup.tracks)}
                                  className="min-h-[34px] px-3 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0"
                                >
                                  <Play className="w-3.5 h-3.5 fill-current" />
                                  <span>Album</span>
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                    </div>
                  )}

                  {musicSubView === 'playlists' && (
                    <div className="space-y-3 pt-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Music className="w-4 h-4 text-amber-400 shrink-0" />
                          <h4 className="font-display text-sm font-bold text-white">
                            Meine Musik-Playlists ({musicPlaylists.length})
                          </h4>
                        </div>
                        {onCreateMusicPlaylist && (
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              value={newMusicPlaylistName}
                              onChange={(e) => setNewMusicPlaylistName(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && newMusicPlaylistName.trim()) {
                                  e.preventDefault();
                                  void onCreateMusicPlaylist(newMusicPlaylistName.trim());
                                  setNewMusicPlaylistName('');
                                  setPlaylistFeedback('Playlist erstellt. Titel im Detailmenü hinzufügen.');
                                }
                              }}
                              placeholder="Neue Playlist (z. B. Abend-Mix)…"
                              className="min-h-[38px] bg-[#0B0E14] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
                            />
                            <button
                              type="button"
                              disabled={!newMusicPlaylistName.trim()}
                              onClick={() => {
                                if (!newMusicPlaylistName.trim()) return;
                                void onCreateMusicPlaylist(newMusicPlaylistName.trim());
                                setNewMusicPlaylistName('');
                                setPlaylistFeedback('Playlist erstellt. Titel über „+ Zu Playlist“ ergänzen.');
                              }}
                              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-45 text-slate-950 text-xs font-semibold flex items-center gap-1"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Erstellen</span>
                            </button>
                          </div>
                        )}
                      </div>

                      {musicPlaylists.length > 0 ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                          {(selectedInitialLetter
                            ? musicPlaylists.filter(
                                (pl) => getTitleInitialBucket(pl.name) === selectedInitialLetter
                              )
                            : musicPlaylists
                          ).map((pl) => {
                            const plTracks = pl.itemIds
                              .map((id) => musicItems.find((t) => t.id === id))
                              .filter((t): t is NasMediaItem => Boolean(t));
                            return (
                              <div
                                key={pl.id}
                                className="p-3 rounded-xl bg-[#0B0E14] border border-slate-800 space-y-2"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <p className="text-xs font-semibold text-white truncate">{pl.name}</p>
                                    <p className="text-[11px] text-slate-400 tabular-nums">
                                      {plTracks.length} Titel
                                    </p>
                                  </div>
                                  {onDeleteMusicPlaylist && (
                                    <button
                                      type="button"
                                      onClick={() => void onDeleteMusicPlaylist(pl.id)}
                                      aria-label={`Playlist ${pl.name} löschen`}
                                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-300"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>

                                {plTracks.length > 0 && (
                                  <div className="max-h-24 overflow-y-auto space-y-1 pr-1">
                                    {plTracks.map((tr) => (
                                      <div
                                        key={tr.id}
                                        className="flex items-center justify-between gap-1.5 text-[11px] text-slate-300"
                                      >
                                        <span className="truncate flex-1">{tr.title}</span>
                                        <div className="flex items-center gap-1 shrink-0">
                                          {onPrependPlayNext && (
                                            <button
                                              type="button"
                                              onClick={() => triggerQueuePlayNext(tr)}
                                              title="Als Nächstes abspielen"
                                              aria-label={`${tr.title} als Nächstes abspielen`}
                                              className="px-1.5 py-0.5 rounded bg-[#121722] border border-slate-700 text-amber-300 hover:bg-amber-400 hover:text-slate-950 text-[10px] font-medium"
                                            >
                                              Als Nächstes
                                            </button>
                                          )}
                                          {onRemoveTrackFromMusicPlaylist && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                void onRemoveTrackFromMusicPlaylist(pl.id, tr.id)
                                              }
                                              className="text-slate-500 hover:text-rose-300 shrink-0"
                                              aria-label={`${tr.title} entfernen`}
                                            >
                                              <X className="w-3 h-3" />
                                            </button>
                                          )}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}

                                {onPlayMusicPlaylist && (
                                  <button
                                    type="button"
                                    disabled={plTracks.length === 0}
                                    onClick={() => onPlayMusicPlaylist(pl)}
                                    className="w-full min-h-[36px] px-3 py-1.5 rounded-lg bg-amber-400/15 hover:bg-amber-400 text-amber-300 hover:text-slate-950 disabled:opacity-40 border border-amber-400/40 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                                  >
                                    <Play className="w-3.5 h-3.5 fill-current" />
                                    <span>Playlist abspielen</span>
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="text-xs text-slate-400">
                          Noch keine Musik-Playlists angelegt. Erstelle oben eine Playlist und füge Lieblingstitel hinzu.
                        </p>
                      )}
                    </div>
                  )}

                  {playlistFeedback && (
                    <p className="text-[11px] text-emerald-300">{playlistFeedback}</p>
                  )}
                </div>
              </div>
            )}

            {displayedCategoryItems.length === 0 ? (
              <div className="p-12 text-center bg-[#121722] border border-slate-800/80 rounded-xl space-y-4">
                <p className="text-sm text-slate-300 font-medium">
                  {selectedInitialLetter
                    ? `Keine Einträge mit Anfangsbuchstabe „${selectedInitialLetter}“ in dieser Kategorie.`
                    : selectedCategory === 'watchlist'
                      ? 'Deine Watchlist ist aktuell leer. Markiere Filme oder Serien über das Lesezeichen-Symbol, um sie für später zu speichern.'
                      : 'Keine passenden Einträge in dieser Kategorie.'}
                </p>
                {selectedInitialLetter && (
                  <button
                    type="button"
                    onClick={() => setSelectedInitialLetter(null)}
                    className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap"
                  >
                    Alle Anfangsbuchstaben anzeigen
                  </button>
                )}
                {!selectedInitialLetter &&
                  selectedCategory === 'watchlist' &&
                  selectedGenre === 'all' && (
                    <button
                      type="button"
                      onClick={() => openCategory('all')}
                      className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap"
                    >
                      EntenTheke durchsuchen
                    </button>
                  )}
                {selectedGenre !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setSelectedGenre('all')}
                    className="px-4 py-2 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold transition-colors whitespace-nowrap"
                  >
                    Genre-Filter zurücksetzen
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-5">
                <div
                  data-dp-grid="true"
                  onFocusCapture={(ev) => {
                    if (!displayInfo.isTv || categoryGridLimit >= displayedCategoryItems.length) {
                      return;
                    }
                    const art = (ev.target as HTMLElement | null)?.closest('article');
                    if (!art) return;
                    let remaining = 0;
                    let sib = art.nextElementSibling;
                    while (sib && remaining < 8) {
                      if (sib.tagName === 'ARTICLE') remaining++;
                      sib = sib.nextElementSibling;
                    }
                    if (remaining < 8) {
                      const maxLen = displayedCategoryItems.length;
                      if (tvGridExpandTimerRef.current !== null) {
                        window.clearTimeout(tvGridExpandTimerRef.current);
                        tvGridExpandTimerRef.current = null;
                      }
                      if (remaining <= 1) {
                        if (tvGridExpandRafRef.current === null) {
                          tvGridExpandRafRef.current = window.requestAnimationFrame(() => {
                            tvGridExpandRafRef.current = null;
                            startTransition(() => {
                              setCategoryGridLimit((prev) => Math.min(maxLen, prev + 12));
                            });
                          });
                        }
                      } else if (tvGridExpandRafRef.current === null) {
                        tvGridExpandTimerRef.current = window.setTimeout(() => {
                          tvGridExpandTimerRef.current = null;
                          startTransition(() => {
                            setCategoryGridLimit((prev) => Math.min(maxLen, prev + 12));
                          });
                        }, 120);
                      }
                    }
                  }}
                  className={`relative grid grid-cols-1 min-[420px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 ${
                    isCompactTv ? 'gap-3' : 'gap-3 sm:gap-5'
                  }`}
                >
                  {displayedCategoryItems.slice(0, categoryGridLimit).map((item, cardIdx) =>
                    renderPosterCard(
                      item,
                      false,
                      selectedCategory === 'continue' ? 'continue' : 'default',
                      selectedCategory === 'series'
                        ? 'episodes'
                        : selectedCategory === 'continue' || selectedCategory === 'recent'
                          ? 'play'
                          : 'auto',
                      false,
                      cardIdx < (displayInfo.isTv ? 4 : 8)
                    )
                  )}
                </div>
                {categoryGridLimit < displayedCategoryItems.length && (
                  <div ref={categoryGridTailRef} aria-hidden="true" className="h-4 w-full" />
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Serien- / Medien-Menü: Informationen, Cover-Wahl, manuelle Suche & alle Folgen */}
      {selectedMedia && (
        <div
          className={infoCardLayout.overlayClass}
          onClick={() => setSelectedMediaId(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="library-detail-title"
            className={
              isDesign5
                ? 'w-full max-w-[min(84rem,calc(min(100vw,var(--app-vw,100vw))-1.25rem-var(--app-safe-left,0px)-var(--app-safe-right,0px)))] max-h-[calc(min(100dvh,var(--app-vh,100dvh))-1.5rem-var(--app-top-clearance,0px)-var(--app-bottom-clearance,0px))] bg-[var(--mc-d5-bg,#0E0B1A)] border border-[var(--mc-d5-border,#322B56)] rounded-[20px] shadow-2xl overflow-hidden flex flex-col box-border'
                : isDesign4
                  ? 'w-full max-w-[min(84rem,calc(min(100vw,var(--app-vw,100vw))-1.25rem-var(--app-safe-left,0px)-var(--app-safe-right,0px)))] max-h-[calc(min(100dvh,var(--app-vh,100dvh))-1.5rem-var(--app-top-clearance,0px)-var(--app-bottom-clearance,0px))] bg-[#0E0B1A] border border-[#322B56] rounded-[24px] shadow-2xl overflow-hidden flex flex-col box-border'
                  : infoCardLayout.dialogClass
            }
            onClick={(e) => e.stopPropagation()}
          >
            {/* Feste Kopfzeile des Detailfensters (bleibt beim Scrollen erreichbar) */}
            <div
              className={`shrink-0 px-3.5 sm:px-6 py-3 border-b ${
                isDesign5
                  ? 'border-[var(--mc-d5-border,#322B56)] bg-[var(--mc-d5-surface,#1A1630)]'
                  : isDesign4
                    ? 'border-[#322B56] bg-[#090714]'
                    : 'border-slate-800/80 bg-[#0F141E]'
              } flex items-center justify-between gap-3 min-w-0`}
            >
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-medium text-amber-400 truncate tabular-nums">
                  {getMediaDetailBadge(selectedMedia.kind)} · {selectedMedia.year} ·{' '}
                  {selectedMedia.genre}
                  {(selectedMedia.kind === 'movie' || selectedMedia.kind === 'series') &&
                    selectedMedia.fsk !== undefined &&
                    ` · FSK ${selectedMedia.fsk}`}
                  {selectedMedia.kind === 'series' && selectedMedia.seriesStatus && (
                    <>
                      {' · '}
                      <span
                        className={
                          selectedMedia.seriesStatus === 'canceled'
                            ? 'text-rose-400 font-semibold'
                            : selectedMedia.seriesStatus === 'ended'
                              ? 'text-sky-300 font-semibold'
                              : 'text-emerald-400 font-semibold'
                        }
                      >
                        {selectedMedia.seriesStatus === 'canceled'
                          ? 'Serie eingestellt'
                          : selectedMedia.seriesStatus === 'ended'
                            ? 'Serie beendet'
                            : 'Laufende Serie'}
                      </span>
                    </>
                  )}
                </p>
                <h3
                  id="library-detail-title"
                  className="font-display text-base sm:text-xl font-bold text-white truncate"
                >
                  {selectedMedia.title}
                </h3>
                {selectedMedia.originalTitle &&
                  selectedMedia.originalTitle.trim().toLowerCase() !==
                    selectedMedia.title.trim().toLowerCase() && (
                    <p className="text-xs text-slate-400 truncate mt-0.5">
                      Originaltitel: {selectedMedia.originalTitle}
                    </p>
                  )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedMediaId(null)}
                aria-label="Menü schließen"
                className={`${
                  displayInfo.isTv ? 'min-h-[44px] min-w-[44px] p-2.5' : 'p-2'
                } rounded-lg bg-[#0B0E14] border border-slate-800 text-slate-300 hover:text-white shrink-0 transition-colors flex items-center justify-center`}
              >
                <X className={displayInfo.isTv ? 'w-5 h-5' : 'w-4 h-4'} />
              </button>
            </div>

            {/* Einheitlich scrollbarer Modal-Inhalt (bei Design 4 & Design 5 zweispaltig auf Tablet/Desktop/TV) */}
            <div
              ref={detailScrollRef}
              className={`flex-1 min-h-0 min-w-0 overscroll-contain ${
                isDesign4 || isDesign5
                  ? 'overflow-y-auto lg:overflow-hidden lg:grid lg:grid-cols-12'
                  : 'overflow-y-auto overflow-x-hidden'
              }`}
            >
              {/* Oberer bzw. linker Info-Bereich mit Cover & Serien-/Filminfos */}
              <div
                className={
                  isDesign4 || isDesign5
                    ? 'lg:col-span-5 lg:h-full lg:overflow-y-auto lg:border-r lg:border-[#322B56] flex flex-col border-b lg:border-b-0 border-[#322B56]'
                    : `${infoCardLayout.rowClass} border-b border-slate-800/80`
                }
              >
                <div
                  className={
                    isDesign4 || isDesign5
                      ? 'w-full aspect-video max-h-60 bg-[#090714] border-b border-[#322B56] overflow-hidden shrink-0'
                      : infoCardLayout.coverWrapClass
                  }
                >
                  <img
                    src={resolveEffectiveMediaCoverUrl(selectedMedia)}
                    alt={selectedMedia.title}
                    referrerPolicy="no-referrer"
                    loading="eager"
                    decoding="async"
                    onLoad={handleRetainedCoverLoad}
                    onError={(e) => {
                      if (
                        (selectedMedia.kind === 'movie' || selectedMedia.kind === 'series') &&
                        e.currentTarget.dataset.coverFallbackApplied !== '1'
                      ) {
                        e.currentTarget.dataset.coverFallbackApplied = '1';
                        e.currentTarget.src = MISSING_MEDIA_COVER_URL;
                      }
                    }}
                    className={
                      isDesign4 || isDesign5
                        ? 'w-full h-full object-cover'
                        : infoCardLayout.coverImageClass
                    }
                  />
                </div>

                <div className="flex-1 p-3.5 sm:p-6 flex flex-col justify-between gap-4 min-w-0 max-w-full">
                  <div className="space-y-3 min-w-0 w-full">
                    {selectedMedia.kind === 'series' && selectedMedia.seriesStatus && (
                      <div
                        role="status"
                        className={`p-3 rounded-lg border flex items-start gap-2.5 ${
                          selectedMedia.seriesStatus === 'canceled'
                            ? 'border-rose-500/45 bg-rose-950/35 text-rose-100'
                            : selectedMedia.seriesStatus === 'ended'
                              ? 'border-sky-500/45 bg-sky-950/35 text-sky-100'
                              : 'border-emerald-500/35 bg-emerald-950/25 text-emerald-100'
                        }`}
                      >
                        {selectedMedia.seriesStatus === 'canceled' ? (
                          <Ban className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                        ) : selectedMedia.seriesStatus === 'ended' ? (
                          <CheckCircle2 className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                        ) : (
                          <Tv className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0">
                          <p
                            className={`text-xs font-semibold ${
                              selectedMedia.seriesStatus === 'canceled'
                                ? 'text-rose-300'
                                : selectedMedia.seriesStatus === 'ended'
                                  ? 'text-sky-300'
                                  : 'text-emerald-300'
                            }`}
                          >
                            {selectedMedia.seriesStatus === 'canceled'
                              ? 'Serienstatus: Eingestellt'
                              : selectedMedia.seriesStatus === 'ended'
                                ? 'Serienstatus: Beendet'
                                : 'Serienstatus: Laufend'}
                          </p>
                          <p className="text-xs text-slate-200/90 mt-0.5">
                            {selectedMedia.seriesStatusDetail ??
                              (selectedMedia.seriesStatus === 'canceled'
                                ? 'Diese Serie wurde abgesetzt und wird nicht fortgesetzt.'
                                : selectedMedia.seriesStatus === 'ended'
                                  ? 'Diese Serie ist regulär abgeschlossen.'
                                  : 'Weitere Staffeln oder Folgen sind angekündigt.')}
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Cover-Wahl (alle Nutzer für vorhandene NAS-Cover) & Manuelle Online-Suche (nur Admin) */}
                    {(isAdmin ? Boolean(onUpdateMediaMetadata || onSelectExistingCover) : Boolean(onSelectExistingCover)) &&
                      (selectedMedia.kind === 'movie' ||
                        selectedMedia.kind === 'series' ||
                        selectedMedia.kind === 'video' ||
                        selectedMedia.kind === 'music') && (
                        <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
                          <button
                            type="button"
                            onClick={() => {
                              setCoverPickerOpen((v) => !v);
                              setManualSearchOpen(false);
                            }}
                            className={`px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors max-w-full whitespace-normal text-left sm:whitespace-nowrap ${
                              coverPickerOpen
                                ? 'bg-amber-400 border-amber-400 text-slate-950 font-semibold'
                                : 'bg-[#0B0E14] border-slate-700 text-slate-200 hover:border-amber-400/60 hover:text-amber-300'
                            }`}
                          >
                            <Images className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              Cover wählen
                              {availableCoverOptions.length > 1
                                ? ` (${availableCoverOptions.length})`
                                : ''}
                            </span>
                          </button>

                          {isAdmin && onUpdateMediaMetadata && selectedMedia.kind !== 'music' && (
                            <button
                              type="button"
                              onClick={() => {
                                setManualSearchOpen((v) => !v);
                                setCoverPickerOpen(false);
                              }}
                              className={`px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors max-w-full whitespace-normal text-left sm:whitespace-nowrap ${
                                manualSearchOpen
                                  ? 'bg-amber-400 border-amber-400 text-slate-950 font-semibold'
                                  : 'bg-[#0B0E14] border-slate-700 text-slate-200 hover:border-amber-400/60 hover:text-amber-300'
                              }`}
                            >
                              <Globe className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                {selectedMedia.kind === 'series'
                                  ? 'Serien-Infos manuell suchen'
                                  : 'Infos manuell suchen'}
                              </span>
                            </button>
                          )}
                        </div>
                      )}

                    {/* Inline Cover-Wahl Panel */}
                    {coverPickerOpen &&
                      (isAdmin
                        ? Boolean(onUpdateMediaMetadata || onSelectExistingCover)
                        : Boolean(onSelectExistingCover)) && (
                      <div className="p-3.5 rounded-xl bg-[#0B0E14] border border-slate-800 space-y-3 min-w-0 max-w-full overflow-hidden">
                        <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                          <p className="text-xs font-semibold text-white">
                            Cover-Auswahl ({availableCoverOptions.length} verfügbar)
                          </p>
                          {isAdmin && onUpdateMediaMetadata && (
                            <button
                              type="button"
                              disabled={coverLoadingMore}
                              onClick={() => void handleLoadMoreCoversForSelected()}
                              className="px-2.5 py-1 rounded-lg bg-[#121722] hover:bg-slate-800 border border-slate-700 text-[11px] font-medium text-amber-300 flex items-center gap-1.5 disabled:opacity-60"
                            >
                              {coverLoadingMore ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <RefreshCw className="w-3 h-3" />
                              )}
                              <span>Weitere Cover laden</span>
                            </button>
                          )}
                        </div>

                        {availableCoverOptions.length > 0 ? (
                          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5">
                            {availableCoverOptions.map((url, idx) => {
                              const isActive =
                                (selectedMedia.customCoverUrl || selectedMedia.coverUrl) === url;
                              return (
                                <button
                                  key={`${url}-${idx}`}
                                  type="button"
                                  onClick={() => void handleSelectCoverForSelected(url)}
                                  className={`relative aspect-[3/4] rounded-lg overflow-hidden border-2 transition-all ${
                                    isActive
                                      ? 'border-amber-400 ring-2 ring-amber-400/40'
                                      : 'border-slate-800 hover:border-slate-600'
                                  }`}
                                >
                                  <img
                                    src={url}
                                    alt={`Cover-Option ${idx + 1}`}
                                    referrerPolicy="no-referrer"
                                    loading="eager"
                                    decoding="async"
                                    onLoad={handleRetainedCoverLoad}
                                    className="w-full h-full object-contain bg-slate-950"
                                  />
                                  {isActive && (
                                    <span className="absolute top-1 right-1 w-5 h-5 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center shadow">
                                      <Check className="w-3 h-3" />
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        ) : (
                          <p className="text-xs text-slate-400">
                            {isAdmin
                              ? 'Noch keine alternativen Cover geladen. Klicke auf „Weitere Cover laden“ oder nutze eine eigene Bild-URL.'
                              : 'Keine weiteren Cover auf dem NAS vorhanden. Nur der Administrator kann neue Cover laden.'}
                          </p>
                        )}

                        {isAdmin && onUpdateMediaMetadata && (
                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              type="url"
                              value={customCoverUrlInput}
                              onChange={(e) => setCustomCoverUrlInput(e.target.value)}
                              placeholder="Eigene Cover-URL (https://...)"
                              aria-label="Eigene Cover-URL"
                              className="flex-1 min-w-0 px-3 py-1.5 rounded-lg bg-[#121722] border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const trimmed = customCoverUrlInput.trim();
                                if (trimmed) {
                                  void handleSelectCoverForSelected(trimmed);
                                }
                              }}
                              className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold whitespace-nowrap shrink-0"
                            >
                              Cover übernehmen
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Inline Manuelle Online-Suche für Filme & komplette Serientitel (nur Admin) */}
                    {isAdmin && manualSearchOpen && onUpdateMediaMetadata && (
                      <div className="p-3.5 rounded-xl bg-[#0B0E14] border border-slate-800 space-y-3 min-w-0 max-w-full overflow-hidden">
                        <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                          <div className="space-y-0.5 min-w-0">
                            <p className="text-xs font-semibold text-white break-words">
                              Informationen &amp; Cover manuell online suchen (TMDB, iTunes DE, TVMaze &amp; Wikipedia DE)
                            </p>
                            {selectedMedia.kind === 'series' && (
                              <p className="text-[11px] text-amber-300 break-words">
                                Bei Serien wird ausschließlich nach dem kompletten Serientitel gesucht — alle Folgen bleiben gruppiert erhalten.
                              </p>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1 bg-[#121722] border border-slate-800 rounded-lg p-0.5 max-w-full">
                            {(['movie', 'series', 'video'] as const).map((k) => (
                              <button
                                key={k}
                                type="button"
                                onClick={() => void handleChangeKindForSelected(k)}
                                className={`px-2 py-1 rounded text-[11px] font-medium transition-colors ${
                                  selectedMedia.kind === k
                                    ? 'bg-amber-400 text-slate-950 font-semibold'
                                    : 'text-slate-400 hover:text-white'
                                }`}
                              >
                                {k === 'movie' ? 'Film' : k === 'series' ? 'Serie' : 'Video'}
                              </button>
                            ))}
                          </div>
                        </div>

                        <form
                          onSubmit={(e) => void handleRunManualOnlineSearch(e)}
                          className="flex flex-col sm:flex-row gap-2"
                        >
                          <input
                            type="text"
                            value={manualSearchQuery}
                            onChange={(e) => setManualSearchQuery(e.target.value)}
                            placeholder={
                              manualSearchKind === 'series'
                                ? 'Kompletter Serientitel (z. B. Dark)'
                                : 'Filmtitel (optional mit Jahr, z. B. Dune 2021)'
                            }
                            aria-label="Titel für manuelle Online-Suche"
                            className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-[#121722] border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                          />
                          <button
                            type="submit"
                            disabled={manualSearchLoading}
                            className="px-3.5 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                          >
                            {manualSearchLoading ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Search className="w-3.5 h-3.5" />
                            )}
                            <span>Online suchen</span>
                          </button>
                        </form>

                        {manualSearchFeedback && (
                          <p className="text-xs text-amber-300">{manualSearchFeedback}</p>
                        )}

                        {manualSearchResults.length > 0 && (
                          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                            {manualSearchResults.map((cand) => (
                              <div
                                key={cand.id}
                                className="p-2.5 rounded-lg bg-[#121722] border border-slate-800 flex items-start gap-3"
                              >
                                <div className="w-12 h-16 rounded bg-slate-950 overflow-hidden shrink-0 flex items-center justify-center">
                                  <img
                                    src={cand.coverUrl || MISSING_MEDIA_COVER_URL}
                                    alt={cand.title}
                                    referrerPolicy="no-referrer"
                                    loading="eager"
                                    decoding="async"
                                    onLoad={handleRetainedCoverLoad}
                                    onError={(e) => {
                                      if (e.currentTarget.dataset.coverFallbackApplied !== '1') {
                                        e.currentTarget.dataset.coverFallbackApplied = '1';
                                        e.currentTarget.src = MISSING_MEDIA_COVER_URL;
                                      }
                                    }}
                                    className="w-full h-full object-contain"
                                  />
                                </div>
                                <div className="flex-1 min-w-0 space-y-1">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="min-w-0">
                                      <p className="text-xs font-semibold text-white truncate">
                                        {cand.title}
                                        {cand.year ? ` (${cand.year})` : ''}
                                      </p>
                                      {cand.originalTitle &&
                                        cand.originalTitle.trim().toLowerCase() !==
                                          cand.title.trim().toLowerCase() && (
                                          <p className="text-[10px] text-slate-400 truncate">
                                            Original: {cand.originalTitle}
                                          </p>
                                        )}
                                    </div>
                                    <span className="text-[10px] font-mono text-slate-400">
                                      {cand.sourceLabel}
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-amber-300 truncate">
                                    {cand.genre}
                                    {cand.director ? ` · ${cand.director}` : ''}
                                    {cand.studio ? ` · ${cand.studio}` : ''}
                                    {cand.productionCountry ? ` · ${cand.productionCountry}` : ''}
                                  </p>
                                  <p className="text-[11px] text-slate-300 line-clamp-2">
                                    {cand.synopsis}
                                  </p>
                                  <button
                                    type="button"
                                    onClick={() => void handleApplyManualOnlineCandidate(cand)}
                                    className="mt-1 px-2.5 py-1 rounded bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-semibold inline-flex items-center gap-1"
                                  >
                                    <Check className="w-3 h-3" />
                                    <span>Infos &amp; Cover übernehmen</span>
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {isAdmin && secondaryEnrichingId === selectedMedia.id && (
                      <div className="flex items-center gap-2 text-xs text-amber-300 bg-amber-950/25 border border-amber-500/30 rounded-lg px-3 py-2">
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        <span>Ergänze fehlende deutsche Titel &amp; Inhaltsangabe über TMDB…</span>
                      </div>
                    )}

                    <p className="text-sm text-slate-200 leading-relaxed break-words [overflow-wrap:anywhere]">
                      {selectedMedia.synopsis}
                    </p>

                    {selectedMedia.kind === 'series' &&
                      (() => {
                        const previewEp =
                          selectedMedia.episodes?.find(
                            (ep) =>
                              ep.season === selectedMedia.currentEpisode?.season &&
                              ep.episode === selectedMedia.currentEpisode?.episode
                          ) ??
                          getNextUnwatchedEpisode(selectedMedia) ??
                          selectedMedia.episodes?.[0];
                        const previewSummary = previewEp
                          ? getCleanEpisodeSummary(previewEp.summary)
                          : '';
                        if (!previewEp || !previewSummary) return null;
                        return (
                          <div className="p-3 rounded-lg bg-[#0B0E14] border border-slate-800/80 space-y-1 min-w-0">
                            <p className="text-xs font-semibold text-amber-300 tabular-nums break-words [overflow-wrap:anywhere]">
                              {previewEp.watched ? 'Folge' : 'Nächste Folge'} S
                              {String(previewEp.season).padStart(2, '0')}E
                              {String(previewEp.episode).padStart(2, '0')} · {previewEp.title}
                            </p>
                            <p className="text-xs text-slate-300 leading-relaxed line-clamp-3 break-words [overflow-wrap:anywhere]">
                              {previewSummary}
                            </p>
                          </div>
                        );
                      })()}

                    {(selectedMedia.kind === 'movie' || selectedMedia.kind === 'series') &&
                      onRateMedia && (
                        <StarRatingControl
                          mediaId={selectedMedia.id}
                          title={selectedMedia.title}
                          kind={selectedMedia.kind}
                          rating={selectedMedia.userRating}
                          eligible={isMediaItemEligibleForRating(selectedMedia)}
                          onChange={(nextRating) => onRateMedia(selectedMedia.id, nextRating)}
                        />
                      )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-300 pt-1 min-w-0">
                    <div className="p-2.5 rounded-lg bg-[#0B0E14] border border-slate-800/80 min-w-0 overflow-hidden">
                      <span className="text-slate-500 block">Format / Codec</span>
                      <span className="font-mono text-slate-200 block break-words [overflow-wrap:anywhere]">
                        {selectedMedia.codec}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-[#0B0E14] border border-slate-800/80 min-w-0 overflow-hidden">
                      <span className="text-slate-500 block">
                        {selectedMedia.kind === 'image' || selectedMedia.kind === 'other'
                          ? 'Dateigröße auf NAS'
                          : 'Tonspuren'}
                      </span>
                      <span className="break-words [overflow-wrap:anywhere] block">
                        {selectedMedia.kind === 'image' || selectedMedia.kind === 'other'
                          ? selectedMedia.fileSize ?? 'Auf NAS gespeichert'
                          : selectedMedia.audioTracks.join(', ')}
                      </span>
                    </div>
                    {(() => {
                      const rawReleaseDate = (selectedMedia.releaseDate ?? '').trim();
                      const parsedYearFromRelease = /^(\d{4})/.test(rawReleaseDate)
                        ? Number(rawReleaseDate.slice(0, 4))
                        : null;
                      const validYear =
                        typeof selectedMedia.year === 'number' &&
                        Number.isFinite(selectedMedia.year) &&
                        selectedMedia.year >= 1888
                          ? selectedMedia.year
                          : parsedYearFromRelease !== null && parsedYearFromRelease >= 1888
                            ? parsedYearFromRelease
                            : null;
                      let formattedReleaseDate: string | null = null;
                      if (/^\d{4}-\d{2}-\d{2}/.test(rawReleaseDate)) {
                        const dt = new Date(`${rawReleaseDate.slice(0, 10)}T00:00:00`);
                        if (!Number.isNaN(dt.getTime())) {
                          formattedReleaseDate = dt.toLocaleDateString('de-DE', {
                            day: '2-digit',
                            month: '2-digit',
                            year: 'numeric',
                          });
                        }
                      }
                      const hasReleaseInfo = validYear !== null || formattedReleaseDate !== null;
                      const productionCountry = (selectedMedia.productionCountry ?? '').trim() || null;
                      const directorTokens = (selectedMedia.director ?? '')
                        .split(/[,;/]+/)
                        .map((part) => part.trim())
                        .filter(Boolean);
                      const studioTokens = (selectedMedia.studio ?? '')
                        .split(/[,;/]+/)
                        .map((part) => part.trim())
                        .filter(Boolean);
                      const hasCast = Boolean(selectedMedia.cast && selectedMedia.cast.length > 0);

                      if (
                        directorTokens.length === 0 &&
                        studioTokens.length === 0 &&
                        !hasReleaseInfo &&
                        !productionCountry
                      ) {
                        return null;
                      }

                      return (
                        <div
                          className={`flex flex-col gap-2 min-w-0 ${!hasCast ? 'sm:col-span-2' : ''}`}
                        >
                          {directorTokens.length > 0 && (
                            <div className="p-2.5 rounded-lg bg-[#0B0E14] border border-slate-800/80 min-w-0 overflow-hidden space-y-1.5">
                              <span className="text-slate-500 flex items-center gap-1">
                                <Clapperboard className="w-3 h-3 text-amber-400 shrink-0" />
                                <span>Regie</span>
                              </span>
                              <div className="flex flex-wrap gap-1.5">
                                {directorTokens.map((dirName) => (
                                  <button
                                    key={`dir-${dirName}`}
                                    type="button"
                                    onClick={() => handleSelectEntityFilter('director', dirName)}
                                    title={`Alle Filme & Serien mit ${dirName} auf dem NAS anzeigen`}
                                    className="px-2 py-1 rounded-md bg-[#121722] hover:bg-amber-400/15 border border-slate-700/80 hover:border-amber-400/70 text-slate-100 hover:text-amber-300 text-xs font-medium transition-colors text-left"
                                  >
                                    {dirName}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                          {studioTokens.length > 0 && (
                            <div className="p-2.5 rounded-lg bg-[#0B0E14] border border-slate-800/80 min-w-0 overflow-hidden space-y-1.5">
                              <span className="text-slate-500 flex items-center gap-1">
                                <Building2 className="w-3 h-3 text-amber-400 shrink-0" />
                                <span>Produktionsstudio</span>
                              </span>
                              <div className="flex flex-wrap gap-1.5">
                                {studioTokens.map((studioName) => (
                                  <button
                                    key={`studio-${studioName}`}
                                    type="button"
                                    onClick={() => handleSelectEntityFilter('studio', studioName)}
                                    title={`Alle Titel von ${studioName} auf dem NAS anzeigen`}
                                    className="px-2 py-1 rounded-md bg-[#121722] hover:bg-amber-400/15 border border-slate-700/80 hover:border-amber-400/70 text-slate-100 hover:text-amber-300 text-xs font-medium transition-colors text-left"
                                  >
                                    {studioName}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                          {(hasReleaseInfo || productionCountry) && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 min-w-0">
                              {hasReleaseInfo && (
                                <div
                                  className={`p-2.5 rounded-lg bg-[#0B0E14] border border-slate-800/80 min-w-0 overflow-hidden ${
                                    !productionCountry ? 'sm:col-span-2' : ''
                                  }`}
                                >
                                  <span className="text-slate-500 flex items-center gap-1">
                                    <Calendar className="w-3 h-3 text-amber-400 shrink-0" />
                                    <span>Produktions- / Erscheinungsjahr</span>
                                  </span>
                                  <span className="break-words [overflow-wrap:anywhere] block text-slate-200 tabular-nums">
                                    {validYear !== null && formattedReleaseDate
                                      ? `${validYear} (${formattedReleaseDate})`
                                      : validYear !== null
                                        ? validYear
                                        : formattedReleaseDate}
                                  </span>
                                </div>
                              )}
                              {productionCountry && (
                                <div
                                  className={`p-2.5 rounded-lg bg-[#0B0E14] border border-slate-800/80 min-w-0 overflow-hidden ${
                                    !hasReleaseInfo ? 'sm:col-span-2' : ''
                                  }`}
                                >
                                  <span className="text-slate-500 flex items-center gap-1">
                                    <Globe className="w-3 h-3 text-amber-400 shrink-0" />
                                    <span>Produktionsland</span>
                                  </span>
                                  <span className="break-words [overflow-wrap:anywhere] block text-slate-200">
                                    {productionCountry}
                                  </span>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                    {selectedMedia.cast && selectedMedia.cast.length > 0 && (
                      <div className="p-2.5 rounded-lg bg-[#0B0E14] border border-slate-800/80 min-w-0 overflow-hidden space-y-1.5">
                        <span className="text-slate-500 flex items-center gap-1">
                          <Users className="w-3 h-3 text-amber-400 shrink-0" />
                          <span>Besetzung / Mitwirkende</span>
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {selectedMedia.cast.map((actor) => (
                            <button
                              key={`cast-${actor}`}
                              type="button"
                              onClick={() => handleSelectEntityFilter('cast', actor)}
                              title={`Alle Filme & Serien mit ${actor} auf dem NAS anzeigen`}
                              className="px-2 py-1 rounded-md bg-[#121722] hover:bg-amber-400/15 border border-slate-700/80 hover:border-amber-400/70 text-slate-100 hover:text-amber-300 text-xs font-medium transition-colors text-left"
                            >
                              {actor}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {selectedMedia.kind === 'image' && (
                    <div className="p-3 rounded-xl bg-[#0B0E14] border border-slate-800/90 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                          <Camera className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          <span>Aufnahme- &amp; EXIF-Informationen</span>
                        </span>
                        {selectedPhotoExifLoading && (
                          <span className="text-[11px] text-slate-400">Lese EXIF…</span>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        <div>
                          <span className="text-slate-500 block">Foto-Album / NAS-Ordner</span>
                          <span className="text-amber-300 font-medium">
                            {selectedPhotoExif?.albumName || extractPhotoAlbumFolder(selectedMedia).albumName}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">Aufnahmedatum</span>
                          <span className="text-slate-200 font-mono tabular-nums">
                            {formatExifDateGerman(selectedPhotoExif?.dateTaken) ||
                              'Keine EXIF-Zeit hinterlegt'}
                          </span>
                        </div>
                        {formatExifCameraLabel(selectedPhotoExif) && (
                          <div>
                            <span className="text-slate-500 block">Kamera</span>
                            <span className="text-slate-200">
                              {formatExifCameraLabel(selectedPhotoExif)}
                            </span>
                          </div>
                        )}
                        {(formatExifExposureLine(selectedPhotoExif) ||
                          (selectedPhotoExif?.width && selectedPhotoExif?.height)) && (
                          <div>
                            <span className="text-slate-500 block">Einstellungen &amp; Auflösung</span>
                            <span className="text-slate-200 font-mono tabular-nums">
                              {[
                                formatExifExposureLine(selectedPhotoExif),
                                selectedPhotoExif?.width && selectedPhotoExif?.height
                                  ? `${selectedPhotoExif.width}×${selectedPhotoExif.height} px`
                                  : null,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  <p className="text-xs text-slate-400 flex items-center gap-1.5 font-mono min-w-0 max-w-full overflow-hidden">
                    <FolderOpen className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span className="truncate min-w-0 flex-1">
                      {selectedMedia.kind === 'series'
                        ? selectedMedia.nasPath.replace(/\/[^/]+$/, '/')
                        : selectedMedia.nasPath}
                    </span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/70 min-w-0 max-w-full">
                  <div className="space-y-1 min-w-0 max-w-full">
                    <span className="text-xs text-slate-400 flex items-center gap-1.5">
                      <HardDrive className="w-3.5 h-3.5 text-amber-400" />
                      {selectedMedia.kind === 'series'
                        ? `${selectedMedia.episodes?.length ?? 0} Folgen direkt auf dem NAS verfügbar`
                        : selectedMedia.kind === 'image' || selectedMedia.kind === 'other'
                          ? `${selectedMedia.fileFormat ?? getMediaKindLabel(selectedMedia.kind)}${
                              selectedMedia.fileSize ? ` · ${selectedMedia.fileSize}` : ''
                            }`
                          : `Laufzeit: ${selectedMedia.totalDurationMinutes} Min.`}
                    </span>
                    {(selectedMedia.lastWatchedAt || selectedMedia.watchedWithoutDate) && (
                      <p
                        className={`text-[11px] flex items-center gap-1.5 tabular-nums ${
                          selectedMedia.kind === 'movie' &&
                          !selectedMedia.watchedWithoutDate &&
                          selectedMedia.watchedMinutes > 0 &&
                          selectedMedia.watchedMinutes <
                            Math.max(1, selectedMedia.totalDurationMinutes || 90) * 0.95
                            ? 'text-amber-300'
                            : 'text-emerald-400'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {selectedMedia.kind === 'movie' &&
                          !selectedMedia.watchedWithoutDate &&
                          selectedMedia.watchedMinutes > 0 &&
                          selectedMedia.watchedMinutes <
                            Math.max(1, selectedMedia.totalDurationMinutes || 90) * 0.95
                            ? `Angefangen (${selectedMedia.watchedMinutes} / ${Math.max(
                                1,
                                selectedMedia.totalDurationMinutes || 90
                              )} Min.) · Zuletzt am ${new Date(
                                selectedMedia.lastWatchedAt!
                              ).toLocaleDateString('de-DE', {
                                day: '2-digit',
                                month: '2-digit',
                                year: 'numeric',
                              })} um ${new Date(selectedMedia.lastWatchedAt!).toLocaleTimeString(
                                'de-DE',
                                { hour: '2-digit', minute: '2-digit' }
                              )} Uhr`
                            : selectedMedia.lastWatchedAt
                              ? `Gesehen am ${new Date(selectedMedia.lastWatchedAt).toLocaleDateString(
                                  'de-DE',
                                  { day: '2-digit', month: '2-digit', year: 'numeric' }
                                )} um ${new Date(selectedMedia.lastWatchedAt).toLocaleTimeString(
                                  'de-DE',
                                  { hour: '2-digit', minute: '2-digit' }
                                )} Uhr`
                              : 'Als gesehen markiert (ohne Datum)'}
                        </span>
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
                    {selectedMedia.kind !== 'image' &&
                      selectedMedia.kind !== 'other' &&
                      (Boolean(selectedMedia.lastWatchedAt) ||
                        Boolean(selectedMedia.watchedWithoutDate) ||
                        selectedMedia.watchedMinutes > 0 ||
                        selectedMedia.episodesWatchedCount > 0 ||
                        (selectedMedia.watchedExternalSeasons?.length ?? 0) > 0) && (
                        <button
                          type="button"
                          onClick={() => requestMarkWatchedState(selectedMedia.id, 'item', false)}
                          className="px-3 py-2 rounded-lg bg-[#0B0E14] border border-slate-700 hover:border-amber-400/60 text-slate-200 hover:text-amber-300 text-xs font-medium flex items-center gap-1.5 transition-colors max-w-full whitespace-normal text-left sm:whitespace-nowrap"
                          title={
                            selectedMedia.kind === 'series'
                              ? 'Alle Folgen dieser Serie als ungesehen markieren'
                              : 'Als ungesehen markieren'
                          }
                        >
                          <EyeOff className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>
                            {selectedMedia.kind === 'series'
                              ? 'Serie als ungesehen'
                              : 'Als ungesehen'}
                          </span>
                        </button>
                      )}

                    {selectedMedia.kind !== 'image' &&
                      selectedMedia.kind !== 'other' &&
                      (selectedMedia.kind === 'series'
                        ? selectedMedia.episodes?.some((ep) => !ep.watched) ??
                          selectedMedia.episodesWatchedCount < (selectedMedia.totalEpisodes ?? 0)
                        : !selectedMedia.watchedWithoutDate &&
                          selectedMedia.watchedMinutes <
                            Math.max(1, (selectedMedia.totalDurationMinutes || 90) * 0.95)) && (
                        <button
                          type="button"
                          onClick={() => requestMarkWatchedState(selectedMedia.id, 'item', true)}
                          className="px-3 py-2 rounded-lg bg-[#0B0E14] border border-slate-700 hover:border-emerald-400/60 text-slate-200 hover:text-emerald-300 text-xs font-medium flex items-center gap-1.5 transition-colors max-w-full whitespace-normal text-left sm:whitespace-nowrap"
                          title={
                            selectedMedia.kind === 'series'
                              ? 'Alle Folgen dieser Serie als gesehen markieren'
                              : 'Als gesehen markieren'
                          }
                        >
                          <Eye className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          <span>
                            {selectedMedia.kind === 'series'
                              ? 'Serie als gesehen'
                              : 'Als gesehen'}
                          </span>
                        </button>
                      )}

                    {selectedMedia.kind !== 'image' && selectedMedia.kind !== 'other' && (
                      <>
                        {onPrependPlayNext && (
                          <button
                            type="button"
                            onClick={() => {
                              onPrependPlayNext(selectedMedia);
                              setRecentlyNextKey(selectedMedia.id);
                              window.setTimeout(() => {
                                setRecentlyNextKey((cur) => (cur === selectedMedia.id ? null : cur));
                              }, 1500);
                            }}
                            className="px-3 py-2 rounded-lg bg-[#0B0E14] border border-slate-700 hover:border-amber-400/60 text-slate-200 hover:text-white text-xs font-medium flex items-center gap-1.5 transition-colors max-w-full whitespace-normal text-left sm:whitespace-nowrap"
                          >
                            {recentlyNextKey === selectedMedia.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            ) : (
                              <SkipForward className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            )}
                            <span>
                              {recentlyNextKey === selectedMedia.id
                                ? 'Als Nächstes eingereiht'
                                : 'Als Nächstes'}
                            </span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => triggerQueueAdd(selectedMedia)}
                          className="px-3 py-2 rounded-lg bg-[#0B0E14] border border-slate-700 hover:border-amber-400/60 text-slate-200 hover:text-white text-xs font-medium flex items-center gap-1.5 transition-colors max-w-full whitespace-normal text-left sm:whitespace-nowrap"
                        >
                          {recentlyQueuedKey === selectedMedia.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          ) : (
                            <ListPlus className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          )}
                          <span>
                            {recentlyQueuedKey === selectedMedia.id
                              ? 'Hinzugefügt'
                              : 'In Warteschlange'}
                          </span>
                        </button>
                      </>
                    )}

                    {selectedMedia.kind === 'music' && onAddTrackToMusicPlaylist && musicPlaylists.length > 0 && (
                      <select
                        aria-label="Titel zu Musik-Playlist hinzufügen"
                        defaultValue=""
                        onChange={(e) => {
                          const pid = e.target.value;
                          if (!pid) return;
                          void onAddTrackToMusicPlaylist(pid, selectedMedia.id);
                          setPlaylistFeedback(`„${selectedMedia.title}“ zur Playlist hinzugefügt.`);
                          e.currentTarget.value = '';
                        }}
                        className="min-h-[36px] bg-[#0B0E14] border border-slate-700 hover:border-amber-400/60 rounded-lg px-2.5 py-1.5 text-xs text-amber-300 font-medium"
                      >
                        <option value="">+ Zu Musik-Playlist…</option>
                        {musicPlaylists.map((pl) => (
                          <option key={pl.id} value={pl.id}>
                            {pl.name}
                          </option>
                        ))}
                      </select>
                    )}

                    {selectedMedia.kind === 'image' && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedMediaId(null);
                          onPlayItem(selectedMedia);
                        }}
                        className="px-3 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition-colors"
                      >
                        <ZoomIn className="w-3.5 h-3.5" />
                        <span>Vollbild (Zoom &amp; Drehen)</span>
                      </button>
                    )}

                    {selectedMedia.kind === 'image' && onToggleFavoritePhoto && (
                      <button
                        type="button"
                        onClick={() => onToggleFavoritePhoto(selectedMedia.id)}
                        aria-pressed={favoritePhotoSet.has(selectedMedia.id)}
                        className={`px-3 py-2 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors ${
                          favoritePhotoSet.has(selectedMedia.id)
                            ? 'bg-amber-400/20 border-amber-400 text-amber-300 hover:bg-amber-400/30'
                            : 'bg-[#0B0E14] border-slate-700 text-slate-200 hover:border-amber-400/60 hover:text-white'
                        }`}
                      >
                        <Star
                          className={`w-3.5 h-3.5 shrink-0 ${
                            favoritePhotoSet.has(selectedMedia.id) ? 'fill-current text-amber-400' : ''
                          }`}
                        />
                        <span>
                          {favoritePhotoSet.has(selectedMedia.id)
                            ? 'Bestes Bild (Favorit)'
                            : 'Als Favorit markieren'}
                        </span>
                      </button>
                    )}

                    {selectedMedia.kind === 'image' && onStartPhotoSlideshow && (
                      <button
                        type="button"
                        onClick={() => {
                          const targetList = activeMemoryAlbum
                            ? activeMemoryAlbum.photos
                            : activePhotoAlbum
                              ? activePhotoAlbum.photos
                              : photoFilterFavoritesOnly
                                ? favoritePhotos
                                : images;
                          const idx = targetList.findIndex((img) => img.id === selectedMedia.id);
                          const albName =
                            activeMemoryAlbum?.title ??
                            activePhotoAlbum?.name ??
                            (photoFilterFavoritesOnly
                              ? 'Beste Bilder (Favoriten)'
                              : extractPhotoAlbumFolder(selectedMedia).albumName);
                          setSelectedMediaId(null);
                          onStartPhotoSlideshow(
                            targetList.length > 0 ? targetList : [selectedMedia],
                            Math.max(0, idx),
                            albName,
                            resolveCoupledSoundtrackId(albName) || null
                          );
                        }}
                        className="px-3 py-2 rounded-lg bg-[#0B0E14] border border-amber-400/50 hover:bg-amber-400/15 text-amber-300 text-xs font-medium flex items-center gap-1.5 transition-colors"
                      >
                        <Images className="w-3.5 h-3.5" />
                        <span>Diashow ab hier</span>
                      </button>
                    )}

                      <button
                        type="button"
                        onClick={() => onToggleWatchlist(selectedMedia.id)}
                        aria-pressed={Boolean(selectedMedia.inWatchlist)}
                        className={`px-3 py-2 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors max-w-full whitespace-normal text-left sm:whitespace-nowrap ${
                          selectedMedia.inWatchlist
                            ? 'bg-amber-400/15 border-amber-400/60 text-amber-300 hover:bg-amber-400/25'
                            : 'bg-[#0B0E14] border-slate-700 text-slate-200 hover:border-amber-400/60 hover:text-white'
                        }`}
                      >
                        <Bookmark
                          className={`w-3.5 h-3.5 shrink-0 ${selectedMedia.inWatchlist ? 'fill-current text-amber-400' : ''}`}
                        />
                        <span>
                          {selectedMedia.inWatchlist ? 'Auf Watchlist' : 'Zur Watchlist'}
                        </span>
                      </button>

                    {(() => {
                      const targetEpisodeForMain =
                        selectedMedia.kind === 'series' && selectedMedia.episodes?.length
                          ? (selectedMedia.episodes.find(
                              (ep) =>
                                ep.season === selectedMedia.currentEpisode?.season &&
                                ep.episode === selectedMedia.currentEpisode?.episode
                            ) ?? selectedMedia.episodes[0])
                          : undefined;
                      const mainOfflineKey = makeOfflineDownloadKey(
                        selectedMedia.id,
                        targetEpisodeForMain
                      );
                      const mainOfflineEntry = offlineDownloads[mainOfflineKey];
                      const mainOfflineProgress = offlineProgressMap[mainOfflineKey];
                      const isDownloadingMain = mainOfflineProgress?.status === 'downloading';

                      if (!onDownloadOffline) return null;

                      if (isDownloadingMain) {
                        return (
                          <button
                            type="button"
                            disabled
                            className="px-3 py-2 rounded-lg bg-sky-500/15 border border-sky-400/50 text-sky-200 text-xs font-medium flex items-center gap-1.5 max-w-full whitespace-normal text-left sm:whitespace-nowrap tabular-nums"
                          >
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400 shrink-0" />
                            <span>
                              Lädt
                              {typeof mainOfflineProgress.percent === 'number'
                                ? ` ${mainOfflineProgress.percent}%`
                                : mainOfflineProgress.loadedBytes > 0
                                  ? ` (${formatOfflineBytes(mainOfflineProgress.loadedBytes)})`
                                  : '…'}
                            </span>
                          </button>
                        );
                      }

                      if (mainOfflineEntry) {
                        return (
                          <div className="inline-flex flex-wrap items-center gap-1 max-w-full">
                            <button
                              type="button"
                              onClick={() => {
                                const target = selectedMedia;
                                setSelectedMediaId(null);
                                if (onPlayOffline) {
                                  onPlayOffline(target, targetEpisodeForMain);
                                } else {
                                  onPlayItem(target, targetEpisodeForMain);
                                }
                              }}
                              className="px-3 py-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/50 text-emerald-200 text-xs font-semibold flex items-center gap-1.5 transition-colors max-w-full whitespace-normal text-left sm:whitespace-nowrap"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                              <span>
                                {selectedMedia.kind === 'series'
                                  ? 'Folge offline ansehen'
                                  : 'Offline ansehen'}
                              </span>
                            </button>
                            {onDeleteOffline && (
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteOffline(mainOfflineKey);
                                  setOfflineDeleteInfo(
                                    'Titel wurde nur aus deiner eigenen Ansicht entfernt – die Datei auf dem NAS bleibt erhalten.'
                                  );
                                }}
                                title="Titel nur aus deiner eigenen Ansicht löschen (Datei auf dem NAS bleibt erhalten)"
                                aria-label="Titel nur aus eigener Ansicht löschen (nicht auf dem NAS)"
                                className="p-2 rounded-lg bg-[#0B0E14] hover:bg-rose-950/70 border border-slate-700 hover:border-rose-500/50 text-slate-400 hover:text-rose-300 transition-colors shrink-0"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        );
                      }

                      return (
                        <button
                          type="button"
                          onClick={() => onDownloadOffline(selectedMedia, targetEpisodeForMain)}
                          className="px-3 py-2 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 hover:border-sky-400/60 text-slate-200 hover:text-sky-200 text-xs font-medium flex items-center gap-1.5 transition-colors max-w-full whitespace-normal text-left sm:whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                          <span>
                            {selectedMedia.kind === 'series'
                              ? 'Aktuelle Folge offline speichern'
                              : 'Für offline speichern'}
                          </span>
                        </button>
                      );
                    })()}

                    {selectedMedia.kind === 'movie' && onReportMediaError && (
                      <button
                        type="button"
                        onClick={() => openErrorReportDialog(selectedMedia)}
                        title="Fehler zu diesem Film melden"
                        className="px-3 py-2 rounded-lg bg-[#0B0E14] hover:bg-rose-950/60 border border-slate-700 hover:border-rose-500/60 text-slate-200 hover:text-rose-200 text-xs font-medium flex items-center gap-1.5 transition-colors max-w-full whitespace-normal text-left sm:whitespace-nowrap"
                      >
                        <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                        <span>Fehler</span>
                      </button>
                    )}

                    {(selectedMedia.kind === 'movie' ||
                      selectedMedia.kind === 'series' ||
                      selectedMedia.kind === 'video') && (
                      <button
                        type="button"
                        onClick={() => void handleOpenTrailerForMedia(selectedMedia)}
                        className="px-3 py-2 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 hover:border-amber-400/70 text-slate-100 hover:text-amber-300 text-xs font-medium flex items-center gap-1.5 transition-colors max-w-full whitespace-normal text-left sm:whitespace-nowrap"
                      >
                        <PlayCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span>Trailer ansehen</span>
                      </button>
                    )}

                    <button
                      type="button"
                      data-tv-detail-play="true"
                      onClick={() => {
                        const target = selectedMedia;
                        setSelectedMediaId(null);
                        onPlayItem(target);
                      }}
                      className={`${
                        displayInfo.isTv
                          ? 'min-h-[46px] px-5 py-2.5 text-sm'
                          : 'px-4 py-2 text-xs'
                      } rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold flex items-center gap-2 max-w-full whitespace-normal text-left sm:whitespace-nowrap`}
                    >
                      <Play className="w-3.5 h-3.5 fill-current shrink-0" />
                      <span>
                        {selectedMedia.kind === 'series'
                          ? 'Aktuelle Folge fortsetzen'
                          : selectedMedia.kind === 'music'
                            ? audioPlayerMode === 'external'
                              ? 'Im externen Player öffnen'
                              : 'Musik abspielen'
                            : selectedMedia.kind === 'video'
                              ? 'Video abspielen'
                              : selectedMedia.kind === 'image'
                                ? 'Bild im Player ansehen'
                                : selectedMedia.kind === 'other'
                                  ? 'Dokument im Player öffnen'
                                  : 'Film abspielen'}
                      </span>
                    </button>
                  </div>
                </div>
                {(() => {
                  const targetEpisodeForMain =
                    selectedMedia.kind === 'series' && selectedMedia.episodes?.length
                      ? (selectedMedia.episodes.find(
                          (ep) =>
                            ep.season === selectedMedia.currentEpisode?.season &&
                            ep.episode === selectedMedia.currentEpisode?.episode
                        ) ?? selectedMedia.episodes[0])
                      : undefined;
                  const mainKey = makeOfflineDownloadKey(selectedMedia.id, targetEpisodeForMain);
                  if (!offlineDownloads[mainKey] || !onDeleteOffline) return null;
                  return (
                    <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
                      <Info className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                      <span>
                        Info: Der Lösch-Button entfernt den Titel nur aus deiner eigenen Ansicht – nicht auf dem NAS.
                      </span>
                    </p>
                  );
                })()}
                {offlineDeleteInfo && (
                  <div
                    role="status"
                    className="text-xs text-sky-200 bg-sky-950/40 border border-sky-500/40 rounded-lg px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <span className="flex items-center gap-1.5">
                      <Info className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                      <span>{offlineDeleteInfo}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setOfflineDeleteInfo(null)}
                      aria-label="Info schließen"
                      className="text-sky-300 hover:text-white shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
                {errorReportFeedback && (
                  <div
                    role="status"
                    className="text-xs text-emerald-200 bg-emerald-950/40 border border-emerald-500/40 rounded-lg px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <span className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span>{errorReportFeedback}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setErrorReportFeedback(null)}
                      aria-label="Hinweis schließen"
                      className="text-emerald-300 hover:text-white shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
                {(() => {
                  const targetEpisodeForMain =
                    selectedMedia.kind === 'series' && selectedMedia.episodes?.length
                      ? (selectedMedia.episodes.find(
                          (ep) =>
                            ep.season === selectedMedia.currentEpisode?.season &&
                            ep.episode === selectedMedia.currentEpisode?.episode
                        ) ?? selectedMedia.episodes[0])
                      : undefined;
                  const mainKey = makeOfflineDownloadKey(selectedMedia.id, targetEpisodeForMain);
                  const errProg = offlineProgressMap[mainKey];
                  if (errProg?.status === 'error' && errProg.error) {
                    return (
                      <p className="text-xs text-rose-300 bg-rose-950/50 border border-rose-800/60 rounded-lg px-3 py-2">
                        Offline-Download fehlgeschlagen: {errProg.error}
                      </p>
                    );
                  }
                  return null;
                })()}
              </div>
            </div>

            {/* Folgen-Liste für Serien auf dem NAS + Nicht verfügbare Staffeln (Design 4: rechte Spalte) */}
            {selectedMedia.kind === 'series' ? (
              <div
                className={
                  isDesign4 || isDesign5
                    ? 'lg:col-span-7 lg:h-full lg:overflow-y-auto p-3.5 sm:p-6 space-y-6 min-w-0 max-w-full'
                    : 'p-3.5 sm:p-6 space-y-6 min-w-0 max-w-full'
                }
              >
                {(selectedMedia.episodes?.length ?? 0) > 0 && (() => {
                  const activeSeasonEpisodes = (selectedMedia.episodes ?? [])
                    .filter((ep) => ep.season === activeSeason)
                    .sort((a, b) => a.episode - b.episode);
                  const activeSeasonHasUnwatched = activeSeasonEpisodes.some((ep) => !ep.watched);
                  const activeSeasonHasWatched = activeSeasonEpisodes.some((ep) => ep.watched);
                  const activeSeasonMissingMeta = missingSeasons.find(
                    (ms) => ms.season === activeSeason
                  );
                  const firstUnwatchedInSeason = activeSeasonEpisodes.find((ep) => !ep.watched);
                  const currentUnwatchedInSeason = activeSeasonEpisodes.find(
                    (ep) =>
                      !ep.watched &&
                      selectedMedia.currentEpisode?.season === ep.season &&
                      selectedMedia.currentEpisode?.episode === ep.episode
                  );
                  const currentMatchInSeason = activeSeasonEpisodes.find(
                    (ep) =>
                      selectedMedia.currentEpisode?.season === ep.season &&
                      selectedMedia.currentEpisode?.episode === ep.episode
                  );
                  const defaultFocusEpisode =
                    firstUnwatchedInSeason ??
                    currentUnwatchedInSeason ??
                    currentMatchInSeason ??
                    activeSeasonEpisodes[0];
                  return (
                    <div data-tv-episodes-section="true" className="space-y-4 min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-3 min-w-0">
                        <div className="flex flex-wrap items-center gap-2.5 min-w-0 max-w-full">
                          <h4 className="font-display text-sm font-semibold text-white">
                            Verfügbare Folgen auf dem NAS
                          </h4>
                          {activeSeasonEpisodes.length > 0 && activeSeasonHasUnwatched && (
                            <button
                              type="button"
                              onClick={() =>
                                requestMarkWatchedState(
                                  selectedMedia.id,
                                  'season',
                                  true,
                                  { season: activeSeason, episode: 0 },
                                  {
                                    season: activeSeason,
                                    episodeCount: activeSeasonEpisodes.length,
                                    runtimeMinutes:
                                      activeSeasonEpisodes[0]?.durationMinutes ??
                                      selectedMedia.totalDurationMinutes,
                                    releaseDate: activeSeasonMissingMeta?.premiereDate ?? null,
                                    seasonTitle: `Staffel ${activeSeason}`,
                                  }
                                )
                              }
                              className="px-3 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 hover:border-emerald-400/60 text-xs font-medium text-slate-200 hover:text-emerald-300 flex items-center gap-1.5 transition-colors max-w-full whitespace-normal text-left sm:whitespace-nowrap"
                            >
                              <Eye className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                              <span>Staffel {activeSeason} als gesehen</span>
                            </button>
                          )}
                          {activeSeasonEpisodes.length > 0 && activeSeasonHasWatched && (
                            <button
                              type="button"
                              onClick={() =>
                                requestMarkWatchedState(
                                  selectedMedia.id,
                                  'season',
                                  false,
                                  { season: activeSeason, episode: 0 },
                                  {
                                    season: activeSeason,
                                    episodeCount: activeSeasonEpisodes.length,
                                    runtimeMinutes:
                                      activeSeasonEpisodes[0]?.durationMinutes ??
                                      selectedMedia.totalDurationMinutes,
                                    seasonTitle: `Staffel ${activeSeason}`,
                                  }
                                )
                              }
                              className="px-3 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 hover:border-amber-400/60 text-xs font-medium text-slate-300 hover:text-amber-300 flex items-center gap-1.5 transition-colors max-w-full whitespace-normal text-left sm:whitespace-nowrap"
                            >
                              <EyeOff className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span>Staffel {activeSeason} als ungesehen</span>
                            </button>
                          )}
                          {onDownloadSeasonOffline && (
                            <button
                              type="button"
                              onClick={() => onDownloadSeasonOffline(selectedMedia, activeSeason)}
                              className="px-3 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 hover:border-sky-400/60 text-xs font-medium text-sky-200 flex items-center gap-1.5 transition-colors max-w-full whitespace-normal text-left sm:whitespace-nowrap"
                            >
                              <Download className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                              <span>Staffel {activeSeason} offline laden</span>
                            </button>
                          )}
                        </div>
                        {availableSeasons.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#0B0E14] border border-slate-800 rounded-lg max-w-full">
                            {availableSeasons.map((seasonNum) => {
                              const sEps = (selectedMedia.episodes ?? []).filter(
                                (e) => e.season === seasonNum
                              );
                              const seasonAllWatched =
                                sEps.length > 0 && sEps.every((e) => Boolean(e.watched));
                              return (
                                <button
                                  key={seasonNum}
                                  type="button"
                                  onClick={() => setActiveSeason(seasonNum)}
                                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
                                    activeSeason === seasonNum
                                      ? 'bg-amber-400 text-slate-950 font-semibold'
                                      : 'text-slate-400 hover:text-white'
                                  }`}
                                >
                                  <span>Staffel {seasonNum}</span>
                                  {seasonAllWatched && (
                                    <CheckCircle2
                                      className={`w-3 h-3 shrink-0 ${
                                        activeSeason === seasonNum
                                          ? 'text-slate-950'
                                          : 'text-emerald-400'
                                      }`}
                                    />
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                <div className="divide-y divide-slate-800/80 rounded-xl border border-slate-800/80 bg-[#0B0E14] overflow-hidden">
                  {activeSeasonEpisodes
                    .map((ep) => {
                      const isCurrent =
                        selectedMedia.currentEpisode?.season === ep.season &&
                        selectedMedia.currentEpisode?.episode === ep.episode;
                      const isDefaultFocusEpisode =
                        defaultFocusEpisode?.season === ep.season &&
                        defaultFocusEpisode?.episode === ep.episode;
                      const stillSrc = ep.screenshotUrl ?? resolveEffectiveMediaCoverUrl(selectedMedia);
                      const epDownloadKey = makeOfflineDownloadKey(selectedMedia.id, ep);
                      const epOfflineEntry = offlineDownloads[epDownloadKey];
                      const epOfflineProgress = offlineProgressMap[epDownloadKey];
                      const epProgressPct = getSeriesEpisodeProgressPct(selectedMedia, ep);
                      return (
                        <div
                          key={`S${ep.season}E${ep.episode}`}
                          className={`p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition-colors min-w-0 ${
                            isDesign4
                              ? 'mc-d4-episode-row'
                              : 'hover:bg-slate-900/50'
                          }`}
                        >
                          <div className="flex flex-col sm:flex-row gap-3.5 sm:gap-4 min-w-0 flex-1">
                            {/* 16:9 Episoden-Screenshot */}
                            <button
                              type="button"
                              onClick={() => {
                                const target = selectedMedia;
                                setSelectedMediaId(null);
                                onPlayItem(target, ep);
                              }}
                              aria-label={`S${String(ep.season).padStart(2, '0')}E${String(
                                ep.episode
                              ).padStart(2, '0')} ${ep.title} abspielen`}
                              className="group/still relative w-full sm:w-44 aspect-video rounded-lg overflow-hidden border border-slate-800 bg-slate-900 shrink-0 focus:outline-none focus:ring-2 focus:ring-amber-400/60"
                            >
                              <img
                                src={stillSrc}
                                alt={`${selectedMedia.title} – S${String(ep.season).padStart(
                                  2,
                                  '0'
                                )}E${String(ep.episode).padStart(2, '0')} ${ep.title}`}
                                referrerPolicy="no-referrer"
                                loading="eager"
                                decoding="async"
                                onLoad={handleRetainedCoverLoad}
                                className="w-full h-full object-cover group-hover/still:scale-105 transition-transform duration-300"
                              />
                              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent flex items-center justify-center">
                                <span className="w-9 h-9 rounded-full bg-amber-400/90 text-slate-950 flex items-center justify-center opacity-0 group-hover/still:opacity-100 transition-opacity shadow-md">
                                  <Play className="w-4 h-4 fill-current ml-0.5" />
                                </span>
                              </div>
                              <span className="absolute bottom-1.5 left-2 font-mono text-[10px] font-semibold text-white bg-black/70 px-1.5 py-0.5 rounded tabular-nums">
                                S{String(ep.season).padStart(2, '0')}E
                                {String(ep.episode).padStart(2, '0')}
                              </span>
                              {isDesign4 && epProgressPct > 0 && (
                                <div className="absolute bottom-0 inset-x-0 h-1.5 bg-[#090714]/85">
                                  <div
                                    className="h-full"
                                    style={{
                                      width: `${epProgressPct}%`,
                                      backgroundColor:
                                        epProgressPct >= 100
                                          ? 'var(--mc-d4-watched)'
                                          : 'var(--mc-d4-accent)',
                                    }}
                                  />
                                </div>
                              )}
                            </button>

                            {/* Titel, Status & Kurzinformation */}
                            <div className="min-w-0 flex-1 space-y-1.5">
                              <div className="flex flex-wrap items-center gap-2 min-w-0">
                                <span className="font-mono text-xs font-semibold text-amber-400 tabular-nums shrink-0">
                                  S{String(ep.season).padStart(2, '0')}E
                                  {String(ep.episode).padStart(2, '0')}
                                </span>
                                <span className="text-sm font-semibold text-white break-words [overflow-wrap:anywhere]">
                                  {ep.title}
                                </span>
                                {ep.watched && (
                                  <span
                                    title="Bereits auf NAS gesehen"
                                    className={
                                      isDesign4
                                        ? 'mc-d4-watched-pill inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold shrink-0'
                                        : 'inline-flex items-center gap-1 text-[11px] text-emerald-400 shrink-0'
                                    }
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    <span>Gesehen</span>
                                  </span>
                                )}
                                {isCurrent && !ep.watched && (
                                  <span className="text-[11px] text-amber-300 font-medium shrink-0">
                                    Aktuell
                                  </span>
                                )}
                                {epOfflineEntry && (
                                  <span className="text-[11px] text-sky-300 font-medium shrink-0">
                                    · Offline bereit
                                  </span>
                                )}
                              </div>
                              {isDesign4 && !ep.watched && epProgressPct > 0 && (
                                <div className="flex items-center gap-2 max-w-xs">
                                  <div className="flex-1 h-1.5 rounded-full bg-[#090714] overflow-hidden">
                                    <div
                                      className="h-full rounded-full"
                                      style={{
                                        width: `${epProgressPct}%`,
                                        backgroundColor: 'var(--mc-d4-accent)',
                                      }}
                                    />
                                  </div>
                                  <span className="text-[11px] font-mono text-[#B3B0CC] tabular-nums">
                                    {epProgressPct}%
                                  </span>
                                </div>
                              )}

                              {(() => {
                                const cleanEpSummary = getCleanEpisodeSummary(ep.summary);
                                return cleanEpSummary ? (
                                  <p className="text-xs text-slate-300 leading-relaxed line-clamp-2 break-words [overflow-wrap:anywhere]">
                                    {cleanEpSummary}
                                  </p>
                                ) : null;
                              })()}

                              <p className="text-[11px] font-mono text-slate-500 truncate min-w-0 max-w-full block tabular-nums">
                                {ep.durationMinutes} Min. · {ep.fileSize} · {ep.nasPath}
                              </p>
                              {epOfflineProgress?.status === 'error' && epOfflineProgress.error && (
                                <p className="text-[11px] text-rose-300 break-words">{epOfflineProgress.error}</p>
                              )}
                            </div>
                          </div>

                          {/* Aktionen pro Folge */}
                          <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full lg:shrink-0 self-start lg:self-center">
                            <button
                              type="button"
                              onClick={() =>
                                requestMarkWatchedState(selectedMedia.id, 'episode', !ep.watched, {
                                  season: ep.season,
                                  episode: ep.episode,
                                })
                              }
                              title={
                                ep.watched
                                  ? 'Folge als ungesehen markieren'
                                  : 'Folge als gesehen markieren'
                              }
                              className={`px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                                ep.watched
                                  ? 'bg-[#121722] hover:bg-slate-800 border-slate-700 text-slate-300 hover:text-amber-300'
                                  : 'bg-[#121722] hover:bg-slate-800 border-slate-700 text-slate-200 hover:text-emerald-300'
                              }`}
                            >
                              {ep.watched ? (
                                <>
                                  <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                                  <span>Als ungesehen</span>
                                </>
                              ) : (
                                <>
                                  <Eye className="w-3.5 h-3.5 text-emerald-400" />
                                  <span>Als gesehen</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => triggerQueueAdd(selectedMedia, ep)}
                              title="Folge zur Warteschlange hinzufügen"
                              className="px-3 py-1.5 rounded-lg bg-[#121722] hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap"
                            >
                              {recentlyQueuedKey ===
                              `${selectedMedia.id}-S${ep.season}E${ep.episode}` ? (
                                <Check className="w-3.5 h-3.5 text-emerald-400" />
                              ) : (
                                <ListPlus className="w-3.5 h-3.5 text-amber-400" />
                              )}
                              <span>
                                {recentlyQueuedKey ===
                                `${selectedMedia.id}-S${ep.season}E${ep.episode}`
                                  ? 'Hinzugefügt'
                                  : '+ Warteschlange'}
                              </span>
                            </button>

                            {onDownloadOffline && (
                              epOfflineProgress?.status === 'downloading' ? (
                                <button
                                  type="button"
                                  disabled
                                  className="px-3 py-1.5 rounded-lg bg-sky-500/15 border border-sky-400/50 text-sky-200 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap tabular-nums"
                                >
                                  <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
                                  <span>
                                    Lädt
                                    {typeof epOfflineProgress.percent === 'number'
                                      ? ` ${epOfflineProgress.percent}%`
                                      : '…'}
                                  </span>
                                </button>
                              ) : epOfflineEntry ? (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const target = selectedMedia;
                                      setSelectedMediaId(null);
                                      if (onPlayOffline) {
                                        onPlayOffline(target, ep);
                                      } else {
                                        onPlayItem(target, ep);
                                      }
                                    }}
                                    className="px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/50 text-emerald-200 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                                    <span>Offline ansehen</span>
                                  </button>
                                  {onDeleteOffline && (
                                    <button
                                      type="button"
                                      onClick={() => onDeleteOffline(epDownloadKey)}
                                      title="Heruntergeladene Folge löschen"
                                      aria-label="Heruntergeladene Folge löschen"
                                      className="p-1.5 rounded-lg bg-[#121722] hover:bg-rose-950/70 border border-slate-700 hover:border-rose-500/50 text-slate-400 hover:text-rose-300 transition-colors"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => onDownloadOffline(selectedMedia, ep)}
                                  className="px-3 py-1.5 rounded-lg bg-[#121722] hover:bg-slate-800 border border-slate-700 hover:border-sky-400/60 text-slate-200 hover:text-sky-200 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap"
                                >
                                  <Download className="w-3.5 h-3.5 text-sky-400" />
                                  <span>Offline laden</span>
                                </button>
                              )
                            )}

                            {onReportMediaError && (
                              <button
                                type="button"
                                onClick={() => openErrorReportDialog(selectedMedia, ep)}
                                title={`Fehler zu S${String(ep.season).padStart(2, '0')}E${String(
                                  ep.episode
                                ).padStart(2, '0')} melden`}
                                className="px-3 py-1.5 rounded-lg bg-[#121722] hover:bg-rose-950/60 border border-slate-700 hover:border-rose-500/60 text-slate-200 hover:text-rose-200 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap"
                              >
                                <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
                                <span>Fehler</span>
                              </button>
                            )}

                            <button
                              type="button"
                              data-tv-episode-play="true"
                              data-tv-episode-default={isDefaultFocusEpisode ? 'true' : undefined}
                              onClick={() => {
                                const target = selectedMedia;
                                setSelectedMediaId(null);
                                onPlayItem(target, ep);
                              }}
                              className={`${
                                displayInfo.isTv ? 'min-h-[42px] px-4 py-2 text-sm' : 'px-3.5 py-1.5 text-xs'
                              } rounded-lg bg-[#121722] hover:bg-amber-400 focus:bg-amber-400 border border-slate-700 hover:border-amber-400 focus:border-amber-400 text-slate-200 hover:text-slate-950 focus:text-slate-950 font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap`}
                            >
                              <Play className="w-3.5 h-3.5 fill-current" />
                              <span>Folge abspielen</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
                    </div>
                  );
                })()}

                {/* Nicht verfügbare Folgen / Staffeln auf dem NAS */}
                <div className="pt-2 border-t border-slate-800/80 space-y-4 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-3 min-w-0">
                    <div className="space-y-0.5 min-w-0">
                      <h4 className="font-display text-sm font-semibold text-white flex items-center gap-2">
                        <span>Nicht verfügbare Folgen auf dem NAS</span>
                        {missingSeasonsLoading && (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400 shrink-0" />
                        )}
                      </h4>
                      <p className="text-[11px] text-slate-400">
                        Bereits erschienene Staffeln &amp; Episoden, die aktuell nicht auf deinem NAS gespeichert sind
                      </p>
                    </div>
                    {missingSeasons.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#0B0E14] border border-slate-800 rounded-lg max-w-full">
                        {missingSeasons.map((ms) => {
                          const extRec = selectedMedia.watchedExternalSeasons?.find(
                            (w) => w.season === ms.season
                          );
                          const nasEpsInSeason = (selectedMedia.episodes ?? []).filter(
                            (e) => e.season === ms.season
                          );
                          const isSeasonWatched = ms.isCompletelyMissingFromNas
                            ? Boolean(extRec)
                            : Boolean(extRec) &&
                              nasEpsInSeason.every((e) => Boolean(e.watched));
                          const isActive = activeMissingSeason === ms.season;
                          return (
                            <button
                              key={ms.season}
                              type="button"
                              onClick={() => setActiveMissingSeason(ms.season)}
                              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
                                isActive
                                  ? 'bg-amber-400 text-slate-950 font-semibold'
                                  : 'text-slate-400 hover:text-white'
                              }`}
                            >
                              <span>Staffel {ms.season}</span>
                              {isSeasonWatched && (
                                <CheckCircle2
                                  className={`w-3 h-3 shrink-0 ${
                                    isActive ? 'text-slate-950' : 'text-emerald-400'
                                  }`}
                                />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {missingSeasonsLoading && missingSeasons.length === 0 ? (
                    <AppSkeleton variant="list" count={2} reduceMotion={reduceMotion} />
                  ) : missingSeasons.length === 0 ? (
                    <div className="rounded-xl border border-slate-800/80 bg-[#0B0E14] px-4 py-3 text-xs text-slate-400">
                      Alle bereits erschienenen Staffeln und Folgen dieser Serie sind auf dem NAS vorhanden oder es liegen keine weiteren Release-Daten vor.
                    </div>
                  ) : (() => {
                    const curMissing =
                      missingSeasons.find((ms) => ms.season === activeMissingSeason) ??
                      missingSeasons[0];
                    if (!curMissing) return null;
                    const extRecord = selectedMedia.watchedExternalSeasons?.find(
                      (w) => w.season === curMissing.season
                    );
                    const nasEpsInSeason = (selectedMedia.episodes ?? []).filter(
                      (e) => e.season === curMissing.season
                    );
                    const isMissingSeasonWatched = curMissing.isCompletelyMissingFromNas
                      ? Boolean(extRecord)
                      : Boolean(extRecord) && nasEpsInSeason.every((e) => Boolean(e.watched));
                    const avgRuntime =
                      curMissing.episodes.find((e) => e.runtimeMinutes)?.runtimeMinutes ??
                      selectedMedia.totalDurationMinutes ??
                      42;

                    return (
                      <div className="space-y-3 min-w-0">
                        <div className="rounded-xl border border-slate-800/80 bg-[#0B0E14] p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3 min-w-0">
                          <div className="space-y-1 min-w-0 max-w-full">
                            <div className="flex flex-wrap items-center gap-2 min-w-0">
                              <span className="text-sm font-semibold text-white break-words">
                                {curMissing.name || `Staffel ${curMissing.season}`}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-slate-800/90 border border-slate-700 text-[11px] font-medium text-slate-300 max-w-full">
                                {curMissing.isCompletelyMissingFromNas
                                  ? 'Komplette Staffel nicht auf NAS'
                                  : `Teilweise nicht auf NAS · ${curMissing.missingEpisodeCount} Folgen fehlen`}
                              </span>
                              {isMissingSeasonWatched && (
                                <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400 font-medium">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>
                                    Gesehen
                                    {extRecord?.watchedAt
                                      ? ` (${new Date(extRecord.watchedAt).toLocaleDateString('de-DE')})`
                                      : extRecord?.watchedWithoutDate
                                        ? ' (ohne Datum)'
                                        : ''}
                                  </span>
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-400 tabular-nums">
                              {curMissing.premiereDate
                                ? `Erschienen: ${new Date(
                                    `${curMissing.premiereDate.slice(0, 10)}T12:00:00`
                                  ).toLocaleDateString('de-DE')}`
                                : 'Bereits erschienen'}{' '}
                              · {curMissing.missingEpisodeCount} nicht auf NAS
                              {curMissing.totalEpisodeCount > curMissing.missingEpisodeCount
                                ? ` (von ${curMissing.totalEpisodeCount} Folgen)`
                                : ' Folgen'}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              requestMarkWatchedState(
                                selectedMedia.id,
                                'season',
                                !isMissingSeasonWatched,
                                { season: curMissing.season, episode: 0 },
                                {
                                  season: curMissing.season,
                                  episodeCount: curMissing.totalEpisodeCount,
                                  runtimeMinutes: avgRuntime,
                                  releaseDate: curMissing.premiereDate,
                                  seasonTitle: curMissing.name || `Staffel ${curMissing.season}`,
                                }
                              )
                            }
                            className={`px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                              isMissingSeasonWatched
                                ? 'bg-[#121722] hover:bg-slate-800 border-slate-700 text-slate-300 hover:text-amber-300'
                                : 'bg-[#121722] hover:bg-slate-800 border-slate-700 text-slate-200 hover:text-emerald-300'
                            }`}
                          >
                            {isMissingSeasonWatched ? (
                              <>
                                <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                                <span>Staffel {curMissing.season} als ungesehen</span>
                              </>
                            ) : (
                              <>
                                <Eye className="w-3.5 h-3.5 text-emerald-400" />
                                <span>Staffel {curMissing.season} als gesehen</span>
                              </>
                            )}
                          </button>
                        </div>

                        {curMissing.episodes.length > 0 && (
                          <div className="divide-y divide-slate-800/80 rounded-xl border border-slate-800/80 bg-[#0B0E14] overflow-hidden">
                            {curMissing.episodes.map((ep) => (
                              <div
                                key={`missing-S${ep.season}E${ep.episode}`}
                                className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                              >
                                <div className="min-w-0 space-y-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-mono text-xs font-semibold text-amber-400 tabular-nums">
                                      S{String(ep.season).padStart(2, '0')}E
                                      {String(ep.episode).padStart(2, '0')}
                                    </span>
                                    <span className="text-sm font-semibold text-white">
                                      {ep.title}
                                    </span>
                                    <span className="px-2 py-0.5 rounded bg-slate-800/80 border border-slate-700/80 text-[10px] font-medium text-slate-300">
                                      Nicht auf NAS
                                    </span>
                                    {isMissingSeasonWatched && (
                                      <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400">
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                        <span>Gesehen</span>
                                      </span>
                                    )}
                                  </div>
                                  {ep.summary && (
                                    <p className="text-xs text-slate-400 leading-relaxed line-clamp-2">
                                      {ep.summary}
                                    </p>
                                  )}
                                </div>
                                <div className="text-[11px] font-mono text-slate-500 shrink-0 tabular-nums">
                                  {[
                                    ep.airdate
                                      ? new Date(`${ep.airdate.slice(0, 10)}T12:00:00`).toLocaleDateString('de-DE')
                                      : null,
                                    ep.runtimeMinutes ? `${ep.runtimeMinutes} Min.` : null,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ') || 'Bereits erschienen'}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              </div>
            ) : isDesign4 || isDesign5 ? (
              <div className="lg:col-span-7 lg:h-full lg:overflow-y-auto p-3.5 sm:p-6 space-y-5 min-w-0 max-w-full">
                <div
                  className={
                    isDesign5
                      ? 'rounded-[20px] bg-[var(--mc-d5-surface,#1A1630)] border border-[var(--mc-d5-border,#322B56)] p-4 sm:p-5 space-y-3'
                      : 'rounded-2xl bg-[#1A1630] border border-[#322B56] p-4 sm:p-5 space-y-3'
                  }
                >
                  <h4 className="font-display text-sm sm:text-base font-bold text-white">
                    Wiedergabe &amp; Medieninformationen
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="p-3 rounded-xl bg-[#0E0B1A] border border-[#322B56]">
                      <span className="text-[#B3B0CC] block">Typ &amp; Erscheinungsjahr</span>
                      <span className="text-white font-semibold tabular-nums">
                        {getMediaDetailBadge(selectedMedia.kind)} · {selectedMedia.year}
                      </span>
                    </div>
                    <div className="p-3 rounded-xl bg-[#0E0B1A] border border-[#322B56]">
                      <span className="text-[#B3B0CC] block">Laufzeit / Größe</span>
                      <span className="text-white font-semibold tabular-nums">
                        {selectedMedia.kind === 'image' || selectedMedia.kind === 'other'
                          ? selectedMedia.fileSize ?? selectedMedia.fileFormat ?? 'NAS-Datei'
                          : `${selectedMedia.totalDurationMinutes} Min.`}
                      </span>
                    </div>
                    <div className="p-3 rounded-xl bg-[#0E0B1A] border border-[#322B56]">
                      <span className="text-[#B3B0CC] block">Format / Codec</span>
                      <span className="text-white font-mono">{selectedMedia.codec}</span>
                    </div>
                    <div className="p-3 rounded-xl bg-[#0E0B1A] border border-[#322B56]">
                      <span className="text-[#B3B0CC] block">Fortschritt</span>
                      <span className="text-[var(--mc-d4-watched)] font-semibold tabular-nums">
                        {selectedMedia.watchedWithoutDate ||
                        (selectedMedia.totalDurationMinutes > 0 &&
                          selectedMedia.watchedMinutes >= selectedMedia.totalDurationMinutes * 0.95)
                          ? 'Gesehen (100 %)'
                          : selectedMedia.watchedMinutes > 0
                            ? `${selectedMedia.watchedMinutes} Min. angesehen`
                            : 'Noch nicht gestartet'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}
            </div>
            {(isDesign4 || isDesign5) && (
              <div
                className={`shrink-0 px-4 sm:px-6 py-2.5 border-t ${
                  isDesign5
                    ? 'border-[var(--mc-d5-border,#322B56)] bg-[var(--mc-d5-surface,#1A1630)]'
                    : 'border-[#322B56] bg-[#090714]'
                } flex flex-wrap items-center justify-between gap-3 text-xs text-[#B3B0CC]`}
              >
                <div className="flex flex-wrap items-center gap-4">
                  <span className="inline-flex items-center gap-2">
                    <kbd className="px-2 py-0.5 rounded-md bg-[#251F3D] border border-[var(--mc-d4-accent)]/45 text-white font-bold">
                      OK
                    </kbd>
                    <span>Auswählen / Abspielen</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedMediaId(null)}
                    className="inline-flex items-center gap-2 hover:text-white transition-colors"
                  >
                    <kbd className="px-2 py-0.5 rounded-md bg-[#251F3D] border border-[#322B56] text-white font-bold">
                      Zurück
                    </kbd>
                    <span>Schließen</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const btn =
                        detailScrollRef.current?.querySelector<HTMLButtonElement>(
                          '[data-tv-detail-play="true"]'
                        );
                      btn?.focus();
                    }}
                    className="inline-flex items-center gap-2 hover:text-white transition-colors"
                  >
                    <kbd className="px-2 py-0.5 rounded-md bg-[#251F3D] border border-[#322B56] text-white font-bold">
                      Menü
                    </kbd>
                    <span>Aktionen &amp; Optionen</span>
                  </button>
                </div>
                <span className="text-[11px] text-[#B3B0CC] hidden sm:inline">
                  D-Pad Navigation aktiv
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Dialogfenster: Wann wurde Film oder Serie als gesehen markiert? */}
      {watchDateTarget && (() => {
        const releaseInfo = resolveReleaseWatchInfo(
          watchDateTarget.item,
          watchDateTarget.episode,
          watchDateTarget.seasonMeta
        );
        const nowPreview = new Date().toLocaleString('de-DE', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        });
        const seasonLabel =
          watchDateTarget.scope === 'season' && watchDateTarget.seasonMeta
            ? `${watchDateTarget.seasonMeta.seasonTitle || `Staffel ${watchDateTarget.seasonMeta.season}`}${
                typeof watchDateTarget.seasonMeta.episodeCount === 'number' &&
                watchDateTarget.seasonMeta.episodeCount > 0
                  ? ` (${watchDateTarget.seasonMeta.episodeCount} Folgen)`
                  : ''
              }`
            : null;
        const epLabel =
          watchDateTarget.scope === 'episode' && watchDateTarget.episode
            ? `S${String(watchDateTarget.episode.season).padStart(2, '0')}E${String(
                watchDateTarget.episode.episode
              ).padStart(2, '0')}${
                watchDateTarget.episode.title ? ` · ${watchDateTarget.episode.title}` : ''
              }`
            : seasonLabel;

        return (
          <div
            className="fixed inset-0 z-[60] bg-black/80 flex items-center justify-center pl-[calc(0.5rem+var(--app-safe-left,0px))] pr-[calc(0.5rem+var(--app-safe-right,0px))] sm:pl-[calc(1rem+var(--app-safe-left,0px))] sm:pr-[calc(1rem+var(--app-safe-right,0px))] pt-[calc(0.75rem+var(--app-top-clearance,0px))] pb-[calc(0.75rem+var(--app-bottom-clearance,0px))] overflow-hidden"
            onClick={() => setWatchDateTarget(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="watch-date-dialog-title"
              className="w-full max-w-[min(28rem,calc(min(100vw,var(--app-vw,100vw))-1rem-var(--app-safe-left,0px)-var(--app-safe-right,0px)))] max-h-[calc(min(100dvh,var(--app-vh,100dvh))-1.5rem-var(--app-top-clearance,0px)-var(--app-bottom-clearance,0px))] bg-[#121722] border border-slate-700/85 rounded-2xl overflow-hidden shadow-2xl flex flex-col box-border"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="shrink-0 px-4 sm:px-5 py-3.5 border-b border-slate-800/80 bg-[#0F141E] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  {watchDateTarget.step === 'custom' && (
                    <button
                      type="button"
                      onClick={() => {
                        setCustomWatchError(null);
                        setWatchDateTarget((prev) =>
                          prev ? { ...prev, step: 'choose' } : null
                        );
                      }}
                      aria-label="Zurück zur Auswahl"
                      className="p-1.5 rounded-lg bg-[#0B0E14] border border-slate-800 text-slate-300 hover:text-white shrink-0 transition-colors"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                  )}
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-amber-400 truncate">
                      {watchDateTarget.step === 'choose'
                        ? 'Als gesehen markieren'
                        : 'Eigenes Datum & Uhrzeit'}
                    </p>
                    <h3
                      id="watch-date-dialog-title"
                      className="font-display text-base font-bold text-white truncate"
                    >
                      {watchDateTarget.item.title}
                    </h3>
                    {epLabel && (
                      <p className="text-[11px] font-mono text-slate-400 truncate tabular-nums">
                        {epLabel}
                      </p>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setWatchDateTarget(null)}
                  aria-label="Dialog schließen"
                  className="p-2 rounded-lg bg-[#0B0E14] border border-slate-800 text-slate-400 hover:text-white shrink-0 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {watchDateTarget.step === 'choose' ? (
                <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain p-4 sm:p-5 space-y-3">
                  <p className="text-xs text-slate-300">
                    Wann möchtest du{' '}
                    <span className="font-semibold text-white">
                      {watchDateTarget.scope === 'season' && watchDateTarget.seasonMeta
                        ? `Staffel ${watchDateTarget.seasonMeta.season}`
                        : epLabel
                          ? 'diese Folge'
                          : watchDateTarget.item.kind === 'series'
                            ? 'diese Serie'
                            : 'diesen Film'}
                    </span>{' '}
                    als gesehen markieren?
                  </p>

                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={handleConfirmWatchNow}
                      className="w-full min-h-[56px] p-3.5 rounded-xl bg-[#0B0E14] hover:bg-slate-900 border border-slate-800 hover:border-emerald-400/60 text-left flex items-center justify-between gap-3 transition-colors group"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0">
                          <Clock className="w-4 h-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-white group-hover:text-emerald-300 transition-colors">
                            Jetzt gesehen
                          </p>
                          <p className="text-xs font-mono text-slate-400 truncate tabular-nums">
                            {nowPreview} Uhr
                          </p>
                        </div>
                      </div>
                      <Check className="w-4 h-4 text-slate-500 group-hover:text-emerald-400 shrink-0 transition-colors" />
                    </button>

                    <button
                      type="button"
                      onClick={handleConfirmWatchAtRelease}
                      className="w-full min-h-[56px] p-3.5 rounded-xl bg-[#0B0E14] hover:bg-slate-900 border border-slate-800 hover:border-amber-400/60 text-left flex items-center justify-between gap-3 transition-colors group"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-9 h-9 rounded-lg bg-amber-400/15 border border-amber-400/30 text-amber-400 flex items-center justify-center shrink-0">
                          <CalendarDays className="w-4 h-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-white group-hover:text-amber-300 transition-colors">
                            Als Release gesehen
                          </p>
                          <p className="text-xs font-mono text-slate-400 truncate tabular-nums">
                            {releaseInfo.displayDate} · {releaseInfo.sourceHint}
                          </p>
                        </div>
                      </div>
                      <Check className="w-4 h-4 text-slate-500 group-hover:text-amber-400 shrink-0 transition-colors" />
                    </button>

                    <button
                      type="button"
                      onClick={handleConfirmWatchWithoutDate}
                      className="w-full min-h-[56px] p-3.5 rounded-xl bg-[#0B0E14] hover:bg-slate-900 border border-slate-800 hover:border-slate-500 text-left flex items-center justify-between gap-3 transition-colors group"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-9 h-9 rounded-lg bg-slate-700/35 border border-slate-600/40 text-slate-200 flex items-center justify-center shrink-0">
                          <Eye className="w-4 h-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-white group-hover:text-slate-100 transition-colors">
                            Ohne Datum gesehen
                          </p>
                          <p className="text-xs text-slate-400 truncate">
                            Als gesehen markieren ohne Datumseintrag
                          </p>
                        </div>
                      </div>
                      <Check className="w-4 h-4 text-slate-500 group-hover:text-slate-200 shrink-0 transition-colors" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setCustomWatchError(null);
                        setWatchDateTarget((prev) =>
                          prev ? { ...prev, step: 'custom' } : null
                        );
                      }}
                      className="w-full min-h-[56px] p-3.5 rounded-xl bg-[#0B0E14] hover:bg-slate-900 border border-slate-800 hover:border-sky-400/60 text-left flex items-center justify-between gap-3 transition-colors group"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-9 h-9 rounded-lg bg-sky-500/15 border border-sky-500/30 text-sky-400 flex items-center justify-center shrink-0">
                          <Calendar className="w-4 h-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-white group-hover:text-sky-300 transition-colors">
                            Eigenes Datum und Uhrzeit angeben
                          </p>
                          <p className="text-xs text-slate-400 truncate">
                            Datum &amp; Uhrzeit im Eingabefenster festlegen
                          </p>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-sky-400 shrink-0 transition-colors" />
                    </button>
                  </div>
                </div>
              ) : (
                <form
                  onSubmit={handleConfirmWatchCustomDate}
                  className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain p-4 sm:p-5 space-y-4"
                >
                  <p className="text-xs text-slate-300">
                    Gib das gewünschte Datum und die Uhrzeit für den Sehverlauf an.
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                    <label className="space-y-1.5 block min-w-0">
                      <span className="text-xs font-medium text-slate-300 block">Datum</span>
                      <input
                        type="date"
                        value={customWatchDate}
                        onChange={(e) => {
                          setCustomWatchDate(e.target.value);
                          setCustomWatchError(null);
                        }}
                        required
                        className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#0B0E14] border border-slate-700 text-sm text-white font-mono tabular-nums focus:outline-none focus:border-amber-400 [color-scheme:dark]"
                      />
                    </label>

                    <label className="space-y-1.5 block min-w-0">
                      <span className="text-xs font-medium text-slate-300 block">Uhrzeit</span>
                      <input
                        type="time"
                        value={customWatchTime}
                        onChange={(e) => {
                          setCustomWatchTime(e.target.value);
                          setCustomWatchError(null);
                        }}
                        className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#0B0E14] border border-slate-700 text-sm text-white font-mono tabular-nums focus:outline-none focus:border-amber-400 [color-scheme:dark]"
                      />
                    </label>
                  </div>

                  {customWatchError && (
                    <p className="text-xs text-rose-400 font-medium">{customWatchError}</p>
                  )}

                  <div className="space-y-2.5 pt-1">
                    <button
                      type="submit"
                      className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-normal text-center sm:whitespace-nowrap"
                    >
                      <Check className="w-4 h-4 shrink-0" />
                      <span>Mit Datum &amp; Uhrzeit als gesehen markieren</span>
                    </button>

                    <div className="flex items-center gap-2 text-[11px] text-slate-500">
                      <span className="h-px flex-1 bg-slate-800" />
                      <span>oder</span>
                      <span className="h-px flex-1 bg-slate-800" />
                    </div>

                    <button
                      type="button"
                      onClick={handleConfirmWatchWithoutDate}
                      className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 hover:border-emerald-400/60 text-slate-200 hover:text-emerald-300 text-xs sm:text-sm font-medium flex items-center justify-center gap-2 transition-colors whitespace-normal text-center sm:whitespace-nowrap"
                    >
                      <Eye className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>Ohne Datum als gesehen markieren</span>
                    </button>
                  </div>
                </form>
              )}

              <div className="shrink-0 px-4 sm:px-5 py-3 border-t border-slate-800/80 bg-[#0F141E] flex items-center justify-end gap-2">
                {watchDateTarget.step === 'custom' && (
                  <button
                    type="button"
                    onClick={() => {
                      setCustomWatchError(null);
                      setWatchDateTarget((prev) =>
                        prev ? { ...prev, step: 'choose' } : null
                      );
                    }}
                    className="min-h-[40px] px-3.5 py-2 rounded-lg bg-[#0B0E14] border border-slate-700 text-slate-300 hover:text-white text-xs font-medium transition-colors whitespace-nowrap"
                  >
                    Zurück
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setWatchDateTarget(null)}
                  className="min-h-[40px] px-3.5 py-2 rounded-lg bg-[#0B0E14] border border-slate-700 text-slate-300 hover:text-white text-xs font-medium transition-colors whitespace-nowrap"
                >
                  Abbrechen
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Fehlermeldung-Dialog für Filme & einzelne Serienfolgen */}
      {errorReportTarget && (
        <div
          className="fixed inset-0 z-[126] bg-black/80 backdrop-blur-sm flex items-center justify-center pl-[calc(0.5rem+var(--app-safe-left,0px))] pr-[calc(0.5rem+var(--app-safe-right,0px))] sm:pl-[calc(1rem+var(--app-safe-left,0px))] sm:pr-[calc(1rem+var(--app-safe-right,0px))] pt-[calc(0.5rem+var(--app-top-clearance,0px))] pb-[calc(0.5rem+var(--app-bottom-clearance,0px))] overflow-hidden"
          onClick={() => setErrorReportTarget(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="media-error-report-title"
            className="w-full max-w-[min(32rem,calc(min(100vw,var(--app-vw,100vw))-1rem-var(--app-safe-left,0px)-var(--app-safe-right,0px)))] max-h-[calc(min(100dvh,var(--app-vh,100dvh))-1rem-var(--app-top-clearance,0px)-var(--app-bottom-clearance,0px))] bg-[#121722] border border-rose-500/40 rounded-2xl shadow-2xl overflow-hidden flex flex-col box-border"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shrink-0 px-4 sm:px-5 py-3.5 border-b border-slate-800/80 bg-[#0F141E] flex items-center justify-between gap-3">
              <div className="min-w-0 flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-400 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-rose-300">
                    Fehlermeldung an den Admin
                  </p>
                  <h4
                    id="media-error-report-title"
                    className="font-display text-sm font-bold text-white truncate"
                  >
                    {errorReportTarget.item.title}
                    {errorReportTarget.episode
                      ? ` · S${String(errorReportTarget.episode.season).padStart(2, '0')}E${String(
                          errorReportTarget.episode.episode
                        ).padStart(2, '0')}${
                          errorReportTarget.episode.title
                            ? ` – ${errorReportTarget.episode.title}`
                            : ''
                        }`
                      : ''}
                  </h4>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setErrorReportTarget(null)}
                aria-label="Fehlermeldung schließen"
                className="p-2 rounded-lg bg-[#0B0E14] border border-slate-800 text-slate-400 hover:text-white shrink-0 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => void handleSubmitErrorReport(e)}
              className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain p-4 sm:p-5 space-y-4"
            >
              <div className="space-y-2">
                <p className="text-xs font-medium text-slate-300">
                  Welcher Fehler liegt vor?
                </p>
                <div className="space-y-2">
                  {MEDIA_ERROR_REASON_OPTIONS.map((opt) => {
                    const selected = errorReportReason === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {
                          setErrorReportReason(opt.id);
                          setErrorReportFormError(null);
                        }}
                        className={`w-full px-3.5 py-2.5 rounded-xl border text-left text-xs sm:text-sm font-medium flex items-center justify-between gap-2 transition-colors ${
                          selected
                            ? 'bg-rose-500/15 border-rose-400 text-white'
                            : 'bg-[#0B0E14] border-slate-800 text-slate-200 hover:border-slate-600'
                        }`}
                      >
                        <span>{opt.label}</span>
                        {selected && <CheckCircle2 className="w-4 h-4 text-rose-400 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {errorReportReason === 'other' && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="media-error-custom-input"
                      className="text-xs font-medium text-slate-300"
                    >
                      Fehlerbeschreibung
                    </label>
                    <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                      {errorReportCustomText.length}/300 Zeichen
                    </span>
                  </div>
                  <textarea
                    id="media-error-custom-input"
                    value={errorReportCustomText}
                    onChange={(e) => {
                      setErrorReportCustomText(e.target.value.slice(0, 300));
                      setErrorReportFormError(null);
                    }}
                    maxLength={300}
                    rows={3}
                    autoFocus
                    placeholder="Hier bitte Fehler eintragen"
                    className="w-full px-3 py-2.5 rounded-xl bg-[#0B0E14] border border-slate-700 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-rose-400 resize-none"
                  />
                </div>
              )}

              {errorReportFormError && (
                <p className="text-xs text-rose-400 font-medium">{errorReportFormError}</p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800/80">
                <button
                  type="button"
                  onClick={() => setErrorReportTarget(null)}
                  disabled={errorReportSubmitting}
                  className="min-h-[40px] px-3.5 py-2 rounded-lg bg-[#0B0E14] border border-slate-700 text-slate-300 hover:text-white text-xs font-medium transition-colors whitespace-nowrap"
                >
                  Abbrechen
                </button>
                <button
                  type="submit"
                  disabled={
                    errorReportSubmitting ||
                    !errorReportReason ||
                    (errorReportReason === 'other' && !errorReportCustomText.trim())
                  }
                  className="min-h-[40px] px-4 py-2 rounded-lg bg-rose-500 hover:bg-rose-400 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  {errorReportSubmitting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>
                    {errorReportSubmitting ? 'Sende Fehlermeldung…' : 'Fehlermeldung senden'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Offizieller TMDB-Trailer-Modal direkt in den Film-/Seriendetails */}
      {trailerModalOpen && trailerTargetMedia && (
        <div
          className="fixed inset-0 z-[130] bg-black/85 backdrop-blur-sm flex items-center justify-center pl-[calc(0.5rem+var(--app-safe-left,0px))] pr-[calc(0.5rem+var(--app-safe-right,0px))] sm:pl-[calc(1rem+var(--app-safe-left,0px))] sm:pr-[calc(1rem+var(--app-safe-right,0px))] pt-[calc(0.5rem+var(--app-top-clearance,0px))] pb-[calc(0.5rem+var(--app-bottom-clearance,0px))] overflow-hidden"
          onClick={() => setTrailerModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="tmdb-trailer-dialog-title"
            className="w-full max-w-[min(58rem,calc(min(100vw,var(--app-vw,100vw))-1rem-var(--app-safe-left,0px)-var(--app-safe-right,0px)))] max-h-[calc(min(100dvh,var(--app-vh,100dvh))-1rem-var(--app-top-clearance,0px)-var(--app-bottom-clearance,0px))] bg-[#121722] border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col box-border"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shrink-0 px-4 sm:px-5 py-3.5 border-b border-slate-800/80 bg-[#0F141E] flex items-center justify-between gap-3">
              <div className="min-w-0 flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-amber-400/15 border border-amber-400/40 text-amber-400 flex items-center justify-center shrink-0">
                  <PlayCircle className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-amber-300 truncate">
                    Offizielle Vorschau (TMDB)
                    {trailerList[activeTrailerIdx]
                      ? ` · ${trailerList[activeTrailerIdx].language} · ${trailerList[activeTrailerIdx].type}`
                      : ''}
                  </p>
                  <h4
                    id="tmdb-trailer-dialog-title"
                    className="font-display text-sm sm:text-base font-bold text-white truncate"
                  >
                    {trailerTargetMedia.title}
                  </h4>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const target = trailerTargetMedia;
                    setTrailerModalOpen(false);
                    setSelectedMediaId(null);
                    onPlayItem(target);
                  }}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <Play className="w-3.5 h-3.5 fill-current shrink-0" />
                  <span className="hidden sm:inline">
                    {trailerTargetMedia.kind === 'series' ? 'Serie starten' : 'Film starten'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setTrailerModalOpen(false)}
                  aria-label="Trailer schließen"
                  className="p-2 rounded-lg bg-[#0B0E14] border border-slate-800 text-slate-300 hover:text-white shrink-0 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4">
              {trailerLoading ? (
                <AppSkeleton variant="hero" reduceMotion={reduceMotion} className="aspect-video min-h-0" />
              ) : trailerError ? (
                <div className="aspect-video w-full rounded-xl bg-[#0B0E14] border border-slate-800 p-6 flex flex-col items-center justify-center text-center gap-3">
                  <Film className="w-8 h-8 text-slate-500" />
                  <p className="text-xs sm:text-sm text-slate-300 max-w-md">{trailerError}</p>
                </div>
              ) : (() => {
                const activeTrailer = trailerList[activeTrailerIdx] ?? trailerList[0];
                if (!activeTrailer || !/^[A-Za-z0-9_-]{6,20}$/.test(activeTrailer.key)) {
                  return null;
                }
                const safeEmbedSrc = `https://www.youtube-nocookie.com/embed/${activeTrailer.key}?autoplay=1&rel=0&modestbranding=1`;
                return (
                  <>
                    <div className="aspect-video w-full rounded-xl overflow-hidden bg-black border border-slate-800 shadow-xl">
                      <iframe
                        key={activeTrailer.key}
                        src={safeEmbedSrc}
                        title={`${trailerTargetMedia.title} – ${activeTrailer.name}`}
                        allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
                        allowFullScreen
                        referrerPolicy="strict-origin-when-cross-origin"
                        className="w-full h-full border-0"
                      />
                    </div>
                    {trailerList.length > 1 && (
                      <div className="flex flex-wrap items-center gap-2">
                        {trailerList.map((tr, idx) => (
                          <button
                            key={tr.id}
                            type="button"
                            onClick={() => setActiveTrailerIdx(idx)}
                            className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                              idx === activeTrailerIdx
                                ? 'bg-amber-400 border-amber-300 text-slate-950 font-semibold'
                                : 'bg-[#0B0E14] border-slate-700 text-slate-300 hover:border-amber-400/60 hover:text-white'
                            }`}
                          >
                            {tr.name} ({tr.language})
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const MediaLibraryView = React.memo(MediaLibraryViewComponent);
MediaLibraryView.displayName = 'MediaLibraryView';
