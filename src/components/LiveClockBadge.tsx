import React, { useEffect, useMemo, useState } from 'react';
import { Clock } from 'lucide-react';
import { useBatterySaverRuntime } from '../lib/batterySaver';

interface LiveClockBadgeProps {
  variant?: 'header' | 'player';
  sizeMode?: 'tv' | 'mobile' | 'default';
  remainingSeconds?: number | null;
  className?: string;
}

export const LiveClockBadge: React.FC<LiveClockBadgeProps> = React.memo(({
  variant = 'header',
  sizeMode = 'default',
  remainingSeconds = null,
  className = '',
}) => {
  const batterySaver = useBatterySaverRuntime();
  const reducePolling = batterySaver.reduceUiPolling;
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const tickMs = reducePolling
      ? variant === 'player' && sizeMode === 'mobile'
        ? 30000
        : 15000
      : variant === 'player' && sizeMode === 'mobile'
        ? 15000
        : 1000;
    let intervalId: number | null = null;

    const startClock = () => {
      if (intervalId !== null || document.visibilityState === 'hidden') return;
      setNow(new Date());
      intervalId = window.setInterval(() => {
        setNow(new Date());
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

    startClock();
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      stopClock();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [variant, sizeMode, reducePolling]);

  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  const seconds = String(now.getSeconds()).padStart(2, '0');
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
  const timeText = `${hours}:${minutes}:${seconds}`;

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

    const displayTime = endTimeText ?? `${hours}:${minutes}`;

    return (
      <time
        dateTime={now.toISOString()}
        title={
          endTimeText
            ? `${fullDateLabel} · Video endet ca. um ${endTimeText} Uhr`
            : `${fullDateLabel} · ${timeText} Uhr`
        }
        aria-label={
          endTimeText
            ? `Video endet voraussichtlich um ${endTimeText} Uhr`
            : `Aktuelle Uhrzeit: ${hours}:${minutes} Uhr`
        }
        className={`${sizeClasses} rounded-xl bg-black/70 border border-slate-700/90 text-amber-300 font-medium flex items-center justify-center whitespace-nowrap shrink-0 ${className}`}
      >
        <Clock className={`${iconSize} text-amber-400 shrink-0`} />
        <span className="font-mono tabular-nums font-semibold tracking-tight">
          {endTimeText ? `→ ${displayTime}` : displayTime}
        </span>
      </time>
    );
  }

  return (
    <time
      dateTime={now.toISOString()}
      title={`${fullDateLabel} · ${timeText} Uhr`}
      aria-label={`Aktuelle Uhrzeit: ${hours}:${minutes} Uhr`}
      className={`px-3 py-2 rounded-lg bg-[#121722] border border-slate-800 text-xs font-medium text-slate-200 flex items-center gap-2 whitespace-nowrap shrink-0 ${className}`}
    >
      <Clock className="w-4 h-4 text-amber-400 shrink-0" />
      <span className="font-mono tabular-nums font-semibold tracking-tight">
        {hours}:{minutes}
        {!reducePolling && (
          <span className="hidden sm:inline text-slate-400 font-normal">:{seconds}</span>
        )}
      </span>
      <span className="hidden md:inline text-slate-400">Uhr</span>
    </time>
  );
});
