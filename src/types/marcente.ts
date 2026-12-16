import type { StreamingProviderDE } from '../data/germanProviders';

export type { StreamingProviderDE };

export type MediaKind = 'movie' | 'series' | 'image' | 'music' | 'video' | 'other';

export type SeriesProductionStatus = 'returning' | 'ended' | 'canceled';

export type FskLevel = 0 | 6 | 12 | 16 | 18;

export const FSK_LEVELS: FskLevel[] = [0, 6, 12, 16, 18];

export interface NasUser {
  id: string;
  username: string;
  displayName: string;
  role: 'admin' | 'family';
  fskLimit: FskLevel;
  hasNasWriteAccess?: boolean;
  createdAt: string;
  avatarColor: string;
  avatarUrl?: string | null;
}

export interface EpisodeInfo {
  season: number;
  episode: number;
  title: string;
  durationMinutes: number;
}

export interface NasSeriesEpisode {
  season: number;
  episode: number;
  title: string;
  summary: string;
  durationMinutes: number;
  nasPath: string;
  fileSize: string;
  watched: boolean;
  watchedAt?: string | null;
  watchedWithoutDate?: boolean;
  screenshotKey?: string;
  screenshotUrl?: string;
}

export interface EpisodeWatchRecord {
  season: number;
  episode: number;
  episodeTitle?: string;
  episodeSummary?: string;
  watchedMinutes: number;
  watchedSeconds?: number;
  watchedAt: string | null;
  watchedWithoutDate?: boolean;
  completed?: boolean;
  unwatched?: boolean;
  coverUrl?: string;
  updatedAt?: string;
}

export interface SeriesWatchedExternalSeason {
  season: number;
  episodeCount: number;
  watchedAt: string | null;
  watchedWithoutDate?: boolean;
}

export interface SeriesMissingEpisodeInfo {
  season: number;
  episode: number;
  title: string;
  airdate?: string | null;
  runtimeMinutes?: number;
  summary?: string;
}

export interface SeriesMissingSeasonInfo {
  season: number;
  name: string;
  premiereDate?: string | null;
  endDate?: string | null;
  totalEpisodeCount: number;
  missingEpisodeCount: number;
  isCompletelyMissingFromNas: boolean;
  episodes: SeriesMissingEpisodeInfo[];
  sourceLabel: string;
}

export interface PhotoExifInfo {
  dateTaken?: string;
  cameraMake?: string;
  cameraModel?: string;
  lensModel?: string;
  focalLengthMm?: number;
  apertureF?: number;
  exposureTime?: string;
  iso?: number;
  width?: number;
  height?: number;
  orientation?: number;
  albumName?: string;
  source?: 'exif' | 'nas' | 'header';
}

export interface LyricsCue {
  timeSec: number;
  text: string;
}

export interface MediaLyricsResponse {
  ok: boolean;
  source: 'lrc' | 'txt' | 'id3' | 'custom' | 'none';
  format: 'lrc' | 'txt' | 'none';
  rawText: string;
  cues: LyricsCue[];
  id3Artist?: string;
  id3Album?: string;
  id3Title?: string;
  replayGainDb?: number;
}

export interface WatchTogetherParticipant {
  clientId: string;
  username: string;
  displayName: string;
  isHost: boolean;
  joinedAt: string;
}

export interface WatchTogetherRoomState {
  roomCode: string;
  hostUsername: string;
  allowGuestControl: boolean;
  mediaId: string;
  mediaTitle: string;
  episodeSeason?: number;
  episodeNumber?: number;
  episodeTitle?: string;
  status: 'playing' | 'paused';
  positionSec: number;
  playbackRate: number;
  updatedAtMs: number;
  serverNowMs: number;
  participants: WatchTogetherParticipant[];
}

export interface NasMediaItem {
  id: string;
  tmdbId: number;
  title: string;
  kind: MediaKind;
  genre: string;
  year: number;
  coverUrl: string;
  synopsis: string;
  codec: string;
  audioTracks: string[];
  subtitles: string[];
  totalDurationMinutes: number;
  watchedMinutes: number;
  watchedSeconds?: number;
  episodesWatchedCount: number;
  totalEpisodes?: number;
  currentEpisode?: EpisodeInfo;
  episodes?: NasSeriesEpisode[];
  episodeWatches?: Record<string, EpisodeWatchRecord>;
  watchedExternalSeasons?: SeriesWatchedExternalSeason[];
  lastWatchedAt: string | null;
  addedAt?: string;
  nasPath: string;
  inWatchlist?: boolean;
  fileFormat?: string;
  fileSize?: string;
  fsk?: FskLevel;
  seriesStatus?: SeriesProductionStatus;
  seriesStatusDetail?: string;
  cast?: string[];
  studio?: string;
  productionCountry?: string;
  director?: string;
  moodTags?: string[];
  seasons?: string[];
  mediaUrl?: string;
  uploadedFileName?: string;
  uploadedMimeType?: string;
  uploadedByteSize?: number;
  customCoverUrl?: string;
  coverCandidates?: string[];
  manualKindLock?: boolean;
  releaseDate?: string;
  originalTitle?: string;
  watchedWithoutDate?: boolean;
  isOfflinePlayback?: boolean;
  userRating?: MediaStarRating | null;
  userRatedAt?: string | null;
  metadataUpdatedAt?: string;
  watchUpdatedAt?: string;
  tmdbVerified?: boolean;
  episodesEnrichedAt?: string;
  exif?: PhotoExifInfo;
  musicArtist?: string;
  musicAlbum?: string;
  replayGainDb?: number;
  introStartSec?: number;
  introEndSec?: number;
  creditsStartSec?: number;
}

export type MediaStarRating = 0 | 1 | 2 | 3;

export const STAR_RATING_WEIGHT_MULTIPLIERS: Record<MediaStarRating, number> = {
  0: 0,
  1: 1.1,
  2: 2.2,
  3: 3.5,
};

export function normalizeMediaStarRating(value: unknown): MediaStarRating | null {
  if (value === 0 || value === 1 || value === 2 || value === 3) {
    return value;
  }
  return null;
}

export function getStarRatingWeightMultiplier(rating?: MediaStarRating | number | null): number {
  const normalized = normalizeMediaStarRating(rating);
  if (normalized === null) return 1;
  return STAR_RATING_WEIGHT_MULTIPLIERS[normalized];
}

export function isMediaItemEligibleForRating(
  item:
    | Pick<
        NasMediaItem,
        | 'kind'
        | 'watchedMinutes'
        | 'episodesWatchedCount'
        | 'episodes'
        | 'episodeWatches'
        | 'watchedExternalSeasons'
        | 'lastWatchedAt'
        | 'watchedWithoutDate'
      >
    | null
    | undefined
): boolean {
  if (!item) return false;
  if (item.kind === 'series') {
    return (
      (item.episodesWatchedCount ?? 0) > 0 ||
      Boolean(item.episodes?.some((ep) => Boolean(ep.watched))) ||
      Boolean(item.episodeWatches && Object.keys(item.episodeWatches).length > 0) ||
      Boolean(item.watchedExternalSeasons && item.watchedExternalSeasons.length > 0) ||
      Boolean(item.lastWatchedAt) ||
      Boolean(item.watchedWithoutDate)
    );
  }
  if (item.kind === 'movie') {
    return (
      Boolean(item.lastWatchedAt) ||
      Boolean(item.watchedWithoutDate) ||
      (item.watchedMinutes ?? 0) > 0
    );
  }
  return false;
}

export type WatchDateSelectionMode = 'now' | 'release' | 'custom' | 'without_date';

export interface MarkWatchedDateOptions {
  watchedAt?: string | null;
  dateMode?: WatchDateSelectionMode;
  season?: number;
  seasonEpisodeCount?: number;
  seasonRuntimeMinutes?: number;
}

export interface MediaOnlineSearchCandidate {
  id: string;
  tmdbId?: number;
  title: string;
  originalTitle?: string;
  kind: 'movie' | 'series';
  year?: number;
  releaseDate?: string;
  genre: string;
  synopsis: string;
  coverUrl?: string;
  coverCandidates: string[];
  director?: string;
  studio?: string;
  productionCountry?: string;
  cast?: string[];
  durationMinutes?: number;
  seriesStatus?: SeriesProductionStatus;
  fsk?: FskLevel;
  sourceLabel: string;
}

export interface AdminNasCatalogItem {
  id: string;
  title: string;
  kind: MediaKind;
  genre: string;
  year: number;
  fsk: FskLevel;
  synopsis: string;
  codec: string;
  nasPath: string;
  totalDurationMinutes: number;
  totalEpisodes?: number;
  fileFormat?: string;
  fileSize?: string;
  addedAt?: string;
  hasUploadedFile: boolean;
  uploadedFileName?: string;
  uploadedMimeType?: string;
  uploadedByteSize?: number;
  mediaUrl?: string;
  customCoverUrl?: string;
  coverKey?: string;
}

export interface PlaybackQueueItem {
  queueId: string;
  media: NasMediaItem;
}

export interface CalendarRelease {
  id: string;
  tmdbId: number;
  seriesTitle: string;
  seasonNumber: number;
  episodeNumber: number;
  episodeTitle: string;
  releaseDate: string; // ISO YYYY-MM-DD
  region: 'DE';
  provider: StreamingProviderDE;
  genre: string;
  coverKey?: string;
  coverUrl?: string;
  synopsis: string;
  cast: string[];
  isSeasonPremiere: boolean;
  isAvailableNow: boolean;
  fsk?: FskLevel;
  seriesStatus?: SeriesProductionStatus;
  seriesStatusDetail?: string;
  nasMatch: {
    matched: boolean;
    availableOnNas: boolean;
    seriesOnNas: boolean;
    seasonOnNas: boolean;
    episodeOnNas: boolean;
    availableSeasonsOnNas: number[];
    seasonEpisodesOnNasCount: number;
    nasMediaId?: string;
    nasTitle?: string;
    nasPath?: string;
    codec?: string;
    episodesWatchedOnNas: number;
    lastSeasonWatched?: number;
    statusLabel: string;
  };
  favorite: {
    isFavorite: boolean;
    source: 'auto' | 'manual' | 'none';
    reason: string;
  };
}

export interface SeriesLookupCandidate {
  id: string;
  title: string;
  year?: number;
  season: number;
  episode: number;
  episodeTitle: string;
  releaseDate: string;
  provider: StreamingProviderDE;
  networkLabel?: string;
  genre: string;
  synopsis: string;
  cast: string[];
  coverUrl?: string;
  seriesStatus?: SeriesProductionStatus;
  fsk?: FskLevel;
  sourceLabel: string;
}

export interface NasAddedCategoryEntry {
  mediaId?: string;
  title: string;
  year?: number;
}

export interface NasAddedCategoryGroup {
  category: string;
  kind: MediaKind;
  titles: string[];
  items?: NasAddedCategoryEntry[];
}

export type AdminNotificationMessageType = 'maintenance' | 'new_content' | 'general';

export const ADMIN_NOTIFICATION_TYPE_OPTIONS: Array<{
  id: AdminNotificationMessageType;
  label: string;
  description: string;
  providerLabel: string;
  titlePlaceholder: string;
  messagePlaceholder: string;
}> = [
  {
    id: 'maintenance',
    label: 'Wartung',
    description: 'Systemupdates, NAS-Neustarts oder geplante Wartungsfenster',
    providerLabel: 'EntenCenter Wartung',
    titlePlaceholder: 'z. B. Geplantes NAS-Wartungsfenster heute 23:00 Uhr',
    messagePlaceholder:
      'Beschreibe Zeitraum, betroffene Dienste und erwartete Dauer der Wartung...',
  },
  {
    id: 'new_content',
    label: 'Neue Inhalte',
    description: 'Hinweise auf neue Filme, Serien, Musik oder Bilder',
    providerLabel: 'EntenCenter Mediathek',
    titlePlaceholder: 'z. B. Neue 4K-Filme & Serienstaffeln hinzugefügt',
    messagePlaceholder:
      'Nenne neu verfügbare Titel, Staffeln oder Highlights in der Mediathek...',
  },
  {
    id: 'general',
    label: 'Allgemein',
    description: 'Allgemeine Ankündigungen und Familien-Hinweise',
    providerLabel: 'EntenCenter Admin',
    titlePlaceholder: 'z. B. Wichtiger Hinweis zur Nutzung von EntenCenter',
    messagePlaceholder:
      'Schreibe hier deine allgemeine Benachrichtigung für alle Benutzer von EntenCenter...',
  },
];

export type MediaErrorReason =
  | 'faulty_audio'
  | 'faulty_video'
  | 'faulty_cover'
  | 'faulty_synopsis'
  | 'other';

export const MEDIA_ERROR_REASON_OPTIONS: Array<{
  id: MediaErrorReason;
  label: string;
}> = [
  { id: 'faulty_audio', label: 'Fehlerhafter Ton' },
  { id: 'faulty_video', label: 'Fehlerhaftes Bild' },
  { id: 'faulty_cover', label: 'Fehlerhaftes Cover' },
  { id: 'faulty_synopsis', label: 'Fehlerhafte Inhaltsangaben' },
  { id: 'other', label: 'Sonstige Fehler' },
];

export interface MediaErrorReportPayload {
  mediaId: string;
  reason: MediaErrorReason;
  customMessage?: string;
  episode?: {
    season: number;
    episode: number;
    title?: string;
  };
}

export type MediaErrorReportStatus = 'open' | 'in_progress' | 'resolved';

export const MEDIA_ERROR_STATUS_OPTIONS: Array<{
  id: MediaErrorReportStatus;
  label: string;
  shortLabel: string;
  step: number;
}> = [
  { id: 'open', label: 'Offen', shortLabel: 'Offen', step: 1 },
  { id: 'in_progress', label: 'In Bearbeitung', shortLabel: 'In Bearbeitung', step: 2 },
  { id: 'resolved', label: 'Behoben', shortLabel: 'Behoben', step: 3 },
];

export interface AdminMediaErrorReport {
  id: string;
  mediaId: string;
  mediaTitle: string;
  mediaKind?: MediaKind;
  episodeCode?: string;
  episodeTitle?: string;
  reason: MediaErrorReason;
  reasonLabel: string;
  customMessage?: string;
  reportedBy: string;
  reportedByDisplayName?: string;
  createdAt: string;
  status: MediaErrorReportStatus;
  inProgressAt?: string;
  inProgressBy?: string;
  resolvedAt?: string;
  resolvedBy?: string;
}

export interface NasNotification {
  id: string;
  username?: string;
  seriesTitle: string;
  info: string;
  provider:
    | StreamingProviderDE
    | 'EntenCenter NAS'
    | 'EntenCenter Admin'
    | 'EntenCenter Fehlermeldung'
    | string;
  releaseDate: string;
  releaseId: string;
  createdAt: string;
  read: boolean;
  triggerType:
    | 'auto_favorite'
    | 'manual_favorite'
    | 'duck_nas_added'
    | 'film_favorite_start'
    | 'admin_broadcast'
    | 'media_error_report';
  messageType?: AdminNotificationMessageType;
  senderLabel?: string;
  categoryItems?: NasAddedCategoryGroup[];
  totalAddedCount?: number;
  isErrorReport?: boolean;
  errorCategory?: string;
  errorReason?: MediaErrorReason;
  errorStatus?: MediaErrorReportStatus;
  inProgressAt?: string;
  inProgressBy?: string;
  customMessage?: string;
  resolvedAt?: string;
  resolvedBy?: string;
  reportedMediaId?: string;
  reportedMediaTitle?: string;
  reportedMediaKind?: MediaKind;
  reportedEpisodeCode?: string;
  reportedEpisodeTitle?: string;
  reportedBy?: string;
}

export interface AdminBroadcastNotificationSummary {
  broadcastId: string;
  title: string;
  message: string;
  messageType: AdminNotificationMessageType;
  createdAt: string;
  senderLabel: string;
  recipientCount: number;
  readCount: number;
}

export type FilmReleaseRegion = 'DE' | 'AT' | 'DE/AT';

export type FilmReleaseChannel = 'Kino' | 'Streaming' | 'Kino & Streaming';

export interface FilmGroundSource {
  title: string;
  uri: string;
}

export interface FilmNasMatch {
  availableOnNas: boolean;
  nasMediaId?: string;
  nasTitle?: string;
  nasKind?: MediaKind;
  nasPath?: string;
  codec?: string;
  year?: number;
  statusLabel: string;
}

export interface FilmStartRelease {
  id: string;
  title: string;
  releaseDate: string; // ISO YYYY-MM-DD (main/earliest start date in DE or AT)
  releaseDateDE?: string;
  releaseDateAT?: string;
  region: FilmReleaseRegion;
  channel: FilmReleaseChannel;
  providerOrDistributor: string;
  genre: string;
  fsk?: FskLevel;
  director?: string;
  cast: string[];
  synopsis: string;
  posterUrl?: string;
  coverKey?: string;
  coverUrl?: string;
  sourceUrl?: string;
  sourceLabel?: string;
  tmdbId?: number;
  trailerKey?: string;
  trailerVideoUrl?: string;
  trailerLabel?: string;
  isReleasedNow: boolean;
  nasMatch: FilmNasMatch;
  favorite: {
    isFavorite: boolean;
    source: 'manual' | 'none';
    reason: string;
  };
}

export interface FilmStartsResponse {
  releases: FilmStartRelease[];
  alerts: NasNotification[];
  sources: FilmGroundSource[];
  lastFetchedAt: string | null;
  fetchMethod: 'gemini-search' | 'live-web' | 'mixed' | 'cache';
  fetchWarning?: string | null;
}

export interface SeriesCalendarResponse {
  releases: CalendarRelease[];
  alerts: NasNotification[];
  sources?: FilmGroundSource[];
  lastFetchedAt?: string | null;
  fetchMethod?: 'gemini-search' | 'live-web' | 'mixed' | 'cache';
  fetchWarning?: string | null;
}

export interface WatchStatistics {
  totals: {
    weekHours: number;
    monthHours: number;
    yearHours: number;
    completedTitles: number;
    activeSeriesCount: number;
  };
  weeklyTrend: Array<{ label: string; hours: number; episodes: number }>;
  monthlyTrend: Array<{ label: string; hours: number }>;
  yearlyTrend: Array<{ label: string; hours: number }>;
  genreBreakdown: Array<{ genre: string; hours: number; percentage: number }>;
  historyItems: Array<{
    mediaId: string;
    title: string;
    originalTitle?: string;
    mediaType: MediaKind;
    genre: string;
    year?: number;
    coverKey?: string;
    coverUrl?: string;
    watchedMinutes: number;
    episodesWatched: number;
    seasonNumber?: number;
    episodeNumber?: number;
    episodeTitle?: string;
    episodeSummary?: string;
    isEpisodeEntry?: boolean;
    timestamp: string | null;
    watchedWithoutDate?: boolean;
    deletedFromNas?: boolean;
    synopsis?: string;
    fsk?: FskLevel;
    codec?: string;
    director?: string;
    studio?: string;
    productionCountry?: string;
    cast?: string[];
    totalDurationMinutes?: number;
    totalEpisodes?: number;
    seasons?: string[];
    seriesStatus?: SeriesProductionStatus;
    seriesStatusDetail?: string;
    nasPath?: string;
    audioTracks?: string[];
    userRating?: MediaStarRating | null;
    userRatedAt?: string | null;
  }>;
  wrapped?: Record<EntenWrappedPeriod, EntenWrappedSummary>;
}

export type EntenWrappedPeriod = 'week' | 'month' | 'year';

export interface EntenWrappedTopItem {
  mediaId: string;
  title: string;
  mediaType: MediaKind;
  genre: string;
  year?: number;
  coverKey?: string;
  coverUrl?: string;
  minutes: number;
  episodesWatched: number;
  userRating?: MediaStarRating | null;
}

export interface EntenWrappedSummary {
  period: EntenWrappedPeriod;
  periodLabel: string;
  dateRangeLabel: string;
  totalMinutes: number;
  totalHours: number;
  movieMinutes: number;
  seriesMinutes: number;
  musicMinutes: number;
  titlesCount: number;
  moviesCount: number;
  episodesCount: number;
  activeDays: number;
  longestStreakDays: number;
  peakWeekday: string;
  peakTimeWindow: string;
  topGenres: Array<{
    genre: string;
    minutes: number;
    hours: number;
    percentage: number;
  }>;
  topItems: EntenWrappedTopItem[];
  dayBars: Array<{
    label: string;
    minutes: number;
  }>;
  archetypeTitle: string;
  archetypeSubtitle: string;
  archetypeTag: string;
  undatedIncludedCount?: number;
  highlights: string[];
}

export type PlaybackDeviceKind = 'tv' | 'tablet' | 'mobile' | 'desktop';

export interface HouseholdDevicePresence {
  deviceId: string;
  deviceName: string;
  deviceKind: PlaybackDeviceKind;
  isTv: boolean;
  online: boolean;
  lastSeenAt: string;
  activeMediaId?: string | null;
  activeMediaTitle?: string | null;
  activeMediaKind?: MediaKind | null;
  positionSec?: number;
  status?: 'playing' | 'paused' | 'idle';
}

export interface PlaybackHandoverPayload {
  handoverId: string;
  fromDeviceId: string;
  fromDeviceName: string;
  fromDeviceKind: PlaybackDeviceKind;
  targetDeviceId: string | null;
  mediaId: string;
  mediaTitle: string;
  mediaKind: MediaKind;
  coverUrl?: string;
  episodeSeason?: number;
  episodeNumber?: number;
  episodeTitle?: string;
  positionSec: number;
  status: 'playing' | 'paused';
  playbackRate?: number;
  createdAt: string;
  expiresAt: string;
}

export type GeminiModelId =
  | 'gemini-4-hydrogen'
  | 'gemini-4-argon'
  | 'gemini-4-carbon'
  | 'gemini-3.1-flash-lite';

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  model?: GeminiModelId;
  timestamp: string;
}

export interface CodeModuleFile {
  id: string;
  moduleGroup: 'backend-auth' | 'calendar-sync' | 'statistics';
  filename: string;
  language: 'python' | 'kotlin';
  platform: string;
  summary: string;
  code: string;
}

export interface DuckWatchedContentInsight {
  title: string;
  kind: 'movie' | 'series';
  rating?: MediaStarRating | null;
  themes: string[];
  contentFocus?: string;
}

export interface DuckBehaviorAnalysis {
  watchedTitlesCount: number;
  completedTitlesCount: number;
  inProgressSeriesCount: number;
  totalWatchHours: number;
  watchlistCount: number;
  savedCollectionsCount: number;
  recentWatchedTitles: string[];
  topMoods: string[];
  topCreatorsOrCast: string[];
  recentSearchInterests: string[];
  viewingPattern: string;
  preferredTimeWindow: string;
  analysisHeadline: string;
  ratedTitlesCount?: number;
  threeStarFavorites?: string[];
  zeroStarExcluded?: string[];
  narrativeThemes?: string[];
  contentProfileSummary?: string;
  watchedContentInsights?: DuckWatchedContentInsight[];
}

export interface DuckRecommendationItem {
  mediaId: string;
  reason: string;
  score: number;
  matchedSignals?: string[];
  matchedThemes?: string[];
  matchedReferenceTitles?: string[];
}

export interface DuckRecommendationData {
  duckSummary: string;
  topGenres: string[];
  source: 'gemini' | 'nas-analyzer';
  generatedAt: string;
  analysis?: DuckBehaviorAnalysis;
  items: DuckRecommendationItem[];
}

export type AskDuckMode = 'auto' | 'search' | 'watchlist' | 'playlist';

export type AskDuckCollectionType = 'watchlist' | 'playlist';

export interface AskDuckCollectionSuggestion {
  collectionType: AskDuckCollectionType;
  title: string;
  criteriaSummary: string;
}

export interface AskDuckMatch {
  mediaId: string;
  reason: string;
}

export interface AskDuckResponse {
  query: string;
  intent: 'search' | 'watchlist' | 'playlist';
  duckAnswer: string;
  appliedScopeLabel: string;
  targetKinds: MediaKind[];
  source: 'gemini' | 'nas-analyzer';
  collectionSuggestion?: AskDuckCollectionSuggestion | null;
  matches: AskDuckMatch[];
}

export interface NasSavedCollection {
  id: string;
  title: string;
  collectionType: AskDuckCollectionType;
  criteriaSummary: string;
  createdByPrompt: string;
  mediaIds: string[];
  createdAt: string;
}

export type ThemePresetId =
  | 'cinema-amber'
  | 'nordic-cyan'
  | 'emerald-vault'
  | 'crimson-premiere'
  | 'amethyst-studio'
  | 'silver-glass'
  | 'obsidian-gold'
  | 'nachtviolett'
  | 'design5'
  | 'light'
  | 'high-contrast';

export type AutoThemeMode = 'off' | 'time' | 'location';
export type AutoThemeDayTarget = 'light' | 'high-contrast';
export type AutoThemeNightTarget =
  | 'cinema-amber'
  | 'nordic-cyan'
  | 'emerald-vault'
  | 'crimson-premiere'
  | 'amethyst-studio'
  | 'silver-glass'
  | 'obsidian-gold'
  | 'nachtviolett'
  | 'design5';

export interface AutoThemeConfig {
  mode: AutoThemeMode;
  dayTheme: AutoThemeDayTarget;
  nightTheme: AutoThemeNightTarget;
  dayStartTime: string;
  nightStartTime: string;
  latitude: number | null;
  longitude: number | null;
  locationLabel?: string | null;
  lastLocationUpdatedAt?: string | null;
}

export const DEFAULT_AUTO_THEME_CONFIG: AutoThemeConfig = {
  mode: 'off',
  dayTheme: 'light',
  nightTheme: 'cinema-amber',
  dayStartTime: '07:00',
  nightStartTime: '19:00',
  latitude: null,
  longitude: null,
  locationLabel: null,
  lastLocationUpdatedAt: null,
};

export interface CustomThemePalette {
  background: string;
  sidebar: string;
  surface: string;
  accent: string;
  text: string;
  border: string;
}

export interface CustomThemeSettings {
  activeFor: 'none' | 'design1' | 'design2' | 'design3' | 'design5';
  design1: CustomThemePalette;
  design2: CustomThemePalette;
  design3: CustomThemePalette;
  design5: CustomThemePalette;
}

export const DEFAULT_DESIGN1_CUSTOM_PALETTE: CustomThemePalette = {
  background: '#0B0E14',
  sidebar: '#0F141E',
  surface: '#121722',
  accent: '#FBBF24',
  text: '#F1F5F9',
  border: '#1E293B',
};

export const DEFAULT_DESIGN2_CUSTOM_PALETTE: CustomThemePalette = {
  background: '#1E2229',
  sidebar: '#3A404C',
  surface: '#4A5260',
  accent: '#CBD5E1',
  text: '#F8FAFC',
  border: '#94A3B8',
};

export const DEFAULT_DESIGN3_CUSTOM_PALETTE: CustomThemePalette = {
  background: '#07090E',
  sidebar: '#0B0E16',
  surface: '#131722',
  accent: '#F59E0B',
  text: '#F8FAFC',
  border: '#785A28',
};

export const DEFAULT_DESIGN5_CUSTOM_PALETTE: CustomThemePalette = {
  background: '#0E0B1A',
  sidebar: '#090714',
  surface: '#1A1630',
  accent: '#7DA2FF',
  text: '#F1EFFA',
  border: '#2E2854',
};

export const DEFAULT_CUSTOM_THEME_SETTINGS: CustomThemeSettings = {
  activeFor: 'none',
  design1: DEFAULT_DESIGN1_CUSTOM_PALETTE,
  design2: DEFAULT_DESIGN2_CUSTOM_PALETTE,
  design3: DEFAULT_DESIGN3_CUSTOM_PALETTE,
  design5: DEFAULT_DESIGN5_CUSTOM_PALETTE,
};

export type Design3CategoryColorKey =
  | 'movie'
  | 'series'
  | 'continue'
  | 'recent'
  | 'watchlist'
  | 'recently_added'
  | 'image'
  | 'music'
  | 'video'
  | 'other';

export type Design3CategoryColors = Record<Design3CategoryColorKey, string>;

export const DEFAULT_DESIGN3_CATEGORY_COLORS: Design3CategoryColors = {
  movie: '#FBBF24',
  series: '#34D399',
  continue: '#38BDF8',
  watchlist: '#A78BFA',
  recently_added: '#2DD4BF',
  recent: '#818CF8',
  image: '#A3E635',
  music: '#FB7185',
  video: '#22D3EE',
  other: '#C084FC',
};

export function normalizeDesign3CategoryColors(
  raw?: Partial<Record<Design3CategoryColorKey, string>> | null
): Design3CategoryColors {
  const out: Design3CategoryColors = { ...DEFAULT_DESIGN3_CATEGORY_COLORS };
  if (!raw || typeof raw !== 'object') return out;
  (Object.keys(DEFAULT_DESIGN3_CATEGORY_COLORS) as Design3CategoryColorKey[]).forEach((key) => {
    const val = raw[key];
    if (typeof val === 'string') {
      const cleaned = val.trim().toUpperCase();
      const normalized = cleaned.startsWith('#') ? cleaned : `#${cleaned}`;
      if (/^#[0-9A-F]{6}$/.test(normalized)) {
        out[key] = normalized;
      }
    }
  });
  return out;
}

export interface Design4ColorSelection {
  accentColor: string;
  baseColor: string;
}

export const DEFAULT_DESIGN4_COLORS: Design4ColorSelection = {
  accentColor: '#7DA2FF',
  baseColor: '#0E0B1A',
};

export function normalizeDesign4Colors(
  raw?: Partial<Design4ColorSelection> | null
): Design4ColorSelection {
  const cleanHex = (val: unknown, fallback: string): string => {
    if (typeof val !== 'string') return fallback;
    const cleaned = val.trim().toUpperCase();
    const normalized = cleaned.startsWith('#') ? cleaned : `#${cleaned}`;
    return /^#[0-9A-F]{6}$/.test(normalized) ? normalized : fallback;
  };
  return {
    accentColor: cleanHex(raw?.accentColor, DEFAULT_DESIGN4_COLORS.accentColor),
    baseColor: cleanHex(raw?.baseColor, DEFAULT_DESIGN4_COLORS.baseColor),
  };
}

export type Design5TileId =
  | 'continue'
  | 'movie'
  | 'series'
  | 'music'
  | 'new_episodes'
  | 'watchlist'
  | 'calendar'
  | 'image'
  | 'downloads'
  | 'recently_added'
  | 'assistant'
  | 'settings';

export type Design5TileSize = '1x1' | '2x1' | '1x2' | '2x2' | '3x2';

export const DESIGN5_TILE_IDS: ReadonlyArray<Design5TileId> = [
  'continue',
  'movie',
  'series',
  'music',
  'new_episodes',
  'watchlist',
  'calendar',
  'image',
  'downloads',
  'recently_added',
  'assistant',
  'settings',
];

export const DESIGN5_TILE_SIZES: ReadonlyArray<Design5TileSize> = [
  '1x1',
  '2x1',
  '1x2',
  '2x2',
  '3x2',
];

export const DESIGN5_DEFAULT_TILE_COLORS: Record<Design5TileId, string> = {
  continue: '#2D4FA8',
  movie: '#4B2A8F',
  series: '#6A35A8',
  music: '#3B3A9E',
  new_episodes: '#1F3F7A',
  watchlist: '#5B2D8C',
  calendar: '#3A2F8F',
  image: '#2A5FB0',
  downloads: '#7A3FB0',
  recently_added: '#26215C',
  assistant: '#251F3D',
  settings: '#251F3D',
};

export interface Design5TileConfig {
  id: Design5TileId;
  size: Design5TileSize;
  hidden?: boolean;
  color?: string;
}

export interface Design5Config {
  tiles: Design5TileConfig[];
  autoColorize: boolean;
  baseColor: string;
  accentColor: string;
  updatedAt?: string;
}

export interface Design5AdminConfig {
  defaultLayout: Design5Config | null;
  globalBlockedTiles: Design5TileId[];
  userBlockedTiles: Record<string, Design5TileId[]>;
  updatedAt: string | null;
  updatedBy: string | null;
}

export const DEFAULT_DESIGN5_TILES: ReadonlyArray<Design5TileConfig> = [
  { id: 'continue', size: '3x2', color: '#2D4FA8' },
  { id: 'movie', size: '1x1', color: '#4B2A8F' },
  { id: 'series', size: '1x1', color: '#6A35A8' },
  { id: 'music', size: '1x2', color: '#3B3A9E' },
  { id: 'new_episodes', size: '2x1', color: '#1F3F7A' },
  { id: 'watchlist', size: '1x1', color: '#5B2D8C' },
  { id: 'calendar', size: '2x1', color: '#3A2F8F' },
  { id: 'image', size: '2x2', color: '#2A5FB0' },
  { id: 'downloads', size: '1x1', color: '#7A3FB0' },
  { id: 'recently_added', size: '2x1', color: '#26215C' },
  { id: 'assistant', size: '1x1', color: '#251F3D' },
  { id: 'settings', size: '1x1', color: '#251F3D' },
];

export const DEFAULT_DESIGN5_CONFIG: Design5Config = {
  tiles: DEFAULT_DESIGN5_TILES.map((t) => ({ ...t })),
  autoColorize: false,
  baseColor: '#0E0B1A',
  accentColor: '#7DA2FF',
};

export function normalizeDesign5Hex(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().toUpperCase();
  const normalized = cleaned.startsWith('#') ? cleaned : `#${cleaned}`;
  return /^#[0-9A-F]{6}$/.test(normalized) ? normalized : fallback;
}

export function normalizeDesign5Config(raw?: Partial<Design5Config> | null): Design5Config {
  const validIds = new Set<Design5TileId>(DESIGN5_TILE_IDS);
  const validSizes = new Set<Design5TileSize>(DESIGN5_TILE_SIZES);
  const defaultMap = new Map<Design5TileId, Design5TileConfig>(
    DEFAULT_DESIGN5_TILES.map((t) => [t.id, t])
  );

  const seen = new Set<Design5TileId>();
  const tiles: Design5TileConfig[] = [];

  if (Array.isArray(raw?.tiles)) {
    for (const entry of raw.tiles) {
      if (!entry || typeof entry !== 'object') continue;
      const candidateId = (entry as Design5TileConfig).id;
      if (!validIds.has(candidateId) || seen.has(candidateId)) continue;
      seen.add(candidateId);
      const def = defaultMap.get(candidateId)!;
      const size = validSizes.has((entry as Design5TileConfig).size)
        ? (entry as Design5TileConfig).size
        : def.size;
      const rawColor = (entry as Design5TileConfig).color;
      const cleanColor =
        typeof rawColor === 'string' && rawColor.trim()
          ? normalizeDesign5Hex(rawColor, DESIGN5_DEFAULT_TILE_COLORS[candidateId])
          : undefined;
      tiles.push({
        id: candidateId,
        size,
        ...(entry.hidden === true ? { hidden: true } : {}),
        ...(cleanColor ? { color: cleanColor } : {}),
      });
    }
  }

  for (const def of DEFAULT_DESIGN5_TILES) {
    if (!seen.has(def.id)) {
      tiles.push({ ...def });
    }
  }

  return {
    tiles,
    autoColorize: raw?.autoColorize === true,
    baseColor: normalizeDesign5Hex(raw?.baseColor, DEFAULT_DESIGN5_CONFIG.baseColor),
    accentColor: normalizeDesign5Hex(raw?.accentColor, DEFAULT_DESIGN5_CONFIG.accentColor),
    ...(typeof raw?.updatedAt === 'string' && raw.updatedAt.trim()
      ? { updatedAt: raw.updatedAt }
      : {}),
  };
}

export type HomeRowKey =
  | 'tv_spotlight'
  | 'ask_duck'
  | 'recommendations'
  | 'duck_radar'
  | 'quick_tiles'
  | 'movie'
  | 'series'
  | 'continue'
  | 'recent'
  | 'watchlist'
  | 'recently_added'
  | 'image'
  | 'music'
  | 'video'
  | 'other';

export type HomeToggleKey = HomeRowKey;

export type AudioPlayerMode = 'internal' | 'external';

export type CalendarNotificationMode =
  | 'favorites_all'
  | 'favorites_new_series'
  | 'favorites_new_episodes'
  | 'all'
  | 'all_new_series'
  | 'all_new_episodes';

export type CalendarNotificationScope = 'favorites' | 'all';

export interface CalendarNotificationSettings {
  seriesStartsScope: CalendarNotificationScope;
  newEpisodesScope: CalendarNotificationScope;
}

export type FilmNotificationMode = 'favorites' | 'all';

export type CalendarDisplayScope = 'all' | 'favorites';

export interface CalendarCategoryDisplaySettings {
  newSeries: CalendarDisplayScope;
  newSeasons: CalendarDisplayScope;
  newEpisodes: CalendarDisplayScope;
}

export type BatterySaverMode = 'auto' | 'always' | 'off';

export interface BatterySaverConfig {
  mode: BatterySaverMode;
  thresholdPercent: number;
  reduceUiPolling: boolean;
  pauseBackgroundSync: boolean;
}

export const DEFAULT_BATTERY_SAVER_CONFIG: BatterySaverConfig = {
  mode: 'auto',
  thresholdPercent: 20,
  reduceUiPolling: true,
  pauseBackgroundSync: true,
};

export type PlayerTvUpscalingFilter = 'sharpen' | 'smooth' | 'fallback';
export type PlayerMobileEnhanceFilter = 'sharpen' | 'contrast';
export type PlayerNightMode = 'off' | 'voice' | 'night';
export type PlayerSubtitleSize = 'small' | 'medium' | 'large' | 'xlarge';
export type PlayerSubtitleBg = 'none' | 'soft' | 'dark' | 'box';
export type PlayerSubtitleColor = 'white' | 'amber' | 'cyan';

export interface MediaChapterItem {
  id: string;
  title: string;
  startSec: number;
  endSec?: number;
  source: 'file' | 'auto';
}

export interface SceneBookmarkItem {
  id: string;
  timeSec: number;
  label: string;
  createdAt: string;
}

export interface MediaChaptersResponse {
  ok: boolean;
  chapters: MediaChapterItem[];
  bookmarks: SceneBookmarkItem[];
  source: 'ffprobe' | 'mp4' | 'none';
  videoWidth?: number;
  videoHeight?: number;
}

export type PlayerEqualizerPresetId =
  | 'off'
  | 'music'
  | 'pop'
  | 'rock'
  | 'jazz'
  | 'techno'
  | 'classic'
  | 'hiphop'
  | 'cinema'
  | 'bass_boost'
  | 'vocal'
  | 'custom';

export type PlayerBottomBarItemId =
  | 'mini_player'
  | 'handover'
  | 'watch_together'
  | 'chapters'
  | 'bookmark'
  | 'equalizer'
  | 'lyrics'
  | 'queue'
  | 'pip'
  | 'sleep'
  | 'shuffle'
  | 'repeat'
  | 'screenshot'
  | 'exif'
  | 'settings'
  | 'tracks'
  | 'options';

export const PLAYER_BOTTOM_BAR_ITEM_IDS: PlayerBottomBarItemId[] = [
  'tracks',
  'options',
  'equalizer',
  'chapters',
  'bookmark',
  'mini_player',
  'handover',
  'watch_together',
  'lyrics',
  'queue',
  'pip',
  'sleep',
  'shuffle',
  'repeat',
  'screenshot',
  'exif',
  'settings',
];

export const DEFAULT_PLAYER_BOTTOM_BAR_LEFT: PlayerBottomBarItemId[] = [];
export const DEFAULT_PLAYER_BOTTOM_BAR_RIGHT: PlayerBottomBarItemId[] = ['tracks', 'options'];
export const DEFAULT_PLAYER_TOP_ROW2: PlayerBottomBarItemId[] = [];

export type PlayerBottomBarDisplayMode = 'icons_and_labels' | 'icons_only';

export function normalizePlayerBottomBarDisplayMode(
  raw?: unknown
): PlayerBottomBarDisplayMode {
  return raw === 'icons_only' ? 'icons_only' : 'icons_and_labels';
}

export function normalizePlayerTopRow2DisplayMode(
  raw?: unknown
): PlayerBottomBarDisplayMode {
  return raw === 'icons_and_labels' ? 'icons_and_labels' : 'icons_only';
}

const PLAYER_BOTTOM_BAR_ID_SET = new Set<string>(PLAYER_BOTTOM_BAR_ITEM_IDS);

export function normalizePlayerTopRow2(raw?: unknown): PlayerBottomBarItemId[] {
  if (!Array.isArray(raw)) {
    return [...DEFAULT_PLAYER_TOP_ROW2];
  }
  const seen = new Set<PlayerBottomBarItemId>();
  const result: PlayerBottomBarItemId[] = [];
  for (const candidate of raw) {
    if (typeof candidate === 'string' && PLAYER_BOTTOM_BAR_ID_SET.has(candidate)) {
      const id = candidate as PlayerBottomBarItemId;
      if (!seen.has(id)) {
        seen.add(id);
        result.push(id);
      }
    }
  }
  return result;
}

export function normalizePlayerBottomBarLayout(
  rawLeft?: unknown,
  rawRight?: unknown
): {
  left: PlayerBottomBarItemId[];
  right: PlayerBottomBarItemId[];
} {
  if (rawLeft === undefined && rawRight === undefined) {
    return {
      left: [...DEFAULT_PLAYER_BOTTOM_BAR_LEFT],
      right: [...DEFAULT_PLAYER_BOTTOM_BAR_RIGHT],
    };
  }
  const seen = new Set<PlayerBottomBarItemId>();
  const left: PlayerBottomBarItemId[] = [];
  if (Array.isArray(rawLeft)) {
    for (const candidate of rawLeft) {
      if (typeof candidate === 'string' && PLAYER_BOTTOM_BAR_ID_SET.has(candidate)) {
        const id = candidate as PlayerBottomBarItemId;
        if (!seen.has(id)) {
          seen.add(id);
          left.push(id);
        }
      }
    }
  }
  const right: PlayerBottomBarItemId[] = [];
  if (Array.isArray(rawRight)) {
    for (const candidate of rawRight) {
      if (typeof candidate === 'string' && PLAYER_BOTTOM_BAR_ID_SET.has(candidate)) {
        const id = candidate as PlayerBottomBarItemId;
        if (!seen.has(id)) {
          seen.add(id);
          right.push(id);
        }
      }
    }
  }
  return { left, right };
}

export interface UserPreferences {
  theme: ThemePresetId;
  tvTheme?: ThemePresetId | null;
  customTheme?: CustomThemeSettings;
  design3CategoryColors?: Design3CategoryColors;
  design4Colors?: Design4ColorSelection;
  design5Config?: Design5Config;
  autoTheme?: AutoThemeConfig;
  homeSectionOrder: HomeRowKey[];
  hiddenHomeSections: HomeToggleKey[];
  tvHomeSectionOrder?: HomeRowKey[];
  tvHiddenHomeSections?: HomeToggleKey[];
  showHomeCategoryTabs?: boolean;
  showHomeFilterSearch?: boolean;
  showHeaderDpadIndicator?: boolean;
  tvBackLongPressMode?: 'off' | 'fast';
  reduceAnimations?: boolean;
  audioPlayerMode: AudioPlayerMode;
  duckAssistantEnabled: boolean;
  duckAssistantToneStyle?: DuckAssistantToneStyle;
  duckAssistantOpeningWord?: string;
  playerControlsTimeoutSec?: number;
  playerSeekBackwardSec?: number;
  playerSeekForwardSec?: number;
  playerSuspendHomeDuringPlayback?: boolean;
  playerTvPerformanceMode?: boolean;
  playerTvUpscalingEnabled?: boolean;
  playerTvUpscalingFilter?: PlayerTvUpscalingFilter;
  playerMobileEnhanceEnabled?: boolean;
  playerMobileEnhanceFilter?: PlayerMobileEnhanceFilter;
  playerEqualizerPreset?: PlayerEqualizerPresetId;
  playerEqualizerCustomBands?: number[];
  playerNightMode?: PlayerNightMode;
  playerSubtitleSize?: PlayerSubtitleSize;
  playerSubtitleBg?: PlayerSubtitleBg;
  playerSubtitleColor?: PlayerSubtitleColor;
  playerCrossfadeSec?: number;
  playerShowSkipIntro?: boolean;
  playerAutoNextCountdownSec?: number;
  playerBottomBarLeft?: PlayerBottomBarItemId[];
  playerBottomBarRight?: PlayerBottomBarItemId[];
  playerBottomBarDisplayMode?: PlayerBottomBarDisplayMode;
  playerTopRow2?: PlayerBottomBarItemId[];
  playerTopRow2DisplayMode?: PlayerBottomBarDisplayMode;
  playerEndlessMixEnabled?: boolean;
  playerReplayGainEnabled?: boolean;
  favoritePhotoIds?: string[];
  calendarSeriesStartsScope?: CalendarNotificationScope;
  calendarNewEpisodesScope?: CalendarNotificationScope;
  calendarNotificationMode?: CalendarNotificationMode;
  calendarDisplaySettings?: CalendarCategoryDisplaySettings;
  filmNotificationMode?: FilmNotificationMode;
  batterySaver?: BatterySaverConfig;
  photoSlideshow?: PhotoSlideshowOptions;
  googleTvSelectedChannels?: HomeRowKey[];
  updatedAt?: string;
}

export function normalizeFavoritePhotoIds(raw?: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const val of raw) {
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (trimmed.length > 0 && trimmed.length <= 200 && !seen.has(trimmed)) {
        seen.add(trimmed);
        out.push(trimmed);
      }
    }
  }
  return out;
}

export type DuckAssistantToneStyle = 'factual' | 'humorous' | 'empathetic';

export const DEFAULT_DUCK_ASSISTANT_TONE_STYLE: DuckAssistantToneStyle = 'humorous';
export const DEFAULT_DUCK_ASSISTANT_OPENING_WORD = 'Quak!';

export const DUCK_ASSISTANT_OPENING_WORD_PRESETS: ReadonlyArray<{
  value: string;
  label: string;
}> = [
  { value: 'Quak!', label: 'Quak! (Standard)' },
  { value: 'Hallo!', label: 'Hallo!' },
  { value: 'Hey!', label: 'Hey!' },
  { value: 'Tipp:', label: 'Tipp:' },
  { value: 'Analyse:', label: 'Analyse:' },
  { value: '', label: 'Kein Startwort' },
];

export function normalizeDuckAssistantToneStyle(raw?: unknown): DuckAssistantToneStyle {
  if (raw === 'factual' || raw === 'humorous' || raw === 'empathetic') {
    return raw;
  }
  return DEFAULT_DUCK_ASSISTANT_TONE_STYLE;
}

export function normalizeDuckAssistantOpeningWord(raw?: unknown): string {
  if (raw === undefined || raw === null) {
    return DEFAULT_DUCK_ASSISTANT_OPENING_WORD;
  }
  if (typeof raw !== 'string') {
    return DEFAULT_DUCK_ASSISTANT_OPENING_WORD;
  }
  return raw.replace(/[\r\n]+/g, ' ').trim().slice(0, 40);
}

export function resolveCalendarNotificationSettings(
  prefs?: Pick<
    UserPreferences,
    'calendarSeriesStartsScope' | 'calendarNewEpisodesScope' | 'calendarNotificationMode'
  > | null
): CalendarNotificationSettings {
  const legacy = prefs?.calendarNotificationMode;
  const legacyStarts: CalendarNotificationScope =
    legacy === 'all' || legacy === 'all_new_series' ? 'all' : 'favorites';
  const legacyEpisodes: CalendarNotificationScope =
    legacy === 'all' || legacy === 'all_new_episodes' ? 'all' : 'favorites';

  return {
    seriesStartsScope:
      prefs?.calendarSeriesStartsScope === 'all' || prefs?.calendarSeriesStartsScope === 'favorites'
        ? prefs.calendarSeriesStartsScope
        : legacyStarts,
    newEpisodesScope:
      prefs?.calendarNewEpisodesScope === 'all' || prefs?.calendarNewEpisodesScope === 'favorites'
        ? prefs.calendarNewEpisodesScope
        : legacyEpisodes,
  };
}

export function toLegacyCalendarNotificationMode(
  settings: CalendarNotificationSettings
): CalendarNotificationMode {
  if (settings.seriesStartsScope === 'all' && settings.newEpisodesScope === 'all') {
    return 'all';
  }
  if (settings.seriesStartsScope === 'all' && settings.newEpisodesScope === 'favorites') {
    return 'all_new_series';
  }
  if (settings.seriesStartsScope === 'favorites' && settings.newEpisodesScope === 'all') {
    return 'all_new_episodes';
  }
  return 'favorites_all';
}

export const DEFAULT_HOME_ROW_ORDER: HomeRowKey[] = [
  'ask_duck',
  'recommendations',
  'duck_radar',
  'quick_tiles',
  'movie',
  'series',
  'continue',
  'recent',
  'watchlist',
  'recently_added',
  'image',
  'music',
  'video',
  'other',
];

export const DEFAULT_TV_HOME_ROW_ORDER: HomeRowKey[] = [
  'tv_spotlight',
  ...DEFAULT_HOME_ROW_ORDER,
];

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  theme: 'cinema-amber',
  customTheme: DEFAULT_CUSTOM_THEME_SETTINGS,
  design3CategoryColors: DEFAULT_DESIGN3_CATEGORY_COLORS,
  design4Colors: DEFAULT_DESIGN4_COLORS,
  design5Config: DEFAULT_DESIGN5_CONFIG,
  autoTheme: DEFAULT_AUTO_THEME_CONFIG,
  homeSectionOrder: DEFAULT_HOME_ROW_ORDER,
  hiddenHomeSections: [],
  showHomeCategoryTabs: false,
  showHomeFilterSearch: false,
  showHeaderDpadIndicator: false,
  tvBackLongPressMode: 'off',
  reduceAnimations: false,
  audioPlayerMode: 'internal',
  duckAssistantEnabled: true,
  duckAssistantToneStyle: DEFAULT_DUCK_ASSISTANT_TONE_STYLE,
  duckAssistantOpeningWord: DEFAULT_DUCK_ASSISTANT_OPENING_WORD,
  playerControlsTimeoutSec: 3,
  playerSeekBackwardSec: 30,
  playerSeekForwardSec: 30,
  playerSuspendHomeDuringPlayback: true,
  playerTvPerformanceMode: true,
  playerTvUpscalingEnabled: false,
  playerTvUpscalingFilter: 'sharpen',
  playerMobileEnhanceEnabled: false,
  playerMobileEnhanceFilter: 'sharpen',
  playerEqualizerPreset: 'off',
  playerEqualizerCustomBands: [0, 0, 0, 0, 0, 0, 0],
  playerNightMode: 'off',
  playerSubtitleSize: 'medium',
  playerSubtitleBg: 'dark',
  playerSubtitleColor: 'white',
  playerCrossfadeSec: 0,
  playerShowSkipIntro: true,
  playerAutoNextCountdownSec: 10,
  playerBottomBarLeft: DEFAULT_PLAYER_BOTTOM_BAR_LEFT,
  playerBottomBarRight: DEFAULT_PLAYER_BOTTOM_BAR_RIGHT,
  playerBottomBarDisplayMode: 'icons_and_labels',
  playerTopRow2: DEFAULT_PLAYER_TOP_ROW2,
  playerTopRow2DisplayMode: 'icons_only',
  playerEndlessMixEnabled: true,
  playerReplayGainEnabled: true,
  favoritePhotoIds: [],
  calendarSeriesStartsScope: 'favorites',
  calendarNewEpisodesScope: 'favorites',
  calendarNotificationMode: 'favorites_all',
  calendarDisplaySettings: {
    newSeries: 'all',
    newSeasons: 'all',
    newEpisodes: 'all',
  },
  filmNotificationMode: 'favorites',
  batterySaver: DEFAULT_BATTERY_SAVER_CONFIG,
  photoSlideshow: {
    intervalSec: 6,
    kenBurns: true,
    transition: 'fade',
    transitionDurationMs: 700,
    shuffle: false,
    loop: true,
    fitMode: 'contain',
    showCaptions: true,
    musicItemId: null,
    musicVolume: 0.75,
    albumSoundtracks: {},
  },
  googleTvSelectedChannels: [],
};

export interface NasStorageStats {
  mountPath: string;
  totalBytes: number;
  usedBytes: number;
  freeBytes: number;
  usedPercent: number;
  freePercent: number;
  moviesCount: number;
  moviesBytes: number;
  seriesCount: number;
  episodesCount: number;
  seriesBytes: number;
  musicCount?: number;
  musicBytes?: number;
  videosCount?: number;
  videosBytes?: number;
  imagesCount?: number;
  imagesBytes?: number;
  otherFilesCount?: number;
  otherFilesBytes?: number;
  scannedTotalBytes?: number;
  scannedFilesCount?: number;
  volumeSource?: string;
  isPhysicalVolumeReported?: boolean;
  vaultBytes: number;
  measuredAt: string;
}

export type SyncMode = 'manual' | 'every_start' | 'daily_first';

export type NasProtocolId =
  | 'smb'
  | 'nfs'
  | 'webdav'
  | 'sftp'
  | 'ftps'
  | 'api_token'
  | 'fritz_upnp';

export interface NasProtocolOption {
  id: NasProtocolId;
  label: string;
  shortLabel: string;
  defaultPort: string;
  defaultPath: string;
  description: string;
}

export const NAS_PROTOCOL_CATALOG: NasProtocolOption[] = [
  {
    id: 'smb',
    label: 'SMB / CIFS',
    shortLabel: 'SMB',
    defaultPort: '445',
    defaultPath: '/Medien',
    description: 'Standard für Windows, macOS, Synology, QNAP & Unraid',
  },
  {
    id: 'nfs',
    label: 'NFS',
    shortLabel: 'NFS',
    defaultPort: '2049',
    defaultPath: '/volume1/video',
    description: 'Netzwerk-Dateisystem für Linux, TrueNAS & Media-Clients',
  },
  {
    id: 'webdav',
    label: 'WebDAV (HTTPS)',
    shortLabel: 'WebDAV',
    defaultPort: '5006',
    defaultPath: '/Medien',
    description: 'Verschlüsselter Web-Dateizugriff für DSM & Nextcloud',
  },
  {
    id: 'sftp',
    label: 'SFTP / SSH',
    shortLabel: 'SFTP',
    defaultPort: '22',
    defaultPath: '/mnt/nas/medien',
    description: 'Sicherer Transfer mit Passwort oder SSH-Schlüssel',
  },
  {
    id: 'ftps',
    label: 'FTP / FTPS',
    shortLabel: 'FTPS',
    defaultPort: '21',
    defaultPath: '/',
    description: 'Klassischer FTP-Zugang mit explizitem oder implizitem TLS',
  },
  {
    id: 'api_token',
    label: 'API-Token / NAS-OS',
    shortLabel: 'API-Token',
    defaultPort: '5001',
    defaultPath: '/api/v3',
    description: 'Direktanmeldung für Synology DSM, QNAP QTS, TrueNAS & Unraid',
  },
  {
    id: 'fritz_upnp',
    label: 'FRITZ!Box UPnP / DLNA',
    shortLabel: 'FRITZ!Box UPnP',
    defaultPort: '49000',
    defaultPath: '/MediaServer',
    description: 'Heimnetz-NVS/Mediaserver ohne extra Anmeldung über FRITZ!Box UPnP/DLNA',
  },
];

export const ALL_NAS_PROTOCOLS: NasProtocolId[] = NAS_PROTOCOL_CATALOG.map((p) => p.id);

export interface NasConnectionConfig {
  protocol: NasProtocolId;
  host: string;
  port: string;
  shareOrPath: string;
  username: string;
  hasSecret: boolean;
  accessMode?: 'read_write' | 'read_only';
  writePermissions?: boolean;
  domainOrWorkgroup?: string;
  nfsVersion?: 'NFSv4.1' | 'NFSv4' | 'NFSv3';
  nfsAuthMode?: 'AUTH_SYS' | 'Kerberos (krb5p)';
  sftpAuthMode?: 'password' | 'ssh_key';
  ftpsTlsMode?: 'explicit' | 'implicit';
  apiVendor?: 'Synology DSM' | 'QNAP QTS' | 'Western Digital' | 'TrueNAS Scale' | 'Unraid' | 'OpenMediaVault';
  useTls?: boolean;
  backendPath?: string;
  backendProvisioned?: boolean;
  storageBridgeMode?: boolean;
  hasFritzSecret?: boolean;
  fritzSidVerifiedAt?: string | null;
  updatedAt: string | null;
}

export interface ProfileFolderInfo {
  username: string;
  nasMountPath: string;
  diskPath: string;
  subfolders: string[];
  exists: boolean;
  writable: boolean;
  createdNow: boolean;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface NasRegistrationConnectionPayload {
  protocol: NasProtocolId;
  host: string;
  port: string;
  shareOrPath: string;
  username: string;
  secret?: string;
  accessMode?: 'read_write' | 'read_only';
  writePermissions?: boolean;
  domainOrWorkgroup?: string;
  nfsVersion?: 'NFSv4.1' | 'NFSv4' | 'NFSv3';
  nfsAuthMode?: 'AUTH_SYS' | 'Kerberos (krb5p)';
  sftpAuthMode?: 'password' | 'ssh_key';
  ftpsTlsMode?: 'explicit' | 'implicit';
  apiVendor?: 'Synology DSM' | 'QNAP QTS' | 'Western Digital' | 'TrueNAS Scale' | 'Unraid' | 'OpenMediaVault';
  useTls?: boolean;
  backendPath?: string;
  backendProvisioned?: boolean;
  storageBridgeMode?: boolean;
  fritzUsername?: string;
  fritzPassword?: string;
  fritzSidVerifiedAt?: string | null;
}

export interface FritzUpnpDiscoveredDevice {
  id: string;
  friendlyName: string;
  host: string;
  ip: string;
  port: string;
  locationUrl: string;
  manufacturer: string;
  modelName?: string;
  udn?: string;
  deviceType?: string;
  source: 'ssdp' | 'http_upnp';
  sameSubnet: boolean;
  subnetCidr: string | null;
  discoveredAt: string;
  requiresAuth?: boolean;
  loginSidUrl?: string;
  httpAvailable?: boolean;
  httpsAvailable?: boolean;
  httpsError?: string | null;
}

export interface FritzUpnpDiscoveryConfig {
  enabled: boolean;
  autoTokenlessLogin: boolean;
  subnetMatchRequired: boolean;
  subnetCidr: string;
  probeHosts: string[];
  probePort: string;
  lastScanAt: string | null;
  lastScanStatus: 'idle' | 'scanning' | 'found' | 'none_found' | 'error';
  lastScanMessage: string | null;
  discoveredDevices: FritzUpnpDiscoveredDevice[];
  updatedAt: string | null;
  updatedBy: string | null;
}

export interface FritzUpnpProbeResult {
  enabled: boolean;
  autoTokenlessLogin: boolean;
  subnetMatchRequired: boolean;
  configuredSubnetCidr: string;
  localSubnets: string[];
  nasIps: string[];
  clientIp: string;
  clientInSameSubnet: boolean;
  discoveredDevices: FritzUpnpDiscoveredDevice[];
  sameSubnetDeviceFound: boolean;
  tokenlessEligible: boolean;
  checkedAt: string;
  reason: string;
}

export type NetworkProfileMode = 'lan' | 'remote';

export type RemoteNasTransportType = 'wan_dyndns' | 'vpn' | 'reverse_proxy';

export interface NasSecurityCertificateInfo {
  id: string;
  label: string;
  fileName: string;
  subject: string;
  issuer: string;
  subjectAltName: string | null;
  fingerprint256: string;
  serialNumber: string;
  validFrom: string;
  validTo: string;
  isExpired: boolean;
  isCa: boolean;
  pem: string;
  uploadedAt: string;
  uploadedBy: string;
}

export interface AdminNetworkConfig {
  activeMode: NetworkProfileMode;
  lanAddress: string;
  remoteAddress: string;
  remoteTransport: RemoteNasTransportType;
  autoFallbackToRemote: boolean;
  allowLocalSelfSignedTls?: boolean;
  updatedAt: string | null;
  updatedBy: string | null;
}

export interface FritzSidSessionStatus {
  connected: boolean;
  host: string;
  port: number;
  useTls: boolean;
  username: string;
  hasSecret: boolean;
  sidPreview: string | null;
  challengeVersion: 'md5_v1' | 'pbkdf2_v2' | null;
  rights: string[];
  obtainedAt: string | null;
  lastVerifiedAt: string | null;
  blockTimeSec: number;
  tr064Available: boolean;
  friendlyName?: string | null;
  modelName?: string | null;
  allowLocalSelfSignedTls: boolean;
  tlsBypassedForLocalSelfSigned?: boolean;
  message: string;
  error?: string | null;
}

export interface FritzNasBrowseItem {
  name: string;
  path: string;
  type: 'directory' | 'file';
  sizeBytes?: number;
  mimeType?: string;
  url?: string;
  modifiedAt?: string;
}

export type NasProfileScope =
  | 'lan'
  | 'wan_dyndns'
  | 'domain_https'
  | 'vpn'
  | 'reverse_proxy';

export interface NasConnectionProfile {
  id: string;
  name: string;
  scope: NasProfileScope;
  protocol: NasProtocolId;
  host: string;
  port: string;
  shareOrPath: string;
  username: string;
  hasSecret: boolean;
  useTls: boolean;
  allowSelfSignedLocalTls: boolean;
  ddnsOrVpnHint?: string;
  domainOrWorkgroup?: string;
  nfsVersion?: 'NFSv4.1' | 'NFSv4' | 'NFSv3';
  nfsAuthMode?: 'AUTH_SYS' | 'Kerberos (krb5p)';
  sftpAuthMode?: 'password' | 'ssh_key';
  ftpsTlsMode?: 'explicit' | 'implicit';
  apiVendor?: 'Synology DSM' | 'QNAP QTS' | 'Western Digital' | 'TrueNAS Scale' | 'Unraid' | 'OpenMediaVault';
  priority: number;
  isActive: boolean;
  lastTestedAt?: string | null;
  lastTestOk?: boolean | null;
  lastTestMessage?: string | null;
  lastLatencyMs?: number | null;
  updatedAt: string;
}

export interface AdminNetworkConfigResponse {
  config: AdminNetworkConfig;
  securityCertificate: NasSecurityCertificateInfo | null;
  detectedLanUrls: string[];
  localSubnets: string[];
  clientIp: string;
}

export interface AdminNetworkConfigTestResult {
  ok: boolean;
  mode: NetworkProfileMode;
  targetUrl: string;
  resolvedIp?: string;
  scope?: 'lan' | 'remote';
  latencyMs?: number;
  httpStatus?: number;
  bootstrapOk?: boolean;
  trustedByNasCertificate?: boolean;
  message?: string;
  error?: string;
}

export interface AdminNasPathSettings {
  vaultBasePath: string;
  vaultFileName: string;
  uploadsSubdir: string;
  hostStorageOverrideDir: string;
  mediaFolders: Record<MediaKind, string>;
  updatedAt: string | null;
  updatedBy: string | null;
}

export interface AdminNasPathSettingsResponse {
  settings: AdminNasPathSettings;
  effectiveServerDataDir: string;
  effectiveUploadsDir: string;
  resolvedVaultFilePath: string;
  writable: boolean;
}

export interface LocalOnboardingBuffer {
  version: 1;
  mode: 'local_fallback' | 'pending_nas_sync' | 'storage_bridge_active';
  localToken: string;
  user: {
    id: string;
    username: string;
    displayName: string;
    password: string;
    role: 'admin';
    fskLimit: FskLevel;
    avatarColor: string;
    createdAt: string;
  };
  serverUrl: string;
  connectionScope: 'lan' | 'internet';
  nasConnection: NasRegistrationConnectionPayload | null;
  autoBackgroundCheck: boolean;
  lastTestError?: string | null;
  lastTestedAt?: string | null;
  nasSyncedAt?: string | null;
  syncedBackendPath?: string | null;
  setupCompleted?: boolean;
  setupCompletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuthBootstrapResponse {
  hasUsers: boolean;
  hasAdmin: boolean;
  isFirstUserRegistration: boolean;
  allowedNasProtocols: NasProtocolId[];
  fritzUpnpEnabled?: boolean;
  securityCertificate?: NasSecurityCertificateInfo | null;
  networkConfig?: {
    activeMode: NetworkProfileMode;
    activeAddress: string;
    lanAddress: string;
    remoteAddress: string;
    remoteTransport: RemoteNasTransportType;
    autoFallbackToRemote: boolean;
    allowLocalSelfSignedTls?: boolean;
  };
  fritzDiscovery?: {
    enabled: boolean;
    autoTokenlessLogin: boolean;
    subnetMatchRequired: boolean;
    probeHosts: string[];
    probePort: string;
    localSubnets: string[];
    clientInSameSubnet: boolean;
    discoveredDevices: FritzUpnpDiscoveredDevice[];
    tokenlessEligible: boolean;
  };
}

export type NetworkDiscoveryMethod = 'mdns' | 'ssdp' | 'port_probe' | 'android_nsd';

export interface DiscoveredNasService {
  protocol: NasProtocolId | 'entencenter';
  serviceType: string;
  port: string;
  label: string;
  scheme?: 'http' | 'https';
  path?: string;
}

export interface DiscoveredNasDevice {
  id: string;
  name: string;
  hostname: string;
  ip: string;
  port: string;
  baseUrl?: string;
  isEntenCenterServer: boolean;
  vendor:
    | 'EntenCenter'
    | 'Synology'
    | 'QNAP'
    | 'Western Digital'
    | 'TrueNAS'
    | 'Unraid'
    | 'OpenMediaVault'
    | 'FRITZ!Box'
    | 'Standard NAS';
  suggestedProtocol: NasProtocolId;
  suggestedShareOrPath: string;
  services: DiscoveredNasService[];
  discoveryMethods: NetworkDiscoveryMethod[];
  sameSubnet: boolean;
  txtRecords?: Record<string, string>;
  discoveredAt: string;
}

export interface NetworkNasDiscoveryResponse {
  devices: DiscoveredNasDevice[];
  localSubnets: string[];
  methodsUsed: NetworkDiscoveryMethod[];
  durationMs: number;
  scannedAt: string;
  summary: string;
}

export type SmartHomeSource = 'google_home' | 'alexa' | 'home_assistant' | 'app';

export type SmartHomePlaybackStatus = 'PLAYING' | 'PAUSED' | 'IDLE';

export interface SmartHomeRemoteState {
  powerOn: boolean;
  playbackState: SmartHomePlaybackStatus;
  volume: number;
  muted: boolean;
  playbackRate: number;
  activeMediaId: string | null;
  activeTitle: string | null;
  activeInput: string;
  lastCommand: string | null;
  lastCommandSource: SmartHomeSource | null;
  lastCommandAt: string | null;
  commandSeq: number;
}

export interface SmartHomeCommandLogEntry {
  id: string;
  source: SmartHomeSource;
  intent: string;
  command: string;
  detail: string;
  timestamp: string;
}

export interface SmartHomeConfig {
  googleHomeEnabled: boolean;
  alexaEnabled: boolean;
  deviceName: string;
  roomName: string;
  alexaInvocationName: string;
  googleAgentUserId: string;
  webhookTokenPreview: string;
  hasWebhookToken: boolean;
  updatedAt: string | null;
}

export interface SmartHomeSnapshot {
  config: SmartHomeConfig;
  remoteState: SmartHomeRemoteState;
  recentLogs: SmartHomeCommandLogEntry[];
}

export type UserDataStorageMode = 'nas' | 'cloud';

export type CloudStorageProvider = 'google_drive' | 'webdav';

export interface EncryptedCloudVaultSummary {
  usersCount: number;
  preferencesCount: number;
  watchlistUsersCount: number;
  favoritesUsersCount: number;
  historyEntriesCount: number;
  collectionsUsersCount: number;
  notificationsCount: number;
  nasConnectionsCount: number;
}

export interface EncryptedCloudVaultEnvelope {
  format: 'entencenter-cloud-vault-v1' | 'marcente-cloud-vault-v1';
  algorithm: 'AES-256-GCM';
  kdf: 'scrypt-sha256';
  keyFingerprint: string;
  iv: string;
  authTag: string;
  ciphertext: string;
  payloadSha256: string;
  encryptedAt: string;
  plaintextBytes: number;
  ciphertextBytes: number;
  summary: EncryptedCloudVaultSummary;
}

export interface UserDataStorageConfig {
  mode: UserDataStorageMode;
  cloudProvider: CloudStorageProvider;
  autoEncrypt: boolean;
  encryptionAlgorithm: string;
  keyFingerprint: string;
  cloudAccountEmail: string | null;
  cloudAccountName: string | null;
  cloudAccountPhotoUrl: string | null;
  cloudRemoteFileId: string | null;
  cloudRemoteFileName: string;
  webdavUrl: string;
  webdavUsername: string;
  hasWebdavSecret: boolean;
  webdavRemotePath: string;
  lastEncryptedSyncAt: string | null;
  lastSyncStatus: 'idle' | 'synced' | 'pending_auth' | 'error';
  lastSyncError: string | null;
  updatedAt: string | null;
  updatedBy: string | null;
}

export interface UserDataVaultPreview {
  encryptedAt: string;
  algorithm: 'AES-256-GCM';
  keyFingerprint: string;
  plaintextBytes: number;
  ciphertextBytes: number;
  payloadSha256: string;
  sampleCiphertextPrefix: string;
  summary: EncryptedCloudVaultSummary;
}

export interface AppUpdateConfig {
  repository: string;
  branch: string;
  hasGithubToken: boolean;
  installedVersion: string;
  installedCommitSha: string | null;
  installedAt: string | null;
  lastCheckedAt: string | null;
  skippedVersionOrSha: string | null;
}

export interface GithubUpdateCandidate {
  updateAvailable: boolean;
  sourceType: 'release' | 'commit';
  repository: string;
  branch: string;
  currentVersion: string;
  currentCommitSha: string | null;
  latestVersion: string;
  latestTag: string | null;
  latestCommitSha: string | null;
  releaseName: string;
  changelog: string;
  publishedAt: string | null;
  htmlUrl: string;
  downloadUrl: string | null;
  checkedAt: string;
  skipped: boolean;
}

export interface AppUpdateInstallResult {
  ok: boolean;
  installedVersion: string;
  installedCommitSha: string | null;
  installedAt: string;
  updatedFilesCount: number;
  dependenciesUpdated: boolean;
  message: string;
}

export interface AndroidApkArtifactCandidate {
  artifactId: number;
  artifactName: string;
  suggestedFilename: string;
  sizeInBytes: number;
  createdAt: string;
  expiresAt: string | null;
  expired: boolean;
  isSignedRelease: boolean;
  archiveDownloadUrl: string;
  workflowRunId: number;
  workflowRunNumber: number;
  workflowName: string;
  workflowEvent: string;
  headBranch: string;
  headSha: string;
  commitMessage: string;
  actorLogin: string | null;
  runHtmlUrl: string;
  proxyDownloadPath: string;
}

export interface AndroidApkArtifactsResponse {
  repository: string;
  checkedAt: string;
  hasGithubToken: boolean;
  actionsHtmlUrl: string;
  latest: AndroidApkArtifactCandidate | null;
  recentArtifacts: AndroidApkArtifactCandidate[];
}

export interface NetworkHopEntry {
  hop: number;
  host: string;
  ip: string | null;
  rttMs: number | null;
  status: 'reached' | 'timeout' | 'gateway' | 'local';
  note?: string;
}

export interface NetworkPortProbeEntry {
  port: number;
  label: string;
  protocolHint: string;
  tcpOpen: boolean;
  latencyMs: number | null;
  httpStatus?: number | null;
  serverHeader?: string | null;
  isEntenCenter?: boolean;
  errorCode?: string | null;
}

export interface NetworkDiagnosticFinding {
  severity: 'ok' | 'info' | 'warn' | 'error';
  code: string;
  title: string;
  detail: string;
  recommendation: string;
}

export interface Http400DiagnosticDetail {
  detected: boolean;
  port: number;
  statusCode: number;
  serverHeader?: string | null;
  probableCauses: Array<
    'port_conflict' | 'tls_on_http_port' | 'proxy_header_filter' | 'firewall_or_wrong_service'
  >;
  summary: string;
  hints: string[];
}

export interface DeepNetworkDiagnosticsResult {
  targetInput: string;
  hostname: string;
  resolvedIp: string | null;
  targetPort: number;
  scheme: 'http' | 'https';
  scope: 'lan' | 'remote';
  dns: {
    ok: boolean;
    latencyMs: number | null;
    resolvedIp: string | null;
    error?: string;
  };
  ping: {
    method: 'icmp' | 'tcp_syn_fallback';
    reachable: boolean;
    sent: number;
    received: number;
    packetLossPercent: number;
    minMs: number | null;
    avgMs: number | null;
    maxMs: number | null;
    error?: string;
  };
  traceroute: {
    method: 'traceroute' | 'tracepath' | 'ttl_ping_probe' | 'route_equivalent';
    gatewayIp: string | null;
    hops: NetworkHopEntry[];
    summary: string;
  };
  portMatrix: NetworkPortProbeEntry[];
  http400Analysis: Http400DiagnosticDetail | null;
  fritzBoxInfo?: {
    detected: boolean;
    friendlyName: string;
    tr064Available: boolean;
    loginSidAvailable: boolean;
    requiresAuth: boolean;
    httpAvailable: boolean;
    httpsAvailable: boolean;
    httpsError: string | null;
    loginSidUrl: string | null;
  } | null;
  findings: NetworkDiagnosticFinding[];
  executedOn: 'server' | 'android_native' | 'browser_fallback';
  measuredAt: string;
  durationMs: number;
}

export interface NasDirectoryTreeEntry {
  name: string;
  path: string;
  type: 'directory' | 'file';
  sizeBytes?: number;
  modifiedAt?: string;
  writable?: boolean;
  recommended?: boolean;
}

export interface NasBrowseTreeResult {
  ok: boolean;
  host: string;
  protocol: NasProtocolId;
  currentPath: string;
  parentPath: string | null;
  entries: NasDirectoryTreeEntry[];
  recommendedBackendPath: string;
  source: 'fritz_nas_api' | 'smb_live' | 'webdav' | 'local_fs' | 'nas_template';
  liveFilesystem?: boolean;
  smbShare?: string | null;
  effectiveUser?: string | null;
  requiresAuth?: boolean;
  httpsFallbackToHttp?: boolean;
  writable?: boolean;
  warning?: string | null;
  error?: string | null;
}

export interface NasProvisionBackendResult {
  ok: boolean;
  mode: 'auto' | 'manual';
  host: string;
  protocol: NasProtocolId;
  backendPath: string;
  createdDirectories: string[];
  createdFiles: string[];
  remoteWriteOk: boolean;
  localBridgeReady: boolean;
  connectionKeptAlive: true;
  message: string;
  instructions?: string[];
  warning?: string | null;
}

export interface AlternativePortScanEntry {
  port: number;
  scheme: 'http' | 'https' | 'tcp';
  label: string;
  category: 'entencenter' | 'alternative' | 'proxy' | 'storage' | 'router';
  tcpOpen: boolean;
  latencyMs: number | null;
  httpStatus?: number | null;
  serverHeader?: string | null;
  isEntenCenter: boolean;
  usableAsAlternative: boolean;
  recommended: boolean;
  errorCode?: string | null;
}

export interface AlternativePortScanResult {
  targetInput: string;
  hostname: string;
  resolvedIp: string | null;
  primaryPort: number;
  preferredAlternativePort: number;
  recommendedPort: number | null;
  recommendedBaseUrl: string | null;
  openEntenCenterPorts: number[];
  openAlternativePorts: number[];
  openStoragePorts: number[];
  ports: AlternativePortScanEntry[];
  summary: string;
  executedOn: 'android_native' | 'server' | 'browser_fallback';
  measuredAt: string;
  durationMs: number;
}

export type NasVendorId =
  | 'avm_fritzbox'
  | 'synology'
  | 'qnap'
  | 'western_digital'
  | 'truenas'
  | 'unraid'
  | 'openmediavault'
  | 'standard_nas'
  | 'entencenter';

export type NasTransportRole =
  | 'file_access'
  | 'vendor_api'
  | 'media_only'
  | 'router_control';

export type NasConnectionScope = 'lan' | 'vpn' | 'internet';

export interface NasProtocolVerificationResult {
  protocol: NasProtocolId;
  port: number;
  priority: number;
  label: string;
  role: NasTransportRole;
  useTls: boolean;
  tcpOpen: boolean;
  protocolVerified: boolean;
  authVerified: boolean;
  authAttempted: boolean;
  shareVerified?: boolean;
  smbDialect?: string | null;
  smb1Rejected?: boolean;
  blockedByVpnPolicy?: boolean;
  endpointMismatch?: boolean;
  httpStatus?: number | null;
  serverBanner?: string | null;
  latencyMs: number | null;
  errorCode?: string | null;
  message: string;
  warning?: string | null;
}

export interface FritzTrackStatus {
  detected: boolean;
  friendlyName?: string | null;
  modelName?: string | null;
  webuiSid: {
    reachable: boolean;
    authenticated: boolean;
    scheme: 'http' | 'https';
    port: number;
    challengeVersion?: 'md5_v1' | 'pbkdf2_v2' | null;
    rights?: string[];
    httpsError?: string | null;
    error?: string | null;
  };
  smbAccess: {
    reachable: boolean;
    protocolVerified: boolean;
    authVerified: boolean;
    shareVerified: boolean;
    dialect?: string | null;
    smb1Rejected?: boolean;
    shareName?: string | null;
    error?: string | null;
    permissionHint?: string | null;
  };
  tr064: {
    reachable: boolean;
    port: number;
    useTls: boolean;
    friendlyName?: string | null;
    error?: string | null;
  };
  upnpMediaOnly: {
    reachable: boolean;
    port: number;
    mediaOnlyNote: string;
  };
  mismatchWarning?: string | null;
}

export interface UniversalNasProbeResponse {
  ok: boolean;
  host: string;
  resolvedIp: string | null;
  isLan: boolean;
  scope: NasConnectionScope;
  vpnRequiredForSmb: boolean;
  detectedVendor: NasVendorId;
  vendorLabel: string;
  entenCenterDetected: boolean;
  recommendedProtocol: NasProtocolId | null;
  recommendedPort: number | null;
  resultsByPriority: NasProtocolVerificationResult[];
  fritzTracks?: FritzTrackStatus | null;
  availableShares?: string[];
  userFriendlySummary: string;
  errors: string[];
  measuredAt: string;
  durationMs: number;
  executedOn: 'server' | 'android_native' | 'browser_fallback';
}

export interface UniversalNasCredentialEntry {
  id: string;
  name: string;
  vendor: NasVendorId;
  scope: NasConnectionScope;
  protocol: NasProtocolId;
  host: string;
  port: string;
  shareOrPath: string;
  username: string;
  useTls: boolean;
  hasSecret: boolean;
  isActive: boolean;
  autoReconnect: boolean;
  capabilityTags: NasTransportRole[];
  lastVerifiedAt: string | null;
  lastStatus: 'online' | 'auth_failed' | 'smb_blocked' | 'vpn_required' | 'offline' | 'unknown';
  lastLatencyMs: number | null;
  lastMessage?: string | null;
  fritzTracks?: FritzTrackStatus | null;
  updatedAt: string;
}

export type NasScanFolderMode = 'all' | 'selected';

export interface NasScanFolderSettings {
  scanMode: NasScanFolderMode;
  selectedFolders: string[];
  updatedAt: string | null;
  updatedBy: string | null;
}

export interface NasStorageWriteFileResult {
  ok: boolean;
  transport?: string;
  shareName?: string;
  filePath?: string;
  bytesWritten?: number;
  verified?: boolean;
  requiresAuth?: boolean;
  message?: string;
  error?: string;
}

export interface NasStorageReadFileResult {
  ok: boolean;
  shareName?: string;
  filePath?: string;
  bytesRead?: number;
  content?: string;
  error?: string;
}

export interface NasStorageDeleteFileResult {
  ok: boolean;
  transport?: string;
  shareName?: string;
  filePath?: string;
  alreadyMissing?: boolean;
  requiresAuth?: boolean;
  message?: string;
  error?: string;
}

export interface NasScannedMediaFile {
  name: string;
  path: string;
  dirPath: string;
  sizeBytes: number;
  inferredKind: MediaKind;
}

export interface NasMediaFolderScanBreakdown {
  moviesCount: number;
  moviesBytes: number;
  seriesCount: number;
  seriesBytes: number;
  musicCount: number;
  musicBytes: number;
  videosCount: number;
  videosBytes: number;
  imagesCount: number;
  imagesBytes: number;
  otherCount: number;
  otherBytes: number;
}

export interface NasMediaFolderScanResult {
  ok: boolean;
  host?: string;
  shareName?: string;
  scanMode?: NasScanFolderMode;
  scannedFolders: string[];
  files: NasScannedMediaFile[];
  volumeTotalBytes?: number;
  volumeFreeBytes?: number;
  volumeUsedBytes?: number;
  volumeSource?: string;
  scannedTotalBytes?: number;
  scannedFilesCount?: number;
  truncated?: boolean;
  mediaBreakdown?: NasMediaFolderScanBreakdown;
  error?: string;
}

export type OfflineDownloadCategory = MediaKind;

export interface OfflineDownloadEntry {
  downloadKey: string;
  mediaId: string;
  title: string;
  kind: OfflineDownloadCategory;
  genre: string;
  year: number;
  coverUrl: string;
  synopsis: string;
  nasPath: string;
  fileName: string;
  mimeType: string;
  fileFormat?: string;
  fileSizeLabel?: string;
  byteSize: number;
  hasMediaBlob: boolean;
  sourceUrl?: string;
  downloadedAt: string;
  totalDurationMinutes: number;
  fsk?: FskLevel;
  episode?: {
    season: number;
    episode: number;
    title: string;
    summary: string;
    durationMinutes: number;
    nasPath: string;
    fileSize: string;
    screenshotUrl?: string;
    watched?: boolean;
  };
  mediaSnapshot: NasMediaItem;
}

export interface DeviceStorageConsentState {
  granted: boolean;
  grantedAt?: string;
  storageMode: 'device_app_storage' | 'device_folder';
  folderLabel: string;
  persistedStorage?: boolean;
}

export interface OfflineDownloadProgress {
  downloadKey: string;
  mediaId: string;
  title: string;
  status: 'downloading' | 'error';
  loadedBytes: number;
  totalBytes: number | null;
  percent: number | null;
  error?: string;
}

export interface AdminTmdbConfigStatus {
  configured: boolean;
  hasApiKey: boolean;
  hasReadToken: boolean;
  apiKeyMasked: string | null;
  readTokenMasked: string | null;
  source: 'nas' | 'env' | 'nas+env' | 'none';
  updatedAt: string | null;
  updatedBy: string | null;
}

export interface NasBridgeTmdbConfigPayload {
  apiKey?: string;
  readToken?: string;
  updatedAt?: string | null;
  updatedBy?: string | null;
}

export interface NasMusicPlaylist {
  id: string;
  name: string;
  itemIds: string[];
  createdAt: string;
  updatedAt: string;
}

export type SleepTimerMode = 'off' | '15' | '30' | '45' | '60' | '90' | 'end_of_item' | 'clock';

export interface ExternalSubtitleCue {
  startSec: number;
  endSec: number;
  text: string;
}

export interface ExternalSubtitleSearchResult {
  id: string;
  language: string;
  languageCode: string;
  label: string;
  format: 'srt' | 'vtt';
  source: 'nas' | 'online';
  downloadUrl: string;
}

export type PhotoSlideshowTransition =
  | 'fade'
  | 'slide'
  | 'zoom'
  | 'ken_burns'
  | 'blur'
  | 'cut';

export type PhotoSlideshowFitMode = 'contain' | 'cover';

export interface PhotoSlideshowOptions {
  intervalSec: number;
  kenBurns: boolean;
  transition: PhotoSlideshowTransition;
  transitionDurationMs: number;
  shuffle: boolean;
  loop: boolean;
  fitMode: PhotoSlideshowFitMode;
  showCaptions: boolean;
  musicItemId?: string | null;
  musicVolume?: number;
  albumSoundtracks?: Record<string, string>;
}

export const DEFAULT_PHOTO_SLIDESHOW_OPTIONS: PhotoSlideshowOptions = {
  intervalSec: 6,
  kenBurns: true,
  transition: 'fade',
  transitionDurationMs: 700,
  shuffle: false,
  loop: true,
  fitMode: 'contain',
  showCaptions: true,
  musicItemId: null,
  musicVolume: 0.75,
  albumSoundtracks: {},
};

const VALID_SLIDESHOW_TRANSITIONS = new Set<PhotoSlideshowTransition>([
  'fade',
  'slide',
  'zoom',
  'ken_burns',
  'blur',
  'cut',
]);

export function normalizeAlbumSoundtracksMap(raw?: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const entries = Object.entries(raw as Record<string, unknown>);
  const out: Record<string, string> = {};
  for (const [k, v] of entries.slice(0, 200)) {
    const cleanKey = k.trim().slice(0, 180);
    if (!cleanKey || typeof v !== 'string') continue;
    const cleanVal = v.trim().slice(0, 200);
    if (cleanVal) {
      out[cleanKey] = cleanVal;
    }
  }
  return out;
}

export function normalizePhotoSlideshowOptions(
  raw?: Partial<PhotoSlideshowOptions> | null
): PhotoSlideshowOptions {
  const rawInterval = Number(raw?.intervalSec);
  const intervalSec =
    Number.isFinite(rawInterval) && rawInterval >= 2
      ? Math.max(2, Math.min(120, Math.round(rawInterval)))
      : DEFAULT_PHOTO_SLIDESHOW_OPTIONS.intervalSec;

  const rawTransMs = Number(raw?.transitionDurationMs);
  const transitionDurationMs =
    Number.isFinite(rawTransMs) && rawTransMs >= 200
      ? Math.max(200, Math.min(2500, Math.round(rawTransMs / 50) * 50))
      : DEFAULT_PHOTO_SLIDESHOW_OPTIONS.transitionDurationMs;

  const transition: PhotoSlideshowTransition =
    raw?.transition && VALID_SLIDESHOW_TRANSITIONS.has(raw.transition)
      ? raw.transition
      : DEFAULT_PHOTO_SLIDESHOW_OPTIONS.transition;

  const fitMode: PhotoSlideshowFitMode =
    raw?.fitMode === 'cover' ? 'cover' : 'contain';

  const rawVol = Number(raw?.musicVolume);
  const musicVolume =
    Number.isFinite(rawVol) && rawVol >= 0 && rawVol <= 1
      ? Math.round(rawVol * 100) / 100
      : DEFAULT_PHOTO_SLIDESHOW_OPTIONS.musicVolume ?? 0.75;

  const musicItemId =
    typeof raw?.musicItemId === 'string' && raw.musicItemId.trim().length > 0
      ? raw.musicItemId.trim().slice(0, 200)
      : null;

  const albumSoundtracks = normalizeAlbumSoundtracksMap(raw?.albumSoundtracks);

  return {
    intervalSec,
    kenBurns:
      raw?.kenBurns !== undefined ? Boolean(raw.kenBurns) : transition === 'ken_burns' || true,
    transition,
    transitionDurationMs,
    shuffle: raw?.shuffle === true,
    loop: raw?.loop !== false,
    fitMode,
    showCaptions: raw?.showCaptions !== false,
    musicItemId,
    musicVolume,
    albumSoundtracks,
  };
}

export const GOOGLE_TV_MAX_CHANNELS = 4;
export const GOOGLE_TV_MIN_CARDS = 10;
export const GOOGLE_TV_MAX_CARDS = 20;

export const GOOGLE_TV_NON_PUBLISHABLE_ROW_KEYS: ReadonlySet<HomeRowKey> = new Set<HomeRowKey>([
  'tv_spotlight',
  'ask_duck',
  'quick_tiles',
  'continue',
]);

export const HOME_ROW_TEXT_META: Record<
  HomeRowKey,
  {
    label: string;
    description: string;
  }
> = {
  tv_spotlight: {
    label: 'TV-Spotlight / Weiterschauen',
    description: 'Große TV-Bühne mit direktem Fortsetzen & Details',
  },
  ask_duck: {
    label: 'Frag die Ente',
    description: 'Komplexe KI- & Sprachsuche über das gesamte NAS-Archiv',
  },
  recommendations: {
    label: 'Dein Enten Assistent empfiehlt',
    description: 'KI-Empfehlungen & Spotlight-Slider nach deinem Sehverhalten',
  },
  duck_radar: {
    label: 'Enten-Radar',
    description: 'Slider mit Serienstarts, neuen Folgen & Filmstarts',
  },
  quick_tiles: {
    label: 'Schnellstart-Rubriken (Design 3)',
    description: 'Schnellstart-Kacheln (Filme, Serien, Watchlist, Musik, …) in Design 3',
  },
  movie: {
    label: 'Filme',
    description: 'Kino & Dokus direkt vom NAS',
  },
  series: {
    label: 'Serien',
    description: 'Serien mit Staffeln & Episoden',
  },
  continue: {
    label: 'Weiterschauen',
    description: 'Angefangene Filme & begonnene Serien',
  },
  recent: {
    label: 'Zuletzt angesehen',
    description: 'Dein aktueller NAS-Wiedergabeverlauf',
  },
  watchlist: {
    label: 'Watchlist',
    description: 'Für später vorgemerkte Filme & Serien',
  },
  recently_added: {
    label: 'Zuletzt hinzugefügt',
    description: 'Neu zum NAS-Archiv hinzugefügte Titel & Dateien',
  },
  image: {
    label: 'Bilder',
    description: 'Alle Bilddateien (JPG, PNG, RAW) auf dem NAS',
  },
  music: {
    label: 'Musik',
    description: 'MP3, FLAC & andere Audiodateien auf dem NAS',
  },
  video: {
    label: 'Video',
    description: 'Alle Videos außerhalb von Filmen & Serien',
  },
  other: {
    label: 'Sonstiges',
    description: 'PDFs, Handbücher, Archive & Dokumente',
  },
};

export interface GoogleTvRubricDescriptor {
  key: HomeRowKey;
  label: string;
  description: string;
}

export function getGoogleTvEligibleRubrics(order?: HomeRowKey[]): GoogleTvRubricDescriptor[] {
  const sourceOrder = Array.isArray(order) && order.length > 0 ? order : DEFAULT_HOME_ROW_ORDER;
  const seen = new Set<HomeRowKey>();
  const result: GoogleTvRubricDescriptor[] = [];

  for (const key of sourceOrder) {
    if (GOOGLE_TV_NON_PUBLISHABLE_ROW_KEYS.has(key) || seen.has(key)) continue;
    const meta = HOME_ROW_TEXT_META[key];
    if (!meta) continue;
    seen.add(key);
    result.push({ key, label: meta.label, description: meta.description });
  }
  for (const key of DEFAULT_HOME_ROW_ORDER) {
    if (GOOGLE_TV_NON_PUBLISHABLE_ROW_KEYS.has(key) || seen.has(key)) continue;
    const meta = HOME_ROW_TEXT_META[key];
    if (!meta) continue;
    seen.add(key);
    result.push({ key, label: meta.label, description: meta.description });
  }
  return result;
}

export function normalizeGoogleTvSelectedChannels(
  raw?: unknown,
  blockedRubrics?: ReadonlyArray<HomeRowKey>
): HomeRowKey[] {
  if (!Array.isArray(raw)) return [];
  const validKeys = new Set<HomeRowKey>(getGoogleTvEligibleRubrics().map((r) => r.key));
  const blockedSet = new Set<HomeRowKey>(blockedRubrics ?? []);
  const seen = new Set<HomeRowKey>();
  const out: HomeRowKey[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const key = entry as HomeRowKey;
    if (!validKeys.has(key) || blockedSet.has(key) || seen.has(key)) continue;
    seen.add(key);
    out.push(key);
    if (out.length >= GOOGLE_TV_MAX_CHANNELS) break;
  }
  return out;
}

export interface GoogleTvChannelCard {
  mediaId: string;
  title: string;
  subtitle: string;
  description: string;
  coverUrl: string;
  kind: MediaKind;
  season?: number;
  episode?: number;
  lastEngagementMs?: number;
}

export interface GoogleTvChannelPayload {
  channelKey: HomeRowKey;
  channelTitle: string;
  cards: GoogleTvChannelCard[];
}

export interface GoogleTvDeviceRecord {
  deviceId: string;
  deviceName: string;
  deviceKind: 'tv' | 'tablet' | 'mobile' | 'desktop';
  isTv: boolean;
  lastSeenAt: string;
  firstSetupByUsername: string | null;
  priorityUsername: string | null;
  priorityAutoAssigned: boolean;
  publishedChannelKeys: HomeRowKey[];
  publishedChannelLabels: string[];
  publishedAt: string | null;
  updatedAt: string;
}

export interface GoogleTvNativeChannelStatus {
  supported: boolean;
  isTv: boolean;
  browsableChannelKeys: string[];
  pendingApprovalKeys: string[];
  declinedChannelKeys: string[];
  syncState: string;
  lastSyncedAtMs: number;
}

export interface GoogleTvStateResponse {
  device: GoogleTvDeviceRecord;
  priorityUsername: string | null;
  priorityDisplayName: string | null;
  priorityUserFskLimit: FskLevel;
  priorityAutoAssigned: boolean;
  effectiveChannels: HomeRowKey[];
  blockedRubrics: HomeRowKey[];
  priorityWatchlistIds?: string[];
  priorityHistoryMap?: Record<string, { watchedMinutes: number; updatedAt: string | null; currentEpisode?: EpisodeInfo }>;
}

export interface AdminGoogleTvOverviewResponse {
  devices: GoogleTvDeviceRecord[];
  blockedRubrics: HomeRowKey[];
  users: Array<{
    username: string;
    displayName: string;
    role: 'admin' | 'family';
    fskLimit: FskLevel;
    googleTvSelectedChannels: HomeRowKey[];
  }>;
}


