import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Play,
  Pause,
  Volume2,
  Subtitles,
  SkipForward,
  SkipBack,
  CheckCircle2,
  ListVideo,
  ListPlus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Bookmark,
  BookmarkPlus,
  Cast,
  ListTree,
  Tv,
  Tablet,
  Smartphone,
  Monitor,
  ExternalLink,
  AlertCircle,
  Camera,
  SlidersHorizontal,
  Download,
  FileText,
  Music,
  VolumeX,
  RefreshCw,
  Loader2,
  Settings,
  Settings2,
  Sparkles,
  AudioLines,
  RotateCcw,
  Minus,
  Plus,
  Moon,
  PictureInPicture2,
  Minimize2,
  Upload,
  Search,
  Shuffle,
  Repeat,
  Repeat1,
  LightbulbOff,
  Clock,
  Copy,
  Disc,
  FolderOpen,
  Info,
  Maximize2,
  Mic2,
  MonitorSmartphone,
  Radio,
  RotateCw,
  Users,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  DEFAULT_USER_PREFERENCES,
  ExternalSubtitleCue,
  ExternalSubtitleSearchResult,
  HouseholdDevicePresence,
  MediaChapterItem,
  MediaChaptersResponse,
  MediaLyricsResponse,
  NasMediaItem,
  NasSeriesEpisode,
  PhotoExifInfo,
  PlaybackQueueItem,
  PlayerBottomBarItemId,
  PlayerEqualizerPresetId,
  PlayerNightMode,
  PlayerSubtitleBg,
  PlayerSubtitleColor,
  PlayerSubtitleSize,
  SceneBookmarkItem,
  SleepTimerMode,
  SmartHomeRemoteState,
  UserPreferences,
  WatchTogetherRoomState,
  normalizePlayerBottomBarDisplayMode,
  normalizePlayerBottomBarLayout,
  normalizePlayerTopRow2,
  normalizePlayerTopRow2DisplayMode,
} from '../types/marcente';
import {
  MISSING_MEDIA_COVER_URL,
  resolveEffectiveMediaCoverUrl,
} from '../data/coverAssets';
import {
  CastStateSnapshot,
  DiscoveredCastDevice,
  connectChromecastDevice,
  disconnectChromecast,
  discoverChromecastDevices,
  getSavedManualChromecastHost,
  loadItemOnChromecast,
  readCastSnapshot,
  requestChromecastSession,
  saveManualChromecastHost,
  subscribeCastState,
  syncChromecastPlayback,
} from '../lib/chromecast';
import {
  captureNativeInAppVideoFrame,
  controlNativeInAppVideoPlayback,
  enterNativePip,
  exitBrowserImmersiveFullscreen,
  getNasBaseUrl,
  getNativeMediaProxyBaseUrl,
  hasNativeInAppVideoPlayer,
  inferMimeTypeFromPath,
  isBrowserFullscreenActive,
  isBrowserFullscreenSupported,
  isEphemeralLocalProxyUrl,
  isLiveLocalProxyUrl,
  isNativeAndroidShell,
  isNativePipSupported,
  nasFetch,
  NativeInAppPlayerState,
  NativePlayerTrackOption,
  notifyNativeInternalMediaPlayerOpen,
  openNativeExternalPlayer,
  requestBrowserImmersiveFullscreen,
  resolvePlayableNasMediaUrl,
  setNativeBackgroundAudioActive,
  setNativeMiniPlayerRect,
  setNativePlayerImmersiveFullscreen,
  setNativeVideoPipEligible,
  startNativeInAppVideoPlayback,
  updateNativeMediaSession,
} from '../lib/nasClient';
import { isLocalFallbackToken, readLocalOnboardingBuffer } from '../lib/localBufferStore';
import { canAttemptMp4MseFallback, startMp4MsePlayback } from '../lib/mp4MseFallback';
import { detectDisplayInsetsSnapshot, TV_PREVIEW_CHANGE_EVENT } from '../lib/deviceDisplay';
import {
  SpatialDirection,
  activateTvTextInput,
  deactivateTvTextInput,
  findNextSpatialElement,
  focusSpatialElement,
  isTvTextInputControl,
  pickInitialSpatialElementInScope,
  shouldThrottleSpatialRepeat,
  shouldYieldNavigationKey,
} from '../lib/spatialNav';
import { LiveClockBadge } from './LiveClockBadge';
import { EntenPlayerSettingsPanel } from './EntenPlayerSettingsPanel';
import { AudioNowPlayingVisualizer } from './AudioNowPlayingVisualizer';
import {
  EQUALIZER_BANDS,
  EQUALIZER_FLAT_BANDS,
  EQUALIZER_MAX_GAIN_DB,
  EQUALIZER_MIN_GAIN_DB,
  EQUALIZER_PRESETS,
  NIGHT_MODE_PRESETS,
  type ReplayGainStatusSnapshot,
  applyMediaEqualizer,
  applyMediaNightMode,
  applyMediaReplayGain,
  classifyMediaAudioFilterSupport,
  formatEqualizerDb,
  getEqualizerPresetMeta,
  getReplayGainStatusForElement,
  normalizeEqualizerBands,
  normalizeEqualizerPresetId,
  normalizePlayerNightMode,
  probeExternalStreamCorsSupport,
  releaseMediaAudioGraph,
  resolveEqualizerGains,
  setDesiredEqualizerGainsForElement,
  setDesiredNightModeForElement,
  setDesiredReplayGainForElement,
} from '../lib/audioEqualizer';
import {
  extractPhotoAlbumFolder,
  formatExifCameraLabel,
  formatExifDateGerman,
  formatExifExposureLine,
} from '../lib/photoAlbums';
import { extractMusicTrackMeta, parseLrcTextClient } from '../lib/musicLibrary';
import {
  WatchTogetherClient,
  WatchTogetherServerEvent,
  WatchTogetherSocketStatus,
} from '../lib/watchTogetherClient';

export type PlayerDeviceMode = 'tv' | 'tablet' | 'mobile' | 'desktop';

export interface PlayerDeviceState {
  deviceMode: PlayerDeviceMode;
  isTv: boolean;
  isAndroidTv: boolean;
  isGoogleTv: boolean;
  isSmartphone: boolean;
  isTablet: boolean;
}

function detectPlayerDeviceState(): PlayerDeviceState {
  const snap = detectDisplayInsetsSnapshot();
  const deviceMode: PlayerDeviceMode = snap.isTv
    ? 'tv'
    : snap.deviceForm === 'phone'
      ? 'mobile'
      : snap.deviceForm === 'tablet'
        ? 'tablet'
        : 'desktop';
  return {
    deviceMode,
    isTv: snap.isTv,
    isAndroidTv: snap.isAndroidTv,
    isGoogleTv: snap.isGoogleTv,
    isSmartphone: deviceMode === 'mobile',
    isTablet: deviceMode === 'tablet',
  };
}

const DEVICE_LABELS: Record<PlayerDeviceMode, string> = {
  tv: 'TV-Modus',
  tablet: 'Tablet-Modus',
  mobile: 'Handy-App',
  desktop: 'Kino-Modus',
};

interface HtmlAudioTrackOption {
  index: number;
  label: string;
  language: string;
  enabled: boolean;
}

interface VideoQualitySummary {
  tierLabel: string | null;
  dimensionsLabel: string | null;
  nextUpscaleTier: string | null;
}

function formatAudioTrackLanguage(lang?: string | null): string {
  const clean = (lang || '').trim().toLowerCase();
  if (!clean) return '';
  if (clean === 'de' || clean === 'deu' || clean === 'ger') return 'Deutsch';
  if (clean === 'en' || clean === 'eng') return 'Englisch';
  if (clean === 'fr' || clean === 'fra' || clean === 'fre') return 'Französisch';
  if (clean === 'es' || clean === 'spa') return 'Spanisch';
  if (clean === 'it' || clean === 'ita') return 'Italiano';
  if (clean === 'ja' || clean === 'jpn') return 'Japanisch';
  return clean.toUpperCase();
}

function resolveVideoQualitySummary(
  dims: { width: number; height: number } | null,
  item: NasMediaItem,
  tvUpscalingActive: boolean,
  isVideoContext = true
): VideoQualitySummary {
  const w = dims?.width ?? 0;
  const h = dims?.height ?? 0;
  const dimensionsLabel = w > 0 && h > 0 ? `${w}×${h}` : null;

  let tierLabel: string | null = null;
  let nextUpscaleTier: string | null = null;

  if (w > 0 && h > 0) {
    if (w >= 3800 || h >= 2000) {
      tierLabel = '4K (2160p)';
      nextUpscaleTier = tvUpscalingActive ? '4K + Feinzeichnung' : null;
    } else if (w >= 2500 || h >= 1400) {
      tierLabel = '1440p (QHD)';
      nextUpscaleTier = tvUpscalingActive ? '4K (2160p)' : null;
    } else if (w >= 1880 || h >= 1000) {
      tierLabel = '1080p';
      nextUpscaleTier = tvUpscalingActive ? '4K (2160p)' : null;
    } else if (w >= 1240 || h >= 680) {
      tierLabel = '720p';
      nextUpscaleTier = tvUpscalingActive ? '1080p' : null;
    } else {
      tierLabel = h >= 540 ? '576p (SD)' : h >= 440 ? '480p (SD)' : `${h}p (SD)`;
      nextUpscaleTier = tvUpscalingActive ? '720p' : null;
    }
  } else {
    const matchedEp =
      item.currentEpisode && Array.isArray(item.episodes)
        ? item.episodes.find(
            (ep) =>
              ep.season === item.currentEpisode?.season &&
              ep.episode === item.currentEpisode?.episode
          )
        : undefined;
    const hintText = `${item.codec || ''} ${item.fileFormat || ''} ${item.nasPath || ''} ${
      matchedEp?.nasPath || ''
    } ${item.uploadedFileName || ''} ${item.title || ''} ${item.originalTitle || ''}`;
    if (/2160p|\b4k\b|\buhd\b/i.test(hintText)) {
      tierLabel = '4K (2160p)';
      nextUpscaleTier = tvUpscalingActive ? '4K + Feinzeichnung' : null;
    } else if (/1440p|\b2k\b|\bqhd\b/i.test(hintText)) {
      tierLabel = '1440p';
      nextUpscaleTier = tvUpscalingActive ? '4K (2160p)' : null;
    } else if (/1080p|\bfull[\s_-]*hd\b|\bfhd\b/i.test(hintText)) {
      tierLabel = '1080p';
      nextUpscaleTier = tvUpscalingActive ? '4K (2160p)' : null;
    } else if (/720p|\bhdrip\b|\bhdtv\b|\bhd\b/i.test(hintText)) {
      tierLabel = '720p';
      nextUpscaleTier = tvUpscalingActive ? '1080p' : null;
    } else if (/576p|480p|\bdvdrip\b|\bsd\b/i.test(hintText)) {
      tierLabel = 'SD';
      nextUpscaleTier = tvUpscalingActive ? '720p' : null;
    } else if (isVideoContext) {
      const codecOrFormatMatch = hintText.match(
        /\b(HEVC|H\.?265|H\.?264|AVC|AV1|VP9|MKV|MP4|WEBM|MOV|AVI)\b/i
      );
      const shortFormat = codecOrFormatMatch ? codecOrFormatMatch[1].toUpperCase() : null;
      tierLabel = shortFormat ? `Original · ${shortFormat}` : 'Original';
      nextUpscaleTier = tvUpscalingActive ? 'Upscaling' : null;
    }
  }

  return {
    tierLabel,
    dimensionsLabel,
    nextUpscaleTier,
  };
}

function parseSubtitleTimestampSec(rawTs: string): number {
  const clean = rawTs.trim().replace(',', '.').split(/\s+/)[0] || '0';
  const parts = clean.split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return parts[0] || 0;
}

function parseSubtitleTextToCues(rawContent: string): ExternalSubtitleCue[] {
  const normalized = rawContent.replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '');
  const blocks = normalized.split(/\n{2,}/);
  const cues: ExternalSubtitleCue[] = [];
  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trimEnd())
      .filter((l) => l.length > 0);
    if (lines.length === 0) continue;
    if (/^WEBVTT/i.test(lines[0]) || /^NOTE\b/i.test(lines[0])) continue;
    const arrowIdx = lines.findIndex((l) => l.includes('-->'));
    if (arrowIdx < 0) continue;
    const timingLine = lines[arrowIdx];
    const [rawStart, rawEnd] = timingLine.split('-->');
    if (!rawStart || !rawEnd) continue;
    const startSec = parseSubtitleTimestampSec(rawStart);
    const endSec = parseSubtitleTimestampSec(rawEnd);
    const textLines = lines
      .slice(arrowIdx + 1)
      .map((l) => l.replace(/<[^>]*>/g, '').trim())
      .filter(Boolean);
    if (textLines.length === 0 || endSec <= startSec) continue;
    cues.push({
      startSec,
      endSec,
      text: textLines.join('\n'),
    });
  }
  return cues;
}

function formatSubtitleOffset(offsetSec: number): string {
  const rounded = Math.round(offsetSec * 10) / 10;
  if (Math.abs(rounded) < 0.05) return '0.0 s';
  const prefix = rounded > 0 ? '+' : '';
  return `${prefix}${rounded.toFixed(1)} s`;
}

function formatSleepCountdown(seconds: number): string {
  const abs = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(abs / 3600);
  const mins = Math.floor((abs % 3600) / 60);
  const secs = abs % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

const SleepTimerCountdownText = React.memo(function SleepTimerCountdownText({
  mode,
  endMs,
  targetLabel,
  variant,
}: {
  mode: SleepTimerMode;
  endMs: number | null;
  targetLabel: string | null;
  variant: 'pill' | 'tile' | 'sheet';
}) {
  const computeRem = useCallback((): number => {
    if (endMs) return Math.max(0, Math.ceil((endMs - Date.now()) / 1000));
    if (mode !== 'off' && mode !== 'end_of_item' && mode !== 'clock') {
      return Number(mode) * 60;
    }
    return 0;
  }, [endMs, mode]);

  const [remSec, setRemSec] = useState<number>(computeRem);

  useEffect(() => {
    setRemSec(computeRem());
    if (!endMs || (variant !== 'sheet' && mode === 'clock' && Boolean(targetLabel))) {
      return;
    }
    const id = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      setRemSec(Math.max(0, Math.ceil((endMs - Date.now()) / 1000)));
    }, 1000);
    return () => window.clearInterval(id);
  }, [computeRem, endMs, mode, targetLabel, variant]);

  if (variant === 'pill') {
    if (mode === 'end_of_item') return <>Ende</>;
    if (mode === 'clock' && targetLabel) return <>{targetLabel}</>;
    return <>{formatSleepCountdown(remSec)}</>;
  }
  if (variant === 'tile') {
    if (mode === 'off') return <>Aus</>;
    if (mode === 'end_of_item') return <>Bis Ende</>;
    if (mode === 'clock' && targetLabel) return <>Bis {targetLabel}</>;
    return <>{formatSleepCountdown(remSec)}</>;
  }
  if (mode === 'off') return <>Sleep-Timer deaktiviert</>;
  if (mode === 'end_of_item') return <>Stoppt automatisch nach Ende des aktuellen Titels</>;
  if (mode === 'clock' && targetLabel) {
    return <>Stoppt um {targetLabel} Uhr (noch {formatSleepCountdown(remSec)})</>;
  }
  return (
    <>
      Wiedergabe pausiert in {formatSleepCountdown(remSec)}
      {targetLabel ? ` (um ${targetLabel} Uhr)` : ''}
    </>
  );
});

function formatClockHHMM(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function getDefaultSleepClockString(offsetMinutes = 30): string {
  return formatClockHHMM(new Date(Date.now() + offsetMinutes * 60_000));
}

function shiftClockHHMM(hhmm: string, deltaMinutes: number): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  const baseMins = match
    ? Math.min(23, Math.max(0, Number(match[1]))) * 60 + Math.min(59, Math.max(0, Number(match[2])))
    : new Date().getHours() * 60 + new Date().getMinutes();
  const next = ((baseMins + deltaMinutes) % 1440 + 1440) % 1440;
  const h = Math.floor(next / 60);
  const m = next % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function getUpcomingHalfHourClockTargets(count = 4): string[] {
  const now = new Date();
  const curMins = now.getHours() * 60 + now.getMinutes();
  let slot = Math.ceil((curMins + 5) / 30) * 30;
  const out: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const wrapped = ((slot % 1440) + 1440) % 1440;
    const h = Math.floor(wrapped / 60);
    const m = wrapped % 60;
    out.push(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
    slot += 30;
  }
  return out;
}

function formatSeekBadge(seconds: number): string {
  const abs = Math.max(1, Math.round(Math.abs(seconds)));
  if (abs < 60) return `${abs}s`;
  const mins = Math.floor(abs / 60);
  const rem = abs % 60;
  return rem === 0 ? `${mins}m` : `${mins}m ${rem}s`;
}

function formatSeekAria(seconds: number): string {
  const abs = Math.max(1, Math.round(Math.abs(seconds)));
  if (abs < 60) return `${abs} Sekunden`;
  const mins = Math.floor(abs / 60);
  const rem = abs % 60;
  if (rem === 0) return mins === 1 ? '1 Minute' : `${mins} Minuten`;
  return `${mins} Min. ${rem} Sek.`;
}

function formatDurationClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

const IMAGE_EXT_RE = /\.(jpg|jpeg|png|webp|gif|bmp|heic|heif|avif|svg|tiff|tif)$/i;
const AUDIO_EXT_RE =
  /\.(mp3|mp2|flac|wav|ogg|oga|opus|m4a|aac|wma|m4b|alac|aiff|aif|mka|amr|mid|midi|ac3|dts|ape|wv)$/i;
const VIDEO_EXT_RE =
  /\.(mp4|mpeg4|webm|mov|m4v|mkv|avi|ts|m2ts|mts|mpg|mpeg|m2v|mpv|wmv|asf|wtv|dvr-ms|mxf|flv|f4v|3gp|3g2|3gp2|ogv|vob|divx|rmvb|m3u8)$/i;
const REQUIRES_TRANSCODE_VIDEO_EXT_RE =
  /\.(avi|divx|wmv|asf|wtv|dvr-ms|mxf|flv|f4v|ts|m2ts|mts|mpg|mpeg|m2v|mpv|vob|rmvb)$/i;
const REQUIRES_TRANSCODE_AUDIO_EXT_RE = /\.(wma|ac3|dts|amr|aiff|aif|ape|wv|mka)$/i;
const TEXT_DOC_EXT_RE =
  /\.(txt|md|markdown|json|csv|xml|log|yml|yaml|ini|conf|srt|vtt|kt|py|ts|tsx|js|jsx|html|css|sql|sh)$/i;
const PDF_EXT_RE = /\.pdf$/i;

function extractMediaPathCandidates(item: NasMediaItem): string[] {
  const candidates: string[] = [];
  const pushClean = (raw?: string | null) => {
    const trimmed = (raw || '').trim();
    if (!trimmed) return;
    candidates.push(trimmed);
    const beforeQuery = trimmed.split(/[?#]/)[0].trim();
    if (beforeQuery) candidates.push(beforeQuery);
  };

  pushClean(item.nasPath);
  pushClean(item.uploadedFileName);

  if (item.mediaUrl) {
    pushClean(item.mediaUrl);
    try {
      const parsed = new URL(item.mediaUrl, 'http://localhost');
      if (parsed.pathname) candidates.push(parsed.pathname);
      for (const key of ['path', 'file', 'filename', 'name']) {
        const val = parsed.searchParams.get(key);
        if (val) pushClean(val);
      }
    } catch {
      // Fallback auf rohe URL
    }
  }

  const fmtToken = (item.fileFormat || '')
    .trim()
    .split(/[\s·(]/)[0]
    .replace(/^\./, '')
    .toLowerCase();
  if (fmtToken && /^[a-z0-9-]{2,8}$/.test(fmtToken)) {
    candidates.push(`format.${fmtToken}`);
  }

  return candidates;
}

function hasExtensionInCandidates(candidates: string[], extRegex: RegExp): boolean {
  return candidates.some((candidate) => {
    const clean = candidate.split(/[?#]/)[0].trim();
    return Boolean(clean && extRegex.test(clean));
  });
}

function isBackendTranscodableUrl(url?: string | null): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.startsWith('blob:') || trimmed.startsWith('data:')) return false;
  if (/^https?:\/\/127\.0\.0\.1:\d+\//i.test(trimmed)) return false;
  return /\/api\/nas\/(?:media\/[^/]+\/stream|storage\/stream)(?:[?#]|$)/i.test(trimmed);
}

function buildTranscodedStreamUrl(
  rawUrl: string,
  startSec: number,
  audioTrackIndex = 0
): string {
  const trimmed = rawUrl.trim();
  const isRelative = trimmed.startsWith('/');
  const safeAudioIdx =
    Number.isFinite(audioTrackIndex) && audioTrackIndex > 0 ? Math.floor(audioTrackIndex) : 0;
  try {
    const parsed = new URL(trimmed, 'http://localhost');
    parsed.searchParams.delete('download');
    parsed.searchParams.set('transcode', '1');
    if (startSec > 0) {
      parsed.searchParams.set('start', String(Math.floor(startSec)));
    } else {
      parsed.searchParams.delete('start');
    }
    if (safeAudioIdx > 0) {
      parsed.searchParams.set('audioTrack', String(safeAudioIdx));
    } else {
      parsed.searchParams.delete('audioTrack');
    }
    return isRelative ? `${parsed.pathname}${parsed.search}${parsed.hash}` : parsed.toString();
  } catch {
    const sep = trimmed.includes('?') ? '&' : '?';
    const startPart = startSec > 0 ? `&start=${Math.floor(startSec)}` : '';
    const audioPart = safeAudioIdx > 0 ? `&audioTrack=${safeAudioIdx}` : '';
    return `${trimmed}${sep}transcode=1${startPart}${audioPart}`;
  }
}

export interface MiniPlayerControlHandle {
  togglePlayPause: () => void;
  next: () => void;
  prev: () => void;
  seekToSec: (sec: number) => void;
  close: () => void;
  cycleSleepTimer: () => void;
}

export interface MiniPlayerLiveState {
  isPlaying: boolean;
  currentSec: number;
  durationSec: number;
  sleepRemainingSec: number | null;
  sleepMode: SleepTimerMode;
  sleepTargetTimeLabel?: string | null;
}

interface MediaPlayerModalProps {
  item: NasMediaItem;
  playbackInstanceKey?: number;
  queue: PlaybackQueueItem[];
  libraryItems: NasMediaItem[];
  onClose: () => void;
  onPlaybackEnded: (allowAutoAdvance?: boolean) => void;
  onSyncProgress: (
    mediaId: string,
    watchedMinutes: number,
    incrementEpisode?: boolean,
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
  ) => Promise<void>;
  onPlayNext: () => void;
  onPlayPrevious?: () => void;
  canPlayPrevious?: boolean;
  onPlayDirectEpisode?: (seriesItem: NasMediaItem, episode: NasSeriesEpisode) => void;
  onPlayLibraryItem?: (nextItem: NasMediaItem) => void;
  onPlayQueueIndex: (index: number) => void;
  onAddToQueue: (item: NasMediaItem, episode?: NasSeriesEpisode) => void;
  onPrependPlayNext?: (item: NasMediaItem, episode?: NasSeriesEpisode) => void;
  onRemoveFromQueue: (queueId: string) => void;
  onMoveQueueItem: (queueId: string, direction: 'up' | 'down') => void;
  onMoveQueueItemToFront?: (queueId: string) => void;
  onClearQueue: () => void;
  endlessMixNotice?: string | null;
  onFillEndlessMixNow?: () => void;
  onRefreshMediaUrl?: (item: NasMediaItem) => Promise<string | undefined> | string | undefined;
  smartHomeState?: SmartHomeRemoteState | null;
  preferences?: UserPreferences;
  onUpdatePreferences?: (patch: Partial<UserPreferences>) => Promise<boolean> | void;
  controlsTimeoutSec?: number;
  seekBackwardSec?: number;
  seekForwardSec?: number;
  batterySaverReducePolling?: boolean;
  minimized?: boolean;
  onToggleMinimize?: () => void;
  onMiniPlayerStateChange?: (state: MiniPlayerLiveState | null) => void;
  miniPlayerControlRef?: React.MutableRefObject<MiniPlayerControlHandle | null>;
  shuffleEnabled?: boolean;
  onToggleShuffle?: () => void;
  repeatMode?: 'off' | 'all' | 'one';
  onCycleRepeatMode?: () => void;
  authToken?: string | null;
  onTurnOffSmartHomeLights?: () => Promise<void> | void;
  onPlayWatchTogetherMedia?: (
    mediaId: string,
    season?: number,
    episode?: number,
    resumeSec?: number
  ) => void;
  initialResumeSec?: number | null;
  initialStartPaused?: boolean;
  handoverDevices?: HouseholdDevicePresence[];
  myDeviceId?: string;
  onSendHandover?: (
    targetDeviceId: string | null,
    opts: {
      positionSec: number;
      isPlaying: boolean;
      playbackRate: number;
      closeAfter?: boolean;
    }
  ) => Promise<boolean>;
  openHandoverSheetSignal?: number;
}

function isConnectionOrStreamExpiredError(msg?: string | null): boolean {
  if (!msg) return false;
  return /ConnectException|Failed to connect|ECONNREFUSED|ERR_CONNECTION_REFUSED|Stream expired|HTTP 404|Failed to fetch|MEDIA_ERR_NETWORK|Socket|timed out/i.test(
    msg
  );
}

function resolveFallbackUrlFromBuffer(item: NasMediaItem, forceRefresh = false): string | undefined {
  try {
    const buf = readLocalOnboardingBuffer();
    const conn = buf?.nasConnection;
    const bridgeTarget =
      conn?.host && (conn.fritzPassword || conn.secret)
        ? {
            protocol: conn.protocol,
            host: conn.host,
            port: conn.port,
            shareOrPath: conn.shareOrPath,
            username: conn.username,
            password: conn.secret || conn.fritzPassword,
            secret: conn.secret || conn.fritzPassword,
            fritzPassword: conn.fritzPassword || conn.secret,
            domainOrWorkgroup: conn.domainOrWorkgroup,
            useTls: conn.useTls,
          }
        : null;
    let storedToken: string | null = null;
    try {
      storedToken = window.localStorage.getItem('marcente_token');
    } catch {
      storedToken = null;
    }
    return resolvePlayableNasMediaUrl(item, bridgeTarget, storedToken, { forceRefresh });
  } catch {
    return undefined;
  }
}

let activePlayerHistoryToken: string | null = null;

export const MediaPlayerModal: React.FC<MediaPlayerModalProps> = ({
  item,
  playbackInstanceKey = 0,
  queue,
  libraryItems,
  onClose,
  onPlaybackEnded,
  onSyncProgress,
  onPlayNext,
  onPlayPrevious,
  canPlayPrevious = false,
  onPlayDirectEpisode,
  onPlayLibraryItem,
  onPlayQueueIndex,
  onAddToQueue,
  onPrependPlayNext,
  onRemoveFromQueue,
  onMoveQueueItem,
  onMoveQueueItemToFront,
  onClearQueue,
  endlessMixNotice = null,
  onFillEndlessMixNow,
  onRefreshMediaUrl,
  smartHomeState = null,
  preferences,
  onUpdatePreferences,
  controlsTimeoutSec: propControlsTimeoutSec = 3,
  seekBackwardSec: propSeekBackwardSec = 30,
  seekForwardSec: propSeekForwardSec = 30,
  batterySaverReducePolling = false,
  minimized = false,
  onToggleMinimize,
  onMiniPlayerStateChange,
  miniPlayerControlRef,
  shuffleEnabled = false,
  onToggleShuffle,
  repeatMode = 'off',
  onCycleRepeatMode,
  authToken = null,
  onTurnOffSmartHomeLights,
  onPlayWatchTogetherMedia,
  initialResumeSec = null,
  initialStartPaused = false,
  handoverDevices = [],
  myDeviceId = '',
  onSendHandover,
  openHandoverSheetSignal = 0,
}) => {
  const onPlayWatchTogetherMediaRef = useRef(onPlayWatchTogetherMedia);
  onPlayWatchTogetherMediaRef.current = onPlayWatchTogetherMedia;
  const minimizedRef = useRef(minimized);
  minimizedRef.current = minimized;
  const repeatModeRef = useRef(repeatMode);
  repeatModeRef.current = repeatMode;
  const isInitiallyCompleted =
    item.totalDurationMinutes > 0 &&
    item.watchedMinutes >= item.totalDurationMinutes * 0.95;
  const initialStartMin = isInitiallyCompleted ? 0 : item.watchedMinutes;
  const resolvedInitialStartSec = isInitiallyCompleted
    ? 0
    : typeof initialResumeSec === 'number' &&
        Number.isFinite(initialResumeSec) &&
        initialResumeSec > 0
      ? Math.max(0, Math.round(initialResumeSec))
      : typeof item.watchedSeconds === 'number' && Number.isFinite(item.watchedSeconds)
        ? Math.max(0, Math.floor(item.watchedSeconds))
        : initialStartMin * 60;

  const [playerDeviceState, setPlayerDeviceState] = useState<PlayerDeviceState>(() =>
    detectPlayerDeviceState()
  );
  const deviceMode = playerDeviceState.deviceMode;

  const [localPreferences, setLocalPreferences] = useState<UserPreferences>(() => ({
    ...DEFAULT_USER_PREFERENCES,
    ...(preferences ?? {}),
    playerControlsTimeoutSec:
      preferences?.playerControlsTimeoutSec ?? propControlsTimeoutSec,
    playerSeekBackwardSec: preferences?.playerSeekBackwardSec ?? propSeekBackwardSec,
    playerSeekForwardSec: preferences?.playerSeekForwardSec ?? propSeekForwardSec,
    playerTvUpscalingEnabled: preferences?.playerTvUpscalingEnabled === true,
    playerMobileEnhanceEnabled: preferences?.playerMobileEnhanceEnabled === true,
    playerEqualizerPreset: normalizeEqualizerPresetId(preferences?.playerEqualizerPreset),
    playerEqualizerCustomBands: normalizeEqualizerBands(preferences?.playerEqualizerCustomBands),
    playerTopRow2: normalizePlayerTopRow2(preferences?.playerTopRow2),
    playerTopRow2DisplayMode: normalizePlayerTopRow2DisplayMode(
      preferences?.playerTopRow2DisplayMode
    ),
    playerEndlessMixEnabled: preferences?.playerEndlessMixEnabled !== false,
    playerReplayGainEnabled: preferences?.playerReplayGainEnabled !== false,
    playerSuspendHomeDuringPlayback: preferences?.playerSuspendHomeDuringPlayback !== false,
    playerTvPerformanceMode: preferences?.playerTvPerformanceMode !== false,
  }));

  useEffect(() => {
    if (!preferences) return;
    setLocalPreferences({
      ...DEFAULT_USER_PREFERENCES,
      ...preferences,
      ...(pendingEqPatchRef.current ?? {}),
      playerTvUpscalingEnabled: preferences.playerTvUpscalingEnabled === true,
      playerMobileEnhanceEnabled: preferences.playerMobileEnhanceEnabled === true,
      playerEqualizerPreset: normalizeEqualizerPresetId(
        pendingEqPatchRef.current?.playerEqualizerPreset ?? preferences.playerEqualizerPreset
      ),
      playerEqualizerCustomBands: normalizeEqualizerBands(
        pendingEqPatchRef.current?.playerEqualizerCustomBands ?? preferences.playerEqualizerCustomBands
      ),
      playerTopRow2: normalizePlayerTopRow2(
        pendingEqPatchRef.current?.playerTopRow2 ?? preferences.playerTopRow2
      ),
      playerTopRow2DisplayMode: normalizePlayerTopRow2DisplayMode(
        pendingEqPatchRef.current?.playerTopRow2DisplayMode ?? preferences.playerTopRow2DisplayMode
      ),
      playerEndlessMixEnabled:
        (pendingEqPatchRef.current?.playerEndlessMixEnabled ?? preferences.playerEndlessMixEnabled) !== false,
      playerReplayGainEnabled:
        (pendingEqPatchRef.current?.playerReplayGainEnabled ?? preferences.playerReplayGainEnabled) !== false,
      playerSuspendHomeDuringPlayback:
        (pendingEqPatchRef.current?.playerSuspendHomeDuringPlayback ??
          preferences.playerSuspendHomeDuringPlayback) !== false,
      playerTvPerformanceMode:
        (pendingEqPatchRef.current?.playerTvPerformanceMode ??
          preferences.playerTvPerformanceMode) !== false,
    });
  }, [preferences]);

  const tvPerformanceModeActive =
    (deviceMode === 'tv' || playerDeviceState.isAndroidTv || playerDeviceState.isGoogleTv) &&
    localPreferences.playerTvPerformanceMode !== false;

  const controlsTimeoutSec =
    localPreferences.playerControlsTimeoutSec ?? propControlsTimeoutSec;
  const seekBackwardSec = localPreferences.playerSeekBackwardSec ?? propSeekBackwardSec;
  const seekForwardSec = localPreferences.playerSeekForwardSec ?? propSeekForwardSec;

  const [settingsNotice, setSettingsNotice] = useState<string | null>(null);
  const [settingsSaving, setSettingsSaving] = useState(false);

  const [isPlaying, setIsPlaying] = useState(true);
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const [currentMin, setCurrentMin] = useState(initialStartMin);
  const [simulatedSec, setSimulatedSec] = useState(initialStartMin * 60);
  const simulatedSecRef = useRef(simulatedSec);
  simulatedSecRef.current = simulatedSec;
  const [selectedAudio, setSelectedAudio] = useState(item.audioTracks[0] ?? 'Standard');
  const [selectedAudioTrackIndex, setSelectedAudioTrackIndex] = useState(0);
  const [htmlAudioTracks, setHtmlAudioTracks] = useState<HtmlAudioTrackOption[]>([]);
  const [videoDimensions, setVideoDimensions] = useState<{ width: number; height: number } | null>(
    null
  );
  const [selectedSub, setSelectedSub] = useState('Aus');
  const [syncing, setSyncing] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const controlsVisibleRef = useRef(true);
  controlsVisibleRef.current = controlsVisible;
  const lastWakeMsRef = useRef(0);
  const [browserFullscreenActive, setBrowserFullscreenActive] = useState<boolean>(() =>
    isBrowserFullscreenActive()
  );
  const wasBrowserFullscreenActiveRef = useRef<boolean>(isBrowserFullscreenActive());
  const userExitedBrowserFullscreenRef = useRef<boolean>(false);

  const [activeSheet, setActiveSheet] = useState<
    | 'none'
    | 'options'
    | 'queue'
    | 'cast'
    | 'tracks'
    | 'settings'
    | 'equalizer'
    | 'sleep'
    | 'exif'
    | 'lyrics'
    | 'watch_together'
    | 'chapters'
    | 'handover'
  >('none');
  const activeSheetStateRef = useRef(activeSheet);
  activeSheetStateRef.current = activeSheet;
  const [localMuted, setLocalMuted] = useState(false);
  const [handoverBusyTarget, setHandoverBusyTarget] = useState<string | null>(null);
  const [handoverFeedback, setHandoverFeedback] = useState<string | null>(null);
  const [handoverError, setHandoverError] = useState<string | null>(null);

  // Kapitelmarken, Szenen-Lesezeichen & Spul-Vorschau
  const [fileChapters, setFileChapters] = useState<MediaChapterItem[]>([]);
  const [sceneBookmarks, setSceneBookmarks] = useState<SceneBookmarkItem[]>([]);
  const [chaptersSource, setChaptersSource] = useState<'ffprobe' | 'mp4' | 'none'>('none');
  const [chaptersLoading, setChaptersLoading] = useState<boolean>(false);
  const [bookmarkInputLabel, setBookmarkInputLabel] = useState<string>('');
  const [bookmarkSaving, setBookmarkSaving] = useState<boolean>(false);
  const [bookmarkNotice, setBookmarkNotice] = useState<string | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewThumbCacheRef = useRef<Map<number, string>>(new Map());
  const previewSeekTimerRef = useRef<number | null>(null);
  const previewPendingBucketRef = useRef<number | null>(null);
  const seekPreviewTargetSecRef = useRef<number | null>(null);
  const [seekPreview, setSeekPreview] = useState<{
    hoverSec: number;
    pct: number;
    thumbUrl: string | null;
    chapterLabel: string | null;
  } | null>(null);

  // Sleep Timer state
  const [sleepTimerMode, setSleepTimerMode] = useState<SleepTimerMode>('off');
  const sleepTimerModeRef = useRef<SleepTimerMode>('off');
  sleepTimerModeRef.current = sleepTimerMode;
  const [sleepTimerEndMs, setSleepTimerEndMs] = useState<number | null>(null);
  const [sleepTargetTimeLabel, setSleepTargetTimeLabel] = useState<string | null>(null);
  const [sleepClockInput, setSleepClockInput] = useState<string>(() => getDefaultSleepClockString(30));
  const [sleepTurnOffLights, setSleepTurnOffLights] = useState<boolean>(false);

  // Skip Intro & Next Episode Countdown state
  const [skipIntroDismissed, setSkipIntroDismissed] = useState<boolean>(false);
  const [nextEpisodeDismissed, setNextEpisodeDismissed] = useState<boolean>(false);

  // Einzelbild-Viewer: Zoom, Pan, Drehen & EXIF-Infos
  const [photoZoom, setPhotoZoom] = useState<number>(1);
  const [photoPan, setPhotoPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [photoIsPanning, setPhotoIsPanning] = useState<boolean>(false);
  const [photoRotation, setPhotoRotation] = useState<number>(0);
  const [photoExif, setPhotoExif] = useState<PhotoExifInfo | null>(null);
  const [photoExifLoading, setPhotoExifLoading] = useState<boolean>(false);
  const photoViewportRef = useRef<HTMLDivElement | null>(null);
  const photoPanDragRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);
  const photoPinchRef = useRef<{ startDist: number; startZoom: number } | null>(null);

  // Audio-Crossfade Refs
  const crossfadeSec = Math.max(0, Math.min(12, localPreferences.playerCrossfadeSec ?? 0));
  const outgoingFadeAudioRef = useRef<HTMLAudioElement | null>(null);
  const crossfadeRafRef = useRef<number | null>(null);
  const incomingFadeUntilMsRef = useRef<number>(0);
  const incomingFadeDurationMsRef = useRef<number>(0);
  const crossfadeTriggeredForKeyRef = useRef<string | null>(null);

  // Liedtexte (Lyrics)
  const [lyricsData, setLyricsData] = useState<MediaLyricsResponse | null>(null);
  const [lyricsLoading, setLyricsLoading] = useState<boolean>(false);
  const [lyricsEditorOpen, setLyricsEditorOpen] = useState<boolean>(false);
  const lyricsEditorOpenRef = useRef<boolean>(false);
  lyricsEditorOpenRef.current = lyricsEditorOpen;
  const [lyricsDraftText, setLyricsDraftText] = useState<string>('');
  const [lyricsSaving, setLyricsSaving] = useState<boolean>(false);
  const [lyricsNotice, setLyricsNotice] = useState<string | null>(null);
  const lyricsFileInputRef = useRef<HTMLInputElement | null>(null);
  const lyricsListRef = useRef<HTMLDivElement | null>(null);

  // Watch Together (Heimnetz-Sync)
  const wtClientRef = useRef<WatchTogetherClient | null>(null);
  const [wtRoom, setWtRoom] = useState<WatchTogetherRoomState | null>(null);
  const wtRoomRef = useRef<WatchTogetherRoomState | null>(null);
  wtRoomRef.current = wtRoom;
  const [wtSocketStatus, setWtSocketStatus] = useState<WatchTogetherSocketStatus>('disconnected');
  const [wtJoinCodeInput, setWtJoinCodeInput] = useState<string>('');
  const [wtAllowGuestControl, setWtAllowGuestControl] = useState<boolean>(true);
  const [wtError, setWtError] = useState<string | null>(null);
  const [wtNotice, setWtNotice] = useState<string | null>(null);
  const wtSelfClientIdRef = useRef<string>(
    `wt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  );
  const isRemoteUpdateRef = useRef<boolean>(false);
  const wtPendingSeekSecRef = useRef<number | null>(null);
  const markRemoteUpdateWindow = useCallback(() => {
    isRemoteUpdateRef.current = true;
    window.setTimeout(() => {
      isRemoteUpdateRef.current = false;
    }, 220);
  }, []);

  // Picture-in-Picture state
  const [isInNativePip, setIsInNativePip] = useState<boolean>(false);
  const isInNativePipRef = useRef<boolean>(false);
  isInNativePipRef.current = isInNativePip;
  const [isInWebPip, setIsInWebPip] = useState<boolean>(false);

  // Subtitle Offset + External Subtitle search/upload
  const [subtitleOffsetSec, setSubtitleOffsetSec] = useState<number>(0);
  const [externalSubtitleCues, setExternalSubtitleCues] = useState<ExternalSubtitleCue[]>([]);
  const [externalSubtitleLabel, setExternalSubtitleLabel] = useState<string | null>(null);
  const [subtitleSearchQuery, setSubtitleSearchQuery] = useState<string>(() => item.title || '');
  const [subtitleSearchResults, setSubtitleSearchResults] = useState<ExternalSubtitleSearchResult[]>([]);
  const [subtitleSearchLoading, setSubtitleSearchLoading] = useState<boolean>(false);
  const [subtitleSearchNotice, setSubtitleSearchNotice] = useState<string | null>(null);
  const subtitleFileInputRef = useRef<HTMLInputElement | null>(null);
  const [autoPlayNext, setAutoPlayNext] = useState<boolean>(true);
  const [quickAddMediaId, setQuickAddMediaId] = useState<string>(
    libraryItems[0]?.id ?? ''
  );
  const [quickAddEpisodeKey, setQuickAddEpisodeKey] = useState<string>('');
  const autoFinishedPathRef = useRef<string | null>(null);
  const completed95KeyRef = useRef<string | null>(null);
  const lastFlushedClockMinRef = useRef<number>(-1);
  const lastFlushedAbsSecRef = useRef<number>(-1);
  const onSyncProgressRef = useRef(onSyncProgress);
  onSyncProgressRef.current = onSyncProgress;
  const itemRef = useRef(item);
  itemRef.current = item;
  const handleNaturalItemEndRef = useRef<() => void>(() => {});
  const handleAdvanceToNextRef = useRef<() => Promise<void>>(async () => {});
  const handleClosePlayerRef = useRef<() => void>(() => {});

  const [castSnapshot, setCastSnapshot] = useState<CastStateSnapshot>(() => readCastSnapshot());
  const [castBusy, setCastBusy] = useState<boolean>(false);
  const [castMessage, setCastMessage] = useState<string | null>(null);
  const [manualCastHost, setManualCastHost] = useState<string>(() => getSavedManualChromecastHost());
  const castAutoScannedRef = useRef<boolean>(false);
  const lastPlaybackKeyRef = useRef<string | null>(null);
  const lastCastLoadedKeyRef = useRef<string | null>(null);
  const initialStartMinRef = useRef<number>(initialStartMin);
  initialStartMinRef.current = initialStartMin;
  const initialStartSecRef = useRef<number>(resolvedInitialStartSec);
  initialStartSecRef.current = resolvedInitialStartSec;
  const initialStartPausedRef = useRef<boolean>(initialStartPaused);
  initialStartPausedRef.current = initialStartPaused;
  const castDeviceNameRef = useRef<string | null>(castSnapshot.deviceName);
  castDeviceNameRef.current = castSnapshot.deviceName;

  const [screenshotBusy, setScreenshotBusy] = useState(false);
  const [shutterFlash, setShutterFlash] = useState(false);
  const [screenshotNotice, setScreenshotNotice] = useState<string | null>(null);
  const [screenshotError, setScreenshotError] = useState<string | null>(null);

  const mediaImgRef = useRef<HTMLImageElement | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const miniVideoSlotRef = useRef<HTMLDivElement | null>(null);
  const playPauseBtnRef = useRef<HTMLButtonElement | null>(null);
  const playerDialogRef = useRef<HTMLDivElement | null>(null);
  const activeSheetRef = useRef<HTMLDivElement | null>(null);
  const lastSheetTriggerElRef = useRef<HTMLElement | null>(null);
  const prevActiveSheetValRef = useRef<string>('none');
  const prevControlsVisibleValRef = useRef<boolean>(true);
  const lastUiClockCommitMsRef = useRef<number>(0);
  const liveWindowBoundsRef = useRef<{
    introEnabled: boolean;
    introStart: number;
    introEnd: number;
    creditsEnabled: boolean;
    creditsStart: number;
    hasExternalSubs: boolean;
  }>({
    introEnabled: false,
    introStart: 5,
    introEnd: 150,
    creditsEnabled: false,
    creditsStart: 0,
    hasExternalSubs: false,
  });
  const hideControlsTimerRef = useRef<number | null>(null);
  const screenshotNoticeTimerRef = useRef<number | null>(null);
  const seekIndicatorTimerRef = useRef<number | null>(null);
  const [seekIndicator, setSeekIndicator] = useState<{
    deltaSec: number;
    targetSec: number;
  } | null>(null);

  const [realMediaSec, setRealMediaSec] = useState(0);
  const [realMediaDurationSec, setRealMediaDurationSec] = useState(0);
  const realMediaDurationSecRef = useRef(realMediaDurationSec);
  realMediaDurationSecRef.current = realMediaDurationSec;
  const [realMediaFallback, setRealMediaFallback] = useState(false);
  const [playbackErrorDetail, setPlaybackErrorDetail] = useState<string | null>(null);
  const [transcodeMode, setTranscodeMode] = useState<'auto' | 'transcode'>('auto');
  const [transcodeStartSec, setTranscodeStartSec] = useState(0);
  const initialSeekAppliedRef = useRef<string | null>(null);
  const [mediaBuffering, setMediaBuffering] = useState(false);
  const [imageProxyFailed, setImageProxyFailed] = useState(false);
  const [documentPreviewText, setDocumentPreviewText] = useState<string | null>(null);
  const [documentPreviewLoading, setDocumentPreviewLoading] = useState(false);

  const nativePlayerAvailable = useMemo(() => hasNativeInAppVideoPlayer(), []);
  const [nativeVideoActive, setNativeVideoActive] = useState(false);
  const nativeVideoActiveRef = useRef(false);
  nativeVideoActiveRef.current = nativeVideoActive;
  const [nativeVideoTracks, setNativeVideoTracks] = useState<{
    audio: NativePlayerTrackOption[];
    subtitle: NativePlayerTrackOption[];
  }>({ audio: [], subtitle: [] });
  const triedNativeUrlsRef = useRef<Set<string>>(new Set());
  const triedWebFallbackUrlsRef = useRef<Set<string>>(new Set());
  const triedMseUrlsRef = useRef<Set<string>>(new Set());
  const nativeErrorHandledForUrlRef = useRef<string | null>(null);
  const nativeErrorReasonRef = useRef<string | null>(null);
  const autoUrlRefreshedRef = useRef<boolean>(false);
  const nativeOfflineUploadCacheRef = useRef<Map<string, string>>(new Map());
  const mseCleanupRef = useRef<(() => void) | null>(null);
  const [mseFallbackActive, setMseFallbackActive] = useState(false);
  const mseFallbackActiveRef = useRef(false);
  mseFallbackActiveRef.current = mseFallbackActive;
  const [mseWarningNotice, setMseWarningNotice] = useState<string | null>(null);
  const videoHealthTimerRef = useRef<number | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const isStoppingOrClosingRef = useRef(false);
  const isMountedRef = useRef(true);
  const lastReportedSecRef = useRef<number>(-1);
  const lastReportedMinRef = useRef<number>(-1);
  const lastPlaybackClockSampleAtMsRef = useRef<number>(0);
  const lastSeekCommittedAtMsRef = useRef<number>(0);
  const lastSeekTargetSecRef = useRef<number>(0);
  const lastNativeTracksKeyRef = useRef<string>('');
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const onUpdatePreferencesRef = useRef(onUpdatePreferences);
  onUpdatePreferencesRef.current = onUpdatePreferences;
  const onRefreshMediaUrlRef = useRef(onRefreshMediaUrl);
  onRefreshMediaUrlRef.current = onRefreshMediaUrl;
  const eqPersistTimerRef = useRef<number | null>(null);
  const pendingEqPatchRef = useRef<Partial<UserPreferences> | null>(null);
  const playerHistoryTokenRef = useRef(
    `enten-player-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  );
  const closedByPopstateRef = useRef(false);
  const ignoringOwnHistoryBackRef = useRef(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const resolveCompletedSyncMinutes = useCallback(
    (targetItem: NasMediaItem, durationSecHint?: number): number => {
      const effectiveDurSec =
        durationSecHint && durationSecHint > 0
          ? durationSecHint
          : realMediaDurationSecRef.current > 0
            ? realMediaDurationSecRef.current
            : (targetItem.totalDurationMinutes || 0) * 60;
      const realDurMin = effectiveDurSec > 0 ? Math.max(1, Math.round(effectiveDurSec / 60)) : 0;
      return Math.max(targetItem.totalDurationMinutes || 0, realDurMin, 1);
    },
    []
  );

  const maybeCheck95Completion = useCallback(
    (absSec: number, durationSecHint?: number, options?: { keepPlayerOpen?: boolean; keepalive?: boolean }) => {
      const curItem = itemRef.current;
      if (curItem.kind === 'image' || curItem.kind === 'other') return false;
      const curKey = `${curItem.id}::${curItem.nasPath}`;
      if (completed95KeyRef.current === curKey || autoFinishedPathRef.current === curItem.nasPath) {
        return true;
      }
      const effectiveDurSec =
        durationSecHint && durationSecHint > 0
          ? durationSecHint
          : realMediaDurationSecRef.current > 0
            ? realMediaDurationSecRef.current
            : Math.max(60, (curItem.totalDurationMinutes || 0) * 60);
      if (effectiveDurSec <= 0) return false;
      if (absSec >= effectiveDurSec * 0.95) {
        completed95KeyRef.current = curKey;
        const totalMins = resolveCompletedSyncMinutes(curItem, effectiveDurSec);
        lastFlushedClockMinRef.current = totalMins;
        lastFlushedAbsSecRef.current = Math.max(lastFlushedAbsSecRef.current, Math.floor(absSec));
        void onSyncProgressRef.current(
          curItem.id,
          totalMins,
          curItem.kind === 'series',
          {
            keepPlayerOpen: options?.keepPlayerOpen ?? true,
            completed: true,
            season: curItem.currentEpisode?.season,
            episode: curItem.currentEpisode?.episode,
            episodeTitle: curItem.currentEpisode?.title,
            keepalive: options?.keepalive,
            watchedSeconds: Math.floor(absSec),
            positionUpdatedAtMs: Date.now(),
          }
        ).catch(() => null);
        return true;
      }
      return false;
    },
    [resolveCompletedSyncMinutes]
  );

  const resolveCurrentEffectivePlaybackSec = useCallback((): number => {
    const activeEl = videoElRef.current ?? audioElRef.current;
    const elSec =
      activeEl && Number.isFinite(activeEl.currentTime) ? Math.floor(activeEl.currentTime) : 0;
    return Math.max(0, lastReportedSecRef.current, elSec);
  }, []);

  const flushPlaybackProgressBeforeExitOrPause = useCallback(
    (absSec: number, keepalive = false, options?: { closing?: boolean }) => {
      const curItem = itemRef.current;
      if (curItem.kind === 'image' || curItem.kind === 'other') return;
      const keepPlayerOpen = options?.closing ? false : true;
      if (maybeCheck95Completion(absSec, undefined, { keepPlayerOpen, keepalive })) return;
      const minThresholdSec = options?.closing || keepalive ? 10 : 20;
      const curMin = absSec >= 60 ? Math.floor(absSec / 60) : absSec >= minThresholdSec ? 1 : 0;
      const movedEnoughWhileKeepalive =
        keepalive && Math.abs(absSec - lastFlushedAbsSecRef.current) >= 10;
      if (
        curMin >= 1 &&
        (curMin !== lastFlushedClockMinRef.current || options?.closing || movedEnoughWhileKeepalive)
      ) {
        lastFlushedClockMinRef.current = curMin;
        lastFlushedAbsSecRef.current = Math.floor(absSec);
        void onSyncProgressRef.current(curItem.id, curMin, false, {
          keepPlayerOpen,
          season: curItem.currentEpisode?.season,
          episode: curItem.currentEpisode?.episode,
          episodeTitle: curItem.currentEpisode?.title,
          keepalive,
          watchedSeconds: Math.floor(absSec),
          positionUpdatedAtMs: Date.now(),
        }).catch(() => null);
      }
    },
    [maybeCheck95Completion]
  );

  useEffect(() => {
    if (item.kind === 'image' || item.kind === 'other') return;
    const handleVisibilityOrPageHide = () => {
      if (document.visibilityState === 'hidden') {
        flushPlaybackProgressBeforeExitOrPause(resolveCurrentEffectivePlaybackSec(), true);
      }
    };
    const handlePageHide = () => {
      flushPlaybackProgressBeforeExitOrPause(resolveCurrentEffectivePlaybackSec(), true);
    };
    document.addEventListener('visibilitychange', handleVisibilityOrPageHide);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityOrPageHide);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handlePageHide);
    };
  }, [flushPlaybackProgressBeforeExitOrPause, resolveCurrentEffectivePlaybackSec, item.kind]);

  const updatePlaybackClock = useCallback(
    (absSecRaw: number) => {
      const absSec = Math.max(0, Math.floor(absSecRaw));
      const secChanged = lastReportedSecRef.current !== absSec;
      lastPlaybackClockSampleAtMsRef.current = Date.now();
      const nextMin = Math.floor(absSec / 60);
      const hudVisible =
        controlsVisibleRef.current || activeSheetStateRef.current !== 'none' || minimizedRef.current;
      const bounds = liveWindowBoundsRef.current;
      const inIntroOrCreditsWindow =
        (bounds.introEnabled &&
          absSec >= Math.max(0, bounds.introStart - 2) &&
          absSec <= bounds.introEnd + 2) ||
        (bounds.creditsEnabled && absSec >= Math.max(0, bounds.creditsStart - 3));
      const needsUiClockUpdate = hudVisible || bounds.hasExternalSubs || inIntroOrCreditsWindow;

      if (secChanged) {
        lastReportedSecRef.current = absSec;
        if (needsUiClockUpdate) {
          lastUiClockCommitMsRef.current = Date.now();
          setRealMediaSec(absSec);
        }
      }
      if (lastReportedMinRef.current !== nextMin) {
        lastReportedMinRef.current = nextMin;
        if (needsUiClockUpdate) {
          setCurrentMin(nextMin);
        }
      }
      maybeCheck95Completion(absSec);
    },
    [maybeCheck95Completion]
  );

  const cleanupOutgoingFadeAudio = useCallback(() => {
    if (crossfadeRafRef.current !== null) {
      window.cancelAnimationFrame(crossfadeRafRef.current);
      crossfadeRafRef.current = null;
    }
    incomingFadeUntilMsRef.current = 0;
    incomingFadeDurationMsRef.current = 0;
    const outEl = outgoingFadeAudioRef.current;
    if (outEl) {
      try {
        outEl.pause();
        outEl.removeAttribute('src');
        outEl.load();
      } catch {
        // ignore
      }
      outgoingFadeAudioRef.current = null;
    }
  }, []);

  const pauseAllInternalPlayback = useCallback(() => {
    if (isLocalStoppedForCastRef.current) return;
    cleanupOutgoingFadeAudio();
    flushPlaybackProgressBeforeExitOrPause(resolveCurrentEffectivePlaybackSec(), true);
    if (hideControlsTimerRef.current !== null) {
      window.clearTimeout(hideControlsTimerRef.current);
      hideControlsTimerRef.current = null;
    }
    setControlsVisible(true);
    setIsPlaying(false);
    if (nativeVideoActiveRef.current || nativePlayerAvailable) {
      controlNativeInAppVideoPlayback({ action: 'pause' });
    }
    const videoEl = videoElRef.current;
    if (videoEl && !videoEl.paused) {
      try {
        videoEl.pause();
      } catch {
        // ignore
      }
    }
    const audioEl = audioElRef.current;
    if (audioEl && !audioEl.paused) {
      try {
        audioEl.pause();
      } catch {
        // ignore
      }
    }
  }, [cleanupOutgoingFadeAudio, flushPlaybackProgressBeforeExitOrPause, resolveCurrentEffectivePlaybackSec, nativePlayerAvailable]);

  const stopAllInternalPlayback = useCallback(
    (releaseInstance = true) => {
      isStoppingOrClosingRef.current = true;
      cleanupOutgoingFadeAudio();
      if (releaseInstance && wtClientRef.current) {
        wtClientRef.current.disconnect();
        wtClientRef.current = null;
        setWtRoom(null);
      }
      notifyNativeInternalMediaPlayerOpen(false);
      setNativePlayerImmersiveFullscreen(false);
      if (releaseInstance && !isNativeAndroidShell()) {
        void exitBrowserImmersiveFullscreen();
      }
      if (videoHealthTimerRef.current !== null) {
        window.clearTimeout(videoHealthTimerRef.current);
        videoHealthTimerRef.current = null;
      }
      if (hideControlsTimerRef.current !== null) {
        window.clearTimeout(hideControlsTimerRef.current);
        hideControlsTimerRef.current = null;
      }
      setIsPlaying(false);
      mseCleanupRef.current?.();
      mseCleanupRef.current = null;
      mseFallbackActiveRef.current = false;

      if (nativeVideoActiveRef.current || nativePlayerAvailable) {
        nativeVideoActiveRef.current = false;
        controlNativeInAppVideoPlayback({ action: releaseInstance ? 'release' : 'stop' });
        setNativeVideoActive(false);
      }
      document.documentElement.removeAttribute('data-native-video');

      const releaseHtmlMedia = (el: HTMLMediaElement | null) => {
        if (!el) return;
        try {
          el.pause();
          releaseMediaAudioGraph(el);
          if ('srcObject' in el && el.srcObject) {
            el.srcObject = null;
          }
          el.removeAttribute('src');
          el.querySelectorAll('source').forEach((srcEl) => srcEl.remove());
          el.load();
        } catch {
          // ignore
        }
      };

      if (previewSeekTimerRef.current !== null) {
        window.clearTimeout(previewSeekTimerRef.current);
        previewSeekTimerRef.current = null;
      }
      releaseHtmlMedia(videoElRef.current);
      releaseHtmlMedia(audioElRef.current);
      if (releaseInstance) {
        videoElRef.current = null;
        audioElRef.current = null;
      }
    },
    [cleanupOutgoingFadeAudio, nativePlayerAvailable]
  );

  const handleClosePlayer = useCallback(() => {
    flushPlaybackProgressBeforeExitOrPause(resolveCurrentEffectivePlaybackSec(), true, {
      closing: true,
    });
    stopAllInternalPlayback(true);
    const token = playerHistoryTokenRef.current;
    if (
      !closedByPopstateRef.current &&
      typeof window !== 'undefined' &&
      (window.history.state as { entencenterPlayerToken?: string } | null)
        ?.entencenterPlayerToken === token
    ) {
      ignoringOwnHistoryBackRef.current = true;
      closedByPopstateRef.current = true;
      try {
        window.history.back();
      } catch {
        ignoringOwnHistoryBackRef.current = false;
      }
    }
    onCloseRef.current();
  }, [
    flushPlaybackProgressBeforeExitOrPause,
    resolveCurrentEffectivePlaybackSec,
    stopAllInternalPlayback,
  ]);

  handleClosePlayerRef.current = handleClosePlayer;

  const photoZoomRef = useRef(1);
  const isSinglePhotoViewRef = useRef(false);
  const handlePlayerBackStepRef = useRef<() => boolean>(() => false);
  handlePlayerBackStepRef.current = () => {
    if (minimizedRef.current) return false;
    const active = document.activeElement;
    if (
      active instanceof HTMLElement &&
      isTvTextInputControl(active) &&
      active.dataset.tvInputActive === 'true'
    ) {
      deactivateTvTextInput(active);
      return true;
    }
    if (lyricsEditorOpenRef.current) {
      setLyricsEditorOpen(false);
      return true;
    }
    if (activeSheetStateRef.current !== 'none') {
      setActiveSheet('none');
      return true;
    }
    if (isSinglePhotoViewRef.current && photoZoomRef.current > 1.01) {
      setPhotoZoom(1);
      setPhotoPan({ x: 0, y: 0 });
      wakeControls();
      return true;
    }
    handleClosePlayerRef.current();
    return true;
  };

  useEffect(() => {
    const win = window as Window & {
      __entencenterPlayerBackStep?: () => boolean;
    };
    if (minimized) {
      if (win.__entencenterPlayerBackStep) {
        delete win.__entencenterPlayerBackStep;
      }
      return;
    }
    const handler = () => handlePlayerBackStepRef.current();
    win.__entencenterPlayerBackStep = handler;
    return () => {
      if (win.__entencenterPlayerBackStep === handler) {
        delete win.__entencenterPlayerBackStep;
      }
    };
  }, [minimized]);

  const isStaleProxyUrl = (raw?: string | null): boolean => {
    const trimmed = (raw || '').trim();
    if (!trimmed) return false;
    return isEphemeralLocalProxyUrl(trimmed) && !isLiveLocalProxyUrl(trimmed);
  };

  const [resolvedMediaUrl, setResolvedMediaUrl] = useState<string | undefined>(() => {
    const raw = (item.mediaUrl || '').trim();
    if (!raw || isStaleProxyUrl(raw)) return resolveFallbackUrlFromBuffer(item, true);
    return raw;
  });
  const effectiveItemMediaUrl =
    resolvedMediaUrl ?? (isStaleProxyUrl(item.mediaUrl) ? undefined : item.mediaUrl);

  const mediaCandidates = useMemo(
    () => extractMediaPathCandidates({ ...item, mediaUrl: effectiveItemMediaUrl }),
    [item, effectiveItemMediaUrl]
  );
  const cleanMime = (item.uploadedMimeType || '').split(';')[0].trim().toLowerCase();
  const isImageByExtOrMime = Boolean(
    cleanMime.startsWith('image/') || hasExtensionInCandidates(mediaCandidates, IMAGE_EXT_RE)
  );
  const isAudioByExtOrMime = Boolean(
    cleanMime.startsWith('audio/') || hasExtensionInCandidates(mediaCandidates, AUDIO_EXT_RE)
  );
  const isVideoByExtOrMime = Boolean(
    cleanMime.startsWith('video/') || hasExtensionInCandidates(mediaCandidates, VIDEO_EXT_RE)
  );
  const mimeHint =
    cleanMime && cleanMime !== 'application/octet-stream'
      ? cleanMime
      : inferMimeTypeFromPath(item.nasPath || item.uploadedFileName || effectiveItemMediaUrl || '');

  const isTextDocumentByExtOrMime = Boolean(
    mimeHint.startsWith('text/') ||
      mimeHint === 'application/json' ||
      mimeHint === 'application/xml' ||
      hasExtensionInCandidates(mediaCandidates, TEXT_DOC_EXT_RE)
  );
  const isPdfDocumentByExtOrMime = Boolean(
    mimeHint === 'application/pdf' || hasExtensionInCandidates(mediaCandidates, PDF_EXT_RE)
  );

  const canBackendTranscode = isBackendTranscodableUrl(effectiveItemMediaUrl);
  const prefersImmediateTranscode = Boolean(
    canBackendTranscode &&
      (hasExtensionInCandidates(mediaCandidates, REQUIRES_TRANSCODE_VIDEO_EXT_RE) ||
        hasExtensionInCandidates(mediaCandidates, REQUIRES_TRANSCODE_AUDIO_EXT_RE))
  );
  const isTranscodingActive = Boolean(
    canBackendTranscode && (transcodeMode === 'transcode' || prefersImmediateTranscode)
  );
  const canBackendTranscodeRef = useRef(canBackendTranscode);
  canBackendTranscodeRef.current = canBackendTranscode;
  const isTranscodingActiveRef = useRef(isTranscodingActive);
  isTranscodingActiveRef.current = isTranscodingActive;
  const realMediaSecRef = useRef(realMediaSec);
  realMediaSecRef.current = realMediaSec;
  const activeMediaUrl = useMemo(() => {
    if (!effectiveItemMediaUrl) return undefined;
    if (isTranscodingActive) {
      return buildTranscodedStreamUrl(
        effectiveItemMediaUrl,
        transcodeStartSec,
        selectedAudioTrackIndex
      );
    }
    return effectiveItemMediaUrl;
  }, [effectiveItemMediaUrl, isTranscodingActive, transcodeStartSec, selectedAudioTrackIndex]);

  const isUploadedVideo = Boolean(
    activeMediaUrl &&
      !realMediaFallback &&
      !isImageByExtOrMime &&
      !isAudioByExtOrMime &&
      item.kind !== 'image' &&
      item.kind !== 'music' &&
      (isVideoByExtOrMime ||
        item.kind === 'video' ||
        item.kind === 'movie' ||
        item.kind === 'series')
  );
  const isUploadedAudio = Boolean(
    activeMediaUrl &&
      !realMediaFallback &&
      !isImageByExtOrMime &&
      !isVideoByExtOrMime &&
      (isAudioByExtOrMime || item.kind === 'music')
  );
  const isUploadedOtherFile = Boolean(
    item.kind === 'other' &&
      !isImageByExtOrMime &&
      !isVideoByExtOrMime &&
      !isAudioByExtOrMime &&
      (effectiveItemMediaUrl || item.isOfflinePlayback)
  );
  const isVideoHeaderContext = Boolean(
    isUploadedVideo ||
      (!isImageByExtOrMime &&
        !isAudioByExtOrMime &&
        item.kind !== 'image' &&
        item.kind !== 'music' &&
        !isUploadedOtherFile &&
        (isVideoByExtOrMime ||
          item.kind === 'video' ||
          item.kind === 'movie' ||
          item.kind === 'series'))
  );
  const hasRealTimeMedia = isUploadedVideo || isUploadedAudio;

  useEffect(() => {
    setDocumentPreviewText(null);
    setDocumentPreviewLoading(false);
    if (item.kind !== 'other' || !effectiveItemMediaUrl || !isTextDocumentByExtOrMime) {
      return;
    }
    let cancelled = false;
    setDocumentPreviewLoading(true);
    void fetch(effectiveItemMediaUrl)
      .then(async (res) => {
        if (!res.ok) throw new Error('Textvorschau nicht verfügbar');
        const text = await res.text();
        if (!cancelled) {
          setDocumentPreviewText(text.slice(0, 120000));
        }
      })
      .catch(() => {
        if (!cancelled) setDocumentPreviewText(null);
      })
      .finally(() => {
        if (!cancelled) setDocumentPreviewLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [item.kind, effectiveItemMediaUrl, isTextDocumentByExtOrMime]);

  // Aktives Bild für Episode, NAS-Bilddatei oder Film bestimmen
  const activeFrameUrl = useMemo(() => {
    if (
      (item.kind === 'image' || isImageByExtOrMime) &&
      effectiveItemMediaUrl &&
      !realMediaFallback &&
      !imageProxyFailed
    ) {
      return effectiveItemMediaUrl;
    }
    if (item.kind === 'series' && item.currentEpisode && item.episodes?.length) {
      const matchedEp = item.episodes.find(
        (ep) =>
          ep.season === item.currentEpisode?.season &&
          ep.episode === item.currentEpisode?.episode
      );
      if (matchedEp?.screenshotUrl) return matchedEp.screenshotUrl;
    }
    return resolveEffectiveMediaCoverUrl(item);
  }, [imageProxyFailed, isImageByExtOrMime, item, realMediaFallback]);

  // Automatische Live-Erkennung für Android TV / Google TV, Tablet, Smartphone & Desktop
  useEffect(() => {
    const updateDevice = () => {
      setPlayerDeviceState(detectPlayerDeviceState());
      const nowBrowserFs = isBrowserFullscreenActive();
      if (wasBrowserFullscreenActiveRef.current && !nowBrowserFs && !minimizedRef.current) {
        userExitedBrowserFullscreenRef.current = true;
      }
      wasBrowserFullscreenActiveRef.current = nowBrowserFs;
      setBrowserFullscreenActive(nowBrowserFs);
    };
    updateDevice();
    window.addEventListener('resize', updateDevice);
    window.addEventListener('orientationchange', updateDevice);
    window.addEventListener('entencenter-native-insets', updateDevice);
    window.addEventListener(TV_PREVIEW_CHANGE_EVENT, updateDevice);
    document.addEventListener('fullscreenchange', updateDevice);
    document.addEventListener('webkitfullscreenchange', updateDevice);
    return () => {
      window.removeEventListener('resize', updateDevice);
      window.removeEventListener('orientationchange', updateDevice);
      window.removeEventListener('entencenter-native-insets', updateDevice);
      window.removeEventListener(TV_PREVIEW_CHANGE_EVENT, updateDevice);
      document.removeEventListener('fullscreenchange', updateDevice);
      document.removeEventListener('webkitfullscreenchange', updateDevice);
    };
  }, []);

  useEffect(() => {
    setNativePlayerImmersiveFullscreen(!minimized);
    if (minimized && !isNativeAndroidShell()) {
      void exitBrowserImmersiveFullscreen();
    }
    if (!minimized) {
      userExitedBrowserFullscreenRef.current = false;
    }
    return () => {
      setNativePlayerImmersiveFullscreen(false);
    };
  }, [minimized]);

  // Body-Scroll sperren, solange der Player im Vollbild geöffnet ist (im Mini-Player bleibt Stöbern scrollbar)
  useEffect(() => {
    if (minimized) {
      return;
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [minimized]);

  useEffect(() => {
    if (openHandoverSheetSignal > 0) {
      setHandoverFeedback(null);
      setHandoverError(null);
      setActiveSheet('handover');
    }
  }, [openHandoverSheetSignal]);

  useEffect(() => {
    return subscribeCastState((next) => {
      setCastSnapshot(next);
    });
  }, []);

  const isCastConnected = castSnapshot.castState === 'CONNECTED';
  const isLocalStoppedForCast =
    isCastConnected && castSnapshot.mode !== 'remote_playback';
  const isLocalStoppedForCastRef = useRef(isLocalStoppedForCast);
  isLocalStoppedForCastRef.current = isLocalStoppedForCast;
  const wasLocalStoppedForCastRef = useRef(false);
  const shouldMuteLocalForCast = isLocalStoppedForCast;
  const lastSmartHomeSeqRef = useRef<number>(smartHomeState?.commandSeq ?? 0);

  useEffect(() => {
    if (activeSheet !== 'cast') {
      castAutoScannedRef.current = false;
      return;
    }
    if (
      !castAutoScannedRef.current &&
      !castSnapshot.scanningDevices &&
      castSnapshot.devices.length === 0
    ) {
      castAutoScannedRef.current = true;
      void discoverChromecastDevices(manualCastHost.trim() || undefined);
    }
  }, [
    activeSheet,
    castSnapshot.scanningDevices,
    castSnapshot.devices.length,
    manualCastHost,
  ]);

  // Auto-Hide Timer für die Enten Player-Steuerung anhand Profil-Einstellung (gedrosselt bei Mausbewegung)
  const wakeControls = useCallback(
    (force = false) => {
      const nowMs = Date.now();
      if (!force && controlsVisibleRef.current && nowMs - lastWakeMsRef.current < 450) {
        return;
      }
      lastWakeMsRef.current = nowMs;
      setControlsVisible((prev) => (prev ? prev : true));
      if (hideControlsTimerRef.current !== null) {
        window.clearTimeout(hideControlsTimerRef.current);
        hideControlsTimerRef.current = null;
      }
      if (controlsTimeoutSec > 0 && isPlaying && activeSheet === 'none') {
        hideControlsTimerRef.current = window.setTimeout(() => {
          setControlsVisible(false);
        }, Math.max(1, controlsTimeoutSec) * 1000);
      }
    },
    [isPlaying, activeSheet, controlsTimeoutSec]
  );

  useEffect(() => {
    if (controlsTimeoutSec <= 0 || !isPlaying || activeSheet !== 'none') {
      setControlsVisible(true);
      if (hideControlsTimerRef.current !== null) {
        window.clearTimeout(hideControlsTimerRef.current);
        hideControlsTimerRef.current = null;
      }
      return;
    }
    wakeControls(true);
    return () => {
      if (hideControlsTimerRef.current !== null) {
        window.clearTimeout(hideControlsTimerRef.current);
        hideControlsTimerRef.current = null;
      }
    };
  }, [isPlaying, activeSheet, controlsTimeoutSec, wakeControls]);

  useEffect(() => {
    const hudOpen = controlsVisible || activeSheet !== 'none' || minimized;
    if (hudOpen) {
      const curSec = lastReportedSecRef.current;
      const curMin = Math.floor(Math.max(0, curSec) / 60);
      setRealMediaSec((prev) => (prev === curSec ? prev : curSec));
      setCurrentMin((prev) => (prev === curMin ? prev : curMin));
    }
    if (nativeVideoActive) {
      controlNativeInAppVideoPlayback({
        action: 'hud',
        visible: controlsVisible || activeSheet !== 'none',
      });
    }
  }, [controlsVisible, activeSheet, minimized, nativeVideoActive]);

  useEffect(() => {
    const prevSheet = prevActiveSheetValRef.current;
    const prevVisible = prevControlsVisibleValRef.current;
    prevActiveSheetValRef.current = activeSheet;
    prevControlsVisibleValRef.current = controlsVisible;

    const isTvMode = deviceMode === 'tv' || playerDeviceState.isTv;
    if (!isTvMode || minimized) return;

    if (prevSheet === 'none' && activeSheet !== 'none') {
      const curActive = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      if (
        curActive &&
        playerDialogRef.current?.contains(curActive) &&
        !activeSheetRef.current?.contains(curActive)
      ) {
        lastSheetTriggerElRef.current = curActive;
      }
      const rafId = window.requestAnimationFrame(() => {
        const sheetEl = activeSheetRef.current;
        if (!sheetEl) return;
        const activeNow = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        if (activeNow && sheetEl.contains(activeNow)) return;
        const firstInSheet = pickInitialSpatialElementInScope(sheetEl);
        if (firstInSheet) {
          focusSpatialElement(firstInSheet, true);
        }
      });
      return () => window.cancelAnimationFrame(rafId);
    }

    if (prevSheet !== 'none' && activeSheet === 'none') {
      const rafId = window.requestAnimationFrame(() => {
        const trigger = lastSheetTriggerElRef.current;
        lastSheetTriggerElRef.current = null;
        if (trigger && trigger.isConnected && playerDialogRef.current?.contains(trigger)) {
          focusSpatialElement(trigger, true);
        } else if (playPauseBtnRef.current) {
          focusSpatialElement(playPauseBtnRef.current, true);
        }
      });
      return () => window.cancelAnimationFrame(rafId);
    }

    if (activeSheet === 'none') {
      if (controlsVisible && !prevVisible) {
        const activeNow = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        if (!activeNow || !playerDialogRef.current?.contains(activeNow)) {
          playPauseBtnRef.current?.focus({ preventScroll: true });
        }
      } else if (controlsVisible) {
        const activeNow = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        if (!activeNow || activeNow === document.body || !playerDialogRef.current?.contains(activeNow)) {
          playPauseBtnRef.current?.focus({ preventScroll: true });
        }
      } else if (!controlsVisible && prevVisible) {
        const activeEl = document.activeElement;
        if (activeEl instanceof HTMLElement && playerDialogRef.current?.contains(activeEl)) {
          activeEl.blur();
        }
      }
    }
  }, [deviceMode, playerDeviceState.isTv, controlsVisible, activeSheet, minimized]);

  useEffect(() => {
    return () => {
      if (screenshotNoticeTimerRef.current !== null) {
        window.clearTimeout(screenshotNoticeTimerRef.current);
      }
      if (seekIndicatorTimerRef.current !== null) {
        window.clearTimeout(seekIndicatorTimerRef.current);
      }
    };
  }, []);

  // Eingehende Google Home / Amazon Alexa Steuerbefehle direkt im Player spiegeln
  useEffect(() => {
    if (!smartHomeState || smartHomeState.commandSeq === lastSmartHomeSeqRef.current) return;
    lastSmartHomeSeqRef.current = smartHomeState.commandSeq;
    if (smartHomeState.playbackState === 'PLAYING') {
      setIsPlaying(true);
      if (!isLocalStoppedForCast && nativeVideoActiveRef.current) {
        controlNativeInAppVideoPlayback({ action: 'play' });
      }
      if (isCastConnected) syncChromecastPlayback('play');
    } else if (
      smartHomeState.playbackState === 'PAUSED' ||
      smartHomeState.playbackState === 'IDLE'
    ) {
      setIsPlaying(false);
      if (!isLocalStoppedForCast && nativeVideoActiveRef.current) {
        controlNativeInAppVideoPlayback({ action: 'pause' });
      }
      if (isCastConnected) syncChromecastPlayback('pause');
    }
  }, [smartHomeState, isCastConnected, isLocalStoppedForCast]);

  const refreshLiveStreamUrl = useCallback(async (force = false): Promise<string | undefined> => {
    const curItem = itemRef.current;
    let fresh: string | undefined;
    if (onRefreshMediaUrlRef.current) {
      try {
        fresh = await onRefreshMediaUrlRef.current(curItem);
      } catch {
        fresh = undefined;
      }
    }
    if (!fresh) {
      fresh = resolveFallbackUrlFromBuffer(curItem, force);
    }
    if (!isMountedRef.current || isStoppingOrClosingRef.current) {
      return undefined;
    }
    if (fresh && fresh.trim()) {
      const cleanFresh = fresh.trim();
      setResolvedMediaUrl(cleanFresh);
      return cleanFresh;
    }
    return undefined;
  }, []);

  // Wiedergabestatus sauber zurücksetzen, wenn Datei/Folge wechselt
  useEffect(() => {
    const mediaKey = `${playbackInstanceKey}::${item.id}::${item.nasPath}::${item.mediaUrl ?? ''}`;
    if (lastPlaybackKeyRef.current === mediaKey) return;
    lastPlaybackKeyRef.current = mediaKey;
    if (previewSeekTimerRef.current !== null) {
      window.clearTimeout(previewSeekTimerRef.current);
      previewSeekTimerRef.current = null;
    }
    const startAt =
      item.totalDurationMinutes > 0 && item.watchedMinutes >= item.totalDurationMinutes * 0.95
        ? 0
        : item.watchedMinutes;
    const nextCandidates = extractMediaPathCandidates(item);
    const startsWithTranscode = Boolean(
      isBackendTranscodableUrl(item.mediaUrl) &&
        (hasExtensionInCandidates(nextCandidates, REQUIRES_TRANSCODE_VIDEO_EXT_RE) ||
          hasExtensionInCandidates(nextCandidates, REQUIRES_TRANSCODE_AUDIO_EXT_RE))
    );
    if (videoHealthTimerRef.current !== null) {
      window.clearTimeout(videoHealthTimerRef.current);
      videoHealthTimerRef.current = null;
    }
    if (nativeVideoActiveRef.current) {
      controlNativeInAppVideoPlayback({ action: 'stop' });
      setNativeVideoActive(false);
    }
    mseCleanupRef.current?.();
    mseCleanupRef.current = null;
    mseFallbackActiveRef.current = false;
    setMseFallbackActive(false);
    setMseWarningNotice(null);
    triedNativeUrlsRef.current.clear();
    triedWebFallbackUrlsRef.current.clear();
    triedMseUrlsRef.current.clear();
    nativeErrorHandledForUrlRef.current = null;
    nativeErrorReasonRef.current = null;
    autoUrlRefreshedRef.current = false;

    const rawItemUrl = (item.mediaUrl || '').trim();
    const isStaleLocalProxy =
      Boolean(rawItemUrl) &&
      isEphemeralLocalProxyUrl(rawItemUrl) &&
      !isLiveLocalProxyUrl(rawItemUrl);

    if (!rawItemUrl || isStaleLocalProxy) {
      const immediateFresh = resolveFallbackUrlFromBuffer(item, true);
      setResolvedMediaUrl(immediateFresh ?? undefined);
      if (!immediateFresh && onRefreshMediaUrl) {
        void refreshLiveStreamUrl(true);
      }
    } else {
      setResolvedMediaUrl(rawItemUrl);
    }

    const startAtSec =
      typeof initialResumeSec === 'number' &&
      Number.isFinite(initialResumeSec) &&
      initialResumeSec > 0
        ? Math.max(0, Math.round(initialResumeSec))
        : startAt * 60;
    const startAtRoundedMin = Math.floor(startAtSec / 60);

    setPlaybackErrorDetail(null);
    setNativeVideoTracks({ audio: [], subtitle: [] });
    setIsPlaying(!initialStartPausedRef.current);
    lastReportedSecRef.current = startAtSec;
    lastPlaybackClockSampleAtMsRef.current = Date.now();
    lastSeekCommittedAtMsRef.current = 0;
    lastSeekTargetSecRef.current = startAtSec;
    lastReportedMinRef.current = startAtRoundedMin;
    lastNativeTracksKeyRef.current = '';
    setCurrentMin(startAtRoundedMin);
    setSimulatedSec(startAtSec);
    simulatedSecRef.current = startAtSec;
    setRealMediaSec(startAtSec);
    setRealMediaDurationSec(
      startsWithTranscode && item.totalDurationMinutes > 0 ? item.totalDurationMinutes * 60 : 0
    );
    setRealMediaFallback(false);
    setTranscodeMode('auto');
    setTranscodeStartSec(startsWithTranscode && startAtSec > 0 ? startAtSec : 0);
    initialSeekAppliedRef.current = null;
    setMediaBuffering(false);
    setImageProxyFailed(false);
    setSelectedAudio(item.audioTracks[0] ?? 'Standard');
    setSelectedAudioTrackIndex(0);
    setHtmlAudioTracks([]);
    setVideoDimensions(null);
    setSelectedSub('Aus');
    setSkipIntroDismissed(false);
    setNextEpisodeDismissed(false);
    setSubtitleOffsetSec(0);
    setExternalSubtitleCues([]);
    setExternalSubtitleLabel(null);
    setSubtitleSearchQuery(item.title || '');
    setSubtitleSearchResults([]);
    setSubtitleSearchNotice(null);
    autoFinishedPathRef.current = null;
    completed95KeyRef.current = null;
    lastFlushedClockMinRef.current = startAtRoundedMin;
    setControlsVisible(true);

    // Einzelbild-Zoom & Drehung zurücksetzen bei Medienwechsel
    setPhotoZoom(1);
    setPhotoPan({ x: 0, y: 0 });
    setPhotoRotation(0);
    setPhotoIsPanning(false);
    crossfadeTriggeredForKeyRef.current = null;
    if (incomingFadeUntilMsRef.current > 0 && incomingFadeUntilMsRef.current < Date.now()) {
      incomingFadeUntilMsRef.current = 0;
      incomingFadeDurationMsRef.current = 0;
    }

    // Watch Together: Medienwechsel an Heimnetz-Raum melden (wenn lokal ausgelöst)
    const activeWt = wtRoomRef.current;
    if (activeWt && !isRemoteUpdateRef.current) {
      const amHost = activeWt.participants.some(
        (p) => p.clientId === wtSelfClientIdRef.current && p.isHost
      );
      const sameItem =
        activeWt.mediaId === item.id &&
        (activeWt.episodeSeason ?? undefined) === item.currentEpisode?.season &&
        (activeWt.episodeNumber ?? undefined) === item.currentEpisode?.episode;
      if (!sameItem && (amHost || activeWt.allowGuestControl)) {
        wtClientRef.current?.sendMediaSwitch({
          clientId: wtSelfClientIdRef.current,
          mediaId: item.id,
          mediaTitle: item.title,
          episodeSeason: item.currentEpisode?.season,
          episodeNumber: item.currentEpisode?.episode,
          episodeTitle: item.currentEpisode?.title,
          status: 'playing',
          positionSec: startAt * 60,
          playbackRate: smartPlaybackRateRef.current ?? 1,
        });
      }
    }
  }, [item, playbackInstanceKey, refreshLiveStreamUrl]);

  const smartVolume = Math.max(0, Math.min(100, smartHomeState?.volume ?? 70));
  const smartMuted = (smartHomeState?.muted ?? false) || localMuted;
  const smartPlaybackRate = Math.max(0.5, Math.min(2, smartHomeState?.playbackRate ?? 1));
  const smartVolumeRef = useRef(smartVolume);
  smartVolumeRef.current = smartVolume;
  const smartMutedRef = useRef(smartMuted);
  smartMutedRef.current = smartMuted;
  const smartPlaybackRateRef = useRef(smartPlaybackRate);
  smartPlaybackRateRef.current = smartPlaybackRate;

  const isSinglePhotoView = Boolean(
    (item.kind === 'image' || isImageByExtOrMime) && !isUploadedVideo && !isUploadedAudio
  );
  const photoAlbumFolder = useMemo(() => extractPhotoAlbumFolder(item), [item]);
  const musicTrackMeta = useMemo(() => extractMusicTrackMeta(item), [item]);
  const playerFallbackFileName = useMemo(
    () =>
      item.uploadedFileName?.trim() ||
      item.nasPath?.split('/').pop()?.trim() ||
      '',
    [item.uploadedFileName, item.nasPath]
  );
  const playerBarTitle = useMemo(() => {
    if (item.kind === 'music') {
      return (
        musicTrackMeta.trackTitle?.trim() ||
        item.title?.trim() ||
        playerFallbackFileName ||
        'Musikwiedergabe'
      );
    }
    return item.title?.trim() || playerFallbackFileName || 'Medienwiedergabe';
  }, [item.kind, item.title, musicTrackMeta.trackTitle, playerFallbackFileName]);
  const playerBarSubtitle = useMemo(() => {
    if (item.kind === 'series' && item.currentEpisode) {
      const epTitle = item.currentEpisode.title?.trim();
      return `Staffel ${item.currentEpisode.season} · Folge ${item.currentEpisode.episode}${
        epTitle ? ` — ${epTitle}` : ''
      }`;
    }
    if (item.kind === 'music' && musicTrackMeta.artist) {
      return `${musicTrackMeta.artist}${
        musicTrackMeta.album ? ` · ${musicTrackMeta.album}` : ''
      }`;
    }
    return null;
  }, [item.kind, item.currentEpisode, musicTrackMeta.artist, musicTrackMeta.album]);

  // EXIF-Infos für Einzelbild abrufen
  useEffect(() => {
    const cachedExif = itemRef.current.exif ?? null;
    setPhotoExif(cachedExif);
    if (
      !isSinglePhotoView ||
      !authToken ||
      isLocalFallbackToken(authToken) ||
      (cachedExif && Object.keys(cachedExif).length > 0)
    ) {
      setPhotoExifLoading(false);
      return;
    }
    let cancelled = false;
    setPhotoExifLoading(true);
    void nasFetch(`/api/nas/media/${encodeURIComponent(item.id)}/exif`, {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as { ok?: boolean; exif?: PhotoExifInfo | null };
      })
      .then((data) => {
        if (!cancelled && data?.ok && data.exif) {
          setPhotoExif(data.exif);
        }
      })
      .catch(() => null)
      .finally(() => {
        if (!cancelled) setPhotoExifLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isSinglePhotoView, item.id, authToken]);

  // Liedtexte (.lrc/.txt/ID3) für Musik abrufen
  useEffect(() => {
    setLyricsData(null);
    setLyricsEditorOpen(false);
    setLyricsNotice(null);
    if (!(item.kind === 'music' || isAudioByExtOrMime)) {
      setLyricsLoading(false);
      return;
    }
    const emptyLyrics: MediaLyricsResponse = {
      ok: true,
      format: 'none',
      source: 'none',
      rawText: '',
      cues: [],
    };
    if (!authToken || isLocalFallbackToken(authToken)) {
      setLyricsLoading(false);
      setLyricsData(emptyLyrics);
      return;
    }
    let cancelled = false;
    setLyricsLoading(true);
    void nasFetch(`/api/nas/media/${encodeURIComponent(item.id)}/lyrics`, {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as MediaLyricsResponse;
      })
      .then((data) => {
        if (!cancelled) {
          const resolved = data?.ok ? data : emptyLyrics;
          setLyricsData(resolved);
          setLyricsDraftText(resolved.rawText || '');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLyricsData(emptyLyrics);
        }
      })
      .finally(() => {
        if (!cancelled) setLyricsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [item.id, item.kind, isAudioByExtOrMime, authToken]);

  // Foto-Zoom / Pan / Drehen Helper
  const clampPhotoPan = useCallback((nx: number, ny: number, nextZoom: number) => {
    if (nextZoom <= 1.01) return { x: 0, y: 0 };
    const rect = photoViewportRef.current?.getBoundingClientRect();
    const maxX = rect ? Math.max(100, (rect.width * (nextZoom - 1)) / 2) : 480;
    const maxY = rect ? Math.max(100, (rect.height * (nextZoom - 1)) / 2) : 340;
    return {
      x: Math.max(-maxX, Math.min(maxX, nx)),
      y: Math.max(-maxY, Math.min(maxY, ny)),
    };
  }, []);

  const handlePhotoZoomChange = useCallback(
    (nextZoomRaw: number) => {
      const clamped = Math.max(1, Math.min(5, Math.round(nextZoomRaw * 100) / 100));
      setPhotoZoom(clamped);
      setPhotoPan((prev) => clampPhotoPan(prev.x, prev.y, clamped));
      wakeControls();
    },
    [clampPhotoPan, wakeControls]
  );

  const handleRotatePhoto = useCallback(
    (deltaDeg: number) => {
      setPhotoRotation((prev) => ((prev + deltaDeg) % 360 + 360) % 360);
      wakeControls();
    },
    [wakeControls]
  );

  // Audio Crossfade Starter (ohne WebAudio AudioContext-Konflikt)
  const startOutgoingAudioFade = useCallback(
    (durationSecOverride?: number) => {
      const durationSec = Math.max(0, Math.min(10, durationSecOverride ?? crossfadeSec));
      if (durationSec <= 0 || isLocalStoppedForCastRef.current || smartMutedRef.current) return;
      const curAudio = audioElRef.current;
      const curSrc = curAudio?.currentSrc || curAudio?.src;
      if (!curAudio || !curSrc || curAudio.paused) return;

      cleanupOutgoingFadeAudio();
      const targetVol = Math.max(0, Math.min(1, smartVolumeRef.current / 100));
      const durationMs = durationSec * 1000;
      incomingFadeDurationMsRef.current = durationMs;
      incomingFadeUntilMsRef.current = Date.now() + durationMs;

      try {
        const ghost = new Audio(curSrc);
        ghost.crossOrigin = curAudio.crossOrigin;
        ghost.currentTime = curAudio.currentTime;
        ghost.playbackRate = curAudio.playbackRate;
        ghost.volume = targetVol;
        outgoingFadeAudioRef.current = ghost;
        void ghost.play().catch(() => null);

        const startedMs = performance.now();
        const stepFade = () => {
          const elapsed = performance.now() - startedMs;
          const t = Math.min(1, elapsed / durationMs);
          const curTargetVol = smartMutedRef.current
            ? 0
            : Math.max(0, Math.min(1, smartVolumeRef.current / 100));
          if (outgoingFadeAudioRef.current) {
            outgoingFadeAudioRef.current.volume = Math.max(0, curTargetVol * (1 - t));
          }
          if (audioElRef.current) {
            audioElRef.current.volume = Math.max(0, Math.min(curTargetVol, curTargetVol * t));
          }
          if (t < 1 && outgoingFadeAudioRef.current) {
            crossfadeRafRef.current = window.requestAnimationFrame(stepFade);
          } else {
            cleanupOutgoingFadeAudio();
            if (audioElRef.current) {
              audioElRef.current.volume = curTargetVol;
            }
          }
        };
        crossfadeRafRef.current = window.requestAnimationFrame(stepFade);
      } catch {
        cleanupOutgoingFadeAudio();
      }
    },
    [cleanupOutgoingFadeAudio, crossfadeSec]
  );

  // Unmount cleanup für Crossfade-Audio
  useEffect(() => {
    return () => {
      cleanupOutgoingFadeAudio();
    };
  }, [cleanupOutgoingFadeAudio]);

  const startNativePlaybackForUrl = useCallback(
    (targetUrl: string, resumeSec = 0) => {
      if (!nativePlayerAvailable || isLocalStoppedForCastRef.current) return false;
      nativeErrorHandledForUrlRef.current = null;
      const started = startNativeInAppVideoPlayback({
        url: targetUrl,
        startSec: resumeSec,
        playbackRate: smartPlaybackRate,
        muted: smartMuted || shouldMuteLocalForCast,
        volume: Math.max(0, Math.min(1, smartVolume / 100)),
        mimeType: mimeHint,
      });
      if (started) {
        triedNativeUrlsRef.current.add(targetUrl);
        nativeVideoActiveRef.current = true;
        setNativeVideoActive(true);
        setRealMediaFallback(false);
        setPlaybackErrorDetail(null);
        setMediaBuffering(true);
        setIsPlaying(true);
      }
      return started;
    },
    [
      mimeHint,
      nativePlayerAvailable,
      shouldMuteLocalForCast,
      smartMuted,
      smartPlaybackRate,
      smartVolume,
    ]
  );

  useEffect(() => {
    if (nativeVideoActive) {
      document.documentElement.setAttribute('data-native-video', 'true');
    } else {
      document.documentElement.removeAttribute('data-native-video');
    }
    return () => {
      document.documentElement.removeAttribute('data-native-video');
    };
  }, [nativeVideoActive]);

  useEffect(() => {
    isStoppingOrClosingRef.current = false;
    closedByPopstateRef.current = false;
    ignoringOwnHistoryBackRef.current = false;
    notifyNativeInternalMediaPlayerOpen(true);

    const token = playerHistoryTokenRef.current;
    activePlayerHistoryToken = token;
    if (typeof window !== 'undefined') {
      try {
        const curState =
          window.history.state && typeof window.history.state === 'object'
            ? (window.history.state as Record<string, unknown>)
            : {};
        if (curState.entencenterPlayerToken !== token) {
          window.history.pushState({ ...curState, entencenterPlayerToken: token }, '');
        }
      } catch {
        // ignore restricted history environments
      }
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        if (itemRef.current.kind === 'music' && isPlayingRef.current) return;
        if (isInNativePipRef.current || Boolean(document.pictureInPictureElement)) return;
        pauseAllInternalPlayback();
      }
    };

    const handlePageHide = (evt: PageTransitionEvent) => {
      if (evt.persisted) {
        if (itemRef.current.kind === 'music' && isPlayingRef.current) return;
        pauseAllInternalPlayback();
      } else {
        stopAllInternalPlayback();
      }
    };

    const handleAppExitUnload = () => {
      stopAllInternalPlayback();
    };

    const handleNativeAppLifecycle = (evt: Event) => {
      const phase = (evt as CustomEvent<{ phase?: string }>).detail?.phase;
      if (phase === 'background') {
        if (itemRef.current.kind === 'music' && isPlayingRef.current) return;
        if (isInNativePipRef.current || Boolean(document.pictureInPictureElement)) return;
        pauseAllInternalPlayback();
      } else if (phase === 'closing') {
        stopAllInternalPlayback();
      }
    };

    const handlePopState = (evt: PopStateEvent) => {
      if (minimizedRef.current) return;
      if (ignoringOwnHistoryBackRef.current) {
        ignoringOwnHistoryBackRef.current = false;
        return;
      }
      const curState = window.history.state as { entencenterPlayerToken?: string } | null;
      if (curState?.entencenterPlayerToken === token) {
        return;
      }
      if (closedByPopstateRef.current) return;
      evt.stopImmediatePropagation?.();
      closedByPopstateRef.current = true;
      flushPlaybackProgressBeforeExitOrPause(resolveCurrentEffectivePlaybackSec(), true, {
        closing: true,
      });
      stopAllInternalPlayback(true);
      onCloseRef.current();
    };

    // Globaler BackHandler für physische Zurück-Tasten-Ereignisse (1-Stufen-Zurück oder harter Stop bei releaseInstance)
    const handlePhysicalBackButton = (evt?: Event) => {
      if (minimizedRef.current) return;
      if (evt) {
        evt.preventDefault?.();
        evt.stopPropagation?.();
        evt.stopImmediatePropagation?.();
      }
      const forceRelease = Boolean(
        (evt as CustomEvent<{ releaseInstance?: boolean }> | undefined)?.detail?.releaseInstance
      );
      if (forceRelease) {
        handleClosePlayerRef.current();
      } else {
        handlePlayerBackStepRef.current();
      }
    };

    const handleGlobalBackKeyCapture = (evt: KeyboardEvent) => {
      if (minimizedRef.current) return;
      const key = evt.key;
      if (key === 'MediaStop') {
        evt.preventDefault();
        evt.stopPropagation();
        evt.stopImmediatePropagation();
        handleClosePlayerRef.current();
        return;
      }
      const win = window as Window & {
        __entencenterUnifiedBackCaptureActive?: boolean;
      };
      if (win.__entencenterUnifiedBackCaptureActive) {
        // App.tsx koordiniert Back/Escape inkl. Long-Press-Home und delegiert an __entencenterPlayerBackStep()
        return;
      }
      const isPhysicalBackKey =
        key === 'BrowserBack' ||
        key === 'GoBack' ||
        key === 'Escape' ||
        key === 'Backspace';
      if (!isPhysicalBackKey) return;

      const targetEl = evt.target as HTMLElement | null;
      const tag = targetEl?.tagName?.toLowerCase();
      const isEditable =
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        Boolean(targetEl?.isContentEditable);

      if (
        isEditable &&
        (key === 'Backspace' ||
          (key === 'Escape' && (!targetEl || targetEl.dataset.tvInputActive !== 'true')))
      ) {
        return;
      }
      if (key === 'Backspace' && evt.altKey) {
        return;
      }

      evt.preventDefault();
      evt.stopPropagation();
      evt.stopImmediatePropagation();
      handlePlayerBackStepRef.current();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    document.addEventListener('backbutton', handlePhysicalBackButton, { capture: true });
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handleAppExitUnload);
    window.addEventListener('unload', handleAppExitUnload);
    window.addEventListener('entencenter-app-lifecycle', handleNativeAppLifecycle);
    window.addEventListener('popstate', handlePopState);
    window.addEventListener('entencenter-hardware-back', handlePhysicalBackButton, {
      capture: true,
    });
    window.addEventListener('keydown', handleGlobalBackKeyCapture, { capture: true });

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      document.removeEventListener('backbutton', handlePhysicalBackButton, { capture: true });
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handleAppExitUnload);
      window.removeEventListener('unload', handleAppExitUnload);
      window.removeEventListener('entencenter-app-lifecycle', handleNativeAppLifecycle);
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('entencenter-hardware-back', handlePhysicalBackButton, {
        capture: true,
      });
      window.removeEventListener('keydown', handleGlobalBackKeyCapture, { capture: true });

      stopAllInternalPlayback(true);

      if (activePlayerHistoryToken === token) {
        activePlayerHistoryToken = null;
      }
      window.setTimeout(() => {
        if (
          activePlayerHistoryToken === null &&
          !closedByPopstateRef.current &&
          (window.history.state as { entencenterPlayerToken?: string } | null)
            ?.entencenterPlayerToken === token
        ) {
          try {
            window.history.back();
          } catch {
            // ignore
          }
        }
      }, 20);
    };
  }, [pauseAllInternalPlayback, stopAllInternalPlayback]);

  // Sobald Chromecast aktiv ist, interne Wiedergabe vollständig stoppen; bei Trennung sauber wieder freigeben
  useEffect(() => {
    const wasStopped = wasLocalStoppedForCastRef.current;
    wasLocalStoppedForCastRef.current = isLocalStoppedForCast;

    if (isLocalStoppedForCast) {
      if (videoHealthTimerRef.current !== null) {
        window.clearTimeout(videoHealthTimerRef.current);
        videoHealthTimerRef.current = null;
      }
      if (nativeVideoActiveRef.current) {
        nativeVideoActiveRef.current = false;
        controlNativeInAppVideoPlayback({ action: 'stop' });
        setNativeVideoActive(false);
      }
      if (mseFallbackActiveRef.current || mseCleanupRef.current) {
        mseCleanupRef.current?.();
        mseCleanupRef.current = null;
        mseFallbackActiveRef.current = false;
        setMseFallbackActive(false);
      }
      if (videoElRef.current && !videoElRef.current.paused) {
        videoElRef.current.pause();
      }
      if (audioElRef.current && !audioElRef.current.paused) {
        audioElRef.current.pause();
      }
      setMediaBuffering(false);
      setPlaybackErrorDetail(null);
      setRealMediaFallback(false);
      if (!wasStopped) {
        setIsPlaying(true);
      }
      return;
    }

    if (wasStopped && activeMediaUrl) {
      if (nativeErrorHandledForUrlRef.current !== activeMediaUrl) {
        triedNativeUrlsRef.current.delete(activeMediaUrl);
      }
      initialSeekAppliedRef.current = null;
      if (isTranscodingActiveRef.current && realMediaSecRef.current > 0) {
        setTranscodeStartSec(realMediaSecRef.current);
      }
      setRetryNonce((prev) => prev + 1);
    }
  }, [isLocalStoppedForCast, activeMediaUrl]);

  useEffect(() => {
    if (
      isLocalStoppedForCast ||
      !mseFallbackActive ||
      nativeVideoActive ||
      !isUploadedVideo ||
      !activeMediaUrl ||
      realMediaFallback
    ) {
      mseCleanupRef.current?.();
      mseCleanupRef.current = null;
      return;
    }
    const videoEl = videoElRef.current;
    if (!videoEl) return;

    const resumeSec =
      realMediaSecRef.current > 5
        ? realMediaSecRef.current
        : initialStartSecRef.current > 0
          ? initialStartSecRef.current
          : 0;
    setMediaBuffering(true);
    const { cleanup } = startMp4MsePlayback({
      url: activeMediaUrl,
      videoEl,
      resumeSec,
      onReady: (info) => {
        if (isLocalStoppedForCastRef.current) return;
        setMediaBuffering(false);
        setPlaybackErrorDetail(null);
        if (info.durationSec > 0) {
          setRealMediaDurationSec((prev) => (prev > 0 ? prev : info.durationSec));
        }
        if (isPlayingRef.current && videoEl.paused) {
          void videoEl.play().catch(() => {
            // Autoplay ggf. blockiert
          });
        }
      },
      onWarning: (msg) => {
        setMseWarningNotice(msg);
      },
      onError: (mseErrMsg) => {
        if (mseCleanupRef.current === cleanup) {
          mseCleanupRef.current = null;
        }
        mseFallbackActiveRef.current = false;
        setMseFallbackActive(false);
        if (canBackendTranscodeRef.current && !isTranscodingActiveRef.current) {
          const nextResume =
            realMediaSecRef.current > 5
              ? realMediaSecRef.current
              : initialStartSecRef.current > 0
                ? initialStartSecRef.current
                : 0;
          setMediaBuffering(true);
          setRealMediaFallback(false);
          setPlaybackErrorDetail(null);
          setTranscodeMode('transcode');
          if (nextResume > 0) {
            setTranscodeStartSec(nextResume);
          }
          return;
        }
        const combined = Array.from(
          new Set([nativeErrorReasonRef.current, mseErrMsg].filter((v): v is string => Boolean(v)))
        ).join(' · ');
        setPlaybackErrorDetail(combined || mseErrMsg);
        setMediaBuffering(false);
        setRealMediaFallback(true);
      },
    });
    mseCleanupRef.current = cleanup;
    return () => {
      cleanup();
      if (mseCleanupRef.current === cleanup) {
        mseCleanupRef.current = null;
      }
    };
  }, [
    isLocalStoppedForCast,
    mseFallbackActive,
    nativeVideoActive,
    isUploadedVideo,
    activeMediaUrl,
    realMediaFallback,
  ]);

  useEffect(() => {
    if (isLocalStoppedForCast || !isUploadedVideo || !activeMediaUrl || realMediaFallback) {
      if (nativeVideoActiveRef.current) {
        nativeVideoActiveRef.current = false;
        controlNativeInAppVideoPlayback({ action: 'stop' });
        setNativeVideoActive(false);
      }
      return;
    }

    const canStartNativeDirect =
      nativePlayerAvailable &&
      !activeMediaUrl.startsWith('blob:') &&
      !activeMediaUrl.startsWith('data:') &&
      !triedNativeUrlsRef.current.has(activeMediaUrl);

    if (canStartNativeDirect) {
      const resumeSec =
        realMediaSecRef.current > 0
          ? realMediaSecRef.current
          : initialStartSecRef.current > 0
            ? initialStartSecRef.current
            : 0;
      startNativePlaybackForUrl(activeMediaUrl, resumeSec);
      return;
    }

    if (nativeVideoActiveRef.current && !activeMediaUrl.startsWith('blob:')) {
      nativeVideoActiveRef.current = false;
      controlNativeInAppVideoPlayback({ action: 'stop' });
      setNativeVideoActive(false);
    }
  }, [
    isLocalStoppedForCast,
    activeMediaUrl,
    isUploadedVideo,
    nativePlayerAvailable,
    realMediaFallback,
    retryNonce,
    startNativePlaybackForUrl,
  ]);

  // Lautstärke, Stummschaltung und Wiedergabegeschwindigkeit aus smartHomeState anwenden
  useEffect(() => {
    if (nativeVideoActive) {
      controlNativeInAppVideoPlayback({ action: 'rate', playbackRate: smartPlaybackRate });
      controlNativeInAppVideoPlayback({
        action: 'volume',
        muted: smartMuted || shouldMuteLocalForCast,
        volume: Math.max(0, Math.min(1, smartVolume / 100)),
      });
      return;
    }
    const mediaEl = isUploadedVideo ? videoElRef.current : isUploadedAudio ? audioElRef.current : null;
    if (!mediaEl) return;
    mediaEl.playbackRate = smartPlaybackRate;
    mediaEl.muted = smartMuted || shouldMuteLocalForCast;
    const baseVol = Math.max(0, Math.min(1, smartVolume / 100));
    if (
      isUploadedAudio &&
      incomingFadeUntilMsRef.current > Date.now() &&
      incomingFadeDurationMsRef.current > 0
    ) {
      const remainingFadeMs = incomingFadeUntilMsRef.current - Date.now();
      const progress = Math.max(
        0.02,
        Math.min(1, 1 - remainingFadeMs / incomingFadeDurationMsRef.current)
      );
      mediaEl.volume = baseVol * progress;
    } else {
      mediaEl.volume = baseVol;
    }
  }, [
    nativeVideoActive,
    smartPlaybackRate,
    smartMuted,
    shouldMuteLocalForCast,
    smartVolume,
    isUploadedVideo,
    isUploadedAudio,
    activeMediaUrl,
  ]);

  // Play/Pause mit echtem HTML5 Video/Audio synchronisieren
  useEffect(() => {
    if (nativeVideoActive) return;
    const mediaEl = isUploadedVideo ? videoElRef.current : isUploadedAudio ? audioElRef.current : null;
    if (!mediaEl) return;
    if (isLocalStoppedForCast) {
      if (!mediaEl.paused) {
        mediaEl.pause();
      }
      return;
    }
    if (isPlaying) {
      void mediaEl.play().catch(() => {
        // Autoplay ggf. vom Browser blockiert — Nutzer kann Play drücken
      });
    } else {
      mediaEl.pause();
    }
  }, [
    nativeVideoActive,
    isLocalStoppedForCast,
    isPlaying,
    isUploadedVideo,
    isUploadedAudio,
    activeMediaUrl,
  ]);

  // Wenn eine Chromecast-Sitzung aktiv ist, neuen Titel/Folge automatisch auf das Gerät laden
  useEffect(() => {
    if (!isCastConnected) {
      lastCastLoadedKeyRef.current = null;
      return;
    }
    const curItem = itemRef.current;
    const castKey = `${playbackInstanceKey}::${curItem.id}::${curItem.nasPath}::${curItem.mediaUrl ?? ''}`;
    if (lastCastLoadedKeyRef.current === castKey) return;
    lastCastLoadedKeyRef.current = castKey;
    void loadItemOnChromecast(curItem, initialStartMinRef.current).then((loaded) => {
      if (loaded) {
        setCastMessage(
          `Wird auf ${castDeviceNameRef.current ?? 'Chromecast'} wiedergegeben.`
        );
      }
    });
  }, [
    isCastConnected,
    playbackInstanceKey,
    item.id,
    item.nasPath,
    item.mediaUrl,
    item.currentEpisode?.season,
    item.currentEpisode?.episode,
  ]);

  const quickAddMedia = useMemo(
    () => libraryItems.find((m) => m.id === quickAddMediaId) ?? libraryItems[0] ?? null,
    [libraryItems, quickAddMediaId]
  );

  useEffect(() => {
    if (!quickAddMediaId && libraryItems[0]) {
      setQuickAddMediaId(libraryItems[0].id);
    }
  }, [libraryItems, quickAddMediaId]);

  useEffect(() => {
    if (quickAddMedia?.kind === 'series' && quickAddMedia.episodes?.length) {
      const firstEp = quickAddMedia.episodes[0];
      setQuickAddEpisodeKey(`${firstEp.season}-${firstEp.episode}`);
    } else {
      setQuickAddEpisodeKey('');
    }
  }, [quickAddMedia]);

  const totalSimulatedSec = Math.max(60, item.totalDurationMinutes * 60);

  // Fortschrittstimer während Wiedergabe (für Katalog-Einträge ohne direkte Zeitachse sowie bei aktivem Chromecast)
  useEffect(() => {
    if (!isPlaying) return;
    if (hasRealTimeMedia && !isLocalStoppedForCast) return;
    const baseMs = Math.max(400, Math.round(1000 / Math.max(0.5, smartPlaybackRate)));
    const stepSeconds = batterySaverReducePolling ? 3 : 1;
    const intervalMs = baseMs * stepSeconds;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      if (hasRealTimeMedia && isLocalStoppedForCast) {
        const maxCastSec = realMediaDurationSec > 0 ? realMediaDurationSec : totalSimulatedSec;
        setRealMediaSec((prev) => {
          if (prev >= maxCastSec) return maxCastSec;
          const next = Math.min(maxCastSec, prev + stepSeconds);
          lastReportedSecRef.current = next;
          const nextMin = Math.floor(next / 60);
          if (lastReportedMinRef.current !== nextMin) {
            lastReportedMinRef.current = nextMin;
            setCurrentMin(nextMin);
          }
          maybeCheck95Completion(next, maxCastSec);
          return next;
        });
      } else {
        setSimulatedSec((prev) => {
          if (prev >= totalSimulatedSec) return totalSimulatedSec;
          const next = Math.min(totalSimulatedSec, prev + stepSeconds);
          lastReportedSecRef.current = next;
          const nextMin = Math.floor(next / 60);
          if (lastReportedMinRef.current !== nextMin) {
            lastReportedMinRef.current = nextMin;
            setCurrentMin(nextMin);
          }
          maybeCheck95Completion(next, totalSimulatedSec);
          return next;
        });
      }
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [
    isPlaying,
    hasRealTimeMedia,
    isLocalStoppedForCast,
    realMediaDurationSec,
    totalSimulatedSec,
    smartPlaybackRate,
    batterySaverReducePolling,
    maybeCheck95Completion,
  ]);

  // Periodische Fortschritts-Synchronisation während aktiver Wiedergabe (damit Tablet/Andere Geräte zeitnah aktualisieren)
  useEffect(() => {
    if (!isPlaying || item.kind === 'image' || item.kind === 'other') return;
    const syncIntervalMs = tvPerformanceModeActive
      ? 45000
      : batterySaverReducePolling
        ? 30000
        : 15000;
    const id = window.setInterval(() => {
      flushPlaybackProgressBeforeExitOrPause(lastReportedSecRef.current, false);
    }, syncIntervalMs);
    return () => window.clearInterval(id);
  }, [
    isPlaying,
    item.kind,
    tvPerformanceModeActive,
    batterySaverReducePolling,
    flushPlaybackProgressBeforeExitOrPause,
  ]);

  // Bei Ende der Datei: Sleep-Timer, Repeat-One, Warteschlange oder nächste Episode
  useEffect(() => {
    if (hasRealTimeMedia || !isPlaying || simulatedSec < totalSimulatedSec) {
      return;
    }
    if (autoFinishedPathRef.current === item.nasPath) return;
    autoFinishedPathRef.current = item.nasPath;

    const finishTimer = window.setTimeout(() => {
      handleNaturalItemEndRef.current();
    }, 700);

    return () => window.clearTimeout(finishTimer);
  }, [
    hasRealTimeMedia,
    isPlaying,
    simulatedSec,
    totalSimulatedSec,
    item.nasPath,
  ]);

  const handleSaveProgress = useCallback(
    async (nextMinutes: number, nextEpisode = false, skipCastSeek = false) => {
      const clamped = Math.max(0, Math.min(item.totalDurationMinutes, nextMinutes));
      if (isCastConnected && !nextEpisode && !skipCastSeek) {
        syncChromecastPlayback('seek', clamped);
      }
      setSyncing(true);
      try {
        lastFlushedClockMinRef.current = nextEpisode ? item.totalDurationMinutes : clamped;
        await onSyncProgress(item.id, clamped, nextEpisode, {
          keepPlayerOpen: !nextEpisode,
          completed: nextEpisode || (item.totalDurationMinutes > 0 && clamped >= item.totalDurationMinutes * 0.95),
          season: item.currentEpisode?.season,
          episode: item.currentEpisode?.episode,
          episodeTitle: item.currentEpisode?.title,
        }).catch(() => null);
        setCurrentMin(clamped);
        if (nextEpisode) {
          if (autoPlayNext && queue.length > 0) {
            onPlayNext();
          } else {
            onPlaybackEnded();
          }
        }
      } finally {
        setSyncing(false);
      }
    },
    [
      item.id,
      item.totalDurationMinutes,
      item.currentEpisode?.season,
      item.currentEpisode?.episode,
      item.currentEpisode?.title,
      isCastConnected,
      onSyncProgress,
      autoPlayNext,
      queue.length,
      onPlayNext,
      onPlaybackEnded,
    ]
  );

  const handleTogglePlayPause = useCallback(() => {
    setIsPlaying((prev) => {
      const next = !prev;
      if (!isLocalStoppedForCast && nativeVideoActiveRef.current) {
        controlNativeInAppVideoPlayback({ action: next ? 'play' : 'pause' });
      }
      if (isCastConnected) {
        syncChromecastPlayback(next ? 'play' : 'pause');
      }
      const activeWt = wtRoomRef.current;
      if (activeWt && !isRemoteUpdateRef.current) {
        const amHost = activeWt.participants.some(
          (p) => p.clientId === wtSelfClientIdRef.current && p.isHost
        );
        if (amHost || activeWt.allowGuestControl) {
          wtClientRef.current?.sendPlayback({
            clientId: wtSelfClientIdRef.current,
            status: next ? 'playing' : 'paused',
            positionSec: Math.max(0, lastReportedSecRef.current),
            playbackRate: smartPlaybackRateRef.current,
          });
        }
      }
      return next;
    });
    wakeControls();
  }, [isCastConnected, isLocalStoppedForCast, wakeControls]);

  const handleSeekAbsolute = useCallback(
    (targetSec: number, commitTranscode = true) => {
      const maxSec = realMediaDurationSec > 0 ? realMediaDurationSec : totalSimulatedSec;
      const clampedSec = Math.max(0, Math.min(maxSec, Math.round(targetSec)));
      lastSeekCommittedAtMsRef.current = Date.now();
      lastSeekTargetSecRef.current = clampedSec;
      updatePlaybackClock(clampedSec);

      const activeWt = wtRoomRef.current;
      if (commitTranscode && activeWt && !isRemoteUpdateRef.current) {
        const amHost = activeWt.participants.some(
          (p) => p.clientId === wtSelfClientIdRef.current && p.isHost
        );
        if (amHost || activeWt.allowGuestControl) {
          wtClientRef.current?.sendPlayback({
            clientId: wtSelfClientIdRef.current,
            status: isPlayingRef.current ? 'playing' : 'paused',
            positionSec: clampedSec,
            playbackRate: smartPlaybackRateRef.current,
          });
        }
      }

      if (isLocalStoppedForCast) {
        return clampedSec;
      }

      if (nativeVideoActiveRef.current) {
        if (commitTranscode) {
          controlNativeInAppVideoPlayback({ action: 'seek', positionSec: clampedSec });
        }
        return clampedSec;
      }

      const mediaEl = isUploadedVideo ? videoElRef.current : audioElRef.current;
      if (isTranscodingActive) {
        const localOffset = clampedSec - transcodeStartSec;
        let canSeekBuffered = false;
        if (mediaEl && localOffset >= 0 && mediaEl.buffered.length > 0) {
          for (let i = 0; i < mediaEl.buffered.length; i += 1) {
            if (
              localOffset >= mediaEl.buffered.start(i) &&
              localOffset <= mediaEl.buffered.end(i)
            ) {
              canSeekBuffered = true;
              break;
            }
          }
        }
        if (canSeekBuffered && mediaEl) {
          mediaEl.currentTime = localOffset;
        } else if (commitTranscode) {
          setMediaBuffering(true);
          setTranscodeStartSec(clampedSec);
        }
      } else if (mediaEl) {
        mediaEl.currentTime = clampedSec;
      }
      return clampedSec;
    },
    [
      isLocalStoppedForCast,
      isTranscodingActive,
      isUploadedVideo,
      realMediaDurationSec,
      totalSimulatedSec,
      transcodeStartSec,
      updatePlaybackClock,
    ]
  );

  // Watch Together: WebSocket-Raum-Logik & eingehender Live-Abgleich
  const handleSeekAbsoluteRef = useRef(handleSeekAbsolute);
  handleSeekAbsoluteRef.current = handleSeekAbsolute;

  const ensureWtClient = useCallback((): WatchTogetherClient | null => {
    if (!authToken || isLocalFallbackToken(authToken)) {
      setWtError('Watch Together benötigt eine aktive Server-Anmeldung (kein Offline-Modus).');
      return null;
    }
    if (wtClientRef.current) {
      wtClientRef.current.connect();
      return wtClientRef.current;
    }
    const client = new WatchTogetherClient({
      authToken,
      onStatusChange: (status) => {
        setWtSocketStatus(status);
      },
      onEvent: (ev: WatchTogetherServerEvent) => {
        if (ev.type === 'wt:error') {
          setWtError(ev.error || 'Watch-Together-Fehler aufgetreten.');
          return;
        }
        if (ev.type === 'wt:closed') {
          setWtRoom(null);
          setWtNotice(ev.reason || 'Watch-Together-Raum wurde geschlossen.');
          return;
        }
        if (ev.type === 'wt:state' && ev.room) {
          const prevRoom = wtRoomRef.current;
          setWtRoom(ev.room);
          setWtError(null);
          setWtAllowGuestControl(ev.room.allowGuestControl);
          const isOwnAction = ev.actorClientId === wtSelfClientIdRef.current;
          if (isOwnAction && prevRoom) {
            return;
          }

          markRemoteUpdateWindow();
          const curItem = itemRef.current;
          const mediaMismatch =
            ev.room.mediaId !== curItem.id ||
            (ev.room.episodeSeason ?? undefined) !== curItem.currentEpisode?.season ||
            (ev.room.episodeNumber ?? undefined) !== curItem.currentEpisode?.episode;

          if (mediaMismatch && onPlayWatchTogetherMediaRef.current) {
            wtPendingSeekSecRef.current = ev.room.positionSec;
            onPlayWatchTogetherMediaRef.current(
              ev.room.mediaId,
              ev.room.episodeSeason,
              ev.room.episodeNumber,
              ev.room.positionSec
            );
          } else {
            const curPos = Math.max(0, lastReportedSecRef.current);
            if (Math.abs(curPos - ev.room.positionSec) > 1.8) {
              handleSeekAbsoluteRef.current(ev.room.positionSec, true);
            }
          }

          const shouldPlay = ev.room.status === 'playing';
          setIsPlaying(shouldPlay);
          if (!isLocalStoppedForCastRef.current && nativeVideoActiveRef.current) {
            controlNativeInAppVideoPlayback({ action: shouldPlay ? 'play' : 'pause' });
          }
          const htmlEl = videoElRef.current || audioElRef.current;
          if (htmlEl) {
            if (shouldPlay && htmlEl.paused) {
              void htmlEl.play().catch(() => null);
            } else if (!shouldPlay && !htmlEl.paused) {
              htmlEl.pause();
            }
          }
        }
      },
    });
    wtClientRef.current = client;
    client.connect();
    return client;
  }, [authToken, markRemoteUpdateWindow]);

  useEffect(() => {
    const pendingSec = wtPendingSeekSecRef.current;
    const activeWt = wtRoomRef.current;
    if (pendingSec === null || !activeWt) return;
    const matchesTarget =
      activeWt.mediaId === item.id &&
      (activeWt.episodeSeason ?? undefined) === item.currentEpisode?.season &&
      (activeWt.episodeNumber ?? undefined) === item.currentEpisode?.episode;
    if (!matchesTarget) return;
    wtPendingSeekSecRef.current = null;
    markRemoteUpdateWindow();
    const timer = window.setTimeout(() => {
      handleSeekAbsoluteRef.current(pendingSec, true);
    }, 160);
    return () => window.clearTimeout(timer);
  }, [item.id, item.currentEpisode?.season, item.currentEpisode?.episode, markRemoteUpdateWindow]);

  const escalateBlobToNativeExoPlayer = useCallback(
    async (blobUrl: string, resumeSec: number): Promise<boolean> => {
      if (!nativePlayerAvailable) return false;
      const cachedProxyUrl = nativeOfflineUploadCacheRef.current.get(blobUrl);
      if (cachedProxyUrl && !triedNativeUrlsRef.current.has(cachedProxyUrl)) {
        return startNativePlaybackForUrl(cachedProxyUrl, resumeSec);
      }
      const proxyBase = getNativeMediaProxyBaseUrl();
      if (!proxyBase) return false;
      try {
        setMediaBuffering(true);
        const resp = await fetch(blobUrl);
        if (!resp.ok) return false;
        const blob = await resp.blob();
        const rawName =
          item.uploadedFileName ||
          item.nasPath.split('/').pop() ||
          `${item.title || 'video'}.mp4`;
        const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, '_') || 'offline_video.mp4';
        const uploadRes = await fetch(
          `${proxyBase}/offline-upload/${encodeURIComponent(safeName)}`,
          {
            method: 'POST',
            headers: {
              'Content-Type': blob.type || mimeHint || 'video/mp4',
            },
            body: blob,
          }
        );
        const parsed = (await uploadRes.json()) as { ok?: boolean; url?: string };
        if (parsed?.ok && parsed.url) {
          nativeOfflineUploadCacheRef.current.set(blobUrl, parsed.url);
          return startNativePlaybackForUrl(parsed.url, resumeSec);
        }
      } catch {
        // Fallback unten
      }
      return false;
    },
    [item.nasPath, item.title, item.uploadedFileName, mimeHint, nativePlayerAvailable, startNativePlaybackForUrl]
  );

  const tryRecoverWithFreshStreamUrl = useCallback(
    async (errText?: string | null): Promise<boolean> => {
      if (autoUrlRefreshedRef.current || !item.nasPath) return false;
      if (activeMediaUrl && /^(blob:|data:)/i.test(activeMediaUrl)) return false;
      const shouldRefresh =
        isConnectionOrStreamExpiredError(errText) ||
        (activeMediaUrl ? isEphemeralLocalProxyUrl(activeMediaUrl) && !isLiveLocalProxyUrl(activeMediaUrl) : true);
      if (!shouldRefresh) return false;

      autoUrlRefreshedRef.current = true;
      const freshUrl = await refreshLiveStreamUrl(true);
      if (!freshUrl || freshUrl === activeMediaUrl) {
        return false;
      }

      if (activeMediaUrl) {
        triedNativeUrlsRef.current.delete(activeMediaUrl);
        triedWebFallbackUrlsRef.current.delete(activeMediaUrl);
        triedMseUrlsRef.current.delete(activeMediaUrl);
      }
      nativeErrorHandledForUrlRef.current = null;
      nativeErrorReasonRef.current = null;
      setPlaybackErrorDetail(null);
      setRealMediaFallback(false);
      setMediaBuffering(true);
      setRetryNonce((prev) => prev + 1);
      return true;
    },
    [activeMediaUrl, item.nasPath, refreshLiveStreamUrl]
  );

  const handleMediaPlaybackError = useCallback(
    (overrideMessage?: string) => {
      if (isStoppingOrClosingRef.current || isLocalStoppedForCastRef.current) return;
      if (videoHealthTimerRef.current !== null) {
        window.clearTimeout(videoHealthTimerRef.current);
        videoHealthTimerRef.current = null;
      }
      if (mseFallbackActiveRef.current) {
        mseCleanupRef.current?.();
        mseCleanupRef.current = null;
        mseFallbackActiveRef.current = false;
        setMseFallbackActive(false);
      }
      if (
        activeMediaUrl &&
        shouldUseAnonymousCorsRef.current &&
        !corsBypassUrlsRef.current.includes(activeMediaUrl)
      ) {
        setCorsBypassUrls((prev) =>
          prev.includes(activeMediaUrl) ? prev : [...prev, activeMediaUrl]
        );
        setMediaBuffering(true);
        setRealMediaFallback(false);
        setPlaybackErrorDetail(null);
        return;
      }
      const mediaEl = isUploadedVideo ? videoElRef.current : audioElRef.current;
      const errCode = mediaEl?.error?.code;
      const mediaErrText =
        overrideMessage ||
        mediaEl?.error?.message ||
        (errCode === 1
          ? 'Ladevorgang abgebrochen (MEDIA_ERR_ABORTED)'
          : errCode === 2
            ? 'Netzwerk- oder Stream-Fehler (MEDIA_ERR_NETWORK)'
            : errCode === 3
              ? 'Video-Decoder-Fehler (MEDIA_ERR_DECODE)'
              : errCode === 4
                ? 'Stream oder MP4-Codec im Web-Decoder nicht unterstützt (MEDIA_ERR_SRC_NOT_SUPPORTED)'
                : null);

      const combinedErrText =
        Array.from(
          new Set(
            [nativeErrorReasonRef.current, mediaErrText].filter((v): v is string => Boolean(v))
          )
        ).join(' · ') || null;

      if (isUploadedVideo && isConnectionOrStreamExpiredError(combinedErrText) && !autoUrlRefreshedRef.current) {
        void tryRecoverWithFreshStreamUrl(combinedErrText).then((recovered) => {
          if (recovered) return;
          const resumeAfter =
            realMediaSecRef.current > 5
              ? realMediaSecRef.current
              : initialStartSecRef.current > 0
                ? initialStartSecRef.current
                : 0;
          if (
            activeMediaUrl &&
            !isTranscodingActive &&
            !triedMseUrlsRef.current.has(activeMediaUrl) &&
            canAttemptMp4MseFallback(activeMediaUrl, mimeHint, mediaCandidates)
          ) {
            triedMseUrlsRef.current.add(activeMediaUrl);
            setMseWarningNotice(null);
            setRealMediaFallback(false);
            setMediaBuffering(true);
            setMseFallbackActive(true);
            return;
          }
          if (canBackendTranscode && !isTranscodingActive) {
            setMediaBuffering(true);
            setRealMediaFallback(false);
            setPlaybackErrorDetail(null);
            setTranscodeMode('transcode');
            if (resumeAfter > 0) setTranscodeStartSec(resumeAfter);
            return;
          }
          if (combinedErrText) setPlaybackErrorDetail(combinedErrText);
          setMediaBuffering(false);
          setRealMediaFallback(true);
        });
        return;
      }

      const curRealSec = realMediaSecRef.current;
      const resumeSec =
        curRealSec > 5
          ? curRealSec
          : initialStartSecRef.current > 0
            ? initialStartSecRef.current
            : 0;

      if (
        isUploadedVideo &&
        nativePlayerAvailable &&
        activeMediaUrl
      ) {
        if (activeMediaUrl.startsWith('blob:')) {
          const cachedProxy = nativeOfflineUploadCacheRef.current.get(activeMediaUrl);
          if (!cachedProxy || !triedNativeUrlsRef.current.has(cachedProxy)) {
            void escalateBlobToNativeExoPlayer(activeMediaUrl, resumeSec).then((ok) => {
              if (!ok) {
                setMediaBuffering(false);
                if (combinedErrText) setPlaybackErrorDetail(combinedErrText);
                setRealMediaFallback(true);
              }
            });
            return;
          }
        } else if (!triedNativeUrlsRef.current.has(activeMediaUrl)) {
          if (startNativePlaybackForUrl(activeMediaUrl, resumeSec)) {
            return;
          }
        }
      }

      if (
        isUploadedVideo &&
        activeMediaUrl &&
        !isTranscodingActive &&
        !triedMseUrlsRef.current.has(activeMediaUrl) &&
        canAttemptMp4MseFallback(activeMediaUrl, mimeHint, mediaCandidates)
      ) {
        triedMseUrlsRef.current.add(activeMediaUrl);
        setMseWarningNotice(null);
        setRealMediaFallback(false);
        setMediaBuffering(true);
        setMseFallbackActive(true);
        return;
      }

      if (canBackendTranscode && !isTranscodingActive) {
        setMediaBuffering(true);
        setRealMediaFallback(false);
        setPlaybackErrorDetail(null);
        setTranscodeMode('transcode');
        if (resumeSec > 0) {
          setTranscodeStartSec(resumeSec);
        }
        if (item.totalDurationMinutes > 0) {
          setRealMediaDurationSec((prev) =>
            prev > 0 ? prev : item.totalDurationMinutes * 60
          );
        }
        return;
      }

      if (combinedErrText) {
        setPlaybackErrorDetail(combinedErrText);
      }
      setMediaBuffering(false);
      setRealMediaFallback(true);
    },
    [
      activeMediaUrl,
      canBackendTranscode,
      escalateBlobToNativeExoPlayer,
      isTranscodingActive,
      isUploadedVideo,
      item.totalDurationMinutes,
      mediaCandidates,
      mimeHint,
      nativePlayerAvailable,
      startNativePlaybackForUrl,
      tryRecoverWithFreshStreamUrl,
    ]
  );

  // Echtzeit-Events vom nativen Android ExoPlayer empfangen
  useEffect(() => {
    if (!nativePlayerAvailable) return;
    const handleNativeState = (evt: Event) => {
      if (isStoppingOrClosingRef.current || isLocalStoppedForCastRef.current) return;
      const detail = (evt as CustomEvent<NativeInAppPlayerState>).detail;
      if (!detail) return;
      if (detail.error && nativeVideoActiveRef.current) {
        const failedUrl = detail.url || activeMediaUrl || '';
        if (failedUrl && nativeErrorHandledForUrlRef.current === failedUrl) {
          return;
        }
        if (failedUrl) {
          nativeErrorHandledForUrlRef.current = failedUrl;
        }
        nativeErrorReasonRef.current = detail.error;
        nativeVideoActiveRef.current = false;
        controlNativeInAppVideoPlayback({ action: 'stop' });
        setNativeVideoActive(false);

        if (isConnectionOrStreamExpiredError(detail.error) && !autoUrlRefreshedRef.current) {
          setMediaBuffering(true);
          void tryRecoverWithFreshStreamUrl(detail.error).then((recovered) => {
            if (recovered) return;
            if (
              failedUrl &&
              !failedUrl.startsWith('blob:') &&
              !failedUrl.includes('/offline-file/') &&
              !triedWebFallbackUrlsRef.current.has(failedUrl)
            ) {
              triedWebFallbackUrlsRef.current.add(failedUrl);
              setPlaybackErrorDetail(detail.error ?? null);
              setMediaBuffering(true);
              return;
            }
            setPlaybackErrorDetail(detail.error ?? null);
            setMediaBuffering(false);
            setRealMediaFallback(true);
          });
          return;
        }

        if (
          failedUrl &&
          !failedUrl.startsWith('blob:') &&
          !failedUrl.includes('/offline-file/') &&
          !triedWebFallbackUrlsRef.current.has(failedUrl)
        ) {
          triedWebFallbackUrlsRef.current.add(failedUrl);
          setPlaybackErrorDetail(detail.error);
          setMediaBuffering(true);
          return;
        }
        if (canBackendTranscodeRef.current && !isTranscodingActiveRef.current) {
          const resumeSec =
            realMediaSecRef.current > 5
              ? realMediaSecRef.current
              : initialStartSecRef.current > 0
                ? initialStartSecRef.current
                : 0;
          setMediaBuffering(true);
          setRealMediaFallback(false);
          setPlaybackErrorDetail(null);
          setTranscodeMode('transcode');
          if (resumeSec > 0) {
            setTranscodeStartSec(resumeSec);
          }
          return;
        }
        setPlaybackErrorDetail(detail.error);
        setMediaBuffering(false);
        setRealMediaFallback(true);
        return;
      }

      if (!detail.active) return;
      setMediaBuffering(Boolean(detail.buffering));
      if (!detail.buffering && !detail.ended) {
        setIsPlaying(Boolean(detail.isPlaying));
      }
      if (Number.isFinite(detail.durationSec) && detail.durationSec > 0) {
        setRealMediaDurationSec(Math.round(detail.durationSec));
      }
      if (Number.isFinite(detail.videoWidth) && Number.isFinite(detail.videoHeight) && detail.videoWidth > 0 && detail.videoHeight > 0) {
        setVideoDimensions((prev) =>
          prev && prev.width === detail.videoWidth && prev.height === detail.videoHeight
            ? prev
            : { width: detail.videoWidth, height: detail.videoHeight }
        );
      }
      if (Number.isFinite(detail.currentSec) && detail.currentSec >= 0) {
        const recentSeekAgeMs = Date.now() - lastSeekCommittedAtMsRef.current;
        const stalePreSeekNativeSample =
          recentSeekAgeMs >= 0 &&
          recentSeekAgeMs < 1400 &&
          Math.abs(detail.currentSec - lastSeekTargetSecRef.current) > 2;
        if (!stalePreSeekNativeSample) {
          updatePlaybackClock(detail.currentSec);
        }
      }
      if (Array.isArray(detail.audioTracks) || Array.isArray(detail.subtitleTracks)) {
        const nextAudio = detail.audioTracks || [];
        const nextSubs = detail.subtitleTracks || [];
        const tracksKey = `${nextAudio
          .map((t) => `${t.groupIndex}:${t.trackIndex}:${t.selected ? 1 : 0}:${t.label}`)
          .join('|')}||${nextSubs
          .map((t) => `${t.groupIndex}:${t.trackIndex}:${t.selected ? 1 : 0}:${t.label}`)
          .join('|')}`;
        if (lastNativeTracksKeyRef.current !== tracksKey) {
          lastNativeTracksKeyRef.current = tracksKey;
          setNativeVideoTracks({
            audio: nextAudio,
            subtitle: nextSubs,
          });
          const selAudioIdx = nextAudio.findIndex((t) => t.selected);
          if (selAudioIdx >= 0 && nextAudio[selAudioIdx]) {
            setSelectedAudio(nextAudio[selAudioIdx].label);
            setSelectedAudioTrackIndex(selAudioIdx);
          }
          const selSub = nextSubs.find((t) => t.selected);
          if (selSub) setSelectedSub(selSub.label);
        }
      }
      if (detail.ended) {
        if (autoFinishedPathRef.current === item.nasPath) return;
        autoFinishedPathRef.current = item.nasPath;
        handleNaturalItemEndRef.current();
      }
    };

    window.addEventListener('entencenter-native-player-state', handleNativeState);
    return () => {
      window.removeEventListener('entencenter-native-player-state', handleNativeState);
    };
  }, [
    activeMediaUrl,
    item.nasPath,
    nativePlayerAvailable,
    tryRecoverWithFreshStreamUrl,
    updatePlaybackClock,
  ]);

  const showTransientSeekIndicator = useCallback((deltaSec: number, targetSec: number) => {
    setSeekIndicator({ deltaSec, targetSec });
    if (seekIndicatorTimerRef.current !== null) {
      window.clearTimeout(seekIndicatorTimerRef.current);
    }
    seekIndicatorTimerRef.current = window.setTimeout(() => {
      setSeekIndicator(null);
      seekIndicatorTimerRef.current = null;
    }, 1100);
  }, []);

  const handleSeekRelative = useCallback(
    (deltaSeconds: number, revealControls = true) => {
      let resolvedTargetSec = 0;
      if (hasRealTimeMedia) {
        const mediaEl = isUploadedVideo ? videoElRef.current : audioElRef.current;
        let baseSec = 0;
        if (isLocalStoppedForCast || nativeVideoActiveRef.current) {
          const reported = Math.max(
            0,
            lastReportedSecRef.current >= 0 ? lastReportedSecRef.current : realMediaSecRef.current
          );
          const elapsedSinceSampleSec =
            nativeVideoActiveRef.current &&
            isPlayingRef.current &&
            lastPlaybackClockSampleAtMsRef.current > 0
              ? Math.max(
                  0,
                  Math.min(
                    3.2,
                    ((Date.now() - lastPlaybackClockSampleAtMsRef.current) / 1000) *
                      (smartPlaybackRateRef.current || 1)
                  )
                )
              : 0;
          baseSec = reported + elapsedSinceSampleSec;
        } else if (mediaEl && Number.isFinite(mediaEl.currentTime)) {
          baseSec = transcodeStartSec + mediaEl.currentTime;
        } else {
          baseSec = Math.max(
            0,
            lastReportedSecRef.current >= 0 ? lastReportedSecRef.current : realMediaSecRef.current
          );
        }
        const nextSec = handleSeekAbsolute(baseSec + deltaSeconds, true);
        resolvedTargetSec = nextSec;
        if (isCastConnected) {
          syncChromecastPlayback('seek', nextSec, true);
        }
        void handleSaveProgress(Math.floor(nextSec / 60), false, true);
      } else {
        const baseSimSec = Math.max(0, simulatedSecRef.current);
        const nextSec = Math.max(0, Math.min(totalSimulatedSec, baseSimSec + deltaSeconds));
        resolvedTargetSec = nextSec;
        simulatedSecRef.current = nextSec;
        setSimulatedSec(nextSec);
        const nextMin = Math.floor(nextSec / 60);
        setCurrentMin(nextMin);
        if (isCastConnected) {
          syncChromecastPlayback('seek', nextSec, true);
        }
        void handleSaveProgress(nextMin, false, true);
      }
      if (revealControls) {
        wakeControls();
      } else {
        showTransientSeekIndicator(deltaSeconds, resolvedTargetSec);
      }
    },
    [
      hasRealTimeMedia,
      isUploadedVideo,
      isCastConnected,
      isLocalStoppedForCast,
      transcodeStartSec,
      totalSimulatedSec,
      handleSeekAbsolute,
      handleSaveProgress,
      wakeControls,
      showTransientSeekIndicator,
    ]
  );

  // Lokaler Screenshot: reines Videobild ohne Player-UI auf dem Gerät speichern
  const handleTakeScreenshot = useCallback(async () => {
    if (screenshotBusy) return;
    setScreenshotBusy(true);
    setScreenshotError(null);
    setScreenshotNotice(null);
    setShutterFlash(true);
    window.setTimeout(() => setShutterFlash(false), 180);

    try {
      const canvas = document.createElement('canvas');
      const targetWidth = 1920;
      const targetHeight = 1080;
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Canvas-Kontext für Screenshot nicht verfügbar.');
      }

      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, targetWidth, targetHeight);

      const loadImageForCanvas = (src: string): Promise<HTMLImageElement> =>
        new Promise((resolve, reject) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => resolve(img);
          img.onerror = () => reject(new Error('Bildquelle konnte nicht geladen werden.'));
          img.src = src;
        });

      let drawn = false;
      if (nativeVideoActiveRef.current) {
        const nativeFrameDataUrl = captureNativeInAppVideoFrame();
        if (nativeFrameDataUrl) {
          try {
            const loadedFrame = await loadImageForCanvas(nativeFrameDataUrl);
            const srcW = loadedFrame.naturalWidth || targetWidth;
            const srcH = loadedFrame.naturalHeight || targetHeight;
            const scale = Math.min(targetWidth / srcW, targetHeight / srcH);
            const drawW = srcW * scale;
            const drawH = srcH * scale;
            ctx.drawImage(
              loadedFrame,
              (targetWidth - drawW) / 2,
              (targetHeight - drawH) / 2,
              drawW,
              drawH
            );
            drawn = true;
          } catch {
            // Fallback unten
          }
        }
      }
      const activeVideo = isUploadedVideo ? videoElRef.current : null;
      if (!drawn && activeVideo && activeVideo.videoWidth > 0 && activeVideo.videoHeight > 0) {
        const srcW = activeVideo.videoWidth;
        const srcH = activeVideo.videoHeight;
        const scale = Math.min(targetWidth / srcW, targetHeight / srcH);
        const drawW = srcW * scale;
        const drawH = srcH * scale;
        ctx.drawImage(
          activeVideo,
          (targetWidth - drawW) / 2,
          (targetHeight - drawH) / 2,
          drawW,
          drawH
        );
        drawn = true;
      }

      if (!drawn) {
        try {
          const loadedImg = await loadImageForCanvas(activeFrameUrl);
          const srcW = loadedImg.naturalWidth || targetWidth;
          const srcH = loadedImg.naturalHeight || targetHeight;
          // Original-Seitenverhältnis sauber einpassen ohne UI-Elemente
          const scale = Math.min(targetWidth / srcW, targetHeight / srcH);
          const drawW = srcW * scale;
          const drawH = srcH * scale;
          const dx = (targetWidth - drawW) / 2;
          const dy = (targetHeight - drawH) / 2;
          ctx.drawImage(loadedImg, dx, dy, drawW, drawH);
          drawn = true;
        } catch {
          // Fallback falls vorhandenes <img>-Element geladen ist
          const existingImg = mediaImgRef.current;
          if (existingImg && existingImg.complete && existingImg.naturalWidth > 0) {
            const srcW = existingImg.naturalWidth;
            const srcH = existingImg.naturalHeight;
            const scale = Math.min(targetWidth / srcW, targetHeight / srcH);
            const drawW = srcW * scale;
            const drawH = srcH * scale;
            ctx.drawImage(
              existingImg,
              (targetWidth - drawW) / 2,
              (targetHeight - drawH) / 2,
              drawW,
              drawH
            );
            drawn = true;
          }
        }
      }

      if (!drawn) {
        throw new Error('Aktuelles Bild konnte nicht für den Screenshot erfasst werden.');
      }

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((result) => resolve(result), 'image/png')
      );
      if (!blob) {
        throw new Error('PNG-Datei konnte nicht erstellt werden.');
      }

      const slug = item.title
        .toLowerCase()
        .replace(/[^a-z0-9äöüß]+/gi, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 40);
      const epTag = item.currentEpisode
        ? `_s${String(item.currentEpisode.season).padStart(2, '0')}e${String(
            item.currentEpisode.episode
          ).padStart(2, '0')}`
        : '';
      const timeTag = item.kind === 'image' ? '' : `_${currentMin}min`;
      const filename = `entencenter_${slug || 'screenshot'}${epTag}${timeTag}.png`;

      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);

      setScreenshotNotice(`Lokal gespeichert: ${filename}`);
      if (screenshotNoticeTimerRef.current !== null) {
        window.clearTimeout(screenshotNoticeTimerRef.current);
      }
      screenshotNoticeTimerRef.current = window.setTimeout(() => {
        setScreenshotNotice(null);
      }, 3200);
      wakeControls();
    } catch (err) {
      setScreenshotError(
        err instanceof Error
          ? err.message
          : 'Screenshot konnte nicht lokal gespeichert werden.'
      );
      wakeControls();
    } finally {
      setScreenshotBusy(false);
    }
  }, [screenshotBusy, activeFrameUrl, item, currentMin, wakeControls]);

  // Focus first control smoothly whenever an in-player sheet opens
  useEffect(() => {
    if (activeSheet === 'none') return;
    const rafId = window.requestAnimationFrame(() => {
      const sheetEl = activeSheetRef.current;
      if (!sheetEl) return;
      const first = pickInitialSpatialElementInScope(sheetEl);
      if (first) {
        try {
          first.focus({ preventScroll: true });
        } catch {
          first.focus();
        }
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [activeSheet]);

  const canAdvanceToNextRef = useRef(false);
  const seekForwardSecRef = useRef(seekForwardSec);
  seekForwardSecRef.current = seekForwardSec;
  const seekBackwardSecRef = useRef(seekBackwardSec);
  seekBackwardSecRef.current = seekBackwardSec;
  const wakeControlsRef = useRef(wakeControls);
  wakeControlsRef.current = wakeControls;
  const handleTogglePlayPauseRef = useRef(handleTogglePlayPause);
  handleTogglePlayPauseRef.current = handleTogglePlayPause;
  const handleSeekRelativeRef = useRef(handleSeekRelative);
  handleSeekRelativeRef.current = handleSeekRelative;
  const handleTakeScreenshotRef = useRef(handleTakeScreenshot);
  handleTakeScreenshotRef.current = handleTakeScreenshot;
  const handleRotatePhotoRef = useRef(handleRotatePhoto);
  handleRotatePhotoRef.current = handleRotatePhoto;
  const handlePhotoZoomChangeRef = useRef(handlePhotoZoomChange);
  handlePhotoZoomChangeRef.current = handlePhotoZoomChange;

  // Tastatur- und TV-Fernbedienungs-Steuerung (D-Pad / Enter / Space / Seek / Hardware-Medientasten)
  useEffect(() => {
    const KEY_TO_DIRECTION: Record<string, SpatialDirection> = {
      ArrowUp: 'up',
      ArrowDown: 'down',
      ArrowLeft: 'left',
      ArrowRight: 'right',
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (minimizedRef.current) return;
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;

      const isTvRemoteMode =
        deviceMode === 'tv' ||
        playerDeviceState.isTv ||
        document.documentElement.dataset.isTv === 'true';
      const activeEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const targetTag = activeEl?.tagName?.toLowerCase();
      const direction = KEY_TO_DIRECTION[e.key];
      const isOkKey = e.key === 'Enter' || e.key === 'NumpadEnter' || e.key === 'Select';
      const isEditingActiveTvText = Boolean(
        activeEl &&
          isTvTextInputControl(activeEl) &&
          activeEl.dataset.tvInputActive === 'true'
      );
      const dialogRoot = playerDialogRef.current;

      // Android TV / Google TV when HUD is hidden: ArrowLeft/ArrowRight MUST seek directly
      // without revealing the player menu, even if a hidden HUD slider/control still held focus.
      if (
        isTvRemoteMode &&
        dialogRoot &&
        !controlsVisibleRef.current &&
        activeSheetStateRef.current === 'none' &&
        !isEditingActiveTvText
      ) {
        if (
          (direction === 'left' || direction === 'right') &&
          itemRef.current.kind !== 'image' &&
          itemRef.current.kind !== 'other'
        ) {
          e.preventDefault();
          e.stopPropagation();
          handleSeekRelativeRef.current(
            direction === 'right' ? seekForwardSecRef.current : -seekBackwardSecRef.current,
            false
          );
          return;
        }
        if (direction === 'up' || direction === 'down' || isOkKey) {
          e.preventDefault();
          e.stopPropagation();
          wakeControlsRef.current(true);
          if (playPauseBtnRef.current) {
            focusSpatialElement(playPauseBtnRef.current, true);
          }
          return;
        }
      }

      if (targetTag === 'select' || targetTag === 'input' || targetTag === 'textarea') {
        if (e.key === 'Escape' || e.key === 'GoBack' || e.key === 'BrowserBack') {
          if (
            isTvRemoteMode &&
            isTvTextInputControl(activeEl) &&
            activeEl.dataset.tvInputActive === 'true'
          ) {
            e.preventDefault();
            deactivateTvTextInput(activeEl);
            return;
          }
          return;
        }
        if (
          isTvRemoteMode &&
          isOkKey &&
          isTvTextInputControl(activeEl) &&
          activeEl.dataset.tvInputActive !== 'true'
        ) {
          e.preventDefault();
          activateTvTextInput(activeEl);
          return;
        }
        if (direction) {
          const isRangeSlider =
            targetTag === 'input' &&
            ((activeEl as HTMLInputElement).type || '').toLowerCase() === 'range';
          if (
            isTvRemoteMode &&
            isRangeSlider &&
            activeSheetStateRef.current === 'none' &&
            (direction === 'left' || direction === 'right') &&
            itemRef.current.kind !== 'image' &&
            itemRef.current.kind !== 'other'
          ) {
            e.preventDefault();
            handleSeekRelativeRef.current(
              direction === 'right' ? seekForwardSecRef.current : -seekBackwardSecRef.current,
              controlsVisibleRef.current
            );
            return;
          }
          if (!shouldYieldNavigationKey(activeEl, direction)) {
            if (shouldThrottleSpatialRepeat(e)) {
              e.preventDefault();
              return;
            }
            const scope =
              activeSheetStateRef.current !== 'none'
                ? activeSheetRef.current
                : playerDialogRef.current;
            if (scope) {
              const next = findNextSpatialElement(activeEl, direction, scope);
              if (next) {
                e.preventDefault();
                if (controlsVisibleRef.current) wakeControlsRef.current();
                focusSpatialElement(next, isTvRemoteMode || e.repeat);
              } else if (isTvRemoteMode) {
                e.preventDefault();
              }
            }
          }
        }
        return;
      }

      if (e.key === ' ' || e.key === 'MediaPlayPause') {
        e.preventDefault();
        wakeControlsRef.current();
        handleTogglePlayPauseRef.current();
        return;
      }

      if (e.key === 'MediaPlay') {
        e.preventDefault();
        wakeControlsRef.current();
        if (!isPlayingRef.current) handleTogglePlayPauseRef.current();
        return;
      }

      if (e.key === 'MediaPause') {
        e.preventDefault();
        wakeControlsRef.current();
        if (isPlayingRef.current) handleTogglePlayPauseRef.current();
        return;
      }

      if (
        e.key === 'MediaFastForward' &&
        itemRef.current.kind !== 'image' &&
        itemRef.current.kind !== 'other'
      ) {
        e.preventDefault();
        handleSeekRelativeRef.current(
          seekForwardSecRef.current,
          !isTvRemoteMode || controlsVisibleRef.current
        );
        return;
      }

      if (
        e.key === 'MediaRewind' &&
        itemRef.current.kind !== 'image' &&
        itemRef.current.kind !== 'other'
      ) {
        e.preventDefault();
        handleSeekRelativeRef.current(
          -seekBackwardSecRef.current,
          !isTvRemoteMode || controlsVisibleRef.current
        );
        return;
      }

      if (e.key === 'MediaTrackNext' && canAdvanceToNextRef.current) {
        e.preventDefault();
        wakeControlsRef.current();
        void handleAdvanceToNextRef.current();
        return;
      }

      // Sheet-scoped D-Pad navigation when Settings / Cast / Tracks / Queue is open
      if (activeSheetStateRef.current !== 'none' && activeSheetRef.current) {
        wakeControlsRef.current();
        if (direction) {
          if (shouldThrottleSpatialRepeat(e)) {
            e.preventDefault();
            return;
          }
          const cur = activeEl && activeSheetRef.current.contains(activeEl) ? activeEl : null;
          const next = findNextSpatialElement(cur, direction, activeSheetRef.current);
          if (next) {
            e.preventDefault();
            focusSpatialElement(next, isTvRemoteMode || e.repeat);
          } else if (isTvRemoteMode) {
            e.preventDefault();
          }
          return;
        }
        if (e.key === 'Select' && activeEl && activeSheetRef.current.contains(activeEl)) {
          e.preventDefault();
          activeEl.click();
          return;
        }
        return;
      }

      // Android TV / Google TV D-Pad two-mode behavior:
      // 1) Controls hidden: Left/Right seek directly without revealing HUD; OK / Up / Down reveal controls.
      // 2) Controls visible: Direct seek/shortcut overrides are disabled so all HUD elements can be navigated freely.
      if (isTvRemoteMode && dialogRoot) {
        if (!controlsVisibleRef.current) {
          if (
            (direction === 'left' || direction === 'right') &&
            itemRef.current.kind !== 'image' &&
            itemRef.current.kind !== 'other'
          ) {
            e.preventDefault();
            e.stopPropagation();
            handleSeekRelativeRef.current(
              direction === 'right' ? seekForwardSecRef.current : -seekBackwardSecRef.current,
              false
            );
            return;
          }
          if (direction === 'up' || direction === 'down' || isOkKey) {
            e.preventDefault();
            e.stopPropagation();
            wakeControlsRef.current(true);
            if (playPauseBtnRef.current) {
              focusSpatialElement(playPauseBtnRef.current, true);
            }
            return;
          }
          return;
        }

        // Controls are visible: keep controls awake and use pure spatial D-Pad navigation
        wakeControlsRef.current();
        if (direction) {
          if (shouldThrottleSpatialRepeat(e)) {
            e.preventDefault();
            return;
          }
          const cur = activeEl && dialogRoot.contains(activeEl) ? activeEl : playPauseBtnRef.current;
          const next = findNextSpatialElement(cur, direction, dialogRoot);
          if (next) {
            e.preventDefault();
            focusSpatialElement(next, true);
          } else {
            e.preventDefault();
          }
          return;
        }

        if (isOkKey) {
          const focusedControl =
            activeEl &&
            dialogRoot.contains(activeEl) &&
            (activeEl.tagName === 'BUTTON' ||
              activeEl.tagName === 'SELECT' ||
              activeEl.tagName === 'INPUT' ||
              activeEl.getAttribute('role') === 'button');
          if (!focusedControl && playPauseBtnRef.current) {
            e.preventDefault();
            focusSpatialElement(playPauseBtnRef.current, true);
            return;
          }
          if (
            activeEl &&
            (e.key === 'Select' ||
              (activeEl.tagName !== 'BUTTON' &&
                activeEl.tagName !== 'A' &&
                activeEl.tagName !== 'SELECT' &&
                activeEl.tagName !== 'INPUT'))
          ) {
            e.preventDefault();
            activeEl.click();
          }
          return;
        }
      }

      wakeControlsRef.current();

      if (direction && dialogRoot) {
        const focusedOtherHudButton =
          activeEl &&
          dialogRoot.contains(activeEl) &&
          activeEl !== playPauseBtnRef.current &&
          (activeEl.tagName === 'BUTTON' || activeEl.getAttribute('role') === 'button');

        // ArrowUp / ArrowDown always moves spatially across HUD buttons & timeline
        if (direction === 'up' || direction === 'down') {
          if (!controlsVisibleRef.current) {
            e.preventDefault();
            if (playPauseBtnRef.current) {
              focusSpatialElement(playPauseBtnRef.current);
            }
            return;
          }
          const cur = activeEl && dialogRoot.contains(activeEl) ? activeEl : playPauseBtnRef.current;
          const next = findNextSpatialElement(cur, direction, dialogRoot);
          if (next) {
            e.preventDefault();
            focusSpatialElement(next);
          }
          return;
        }

        // ArrowLeft / ArrowRight: navigate between HUD bar buttons if user moved onto them,
        // otherwise seek backward/forward directly.
        if (focusedOtherHudButton && controlsVisibleRef.current) {
          const next = findNextSpatialElement(activeEl, direction, dialogRoot);
          if (next) {
            e.preventDefault();
            focusSpatialElement(next);
            return;
          }
        }

        if (itemRef.current.kind !== 'image') {
          e.preventDefault();
          handleSeekRelativeRef.current(
            direction === 'right' ? seekForwardSecRef.current : -seekBackwardSecRef.current
          );
          return;
        }
      }

      if (isOkKey) {
        const focusedInteractive =
          activeEl &&
          dialogRoot?.contains(activeEl) &&
          (activeEl.tagName === 'BUTTON' || activeEl.getAttribute('role') === 'button');

        if (!controlsVisibleRef.current || !focusedInteractive) {
          e.preventDefault();
          handleTogglePlayPauseRef.current();
          if (playPauseBtnRef.current) {
            focusSpatialElement(playPauseBtnRef.current);
          }
          return;
        }

        if (e.key === 'Select' && activeEl) {
          e.preventDefault();
          activeEl.click();
          return;
        }
      }

      if (e.key === 's' || e.key === 'S') {
        e.preventDefault();
        void handleTakeScreenshotRef.current();
        return;
      }

      if ((e.key === 'b' || e.key === 'B') && !isSinglePhotoViewRef.current && itemRef.current.kind !== 'other') {
        e.preventDefault();
        void handleQuickBookmarkRef.current();
        return;
      }

      if ((e.key === 'k' || e.key === 'K') && !isSinglePhotoViewRef.current && itemRef.current.kind !== 'music' && itemRef.current.kind !== 'other') {
        e.preventDefault();
        setActiveSheet((prev) => (prev === 'chapters' ? 'none' : 'chapters'));
        return;
      }

      if (e.key === 'i' || e.key === 'I') {
        if (showSkipIntroButtonRef.current) {
          e.preventDefault();
          handleSkipIntroRef.current();
          return;
        }
        if (isSinglePhotoViewRef.current) {
          e.preventDefault();
          setActiveSheet((prev) => (prev === 'exif' ? 'none' : 'exif'));
          return;
        }
      }

      if (isSinglePhotoViewRef.current) {
        if (e.key === 'r' || e.key === 'R') {
          e.preventDefault();
          handleRotatePhotoRef.current(90);
          return;
        }
        if (e.key === '+' || e.key === '=') {
          e.preventDefault();
          handlePhotoZoomChangeRef.current(photoZoomRef.current + 0.35);
          return;
        }
        if (e.key === '-' || e.key === '_') {
          e.preventDefault();
          handlePhotoZoomChangeRef.current(photoZoomRef.current - 0.35);
          return;
        }
        if (e.key === '0') {
          e.preventDefault();
          handlePhotoZoomChangeRef.current(1);
          setPhotoRotation(0);
          return;
        }
      }
    };

    const handleNativeMediaKey = (ev: Event) => {
      const detail = (ev as CustomEvent<{ action?: string }>).detail;
      const action = detail?.action;
      if (!action) return;
      const isTvRemoteMode =
        deviceMode === 'tv' ||
        playerDeviceState.isTv ||
        document.documentElement.dataset.isTv === 'true';
      if (action === 'play_pause') {
        wakeControlsRef.current();
        handleTogglePlayPauseRef.current();
      } else if (action === 'play' && !isPlayingRef.current) {
        wakeControlsRef.current();
        handleTogglePlayPauseRef.current();
      } else if (action === 'pause' && isPlayingRef.current) {
        wakeControlsRef.current();
        handleTogglePlayPauseRef.current();
      } else if (
        action === 'fast_forward' &&
        itemRef.current.kind !== 'image' &&
        itemRef.current.kind !== 'other'
      ) {
        handleSeekRelativeRef.current(
          seekForwardSecRef.current,
          !isTvRemoteMode || controlsVisibleRef.current
        );
      } else if (
        action === 'rewind' &&
        itemRef.current.kind !== 'image' &&
        itemRef.current.kind !== 'other'
      ) {
        handleSeekRelativeRef.current(
          -seekBackwardSecRef.current,
          !isTvRemoteMode || controlsVisibleRef.current
        );
      } else if (action === 'next' && canAdvanceToNextRef.current) {
        wakeControlsRef.current();
        void handleAdvanceToNextRef.current();
      }
    };

    window.addEventListener('keydown', handleKeyDown, { capture: true });
    window.addEventListener('entencenter-media-key', handleNativeMediaKey);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
      window.removeEventListener('entencenter-media-key', handleNativeMediaKey);
    };
  }, [deviceMode, playerDeviceState.isTv]);

  const getActiveMediaElement = (): HTMLMediaElement | null =>
    isUploadedVideo ? videoElRef.current : isUploadedAudio ? audioElRef.current : null;

  const getCurrentCastPositionMinutes = (): number =>
    hasRealTimeMedia ? realMediaSec / 60 : simulatedSec / 60;

  const handleDiscoverChromecast = async (overrideHost?: string) => {
    setCastBusy(true);
    setCastMessage(null);
    try {
      const targetHost = (overrideHost ?? manualCastHost).trim();
      const devices = await discoverChromecastDevices(targetHost || undefined);
      setCastSnapshot(readCastSnapshot());
      if (devices.length === 0) {
        setCastMessage(
          'Kein Chromecast- oder Google-TV-Gerät automatisch im WLAN gefunden. Gib unten einfach die IP-Adresse deines Fernsehers oder Chromecast ein.'
        );
      }
    } finally {
      setCastBusy(false);
    }
  };

  const handleSelectCastDevice = async (device: DiscoveredCastDevice) => {
    setCastBusy(true);
    setCastMessage(null);
    try {
      const result = await connectChromecastDevice(
        device,
        item,
        getCurrentCastPositionMinutes()
      );
      if (result.ok) {
        lastCastLoadedKeyRef.current = `${item.id}::${item.nasPath}::${item.mediaUrl ?? ''}`;
      }
      setCastMessage(result.message);
      setCastSnapshot(readCastSnapshot());
    } finally {
      setCastBusy(false);
    }
  };

  const handleConnectManualCastHost = async () => {
    const cleanHost = manualCastHost.trim();
    if (!cleanHost) {
      setCastMessage('Bitte gib zuerst eine lokale IP-Adresse (z. B. 192.168.178.42) ein.');
      return;
    }
    saveManualChromecastHost(cleanHost);
    setCastBusy(true);
    setCastMessage(null);
    try {
      const devices = await discoverChromecastDevices(cleanHost);
      const matched = devices.find((d) => d.host === cleanHost);
      const targetDevice: DiscoveredCastDevice = matched ?? {
        id: `cast-${cleanHost}-8009`,
        name: `Chromecast (${cleanHost})`,
        model: 'Manuelle IP',
        host: cleanHost,
        port: 8009,
        source: 'manual',
      };
      const result = await connectChromecastDevice(
        targetDevice,
        item,
        getCurrentCastPositionMinutes()
      );
      if (result.ok) {
        lastCastLoadedKeyRef.current = `${item.id}::${item.nasPath}::${item.mediaUrl ?? ''}`;
      }
      setCastMessage(result.message);
      setCastSnapshot(readCastSnapshot());
    } finally {
      setCastBusy(false);
    }
  };

  const handleConnectChromecast = async () => {
    setCastBusy(true);
    setCastMessage(null);
    try {
      const result = await requestChromecastSession(item, getCurrentCastPositionMinutes(), {
        mediaElement: getActiveMediaElement(),
        manualHost: manualCastHost.trim() || undefined,
      });
      if (result.ok) {
        lastCastLoadedKeyRef.current = `${item.id}::${item.nasPath}::${item.mediaUrl ?? ''}`;
      }
      setCastMessage(result.message);
      setCastSnapshot(readCastSnapshot());
    } finally {
      setCastBusy(false);
    }
  };

  const handleResendToChromecast = async () => {
    setCastBusy(true);
    try {
      const loaded = await loadItemOnChromecast(item, getCurrentCastPositionMinutes());
      setCastMessage(
        loaded
          ? `Titel erneut an ${castSnapshot.deviceName ?? 'Chromecast'} gesendet.`
          : 'Titel konnte nicht an Chromecast gesendet werden.'
      );
    } finally {
      setCastBusy(false);
    }
  };

  const handleDisconnectChromecast = () => {
    disconnectChromecast();
    setCastSnapshot(readCastSnapshot());
    setCastMessage('Chromecast-Verbindung getrennt.');
  };

  const handleAdvanceToNext = async () => {
    if (syncing) return;
    const canEndlessMixMusic =
      item.kind === 'music' &&
      localPreferences.playerEndlessMixEnabled !== false &&
      repeatMode === 'off';
    const canRepeatPlaylist = repeatMode === 'all';
    const curKey = `${item.id}::${item.nasPath}`;
    const activeDurSec =
      hasRealTimeMedia && realMediaDurationSecRef.current > 0
        ? realMediaDurationSecRef.current
        : Math.max(60, (item.totalDurationMinutes || 0) * 60);
    const curElapsedSec = Math.max(0, lastReportedSecRef.current);
    const inAutoNextWindow =
      item.kind === 'series' &&
      activeDurSec >= 30 &&
      (curElapsedSec >=
        (item.creditsStartSec && item.creditsStartSec > 30
          ? item.creditsStartSec
          : Math.max(0, activeDurSec - Math.max(10, localPreferences.playerAutoNextCountdownSec ?? 10))) ||
        curElapsedSec >= activeDurSec * 0.85);
    const shouldMarkCompleted =
      completed95KeyRef.current === curKey ||
      autoFinishedPathRef.current === item.nasPath ||
      inAutoNextWindow ||
      (activeDurSec > 0 && curElapsedSec >= activeDurSec * 0.88);
    const syncMinutes = shouldMarkCompleted
      ? resolveCompletedSyncMinutes(item, activeDurSec)
      : currentMin;
    if (shouldMarkCompleted) {
      completed95KeyRef.current = curKey;
      lastFlushedClockMinRef.current = syncMinutes;
    }

    if (
      isUploadedAudio &&
      crossfadeSec > 0 &&
      (queue.length > 0 ||
        canRepeatPlaylist ||
        canEndlessMixMusic ||
        Boolean(nextLibrarySibling && onPlayLibraryItem))
    ) {
      startOutgoingAudioFade(Math.min(2.5, crossfadeSec));
    }
    if (queue.length > 0 || canRepeatPlaylist || canEndlessMixMusic) {
      setSyncing(true);
      try {
        await onSyncProgress(item.id, syncMinutes, shouldMarkCompleted && item.kind === 'series', {
          keepPlayerOpen: true,
          completed: shouldMarkCompleted,
          season: item.currentEpisode?.season,
          episode: item.currentEpisode?.episode,
          episodeTitle: item.currentEpisode?.title,
        }).catch(() => null);
      } finally {
        setSyncing(false);
        onPlayNext();
      }
      return;
    }
    if (item.kind === 'series' && nextSeriesEpisode && onPlayDirectEpisode) {
      setSyncing(true);
      try {
        await onSyncProgress(item.id, syncMinutes, shouldMarkCompleted, {
          keepPlayerOpen: true,
          completed: shouldMarkCompleted,
          season: item.currentEpisode?.season,
          episode: item.currentEpisode?.episode,
          episodeTitle: item.currentEpisode?.title,
        }).catch(() => null);
      } finally {
        setSyncing(false);
        onPlayDirectEpisode(item, nextSeriesEpisode);
      }
      return;
    }
    if (nextLibrarySibling && onPlayLibraryItem) {
      setSyncing(true);
      try {
        await onSyncProgress(item.id, syncMinutes, shouldMarkCompleted && item.kind === 'series', {
          keepPlayerOpen: true,
          completed: shouldMarkCompleted,
          season: item.currentEpisode?.season,
          episode: item.currentEpisode?.episode,
          episodeTitle: item.currentEpisode?.title,
        }).catch(() => null);
      } finally {
        setSyncing(false);
        onPlayLibraryItem(nextLibrarySibling);
      }
    }
  };
  handleAdvanceToNextRef.current = handleAdvanceToNext;

  const handleQuickAdd = () => {
    if (!quickAddMedia) return;
    if (quickAddMedia.kind === 'series' && quickAddMedia.episodes?.length) {
      const [sStr, eStr] = quickAddEpisodeKey.split('-');
      const ep =
        quickAddMedia.episodes.find(
          (candidate) =>
            candidate.season === Number(sStr) && candidate.episode === Number(eStr)
        ) ?? quickAddMedia.episodes[0];
      onAddToQueue(quickAddMedia, ep);
    } else {
      onAddToQueue(quickAddMedia);
    }
    setActiveSheet('queue');
  };

  const handleQuickAddNext = () => {
    if (!quickAddMedia || !onPrependPlayNext) return;
    if (quickAddMedia.kind === 'series' && quickAddMedia.episodes?.length) {
      const [sStr, eStr] = quickAddEpisodeKey.split('-');
      const ep =
        quickAddMedia.episodes.find(
          (candidate) =>
            candidate.season === Number(sStr) && candidate.episode === Number(eStr)
        ) ?? quickAddMedia.episodes[0];
      onPrependPlayNext(quickAddMedia, ep);
    } else {
      onPrependPlayNext(quickAddMedia);
    }
    setActiveSheet('queue');
  };

  const isTv = deviceMode === 'tv';
  const isMobile = deviceMode === 'mobile';
  const isTablet = deviceMode === 'tablet';
  const isTouchDevice = isMobile || isTablet;

  const DeviceIcon =
    deviceMode === 'tv'
      ? Tv
      : deviceMode === 'tablet'
        ? Tablet
        : deviceMode === 'mobile'
          ? Smartphone
          : Monitor;

  const handleStageTap = () => {
    if (photoPanDragRef.current?.moved) {
      photoPanDragRef.current = null;
      return;
    }
    if (activeSheet !== 'none') {
      setActiveSheet('none');
      return;
    }
    if (
      !isNativeAndroidShell() &&
      isTouchDevice &&
      !minimized &&
      item.kind !== 'music' &&
      !isBrowserFullscreenActive() &&
      !userExitedBrowserFullscreenRef.current
    ) {
      void requestBrowserImmersiveFullscreen(playerDialogRef.current ?? undefined);
    }
    if (isTouchDevice) {
      if (controlsVisible) {
        if (hideControlsTimerRef.current !== null) {
          window.clearTimeout(hideControlsTimerRef.current);
          hideControlsTimerRef.current = null;
        }
        setControlsVisible(false);
      } else {
        wakeControls();
      }
    } else {
      wakeControls();
    }
  };

  const btnMinTouch = isTv
    ? 'min-h-[52px] min-w-[52px]'
    : isTouchDevice
      ? 'min-h-[44px] min-w-[44px]'
      : 'min-h-[40px] min-w-[40px]';

  const focusRingClass = isTv
    ? 'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400'
    : 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400';

  const totalActiveSec =
    hasRealTimeMedia && realMediaDurationSec > 0 ? realMediaDurationSec : totalSimulatedSec;
  const elapsedActiveSec =
    hasRealTimeMedia && (realMediaDurationSec > 0 || isLocalStoppedForCast)
      ? realMediaSec
      : simulatedSec;
  const castScrubberDurationSec =
    realMediaDurationSec > 0 ? realMediaDurationSec : isLocalStoppedForCast ? totalSimulatedSec : 0;
  const remainingRealSec =
    item.kind === 'image'
      ? null
      : Math.max(0, totalActiveSec - elapsedActiveSec) / Math.max(0.5, smartPlaybackRate);

  const progressPct = Math.min(
    100,
    Math.round((elapsedActiveSec / Math.max(1, totalActiveSec)) * 100)
  );

  // Next Episode Auflösung & konfigurierbarer Intro-Sprung
  const nextSeriesEpisode = useMemo(() => {
    if (item.kind !== 'series' || !item.episodes || item.episodes.length === 0) return null;
    const sorted = [...item.episodes].sort((a, b) => a.season - b.season || a.episode - b.episode);
    const cur = item.currentEpisode;
    if (!cur) return sorted.find((ep) => !ep.watched) ?? sorted[0] ?? null;
    const idx = sorted.findIndex((ep) => ep.season === cur.season && ep.episode === cur.episode);
    if (idx >= 0 && idx + 1 < sorted.length) return sorted[idx + 1];
    return sorted.find((ep) => ep.season > cur.season || (ep.season === cur.season && ep.episode > cur.episode)) ?? null;
  }, [item.kind, item.episodes, item.currentEpisode]);

  const nextLibrarySibling = useMemo(() => {
    if (!libraryItems || libraryItems.length === 0) return null;
    const sameKind = libraryItems.filter((candidate) => candidate.kind === item.kind);
    if (sameKind.length > 1) {
      const curIdx = sameKind.findIndex((candidate) => candidate.id === item.id);
      const nextIdx = curIdx >= 0 ? (curIdx + 1) % sameKind.length : 0;
      const candidate = sameKind[nextIdx];
      if (candidate && candidate.id !== item.id) return candidate;
    }
    const fallbackPool = libraryItems.filter((candidate) => candidate.kind !== 'other');
    if (fallbackPool.length > 1) {
      const curIdx = fallbackPool.findIndex((candidate) => candidate.id === item.id);
      const nextIdx = curIdx >= 0 ? (curIdx + 1) % fallbackPool.length : 0;
      const candidate = fallbackPool[nextIdx];
      if (candidate && candidate.id !== item.id) return candidate;
    }
    return null;
  }, [libraryItems, item.id, item.kind]);

  const endlessMixEnabled = localPreferences.playerEndlessMixEnabled !== false;

  const canAdvanceToNext = Boolean(
    queue.length > 0 ||
      repeatMode === 'all' ||
      (item.kind === 'series' && Boolean(nextSeriesEpisode)) ||
      (item.kind === 'music' && endlessMixEnabled && repeatMode === 'off') ||
      Boolean(nextLibrarySibling && onPlayLibraryItem)
  );
  canAdvanceToNextRef.current = canAdvanceToNext;

  const introWindowStartSec = item.introStartSec ?? 5;
  const introWindowEndSec = item.introEndSec ?? 150;
  const showSkipIntroButton = Boolean(
    localPreferences.playerShowSkipIntro !== false &&
      !minimized &&
      !isInNativePip &&
      !isInWebPip &&
      !skipIntroDismissed &&
      item.kind === 'series' &&
      elapsedActiveSec >= introWindowStartSec &&
      elapsedActiveSec <= introWindowEndSec
  );

  const autoNextWindowSec = Math.max(0, localPreferences.playerAutoNextCountdownSec ?? 10);
  const creditsWindowStartSec =
    item.creditsStartSec && item.creditsStartSec > 30
      ? item.creditsStartSec
      : Math.max(0, totalActiveSec - autoNextWindowSec);
  const nextEpisodeRemainingSec =
    autoNextWindowSec > 0 &&
    !minimized &&
    !isInNativePip &&
    !isInWebPip &&
    !nextEpisodeDismissed &&
    item.kind === 'series' &&
    autoPlayNext &&
    (queue.length > 0 || Boolean(nextSeriesEpisode)) &&
    totalActiveSec >= 30 &&
    elapsedActiveSec >= creditsWindowStartSec &&
    totalActiveSec - elapsedActiveSec <= autoNextWindowSec &&
    totalActiveSec - elapsedActiveSec > 0
      ? Math.max(1, Math.ceil(totalActiveSec - elapsedActiveSec))
      : null;

  liveWindowBoundsRef.current = {
    introEnabled:
      localPreferences.playerShowSkipIntro !== false &&
      item.kind === 'series' &&
      !skipIntroDismissed,
    introStart: introWindowStartSec,
    introEnd: introWindowEndSec,
    creditsEnabled:
      autoNextWindowSec > 0 &&
      item.kind === 'series' &&
      autoPlayNext &&
      !nextEpisodeDismissed &&
      (queue.length > 0 || Boolean(nextSeriesEpisode)) &&
      totalActiveSec >= 30,
    creditsStart: creditsWindowStartSec,
    hasExternalSubs: selectedSub !== 'Aus' && externalSubtitleCues.length > 0,
  };

  const handleSkipIntro = useCallback(() => {
    setSkipIntroDismissed(true);
    const jumpTarget =
      itemRef.current.introEndSec ?? Math.max(elapsedActiveSec + 85, 90);
    handleSeekAbsolute(jumpTarget, true);
    wakeControls();
  }, [elapsedActiveSec, handleSeekAbsolute, wakeControls]);

  const handleTriggerNextEpisodeNow = useCallback(async () => {
    setNextEpisodeDismissed(true);
    const curItem = itemRef.current;
    const curKey = `${curItem.id}::${curItem.nasPath}`;
    const completedMins = resolveCompletedSyncMinutes(curItem);
    if (queue.length > 0) {
      completed95KeyRef.current = curKey;
      lastFlushedClockMinRef.current = completedMins;
      setSyncing(true);
      try {
        await onSyncProgressRef
          .current(curItem.id, completedMins, curItem.kind === 'series', {
            keepPlayerOpen: true,
            completed: true,
            season: curItem.currentEpisode?.season,
            episode: curItem.currentEpisode?.episode,
            episodeTitle: curItem.currentEpisode?.title,
          })
          .catch(() => null);
      } finally {
        setSyncing(false);
        onPlayNext();
      }
    } else if (nextSeriesEpisode && onPlayDirectEpisode) {
      completed95KeyRef.current = curKey;
      lastFlushedClockMinRef.current = completedMins;
      setSyncing(true);
      try {
        await onSyncProgressRef
          .current(curItem.id, completedMins, curItem.kind === 'series', {
            keepPlayerOpen: true,
            completed: true,
            season: curItem.currentEpisode?.season,
            episode: curItem.currentEpisode?.episode,
            episodeTitle: curItem.currentEpisode?.title,
          })
          .catch(() => null);
      } finally {
        setSyncing(false);
        onPlayDirectEpisode(curItem, nextSeriesEpisode);
      }
    } else {
      await handleSaveProgress(completedMins, true);
    }
  }, [
    queue.length,
    nextSeriesEpisode,
    onPlayDirectEpisode,
    onPlayNext,
    handleSaveProgress,
    resolveCompletedSyncMinutes,
  ]);

  const showSkipIntroButtonRef = useRef(showSkipIntroButton);
  showSkipIntroButtonRef.current = showSkipIntroButton;
  const handleSkipIntroRef = useRef(handleSkipIntro);
  handleSkipIntroRef.current = handleSkipIntro;
  isSinglePhotoViewRef.current = isSinglePhotoView;
  photoZoomRef.current = photoZoom;

  // Automatisches Crossfade-Triggering kurz vor Songende
  useEffect(() => {
    if (
      crossfadeSec <= 0 ||
      !isUploadedAudio ||
      !isPlaying ||
      !autoPlayNext ||
      isLocalStoppedForCast ||
      repeatMode === 'one'
    ) {
      return;
    }
    const canAdvanceAudio =
      queue.length > 0 ||
      repeatMode === 'all' ||
      (endlessMixEnabled && repeatMode === 'off');
    if (!canAdvanceAudio || realMediaDurationSec <= crossfadeSec + 3) return;
    const remSec = realMediaDurationSec - realMediaSec;
    if (remSec <= crossfadeSec && remSec > 0.2) {
      const fadeKey = `${playbackInstanceKey}::${item.id}::${item.nasPath}::${activeMediaUrl ?? ''}`;
      if (crossfadeTriggeredForKeyRef.current === fadeKey) return;
      crossfadeTriggeredForKeyRef.current = fadeKey;
      startOutgoingAudioFade(crossfadeSec);
      autoFinishedPathRef.current = item.nasPath;
      void onSyncProgressRef
        .current(item.id, item.totalDurationMinutes, false, {
          keepPlayerOpen: true,
          completed: true,
        })
        .catch(() => null);
      onPlayNext();
    }
  }, [
    autoPlayNext,
    crossfadeSec,
    endlessMixEnabled,
    isUploadedAudio,
    isPlaying,
    isLocalStoppedForCast,
    repeatMode,
    queue.length,
    realMediaDurationSec,
    realMediaSec,
    playbackInstanceKey,
    item.id,
    item.nasPath,
    item.totalDurationMinutes,
    activeMediaUrl,
    startOutgoingAudioFade,
    onPlayNext,
  ]);

  // Synchronisierter Liedtext: aktive Zeile & Auto-Scroll
  const activeLyricsCueIndex = useMemo(() => {
    const cues = lyricsData?.cues;
    if (!cues || cues.length === 0) return -1;
    let activeIdx = -1;
    for (let i = 0; i < cues.length; i += 1) {
      if (cues[i].timeSec <= elapsedActiveSec + 0.35) {
        activeIdx = i;
      } else {
        break;
      }
    }
    return activeIdx;
  }, [lyricsData, elapsedActiveSec]);

  useEffect(() => {
    if (activeSheet !== 'lyrics' || activeLyricsCueIndex < 0 || !lyricsListRef.current) return;
    const activeEl = lyricsListRef.current.querySelector('[data-lyric-active="true"]');
    if (activeEl instanceof HTMLElement) {
      activeEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeSheet, activeLyricsCueIndex]);

  const handleSaveLyricsText = useCallback(
    async (rawText: string, formatHint?: 'lrc' | 'txt') => {
      if (!authToken || isLocalFallbackToken(authToken)) {
        const parsed = parseLrcTextClient(rawText);
        setLyricsData({
          ok: true,
          format: parsed.cues.length > 0 ? 'lrc' : formatHint ?? 'txt',
          source: 'custom',
          rawText,
          cues: parsed.cues,
        });
        setLyricsEditorOpen(false);
        setLyricsNotice('Liedtext lokal für diese Wiedergabe geladen.');
        return;
      }
      setLyricsSaving(true);
      setLyricsNotice(null);
      try {
        const res = await nasFetch(`/api/nas/media/${encodeURIComponent(item.id)}/lyrics`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ rawText }),
        });
        const data = (await res.json()) as MediaLyricsResponse & { error?: string };
        if (!res.ok || !data?.ok) {
          throw new Error(data?.error || 'Liedtext konnte nicht gespeichert werden.');
        }
        setLyricsData(data);
        setLyricsDraftText(data.rawText || rawText);
        setLyricsEditorOpen(false);
        setLyricsNotice('Liedtext gespeichert.');
      } catch (err) {
        setLyricsNotice(
          err instanceof Error ? err.message : 'Liedtext konnte nicht gespeichert werden.'
        );
      } finally {
        setLyricsSaving(false);
      }
    },
    [authToken, item.id]
  );

  const handleLyricsFileUpload = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        const rawText = (await file.text()).slice(0, 120000);
        const isLrc = /\.lrc$/i.test(file.name);
        setLyricsDraftText(rawText);
        await handleSaveLyricsText(rawText, isLrc ? 'lrc' : undefined);
      } catch {
        setLyricsNotice('Datei konnte nicht gelesen werden.');
      }
    },
    [handleSaveLyricsText]
  );

  // Watch Together Aktionen
  const handleCreateWtRoom = useCallback(() => {
    setWtError(null);
    setWtNotice(null);
    const client = ensureWtClient();
    if (!client) return;
    client.createRoom({
      clientId: wtSelfClientIdRef.current,
      mediaId: item.id,
      mediaTitle: item.title,
      episodeSeason: item.currentEpisode?.season,
      episodeNumber: item.currentEpisode?.episode,
      episodeTitle: item.currentEpisode?.title,
      status: isPlaying ? 'playing' : 'paused',
      positionSec: Math.max(0, lastReportedSecRef.current),
      playbackRate: smartPlaybackRate,
      allowGuestControl: wtAllowGuestControl,
    });
  }, [ensureWtClient, item, isPlaying, smartPlaybackRate, wtAllowGuestControl]);

  const handleJoinWtRoom = useCallback(() => {
    setWtError(null);
    setWtNotice(null);
    const cleanCode = wtJoinCodeInput.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleanCode.length < 4) {
      setWtError('Bitte einen gültigen Raum-Code eingeben.');
      return;
    }
    const client = ensureWtClient();
    if (!client) return;
    client.joinRoom(cleanCode, wtSelfClientIdRef.current);
  }, [ensureWtClient, wtJoinCodeInput]);

  const handleLeaveWtRoom = useCallback(() => {
    wtClientRef.current?.leaveRoom();
    wtClientRef.current?.disconnect();
    wtClientRef.current = null;
    setWtRoom(null);
    setWtNotice('Watch-Together-Raum verlassen.');
  }, []);

  // Bild-in-Bild (PiP) Unterstützung & Events
  const nativePipCapable = useMemo(() => isNativePipSupported(), []);
  const webPipCapable =
    typeof document !== 'undefined' &&
    Boolean(document.pictureInPictureEnabled) &&
    !nativePlayerAvailable;
  const canUsePip = isUploadedVideo && (nativePipCapable || webPipCapable);

  useEffect(() => {
    setNativeVideoPipEligible(Boolean(isUploadedVideo && isPlaying && !minimized));
    return () => {
      setNativeVideoPipEligible(false);
    };
  }, [isUploadedVideo, isPlaying, minimized]);

  useEffect(() => {
    const onNativePip = (ev: Event) => {
      const inPip = Boolean((ev as CustomEvent<{ inPip?: boolean }>).detail?.inPip);
      setIsInNativePip(inPip);
    };
    window.addEventListener('entencenter-native-pip-change', onNativePip);
    return () => {
      window.removeEventListener('entencenter-native-pip-change', onNativePip);
    };
  }, []);

  useEffect(() => {
    const vid = videoElRef.current;
    if (!vid) return;
    const onEnter = () => setIsInWebPip(true);
    const onLeave = () => setIsInWebPip(false);
    vid.addEventListener('enterpictureinpicture', onEnter);
    vid.addEventListener('leavepictureinpicture', onLeave);
    return () => {
      vid.removeEventListener('enterpictureinpicture', onEnter);
      vid.removeEventListener('leavepictureinpicture', onLeave);
    };
  }, [activeMediaUrl, isUploadedVideo]);

  const handleEnterPip = useCallback(async () => {
    if (nativePipCapable) {
      enterNativePip();
      return;
    }
    const vid = videoElRef.current;
    if (vid && typeof vid.requestPictureInPicture === 'function') {
      try {
        if (document.pictureInPictureElement) {
          await document.exitPictureInPicture();
        } else {
          await vid.requestPictureInPicture();
        }
      } catch {
        // Browser hat PiP blockiert
      }
    }
  }, [nativePipCapable]);

  // Hintergrund-Audio & MediaSession (Android Sperrbildschirm + Web MediaSession)
  useEffect(() => {
    const bgAudioOn = item.kind === 'music' && isPlaying && !isLocalStoppedForCast;
    setNativeBackgroundAudioActive(bgAudioOn);
    return () => {
      setNativeBackgroundAudioActive(false);
    };
  }, [item.kind, isPlaying, isLocalStoppedForCast]);

  const lastMediaSessionMetaKeyRef = useRef<string>('');
  const mediaSessionStepSec = isTv && !minimized ? 20 : 5;
  const mediaSessionBucket5s = Math.floor(elapsedActiveSec / mediaSessionStepSec);
  useEffect(() => {
    const subtitleLabel = item.currentEpisode
      ? `S${String(item.currentEpisode.season).padStart(2, '0')}E${String(item.currentEpisode.episode).padStart(2, '0')} · ${item.currentEpisode.title}`
      : item.director || item.studio || item.genre || 'EntenCenter NAS';
    updateNativeMediaSession({
      mediaId: item.id,
      title: item.title,
      subtitle: subtitleLabel,
      coverUrl: activeFrameUrl || undefined,
      isPlaying,
      positionSec: elapsedActiveSec,
      durationSec: totalActiveSec,
      kind: item.kind,
    });
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      try {
        const metaKey = `${item.id}::${item.title}::${subtitleLabel}::${item.studio ?? ''}::${activeFrameUrl ?? ''}`;
        if (lastMediaSessionMetaKeyRef.current !== metaKey) {
          lastMediaSessionMetaKeyRef.current = metaKey;
          navigator.mediaSession.metadata = new MediaMetadata({
            title: item.title,
            artist: subtitleLabel,
            album: item.studio || 'EntenCenter NAS',
            artwork: activeFrameUrl ? [{ src: activeFrameUrl, sizes: '512x512', type: 'image/jpeg' }] : [],
          });
        }
        navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
        if (
          typeof navigator.mediaSession.setPositionState === 'function' &&
          totalActiveSec > 0
        ) {
          navigator.mediaSession.setPositionState({
            duration: totalActiveSec,
            playbackRate: smartPlaybackRate,
            position: Math.max(0, Math.min(totalActiveSec, elapsedActiveSec)),
          });
        }
      } catch {
        // ignore
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    item.id,
    item.title,
    item.studio,
    item.director,
    item.genre,
    item.kind,
    item.currentEpisode?.season,
    item.currentEpisode?.episode,
    item.currentEpisode?.title,
    isPlaying,
    activeFrameUrl,
    mediaSessionBucket5s,
    totalActiveSec,
    smartPlaybackRate,
  ]);

  useEffect(() => {
    const handleSessionAction = (ev: Event) => {
      const detail = (ev as CustomEvent<{ action?: string; positionSec?: number }>).detail;
      if (!detail?.action) return;
      if (detail.action === 'toggle') {
        handleTogglePlayPause();
      } else if (detail.action === 'play') {
        if (!isPlayingRef.current) handleTogglePlayPause();
      } else if (detail.action === 'pause') {
        if (isPlayingRef.current) handleTogglePlayPause();
      } else if (detail.action === 'next') {
        void handleAdvanceToNextRef.current();
      } else if (detail.action === 'prev') {
        onPlayPrevious?.();
      } else if (detail.action === 'seek' && typeof detail.positionSec === 'number') {
        handleSeekAbsolute(detail.positionSec, true);
      }
    };
    window.addEventListener('entencenter-media-session-action', handleSessionAction);
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      try {
        navigator.mediaSession.setActionHandler('play', () => {
          if (!isPlayingRef.current) handleTogglePlayPause();
        });
        navigator.mediaSession.setActionHandler('pause', () => {
          if (isPlayingRef.current) handleTogglePlayPause();
        });
        navigator.mediaSession.setActionHandler('nexttrack', () => {
          void handleAdvanceToNextRef.current();
        });
        navigator.mediaSession.setActionHandler('previoustrack', () => {
          onPlayPrevious?.();
        });
        navigator.mediaSession.setActionHandler('seekto', (details) => {
          if (typeof details.seekTime === 'number') {
            handleSeekAbsolute(details.seekTime, true);
          }
        });
      } catch {
        // ignore unsupported handlers
      }
    }
    return () => {
      window.removeEventListener('entencenter-media-session-action', handleSessionAction);
    };
  }, [handleTogglePlayPause, handleSeekAbsolute, onPlayPrevious]);

  // Sleep Timer Auswahl (Dauer, Titelende oder feste Endzeit) inkl. Smart Home Lichter aus
  const selectSleepTimer = useCallback((mode: SleepTimerMode) => {
    setSleepTimerMode(mode);
    if (mode === 'off' || mode === 'end_of_item') {
      setSleepTimerEndMs(null);
      setSleepTargetTimeLabel(null);
    } else if (mode !== 'clock') {
      const mins = Number(mode);
      const endMs = Date.now() + mins * 60_000;
      setSleepTimerEndMs(endMs);
      setSleepTargetTimeLabel(formatClockHHMM(new Date(endMs)));
    }
  }, []);

  const selectSleepTimerClockEnd = useCallback((rawHHMM: string) => {
    const match = /^(\d{1,2}):(\d{2})$/.exec(rawHHMM.trim());
    if (!match) return;
    const hours = Math.min(23, Math.max(0, Number(match[1])));
    const minutes = Math.min(59, Math.max(0, Number(match[2])));
    const formatted = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
    const now = new Date();
    const target = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      hours,
      minutes,
      0,
      0
    );
    if (target.getTime() <= now.getTime()) {
      target.setDate(target.getDate() + 1);
    }
    const endMs = target.getTime();
    setSleepClockInput(formatted);
    setSleepTimerMode('clock');
    setSleepTargetTimeLabel(formatted);
    setSleepTimerEndMs(endMs);
  }, []);

  const cycleSleepTimerQuick = useCallback(() => {
    const order: SleepTimerMode[] = ['off', '15', '30', '45', '60', 'end_of_item'];
    const curIdx = order.indexOf(sleepTimerModeRef.current);
    selectSleepTimer(order[(curIdx + 1) % order.length]);
  }, [selectSleepTimer]);

  const executeSleepTimerExpiry = useCallback(() => {
    setSleepTimerMode('off');
    setSleepTimerEndMs(null);
    setSleepTargetTimeLabel(null);
    pauseAllInternalPlayback();
    if (sleepTurnOffLights) {
      void onTurnOffSmartHomeLights?.();
    }
  }, [pauseAllInternalPlayback, sleepTurnOffLights, onTurnOffSmartHomeLights]);

  useEffect(() => {
    if (!sleepTimerEndMs) return;
    let timeoutId: number | null = null;
    const armOrExpire = () => {
      const remainingMs = sleepTimerEndMs - Date.now();
      if (remainingMs <= 0) {
        executeSleepTimerExpiry();
        return;
      }
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      timeoutId = window.setTimeout(armOrExpire, Math.min(remainingMs, 60_000));
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        armOrExpire();
      }
    };
    armOrExpire();
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [sleepTimerEndMs, executeSleepTimerExpiry]);

  handleNaturalItemEndRef.current = async () => {
    const curItem = itemRef.current;
    const curKey = `${curItem.id}::${curItem.nasPath}`;
    const completedMins = resolveCompletedSyncMinutes(curItem);
    if (sleepTimerModeRef.current === 'end_of_item') {
      setIsPlaying(false);
      completed95KeyRef.current = curKey;
      lastFlushedClockMinRef.current = completedMins;
      await onSyncProgressRef
        .current(curItem.id, completedMins, curItem.kind === 'series', {
          keepPlayerOpen: true,
          completed: true,
          season: curItem.currentEpisode?.season,
          episode: curItem.currentEpisode?.episode,
          episodeTitle: curItem.currentEpisode?.title,
        })
        .catch(() => null);
      executeSleepTimerExpiry();
      return;
    }

    if (repeatModeRef.current === 'one') {
      autoFinishedPathRef.current = null;
      handleSeekAbsolute(0, true);
      setIsPlaying(true);
      const htmlMedia = isUploadedVideo ? videoElRef.current : audioElRef.current;
      if (htmlMedia) {
        htmlMedia.currentTime = 0;
        void htmlMedia.play().catch(() => {});
      }
      if (nativeVideoActiveRef.current) {
        controlNativeInAppVideoPlayback({ action: 'seek', positionSec: 0 });
        controlNativeInAppVideoPlayback({ action: 'play' });
      }
      return;
    }

    setIsPlaying(false);
    completed95KeyRef.current = curKey;
    lastFlushedClockMinRef.current = completedMins;
    if (curItem.kind === 'series') {
      if (autoPlayNext && queue.length > 0) {
        await onSyncProgressRef
          .current(curItem.id, completedMins, true, {
            keepPlayerOpen: true,
            completed: true,
            season: curItem.currentEpisode?.season,
            episode: curItem.currentEpisode?.episode,
            episodeTitle: curItem.currentEpisode?.title,
          })
          .catch(() => null);
        onPlayNext();
      } else if (autoPlayNext && nextSeriesEpisode && onPlayDirectEpisode) {
        await onSyncProgressRef
          .current(curItem.id, completedMins, true, {
            keepPlayerOpen: true,
            completed: true,
            season: curItem.currentEpisode?.season,
            episode: curItem.currentEpisode?.episode,
            episodeTitle: curItem.currentEpisode?.title,
          })
          .catch(() => null);
        onPlayDirectEpisode(curItem, nextSeriesEpisode);
      } else {
        await handleSaveProgress(completedMins, true);
      }
      return;
    }

    await onSyncProgressRef
      .current(curItem.id, completedMins, false, {
        keepPlayerOpen: false,
        completed: true,
      })
      .catch(() => null);
    if (autoPlayNext && queue.length > 0) {
      onPlayNext();
    } else {
      onPlaybackEnded(autoPlayNext);
    }
  };

  // Externe Untertitel: Suche, Laden und Parsing mit Offset
  const handleSearchOnlineSubtitles = useCallback(async () => {
    const q = subtitleSearchQuery.trim() || item.title.trim();
    if (!q) return;
    if (!authToken || authToken.startsWith('local-fallback-')) {
      setSubtitleSearchNotice(
        'Für Online-Untertitel wird ein aktives NAS-Server-Backend benötigt — oder lade einfach eine .srt/.vtt Datei vom Gerät.'
      );
      return;
    }
    setSubtitleSearchLoading(true);
    setSubtitleSearchNotice(null);
    try {
      const params = new URLSearchParams({ query: q, lang: 'de,en' });
      if (item.tmdbId) params.set('tmdbId', String(item.tmdbId));
      const res = await nasFetch(`/api/subtitles/search?${params.toString()}`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = (await res.json().catch(() => ({}))) as {
        results?: ExternalSubtitleSearchResult[];
        note?: string;
        error?: string;
      };
      if (!res.ok) {
        setSubtitleSearchNotice(data.error || 'Untertitelsuche fehlgeschlagen.');
        setSubtitleSearchResults([]);
      } else {
        const list = Array.isArray(data.results) ? data.results : [];
        setSubtitleSearchResults(list);
        if (list.length === 0) {
          setSubtitleSearchNotice(data.note || 'Keine passenden Untertitel gefunden. Tipp: lokale .srt/.vtt Datei laden.');
        }
      }
    } catch {
      setSubtitleSearchNotice('Untertitelsuche aktuell nicht erreichbar.');
    } finally {
      setSubtitleSearchLoading(false);
    }
  }, [authToken, item.tmdbId, item.title, subtitleSearchQuery]);

  const handleLoadOnlineSubtitle = useCallback(
    async (entry: ExternalSubtitleSearchResult) => {
      if (!authToken) return;
      setSubtitleSearchLoading(true);
      setSubtitleSearchNotice(null);
      try {
        const res = await nasFetch(
          `/api/subtitles/fetch?url=${encodeURIComponent(entry.downloadUrl)}`,
          {
            headers: { Authorization: `Bearer ${authToken}` },
          }
        );
        const data = (await res.json().catch(() => ({}))) as {
          cues?: ExternalSubtitleCue[];
          error?: string;
        };
        if (!res.ok || !Array.isArray(data.cues) || data.cues.length === 0) {
          setSubtitleSearchNotice(data.error || 'Untertiteldatei konnte nicht geladen werden.');
          return;
        }
        setExternalSubtitleCues(data.cues);
        const label = `${entry.language.toUpperCase()} · ${entry.label}`;
        setExternalSubtitleLabel(label);
        setSelectedSub(label);
        setSubtitleOffsetSec(0);
        setSubtitleSearchNotice(`${data.cues.length} Untertitel-Einträge geladen.`);
      } catch {
        setSubtitleSearchNotice('Fehler beim Abrufen des Untertitels.');
      } finally {
        setSubtitleSearchLoading(false);
      }
    },
    [authToken]
  );

  const handleLocalSubtitleUpload = useCallback(async (file: File) => {
    try {
      const text = await file.text();
      const cues = parseSubtitleTextToCues(text);
      if (cues.length === 0) {
        setSubtitleSearchNotice('Keine gültigen SRT/VTT-Zeitmarken in der Datei gefunden.');
        return;
      }
      setExternalSubtitleCues(cues);
      setExternalSubtitleLabel(file.name);
      setSelectedSub(file.name);
      setSubtitleOffsetSec(0);
      setSubtitleSearchNotice(`${cues.length} Zeilen aus „${file.name}“ geladen.`);
    } catch {
      setSubtitleSearchNotice('Untertiteldatei konnte nicht gelesen werden.');
    }
  }, []);

  const activeExternalCueText = useMemo(() => {
    if (selectedSub === 'Aus' || externalSubtitleCues.length === 0) return null;
    const adjustedSec = elapsedActiveSec - subtitleOffsetSec;
    const match = externalSubtitleCues.find(
      (c) => adjustedSec >= c.startSec && adjustedSec <= c.endSec
    );
    return match ? match.text : null;
  }, [selectedSub, externalSubtitleCues, elapsedActiveSec, subtitleOffsetSec]);

  // Mini-Player Live-Steuerung und Zustand an App.tsx exportieren
  useEffect(() => {
    if (miniPlayerControlRef) {
      miniPlayerControlRef.current = {
        togglePlayPause: handleTogglePlayPause,
        next: () => {
          void handleAdvanceToNextRef.current();
        },
        prev: () => {
          onPlayPrevious?.();
        },
        seekToSec: (sec: number) => {
          handleSeekAbsolute(sec, true);
        },
        close: () => {
          handleClosePlayerRef.current();
        },
        cycleSleepTimer: cycleSleepTimerQuick,
      };
    }
  }, [miniPlayerControlRef, handleTogglePlayPause, onPlayPrevious, handleSeekAbsolute, cycleSleepTimerQuick]);

  const lastMiniExportSecRef = useRef<number>(-1);
  // Im Vollbild KEINE 5-Sekunden-Positionsexporte an App.tsx senden (verhindert unnötige Root-Re-Renders hinter dem Player)
  const miniExportSecBucket = minimized ? Math.floor(elapsedActiveSec) : -1;
  useEffect(() => {
    if (!onMiniPlayerStateChange) return;
    lastMiniExportSecRef.current = elapsedActiveSec;
    const computedSleepRemainingSec = sleepTimerEndMs
      ? Math.max(0, Math.ceil((sleepTimerEndMs - Date.now()) / 1000))
      : sleepTimerMode !== 'off' && sleepTimerMode !== 'end_of_item' && sleepTimerMode !== 'clock'
        ? Number(sleepTimerMode) * 60
        : null;
    onMiniPlayerStateChange({
      isPlaying,
      currentSec: elapsedActiveSec,
      durationSec: totalActiveSec,
      sleepRemainingSec: computedSleepRemainingSec,
      sleepMode: sleepTimerMode,
      sleepTargetTimeLabel,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    onMiniPlayerStateChange,
    minimized,
    isPlaying,
    miniExportSecBucket,
    totalActiveSec,
    sleepTimerEndMs,
    sleepTimerMode,
    sleepTargetTimeLabel,
  ]);

  const scheduleWebVideoHealthCheck = useCallback(
    (videoEl: HTMLVideoElement) => {
      if (videoHealthTimerRef.current !== null) {
        window.clearTimeout(videoHealthTimerRef.current);
      }
      videoHealthTimerRef.current = window.setTimeout(() => {
        if (
          !nativeVideoActiveRef.current &&
          !videoEl.paused &&
          videoEl.readyState >= 1 &&
          (videoEl.videoWidth === 0 || videoEl.videoHeight === 0)
        ) {
          handleMediaPlaybackError('Videospur wird vom Web-Decoder nicht dargestellt');
        }
      }, 2400);
    },
    [handleMediaPlaybackError]
  );

  const syncHtmlAudioTracksFromVideo = useCallback((videoEl: HTMLVideoElement | null) => {
    if (!videoEl) return;
    const rawList = (
      videoEl as HTMLVideoElement & {
        audioTracks?: {
          length: number;
          [idx: number]: {
            label?: string;
            language?: string;
            kind?: string;
            enabled: boolean;
          };
        };
      }
    ).audioTracks;
    if (!rawList || rawList.length === 0) return;

    const extracted: HtmlAudioTrackOption[] = [];
    let enabledIdx = 0;
    for (let i = 0; i < rawList.length; i += 1) {
      const tr = rawList[i];
      if (!tr) continue;
      const langLabel = formatAudioTrackLanguage(tr.language);
      const rawLabel = (tr.label || '').trim();
      const label =
        rawLabel ||
        (langLabel ? `${langLabel} (Spur ${i + 1})` : `Tonspur ${i + 1}`);
      if (tr.enabled) enabledIdx = extracted.length;
      extracted.push({
        index: i,
        label,
        language: tr.language || '',
        enabled: Boolean(tr.enabled),
      });
    }
    if (extracted.length > 0) {
      setHtmlAudioTracks(extracted);
      setSelectedAudio(extracted[enabledIdx]?.label ?? extracted[0].label);
      setSelectedAudioTrackIndex(enabledIdx);
    }
  }, []);

  const unifiedAudioTracks = useMemo(() => {
    if (nativeVideoActive && nativeVideoTracks.audio.length > 0) {
      return {
        source: 'native' as const,
        options: nativeVideoTracks.audio.map((track, idx) => ({
          value: `${track.groupIndex}:${track.trackIndex}`,
          label: track.label,
          selected: Boolean(track.selected) || idx === 0,
          index: idx,
        })),
      };
    }
    if (htmlAudioTracks.length > 0) {
      return {
        source: 'html' as const,
        options: htmlAudioTracks.map((track) => ({
          value: String(track.index),
          label: track.label,
          selected: track.enabled,
          index: track.index,
        })),
      };
    }
    const cleanMetaTracks = Array.from(
      new Set(
        (item.audioTracks || [])
          .map((t) => (t || '').trim())
          .filter(Boolean)
      )
    );
    const metaList =
      cleanMetaTracks.length > 0
        ? cleanMetaTracks
        : item.kind === 'image' || item.kind === 'other'
          ? []
          : ['Standard'];
    return {
      source: 'metadata' as const,
      options: metaList.map((label, idx) => ({
        value: `${idx}::${label}`,
        label,
        selected: idx === selectedAudioTrackIndex,
        index: idx,
      })),
    };
  }, [
    htmlAudioTracks,
    item.audioTracks,
    item.kind,
    nativeVideoActive,
    nativeVideoTracks.audio,
    selectedAudioTrackIndex,
  ]);

  const activeAudioDisplayLabel = useMemo(() => {
    if (unifiedAudioTracks.source === 'native') {
      return (
        unifiedAudioTracks.options.find((o) => o.selected)?.label ||
        unifiedAudioTracks.options[0]?.label ||
        selectedAudio
      );
    }
    if (unifiedAudioTracks.source === 'html') {
      return (
        unifiedAudioTracks.options.find((o) => o.selected)?.label ||
        unifiedAudioTracks.options[0]?.label ||
        selectedAudio
      );
    }
    return (
      unifiedAudioTracks.options[selectedAudioTrackIndex]?.label ||
      unifiedAudioTracks.options[0]?.label ||
      selectedAudio
    );
  }, [selectedAudio, selectedAudioTrackIndex, unifiedAudioTracks]);

  const totalAudioTrackCount = unifiedAudioTracks.options.length;
  const activeAudioTrackOrdinal =
    totalAudioTrackCount > 0
      ? Math.max(0, unifiedAudioTracks.options.findIndex((o) => o.selected)) + 1
      : 0;

  const handleSelectUnifiedAudioTrack = useCallback(
    (value: string) => {
      if (unifiedAudioTracks.source === 'native') {
        const [g, t] = value.split(':').map(Number);
        const idx = nativeVideoTracks.audio.findIndex(
          (tr) => tr.groupIndex === g && tr.trackIndex === t
        );
        const matched = idx >= 0 ? nativeVideoTracks.audio[idx] : undefined;
        if (matched) {
          setSelectedAudio(matched.label);
          setSelectedAudioTrackIndex(idx);
        }
        controlNativeInAppVideoPlayback({
          action: 'selectaudiotrack',
          groupIndex: g,
          trackIndex: t,
        });
        return;
      }

      if (unifiedAudioTracks.source === 'html') {
        const targetIdx = Number(value);
        const videoEl = videoElRef.current as
          | (HTMLVideoElement & {
              audioTracks?: {
                length: number;
                [idx: number]: { enabled: boolean };
              };
            })
          | null;
        if (videoEl?.audioTracks) {
          for (let i = 0; i < videoEl.audioTracks.length; i += 1) {
            if (videoEl.audioTracks[i]) {
              videoEl.audioTracks[i].enabled = i === targetIdx;
            }
          }
        }
        setHtmlAudioTracks((prev) =>
          prev.map((tr) => ({ ...tr, enabled: tr.index === targetIdx }))
        );
        const chosen = htmlAudioTracks.find((tr) => tr.index === targetIdx);
        if (chosen) {
          setSelectedAudio(chosen.label);
          setSelectedAudioTrackIndex(targetIdx);
        }
        return;
      }

      const sepIdx = value.indexOf('::');
      const nextIdx = sepIdx >= 0 ? Number(value.slice(0, sepIdx)) : 0;
      const nextLabel = sepIdx >= 0 ? value.slice(sepIdx + 2) : value;
      setSelectedAudio(nextLabel);
      setSelectedAudioTrackIndex(Number.isFinite(nextIdx) && nextIdx >= 0 ? nextIdx : 0);

      if (
        canBackendTranscodeRef.current &&
        unifiedAudioTracks.options.length > 1 &&
        isUploadedVideo
      ) {
        const resumeAt = Math.max(0, Math.floor(realMediaSecRef.current));
        if (resumeAt > 0) {
          setTranscodeStartSec(resumeAt);
        }
        setTranscodeMode('transcode');
        setMediaBuffering(true);
        setRetryNonce((prev) => prev + 1);
      }
    },
    [
      htmlAudioTracks,
      isUploadedVideo,
      nativeVideoTracks.audio,
      unifiedAudioTracks.options.length,
      unifiedAudioTracks.source,
    ]
  );

  const svgFilterSupported = useMemo(() => {
    if (typeof window === 'undefined') return false;
    try {
      return (
        typeof SVGFEConvolveMatrixElement !== 'undefined' &&
        (typeof CSS === 'undefined' ||
          typeof CSS.supports !== 'function' ||
          CSS.supports('filter', 'url(#enten-player-tv-sharpen)'))
      );
    } catch {
      return false;
    }
  }, []);

  const tvUpscalingActive =
    deviceMode === 'tv' && localPreferences.playerTvUpscalingEnabled === true;
  const mobileEnhanceActive =
    deviceMode !== 'tv' && localPreferences.playerMobileEnhanceEnabled === true;

  const pictureProcessingState = useMemo(() => {
    if (tvUpscalingActive) {
      const chosenFilter = localPreferences.playerTvUpscalingFilter ?? 'sharpen';
      const useHardwareSafeFilter =
        chosenFilter === 'fallback' ||
        !svgFilterSupported ||
        nativeVideoActive ||
        deviceMode === 'tv' ||
        playerDeviceState.isAndroidTv ||
        playerDeviceState.isGoogleTv;
      if (useHardwareSafeFilter) {
        return {
          active: true,
          filterCss:
            chosenFilter === 'smooth'
              ? 'contrast(1.04) saturate(1.03)'
              : 'contrast(1.07) saturate(1.04)',
          shortBadge:
            chosenFilter === 'smooth'
              ? 'Upscaling · Glättung (TV-Opt.)'
              : 'Upscaling (TV-Basis)',
          fallbackNotice:
            chosenFilter === 'fallback'
              ? 'Rückfalloption aktiv: Sicherer Basis-Kontrastfilter wird verwendet.'
              : nativeVideoActive
                ? 'Nativer Android-TV-Player nutzt Hardware-Skalierung + Rückfalloption.'
                : 'TV-Performance-Modus aktiv: Hardware-Kontrastfilter vermeidet Ruckler durch SVG-Shader.',
        };
      }
      if (chosenFilter === 'smooth') {
        return {
          active: true,
          filterCss: 'url(#enten-player-tv-smooth) contrast(1.02)',
          shortBadge: 'Upscaling · Glättung',
          fallbackNotice: null,
        };
      }
      return {
        active: true,
        filterCss: 'url(#enten-player-tv-sharpen) contrast(1.03)',
        shortBadge: 'Upscaling · Schärfe',
        fallbackNotice: null,
      };
    }

    if (mobileEnhanceActive) {
      const mobileFilter = localPreferences.playerMobileEnhanceFilter ?? 'sharpen';
      if (mobileFilter === 'contrast') {
        return {
          active: true,
          filterCss: 'contrast(1.07) brightness(1.01) saturate(1.03)',
          shortBadge: 'Bild + Kontrast',
          fallbackNotice: null,
        };
      }
      if (!batterySaverReducePolling && svgFilterSupported && !nativeVideoActive) {
        return {
          active: true,
          filterCss: 'url(#enten-player-mobile-sharpen) contrast(1.02)',
          shortBadge: 'Bild + Schärfe',
          fallbackNotice: null,
        };
      }
      return {
        active: true,
        filterCss: 'contrast(1.06) saturate(1.03)',
        shortBadge: 'Bild + Schärfe (Spar-Fallback)',
        fallbackNotice: batterySaverReducePolling
          ? 'Akkuspar-Modus aktiv: ultraleichter CSS-Kontrastfilter statt Faltungsfilter.'
          : null,
      };
    }

    return {
      active: false,
      filterCss: undefined as string | undefined,
      shortBadge: null as string | null,
      fallbackNotice: null as string | null,
    };
  }, [
    batterySaverReducePolling,
    localPreferences.playerMobileEnhanceFilter,
    localPreferences.playerTvUpscalingFilter,
    mobileEnhanceActive,
    nativeVideoActive,
    svgFilterSupported,
    tvUpscalingActive,
  ]);

  const videoQualitySummary = useMemo(
    () =>
      resolveVideoQualitySummary(
        videoDimensions,
        item,
        tvUpscalingActive,
        isVideoHeaderContext
      ),
    [isVideoHeaderContext, item, tvUpscalingActive, videoDimensions]
  );

  const handleUpdatePlayerSettingsInModal = useCallback(
    (patch: Partial<UserPreferences>, message: string) => {
      setLocalPreferences((prev) => ({ ...prev, ...patch }));
      setSettingsNotice(message);
      if (onUpdatePreferences) {
        setSettingsSaving(true);
        Promise.resolve(onUpdatePreferences(patch)).finally(() => {
          setSettingsSaving(false);
        });
      }
    },
    [onUpdatePreferences]
  );

  const equalizerPreset = normalizeEqualizerPresetId(localPreferences.playerEqualizerPreset);
  const equalizerCustomBands = useMemo(
    () => normalizeEqualizerBands(localPreferences.playerEqualizerCustomBands),
    [localPreferences.playerEqualizerCustomBands]
  );
  const effectiveEqualizerGains = useMemo(
    () => resolveEqualizerGains(equalizerPreset, equalizerCustomBands),
    [equalizerCustomBands, equalizerPreset]
  );
  const activeEqualizerMeta = useMemo(
    () => getEqualizerPresetMeta(equalizerPreset),
    [equalizerPreset]
  );
  const nightMode: PlayerNightMode = normalizePlayerNightMode(localPreferences.playerNightMode);
  const replayGainEnabled = localPreferences.playerReplayGainEnabled !== false;
  const activeTrackReplayGainDb =
    typeof lyricsData?.replayGainDb === 'number' && Number.isFinite(lyricsData.replayGainDb)
      ? lyricsData.replayGainDb
      : typeof item.replayGainDb === 'number' && Number.isFinite(item.replayGainDb)
        ? item.replayGainDb
        : null;
  const [replayGainStatus, setReplayGainStatus] = useState<ReplayGainStatusSnapshot>(() => ({
    enabled: replayGainEnabled,
    active: false,
    appliedDb: 0,
    source: replayGainEnabled ? 'analyzing' : 'off',
    measuredRmsDbfs: null,
  }));
  const isEqualizerActive =
    (equalizerPreset !== 'off' &&
      effectiveEqualizerGains.some((gain) => Math.abs(gain) > 0.01)) ||
    nightMode !== 'off' ||
    (replayGainEnabled && (item.kind === 'music' || isAudioByExtOrMime || isUploadedVideo));

  const subtitleSize: PlayerSubtitleSize =
    localPreferences.playerSubtitleSize === 'small' ||
    localPreferences.playerSubtitleSize === 'large' ||
    localPreferences.playerSubtitleSize === 'xlarge'
      ? localPreferences.playerSubtitleSize
      : 'medium';
  const subtitleBg: PlayerSubtitleBg =
    localPreferences.playerSubtitleBg === 'none' ||
    localPreferences.playerSubtitleBg === 'soft' ||
    localPreferences.playerSubtitleBg === 'box'
      ? localPreferences.playerSubtitleBg
      : 'dark';
  const subtitleColor: PlayerSubtitleColor =
    localPreferences.playerSubtitleColor === 'amber' ||
    localPreferences.playerSubtitleColor === 'cyan'
      ? localPreferences.playerSubtitleColor
      : 'white';

  const activeNasBaseUrl = getNasBaseUrl();
  const [corsBypassUrls, setCorsBypassUrls] = useState<string[]>([]);
  const [externalCorsAllowedUrls, setExternalCorsAllowedUrls] = useState<string[]>([]);
  const corsBypassUrlsRef = useRef<string[]>([]);
  corsBypassUrlsRef.current = corsBypassUrls;

  const rawAudioFilterSupport = useMemo(
    () => classifyMediaAudioFilterSupport(activeMediaUrl, activeNasBaseUrl),
    [activeMediaUrl, activeNasBaseUrl]
  );

  useEffect(() => {
    if (!activeMediaUrl || rawAudioFilterSupport !== 'external_blocked') return;
    if (
      corsBypassUrls.includes(activeMediaUrl) ||
      externalCorsAllowedUrls.includes(activeMediaUrl)
    ) {
      return;
    }
    let cancelled = false;
    void probeExternalStreamCorsSupport(activeMediaUrl).then((allowed) => {
      if (!cancelled && allowed) {
        setExternalCorsAllowedUrls((prev) =>
          prev.includes(activeMediaUrl) ? prev : [...prev, activeMediaUrl]
        );
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeMediaUrl, corsBypassUrls, externalCorsAllowedUrls, rawAudioFilterSupport]);

  const effectiveAudioFilterSupport = useMemo(() => {
    if (!activeMediaUrl || !hasRealTimeMedia) return 'no_stream' as const;
    if (corsBypassUrls.includes(activeMediaUrl)) return 'external_blocked' as const;
    if (
      rawAudioFilterSupport === 'external_blocked' &&
      externalCorsAllowedUrls.includes(activeMediaUrl)
    ) {
      return 'external_cors' as const;
    }
    return rawAudioFilterSupport;
  }, [
    activeMediaUrl,
    corsBypassUrls,
    externalCorsAllowedUrls,
    hasRealTimeMedia,
    rawAudioFilterSupport,
  ]);

  const shouldUseAnonymousCors = Boolean(
    activeMediaUrl &&
      hasRealTimeMedia &&
      !corsBypassUrls.includes(activeMediaUrl) &&
      (effectiveAudioFilterSupport === 'cors_anonymous' ||
        effectiveAudioFilterSupport === 'external_cors')
  );
  const shouldUseAnonymousCorsRef = useRef<boolean>(false);
  shouldUseAnonymousCorsRef.current = shouldUseAnonymousCors;

  const flushPendingEqPersist = useCallback(() => {
    if (eqPersistTimerRef.current !== null) {
      window.clearTimeout(eqPersistTimerRef.current);
      eqPersistTimerRef.current = null;
    }
    const pending = pendingEqPatchRef.current;
    if (pending && onUpdatePreferencesRef.current) {
      pendingEqPatchRef.current = null;
      void onUpdatePreferencesRef.current(pending);
    }
  }, []);

  useEffect(() => {
    return () => {
      flushPendingEqPersist();
    };
  }, [flushPendingEqPersist]);

  const scheduleEqPersist = useCallback(
    (patch: Partial<UserPreferences>, immediate = false) => {
      pendingEqPatchRef.current = {
        ...(pendingEqPatchRef.current ?? {}),
        ...patch,
      };
      if (immediate) {
        flushPendingEqPersist();
        return;
      }
      if (eqPersistTimerRef.current !== null) {
        window.clearTimeout(eqPersistTimerRef.current);
      }
      eqPersistTimerRef.current = window.setTimeout(() => {
        flushPendingEqPersist();
      }, 260);
    },
    [flushPendingEqPersist]
  );

  const syncEqualizerToActiveElement = useCallback(
    (
      allowResume = false,
      overrideGains?: number[],
      overrideNightMode?: PlayerNightMode,
      overrideReplayGainEnabled?: boolean
    ) => {
      if (item.kind === 'image' || item.kind === 'other' || nativeVideoActive) return;
      const targetEl = isUploadedVideo
        ? videoElRef.current
        : isUploadedAudio
          ? audioElRef.current
          : null;
      const gainsToApply = overrideGains ?? effectiveEqualizerGains;
      const nightToApply = overrideNightMode ?? nightMode;
      const rgEnabledToApply = overrideReplayGainEnabled ?? replayGainEnabled;
      const rgConfig = {
        enabled: rgEnabledToApply,
        mediaKey: item.id || item.nasPath || activeMediaUrl,
        tagGainDb: activeTrackReplayGainDb,
      };
      setDesiredEqualizerGainsForElement(targetEl, gainsToApply);
      setDesiredNightModeForElement(targetEl, nightToApply);
      setDesiredReplayGainForElement(targetEl, rgConfig);
      if (targetEl) {
        void (async () => {
          await applyMediaEqualizer(targetEl, activeMediaUrl, gainsToApply, {
            allowResume,
            nasBaseUrl: activeNasBaseUrl,
          });
          await applyMediaNightMode(targetEl, activeMediaUrl, nightToApply, {
            allowResume,
            nasBaseUrl: activeNasBaseUrl,
          });
          await applyMediaReplayGain(targetEl, activeMediaUrl, rgConfig, {
            allowResume,
            nasBaseUrl: activeNasBaseUrl,
          });
          const nextSnap = getReplayGainStatusForElement(targetEl, rgEnabledToApply);
          setReplayGainStatus((prev) =>
            prev.enabled === nextSnap.enabled &&
            prev.active === nextSnap.active &&
            prev.appliedDb === nextSnap.appliedDb &&
            prev.source === nextSnap.source &&
            prev.measuredRmsDbfs === nextSnap.measuredRmsDbfs
              ? prev
              : nextSnap
          );
        })();
      } else {
        const nextSnap = getReplayGainStatusForElement(null, rgEnabledToApply);
        setReplayGainStatus((prev) =>
          prev.enabled === nextSnap.enabled &&
          prev.active === nextSnap.active &&
          prev.appliedDb === nextSnap.appliedDb &&
          prev.source === nextSnap.source &&
          prev.measuredRmsDbfs === nextSnap.measuredRmsDbfs
            ? prev
            : nextSnap
        );
      }
    },
    [
      activeMediaUrl,
      activeNasBaseUrl,
      activeTrackReplayGainDb,
      effectiveEqualizerGains,
      isUploadedAudio,
      isUploadedVideo,
      item.id,
      item.kind,
      item.nasPath,
      nativeVideoActive,
      nightMode,
      replayGainEnabled,
    ]
  );

  useEffect(() => {
    syncEqualizerToActiveElement(false);
    if (!isEqualizerActive) return;
    const handleGestureUnlock = () => {
      syncEqualizerToActiveElement(true);
    };
    window.addEventListener('pointerdown', handleGestureUnlock, { passive: true });
    window.addEventListener('keydown', handleGestureUnlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleGestureUnlock);
      window.removeEventListener('keydown', handleGestureUnlock);
    };
  }, [isEqualizerActive, syncEqualizerToActiveElement]);

  useEffect(() => {
    const targetEl = isUploadedVideo
      ? videoElRef.current
      : isUploadedAudio
        ? audioElRef.current
        : null;
    const syncSnapshot = () => {
      const nextSnap = getReplayGainStatusForElement(targetEl, replayGainEnabled);
      setReplayGainStatus((prev) =>
        prev.enabled === nextSnap.enabled &&
        prev.active === nextSnap.active &&
        prev.appliedDb === nextSnap.appliedDb &&
        prev.source === nextSnap.source &&
        prev.measuredRmsDbfs === nextSnap.measuredRmsDbfs
          ? prev
          : nextSnap
      );
    };
    syncSnapshot();
    if (!replayGainEnabled || !targetEl || !isPlaying || isLocalStoppedForCast || nativeVideoActive) {
      return;
    }
    const intervalMs =
      activeSheet === 'equalizer'
        ? 1200
        : deviceMode === 'tv'
          ? 5000
          : 3500;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      syncSnapshot();
    }, intervalMs);
    return () => {
      window.clearInterval(timer);
    };
  }, [
    activeSheet,
    deviceMode,
    isUploadedAudio,
    isUploadedVideo,
    isPlaying,
    isLocalStoppedForCast,
    nativeVideoActive,
    item.id,
    replayGainEnabled,
    activeTrackReplayGainDb,
  ]);

  const handleToggleReplayGain = useCallback(() => {
    wakeControls();
    const nextEnabled = !replayGainEnabled;
    const patch: Partial<UserPreferences> = { playerReplayGainEnabled: nextEnabled };
    setLocalPreferences((prev) => ({ ...prev, ...patch }));
    syncEqualizerToActiveElement(true, undefined, undefined, nextEnabled);
    scheduleEqPersist(patch, true);
  }, [replayGainEnabled, scheduleEqPersist, syncEqualizerToActiveElement, wakeControls]);

  const handleToggleEndlessMix = useCallback(() => {
    wakeControls();
    const nextEnabled = !endlessMixEnabled;
    const patch: Partial<UserPreferences> = { playerEndlessMixEnabled: nextEnabled };
    setLocalPreferences((prev) => ({ ...prev, ...patch }));
    scheduleEqPersist(patch, true);
  }, [endlessMixEnabled, scheduleEqPersist, wakeControls]);

  const handleSelectEqualizerPreset = useCallback(
    (presetId: PlayerEqualizerPresetId) => {
      wakeControls();
      const nextGains = resolveEqualizerGains(presetId, equalizerCustomBands);
      const patch: Partial<UserPreferences> = {
        playerEqualizerPreset: presetId,
        playerEqualizerCustomBands: equalizerCustomBands,
      };
      setLocalPreferences((prev) => ({ ...prev, ...patch }));
      syncEqualizerToActiveElement(true, nextGains);
      scheduleEqPersist(patch, true);
    },
    [equalizerCustomBands, scheduleEqPersist, syncEqualizerToActiveElement, wakeControls]
  );

  const handleChangeEqualizerBand = useCallback(
    (bandIndex: number, rawGainDb: number) => {
      wakeControls();
      const baseBands =
        equalizerPreset === 'custom'
          ? [...equalizerCustomBands]
          : [...effectiveEqualizerGains];
      const clamped = Math.max(
        EQUALIZER_MIN_GAIN_DB,
        Math.min(EQUALIZER_MAX_GAIN_DB, Math.round(rawGainDb * 2) / 2)
      );
      baseBands[bandIndex] = clamped;
      const normalized = normalizeEqualizerBands(baseBands);
      const patch: Partial<UserPreferences> = {
        playerEqualizerPreset: 'custom',
        playerEqualizerCustomBands: normalized,
      };
      setLocalPreferences((prev) => ({ ...prev, ...patch }));
      syncEqualizerToActiveElement(true, normalized);
      scheduleEqPersist(patch, false);
    },
    [
      effectiveEqualizerGains,
      equalizerCustomBands,
      equalizerPreset,
      scheduleEqPersist,
      syncEqualizerToActiveElement,
      wakeControls,
    ]
  );

  const handleResetEqualizerToFlat = useCallback(() => {
    wakeControls();
    const flat = [...EQUALIZER_FLAT_BANDS];
    const patch: Partial<UserPreferences> = {
      playerEqualizerPreset: 'off',
      playerEqualizerCustomBands: flat,
    };
    setLocalPreferences((prev) => ({ ...prev, ...patch }));
    syncEqualizerToActiveElement(true, flat);
    scheduleEqPersist(patch, true);
  }, [scheduleEqPersist, syncEqualizerToActiveElement, wakeControls]);

  const handleSelectNightMode = useCallback(
    (mode: PlayerNightMode) => {
      wakeControls();
      const patch: Partial<UserPreferences> = { playerNightMode: mode };
      setLocalPreferences((prev) => ({ ...prev, ...patch }));
      syncEqualizerToActiveElement(true, undefined, mode);
      scheduleEqPersist(patch, true);
    },
    [scheduleEqPersist, syncEqualizerToActiveElement, wakeControls]
  );

  const handleUpdateSubtitleStyle = useCallback(
    (patch: Partial<UserPreferences>) => {
      wakeControls();
      setLocalPreferences((prev) => ({ ...prev, ...patch }));
      scheduleEqPersist(patch, true);
    },
    [scheduleEqPersist, wakeControls]
  );

  // Kapitel & Szenen-Lesezeichen laden
  const episodeBookmarkKey = useMemo(
    () =>
      item.currentEpisode
        ? `${item.id}::S${item.currentEpisode.season}E${item.currentEpisode.episode}`
        : item.id,
    [item.currentEpisode, item.id]
  );

  useEffect(() => {
    setFileChapters([]);
    setSceneBookmarks([]);
    setChaptersSource('none');
    setBookmarkNotice(null);
    setBookmarkInputLabel('');
    previewThumbCacheRef.current.clear();
    setSeekPreview(null);
    if (item.kind === 'image' || item.kind === 'other' || item.kind === 'music') {
      return;
    }
    if (!authToken || isLocalFallbackToken(authToken)) {
      try {
        const raw = window.localStorage.getItem(`entencenter_bookmarks_${episodeBookmarkKey}`);
        if (raw) {
          const parsed = JSON.parse(raw) as SceneBookmarkItem[];
          if (Array.isArray(parsed)) setSceneBookmarks(parsed);
        }
      } catch {
        // ignore
      }
      return;
    }

    let cancelled = false;
    setChaptersLoading(true);
    const params = new URLSearchParams();
    if (item.currentEpisode) {
      params.set('season', String(item.currentEpisode.season));
      params.set('episode', String(item.currentEpisode.episode));
    }
    const qs = params.toString();
    void nasFetch(
      `/api/nas/media/${encodeURIComponent(item.id)}/chapters${qs ? `?${qs}` : ''}`,
      { headers: { Authorization: `Bearer ${authToken}` } }
    )
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json().catch(() => null)) as MediaChaptersResponse | null;
      })
      .then((data) => {
        if (cancelled || !data) return;
        setFileChapters(Array.isArray(data.chapters) ? data.chapters : []);
        setSceneBookmarks(Array.isArray(data.bookmarks) ? data.bookmarks : []);
        setChaptersSource(data.source || 'none');
        if (
          typeof data.videoWidth === 'number' &&
          data.videoWidth > 0 &&
          typeof data.videoHeight === 'number' &&
          data.videoHeight > 0
        ) {
          const probedWidth = data.videoWidth;
          const probedHeight = data.videoHeight;
          setVideoDimensions((prev) =>
            prev && prev.width > 0 && prev.height > 0
              ? prev
              : { width: probedWidth, height: probedHeight }
          );
        }
      })
      .catch(() => {
        // ignore
      })
      .finally(() => {
        if (!cancelled) setChaptersLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    authToken,
    episodeBookmarkKey,
    item.currentEpisode?.season,
    item.currentEpisode?.episode,
    item.id,
    item.kind,
  ]);

  const handleAddSceneBookmark = useCallback(
    async (customLabel?: string) => {
      wakeControls();
      const currentSec = Math.max(
        0,
        Math.round((hasRealTimeMedia ? realMediaSec : simulatedSec) * 10) / 10
      );
      const labelToUse =
        (customLabel ?? bookmarkInputLabel).trim() ||
        `Szene bei ${formatDurationClock(currentSec)}`;

      if (!authToken || isLocalFallbackToken(authToken)) {
        const bm: SceneBookmarkItem = {
          id: `bm-local-${Date.now()}`,
          timeSec: currentSec,
          label: labelToUse.slice(0, 120),
          createdAt: new Date().toISOString(),
        };
        setSceneBookmarks((prev) => {
          const next = [...prev, bm].sort((a, b) => a.timeSec - b.timeSec);
          try {
            window.localStorage.setItem(
              `entencenter_bookmarks_${episodeBookmarkKey}`,
              JSON.stringify(next)
            );
          } catch {
            // ignore
          }
          return next;
        });
        setBookmarkInputLabel('');
        setBookmarkNotice(`Lesezeichen „${bm.label}“ gespeichert.`);
        return;
      }

      setBookmarkSaving(true);
      try {
        const res = await nasFetch(
          `/api/nas/media/${encodeURIComponent(item.id)}/bookmarks`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${authToken}`,
            },
            body: JSON.stringify({
              timeSec: currentSec,
              label: labelToUse,
              ...(item.currentEpisode
                ? {
                    season: item.currentEpisode.season,
                    episode: item.currentEpisode.episode,
                  }
                : {}),
            }),
          }
        );
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          bookmarks?: SceneBookmarkItem[];
          bookmark?: SceneBookmarkItem;
          error?: string;
        } | null;
        if (!res.ok || !data?.ok) {
          setBookmarkNotice(data?.error || 'Szenen-Lesezeichen konnte nicht gespeichert werden.');
          return;
        }
        if (Array.isArray(data.bookmarks)) {
          setSceneBookmarks(data.bookmarks);
        }
        setBookmarkInputLabel('');
        setBookmarkNotice(`Lesezeichen „${data.bookmark?.label || labelToUse}“ gespeichert.`);
      } catch {
        setBookmarkNotice('Verbindungsfehler beim Speichern des Szenen-Lesezeichens.');
      } finally {
        setBookmarkSaving(false);
      }
    },
    [
      authToken,
      bookmarkInputLabel,
      episodeBookmarkKey,
      hasRealTimeMedia,
      item.currentEpisode,
      item.id,
      realMediaSec,
      simulatedSec,
      wakeControls,
    ]
  );

  const handleQuickBookmarkRef = useRef<() => Promise<void>>(async () => {});
  handleQuickBookmarkRef.current = async () => {
    await handleAddSceneBookmark();
  };

  const handleDeleteSceneBookmark = useCallback(
    async (bookmarkId: string) => {
      if (!authToken || isLocalFallbackToken(authToken)) {
        setSceneBookmarks((prev) => {
          const next = prev.filter((b) => b.id !== bookmarkId);
          try {
            window.localStorage.setItem(
              `entencenter_bookmarks_${episodeBookmarkKey}`,
              JSON.stringify(next)
            );
          } catch {
            // ignore
          }
          return next;
        });
        return;
      }

      const params = new URLSearchParams();
      if (item.currentEpisode) {
        params.set('season', String(item.currentEpisode.season));
        params.set('episode', String(item.currentEpisode.episode));
      }
      const qs = params.toString();
      try {
        const res = await nasFetch(
          `/api/nas/media/${encodeURIComponent(item.id)}/bookmarks/${encodeURIComponent(bookmarkId)}${qs ? `?${qs}` : ''}`,
          {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${authToken}` },
          }
        );
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          bookmarks?: SceneBookmarkItem[];
        } | null;
        if (res.ok && data?.ok && Array.isArray(data.bookmarks)) {
          setSceneBookmarks(data.bookmarks);
        }
      } catch {
        // ignore
      }
    },
    [authToken, episodeBookmarkKey, item.currentEpisode, item.id]
  );

  const handleJumpToTimeSec = useCallback(
    (targetSec: number) => {
      wakeControls();
      const clamped = Math.max(0, targetSec);
      if (hasRealTimeMedia) {
        const committed = handleSeekAbsolute(clamped, true);
        if (isCastConnected) syncChromecastPlayback('seek', committed, true);
      } else {
        setSimulatedSec(clamped);
        setCurrentMin(Math.floor(clamped / 60));
        if (isCastConnected) syncChromecastPlayback('seek', clamped, true);
      }
    },
    [
      handleSeekAbsolute,
      hasRealTimeMedia,
      isCastConnected,
      wakeControls,
    ]
  );

  const findLabelAtTimeSec = useCallback(
    (sec: number): string | null => {
      let bestBm: SceneBookmarkItem | null = null;
      let bestBmDist = 18;
      for (const bm of sceneBookmarks) {
        const dist = Math.abs(bm.timeSec - sec);
        if (dist <= bestBmDist) {
          bestBmDist = dist;
          bestBm = bm;
        }
      }
      if (bestBm) return `Lesezeichen: ${bestBm.label}`;

      let activeCh: MediaChapterItem | null = null;
      for (const ch of fileChapters) {
        if (ch.startSec <= sec) {
          activeCh = ch;
        }
      }
      return activeCh ? activeCh.title : null;
    },
    [fileChapters, sceneBookmarks]
  );

  const handleSeekbarHoverMove = useCallback(
    (clientX: number, targetEl: HTMLElement, maxSec: number) => {
      if (maxSec <= 0) return;
      const rect = targetEl.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const hoverSec = Math.round(pct * maxSec);
      const bucketStep = Math.max(4, Math.round(maxSec / 70));
      const bucketSec = Math.min(maxSec, Math.round(hoverSec / bucketStep) * bucketStep);
      const cachedThumb = previewThumbCacheRef.current.get(bucketSec) ?? null;
      const chapterLabel = findLabelAtTimeSec(hoverSec);
      seekPreviewTargetSecRef.current = bucketSec;
      setSeekPreview((prev) => ({
        hoverSec,
        pct: pct * 100,
        thumbUrl: cachedThumb ?? (prev?.thumbUrl ?? null),
        chapterLabel,
      }));

      if (
        cachedThumb ||
        isTv ||
        !isUploadedVideo ||
        isTranscodingActive ||
        mseFallbackActive ||
        nativeVideoActive ||
        !previewVideoRef.current
      ) {
        return;
      }

      if (previewSeekTimerRef.current !== null) {
        window.clearTimeout(previewSeekTimerRef.current);
      }
      previewSeekTimerRef.current = window.setTimeout(() => {
        const pv = previewVideoRef.current;
        if (!pv || pv.readyState < 1) return;
        if (previewPendingBucketRef.current === bucketSec) return;
        previewPendingBucketRef.current = bucketSec;
        try {
          pv.currentTime = bucketSec;
        } catch {
          previewPendingBucketRef.current = null;
        }
      }, 70);
    },
    [findLabelAtTimeSec, isTranscodingActive, isTv, isUploadedVideo, mseFallbackActive, nativeVideoActive]
  );

  const handlePreviewVideoSeeked = useCallback(() => {
    const pv = previewVideoRef.current;
    const bucketSec = previewPendingBucketRef.current;
    previewPendingBucketRef.current = null;
    if (!pv || bucketSec === null) return;
    try {
      let canvas = previewCanvasRef.current;
      if (!canvas) {
        canvas = document.createElement('canvas');
        canvas.width = 192;
        canvas.height = 108;
        previewCanvasRef.current = canvas;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(pv, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.65);
      if (previewThumbCacheRef.current.size >= 48) {
        const firstKey = previewThumbCacheRef.current.keys().next().value;
        if (firstKey !== undefined) previewThumbCacheRef.current.delete(firstKey);
      }
      previewThumbCacheRef.current.set(bucketSec, dataUrl);
      if (seekPreviewTargetSecRef.current === bucketSec) {
        setSeekPreview((prev) => (prev ? { ...prev, thumbUrl: dataUrl } : prev));
      }
    } catch {
      // CORS oder geschütztes Video: fällt sauber auf Cover-Vorschau zurück
    }
  }, []);

  // Android Nativen ExoPlayer sauber ins Mini-Player-Eckfenster einpassen, wenn Video minimiert wird
  useEffect(() => {
    const isCornerVideoMini = Boolean(minimized && item.kind !== 'music');
    if (!nativeVideoActive || !isCornerVideoMini) {
      setNativeMiniPlayerRect(false);
      return;
    }
    const syncNativeCornerRect = () => {
      const slot = miniVideoSlotRef.current;
      if (!slot) return;
      const rect = slot.getBoundingClientRect();
      if (rect.width >= 80 && rect.height >= 45) {
        setNativeMiniPlayerRect(true, {
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height,
        });
      }
    };
    const rafId = window.requestAnimationFrame(syncNativeCornerRect);
    const delayTimer = window.setTimeout(syncNativeCornerRect, 90);
    window.addEventListener('resize', syncNativeCornerRect);
    const slotEl = miniVideoSlotRef.current;
    const ro =
      typeof ResizeObserver !== 'undefined' && slotEl
        ? new ResizeObserver(() => syncNativeCornerRect())
        : null;
    if (ro && slotEl) {
      ro.observe(slotEl);
    }
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(delayTimer);
      window.removeEventListener('resize', syncNativeCornerRect);
      ro?.disconnect();
      setNativeMiniPlayerRect(false);
    };
  }, [minimized, item.kind, nativeVideoActive]);

  const isAudioMiniBarMode = Boolean(minimized && item.kind === 'music');
  const isCornerVideoMiniMode = Boolean(minimized && item.kind !== 'music');

  const handleSendHandoverToDevice = useCallback(
    async (targetDeviceId: string | null, closeAfter = true) => {
      if (!onSendHandover) return;
      setHandoverBusyTarget(targetDeviceId ?? '__parked__');
      setHandoverError(null);
      setHandoverFeedback(null);
      try {
        const ok = await onSendHandover(targetDeviceId, {
          positionSec: Math.max(0, Math.round(elapsedActiveSec)),
          isPlaying,
          playbackRate: smartPlaybackRate,
          closeAfter,
        });
        if (ok) {
          if (closeAfter) {
            handleClosePlayerRef.current();
          } else {
            setHandoverFeedback(
              targetDeviceId
                ? 'Wiedergabeposition direkt an Zielgerät gesendet.'
                : 'Wiedergabe zum Weiterführen im Haushalt bereitgehalten.'
            );
          }
        } else {
          setHandoverError('Übergabe konnte nicht gesendet werden.');
        }
      } catch (err) {
        setHandoverError(
          err instanceof Error ? err.message : 'Übergabe fehlgeschlagen.'
        );
      } finally {
        setHandoverBusyTarget(null);
      }
    },
    [elapsedActiveSec, isPlaying, onSendHandover, smartPlaybackRate]
  );

  const actionMediaUrl = activeMediaUrl || effectiveItemMediaUrl;

  const renderToolbarToolButton = (
    barId: PlayerBottomBarItemId,
    iconsOnly: boolean,
    keyPrefix: string
  ) => {
    const barBtnPad = iconsOnly ? 'p-2.5' : 'px-3 py-2';
    const barIconSize = isTv ? 'w-5 h-5' : 'w-4 h-4';
    const itemKey = `${keyPrefix}-${barId}`;

    switch (barId) {
      case 'tracks':
        if (item.kind === 'image' || item.kind === 'other') return null;
        return (
          <button
            key={itemKey}
            type="button"
            onClick={() => setActiveSheet((prev) => (prev === 'tracks' ? 'none' : 'tracks'))}
            aria-expanded={activeSheet === 'tracks'}
            aria-label={
              totalAudioTrackCount > 0
                ? `Ton & Untertitel (${activeAudioTrackOrdinal}/${totalAudioTrackCount})`
                : 'Ton & Untertitel'
            }
            title={
              totalAudioTrackCount > 0
                ? `Ton & Untertitel (${activeAudioTrackOrdinal}/${totalAudioTrackCount})`
                : 'Ton & Untertitel'
            }
            className={`${btnMinTouch} ${focusRingClass} ${barBtnPad} rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              activeSheet === 'tracks'
                ? 'bg-amber-400 border-amber-300 text-slate-950 font-semibold'
                : 'bg-black/75 hover:bg-slate-900 border-slate-700 text-slate-100'
            }`}
          >
            <SlidersHorizontal className={barIconSize} />
            {!iconsOnly && (
              <>
                <span>Ton &amp; UT</span>
                {totalAudioTrackCount > 0 && (
                  <span
                    className={`font-mono text-[10px] px-1.5 py-0.5 rounded tabular-nums ${
                      activeSheet === 'tracks'
                        ? 'bg-slate-950/15 text-slate-950'
                        : 'bg-amber-400/15 text-amber-300 border border-amber-400/30'
                    }`}
                  >
                    {activeAudioTrackOrdinal}/{totalAudioTrackCount}
                  </span>
                )}
              </>
            )}
          </button>
        );

      case 'options':
        return (
          <button
            key={itemKey}
            type="button"
            onClick={() => setActiveSheet((prev) => (prev === 'options' ? 'none' : 'options'))}
            aria-expanded={activeSheet === 'options'}
            aria-label="Weitere Player-Optionen öffnen"
            title="Mehr & Optionen (Kapitel, Weiterführen, Mini-Player, Sync, EQ, Einstellungen)"
            className={`${btnMinTouch} ${focusRingClass} ${barBtnPad} rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              activeSheet === 'options'
                ? 'bg-amber-400 border-amber-300 text-slate-950 font-semibold'
                : isEqualizerActive ||
                    sleepTimerMode !== 'off' ||
                    Boolean(wtRoom) ||
                    queue.length > 0
                  ? 'bg-amber-400/15 hover:bg-amber-400/25 border-amber-400/50 text-amber-200 font-semibold'
                  : 'bg-black/75 hover:bg-slate-900 border-slate-700 text-slate-100'
            }`}
          >
            <Settings className={barIconSize} />
            {!iconsOnly && <span>Optionen</span>}
          </button>
        );

      case 'equalizer':
        if (item.kind === 'image' || item.kind === 'other') return null;
        return (
          <button
            key={itemKey}
            type="button"
            onClick={() => setActiveSheet((prev) => (prev === 'equalizer' ? 'none' : 'equalizer'))}
            aria-expanded={activeSheet === 'equalizer'}
            aria-label="Audio-Equalizer, Stimmen-Boost & Nachtmodus"
            title="Audio-Equalizer, Stimmen-Boost & Nachtmodus"
            className={`${btnMinTouch} ${focusRingClass} ${barBtnPad} rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              activeSheet === 'equalizer'
                ? 'bg-amber-400 border-amber-300 text-slate-950 font-semibold'
                : isEqualizerActive
                  ? 'bg-amber-400/15 hover:bg-amber-400/25 border-amber-400/50 text-amber-200 font-semibold'
                  : 'bg-black/75 hover:bg-slate-900 border-slate-700 text-slate-100'
            }`}
          >
            <AudioLines
              className={`${barIconSize} shrink-0 ${
                activeSheet === 'equalizer' ? 'text-slate-950' : 'text-amber-400'
              }`}
            />
            {!iconsOnly && <span>Equalizer</span>}
          </button>
        );

      case 'chapters':
        if (item.kind !== 'movie' && item.kind !== 'series' && item.kind !== 'video') {
          return null;
        }
        return (
          <button
            key={itemKey}
            type="button"
            onClick={() => setActiveSheet((prev) => (prev === 'chapters' ? 'none' : 'chapters'))}
            aria-expanded={activeSheet === 'chapters'}
            aria-label={
              fileChapters.length + sceneBookmarks.length > 0
                ? `Kapitel (${fileChapters.length + sceneBookmarks.length})`
                : 'Kapitelmarken & Szenen-Lesezeichen'
            }
            title="Kapitelmarken & Szenen-Lesezeichen"
            className={`${btnMinTouch} ${focusRingClass} ${barBtnPad} rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              activeSheet === 'chapters'
                ? 'bg-amber-400 border-amber-300 text-slate-950 font-semibold'
                : 'bg-black/75 hover:bg-slate-900 border-slate-700 text-slate-100'
            }`}
          >
            <ListTree
              className={`${barIconSize} shrink-0 ${
                activeSheet === 'chapters' ? 'text-slate-950' : 'text-amber-400'
              }`}
            />
            {!iconsOnly && (
              <>
                <span>Kapitel</span>
                {fileChapters.length + sceneBookmarks.length > 0 && (
                  <span
                    className={`font-mono text-[10px] px-1.5 py-0.5 rounded tabular-nums ${
                      activeSheet === 'chapters'
                        ? 'bg-slate-950/15 text-slate-950'
                        : 'bg-amber-400/15 text-amber-300 border border-amber-400/30'
                    }`}
                  >
                    {fileChapters.length + sceneBookmarks.length}
                  </span>
                )}
              </>
            )}
          </button>
        );

      case 'bookmark':
        if (item.kind !== 'movie' && item.kind !== 'series' && item.kind !== 'video') {
          return null;
        }
        return (
          <button
            key={itemKey}
            type="button"
            onClick={() => void handleAddSceneBookmark()}
            aria-label="Aktuelle Szene als Lesezeichen markieren"
            title="Aktuelle Szene als Lesezeichen markieren"
            className={`${btnMinTouch} ${focusRingClass} ${barBtnPad} rounded-xl border bg-black/75 hover:bg-slate-900 border-slate-700 text-slate-100 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap`}
          >
            <BookmarkPlus className={`${barIconSize} text-cyan-400 shrink-0`} />
            {!iconsOnly && <span>Szene merken</span>}
          </button>
        );

      case 'mini_player':
        if (item.kind === 'image' || item.kind === 'other' || !onToggleMinimize) {
          return null;
        }
        return (
          <button
            key={itemKey}
            type="button"
            onClick={() => {
              setActiveSheet('none');
              onToggleMinimize();
            }}
            aria-label="Mini-Player (beim Stöbern weiterschauen)"
            title="Mini-Player (beim Stöbern weiterschauen)"
            className={`${btnMinTouch} ${focusRingClass} ${barBtnPad} rounded-xl border bg-black/75 hover:bg-slate-900 border-slate-700 text-slate-100 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap`}
          >
            <Minimize2 className={`${barIconSize} text-amber-400 shrink-0`} />
            {!iconsOnly && <span>Mini-Player</span>}
          </button>
        );

      case 'handover':
        if (item.kind === 'image' || item.kind === 'other' || !onSendHandover) {
          return null;
        }
        return (
          <button
            key={itemKey}
            type="button"
            onClick={() => {
              setHandoverFeedback(null);
              setHandoverError(null);
              setActiveSheet((prev) => (prev === 'handover' ? 'none' : 'handover'));
            }}
            aria-expanded={activeSheet === 'handover'}
            aria-label="Wiedergabe auf anderem Gerät weiterführen"
            title="Wiedergabe auf anderem Gerät weiterführen"
            className={`${btnMinTouch} ${focusRingClass} ${barBtnPad} rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              activeSheet === 'handover'
                ? 'bg-sky-400 border-sky-300 text-slate-950 font-semibold'
                : handoverDevices.filter((d) => d.deviceId !== myDeviceId).length > 0
                  ? 'bg-sky-500/15 hover:bg-sky-500/25 border-sky-400/50 text-sky-200 font-semibold'
                  : 'bg-black/75 hover:bg-slate-900 border-slate-700 text-slate-100'
            }`}
          >
            <MonitorSmartphone
              className={`${barIconSize} shrink-0 ${
                activeSheet === 'handover' ? 'text-slate-950' : 'text-sky-400'
              }`}
            />
            {!iconsOnly && <span>Weiterführen</span>}
          </button>
        );

      case 'watch_together':
        if (item.kind === 'image' || item.kind === 'other') return null;
        return (
          <button
            key={itemKey}
            type="button"
            onClick={() =>
              setActiveSheet((prev) =>
                prev === 'watch_together' ? 'none' : 'watch_together'
              )
            }
            aria-expanded={activeSheet === 'watch_together'}
            aria-label={
              wtRoom
                ? `Watch Together (${wtRoom.participants.length} synchron)`
                : 'Watch Together (Heimnetz-Synchronisation)'
            }
            title={
              wtRoom
                ? `Watch Together (${wtRoom.participants.length} synchron)`
                : 'Watch Together (Heimnetz-Synchronisation)'
            }
            className={`${btnMinTouch} ${focusRingClass} ${barBtnPad} rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              activeSheet === 'watch_together'
                ? 'bg-emerald-400 border-emerald-300 text-slate-950 font-semibold'
                : wtRoom
                  ? 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/60 text-emerald-200 font-semibold'
                  : 'bg-black/75 hover:bg-slate-900 border-slate-700 text-slate-100'
            }`}
          >
            <Users
              className={`${barIconSize} shrink-0 ${
                activeSheet === 'watch_together' ? 'text-slate-950' : 'text-emerald-400'
              }`}
            />
            {!iconsOnly && (
              <>
                <span>Watch Together</span>
                {wtRoom && (
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-emerald-950/60 text-emerald-200 tabular-nums">
                    {wtRoom.participants.length}
                  </span>
                )}
              </>
            )}
          </button>
        );

      case 'lyrics':
        if (item.kind !== 'music' && !isUploadedAudio) return null;
        return (
          <button
            key={itemKey}
            type="button"
            onClick={() => setActiveSheet((prev) => (prev === 'lyrics' ? 'none' : 'lyrics'))}
            aria-expanded={activeSheet === 'lyrics'}
            aria-label="Liedtexte anzeigen / laden"
            title="Liedtexte anzeigen / laden"
            className={`${btnMinTouch} ${focusRingClass} ${barBtnPad} rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              activeSheet === 'lyrics'
                ? 'bg-amber-400 border-amber-300 text-slate-950 font-semibold'
                : 'bg-black/75 hover:bg-slate-900 border-slate-700 text-slate-100'
            }`}
          >
            <Mic2
              className={`${barIconSize} shrink-0 ${
                activeSheet === 'lyrics' ? 'text-slate-950' : 'text-amber-400'
              }`}
            />
            {!iconsOnly && <span>Liedtexte</span>}
          </button>
        );

      case 'queue':
        return (
          <button
            key={itemKey}
            type="button"
            onClick={() => setActiveSheet((prev) => (prev === 'queue' ? 'none' : 'queue'))}
            aria-expanded={activeSheet === 'queue'}
            aria-label={`Wiedergabe-Warteschlange (${queue.length})`}
            title={`Wiedergabe-Warteschlange (${queue.length})`}
            className={`${btnMinTouch} ${focusRingClass} ${barBtnPad} rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              activeSheet === 'queue'
                ? 'bg-amber-400 border-amber-300 text-slate-950 font-semibold'
                : 'bg-black/75 hover:bg-slate-900 border-slate-700 text-slate-100'
            }`}
          >
            <ListVideo
              className={`${barIconSize} shrink-0 ${
                activeSheet === 'queue' ? 'text-slate-950' : 'text-amber-400'
              }`}
            />
            {!iconsOnly && (
              <>
                <span>Warteschlange</span>
                {queue.length > 0 && (
                  <span
                    className={`font-mono text-[10px] px-1.5 py-0.5 rounded tabular-nums ${
                      activeSheet === 'queue'
                        ? 'bg-slate-950/15 text-slate-950'
                        : 'bg-amber-400/15 text-amber-300 border border-amber-400/30'
                    }`}
                  >
                    {queue.length}
                  </span>
                )}
              </>
            )}
          </button>
        );

      case 'pip':
        if (!canUsePip) return null;
        return (
          <button
            key={itemKey}
            type="button"
            onClick={() => {
              setActiveSheet('none');
              void handleEnterPip();
            }}
            aria-label="Bild-in-Bild (PiP)"
            title="Bild-in-Bild (PiP)"
            className={`${btnMinTouch} ${focusRingClass} ${barBtnPad} rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              isInNativePip || isInWebPip
                ? 'bg-amber-400/15 border-amber-400/60 text-amber-200 font-semibold'
                : 'bg-black/75 hover:bg-slate-900 border-slate-700 text-slate-100'
            }`}
          >
            <PictureInPicture2 className={`${barIconSize} text-amber-400 shrink-0`} />
            {!iconsOnly && <span>Bild-in-Bild</span>}
          </button>
        );

      case 'sleep':
        return (
          <button
            key={itemKey}
            type="button"
            onClick={() => setActiveSheet((prev) => (prev === 'sleep' ? 'none' : 'sleep'))}
            aria-expanded={activeSheet === 'sleep'}
            aria-label="Sleep-Timer"
            title="Sleep-Timer"
            className={`${btnMinTouch} ${focusRingClass} ${barBtnPad} rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              activeSheet === 'sleep'
                ? 'bg-indigo-400 border-indigo-300 text-slate-950 font-semibold'
                : sleepTimerMode !== 'off'
                  ? 'bg-indigo-500/20 hover:bg-indigo-500/30 border-indigo-400/60 text-indigo-200 font-semibold'
                  : 'bg-black/75 hover:bg-slate-900 border-slate-700 text-slate-100'
            }`}
          >
            <Moon
              className={`${barIconSize} shrink-0 ${
                activeSheet === 'sleep' ? 'text-slate-950' : 'text-indigo-300'
              }`}
            />
            {!iconsOnly && (
              <>
                <span>Sleep-Timer</span>
                {sleepTimerMode !== 'off' && (
                  <span className="font-mono text-[10px] tabular-nums">
                    <SleepTimerCountdownText
                      mode={sleepTimerMode}
                      endMs={sleepTimerEndMs}
                      targetLabel={sleepTargetTimeLabel}
                      variant="pill"
                    />
                  </span>
                )}
              </>
            )}
          </button>
        );

      case 'shuffle':
        if (!onToggleShuffle) return null;
        return (
          <button
            key={itemKey}
            type="button"
            onClick={onToggleShuffle}
            aria-pressed={shuffleEnabled}
            aria-label={shuffleEnabled ? 'Shuffle deaktivieren' : 'Shuffle aktivieren'}
            title={shuffleEnabled ? 'Shuffle deaktivieren' : 'Shuffle aktivieren'}
            className={`${btnMinTouch} ${focusRingClass} ${barBtnPad} rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              shuffleEnabled
                ? 'bg-amber-400/15 hover:bg-amber-400/25 border-amber-400/60 text-amber-200 font-semibold'
                : 'bg-black/75 hover:bg-slate-900 border-slate-700 text-slate-100'
            }`}
          >
            <Shuffle className={`${barIconSize} text-amber-400 shrink-0`} />
            {!iconsOnly && <span>Shuffle</span>}
          </button>
        );

      case 'repeat':
        if (!onCycleRepeatMode) return null;
        return (
          <button
            key={itemKey}
            type="button"
            onClick={onCycleRepeatMode}
            aria-label="Wiederholungsmodus wechseln"
            title="Wiederholungsmodus wechseln"
            className={`${btnMinTouch} ${focusRingClass} ${barBtnPad} rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              repeatMode !== 'off'
                ? 'bg-amber-400/15 hover:bg-amber-400/25 border-amber-400/60 text-amber-200 font-semibold'
                : 'bg-black/75 hover:bg-slate-900 border-slate-700 text-slate-100'
            }`}
          >
            {repeatMode === 'one' ? (
              <Repeat1 className={`${barIconSize} text-amber-400 shrink-0`} />
            ) : (
              <Repeat className={`${barIconSize} text-amber-400 shrink-0`} />
            )}
            {!iconsOnly && (
              <span>
                {repeatMode === 'one'
                  ? 'Ein Titel'
                  : repeatMode === 'all'
                    ? 'Alle Titel'
                    : 'Wiederholen'}
              </span>
            )}
          </button>
        );

      case 'screenshot':
        return (
          <button
            key={itemKey}
            type="button"
            disabled={screenshotBusy}
            onClick={() => void handleTakeScreenshot()}
            aria-label="Screenshot aufnehmen"
            title="Screenshot aufnehmen"
            className={`${btnMinTouch} ${focusRingClass} ${barBtnPad} rounded-xl border bg-black/75 hover:bg-slate-900 disabled:opacity-50 border-slate-700 text-slate-100 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap`}
          >
            <Camera className={`${barIconSize} text-amber-400 shrink-0`} />
            {!iconsOnly && <span>Screenshot</span>}
          </button>
        );

      case 'exif':
        if (!isSinglePhotoView) return null;
        return (
          <button
            key={itemKey}
            type="button"
            onClick={() => setActiveSheet((prev) => (prev === 'exif' ? 'none' : 'exif'))}
            aria-expanded={activeSheet === 'exif'}
            aria-label="EXIF-Fotoinformationen & Album"
            title="EXIF-Fotoinformationen & Album"
            className={`${btnMinTouch} ${focusRingClass} ${barBtnPad} rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              activeSheet === 'exif'
                ? 'bg-amber-400 border-amber-300 text-slate-950 font-semibold'
                : 'bg-black/75 hover:bg-slate-900 border-slate-700 text-slate-100'
            }`}
          >
            <Info
              className={`${barIconSize} shrink-0 ${
                activeSheet === 'exif' ? 'text-slate-950' : 'text-amber-400'
              }`}
            />
            {!iconsOnly && <span>EXIF &amp; Album</span>}
          </button>
        );

      case 'settings':
        return (
          <button
            key={itemKey}
            type="button"
            onClick={() => {
              setSettingsNotice(null);
              setActiveSheet((prev) => (prev === 'settings' ? 'none' : 'settings'));
            }}
            aria-expanded={activeSheet === 'settings'}
            aria-label="Enten Player Einstellungen"
            title="Enten Player Einstellungen"
            className={`${btnMinTouch} ${focusRingClass} ${barBtnPad} rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              activeSheet === 'settings'
                ? 'bg-amber-400 border-amber-300 text-slate-950 font-semibold'
                : 'bg-black/75 hover:bg-slate-900 border-slate-700 text-slate-100'
            }`}
          >
            <Settings2
              className={`${barIconSize} shrink-0 ${
                activeSheet === 'settings' ? 'text-slate-950' : 'text-amber-400'
              }`}
            />
            {!iconsOnly && <span>Einstellungen</span>}
          </button>
        );
    }
  };

  return (
    <div
      ref={playerDialogRef}
      data-preserve-dark="true"
      data-player-device={deviceMode}
      data-player-android-tv={playerDeviceState.isAndroidTv ? 'true' : 'false'}
      data-player-google-tv={playerDeviceState.isGoogleTv ? 'true' : 'false'}
      className={
        isAudioMiniBarMode
          ? 'hidden'
          : isCornerVideoMiniMode
            ? `fixed bottom-[calc(0.85rem+var(--app-safe-bottom,0px)+var(--app-bottom-clearance,0px))] right-3 sm:right-5 z-40 w-[276px] sm:w-[344px] rounded-2xl ${
                tvPerformanceModeActive ? 'bg-[#121722]' : 'bg-[#121722]/95 backdrop-blur-md'
              } border border-amber-400/60 shadow-2xl overflow-hidden text-white flex flex-col select-none`
            : `fixed inset-0 z-[100] ${
                nativeVideoActive ? 'bg-transparent' : 'bg-black'
              } text-white flex flex-col overflow-hidden select-none`
      }
      role={minimized ? undefined : 'dialog'}
      aria-modal={minimized ? undefined : true}
      aria-hidden={isAudioMiniBarMode ? true : undefined}
      aria-label={`Enten Player für ${item.title}`}
      onMouseMove={() => {
        if (!isTouchDevice && !minimized) wakeControls();
      }}
    >
      {/* Hardwarebeschleunigte SVG-Bildfilter (nur im DOM, wenn ein SVG-Filter aktiv ist) */}
      {!tvPerformanceModeActive && Boolean(pictureProcessingState.filterCss?.includes('url(#')) && (
        <svg
          aria-hidden="true"
          width="0"
          height="0"
          className="absolute w-0 h-0 overflow-hidden pointer-events-none"
        >
          <defs>
            <filter id="enten-player-tv-sharpen" colorInterpolationFilters="sRGB">
              <feConvolveMatrix
                order="3"
                kernelMatrix="0 -0.22 0 -0.22 1.88 -0.22 0 -0.22 0"
                preserveAlpha="true"
              />
            </filter>
            <filter id="enten-player-tv-smooth" colorInterpolationFilters="sRGB">
              <feGaussianBlur in="SourceGraphic" stdDeviation="0.45" result="blurred" />
              <feBlend in="SourceGraphic" in2="blurred" mode="normal" />
            </filter>
            <filter id="enten-player-mobile-sharpen" colorInterpolationFilters="sRGB">
              <feConvolveMatrix
                order="3"
                kernelMatrix="0 -0.12 0 -0.12 1.48 -0.12 0 -0.12 0"
                preserveAlpha="true"
              />
            </filter>
          </defs>
        </svg>
      )}

      {/* Vollbild-Medienfläche bzw. kompaktes Mini-Player-Videofenster */}
      <div
        ref={miniVideoSlotRef}
        className={
          isCornerVideoMiniMode
            ? `relative w-full aspect-video ${
                nativeVideoActive ? 'bg-transparent' : 'bg-black'
              } flex items-center justify-center overflow-hidden shrink-0 cursor-pointer group`
            : `relative flex-1 w-full h-full ${
                nativeVideoActive ? 'bg-transparent' : 'bg-black'
              } flex items-center justify-center overflow-hidden`
        }
        onClick={
          isCornerVideoMiniMode
            ? () => {
                if (
                  !isNativeAndroidShell() &&
                  isTouchDevice &&
                  item.kind !== 'music' &&
                  !isBrowserFullscreenActive()
                ) {
                  userExitedBrowserFullscreenRef.current = false;
                  void requestBrowserImmersiveFullscreen(playerDialogRef.current ?? undefined);
                }
                onToggleMinimize?.();
              }
            : handleStageTap
        }
      >
        {isUploadedVideo && activeMediaUrl ? (
          isLocalStoppedForCast ? (
            <div className="relative w-full h-full flex items-center justify-center p-6">
              <img
                ref={mediaImgRef}
                src={activeFrameUrl}
                alt={item.title}
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover opacity-25 blur-2xl scale-110 pointer-events-none"
              />
              <div
                onClick={(e) => e.stopPropagation()}
                className={`relative z-10 w-full max-w-md rounded-2xl ${
                  tvPerformanceModeActive ? 'bg-[#121722]' : 'bg-[#121722]/90 backdrop-blur-md'
                } border border-slate-700/80 p-6 shadow-2xl flex flex-col items-center text-center gap-4`}
              >
                <div className="w-36 h-48 sm:w-40 sm:h-56 rounded-2xl overflow-hidden border border-slate-700/80 shadow-xl bg-slate-900">
                  <img
                    src={activeFrameUrl}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="space-y-1 max-w-full">
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-amber-400/15 border border-amber-400/35 text-[11px] font-medium text-amber-300">
                    <Cast className="w-3.5 h-3.5" />
                    <span>
                      Wiedergabe auf {castSnapshot.deviceName ?? 'Chromecast'}
                    </span>
                  </div>
                  <h4 className="font-display text-lg font-bold text-white truncate px-2">
                    {item.title}
                  </h4>
                  <p className="text-xs text-slate-300">
                    Interne Wiedergabe gestoppt · Steuerung über Player-Leiste
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDisconnectChromecast}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B0E14] hover:bg-rose-950/50 border border-slate-700 hover:border-rose-700/60 text-xs font-semibold text-rose-300 transition-colors"
                >
                  <span>Chromecast trennen &amp; hier fortsetzen</span>
                </button>
              </div>
            </div>
          ) : nativeVideoActive ? (
            <div className="w-full h-full pointer-events-none" aria-hidden="true" />
          ) : (
            <video
              key={`${playbackInstanceKey}::${activeMediaUrl}::${shouldUseAnonymousCors ? 'cors' : 'nocors'}::${mseFallbackActive ? 'mse' : 'direct'}::${retryNonce}`}
              ref={videoElRef}
              src={mseFallbackActive ? undefined : activeMediaUrl}
              crossOrigin={shouldUseAnonymousCors ? 'anonymous' : undefined}
              poster={item.coverUrl || undefined}
              autoPlay={!isLocalStoppedForCast}
              playsInline
              preload="auto"
              style={
                pictureProcessingState.filterCss
                  ? { filter: pictureProcessingState.filterCss }
                  : undefined
              }
              onLoadStart={() => setMediaBuffering(true)}
              onWaiting={() => setMediaBuffering(true)}
              onCanPlay={(e) => {
                setMediaBuffering(false);
                syncHtmlAudioTracksFromVideo(e.currentTarget);
                syncEqualizerToActiveElement(false);
                if (isPlaying && !isLocalStoppedForCastRef.current && e.currentTarget.paused) {
                  void e.currentTarget.play().catch(() => {
                    // Autoplay ggf. blockiert
                  });
                }
              }}
              onCanPlayThrough={() => setMediaBuffering(false)}
              onPlaying={(e) => {
                setMediaBuffering(false);
                syncEqualizerToActiveElement(false);
                if (e.currentTarget.videoWidth > 0 && e.currentTarget.videoHeight > 0) {
                  setVideoDimensions({
                    width: e.currentTarget.videoWidth,
                    height: e.currentTarget.videoHeight,
                  });
                }
                scheduleWebVideoHealthCheck(e.currentTarget);
              }}
              onResize={(e) => {
                const el = e.currentTarget;
                if (el.videoWidth > 0 && el.videoHeight > 0) {
                  setVideoDimensions({ width: el.videoWidth, height: el.videoHeight });
                }
              }}
              onLoadedMetadata={(e) => {
                setMediaBuffering(false);
                const el = e.currentTarget;
                if (el.videoWidth > 0 && el.videoHeight > 0) {
                  setVideoDimensions({ width: el.videoWidth, height: el.videoHeight });
                }
                syncHtmlAudioTracksFromVideo(el);
                const dur = el.duration;
                if (isTranscodingActive) {
                  if (Number.isFinite(dur) && dur > 0 && transcodeStartSec === 0) {
                    setRealMediaDurationSec(
                      Math.max(Math.round(dur), Math.max(0, item.totalDurationMinutes * 60))
                    );
                  } else if (item.totalDurationMinutes > 0) {
                    setRealMediaDurationSec((prev) =>
                      prev > 0 ? prev : item.totalDurationMinutes * 60
                    );
                  }
                } else {
                  if (Number.isFinite(dur) && dur > 0) {
                    setRealMediaDurationSec(Math.round(dur));
                  }
                  const resumeSec =
                    realMediaSecRef.current > 0
                      ? realMediaSecRef.current
                      : initialStartSecRef.current;
                  if (
                    resumeSec > 0 &&
                    initialSeekAppliedRef.current !== activeMediaUrl &&
                    (!Number.isFinite(dur) || dur <= 0 || resumeSec < dur - 5)
                  ) {
                    initialSeekAppliedRef.current = activeMediaUrl;
                    el.currentTime = resumeSec;
                    updatePlaybackClock(resumeSec);
                  }
                }
                el.playbackRate = smartPlaybackRate;
                el.muted = smartMuted || shouldMuteLocalForCast;
                el.volume = Math.max(0, Math.min(1, smartVolume / 100));
                syncEqualizerToActiveElement(false);
                scheduleWebVideoHealthCheck(el);
              }}
              onTimeUpdate={(e) => {
                const t = e.currentTarget.currentTime;
                if (Number.isFinite(t)) {
                  updatePlaybackClock(transcodeStartSec + Math.floor(t));
                }
              }}
              onEnded={() => {
                if (autoFinishedPathRef.current === item.nasPath) return;
                autoFinishedPathRef.current = item.nasPath;
                handleNaturalItemEndRef.current();
              }}
              onError={() => handleMediaPlaybackError()}
              className="w-full h-full object-contain"
            />
          )
        ) : isUploadedAudio && activeMediaUrl ? (
          <div className="relative w-full h-full flex items-center justify-center p-6">
            <img
              ref={mediaImgRef}
              src={activeFrameUrl}
              alt={item.title}
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-25 blur-2xl scale-110 pointer-events-none"
            />
            <div
              onClick={(e) => e.stopPropagation()}
              className={`relative z-10 w-full max-w-md rounded-2xl ${
                tvPerformanceModeActive ? 'bg-[#121722]' : 'bg-[#121722]/90 backdrop-blur-md'
              } border border-slate-700/80 p-6 shadow-2xl flex flex-col items-center text-center gap-4`}
            >
              <div className="w-40 h-40 sm:w-48 sm:h-48 rounded-2xl overflow-hidden border border-slate-700/80 shadow-xl bg-slate-900">
                <img
                  src={activeFrameUrl}
                  alt={item.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="space-y-1 max-w-full">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-amber-400/15 border border-amber-400/35 text-[11px] font-mono text-amber-300">
                  <Music className="w-3.5 h-3.5" />
                  <span>
                    {item.fileFormat || mimeHint.replace('audio/', '').toUpperCase()} ·{' '}
                    {item.isOfflinePlayback
                      ? 'Offline gespeichert'
                      : isTranscodingActive
                        ? 'Live-Transkodierung'
                        : 'NAS-Audio'}
                    {crossfadeSec > 0 ? ` · Crossfade ${crossfadeSec}s` : ''}
                    {replayGainEnabled
                      ? ` · ReplayGain${
                          Math.abs(replayGainStatus.appliedDb) >= 0.1
                            ? ` ${replayGainStatus.appliedDb > 0 ? '+' : ''}${replayGainStatus.appliedDb.toFixed(1).replace('.', ',')} dB`
                            : ''
                        }`
                      : ''}
                  </span>
                </div>
                <h4 className="font-display text-lg font-bold text-white truncate px-2">
                  {musicTrackMeta.trackTitle || item.title}
                </h4>
                <p className="text-xs text-slate-300 truncate">
                  {musicTrackMeta.artist} · {musicTrackMeta.album}
                  {item.fileSize ? ` · ${item.fileSize}` : ''}
                </p>
                {endlessMixNotice && (
                  <p className="text-[11px] text-emerald-300 font-medium pt-0.5 truncate">
                    {endlessMixNotice}
                  </p>
                )}
              </div>
              {lyricsData && lyricsData.cues.length > 0 && activeLyricsCueIndex >= 0 && (
                <button
                  type="button"
                  onClick={() => setActiveSheet('lyrics')}
                  className="w-full px-3 py-2 rounded-xl bg-amber-400/10 hover:bg-amber-400/15 border border-amber-400/35 text-xs text-amber-200 font-medium text-center transition-colors line-clamp-2"
                >
                  {lyricsData.cues[activeLyricsCueIndex]?.text}
                </button>
              )}
              <AudioNowPlayingVisualizer
                audioRef={audioElRef}
                mediaUrl={activeMediaUrl}
                isPlaying={isPlaying && !isLocalStoppedForCast}
                muted={smartMuted || shouldMuteLocalForCast}
                volume={smartVolume}
                reducedFrameRate={batterySaverReducePolling}
              />
              <div className="flex flex-wrap items-center justify-center gap-2 w-full">
                <button
                  type="button"
                  onClick={() => setActiveSheet((prev) => (prev === 'lyrics' ? 'none' : 'lyrics'))}
                  className={`${focusRingClass} inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    activeSheet === 'lyrics' || (lyricsData && lyricsData.format !== 'none')
                      ? 'bg-amber-400/15 hover:bg-amber-400/25 border-amber-400/50 text-amber-300'
                      : 'bg-[#0B0E14] hover:bg-slate-800 border-slate-700 text-slate-200'
                  }`}
                >
                  <Mic2 className="w-3.5 h-3.5 text-amber-400" />
                  <span>
                    Liedtexte
                    {lyricsData?.format === 'lrc' && lyricsData.cues.length > 0
                      ? ' (Sync)'
                      : lyricsData?.rawText
                        ? ' (Text)'
                        : ''}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => openNativeExternalPlayer(actionMediaUrl!, mimeHint, item.title)}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-amber-400" />
                  <span>Extern öffnen</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div
            ref={photoViewportRef}
            onWheel={(e) => {
              if (!isSinglePhotoView) return;
              e.preventDefault();
              const step = e.deltaY < 0 ? 0.25 : -0.25;
              handlePhotoZoomChange(photoZoom + step);
            }}
            onDoubleClick={(e) => {
              if (!isSinglePhotoView) return;
              e.stopPropagation();
              handlePhotoZoomChange(photoZoom > 1.15 ? 1 : 2.25);
            }}
            onMouseDown={(e) => {
              if (!isSinglePhotoView || photoZoom <= 1.01) return;
              e.preventDefault();
              setPhotoIsPanning(true);
              photoPanDragRef.current = {
                startX: e.clientX,
                startY: e.clientY,
                origX: photoPan.x,
                origY: photoPan.y,
                moved: false,
              };
            }}
            onMouseMove={(e) => {
              const drag = photoPanDragRef.current;
              if (!drag) return;
              const dx = e.clientX - drag.startX;
              const dy = e.clientY - drag.startY;
              if (Math.abs(dx) > 3 || Math.abs(dy) > 3) drag.moved = true;
              setPhotoPan(clampPhotoPan(drag.origX + dx, drag.origY + dy, photoZoom));
            }}
            onMouseUp={() => {
              setPhotoIsPanning(false);
              window.setTimeout(() => {
                if (photoPanDragRef.current) photoPanDragRef.current.moved = false;
              }, 30);
            }}
            onMouseLeave={() => {
              setPhotoIsPanning(false);
              photoPanDragRef.current = null;
            }}
            onTouchStart={(e) => {
              if (!isSinglePhotoView) return;
              if (e.touches.length === 2) {
                const dx = e.touches[0].clientX - e.touches[1].clientX;
                const dy = e.touches[0].clientY - e.touches[1].clientY;
                photoPinchRef.current = {
                  startDist: Math.hypot(dx, dy),
                  startZoom: photoZoom,
                };
              } else if (e.touches.length === 1 && photoZoom > 1.01) {
                setPhotoIsPanning(true);
                photoPanDragRef.current = {
                  startX: e.touches[0].clientX,
                  startY: e.touches[0].clientY,
                  origX: photoPan.x,
                  origY: photoPan.y,
                  moved: false,
                };
              }
            }}
            onTouchMove={(e) => {
              if (!isSinglePhotoView) return;
              if (e.touches.length === 2 && photoPinchRef.current) {
                const dx = e.touches[0].clientX - e.touches[1].clientX;
                const dy = e.touches[0].clientY - e.touches[1].clientY;
                const dist = Math.hypot(dx, dy);
                const ratio = dist / Math.max(10, photoPinchRef.current.startDist);
                handlePhotoZoomChange(photoPinchRef.current.startZoom * ratio);
              } else if (e.touches.length === 1 && photoPanDragRef.current && photoZoom > 1.01) {
                const dx = e.touches[0].clientX - photoPanDragRef.current.startX;
                const dy = e.touches[0].clientY - photoPanDragRef.current.startY;
                if (Math.abs(dx) > 4 || Math.abs(dy) > 4) photoPanDragRef.current.moved = true;
                setPhotoPan(
                  clampPhotoPan(
                    photoPanDragRef.current.origX + dx,
                    photoPanDragRef.current.origY + dy,
                    photoZoom
                  )
                );
              }
            }}
            onTouchEnd={() => {
              photoPinchRef.current = null;
              setPhotoIsPanning(false);
              window.setTimeout(() => {
                photoPanDragRef.current = null;
              }, 40);
            }}
            className={`w-full h-full flex items-center justify-center overflow-hidden ${
              isSinglePhotoView && photoZoom > 1.01
                ? photoIsPanning
                  ? 'cursor-grabbing touch-none'
                  : 'cursor-grab touch-none'
                : ''
            }`}
          >
            <img
              ref={mediaImgRef}
              src={activeFrameUrl}
              alt={item.title}
              draggable={false}
              referrerPolicy="no-referrer"
              onError={() => {
                if ((item.kind === 'image' || isImageByExtOrMime) && effectiveItemMediaUrl && !imageProxyFailed) {
                  setImageProxyFailed(true);
                }
              }}
              style={
                isSinglePhotoView
                  ? {
                      transform: `translate3d(${photoPan.x}px, ${photoPan.y}px, 0) scale(${photoZoom}) rotate(${photoRotation}deg)`,
                      transition: photoIsPanning ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                      maxWidth: photoRotation % 180 !== 0 ? '86vh' : '100%',
                      maxHeight: photoRotation % 180 !== 0 ? '90vw' : '100%',
                    }
                  : undefined
              }
              className={`object-contain select-none ${
                isSinglePhotoView ? '' : 'w-full h-full'
              } ${isPlaying ? 'opacity-100' : 'opacity-80'}`}
            />
          </div>
        )}

        {(isUploadedVideo || isUploadedAudio) && mediaBuffering && !realMediaFallback && (
          isCornerVideoMiniMode ? (
            <div className="absolute top-2 right-2 z-20 p-1.5 rounded-lg bg-black/80 border border-amber-400/40 pointer-events-none flex items-center justify-center">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
            </div>
          ) : (
            <div className="absolute top-20 left-1/2 -translate-x-1/2 z-20 px-3.5 py-1.5 rounded-xl bg-black/80 border border-amber-400/40 text-xs text-amber-200 pointer-events-none flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
              <span>
                {mseFallbackActive
                  ? 'MP4-Container wird per MSE vorbereitet…'
                  : isTranscodingActive
                    ? 'Live-Konvertierung für Player wird gepuffert…'
                    : 'NAS-Stream wird gepuffert…'}
              </span>
            </div>
          )
        )}

        {!isCornerVideoMiniMode && actionMediaUrl && realMediaFallback && !isUploadedOtherFile && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute bottom-32 inset-x-4 max-w-lg mx-auto z-20 p-4 rounded-2xl bg-[#121722]/95 border border-amber-400/50 shadow-2xl text-center space-y-3"
          >
            <p className="text-xs text-slate-200 leading-relaxed">
              Dieses Dateiformat ({item.fileFormat || mimeHint || 'NAS-Medium'}) nutzt einen Codec
              oder Container, der aktuell nicht direkt dekodiert werden konnte. Du kannst die
              Wiedergabe direkt im Enten Player erneut starten, den Stream im externen Player
              öffnen oder die Datei herunterladen.
            </p>
            {playbackErrorDetail && (
              <p className="text-[11px] font-mono text-amber-300/90 break-words">
                Ursache: {playbackErrorDetail}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  mseCleanupRef.current?.();
                  mseCleanupRef.current = null;
                  mseFallbackActiveRef.current = false;
                  setMseFallbackActive(false);
                  setMseWarningNotice(null);
                  triedNativeUrlsRef.current.clear();
                  triedWebFallbackUrlsRef.current.clear();
                  triedMseUrlsRef.current.clear();
                  nativeErrorHandledForUrlRef.current = null;
                  nativeErrorReasonRef.current = null;
                  autoUrlRefreshedRef.current = false;
                  setPlaybackErrorDetail(null);
                  setTranscodeMode('auto');
                  setTranscodeStartSec(0);
                  setRealMediaFallback(false);
                  setMediaBuffering(true);
                  setIsPlaying(true);
                  void refreshLiveStreamUrl(true).finally(() => {
                    setRetryNonce((prev) => prev + 1);
                  });
                }}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Im Player erneut versuchen</span>
              </button>
              <button
                type="button"
                onClick={() => openNativeExternalPlayer(actionMediaUrl, mimeHint, item.title)}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold transition-colors"
              >
                <ExternalLink className="w-4 h-4 text-amber-400" />
                <span>Extern öffnen</span>
              </button>
              <a
                href={`${actionMediaUrl}${actionMediaUrl.includes('?') ? '&' : '?'}download=1`}
                download={item.uploadedFileName || undefined}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold transition-colors"
              >
                <Download className="w-4 h-4 text-amber-400" />
                <span>Herunterladen</span>
              </a>
            </div>
          </div>
        )}

        {isUploadedAudio && activeMediaUrl && !isLocalStoppedForCast && (
          <audio
            key={`${playbackInstanceKey}::${activeMediaUrl}::${shouldUseAnonymousCors ? 'cors' : 'nocors'}::${retryNonce}`}
            ref={audioElRef}
            src={activeMediaUrl}
            crossOrigin={shouldUseAnonymousCors ? 'anonymous' : undefined}
            autoPlay={!isLocalStoppedForCast}
            preload="auto"
            onLoadStart={() => setMediaBuffering(true)}
            onWaiting={() => setMediaBuffering(true)}
            onCanPlay={(e) => {
              setMediaBuffering(false);
              syncEqualizerToActiveElement(false);
              if (isPlaying && !isLocalStoppedForCastRef.current && e.currentTarget.paused) {
                void e.currentTarget.play().catch(() => {
                  // Autoplay ggf. blockiert
                });
              }
            }}
            onPlaying={() => {
              setMediaBuffering(false);
              syncEqualizerToActiveElement(false);
            }}
            onLoadedMetadata={(e) => {
              setMediaBuffering(false);
              const el = e.currentTarget;
              const dur = el.duration;
              if (isTranscodingActive) {
                if (Number.isFinite(dur) && dur > 0 && transcodeStartSec === 0) {
                  setRealMediaDurationSec(
                    Math.max(Math.round(dur), Math.max(0, item.totalDurationMinutes * 60))
                  );
                } else if (item.totalDurationMinutes > 0) {
                  setRealMediaDurationSec((prev) =>
                    prev > 0 ? prev : item.totalDurationMinutes * 60
                  );
                }
              } else {
                if (Number.isFinite(dur) && dur > 0) {
                  setRealMediaDurationSec(Math.round(dur));
                }
                const resumeSec =
                  realMediaSecRef.current > 0
                    ? realMediaSecRef.current
                    : initialStartSecRef.current;
                if (
                  resumeSec > 0 &&
                  initialSeekAppliedRef.current !== activeMediaUrl &&
                  (!Number.isFinite(dur) || dur <= 0 || resumeSec < dur - 5)
                ) {
                  initialSeekAppliedRef.current = activeMediaUrl;
                  el.currentTime = resumeSec;
                  updatePlaybackClock(resumeSec);
                }
              }
              el.playbackRate = smartPlaybackRate;
              el.muted = smartMuted || shouldMuteLocalForCast;
              const baseVol = Math.max(0, Math.min(1, smartVolume / 100));
              if (
                incomingFadeUntilMsRef.current > Date.now() &&
                incomingFadeDurationMsRef.current > 0
              ) {
                const remMs = incomingFadeUntilMsRef.current - Date.now();
                const fadeProgress = Math.max(
                  0.02,
                  Math.min(1, 1 - remMs / incomingFadeDurationMsRef.current)
                );
                el.volume = baseVol * fadeProgress;
              } else {
                el.volume = baseVol;
              }
              syncEqualizerToActiveElement(false);
            }}
            onTimeUpdate={(e) => {
              const t = e.currentTarget.currentTime;
              if (Number.isFinite(t)) {
                updatePlaybackClock(transcodeStartSec + Math.floor(t));
              }
            }}
            onEnded={() => {
              if (autoFinishedPathRef.current === item.nasPath) return;
              autoFinishedPathRef.current = item.nasPath;
              handleNaturalItemEndRef.current();
            }}
              onError={() => handleMediaPlaybackError()}
          />
        )}

        {isUploadedOtherFile && (
          <div
            onClick={(e) => e.stopPropagation()}
            className={`relative z-10 mx-4 w-full ${
              isPdfDocumentByExtOrMime || documentPreviewText !== null ? 'max-w-4xl' : 'max-w-lg'
            } max-h-[75dvh] p-5 sm:p-6 rounded-2xl bg-[#121722]/95 border border-slate-700/90 shadow-2xl flex flex-col gap-4`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-amber-400/15 border border-amber-400/40 text-amber-400 flex items-center justify-center shrink-0">
                  <FileText className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h4 className="font-display text-base font-semibold text-white truncate">
                    {item.title}
                  </h4>
                  <p className="text-xs text-slate-400 font-mono truncate tabular-nums">
                    {item.nasPath} {item.fileSize ? `· ${item.fileSize}` : ''}
                    {item.isOfflinePlayback ? ' · Offline auf Gerät' : ''}
                  </p>
                </div>
              </div>
              {effectiveItemMediaUrl && (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {!effectiveItemMediaUrl.startsWith('blob:') && (
                    <button
                      type="button"
                      onClick={() => openNativeExternalPlayer(effectiveItemMediaUrl, mimeHint, item.title)}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Extern öffnen</span>
                    </button>
                  )}
                  <a
                    href={
                      effectiveItemMediaUrl.startsWith('blob:')
                        ? effectiveItemMediaUrl
                        : `${effectiveItemMediaUrl}${effectiveItemMediaUrl.includes('?') ? '&' : '?'}download=1`
                    }
                    download={item.uploadedFileName || item.title}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold transition-colors whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5 text-amber-400" />
                    <span>Datei sichern</span>
                  </a>
                </div>
              )}
            </div>

            {effectiveItemMediaUrl && isPdfDocumentByExtOrMime ? (
              <iframe
                src={effectiveItemMediaUrl}
                title={item.title}
                className="w-full h-[54dvh] rounded-xl border border-slate-700 bg-white"
              />
            ) : documentPreviewLoading ? (
              <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-300">
                <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
                <span>Dokumentvorschau wird geladen…</span>
              </div>
            ) : documentPreviewText !== null ? (
              <pre className="flex-1 min-h-[16rem] max-h-[54dvh] overflow-auto rounded-xl bg-[#0B0E14] border border-slate-800 p-4 font-mono text-xs text-slate-200 whitespace-pre-wrap break-words leading-relaxed">
                {documentPreviewText}
              </pre>
            ) : (
              <div className="rounded-xl bg-[#0B0E14] border border-slate-800 p-4 text-xs text-slate-300 space-y-2">
                {item.synopsis && <p className="leading-relaxed">{item.synopsis}</p>}
                {!effectiveItemMediaUrl && (
                  <p className="text-slate-400">
                    Offline-Metadaten sind auf diesem Gerät gespeichert. Sobald ein NAS-Stream oder
                    eine hochgeladene Dokumentdatei verknüpft ist, wird der Dateiinhalt hier direkt
                    im Player angezeigt.
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {/* Kurzer Kamera-Blitz beim lokalen Screenshot */}
        <div
          aria-hidden="true"
          className={`absolute inset-0 bg-white pointer-events-none transition-opacity duration-150 ${
            shutterFlash ? 'opacity-65' : 'opacity-0'
          }`}
        />

        {/* Dezente Kontrast-Scrims nur wenn Steuerung eingeblendet ist */}
        <div
          aria-hidden="true"
          className={`absolute inset-0 pointer-events-none transition-opacity duration-200 ${
            !isCornerVideoMiniMode && controlsVisible
              ? 'opacity-100'
              : isTv && nativeVideoActive && activeSheet === 'none'
                ? 'hidden'
                : 'opacity-0'
          } bg-gradient-to-b from-black/75 via-transparent to-black/85`}
        />

        {/* Kurze nicht-interaktive Seek-Einblendung beim Spulen mit Pfeiltasten links/rechts */}
        {!isCornerVideoMiniMode && seekIndicator && !controlsVisible && (
          <div
            aria-hidden="true"
            className="absolute bottom-10 left-1/2 -translate-x-1/2 z-20 pointer-events-none px-4 py-2 rounded-xl bg-black/80 border border-amber-400/50 text-white font-mono text-sm sm:text-base font-semibold tabular-nums flex items-center gap-2.5 shadow-xl"
          >
            {seekIndicator.deltaSec >= 0 ? (
              <SkipForward className="w-4 h-4 text-amber-400 shrink-0" />
            ) : (
              <SkipBack className="w-4 h-4 text-amber-400 shrink-0" />
            )}
            <span className="text-amber-300">
              {seekIndicator.deltaSec >= 0 ? `+${seekIndicator.deltaSec}s` : `${seekIndicator.deltaSec}s`}
            </span>
            <span className="text-slate-300">{formatDurationClock(seekIndicator.targetSec)}</span>
          </div>
        )}

        {/* Verstecktes Vorschau-Video für Spul-Thumbnails (auf TV deaktiviert, um Decoder-/Bandbreitenkonflikte zu vermeiden) */}
        {isUploadedVideo &&
          activeMediaUrl &&
          !isTv &&
          !isTranscodingActive &&
          !mseFallbackActive &&
          !nativeVideoActive &&
          !isLocalStoppedForCast && (
            <video
              ref={previewVideoRef}
              src={activeMediaUrl}
              crossOrigin={shouldUseAnonymousCors ? 'anonymous' : undefined}
              muted
              playsInline
              preload="metadata"
              onSeeked={handlePreviewVideoSeeked}
              aria-hidden="true"
              className="hidden pointer-events-none"
            />
          )}

        {/* Untertitel im Bild (lokale/online SRT+VTT Cues mit Offset & Wohnzimmer-Styling) */}
        {!isCornerVideoMiniMode && (selectedSub !== 'Aus' || activeExternalCueText) && (
          <div
            className={`absolute inset-x-0 flex justify-center px-4 sm:px-8 pointer-events-none transition-all duration-200 ${
              controlsVisible ? (isMobile ? 'bottom-44' : 'bottom-36') : 'bottom-8 sm:bottom-12'
            }`}
          >
            <div
              className={`rounded-md text-center max-w-4xl whitespace-pre-line font-medium transition-all ${
                subtitleSize === 'small'
                  ? isTv
                    ? 'text-lg sm:text-xl'
                    : 'text-xs'
                  : subtitleSize === 'large'
                    ? isTv
                      ? 'text-2xl sm:text-3xl'
                      : isMobile
                        ? 'text-sm sm:text-base'
                        : 'text-base sm:text-xl'
                    : subtitleSize === 'xlarge'
                      ? isTv
                        ? 'text-3xl sm:text-4xl'
                        : isMobile
                          ? 'text-base sm:text-lg'
                          : 'text-xl sm:text-2xl'
                      : isTv
                        ? 'text-xl sm:text-2xl'
                        : isMobile
                          ? 'text-xs'
                          : 'text-sm sm:text-base'
              } ${
                subtitleBg === 'none'
                  ? 'px-3 py-1 bg-transparent [text-shadow:0_2px_6px_rgba(0,0,0,0.98)]'
                  : subtitleBg === 'soft'
                    ? 'px-4 py-1.5 bg-black/50 [text-shadow:0_1px_3px_rgba(0,0,0,0.9)]'
                    : subtitleBg === 'box'
                      ? 'px-5 py-2 bg-black/95 border border-white/25 shadow-2xl'
                      : 'px-4 py-1.5 bg-black/80'
              } ${
                subtitleColor === 'amber'
                  ? 'text-amber-300'
                  : subtitleColor === 'cyan'
                    ? 'text-cyan-200'
                    : 'text-white'
              }`}
            >
              {activeExternalCueText
                ? activeExternalCueText
                : externalSubtitleCues.length > 0
                  ? ''
                  : isPlaying
                    ? `[${selectedSub}] Direkte NAS-Wiedergabe · ${item.title}`
                    : `[${selectedSub}] Pausiert`}
            </div>
          </div>
        )}

        {/* Intro überspringen Button (bei Serien im konfigurierbaren Intro-Fenster, Taste I) */}
        {!isCornerVideoMiniMode && showSkipIntroButton && (
          <div
            onClick={(e) => e.stopPropagation()}
            className={`absolute right-4 sm:right-8 z-25 transition-all duration-200 ${
              controlsVisible ? (isMobile ? 'bottom-48' : 'bottom-36') : 'bottom-8 sm:bottom-12'
            }`}
          >
            <button
              type="button"
              onClick={handleSkipIntro}
              aria-label="Intro überspringen (Taste I)"
              className={`${btnMinTouch} ${focusRingClass} px-4 py-2.5 rounded-xl bg-black/90 hover:bg-amber-400 text-amber-300 hover:text-slate-950 border border-amber-400/70 shadow-2xl text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap`}
            >
              <SkipForward className="w-4 h-4 shrink-0" />
              <span>Intro überspringen</span>
              {!isMobile && (
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/10 text-current">
                  Taste I
                </span>
              )}
            </button>
          </div>
        )}

        {/* Nächste Folge Vorschaukarte & Countdown am Abspann */}
        {!isCornerVideoMiniMode && nextEpisodeRemainingSec !== null && (
          <div
            onClick={(e) => e.stopPropagation()}
            className={`absolute right-4 sm:right-8 z-25 w-80 sm:w-96 rounded-2xl ${
              tvPerformanceModeActive ? 'bg-[#0D111A]' : 'bg-[#0D111A]/95 backdrop-blur-md'
            } border border-amber-400/60 overflow-hidden shadow-2xl transition-all duration-200 ${
              controlsVisible ? (isMobile ? 'bottom-48' : 'bottom-36') : 'bottom-8 sm:bottom-12'
            }`}
          >
            <div className="h-1 bg-slate-800 w-full overflow-hidden">
              <div
                className="h-full bg-amber-400 transition-all duration-500"
                style={{
                  width: `${Math.max(
                    4,
                    Math.min(100, Math.round((nextEpisodeRemainingSec / Math.max(1, autoNextWindowSec)) * 100))
                  )}%`,
                }}
              />
            </div>
            <div className="p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-amber-300 font-mono tabular-nums">
                  Nächste Folge in {nextEpisodeRemainingSec}s
                </span>
                <button
                  type="button"
                  onClick={() => setNextEpisodeDismissed(true)}
                  className={`${focusRingClass} px-2 py-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 text-[11px] transition-colors`}
                >
                  Abbrechen
                </button>
              </div>
              <div className="flex items-start gap-3">
                <div className="w-24 aspect-video rounded-xl overflow-hidden bg-slate-900 border border-slate-700/80 shrink-0">
                  <img
                    src={
                      nextSeriesEpisode?.screenshotUrl ||
                      queue[0]?.media.coverUrl ||
                      resolveEffectiveMediaCoverUrl(item)
                    }
                    alt={nextSeriesEpisode?.title || queue[0]?.media.title || item.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-xs font-semibold text-white truncate">
                    {nextSeriesEpisode
                      ? `S${String(nextSeriesEpisode.season).padStart(2, '0')}E${String(nextSeriesEpisode.episode).padStart(2, '0')} · ${nextSeriesEpisode.title}`
                      : queue[0]?.media.currentEpisode
                        ? `S${String(queue[0].media.currentEpisode.season).padStart(2, '0')}E${String(queue[0].media.currentEpisode.episode).padStart(2, '0')} · ${queue[0].media.currentEpisode.title}`
                        : queue[0]?.media.title ?? 'Nächster Titel'}
                  </p>
                  {(nextSeriesEpisode?.summary || queue[0]?.media.synopsis) && (
                    <p className="text-[11px] text-slate-400 line-clamp-2 leading-snug">
                      {nextSeriesEpisode?.summary || queue[0]?.media.synopsis}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleTriggerNextEpisodeNow()}
                className={`${focusRingClass} w-full min-h-[42px] px-3 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors`}
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Jetzt starten</span>
              </button>
            </div>
          </div>
        )}

        {/* Mini-Player Hover-Hinweis & Fortschrittsbalken im Eck-Fenster */}
        {isCornerVideoMiniMode && (
          <>
            <div className="absolute inset-0 pointer-events-none bg-black/0 group-hover:bg-black/35 transition-colors flex items-center justify-center">
              <span className="opacity-0 group-hover:opacity-100 transition-opacity px-2.5 py-1 rounded-lg bg-black/80 border border-white/20 text-[11px] font-medium text-white flex items-center gap-1.5">
                <Maximize2 className="w-3.5 h-3.5 text-amber-400" />
                <span>Vollbild</span>
              </span>
            </div>
            <div className="absolute inset-x-0 bottom-0 h-1 bg-slate-900/80 pointer-events-none">
              <div
                className="h-full bg-amber-400 transition-all duration-300"
                style={{
                  width: `${Math.min(
                    100,
                    Math.round((elapsedActiveSec / Math.max(1, totalActiveSec)) * 100)
                  )}%`,
                }}
              />
            </div>
          </>
        )}

        {/* Obere Player-Leiste (blendet bei Wiedergabe automatisch aus; im Mini-Player ausgeblendet) */}
        <div
          onClick={(e) => e.stopPropagation()}
          className={`absolute top-0 inset-x-0 z-20 transition-all duration-200 ${
            !isCornerVideoMiniMode && controlsVisible
              ? 'opacity-100 translate-y-0'
              : isTv && nativeVideoActive && activeSheet === 'none'
                ? 'hidden'
                : 'opacity-0 -translate-y-3 pointer-events-none'
          } ${
            isTv
              ? 'px-10 pt-8 pb-6'
              : isTouchDevice
                ? 'px-3 sm:px-6 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3'
                : 'px-5 sm:px-7 pt-5 pb-4'
          }`}
        >
          {/* Zeile 1 & 2 oben: Links Status-/Tonspur-Indikatoren, rechts Cast · Qualität · Uhrzeit/Endzeit · X und darunter Icon-Leiste */}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1 pt-0.5">
              <div className="flex flex-wrap items-center gap-2 text-slate-300 text-xs">
                <span
                  title={`Enten Player · ${
                    playerDeviceState.isGoogleTv
                      ? 'Google TV'
                      : playerDeviceState.isAndroidTv
                        ? 'Android TV'
                        : DEVICE_LABELS[deviceMode]
                  }`}
                  aria-label={`Enten Player (${
                    playerDeviceState.isGoogleTv
                      ? 'Google TV'
                      : playerDeviceState.isAndroidTv
                        ? 'Android TV'
                        : DEVICE_LABELS[deviceMode]
                  })`}
                  className="inline-flex items-center justify-center p-1.5 rounded-lg bg-black/70 border border-slate-700/80 shrink-0"
                >
                  <DeviceIcon className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                </span>
                {item.kind !== 'image' && item.kind !== 'other' && activeAudioDisplayLabel && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSheet((prev) =>
                        prev === 'tracks' ? 'none' : totalAudioTrackCount > 1 ? 'tracks' : 'settings'
                      );
                    }}
                    title={
                      totalAudioTrackCount > 1
                        ? `Aktive Tonspur (${activeAudioTrackOrdinal} von ${totalAudioTrackCount}): ${activeAudioDisplayLabel} · Klicken zum Wechseln`
                        : `Vorhandene Tonspur (1 von 1): ${activeAudioDisplayLabel}`
                    }
                    aria-label={`Tonspuren: ${activeAudioTrackOrdinal} von ${totalAudioTrackCount} aktiv, ${activeAudioDisplayLabel}`}
                    className={`${btnMinTouch} ${focusRingClass} inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-black/75 border shrink-0 transition-colors ${
                      totalAudioTrackCount > 1
                        ? 'border-amber-400/55 text-slate-100 hover:bg-slate-900 cursor-pointer'
                        : 'border-slate-700/80 text-slate-200 hover:bg-slate-900/70'
                    }`}
                  >
                    <Volume2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    {totalAudioTrackCount > 0 && (
                      <span className="inline-flex items-center gap-0.5" aria-hidden="true">
                        {unifiedAudioTracks.options.slice(0, 6).map((tr) => (
                          <span
                            key={tr.value}
                            className={`w-1.5 h-1.5 rounded-full ${
                              tr.selected ? 'bg-amber-400' : 'bg-slate-600'
                            }`}
                          />
                        ))}
                      </span>
                    )}
                  </button>
                )}
                {pictureProcessingState.active && pictureProcessingState.shortBadge && (
                  <span
                    title={pictureProcessingState.shortBadge}
                    aria-label={pictureProcessingState.shortBadge}
                    className="inline-flex items-center justify-center p-1.5 rounded-lg bg-amber-400/15 border border-amber-400/40 shrink-0"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-col items-end gap-2 shrink-0 ml-auto">
              {/* Reihe 1 rechts: Cast · Uhrzeit/Endzeit · X */}
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const nextOpen = activeSheet !== 'cast';
                    setActiveSheet(nextOpen ? 'cast' : 'none');
                    if (nextOpen && !isCastConnected) {
                      setCastMessage(null);
                      if (
                        castSnapshot.mode === 'google_cast_sdk' &&
                        !castSnapshot.isEmbeddedFrame
                      ) {
                        void handleConnectChromecast();
                      }
                    }
                  }}
                  aria-expanded={activeSheet === 'cast'}
                  aria-label={isCastConnected ? `Cast aktiv: ${castSnapshot.deviceName || 'Chromecast'}` : 'Chromecast-Übertragung'}
                  title={isCastConnected ? `Cast aktiv: ${castSnapshot.deviceName || 'Chromecast'}` : 'Chromecast-Übertragung'}
                  className={`${btnMinTouch} ${focusRingClass} p-2.5 rounded-xl border flex items-center justify-center transition-colors ${
                    isCastConnected
                      ? 'bg-amber-400 border-amber-300 text-slate-950'
                      : activeSheet === 'cast'
                        ? 'bg-slate-900 border-amber-400/70 text-amber-300'
                        : 'bg-black/70 hover:bg-slate-900 border-slate-700/90 text-slate-100'
                  }`}
                >
                  <Cast className={isTv ? 'w-5 h-5' : 'w-4 h-4'} />
                </button>

                {(!isTv || !nativeVideoActive || controlsVisible) && (
                  <LiveClockBadge
                    variant="player"
                    sizeMode={isTv ? 'tv' : isMobile ? 'mobile' : 'default'}
                    remainingSeconds={remainingRealSec}
                  />
                )}

                {!isTv && !isNativeAndroidShell() && isBrowserFullscreenSupported() && (
                  <button
                    type="button"
                    onClick={() => {
                      if (isBrowserFullscreenActive()) {
                        userExitedBrowserFullscreenRef.current = true;
                        void exitBrowserImmersiveFullscreen();
                      } else {
                        userExitedBrowserFullscreenRef.current = false;
                        void requestBrowserImmersiveFullscreen(playerDialogRef.current ?? undefined);
                      }
                    }}
                    aria-label={
                      browserFullscreenActive ? 'Vollbild beenden' : 'Vollbild aktivieren'
                    }
                    title={
                      browserFullscreenActive ? 'Vollbild beenden' : 'Vollbild aktivieren'
                    }
                    className={`${btnMinTouch} ${focusRingClass} p-2.5 rounded-xl border flex items-center justify-center transition-colors ${
                      browserFullscreenActive
                        ? 'bg-amber-400/20 border-amber-400/60 text-amber-300 hover:bg-amber-400/30'
                        : 'bg-black/70 hover:bg-slate-900 border-slate-700/90 text-slate-100'
                    }`}
                  >
                    {browserFullscreenActive ? (
                      <Minimize2 className="w-4 h-4" />
                    ) : (
                      <Maximize2 className="w-4 h-4" />
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleClosePlayer}
                  aria-label="Player schließen"
                  title="Player schließen"
                  className={`${btnMinTouch} ${focusRingClass} p-2.5 rounded-xl bg-black/70 hover:bg-slate-900 text-slate-100 border border-slate-700/90 flex items-center justify-center transition-colors`}
                >
                  <X className={isTv ? 'w-6 h-6' : 'w-5 h-5'} />
                </button>
              </div>

              {/* Reihe 2 rechts direkt unterhalb von Cast/Uhr/X: Benutzerdefinierte Icons + Videoqualität */}
              {(() => {
                const topRow2Ids = normalizePlayerTopRow2(localPreferences.playerTopRow2);
                const topRow2IconsOnly =
                  normalizePlayerTopRow2DisplayMode(
                    localPreferences.playerTopRow2DisplayMode
                  ) === 'icons_only';
                const topRow2Nodes = topRow2Ids
                  .map((id) => renderToolbarToolButton(id, topRow2IconsOnly, 'top2'))
                  .filter(Boolean);
                const showQualityBadge = Boolean(
                  isVideoHeaderContext && videoQualitySummary.tierLabel
                );
                if (topRow2Nodes.length === 0 && !showQualityBadge) {
                  return null;
                }
                return (
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {topRow2Nodes}
                    {showQualityBadge && videoQualitySummary.tierLabel && (
                      <span
                        title={
                          videoQualitySummary.dimensionsLabel
                            ? videoQualitySummary.nextUpscaleTier
                              ? `Original: ${videoQualitySummary.tierLabel} (${videoQualitySummary.dimensionsLabel}) → Upscaling: ${videoQualitySummary.nextUpscaleTier}`
                              : `Videoqualität: ${videoQualitySummary.tierLabel} (${videoQualitySummary.dimensionsLabel})`
                            : videoQualitySummary.nextUpscaleTier
                              ? `Original: ${videoQualitySummary.tierLabel} → Upscaling: ${videoQualitySummary.nextUpscaleTier}`
                              : `Videoqualität: ${videoQualitySummary.tierLabel}`
                        }
                        aria-label={
                          videoQualitySummary.nextUpscaleTier
                            ? `Videoqualität: ${videoQualitySummary.tierLabel} auf ${videoQualitySummary.nextUpscaleTier}`
                            : `Videoqualität: ${videoQualitySummary.tierLabel}`
                        }
                        className={`inline-flex items-center gap-1.5 rounded-xl bg-black/80 border border-slate-600/90 font-mono font-semibold text-white tabular-nums shrink-0 shadow-lg ${
                          isTv ? 'px-3 py-1.5 text-sm' : 'px-2.5 py-1 text-xs'
                        }`}
                      >
                        <span>{videoQualitySummary.tierLabel}</span>
                        {videoQualitySummary.nextUpscaleTier && (
                          <span className="text-amber-300">
                            → {videoQualitySummary.nextUpscaleTier}
                          </span>
                        )}
                      </span>
                    )}
                  </div>
                );
              })()}
            </div>
          </div>

          {/* Kompakte Status-Hinweise oben (nur bei aktiven Ereignissen wie Offline, Remux, Screenshot oder Cast) */}
          {(item.isOfflinePlayback ||
            isTranscodingActive ||
            mseFallbackActive ||
            mseWarningNotice ||
            screenshotNotice ||
            screenshotError ||
            isCastConnected) && (
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              {item.isOfflinePlayback && (
                <div
                  role="status"
                  title="Offline vom Gerät"
                  aria-label="Offline vom Gerät"
                  className="p-2 rounded-lg bg-emerald-950/90 border border-emerald-700/70 flex items-center justify-center"
                >
                  <Download className="w-4 h-4 text-emerald-400 shrink-0" />
                </div>
              )}
              {mseFallbackActive && !realMediaFallback && (
                <div
                  role="status"
                  title={mseWarningNotice || 'MP4-MSE-Remux aktiv'}
                  aria-label={mseWarningNotice || 'MP4-MSE-Remux aktiv'}
                  className="p-2 rounded-lg bg-black/80 border border-amber-400/50 flex items-center justify-center"
                >
                  <RefreshCw className="w-4 h-4 text-amber-400 shrink-0" />
                </div>
              )}
              {isTranscodingActive && !realMediaFallback && (
                <div
                  role="status"
                  title="Kompatibilitäts-Stream aktiv"
                  aria-label="Kompatibilitäts-Stream aktiv"
                  className="p-2 rounded-lg bg-black/80 border border-amber-400/50 flex items-center justify-center"
                >
                  <RefreshCw className="w-4 h-4 text-amber-400 shrink-0" />
                </div>
              )}
              {screenshotNotice && (
                <div
                  role="status"
                  title={screenshotNotice}
                  aria-label={screenshotNotice}
                  className="p-2 rounded-lg bg-emerald-950/90 border border-emerald-700/70 flex items-center justify-center"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                </div>
              )}
              {screenshotError && (
                <div
                  role="alert"
                  title={screenshotError}
                  aria-label={screenshotError}
                  className="p-2 rounded-lg bg-rose-950/90 border border-rose-700/70 flex items-center justify-center"
                >
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                </div>
              )}
              {isCastConnected && (
                <div
                  title={`Cast aktiv: ${castSnapshot.deviceName ?? 'Chromecast-Empfänger'}`}
                  aria-label={`Cast aktiv: ${castSnapshot.deviceName ?? 'Chromecast-Empfänger'}`}
                  className="p-2 rounded-lg bg-black/80 border border-amber-400/50 flex items-center justify-center"
                >
                  <Tv className="w-4 h-4 text-amber-400 shrink-0" />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Untere Player-Steuerung (blendet bei Wiedergabe automatisch aus) */}
        <div
          onClick={(e) => e.stopPropagation()}
          className={`absolute bottom-0 inset-x-0 z-20 transition-all duration-200 ${
            !isCornerVideoMiniMode && controlsVisible
              ? 'opacity-100 translate-y-0'
              : isTv && nativeVideoActive && activeSheet === 'none'
                ? 'hidden'
                : 'opacity-0 translate-y-3 pointer-events-none'
          } ${
            isTv
              ? 'px-10 pb-8 pt-6 space-y-4'
              : isTouchDevice
                ? 'px-3 sm:px-6 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 space-y-3'
                : 'px-5 sm:px-7 pb-5 pt-4 space-y-3'
          }`}
        >
          {/* Titel (Film, Serie, Musik oder Dateiname) & Fortschrittsbalken */}
          <div className="space-y-1.5">
            <div className="min-w-0">
              <h3
                className={`font-display font-bold text-white truncate drop-shadow-sm ${
                  isTv ? 'text-xl lg:text-2xl' : isMobile ? 'text-sm' : 'text-base sm:text-lg'
                }`}
              >
                {playerBarTitle}
              </h3>
              {playerBarSubtitle && (
                <p
                  className={`text-slate-300 truncate ${
                    isTv ? 'text-sm mt-0.5' : 'text-[11px] sm:text-xs'
                  }`}
                >
                  {playerBarSubtitle}
                </p>
              )}
            </div>
            {hasRealTimeMedia && castScrubberDurationSec > 0 ? (
              <>
                <div
                  className="relative py-1.5"
                  onMouseMove={(e) =>
                    handleSeekbarHoverMove(e.clientX, e.currentTarget, castScrubberDurationSec)
                  }
                  onMouseLeave={() => {
                    if (previewSeekTimerRef.current !== null) {
                      window.clearTimeout(previewSeekTimerRef.current);
                      previewSeekTimerRef.current = null;
                    }
                    setSeekPreview(null);
                  }}
                  onTouchMove={(e) => {
                    const touch = e.touches[0];
                    if (touch) {
                      handleSeekbarHoverMove(
                        touch.clientX,
                        e.currentTarget,
                        castScrubberDurationSec
                      );
                    }
                  }}
                  onTouchEnd={() => {
                    if (previewSeekTimerRef.current !== null) {
                      window.clearTimeout(previewSeekTimerRef.current);
                      previewSeekTimerRef.current = null;
                    }
                    setSeekPreview(null);
                  }}
                >
                  {seekPreview && item.kind !== 'music' && (
                    <div
                      aria-hidden="true"
                      style={{ left: `${Math.max(10, Math.min(90, seekPreview.pct))}%` }}
                      className="absolute bottom-full mb-3 -translate-x-1/2 z-30 pointer-events-none w-44 sm:w-48 rounded-xl bg-[#0D111A]/95 border border-amber-400/60 shadow-2xl overflow-hidden"
                    >
                      <div className="aspect-video bg-slate-900 relative overflow-hidden">
                        <img
                          src={seekPreview.thumbUrl || resolveEffectiveMediaCoverUrl(item)}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/85 font-mono text-[11px] font-bold text-amber-300 tabular-nums">
                          {formatDurationClock(seekPreview.hoverSec)}
                        </span>
                      </div>
                      {seekPreview.chapterLabel && (
                        <p className="px-2 py-1 text-[10px] font-medium text-slate-200 truncate bg-[#0B0E14]">
                          {seekPreview.chapterLabel}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Kapitel- & Lesezeichen-Marker auf der Zeitleiste */}
                  {(fileChapters.length > 0 || sceneBookmarks.length > 0) && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 h-3"
                    >
                      {fileChapters.map((ch) => {
                        const pct = Math.max(
                          0,
                          Math.min(100, (ch.startSec / Math.max(1, castScrubberDurationSec)) * 100)
                        );
                        return (
                          <span
                            key={ch.id}
                            style={{ left: `${pct}%` }}
                            className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-1.5 h-3 rounded-full bg-amber-300/80"
                          />
                        );
                      })}
                      {sceneBookmarks.map((bm) => {
                        const pct = Math.max(
                          0,
                          Math.min(100, (bm.timeSec / Math.max(1, castScrubberDurationSec)) * 100)
                        );
                        return (
                          <span
                            key={bm.id}
                            style={{ left: `${pct}%` }}
                            className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2 h-3.5 rounded-full bg-cyan-400 border border-slate-950"
                          />
                        );
                      })}
                    </div>
                  )}

                  <input
                    type="range"
                    min={0}
                    max={castScrubberDurationSec}
                    value={Math.min(realMediaSec, castScrubberDurationSec)}
                    onChange={(e) => {
                      const nextSec = Number(e.target.value);
                      handleSeekAbsolute(nextSec, false);
                      wakeControls();
                    }}
                    onMouseUp={() => {
                      const committed = handleSeekAbsolute(realMediaSec, true);
                      if (isCastConnected) syncChromecastPlayback('seek', committed, true);
                      void handleSaveProgress(Math.floor(committed / 60));
                    }}
                    onTouchEnd={() => {
                      const committed = handleSeekAbsolute(realMediaSec, true);
                      if (isCastConnected) syncChromecastPlayback('seek', committed, true);
                      void handleSaveProgress(Math.floor(committed / 60));
                    }}
                    className={`relative z-10 w-full accent-amber-400 cursor-pointer ${isTv ? 'h-2.5' : 'h-1.5'}`}
                    aria-label="Wiedergabeposition"
                  />
                </div>
                <div
                  className={`flex flex-wrap items-center justify-between gap-2 font-mono tabular-nums text-slate-300 ${
                    isTv ? 'text-sm' : 'text-xs'
                  }`}
                >
                  <span>{formatDurationClock(realMediaSec)}</span>
                  <div className="flex items-center gap-3 ml-auto">
                    {syncing && <span className="text-amber-300">Synchronisiere…</span>}
                    <span>
                      {formatDurationClock(castScrubberDurationSec)} (
                      {Math.min(
                        100,
                        Math.round((realMediaSec / Math.max(1, castScrubberDurationSec)) * 100)
                      )}
                      %)
                    </span>
                  </div>
                </div>
              </>
            ) : hasRealTimeMedia ? (
              <div
                className={`flex flex-wrap items-center justify-between gap-2 font-mono tabular-nums text-slate-300 ${
                  isTv ? 'text-sm' : 'text-xs'
                }`}
              >
                <span>
                  {formatDurationClock(realMediaSec)} ·{' '}
                  {isTranscodingActive ? 'Live-Transkodierung' : 'Direktstream'}
                </span>
                {syncing && <span className="text-amber-300">Synchronisiere…</span>}
              </div>
            ) : (
              <>
                <div
                  className="relative py-1.5"
                  onMouseMove={(e) =>
                    handleSeekbarHoverMove(e.clientX, e.currentTarget, totalSimulatedSec)
                  }
                  onMouseLeave={() => setSeekPreview(null)}
                >
                  {seekPreview && item.kind !== 'music' && (
                    <div
                      aria-hidden="true"
                      style={{ left: `${Math.max(10, Math.min(90, seekPreview.pct))}%` }}
                      className="absolute bottom-full mb-3 -translate-x-1/2 z-30 pointer-events-none w-44 sm:w-48 rounded-xl bg-[#0D111A]/95 border border-amber-400/60 shadow-2xl overflow-hidden"
                    >
                      <div className="aspect-video bg-slate-900 relative overflow-hidden">
                        <img
                          src={resolveEffectiveMediaCoverUrl(item)}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/85 font-mono text-[11px] font-bold text-amber-300 tabular-nums">
                          {formatDurationClock(seekPreview.hoverSec)}
                        </span>
                      </div>
                      {seekPreview.chapterLabel && (
                        <p className="px-2 py-1 text-[10px] font-medium text-slate-200 truncate bg-[#0B0E14]">
                          {seekPreview.chapterLabel}
                        </p>
                      )}
                    </div>
                  )}
                  <input
                    type="range"
                    min={0}
                    max={totalSimulatedSec}
                    value={Math.min(simulatedSec, totalSimulatedSec)}
                    onChange={(e) => {
                      const nextSec = Number(e.target.value);
                      setSimulatedSec(nextSec);
                      setCurrentMin(Math.floor(nextSec / 60));
                      wakeControls();
                    }}
                    onMouseUp={() => {
                      if (isCastConnected) syncChromecastPlayback('seek', simulatedSec, true);
                      void handleSaveProgress(Math.floor(simulatedSec / 60));
                    }}
                    onTouchEnd={() => {
                      if (isCastConnected) syncChromecastPlayback('seek', simulatedSec, true);
                      void handleSaveProgress(Math.floor(simulatedSec / 60));
                    }}
                    className={`relative z-10 w-full accent-amber-400 cursor-pointer ${isTv ? 'h-2.5' : 'h-1.5'}`}
                    aria-label="Wiedergabeposition"
                  />
                </div>
                <div
                  className={`flex flex-wrap items-center justify-between gap-2 font-mono tabular-nums text-slate-300 ${
                    isTv ? 'text-sm' : 'text-xs'
                  }`}
                >
                  <span>{formatDurationClock(simulatedSec)}</span>
                  <div className="flex items-center gap-3 ml-auto">
                    {syncing && <span className="text-amber-300">Synchronisiere…</span>}
                    <span>
                      {formatDurationClock(totalSimulatedSec)} ({progressPct}%)
                    </span>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Haupt-Steuerungsleiste: ganz links Abschließen, mittig Transport-Kapsel mit rundem Play-Button, ganz rechts Nächster + konfigurierbare untere Leiste */}
          <div className="space-y-3 pt-1">
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4">
              {/* Ganz links: Abschließen (für alle abspielbaren Titel) + optional Vorheriger */}
              <div className="flex items-center justify-start gap-2 min-w-0">
                {item.kind !== 'image' && item.kind !== 'other' && (
                  <button
                    type="button"
                    disabled={syncing}
                    onClick={() =>
                      void handleSaveProgress(
                        Math.max(0, Math.round(item.totalDurationMinutes || currentMin)),
                        true
                      )
                    }
                    aria-label={
                      item.kind === 'series' ? 'Folge abschließen' : 'Als abgeschlossen markieren'
                    }
                    title={
                      item.kind === 'series' ? 'Folge abschließen' : 'Als abgeschlossen markieren'
                    }
                    className={`${btnMinTouch} ${focusRingClass} ${
                      isTv ? 'px-4 py-2.5 text-sm' : 'px-3 py-2 text-xs'
                    } rounded-xl bg-black/75 hover:bg-amber-400 text-slate-100 hover:text-slate-950 border border-slate-700 hover:border-amber-300 font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap`}
                  >
                    <CheckCircle2 className={`${isTv ? 'w-5 h-5' : 'w-4 h-4'} shrink-0`} />
                    <span className="hidden sm:inline">Abschließen</span>
                  </button>
                )}
                {canPlayPrevious && onPlayPrevious && (
                  <button
                    type="button"
                    disabled={syncing}
                    onClick={onPlayPrevious}
                    aria-label="Vorheriger Titel"
                    title="Vorheriger Titel"
                    className={`${btnMinTouch} ${focusRingClass} px-3 py-2 rounded-xl bg-black/75 hover:bg-slate-900 text-slate-100 border border-slate-700 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap`}
                  >
                    <SkipBack className={isTv ? 'w-5 h-5' : 'w-4 h-4'} />
                    <span className="hidden md:inline">Vorheriger</span>
                  </button>
                )}
              </div>

              {/* Mitte: Graue Transport-Kapsel mit -30s · größerem rundem gelben Play-Pfeil (ohne Text) · +30s */}
              <div className="flex items-center justify-center">
                <div
                  className={`inline-flex items-center gap-1.5 sm:gap-2.5 px-2.5 sm:px-4 py-1.5 rounded-full ${
                    tvPerformanceModeActive
                      ? 'bg-slate-900/95'
                      : 'bg-slate-800/80 backdrop-blur-md'
                  } border border-white/15 shadow-2xl`}
                >
                  {item.kind !== 'image' ? (
                    <button
                      type="button"
                      disabled={syncing}
                      onClick={() => handleSeekRelative(-seekBackwardSec)}
                      aria-label={`${formatSeekAria(seekBackwardSec)} zurück`}
                      title={`${formatSeekAria(seekBackwardSec)} zurückspulen`}
                      className={`${btnMinTouch} ${focusRingClass} ${
                        isTv ? 'px-4 py-2 text-sm' : 'px-3 py-1.5 text-xs'
                      } rounded-full hover:bg-white/10 text-slate-100 font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap`}
                    >
                      <SkipBack className={isTv ? 'w-5 h-5' : 'w-4 h-4'} />
                      <span className="tabular-nums">-{formatSeekBadge(seekBackwardSec)}</span>
                    </button>
                  ) : null}

                  <button
                    ref={playPauseBtnRef}
                    type="button"
                    onClick={handleTogglePlayPause}
                    aria-label={
                      item.kind === 'image'
                        ? isPlaying
                          ? 'Diashow pausieren'
                          : 'Diashow starten'
                        : isPlaying
                          ? 'Pause'
                          : 'Abspielen'
                    }
                    title={
                      item.kind === 'image'
                        ? isPlaying
                          ? 'Diashow pausieren'
                          : 'Diashow starten'
                        : isPlaying
                          ? 'Pause'
                          : 'Abspielen'
                    }
                    className={`${focusRingClass} ${
                      isTv
                        ? 'w-[70px] h-[70px] -my-3.5'
                        : 'w-14 h-14 sm:w-[60px] sm:h-[60px] -my-2.5'
                    } rounded-full bg-amber-400 hover:bg-amber-300 text-slate-950 shadow-[0_0_26px_rgba(251,191,36,0.55)] border-2 border-amber-200/80 flex items-center justify-center transition-transform hover:scale-105 active:scale-95 shrink-0`}
                  >
                    {isPlaying ? (
                      <Pause className={isTv ? 'w-7 h-7 fill-current' : 'w-6 h-6 fill-current'} />
                    ) : (
                      <Play className={`${isTv ? 'w-7 h-7' : 'w-6 h-6'} fill-current ml-0.5`} />
                    )}
                  </button>

                  {item.kind !== 'image' ? (
                    <button
                      type="button"
                      disabled={syncing}
                      onClick={() => handleSeekRelative(seekForwardSec)}
                      aria-label={`${formatSeekAria(seekForwardSec)} vorspulen`}
                      title={`${formatSeekAria(seekForwardSec)} vorspulen`}
                      className={`${btnMinTouch} ${focusRingClass} ${
                        isTv ? 'px-4 py-2 text-sm' : 'px-3 py-1.5 text-xs'
                      } rounded-full hover:bg-white/10 text-slate-100 font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap`}
                    >
                      <span className="tabular-nums">+{formatSeekBadge(seekForwardSec)}</span>
                      <SkipForward className={isTv ? 'w-5 h-5' : 'w-4 h-4'} />
                    </button>
                  ) : null}
                </div>
              </div>

              {/* Rechts: Nächster (Warteschlange, Wiederholung, nächste Folge oder nächster Film / Video / Datei) */}
              <div className="flex items-center justify-end gap-2 min-w-0">
                {(queue.length > 0 ||
                  repeatMode === 'all' ||
                  (item.kind === 'series' && Boolean(nextSeriesEpisode)) ||
                  (item.kind === 'music' && endlessMixEnabled && repeatMode === 'off') ||
                  Boolean(nextLibrarySibling && onPlayLibraryItem)) && (
                  <button
                    type="button"
                    disabled={syncing}
                    onClick={() => void handleAdvanceToNext()}
                    aria-label={
                      queue.length > 0
                        ? `Nächster: ${queue[0].media.title}`
                        : item.kind === 'series' && nextSeriesEpisode
                          ? `Nächster: S${String(nextSeriesEpisode.season).padStart(2, '0')}E${String(nextSeriesEpisode.episode).padStart(2, '0')} ${nextSeriesEpisode.title}`
                          : nextLibrarySibling
                            ? `Nächster: ${nextLibrarySibling.title}`
                            : 'Nächster'
                    }
                    title={
                      queue.length > 0
                        ? `Nächster: ${queue[0].media.title}`
                        : item.kind === 'series' && nextSeriesEpisode
                          ? `Nächste Folge: S${String(nextSeriesEpisode.season).padStart(2, '0')}E${String(nextSeriesEpisode.episode).padStart(2, '0')} · ${nextSeriesEpisode.title}`
                          : nextLibrarySibling
                            ? `Nächster: ${nextLibrarySibling.title}`
                            : 'Nächster'
                    }
                    className={`${btnMinTouch} ${focusRingClass} ${
                      isTv ? 'px-4 py-2.5 text-sm' : 'px-3 py-2 text-xs'
                    } rounded-xl bg-black/75 hover:bg-amber-400 text-slate-100 hover:text-slate-950 border border-slate-700 hover:border-amber-300 font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap`}
                  >
                    <span className="hidden sm:inline">Nächster</span>
                    <SkipForward className={isTv ? 'w-5 h-5' : 'w-4 h-4'} />
                  </button>
                )}
              </div>
            </div>

            {/* Untere Fußzeile: Im Profil per Drag & Drop konfigurierbar (Unten links & Unten rechts) */}
            {(() => {
              const bottomBarLayout = normalizePlayerBottomBarLayout(
                localPreferences.playerBottomBarLeft,
                localPreferences.playerBottomBarRight
              );
              const bottomBarIconsOnly =
                normalizePlayerBottomBarDisplayMode(
                  localPreferences.playerBottomBarDisplayMode
                ) === 'icons_only';

              const leftNodes = bottomBarLayout.left
                .map((id) => renderToolbarToolButton(id, bottomBarIconsOnly, 'bottom-left'))
                .filter(Boolean);
              const rightNodes = bottomBarLayout.right
                .map((id) => renderToolbarToolButton(id, bottomBarIconsOnly, 'bottom-right'))
                .filter(Boolean);

              if (leftNodes.length === 0 && rightNodes.length === 0) {
                return null;
              }

              return (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">{leftNodes}</div>
                  <div className="flex flex-wrap items-center gap-2 ml-auto">{rightNodes}</div>
                </div>
              );
            })()}
          </div>
        </div>

        {/* Slide-Up Sheet / Drawer für Optionen, Einstellungen, Warteschlange, Chromecast oder Ton/Untertitel */}
        {!isCornerVideoMiniMode && activeSheet !== 'none' && (
          <div
            ref={activeSheetRef}
            onClick={(e) => e.stopPropagation()}
            className={`absolute inset-x-0 bottom-0 z-30 ${
              tvPerformanceModeActive ? 'bg-[#0D111A]' : 'bg-[#0D111A]/95 backdrop-blur-md'
            } border-t border-slate-800 shadow-2xl max-h-[75dvh] overflow-y-auto ${
              isTouchDevice ? 'rounded-t-3xl p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]' : isTv ? 'px-8 py-6 pb-8' : 'p-6'
            }`}
          >
            {isTouchDevice && (
              <div className="w-10 h-1.5 bg-slate-700 rounded-full mx-auto mb-3" />
            )}

            <div className="max-w-4xl mx-auto space-y-4">
              {/* Sheet Header */}
              <div className="flex items-center justify-between gap-3">
                <h4 className="font-display text-sm sm:text-base font-semibold text-white">
                  {activeSheet === 'options'
                    ? 'Optionen & weitere Werkzeuge'
                    : activeSheet === 'settings'
                      ? 'Einstellung Enten Player'
                      : activeSheet === 'cast'
                        ? 'Google Chromecast / Cast-Gerät'
                        : activeSheet === 'tracks'
                          ? 'Tonspur, Untertitel, Offset & Folge'
                          : activeSheet === 'equalizer'
                            ? 'Audio-Equalizer & Klangprofile'
                            : activeSheet === 'sleep'
                              ? 'Sleep-Timer (Einschlaf-Modus)'
                              : activeSheet === 'exif'
                                ? 'EXIF-Fotoinformationen & Bildsteuerung'
                                : activeSheet === 'lyrics'
                                  ? `Liedtexte · ${musicTrackMeta.trackTitle || item.title}`
                                  : activeSheet === 'watch_together'
                                    ? 'Watch Together · Heimnetz-Synchronisation'
                                    : activeSheet === 'handover'
                                      ? 'Nahtlose Geräte-Übergabe'
                                      : activeSheet === 'chapters'
                                        ? 'Kapitelmarken & eigene Szenen-Lesezeichen'
                                        : `Wiedergabe-Warteschlange (${queue.length})`}
                </h4>
                <div className="flex items-center gap-2">
                  {activeSheet !== 'options' && activeSheet !== 'cast' && (
                    <button
                      type="button"
                      onClick={() => setActiveSheet('options')}
                      className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#121722] hover:bg-slate-800 border border-slate-700 text-xs text-amber-300 flex items-center justify-center gap-1.5"
                    >
                      <Settings className="w-3.5 h-3.5" />
                      <span>Optionen</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveSheet('none')}
                    aria-label="Menü schließen"
                    className="min-h-[40px] min-w-[40px] px-3 py-1.5 rounded-lg bg-[#121722] border border-slate-700 text-xs text-slate-200 hover:text-white flex items-center justify-center gap-1"
                  >
                    <X className="w-4 h-4" />
                    <span>Schließen</span>
                  </button>
                </div>
              </div>

              {/* Zentrales Optionen-Menü mit allen weiteren Player-Werkzeugen */}
              {activeSheet === 'options' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                    {item.kind !== 'image' && item.kind !== 'other' && onToggleMinimize && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveSheet('none');
                          onToggleMinimize();
                        }}
                        className={`${focusRingClass} p-3 rounded-xl bg-[#121722] hover:bg-slate-800 border border-slate-800 hover:border-amber-400/50 text-left flex items-center gap-2.5 transition-colors`}
                      >
                        <Minimize2 className="w-4 h-4 text-amber-400 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">Mini-Player</p>
                          <p className="text-[11px] text-slate-400 truncate">Beim Stöbern weiter</p>
                        </div>
                      </button>
                    )}

                    {item.kind !== 'image' && item.kind !== 'other' && onSendHandover && (
                      <button
                        type="button"
                        onClick={() => {
                          setHandoverFeedback(null);
                          setHandoverError(null);
                          setActiveSheet('handover');
                        }}
                        className={`${focusRingClass} p-3 rounded-xl bg-[#121722] hover:bg-slate-800 border ${
                          handoverDevices.filter((d) => d.deviceId !== myDeviceId).length > 0
                            ? 'border-sky-400/50'
                            : 'border-slate-800'
                        } text-left flex items-center gap-2.5 transition-colors`}
                      >
                        <MonitorSmartphone className="w-4 h-4 text-sky-400 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">Weiterführen</p>
                          <p className="text-[11px] text-slate-400 truncate">
                            {handoverDevices.filter((d) => d.deviceId !== myDeviceId).length > 0
                              ? `${handoverDevices.filter((d) => d.deviceId !== myDeviceId).length} Gerät(e) online`
                              : 'Auf TV / Tablet / Handy'}
                          </p>
                        </div>
                      </button>
                    )}

                    {item.kind !== 'image' && item.kind !== 'other' && (
                      <button
                        type="button"
                        onClick={() => setActiveSheet('watch_together')}
                        className={`${focusRingClass} p-3 rounded-xl bg-[#121722] hover:bg-slate-800 border ${
                          wtRoom ? 'border-emerald-400/60' : 'border-slate-800'
                        } text-left flex items-center gap-2.5 transition-colors`}
                      >
                        <Users className="w-4 h-4 text-emerald-400 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">Watch Together</p>
                          <p className="text-[11px] text-slate-400 truncate">
                            {wtRoom ? `${wtRoom.participants.length} synchron` : 'Heimnetz-Sync'}
                          </p>
                        </div>
                      </button>
                    )}

                    {(item.kind === 'movie' || item.kind === 'series' || item.kind === 'video') && (
                      <>
                        <button
                          type="button"
                          onClick={() => setActiveSheet('chapters')}
                          className={`${focusRingClass} p-3 rounded-xl bg-[#121722] hover:bg-slate-800 border border-slate-800 hover:border-amber-400/50 text-left flex items-center gap-2.5 transition-colors`}
                        >
                          <ListTree className="w-4 h-4 text-amber-400 shrink-0" />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-white truncate">Kapitel</p>
                            <p className="text-[11px] text-slate-400 truncate">
                              {fileChapters.length + sceneBookmarks.length > 0
                                ? `${fileChapters.length + sceneBookmarks.length} Marken`
                                : 'Kapitel & Szenen'}
                            </p>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setActiveSheet('none');
                            void handleAddSceneBookmark();
                          }}
                          className={`${focusRingClass} p-3 rounded-xl bg-[#121722] hover:bg-slate-800 border border-slate-800 hover:border-cyan-400/50 text-left flex items-center gap-2.5 transition-colors`}
                        >
                          <BookmarkPlus className="w-4 h-4 text-cyan-400 shrink-0" />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-white truncate">Szene merken</p>
                            <p className="text-[11px] text-slate-400 truncate">Lesezeichen setzen</p>
                          </div>
                        </button>
                      </>
                    )}

                    {item.kind !== 'image' && item.kind !== 'other' && (
                      <button
                        type="button"
                        onClick={() => setActiveSheet('equalizer')}
                        className={`${focusRingClass} p-3 rounded-xl bg-[#121722] hover:bg-slate-800 border ${
                          isEqualizerActive ? 'border-amber-400/60' : 'border-slate-800'
                        } text-left flex items-center gap-2.5 transition-colors`}
                      >
                        <AudioLines className="w-4 h-4 text-amber-400 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">Stimmen &amp; EQ</p>
                          <p className="text-[11px] text-slate-400 truncate">
                            {nightMode !== 'off'
                              ? NIGHT_MODE_PRESETS.find((n) => n.id === nightMode)?.shortLabel
                              : activeEqualizerMeta.label}
                          </p>
                        </div>
                      </button>
                    )}

                    {(item.kind === 'music' || isUploadedAudio) && (
                      <button
                        type="button"
                        onClick={() => setActiveSheet('lyrics')}
                        className={`${focusRingClass} p-3 rounded-xl bg-[#121722] hover:bg-slate-800 border border-slate-800 hover:border-amber-400/50 text-left flex items-center gap-2.5 transition-colors`}
                      >
                        <Mic2 className="w-4 h-4 text-amber-400 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">Liedtexte</p>
                          <p className="text-[11px] text-slate-400 truncate">
                            {lyricsData && lyricsData.format !== 'none' ? 'Text verfügbar' : 'Anzeigen / laden'}
                          </p>
                        </div>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setActiveSheet('queue')}
                      className={`${focusRingClass} p-3 rounded-xl bg-[#121722] hover:bg-slate-800 border border-slate-800 hover:border-amber-400/50 text-left flex items-center gap-2.5 transition-colors`}
                    >
                      <ListVideo className="w-4 h-4 text-amber-400 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">Warteschlange</p>
                        <p className="text-[11px] text-slate-400 truncate tabular-nums">
                          {queue.length} {queue.length === 1 ? 'Titel' : 'Titel'}
                        </p>
                      </div>
                    </button>

                    {canUsePip && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveSheet('none');
                          void handleEnterPip();
                        }}
                        className={`${focusRingClass} p-3 rounded-xl bg-[#121722] hover:bg-slate-800 border ${
                          isInNativePip || isInWebPip ? 'border-amber-400/60' : 'border-slate-800'
                        } text-left flex items-center gap-2.5 transition-colors`}
                      >
                        <PictureInPicture2 className="w-4 h-4 text-amber-400 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">Bild-in-Bild</p>
                          <p className="text-[11px] text-slate-400 truncate">PiP-Fenster</p>
                        </div>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setActiveSheet('sleep')}
                      className={`${focusRingClass} p-3 rounded-xl bg-[#121722] hover:bg-slate-800 border ${
                        sleepTimerMode !== 'off' ? 'border-indigo-400/60' : 'border-slate-800'
                      } text-left flex items-center gap-2.5 transition-colors`}
                    >
                      <Moon className="w-4 h-4 text-indigo-300 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">Sleep-Timer</p>
                        <p className="text-[11px] text-slate-400 truncate tabular-nums">
                          <SleepTimerCountdownText
                            mode={sleepTimerMode}
                            endMs={sleepTimerEndMs}
                            targetLabel={sleepTargetTimeLabel}
                            variant="tile"
                          />
                        </p>
                      </div>
                    </button>

                    {onToggleShuffle && (
                      <button
                        type="button"
                        onClick={onToggleShuffle}
                        className={`${focusRingClass} p-3 rounded-xl bg-[#121722] hover:bg-slate-800 border ${
                          shuffleEnabled ? 'border-amber-400/60' : 'border-slate-800'
                        } text-left flex items-center gap-2.5 transition-colors`}
                      >
                        <Shuffle className="w-4 h-4 text-amber-400 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">Shuffle</p>
                          <p className="text-[11px] text-slate-400 truncate">
                            {shuffleEnabled ? 'Aktiv' : 'Aus'}
                          </p>
                        </div>
                      </button>
                    )}

                    {onCycleRepeatMode && (
                      <button
                        type="button"
                        onClick={onCycleRepeatMode}
                        className={`${focusRingClass} p-3 rounded-xl bg-[#121722] hover:bg-slate-800 border ${
                          repeatMode !== 'off' ? 'border-amber-400/60' : 'border-slate-800'
                        } text-left flex items-center gap-2.5 transition-colors`}
                      >
                        {repeatMode === 'one' ? (
                          <Repeat1 className="w-4 h-4 text-amber-400 shrink-0" />
                        ) : (
                          <Repeat className="w-4 h-4 text-amber-400 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">Wiederholen</p>
                          <p className="text-[11px] text-slate-400 truncate">
                            {repeatMode === 'one'
                              ? 'Ein Titel'
                              : repeatMode === 'all'
                                ? 'Alle Titel'
                                : 'Aus'}
                          </p>
                        </div>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={screenshotBusy}
                      onClick={() => {
                        setActiveSheet('none');
                        void handleTakeScreenshot();
                      }}
                      className={`${focusRingClass} p-3 rounded-xl bg-[#121722] hover:bg-slate-800 border border-slate-800 hover:border-amber-400/50 text-left flex items-center gap-2.5 transition-colors`}
                    >
                      <Camera className="w-4 h-4 text-amber-400 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">Screenshot</p>
                        <p className="text-[11px] text-slate-400 truncate">Lokal sichern</p>
                      </div>
                    </button>

                    {isSinglePhotoView && (
                      <button
                        type="button"
                        onClick={() => setActiveSheet('exif')}
                        className={`${focusRingClass} p-3 rounded-xl bg-[#121722] hover:bg-slate-800 border border-slate-800 hover:border-amber-400/50 text-left flex items-center gap-2.5 transition-colors`}
                      >
                        <Info className="w-4 h-4 text-amber-400 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">EXIF &amp; Album</p>
                          <p className="text-[11px] text-slate-400 truncate">Kamera &amp; Datum</p>
                        </div>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setSettingsNotice(null);
                        setActiveSheet('settings');
                      }}
                      className={`${focusRingClass} p-3 rounded-xl bg-[#121722] hover:bg-slate-800 border border-slate-800 hover:border-amber-400/50 text-left flex items-center gap-2.5 transition-colors`}
                    >
                      <Settings className="w-4 h-4 text-amber-400 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">Einstellungen</p>
                        <p className="text-[11px] text-slate-400 truncate">Bild, Upscaling &amp; App</p>
                      </div>
                    </button>
                  </div>

                  {isSinglePhotoView && (
                    <div className="p-3 rounded-xl bg-[#121722] border border-slate-800 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white">Foto drehen &amp; zoomen</span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleRotatePhoto(-90)}
                          aria-label="90 Grad links drehen"
                          className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-xs text-slate-100 flex items-center gap-1"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>-90°</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRotatePhoto(90)}
                          aria-label="90 Grad rechts drehen"
                          className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-xs text-slate-100 flex items-center gap-1"
                        >
                          <RotateCw className="w-3.5 h-3.5" />
                          <span>+90°</span>
                        </button>
                        <button
                          type="button"
                          disabled={photoZoom <= 1.01}
                          onClick={() => handlePhotoZoomChange(photoZoom - 0.35)}
                          aria-label="Herauszoomen"
                          className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 disabled:opacity-40 border border-slate-700 text-xs text-slate-100"
                        >
                          <ZoomOut className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePhotoZoomChange(photoZoom > 1.05 ? 1 : 2)}
                          className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#0B0E14] border border-slate-700 font-mono text-xs text-amber-300 tabular-nums"
                        >
                          {photoZoom.toFixed(1)}x
                        </button>
                        <button
                          type="button"
                          disabled={photoZoom >= 5}
                          onClick={() => handlePhotoZoomChange(photoZoom + 0.35)}
                          aria-label="Hineinzoomen"
                          className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 disabled:opacity-40 border border-slate-700 text-xs text-slate-100"
                        >
                          <ZoomIn className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* In-Player Einstellungsmenü (identisch zu Profil -> Einstellung Enten Player + Tonspurwahl) */}
              {activeSheet === 'settings' && (
                <EntenPlayerSettingsPanel
                  preferences={localPreferences}
                  deviceMode={deviceMode}
                  isAndroidTv={playerDeviceState.isAndroidTv}
                  isGoogleTv={playerDeviceState.isGoogleTv}
                  saving={settingsSaving}
                  notice={settingsNotice}
                  filterFallbackNotice={pictureProcessingState.fallbackNotice}
                  compact
                  audioTracks={
                    item.kind !== 'image' && item.kind !== 'other'
                      ? unifiedAudioTracks.options
                      : undefined
                  }
                  activeAudioLabel={activeAudioDisplayLabel}
                  onSelectAudioTrack={(val) => {
                    handleSelectUnifiedAudioTrack(val);
                    const chosen = unifiedAudioTracks.options.find((o) => o.value === val);
                    if (chosen) {
                      setSettingsNotice(`Tonspur gewechselt: ${chosen.label}`);
                    }
                  }}
                  onUpdateSettings={handleUpdatePlayerSettingsInModal}
                />
              )}

              {/* Ton & Untertitel Drawer (inkl. Online-Suche, .srt/.vtt Upload & Timing Offset) */}
              {activeSheet === 'tracks' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="space-y-1.5 text-xs">
                      <span className="text-slate-300 flex items-center gap-1.5">
                        <Volume2 className="w-4 h-4 text-amber-400" />
                        <span>
                          Tonspur
                          {unifiedAudioTracks.options.length > 1
                            ? ` (${unifiedAudioTracks.options.length} verfügbar)`
                            : ''}
                        </span>
                      </span>
                      {unifiedAudioTracks.options.length > 1 ? (
                        <select
                          aria-label="Tonspur auswählen"
                          value={
                            unifiedAudioTracks.options.find((o) => o.selected)?.value ??
                            unifiedAudioTracks.options[0]?.value ??
                            ''
                          }
                          onChange={(e) => handleSelectUnifiedAudioTrack(e.target.value)}
                          className="w-full min-h-[44px] bg-[#121722] border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                        >
                          {unifiedAudioTracks.options.map((track) => (
                            <option key={track.value} value={track.value}>
                              {track.label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <div className="w-full min-h-[44px] bg-[#121722] border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-slate-200 flex items-center">
                          {activeAudioDisplayLabel}
                        </div>
                      )}
                    </label>

                    <label className="space-y-1.5 text-xs">
                      <span className="text-slate-300 flex items-center gap-1.5">
                        <Subtitles className="w-4 h-4 text-amber-400" />
                        <span>Untertitel</span>
                      </span>
                      <select
                        value={
                          nativeVideoActive && nativeVideoTracks.subtitle.length > 0
                            ? (() => {
                                const found = nativeVideoTracks.subtitle.find((t) => t.selected);
                                return found ? `${found.groupIndex}:${found.trackIndex}` : 'Aus';
                              })()
                            : selectedSub
                        }
                        onChange={(e) => {
                          const val = e.target.value;
                          if (nativeVideoActive && nativeVideoTracks.subtitle.length > 0) {
                            if (val === 'Aus') {
                              setSelectedSub('Aus');
                              controlNativeInAppVideoPlayback({
                                action: 'selectsubtitletrack',
                                groupIndex: -1,
                                trackIndex: -1,
                              });
                            } else {
                              const [g, t] = val.split(':').map(Number);
                              const matched = nativeVideoTracks.subtitle.find(
                                (tr) => tr.groupIndex === g && tr.trackIndex === t
                              );
                              if (matched) setSelectedSub(matched.label);
                              controlNativeInAppVideoPlayback({
                                action: 'selectsubtitletrack',
                                groupIndex: g,
                                trackIndex: t,
                              });
                            }
                          } else {
                            setSelectedSub(val);
                          }
                        }}
                        className="w-full min-h-[44px] bg-[#121722] border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                      >
                        <option value="Aus">Untertitel: Aus</option>
                        {nativeVideoActive && nativeVideoTracks.subtitle.length > 0
                          ? nativeVideoTracks.subtitle.map((sub) => (
                              <option
                                key={`${sub.groupIndex}:${sub.trackIndex}`}
                                value={`${sub.groupIndex}:${sub.trackIndex}`}
                              >
                                {sub.label}
                              </option>
                            ))
                          : item.subtitles.map((sub) => (
                              <option key={sub} value={sub}>
                                {sub}
                              </option>
                            ))}
                        {externalSubtitleLabel && (
                          <option value={externalSubtitleLabel}>
                            Extern: {externalSubtitleLabel}
                          </option>
                        )}
                      </select>
                    </label>
                  </div>

                  {/* Untertitel Timing-Offset & lokale .srt / .vtt Datei */}
                  <div className="p-3 rounded-xl bg-[#121722] border border-slate-800/90 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white">
                        Timing-Versatz (Offset) &amp; lokale Datei
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSubtitleOffsetSec((prev) => Number((prev - 0.5).toFixed(1)))}
                          className={`${focusRingClass} min-h-[36px] px-2.5 py-1 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-xs font-mono text-slate-200`}
                        >
                          -0.5 s
                        </button>
                        <span className="font-mono text-xs px-2.5 py-1 rounded-lg bg-amber-400/15 border border-amber-400/35 text-amber-300 tabular-nums">
                          {formatSubtitleOffset(subtitleOffsetSec)}
                        </span>
                        <button
                          type="button"
                          onClick={() => setSubtitleOffsetSec((prev) => Number((prev + 0.5).toFixed(1)))}
                          className={`${focusRingClass} min-h-[36px] px-2.5 py-1 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-xs font-mono text-slate-200`}
                        >
                          +0.5 s
                        </button>
                        {subtitleOffsetSec !== 0 && (
                          <button
                            type="button"
                            onClick={() => setSubtitleOffsetSec(0)}
                            className="min-h-[36px] px-2 py-1 rounded-lg bg-[#0B0E14] border border-slate-700 text-[11px] text-slate-300 hover:text-white"
                          >
                            Reset
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={subtitleFileInputRef}
                        type="file"
                        accept=".srt,.vtt,text/vtt,application/x-subrip"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            void handleLocalSubtitleUpload(file);
                          }
                          e.currentTarget.value = '';
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => subtitleFileInputRef.current?.click()}
                        className={`${focusRingClass} min-h-[40px] px-3 py-1.5 rounded-xl bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-amber-300 flex items-center gap-1.5`}
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>Lokale .srt / .vtt laden</span>
                      </button>

                      {externalSubtitleCues.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setExternalSubtitleCues([]);
                            setExternalSubtitleLabel(null);
                            if (selectedSub === externalSubtitleLabel) setSelectedSub('Aus');
                            setSubtitleSearchNotice('Externe Untertitel entfernt.');
                          }}
                          className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#0B0E14] hover:bg-rose-950/50 border border-slate-700 text-xs text-rose-300"
                        >
                          Externe UT entfernen ({externalSubtitleCues.length})
                        </button>
                      )}
                    </div>

                    {/* Wohnzimmer Untertitel-Styling */}
                    <div className="pt-2.5 border-t border-slate-800/80 space-y-2.5">
                      <span className="text-xs font-semibold text-white block">
                        Untertitel-Darstellung fürs Wohnzimmer
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div className="space-y-1">
                          <span className="text-[11px] text-slate-400 block">Größe</span>
                          <div className="grid grid-cols-2 gap-1">
                            {(
                              [
                                { id: 'small', label: 'Klein' },
                                { id: 'medium', label: 'Normal' },
                                { id: 'large', label: 'Groß' },
                                { id: 'xlarge', label: 'TV-XL' },
                              ] as Array<{ id: PlayerSubtitleSize; label: string }>
                            ).map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => handleUpdateSubtitleStyle({ playerSubtitleSize: opt.id })}
                                className={`min-h-[32px] px-2 py-1 rounded-lg border text-[11px] font-medium ${
                                  subtitleSize === opt.id
                                    ? 'bg-amber-400 border-amber-300 text-slate-950 font-semibold'
                                    : 'bg-[#0B0E14] border-slate-700 text-slate-200 hover:bg-slate-800'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="space-y-1">
                          <span className="text-[11px] text-slate-400 block">Hintergrund</span>
                          <div className="grid grid-cols-2 gap-1">
                            {(
                              [
                                { id: 'none', label: 'Ohne' },
                                { id: 'soft', label: 'Dezent' },
                                { id: 'dark', label: 'Stark' },
                                { id: 'box', label: 'Box' },
                              ] as Array<{ id: PlayerSubtitleBg; label: string }>
                            ).map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => handleUpdateSubtitleStyle({ playerSubtitleBg: opt.id })}
                                className={`min-h-[32px] px-2 py-1 rounded-lg border text-[11px] font-medium ${
                                  subtitleBg === opt.id
                                    ? 'bg-amber-400 border-amber-300 text-slate-950 font-semibold'
                                    : 'bg-[#0B0E14] border-slate-700 text-slate-200 hover:bg-slate-800'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="space-y-1">
                          <span className="text-[11px] text-slate-400 block">Farbe</span>
                          <div className="grid grid-cols-3 gap-1">
                            {(
                              [
                                { id: 'white', label: 'Weiß' },
                                { id: 'amber', label: 'Amber' },
                                { id: 'cyan', label: 'Blau' },
                              ] as Array<{ id: PlayerSubtitleColor; label: string }>
                            ).map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => handleUpdateSubtitleStyle({ playerSubtitleColor: opt.id })}
                                className={`min-h-[32px] px-2 py-1 rounded-lg border text-[11px] font-medium ${
                                  subtitleColor === opt.id
                                    ? 'bg-amber-400 border-amber-300 text-slate-950 font-semibold'
                                    : 'bg-[#0B0E14] border-slate-700 text-slate-200 hover:bg-slate-800'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Online Untertitel-Suche */}
                  <div className="p-3 rounded-xl bg-[#121722] border border-slate-800/90 space-y-2.5">
                    <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <Search className="w-3.5 h-3.5 text-amber-400" />
                      <span>Online-Untertitel suchen (DE / EN)</span>
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={subtitleSearchQuery}
                        onChange={(e) => setSubtitleSearchQuery(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleSearchOnlineSubtitles();
                          }
                        }}
                        placeholder="Filmtitel oder Serienfolge…"
                        className="flex-1 min-w-[180px] min-h-[40px] bg-[#0B0E14] border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
                      />
                      <button
                        type="button"
                        disabled={subtitleSearchLoading}
                        onClick={() => void handleSearchOnlineSubtitles()}
                        className={`${focusRingClass} min-h-[40px] px-4 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 text-xs font-semibold flex items-center gap-1.5`}
                      >
                        {subtitleSearchLoading ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Search className="w-3.5 h-3.5" />
                        )}
                        <span>Suchen</span>
                      </button>
                    </div>

                    {subtitleSearchNotice && (
                      <p className="text-[11px] text-amber-200">{subtitleSearchNotice}</p>
                    )}

                    {subtitleSearchResults.length > 0 && (
                      <div className="max-h-40 overflow-y-auto divide-y divide-slate-800 rounded-lg border border-slate-800 bg-[#0B0E14]">
                        {subtitleSearchResults.map((resEntry) => (
                          <div
                            key={resEntry.id}
                            className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-white truncate">{resEntry.label}</p>
                              <p className="text-[10px] text-slate-400">
                                {resEntry.language.toUpperCase()} · {resEntry.format.toUpperCase()} · {resEntry.source}
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={subtitleSearchLoading}
                              onClick={() => void handleLoadOnlineSubtitle(resEntry)}
                              className="min-h-[34px] px-3 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-[11px] shrink-0"
                            >
                              Laden
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {item.kind === 'series' && (
                    <button
                      type="button"
                      disabled={syncing}
                      onClick={() => void handleSaveProgress(0, true)}
                      className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#121722] hover:bg-slate-800 border border-slate-700 text-amber-300 text-xs font-semibold flex items-center justify-center gap-2"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Aktuelle Folge abschließen</span>
                    </button>
                  )}
                </div>
              )}

              {/* Sleep-Timer Drawer */}
              {activeSheet === 'sleep' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-[#121722] border border-slate-800">
                    <div className="flex items-center gap-2 text-xs">
                      <Moon className="w-4 h-4 text-indigo-300 shrink-0" />
                      <span className="font-semibold text-white">
                        <SleepTimerCountdownText
                          mode={sleepTimerMode}
                          endMs={sleepTimerEndMs}
                          targetLabel={sleepTargetTimeLabel}
                          variant="sheet"
                        />
                      </span>
                    </div>
                  </div>

                  {/* Feste Endzeit (Uhrzeit) */}
                  <div className="p-3 rounded-xl bg-[#121722] border border-slate-800 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Clock className="w-4 h-4 text-amber-400 shrink-0" />
                        <span className="text-xs font-semibold text-white">
                          Endzeit per Uhrzeit festlegen
                        </span>
                      </div>
                      {sleepTimerMode === 'clock' && sleepTargetTimeLabel && (
                        <span className="text-[11px] font-mono text-amber-300">
                          Aktiv: {sleepTargetTimeLabel} Uhr
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const shifted = shiftClockHHMM(sleepClockInput, -15);
                          setSleepClockInput(shifted);
                          if (sleepTimerMode === 'clock') {
                            selectSleepTimerClockEnd(shifted);
                          }
                        }}
                        className={`${focusRingClass} min-h-[42px] px-3 rounded-xl bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 transition-colors`}
                      >
                        -15 Min
                      </button>

                      <input
                        type="time"
                        aria-label="Sleep-Timer Endzeit"
                        value={sleepClockInput}
                        onChange={(e) => setSleepClockInput(e.target.value)}
                        style={{ colorScheme: 'dark' }}
                        className={`${focusRingClass} min-h-[42px] px-3 rounded-xl bg-[#0B0E14] border border-slate-700 text-sm font-mono font-semibold text-white`}
                      />

                      <button
                        type="button"
                        onClick={() => {
                          const shifted = shiftClockHHMM(sleepClockInput, 15);
                          setSleepClockInput(shifted);
                          if (sleepTimerMode === 'clock') {
                            selectSleepTimerClockEnd(shifted);
                          }
                        }}
                        className={`${focusRingClass} min-h-[42px] px-3 rounded-xl bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 transition-colors`}
                      >
                        +15 Min
                      </button>

                      <button
                        type="button"
                        onClick={() => selectSleepTimerClockEnd(sleepClockInput)}
                        className={`${focusRingClass} min-h-[42px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold transition-colors`}
                      >
                        Endzeit aktivieren
                      </button>
                    </div>

                    <div className="grid grid-cols-4 gap-2 pt-1">
                      {getUpcomingHalfHourClockTargets(4).map((hhmm) => {
                        const isSelectedClock =
                          sleepTimerMode === 'clock' && sleepTargetTimeLabel === hhmm;
                        return (
                          <button
                            key={hhmm}
                            type="button"
                            onClick={() => selectSleepTimerClockEnd(hhmm)}
                            className={`${focusRingClass} min-h-[38px] px-2 py-1.5 rounded-xl border font-mono text-xs font-semibold transition-colors ${
                              isSelectedClock
                                ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                                : 'bg-[#0B0E14] hover:bg-slate-800 border-slate-700 text-slate-200'
                            }`}
                          >
                            {hhmm}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Schnellwahl nach Minuten oder Titelende */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(
                      [
                        { id: 'off', label: 'Aus' },
                        { id: '15', label: '15 Minuten' },
                        { id: '30', label: '30 Minuten' },
                        { id: '45', label: '45 Minuten' },
                        { id: '60', label: '60 Minuten' },
                        { id: '90', label: '90 Minuten' },
                        { id: 'end_of_item', label: 'Nach diesem Titel' },
                      ] as { id: SleepTimerMode; label: string }[]
                    ).map((opt) => {
                      const active = sleepTimerMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => selectSleepTimer(opt.id)}
                          className={`${focusRingClass} min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                            active
                              ? 'bg-indigo-500/25 border-indigo-400 text-white'
                              : 'bg-[#121722] hover:bg-slate-800 border-slate-700 text-slate-200'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>

                  {onTurnOffSmartHomeLights && (
                    <label className="flex items-center gap-2.5 p-3 rounded-xl bg-[#121722] border border-slate-800 text-xs text-slate-200 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={sleepTurnOffLights}
                        onChange={(e) => setSleepTurnOffLights(e.target.checked)}
                        className="accent-indigo-400 rounded w-4 h-4"
                      />
                      <LightbulbOff className="w-4 h-4 text-amber-400 shrink-0" />
                      <span>
                        Bei Timer-Ablauf auch verknüpfte Smart-Home-Lichter ausschalten
                        {smartHomeState && !smartHomeState.powerOn ? ' (Smart Home aus)' : ''}
                      </span>
                    </label>
                  )}
                </div>
              )}

              {/* Audio-Equalizer Drawer (Nachtmodus + Stimmen-Boost + Presets + 7-Band-Manuell-Einstellung) */}
              {activeSheet === 'equalizer' && (
                <div className="space-y-4">
                  {/* Stimmen-Boost & Nachtmodus direkt im EQ */}
                  <div className="p-3 rounded-xl bg-[#121722] border border-slate-800/90 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-white">
                          Stimmen-Boost &amp; Nachtmodus (Dynamik-Ausgleich)
                        </p>
                        <p className="text-[11px] text-slate-400">
                          Hebt leise Gespräche an und dämpft laute Explosionen oder Bässe bei Nacht.
                        </p>
                      </div>
                      <span className="text-[11px] font-mono text-amber-300">
                        {NIGHT_MODE_PRESETS.find((n) => n.id === nightMode)?.shortLabel ?? 'Aus'}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {NIGHT_MODE_PRESETS.map((preset) => {
                        const isSelected = nightMode === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => handleSelectNightMode(preset.id)}
                            aria-pressed={isSelected}
                            className={`${focusRingClass} min-h-[46px] px-3 py-2 rounded-xl border text-left transition-colors ${
                              isSelected
                                ? 'bg-amber-400/15 border-amber-400 text-white'
                                : 'bg-[#0B0E14] hover:bg-slate-800 border-slate-800 text-slate-200'
                            }`}
                          >
                            <p className={`text-xs font-semibold ${isSelected ? 'text-amber-300' : 'text-white'}`}>
                              {preset.label}
                            </p>
                            <p className="text-[10px] text-slate-400 leading-snug mt-0.5">
                              {preset.description}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Lautstärke-Normalisierung (ReplayGain) */}
                  <div className="p-3 rounded-xl bg-[#121722] border border-slate-800/90 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-xs font-semibold text-white">
                          Lautstärke-Normalisierung (ReplayGain)
                        </p>
                        <span
                          className={`text-[11px] font-mono tabular-nums ${
                            replayGainEnabled ? 'text-emerald-300' : 'text-slate-400'
                          }`}
                        >
                          {!replayGainEnabled
                            ? 'Aus'
                            : replayGainStatus.source === 'tag'
                              ? `ID3-Tag: ${replayGainStatus.appliedDb > 0 ? '+' : ''}${replayGainStatus.appliedDb.toFixed(1).replace('.', ',')} dB`
                              : replayGainStatus.source === 'cached' || replayGainStatus.source === 'measured'
                                ? `Pegel: ${replayGainStatus.appliedDb > 0 ? '+' : ''}${replayGainStatus.appliedDb.toFixed(1).replace('.', ',')} dB`
                                : 'Auto-Pegel aktiv'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400">
                        Gleicht Lautstärke-Sprünge zwischen älteren leisen und modernen lauten Aufnahmen automatisch an.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={replayGainEnabled}
                      onClick={handleToggleReplayGain}
                      className={`${btnMinTouch} ${focusRingClass} px-3.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        replayGainEnabled
                          ? 'bg-amber-400 border-amber-300 text-slate-950'
                          : 'bg-[#0B0E14] hover:bg-slate-800 border-slate-700 text-slate-200'
                      }`}
                    >
                      {replayGainEnabled ? 'Aktiv' : 'Aus'}
                    </button>
                  </div>

                  {/* Aktives Profil & Reset */}
                  <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-[#121722] border border-slate-800/90">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <AudioLines className="w-4 h-4 text-amber-400 shrink-0" />
                        <span className="text-xs font-semibold text-white">
                          Aktives Profil: {activeEqualizerMeta.label}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400">
                        {activeEqualizerMeta.description}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleResetEqualizerToFlat}
                      disabled={
                        equalizerPreset === 'off' &&
                        equalizerCustomBands.every((val) => Math.abs(val) < 0.01)
                      }
                      className={`${btnMinTouch} ${focusRingClass} px-3 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 disabled:opacity-40 border border-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0`}
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
                      <span>Linear (0 dB)</span>
                    </button>
                  </div>

                  {nativeVideoActive ? (
                    <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-400/35 text-[11px] text-amber-200 flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      <span>
                        Dein Profil wird gespeichert. Die Live-7-Band-Filterung greift direkt bei HTML5-Video- und Musik-Streams; im nativen Hardware-Videoplayer übernimmt das Systemprofil den Ton.
                      </span>
                    </div>
                  ) : effectiveAudioFilterSupport === 'no_stream' ? (
                    <div className="p-2.5 rounded-xl bg-[#121722] border border-slate-800 text-[11px] text-slate-300 flex items-start gap-2">
                      <AudioLines className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      <span>
                        Demo-/Vorschau-Modus ohne eigene Mediendatei. Deine Equalizer-Einstellung wird im Profil gespeichert und wirkt automatisch bei allen NAS-Video- und Musik-Streams.
                      </span>
                    </div>
                  ) : effectiveAudioFilterSupport === 'external_blocked' ? (
                    <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-400/35 text-[11px] text-amber-200 flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      <span>
                        Dieser externe Server blockiert Audio-Filter per CORS. Deine Equalizer-Einstellung bleibt gespeichert und ist bei lokalen und NAS-Streams sofort aktiv.
                      </span>
                    </div>
                  ) : null}

                  {/* Klangprofile / Presets */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-200">
                        Klangprofile auswählen
                      </span>
                      <span className="text-[11px] text-slate-400">
                        Sofort hörbar · wird im Profil gespeichert
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                      {EQUALIZER_PRESETS.map((preset) => {
                        const isSelected = equalizerPreset === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => handleSelectEqualizerPreset(preset.id)}
                            aria-pressed={isSelected}
                            className={`${focusRingClass} min-h-[52px] px-3 py-2 rounded-xl border text-left transition-colors flex flex-col justify-center gap-0.5 ${
                              isSelected
                                ? 'bg-amber-400/15 border-amber-400 text-white'
                                : 'bg-[#121722] hover:bg-slate-800/90 border-slate-800 text-slate-200'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <span
                                className={`text-xs font-semibold truncate ${
                                  isSelected ? 'text-amber-300' : 'text-white'
                                }`}
                              >
                                {preset.label}
                              </span>
                              {isSelected && (
                                <span className="text-[10px] font-mono font-semibold text-amber-300 shrink-0">
                                  Aktiv
                                </span>
                              )}
                            </div>
                            <span className="text-[10px] text-slate-400 truncate">
                              {preset.description}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 7-Band-Equalizer Manuell einstellen */}
                  <div className="p-3.5 rounded-xl bg-[#121722] border border-slate-800/90 space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-white">
                          7-Band-Equalizer · Manuell einstellen
                        </p>
                        <p className="text-[11px] text-slate-400">
                          Regler verschieben oder ± Tasten nutzen, um automatisch in den Modus „Manuell“ zu wechseln.
                        </p>
                      </div>
                      <span
                        className={`font-mono text-[11px] px-2 py-0.5 rounded border tabular-nums ${
                          equalizerPreset === 'custom'
                            ? 'bg-amber-400/15 border-amber-400/45 text-amber-300 font-semibold'
                            : 'bg-[#0B0E14] border-slate-700 text-slate-300'
                        }`}
                      >
                        {equalizerPreset === 'custom' ? 'Manuell aktiv' : `Basis: ${activeEqualizerMeta.label}`}
                      </span>
                    </div>

                    {/* Live 7-Band Frequenzkurven-Vorschau */}
                    <div
                      aria-hidden="true"
                      className="grid grid-cols-7 gap-2 px-2 py-2.5 rounded-lg bg-[#0B0E14] border border-slate-800/80"
                    >
                      {EQUALIZER_BANDS.map((band, idx) => {
                        const gain = effectiveEqualizerGains[idx] ?? 0;
                        const pctHeight = Math.round((Math.abs(gain) / EQUALIZER_MAX_GAIN_DB) * 50);
                        const isBoost = gain >= 0;
                        return (
                          <div
                            key={band.frequencyHz}
                            className="flex flex-col items-center gap-1"
                          >
                            <span className="text-[10px] font-mono text-amber-300 tabular-nums">
                              {formatEqualizerDb(gain).replace(' dB', '')}
                            </span>
                            <div className="relative w-full max-w-[26px] h-16 rounded bg-slate-900/90 border border-slate-800 overflow-hidden">
                              <div className="absolute inset-x-0 top-1/2 h-px bg-slate-600/80" />
                              <div
                                style={{
                                  height: `${Math.max(2, pctHeight)}%`,
                                  bottom: isBoost ? '50%' : undefined,
                                  top: isBoost ? undefined : '50%',
                                }}
                                className={`absolute inset-x-1 rounded-xs transition-all duration-150 ${
                                  Math.abs(gain) < 0.01
                                    ? 'bg-slate-600'
                                    : isBoost
                                      ? 'bg-amber-400'
                                      : 'bg-sky-400'
                                }`}
                              />
                            </div>
                            <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                              {band.shortLabel}
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    {/* Interaktive Band-Regler (-12 bis +12 dB) */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {EQUALIZER_BANDS.map((band, idx) => {
                        const gain = effectiveEqualizerGains[idx] ?? 0;
                        return (
                          <div
                            key={band.frequencyHz}
                            className="p-2.5 rounded-lg bg-[#0B0E14] border border-slate-800/90 space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-semibold text-slate-200 tabular-nums">
                                {band.label}
                              </span>
                              <span
                                className={`font-mono text-[11px] font-semibold tabular-nums ${
                                  gain > 0
                                    ? 'text-amber-300'
                                    : gain < 0
                                      ? 'text-sky-300'
                                      : 'text-slate-400'
                                }`}
                              >
                                {formatEqualizerDb(gain)}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                aria-label={`${band.label} verringern`}
                                disabled={gain <= EQUALIZER_MIN_GAIN_DB}
                                onClick={() => handleChangeEqualizerBand(idx, gain - 1)}
                                className={`${focusRingClass} min-h-[36px] min-w-[36px] rounded-lg bg-[#121722] hover:bg-slate-800 disabled:opacity-35 border border-slate-700 text-slate-200 flex items-center justify-center shrink-0`}
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <input
                                type="range"
                                min={EQUALIZER_MIN_GAIN_DB}
                                max={EQUALIZER_MAX_GAIN_DB}
                                step={0.5}
                                value={gain}
                                aria-label={`Frequenzband ${band.label}`}
                                onChange={(e) =>
                                  handleChangeEqualizerBand(idx, Number(e.target.value))
                                }
                                className="flex-1 min-w-0 accent-amber-400 cursor-pointer h-2"
                              />
                              <button
                                type="button"
                                aria-label={`${band.label} erhöhen`}
                                disabled={gain >= EQUALIZER_MAX_GAIN_DB}
                                onClick={() => handleChangeEqualizerBand(idx, gain + 1)}
                                className={`${focusRingClass} min-h-[36px] min-w-[36px] rounded-lg bg-[#121722] hover:bg-slate-800 disabled:opacity-35 border border-slate-700 text-slate-200 flex items-center justify-center shrink-0`}
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* Chromecast Sheet */}
              {activeSheet === 'cast' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-slate-300">
                      {isCastConnected
                        ? `Verbunden mit ${castSnapshot.deviceName ?? 'Chromecast-Empfänger'}`
                        : castSnapshot.scanningDevices
                          ? 'Suche Chromecast- und Google-TV-Geräte im WLAN…'
                          : castSnapshot.devices.length > 0
                            ? `${castSnapshot.devices.length} Cast-Gerät${castSnapshot.devices.length === 1 ? '' : 'e'} im WLAN gefunden · Gerät antippen zum Abspielen`
                            : 'Chromecast im WLAN & Browser bereit · Gerät auswählen oder per IP verbinden'}
                    </p>

                    <button
                      type="button"
                      disabled={castBusy || castSnapshot.scanningDevices}
                      onClick={() => void handleDiscoverChromecast()}
                      className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#121722] hover:bg-slate-800 disabled:opacity-50 border border-slate-700 text-xs font-medium text-amber-300 flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${
                          castSnapshot.scanningDevices ? 'animate-spin' : ''
                        }`}
                      />
                      <span>
                        {castSnapshot.scanningDevices ? 'Suche läuft…' : 'Geräte im WLAN suchen'}
                      </span>
                    </button>
                  </div>

                  <div className="space-y-2">
                    {castSnapshot.scanningDevices && castSnapshot.devices.length === 0 ? (
                      <div className="p-3 rounded-xl bg-[#121722] border border-slate-800 text-xs text-slate-300 flex items-center gap-2">
                        <Loader2 className="w-4 h-4 text-amber-400 animate-spin shrink-0" />
                        <span>Scanne lokales WLAN nach Chromecast / Google TV (mDNS &amp; SSDP)…</span>
                      </div>
                    ) : castSnapshot.devices.length > 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {castSnapshot.devices.map((dev) => {
                          const isActiveDev =
                            isCastConnected && castSnapshot.activeHost === dev.host;
                          return (
                            <button
                              key={dev.id || dev.host}
                              type="button"
                              disabled={castBusy}
                              onClick={() => void handleSelectCastDevice(dev)}
                              className={`min-h-[52px] px-3.5 py-2.5 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors ${
                                isActiveDev
                                  ? 'bg-amber-400/15 border-amber-400 text-white'
                                  : 'bg-[#121722] hover:bg-slate-800/90 border-slate-700/80 text-slate-100'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <Tv
                                  className={`w-4 h-4 shrink-0 ${
                                    isActiveDev ? 'text-amber-400' : 'text-slate-400'
                                  }`}
                                />
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold truncate">{dev.name}</p>
                                  <p className="text-[11px] text-slate-400 font-mono truncate">
                                    {dev.model ? `${dev.model} · ` : ''}
                                    {dev.host}:{dev.port}
                                  </p>
                                </div>
                              </div>
                              <span
                                className={`text-[11px] font-semibold px-2 py-0.5 rounded-md shrink-0 ${
                                  isActiveDev
                                    ? 'bg-amber-400 text-slate-950'
                                    : 'bg-slate-800 text-amber-300'
                                }`}
                              >
                                {castBusy && castSnapshot.activeHost === dev.host
                                  ? 'Verbindet…'
                                  : isActiveDev
                                    ? 'Aktiv'
                                    : 'Abspielen'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>

                  {/* Direkte Verbindung per Chromecast / Google-TV IP (funktioniert in jedem Browser) */}
                  <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-[#121722] border border-slate-800/90">
                    <input
                      type="text"
                      value={manualCastHost}
                      onChange={(e) => setManualCastHost(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleConnectManualCastHost();
                        }
                      }}
                      placeholder="Chromecast / TV IP (z. B. 192.168.178.42)"
                      aria-label="Chromecast oder Google TV IP-Adresse"
                      className="flex-1 min-w-[200px] min-h-[40px] bg-[#0B0E14] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white font-mono placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                    />
                    <button
                      type="button"
                      disabled={castBusy || !manualCastHost.trim()}
                      onClick={() => void handleConnectManualCastHost()}
                      className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 disabled:opacity-50 border border-amber-400/50 text-xs font-semibold text-amber-300 transition-colors whitespace-nowrap"
                    >
                      Per IP verbinden
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {castSnapshot.mode !== 'native_android' && (
                      <button
                        type="button"
                        disabled={castBusy}
                        onClick={() => void handleConnectChromecast()}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <Cast className="w-4 h-4" />
                        <span>
                          {castBusy
                            ? 'Verbinde Chromecast…'
                            : isCastConnected
                              ? 'Gerät wechseln'
                              : 'Browser-Cast starten'}
                        </span>
                      </button>
                    )}

                    {isCastConnected && (
                      <>
                        <button
                          type="button"
                          disabled={castBusy}
                          onClick={() => void handleResendToChromecast()}
                          className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#121722] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap"
                        >
                          Titel neu senden
                        </button>
                        <button
                          type="button"
                          onClick={handleDisconnectChromecast}
                          className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#121722] hover:bg-rose-950/50 border border-slate-700 hover:border-rose-700/60 text-xs font-medium text-rose-300 transition-colors whitespace-nowrap"
                        >
                          Trennen
                        </button>
                      </>
                    )}
                  </div>

                  {castMessage && (
                    <div className="p-3 rounded-xl bg-[#121722] border border-slate-800 text-xs text-slate-200 flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                      <span>{castMessage}</span>
                    </div>
                  )}
                </div>
              )}

              {/* Warteschlangen Sheet */}
              {activeSheet === 'queue' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-4">
                      <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={autoPlayNext}
                          onChange={(e) => setAutoPlayNext(e.target.checked)}
                          className="accent-amber-400 rounded w-4 h-4"
                        />
                        <span>Automatisch nacheinander abspielen</span>
                      </label>

                      {item.kind === 'music' && (
                        <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={endlessMixEnabled}
                            onChange={handleToggleEndlessMix}
                            className="accent-amber-400 rounded w-4 h-4"
                          />
                          <span>Endlos-Mix (Genre &amp; Jahrzehnt)</span>
                        </label>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {item.kind === 'music' && onFillEndlessMixNow && (
                        <button
                          type="button"
                          onClick={onFillEndlessMixNow}
                          className="min-h-[34px] px-2.5 py-1 rounded-lg bg-amber-400/15 hover:bg-amber-400 text-amber-300 hover:text-slate-950 border border-amber-400/45 text-xs font-semibold transition-colors whitespace-nowrap"
                        >
                          Passende Songs nachladen
                        </button>
                      )}
                      {queue.length > 0 && (
                        <button
                          type="button"
                          onClick={onClearQueue}
                          className="text-xs text-slate-400 hover:text-red-300 transition-colors whitespace-nowrap"
                        >
                          Warteschlange leeren
                        </button>
                      )}
                    </div>
                  </div>

                  {endlessMixNotice && (
                    <div className="p-2.5 rounded-xl bg-emerald-950/40 border border-emerald-700/50 text-xs text-emerald-200 flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>{endlessMixNotice}</span>
                    </div>
                  )}

                  {queue.length === 0 ? (
                    <p className="text-xs text-slate-400 py-1">
                      {item.kind === 'music' && endlessMixEnabled && repeatMode === 'off'
                        ? 'Keine weiteren Titel manuell eingereiht — der Endlos-Mix schiebt am Track-Ende automatisch passende Songs nach Genre & Jahrzehnt nach.'
                        : 'Noch keine weiteren Titel eingereiht. Nach Ende dieser Datei kehrt der Player automatisch zur Startseite zurück.'}
                    </p>
                  ) : (
                    <div className="max-h-52 overflow-y-auto divide-y divide-slate-800/80 rounded-xl border border-slate-800/80 bg-[#121722]">
                      {queue.map((entry, idx) => (
                        <div
                          key={entry.queueId}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="font-mono text-xs text-amber-400 tabular-nums w-5 shrink-0">
                              {idx + 1}.
                            </span>
                            <img
                              src={resolveEffectiveMediaCoverUrl(entry.media)}
                              alt={entry.media.title}
                              referrerPolicy="no-referrer"
                              onError={(e) => {
                                if (
                                  (entry.media.kind === 'movie' || entry.media.kind === 'series') &&
                                  e.currentTarget.dataset.coverFallbackApplied !== '1'
                                ) {
                                  e.currentTarget.dataset.coverFallbackApplied = '1';
                                  e.currentTarget.src = MISSING_MEDIA_COVER_URL;
                                }
                              }}
                              className="w-8 h-11 rounded object-cover border border-slate-800 shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-white truncate">
                                {entry.media.title}
                              </p>
                              <p className="text-[11px] text-slate-400 truncate tabular-nums">
                                {entry.media.currentEpisode
                                  ? `S${String(entry.media.currentEpisode.season).padStart(
                                      2,
                                      '0'
                                    )}E${String(entry.media.currentEpisode.episode).padStart(
                                      2,
                                      '0'
                                    )} · ${entry.media.currentEpisode.title}`
                                  : `${entry.media.kind === 'series' ? 'Serie' : 'Film'} · ${
                                      entry.media.totalDurationMinutes
                                    } Min.`}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {idx > 0 && onMoveQueueItemToFront && (
                              <button
                                type="button"
                                onClick={() => onMoveQueueItemToFront(entry.queueId)}
                                title="Als Nächstes abspielen"
                                aria-label={`${entry.media.title} als Nächstes einreihen`}
                                className="min-h-[36px] px-2 py-1 rounded-lg bg-[#0B0E14] border border-slate-800 text-amber-300 hover:bg-amber-400 hover:text-slate-950 text-[11px] font-medium whitespace-nowrap"
                              >
                                Als Nächstes
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onMoveQueueItem(entry.queueId, 'up')}
                              disabled={idx === 0}
                              aria-label="Nach oben verschieben"
                              className="min-h-[36px] min-w-[36px] p-1.5 rounded-lg bg-[#0B0E14] border border-slate-800 text-slate-400 hover:text-white disabled:opacity-30 flex items-center justify-center"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onMoveQueueItem(entry.queueId, 'down')}
                              disabled={idx === queue.length - 1}
                              aria-label="Nach unten verschieben"
                              className="min-h-[36px] min-w-[36px] p-1.5 rounded-lg bg-[#0B0E14] border border-slate-800 text-slate-400 hover:text-white disabled:opacity-30 flex items-center justify-center"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onPlayQueueIndex(idx);
                                setActiveSheet('none');
                              }}
                              title="Jetzt abspielen"
                              className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap ml-1"
                            >
                              <Play className="w-3 h-3 fill-current" />
                              <span className="hidden sm:inline">Abspielen</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onRemoveFromQueue(entry.queueId)}
                              aria-label={`${entry.media.title} aus Warteschlange entfernen`}
                              className="min-h-[36px] min-w-[36px] p-1.5 rounded-lg bg-[#0B0E14] border border-slate-800 text-slate-400 hover:text-red-300 ml-0.5 flex items-center justify-center"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {libraryItems.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <select
                        aria-label="Medium für Warteschlange auswählen"
                        value={quickAddMedia?.id ?? ''}
                        onChange={(e) => setQuickAddMediaId(e.target.value)}
                        className="flex-1 min-w-[160px] min-h-[44px] bg-[#121722] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
                      >
                        {libraryItems.map((libItem) => (
                          <option key={libItem.id} value={libItem.id}>
                            {libItem.title} (
                            {libItem.kind === 'series'
                              ? 'Serie'
                              : libItem.kind === 'music'
                                ? 'Musik'
                                : libItem.kind === 'video'
                                  ? 'Video'
                                  : 'Film'}
                            )
                          </option>
                        ))}
                      </select>

                      {quickAddMedia?.kind === 'series' &&
                        quickAddMedia.episodes &&
                        quickAddMedia.episodes.length > 0 && (
                          <select
                            aria-label="Folge für Warteschlange auswählen"
                            value={quickAddEpisodeKey}
                            onChange={(e) => setQuickAddEpisodeKey(e.target.value)}
                            className="flex-1 min-w-[160px] min-h-[44px] bg-[#121722] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
                          >
                            {quickAddMedia.episodes.map((ep) => (
                              <option
                                key={`S${ep.season}E${ep.episode}`}
                                value={`${ep.season}-${ep.episode}`}
                              >
                                S{String(ep.season).padStart(2, '0')}E
                                {String(ep.episode).padStart(2, '0')} — {ep.title}
                              </option>
                            ))}
                          </select>
                        )}

                      {onPrependPlayNext && (
                        <button
                          type="button"
                          onClick={handleQuickAddNext}
                          className="min-h-[44px] px-3.5 py-2 rounded-xl bg-amber-400/15 hover:bg-amber-400 text-amber-300 hover:text-slate-950 border border-amber-400/50 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                        >
                          <SkipForward className="w-4 h-4" />
                          <span>Als Nächstes</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={handleQuickAdd}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#121722] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-amber-300 flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <ListPlus className="w-4 h-4" />
                        <span>Zur Warteschlange</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Sheet: Kapitelmarken & eigene Szenen-Lesezeichen */}
              {activeSheet === 'chapters' && (
                <div className="space-y-4">
                  <div className="p-3.5 rounded-xl bg-[#121722] border border-slate-800 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-white flex items-center gap-1.5">
                        <BookmarkPlus className="w-4 h-4 text-cyan-300" />
                        <span>Aktuelle Szene als Lesezeichen speichern</span>
                      </span>
                      <span className="font-mono text-amber-300 tabular-nums">
                        Position: {formatDurationClock(hasRealTimeMedia ? realMediaSec : simulatedSec)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={bookmarkInputLabel}
                        onChange={(e) => setBookmarkInputLabel(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleAddSceneBookmark();
                          }
                        }}
                        maxLength={120}
                        placeholder="z. B. Lieblingsszene, Verfolgungsjagd, Post-Credit…"
                        className="flex-1 min-w-[200px] min-h-[40px] px-3 py-1.5 rounded-xl bg-[#0B0E14] border border-slate-700 text-xs text-white focus:outline-none focus:border-cyan-400"
                      />
                      <button
                        type="button"
                        disabled={bookmarkSaving}
                        onClick={() => void handleAddSceneBookmark()}
                        className="min-h-[40px] px-4 py-1.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 disabled:opacity-50 text-slate-950 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                      >
                        {bookmarkSaving ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Bookmark className="w-3.5 h-3.5" />
                        )}
                        <span>Szene merken</span>
                      </button>
                    </div>
                    {bookmarkNotice && (
                      <p className="text-[11px] text-cyan-200">{bookmarkNotice}</p>
                    )}
                  </div>

                  {/* Eigene Szenen-Lesezeichen */}
                  <div className="space-y-2">
                    <h5 className="text-xs font-semibold text-cyan-300 flex items-center gap-1.5">
                      <Bookmark className="w-3.5 h-3.5" />
                      <span>Eigene Szenen-Lesezeichen ({sceneBookmarks.length})</span>
                    </h5>
                    {sceneBookmarks.length === 0 ? (
                      <p className="text-xs text-slate-400">
                        Noch keine persönlichen Szenen-Lesezeichen gespeichert (Schnelltaste: B).
                      </p>
                    ) : (
                      <div className="max-h-44 overflow-y-auto divide-y divide-slate-800/80 rounded-xl border border-slate-800 bg-[#121722]">
                        {sceneBookmarks.map((bm) => (
                          <div
                            key={bm.id}
                            className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                          >
                            <button
                              type="button"
                              onClick={() => handleJumpToTimeSec(bm.timeSec)}
                              className="flex-1 min-w-0 flex items-center gap-3 text-left hover:text-cyan-300 transition-colors"
                            >
                              <span className="font-mono text-cyan-300 tabular-nums shrink-0">
                                {formatDurationClock(bm.timeSec)}
                              </span>
                              <span className="font-medium text-white truncate">{bm.label}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteSceneBookmark(bm.id)}
                              aria-label={`Lesezeichen ${bm.label} löschen`}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-300 shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Datei-Kapitel aus Film / Episode */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h5 className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
                        <ListTree className="w-3.5 h-3.5" />
                        <span>Film- &amp; Datei-Kapitel ({fileChapters.length})</span>
                      </h5>
                      {fileChapters.length > 0 && (
                        <span className="text-[10px] font-mono text-slate-400">
                          Quelle: {chaptersSource === 'ffprobe' ? 'Container-Kapitel' : 'MP4-Kapitel'}
                        </span>
                      )}
                    </div>

                    {chaptersLoading ? (
                      <div className="p-4 rounded-xl bg-[#121722] border border-slate-800 text-xs text-slate-400 flex items-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
                        <span>Lese Kapitelmarken aus der Videodatei…</span>
                      </div>
                    ) : fileChapters.length === 0 ? (
                      <p className="text-xs text-slate-400">
                        In dieser Videodatei sind keine eingebetteten Kapitelmarken hinterlegt. Mit eigenen Szenen-Lesezeichen oben kannst du dir trotzdem beliebige Stellen merken.
                      </p>
                    ) : (
                      <div className="max-h-48 overflow-y-auto divide-y divide-slate-800/80 rounded-xl border border-slate-800 bg-[#121722]">
                        {fileChapters.map((ch, idx) => {
                          const curSec = hasRealTimeMedia ? realMediaSec : simulatedSec;
                          const nextStart = fileChapters[idx + 1]?.startSec ?? Number.POSITIVE_INFINITY;
                          const isActiveChapter = curSec >= ch.startSec && curSec < nextStart;
                          return (
                            <button
                              key={ch.id}
                              type="button"
                              onClick={() => handleJumpToTimeSec(ch.startSec)}
                              className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs text-left transition-colors ${
                                isActiveChapter
                                  ? 'bg-amber-400/15 text-amber-200'
                                  : 'hover:bg-slate-800/70 text-slate-200'
                              }`}
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <span className="font-mono text-amber-300 tabular-nums shrink-0">
                                  {formatDurationClock(ch.startSec)}
                                </span>
                                <span className="font-semibold truncate">{ch.title}</span>
                              </div>
                              {isActiveChapter && (
                                <span className="text-[10px] font-mono text-amber-300 shrink-0">
                                  Aktiv
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Sheet: EXIF-Fotoinformationen */}
              {activeSheet === 'exif' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                    <div className="p-3 rounded-xl bg-[#121722] border border-slate-800 space-y-1">
                      <span className="text-[11px] text-slate-400 flex items-center gap-1.5">
                        <FolderOpen className="w-3.5 h-3.5 text-amber-400" />
                        <span>NAS-Album / Ordner</span>
                      </span>
                      <p className="font-semibold text-white truncate">
                        {photoExif?.albumName || photoAlbumFolder.albumName}
                      </p>
                      <p className="text-[11px] font-mono text-slate-400 truncate">
                        {photoAlbumFolder.folderPath}
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-[#121722] border border-slate-800 space-y-1">
                      <span className="text-[11px] text-slate-400">Aufnahmedatum</span>
                      <p className="font-semibold text-white font-mono tabular-nums">
                        {formatExifDateGerman(photoExif?.dateTaken) ||
                          (photoExifLoading ? 'Wird ausgelesen…' : 'Nicht in EXIF hinterlegt')}
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-[#121722] border border-slate-800 space-y-1">
                      <span className="text-[11px] text-slate-400">Kamera &amp; Objektiv</span>
                      <p className="font-semibold text-white truncate">
                        {formatExifCameraLabel(photoExif) || 'Unbekannt'}
                      </p>
                      {photoExif?.lensModel && (
                        <p className="text-[11px] text-slate-400 truncate">{photoExif.lensModel}</p>
                      )}
                    </div>
                    <div className="p-3 rounded-xl bg-[#121722] border border-slate-800 space-y-1">
                      <span className="text-[11px] text-slate-400">Belichtung</span>
                      <p className="font-semibold text-white font-mono tabular-nums">
                        {formatExifExposureLine(photoExif) || 'Keine Belichtungsdaten'}
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-[#121722] border border-slate-800 space-y-1">
                      <span className="text-[11px] text-slate-400">Auflösung &amp; Format</span>
                      <p className="font-semibold text-white font-mono tabular-nums">
                        {photoExif?.width && photoExif?.height
                          ? `${photoExif.width} × ${photoExif.height} px`
                          : item.fileFormat || 'Foto'}
                        {item.fileSize ? ` · ${item.fileSize}` : ''}
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-[#121722] border border-slate-800 space-y-1">
                      <span className="text-[11px] text-slate-400">Aktuelle Ansicht</span>
                      <p className="font-semibold text-amber-300 font-mono tabular-nums">
                        Zoom {photoZoom.toFixed(2)}× · Drehung {photoRotation}°
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleRotatePhoto(-90)}
                      className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#121722] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-white flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-4 h-4 text-amber-400" />
                      <span>90° links</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRotatePhoto(90)}
                      className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#121722] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-white flex items-center gap-1.5"
                    >
                      <RotateCw className="w-4 h-4 text-amber-400" />
                      <span>90° rechts</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handlePhotoZoomChange(1);
                        setPhotoRotation(0);
                      }}
                      className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#121722] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200"
                    >
                      Zoom &amp; Drehung zurücksetzen
                    </button>
                  </div>
                </div>
              )}

              {/* Sheet: Liedtexte (Synced .lrc / Text + Upload/Editor) */}
              {activeSheet === 'lyrics' && (
                <div className="space-y-4">
                  <input
                    ref={lyricsFileInputRef}
                    type="file"
                    accept=".lrc,.txt,text/plain"
                    className="hidden"
                    onChange={(e) => void handleLyricsFileUpload(e)}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="text-slate-300 flex items-center gap-2">
                      <Disc className="w-4 h-4 text-amber-400 shrink-0" />
                      <span>
                        {musicTrackMeta.artist} · {musicTrackMeta.album}
                        {lyricsData?.source === 'lrc' || lyricsData?.source === 'txt'
                          ? ' · NAS-Datei (.lrc/.txt)'
                          : lyricsData?.source === 'id3'
                            ? ' · Eingebettet (ID3)'
                            : lyricsData?.source === 'custom'
                              ? ' · Gespeichert'
                              : ''}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => lyricsFileInputRef.current?.click()}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#121722] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-amber-300 flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>.lrc / .txt laden</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setLyricsEditorOpen((prev) => !prev)}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#121722] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 whitespace-nowrap"
                      >
                        {lyricsEditorOpen ? 'Ansicht zeigen' : 'Text bearbeiten'}
                      </button>
                    </div>
                  </div>

                  {lyricsNotice && (
                    <div className="px-3 py-2 rounded-xl bg-amber-400/10 border border-amber-400/35 text-xs text-amber-200">
                      {lyricsNotice}
                    </div>
                  )}

                  {lyricsEditorOpen ? (
                    <div className="space-y-3">
                      <textarea
                        value={lyricsDraftText}
                        onChange={(e) => setLyricsDraftText(e.target.value)}
                        rows={8}
                        placeholder="Hier Liedtext einfügen (unterstützt auch LRC-Zeitstempel wie [00:24.50] Erste Zeile...)"
                        className="w-full rounded-xl bg-[#121722] border border-slate-700 p-3 text-xs text-white font-mono focus:outline-none focus:border-amber-400"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setLyricsEditorOpen(false)}
                          className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#121722] border border-slate-700 text-xs text-slate-300"
                        >
                          Abbrechen
                        </button>
                        <button
                          type="button"
                          disabled={lyricsSaving}
                          onClick={() => void handleSaveLyricsText(lyricsDraftText)}
                          className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 text-xs font-semibold"
                        >
                          {lyricsSaving ? 'Speichere…' : 'Liedtext speichern'}
                        </button>
                      </div>
                    </div>
                  ) : lyricsLoading ? (
                    <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-400">
                      <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
                      <span>Suche nach Liedtexten in .lrc / ID3-Tags…</span>
                    </div>
                  ) : lyricsData && lyricsData.cues.length > 0 ? (
                    <div
                      ref={lyricsListRef}
                      className="max-h-72 overflow-y-auto rounded-2xl bg-[#121722]/90 border border-slate-800 p-3 space-y-1.5"
                    >
                      {lyricsData.cues.map((cue, idx) => {
                        const isActive = idx === activeLyricsCueIndex;
                        return (
                          <button
                            key={`${cue.timeSec}-${idx}`}
                            type="button"
                            data-lyric-active={isActive ? 'true' : undefined}
                            onClick={() => handleSeekAbsolute(cue.timeSec, true)}
                            className={`w-full text-left px-3 py-2 rounded-xl transition-colors flex items-baseline gap-3 ${
                              isActive
                                ? 'bg-amber-400/20 border border-amber-400/50 text-amber-200 font-semibold'
                                : 'hover:bg-slate-800/70 text-slate-300'
                            }`}
                          >
                            <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
                              {formatDurationClock(Math.floor(cue.timeSec))}
                            </span>
                            <span className="text-sm leading-snug">{cue.text}</span>
                          </button>
                        );
                      })}
                    </div>
                  ) : lyricsData?.rawText ? (
                    <div className="max-h-72 overflow-y-auto rounded-2xl bg-[#121722]/90 border border-slate-800 p-4 text-sm text-slate-200 whitespace-pre-wrap leading-relaxed">
                      {lyricsData.rawText}
                    </div>
                  ) : (
                    <div className="rounded-2xl bg-[#121722]/80 border border-slate-800 p-6 text-center space-y-2">
                      <p className="text-xs text-slate-300">
                        Kein Liedtext im NAS-Ordner (.lrc / .txt) oder ID3-Tag gefunden.
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Lege eine gleichnamige .lrc- oder .txt-Datei neben den Song oder lade sie oben direkt hoch.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Sheet: Watch Together im Heimnetz */}
              {activeSheet === 'watch_together' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <p className="text-slate-300">
                      Synchronisiere Play, Pause, Sprungzeit und Serienfolgen live zwischen mehreren Geräten im Heimnetz.
                    </p>
                    <span className="font-mono text-[11px] text-slate-400 flex items-center gap-1.5">
                      <Radio
                        className={`w-3.5 h-3.5 ${
                          wtSocketStatus === 'connected'
                            ? 'text-emerald-400'
                            : wtSocketStatus === 'connecting'
                              ? 'text-amber-400'
                              : 'text-slate-500'
                        }`}
                      />
                      <span>
                        {wtSocketStatus === 'connected'
                          ? 'Live verbunden'
                          : wtSocketStatus === 'connecting'
                            ? 'Verbinde…'
                            : 'Bereit'}
                      </span>
                    </span>
                  </div>

                  {wtError && (
                    <div className="px-3 py-2 rounded-xl bg-rose-950/70 border border-rose-700/70 text-xs text-rose-200">
                      {wtError}
                    </div>
                  )}
                  {wtNotice && (
                    <div className="px-3 py-2 rounded-xl bg-emerald-950/60 border border-emerald-700/60 text-xs text-emerald-200">
                      {wtNotice}
                    </div>
                  )}

                  {wtRoom ? (
                    <div className="space-y-4">
                      <div className="p-4 rounded-2xl bg-[#121722] border border-amber-400/50 flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-1">
                          <span className="text-[11px] text-slate-400">Aktiver Raum-Code</span>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-2xl font-bold tracking-widest text-amber-300 tabular-nums">
                              {wtRoom.roomCode}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                if (typeof navigator !== 'undefined' && navigator.clipboard) {
                                  void navigator.clipboard.writeText(wtRoom.roomCode);
                                  setWtNotice(`Code ${wtRoom.roomCode} in Zwischenablage kopiert.`);
                                }
                              }}
                              className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-xs text-slate-200 flex items-center gap-1"
                            >
                              <Copy className="w-3.5 h-3.5 text-amber-400" />
                              <span>Kopieren</span>
                            </button>
                          </div>
                        </div>
                        <div className="text-right text-xs space-y-1">
                          <p className="text-white font-semibold truncate max-w-[220px]">
                            {wtRoom.mediaTitle}
                            {wtRoom.episodeSeason !== undefined && wtRoom.episodeNumber !== undefined
                              ? ` · S${String(wtRoom.episodeSeason).padStart(2, '0')}E${String(wtRoom.episodeNumber).padStart(2, '0')}`
                              : ''}
                          </p>
                          <p className="font-mono text-[11px] text-slate-400 tabular-nums">
                            {wtRoom.status === 'playing' ? 'Läuft' : 'Pausiert'} ·{' '}
                            {formatDurationClock(Math.floor(wtRoom.positionSec))}
                          </p>
                        </div>
                      </div>

                      <div className="rounded-xl bg-[#121722] border border-slate-800 p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-slate-200">
                            Verbundene Geräte ({wtRoom.participants.length})
                          </span>
                          {wtRoom.participants.some(
                            (p) => p.clientId === wtSelfClientIdRef.current && p.isHost
                          ) && (
                            <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={wtRoom.allowGuestControl}
                                onChange={(e) => {
                                  const nextAllow = e.target.checked;
                                  setWtAllowGuestControl(nextAllow);
                                  wtClientRef.current?.sendSettings({
                                    clientId: wtSelfClientIdRef.current,
                                    allowGuestControl: nextAllow,
                                  });
                                }}
                                className="accent-amber-400"
                              />
                              <span>Gäste dürfen steuern</span>
                            </label>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {wtRoom.participants.map((part) => (
                            <div
                              key={part.clientId}
                              className="px-2.5 py-1.5 rounded-lg bg-[#0B0E14] border border-slate-700/80 text-xs text-slate-200 flex items-center gap-1.5"
                            >
                              <span
                                className={`w-2 h-2 rounded-full ${
                                  part.isHost ? 'bg-amber-400' : 'bg-emerald-400'
                                }`}
                              />
                              <span>{part.displayName}</span>
                              {part.isHost && (
                                <span className="text-[10px] font-mono text-amber-300">Host</span>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            wtClientRef.current?.sendMediaSwitch({
                              clientId: wtSelfClientIdRef.current,
                              mediaId: item.id,
                              mediaTitle: item.title,
                              episodeSeason: item.currentEpisode?.season,
                              episodeNumber: item.currentEpisode?.episode,
                              episodeTitle: item.currentEpisode?.title,
                              status: isPlaying ? 'playing' : 'paused',
                              positionSec: Math.max(0, lastReportedSecRef.current),
                              playbackRate: smartPlaybackRate,
                            });
                            setWtNotice('Aktuelle Position an alle Teilnehmer gesendet.');
                          }}
                          className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#121722] hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-amber-300 flex items-center gap-1.5"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Jetzt abgleichen</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleLeaveWtRoom}
                          className="min-h-[42px] px-3.5 py-2 rounded-xl bg-rose-950/60 hover:bg-rose-900/70 border border-rose-700/70 text-xs font-semibold text-rose-200"
                        >
                          Sitzung verlassen
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="p-4 rounded-2xl bg-[#121722] border border-slate-800 space-y-3">
                        <h5 className="font-semibold text-sm text-white">Neue Watch-Party starten</h5>
                        <p className="text-xs text-slate-400 leading-relaxed">
                          Erstellt einen 6-stelligen Heimnetz-Code für den aktuellen Titel.
                        </p>
                        <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={wtAllowGuestControl}
                            onChange={(e) => setWtAllowGuestControl(e.target.checked)}
                            className="accent-amber-400"
                          />
                          <span>Alle Teilnehmer dürfen Pause/Spulen steuern</span>
                        </label>
                        <button
                          type="button"
                          onClick={handleCreateWtRoom}
                          className={`${focusRingClass} w-full min-h-[44px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold transition-colors`}
                        >
                          Watch-Together-Raum erstellen
                        </button>
                      </div>

                      <div className="p-4 rounded-2xl bg-[#121722] border border-slate-800 space-y-3">
                        <h5 className="font-semibold text-sm text-white">Bestehendem Raum beitreten</h5>
                        <p className="text-xs text-slate-400 leading-relaxed">
                          Gib den Raum-Code vom anderen Gerät im Haushalt ein.
                        </p>
                        <input
                          type="text"
                          value={wtJoinCodeInput}
                          onChange={(e) => setWtJoinCodeInput(e.target.value.toUpperCase())}
                          maxLength={8}
                          placeholder="z. B. A7K9P2"
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#0B0E14] border border-slate-700 text-sm font-mono tracking-widest uppercase text-white focus:outline-none focus:border-amber-400"
                        />
                        <button
                          type="button"
                          onClick={handleJoinWtRoom}
                          className={`${focusRingClass} w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#0B0E14] hover:bg-slate-800 border border-amber-400/50 text-amber-300 text-xs font-semibold transition-colors`}
                        >
                          Beitreten &amp; synchronisieren
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
              {/* Sheet: Nahtlose Geräte-Übergabe */}
              {activeSheet === 'handover' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <p className="text-slate-300">
                      Übertrage „{playerBarTitle}“ exakt bei{' '}
                      <span className="font-mono font-semibold text-amber-300 tabular-nums">
                        {formatDurationClock(Math.floor(elapsedActiveSec))}
                      </span>{' '}
                      nahtlos auf dein Wohnzimmer-TV, Tablet oder Handy.
                    </p>
                  </div>

                  {handoverError && (
                    <div className="px-3 py-2 rounded-xl bg-rose-950/70 border border-rose-700/70 text-xs text-rose-200">
                      {handoverError}
                    </div>
                  )}
                  {handoverFeedback && (
                    <div className="px-3 py-2 rounded-xl bg-emerald-950/60 border border-emerald-700/60 text-xs text-emerald-200">
                      {handoverFeedback}
                    </div>
                  )}

                  {(() => {
                    const otherDevices = handoverDevices.filter((d) => d.deviceId !== myDeviceId);
                    return (
                      <div className="space-y-3">
                        {otherDevices.length > 0 ? (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {otherDevices.map((dev) => {
                              const DevIcon =
                                dev.deviceKind === 'tv'
                                  ? Tv
                                  : dev.deviceKind === 'tablet'
                                    ? Tablet
                                    : dev.deviceKind === 'mobile'
                                      ? Smartphone
                                      : Monitor;
                              const isBusy = handoverBusyTarget === dev.deviceId;
                              return (
                                <button
                                  key={dev.deviceId}
                                  type="button"
                                  disabled={handoverBusyTarget !== null}
                                  onClick={() => void handleSendHandoverToDevice(dev.deviceId, true)}
                                  className={`${focusRingClass} p-3.5 rounded-2xl bg-[#121722] hover:bg-slate-800/90 border border-slate-700/80 hover:border-amber-400/70 text-left flex items-center justify-between gap-3 transition-colors`}
                                >
                                  <div className="flex items-center gap-3 min-w-0">
                                    <div className="w-10 h-10 rounded-xl bg-amber-400/15 border border-amber-400/35 text-amber-300 flex items-center justify-center shrink-0">
                                      <DevIcon className="w-5 h-5" />
                                    </div>
                                    <div className="min-w-0">
                                      <p className="text-sm font-semibold text-white truncate">
                                        {dev.deviceName}
                                      </p>
                                      <p className="text-[11px] text-slate-400 truncate">
                                        {dev.activeMediaTitle
                                          ? `Gerade: ${dev.activeMediaTitle}`
                                          : dev.deviceKind === 'tv'
                                            ? 'Bereit am Fernseher'
                                            : 'Online im Haushalt'}
                                      </p>
                                    </div>
                                  </div>
                                  <span className="px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 text-xs font-semibold shrink-0">
                                    {isBusy ? 'Sende…' : 'Weiterführen'}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="rounded-xl bg-[#121722] border border-slate-800 p-4 text-xs text-slate-400">
                            Gerade ist kein weiteres Gerät direkt im selben Konto geöffnet. Du kannst den Stand trotzdem im Haushalt parken — sobald du Tablet, Handy oder TV öffnest, erscheint dort mit einem Klick „Hier weiterschauen“.
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <button
                            type="button"
                            disabled={handoverBusyTarget !== null}
                            onClick={() => void handleSendHandoverToDevice(null, true)}
                            className={`${focusRingClass} min-h-[44px] px-4 py-2 rounded-xl bg-[#121722] hover:bg-slate-800 border border-amber-400/50 text-amber-300 text-xs font-semibold flex items-center gap-2 transition-colors`}
                          >
                            <MonitorSmartphone className="w-4 h-4" />
                            <span>
                              {handoverBusyTarget === '__parked__'
                                ? 'Speichere Stand…'
                                : 'Für anderes Gerät bereithalten & hier beenden'}
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={handoverBusyTarget !== null}
                            onClick={() => void handleSendHandoverToDevice(null, false)}
                            className={`${focusRingClass} min-h-[44px] px-3.5 py-2 rounded-xl bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-medium transition-colors`}
                          >
                            Nur Stand teilen (weiterlaufen lassen)
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Kompakte Steuerleiste unter dem schwebenden Video-Mini-Player */}
      {isCornerVideoMiniMode && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="px-3 py-2 bg-[#0F141E] border-t border-slate-800/90 flex items-center justify-between gap-2"
        >
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-white truncate">{playerBarTitle}</p>
            <p className="text-[11px] font-mono text-slate-400 tabular-nums truncate">
              {item.currentEpisode
                ? `S${String(item.currentEpisode.season).padStart(2, '0')}E${String(
                    item.currentEpisode.episode
                  ).padStart(2, '0')} · `
                : ''}
              {formatDurationClock(Math.floor(elapsedActiveSec))}
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleTogglePlayPause}
              aria-label={isPlaying ? 'Pause' : 'Abspielen'}
              title={isPlaying ? 'Pause' : 'Abspielen'}
              className="min-h-[36px] min-w-[36px] rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 flex items-center justify-center transition-colors"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
            </button>
            <button
              type="button"
              onClick={() => setLocalMuted((prev) => !prev)}
              aria-label={smartMuted ? 'Ton aktivieren' : 'Stummschalten'}
              title={smartMuted ? 'Ton an' : 'Stumm'}
              className="min-h-[36px] min-w-[36px] rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-slate-200 flex items-center justify-center transition-colors"
            >
              {smartMuted ? (
                <VolumeX className="w-4 h-4 text-rose-400" />
              ) : (
                <Volume2 className="w-4 h-4 text-slate-200" />
              )}
            </button>
            {onSendHandover && (
              <button
                type="button"
                onClick={() => {
                  onToggleMinimize?.();
                  setHandoverFeedback(null);
                  setHandoverError(null);
                  setActiveSheet('handover');
                }}
                aria-label="Auf anderem Gerät weiterführen"
                title="Auf TV / Tablet / Handy weiterführen"
                className="min-h-[36px] min-w-[36px] rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-sky-300 flex items-center justify-center transition-colors"
              >
                <MonitorSmartphone className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onToggleMinimize?.()}
              aria-label="Vollbild-Player wiederherstellen"
              title="Wieder vergrößern"
              className="min-h-[36px] min-w-[36px] rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-amber-300 flex items-center justify-center transition-colors"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => handleClosePlayerRef.current()}
              aria-label="Mini-Player schließen"
              title="Wiedergabe beenden"
              className="min-h-[36px] min-w-[36px] rounded-lg bg-[#0B0E14] hover:bg-rose-950/60 border border-slate-700 text-slate-300 hover:text-rose-200 flex items-center justify-center transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
