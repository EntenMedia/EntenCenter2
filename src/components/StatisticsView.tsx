import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowDownAZ,
  ArrowUp,
  Ban,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Clock,
  ExternalLink,
  Film,
  FolderOpen,
  Globe,
  HardDrive,
  Info,
  Play,
  RefreshCw,
  Sparkles,
  Star,
  Tv,
  Users,
  X,
} from 'lucide-react';
import {
  DuckRecommendationData,
  EntenWrappedPeriod,
  MediaStarRating,
  NasMediaItem,
  WatchStatistics,
  normalizeMediaStarRating,
} from '../types/marcente';
import {
  MARCENTE_ASSETS,
  MISSING_MEDIA_COVER_URL,
  resolveEffectiveMediaCoverUrl,
} from '../data/coverAssets';
import { StarRatingControl } from './StarRatingControl';
import { EntenWrappedModal } from './EntenWrappedModal';
import { getMediaInfoCardLayout, useDeviceDisplay } from '../lib/deviceDisplay';
import { AppSkeleton } from './AppSkeleton';
import { AppErrorBanner } from './AppErrorBanner';

type HistoryEntryItem = WatchStatistics['historyItems'][number];

interface StatisticsViewProps {
  stats: WatchStatistics | null;
  loading: boolean;
  libraryItems?: NasMediaItem[];
  recommendations?: DuckRecommendationData | null;
  recommendationsLoading?: boolean;
  onRefreshRecommendations?: () => void;
  onRateMedia?: (mediaId: string, rating: MediaStarRating | null) => Promise<void> | void;
  onPlayMediaId?: (
    mediaId: string,
    episode?: { season: number; episode: number }
  ) => void;
  onOpenInLibrary?: (mediaId: string, season?: number) => void;
  error?: unknown;
  onRetry?: () => void;
  retrying?: boolean;
  autoRetryStatus?: string | null;
  onReauth?: () => void;
  reduceMotion?: boolean;
}

type TimeRange = 'week' | 'month' | 'year';
type HistoryMediaFilter = 'all' | 'movie' | 'series';
type HistorySortMode = 'date' | 'abc';
type RatingMediaFilter = 'movie' | 'series';
type RatingOrderMode = 'highest' | 'lowest';
type RatingSortMode = 'date' | 'abc';

interface RatedMediaEntry {
  mediaId: string;
  title: string;
  originalTitle?: string;
  mediaType: 'movie' | 'series';
  genre: string;
  year?: number;
  coverUrl?: string;
  coverKey?: string;
  rating: MediaStarRating;
  ratedAt: string | null;
  deletedFromNas: boolean;
  liveItem?: NasMediaItem;
  historyFallback?: HistoryEntryItem;
}
type HistoryFilter =
  | 'month_0'
  | 'month_1'
  | 'month_2'
  | 'month_3'
  | 'month_4'
  | 'month_5'
  | 'month_6'
  | 'month_7'
  | 'month_8'
  | 'month_9'
  | 'month_10'
  | 'month_11'
  | 'by_year';

const HISTORY_FILTER_OPTIONS: Array<{
  id: HistoryFilter;
  label: string;
  monthIndex?: number;
}> = [
  { id: 'month_0', label: 'Januar', monthIndex: 0 },
  { id: 'month_1', label: 'Februar', monthIndex: 1 },
  { id: 'month_2', label: 'März', monthIndex: 2 },
  { id: 'month_3', label: 'April', monthIndex: 3 },
  { id: 'month_4', label: 'Mai', monthIndex: 4 },
  { id: 'month_5', label: 'Juni', monthIndex: 5 },
  { id: 'month_6', label: 'Juli', monthIndex: 6 },
  { id: 'month_7', label: 'August', monthIndex: 7 },
  { id: 'month_8', label: 'September', monthIndex: 8 },
  { id: 'month_9', label: 'Oktober', monthIndex: 9 },
  { id: 'month_10', label: 'November', monthIndex: 10 },
  { id: 'month_11', label: 'Dezember', monthIndex: 11 },
  { id: 'by_year', label: 'Nach dem Jahr' },
];

const parseWatchTimestamp = (ts: string | null | undefined): Date | null => {
  if (!ts) return null;
  const parsed = Date.parse(ts);
  if (Number.isNaN(parsed)) return null;
  return new Date(parsed);
};

export const StatisticsView: React.FC<StatisticsViewProps> = ({
  stats,
  loading,
  libraryItems = [],
  recommendations = null,
  recommendationsLoading = false,
  onRefreshRecommendations,
  onRateMedia,
  onPlayMediaId,
  onOpenInLibrary,
  error = null,
  onRetry,
  retrying = false,
  autoRetryStatus = null,
  onReauth,
  reduceMotion = false,
}) => {
  const displayInfo = useDeviceDisplay();
  const infoCardLayout = useMemo(
    () => getMediaInfoCardLayout(displayInfo, 'wide'),
    [displayInfo]
  );
  const [range, setRange] = useState<TimeRange>('week');
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('by_year');
  const [selectedYear, setSelectedYear] = useState<number | 'all'>('all');
  const [mediaFilter, setMediaFilter] = useState<HistoryMediaFilter>('all');
  const [sortMode, setSortMode] = useState<HistorySortMode>('date');
  const [ratingMediaFilter, setRatingMediaFilter] = useState<RatingMediaFilter>('movie');
  const [ratingMediaFilterTouched, setRatingMediaFilterTouched] = useState(false);
  const [ratingOrderMode, setRatingOrderMode] = useState<RatingOrderMode>('highest');
  const [ratingSortMode, setRatingSortMode] = useState<RatingSortMode>('date');
  const [ratingsSectionOpen, setRatingsSectionOpen] = useState(false);
  const [historySectionOpen, setHistorySectionOpen] = useState(false);
  const [brokenCovers, setBrokenCovers] = useState<Record<string, boolean>>({});
  const [selectedInfoEntry, setSelectedInfoEntry] = useState<HistoryEntryItem | null>(null);
  const [wrappedModalPeriod, setWrappedModalPeriod] = useState<EntenWrappedPeriod | null>(null);

  useEffect(() => {
    if (!selectedInfoEntry) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedInfoEntry(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [selectedInfoEntry]);

  const libraryById = useMemo(
    () => new Map(libraryItems.map((item) => [item.id, item])),
    [libraryItems]
  );

  const libraryByTitle = useMemo(
    () =>
      new Map(
        libraryItems.map((item) => [`${item.kind}:${item.title.trim().toLowerCase()}`, item])
      ),
    [libraryItems]
  );

  const availableYears = useMemo(() => {
    if (!stats) return [] as number[];
    const years = new Set<number>();
    for (const item of stats.historyItems) {
      const d = parseWatchTimestamp(item.timestamp);
      if (d) years.add(d.getFullYear());
    }
    return Array.from(years).sort((a, b) => b - a);
  }, [stats]);

  const mediaFilteredBase = useMemo(() => {
    if (!stats) return [];
    if (mediaFilter === 'all') return stats.historyItems;
    return stats.historyItems.filter((item) => item.mediaType === mediaFilter);
  }, [stats, mediaFilter]);

  const filterCounts = useMemo(() => {
    const counts: Record<HistoryFilter, number> = {
      month_0: 0,
      month_1: 0,
      month_2: 0,
      month_3: 0,
      month_4: 0,
      month_5: 0,
      month_6: 0,
      month_7: 0,
      month_8: 0,
      month_9: 0,
      month_10: 0,
      month_11: 0,
      by_year: 0,
    };
    for (const item of mediaFilteredBase) {
      const d = parseWatchTimestamp(item.timestamp);
      if (!d) {
        if (selectedYear === 'all') {
          counts.by_year += 1;
        }
        continue;
      }
      if (selectedYear !== 'all' && d.getFullYear() !== selectedYear) continue;
      counts.by_year += 1;
      const key = `month_${d.getMonth()}` as HistoryFilter;
      if (key in counts) {
        counts[key] += 1;
      }
    }
    return counts;
  }, [mediaFilteredBase, selectedYear]);

  const timeFilteredHistory = useMemo(() => {
    if (!stats) return [];
    const activeOption = HISTORY_FILTER_OPTIONS.find((o) => o.id === historyFilter);
    return stats.historyItems.filter((item) => {
      const d = parseWatchTimestamp(item.timestamp);
      if (!d) {
        return selectedYear === 'all' && activeOption?.monthIndex === undefined;
      }
      if (selectedYear !== 'all' && d.getFullYear() !== selectedYear) return false;
      if (activeOption?.monthIndex !== undefined) {
        return d.getMonth() === activeOption.monthIndex;
      }
      return true;
    });
  }, [stats, historyFilter, selectedYear]);

  const mediaCounts = useMemo(() => {
    let movie = 0;
    let series = 0;
    for (const item of timeFilteredHistory) {
      if (item.mediaType === 'movie') movie += 1;
      else if (item.mediaType === 'series') series += 1;
    }
    return {
      all: timeFilteredHistory.length,
      movie,
      series,
    };
  }, [timeFilteredHistory]);

  const filteredHistory = useMemo(() => {
    const list = timeFilteredHistory.filter((item) => {
      if (mediaFilter === 'movie') return item.mediaType === 'movie';
      if (mediaFilter === 'series') return item.mediaType === 'series';
      return true;
    });
    return [...list].sort((a, b) => {
      if (sortMode === 'abc') {
        const titleCmp = a.title.localeCompare(b.title, 'de', {
          sensitivity: 'base',
          numeric: true,
        });
        if (titleCmp !== 0) return titleCmp;
        const sA = a.seasonNumber ?? 0;
        const sB = b.seasonNumber ?? 0;
        if (sA !== sB) return sA - sB;
        const eA = a.episodeNumber ?? 0;
        const eB = b.episodeNumber ?? 0;
        if (eA !== eB) return eA - eB;
      }
      const ta = parseWatchTimestamp(a.timestamp)?.getTime() ?? Number.NaN;
      const tb = parseWatchTimestamp(b.timestamp)?.getTime() ?? Number.NaN;
      if (!Number.isNaN(ta) && !Number.isNaN(tb) && tb !== ta) return tb - ta;
      if (!Number.isNaN(tb) && Number.isNaN(ta)) return 1;
      if (!Number.isNaN(ta) && Number.isNaN(tb)) return -1;
      const titleCmp = a.title.localeCompare(b.title, 'de', {
        sensitivity: 'base',
        numeric: true,
      });
      if (titleCmp !== 0) return titleCmp;
      const sA = a.seasonNumber ?? 0;
      const sB = b.seasonNumber ?? 0;
      if (sA !== sB) return sB - sA;
      return (b.episodeNumber ?? 0) - (a.episodeNumber ?? 0);
    });
  }, [timeFilteredHistory, mediaFilter, sortMode]);

  const groupedByYear = useMemo(() => {
    const groups = new Map<number | 'undated', typeof filteredHistory>();
    for (const item of filteredHistory) {
      const d = parseWatchTimestamp(item.timestamp);
      const groupKey: number | 'undated' = d ? d.getFullYear() : 'undated';
      const existing = groups.get(groupKey) ?? [];
      existing.push(item);
      groups.set(groupKey, existing);
    }
    return Array.from(groups.entries()).sort((a, b) => {
      if (a[0] === 'undated') return 1;
      if (b[0] === 'undated') return -1;
      return b[0] - a[0];
    });
  }, [filteredHistory]);

  const ratedEntries = useMemo(() => {
    const entries: RatedMediaEntry[] = [];
    const seenIds = new Set<string>();
    const seenTitleKeys = new Set<string>();

    const historyByMediaId = new Map<string, HistoryEntryItem>();
    const historyByTitleKey = new Map<string, HistoryEntryItem>();
    for (const h of stats?.historyItems ?? []) {
      if (h.mediaType !== 'movie' && h.mediaType !== 'series') continue;
      if (!historyByMediaId.has(h.mediaId)) {
        historyByMediaId.set(h.mediaId, h);
      }
      const tk = `${h.mediaType}:${h.title.trim().toLowerCase()}`;
      if (!historyByTitleKey.has(tk)) {
        historyByTitleKey.set(tk, h);
      }
    }

    for (const item of libraryItems) {
      if (item.kind !== 'movie' && item.kind !== 'series') continue;
      const normalized = normalizeMediaStarRating(item.userRating);
      if (normalized === null) continue;
      const tk = `${item.kind}:${item.title.trim().toLowerCase()}`;
      const matchedHist = historyByMediaId.get(item.id) ?? historyByTitleKey.get(tk);
      seenIds.add(item.id);
      seenTitleKeys.add(tk);
      entries.push({
        mediaId: item.id,
        title: item.title,
        originalTitle: item.originalTitle,
        mediaType: item.kind,
        genre: item.genre || 'Allgemein',
        year: item.year,
        coverUrl: item.customCoverUrl || item.coverUrl,
        rating: normalized,
        ratedAt: item.userRatedAt ?? matchedHist?.userRatedAt ?? null,
        deletedFromNas: false,
        liveItem: item,
        historyFallback: matchedHist,
      });
    }

    for (const h of stats?.historyItems ?? []) {
      if (h.mediaType !== 'movie' && h.mediaType !== 'series') continue;
      const normalized = normalizeMediaStarRating(h.userRating);
      if (normalized === null) continue;
      const tk = `${h.mediaType}:${h.title.trim().toLowerCase()}`;
      if (seenIds.has(h.mediaId) || seenTitleKeys.has(tk)) continue;
      seenIds.add(h.mediaId);
      seenTitleKeys.add(tk);
      entries.push({
        mediaId: h.mediaId,
        title: h.title,
        originalTitle: h.originalTitle,
        mediaType: h.mediaType,
        genre: h.genre || 'Allgemein',
        year: h.year,
        coverUrl: h.coverUrl,
        coverKey: h.coverKey,
        rating: normalized,
        ratedAt: h.userRatedAt ?? null,
        deletedFromNas: Boolean(h.deletedFromNas),
        historyFallback: h,
      });
    }

    return entries;
  }, [libraryItems, stats]);

  const ratingTypeCounts = useMemo(() => {
    let movie = 0;
    let series = 0;
    for (const item of ratedEntries) {
      if (item.mediaType === 'movie') movie += 1;
      else series += 1;
    }
    return { movie, series };
  }, [ratedEntries]);

  useEffect(() => {
    if (!ratingMediaFilterTouched && ratingTypeCounts.movie === 0 && ratingTypeCounts.series > 0) {
      setRatingMediaFilter('series');
    }
  }, [ratingMediaFilterTouched, ratingTypeCounts.movie, ratingTypeCounts.series]);

  const filteredRatedEntries = useMemo(() => {
    const filtered = ratedEntries.filter((entry) => entry.mediaType === ratingMediaFilter);
    return [...filtered].sort((a, b) => {
      const ratingDiff =
        ratingOrderMode === 'highest' ? b.rating - a.rating : a.rating - b.rating;
      if (ratingDiff !== 0) return ratingDiff;

      if (ratingSortMode === 'abc') {
        return a.title.localeCompare(b.title, 'de', {
          sensitivity: 'base',
          numeric: true,
        });
      }

      const ta = parseWatchTimestamp(a.ratedAt)?.getTime() ?? Number.NaN;
      const tb = parseWatchTimestamp(b.ratedAt)?.getTime() ?? Number.NaN;
      if (!Number.isNaN(ta) && !Number.isNaN(tb) && tb !== ta) return tb - ta;
      if (!Number.isNaN(tb) && Number.isNaN(ta)) return 1;
      if (!Number.isNaN(ta) && Number.isNaN(tb)) return -1;
      return a.title.localeCompare(b.title, 'de', {
        sensitivity: 'base',
        numeric: true,
      });
    });
  }, [ratedEntries, ratingMediaFilter, ratingOrderMode, ratingSortMode]);

  const ratingStarDistribution = useMemo(() => {
    const dist: Record<MediaStarRating, number> = { 3: 0, 2: 0, 1: 0, 0: 0 };
    for (const entry of filteredRatedEntries) {
      dist[entry.rating] += 1;
    }
    return dist;
  }, [filteredRatedEntries]);

  const openRatedEntryInfo = (entry: RatedMediaEntry) => {
    if (entry.historyFallback) {
      setSelectedInfoEntry({
        ...entry.historyFallback,
        userRating: entry.rating,
        userRatedAt: entry.ratedAt,
      });
      return;
    }
    const item = entry.liveItem;
    setSelectedInfoEntry({
      mediaId: entry.mediaId,
      title: entry.title,
      originalTitle: entry.originalTitle,
      mediaType: entry.mediaType,
      genre: entry.genre,
      year: entry.year,
      coverKey: entry.coverKey,
      coverUrl: entry.coverUrl,
      watchedMinutes: item?.watchedMinutes ?? 0,
      episodesWatched: item?.episodesWatchedCount ?? (entry.mediaType === 'series' ? 1 : 0),
      timestamp: item?.lastWatchedAt ?? null,
      watchedWithoutDate: Boolean(item?.watchedWithoutDate || !item?.lastWatchedAt),
      deletedFromNas: entry.deletedFromNas,
      synopsis: item?.synopsis,
      fsk: item?.fsk,
      codec: item?.codec,
      director: item?.director,
      studio: item?.studio,
      productionCountry: item?.productionCountry,
      cast: item?.cast,
      totalDurationMinutes: item?.totalDurationMinutes,
      totalEpisodes: item?.totalEpisodes,
      seriesStatus: item?.seriesStatus,
      seriesStatusDetail: item?.seriesStatusDetail,
      nasPath: item?.nasPath,
      audioTracks: item?.audioTracks,
      userRating: entry.rating,
      userRatedAt: entry.ratedAt,
    });
  };

  if (loading && !stats) {
    return <AppSkeleton variant="stats" reduceMotion={reduceMotion} />;
  }

  if (!stats && error) {
    return (
      <AppErrorBanner
        error={error}
        contextLabel="Statistiken"
        onRetry={onRetry}
        retrying={retrying}
        autoRetryStatus={autoRetryStatus}
        onReauth={onReauth}
      />
    );
  }

  if (!stats) {
    return <AppSkeleton variant="stats" reduceMotion={reduceMotion} />;
  }

  const seriesData =
    range === 'week'
      ? stats.weeklyTrend
      : range === 'month'
        ? stats.monthlyTrend
        : stats.yearlyTrend;
  const maxHours = Math.max(...seriesData.map((d) => d.hours), 1);

  const renderHistoryRow = (entry: WatchStatistics['historyItems'][number]) => {
    const watchedDate = parseWatchTimestamp(entry.timestamp);
    const monthYearLabel = watchedDate
      ? watchedDate.toLocaleDateString('de-DE', {
          month: 'long',
          year: 'numeric',
        })
      : 'Ohne Datum als gesehen markiert';

    const hasEpisodeCoords =
      entry.isEpisodeEntry &&
      entry.seasonNumber !== undefined &&
      entry.episodeNumber !== undefined;
    const epCode = hasEpisodeCoords
      ? `S${String(entry.seasonNumber).padStart(2, '0')}E${String(entry.episodeNumber).padStart(2, '0')}`
      : null;
    const rowKey = `${entry.mediaId}-${epCode ?? 'series'}-${entry.timestamp ?? 'undated'}`;
    const isMovieOrSeries = entry.mediaType === 'movie' || entry.mediaType === 'series';
    const liveItem =
      libraryById.get(entry.mediaId) ??
      libraryByTitle.get(`${entry.mediaType}:${entry.title.trim().toLowerCase()}`);
    const resolvedCoverUrl = isMovieOrSeries
      ? resolveEffectiveMediaCoverUrl({
          id: entry.mediaId,
          kind: entry.mediaType,
          coverUrl: liveItem?.customCoverUrl || liveItem?.coverUrl || entry.coverUrl,
          coverKey: entry.coverKey,
        })
      : entry.coverUrl ||
        (entry.coverKey
          ? MARCENTE_ASSETS[entry.coverKey as keyof typeof MARCENTE_ASSETS]
          : undefined);
    const activeCoverSrc =
      brokenCovers[rowKey] && isMovieOrSeries ? MISSING_MEDIA_COVER_URL : resolvedCoverUrl;
    const showCoverImage = Boolean(activeCoverSrc && (!brokenCovers[rowKey] || isMovieOrSeries));

    return (
      <div
        key={rowKey}
        className="px-4 sm:px-6 py-4 flex items-center justify-between gap-4 hover:bg-slate-900/40 transition-colors group"
      >
        <div className="flex items-center gap-4 min-w-0">
          {/* Cover-Vorschau in der Historie */}
          <div className="relative w-14 h-20 sm:w-16 sm:h-24 rounded-lg overflow-hidden bg-slate-900 border border-slate-800/90 shrink-0">
            {showCoverImage ? (
              <img
                src={activeCoverSrc}
                alt={epCode ? `${entry.title} ${epCode}` : entry.title}
                referrerPolicy="no-referrer"
                loading="lazy"
                decoding="async"
                onError={() =>
                  setBrokenCovers((prev) =>
                    prev[rowKey] ? prev : { ...prev, [rowKey]: true }
                  )
                }
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-slate-600">
                {entry.mediaType === 'series' ? (
                  <Tv className="w-5 h-5" />
                ) : (
                  <Film className="w-5 h-5" />
                )}
              </div>
            )}
            {onPlayMediaId && entry.mediaId && !entry.deletedFromNas && liveItem && (
              <button
                type="button"
                onClick={() =>
                  onPlayMediaId(
                    liveItem.id,
                    hasEpisodeCoords
                      ? { season: entry.seasonNumber!, episode: entry.episodeNumber! }
                      : undefined
                  )
                }
                aria-label={
                  epCode
                    ? `${entry.title} ${epCode} abspielen`
                    : `${entry.title} abspielen`
                }
                className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity"
              >
                <span className="w-8 h-8 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center shadow">
                  <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                </span>
              </button>
            )}
          </div>

          <div className="min-w-0">
            <button
              type="button"
              onClick={() => setSelectedInfoEntry(entry)}
              className="text-left max-w-full block group/title focus:outline-none"
              title="Infokarte öffnen"
            >
              <span className="font-display text-sm sm:text-base font-semibold text-white group-hover/title:text-amber-300 group-hover/title:underline underline-offset-4 transition-colors block truncate">
                {entry.title}
              </span>
              {epCode && (
                <span className="mt-0.5 inline-flex items-center gap-1.5 text-xs font-medium text-amber-300 group-hover/title:text-amber-200 max-w-full">
                  <span className="px-1.5 py-0.5 rounded bg-amber-400/15 border border-amber-400/30 font-mono text-[11px] font-semibold text-amber-300 shrink-0 tabular-nums">
                    {epCode}
                  </span>
                  {entry.episodeTitle && (
                    <span className="truncate text-slate-200">{entry.episodeTitle}</span>
                  )}
                </span>
              )}
            </button>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400 mt-1">
              <span className="inline-flex items-center gap-1 text-slate-300">
                {entry.mediaType === 'series' ? (
                  <Tv className="w-3.5 h-3.5 text-amber-400" />
                ) : (
                  <Film className="w-3.5 h-3.5 text-amber-400" />
                )}
                <span>
                  {entry.mediaType === 'series'
                    ? epCode
                      ? 'Serie · Folge'
                      : 'Serie'
                    : 'Film'}
                </span>
              </span>
              <span aria-hidden="true">·</span>
              <span>{entry.genre}</span>
              {(liveItem?.year ?? entry.year) && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{liveItem?.year ?? entry.year}</span>
                </>
              )}
              {entry.mediaType === 'series' && !epCode && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{entry.episodesWatched} Folgen</span>
                </>
              )}
              {entry.deletedFromNas && !liveItem && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-500">Nicht mehr auf dem NAS</span>
                </>
              )}
            </div>
            <p className="text-[11px] text-amber-400/90 mt-1.5 font-medium">
              {monthYearLabel}
            </p>
          </div>
        </div>

        <div className="text-right shrink-0">
          <p className="text-xs font-mono tabular-nums text-amber-400 font-semibold">
            {entry.watchedMinutes} Min.
          </p>
          {watchedDate ? (
            <>
              <p className="text-xs font-mono tabular-nums text-slate-400 mt-1">
                {watchedDate.toLocaleDateString('de-DE', {
                  day: '2-digit',
                  month: '2-digit',
                  year: 'numeric',
                })}
              </p>
              <p className="text-[11px] font-mono tabular-nums text-slate-500">
                {watchedDate.toLocaleTimeString('de-DE', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}{' '}
                Uhr
              </p>
            </>
          ) : (
            <p className="text-xs font-mono text-slate-400 mt-1">Ohne Datum</p>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-8">
      {Boolean(error) && (
        <AppErrorBanner
          compact
          error={error}
          contextLabel="Statistiken"
          onRetry={onRetry}
          retrying={retrying}
          autoRetryStatus={autoRetryStatus}
          onReauth={onReauth}
        />
      )}
      {/* Enten Wrapped · Grafischer Wochen-, Monats- und Jahresrückblick */}
      <section
        aria-label="Enten Wrapped Rückblick"
        style={{
          backgroundColor: '#0A0F1A',
          backgroundImage:
            'radial-gradient(ellipse 75% 95% at 10% 18%, rgba(245, 158, 11, 0.24), transparent 62%), radial-gradient(ellipse 70% 85% at 92% 82%, rgba(16, 185, 129, 0.22), transparent 60%), radial-gradient(ellipse 55% 75% at 62% 15%, rgba(99, 102, 241, 0.20), transparent 60%)',
        }}
        className="relative overflow-hidden rounded-2xl border border-amber-400/35 p-5 sm:p-6 shadow-xl"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 800 220"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full pointer-events-none opacity-35"
        >
          <circle
            cx="735"
            cy="35"
            r="95"
            fill="none"
            stroke="rgba(255,255,255,0.14)"
            strokeWidth="1.5"
          />
          <circle
            cx="735"
            cy="35"
            r="145"
            fill="none"
            stroke="rgba(255,255,255,0.08)"
            strokeWidth="1"
          />
          <path
            d="M0,185 C190,140 360,210 560,160 C675,132 745,155 800,145 L800,220 L0,220 Z"
            fill="rgba(245,158,11,0.10)"
          />
        </svg>

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-1.5 max-w-xl">
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-amber-300">
              <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Enten Wrapped</span>
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-white tracking-tight">
              Dein persönlicher Kino- &amp; Serienrückblick
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Erlebe deine Highlights, Top-Genres, Spitzenreiter und deinen Binge-Rhythmus als
              grafische Story-Karten für Woche, Monat oder das ganze Jahr.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setWrappedModalPeriod('week')}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0B0E14]/90 hover:bg-slate-900 border border-sky-400/45 text-white text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors"
            >
              <span>Wochenrückblick</span>
              <span className="font-mono text-[11px] text-sky-300 tabular-nums">
                {stats.totals.weekHours}h
              </span>
            </button>
            <button
              type="button"
              onClick={() => setWrappedModalPeriod('month')}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0B0E14]/90 hover:bg-slate-900 border border-emerald-400/45 text-white text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors"
            >
              <span>Monatsrückblick</span>
              <span className="font-mono text-[11px] text-emerald-300 tabular-nums">
                {stats.totals.monthHours}h
              </span>
            </button>
            <button
              type="button"
              onClick={() => setWrappedModalPeriod('year')}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs sm:text-sm font-semibold flex items-center gap-2 shadow-lg transition-colors"
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>Jahresrückblick</span>
              <span className="font-mono text-[11px] text-slate-900 tabular-nums">
                {stats.totals.yearHours}h
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* KPI-Zeile */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 bg-[#121722] border border-slate-800/80 rounded-xl">
          <p className="text-xs text-slate-400">Diese Woche geschaut</p>
          <p className="font-display text-2xl font-bold text-white tabular-nums mt-1">
            {stats.totals.weekHours} Std.
          </p>
        </div>
        <div className="p-5 bg-[#121722] border border-slate-800/80 rounded-xl">
          <p className="text-xs text-slate-400">Aktueller Monat</p>
          <p className="font-display text-2xl font-bold text-amber-400 tabular-nums mt-1">
            {stats.totals.monthHours} Std.
          </p>
        </div>
        <div className="p-5 bg-[#121722] border border-slate-800/80 rounded-xl">
          <p className="text-xs text-slate-400">Laufendes Jahr</p>
          <p className="font-display text-2xl font-bold text-white tabular-nums mt-1">
            {stats.totals.yearHours} Std.
          </p>
        </div>
        <div className="p-5 bg-[#121722] border border-slate-800/80 rounded-xl">
          <p className="text-xs text-slate-400">Aktive NAS-Serien</p>
          <p className="font-display text-2xl font-bold text-white tabular-nums mt-1">
            {stats.totals.activeSeriesCount}{' '}
            <span className="text-xs font-normal text-slate-400">
              ({stats.totals.completedTitles} Titel gesamt)
            </span>
          </p>
        </div>
      </div>

      {/* Nutzungsverhalten & Vorlieben (verschoben aus EntenTheke) */}
      {(recommendations?.analysis ||
        (recommendations?.topGenres && recommendations.topGenres.length > 0)) && (
        <section className="p-6 bg-[#121722] border border-slate-800/80 rounded-xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-lg font-semibold text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
                <span>Nutzungsmuster &amp; erkannte Vorlieben</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Analyse deines Nutzungsverhaltens &amp; Sehverlaufs auf dem NAS
              </p>
            </div>
            {onRefreshRecommendations && (
              <button
                type="button"
                onClick={onRefreshRecommendations}
                disabled={recommendationsLoading}
                className="px-3 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-amber-400 ${
                    recommendationsLoading ? 'animate-spin' : ''
                  }`}
                />
                <span>{recommendationsLoading ? 'Analysiere...' : 'Neu analysieren'}</span>
              </button>
            )}
          </div>

          {recommendations?.analysis ? (
            <div className="rounded-xl border border-slate-800/80 bg-[#0B0E14]/85 px-4 py-3 grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2 text-xs">
              <div className="space-y-1 min-w-0">
                <p className="text-slate-400">
                  Nutzungsmuster:{' '}
                  <span className="text-slate-100 font-medium tabular-nums">
                    {recommendations.analysis.analysisHeadline}
                  </span>
                </p>
                <p className="text-slate-400 truncate">
                  Typische Nutzung:{' '}
                  <span className="text-slate-200">
                    {recommendations.analysis.preferredTimeWindow}
                  </span>
                  {recommendations.analysis.watchlistCount > 0 && (
                    <span className="text-slate-400 tabular-nums">
                      {' '}
                      · {recommendations.analysis.watchlistCount} auf Merkliste
                    </span>
                  )}
                </p>
              </div>

              <div className="space-y-1 min-w-0">
                {recommendations.analysis.recentWatchedTitles.length > 0 && (
                  <p className="text-slate-400 truncate">
                    Zuletzt angeschaut:{' '}
                    <span className="text-slate-200">
                      {recommendations.analysis.recentWatchedTitles.slice(0, 3).join(', ')}
                    </span>
                  </p>
                )}
                <p className="text-slate-400 truncate">
                  Erkannte Vorlieben:{' '}
                  <span className="text-amber-300 font-medium">
                    {[
                      ...(recommendations.topGenres ?? []),
                      ...(recommendations.analysis.topMoods ?? []).slice(0, 2),
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'Vielseitiges NAS-Profil'}
                  </span>
                </p>
                {recommendations.analysis.recentSearchInterests.length > 0 && (
                  <p className="text-slate-400 truncate">
                    Suchinteressen:{' '}
                    <span className="text-slate-200">
                      {recommendations.analysis.recentSearchInterests.join(' · ')}
                    </span>
                  </p>
                )}
              </div>

              {(recommendations.analysis.contentProfileSummary ||
                recommendations.analysis.threeStarFavorites?.length ||
                recommendations.analysis.narrativeThemes?.length ||
                recommendations.analysis.watchedContentInsights?.length ||
                recommendations.analysis.zeroStarExcluded?.length) && (
                <div className="md:col-span-2 pt-2.5 mt-1 border-t border-slate-800/70 space-y-2 text-xs">
                  {recommendations.analysis.contentProfileSummary && (
                    <p className="text-slate-300 leading-relaxed">
                      <span className="text-amber-300 font-medium">Inhaltliche Auswertung:</span>{' '}
                      {recommendations.analysis.contentProfileSummary}
                    </p>
                  )}

                  {recommendations.analysis.watchedContentInsights &&
                    recommendations.analysis.watchedContentInsights.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {recommendations.analysis.watchedContentInsights.slice(0, 4).map((insight) => (
                          <div
                            key={`stat-insight-${insight.title}`}
                            className="rounded-lg border border-slate-800/80 bg-[#121722]/75 px-3 py-2 space-y-0.5"
                          >
                            <p className="text-slate-100 font-medium truncate">
                              „{insight.title}“{' '}
                              <span className="text-slate-400 font-normal">
                                ({insight.kind === 'series' ? 'Serie' : 'Film'}
                                {insight.rating === 3 ? ' · 3★' : ''})
                              </span>
                            </p>
                            {insight.themes.length > 0 && (
                              <p className="text-[11px] text-amber-300/90 truncate">
                                Themen: {insight.themes.join(' · ')}
                              </p>
                            )}
                            {insight.contentFocus && (
                              <p className="text-[11px] text-slate-400 line-clamp-2 leading-snug">
                                {insight.contentFocus}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
                    {recommendations.analysis.threeStarFavorites &&
                      recommendations.analysis.threeStarFavorites.length > 0 && (
                        <p className="text-slate-400">
                          3-Sterne-Favoriten (3,5×):{' '}
                          <span className="text-amber-300 font-medium">
                            {recommendations.analysis.threeStarFavorites.join(', ')}
                          </span>
                        </p>
                      )}
                    {recommendations.analysis.narrativeThemes &&
                      recommendations.analysis.narrativeThemes.length > 0 && (
                        <p className="text-slate-400">
                          Themen aus Inhaltsangaben:{' '}
                          <span className="text-slate-200 font-medium">
                            {recommendations.analysis.narrativeThemes.join(' · ')}
                          </span>
                        </p>
                      )}
                    {recommendations.analysis.zeroStarExcluded &&
                      recommendations.analysis.zeroStarExcluded.length > 0 && (
                        <p className="text-slate-400">
                          0-Sterne-Ausschluss (0×):{' '}
                          <span className="text-rose-300">
                            {recommendations.analysis.zeroStarExcluded.join(', ')}
                          </span>
                        </p>
                      )}
                  </div>
                </div>
              )}
            </div>
          ) : (
            recommendations?.topGenres &&
            recommendations.topGenres.length > 0 && (
              <p className="text-xs text-slate-400">
                Erkannte Vorlieben:{' '}
                <span className="text-slate-200 font-medium">
                  {recommendations.topGenres.join(' · ')}
                </span>
              </p>
            )
          )}
        </section>
      )}

      {/* Hauptbereich: Zeitverlauf & Genre-Auswertung */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Zeitverlauf */}
        <section className="lg:col-span-7 p-6 bg-[#121722] border border-slate-800/80 rounded-xl flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
            <div>
              <h3 className="font-display text-lg font-semibold text-white">
                Wiedergabezeit nach Zeitraum
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Zentral aus dem NAS-Watch-Ledger berechnet
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-[#0B0E14] border border-slate-800 rounded-lg">
              {(
                [
                  { id: 'week', label: 'Woche' },
                  { id: 'month', label: 'Monat' },
                  { id: 'year', label: 'Jahr' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRange(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    range === tab.id
                      ? 'bg-amber-400 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div
            className="grid gap-3 items-end h-56 pt-4 border-t border-slate-800/60"
            style={{
              gridTemplateColumns: `repeat(${seriesData.length}, minmax(0, 1fr))`,
            }}
          >
            {seriesData.map((bar) => {
              const heightPct =
                bar.hours <= 0 ? 0 : Math.max(8, Math.round((bar.hours / maxHours) * 100));
              return (
                <div
                  key={bar.label}
                  className="flex flex-col items-center justify-end h-full gap-2"
                >
                  <span className="text-xs font-mono tabular-nums text-slate-300">
                    {bar.hours}h
                  </span>
                  <div className="w-full max-w-[44px] flex-1 flex items-end bg-[#0B0E14] rounded-md overflow-hidden p-1 border border-slate-800/60">
                    <div
                      className="w-full bg-amber-400 rounded-sm transition-all duration-300"
                      style={{ height: `${heightPct}%` }}
                    />
                  </div>
                  <span className="text-xs text-slate-400 font-medium">{bar.label}</span>
                </div>
              );
            })}
          </div>
        </section>

        {/* Genre-Auswertung */}
        <section className="lg:col-span-5 p-6 bg-[#121722] border border-slate-800/80 rounded-xl">
          <h3 className="font-display text-lg font-semibold text-white">
            Genre-Auswertung
          </h3>
          <p className="text-xs text-slate-400 mt-0.5 mb-6">
            Anteil der geschauten NAS-Stunden nach Kategorie
          </p>

          <div className="space-y-4">
            {stats.genreBreakdown.map((g) => (
              <div key={g.genre} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-200">{g.genre}</span>
                  <span className="font-mono tabular-nums text-slate-400">
                    {g.hours} Std. · {g.percentage}%
                  </span>
                </div>
                <div className="h-2 bg-[#0B0E14] rounded-full overflow-hidden border border-slate-800/70">
                  <div
                    className="h-full bg-amber-400 rounded-full transition-all duration-300"
                    style={{ width: `${g.percentage}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Sternenbewertungen: Filme & Serien, Reihenfolge & Sortierung (auf- und zuklappbar) */}
      <section
        aria-label="Sternenbewertungen"
        className="bg-[#121722] border border-slate-800/80 rounded-xl overflow-hidden"
      >
        <button
          type="button"
          aria-expanded={ratingsSectionOpen}
          onClick={() => setRatingsSectionOpen((prev) => !prev)}
          className="w-full px-6 py-4 flex flex-wrap items-center justify-between gap-3 text-left hover:bg-slate-900/50 transition-colors"
        >
          <div className="min-w-0">
            <h3 className="font-display text-base font-semibold text-white flex items-center gap-2">
              <Star className="w-4 h-4 text-amber-400 fill-amber-400 shrink-0" />
              <span>Sternenbewertungen</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Vergebene Bewertungen (0 bis 3 Sterne) getrennt nach Filmen und Serien
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="px-2 py-0.5 rounded border bg-[#0B0E14] border-slate-800 text-[11px] font-mono tabular-nums text-amber-300">
              {ratingTypeCounts.movie} Filme · {ratingTypeCounts.series} Serien
            </span>
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-400 ml-1">
              <span className="hidden sm:inline">
                {ratingsSectionOpen ? 'Zuklappen' : 'Aufklappen'}
              </span>
              {ratingsSectionOpen ? (
                <ChevronUp className="w-4 h-4 text-slate-300" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-300" />
              )}
            </span>
          </div>
        </button>

        {ratingsSectionOpen && (
          <div className="border-t border-slate-800/80">
            <div className="px-6 py-4 border-b border-slate-800/80 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {([3, 2, 1, 0] as const).map((starVal) => (
                    <span
                      key={starVal}
                      className={`px-2 py-0.5 rounded border text-[11px] font-mono tabular-nums ${
                        starVal === 0
                          ? 'bg-rose-950/35 border-rose-500/35 text-rose-300'
                          : 'bg-[#0B0E14] border-slate-800 text-amber-300'
                      }`}
                    >
                      {starVal}★: {ratingStarDistribution[starVal]}
                    </span>
                  ))}
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  {filteredRatedEntries.length}{' '}
                  {ratingMediaFilter === 'movie'
                    ? filteredRatedEntries.length === 1
                      ? 'Film'
                      : 'Filme'
                    : filteredRatedEntries.length === 1
                      ? 'Serie'
                      : 'Serien'}
                </span>
              </div>

              {/* Auswahl: Filme/Serien, Reihenfolge (Höchstbewertete / Schlechtbewerteste), Sortierung (Datum / ABC) */}
              <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Auswahl zwischen Filmen und Serien */}
            <div
              role="group"
              aria-label="Filme oder Serien bei Sternenbewertungen auswählen"
              className="flex flex-wrap items-center gap-1 p-1 bg-[#0B0E14] border border-slate-800 rounded-lg w-fit"
            >
              {(
                [
                  { id: 'movie', label: 'Filme', count: ratingTypeCounts.movie, icon: Film },
                  { id: 'series', label: 'Serien', count: ratingTypeCounts.series, icon: Tv },
                ] as const
              ).map((opt) => {
                const active = ratingMediaFilter === opt.id;
                const Icon = opt.icon;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setRatingMediaFilterTouched(true);
                      setRatingMediaFilter(opt.id);
                    }}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-amber-400 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{opt.label}</span>
                    <span
                      className={`font-mono tabular-nums text-[11px] ${
                        active ? 'text-slate-900' : 'text-slate-500'
                      }`}
                    >
                      ({opt.count})
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {/* Reihenfolge: Höchstbewertete zuerst / Schlechtbewerteste zuerst */}
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                <span>Reihenfolge:</span>
                <div
                  role="group"
                  aria-label="Reihenfolge der Sternenbewertungen"
                  className="flex items-center gap-1 p-1 bg-[#0B0E14] border border-slate-800 rounded-lg"
                >
                  <button
                    type="button"
                    aria-pressed={ratingOrderMode === 'highest'}
                    onClick={() => setRatingOrderMode('highest')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                      ratingOrderMode === 'highest'
                        ? 'bg-amber-400 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                    <span>Höchstbewertete zuerst</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={ratingOrderMode === 'lowest'}
                    onClick={() => setRatingOrderMode('lowest')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                      ratingOrderMode === 'lowest'
                        ? 'bg-amber-400 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                    <span>Schlechtbewerteste zuerst</span>
                  </button>
                </div>
              </div>

              {/* Filter / Sortierung: Nach Datum der Bewertung oder Nach ABC */}
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                <span>Sortierung:</span>
                <div
                  role="group"
                  aria-label="Sternenbewertungen nach Datum der Bewertung oder ABC sortieren"
                  className="flex items-center gap-1 p-1 bg-[#0B0E14] border border-slate-800 rounded-lg"
                >
                  <button
                    type="button"
                    aria-pressed={ratingSortMode === 'date'}
                    onClick={() => setRatingSortMode('date')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                      ratingSortMode === 'date'
                        ? 'bg-amber-400 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>Datum der Bewertung</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={ratingSortMode === 'abc'}
                    onClick={() => setRatingSortMode('abc')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                      ratingSortMode === 'abc'
                        ? 'bg-amber-400 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <ArrowDownAZ className="w-3.5 h-3.5" />
                    <span>Nach ABC</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {filteredRatedEntries.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-400">
            Noch keine bewerteten {ratingMediaFilter === 'movie' ? 'Filme' : 'Serien'} vorhanden.
            Gesehene Titel können auf ihrer Infokarte mit 0 bis 3 Sternen bewertet werden.
          </div>
        ) : (
          <div className="divide-y divide-slate-800/70">
            {filteredRatedEntries.map((entry) => {
              const ratedDate = parseWatchTimestamp(entry.ratedAt);
              const coverKey = `rating-${entry.mediaType}-${entry.mediaId}`;
              const resolvedCover = resolveEffectiveMediaCoverUrl({
                id: entry.mediaId,
                kind: entry.mediaType,
                coverUrl: entry.coverUrl,
                coverKey: entry.coverKey,
              });
              const activeCover = brokenCovers[coverKey] ? MISSING_MEDIA_COVER_URL : resolvedCover;

              return (
                <div
                  key={coverKey}
                  className="px-4 sm:px-6 py-4 flex items-center justify-between gap-4 hover:bg-slate-900/40 transition-colors group"
                >
                  <div className="flex items-center gap-4 min-w-0">
                    <div className="relative w-14 h-20 sm:w-16 sm:h-24 rounded-lg overflow-hidden bg-slate-900 border border-slate-800/90 shrink-0">
                      <img
                        src={activeCover}
                        alt={entry.title}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        decoding="async"
                        onError={() =>
                          setBrokenCovers((prev) =>
                            prev[coverKey] ? prev : { ...prev, [coverKey]: true }
                          )
                        }
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      {onPlayMediaId && !entry.deletedFromNas && entry.liveItem && (
                        <button
                          type="button"
                          onClick={() => onPlayMediaId(entry.liveItem!.id)}
                          aria-label={`${entry.title} abspielen`}
                          className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity"
                        >
                          <span className="w-8 h-8 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center shadow">
                            <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                          </span>
                        </button>
                      )}
                    </div>

                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => openRatedEntryInfo(entry)}
                        className="text-left max-w-full block group/title focus:outline-none"
                        title="Infokarte öffnen"
                      >
                        <span className="font-display text-sm sm:text-base font-semibold text-white group-hover/title:text-amber-300 group-hover/title:underline underline-offset-4 transition-colors block truncate">
                          {entry.title}
                        </span>
                      </button>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400 mt-1">
                        <span className="inline-flex items-center gap-1 text-slate-300">
                          {entry.mediaType === 'series' ? (
                            <Tv className="w-3.5 h-3.5 text-amber-400" />
                          ) : (
                            <Film className="w-3.5 h-3.5 text-amber-400" />
                          )}
                          <span>{entry.mediaType === 'series' ? 'Serie' : 'Film'}</span>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{entry.genre}</span>
                        {entry.year && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{entry.year}</span>
                          </>
                        )}
                        {entry.deletedFromNas && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-slate-500">Nicht mehr auf dem NAS</span>
                          </>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 mt-2">
                        <span
                          className="inline-flex items-center gap-0.5"
                          aria-label={`${entry.rating} von 3 Sternen`}
                        >
                          {[1, 2, 3].map((starIndex) => {
                            const filled = entry.rating >= starIndex;
                            return (
                              <Star
                                key={starIndex}
                                className={`w-4 h-4 ${
                                  filled
                                    ? 'text-amber-400 fill-amber-400'
                                    : entry.rating === 0
                                      ? 'text-rose-500/70'
                                      : 'text-slate-600'
                                }`}
                              />
                            );
                          })}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-mono tabular-nums font-semibold border ${
                            entry.rating === 0
                              ? 'bg-rose-950/40 border-rose-500/40 text-rose-300'
                              : 'bg-amber-400/15 border-amber-400/35 text-amber-300'
                          }`}
                        >
                          {entry.rating} / 3 Sterne
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <p className="text-[11px] text-slate-400">Bewertet am</p>
                    {ratedDate ? (
                      <>
                        <p className="text-xs font-mono tabular-nums text-amber-300 font-semibold mt-0.5">
                          {ratedDate.toLocaleDateString('de-DE', {
                            day: '2-digit',
                            month: '2-digit',
                            year: 'numeric',
                          })}
                        </p>
                        <p className="text-[11px] font-mono tabular-nums text-slate-400">
                          {ratedDate.toLocaleTimeString('de-DE', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}{' '}
                          Uhr
                        </p>
                      </>
                    ) : (
                      <p className="text-xs font-mono text-slate-500 mt-0.5">Ohne Datum</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
          </div>
        )}
      </section>

      {/* Gesehen-Historie mit Cover-Anzeige & Monats-/Jahresauswahl (auf- und zuklappbar) */}
      <section
        aria-label="Gesehen-Historie mit Covern"
        className="bg-[#121722] border border-slate-800/80 rounded-xl overflow-hidden"
      >
        <button
          type="button"
          aria-expanded={historySectionOpen}
          onClick={() => setHistorySectionOpen((prev) => !prev)}
          className="w-full px-6 py-4 flex flex-wrap items-center justify-between gap-3 text-left hover:bg-slate-900/50 transition-colors"
        >
          <div className="min-w-0">
            <h3 className="font-display text-base font-semibold text-white">
              Gesehen-Historie mit Covern (löschresistentes NAS-Protokoll)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Unveränderlicher Verlauf aus{' '}
              <code className="font-mono text-amber-300">/mnt/nas/.entencenter/history.json</code>
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="px-2 py-0.5 rounded border bg-[#0B0E14] border-slate-800 text-[11px] font-mono tabular-nums text-slate-300">
              {filteredHistory.length} Einträge
            </span>
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
              <span className="hidden sm:inline">
                {historySectionOpen ? 'Zuklappen' : 'Aufklappen'}
              </span>
              {historySectionOpen ? (
                <ChevronUp className="w-4 h-4 text-slate-300" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-300" />
              )}
            </span>
          </div>
        </button>

        {historySectionOpen && (
          <div className="border-t border-slate-800/80">
            <div className="px-6 py-4 border-b border-slate-800/80 space-y-4">
          {/* Filterpunkte (Alle / Filme / Serien) & Sortierung (Datum / ABC) */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="group"
              aria-label="Inhaltstyp in der Gesehen-Historie filtern"
              className="flex flex-wrap items-center gap-1 p-1 bg-[#0B0E14] border border-slate-800 rounded-lg w-fit"
            >
              {(
                [
                  { id: 'all', label: 'Alle', count: mediaCounts.all, icon: null },
                  { id: 'movie', label: 'Filme', count: mediaCounts.movie, icon: Film },
                  { id: 'series', label: 'Serien', count: mediaCounts.series, icon: Tv },
                ] as const
              ).map((opt) => {
                const active = mediaFilter === opt.id;
                const Icon = opt.icon;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setMediaFilter(opt.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-amber-400 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {Icon && <Icon className="w-3.5 h-3.5" />}
                    <span>{opt.label}</span>
                    <span
                      className={`font-mono tabular-nums text-[11px] ${
                        active ? 'text-slate-900' : 'text-slate-500'
                      }`}
                    >
                      ({opt.count})
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <span>Anzeigen / Sortierung:</span>
                <div
                  role="group"
                  aria-label="Sortierung der Gesehen-Historie"
                  className="flex items-center gap-1 p-1 bg-[#0B0E14] border border-slate-800 rounded-lg"
                >
                  <button
                    type="button"
                    aria-pressed={sortMode === 'date'}
                    onClick={() => setSortMode('date')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                      sortMode === 'date'
                        ? 'bg-amber-400 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>Nach Datum</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={sortMode === 'abc'}
                    onClick={() => setSortMode('abc')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                      sortMode === 'abc'
                        ? 'bg-amber-400 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <ArrowDownAZ className="w-3.5 h-3.5" />
                    <span>Nach ABC</span>
                  </button>
                </div>
              </div>

              {availableYears.length > 0 && (
                <label className="flex items-center gap-2 text-xs text-slate-400">
                  <Calendar className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>Jahr:</span>
                  <select
                    value={selectedYear}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedYear(val === 'all' ? 'all' : Number(val));
                    }}
                    className="bg-[#0B0E14] border border-slate-800 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
                  >
                    <option value="all">Alle Jahre ({mediaFilteredBase.length})</option>
                    {availableYears.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          </div>

          {/* Monats- und Jahres-Auswahl */}
          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#0B0E14] border border-slate-800 rounded-lg">
            {HISTORY_FILTER_OPTIONS.map((opt) => {
              const active = historyFilter === opt.id;
              const count = filterCounts[opt.id];
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setHistoryFilter(opt.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-amber-400 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <span>{opt.label}</span>
                  <span
                    className={`font-mono tabular-nums text-[11px] ${
                      active ? 'text-slate-900' : 'text-slate-500'
                    }`}
                  >
                    ({count})
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {filteredHistory.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-400">
            Für diese Filterauswahl sind noch keine Wiedergaben im NAS-Protokoll hinterlegt.
          </div>
        ) : sortMode === 'date' && historyFilter === 'by_year' ? (
          <div className="divide-y divide-slate-800/80">
            {groupedByYear.map(([yearKey, yearItems]) => (
              <div key={String(yearKey)}>
                <div className="px-6 py-2.5 bg-[#0B0E14]/70 border-b border-slate-800/60 flex items-center justify-between">
                  <span className="font-display text-xs font-semibold text-amber-400 tabular-nums">
                    {yearKey === 'undated' ? 'Ohne Datum' : `Jahr ${yearKey}`}
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-slate-400">
                    {yearItems.length} Titel
                  </span>
                </div>
                <div className="divide-y divide-slate-800/70">
                  {yearItems.map(renderHistoryRow)}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="divide-y divide-slate-800/70">
            {filteredHistory.map(renderHistoryRow)}
          </div>
        )}
          </div>
        )}
      </section>

      {/* Infokarte-Modal beim Klick auf einen Titel in der History */}
      {selectedInfoEntry &&
        (() => {
          const liveItem =
            libraryById.get(selectedInfoEntry.mediaId) ??
            libraryByTitle.get(
              `${selectedInfoEntry.mediaType}:${selectedInfoEntry.title.trim().toLowerCase()}`
            );
          const kind = liveItem?.kind ?? selectedInfoEntry.mediaType;
          const title = liveItem?.title ?? selectedInfoEntry.title;
          const originalTitle = liveItem?.originalTitle ?? selectedInfoEntry.originalTitle;
          const genre = liveItem?.genre ?? selectedInfoEntry.genre;
          const year = liveItem?.year ?? selectedInfoEntry.year;
          const releaseDate = liveItem?.releaseDate;
          const fsk = liveItem?.fsk ?? selectedInfoEntry.fsk;
          const seriesStatus = liveItem?.seriesStatus ?? selectedInfoEntry.seriesStatus;
          const seriesStatusDetail =
            liveItem?.seriesStatusDetail ?? selectedInfoEntry.seriesStatusDetail;
          const synopsis = liveItem?.synopsis || selectedInfoEntry.synopsis;
          const codec = liveItem?.codec || selectedInfoEntry.codec;
          const audioTracks = liveItem?.audioTracks?.length
            ? liveItem.audioTracks
            : selectedInfoEntry.audioTracks;
          const studio = liveItem?.studio || selectedInfoEntry.studio;
          const productionCountry =
            (liveItem?.productionCountry || selectedInfoEntry.productionCountry || '').trim() ||
            null;
          const director = liveItem?.director || selectedInfoEntry.director;
          const cast = liveItem?.cast?.length ? liveItem.cast : selectedInfoEntry.cast;
          const nasPath = liveItem?.nasPath || selectedInfoEntry.nasPath;
          const totalDuration =
            liveItem?.totalDurationMinutes ?? selectedInfoEntry.totalDurationMinutes;
          const matchedLiveEp =
            liveItem?.episodes &&
            selectedInfoEntry.seasonNumber !== undefined &&
            selectedInfoEntry.episodeNumber !== undefined
              ? liveItem.episodes.find(
                  (ep) =>
                    ep.season === selectedInfoEntry.seasonNumber &&
                    ep.episode === selectedInfoEntry.episodeNumber
                )
              : undefined;
          const hasEpisodeInfo =
            selectedInfoEntry.isEpisodeEntry &&
            selectedInfoEntry.seasonNumber !== undefined &&
            selectedInfoEntry.episodeNumber !== undefined;
          const epCode = hasEpisodeInfo
            ? `S${String(selectedInfoEntry.seasonNumber).padStart(2, '0')}E${String(
                selectedInfoEntry.episodeNumber
              ).padStart(2, '0')}`
            : null;
          const episodeTitle =
            matchedLiveEp?.title || selectedInfoEntry.episodeTitle;
          const episodeSummary =
            matchedLiveEp?.summary || selectedInfoEntry.episodeSummary;
          const watchedDate = parseWatchTimestamp(selectedInfoEntry.timestamp);
          const isDeletedFromNas = Boolean(selectedInfoEntry.deletedFromNas && !liveItem);
          const coverUrl = resolveEffectiveMediaCoverUrl({
            id: selectedInfoEntry.mediaId,
            kind,
            coverUrl:
              liveItem?.customCoverUrl || liveItem?.coverUrl || selectedInfoEntry.coverUrl,
            coverKey: selectedInfoEntry.coverKey,
          });
          const modalCoverKey = `modal-${selectedInfoEntry.mediaId}-${epCode ?? 'all'}`;
          const activeModalCover =
            brokenCovers[modalCoverKey] && (kind === 'movie' || kind === 'series')
              ? MISSING_MEDIA_COVER_URL
              : coverUrl;

          return (
            <div
              className={infoCardLayout.overlayClass}
              onClick={() => setSelectedInfoEntry(null)}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="history-infocard-title"
                className={infoCardLayout.dialogClass}
                onClick={(e) => e.stopPropagation()}
              >
                {/* Kopfzeile */}
                <div className="shrink-0 px-3.5 sm:px-6 py-3 border-b border-slate-800/80 bg-[#0F141E] flex items-center justify-between gap-3 min-w-0">
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-medium text-amber-400 truncate tabular-nums">
                      {kind === 'series' ? 'Serie' : kind === 'movie' ? 'Film' : 'Medium'}
                      {year ? ` · ${year}` : ''}
                      {genre ? ` · ${genre}` : ''}
                      {(kind === 'movie' || kind === 'series') &&
                        fsk !== undefined &&
                        ` · FSK ${fsk}`}
                      {kind === 'series' && seriesStatus && (
                        <>
                          {' · '}
                          <span
                            className={
                              seriesStatus === 'canceled'
                                ? 'text-rose-400 font-semibold'
                                : seriesStatus === 'ended'
                                  ? 'text-sky-300 font-semibold'
                                  : 'text-emerald-400 font-semibold'
                            }
                          >
                            {seriesStatus === 'canceled'
                              ? 'Serie eingestellt'
                              : seriesStatus === 'ended'
                                ? 'Serie beendet'
                                : 'Laufende Serie'}
                          </span>
                        </>
                      )}
                    </p>
                    <h3
                      id="history-infocard-title"
                      className="font-display text-base sm:text-xl font-bold text-white truncate"
                    >
                      {title}
                    </h3>
                    {originalTitle &&
                      originalTitle.trim().toLowerCase() !== title.trim().toLowerCase() && (
                        <p className="text-xs text-slate-400 truncate mt-0.5">
                          Originaltitel: {originalTitle}
                        </p>
                      )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedInfoEntry(null)}
                    aria-label="Infokarte schließen"
                    className="p-2 rounded-lg bg-[#0B0E14] border border-slate-800 text-slate-400 hover:text-white shrink-0 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Inhalt */}
                <div className="flex-1 min-h-0 min-w-0 overflow-y-auto overflow-x-hidden overscroll-contain">
                  <div className={`${infoCardLayout.rowClass} border-b border-slate-800/80`}>
                    <div className={infoCardLayout.coverWrapClass}>
                      <img
                        src={activeModalCover}
                        alt={title}
                        referrerPolicy="no-referrer"
                        decoding="async"
                        onError={() =>
                          setBrokenCovers((prev) =>
                            prev[modalCoverKey] ? prev : { ...prev, [modalCoverKey]: true }
                          )
                        }
                        className={infoCardLayout.coverImageClass}
                      />
                    </div>

                    <div className="flex-1 p-3.5 sm:p-6 flex flex-col justify-between gap-4 min-w-0 max-w-full">
                      <div className="space-y-3 min-w-0 w-full">
                        {/* Angeschaute Folge (falls Einzelfolgen-Eintrag) */}
                        {epCode && (
                          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-400/30 space-y-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
                                <Tv className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  Gesehene Folge: {epCode}
                                  {episodeTitle ? ` · ${episodeTitle}` : ''}
                                </span>
                              </span>
                              <span className="text-[11px] font-mono tabular-nums text-amber-200">
                                {selectedInfoEntry.watchedMinutes} Min.
                              </span>
                            </div>
                            {episodeSummary && (
                              <p className="text-xs text-slate-200 leading-relaxed">
                                {episodeSummary}
                              </p>
                            )}
                          </div>
                        )}

                        {/* Status des Serientitels */}
                        {kind === 'series' && seriesStatus && (
                          <div
                            className={`p-3 rounded-lg border flex items-start gap-2.5 ${
                              seriesStatus === 'canceled'
                                ? 'border-rose-500/45 bg-rose-950/35 text-rose-100'
                                : seriesStatus === 'ended'
                                  ? 'border-sky-500/45 bg-sky-950/35 text-sky-100'
                                  : 'border-emerald-500/35 bg-emerald-950/25 text-emerald-100'
                            }`}
                          >
                            {seriesStatus === 'canceled' ? (
                              <Ban className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                            ) : seriesStatus === 'ended' ? (
                              <CheckCircle2 className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                            ) : (
                              <Tv className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                            )}
                            <div className="min-w-0">
                              <p className="text-xs font-semibold">
                                {seriesStatus === 'canceled'
                                  ? 'Serienstatus: Eingestellt'
                                  : seriesStatus === 'ended'
                                    ? 'Serienstatus: Beendet'
                                    : 'Serienstatus: Laufend'}
                              </p>
                              {seriesStatusDetail && (
                                <p className="text-xs text-slate-200/90 mt-0.5">
                                  {seriesStatusDetail}
                                </p>
                              )}
                            </div>
                          </div>
                        )}

                        {/* Gesehen-Zeitpunkt */}
                        <div className="p-2.5 rounded-lg bg-emerald-950/25 border border-emerald-500/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="text-emerald-300 font-medium flex items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {watchedDate
                                ? `Angeschaut am ${watchedDate.toLocaleDateString('de-DE', {
                                    day: '2-digit',
                                    month: '2-digit',
                                    year: 'numeric',
                                  })} um ${watchedDate.toLocaleTimeString('de-DE', {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })} Uhr`
                                : 'Ohne Datum als gesehen markiert'}
                            </span>
                          </span>
                          <span className="font-mono tabular-nums text-emerald-200">
                            {selectedInfoEntry.watchedMinutes} Min.
                          </span>
                        </div>

                        {/* Inhaltsangabe */}
                        {synopsis ? (
                          <p className="text-sm text-slate-200 leading-relaxed break-words [overflow-wrap:anywhere]">
                            {synopsis}
                          </p>
                        ) : (
                          <p className="text-xs text-slate-400 flex items-center gap-1.5 italic">
                            <Info className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                            <span>
                              Für diesen Verlaufseintrag liegt keine ausführliche Inhaltsangabe vor.
                            </span>
                          </p>
                        )}

                        {(kind === 'movie' || kind === 'series') && onRateMedia && (
                          <StarRatingControl
                            mediaId={liveItem?.id ?? selectedInfoEntry.mediaId}
                            title={title}
                            kind={kind}
                            rating={normalizeMediaStarRating(
                              liveItem?.userRating ?? selectedInfoEntry.userRating
                            )}
                            eligible
                            onChange={async (nextRating) => {
                              const targetMediaId = liveItem?.id ?? selectedInfoEntry.mediaId;
                              await onRateMedia(targetMediaId, nextRating);
                              setSelectedInfoEntry((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      userRating: nextRating,
                                      userRatedAt:
                                        nextRating !== null ? new Date().toISOString() : null,
                                    }
                                  : null
                              );
                            }}
                          />
                        )}

                        {/* Details Grid */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-300 pt-1 min-w-0">
                          {codec && (
                            <div className="p-2.5 rounded-lg bg-[#0B0E14] border border-slate-800/80 min-w-0 overflow-hidden">
                              <span className="text-slate-500 block">Format / Codec</span>
                              <span className="font-mono text-slate-200 block break-words [overflow-wrap:anywhere]">
                                {codec}
                              </span>
                            </div>
                          )}
                          {(audioTracks?.length || totalDuration) && (
                            <div className="p-2.5 rounded-lg bg-[#0B0E14] border border-slate-800/80 min-w-0 overflow-hidden">
                              <span className="text-slate-500 block">
                                {audioTracks?.length ? 'Tonspuren' : 'Laufzeit'}
                              </span>
                              <span className="break-words [overflow-wrap:anywhere] block text-slate-200">
                                {audioTracks?.length
                                  ? audioTracks.join(', ')
                                  : `${totalDuration} Min.`}
                              </span>
                            </div>
                          )}
                          {director && (
                            <div className="p-2.5 rounded-lg bg-[#0B0E14] border border-slate-800/80 min-w-0 overflow-hidden">
                              <span className="text-slate-500 flex items-center gap-1">
                                <Clapperboard className="w-3 h-3 text-amber-400 shrink-0" />
                                <span>Regie / Schöpfer</span>
                              </span>
                              <span className="break-words [overflow-wrap:anywhere] block text-slate-200">
                                {director}
                              </span>
                            </div>
                          )}
                          {(() => {
                            const rawReleaseDate = (releaseDate ?? '').trim();
                            const parsedYearFromRelease = /^(\d{4})/.test(rawReleaseDate)
                              ? Number(rawReleaseDate.slice(0, 4))
                              : null;
                            const validYear =
                              typeof year === 'number' && Number.isFinite(year) && year >= 1888
                                ? year
                                : parsedYearFromRelease !== null && parsedYearFromRelease >= 1888
                                  ? parsedYearFromRelease
                                  : null;
                            let formattedReleaseDate: string | null = null;
                            if (/^\d{4}-\d{2}-\d{2}/.test(rawReleaseDate)) {
                              const dt = new Date(`${rawReleaseDate.slice(0, 10)}T00:00:00`);
                              if (!Number.isNaN(dt.getTime())) {
                                formattedReleaseDate = dt.toLocaleDateString('de-DE', {
                                  day: '2-digit',
                                  month: '2-digit',
                                  year: 'numeric',
                                });
                              }
                            }
                            const hasReleaseInfo =
                              validYear !== null || formattedReleaseDate !== null;

                            if (!studio && !hasReleaseInfo && !productionCountry) {
                              return null;
                            }

                            return (
                              <div
                                className={`flex flex-col gap-2 min-w-0 ${
                                  !director ? 'sm:col-span-2' : ''
                                }`}
                              >
                                {studio && (
                                  <div className="p-2.5 rounded-lg bg-[#0B0E14] border border-slate-800/80 min-w-0 overflow-hidden">
                                    <span className="text-slate-500 flex items-center gap-1">
                                      <Building2 className="w-3 h-3 text-amber-400 shrink-0" />
                                      <span>Produktionsstudio</span>
                                    </span>
                                    <span className="break-words [overflow-wrap:anywhere] block text-slate-200">
                                      {studio}
                                    </span>
                                  </div>
                                )}
                                {(hasReleaseInfo || productionCountry) && (
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 min-w-0">
                                    {hasReleaseInfo && (
                                      <div
                                        className={`p-2.5 rounded-lg bg-[#0B0E14] border border-slate-800/80 min-w-0 overflow-hidden ${
                                          !productionCountry ? 'sm:col-span-2' : ''
                                        }`}
                                      >
                                        <span className="text-slate-500 flex items-center gap-1">
                                          <Calendar className="w-3 h-3 text-amber-400 shrink-0" />
                                          <span>Produktions- / Erscheinungsjahr</span>
                                        </span>
                                        <span className="break-words [overflow-wrap:anywhere] block text-slate-200 tabular-nums">
                                          {validYear !== null && formattedReleaseDate
                                            ? `${validYear} (${formattedReleaseDate})`
                                            : validYear !== null
                                              ? validYear
                                              : formattedReleaseDate}
                                        </span>
                                      </div>
                                    )}
                                    {productionCountry && (
                                      <div
                                        className={`p-2.5 rounded-lg bg-[#0B0E14] border border-slate-800/80 min-w-0 overflow-hidden ${
                                          !hasReleaseInfo ? 'sm:col-span-2' : ''
                                        }`}
                                      >
                                        <span className="text-slate-500 flex items-center gap-1">
                                          <Globe className="w-3 h-3 text-amber-400 shrink-0" />
                                          <span>Produktionsland</span>
                                        </span>
                                        <span className="break-words [overflow-wrap:anywhere] block text-slate-200">
                                          {productionCountry}
                                        </span>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                          {cast && cast.length > 0 && (
                            <div className="p-2.5 rounded-lg bg-[#0B0E14] border border-slate-800/80 sm:col-span-2 min-w-0 overflow-hidden">
                              <span className="text-slate-500 flex items-center gap-1">
                                <Users className="w-3 h-3 text-amber-400 shrink-0" />
                                <span>Besetzung / Mitwirkende</span>
                              </span>
                              <span className="block text-slate-200 break-words [overflow-wrap:anywhere]">
                                {cast.join(', ')}
                              </span>
                            </div>
                          )}
                        </div>

                        {nasPath && (
                          <p className="text-xs text-slate-400 flex items-center gap-1.5 font-mono min-w-0 max-w-full overflow-hidden">
                            <FolderOpen className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            <span className="truncate min-w-0 flex-1">
                              {kind === 'series' ? nasPath.replace(/\/[^/]+$/, '/') : nasPath}
                            </span>
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/70 min-w-0 max-w-full">
                        <span className="text-xs text-slate-400 flex items-center gap-1.5 min-w-0">
                          <HardDrive className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          <span>
                            {isDeletedFromNas
                              ? 'Nicht mehr auf dem NAS (Verlaufs-Schnappschuss)'
                              : liveItem?.kind === 'series'
                                ? `${liveItem.episodes?.length ?? liveItem.totalEpisodes ?? 0} Folgen auf dem NAS verfügbar`
                                : totalDuration
                                  ? `Laufzeit: ${totalDuration} Min.`
                                  : 'Auf dem NAS verfügbar'}
                          </span>
                        </span>

                        {!isDeletedFromNas && liveItem && (
                          <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
                            {onPlayMediaId && (
                              <button
                                type="button"
                                onClick={() => {
                                  const targetEp = hasEpisodeInfo
                                    ? {
                                        season: selectedInfoEntry.seasonNumber!,
                                        episode: selectedInfoEntry.episodeNumber!,
                                      }
                                    : undefined;
                                  setSelectedInfoEntry(null);
                                  onPlayMediaId(liveItem.id, targetEp);
                                }}
                                className="px-3.5 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition-colors max-w-full whitespace-normal text-left sm:whitespace-nowrap"
                              >
                                <Play className="w-3.5 h-3.5 fill-current shrink-0" />
                                <span>{epCode ? `${epCode} abspielen` : 'Abspielen'}</span>
                              </button>
                            )}
                            {onOpenInLibrary && (
                              <button
                                type="button"
                                onClick={() => {
                                  const targetId = liveItem.id;
                                  const targetSeason = selectedInfoEntry.seasonNumber;
                                  setSelectedInfoEntry(null);
                                  onOpenInLibrary(targetId, targetSeason);
                                }}
                                className="px-3.5 py-2 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition-colors max-w-full whitespace-normal text-left sm:whitespace-nowrap"
                              >
                                <ExternalLink className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                <span>In Bibliothek öffnen</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

      <EntenWrappedModal
        open={wrappedModalPeriod !== null}
        initialPeriod={wrappedModalPeriod ?? 'year'}
        stats={stats}
        libraryItems={libraryItems}
        onClose={() => setWrappedModalPeriod(null)}
        onPlayMediaId={onPlayMediaId ? (id) => onPlayMediaId(id) : undefined}
      />
    </div>
  );
};
