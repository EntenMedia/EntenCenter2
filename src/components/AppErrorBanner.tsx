import React, { useEffect, useMemo, useRef } from 'react';
import {
  AlertTriangle,
  Clock,
  HardDrive,
  KeyRound,
  RefreshCw,
  ServerCrash,
  WifiOff,
} from 'lucide-react';
import {
  classifyNetworkError,
  type ClassifiedNetworkError,
  type NetworkErrorCategory,
} from '../lib/networkRetry';

interface AppErrorBannerProps {
  error: ClassifiedNetworkError | unknown;
  contextLabel?: string;
  onRetry?: () => void;
  retryLabel?: string;
  retrying?: boolean;
  autoRetryStatus?: string | null;
  onReauth?: () => void;
  reauthLabel?: string;
  compact?: boolean;
  autoFocusRetryOnTv?: boolean;
  className?: string;
}

function renderCategoryIcon(category: NetworkErrorCategory, compact: boolean) {
  const iconCls = compact ? 'w-4 h-4 shrink-0' : 'w-5 h-5 shrink-0';
  switch (category) {
    case 'offline':
      return <WifiOff className={`${iconCls} text-amber-400`} />;
    case 'nas_unreachable':
      return <HardDrive className={`${iconCls} text-rose-400`} />;
    case 'timeout':
      return <Clock className={`${iconCls} text-amber-400`} />;
    case 'auth_expired':
      return <KeyRound className={`${iconCls} text-amber-400`} />;
    case 'server_error':
      return <ServerCrash className={`${iconCls} text-rose-400`} />;
    default:
      return <AlertTriangle className={`${iconCls} text-rose-400`} />;
  }
}

export const AppErrorBanner: React.FC<AppErrorBannerProps> = ({
  error,
  contextLabel,
  onRetry,
  retryLabel = 'Erneut versuchen',
  retrying = false,
  autoRetryStatus = null,
  onReauth,
  reauthLabel = 'Erneut anmelden',
  compact = false,
  autoFocusRetryOnTv = true,
  className = '',
}) => {
  const classified = useMemo(
    () => classifyNetworkError(error, contextLabel),
    [error, contextLabel]
  );
  const retryButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (compact || !autoFocusRetryOnTv || !onRetry) return;
    if (typeof document === 'undefined') return;
    if (document.documentElement.dataset.isTv !== 'true') return;
    const timer = window.setTimeout(() => {
      retryButtonRef.current?.focus();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [compact, autoFocusRetryOnTv, onRetry, classified.category]);

  const isWarningTone =
    classified.category === 'offline' ||
    classified.category === 'timeout' ||
    classified.category === 'auth_expired';

  if (compact) {
    return (
      <div
        role="alert"
        className={`rounded-xl px-4 py-3 border flex flex-wrap items-center justify-between gap-3 ${
          isWarningTone
            ? 'bg-amber-950/35 border-amber-500/40 text-amber-100'
            : 'bg-rose-950/35 border-rose-500/40 text-rose-100'
        } ${className}`}
      >
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <div className="mt-0.5">{renderCategoryIcon(classified.category, true)}</div>
          <div className="min-w-0 space-y-0.5">
            <p className="text-xs font-semibold text-white">
              {classified.title}
              {autoRetryStatus ? (
                <span className="ml-2 font-normal text-amber-300">{autoRetryStatus}</span>
              ) : null}
            </p>
            <p className="text-[11px] text-slate-300 leading-snug">{classified.message}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {classified.requiresReauth && onReauth && (
            <button
              type="button"
              onClick={onReauth}
              className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>{reauthLabel}</span>
            </button>
          )}
          {onRetry && (
            <button
              ref={retryButtonRef}
              type="button"
              onClick={onRetry}
              disabled={retrying}
              className="px-3 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 disabled:opacity-60 border border-slate-700 text-xs font-semibold text-amber-300 flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${retrying ? 'animate-spin' : ''}`} />
              <span>{retrying ? 'Wird geladen…' : retryLabel}</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      role="alert"
      className={`rounded-2xl bg-[#121722] border ${
        isWarningTone ? 'border-amber-500/40' : 'border-rose-500/40'
      } p-6 sm:p-8 text-center space-y-4 ${className}`}
    >
      <div
        className={`w-12 h-12 rounded-2xl mx-auto flex items-center justify-center border ${
          isWarningTone
            ? 'bg-amber-400/15 border-amber-400/40'
            : 'bg-rose-500/15 border-rose-500/40'
        }`}
      >
        {renderCategoryIcon(classified.category, false)}
      </div>
      <div className="space-y-1.5 max-w-lg mx-auto">
        <h3 className="font-display text-base sm:text-lg font-semibold text-white">
          {classified.title}
        </h3>
        <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">{classified.message}</p>
        {classified.hint && (
          <p className="text-[11px] text-slate-400 leading-relaxed">{classified.hint}</p>
        )}
        {autoRetryStatus && (
          <p className="text-xs text-amber-300 font-medium pt-1">{autoRetryStatus}</p>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
        {classified.requiresReauth && onReauth && (
          <button
            type="button"
            onClick={onReauth}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <KeyRound className="w-4 h-4" />
            <span>{reauthLabel}</span>
          </button>
        )}
        {onRetry && (
          <button
            ref={retryButtonRef}
            type="button"
            onClick={onRetry}
            disabled={retrying}
            className={`min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap disabled:opacity-60 ${
              classified.requiresReauth && onReauth
                ? 'bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-slate-200'
                : 'bg-amber-400 hover:bg-amber-300 text-slate-950'
            }`}
          >
            <RefreshCw className={`w-4 h-4 ${retrying ? 'animate-spin' : ''}`} />
            <span>{retrying ? 'Verbinde…' : retryLabel}</span>
          </button>
        )}
      </div>
    </div>
  );
};

interface OfflineStatusBannerProps {
  visible: boolean;
  onRetry?: () => void;
  retrying?: boolean;
}

export const OfflineStatusBanner: React.FC<OfflineStatusBannerProps> = ({
  visible,
  onRetry,
  retrying = false,
}) => {
  if (!visible) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="bg-[#161B26] border-b border-amber-500/35 px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-100"
    >
      <div className="flex items-center gap-2 min-w-0">
        <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
        <span className="truncate">
          Keine Internet- oder WLAN-Verbindung · Gespeicherte Inhalte &amp; Downloads bleiben verfügbar
        </span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          disabled={retrying}
          className="px-2.5 py-1 rounded-md bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-[11px] font-medium text-amber-300 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3 h-3 ${retrying ? 'animate-spin' : ''}`} />
          <span>{retrying ? 'Prüfe…' : 'Erneut versuchen'}</span>
        </button>
      )}
    </div>
  );
};
