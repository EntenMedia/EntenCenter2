import { createFile, ISOFile, MP4BoxBuffer, Movie } from 'mp4box';

export interface Mp4MseReadyInfo {
  durationSec: number;
  videoCodec: string | null;
  audioCodec: string | null;
  audioDropped: boolean;
}

export interface StartMp4MseOptions {
  url: string;
  videoEl: HTMLVideoElement;
  resumeSec?: number;
  onReady?: (info: Mp4MseReadyInfo) => void;
  onWarning?: (message: string) => void;
  onError: (message: string) => void;
}

const MAX_NON_FASTSTART_BUFFER_BYTES = 320 * 1024 * 1024;
const PROBE_BEFORE_MOOV_LIMIT_BYTES = 24 * 1024 * 1024;

interface TrackBufferQueue {
  sb: SourceBuffer;
  pending: ArrayBuffer[];
  trackId: number;
  lastEmitted: boolean;
}

export function canAttemptMp4MseFallback(
  url?: string | null,
  mimeHint?: string | null,
  pathCandidates: string[] = []
): boolean {
  if (typeof window === 'undefined' || typeof MediaSource === 'undefined') {
    return false;
  }
  const cleanUrl = (url || '').trim();
  if (!cleanUrl || cleanUrl.startsWith('data:')) {
    return false;
  }
  const mime = (mimeHint || '').split(';')[0].trim().toLowerCase();
  if (mime === 'video/mp4' || mime === 'video/quicktime' || mime === 'audio/mp4') {
    return true;
  }
  return pathCandidates.some((candidate) => /\.(mp4|m4v|mpeg4|mov)(?:[?#]|$)/i.test(candidate));
}

function buildCodecCandidates(codec: string): string[] {
  const clean = codec.trim();
  if (!clean) return [];
  const out = [clean];
  // Manche MP4-Muxer schreiben avc1.640028 korrekt, andere Varianten helfen beim MSE-Check
  if (/^hvc1\./i.test(clean)) {
    out.push(clean.replace(/^hvc1\./i, 'hev1.'));
  } else if (/^hev1\./i.test(clean)) {
    out.push(clean.replace(/^hev1\./i, 'hvc1.'));
  }
  return Array.from(new Set(out));
}

function findSupportedVideoMime(codec?: string | null): string | null {
  if (!codec) return null;
  for (const candidate of buildCodecCandidates(codec)) {
    const mime = `video/mp4; codecs="${candidate}"`;
    if (MediaSource.isTypeSupported(mime)) return mime;
  }
  return null;
}

function findSupportedAudioMime(codec?: string | null): string | null {
  if (!codec) return null;
  for (const candidate of buildCodecCandidates(codec)) {
    const mime = `audio/mp4; codecs="${candidate}"`;
    if (MediaSource.isTypeSupported(mime)) return mime;
  }
  return null;
}

export function startMp4MsePlayback(options: StartMp4MseOptions): { cleanup: () => void } {
  const { url, videoEl, resumeSec = 0, onReady, onWarning, onError } = options;

  if (typeof MediaSource === 'undefined') {
    onError('MediaSource (MSE) wird in diesem Browser/WebView nicht unterstützt.');
    return { cleanup: () => {} };
  }

  let disposed = false;
  const abortController = new AbortController();
  const mediaSource = new MediaSource();
  const objectUrl = URL.createObjectURL(mediaSource);
  const trackQueues = new Map<number, TrackBufferQueue>();
  let mp4boxfile: ISOFile | null = null;
  let fetchCompleted = false;
  let errorDispatched = false;
  let seekApplied = false;

  const failOnce = (msg: string) => {
    if (disposed || errorDispatched) return;
    errorDispatched = true;
    cleanup();
    onError(msg);
  };

  const tryFinalizeEndOfStream = () => {
    if (disposed || !fetchCompleted || mediaSource.readyState !== 'open') return;
    for (const q of trackQueues.values()) {
      if (q.sb.updating || q.pending.length > 0) {
        return;
      }
    }
    try {
      mediaSource.endOfStream();
    } catch {
      // Ignorieren falls MediaSource bereits geschlossen wurde
    }
  };

  const pumpQueue = (q: TrackBufferQueue) => {
    if (disposed || mediaSource.readyState !== 'open') return;
    if (q.sb.updating) return;
    const next = q.pending.shift();
    if (!next) {
      tryFinalizeEndOfStream();
      return;
    }
    try {
      q.sb.appendBuffer(next);
    } catch (err) {
      if (
        err instanceof DOMException &&
        err.name === 'QuotaExceededError' &&
        videoEl.currentTime > 15 &&
        !q.sb.updating
      ) {
        // Ältere Segmente freigeben und Chunk erneut einreihen
        q.pending.unshift(next);
        try {
          q.sb.remove(0, Math.max(0, videoEl.currentTime - 10));
          return;
        } catch {
          // Fallback unten
        }
      }
      failOnce(
        err instanceof Error
          ? `MSE-Pufferfehler: ${err.message}`
          : 'MSE-Puffer konnte MP4-Segment nicht anfügen.'
      );
    }
  };

  const enqueueBuffer = (trackId: number, buffer: ArrayBuffer) => {
    const q = trackQueues.get(trackId);
    if (!q || disposed) return;
    q.pending.push(buffer);
    pumpQueue(q);
  };

  const handleSourceOpen = async () => {
    if (disposed) return;

    try {
      const response = await fetch(url, {
        method: 'GET',
        signal: abortController.signal,
      });

      if (!response.ok) {
        failOnce(`MP4-Stream lieferte HTTP ${response.status}`);
        return;
      }

      const contentLengthHeader = response.headers.get('Content-Length');
      const totalBytes = contentLengthHeader ? Number(contentLengthHeader) : NaN;
      if (!response.body) {
        failOnce('Streaming-Reader für MP4-MSE nicht verfügbar.');
        return;
      }

      const iso: ISOFile = createFile(true);
      mp4boxfile = iso;

      iso.onError = (_module: string, message: string) => {
        failOnce(`MP4-Parserfehler: ${message}`);
      };

      iso.onReady = (info: Movie) => {
        if (disposed || mediaSource.readyState !== 'open') return;

        const videoTrack = info.videoTracks?.[0] ?? null;
        const audioTrack = info.audioTracks?.[0] ?? null;

        if (!videoTrack && !audioTrack) {
          failOnce('Keine Video- oder Audiospur im MP4-Container gefunden.');
          return;
        }

        const videoCodecStr = videoTrack?.codec ?? null;
        const audioCodecStr = audioTrack?.codec ?? null;

        const supportedVideoMime = findSupportedVideoMime(videoCodecStr);
        const supportedAudioMime = findSupportedAudioMime(audioCodecStr);

        if (videoTrack && !supportedVideoMime) {
          failOnce(
            `Videocodec (${videoCodecStr || 'unbekannt'}) wird vom Web-Decoder nicht unterstützt.`
          );
          return;
        }

        if (!videoTrack && audioTrack && !supportedAudioMime) {
          failOnce(
            `Audiocodec (${audioCodecStr || 'unbekannt'}) wird vom Web-Decoder nicht unterstützt.`
          );
          return;
        }

        const activeTracks: Array<{ id: number; mime: string }> = [];
        if (videoTrack && supportedVideoMime) {
          activeTracks.push({ id: videoTrack.id, mime: supportedVideoMime });
        }
        let audioDropped = false;
        if (audioTrack) {
          if (supportedAudioMime) {
            activeTracks.push({ id: audioTrack.id, mime: supportedAudioMime });
          } else {
            audioDropped = true;
          }
        }

        if (activeTracks.length === 0) {
          failOnce('Keine kompatible MP4-Spur für MSE gefunden.');
          return;
        }

        if (Number.isFinite(info.duration) && Number.isFinite(info.timescale) && info.timescale > 0) {
          const sec = info.duration / info.timescale;
          if (Number.isFinite(sec) && sec > 0) {
            try {
              mediaSource.duration = sec;
            } catch {
              // Ignorieren falls MediaSource-Duration nicht gesetzt werden kann
            }
          }
        }

        for (const t of activeTracks) {
          const sb = mediaSource.addSourceBuffer(t.mime);
          const q: TrackBufferQueue = {
            sb,
            pending: [],
            trackId: t.id,
            lastEmitted: false,
          };
          sb.addEventListener('updateend', () => {
            if (!disposed) {
              pumpQueue(q);
            }
          });
          trackQueues.set(t.id, q);
          iso.setSegmentOptions(t.id, q, {
            nbSamples: 120,
            rapAlignement: true,
            normalizeAudioSampleEntriesForMSE: true,
          });
        }

        const initSegs = iso.initializeSegmentation('per-track');
        for (const seg of initSegs) {
          enqueueBuffer(seg.id, seg.buffer);
        }

        iso.onSegment = (
          id: number,
          _user: unknown,
          buffer: ArrayBuffer,
          sampleNum: number,
          isLast: boolean
        ) => {
          if (disposed) return;
          enqueueBuffer(id, buffer);
          try {
            iso.releaseUsedSamples(id, sampleNum);
          } catch {
            // Best effort
          }
          const q = trackQueues.get(id);
          if (q && isLast) {
            q.lastEmitted = true;
            tryFinalizeEndOfStream();
          }
        };

        iso.start();

        const durationSec =
          Number.isFinite(info.duration) && info.timescale > 0
            ? Math.round(info.duration / info.timescale)
            : 0;

        if (!seekApplied && resumeSec > 0 && (durationSec <= 0 || resumeSec < durationSec - 5)) {
          seekApplied = true;
          try {
            videoEl.currentTime = resumeSec;
          } catch {
            // Seek wird ggf. nach erstem Segment übernommen
          }
        }

        if (audioDropped && audioCodecStr) {
          onWarning?.(
            `Tonspur (${audioCodecStr}) wird im Browser-Decoder nicht unterstützt — Videospur läuft per MSE-Remux.`
          );
        }

        onReady?.({
          durationSec,
          videoCodec: videoCodecStr,
          audioCodec: audioCodecStr,
          audioDropped,
        });
      };

      const reader = response.body.getReader();
      let offset = 0;

      while (!disposed) {
        const { done, value } = await reader.read();
        if (done) {
          fetchCompleted = true;
          try {
            iso.flush();
          } catch {
            // Ignorieren
          }
          tryFinalizeEndOfStream();
          break;
        }
        if (!value || value.byteLength === 0) continue;

        if (
          !iso.moovStartFound &&
          ((Number.isFinite(totalBytes) &&
            totalBytes > MAX_NON_FASTSTART_BUFFER_BYTES &&
            offset > PROBE_BEFORE_MOOV_LIMIT_BYTES) ||
            offset > MAX_NON_FASTSTART_BUFFER_BYTES)
        ) {
          failOnce(
            'MP4-Metadaten (moov) liegen am Dateiende einer sehr großen Datei; Web-MSE-Pufferlimit erreicht.'
          );
          return;
        }

        const rawBuf = value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength);
        const mp4Buf = MP4BoxBuffer.fromArrayBuffer(rawBuf, offset);
        offset += value.byteLength;
        iso.appendBuffer(mp4Buf);
      }
    } catch (err) {
      if (disposed || (err instanceof DOMException && err.name === 'AbortError')) {
        return;
      }
      failOnce(
        err instanceof Error
          ? err.message
          : 'MP4-Stream konnte per MSE nicht vorbereitet werden.'
      );
    }
  };

  mediaSource.addEventListener('sourceopen', () => {
    void handleSourceOpen();
  });

  videoEl.src = objectUrl;

  function cleanup() {
    if (disposed) return;
    disposed = true;
    abortController.abort();
    for (const q of trackQueues.values()) {
      q.pending.length = 0;
    }
    trackQueues.clear();
    try {
      mp4boxfile?.stop();
    } catch {
      // Ignorieren
    }
    mp4boxfile = null;
    try {
      if (mediaSource.readyState === 'open') {
        mediaSource.endOfStream();
      }
    } catch {
      // Ignorieren
    }
    try {
      if (videoEl.src === objectUrl) {
        videoEl.removeAttribute('src');
        videoEl.load();
      }
    } catch {
      // Ignorieren
    }
    URL.revokeObjectURL(objectUrl);
  }

  return { cleanup };
}
