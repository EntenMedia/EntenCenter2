import React, { useEffect, useRef, useState } from 'react';
import { AudioLines } from 'lucide-react';

interface AudioAnalyserBundle {
  ctx: AudioContext;
  analyser: AnalyserNode;
  source: MediaElementAudioSourceNode;
  dataArray: Uint8Array<ArrayBuffer>;
}

const audioAnalyserRegistry = new WeakMap<HTMLAudioElement, AudioAnalyserBundle>();

const BAR_COUNT = 24;

// Logarithmisch gewichtete FFT-Bin-Zuordnung (0..47 von 64 Bins bei fftSize = 128),
// damit Bass, Mitten und Höhen ausgewogen sichtbar pulsieren.
const BAR_BIN_RANGES: Array<[number, number]> = [
  [0, 1],
  [0, 2],
  [1, 2],
  [1, 3],
  [2, 4],
  [3, 5],
  [4, 6],
  [5, 8],
  [6, 9],
  [8, 11],
  [9, 13],
  [11, 15],
  [13, 18],
  [15, 20],
  [18, 23],
  [20, 26],
  [23, 29],
  [26, 32],
  [29, 35],
  [32, 38],
  [35, 41],
  [38, 43],
  [41, 46],
  [44, 48],
];

function isSameOriginOrLocalAudioUrl(url?: string): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') || trimmed.startsWith('blob:') || trimmed.startsWith('data:')) {
    return true;
  }
  try {
    const parsed = new URL(trimmed, window.location.href);
    return parsed.origin === window.location.origin;
  } catch {
    return false;
  }
}

function getWebAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

export interface AudioNowPlayingVisualizerProps {
  audioRef: React.RefObject<HTMLAudioElement | null>;
  mediaUrl?: string;
  isPlaying: boolean;
  muted?: boolean;
  volume?: number;
  reducedFrameRate?: boolean;
}

export const AudioNowPlayingVisualizer: React.FC<AudioNowPlayingVisualizerProps> = ({
  audioRef,
  mediaUrl,
  isPlaying,
  muted = false,
  volume = 70,
  reducedFrameRate = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dotRef = useRef<HTMLSpanElement | null>(null);
  const barRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const smoothedBarsRef = useRef<number[]>(Array.from({ length: BAR_COUNT }, () => 0.14));
  const lastBarHeightsRef = useRef<number[]>(Array.from({ length: BAR_COUNT }, () => -1));
  const [signalMode, setSignalMode] = useState<'paused' | 'live' | 'spectrum'>(() =>
    isPlaying ? 'spectrum' : 'paused'
  );

  useEffect(() => {
    let rafId: number | null = null;
    let cancelled = false;
    let zeroSignalFrames = 0;
    let lastDrawMs = 0;
    const minFrameIntervalMs = reducedFrameRate ? 66 : 33;

    const resetToIdle = () => {
      for (let i = 0; i < BAR_COUNT; i += 1) {
        smoothedBarsRef.current[i] = 0.14;
        const barEl = barRefs.current[i];
        if (barEl) {
          barEl.style.height = '14%';
          barEl.style.opacity = '0.45';
        }
        lastBarHeightsRef.current[i] = 14;
      }
      if (containerRef.current) {
        containerRef.current.style.boxShadow = '';
        containerRef.current.style.borderColor = '';
      }
      if (dotRef.current) {
        dotRef.current.style.transform = 'scale(1)';
      }
    };

    if (!isPlaying) {
      setSignalMode('paused');
      resetToIdle();
      const el = audioRef.current;
      const existing = el ? audioAnalyserRegistry.get(el) : undefined;
      if (existing && existing.ctx.state === 'running') {
        void existing.ctx.suspend().catch(() => null);
      }
      return;
    }

    const canUseWebAudio = isSameOriginOrLocalAudioUrl(mediaUrl);
    let sharedAudioCtx: AudioContext | null = null;

    const ensureAnalyserForElement = async (
      el: HTMLAudioElement
    ): Promise<AudioAnalyserBundle | null> => {
      if (!canUseWebAudio) return null;
      const existing = audioAnalyserRegistry.get(el);
      if (existing) {
        if (existing.ctx.state === 'suspended') {
          await existing.ctx.resume().catch(() => null);
        }
        return existing.ctx.state === 'running' ? existing : null;
      }
      const AudioCtxCtor = getWebAudioContextCtor();
      if (!AudioCtxCtor) return null;
      try {
        if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
          sharedAudioCtx = new AudioCtxCtor();
        }
        if (sharedAudioCtx.state === 'suspended') {
          await sharedAudioCtx.resume().catch(() => null);
        }
        // Erst nach erfolgreich aktivem AudioContext verbinden,
        // damit Autoplay niemals von einem pausierten AudioContext stummgeschaltet wird.
        if (sharedAudioCtx.state !== 'running') {
          return null;
        }
        const source = sharedAudioCtx.createMediaElementSource(el);
        const analyser = sharedAudioCtx.createAnalyser();
        analyser.fftSize = 128;
        analyser.smoothingTimeConstant = 0.76;
        analyser.minDecibels = -88;
        analyser.maxDecibels = -18;
        source.connect(analyser);
        analyser.connect(sharedAudioCtx.destination);
        const dataArray = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
        const bundle: AudioAnalyserBundle = {
          ctx: sharedAudioCtx,
          analyser,
          source,
          dataArray,
        };
        audioAnalyserRegistry.set(el, bundle);
        return bundle;
      } catch {
        return null;
      }
    };

    let activeBundle: AudioAnalyserBundle | null = null;
    let resolvingBundle = false;
    let currentMode: 'live' | 'spectrum' = 'spectrum';
    setSignalMode('spectrum');

    const tryAttachAnalyser = () => {
      if (cancelled || activeBundle || resolvingBundle || !canUseWebAudio) return;
      const el = audioRef.current;
      if (!el) return;
      resolvingBundle = true;
      void ensureAnalyserForElement(el)
        .then((bundle) => {
          if (!cancelled && bundle) {
            activeBundle = bundle;
            zeroSignalFrames = 0;
          }
        })
        .finally(() => {
          resolvingBundle = false;
        });
    };

    const handleUserGestureResume = () => {
      if (activeBundle && activeBundle.ctx.state === 'suspended') {
        void activeBundle.ctx.resume().catch(() => null);
      } else {
        tryAttachAnalyser();
      }
    };

    tryAttachAnalyser();
    window.addEventListener('pointerdown', handleUserGestureResume, { passive: true });
    window.addEventListener('keydown', handleUserGestureResume, { passive: true });

    let lastBoxShadow = '';
    let lastBorderColor = '';
    let lastDotTransform = '';

    const renderFrame = (nowMs: number) => {
      if (cancelled || document.visibilityState === 'hidden') {
        rafId = null;
        return;
      }
      rafId = window.requestAnimationFrame(renderFrame);
      if (nowMs - lastDrawMs < minFrameIntervalMs) {
        return;
      }
      lastDrawMs = nowMs;

      const el = audioRef.current;
      const effectivelyAudible = !muted && volume > 0 && (!el || !el.paused);

      if (!activeBundle && canUseWebAudio && el && !el.paused) {
        tryAttachAnalyser();
      }

      let hasLiveSignal = false;
      let bassEnergy = 0;

      if (activeBundle && activeBundle.ctx.state === 'running' && el && !el.paused) {
        activeBundle.analyser.getByteFrequencyData(activeBundle.dataArray);
        let framePeak = 0;
        for (let b = 0; b < activeBundle.dataArray.length; b += 1) {
          if (activeBundle.dataArray[b] > framePeak) {
            framePeak = activeBundle.dataArray[b];
          }
        }

        if (framePeak > 1) {
          zeroSignalFrames = 0;
          hasLiveSignal = true;
          if (currentMode !== 'live') {
            currentMode = 'live';
            setSignalMode('live');
          }

          for (let i = 0; i < BAR_COUNT; i += 1) {
            const [startBin, endBin] = BAR_BIN_RANGES[i];
            let sum = 0;
            let count = 0;
            for (let k = startBin; k < endBin && k < activeBundle.dataArray.length; k += 1) {
              sum += activeBundle.dataArray[k];
              count += 1;
            }
            const rawNorm = count > 0 ? sum / (count * 255) : 0;
            const boosted = Math.min(1, Math.pow(rawNorm, 0.85) * 1.12);
            const target = Math.max(0.12, boosted);
            const prev = smoothedBarsRef.current[i];
            const next = prev + (target - prev) * 0.42;
            smoothedBarsRef.current[i] = next;
          }

          bassEnergy =
            (activeBundle.dataArray[0] +
              activeBundle.dataArray[1] +
              activeBundle.dataArray[2]) /
            (3 * 255);
        } else {
          zeroSignalFrames += 1;
        }
      }

      if (!hasLiveSignal) {
        const useFallbackPulse =
          effectivelyAudible && (!activeBundle || zeroSignalFrames > 16);
        if (useFallbackPulse && currentMode !== 'spectrum') {
          currentMode = 'spectrum';
          setSignalMode('spectrum');
        }
        const volFactor = Math.max(0.25, Math.min(1, volume / 100));
        const t = (el && Number.isFinite(el.currentTime) ? el.currentTime : nowMs / 1000) * 4.2;

        for (let i = 0; i < BAR_COUNT; i += 1) {
          let target = 0.14;
          if (useFallbackPulse) {
            const centerBias = 1 - Math.abs(i - (BAR_COUNT - 1) / 2) / (BAR_COUNT * 0.72);
            const waveA = Math.sin(t + i * 0.55) * 0.5 + 0.5;
            const waveB = Math.cos(t * 1.63 - i * 0.37) * 0.5 + 0.5;
            const energy = (0.22 + (waveA * 0.58 + waveB * 0.42) * 0.72 * centerBias) * volFactor;
            target = Math.max(0.14, Math.min(0.96, energy));
          }
          const prev = smoothedBarsRef.current[i];
          smoothedBarsRef.current[i] = prev + (target - prev) * 0.25;
        }
        bassEnergy = useFallbackPulse
          ? (smoothedBarsRef.current[1] + smoothedBarsRef.current[2]) * 0.5
          : 0;
      }

      for (let i = 0; i < BAR_COUNT; i += 1) {
        const barEl = barRefs.current[i];
        if (!barEl) continue;
        const val = smoothedBarsRef.current[i];
        const nextPct = Math.round(val * 100);
        if (lastBarHeightsRef.current[i] !== nextPct) {
          lastBarHeightsRef.current[i] = nextPct;
          barEl.style.height = `${nextPct}%`;
          barEl.style.opacity = `${(0.45 + val * 0.55).toFixed(2)}`;
        }
      }

      if (containerRef.current) {
        const glowAlpha = Math.min(0.38, bassEnergy * 0.42).toFixed(2);
        const borderAlpha = (0.24 + bassEnergy * 0.52).toFixed(2);
        const nextShadow =
          bassEnergy > 0.05
            ? `0 0 ${Math.round(12 + bassEnergy * 22)}px rgba(251, 191, 36, ${glowAlpha})`
            : '';
        const nextBorder = bassEnergy > 0.05 ? `rgba(251, 191, 36, ${borderAlpha})` : '';
        if (lastBoxShadow !== nextShadow) {
          lastBoxShadow = nextShadow;
          containerRef.current.style.boxShadow = nextShadow;
        }
        if (lastBorderColor !== nextBorder) {
          lastBorderColor = nextBorder;
          containerRef.current.style.borderColor = nextBorder;
        }
      }

      if (dotRef.current) {
        const scale = 1 + bassEnergy * 0.45;
        const nextTransform = `scale(${scale.toFixed(2)})`;
        if (lastDotTransform !== nextTransform) {
          lastDotTransform = nextTransform;
          dotRef.current.style.transform = nextTransform;
        }
      }
    };

    const startRafIfVisible = () => {
      if (!cancelled && rafId === null && document.visibilityState !== 'hidden') {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
      } else {
        lastDrawMs = 0;
        startRafIfVisible();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    startRafIfVisible();

    return () => {
      cancelled = true;
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pointerdown', handleUserGestureResume);
      window.removeEventListener('keydown', handleUserGestureResume);
    };
  }, [audioRef, isPlaying, mediaUrl, muted, reducedFrameRate, volume]);

  return (
    <div
      ref={containerRef}
      aria-label="Now Playing Audio-Visualisierung"
      className="w-full rounded-xl bg-[#0B0E14]/90 border border-slate-800/90 px-4 py-3 space-y-2.5 transition-[box-shadow,border-color] duration-150"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            ref={dotRef}
            aria-hidden="true"
            className={`w-2 h-2 rounded-full shrink-0 transition-transform duration-75 ${
              isPlaying ? 'bg-amber-400' : 'bg-slate-600'
            }`}
          />
          <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-300">
            Now Playing
          </span>
        </div>
        <span className="inline-flex items-center gap-1 text-[10px] font-mono text-slate-400 shrink-0">
          <AudioLines className="w-3 h-3 text-amber-400/80" />
          <span>
            {signalMode === 'paused'
              ? 'Pausiert'
              : signalMode === 'live'
                ? 'Live-Frequenzen'
                : 'Audio-Spektrum'}
          </span>
        </span>
      </div>

      <div
        className="flex items-end justify-between gap-1 h-11 px-0.5"
        aria-hidden="true"
      >
        {Array.from({ length: BAR_COUNT }).map((_, idx) => (
          <span
            key={idx}
            ref={(node) => {
              barRefs.current[idx] = node;
            }}
            style={{ height: '14%', opacity: 0.45 }}
            className="flex-1 min-w-[3px] max-w-[10px] rounded-full bg-gradient-to-t from-amber-500 via-amber-400 to-amber-200 will-change-[height,opacity]"
          />
        ))}
      </div>
    </div>
  );
};
