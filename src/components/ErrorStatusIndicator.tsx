import React from 'react';
import { AlertTriangle, CheckCircle2, Wrench } from 'lucide-react';
import { MEDIA_ERROR_STATUS_OPTIONS, MediaErrorReportStatus } from '../types/marcente';

interface ErrorStatusIndicatorProps {
  status?: MediaErrorReportStatus;
  compact?: boolean;
  inProgressBy?: string;
  resolvedBy?: string;
  resolvedAt?: string;
  busy?: boolean;
  onChangeStatus?: (nextStatus: MediaErrorReportStatus) => void;
}

export function getMediaErrorStatusLabel(status?: MediaErrorReportStatus): string {
  if (status === 'in_progress') return 'In Bearbeitung';
  if (status === 'resolved') return 'Behoben';
  return 'Offen';
}

function formatCompactTimestamp(iso?: string): string | null {
  if (!iso) return null;
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return null;
  return new Intl.DateTimeFormat('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ts));
}

export const ErrorStatusIndicator: React.FC<ErrorStatusIndicatorProps> = ({
  status = 'open',
  compact = false,
  inProgressBy,
  resolvedBy,
  resolvedAt,
  busy = false,
  onChangeStatus,
}) => {
  const normalized: MediaErrorReportStatus =
    status === 'resolved' ? 'resolved' : status === 'in_progress' ? 'in_progress' : 'open';
  const activeStep = normalized === 'resolved' ? 3 : normalized === 'in_progress' ? 2 : 1;

  const badgeClasses =
    normalized === 'resolved'
      ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-300'
      : normalized === 'in_progress'
        ? 'bg-amber-500/15 border-amber-500/45 text-amber-300'
        : 'bg-rose-500/15 border-rose-500/45 text-rose-300';

  const StatusIcon =
    normalized === 'resolved'
      ? CheckCircle2
      : normalized === 'in_progress'
        ? Wrench
        : AlertTriangle;

  const resolvedAtFormatted = formatCompactTimestamp(resolvedAt);

  return (
    <div
      className={
        compact
          ? 'pt-1.5 mt-1 border-t border-slate-800/80 space-y-1.5'
          : 'pt-2 mt-1.5 border-t border-slate-800/80 space-y-2'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-semibold whitespace-nowrap ${badgeClasses}`}
          >
            <StatusIcon className="w-3 h-3 shrink-0" />
            <span>Status: {getMediaErrorStatusLabel(normalized)}</span>
          </span>
          {!compact && normalized === 'in_progress' && inProgressBy && (
            <span className="text-[11px] text-slate-400">Bearbeitet von {inProgressBy}</span>
          )}
          {!compact && normalized === 'resolved' && (resolvedBy || resolvedAtFormatted) && (
            <span className="text-[11px] text-slate-400 tabular-nums">
              {resolvedBy ? `Behoben von ${resolvedBy}` : 'Behoben'}
              {resolvedAtFormatted ? ` · ${resolvedAtFormatted}` : ''}
            </span>
          )}
        </div>

        {onChangeStatus && !compact && (
          <div
            role="group"
            aria-label="Status der Fehlerbehebung ändern"
            className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-[#0B0E14] border border-slate-800"
          >
            {MEDIA_ERROR_STATUS_OPTIONS.map((opt) => {
              const isCurrent = normalized === opt.id;
              const activeBtnClass =
                opt.id === 'resolved'
                  ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-500/50 font-semibold'
                  : opt.id === 'in_progress'
                    ? 'bg-amber-500/25 text-amber-200 border border-amber-500/50 font-semibold'
                    : 'bg-rose-500/25 text-rose-200 border border-rose-500/50 font-semibold';
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={busy || isCurrent}
                  onClick={() => onChangeStatus(opt.id)}
                  className={`px-2 py-1 rounded-md text-[11px] transition-colors whitespace-nowrap disabled:opacity-90 ${
                    isCurrent
                      ? activeBtnClass
                      : 'text-slate-400 hover:text-white hover:bg-slate-800/70'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 3-stufiger Fortschrittsbalken (Offen -> In Bearbeitung -> Behoben) */}
      <div className="space-y-1">
        <div
          className="grid grid-cols-3 gap-1.5"
          role="progressbar"
          aria-valuemin={1}
          aria-valuemax={3}
          aria-valuenow={activeStep}
          aria-valuetext={getMediaErrorStatusLabel(normalized)}
        >
          {MEDIA_ERROR_STATUS_OPTIONS.map((opt) => {
            const reached = activeStep >= opt.step;
            const barClass = !reached
              ? 'bg-slate-800'
              : normalized === 'resolved'
                ? 'bg-emerald-400'
                : normalized === 'in_progress'
                  ? 'bg-amber-400'
                  : 'bg-rose-400';
            const labelClass =
              normalized === opt.id
                ? normalized === 'resolved'
                  ? 'text-emerald-300 font-semibold'
                  : normalized === 'in_progress'
                    ? 'text-amber-300 font-semibold'
                    : 'text-rose-300 font-semibold'
                : reached
                  ? 'text-slate-300'
                  : 'text-slate-500';
            return (
              <div key={opt.id} className="space-y-1">
                <div className={`h-1.5 w-full rounded-full transition-colors ${barClass}`} />
                <p className={`text-[10px] leading-none truncate ${labelClass}`}>{opt.label}</p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
