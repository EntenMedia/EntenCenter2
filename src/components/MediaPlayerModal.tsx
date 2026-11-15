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
  Cast,
  Tv,
  Tablet,
  Smartphone,
  Monitor,
  ExternalLink,
  AlertCircle,
  Camera,
  SlidersHorizontal,
} from 'lucide-react';
import {
  NasMediaItem,
  NasSeriesEpisode,
  PlaybackQueueItem,
  SmartHomeRemoteState,
} from '../types/marcente';
import {
  CastStateSnapshot,
  disconnectChromecast,
  loadItemOnChromecast,
  readCastSnapshot,
  requestChromecastSession,
  subscribeCastState,
  syncChromecastPlayback,
} from '../lib/chromecast';

export type PlayerDeviceMode = 'tv' | 'tablet' | 'mobile' | 'desktop';

function detectPlayerDeviceMode(): PlayerDeviceMode {
  if (typeof window === 'undefined') return 'desktop';

  const ua = window.navigator.userAgent || '';
  const width = window.innerWidth;
  const height = window.innerHeight;
  const maxTouchPoints = window.navigator.maxTouchPoints || 0;
  const coarsePointer =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  const isStandaloneApp =
    (typeof window.matchMedia === 'function' &&
      (window.matchMedia('(display-mode: standalone)').matches ||
        window.matchMedia('(display-mode: fullscreen)').matches)) ||
    Boolean((window.navigator as { standalone?: boolean }).standalone);

  // 1. Smart TV / TV-Box / Spielkonsole / Big-Screen TV
  const isTvUa =
    /smart[- ]?tv|tizen|web0s|webos|android tv|googletv|bravia|appletv|aft[a-z0-9]|firetv|crkey|roku|xbox|playstation|kodi|viera|netcast|hbbtv/i.test(
      ua
    );
  if (isTvUa) return 'tv';

  // 2. Handy / Smartphone-App
  const isMobileUa =
    /iphone|ipod|android.*mobile|windows phone|blackberry|opera mini|iemobile/i.test(ua);
  if (
    isMobileUa ||
    (width < 768 && (coarsePointer || isStandaloneApp || maxTouchPoints > 0 || width < 640))
  ) {
    return 'mobile';
  }

  // 3. Tablet (inkl. iPadOS, Android-Tablets & Touch-Displays 768–1280px)
  const isIpadOs = /macintosh/i.test(ua) && maxTouchPoints > 1;
  const isAndroidTablet = /android/i.test(ua) && !/mobile/i.test(ua);
  const isTabletUa = /ipad|tablet|playbook|silk/i.test(ua) || isIpadOs || isAndroidTablet;
  if (
    isTabletUa ||
    (coarsePointer && Math.max(width, height) >= 768 && Math.min(width, height) >= 600)
  ) {
    return 'tablet';
  }

  // Großes 16:9 Vollbild ohne Touch & ohne Mauszeiger -> TV-Präsentation
  if (width >= 1920 && !coarsePointer && maxTouchPoints === 0 && Boolean(document.fullscreenElement)) {
    return 'tv';
  }

  return 'desktop';
}

const DEVICE_LABELS: Record<PlayerDeviceMode, string> = {
  tv: 'TV-Modus',
  tablet: 'Tablet-Modus',
  mobile: 'Handy-App',
  desktop: 'Kino-Modus',
};

interface MediaPlayerModalProps {
  item: NasMediaItem;
  queue: PlaybackQueueItem[];
  libraryItems: NasMediaItem[];
  onClose: () => void;
  onPlaybackEnded: () => void;
  onSyncProgress: (
    mediaId: string,
    watchedMinutes: number,
    incrementEpisode?: boolean
  ) => Promise<void>;
  onPlayNext: () => void;
  onPlayQueueIndex: (index: number) => void;
  onAddToQueue: (item: NasMediaItem, episode?: NasSeriesEpisode) => void;
  onRemoveFromQueue: (queueId: string) => void;
  onMoveQueueItem: (queueId: string, direction: 'up' | 'down') => void;
  onClearQueue: () => void;
  smartHomeState?: SmartHomeRemoteState | null;
}

export const MediaPlayerModal: React.FC<MediaPlayerModalProps> = ({
  item,
  queue,
  libraryItems,
  onClose,
  onPlaybackEnded,
  onSyncProgress,
  onPlayNext,
  onPlayQueueIndex,
  onAddToQueue,
  onRemoveFromQueue,
  onMoveQueueItem,
  onClearQueue,
  smartHomeState = null,
}) => {
  const initialStartMin =
    item.watchedMinutes >= item.totalDurationMinutes ? 0 : item.watchedMinutes;

  const [deviceMode, setDeviceMode] = useState<PlayerDeviceMode>(() => detectPlayerDeviceMode());
  const [isPlaying, setIsPlaying] = useState(true);
  const [currentMin, setCurrentMin] = useState(initialStartMin);
  const [selectedAudio, setSelectedAudio] = useState(item.audioTracks[0] ?? 'Standard');
  const [selectedSub, setSelectedSub] = useState(item.subtitles[0] ?? 'Aus');
  const [syncing, setSyncing] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);

  const [activeSheet, setActiveSheet] = useState<'none' | 'queue' | 'cast' | 'tracks'>('none');
  const [autoPlayNext, setAutoPlayNext] = useState<boolean>(true);
  const [quickAddMediaId, setQuickAddMediaId] = useState<string>(
    libraryItems[0]?.id ?? ''
  );
  const [quickAddEpisodeKey, setQuickAddEpisodeKey] = useState<string>('');
  const autoFinishedPathRef = useRef<string | null>(null);

  const [castSnapshot, setCastSnapshot] = useState<CastStateSnapshot>(() => readCastSnapshot());
  const [castBusy, setCastBusy] = useState<boolean>(false);
  const [castMessage, setCastMessage] = useState<string | null>(null);

  const [screenshotBusy, setScreenshotBusy] = useState(false);
  const [shutterFlash, setShutterFlash] = useState(false);
  const [screenshotNotice, setScreenshotNotice] = useState<string | null>(null);
  const [screenshotError, setScreenshotError] = useState<string | null>(null);

  const mediaImgRef = useRef<HTMLImageElement | null>(null);
  const playPauseBtnRef = useRef<HTMLButtonElement | null>(null);
  const hideControlsTimerRef = useRef<number | null>(null);
  const screenshotNoticeTimerRef = useRef<number | null>(null);

  // Aktives Bild für Episode oder Film bestimmen
  const activeFrameUrl = useMemo(() => {
    if (item.kind === 'series' && item.currentEpisode && item.episodes?.length) {
      const matchedEp = item.episodes.find(
        (ep) =>
          ep.season === item.currentEpisode?.season &&
          ep.episode === item.currentEpisode?.episode
      );
      if (matchedEp?.screenshotUrl) return matchedEp.screenshotUrl;
    }
    return item.coverUrl;
  }, [item]);

  // Automatische Live-Erkennung für TV, Tablet, Handy-App & Desktop
  useEffect(() => {
    const updateDevice = () => {
      setDeviceMode(detectPlayerDeviceMode());
    };
    updateDevice();
    window.addEventListener('resize', updateDevice);
    window.addEventListener('orientationchange', updateDevice);
    document.addEventListener('fullscreenchange', updateDevice);
    return () => {
      window.removeEventListener('resize', updateDevice);
      window.removeEventListener('orientationchange', updateDevice);
      document.removeEventListener('fullscreenchange', updateDevice);
    };
  }, []);

  // Body-Scroll sperren, solange der Player geöffnet ist (damit nichts aus der App durchscheint)
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  useEffect(() => {
    return subscribeCastState((next) => {
      setCastSnapshot(next);
    });
  }, []);

  const isCastConnected = castSnapshot.castState === 'CONNECTED';
  const lastSmartHomeSeqRef = useRef<number>(smartHomeState?.commandSeq ?? 0);

  // Auto-Hide Timer für die Player-Steuerung: während der Wiedergabe werden alle UI-Anzeigen ausgeblendet
  const wakeControls = useCallback(() => {
    setControlsVisible(true);
    if (hideControlsTimerRef.current !== null) {
      window.clearTimeout(hideControlsTimerRef.current);
      hideControlsTimerRef.current = null;
    }
    if (isPlaying && activeSheet === 'none') {
      hideControlsTimerRef.current = window.setTimeout(() => {
        setControlsVisible(false);
      }, 3200);
    }
  }, [isPlaying, activeSheet]);

  useEffect(() => {
    if (!isPlaying || activeSheet !== 'none') {
      setControlsVisible(true);
      if (hideControlsTimerRef.current !== null) {
        window.clearTimeout(hideControlsTimerRef.current);
        hideControlsTimerRef.current = null;
      }
      return;
    }
    wakeControls();
    return () => {
      if (hideControlsTimerRef.current !== null) {
        window.clearTimeout(hideControlsTimerRef.current);
        hideControlsTimerRef.current = null;
      }
    };
  }, [isPlaying, activeSheet, wakeControls]);

  useEffect(() => {
    if (deviceMode === 'tv' && controlsVisible && activeSheet === 'none') {
      playPauseBtnRef.current?.focus();
    }
  }, [deviceMode, controlsVisible, activeSheet]);

  useEffect(() => {
    return () => {
      if (screenshotNoticeTimerRef.current !== null) {
        window.clearTimeout(screenshotNoticeTimerRef.current);
      }
    };
  }, []);

  // Eingehende Google Home / Amazon Alexa Steuerbefehle direkt im Player spiegeln
  useEffect(() => {
    if (!smartHomeState || smartHomeState.commandSeq === lastSmartHomeSeqRef.current) return;
    lastSmartHomeSeqRef.current = smartHomeState.commandSeq;
    if (smartHomeState.playbackState === 'PLAYING') {
      setIsPlaying(true);
      if (isCastConnected) syncChromecastPlayback('play');
    } else if (
      smartHomeState.playbackState === 'PAUSED' ||
      smartHomeState.playbackState === 'IDLE'
    ) {
      setIsPlaying(false);
      if (isCastConnected) syncChromecastPlayback('pause');
    }
  }, [smartHomeState, isCastConnected]);

  // Wiedergabestatus sauber zurücksetzen, wenn Datei/Folge wechselt
  useEffect(() => {
    const startAt =
      item.watchedMinutes >= item.totalDurationMinutes ? 0 : item.watchedMinutes;
    setIsPlaying(true);
    setCurrentMin(startAt);
    setSelectedAudio(item.audioTracks[0] ?? 'Standard');
    setSelectedSub(item.subtitles[0] ?? 'Aus');
    autoFinishedPathRef.current = null;
    setControlsVisible(true);
  }, [item.id, item.nasPath, item.watchedMinutes, item.totalDurationMinutes, item.audioTracks, item.subtitles]);

  // Wenn eine Chromecast-Sitzung aktiv ist, neuen Titel/Folge automatisch auf das Gerät laden
  useEffect(() => {
    if (!isCastConnected) return;
    void loadItemOnChromecast(item, initialStartMin).then((loaded) => {
      if (loaded) {
        setCastMessage(
          `Wird auf ${castSnapshot.deviceName ?? 'Chromecast'} wiedergegeben.`
        );
      }
    });
  }, [isCastConnected, item.id, item.nasPath, initialStartMin, castSnapshot.deviceName]);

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

  // Fortschrittstimer während Wiedergabe
  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      setCurrentMin((prev) => {
        if (prev >= item.totalDurationMinutes) return item.totalDurationMinutes;
        return prev + 1;
      });
    }, 3000);
    return () => window.clearInterval(timer);
  }, [isPlaying, item.totalDurationMinutes]);

  // Bei Ende der Datei: Warteschlange fortsetzen oder automatisch zurück zur Startseite
  useEffect(() => {
    if (!isPlaying || currentMin < item.totalDurationMinutes) {
      return;
    }
    if (autoFinishedPathRef.current === item.nasPath) return;
    autoFinishedPathRef.current = item.nasPath;

    const finishTimer = window.setTimeout(async () => {
      setSyncing(true);
      try {
        await onSyncProgress(
          item.id,
          item.totalDurationMinutes,
          item.kind === 'series'
        );
      } finally {
        setSyncing(false);
        if (autoPlayNext && queue.length > 0) {
          onPlayNext();
        } else {
          onPlaybackEnded();
        }
      }
    }, 700);

    return () => window.clearTimeout(finishTimer);
  }, [
    isPlaying,
    autoPlayNext,
    queue.length,
    currentMin,
    item.totalDurationMinutes,
    item.id,
    item.kind,
    item.nasPath,
    onSyncProgress,
    onPlayNext,
    onPlaybackEnded,
  ]);

  const handleSaveProgress = useCallback(
    async (nextMinutes: number, nextEpisode = false) => {
      const clamped = Math.max(0, Math.min(item.totalDurationMinutes, nextMinutes));
      if (isCastConnected && !nextEpisode) {
        syncChromecastPlayback('seek', clamped);
      }
      setSyncing(true);
      try {
        await onSyncProgress(item.id, clamped, nextEpisode);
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
      if (isCastConnected) {
        syncChromecastPlayback(next ? 'play' : 'pause');
      }
      return next;
    });
    wakeControls();
  }, [isCastConnected, wakeControls]);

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
      const filename = `marcente_${slug || 'screenshot'}${epTag}${timeTag}.png`;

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

  // Tastatur- und TV-Fernbedienungs-Steuerung (D-Pad / Enter / Space / Zurück)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const targetTag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (targetTag === 'select' || targetTag === 'input') {
        if (e.key === 'Escape') {
          setActiveSheet('none');
        }
        return;
      }

      wakeControls();

      if (e.key === 'Escape' || (deviceMode === 'tv' && e.key === 'Backspace')) {
        e.preventDefault();
        if (activeSheet !== 'none') {
          setActiveSheet('none');
        } else {
          onClose();
        }
        return;
      }

      if (e.key === ' ' || e.key === 'MediaPlayPause') {
        e.preventDefault();
        handleTogglePlayPause();
        return;
      }

      if (e.key === 'ArrowRight' && item.kind !== 'image') {
        e.preventDefault();
        void handleSaveProgress(Math.min(item.totalDurationMinutes, currentMin + 5));
        return;
      }

      if (e.key === 'ArrowLeft' && item.kind !== 'image') {
        e.preventDefault();
        void handleSaveProgress(Math.max(0, currentMin - 5));
        return;
      }

      if (e.key === 's' || e.key === 'S') {
        e.preventDefault();
        void handleTakeScreenshot();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    deviceMode,
    activeSheet,
    item.kind,
    item.totalDurationMinutes,
    currentMin,
    wakeControls,
    onClose,
    handleTogglePlayPause,
    handleSaveProgress,
    handleTakeScreenshot,
  ]);

  const handleConnectChromecast = async () => {
    setCastBusy(true);
    setCastMessage(null);
    try {
      const result = await requestChromecastSession(item, currentMin);
      setCastMessage(result.message);
      setCastSnapshot(readCastSnapshot());
    } finally {
      setCastBusy(false);
    }
  };

  const handleResendToChromecast = async () => {
    setCastBusy(true);
    try {
      const loaded = await loadItemOnChromecast(item, currentMin);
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
    if (queue.length === 0 || syncing) return;
    setSyncing(true);
    try {
      await onSyncProgress(item.id, currentMin, false);
    } finally {
      setSyncing(false);
      onPlayNext();
    }
  };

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

  const progressPct = Math.min(
    100,
    Math.round((currentMin / Math.max(1, item.totalDurationMinutes)) * 100)
  );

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
    if (activeSheet !== 'none') {
      setActiveSheet('none');
      return;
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

  return (
    <div
      className="fixed inset-0 z-[100] bg-black text-white flex flex-col overflow-hidden select-none"
      role="dialog"
      aria-modal="true"
      aria-label={`Player für ${item.title}`}
      onMouseMove={() => {
        if (!isTouchDevice) wakeControls();
      }}
    >
      {/* Vollbild-Medienfläche ohne störende App-Anzeigen oder Werbung */}
      <div
        className="relative flex-1 w-full h-full bg-black flex items-center justify-center overflow-hidden"
        onClick={handleStageTap}
      >
        <img
          ref={mediaImgRef}
          src={activeFrameUrl}
          alt={item.title}
          referrerPolicy="no-referrer"
          className={`w-full h-full object-contain transition-opacity duration-300 ${
            isPlaying ? 'opacity-100' : 'opacity-80'
          }`}
        />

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
            controlsVisible ? 'opacity-100' : 'opacity-0'
          } bg-gradient-to-b from-black/75 via-transparent to-black/85`}
        />

        {/* Untertitel im Bild (nur wenn explizit aktiviert) */}
        {selectedSub !== 'Aus' && (
          <div
            className={`absolute inset-x-0 flex justify-center px-4 sm:px-8 pointer-events-none transition-all duration-200 ${
              controlsVisible ? (isMobile ? 'bottom-44' : 'bottom-36') : 'bottom-8 sm:bottom-12'
            }`}
          >
            <div
              className={`px-4 py-1.5 bg-black/80 rounded-md text-white text-center max-w-3xl ${
                isTv ? 'text-xl sm:text-2xl' : isMobile ? 'text-xs' : 'text-sm sm:text-base'
              }`}
            >
              {isPlaying
                ? `[${selectedSub}] Direkte NAS-Wiedergabe · ${item.title}`
                : `[${selectedSub}] Pausiert`}
            </div>
          </div>
        )}

        {/* Obere Player-Leiste (blendet bei Wiedergabe automatisch aus) */}
        <div
          onClick={(e) => e.stopPropagation()}
          className={`absolute top-0 inset-x-0 z-20 transition-all duration-200 ${
            controlsVisible
              ? 'opacity-100 translate-y-0'
              : 'opacity-0 -translate-y-3 pointer-events-none'
          } ${
            isTv
              ? 'px-10 pt-8 pb-6'
              : isMobile
                ? 'px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3'
                : 'px-5 sm:px-7 pt-5 pb-4'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-slate-300 text-xs mb-0.5">
                <DeviceIcon className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span className="truncate">{DEVICE_LABELS[deviceMode]}</span>
                {item.currentEpisode && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="truncate tabular-nums">
                      S{String(item.currentEpisode.season).padStart(2, '0')}E
                      {String(item.currentEpisode.episode).padStart(2, '0')}
                    </span>
                  </>
                )}
              </div>
              <h3
                className={`font-display font-bold text-white truncate ${
                  isTv ? 'text-2xl lg:text-3xl' : isMobile ? 'text-base' : 'text-lg sm:text-xl'
                }`}
              >
                {item.title}
              </h3>
              {item.currentEpisode && !isMobile && (
                <p className={`text-slate-300 truncate ${isTv ? 'text-base mt-1' : 'text-xs mt-0.5'}`}>
                  Staffel {item.currentEpisode.season} · Folge {item.currentEpisode.episode} —{' '}
                  {item.currentEpisode.title}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={screenshotBusy}
                onClick={() => void handleTakeScreenshot()}
                title="Screenshot lokal auf diesem Gerät speichern"
                aria-label="Screenshot lokal speichern"
                className={`${btnMinTouch} ${focusRingClass} px-3 py-2 rounded-xl bg-black/70 hover:bg-slate-900 border border-slate-700/90 text-slate-100 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap`}
              >
                <Camera className={`${isTv ? 'w-5 h-5' : 'w-4 h-4'} text-amber-400`} />
                <span className={isMobile ? 'sr-only' : 'inline'}>Screenshot</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (activeSheet !== 'cast' && castSnapshot.castState === 'NOT_CONNECTED') {
                    setActiveSheet('cast');
                    void handleConnectChromecast();
                  } else {
                    setActiveSheet((prev) => (prev === 'cast' ? 'none' : 'cast'));
                  }
                }}
                aria-expanded={activeSheet === 'cast'}
                aria-label="Chromecast-Übertragung"
                className={`${btnMinTouch} ${focusRingClass} px-3 py-2 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                  isCastConnected
                    ? 'bg-amber-400 border-amber-300 text-slate-950 font-semibold'
                    : activeSheet === 'cast'
                      ? 'bg-slate-900 border-amber-400/70 text-amber-300'
                      : 'bg-black/70 hover:bg-slate-900 border-slate-700/90 text-slate-100'
                }`}
              >
                <Cast className={isTv ? 'w-5 h-5' : 'w-4 h-4'} />
                <span className={isMobile ? 'sr-only' : 'hidden sm:inline'}>
                  {isCastConnected ? castSnapshot.deviceName || 'Cast aktiv' : 'Chromecast'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveSheet((prev) => (prev === 'queue' ? 'none' : 'queue'))}
                aria-expanded={activeSheet === 'queue'}
                aria-label={`Warteschlange (${queue.length})`}
                className={`${btnMinTouch} ${focusRingClass} px-3 py-2 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                  activeSheet === 'queue'
                    ? 'bg-amber-400 border-amber-300 text-slate-950 font-semibold'
                    : 'bg-black/70 hover:bg-slate-900 border-slate-700/90 text-slate-100'
                }`}
              >
                <ListVideo className={isTv ? 'w-5 h-5' : 'w-4 h-4'} />
                <span className="tabular-nums">
                  {isMobile ? queue.length : `Warteschlange (${queue.length})`}
                </span>
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label="Player schließen"
                className={`${btnMinTouch} ${focusRingClass} px-2.5 py-2 rounded-xl bg-black/70 hover:bg-slate-900 text-slate-100 border border-slate-700/90 flex items-center justify-center transition-colors`}
              >
                <X className={isTv ? 'w-6 h-6' : 'w-5 h-5'} />
              </button>
            </div>
          </div>

          {/* Lokale Screenshot-Rückmeldung oder Chromecast-Hinweis nur im HUD */}
          {(screenshotNotice || screenshotError || isCastConnected) && (
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              {screenshotNotice && (
                <div
                  role="status"
                  className="px-3 py-1.5 rounded-lg bg-emerald-950/90 border border-emerald-700/70 text-xs text-emerald-200 flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="truncate">{screenshotNotice}</span>
                </div>
              )}
              {screenshotError && (
                <div
                  role="alert"
                  className="px-3 py-1.5 rounded-lg bg-rose-950/90 border border-rose-700/70 text-xs text-rose-200 flex items-center gap-1.5"
                >
                  <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  <span className="truncate">{screenshotError}</span>
                </div>
              )}
              {isCastConnected && (
                <div className="px-3 py-1.5 rounded-lg bg-black/80 border border-amber-400/50 text-xs text-amber-200 flex items-center gap-1.5">
                  <Tv className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="truncate">
                    Cast aktiv: {castSnapshot.deviceName ?? 'Chromecast-Empfänger'}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Untere Player-Steuerung (blendet bei Wiedergabe automatisch aus) */}
        <div
          onClick={(e) => e.stopPropagation()}
          className={`absolute bottom-0 inset-x-0 z-20 transition-all duration-200 ${
            controlsVisible
              ? 'opacity-100 translate-y-0'
              : 'opacity-0 translate-y-3 pointer-events-none'
          } ${
            isTv
              ? 'px-10 pb-8 pt-6 space-y-4'
              : isMobile
                ? 'px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 space-y-3'
                : 'px-5 sm:px-7 pb-5 pt-4 space-y-3'
          }`}
        >
          {/* Scrubber / Fortschritt */}
          <div className="space-y-1.5">
            <input
              type="range"
              min={0}
              max={item.totalDurationMinutes}
              value={currentMin}
              onChange={(e) => {
                setCurrentMin(Number(e.target.value));
                wakeControls();
              }}
              onMouseUp={() => void handleSaveProgress(currentMin)}
              onTouchEnd={() => void handleSaveProgress(currentMin)}
              className={`w-full accent-amber-400 cursor-pointer ${isTv ? 'h-2.5' : 'h-1.5'}`}
              aria-label="Wiedergabeposition"
            />
            <div
              className={`flex items-center justify-between font-mono tabular-nums text-slate-300 ${
                isTv ? 'text-sm' : 'text-xs'
              }`}
            >
              <span>
                {currentMin} Min. / {item.totalDurationMinutes} Min. ({progressPct}%)
              </span>
              {syncing && <span className="text-amber-300">Synchronisiere…</span>}
            </div>
          </div>

          {/* Steuerungsbuttons nach Geräteklasse */}
          <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                ref={playPauseBtnRef}
                type="button"
                onClick={handleTogglePlayPause}
                className={`${btnMinTouch} ${focusRingClass} ${
                  isTv ? 'px-6 text-sm' : 'px-4 text-xs'
                } py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap`}
              >
                {isPlaying ? (
                  <Pause className={isTv ? 'w-5 h-5' : 'w-4 h-4'} />
                ) : (
                  <Play className={isTv ? 'w-5 h-5' : 'w-4 h-4'} />
                )}
                <span>
                  {item.kind === 'image'
                    ? isPlaying
                      ? 'Pause'
                      : 'Diashow'
                    : isPlaying
                      ? 'Pause'
                      : 'Abspielen'}
                </span>
              </button>

              {item.kind !== 'image' && (
                <>
                  <button
                    type="button"
                    disabled={syncing}
                    onClick={() => void handleSaveProgress(Math.max(0, currentMin - 5))}
                    aria-label="5 Minuten zurück"
                    className={`${btnMinTouch} ${focusRingClass} px-3 py-2 rounded-xl bg-black/75 hover:bg-slate-900 text-slate-100 border border-slate-700 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap`}
                  >
                    <SkipBack className="w-4 h-4" />
                    <span>-5m</span>
                  </button>

                  <button
                    type="button"
                    disabled={syncing}
                    onClick={() =>
                      void handleSaveProgress(Math.min(item.totalDurationMinutes, currentMin + 15))
                    }
                    aria-label="15 Minuten vorspulen"
                    className={`${btnMinTouch} ${focusRingClass} px-3 py-2 rounded-xl bg-black/75 hover:bg-slate-900 text-slate-100 border border-slate-700 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap`}
                  >
                    <SkipForward className="w-4 h-4" />
                    <span>+15m</span>
                  </button>
                </>
              )}

              {item.kind === 'series' && !isMobile && (
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => void handleSaveProgress(0, true)}
                  className={`${btnMinTouch} ${focusRingClass} px-3 py-2 rounded-xl bg-black/75 hover:bg-slate-900 text-amber-300 border border-slate-700 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap`}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Folge abschließen</span>
                </button>
              )}

              {queue.length > 0 && (
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => void handleAdvanceToNext()}
                  className={`${btnMinTouch} ${focusRingClass} px-3 py-2 rounded-xl bg-black/75 hover:bg-amber-400 text-amber-300 hover:text-slate-950 border border-amber-400/50 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap`}
                >
                  <SkipForward className="w-4 h-4" />
                  <span>{item.kind === 'image' ? 'Nächstes' : 'Nächster'}</span>
                </button>
              )}
            </div>

            {/* Tonspur & Untertitel: Kompakt als Drawer auf Handy/Tablet, direkt im HUD auf TV/Desktop */}
            {item.kind !== 'image' &&
              (isTouchDevice ? (
                <button
                  type="button"
                  onClick={() => setActiveSheet((prev) => (prev === 'tracks' ? 'none' : 'tracks'))}
                  aria-expanded={activeSheet === 'tracks'}
                  className={`${btnMinTouch} ${focusRingClass} px-3 py-2 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                    activeSheet === 'tracks'
                      ? 'bg-amber-400 border-amber-300 text-slate-950 font-semibold'
                      : 'bg-black/75 hover:bg-slate-900 border-slate-700 text-slate-100'
                  }`}
                >
                  <SlidersHorizontal className="w-4 h-4" />
                  <span>Ton &amp; UT</span>
                </button>
              ) : (
                <div className="flex flex-wrap items-center gap-2.5 text-xs">
                  <label className="flex items-center gap-1.5 text-slate-200">
                    <Volume2 className="w-4 h-4 text-slate-400" />
                    <select
                      value={selectedAudio}
                      onChange={(e) => setSelectedAudio(e.target.value)}
                      className={`${btnMinTouch} ${focusRingClass} bg-black/80 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-white`}
                    >
                      {item.audioTracks.map((track) => (
                        <option key={track} value={track}>
                          {track}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex items-center gap-1.5 text-slate-200">
                    <Subtitles className="w-4 h-4 text-slate-400" />
                    <select
                      value={selectedSub}
                      onChange={(e) => setSelectedSub(e.target.value)}
                      className={`${btnMinTouch} ${focusRingClass} bg-black/80 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-white`}
                    >
                      <option value="Aus">Untertitel: Aus</option>
                      {item.subtitles.map((sub) => (
                        <option key={sub} value={sub}>
                          {sub}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              ))}
          </div>
        </div>

        {/* Slide-Up Sheet / Drawer für Warteschlange, Chromecast oder Ton/Untertitel */}
        {activeSheet !== 'none' && (
          <div
            onClick={(e) => e.stopPropagation()}
            className={`absolute inset-x-0 bottom-0 z-30 bg-[#0D111A]/95 backdrop-blur-md border-t border-slate-800 shadow-2xl max-h-[75dvh] overflow-y-auto ${
              isTouchDevice ? 'rounded-t-3xl p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]' : 'p-6'
            }`}
          >
            {isTouchDevice && (
              <div className="w-10 h-1.5 bg-slate-700 rounded-full mx-auto mb-3" />
            )}

            <div className="max-w-4xl mx-auto space-y-4">
              {/* Sheet Header */}
              <div className="flex items-center justify-between gap-3">
                <h4 className="font-display text-sm sm:text-base font-semibold text-white">
                  {activeSheet === 'cast'
                    ? 'Google Chromecast / Cast-Gerät'
                    : activeSheet === 'tracks'
                      ? 'Tonspur, Untertitel & Folge'
                      : `Wiedergabe-Warteschlange (${queue.length})`}
                </h4>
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

              {/* Ton & Untertitel Drawer (für Tablet & Handy-App) */}
              {activeSheet === 'tracks' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="space-y-1.5 text-xs">
                      <span className="text-slate-300 flex items-center gap-1.5">
                        <Volume2 className="w-4 h-4 text-amber-400" />
                        <span>Tonspur</span>
                      </span>
                      <select
                        value={selectedAudio}
                        onChange={(e) => setSelectedAudio(e.target.value)}
                        className="w-full min-h-[44px] bg-[#121722] border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                      >
                        {item.audioTracks.map((track) => (
                          <option key={track} value={track}>
                            {track}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="space-y-1.5 text-xs">
                      <span className="text-slate-300 flex items-center gap-1.5">
                        <Subtitles className="w-4 h-4 text-amber-400" />
                        <span>Untertitel</span>
                      </span>
                      <select
                        value={selectedSub}
                        onChange={(e) => setSelectedSub(e.target.value)}
                        className="w-full min-h-[44px] bg-[#121722] border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                      >
                        <option value="Aus">Untertitel: Aus</option>
                        {item.subtitles.map((sub) => (
                          <option key={sub} value={sub}>
                            {sub}
                          </option>
                        ))}
                      </select>
                    </label>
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

              {/* Chromecast Sheet */}
              {activeSheet === 'cast' && (
                <div className="space-y-3">
                  <p className="text-xs text-slate-300">
                    {isCastConnected
                      ? `Verbunden mit ${castSnapshot.deviceName ?? 'Chromecast-Empfänger'}`
                      : castSnapshot.castState === 'NOT_CONNECTED'
                        ? 'Google Cast bereit · Empfänger im WLAN auswählen'
                        : castSnapshot.castState === 'NO_DEVICES_AVAILABLE'
                          ? 'Aktuell kein Chromecast-Gerät im WLAN gefunden'
                          : castSnapshot.isEmbeddedFrame
                            ? 'Im Vorschau-Frame eingeschränkt · Chrome/Edge im eigenen Tab unterstützt Cast'
                            : 'Google Cast SDK wird initialisiert oder nicht vom Browser unterstützt'}
                  </p>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={castBusy}
                      onClick={() => void handleConnectChromecast()}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <Cast className="w-4 h-4" />
                      <span>
                        {castBusy
                          ? 'Suche Gerät...'
                          : isCastConnected
                            ? 'Gerät wechseln'
                            : 'Mit Chromecast verbinden'}
                      </span>
                    </button>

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

                    {castSnapshot.isEmbeddedFrame && !isCastConnected && (
                      <a
                        href={window.location.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#121722] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-amber-300 flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <ExternalLink className="w-4 h-4" />
                        <span>Tab für Cast öffnen</span>
                      </a>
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
                    <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={autoPlayNext}
                        onChange={(e) => setAutoPlayNext(e.target.checked)}
                        className="accent-amber-400 rounded w-4 h-4"
                      />
                      <span>Automatisch nacheinander abspielen</span>
                    </label>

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

                  {queue.length === 0 ? (
                    <p className="text-xs text-slate-400 py-1">
                      Noch keine weiteren Titel eingereiht. Nach Ende dieser Datei kehrt der Player automatisch zur Startseite zurück.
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
                              src={entry.media.coverUrl}
                              alt={entry.media.title}
                              referrerPolicy="no-referrer"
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
                        aria-label="Film oder Serie für Warteschlange auswählen"
                        value={quickAddMedia?.id ?? ''}
                        onChange={(e) => setQuickAddMediaId(e.target.value)}
                        className="flex-1 min-w-[160px] min-h-[44px] bg-[#121722] border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
                      >
                        {libraryItems.map((libItem) => (
                          <option key={libItem.id} value={libItem.id}>
                            {libItem.title} ({libItem.kind === 'series' ? 'Serie' : 'Film'})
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
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
