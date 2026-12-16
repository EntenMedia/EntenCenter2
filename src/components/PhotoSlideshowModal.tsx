import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  FolderOpen,
  Info,
  Maximize2,
  Minimize2,
  Minus,
  Music,
  Pause,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  RotateCw,
  Shuffle,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Star,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  DEFAULT_PHOTO_SLIDESHOW_OPTIONS,
  NasMediaItem,
  NasMusicPlaylist,
  normalizePhotoSlideshowOptions,
  PhotoExifInfo,
  PhotoSlideshowOptions,
  PhotoSlideshowTransition,
} from '../types/marcente';
import { isLocalFallbackToken } from '../lib/localBufferStore';
import { getNasBaseUrl, nasFetch, resolvePlayableNasMediaUrl } from '../lib/nasClient';
import {
  applyMediaReplayGain,
  classifyMediaAudioFilterSupport,
  setDesiredReplayGainForElement,
} from '../lib/audioEqualizer';
import {
  extractPhotoAlbumFolder,
  formatExifCameraLabel,
  formatExifDateGerman,
  formatExifExposureLine,
  normalizeSlideshowAlbumKey,
} from '../lib/photoAlbums';
import { MISSING_MEDIA_COVER_URL, resolveEffectiveMediaCoverUrl } from '../data/coverAssets';

export interface PhotoSlideshowModalProps {
  open: boolean;
  images: NasMediaItem[];
  initialIndex?: number;
  musicTracks: NasMediaItem[];
  musicPlaylists?: NasMusicPlaylist[];
  initialOptions?: Partial<PhotoSlideshowOptions> | null;
  initialMusicItemId?: string | null;
  favoritePhotoIds?: string[];
  onToggleFavoritePhoto?: (photoId: string) => void;
  replayGainEnabled?: boolean;
  authToken?: string | null;
  albumTitle?: string | null;
  onSaveOptions?: (nextOptions: PhotoSlideshowOptions) => void;
  onClose: () => void;
}

interface ActiveSlideLayer {
  photo: NasMediaItem;
  url: string;
  renderKey: number;
  variant: 'a' | 'b';
}

const INTERVAL_PRESETS = [3, 5, 8, 12, 20, 30, 60];

const TRANSITION_OPTIONS: Array<{
  id: PhotoSlideshowTransition;
  label: string;
  hint: string;
}> = [
  { id: 'fade', label: 'Überblenden', hint: 'Sanfter Crossfade' },
  { id: 'slide', label: 'Gleiten', hint: 'Seitliches Schieben' },
  { id: 'zoom', label: 'Zoom', hint: 'Dynamische Tiefe' },
  { id: 'ken_burns', label: 'Ken Burns', hint: 'Kamerafahrt & Blende' },
  { id: 'blur', label: 'Weichzeichner', hint: 'Filmische Unschärfe' },
  { id: 'cut', label: 'Harter Schnitt', hint: 'Direkter Wechsel' },
];

function resolvePhotoUrl(photo: NasMediaItem | null | undefined, useFallbackCover = false): string {
  if (!photo) return '';
  if (!useFallbackCover) {
    return (
      resolvePlayableNasMediaUrl(photo) ||
      photo.mediaUrl ||
      resolveEffectiveMediaCoverUrl(photo) ||
      MISSING_MEDIA_COVER_URL
    );
  }
  return resolveEffectiveMediaCoverUrl(photo) || MISSING_MEDIA_COVER_URL;
}

function buildSlideshowOrder(
  sourceImages: NasMediaItem[],
  startIndex: number,
  shuffle: boolean
): NasMediaItem[] {
  if (sourceImages.length === 0) return [];
  const safeStart = Math.max(0, Math.min(sourceImages.length - 1, startIndex));
  if (!shuffle) return sourceImages;
  const starter = sourceImages[safeStart];
  const rest = sourceImages.filter((_, idx) => idx !== safeStart);
  for (let i = rest.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return [starter, ...rest];
}

export const PhotoSlideshowModal: React.FC<PhotoSlideshowModalProps> = ({
  open,
  images,
  initialIndex = 0,
  musicTracks,
  musicPlaylists = [],
  initialOptions,
  initialMusicItemId = undefined,
  favoritePhotoIds = [],
  onToggleFavoritePhoto,
  replayGainEnabled = true,
  authToken = null,
  albumTitle = null,
  onSaveOptions,
  onClose,
}) => {
  const [options, setOptions] = useState<PhotoSlideshowOptions>(() =>
    normalizePhotoSlideshowOptions(initialOptions)
  );
  const [orderedImages, setOrderedImages] = useState<NasMediaItem[]>([]);
  const [currentIdx, setCurrentIdx] = useState<number>(0);
  const [playing, setPlaying] = useState<boolean>(true);
  const [reachedEnd, setReachedEnd] = useState<boolean>(false);
  const [showHud, setShowHud] = useState<boolean>(true);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [exifOpen, setExifOpen] = useState<boolean>(false);
  const [musicMuted, setMusicMuted] = useState<boolean>(false);
  const [bgTrackIdx, setBgTrackIdx] = useState<number>(0);
  const [direction, setDirection] = useState<'next' | 'prev'>('next');
  const [slideProgressPct, setSlideProgressPct] = useState<number>(0);
  const [remainingSecDisplay, setRemainingSecDisplay] = useState<number>(options.intervalSec);
  const [fallbackImageIds, setFallbackImageIds] = useState<Record<string, boolean>>({});
  const [zoom, setZoom] = useState<number>(1);
  const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState<boolean>(false);
  const [rotationMap, setRotationMap] = useState<Record<string, number>>({});
  const [exifCache, setExifCache] = useState<Record<string, PhotoExifInfo | null>>({});
  const [exifLoading, setExifLoading] = useState<boolean>(false);

  const renderCounterRef = useRef<number>(1);
  const [exitingSlide, setExitingSlide] = useState<ActiveSlideLayer | null>(null);
  const exitClearTimerRef = useRef<number | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const panDragRef = useRef<{
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);
  const pinchStartRef = useRef<{ dist: number; zoom: number } | null>(null);
  const hudTimerRef = useRef<number | null>(null);
  const bgAudioRef = useRef<HTMLAudioElement | null>(null);
  const elapsedMsRef = useRef<number>(0);
  const lastTickRef = useRef<number>(0);

  // Sync saved preferences when modal opens
  const prevOpenRef = useRef<boolean>(false);
  useEffect(() => {
    if (open && !prevOpenRef.current) {
      const normalized = normalizePhotoSlideshowOptions(initialOptions);
      const albumKey = normalizeSlideshowAlbumKey(albumTitle);
      const coupledForAlbum =
        albumKey && normalized.albumSoundtracks?.[albumKey]
          ? normalized.albumSoundtracks[albumKey]
          : undefined;
      const resolvedMusicId =
        initialMusicItemId !== undefined
          ? initialMusicItemId
          : coupledForAlbum ?? normalized.musicItemId ?? null;
      const mergedOptions = normalizePhotoSlideshowOptions({
        ...normalized,
        musicItemId: resolvedMusicId,
      });
      setOptions(mergedOptions);
      setBgTrackIdx(0);
      const nextOrder = buildSlideshowOrder(images, initialIndex, mergedOptions.shuffle);
      setOrderedImages(nextOrder);
      setCurrentIdx(
        mergedOptions.shuffle
          ? 0
          : Math.max(0, Math.min(Math.max(0, nextOrder.length - 1), initialIndex))
      );
      setPlaying(true);
      setReachedEnd(false);
      setShowHud(true);
      setSettingsOpen(false);
      setExifOpen(false);
      setZoom(1);
      setPanOffset({ x: 0, y: 0 });
      setExitingSlide(null);
      setFallbackImageIds({});
      elapsedMsRef.current = 0;
      setSlideProgressPct(0);
      setRemainingSecDisplay(mergedOptions.intervalSec);
      renderCounterRef.current += 1;
    }
    prevOpenRef.current = open;
  }, [open, images, initialIndex, initialOptions, initialMusicItemId, albumTitle]);

  // Keep orderedImages updated if source images change while open without reshuffling unpredictably
  useEffect(() => {
    if (!open) return;
    setOrderedImages((prev) => {
      if (prev.length === 0) {
        return buildSlideshowOrder(images, initialIndex, options.shuffle);
      }
      const byId = new Map(images.map((im) => [im.id, im]));
      const updated = prev
        .map((old) => byId.get(old.id))
        .filter((im): im is NasMediaItem => Boolean(im));
      const seen = new Set(updated.map((im) => im.id));
      for (const im of images) {
        if (!seen.has(im.id)) updated.push(im);
      }
      return updated;
    });
  }, [open, images, initialIndex, options.shuffle]);

  const updateOptions = useCallback(
    (updater: (prev: PhotoSlideshowOptions) => PhotoSlideshowOptions) => {
      setOptions((prev) => {
        const next = normalizePhotoSlideshowOptions(updater(prev));
        if (next.shuffle !== prev.shuffle) {
          const currentPhoto = orderedImages[currentIdx];
          const currentInSourceIdx = currentPhoto
            ? Math.max(
                0,
                images.findIndex((im) => im.id === currentPhoto.id)
              )
            : initialIndex;
          const rebuilt = buildSlideshowOrder(images, currentInSourceIdx, next.shuffle);
          setOrderedImages(rebuilt);
          if (next.shuffle) {
            setCurrentIdx(0);
          } else if (currentPhoto) {
            const idx = rebuilt.findIndex((im) => im.id === currentPhoto.id);
            setCurrentIdx(idx >= 0 ? idx : 0);
          }
        }
        onSaveOptions?.(next);
        return next;
      });
    },
    [orderedImages, currentIdx, images, initialIndex, onSaveOptions]
  );

  const resetOptionsToDefault = useCallback(() => {
    updateOptions(() => DEFAULT_PHOTO_SLIDESHOW_OPTIONS);
  }, [updateOptions]);

  const activePhoto = orderedImages[currentIdx] ?? orderedImages[0] ?? null;

  const activePhotoUrl = useMemo(
    () => resolvePhotoUrl(activePhoto, Boolean(activePhoto && fallbackImageIds[activePhoto.id])),
    [activePhoto, fallbackImageIds]
  );

  const activePhotoId = activePhoto?.id ?? null;
  const activeRotationDeg = activePhotoId ? rotationMap[activePhotoId] ?? 0 : 0;
  const activeExif = activePhoto
    ? activePhoto.exif ?? (activePhotoId ? exifCache[activePhotoId] ?? null : null)
    : null;
  const activeAlbumFolder = activePhoto
    ? albumTitle || activeExif?.albumName || extractPhotoAlbumFolder(activePhoto).albumName
    : null;
  const favoritePhotoSet = useMemo(() => new Set(favoritePhotoIds), [favoritePhotoIds]);
  const isActivePhotoFavorite = Boolean(activePhotoId && favoritePhotoSet.has(activePhotoId));
  const activeAlbumSoundtrackKey = useMemo(
    () => normalizeSlideshowAlbumKey(albumTitle || activeAlbumFolder),
    [albumTitle, activeAlbumFolder]
  );

  const handleSelectSlideshowSoundtrack = useCallback(
    (nextMusicId: string | null) => {
      setBgTrackIdx(0);
      updateOptions((prev) => {
        const nextMap = { ...(prev.albumSoundtracks ?? {}) };
        if (activeAlbumSoundtrackKey) {
          if (nextMusicId) {
            nextMap[activeAlbumSoundtrackKey] = nextMusicId;
          } else {
            delete nextMap[activeAlbumSoundtrackKey];
          }
        }
        return {
          ...prev,
          musicItemId: nextMusicId,
          albumSoundtracks: nextMap,
        };
      });
    },
    [activeAlbumSoundtrackKey, updateOptions]
  );

  // Reset zoom/pan when switching slide
  useEffect(() => {
    setZoom(1);
    setPanOffset({ x: 0, y: 0 });
  }, [activePhotoId]);

  // Fetch EXIF metadata for active photo on demand and cache it
  useEffect(() => {
    if (!open || !activePhoto || !authToken || isLocalFallbackToken(authToken)) return;
    if (activePhoto.exif || Object.prototype.hasOwnProperty.call(exifCache, activePhoto.id)) {
      return;
    }
    let cancelled = false;
    setExifLoading(true);
    void nasFetch(`/api/nas/media/${encodeURIComponent(activePhoto.id)}/exif`, {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then(async (res) => {
        if (!res.ok) return null;
        const data = (await res.json().catch(() => null)) as { exif?: PhotoExifInfo | null } | null;
        return data?.exif ?? null;
      })
      .then((parsed) => {
        if (!cancelled) {
          setExifCache((prev) => {
            const next: Record<string, PhotoExifInfo | null> = { ...prev, [activePhoto.id]: parsed };
            const keys = Object.keys(next);
            if (keys.length > 60) {
              for (const k of keys.slice(0, keys.length - 60)) {
                delete next[k];
              }
            }
            return next;
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setExifCache((prev) => {
            const next: Record<string, PhotoExifInfo | null> = { ...prev, [activePhoto.id]: null };
            const keys = Object.keys(next);
            if (keys.length > 60) {
              for (const k of keys.slice(0, keys.length - 60)) {
                delete next[k];
              }
            }
            return next;
          });
        }
      })
      .finally(() => {
        if (!cancelled) setExifLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, activePhoto, authToken, exifCache]);

  const applyZoom = useCallback((nextRaw: number) => {
    const clamped = Math.max(1, Math.min(5, Math.round(nextRaw * 100) / 100));
    setZoom(clamped);
    if (clamped <= 1.01) {
      setPanOffset({ x: 0, y: 0 });
    }
  }, []);

  const handleRotateActive = useCallback(
    (deltaDeg: number) => {
      if (!activePhotoId) return;
      setRotationMap((prev) => {
        const current = prev[activePhotoId] ?? 0;
        return { ...prev, [activePhotoId]: (current + deltaDeg + 360) % 360 };
      });
    },
    [activePhotoId]
  );

  // Preload next (and on non-TV devices previous) image cleanly without overloading low-RAM TV WebView heap
  useEffect(() => {
    if (!open || orderedImages.length <= 1) return;
    const isTvOrSaver =
      typeof document !== 'undefined' &&
      (document.documentElement.dataset.isTv === 'true' ||
        document.documentElement.dataset.batterySaver === 'true');
    const candidates = isTvOrSaver
      ? [orderedImages[(currentIdx + 1) % orderedImages.length]]
      : [
          orderedImages[(currentIdx + 1) % orderedImages.length],
          orderedImages[(currentIdx - 1 + orderedImages.length) % orderedImages.length],
        ];
    const preloadedImages: HTMLImageElement[] = [];
    for (const item of candidates) {
      if (!item || item.id === activePhotoId) continue;
      const url = resolvePhotoUrl(item, Boolean(fallbackImageIds[item.id]));
      if (url && url !== MISSING_MEDIA_COVER_URL) {
        const img = new Image();
        img.decoding = 'async';
        img.referrerPolicy = 'no-referrer';
        img.src = url;
        preloadedImages.push(img);
      }
    }
    return () => {
      for (const img of preloadedImages) {
        if (!img.complete) {
          img.src = '';
        }
      }
    };
  }, [open, orderedImages, currentIdx, activePhotoId, fallbackImageIds]);

  // Background Music Queue (supports random all, playlist:<id>, or single track)
  const bgQueueTracks = useMemo(() => {
    if (!options.musicItemId || musicTracks.length === 0) return [];
    if (options.musicItemId === 'random_all') {
      const copy = [...musicTracks];
      for (let i = copy.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    }
    if (options.musicItemId.startsWith('playlist:')) {
      const pid = options.musicItemId.slice('playlist:'.length);
      const pl = musicPlaylists.find((p) => p.id === pid);
      if (!pl) return [];
      return pl.itemIds
        .map((id) => musicTracks.find((t) => t.id === id))
        .filter((t): t is NasMediaItem => Boolean(t));
    }
    const single = musicTracks.find((t) => t.id === options.musicItemId);
    return single ? [single] : [];
  }, [options.musicItemId, musicTracks, musicPlaylists]);

  const activeBgTrack = bgQueueTracks[bgTrackIdx % Math.max(1, bgQueueTracks.length)] ?? null;
  const activeBgAudioUrl = useMemo(() => {
    if (!activeBgTrack) return undefined;
    return resolvePlayableNasMediaUrl(activeBgTrack) || activeBgTrack.mediaUrl;
  }, [activeBgTrack]);
  const bgAudioNasBase = getNasBaseUrl();
  const bgAudioCorsAnonymous = useMemo(() => {
    if (!activeBgAudioUrl) return false;
    return classifyMediaAudioFilterSupport(activeBgAudioUrl, bgAudioNasBase) === 'cors_anonymous';
  }, [activeBgAudioUrl, bgAudioNasBase]);

  const bumpHud = useCallback(() => {
    setShowHud(true);
    if (hudTimerRef.current !== null) {
      window.clearTimeout(hudTimerRef.current);
    }
    hudTimerRef.current = window.setTimeout(() => {
      setShowHud(false);
    }, 4500);
  }, []);

  useEffect(() => {
    if (!open) return;
    bumpHud();
    return () => {
      if (hudTimerRef.current !== null) {
        window.clearTimeout(hudTimerRef.current);
      }
      if (exitClearTimerRef.current !== null) {
        window.clearTimeout(exitClearTimerRef.current);
      }
    };
  }, [open, bumpHud]);

  const transitionToIndex = useCallback(
    (nextIndex: number, dir: 'next' | 'prev') => {
      if (orderedImages.length === 0) return;
      const clampedNext =
        ((nextIndex % orderedImages.length) + orderedImages.length) % orderedImages.length;
      if (clampedNext === currentIdx && orderedImages.length > 1) return;

      const outgoingPhoto = orderedImages[currentIdx];
      if (outgoingPhoto && options.transition !== 'cut') {
        if (exitClearTimerRef.current !== null) {
          window.clearTimeout(exitClearTimerRef.current);
        }
        setExitingSlide({
          photo: outgoingPhoto,
          url: resolvePhotoUrl(outgoingPhoto, Boolean(fallbackImageIds[outgoingPhoto.id])),
          renderKey: renderCounterRef.current,
          variant: renderCounterRef.current % 2 === 0 ? 'a' : 'b',
        });
        const cleanupDelay = Math.max(200, options.transitionDurationMs) + 60;
        exitClearTimerRef.current = window.setTimeout(() => {
          setExitingSlide(null);
        }, cleanupDelay);
      } else {
        setExitingSlide(null);
      }

      renderCounterRef.current += 1;
      setDirection(dir);
      setCurrentIdx(clampedNext);
      setReachedEnd(false);
      elapsedMsRef.current = 0;
      lastTickRef.current = performance.now();
      setSlideProgressPct(0);
      setRemainingSecDisplay(options.intervalSec);
    },
    [
      orderedImages,
      currentIdx,
      options.transition,
      options.transitionDurationMs,
      options.intervalSec,
      fallbackImageIds,
    ]
  );

  const goNext = useCallback(
    (autoTriggered = false) => {
      if (orderedImages.length === 0) return;
      if (currentIdx >= orderedImages.length - 1) {
        if (!options.loop) {
          if (autoTriggered) {
            setPlaying(false);
            setReachedEnd(true);
            setSlideProgressPct(100);
            setRemainingSecDisplay(0);
            setShowHud(true);
          }
          return;
        }
        transitionToIndex(0, 'next');
        return;
      }
      transitionToIndex(currentIdx + 1, 'next');
    },
    [orderedImages.length, currentIdx, options.loop, transitionToIndex]
  );

  const goPrev = useCallback(() => {
    if (orderedImages.length === 0) return;
    if (currentIdx <= 0) {
      if (!options.loop) return;
      transitionToIndex(orderedImages.length - 1, 'prev');
      return;
    }
    transitionToIndex(currentIdx - 1, 'prev');
  }, [orderedImages.length, currentIdx, options.loop, transitionToIndex]);

  const handleTogglePlay = useCallback(() => {
    if (reachedEnd && !playing) {
      setPlaying(true);
      transitionToIndex(0, 'next');
      return;
    }
    setPlaying((prev) => !prev);
  }, [reachedEnd, playing, transitionToIndex]);

  // Energiesparender Countdown-Timer + automatischer Bildwechsel (pausiert bei Zoom, Menü oder Hintergrund-Tab)
  useEffect(() => {
    if (!open || !playing || orderedImages.length <= 1 || zoom > 1.01 || settingsOpen) {
      return;
    }
    const intervalMs = Math.max(2, options.intervalSec) * 1000;
    let timer: number | null = null;

    const tick = () => {
      if (document.visibilityState === 'hidden') return;
      const now = performance.now();
      const delta = Math.min(2000, Math.max(0, now - lastTickRef.current));
      lastTickRef.current = now;
      elapsedMsRef.current += delta;

      const pct = Math.min(100, (elapsedMsRef.current / intervalMs) * 100);
      setSlideProgressPct(pct);
      setRemainingSecDisplay(Math.max(0, Math.ceil((intervalMs - elapsedMsRef.current) / 1000)));

      if (elapsedMsRef.current >= intervalMs) {
        elapsedMsRef.current = 0;
        goNext(true);
      }
    };

    const startTimer = () => {
      if (timer !== null || document.visibilityState === 'hidden') return;
      lastTickRef.current = performance.now();
      timer = window.setInterval(tick, 500);
    };

    const stopTimer = () => {
      if (timer !== null) {
        window.clearInterval(timer);
        timer = null;
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        stopTimer();
      } else {
        startTimer();
      }
    };

    startTimer();
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      stopTimer();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [open, playing, options.intervalSec, orderedImages.length, zoom, settingsOpen, goNext]);

  // Reset elapsed counter when interval duration changes
  useEffect(() => {
    elapsedMsRef.current = 0;
    lastTickRef.current = performance.now();
    setSlideProgressPct(0);
    setRemainingSecDisplay(options.intervalSec);
  }, [options.intervalSec]);

  // Sync background audio playback, volume & ReplayGain loudness normalization
  useEffect(() => {
    const audioEl = bgAudioRef.current;
    if (!audioEl || !activeBgAudioUrl) return;
    audioEl.muted = musicMuted;
    audioEl.volume = Math.max(0, Math.min(1, options.musicVolume ?? 0.75));
    const rgConfig = {
      enabled: Boolean(replayGainEnabled),
      mediaKey: activeBgTrack?.id || activeBgTrack?.nasPath || activeBgAudioUrl,
      tagGainDb:
        typeof activeBgTrack?.replayGainDb === 'number' && Number.isFinite(activeBgTrack.replayGainDb)
          ? activeBgTrack.replayGainDb
          : null,
    };
    setDesiredReplayGainForElement(audioEl, rgConfig);
    void applyMediaReplayGain(audioEl, activeBgAudioUrl, rgConfig, {
      allowResume: open && playing,
      nasBaseUrl: bgAudioNasBase,
    });
    if (open && playing) {
      void audioEl.play().catch(() => {});
    } else {
      audioEl.pause();
    }
  }, [
    open,
    playing,
    musicMuted,
    activeBgAudioUrl,
    activeBgTrack,
    bgAudioNasBase,
    options.musicVolume,
    replayGainEnabled,
  ]);

  const handleSlideshowBackStepRef = useRef<() => boolean>(() => false);
  handleSlideshowBackStepRef.current = () => {
    if (!open) return false;
    if (settingsOpen) {
      setSettingsOpen(false);
      return true;
    }
    if (exifOpen) {
      setExifOpen(false);
      return true;
    }
    if (zoom > 1.01) {
      applyZoom(1);
      return true;
    }
    onClose();
    return true;
  };

  useEffect(() => {
    if (!open) return;
    const win = window as Window & {
      __entencenterSlideshowBackStep?: () => boolean;
    };
    const handler = () => handleSlideshowBackStepRef.current();
    win.__entencenterSlideshowBackStep = handler;
    return () => {
      if (win.__entencenterSlideshowBackStep === handler) {
        delete win.__entencenterSlideshowBackStep;
      }
    };
  }, [open]);

  // Keyboard / TV Remote D-Pad Controls
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'BrowserBack' || e.key === 'GoBack') {
        const win = window as Window & { __entencenterUnifiedBackCaptureActive?: boolean };
        if (win.__entencenterUnifiedBackCaptureActive) {
          return;
        }
        e.preventDefault();
        handleSlideshowBackStepRef.current();
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      const inInput = tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';

      if (!inInput && !settingsOpen && (e.key === 'r' || e.key === 'R')) {
        e.preventDefault();
        handleRotateActive(90);
        bumpHud();
      } else if (!inInput && (e.key === 'f' || e.key === 'F')) {
        if (activePhotoId && onToggleFavoritePhoto) {
          e.preventDefault();
          onToggleFavoritePhoto(activePhotoId);
          bumpHud();
        }
      } else if (!inInput && (e.key === 'i' || e.key === 'I')) {
        e.preventDefault();
        setExifOpen((prev) => !prev);
        bumpHud();
      } else if (!inInput && (e.key === '+' || e.key === '=')) {
        e.preventDefault();
        applyZoom(zoom + 0.5);
        bumpHud();
      } else if (!inInput && e.key === '-') {
        e.preventDefault();
        applyZoom(zoom - 0.5);
        bumpHud();
      } else if (!inInput && e.key === '0') {
        e.preventDefault();
        applyZoom(1);
        bumpHud();
      } else if (!settingsOpen && zoom <= 1.01 && (e.key === 'ArrowRight' || e.key === 'MediaTrackNext')) {
        e.preventDefault();
        goNext(false);
        bumpHud();
      } else if (!settingsOpen && zoom <= 1.01 && (e.key === 'ArrowLeft' || e.key === 'MediaTrackPrevious')) {
        e.preventDefault();
        goPrev();
        bumpHud();
      } else if (!inInput && (e.key === ' ' || e.key === 'MediaPlayPause')) {
        e.preventDefault();
        handleTogglePlay();
        bumpHud();
      } else if (e.key === 'ContextMenu' || e.key === 'Menu') {
        e.preventDefault();
        setSettingsOpen((prev) => !prev);
        bumpHud();
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        bumpHud();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    open,
    settingsOpen,
    exifOpen,
    zoom,
    activePhotoId,
    onToggleFavoritePhoto,
    onClose,
    goNext,
    goPrev,
    handleTogglePlay,
    handleRotateActive,
    applyZoom,
    bumpHud,
  ]);

  if (!open || orderedImages.length === 0 || !activePhoto) return null;

  const isKenBurnsActive = options.kenBurns || options.transition === 'ken_burns';
  const activeVariant: 'a' | 'b' = renderCounterRef.current % 2 === 0 ? 'a' : 'b';
  const fitClass = options.fitMode === 'cover' ? 'w-full h-full object-cover' : 'max-w-full max-h-full object-contain';

  const getTransitionClasses = (role: 'enter' | 'exit'): string => {
    if (options.transition === 'cut') return '';
    if (options.transition === 'slide') {
      return `mc-ss-${role}-slide-${direction}`;
    }
    if (options.transition === 'ken_burns') {
      return `mc-ss-${role}-fade`;
    }
    return `mc-ss-${role}-${options.transition}`;
  };

  const stageCssVars = {
    '--ss-trans-ms': `${options.transition === 'cut' ? 0 : options.transitionDurationMs}ms`,
    '--ss-dur-ms': `${Math.max(2, options.intervalSec) * 1000}ms`,
  } as React.CSSProperties;

  const activeTransitionLabel =
    TRANSITION_OPTIONS.find((t) => t.id === options.transition)?.label ?? 'Überblenden';
  const isRotatedQuarterTurn = activeRotationDeg % 180 !== 0;
  const activeStageFitClass =
    isRotatedQuarterTurn && zoom <= 1.01
      ? 'max-w-[82vh] max-h-[82vw] object-contain'
      : fitClass;
  const activeExifCameraLabel = formatExifCameraLabel(activeExif);
  const activeExifDateLabel = formatExifDateGerman(activeExif?.dateTaken);
  const activeExifExposureLine = formatExifExposureLine(activeExif);

  return (
    <div
      className="fixed inset-0 z-[110] bg-[#050505] text-white flex flex-col select-none overflow-hidden"
      style={stageCssVars}
      role="dialog"
      aria-modal="true"
      aria-label="Foto-Diashow"
      onMouseMove={(e) => {
        bumpHud();
        if (panDragRef.current && zoom > 1.01) {
          const dx = e.clientX - panDragRef.current.startX;
          const dy = e.clientY - panDragRef.current.startY;
          if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
            panDragRef.current.moved = true;
          }
          setPanOffset({
            x: panDragRef.current.originX + dx,
            y: panDragRef.current.originY + dy,
          });
        }
      }}
      onMouseUp={() => {
        panDragRef.current = null;
        setIsPanning(false);
      }}
      onWheel={(e) => {
        if (settingsOpen) return;
        if (Math.abs(e.deltaY) < 2) return;
        applyZoom(zoom + (e.deltaY < 0 ? 0.25 : -0.25));
        bumpHud();
      }}
      onTouchStart={(e) => {
        if (settingsOpen) return;
        if (e.touches.length === 2) {
          const dx = e.touches[0].clientX - e.touches[1].clientX;
          const dy = e.touches[0].clientY - e.touches[1].clientY;
          pinchStartRef.current = { dist: Math.hypot(dx, dy), zoom };
          touchStartRef.current = null;
          panDragRef.current = null;
          return;
        }
        if (e.touches.length === 1) {
          if (zoom > 1.01) {
            panDragRef.current = {
              startX: e.touches[0].clientX,
              startY: e.touches[0].clientY,
              originX: panOffset.x,
              originY: panOffset.y,
              moved: false,
            };
            setIsPanning(true);
          } else {
            touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
          }
        }
      }}
      onTouchMove={(e) => {
        if (settingsOpen) return;
        if (e.touches.length === 2 && pinchStartRef.current) {
          const dx = e.touches[0].clientX - e.touches[1].clientX;
          const dy = e.touches[0].clientY - e.touches[1].clientY;
          const dist = Math.hypot(dx, dy);
          if (pinchStartRef.current.dist > 10) {
            applyZoom((dist / pinchStartRef.current.dist) * pinchStartRef.current.zoom);
          }
          return;
        }
        if (e.touches.length === 1 && panDragRef.current && zoom > 1.01) {
          const dx = e.touches[0].clientX - panDragRef.current.startX;
          const dy = e.touches[0].clientY - panDragRef.current.startY;
          if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
            panDragRef.current.moved = true;
          }
          setPanOffset({
            x: panDragRef.current.originX + dx,
            y: panDragRef.current.originY + dy,
          });
        }
      }}
      onTouchEnd={(e) => {
        pinchStartRef.current = null;
        if (panDragRef.current) {
          panDragRef.current = null;
          setIsPanning(false);
          return;
        }
        if (!touchStartRef.current || settingsOpen || e.changedTouches.length !== 1 || zoom > 1.01) {
          touchStartRef.current = null;
          return;
        }
        const dx = e.changedTouches[0].clientX - touchStartRef.current.x;
        const dy = e.changedTouches[0].clientY - touchStartRef.current.y;
        touchStartRef.current = null;
        if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.3) {
          if (dx < 0) goNext(false);
          else goPrev();
          bumpHud();
        }
      }}
      onClick={() => {
        if (panDragRef.current?.moved) return;
        if (settingsOpen) {
          setSettingsOpen(false);
        } else {
          setShowHud((prev) => !prev);
        }
      }}
    >
      {/* Foto-Bühne (Dual-Layer für nahtlose Übergänge ohne schwarzes Blitzen) */}
      <div
        onMouseDown={(e) => {
          if (zoom <= 1.01 || settingsOpen || e.button !== 0) return;
          panDragRef.current = {
            startX: e.clientX,
            startY: e.clientY,
            originX: panOffset.x,
            originY: panOffset.y,
            moved: false,
          };
          setIsPanning(true);
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          if (zoom > 1.05) applyZoom(1);
          else applyZoom(2.2);
          bumpHud();
        }}
        className={`relative flex-1 w-full h-full flex items-center justify-center overflow-hidden bg-[#050505] ${
          zoom > 1.01 ? (isPanning ? 'cursor-grabbing' : 'cursor-grab') : ''
        }`}
      >
        {/* Dezenter Ambient-Backdrop bei Einpassen-Modus */}
        {options.fitMode === 'contain' && (
          <img
            src={activePhotoUrl}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-20 blur-3xl scale-110 pointer-events-none transition-opacity duration-500"
          />
        )}

        {/* Ausgehende Ebene (vorheriges Foto während des Übergangs) */}
        {exitingSlide && (
          <div
            key={`exit-${exitingSlide.renderKey}`}
            className={`absolute inset-0 z-10 flex items-center justify-center pointer-events-none ${getTransitionClasses('exit')}`}
          >
            <img
              src={exitingSlide.url}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              style={
                (rotationMap[exitingSlide.photo.id] ?? 0) !== 0
                  ? { transform: `rotate(${rotationMap[exitingSlide.photo.id]}deg)` }
                  : undefined
              }
              className={`${fitClass} ${
                isKenBurnsActive
                  ? exitingSlide.variant === 'a'
                    ? 'mc-ss-ken-burns-a mc-ss-paused'
                    : 'mc-ss-ken-burns-b mc-ss-paused'
                  : ''
              }`}
            />
          </div>
        )}

        {/* Aktive Ebene (aktuelles Foto mit stufenlosem Zoom, Pan & Drehung) */}
        <div
          key={`active-${renderCounterRef.current}-${activePhoto.id}`}
          className={`relative z-10 w-full h-full flex items-center justify-center ${
            zoom > 1.01 ? '' : getTransitionClasses('enter')
          }`}
        >
          <div
            style={{
              transform: `translate3d(${panOffset.x}px, ${panOffset.y}px, 0) scale(${zoom}) rotate(${activeRotationDeg}deg)`,
              transition: isPanning ? 'none' : 'transform 160ms ease-out',
            }}
            className="flex items-center justify-center w-full h-full"
          >
            <img
              src={activePhotoUrl}
              alt={activePhoto.title}
              draggable={false}
              referrerPolicy="no-referrer"
              onError={() => {
                if (!fallbackImageIds[activePhoto.id]) {
                  setFallbackImageIds((prev) => ({ ...prev, [activePhoto.id]: true }));
                }
              }}
              className={`${activeStageFitClass} ${
                isKenBurnsActive && zoom <= 1.01 && activeRotationDeg === 0
                  ? `${activeVariant === 'a' ? 'mc-ss-ken-burns-a' : 'mc-ss-ken-burns-b'}${
                      !playing ? ' mc-ss-paused' : ''
                    }`
                  : ''
              }`}
            />
          </div>
        </div>

        {activeBgAudioUrl && (
          <audio
            ref={bgAudioRef}
            src={activeBgAudioUrl}
            crossOrigin={bgAudioCorsAnonymous ? 'anonymous' : undefined}
            autoPlay={playing}
            muted={musicMuted}
            onEnded={() => setBgTrackIdx((prev) => prev + 1)}
          />
        )}

        {/* Obere Leiste (Kopfzeile mit Bildinfos, EXIF & Einstellungen-Button) */}
        <div
          onClick={(e) => e.stopPropagation()}
          className={`absolute top-0 inset-x-0 z-20 p-4 sm:p-6 bg-gradient-to-b from-black/85 via-black/45 to-transparent flex items-start justify-between gap-3 transition-opacity duration-200 ${
            showHud || settingsOpen || exifOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          <div className="min-w-0">
            {options.showCaptions ? (
              <>
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  {activeAlbumFolder && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-300 shrink-0">
                      <FolderOpen className="w-3.5 h-3.5" />
                      <span>{activeAlbumFolder}</span>
                      <span className="text-slate-500">·</span>
                    </span>
                  )}
                  <h3 className="font-display text-base sm:text-xl font-bold text-white truncate">
                    {activePhoto.title}
                  </h3>
                </div>
                <p className="text-xs font-mono text-slate-300 tabular-nums mt-0.5 truncate">
                  Bild {currentIdx + 1} / {orderedImages.length}
                  {activeExifDateLabel ? ` · ${activeExifDateLabel}` : ''}
                  {activeExifCameraLabel ? ` · ${activeExifCameraLabel}` : ''}
                  {activePhoto.fileFormat ? ` · ${activePhoto.fileFormat}` : ''}
                  {activePhoto.fileSize ? ` · ${activePhoto.fileSize}` : ''}
                  {zoom > 1.01 ? ` · Zoom ${zoom.toFixed(1)}×` : ` · ${activeTransitionLabel} (${options.intervalSec}s)`}
                  {activeRotationDeg !== 0 ? ` · ${activeRotationDeg}°` : ''}
                  {activeBgTrack ? ` · Musik: ${activeBgTrack.title}` : ''}
                </p>
              </>
            ) : (
              <p className="text-xs font-mono text-slate-300 tabular-nums pt-2">
                {currentIdx + 1} / {orderedImages.length}
                {activeAlbumFolder ? ` · ${activeAlbumFolder}` : ''}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onToggleFavoritePhoto && activePhoto && (
              <button
                type="button"
                onClick={() => {
                  onToggleFavoritePhoto(activePhoto.id);
                  bumpHud();
                }}
                aria-pressed={isActivePhotoFavorite}
                title={
                  isActivePhotoFavorite
                    ? 'Aus Favoriten entfernen (Taste F)'
                    : 'Als bestes Bild favorisieren (Taste F)'
                }
                className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  isActivePhotoFavorite
                    ? 'bg-amber-400 border-amber-300 text-slate-950'
                    : 'bg-black/80 hover:bg-slate-900 border-slate-700 text-slate-100'
                }`}
              >
                <Star className={`w-4 h-4 ${isActivePhotoFavorite ? 'fill-current' : ''}`} />
                <span className="hidden sm:inline">
                  {isActivePhotoFavorite ? 'Favorit' : 'Merken'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setExifOpen((prev) => !prev)}
              aria-expanded={exifOpen}
              title="Aufnahme- & EXIF-Informationen anzeigen (Taste I)"
              className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                exifOpen
                  ? 'bg-amber-400 border-amber-300 text-slate-950'
                  : 'bg-black/80 hover:bg-slate-900 border-slate-700 text-slate-100'
              }`}
            >
              <Info className="w-4 h-4" />
              <span className="hidden sm:inline">EXIF</span>
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen((prev) => !prev)}
              aria-expanded={settingsOpen}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                settingsOpen
                  ? 'bg-amber-400 border-amber-300 text-slate-950'
                  : 'bg-black/80 hover:bg-slate-900 border-slate-700 text-slate-100'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span className="hidden sm:inline">Diashow einstellen</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Diashow schließen"
              className="min-h-[44px] min-w-[44px] p-2.5 rounded-xl bg-black/80 hover:bg-slate-900 border border-slate-700 text-white flex items-center justify-center shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* EXIF-Info Drawer */}
        {exifOpen && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute left-3 sm:left-6 top-20 z-30 w-[calc(100vw-1.5rem)] max-w-sm rounded-2xl bg-[#11151f]/95 backdrop-blur-md border border-slate-700/90 p-4 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
              <div className="flex items-center gap-2 min-w-0">
                <Camera className="w-4 h-4 text-amber-400 shrink-0" />
                <h4 className="font-display text-sm font-bold text-white truncate">
                  Aufnahme- &amp; EXIF-Infos
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setExifOpen(false)}
                aria-label="EXIF schließen"
                className="min-h-[36px] min-w-[36px] rounded-lg bg-black/50 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {exifLoading && !activeExif ? (
              <p className="text-xs text-slate-400">Lese EXIF-Metadaten vom NAS…</p>
            ) : (
              <dl className="space-y-2 text-xs">
                <div className="flex items-start justify-between gap-3">
                  <dt className="text-slate-400 shrink-0">Album / Ordner</dt>
                  <dd className="text-white font-medium text-right break-all">
                    {activeAlbumFolder || 'Foto-Sammlung'}
                  </dd>
                </div>
                <div className="flex items-start justify-between gap-3">
                  <dt className="text-slate-400 shrink-0">Aufnahmedatum</dt>
                  <dd className="text-slate-200 font-mono tabular-nums text-right">
                    {activeExifDateLabel || 'Nicht in EXIF hinterlegt'}
                  </dd>
                </div>
                <div className="flex items-start justify-between gap-3">
                  <dt className="text-slate-400 shrink-0">Kamera</dt>
                  <dd className="text-slate-200 text-right">
                    {activeExifCameraLabel || 'Unbekannt'}
                  </dd>
                </div>
                {activeExif?.lensModel && (
                  <div className="flex items-start justify-between gap-3">
                    <dt className="text-slate-400 shrink-0">Objektiv</dt>
                    <dd className="text-slate-200 text-right">{activeExif.lensModel}</dd>
                  </div>
                )}
                {activeExifExposureLine && (
                  <div className="flex items-start justify-between gap-3">
                    <dt className="text-slate-400 shrink-0">Belichtung</dt>
                    <dd className="text-amber-300 font-mono tabular-nums text-right">
                      {activeExifExposureLine}
                    </dd>
                  </div>
                )}
                <div className="flex items-start justify-between gap-3">
                  <dt className="text-slate-400 shrink-0">Auflösung &amp; Datei</dt>
                  <dd className="text-slate-200 font-mono tabular-nums text-right">
                    {activeExif?.width && activeExif?.height
                      ? `${activeExif.width}×${activeExif.height} px`
                      : activePhoto.fileFormat || 'Bild'}
                    {activePhoto.fileSize ? ` · ${activePhoto.fileSize}` : ''}
                  </dd>
                </div>
                <div className="flex items-start justify-between gap-3">
                  <dt className="text-slate-400 shrink-0">Drehung &amp; Zoom</dt>
                  <dd className="text-slate-200 font-mono tabular-nums text-right">
                    {activeRotationDeg}° · {zoom.toFixed(1)}×
                  </dd>
                </div>
              </dl>
            )}
          </div>
        )}

        {/* Untere Steuerung + Fortschrittsbalken */}
        <div
          onClick={(e) => e.stopPropagation()}
          className={`absolute bottom-0 inset-x-0 z-20 px-4 sm:px-6 pb-4 sm:pb-6 pt-10 bg-gradient-to-t from-black/90 via-black/55 to-transparent space-y-3 transition-opacity duration-200 ${
            showHud || settingsOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          {/* Fortschrittsleiste pro Bild */}
          {orderedImages.length > 1 && (
            <div className="max-w-3xl mx-auto flex items-center gap-3">
              <div className="flex-1 h-1 rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full bg-amber-400 transition-[width] duration-500 ease-linear"
                  style={{ width: `${slideProgressPct}%` }}
                />
              </div>
              <span className="text-[11px] font-mono text-slate-300 tabular-nums shrink-0 min-w-[3.5rem] text-right">
                {reachedEnd ? 'Ende' : playing ? `${remainingSecDisplay}s` : 'Pause'}
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-2.5">
            <button
              type="button"
              disabled={!options.loop && currentIdx <= 0}
              onClick={() => {
                goPrev();
                bumpHud();
              }}
              aria-label="Vorheriges Bild"
              className="min-h-[44px] min-w-[44px] p-2.5 rounded-xl bg-black/80 hover:bg-slate-900 disabled:opacity-40 border border-slate-700 text-white flex items-center justify-center"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => {
                handleTogglePlay();
                bumpHud();
              }}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs sm:text-sm font-semibold flex items-center gap-2"
            >
              {playing ? (
                <Pause className="w-4 h-4" />
              ) : (
                <Play className="w-4 h-4 fill-current" />
              )}
              <span>{playing ? 'Pause' : reachedEnd ? 'Neu starten' : 'Abspielen'}</span>
            </button>

            <button
              type="button"
              disabled={!options.loop && currentIdx >= orderedImages.length - 1}
              onClick={() => {
                goNext(false);
                bumpHud();
              }}
              aria-label="Nächstes Bild"
              className="min-h-[44px] min-w-[44px] p-2.5 rounded-xl bg-black/80 hover:bg-slate-900 disabled:opacity-40 border border-slate-700 text-white flex items-center justify-center"
            >
              <ChevronRight className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => updateOptions((prev) => ({ ...prev, shuffle: !prev.shuffle }))}
              aria-pressed={options.shuffle}
              title="Zufällige Reihenfolge"
              className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-medium flex items-center gap-1.5 ${
                options.shuffle
                  ? 'bg-amber-400/20 border-amber-400 text-amber-300'
                  : 'bg-black/80 border-slate-700 text-slate-200 hover:border-slate-500'
              }`}
            >
              <Shuffle className="w-4 h-4" />
              <span className="hidden sm:inline">Zufall</span>
            </button>

            <button
              type="button"
              onClick={() => updateOptions((prev) => ({ ...prev, loop: !prev.loop }))}
              aria-pressed={options.loop}
              title="Endlosschleife"
              className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-medium flex items-center gap-1.5 ${
                options.loop
                  ? 'bg-amber-400/20 border-amber-400 text-amber-300'
                  : 'bg-black/80 border-slate-700 text-slate-200 hover:border-slate-500'
              }`}
            >
              <Repeat className="w-4 h-4" />
              <span className="hidden sm:inline">Schleife</span>
            </button>

            <button
              type="button"
              onClick={() =>
                updateOptions((prev) => ({
                  ...prev,
                  fitMode: prev.fitMode === 'contain' ? 'cover' : 'contain',
                }))
              }
              aria-pressed={options.fitMode === 'cover'}
              title={
                options.fitMode === 'cover'
                  ? 'Auf ganzes Bild umschalten (Einpassen)'
                  : 'Auf Bildschirmfüllend umschalten'
              }
              className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-medium flex items-center gap-1.5 ${
                options.fitMode === 'cover'
                  ? 'bg-amber-400/20 border-amber-400 text-amber-300'
                  : 'bg-black/80 border-slate-700 text-slate-200 hover:border-slate-500'
              }`}
            >
              {options.fitMode === 'cover' ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
              <span className="hidden md:inline">
                {options.fitMode === 'cover' ? 'Füllend' : 'Einpassen'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                handleRotateActive(-90);
                bumpHud();
              }}
              aria-label="Bild 90° links drehen"
              title="90° links drehen"
              className="min-h-[44px] min-w-[44px] p-2 rounded-xl bg-black/80 border border-slate-700 hover:border-slate-500 text-slate-200 flex items-center justify-center shrink-0"
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                handleRotateActive(90);
                bumpHud();
              }}
              aria-label="Bild 90° rechts drehen (Taste R)"
              title="90° rechts drehen (Taste R)"
              className="min-h-[44px] min-w-[44px] p-2 rounded-xl bg-black/80 border border-slate-700 hover:border-slate-500 text-slate-200 flex items-center justify-center shrink-0"
            >
              <RotateCw className="w-4 h-4" />
            </button>

            <div className="inline-flex items-center rounded-xl bg-black/80 border border-slate-700 overflow-hidden shrink-0">
              <button
                type="button"
                disabled={zoom <= 1.01}
                onClick={() => {
                  applyZoom(zoom - 0.5);
                  bumpHud();
                }}
                aria-label="Herauszoomen"
                className="min-h-[44px] min-w-[40px] px-2 flex items-center justify-center text-slate-200 hover:bg-slate-900 disabled:opacity-40"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  applyZoom(zoom > 1.01 ? 1 : 2);
                  bumpHud();
                }}
                aria-label="Zoom zurücksetzen oder 2×"
                title="Klicken für 2× / 1× (oder Mausrad / Pinch)"
                className="min-h-[44px] px-2 text-xs font-mono text-amber-300 tabular-nums hover:bg-slate-900 whitespace-nowrap"
              >
                {zoom.toFixed(1)}×
              </button>
              <button
                type="button"
                disabled={zoom >= 5}
                onClick={() => {
                  applyZoom(zoom + 0.5);
                  bumpHud();
                }}
                aria-label="Hineinzoomen"
                className="min-h-[44px] min-w-[40px] px-2 flex items-center justify-center text-slate-200 hover:bg-slate-900 disabled:opacity-40"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
            </div>

            {(musicPlaylists.length > 0 || musicTracks.length > 0) && (
              <div className="inline-flex items-center gap-1.5 rounded-xl bg-black/80 border border-slate-700 px-2.5 min-h-[44px] shrink-0">
                <Music className="w-4 h-4 text-amber-400 shrink-0" />
                <select
                  aria-label="Soundtrack-Playlist direkt koppeln"
                  value={options.musicItemId ?? ''}
                  onChange={(e) => {
                    handleSelectSlideshowSoundtrack(e.target.value || null);
                    bumpHud();
                  }}
                  className="bg-transparent text-xs text-slate-100 focus:outline-none max-w-[140px] sm:max-w-[190px] truncate cursor-pointer"
                >
                  <option value="" className="bg-[#11151f] text-slate-200">
                    Kein Soundtrack
                  </option>
                  {musicTracks.length > 0 && (
                    <option value="random_all" className="bg-[#11151f] text-slate-100">
                      Zufällige Musik ({musicTracks.length})
                    </option>
                  )}
                  {musicPlaylists.map((pl) => (
                    <option key={pl.id} value={`playlist:${pl.id}`} className="bg-[#11151f] text-amber-300">
                      Playlist: {pl.name} ({pl.itemIds.length})
                    </option>
                  ))}
                  {musicTracks.map((track) => (
                    <option key={track.id} value={track.id} className="bg-[#11151f] text-slate-200">
                      Titel: {track.title}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {activeBgAudioUrl && (
              <>
                <button
                  type="button"
                  onClick={() => setMusicMuted((prev) => !prev)}
                  aria-label={musicMuted ? 'Musik aktivieren' : 'Musik stummschalten'}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-black/80 border border-slate-700 hover:border-slate-500 text-slate-200 flex items-center gap-1.5 text-xs whitespace-nowrap shrink-0"
                >
                  {musicMuted ? (
                    <VolumeX className="w-4 h-4 text-rose-400" />
                  ) : (
                    <Volume2 className="w-4 h-4 text-amber-400" />
                  )}
                  <span className="hidden sm:inline">Musik</span>
                </button>
                {bgQueueTracks.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setBgTrackIdx((prev) => prev + 1)}
                    aria-label="Nächstes Hintergrundlied"
                    title="Nächstes Musikstück"
                    className="min-h-[44px] min-w-[44px] p-2 rounded-xl bg-black/80 border border-slate-700 hover:border-slate-500 text-slate-200 flex items-center justify-center shrink-0"
                  >
                    <SkipForward className="w-4 h-4 text-amber-400" />
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Einstellungs-Drawer: Anzeigedauer, Übergänge, Timing, Darstellung & Musik */}
        {settingsOpen && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute right-3 sm:right-6 top-18 sm:top-20 z-30 w-[calc(100vw-1.5rem)] max-w-md max-h-[calc(100dvh-7rem)] overflow-y-auto rounded-2xl bg-[#11151f]/95 backdrop-blur-md border border-slate-700/90 p-4 sm:p-5 shadow-2xl space-y-5"
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
              <div>
                <h4 className="font-display text-sm sm:text-base font-bold text-white">
                  Diashow einstellen
                </h4>
                <p className="text-[11px] text-slate-400">
                  Einstellungen werden automatisch für dein Profil gespeichert
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="min-h-[40px] min-w-[40px] rounded-xl bg-black/50 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white flex items-center justify-center shrink-0"
                aria-label="Optionen schließen"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* 1. Anzeigedauer pro Bild */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-200">
                  Anzeigedauer pro Bild
                </span>
                <span className="text-xs font-mono font-bold text-amber-300 tabular-nums">
                  {options.intervalSec} Sek.
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    updateOptions((prev) => ({
                      ...prev,
                      intervalSec: Math.max(2, prev.intervalSec - 1),
                    }))
                  }
                  aria-label="Anzeigedauer verringern"
                  className="min-h-[40px] min-w-[40px] rounded-lg bg-[#0B0E14] border border-slate-700 hover:border-amber-400/60 text-white flex items-center justify-center shrink-0"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <input
                  type="range"
                  min={2}
                  max={120}
                  step={1}
                  value={options.intervalSec}
                  onChange={(e) =>
                    updateOptions((prev) => ({
                      ...prev,
                      intervalSec: Number(e.target.value),
                    }))
                  }
                  aria-label="Anzeigedauer in Sekunden"
                  className="flex-1 accent-amber-400 cursor-pointer"
                />
                <button
                  type="button"
                  onClick={() =>
                    updateOptions((prev) => ({
                      ...prev,
                      intervalSec: Math.min(120, prev.intervalSec + 1),
                    }))
                  }
                  aria-label="Anzeigedauer erhöhen"
                  className="min-h-[40px] min-w-[40px] rounded-lg bg-[#0B0E14] border border-slate-700 hover:border-amber-400/60 text-white flex items-center justify-center shrink-0"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {INTERVAL_PRESETS.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => updateOptions((prev) => ({ ...prev, intervalSec: sec }))}
                    className={`min-h-[36px] px-2.5 py-1 rounded-lg border text-xs font-mono tabular-nums transition-colors ${
                      options.intervalSec === sec
                        ? 'bg-amber-400 border-amber-300 text-slate-950 font-bold'
                        : 'bg-[#0B0E14] border-slate-700 text-slate-200 hover:border-slate-500'
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
            </div>

            {/* 2. Übergangseffekt */}
            <div className="space-y-2">
              <span className="text-xs font-semibold text-slate-200 block">
                Übergang zwischen Bildern
              </span>
              <div className="grid grid-cols-2 gap-2">
                {TRANSITION_OPTIONS.map((tr) => {
                  const selected = options.transition === tr.id;
                  return (
                    <button
                      key={tr.id}
                      type="button"
                      onClick={() => updateOptions((prev) => ({ ...prev, transition: tr.id }))}
                      aria-pressed={selected}
                      className={`min-h-[48px] px-3 py-2 rounded-xl border text-left transition-colors ${
                        selected
                          ? 'bg-amber-400/15 border-amber-400 text-amber-200'
                          : 'bg-[#0B0E14] border-slate-800 text-slate-200 hover:border-slate-600'
                      }`}
                    >
                      <p className="text-xs font-semibold leading-tight">{tr.label}</p>
                      <p className="text-[10px] text-slate-400 leading-tight mt-0.5">{tr.hint}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3. Übergangsgeschwindigkeit */}
            {options.transition !== 'cut' && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-200">
                    Übergangsdauer
                  </span>
                  <span className="text-xs font-mono text-amber-300 tabular-nums">
                    {(options.transitionDurationMs / 1000).toFixed(2).replace('.', ',')} Sek.
                  </span>
                </div>
                <input
                  type="range"
                  min={200}
                  max={2500}
                  step={50}
                  value={options.transitionDurationMs}
                  onChange={(e) =>
                    updateOptions((prev) => ({
                      ...prev,
                      transitionDurationMs: Number(e.target.value),
                    }))
                  }
                  aria-label="Übergangsdauer in Millisekunden"
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </div>
            )}

            {/* 4. Darstellung & Wiedergabe */}
            <div className="space-y-2.5 pt-2 border-t border-slate-800">
              <span className="text-xs font-semibold text-slate-200 block">
                Darstellung & Wiedergabe
              </span>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => updateOptions((prev) => ({ ...prev, fitMode: 'contain' }))}
                  className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 ${
                    options.fitMode === 'contain'
                      ? 'bg-amber-400/15 border-amber-400 text-amber-200'
                      : 'bg-[#0B0E14] border-slate-800 text-slate-300'
                  }`}
                >
                  <Minimize2 className="w-3.5 h-3.5" />
                  <span>Ganzes Bild</span>
                </button>
                <button
                  type="button"
                  onClick={() => updateOptions((prev) => ({ ...prev, fitMode: 'cover' }))}
                  className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 ${
                    options.fitMode === 'cover'
                      ? 'bg-amber-400/15 border-amber-400 text-amber-200'
                      : 'bg-[#0B0E14] border-slate-800 text-slate-300'
                  }`}
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>Bildschirmfüllend</span>
                </button>
              </div>

              <label className="min-h-[40px] flex items-center justify-between gap-2 text-xs text-slate-200 cursor-pointer">
                <span className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Sanfte Kamerafahrt (Ken Burns)</span>
                </span>
                <input
                  type="checkbox"
                  checked={isKenBurnsActive}
                  disabled={options.transition === 'ken_burns'}
                  onChange={(e) =>
                    updateOptions((prev) => ({ ...prev, kenBurns: e.target.checked }))
                  }
                  className="accent-amber-400 w-4 h-4"
                />
              </label>

              <label className="min-h-[40px] flex items-center justify-between gap-2 text-xs text-slate-200 cursor-pointer">
                <span className="flex items-center gap-2">
                  <Repeat className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Endlosschleife nach letztem Bild</span>
                </span>
                <input
                  type="checkbox"
                  checked={options.loop}
                  onChange={(e) => updateOptions((prev) => ({ ...prev, loop: e.target.checked }))}
                  className="accent-amber-400 w-4 h-4"
                />
              </label>

              <label className="min-h-[40px] flex items-center justify-between gap-2 text-xs text-slate-200 cursor-pointer">
                <span className="flex items-center gap-2">
                  <Shuffle className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Zufällige Bildreihenfolge</span>
                </span>
                <input
                  type="checkbox"
                  checked={options.shuffle}
                  onChange={(e) =>
                    updateOptions((prev) => ({ ...prev, shuffle: e.target.checked }))
                  }
                  className="accent-amber-400 w-4 h-4"
                />
              </label>

              <label className="min-h-[40px] flex items-center justify-between gap-2 text-xs text-slate-200 cursor-pointer">
                <span className="flex items-center gap-2">
                  {options.showCaptions ? (
                    <Eye className="w-4 h-4 text-amber-400 shrink-0" />
                  ) : (
                    <EyeOff className="w-4 h-4 text-slate-400 shrink-0" />
                  )}
                  <span>Dateinamen & Bildinfos anzeigen</span>
                </span>
                <input
                  type="checkbox"
                  checked={options.showCaptions}
                  onChange={(e) =>
                    updateOptions((prev) => ({ ...prev, showCaptions: e.target.checked }))
                  }
                  className="accent-amber-400 w-4 h-4"
                />
              </label>
            </div>

            {/* 5. Hintergrundmusik / Eigener Soundtrack */}
            <div className="space-y-2.5 pt-2 border-t border-slate-800">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                  <Music className="w-4 h-4 text-amber-400" />
                  <span>Eigener Soundtrack &amp; Playlist</span>
                </span>
                {activeAlbumFolder && (
                  <span className="text-[10px] text-amber-300 truncate max-w-[180px]">
                    für „{albumTitle || activeAlbumFolder}“
                  </span>
                )}
              </div>
              <select
                value={options.musicItemId ?? ''}
                onChange={(e) => {
                  handleSelectSlideshowSoundtrack(e.target.value || null);
                }}
                className="w-full min-h-[44px] bg-[#0B0E14] border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
              >
                <option value="">Keine Hintergrundmusik</option>
                {musicTracks.length > 0 && (
                  <option value="random_all">
                    Zufällige NAS-Musik ({musicTracks.length} Titel)
                  </option>
                )}
                {musicPlaylists.map((pl) => (
                  <option key={pl.id} value={`playlist:${pl.id}`}>
                    Playlist: {pl.name} ({pl.itemIds.length} Titel)
                  </option>
                ))}
                {musicTracks.map((track) => (
                  <option key={track.id} value={track.id}>
                    Titel: {track.title}
                  </option>
                ))}
              </select>
              {activeAlbumFolder && options.musicItemId && (
                <p className="text-[11px] text-slate-400">
                  Dieser Soundtrack wird automatisch fest mit diesem Foto-Album gekoppelt.
                </p>
              )}

              {options.musicItemId && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-slate-300">
                    <span>Musiklautstärke</span>
                    <span className="font-mono tabular-nums">
                      {Math.round((options.musicVolume ?? 0.75) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={options.musicVolume ?? 0.75}
                    onChange={(e) =>
                      updateOptions((prev) => ({
                        ...prev,
                        musicVolume: Number(e.target.value),
                      }))
                    }
                    aria-label="Musiklautstärke"
                    className="w-full accent-amber-400 cursor-pointer"
                  />
                </div>
              )}
            </div>

            <div className="pt-2 border-t border-slate-800 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={resetOptionsToDefault}
                className="min-h-[40px] px-3 py-2 rounded-xl bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-xs text-slate-300 hover:text-white flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Standard</span>
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold"
              >
                Fertig
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
