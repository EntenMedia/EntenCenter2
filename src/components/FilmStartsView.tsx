import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BellRing,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  ExternalLink,
  Film,
  Globe,
  HardDrive,
  Info,
  Loader2,
  Play,
  PlayCircle,
  RefreshCw,
  Search,
  ShieldCheck,
  Star,
  Users,
  VolumeX,
  X,
} from 'lucide-react';
import {
  FilmGroundSource,
  FilmNotificationMode,
  FilmReleaseChannel,
  FilmStartRelease,
  FskLevel,
} from '../types/marcente';
import {
  MISSING_MEDIA_COVER_URL,
  resolveEffectiveMediaCoverUrl,
} from '../data/coverAssets';
import { handleRetainedCoverLoad } from '../lib/coverImageCache';
import {
  fetchFilmStartDetailsAndTrailers,
  getCalendarFilmMaxDateIso,
  getTodayLocalIsoDate,
  isGenericFilmStartSynopsis,
  isWithinFilmStartsDisplayWindow,
  type MediaTrailerOption,
} from '../lib/internetMediaService';
import { getMediaInfoCardLayout, useDeviceDisplay } from '../lib/deviceDisplay';
import { AppSkeleton } from './AppSkeleton';
import { AppErrorBanner } from './AppErrorBanner';

interface FilmStartsViewProps {
  releases: FilmStartRelease[];
  sources: FilmGroundSource[];
  lastFetchedAt: string | null;
  fetchMethod: 'gemini-search' | 'live-web' | 'mixed' | 'cache';
  fetchWarning?: string | null;
  loading: boolean;
  refreshing: boolean;
  userFskLimit?: FskLevel;
  notificationMode: FilmNotificationMode;
  onUpdateNotificationMode: (mode: FilmNotificationMode) => Promise<void>;
  onRefreshFromInternet: () => Promise<void>;
  onToggleFavorite: (filmTitle: string, action: 'pin' | 'unpin' | 'mute') => Promise<void>;
  onSimulateReleaseNow: (filmId: string) => Promise<void>;
  onPlayNasMediaId: (mediaId: string) => void;
  loadError?: unknown;
  onRetryLoad?: () => void;
  retryingLoad?: boolean;
  autoRetryStatus?: string | null;
  onReauth?: () => void;
  reduceMotion?: boolean;
}

const FILM_NOTIFICATION_OPTIONS: Array<{
  id: FilmNotificationMode;
  label: string;
  description: string;
}> = [
  {
    id: 'favorites',
    label: 'Nur für Favoriten',
    description: 'Benachrichtigungen nur für als Favorit markierte Filmstarts',
  },
  {
    id: 'all',
    label: 'Alle',
    description: 'Benachrichtigungen für alle aktuellen Filmstarts in DE & AT',
  },
];

type FilmTab = 'all' | 'de' | 'at' | 'nas' | 'favorites' | 'released';
type ChannelFilter = 'Alle' | FilmReleaseChannel;
type HorizonFilter = 'all' | 'next2w' | 'week3_5' | 'month2_4';

function addDaysToIso(baseIso: string, days: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
    dt.getDate()
  ).padStart(2, '0')}`;
}

function formatDeDate(isoDate?: string): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}/.test(isoDate)) return isoDate ?? '—';
  const [y, m, d] = isoDate.slice(0, 10).split('-');
  return `${d}.${m}.${y}`;
}

function getRegionLabel(region: FilmStartRelease['region']): string {
  if (region === 'DE/AT') return 'DE & AT';
  if (region === 'AT') return 'Österreich (AT)';
  return 'Deutschland (DE)';
}

function getFetchMethodLabel(method: FilmStartsViewProps['fetchMethod']): string {
  switch (method) {
    case 'mixed':
      return 'Live-Internet (Google Suche & DE/AT-Filmportale)';
    case 'gemini-search':
      return 'Live-Internet (Google Search Grounding)';
    case 'live-web':
      return 'Live-Internet (DE & AT Filmportale)';
    default:
      return 'NAS-Zwischenspeicher';
  }
}

export const FilmStartsView: React.FC<FilmStartsViewProps> = ({
  releases,
  sources,
  lastFetchedAt,
  fetchMethod,
  fetchWarning,
  loading,
  refreshing,
  userFskLimit = 18,
  notificationMode,
  onUpdateNotificationMode,
  onRefreshFromInternet,
  onToggleFavorite,
  onSimulateReleaseNow,
  onPlayNasMediaId,
  loadError = null,
  onRetryLoad,
  retryingLoad = false,
  autoRetryStatus = null,
  onReauth,
  reduceMotion = false,
}) => {
  const displayInfo = useDeviceDisplay();
  const infoCardLayout = useMemo(
    () => getMediaInfoCardLayout(displayInfo, 'medium'),
    [displayInfo]
  );
  const [notifSettingsOpen, setNotifSettingsOpen] = useState(false);
  const [savingNotifMode, setSavingNotifMode] = useState(false);
  const [tab, setTab] = useState<FilmTab>('all');
  const [channelFilter, setChannelFilter] = useState<ChannelFilter>('Alle');
  const [horizonFilter, setHorizonFilter] = useState<HorizonFilter>('all');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selectedFilmId, setSelectedFilmId] = useState<string | null>(null);
  const [showSources, setShowSources] = useState(false);

  // Nachgeladene Handlungen, Besetzung & Trailer je Filmstart
  const [enrichedById, setEnrichedById] = useState<Record<string, Partial<FilmStartRelease>>>({});
  const [detailEnrichLoading, setDetailEnrichLoading] = useState(false);
  const [trailersCacheById, setTrailersCacheById] = useState<
    Record<
      string,
      {
        trailers: MediaTrailerOption[];
        directVideoUrl?: string;
        trailerLabel?: string;
        checked: boolean;
      }
    >
  >({});

  // Trailer-Modal-Zustand
  const [trailerModalFilm, setTrailerModalFilm] = useState<FilmStartRelease | null>(null);
  const [trailerLoading, setTrailerLoading] = useState(false);
  const [trailerError, setTrailerError] = useState<string | null>(null);
  const [trailerList, setTrailerList] = useState<MediaTrailerOption[]>([]);
  const [directTrailerVideoUrl, setDirectTrailerVideoUrl] = useState<string | null>(null);
  const [directTrailerLabel, setDirectTrailerLabel] = useState<string | null>(null);
  const [activeTrailerIdx, setActiveTrailerIdx] = useState(0);

  const todayIso = useMemo(() => getTodayLocalIsoDate(), []);
  const horizonEndIso = useMemo(() => getCalendarFilmMaxDateIso(), []);

  const windowedReleases = useMemo(
    () =>
      releases
        .filter((rel) => isWithinFilmStartsDisplayWindow(rel.releaseDate))
        .map((rel) => {
          const patch = enrichedById[rel.id];
          if (!patch) return rel;
          return {
            ...rel,
            ...patch,
            synopsis:
              patch.synopsis && !isGenericFilmStartSynopsis(patch.synopsis)
                ? patch.synopsis
                : rel.synopsis,
            cast: patch.cast && patch.cast.length > 0 ? patch.cast : rel.cast,
            director: patch.director || rel.director,
            posterUrl: patch.posterUrl || rel.posterUrl,
            tmdbId: patch.tmdbId ?? rel.tmdbId,
            trailerKey: patch.trailerKey ?? rel.trailerKey,
            trailerVideoUrl: patch.trailerVideoUrl ?? rel.trailerVideoUrl,
            trailerLabel: patch.trailerLabel ?? rel.trailerLabel,
          };
        }),
    [releases, enrichedById]
  );

  const selectedFilm = useMemo(
    () => windowedReleases.find((r) => r.id === selectedFilmId) ?? null,
    [windowedReleases, selectedFilmId]
  );

  useEffect(() => {
    if (!selectedFilm && !trailerModalFilm) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (trailerModalFilm) {
          setTrailerModalFilm(null);
          return;
        }
        setSelectedFilmId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedFilm, trailerModalFilm]);

  // Beim Öffnen der Detailansicht fehlende Handlung & Trailer automatisch nachladen
  useEffect(() => {
    if (!selectedFilm) {
      setDetailEnrichLoading(false);
      return;
    }
    const filmId = selectedFilm.id;
    const needsSynopsis = isGenericFilmStartSynopsis(selectedFilm.synopsis);
    const alreadyCheckedTrailer = Boolean(trailersCacheById[filmId]?.checked);
    if (!needsSynopsis && alreadyCheckedTrailer) {
      return;
    }

    let cancelled = false;
    setDetailEnrichLoading(true);
    void fetchFilmStartDetailsAndTrailers(selectedFilm)
      .then((res) => {
        if (cancelled) return;
        setEnrichedById((prev) => ({
          ...prev,
          [filmId]: {
            ...prev[filmId],
            ...(res.synopsis ? { synopsis: res.synopsis } : {}),
            ...(res.director ? { director: res.director } : {}),
            ...(res.cast && res.cast.length > 0 ? { cast: res.cast } : {}),
            ...(res.posterUrl ? { posterUrl: res.posterUrl } : {}),
            ...(typeof res.tmdbId === 'number' ? { tmdbId: res.tmdbId } : {}),
            ...(res.trailerKey ? { trailerKey: res.trailerKey } : {}),
            ...(res.trailerVideoUrl ? { trailerVideoUrl: res.trailerVideoUrl } : {}),
            ...(res.trailerLabel ? { trailerLabel: res.trailerLabel } : {}),
          },
        }));
        setTrailersCacheById((prev) => ({
          ...prev,
          [filmId]: {
            trailers: res.trailers,
            directVideoUrl: res.trailerVideoUrl,
            trailerLabel: res.trailerLabel,
            checked: true,
          },
        }));
      })
      .finally(() => {
        if (!cancelled) setDetailEnrichLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedFilm?.id]);

  const handleOpenFilmTrailer = async (rel: FilmStartRelease) => {
    setTrailerModalFilm(rel);
    setTrailerError(null);
    setActiveTrailerIdx(0);
    setDirectTrailerVideoUrl(null);
    setDirectTrailerLabel(null);
    setTrailerList([]);

    const cached = trailersCacheById[rel.id];
    if (cached?.checked) {
      if (cached.trailers.length > 0 || cached.directVideoUrl) {
        setTrailerList(cached.trailers);
        setDirectTrailerVideoUrl(cached.directVideoUrl ?? null);
        setDirectTrailerLabel(cached.trailerLabel ?? null);
        setTrailerLoading(false);
        return;
      }
      setTrailerLoading(false);
      setTrailerError(`Für „${rel.title}“ wurde aktuell leider kein Trailer gefunden.`);
      return;
    }

    setTrailerLoading(true);
    try {
      const res = await fetchFilmStartDetailsAndTrailers(rel);
      setEnrichedById((prev) => ({
        ...prev,
        [rel.id]: {
          ...prev[rel.id],
          ...(res.synopsis ? { synopsis: res.synopsis } : {}),
          ...(res.director ? { director: res.director } : {}),
          ...(res.cast && res.cast.length > 0 ? { cast: res.cast } : {}),
          ...(res.posterUrl ? { posterUrl: res.posterUrl } : {}),
          ...(typeof res.tmdbId === 'number' ? { tmdbId: res.tmdbId } : {}),
          ...(res.trailerKey ? { trailerKey: res.trailerKey } : {}),
          ...(res.trailerVideoUrl ? { trailerVideoUrl: res.trailerVideoUrl } : {}),
          ...(res.trailerLabel ? { trailerLabel: res.trailerLabel } : {}),
        },
      }));
      setTrailersCacheById((prev) => ({
        ...prev,
        [rel.id]: {
          trailers: res.trailers,
          directVideoUrl: res.trailerVideoUrl,
          trailerLabel: res.trailerLabel,
          checked: true,
        },
      }));

      if (res.trailers.length > 0 || res.trailerVideoUrl) {
        setTrailerList(res.trailers);
        setDirectTrailerVideoUrl(res.trailerVideoUrl ?? null);
        setDirectTrailerLabel(res.trailerLabel ?? null);
      } else {
        setTrailerError(`Für „${rel.title}“ wurde aktuell leider kein Trailer gefunden.`);
      }
    } catch {
      setTrailerError(`Trailer für „${rel.title}“ konnte aktuell nicht geladen werden.`);
    } finally {
      setTrailerLoading(false);
    }
  };

  const stats = useMemo(() => {
    const deCount = windowedReleases.filter((r) => r.region === 'DE' || r.region === 'DE/AT').length;
    const atCount = windowedReleases.filter((r) => r.region === 'AT' || r.region === 'DE/AT').length;
    const onNasCount = windowedReleases.filter((r) => r.nasMatch.availableOnNas).length;
    const favCount = windowedReleases.filter((r) => r.favorite.isFavorite).length;
    const releasedCount = windowedReleases.filter((r) => r.isReleasedNow).length;
    return {
      total: windowedReleases.length,
      deCount,
      atCount,
      onNasCount,
      favCount,
      releasedCount,
    };
  }, [windowedReleases]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return windowedReleases.filter((rel) => {
      if (tab === 'de' && rel.region !== 'DE' && rel.region !== 'DE/AT') return false;
      if (tab === 'at' && rel.region !== 'AT' && rel.region !== 'DE/AT') return false;
      if (tab === 'nas' && !rel.nasMatch.availableOnNas) return false;
      if (tab === 'favorites' && !rel.favorite.isFavorite) return false;
      if (tab === 'released' && !rel.isReleasedNow) return false;
      if (onlyFavorites && !rel.favorite.isFavorite) return false;

      if (channelFilter !== 'Alle') {
        if (channelFilter === 'Kino' && rel.channel === 'Streaming') return false;
        if (channelFilter === 'Streaming' && rel.channel === 'Kino') return false;
        if (channelFilter === 'Kino & Streaming' && rel.channel !== 'Kino & Streaming') return false;
      }

      if (horizonFilter !== 'all') {
        const d = rel.releaseDate.slice(0, 10);
        const week2End = addDaysToIso(todayIso, 14);
        const week5End = addDaysToIso(todayIso, 35);
        if (horizonFilter === 'next2w' && d > week2End) return false;
        if (horizonFilter === 'week3_5' && (d <= week2End || d > week5End)) return false;
        if (horizonFilter === 'month2_4' && d <= week5End) return false;
      }

      if (q) {
        const hay = [
          rel.title,
          rel.genre,
          rel.providerOrDistributor,
          rel.director ?? '',
          rel.synopsis,
          ...rel.cast,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [windowedReleases, tab, onlyFavorites, channelFilter, horizonFilter, todayIso, searchQuery]);

  const handleAction = async (id: string, fn: () => Promise<void>) => {
    setBusyId(id);
    try {
      await fn();
    } finally {
      setBusyId(null);
    }
  };

  const getFallbackCover = (rel: FilmStartRelease): string =>
    resolveEffectiveMediaCoverUrl({
      id: rel.id,
      kind: 'movie',
      coverUrl: rel.coverUrl,
      coverKey: rel.coverKey,
    });

  const activeNotifOption =
    FILM_NOTIFICATION_OPTIONS.find((opt) => opt.id === notificationMode) ??
    FILM_NOTIFICATION_OPTIONS[0];

  const handleSelectNotifMode = async (mode: FilmNotificationMode) => {
    if (savingNotifMode || mode === notificationMode) return;
    setSavingNotifMode(true);
    try {
      await onUpdateNotificationMode(mode);
    } finally {
      setSavingNotifMode(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Auf- und zuklappbare Benachrichtigungseinstellungen ganz oben */}
      <div className="bg-[#121722] border border-slate-800/80 rounded-xl overflow-hidden">
        <button
          type="button"
          aria-expanded={notifSettingsOpen}
          onClick={() => setNotifSettingsOpen((prev) => !prev)}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-900/60 transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-amber-400/15 border border-amber-400/35 flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4 text-amber-400" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-display text-sm font-semibold text-white">
                  Benachrichtigungseinstellungen
                </span>
                <span className="px-2 py-0.5 rounded bg-amber-400/15 border border-amber-400/35 text-[11px] font-medium text-amber-300">
                  {activeNotifOption.label}
                </span>
              </div>
              <p className="text-xs text-slate-400 truncate mt-0.5">
                Festlegen, für welche Filmstarts Benachrichtigungen erstellt werden
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-400 shrink-0">
            <span className="hidden sm:inline">
              {notifSettingsOpen ? 'Zuklappen' : 'Aufklappen'}
            </span>
            {notifSettingsOpen ? (
              <ChevronUp className="w-4 h-4 text-slate-300" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-300" />
            )}
          </div>
        </button>

        {notifSettingsOpen && (
          <div className="px-4 pb-4 pt-3 border-t border-slate-800/80 space-y-3 bg-[#0F141E]/60">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-300 font-medium">
                Benachrichtigungen erhalten für:
              </p>
              {savingNotifMode && (
                <span className="text-[11px] text-amber-300 flex items-center gap-1.5">
                  <RefreshCw className="w-3 h-3 animate-spin" />
                  <span>Speichere Auswahl...</span>
                </span>
              )}
            </div>

            <div
              role="radiogroup"
              aria-label="Benachrichtigungseinstellungen für Filmstarts"
              className="grid grid-cols-1 md:grid-cols-2 gap-2.5"
            >
              {FILM_NOTIFICATION_OPTIONS.map((option) => {
                const isSelected = notificationMode === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    disabled={savingNotifMode}
                    onClick={() => void handleSelectNotifMode(option.id)}
                    className={`p-3 rounded-lg border text-left transition-colors flex items-start gap-2.5 disabled:opacity-70 ${
                      isSelected
                        ? 'bg-amber-400/15 border-amber-400/70 text-white'
                        : 'bg-[#121722] border-slate-800/90 text-slate-300 hover:border-slate-700 hover:text-white'
                    }`}
                  >
                    <span
                      className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                        isSelected
                          ? 'border-amber-400 bg-amber-400'
                          : 'border-slate-600 bg-[#0B0E14]'
                      }`}
                    >
                      {isSelected && <Check className="w-2.5 h-2.5 text-slate-950 stroke-[3]" />}
                    </span>
                    <span className="min-w-0">
                      <span
                        className={`block text-xs font-semibold ${
                          isSelected ? 'text-amber-300' : 'text-white'
                        }`}
                      >
                        {option.label}
                      </span>
                      <span className="block text-[11px] text-slate-400 mt-0.5">
                        {option.description}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {userFskLimit < 18 && (
        <div
          role="status"
          className="px-4 py-3 rounded-xl bg-sky-950/35 border border-sky-500/40 text-xs text-sky-100 flex items-center gap-2.5"
        >
          <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0" />
          <span className="tabular-nums">
            <strong className="font-semibold text-sky-300">
              Altersfreigabe aktiv (Bis FSK {userFskLimit}):
            </strong>{' '}
            Es werden nur Filmstarts und NAS-Treffer bis einschließlich FSK {userFskLimit} angezeigt.
          </span>
        </div>
      )}

      {/* Internet-Aktualisierungsleiste */}
      <div className="p-4 bg-[#121722] border border-slate-800/80 rounded-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Globe className="w-4 h-4 text-amber-400 shrink-0" />
            <h2 className="font-display text-sm font-semibold text-white">
              Live-Filmstarts für Deutschland (DE) &amp; Österreich (AT)
            </h2>
            <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[11px] text-emerald-300 font-medium">
              {getFetchMethodLabel(fetchMethod)}
            </span>
            <span className="px-2 py-0.5 rounded bg-amber-400/10 border border-amber-400/30 text-[11px] text-amber-300 font-medium tabular-nums">
              Vorschau 120 Tage ({formatDeDate(todayIso)} – {formatDeDate(horizonEndIso)})
            </span>
          </div>
          <p className="text-xs text-slate-400 tabular-nums">
            {lastFetchedAt
              ? `Zuletzt aus dem Internet aktualisiert: ${new Date(lastFetchedAt).toLocaleString('de-DE')}`
              : 'Noch keine Live-Abfrage durchgeführt.'}
            {sources.length > 0 && (
              <>
                {' · '}
                <button
                  type="button"
                  onClick={() => setShowSources((s) => !s)}
                  className="text-amber-400 hover:text-amber-300 underline underline-offset-2"
                >
                  {sources.length} Internet-Quellen {showSources ? 'ausblenden' : 'anzeigen'}
                </button>
              </>
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void onRefreshFromInternet()}
          disabled={refreshing}
          className="px-4 py-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 text-xs font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          <span>{refreshing ? 'Lade aus dem Internet...' : 'Aus dem Internet aktualisieren'}</span>
        </button>
      </div>

      {showSources && sources.length > 0 && (
        <div className="p-4 bg-[#0F141E] border border-slate-800/80 rounded-xl space-y-2">
          <p className="text-xs font-semibold text-slate-200">
            Verwendete Internet-Quellen für Deutschland &amp; Österreich
          </p>
          <div className="flex flex-wrap gap-2">
            {sources.map((src, idx) => (
              <a
                key={`${src.uri}-${idx}`}
                href={src.uri}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-lg bg-[#121722] hover:bg-slate-800 border border-slate-700/80 text-xs text-slate-200 hover:text-amber-300 flex items-center gap-1.5 transition-colors"
              >
                <ExternalLink className="w-3 h-3 text-amber-400 shrink-0" />
                <span className="truncate max-w-[260px]">{src.title}</span>
              </a>
            ))}
          </div>
        </div>
      )}

      {Boolean(loadError) && (
        <AppErrorBanner
          compact={releases.length > 0}
          error={loadError}
          contextLabel="Filmstarts"
          onRetry={onRetryLoad ?? onRefreshFromInternet}
          retrying={retryingLoad || refreshing}
          autoRetryStatus={autoRetryStatus}
          onReauth={onReauth}
        />
      )}

      {fetchWarning && !loadError && (
        <div
          role="alert"
          className="px-4 py-3 rounded-xl bg-amber-500/10 border border-amber-400/40 text-xs text-amber-200"
        >
          Hinweis beim Internet-Abruf: {fetchWarning}
        </div>
      )}

      {/* KPI-Karten */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 bg-[#121722] border border-slate-800/80 rounded-xl">
          <p className="text-xs text-slate-400">Filmstarts (DE &amp; AT)</p>
          <p className="font-display text-2xl font-bold text-white tabular-nums mt-1">
            {stats.total}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            DE: {stats.deCount} · AT: {stats.atCount}
          </p>
        </div>

        <div className="p-4 bg-[#121722] border border-slate-800/80 rounded-xl">
          <p className="text-xs text-slate-400">Bereits auf deinem NAS</p>
          <p className="font-display text-2xl font-bold text-emerald-400 tabular-nums mt-1">
            {stats.onNasCount}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Direkt abspielbar</p>
        </div>

        <div className="p-4 bg-[#121722] border border-slate-800/80 rounded-xl">
          <p className="text-xs text-slate-400">Als Favorit markiert</p>
          <p className="font-display text-2xl font-bold text-amber-400 tabular-nums mt-1">
            {stats.favCount}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Start-Benachrichtigung aktiv</p>
        </div>

        <div className="p-4 bg-[#121722] border border-slate-800/80 rounded-xl">
          <p className="text-xs text-slate-400">Bereits gestartet</p>
          <p className="font-display text-2xl font-bold text-white tabular-nums mt-1">
            {stats.releasedCount}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Kino oder Streaming aktiv</p>
        </div>
      </div>

      {/* Filter- & Suchleiste */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#121722] border border-slate-800/80 rounded-lg w-fit">
          {(
            [
              { id: 'all', label: 'Alle (DE & AT)' },
              { id: 'de', label: 'Deutschland (DE)' },
              { id: 'at', label: 'Österreich (AT)' },
              { id: 'nas', label: 'Auf dem NAS' },
              { id: 'favorites', label: 'Favoriten' },
              { id: 'released', label: 'Jetzt gestartet' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === item.id
                  ? 'bg-amber-400 text-slate-950 font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            aria-pressed={onlyFavorites}
            onClick={() => setOnlyFavorites((prev) => !prev)}
            className={`px-3 py-2 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              onlyFavorites
                ? 'bg-amber-400/15 border-amber-400/60 text-amber-300'
                : 'bg-[#121722] border-slate-800/80 text-slate-300 hover:border-slate-700 hover:text-white'
            }`}
          >
            <Star
              className={`w-3.5 h-3.5 ${
                onlyFavorites ? 'fill-amber-400 text-amber-400' : 'text-amber-400'
              }`}
            />
            <span>Nur Favoriten</span>
            <span className="tabular-nums opacity-80">({stats.favCount})</span>
          </button>

          <div className="relative flex-1 sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Titel, Genre, Regie suchen..."
              className="w-full bg-[#121722] border border-slate-800/80 rounded-lg pl-8 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-400">
            <span>Zeitraum:</span>
            <select
              value={horizonFilter}
              onChange={(e) => setHorizonFilter(e.target.value as HorizonFilter)}
              className="bg-[#121722] border border-slate-800/80 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
            >
              <option value="all">Alle (nächste 120 Tage)</option>
              <option value="next2w">Diese &amp; nächste Woche (bis 14 Tage)</option>
              <option value="week3_5">Woche 3 bis 5 (15–35 Tage)</option>
              <option value="month2_4">Tag 36 bis 120 (Monat 2–4)</option>
            </select>
          </label>

          <label className="flex items-center gap-2 text-xs text-slate-400">
            <span>Format:</span>
            <select
              value={channelFilter}
              onChange={(e) => setChannelFilter(e.target.value as ChannelFilter)}
              className="bg-[#121722] border border-slate-800/80 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
            >
              <option value="Alle">Alle (Kino &amp; Streaming)</option>
              <option value="Kino">Kino</option>
              <option value="Streaming">Streaming</option>
              <option value="Kino & Streaming">Kino &amp; Streaming</option>
            </select>
          </label>
        </div>
      </div>

      {/* Ladezustand oder leere Ansicht */}
      {(loading || refreshing) && releases.length === 0 ? (
        <AppSkeleton variant="list" count={4} reduceMotion={reduceMotion} />
      ) : filtered.length === 0 ? (
        <div className="p-8 bg-[#121722] border border-slate-800/80 rounded-xl text-center space-y-2">
          <Clapperboard className="w-6 h-6 text-slate-400 mx-auto" />
          <p className="text-sm font-medium text-white">
            Keine Filmstarts für den gewählten Filter gefunden.
          </p>
          <p className="text-xs text-slate-400">
            Passe den Filter an oder lade aktuelle Kinostarts über „Aus dem Internet aktualisieren“.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((rel) => {
            const isBusy = busyId === rel.id;
            const poster = rel.posterUrl || getFallbackCover(rel);
            const hasPlot = !isGenericFilmStartSynopsis(rel.synopsis);
            const cachedTrailer = trailersCacheById[rel.id];
            const hasKnownTrailer = Boolean(
              rel.trailerKey ||
                rel.trailerVideoUrl ||
                (cachedTrailer && (cachedTrailer.trailers.length > 0 || cachedTrailer.directVideoUrl))
            );
            const knownNoTrailer = Boolean(cachedTrailer?.checked && !hasKnownTrailer);
            return (
              <article
                key={rel.id}
                className="bg-[#121722] border border-slate-800/80 hover:border-slate-700 rounded-xl p-4 flex gap-4 transition-colors"
              >
                {/* Poster */}
                <button
                  type="button"
                  onClick={() => setSelectedFilmId(rel.id)}
                  className="w-24 h-36 rounded-lg overflow-hidden border border-slate-800 shrink-0 bg-[#0B0E14] relative group text-left"
                  title="Details zum Filmstart öffnen"
                >
                  <img
                    src={poster}
                    alt={`Filmplakat von ${rel.title}`}
                    referrerPolicy="no-referrer"
                    loading="eager"
                    decoding="async"
                    onLoad={handleRetainedCoverLoad}
                    onError={(e) => {
                      if (e.currentTarget.dataset.coverFallbackApplied === '2') return;
                      const fallback = getFallbackCover(rel);
                      if (
                        e.currentTarget.dataset.coverFallbackApplied !== '1' &&
                        fallback &&
                        e.currentTarget.src !== fallback
                      ) {
                        e.currentTarget.dataset.coverFallbackApplied = '1';
                        e.currentTarget.src = fallback;
                      } else {
                        e.currentTarget.dataset.coverFallbackApplied = '2';
                        e.currentTarget.src = MISSING_MEDIA_COVER_URL;
                      }
                    }}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                </button>

                {/* Inhalt */}
                <div className="flex-1 min-w-0 flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    {/* Badges oben: Region, Startstatus & NAS-Status */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded bg-slate-800/90 border border-slate-700 text-[11px] font-medium text-slate-200">
                        {getRegionLabel(rel.region)}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-[#0B0E14] border border-slate-800 text-[11px] text-amber-300">
                        {rel.channel}
                      </span>
                      {rel.isReleasedNow ? (
                        <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-[11px] text-emerald-300 font-medium">
                          Gestartet
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-amber-400/10 border border-amber-400/30 text-[11px] text-amber-300">
                          Demnächst
                        </span>
                      )}
                      {rel.nasMatch.availableOnNas ? (
                        <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/50 text-[11px] font-semibold text-emerald-200 flex items-center gap-1">
                          <HardDrive className="w-3 h-3 text-emerald-300" />
                          <span>Auf NAS verfügbar</span>
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-slate-900/90 border border-slate-800 text-[11px] text-slate-400 flex items-center gap-1">
                          <HardDrive className="w-3 h-3 text-slate-500" />
                          <span>Nicht auf dem NAS</span>
                        </span>
                      )}
                    </div>

                    {/* Titel */}
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedFilmId(rel.id)}
                        className="font-display text-base font-semibold text-white hover:text-amber-300 text-left leading-snug transition-colors"
                      >
                        {rel.title}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedFilmId(rel.id)}
                        aria-label={`Details zu ${rel.title}`}
                        className="p-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-white shrink-0"
                      >
                        <Info className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Startdatum DE / AT & Genre */}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400 tabular-nums">
                      <span className="flex items-center gap-1 text-slate-200">
                        <Calendar className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        {rel.releaseDateDE && rel.releaseDateAT ? (
                          <span>
                            DE: {formatDeDate(rel.releaseDateDE)} · AT:{' '}
                            {formatDeDate(rel.releaseDateAT)}
                          </span>
                        ) : (
                          <span>Start: {formatDeDate(rel.releaseDate)}</span>
                        )}
                      </span>
                      <span className="truncate">{rel.genre}</span>
                    </div>

                    {hasPlot ? (
                      <p className="text-xs text-slate-300 line-clamp-3 leading-relaxed">
                        <span className="text-slate-400 font-medium">Handlung: </span>
                        {rel.synopsis}
                      </p>
                    ) : (
                      <p className="text-[11px] text-slate-400 truncate">
                        {rel.providerOrDistributor}
                        {rel.director ? ` · Regie: ${rel.director}` : ''}
                      </p>
                    )}
                  </div>

                  {/* Aktionen: Favorit + Trailer + Benachrichtigung + NAS-Wiedergabe */}
                  <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-800/70">
                    {rel.favorite.isFavorite ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void handleAction(rel.id, () => onToggleFavorite(rel.title, 'unpin'))
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-amber-400 text-slate-950 text-xs font-semibold flex items-center gap-1.5 hover:bg-amber-300 transition-colors"
                      >
                        <Star className="w-3.5 h-3.5 fill-current" />
                        <span>Favorit · Benachrichtigung an</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void handleAction(rel.id, () => onToggleFavorite(rel.title, 'pin'))
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition-colors"
                      >
                        <Star className="w-3.5 h-3.5 text-amber-400" />
                        <span>Als Favorit markieren</span>
                      </button>
                    )}

                    {!knownNoTrailer && (
                      <button
                        type="button"
                        onClick={() => void handleOpenFilmTrailer(rel)}
                        title={
                          hasKnownTrailer
                            ? `Trailer zu ${rel.title} abspielen`
                            : `Trailer für ${rel.title} suchen & abspielen`
                        }
                        className={`px-2.5 py-1.5 rounded-lg border text-xs flex items-center gap-1.5 transition-colors ${
                          hasKnownTrailer
                            ? 'bg-amber-400/15 hover:bg-amber-400/25 border-amber-400/50 text-amber-200 font-medium'
                            : 'bg-[#0B0E14] hover:bg-slate-800 border-slate-700 text-slate-200 hover:text-amber-300'
                        }`}
                      >
                        <PlayCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span>{hasKnownTrailer ? 'Trailer ansehen' : 'Trailer'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void handleAction(rel.id, () => onSimulateReleaseNow(rel.id))
                      }
                      title="Startbenachrichtigung sofort prüfen & auslösen"
                      className="px-2.5 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-800 text-xs text-slate-300 hover:text-amber-300 flex items-center gap-1.5 transition-colors"
                    >
                      <BellRing className="w-3.5 h-3.5 text-amber-400" />
                      <span>Start benachrichtigen</span>
                    </button>

                    {rel.nasMatch.availableOnNas && rel.nasMatch.nasMediaId && (
                      <button
                        type="button"
                        onClick={() => onPlayNasMediaId(rel.nasMatch.nasMediaId!)}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-xs font-semibold text-emerald-200 flex items-center gap-1.5 transition-colors ml-auto"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Auf NAS abspielen</span>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Detail-Modal */}
      {selectedFilm && (
        <div
          className={infoCardLayout.overlayClass}
          role="dialog"
          aria-modal="true"
          aria-labelledby="filmstart-detail-title"
          onClick={() => setSelectedFilmId(null)}
        >
          <div
            className={infoCardLayout.dialogClass}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-800/80 bg-[#0F141E] flex items-center justify-between gap-4 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <Film className="w-4 h-4 text-amber-400 shrink-0" />
                <h3
                  id="filmstart-detail-title"
                  className="font-display text-base sm:text-lg font-semibold text-white truncate"
                >
                  {selectedFilm.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedFilmId(null)}
                aria-label="Details schließen"
                className="p-2 rounded-lg bg-[#0B0E14] border border-slate-800 text-slate-400 hover:text-white shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 sm:p-6 flex-1 min-h-0 min-w-0 overflow-y-auto overflow-x-hidden overscroll-contain space-y-5">
              <div className={`${infoCardLayout.rowClass} gap-4 sm:gap-5`}>
                <div className={infoCardLayout.coverWrapUnpaddedClass}>
                  <img
                    src={selectedFilm.posterUrl || getFallbackCover(selectedFilm)}
                    alt={`Poster von ${selectedFilm.title}`}
                    referrerPolicy="no-referrer"
                    loading="eager"
                    decoding="async"
                    onLoad={handleRetainedCoverLoad}
                    onError={(e) => {
                      if (e.currentTarget.dataset.coverFallbackApplied === '2') return;
                      const fallback = getFallbackCover(selectedFilm);
                      if (
                        e.currentTarget.dataset.coverFallbackApplied !== '1' &&
                        fallback &&
                        e.currentTarget.src !== fallback
                      ) {
                        e.currentTarget.dataset.coverFallbackApplied = '1';
                        e.currentTarget.src = fallback;
                      } else {
                        e.currentTarget.dataset.coverFallbackApplied = '2';
                        e.currentTarget.src = MISSING_MEDIA_COVER_URL;
                      }
                    }}
                    className={infoCardLayout.coverImageClass}
                  />
                </div>

                <div className="flex-1 min-w-0 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="px-2.5 py-1 rounded bg-slate-800 text-slate-200 font-medium">
                      {getRegionLabel(selectedFilm.region)}
                    </span>
                    <span className="px-2.5 py-1 rounded bg-[#0B0E14] border border-slate-800 text-amber-300 max-w-full break-words">
                      {selectedFilm.channel} · {selectedFilm.providerOrDistributor}
                    </span>
                    {typeof selectedFilm.fsk === 'number' && (
                      <span className="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-slate-300 tabular-nums">
                        FSK {selectedFilm.fsk}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 min-w-0">
                    <div className="p-3 rounded-xl bg-[#0B0E14] border border-slate-800/80 min-w-0 overflow-hidden">
                      <p className="text-slate-400">Startdatum Deutschland (DE)</p>
                      <p className="text-sm font-semibold text-white tabular-nums mt-0.5 break-words">
                        {selectedFilm.releaseDateDE
                          ? formatDeDate(selectedFilm.releaseDateDE)
                          : selectedFilm.region === 'AT'
                            ? 'Nur AT-Termin gemeldet'
                            : formatDeDate(selectedFilm.releaseDate)}
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-[#0B0E14] border border-slate-800/80 min-w-0 overflow-hidden">
                      <p className="text-slate-400">Startdatum Österreich (AT)</p>
                      <p className="text-sm font-semibold text-white tabular-nums mt-0.5 break-words">
                        {selectedFilm.releaseDateAT
                          ? formatDeDate(selectedFilm.releaseDateAT)
                          : selectedFilm.region === 'DE'
                            ? 'Noch kein AT-Termin gemeldet'
                            : formatDeDate(selectedFilm.releaseDate)}
                      </p>
                    </div>
                  </div>

                  {/* NAS-Verfügbarkeit Box */}
                  <div
                    className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      selectedFilm.nasMatch.availableOnNas
                        ? 'bg-emerald-500/10 border-emerald-500/40'
                        : 'bg-[#0B0E14] border-slate-800/80'
                    }`}
                  >
                    <div className="space-y-0.5 min-w-0">
                      <p
                        className={`font-semibold flex items-center gap-1.5 ${
                          selectedFilm.nasMatch.availableOnNas
                            ? 'text-emerald-300'
                            : 'text-slate-300'
                        }`}
                      >
                        {selectedFilm.nasMatch.availableOnNas ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : (
                          <HardDrive className="w-4 h-4 text-slate-500 shrink-0" />
                        )}
                        <span>{selectedFilm.nasMatch.statusLabel}</span>
                      </p>
                      {selectedFilm.nasMatch.nasPath && (
                        <p className="text-[11px] font-mono text-slate-300 truncate">
                          {selectedFilm.nasMatch.nasPath}
                        </p>
                      )}
                    </div>
                    {selectedFilm.nasMatch.availableOnNas &&
                      selectedFilm.nasMatch.nasMediaId && (
                        <button
                          type="button"
                          onClick={() => {
                            const id = selectedFilm.nasMatch.nasMediaId!;
                            setSelectedFilmId(null);
                            onPlayNasMediaId(id);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold flex items-center gap-1.5 shrink-0"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>Jetzt abspielen</span>
                        </button>
                      )}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5 min-w-0">
                <p className="text-xs font-semibold text-slate-300">Handlung &amp; Infos</p>
                {!isGenericFilmStartSynopsis(selectedFilm.synopsis) ? (
                  <p className="text-sm text-slate-200 leading-relaxed break-words [overflow-wrap:anywhere]">
                    {selectedFilm.synopsis}
                  </p>
                ) : detailEnrichLoading ? (
                  <AppSkeleton variant="row" reduceMotion={reduceMotion} />
                ) : (
                  <p className="text-xs text-slate-400 italic">
                    Für diesen Filmstart liegt aktuell noch keine Handlung vor.
                  </p>
                )}
                <p className="text-xs text-slate-400 break-words">Genre: {selectedFilm.genre}</p>
                {selectedFilm.director && (
                  <p className="text-xs text-slate-400 break-words">Regie: {selectedFilm.director}</p>
                )}
              </div>

              {selectedFilm.cast.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-amber-400" />
                    <span>Besetzung</span>
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedFilm.cast.map((actor) => (
                      <span
                        key={actor}
                        className="px-2.5 py-1 rounded-md bg-[#0B0E14] border border-slate-800 text-xs text-slate-200"
                      >
                        {actor}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-4 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {(() => {
                    const cachedTr = trailersCacheById[selectedFilm.id];
                    const hasTrailerAvail = Boolean(
                      selectedFilm.trailerKey ||
                        selectedFilm.trailerVideoUrl ||
                        (cachedTr && (cachedTr.trailers.length > 0 || cachedTr.directVideoUrl))
                    );
                    const noTrailerFound = Boolean(cachedTr?.checked && !hasTrailerAvail);
                    return (
                      <button
                        type="button"
                        disabled={noTrailerFound && !detailEnrichLoading}
                        onClick={() => void handleOpenFilmTrailer(selectedFilm)}
                        className={`px-3.5 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                          noTrailerFound
                            ? 'bg-[#0B0E14] border-slate-800 text-slate-500 cursor-not-allowed'
                            : 'bg-amber-400/15 hover:bg-amber-400/25 border-amber-400/60 text-amber-200'
                        }`}
                      >
                        {detailEnrichLoading && !cachedTr?.checked ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
                        ) : (
                          <PlayCircle className="w-3.5 h-3.5 text-amber-400" />
                        )}
                        <span>
                          {noTrailerFound
                            ? 'Kein Trailer verfügbar'
                            : 'Trailer ansehen'}
                        </span>
                      </button>
                    );
                  })()}

                  {selectedFilm.favorite.isFavorite ? (
                    <button
                      type="button"
                      onClick={() =>
                        void handleAction(selectedFilm.id, () =>
                          onToggleFavorite(selectedFilm.title, 'unpin')
                        )
                      }
                      className="px-3.5 py-2 rounded-lg bg-amber-400 text-slate-950 text-xs font-semibold flex items-center gap-1.5"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Favorit entfernen</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        void handleAction(selectedFilm.id, () =>
                          onToggleFavorite(selectedFilm.title, 'pin')
                        )
                      }
                      className="px-3.5 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold flex items-center gap-1.5"
                    >
                      <Star className="w-3.5 h-3.5" />
                      <span>Als Favorit markieren</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      void handleAction(selectedFilm.id, () =>
                        onToggleFavorite(selectedFilm.title, 'mute')
                      )
                    }
                    className="px-3 py-2 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-xs text-slate-300 flex items-center gap-1.5"
                  >
                    <VolumeX className="w-3.5 h-3.5" />
                    <span>Stummschalten</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      void handleAction(selectedFilm.id, () =>
                        onSimulateReleaseNow(selectedFilm.id)
                      )
                    }
                    className="px-3 py-2 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-xs text-amber-300 flex items-center gap-1.5"
                  >
                    <BellRing className="w-3.5 h-3.5" />
                    <span>Start-Benachrichtigung auslösen</span>
                  </button>
                </div>

                {selectedFilm.sourceUrl && (
                  <a
                    href={selectedFilm.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-amber-400 hover:text-amber-300 flex items-center gap-1"
                  >
                    <span>Quelle ({selectedFilm.sourceLabel || 'Web'})</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Trailer-Modal */}
      {trailerModalFilm && (
        <div
          className="fixed inset-0 z-[130] bg-black/85 backdrop-blur-sm flex items-center justify-center pl-[calc(0.5rem+var(--app-safe-left,0px))] pr-[calc(0.5rem+var(--app-safe-right,0px))] sm:pl-[calc(1rem+var(--app-safe-left,0px))] sm:pr-[calc(1rem+var(--app-safe-right,0px))] pt-[calc(0.5rem+var(--app-top-clearance,0px))] pb-[calc(0.5rem+var(--app-bottom-clearance,0px))] overflow-hidden"
          onClick={() => setTrailerModalFilm(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="filmstart-trailer-dialog-title"
            className="w-full max-w-[min(58rem,calc(min(100vw,var(--app-vw,100vw))-1rem-var(--app-safe-left,0px)-var(--app-safe-right,0px)))] max-h-[calc(min(100dvh,var(--app-vh,100dvh))-1rem-var(--app-top-clearance,0px)-var(--app-bottom-clearance,0px))] bg-[#121722] border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col box-border"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shrink-0 px-4 sm:px-5 py-3.5 border-b border-slate-800/80 bg-[#0F141E] flex items-center justify-between gap-3">
              <div className="min-w-0 flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-amber-400/15 border border-amber-400/40 text-amber-400 flex items-center justify-center shrink-0">
                  <PlayCircle className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-amber-300 truncate">
                    Filmstart-Trailer
                    {trailerList[activeTrailerIdx]
                      ? ` · ${trailerList[activeTrailerIdx].language} · ${trailerList[activeTrailerIdx].type}`
                      : directTrailerLabel
                        ? ` · ${directTrailerLabel}`
                        : ''}
                  </p>
                  <h4
                    id="filmstart-trailer-dialog-title"
                    className="font-display text-sm sm:text-base font-bold text-white truncate"
                  >
                    {trailerModalFilm.title}
                  </h4>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTrailerModalFilm(null)}
                aria-label="Trailer schließen"
                className="p-2 rounded-lg bg-[#0B0E14] border border-slate-800 text-slate-300 hover:text-white shrink-0 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4">
              {trailerLoading ? (
                <AppSkeleton variant="hero" reduceMotion={reduceMotion} className="aspect-video min-h-0" />
              ) : trailerError ? (
                <div className="aspect-video w-full rounded-xl bg-[#0B0E14] border border-slate-800 p-6 flex flex-col items-center justify-center text-center gap-3">
                  <Film className="w-8 h-8 text-slate-500" />
                  <p className="text-xs sm:text-sm text-slate-300 max-w-md">{trailerError}</p>
                </div>
              ) : (() => {
                const activeTrailer = trailerList[activeTrailerIdx] ?? trailerList[0];
                if (activeTrailer && /^[A-Za-z0-9_-]{6,20}$/.test(activeTrailer.key)) {
                  const safeEmbedSrc = `https://www.youtube-nocookie.com/embed/${activeTrailer.key}?autoplay=1&rel=0&modestbranding=1`;
                  return (
                    <>
                      <div className="aspect-video w-full rounded-xl overflow-hidden bg-black border border-slate-800 shadow-xl">
                        <iframe
                          key={activeTrailer.key}
                          src={safeEmbedSrc}
                          title={`${trailerModalFilm.title} – ${activeTrailer.name}`}
                          allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
                          allowFullScreen
                          referrerPolicy="strict-origin-when-cross-origin"
                          className="w-full h-full border-0"
                        />
                      </div>
                      {trailerList.length > 1 && (
                        <div className="flex flex-wrap items-center gap-2">
                          {trailerList.map((tr, idx) => (
                            <button
                              key={tr.id}
                              type="button"
                              onClick={() => setActiveTrailerIdx(idx)}
                              className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                                idx === activeTrailerIdx
                                  ? 'bg-amber-400 border-amber-300 text-slate-950 font-semibold'
                                  : 'bg-[#0B0E14] border-slate-700 text-slate-300 hover:border-amber-400/60 hover:text-white'
                              }`}
                            >
                              {tr.name} ({tr.language})
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  );
                }

                if (directTrailerVideoUrl && directTrailerVideoUrl.startsWith('https://')) {
                  return (
                    <div className="aspect-video w-full rounded-xl overflow-hidden bg-black border border-slate-800 shadow-xl">
                      <video
                        src={directTrailerVideoUrl}
                        controls
                        autoPlay
                        playsInline
                        className="w-full h-full object-contain"
                      />
                    </div>
                  );
                }

                return (
                  <div className="aspect-video w-full rounded-xl bg-[#0B0E14] border border-slate-800 p-6 flex flex-col items-center justify-center text-center gap-3">
                    <Film className="w-8 h-8 text-slate-500" />
                    <p className="text-xs sm:text-sm text-slate-300 max-w-md">
                      Für „{trailerModalFilm.title}“ wurde aktuell leider kein Trailer gefunden.
                    </p>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
