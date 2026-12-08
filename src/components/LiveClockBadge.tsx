import React, { useEffect, useMemo, useState } from 'react';
import { Clock } from 'lucide-react';
import { useBatterySaverRuntime } from '../lib/batterySaver';

interface LiveClockBadgeProps {
  variant?: 'header' | 'player';
  sizeMode?: 'tv' | 'mobile' | 'default';
  remainingSeconds?: number | null;
  showDate?: boolean;
  className?: string;
}

export const LiveClockBadge: React.FC<LiveClockBadgeProps> = React.memo(({
  variant = 'header',
  sizeMode = 'default',
  remainingSeconds = null,
  showDate = false,
  className = '',
}) => {
  const batterySaver = useBatterySaverRuntime();
  const reducePolling = batterySaver.reduceUiPolling;
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const isTvClock =
      sizeMode === 'tv' ||
      (typeof document !== 'undefined' && document.documentElement.dataset.isTv === 'true');
    const tickMs = reducePolling
      ? variant === 'player' && sizeMode === 'mobile'
        ? 30000
        : 20000
      : isTvClock
        ? 15000
        : variant === 'player' && sizeMode === 'mobile'
          ? 15000
          : 5000;
    let intervalId: number | null = null;

    const isPausedByFullscreenPlayer = () =>
      variant === 'header' &&
      typeof document !== 'undefined' &&
      document.documentElement.dataset.fullscreenPlayer === 'true';

    const startClock = () => {
      if (intervalId !== null || document.visibilityState === 'hidden') return;
      if (!isPausedByFullscreenPlayer()) {
        setNow(new Date());
      }
      intervalId = window.setInterval(() => {
        if (!isPausedByFullscreenPlayer()) {
          setNow(new Date());
        }
      }, tickMs);
    };

    const stopClock = () => {
      if (intervalId !== null) {
        window.clearInterval(intervalId);
        intervalId = null;
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        stopClock();
      } else {
        startClock();
      }
    };

    const handleFullscreenChange = () => {
      if (variant === 'header' && !isPausedByFullscreenPlayer() && document.visibilityState !== 'hidden') {
        setNow(new Date());
      }
    };

    startClock();
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('entencenter-fullscreen-player-change', handleFullscreenChange);
    return () => {
      stopClock();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('entencenter-fullscreen-player-change', handleFullscreenChange);
    };
  }, [variant, sizeMode, reducePolling]);

  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  const dayKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
  const fullDateLabel = useMemo(
    () =>
      new Date(now.getFullYear(), now.getMonth(), now.getDate()).toLocaleDateString('de-DE', {
        weekday: 'long',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dayKey]
  );
  const shortDateLabel = useMemo(
    () =>
      new Date(now.getFullYear(), now.getMonth(), now.getDate()).toLocaleDateString('de-DE', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dayKey]
  );
  const currentTimeHm = `${hours}:${minutes}`;

  const endTimeText =
    typeof remainingSeconds === 'number' && Number.isFinite(remainingSeconds) && remainingSeconds >= 0
      ? (() => {
          const endDate = new Date(now.getTime() + remainingSeconds * 1000);
          return `${String(endDate.getHours()).padStart(2, '0')}:${String(
            endDate.getMinutes()
          ).padStart(2, '0')}`;
        })()
      : null;

  if (variant === 'player') {
    const sizeClasses =
      sizeMode === 'tv'
        ? 'min-h-[52px] px-3.5 py-2 text-base gap-2'
        : sizeMode === 'mobile'
          ? 'min-h-[44px] px-2.5 py-2 text-xs gap-1.5'
          : 'min-h-[40px] px-3 py-2 text-sm gap-1.5';

    const iconSize =
      sizeMode === 'tv' ? 'w-5 h-5' : sizeMode === 'mobile' ? 'w-3.5 h-3.5' : 'w-4 h-4';

    return (
      <time
        dateTime={now.toISOString()}
        title={
          endTimeText
            ? `${fullDateLabel} · ${currentTimeHm} Uhr · Video endet ca. um ${endTimeText} Uhr`
            : `${fullDateLabel} · ${currentTimeHm} Uhr`
        }
        aria-label={
          endTimeText
            ? `Aktuelle Uhrzeit: ${currentTimeHm} Uhr, Video endet voraussichtlich um ${endTimeText} Uhr`
            : `Aktuelle Uhrzeit: ${currentTimeHm} Uhr`
        }
        className={`${sizeClasses} rounded-xl bg-black/70 border border-slate-700/90 text-slate-100 font-medium flex items-center justify-center whitespace-nowrap shrink-0 ${className}`}
      >
        <Clock className={`${iconSize} text-amber-400 shrink-0`} />
        <span className="font-mono tabular-nums font-semibold tracking-tight text-slate-100">
          {currentTimeHm}
        </span>
        {endTimeText && (
          <span className="font-mono tabular-nums font-semibold tracking-tight text-amber-300 border-l border-slate-700 pl-2">
            → {endTimeText}
          </span>
        )}
      </time>
    );
  }

  return (
    <time
      dateTime={now.toISOString()}
      title={`${fullDateLabel} · ${currentTimeHm} Uhr`}
      aria-label={`Aktuelle Uhrzeit: ${currentTimeHm} Uhr`}
      className={`px-3 py-2 rounded-lg bg-[#121722] border border-slate-800 text-xs font-medium text-slate-200 flex items-center gap-2 whitespace-nowrap shrink-0 ${className}`}
    >
      <Clock className="w-4 h-4 text-amber-400 shrink-0" />
      <div className="flex items-center gap-1.5 leading-none">
        <span className="font-mono tabular-nums font-semibold tracking-tight">
          {currentTimeHm}
        </span>
        {showDate ? (
          <span className="hidden md:inline text-[11px] text-slate-400">{shortDateLabel}</span>
        ) : (
          <span className="hidden md:inline text-slate-400">Uhr</span>
        )}
      </div>
    </time>
  );
});
