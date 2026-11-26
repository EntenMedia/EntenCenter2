import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Minus,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wrench,
  X,
} from 'lucide-react';
import {
  AdminMediaErrorReport,
  MEDIA_ERROR_REASON_OPTIONS,
  MEDIA_ERROR_STATUS_OPTIONS,
  MediaErrorReason,
  MediaErrorReportStatus,
  MediaKind,
} from '../types/marcente';

interface AdminErrorReportsSectionProps {
  reports: AdminMediaErrorReport[];
  loading: boolean;
  errorMessage?: string | null;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onRefresh: () => Promise<void> | void;
  onUpdateStatus: (reportId: string, nextStatus: MediaErrorReportStatus) => Promise<void>;
  onDeleteReport: (reportId: string) => Promise<void>;
  onPlayMediaId?: (mediaId: string) => void;
}

type CategoryFilter = 'all' | MediaErrorReason;
type StatusFilter = 'all' | MediaErrorReportStatus;
type TrendWindow = '7d' | '30d' | 'all';

const CATEGORY_SHORT_LABELS: Record<MediaErrorReason, string> = {
  faulty_audio: 'Ton',
  faulty_video: 'Bild',
  faulty_cover: 'Cover',
  faulty_synopsis: 'Inhaltsangaben',
  other: 'Sonstige',
};

const CATEGORY_BAR_CLASSES: Record<MediaErrorReason, string> = {
  faulty_audio: 'bg-rose-400',
  faulty_video: 'bg-amber-400',
  faulty_cover: 'bg-sky-400',
  faulty_synopsis: 'bg-indigo-400',
  other: 'bg-slate-400',
};

const MEDIA_KIND_TEXT: Record<MediaKind, string> = {
  movie: 'Film',
  series: 'Serie',
  image: 'Bild',
  music: 'Musik',
  video: 'Video',
  other: 'Medium',
};

function formatDateTimeCompact(iso?: string): string {
  if (!iso) return '—';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return iso;
  return new Intl.DateTimeFormat('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ts));
}

function getLocalIsoDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const AdminErrorReportsSection: React.FC<AdminErrorReportsSectionProps> = React.memo(
  ({
    reports,
    loading,
    errorMessage,
    collapsed,
    onToggleCollapse,
    onRefresh,
    onUpdateStatus,
    onDeleteReport,
    onPlayMediaId,
  }) => {
    const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
    const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
    const [trendWindow, setTrendWindow] = useState<TrendWindow>('30d');
    const [selectedMediaId, setSelectedMediaId] = useState<string | null>(null);
    const [searchQuery, setSearchQuery] = useState('');
    const [busyReportId, setBusyReportId] = useState<string | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);

    const openCount = useMemo(
      () => reports.filter((r) => r.status === 'open').length,
      [reports]
    );
    const inProgressCount = useMemo(
      () => reports.filter((r) => r.status === 'in_progress').length,
      [reports]
    );

    const categoryCounts = useMemo(() => {
      const counts: Record<MediaErrorReason, number> = {
        faulty_audio: 0,
        faulty_video: 0,
        faulty_cover: 0,
        faulty_synopsis: 0,
        other: 0,
      };
      for (const report of reports) {
        counts[report.reason] = (counts[report.reason] ?? 0) + 1;
      }
      return counts;
    }, [reports]);

    const uniqueMediaCount = useMemo(() => {
      const ids = new Set<string>();
      for (const r of reports) {
        ids.add(r.mediaId || r.mediaTitle.toLowerCase());
      }
      return ids.size;
    }, [reports]);

    const topCategorySummary = useMemo(() => {
      if (reports.length === 0) return null;
      let topReason: MediaErrorReason = 'faulty_audio';
      let topCount = -1;
      for (const opt of MEDIA_ERROR_REASON_OPTIONS) {
        const count = categoryCounts[opt.id] ?? 0;
        if (count > topCount) {
          topCount = count;
          topReason = opt.id;
        }
      }
      if (topCount <= 0) return null;
      const option = MEDIA_ERROR_REASON_OPTIONS.find((opt) => opt.id === topReason);
      const pct = Math.round((topCount / reports.length) * 100);
      return {
        label: option?.label ?? topReason,
        count: topCount,
        pct,
      };
    }, [categoryCounts, reports.length]);

    const trendMediaRanking = useMemo(() => {
      const nowMs = Date.now();
      const dayMs = 24 * 60 * 60 * 1000;
      const cutoff7d = nowMs - 7 * dayMs;
      const cutoff14d = nowMs - 14 * dayMs;
      const windowCutoff =
        trendWindow === '7d'
          ? nowMs - 7 * dayMs
          : trendWindow === '30d'
            ? nowMs - 30 * dayMs
            : 0;

      interface Bucket {
        key: string;
        mediaId: string;
        mediaTitle: string;
        mediaKind?: MediaKind;
        total: number;
        openCount: number;
        recent7d: number;
        prev7d: number;
        lastReportedAt: string;
        byReason: Record<MediaErrorReason, number>;
      }

      const map = new Map<string, Bucket>();

      for (const r of reports) {
        const createdMs = Date.parse(r.createdAt);
        const validTs = Number.isFinite(createdMs) ? createdMs : nowMs;
        if (windowCutoff > 0 && validTs < windowCutoff) continue;

        const key = r.mediaId || r.mediaTitle.toLowerCase();
        let bucket = map.get(key);
        if (!bucket) {
          bucket = {
            key,
            mediaId: r.mediaId,
            mediaTitle: r.mediaTitle,
            mediaKind: r.mediaKind,
            total: 0,
            openCount: 0,
            recent7d: 0,
            prev7d: 0,
            lastReportedAt: r.createdAt,
            byReason: {
              faulty_audio: 0,
              faulty_video: 0,
              faulty_cover: 0,
              faulty_synopsis: 0,
              other: 0,
            },
          };
          map.set(key, bucket);
        }
        bucket.total += 1;
        if (r.status !== 'resolved') bucket.openCount += 1;
        if (validTs >= cutoff7d) {
          bucket.recent7d += 1;
        } else if (validTs >= cutoff14d) {
          bucket.prev7d += 1;
        }
        bucket.byReason[r.reason] = (bucket.byReason[r.reason] ?? 0) + 1;
        if ((r.createdAt || '') > (bucket.lastReportedAt || '')) {
          bucket.lastReportedAt = r.createdAt;
        }
      }

      const sorted = Array.from(map.values()).sort((a, b) => {
        if (b.total !== a.total) return b.total - a.total;
        if (b.openCount !== a.openCount) return b.openCount - a.openCount;
        return (b.lastReportedAt || '').localeCompare(a.lastReportedAt || '');
      });

      const maxTotal = sorted[0]?.total ?? 1;

      return sorted.slice(0, 8).map((entry) => {
        const delta = entry.recent7d - entry.prev7d;
        let trendKind: 'rising' | 'new' | 'falling' | 'steady' = 'steady';
        let trendLabel = 'Stabil';
        if (entry.recent7d > 0 && entry.prev7d === 0 && entry.total === entry.recent7d) {
          trendKind = 'new';
          trendLabel = `Neu (+${entry.recent7d} / 7T)`;
        } else if (delta > 0) {
          trendKind = 'rising';
          trendLabel = `Steigend (+${delta} vs. Vorwoche)`;
        } else if (delta < 0) {
          trendKind = 'falling';
          trendLabel = `Rückläufig (${delta} vs. Vorwoche)`;
        }

        const reasonBreakdown = MEDIA_ERROR_REASON_OPTIONS.filter(
          (opt) => entry.byReason[opt.id] > 0
        )
          .sort((a, b) => entry.byReason[b.id] - entry.byReason[a.id])
          .map((opt) => `${CATEGORY_SHORT_LABELS[opt.id]} ${entry.byReason[opt.id]}`)
          .join(' · ');

        return {
          ...entry,
          shareWidthPct: Math.max(8, Math.round((entry.total / maxTotal) * 100)),
          trendKind,
          trendLabel,
          reasonBreakdown,
        };
      });
    }, [reports, trendWindow]);

    const dailyTimeline14d = useMemo(() => {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const dayBuckets: Array<{ key: string; label: string; count: number }> = [];
      const indexByKey = new Map<string, number>();

      for (let i = 13; i >= 0; i--) {
        const d = new Date(today.getTime() - i * 24 * 60 * 60 * 1000);
        const key = getLocalIsoDateKey(d);
        const label = new Intl.DateTimeFormat('de-DE', {
          day: '2-digit',
          month: '2-digit',
        }).format(d);
        indexByKey.set(key, dayBuckets.length);
        dayBuckets.push({ key, label, count: 0 });
      }

      for (const r of reports) {
        const ts = Date.parse(r.createdAt);
        if (!Number.isFinite(ts)) continue;
        const key = getLocalIsoDateKey(new Date(ts));
        const idx = indexByKey.get(key);
        if (idx !== undefined) {
          dayBuckets[idx].count += 1;
        }
      }

      const peak = dayBuckets.reduce((acc, b) => Math.max(acc, b.count), 0);
      const total14d = dayBuckets.reduce((acc, b) => acc + b.count, 0);
      return { dayBuckets, peak, total14d };
    }, [reports]);

    const selectedMediaTitle = useMemo(() => {
      if (!selectedMediaId) return null;
      const match = reports.find(
        (r) => (r.mediaId || r.mediaTitle.toLowerCase()) === selectedMediaId
      );
      return match?.mediaTitle ?? null;
    }, [reports, selectedMediaId]);

    const filteredReports = useMemo(() => {
      const q = searchQuery.trim().toLowerCase();
      return reports.filter((report) => {
        if (categoryFilter !== 'all' && report.reason !== categoryFilter) return false;
        if (statusFilter !== 'all' && report.status !== statusFilter) return false;
        if (selectedMediaId) {
          const key = report.mediaId || report.mediaTitle.toLowerCase();
          if (key !== selectedMediaId) return false;
        }
        if (!q) return true;
        return (
          report.mediaTitle.toLowerCase().includes(q) ||
          report.reasonLabel.toLowerCase().includes(q) ||
          (report.episodeCode ?? '').toLowerCase().includes(q) ||
          (report.episodeTitle ?? '').toLowerCase().includes(q) ||
          (report.customMessage ?? '').toLowerCase().includes(q) ||
          (report.reportedByDisplayName ?? report.reportedBy).toLowerCase().includes(q)
        );
      });
    }, [reports, categoryFilter, statusFilter, selectedMediaId, searchQuery]);

    const hasActiveFilter =
      categoryFilter !== 'all' ||
      statusFilter !== 'all' ||
      Boolean(selectedMediaId) ||
      searchQuery.trim().length > 0;

    const resetFilters = () => {
      setCategoryFilter('all');
      setStatusFilter('all');
      setSelectedMediaId(null);
      setSearchQuery('');
    };

    const handleSetStatus = async (
      report: AdminMediaErrorReport,
      nextStatus: MediaErrorReportStatus
    ) => {
      if (report.status === nextStatus) return;
      setBusyReportId(report.id);
      setActionError(null);
      try {
        await onUpdateStatus(report.id, nextStatus);
      } catch (err) {
        setActionError(
          err instanceof Error
            ? err.message
            : 'Status der Fehlermeldung konnte nicht aktualisiert werden.'
        );
      } finally {
        setBusyReportId(null);
      }
    };

    const handleDelete = async (reportId: string) => {
      setBusyReportId(reportId);
      setActionError(null);
      try {
        await onDeleteReport(reportId);
      } catch (err) {
        setActionError(
          err instanceof Error ? err.message : 'Fehlermeldung konnte nicht gelöscht werden.'
        );
      } finally {
        setBusyReportId(null);
      }
    };

    return (
      <section className="bg-[#121722] border border-slate-800/80 rounded-2xl overflow-hidden">
        <button
          type="button"
          aria-expanded={!collapsed}
          onClick={onToggleCollapse}
          className={`w-full px-6 py-5 flex flex-wrap items-center justify-between gap-4 text-left hover:bg-slate-800/30 transition-colors ${
            !collapsed ? 'border-b border-slate-800/80' : ''
          }`}
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-semibold text-white truncate">
                Fehlermeldungen &amp; Trend-Analyse
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Gemeldete Ton-, Bild-, Cover-, Inhalts- und sonstige Medienfehler nach Kategorien
                filtern und Häufungen je Medium auswerten.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="text-xs text-slate-300 tabular-nums whitespace-nowrap">
              <span className={openCount > 0 ? 'text-rose-300 font-semibold' : 'text-slate-300'}>
                {openCount} offen
              </span>
              {inProgressCount > 0 && (
                <>
                  <span className="text-slate-500 mx-1.5" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-amber-300 font-semibold">
                    {inProgressCount} in Bearbeitung
                  </span>
                </>
              )}
              <span className="text-slate-500 mx-1.5" aria-hidden="true">
                ·
              </span>
              <span>{reports.length} gesamt</span>
            </span>
            <span className="p-1.5 rounded-lg bg-[#0B0E14] border border-slate-800 text-slate-300">
              {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </span>
          </div>
        </button>

        {!collapsed && (
          <div className="p-6 space-y-6">
            {(errorMessage || actionError) && (
              <div
                role="alert"
                className="flex items-start gap-2.5 px-4 py-3 rounded-xl bg-rose-500/10 border border-rose-500/40 text-xs text-rose-200"
              >
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{actionError || errorMessage}</span>
              </div>
            )}

            {/* Kennzahlen-Leiste */}
            <div className="grid grid-cols-2 lg:grid-cols-4 bg-[#0B0E14] border border-slate-800/80 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-800/80">
              <div className="px-4 py-3.5">
                <p className="text-xs text-slate-400">Offen / In Bearbeitung</p>
                <p
                  className={`font-display text-xl font-bold mt-1 tabular-nums ${
                    openCount > 0
                      ? 'text-rose-300'
                      : inProgressCount > 0
                        ? 'text-amber-300'
                        : 'text-emerald-300'
                  }`}
                >
                  {openCount}
                  <span className="text-sm font-medium text-amber-300 ml-1.5">
                    / {inProgressCount}
                  </span>
                </p>
              </div>
              <div className="px-4 py-3.5">
                <p className="text-xs text-slate-400">Meldungen gesamt</p>
                <p className="font-display text-xl font-bold text-white mt-1 tabular-nums">
                  {reports.length}
                </p>
              </div>
              <div className="px-4 py-3.5">
                <p className="text-xs text-slate-400">Betroffene Medien</p>
                <p className="font-display text-xl font-bold text-white mt-1 tabular-nums">
                  {uniqueMediaCount}
                </p>
              </div>
              <div className="px-4 py-3.5">
                <p className="text-xs text-slate-400">Häufigste Ursache</p>
                <p className="text-sm font-semibold text-amber-300 mt-1.5 truncate tabular-nums">
                  {topCategorySummary
                    ? `${topCategorySummary.label} (${topCategorySummary.pct}%)`
                    : 'Keine Meldungen'}
                </p>
              </div>
            </div>

            {/* Trend-Analyse & Kategorienverteilung */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Linke Spalte: Meistgemeldete Medien */}
              <div className="lg:col-span-7 bg-[#0B0E14] border border-slate-800/80 rounded-xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-white">
                      Meistgemeldete Medien · Trend-Analyse
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Ranking nach Meldehäufigkeit inklusive Veränderung zu den vorigen 7 Tagen.
                    </p>
                  </div>

                  <div
                    role="group"
                    aria-label="Zeitraum für Trend-Analyse"
                    className="flex items-center gap-1 p-1 rounded-lg bg-[#121722] border border-slate-800"
                  >
                    {(
                      [
                        { id: '7d', label: '7 Tage' },
                        { id: '30d', label: '30 Tage' },
                        { id: 'all', label: 'Gesamt' },
                      ] as Array<{ id: TrendWindow; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setTrendWindow(opt.id)}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          trendWindow === opt.id
                            ? 'bg-amber-400 text-slate-950 font-semibold'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {loading && reports.length === 0 ? (
                  <div className="space-y-3 py-2">
                    {[0, 1, 2].map((idx) => (
                      <div
                        key={idx}
                        className="h-12 rounded-lg bg-slate-800/40 animate-pulse"
                      />
                    ))}
                  </div>
                ) : trendMediaRanking.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-400 border-t border-slate-800/70">
                    Für den gewählten Zeitraum liegen noch keine Fehlermeldungen vor.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-800/70 border-t border-slate-800/70">
                    {trendMediaRanking.map((item, idx) => {
                      const isSelected = selectedMediaId === item.key;
                      return (
                        <div
                          key={item.key}
                          className={`py-3 space-y-2 transition-colors ${
                            isSelected ? 'bg-amber-400/5 -mx-2 px-2 rounded-lg' : ''
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <span className="text-xs font-mono text-slate-400 tabular-nums w-6 shrink-0">
                                {String(idx + 1).padStart(2, '0')}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setSelectedMediaId((prev) =>
                                    prev === item.key ? null : item.key
                                  )
                                }
                                className="text-left min-w-0 group"
                                title="Fehlermeldungen auf dieses Medium filtern"
                              >
                                <span className="text-sm font-medium text-white group-hover:text-amber-300 transition-colors truncate block">
                                  {item.mediaTitle}
                                </span>
                                <span className="text-[11px] text-slate-400 flex flex-wrap items-center gap-1.5">
                                  {item.mediaKind && (
                                    <>
                                      <span>{MEDIA_KIND_TEXT[item.mediaKind]}</span>
                                      <span aria-hidden="true">·</span>
                                    </>
                                  )}
                                  <span>{item.reasonBreakdown}</span>
                                </span>
                              </button>
                            </div>

                            <div className="flex items-center gap-3 shrink-0">
                              <span
                                className={`inline-flex items-center gap-1 text-[11px] font-medium whitespace-nowrap ${
                                  item.trendKind === 'rising' || item.trendKind === 'new'
                                    ? 'text-rose-300'
                                    : item.trendKind === 'falling'
                                      ? 'text-emerald-300'
                                      : 'text-slate-400'
                                }`}
                              >
                                {item.trendKind === 'rising' && (
                                  <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                                )}
                                {item.trendKind === 'new' && (
                                  <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                                )}
                                {item.trendKind === 'falling' && (
                                  <TrendingDown className="w-3.5 h-3.5 shrink-0" />
                                )}
                                {item.trendKind === 'steady' && (
                                  <Minus className="w-3.5 h-3.5 shrink-0" />
                                )}
                                <span className="tabular-nums">{item.trendLabel}</span>
                              </span>

                              <span className="text-xs font-semibold text-white tabular-nums whitespace-nowrap">
                                {item.total}×
                                <span className="text-slate-400 font-normal ml-1">
                                  ({item.openCount} offen)
                                </span>
                              </span>

                              {onPlayMediaId && (
                                <button
                                  type="button"
                                  onClick={() => onPlayMediaId(item.mediaId)}
                                  title="Medium im Player öffnen"
                                  className="px-2 py-1 rounded-md bg-[#121722] hover:bg-slate-800 border border-slate-800 text-[11px] text-slate-200 hover:text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                                >
                                  <Play className="w-3 h-3 text-amber-400" />
                                  <span>Prüfen</span>
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="h-1.5 w-full rounded-full bg-slate-800/80 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${
                                item.openCount > 0 ? 'bg-rose-400/90' : 'bg-emerald-400/80'
                              }`}
                              style={{ width: `${item.shareWidthPct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Rechte Spalte: Kategorienverteilung + 14-Tage-Verlauf */}
              <div className="lg:col-span-5 space-y-4">
                <div className="bg-[#0B0E14] border border-slate-800/80 rounded-xl p-4 sm:p-5 space-y-3.5">
                  <div>
                    <h3 className="text-sm font-semibold text-white">Verteilung nach Kategorie</h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Klicke auf eine Kategorie, um die Liste unten direkt zu filtern.
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    {MEDIA_ERROR_REASON_OPTIONS.map((opt) => {
                      const count = categoryCounts[opt.id] ?? 0;
                      const pct =
                        reports.length > 0 ? Math.round((count / reports.length) * 100) : 0;
                      const active = categoryFilter === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            setCategoryFilter((prev) => (prev === opt.id ? 'all' : opt.id))
                          }
                          className={`w-full text-left p-2 -mx-2 rounded-lg transition-colors ${
                            active
                              ? 'bg-amber-400/10 text-white'
                              : 'hover:bg-slate-800/40 text-slate-200'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                            <span className={active ? 'font-semibold text-amber-300' : 'font-medium'}>
                              {opt.label}
                            </span>
                            <span className="text-slate-400 tabular-nums whitespace-nowrap">
                              {count} ({pct}%)
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${CATEGORY_BAR_CLASSES[opt.id]}`}
                              style={{ width: `${count > 0 ? Math.max(4, pct) : 0}%` }}
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 14-Tage-Verlauf */}
                <div className="bg-[#0B0E14] border border-slate-800/80 rounded-xl p-4 sm:p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-white">Verlauf (14 Tage)</h3>
                    <span className="text-xs text-slate-400 tabular-nums whitespace-nowrap">
                      {dailyTimeline14d.total14d} Meldungen · Peak {dailyTimeline14d.peak}/Tag
                    </span>
                  </div>

                  <div className="h-20 flex items-end gap-1.5 pt-2">
                    {dailyTimeline14d.dayBuckets.map((day) => {
                      const heightPct =
                        dailyTimeline14d.peak > 0 && day.count > 0
                          ? Math.max(12, Math.round((day.count / dailyTimeline14d.peak) * 100))
                          : 4;
                      return (
                        <div
                          key={day.key}
                          title={`${day.label}: ${day.count} Fehlermeldung(en)`}
                          className="flex-1 flex flex-col items-center justify-end h-full gap-1"
                        >
                          <div className="w-full flex-1 flex items-end">
                            <div
                              className={`w-full rounded-t transition-colors ${
                                day.count > 0 ? 'bg-rose-400/85 hover:bg-rose-300' : 'bg-slate-800/80'
                              }`}
                              style={{ height: `${heightPct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                    <span>{dailyTimeline14d.dayBuckets[0]?.label}</span>
                    <span>{dailyTimeline14d.dayBuckets[6]?.label}</span>
                    <span>Heute</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Filter-Leiste & Fehlermeldungen-Tabelle */}
            <div className="space-y-4 pt-2 border-t border-slate-800/80">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                {/* Kategorie-Filter */}
                <div
                  role="group"
                  aria-label="Nach Fehlerkategorie filtern"
                  className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-[#0B0E14] border border-slate-800"
                >
                  <button
                    type="button"
                    onClick={() => setCategoryFilter('all')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                      categoryFilter === 'all'
                        ? 'bg-amber-400 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Alle ({reports.length})
                  </button>
                  {MEDIA_ERROR_REASON_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setCategoryFilter(opt.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                        categoryFilter === opt.id
                          ? 'bg-amber-400 text-slate-950 font-semibold'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {CATEGORY_SHORT_LABELS[opt.id]} ({categoryCounts[opt.id] ?? 0})
                    </button>
                  ))}
                </div>

                {/* Status-Filter + Suche + Refresh */}
                <div className="flex flex-wrap items-center gap-2">
                  <div
                    role="group"
                    aria-label="Nach Bearbeitungsstatus filtern"
                    className="flex items-center gap-1 p-1 rounded-xl bg-[#0B0E14] border border-slate-800"
                  >
                    {(
                      [
                        { id: 'all', label: 'Alle' },
                        { id: 'open', label: 'Offen' },
                        { id: 'in_progress', label: 'In Bearbeitung' },
                        { id: 'resolved', label: 'Behoben' },
                      ] as Array<{ id: StatusFilter; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setStatusFilter(opt.id)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          statusFilter === opt.id
                            ? 'bg-slate-700 text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <div className="relative flex-1 sm:w-56">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Titel, Episode, Melder…"
                      aria-label="Fehlermeldungen durchsuchen"
                      className="w-full pl-8 pr-3 py-2 rounded-xl bg-[#0B0E14] border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => void onRefresh()}
                    disabled={loading}
                    className="px-3 py-2 rounded-xl bg-[#0B0E14] hover:bg-slate-800 border border-slate-800 text-xs text-slate-200 hover:text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                    <span>Aktualisieren</span>
                  </button>
                </div>
              </div>

              {selectedMediaTitle && (
                <div className="flex items-center justify-between gap-3 px-3.5 py-2 rounded-xl bg-[#0B0E14] border border-amber-400/40 text-xs text-amber-200">
                  <span>
                    Gefiltert auf Medium: <strong className="text-white">{selectedMediaTitle}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedMediaId(null)}
                    className="inline-flex items-center gap-1 text-amber-300 hover:text-amber-200 whitespace-nowrap shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Medium-Filter aufheben</span>
                  </button>
                </div>
              )}

              {loading && reports.length === 0 ? (
                <div className="space-y-2 py-2">
                  {[0, 1, 2, 3].map((row) => (
                    <div
                      key={row}
                      className="h-11 rounded-lg bg-[#0B0E14] border border-slate-800/60 animate-pulse"
                    />
                  ))}
                </div>
              ) : filteredReports.length === 0 ? (
                <div className="py-10 px-4 text-center rounded-xl bg-[#0B0E14] border border-slate-800/80 space-y-3">
                  <p className="text-sm font-medium text-white">
                    {reports.length === 0
                      ? 'Noch keine Fehlermeldungen eingegangen'
                      : 'Keine Fehlermeldungen für die aktuellen Filter gefunden'}
                  </p>
                  <p className="text-xs text-slate-400 max-w-md mx-auto">
                    {reports.length === 0
                      ? 'Sobald Benutzer auf Film-Infokarten oder bei Serienfolgen einen Fehler melden, erscheinen alle Berichte inklusive Trend-Analyse hier.'
                      : 'Passe Kategorie-, Status- oder Suchfilter an, um wieder alle gemeldeten Medienfehler anzuzeigen.'}
                  </p>
                  {hasActiveFilter && (
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap"
                    >
                      Filter zurücksetzen
                    </button>
                  )}
                </div>
              ) : (
                <div className="bg-[#0B0E14] border border-slate-800/80 rounded-xl overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-800/80 text-[11px] font-medium text-slate-400">
                        <th className="py-3 px-4">Medium &amp; Episode</th>
                        <th className="py-3 px-4">Kategorie</th>
                        <th className="py-3 px-4">Beschreibung</th>
                        <th className="py-3 px-4">Melder &amp; Datum</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Aktionen</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70 text-xs">
                      {filteredReports.map((report) => {
                        const isBusy = busyReportId === report.id;
                        return (
                          <tr
                            key={report.id}
                            className="hover:bg-slate-800/25 transition-colors align-top"
                          >
                            <td className="py-3 px-4 min-w-[190px]">
                              <p className="font-medium text-white">{report.mediaTitle}</p>
                              <p className="text-[11px] text-slate-400 mt-0.5">
                                {report.mediaKind ? MEDIA_KIND_TEXT[report.mediaKind] : 'Medium'}
                                {report.episodeCode ? (
                                  <>
                                    <span aria-hidden="true"> · </span>
                                    <span className="font-mono text-amber-300 tabular-nums">
                                      {report.episodeCode}
                                    </span>
                                    {report.episodeTitle ? ` – ${report.episodeTitle}` : ''}
                                  </>
                                ) : null}
                              </p>
                            </td>

                            <td className="py-3 px-4 whitespace-nowrap text-slate-200 font-medium">
                              {report.reasonLabel}
                            </td>

                            <td className="py-3 px-4 text-slate-300 max-w-xs">
                              {report.customMessage ? (
                                <span className="break-words">{report.customMessage}</span>
                              ) : (
                                <span className="text-slate-500">
                                  Standardmeldung ({report.reasonLabel})
                                </span>
                              )}
                            </td>

                            <td className="py-3 px-4 whitespace-nowrap">
                              <p className="text-slate-200">
                                {report.reportedByDisplayName || report.reportedBy}
                              </p>
                              <p className="text-[11px] text-slate-400 tabular-nums mt-0.5">
                                {formatDateTimeCompact(report.createdAt)}
                              </p>
                            </td>

                            <td className="py-3 px-4 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-medium ${
                                  report.status === 'resolved'
                                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                    : report.status === 'in_progress'
                                      ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                                      : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                                }`}
                              >
                                {report.status === 'resolved' ? (
                                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                                ) : report.status === 'in_progress' ? (
                                  <Wrench className="w-3 h-3 shrink-0" />
                                ) : (
                                  <AlertTriangle className="w-3 h-3 shrink-0" />
                                )}
                                <span>
                                  {report.status === 'resolved'
                                    ? 'Behoben'
                                    : report.status === 'in_progress'
                                      ? 'In Bearbeitung'
                                      : 'Offen'}
                                </span>
                              </span>
                              {report.status === 'in_progress' && report.inProgressAt && (
                                <p className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                                  Seit {formatDateTimeCompact(report.inProgressAt)}
                                </p>
                              )}
                              {report.status === 'resolved' && report.resolvedAt && (
                                <p className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                                  {formatDateTimeCompact(report.resolvedAt)}
                                </p>
                              )}
                            </td>

                            <td className="py-3 px-4 whitespace-nowrap text-right">
                              <div className="inline-flex items-center justify-end gap-1.5">
                                {onPlayMediaId && (
                                  <button
                                    type="button"
                                    onClick={() => onPlayMediaId(report.mediaId)}
                                    title="Medium öffnen / abspielen"
                                    className="px-2.5 py-1.5 rounded-lg bg-[#121722] hover:bg-slate-800 border border-slate-800 text-[11px] text-slate-200 hover:text-white inline-flex items-center gap-1 whitespace-nowrap"
                                  >
                                    <Play className="w-3 h-3 text-amber-400" />
                                    <span>Prüfen</span>
                                  </button>
                                )}

                                <div
                                  role="group"
                                  aria-label={`Status für ${report.mediaTitle}`}
                                  className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[#121722] border border-slate-800"
                                >
                                  {MEDIA_ERROR_STATUS_OPTIONS.map((opt) => {
                                    const active = report.status === opt.id;
                                    const activeCls =
                                      opt.id === 'resolved'
                                        ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/45 font-semibold'
                                        : opt.id === 'in_progress'
                                          ? 'bg-amber-500/20 text-amber-200 border border-amber-500/45 font-semibold'
                                          : 'bg-rose-500/20 text-rose-200 border border-rose-500/45 font-semibold';
                                    return (
                                      <button
                                        key={opt.id}
                                        type="button"
                                        disabled={isBusy || active}
                                        onClick={() => void handleSetStatus(report, opt.id)}
                                        className={`px-2 py-1 rounded-md text-[11px] inline-flex items-center gap-1 whitespace-nowrap transition-colors disabled:opacity-90 ${
                                          active
                                            ? activeCls
                                            : 'text-slate-400 hover:text-white hover:bg-slate-800/70'
                                        }`}
                                      >
                                        {opt.id === 'resolved' && <Check className="w-3 h-3" />}
                                        {opt.id === 'in_progress' && <Wrench className="w-3 h-3" />}
                                        {opt.id === 'open' && <RotateCcw className="w-3 h-3" />}
                                        <span>{opt.label}</span>
                                      </button>
                                    );
                                  })}
                                </div>

                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleDelete(report.id)}
                                  aria-label={`Fehlermeldung zu ${report.mediaTitle} löschen`}
                                  className="px-2 py-1.5 rounded-lg bg-[#121722] hover:bg-rose-500/15 border border-slate-800 hover:border-rose-500/40 text-slate-400 hover:text-rose-300 transition-colors disabled:opacity-50"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    );
  }
);

AdminErrorReportsSection.displayName = 'AdminErrorReportsSection';
