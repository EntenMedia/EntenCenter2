import type { ISOFile, Movie } from 'mp4box';
type Mp4BoxModule = typeof import('mp4box');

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

const PROBE_CHUNK_BYTES = 512 * 1024;
const STREAM_CHUNK_BYTES = 1536 * 1024;
const MAX_LINEAR_NON_FASTSTART_BYTES = 32 * 1024 * 1024;
const MAX_QUEUE_PENDING_BYTES = 8 * 1024 * 1024;
const MSE_BACK_BUFFER_SECONDS = 35;

interface TrackBufferQueue {
  sb: SourceBuffer;
  pending: ArrayBuffer[];
  pendingBytes: number;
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
  if (/^hvc1\./i.test(clean)) {
    out.push(clean.replace(/^hvc1\./i, 'hev1.'));
  } else if (/^hev1\./i.test(clean)) {
    out.push(clean.replace(/^hev1\./i, 'hvc1.'));
  } else if (/^avc[13]\./i.test(clean)) {
    out.push(
      'avc1.640029',
      'avc1.640028',
      'avc1.64001F',
      'avc1.4D401F',
      'avc1.4D401E',
      'avc1.58A01E',
      'avc1.42C01E',
      'avc1.42E01E'
    );
  } else if (/^mp4v\./i.test(clean)) {
    out.push('mp4v.20.9', 'mp4v.20.240', 'avc1.42E01E');
  } else if (/^mp4a\./i.test(clean)) {
    out.push('mp4a.40.2', 'mp4a.40.5', 'mp4a.40.29', 'mp4a.67', 'mp4a.6B');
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

function parseTotalFromContentRange(header: string | null): number {
  if (!header) return NaN;
  const m = /bytes\s+\d+-\d+\/(\d+)/i.exec(header);
  return m ? Number(m[1]) : NaN;
}

export function startMp4MsePlayback(options: StartMp4MseOptions): { cleanup: () => void } {
  const { url, videoEl, resumeSec = 0, onReady, onWarning, onError } = options;

  if (typeof MediaSource === 'undefined') {
    onError('MediaSource (MSE) wird in diesem Browser/WebView nicht unterstützt.');
    return { cleanup: () => {} };
  }

  const isTvMseDevice =
    typeof document !== 'undefined' && document.documentElement.dataset.isTv === 'true';
  const maxQueuePendingBytes = isTvMseDevice ? 4 * 1024 * 1024 : MAX_QUEUE_PENDING_BYTES;
  const backBufferKeepSeconds = isTvMseDevice ? 12 : MSE_BACK_BUFFER_SECONDS;

  let disposed = false;
  const abortController = new AbortController();
  const mediaSource = new MediaSource();
  const objectUrl = URL.createObjectURL(mediaSource);
  const trackQueues = new Map<number, TrackBufferQueue>();
  let mp4boxfile: ISOFile | null = null;
  let fetchCompleted = false;
  let errorDispatched = false;
  let seekApplied = false;
  let pendingResumeOffset: number | null = null;
  let drainResolvers: Array<() => void> = [];

  const wakeDrainWaiters = () => {
    const waiters = drainResolvers;
    drainResolvers = [];
    for (const resolve of waiters) {
      resolve();
    }
  };

  const getTotalQueuedBytes = (): number => {
    let sum = 0;
    for (const q of trackQueues.values()) {
      sum += q.pendingBytes;
    }
    return sum;
  };

  const waitForBufferDrain = async (): Promise<void> => {
    while (!disposed && getTotalQueuedBytes() > maxQueuePendingBytes) {
      await new Promise<void>((resolve) => {
        drainResolvers.push(resolve);
        window.setTimeout(resolve, 180);
      });
    }
  };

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
      // MediaSource ggf. bereits geschlossen
    }
  };

  const pumpQueue = (q: TrackBufferQueue) => {
    if (disposed || mediaSource.readyState !== 'open') return;
    if (q.sb.updating) return;

    const currentSec = videoEl.currentTime;
    if (
      Number.isFinite(currentSec) &&
      currentSec > backBufferKeepSeconds + 12 &&
      q.sb.buffered.length > 0
    ) {
      try {
        const bufferedStart = q.sb.buffered.start(0);
        const pruneEnd = Math.floor(currentSec - backBufferKeepSeconds);
        if (pruneEnd > bufferedStart + 8) {
          q.sb.remove(0, pruneEnd);
          return;
        }
      } catch {
        // Best-effort Bereinigung
      }
    }

    const next = q.pending.shift();
    if (!next) {
      wakeDrainWaiters();
      tryFinalizeEndOfStream();
      return;
    }
    q.pendingBytes = Math.max(0, q.pendingBytes - next.byteLength);
    try {
      q.sb.appendBuffer(next);
    } catch (err) {
      if (
        err instanceof DOMException &&
        err.name === 'QuotaExceededError' &&
        videoEl.currentTime > 15 &&
        !q.sb.updating
      ) {
        q.pending.unshift(next);
        q.pendingBytes += next.byteLength;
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
    q.pendingBytes += buffer.byteLength;
    pumpQueue(q);
  };

  const createConfiguredIsoFile = (mp4box: Mp4BoxModule): ISOFile => {
    const iso: ISOFile = mp4box.createFile(true);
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
            // Ignorieren
          }
        }
      }

      for (const t of activeTracks) {
        const sb = mediaSource.addSourceBuffer(t.mime);
        const q: TrackBufferQueue = {
          sb,
          pending: [],
          pendingBytes: 0,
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
          nbSamples: 90,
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

      if (!seekApplied && resumeSec > 5 && (durationSec <= 0 || resumeSec < durationSec - 5)) {
        seekApplied = true;
        try {
          const seekResult = iso.seek(resumeSec, true);
          if (seekResult && Number.isFinite(seekResult.offset) && seekResult.offset >= 0) {
            pendingResumeOffset = seekResult.offset;
          }
          videoEl.currentTime = seekResult?.time ?? resumeSec;
        } catch {
          // Best effort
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

    return iso;
  };

  const appendSlice = (
    mp4box: Mp4BoxModule,
    iso: ISOFile,
    bytes: Uint8Array,
    fileStart: number
  ): number | undefined => {
    const rawBuf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const mp4Buf = mp4box.MP4BoxBuffer.fromArrayBuffer(rawBuf, fileStart);
    return iso.appendBuffer(mp4Buf);
  };

  const runRangeGuidedPlayback = async (
    mp4box: Mp4BoxModule,
    iso: ISOFile,
    totalBytes: number,
    initialBytes: Uint8Array | null,
    initialNextPos: number | undefined
  ) => {
    let cursor =
      initialNextPos !== undefined &&
      Number.isFinite(initialNextPos) &&
      initialNextPos > (initialBytes?.byteLength ?? 0)
        ? initialNextPos
        : (initialBytes?.byteLength ?? 0);

    while (!disposed) {
      if (pendingResumeOffset !== null) {
        cursor = pendingResumeOffset;
        pendingResumeOffset = null;
      }

      if (cursor >= totalBytes) {
        fetchCompleted = true;
        try {
          iso.flush();
        } catch {
          // Ignorieren
        }
        tryFinalizeEndOfStream();
        break;
      }

      await waitForBufferDrain();
      if (disposed) return;

      const chunkSize = iso.moovStartFound ? STREAM_CHUNK_BYTES : PROBE_CHUNK_BYTES;
      const rangeEnd = Math.min(totalBytes - 1, cursor + chunkSize - 1);
      const res = await fetch(url, {
        method: 'GET',
        headers: {
          Range: `bytes=${cursor}-${rangeEnd}`,
        },
        signal: abortController.signal,
      });

      if (!res.ok && res.status !== 206) {
        failOnce(`MP4-Range-Stream lieferte HTTP ${res.status}`);
        return;
      }

      const buf = new Uint8Array(await res.arrayBuffer());
      if (disposed) return;
      if (buf.byteLength === 0) {
        fetchCompleted = true;
        try {
          iso.flush();
        } catch {
          // Ignorieren
        }
        tryFinalizeEndOfStream();
        break;
      }

      const chunkEnd = cursor + buf.byteLength;
      const nextPos = appendSlice(mp4box, iso, buf, cursor);
      if (pendingResumeOffset !== null) {
        cursor = pendingResumeOffset;
        pendingResumeOffset = null;
      } else if (nextPos !== undefined && Number.isFinite(nextPos) && nextPos > chunkEnd) {
        // Bei Non-Faststart MP4 springt mp4box per nextFileStart direkt über riesiges mdat zum moov-Atom am Dateiende
        cursor = nextPos;
      } else {
        cursor = chunkEnd;
      }
    }
  };

  const runLinearStreamPlayback = async (
    mp4box: Mp4BoxModule,
    iso: ISOFile,
    response: Response
  ) => {
    const contentLengthHeader = response.headers.get('Content-Length');
    const totalBytes = contentLengthHeader ? Number(contentLengthHeader) : NaN;
    if (!response.body) {
      failOnce('Streaming-Reader für MP4-MSE nicht verfügbar.');
      return;
    }

    const reader = response.body.getReader();
    let offset = 0;

    while (!disposed) {
      await waitForBufferDrain();
      if (disposed) return;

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

      if (!iso.moovStartFound && offset > MAX_LINEAR_NON_FASTSTART_BYTES) {
        failOnce(
          Number.isFinite(totalBytes)
            ? 'MP4-Metadaten (moov) liegen am Dateiende ohne HTTP-Range-Unterstützung.'
            : 'MP4-Metadaten (moov) konnten nicht rechtzeitig am Stream-Anfang gelesen werden.'
        );
        return;
      }

      appendSlice(mp4box, iso, value, offset);
      offset += value.byteLength;
    }
  };

  const handleSourceOpen = async () => {
    if (disposed) return;

    try {
      const mp4box = await import('mp4box');
      if (disposed || mediaSource.readyState !== 'open') return;
      const iso = createConfiguredIsoFile(mp4box);

      // Zuerst kleinen Anfangs-Range abfragen: erkennt gleichzeitig HTTP 206 + Total-Größe und lädt ftyp/Anfangs-Atome
      const probeEnd = PROBE_CHUNK_BYTES - 1;
      const probeRes = await fetch(url, {
        method: 'GET',
        headers: {
          Range: `bytes=0-${probeEnd}`,
        },
        signal: abortController.signal,
      });

      if (!probeRes.ok && probeRes.status !== 206) {
        failOnce(`MP4-Stream lieferte HTTP ${probeRes.status}`);
        return;
      }

      if (probeRes.status === 206) {
        const totalFromRange = parseTotalFromContentRange(probeRes.headers.get('Content-Range'));
        const initBuf = new Uint8Array(await probeRes.arrayBuffer());
        if (disposed) return;

        const nextPos = initBuf.byteLength > 0 ? appendSlice(mp4box, iso, initBuf, 0) : 0;
        const effectiveTotal = Number.isFinite(totalFromRange) && totalFromRange > 0 ? totalFromRange : NaN;
        if (Number.isFinite(effectiveTotal)) {
          await runRangeGuidedPlayback(mp4box, iso, effectiveTotal, initBuf, nextPos);
          return;
        }
      }

      // Server unterstützte keinen 206 Range-Stream -> Vollstream ab Start nutzen
      if (probeRes.status === 200) {
        await runLinearStreamPlayback(mp4box, iso, probeRes);
        return;
      }

      const fullRes = await fetch(url, {
        method: 'GET',
        signal: abortController.signal,
      });
      if (!fullRes.ok) {
        failOnce(`MP4-Stream lieferte HTTP ${fullRes.status}`);
        return;
      }
      await runLinearStreamPlayback(mp4box, iso, fullRes);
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
    wakeDrainWaiters();
    for (const q of trackQueues.values()) {
      q.pending.length = 0;
      q.pendingBytes = 0;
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
