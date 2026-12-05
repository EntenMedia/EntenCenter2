import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Music,
  Pause,
  Play,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { NasMediaItem, NasMusicPlaylist, PhotoSlideshowOptions } from '../types/marcente';
import { resolvePlayableNasMediaUrl } from '../lib/nasClient';
import { MISSING_MEDIA_COVER_URL, resolveEffectiveMediaCoverUrl } from '../data/coverAssets';

export interface PhotoSlideshowModalProps {
  open: boolean;
  images: NasMediaItem[];
  initialIndex?: number;
  musicTracks: NasMediaItem[];
  musicPlaylists?: NasMusicPlaylist[];
  onClose: () => void;
}

const INTERVAL_OPTIONS = [3, 5, 8, 12, 20];

export const PhotoSlideshowModal: React.FC<PhotoSlideshowModalProps> = ({
  open,
  images,
  initialIndex = 0,
  musicTracks,
  musicPlaylists = [],
  onClose,
}) => {
  const [options, setOptions] = useState<PhotoSlideshowOptions>({
    intervalSec: 6,
    shuffle: false,
    kenBurns: true,
    transition: 'fade',
    musicItemId: null,
  });
  const [playing, setPlaying] = useState<boolean>(true);
  const [showHud, setShowHud] = useState<boolean>(true);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [musicMuted, setMusicMuted] = useState<boolean>(false);
  const [bgTrackIdx, setBgTrackIdx] = useState<number>(0);

  const orderedImages = useMemo(() => {
    if (!options.shuffle) return images;
    const copy = [...images];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }, [images, options.shuffle]);

  const [currentIdx, setCurrentIdx] = useState<number>(() =>
    Math.max(0, Math.min(Math.max(0, images.length - 1), initialIndex))
  );

  useEffect(() => {
    if (!open) return;
    setCurrentIdx(Math.max(0, Math.min(Math.max(0, orderedImages.length - 1), initialIndex)));
    setPlaying(true);
    setShowHud(true);
  }, [open, initialIndex, orderedImages.length]);

  const activePhoto = orderedImages[currentIdx] ?? orderedImages[0] ?? null;

  const activePhotoUrl = useMemo(() => {
    if (!activePhoto) return '';
    return (
      resolvePlayableNasMediaUrl(activePhoto) ||
      activePhoto.mediaUrl ||
      resolveEffectiveMediaCoverUrl(activePhoto) ||
      MISSING_MEDIA_COVER_URL
    );
  }, [activePhoto]);

  const bgQueueTracks = useMemo(() => {
    if (!options.musicItemId) return [];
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

  const bgAudioRef = useRef<HTMLAudioElement | null>(null);
  const hudTimerRef = useRef<number | null>(null);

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
    };
  }, [open, bumpHud]);

  const goNext = useCallback(() => {
    if (orderedImages.length === 0) return;
    setCurrentIdx((prev) => (prev + 1) % orderedImages.length);
  }, [orderedImages.length]);

  const goPrev = useCallback(() => {
    if (orderedImages.length === 0) return;
    setCurrentIdx((prev) => (prev - 1 + orderedImages.length) % orderedImages.length);
  }, [orderedImages.length]);

  useEffect(() => {
    if (!open || !playing || orderedImages.length <= 1) return;
    const id = window.setInterval(goNext, Math.max(2, options.intervalSec) * 1000);
    return () => window.clearInterval(id);
  }, [open, playing, options.intervalSec, orderedImages.length, goNext]);

  useEffect(() => {
    const audioEl = bgAudioRef.current;
    if (!audioEl || !activeBgAudioUrl) return;
    audioEl.muted = musicMuted;
    if (open && playing) {
      void audioEl.play().catch(() => {});
    } else {
      audioEl.pause();
    }
  }, [open, playing, musicMuted, activeBgAudioUrl]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'BrowserBack' || e.key === 'GoBack') {
        e.preventDefault();
        if (settingsOpen) {
          setSettingsOpen(false);
        } else {
          onClose();
        }
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNext();
        bumpHud();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
        bumpHud();
      } else if (e.key === ' ' || e.key === 'MediaPlayPause') {
        e.preventDefault();
        setPlaying((prev) => !prev);
        bumpHud();
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        bumpHud();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, settingsOpen, onClose, goNext, goPrev, bumpHud]);

  if (!open || orderedImages.length === 0 || !activePhoto) return null;

  return (
    <div
      className="fixed inset-0 z-[110] bg-black text-white flex flex-col select-none overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Foto-Diashow"
      onMouseMove={bumpHud}
      onClick={() => {
        if (settingsOpen) {
          setSettingsOpen(false);
        } else {
          setShowHud((prev) => !prev);
        }
      }}
    >
      {/* Foto-Bühne */}
      <div className="relative flex-1 w-full h-full flex items-center justify-center overflow-hidden bg-black">
        <img
          src={activePhotoUrl}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-20 blur-3xl scale-110 pointer-events-none"
        />
        <img
          key={`${activePhoto.id}-${currentIdx}`}
          src={activePhotoUrl}
          alt={activePhoto.title}
          referrerPolicy="no-referrer"
          className={`relative z-10 max-w-full max-h-full object-contain transition-all duration-700 ${
            options.kenBurns ? 'scale-[1.03]' : 'scale-100'
          }`}
        />

        {activeBgAudioUrl && (
          <audio
            ref={bgAudioRef}
            src={activeBgAudioUrl}
            autoPlay={playing}
            muted={musicMuted}
            onEnded={() => setBgTrackIdx((prev) => prev + 1)}
          />
        )}

        {/* Obere Leiste */}
        <div
          onClick={(e) => e.stopPropagation()}
          className={`absolute top-0 inset-x-0 z-20 p-4 sm:p-6 bg-gradient-to-b from-black/80 to-transparent flex items-center justify-between gap-3 transition-opacity duration-200 ${
            showHud || settingsOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          <div className="min-w-0">
            <h3 className="font-display text-base sm:text-xl font-bold text-white truncate">
              {activePhoto.title}
            </h3>
            <p className="text-xs font-mono text-slate-300 tabular-nums">
              Bild {currentIdx + 1} / {orderedImages.length}
              {activeBgTrack ? ` · Musik: ${activeBgTrack.title}` : ''}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSettingsOpen((prev) => !prev)}
              className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                settingsOpen
                  ? 'bg-amber-400 border-amber-300 text-slate-950'
                  : 'bg-black/75 hover:bg-slate-900 border-slate-700 text-slate-100'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span className="hidden sm:inline">Diashow-Optionen</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Diashow schließen"
              className="min-h-[44px] min-w-[44px] p-2.5 rounded-xl bg-black/75 hover:bg-slate-900 border border-slate-700 text-white flex items-center justify-center"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Untere Steuerung */}
        <div
          onClick={(e) => e.stopPropagation()}
          className={`absolute bottom-0 inset-x-0 z-20 p-4 sm:p-6 bg-gradient-to-t from-black/85 to-transparent flex flex-wrap items-center justify-center gap-3 transition-opacity duration-200 ${
            showHud || settingsOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              goPrev();
              bumpHud();
            }}
            aria-label="Vorheriges Bild"
            className="min-h-[44px] min-w-[44px] p-2.5 rounded-xl bg-black/75 hover:bg-slate-900 border border-slate-700 text-white flex items-center justify-center"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => {
              setPlaying((prev) => !prev);
              bumpHud();
            }}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs sm:text-sm font-semibold flex items-center gap-2"
          >
            {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
            <span>{playing ? 'Pause' : 'Abspielen'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              goNext();
              bumpHud();
            }}
            aria-label="Nächstes Bild"
            className="min-h-[44px] min-w-[44px] p-2.5 rounded-xl bg-black/75 hover:bg-slate-900 border border-slate-700 text-white flex items-center justify-center"
          >
            <ChevronRight className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => setOptions((prev) => ({ ...prev, shuffle: !prev.shuffle }))}
            aria-pressed={options.shuffle}
            title="Zufällige Reihenfolge"
            className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-medium flex items-center gap-1.5 ${
              options.shuffle
                ? 'bg-amber-400/20 border-amber-400 text-amber-300'
                : 'bg-black/75 border-slate-700 text-slate-200'
            }`}
          >
            <Shuffle className="w-4 h-4" />
            <span>Shuffle</span>
          </button>

          {activeBgAudioUrl && (
            <button
              type="button"
              onClick={() => setMusicMuted((prev) => !prev)}
              aria-label={musicMuted ? 'Musik stummgeschaltet' : 'Musik stummschalten'}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-black/75 border border-slate-700 text-slate-200 flex items-center gap-1.5 text-xs"
            >
              {musicMuted ? (
                <VolumeX className="w-4 h-4 text-rose-400" />
              ) : (
                <Volume2 className="w-4 h-4 text-amber-400" />
              )}
              <span>Musik</span>
            </button>
          )}
        </div>

        {/* Diashow-Optionen Panel */}
        {settingsOpen && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute right-4 sm:right-6 top-20 z-30 w-full max-w-sm rounded-2xl bg-[#121722]/95 border border-slate-700/90 p-4 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-display text-sm font-bold text-white">
                Diashow einstellen
              </span>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="text-slate-400 hover:text-white"
                aria-label="Optionen schließen"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <span className="text-xs text-slate-300">Wechsel-Intervall</span>
              <div className="flex flex-wrap gap-1.5">
                {INTERVAL_OPTIONS.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setOptions((prev) => ({ ...prev, intervalSec: sec }))}
                    className={`min-h-[36px] px-3 py-1 rounded-lg border text-xs font-mono ${
                      options.intervalSec === sec
                        ? 'bg-amber-400 border-amber-300 text-slate-950 font-semibold'
                        : 'bg-[#0B0E14] border-slate-700 text-slate-200'
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center justify-between gap-2 text-xs text-slate-200 cursor-pointer">
              <span className="flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-amber-400" />
                <span>Sanfter Zoom-Effekt (Ken Burns)</span>
              </span>
              <input
                type="checkbox"
                checked={options.kenBurns}
                onChange={(e) => setOptions((prev) => ({ ...prev, kenBurns: e.target.checked }))}
                className="accent-amber-400 w-4 h-4"
              />
            </label>

            <div className="space-y-1.5">
              <span className="text-xs text-slate-300 flex items-center gap-1.5">
                <Music className="w-4 h-4 text-amber-400" />
                <span>Hintergrundmusik (optional)</span>
              </span>
              <select
                value={options.musicItemId ?? ''}
                onChange={(e) =>
                  setOptions((prev) => ({
                    ...prev,
                    musicItemId: e.target.value || null,
                  }))
                }
                className="w-full min-h-[40px] bg-[#0B0E14] border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
              >
                <option value="">Keine Hintergrundmusik</option>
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
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
