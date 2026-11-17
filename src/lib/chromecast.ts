import { NasMediaItem } from '../types/marcente';
import { getEffectiveNasOrigin, resolveNasUrl } from './nasClient';

export type CastConnectionState =
  | 'UNAVAILABLE'
  | 'NO_DEVICES_AVAILABLE'
  | 'NOT_CONNECTED'
  | 'CONNECTING'
  | 'CONNECTED';

export interface CastStateSnapshot {
  sdkReady: boolean;
  castState: CastConnectionState;
  deviceName: string | null;
  mediaLoaded: boolean;
  isEmbeddedFrame: boolean;
}

interface CastSessionLike {
  getCastDevice?: () => { friendlyName?: string } | null;
  getMediaSession?: () => CastMediaSessionLike | null;
  loadMedia: (request: unknown) => Promise<unknown>;
  endSession?: (stopCasting: boolean) => void;
}

interface CastMediaSessionLike {
  play?: (req: unknown, ok?: () => void, err?: (e: unknown) => void) => void;
  pause?: (req: unknown, ok?: () => void, err?: (e: unknown) => void) => void;
  seek?: (req: unknown, ok?: () => void, err?: (e: unknown) => void) => void;
}

interface CastContextLike {
  setOptions: (opts: { receiverApplicationId: string; autoJoinPolicy: string }) => void;
  getCastState: () => CastConnectionState;
  getCurrentSession: () => CastSessionLike | null;
  requestSession: () => Promise<unknown>;
  endCurrentSession: (stopCasting: boolean) => void;
  addEventListener: (type: string, listener: (event: unknown) => void) => void;
  removeEventListener: (type: string, listener: (event: unknown) => void) => void;
}

interface ChromeCastNamespace {
  AutoJoinPolicy: {
    ORIGIN_SCOPED: string;
  };
  media: {
    DEFAULT_MEDIA_RECEIVER_APP_ID: string;
    MediaInfo: new (contentId: string, contentType: string) => {
      metadata?: unknown;
      customData?: unknown;
      streamType?: string;
    };
    GenericMediaMetadata: new () => {
      metadataType?: number;
      title?: string;
      subtitle?: string;
      images?: Array<{ url: string }>;
    };
    MetadataType: {
      GENERIC: number;
    };
    StreamType: {
      BUFFERED: string;
    };
    LoadRequest: new (mediaInfo: unknown) => {
      autoplay?: boolean;
      currentTime?: number;
    };
    PlayRequest: new () => unknown;
    PauseRequest: new () => unknown;
    SeekRequest: new () => { currentTime: number };
  };
  Image: new (url: string) => { url: string };
}

interface CastFrameworkNamespace {
  CastContext: {
    getInstance: () => CastContextLike;
  };
  CastContextEventType: {
    CAST_STATE_CHANGED: string;
    SESSION_STATE_CHANGED: string;
  };
}

declare global {
  interface Window {
    __onGCastApiAvailable?: (isAvailable: boolean) => void;
    cast?: {
      framework?: CastFrameworkNamespace;
    };
    chrome?: {
      cast?: ChromeCastNamespace;
    };
  }
}

export function isEmbeddedIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function getCastApis(): {
  context: CastContextLike;
  framework: CastFrameworkNamespace;
  chromeCast: ChromeCastNamespace;
} | null {
  const framework = window.cast?.framework;
  const chromeCast = window.chrome?.cast;
  if (!framework?.CastContext || !chromeCast?.media) {
    return null;
  }
  return {
    context: framework.CastContext.getInstance(),
    framework,
    chromeCast,
  };
}

let castInitialized = false;

function ensureCastContextInitialized(): boolean {
  const apis = getCastApis();
  if (!apis) return false;
  if (!castInitialized) {
    try {
      apis.context.setOptions({
        receiverApplicationId: apis.chromeCast.media.DEFAULT_MEDIA_RECEIVER_APP_ID,
        autoJoinPolicy: apis.chromeCast.AutoJoinPolicy.ORIGIN_SCOPED,
      });
      castInitialized = true;
    } catch {
      return false;
    }
  }
  return true;
}

export function readCastSnapshot(): CastStateSnapshot {
  const embedded = isEmbeddedIframe();
  const apis = getCastApis();
  if (!apis) {
    return {
      sdkReady: false,
      castState: 'UNAVAILABLE',
      deviceName: null,
      mediaLoaded: false,
      isEmbeddedFrame: embedded,
    };
  }
  ensureCastContextInitialized();
  const castState = apis.context.getCastState();
  const session = apis.context.getCurrentSession();
  const deviceName = session?.getCastDevice?.()?.friendlyName ?? null;
  const mediaLoaded = Boolean(session?.getMediaSession?.());
  return {
    sdkReady: true,
    castState,
    deviceName,
    mediaLoaded,
    isEmbeddedFrame: embedded,
  };
}

export function subscribeCastState(onChange: (snapshot: CastStateSnapshot) => void): () => void {
  let active = true;
  let attached = false;

  const emit = () => {
    if (active) {
      onChange(readCastSnapshot());
    }
  };

  const attachListeners = () => {
    if (attached) return;
    const apis = getCastApis();
    if (!apis || !ensureCastContextInitialized()) return;
    attached = true;
    apis.context.addEventListener(apis.framework.CastContextEventType.CAST_STATE_CHANGED, emit);
    apis.context.addEventListener(apis.framework.CastContextEventType.SESSION_STATE_CHANGED, emit);
    emit();
  };

  const previousHandler = window.__onGCastApiAvailable;
  window.__onGCastApiAvailable = (isAvailable: boolean) => {
    if (typeof previousHandler === 'function') {
      try {
        previousHandler(isAvailable);
      } catch {
        // Vorherigen Callback-Fehler ignorieren
      }
    }
    if (isAvailable) {
      attachListeners();
    } else {
      emit();
    }
  };

  // Falls SDK bereits geladen wurde
  attachListeners();
  emit();

  return () => {
    active = false;
    const apis = getCastApis();
    if (attached && apis) {
      try {
        apis.context.removeEventListener(
          apis.framework.CastContextEventType.CAST_STATE_CHANGED,
          emit
        );
        apis.context.removeEventListener(
          apis.framework.CastContextEventType.SESSION_STATE_CHANGED,
          emit
        );
      } catch {
        // Cleanup-Fehler ignorieren
      }
    }
  };
}

function inferCastMimeType(item: NasMediaItem): string {
  const lower = item.nasPath.toLowerCase();
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.flac')) return 'audio/flac';
  if (lower.endsWith('.aac') || lower.endsWith('.m4a')) return 'audio/mp4';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.mkv')) return 'video/x-matroska';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (item.kind === 'music') return 'audio/mpeg';
  if (item.kind === 'image') return 'image/jpeg';
  return 'video/mp4';
}

function resolveCastContentUrl(item: NasMediaItem): string {
  if (item.nasPath.startsWith('http://') || item.nasPath.startsWith('https://')) {
    return item.nasPath;
  }
  return resolveNasUrl(`/api/nas/stream/${encodeURIComponent(item.id)}`);
}

function resolveCastPosterUrl(coverUrl: string): string {
  if (coverUrl.startsWith('http://') || coverUrl.startsWith('https://')) {
    return coverUrl;
  }
  if (coverUrl.startsWith('/api/') || coverUrl.startsWith('/uploads/')) {
    return resolveNasUrl(coverUrl);
  }
  return `${getEffectiveNasOrigin()}${coverUrl.startsWith('/') ? '' : '/'}${coverUrl}`;
}

export async function requestChromecastSession(
  item: NasMediaItem,
  currentMinutes: number
): Promise<{ ok: boolean; deviceName?: string | null; message: string }> {
  const apis = getCastApis();
  if (!apis || !ensureCastContextInitialized()) {
    return {
      ok: false,
      message: isEmbeddedIframe()
        ? 'Google Cast ist im eingebetteten Vorschau-Frame deaktiviert. Öffne EntenCenter direkt in Chrome/Edge im eigenen Tab, um Chromecast-Geräte im WLAN zu erkennen.'
        : 'Google Cast SDK ist in diesem Browser nicht verfügbar (bitte Google Chrome oder Microsoft Edge verwenden).',
    };
  }

  try {
    await apis.context.requestSession();
    const session = apis.context.getCurrentSession();
    const deviceName = session?.getCastDevice?.()?.friendlyName ?? 'Chromecast';
    await loadItemOnChromecast(item, currentMinutes);
    return {
      ok: true,
      deviceName,
      message: `Mit ${deviceName} verbunden und Titel übertragen.`,
    };
  } catch (err) {
    const code = (err as { code?: string; message?: string })?.code;
    if (code === 'cancel') {
      return { ok: false, message: 'Chromecast-Auswahl abgebrochen.' };
    }
    if (code === 'receiver_unavailable') {
      return {
        ok: false,
        message:
          'Kein Chromecast-Gerät im lokalen Netzwerk gefunden. Prüfe, ob TV/Speaker im selben WLAN ist.',
      };
    }
    return {
      ok: false,
      message:
        err instanceof Error
          ? err.message
          : 'Chromecast-Sitzung konnte nicht gestartet werden.',
    };
  }
}

export async function loadItemOnChromecast(
  item: NasMediaItem,
  currentMinutes: number
): Promise<boolean> {
  const apis = getCastApis();
  if (!apis) return false;
  const session = apis.context.getCurrentSession();
  if (!session) return false;

  const contentUrl = resolveCastContentUrl(item);
  const mimeType = inferCastMimeType(item);
  const mediaInfo = new apis.chromeCast.media.MediaInfo(contentUrl, mimeType);
  mediaInfo.streamType = apis.chromeCast.media.StreamType.BUFFERED;

  const metadata = new apis.chromeCast.media.GenericMediaMetadata();
  metadata.metadataType = apis.chromeCast.media.MetadataType.GENERIC;
  metadata.title = item.currentEpisode
    ? `${item.title} · S${String(item.currentEpisode.season).padStart(2, '0')}E${String(
        item.currentEpisode.episode
      ).padStart(2, '0')}`
    : item.title;
  metadata.subtitle = item.currentEpisode
    ? item.currentEpisode.title
    : `${item.genre} · ${item.year} · ${item.nasPath}`;
  if (item.coverUrl) {
    metadata.images = [new apis.chromeCast.Image(resolveCastPosterUrl(item.coverUrl))];
  }
  mediaInfo.metadata = metadata;
  mediaInfo.customData = {
    mediaId: item.id,
    nasPath: item.nasPath,
  };

  const request = new apis.chromeCast.media.LoadRequest(mediaInfo);
  request.autoplay = true;
  request.currentTime = Math.max(0, Math.round(currentMinutes * 60));

  try {
    await session.loadMedia(request);
    return true;
  } catch {
    return false;
  }
}

export function syncChromecastPlayback(
  action: 'play' | 'pause' | 'seek',
  seekMinutes?: number
): void {
  const apis = getCastApis();
  if (!apis) return;
  const mediaSession = apis.context.getCurrentSession()?.getMediaSession?.();
  if (!mediaSession) return;

  try {
    if (action === 'play') {
      mediaSession.play?.(new apis.chromeCast.media.PlayRequest());
    } else if (action === 'pause') {
      mediaSession.pause?.(new apis.chromeCast.media.PauseRequest());
    } else if (action === 'seek' && typeof seekMinutes === 'number') {
      const seekReq = new apis.chromeCast.media.SeekRequest();
      seekReq.currentTime = Math.max(0, Math.round(seekMinutes * 60));
      mediaSession.seek?.(seekReq);
    }
  } catch {
    // Synchronisationsfehler still abfangen
  }
}

export function disconnectChromecast(): void {
  const apis = getCastApis();
  if (!apis) return;
  try {
    apis.context.endCurrentSession(true);
  } catch {
    // Trennungsfehler ignorieren
  }
}
