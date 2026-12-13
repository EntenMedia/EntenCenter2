import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  FileText,
  Film,
  FolderOpen,
  HardDrive,
  Image as ImageIcon,
  Loader2,
  Lock,
  Music,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Tv,
  Video,
} from 'lucide-react';
import {
  DeviceStorageConsentState,
  MediaKind,
  NasMediaItem,
  OfflineDownloadEntry,
  OfflineDownloadProgress,
} from '../types/marcente';
import { formatOfflineBytes, supportsDirectoryPicker } from '../lib/offlineDownloadStore';
import {
  MISSING_MEDIA_COVER_URL,
  resolveEffectiveMediaCoverUrl,
} from '../data/coverAssets';
import { AppSkeleton } from './AppSkeleton';
import { AppErrorBanner } from './AppErrorBanner';

interface DownloadsViewProps {
  downloads: OfflineDownloadEntry[];
  catalogItems: NasMediaItem[];
  progressMap: Record<string, OfflineDownloadProgress>;
  storageConsent: DeviceStorageConsentState;
  storageStatusMessage?: string | null;
  onApproveDeviceStorage: () => void;
  onPickDeviceFolder: () => void;
  onRescanStorage: () => void;
  onRevokeStorageConsent: () => void;
  onPlayEntry: (entry: OfflineDownloadEntry) => void;
  onToggleWatched: (entry: OfflineDownloadEntry, watched: boolean) => void;
  onDeleteEntry: (downloadKey: string) => void;
  onDeleteSeries: (mediaId: string) => void;
  onClearAll: () => void;
  onGoToLibrary: () => void;
  loading?: boolean;
  rescanning?: boolean;
  error?: unknown;
  onRetryError?: () => void;
  retryingError?: boolean;
  onReauth?: () => void;
  reduceMotion?: boolean;
}

type DownloadCategoryFilter = 'all' | MediaKind;
type WatchedFilter = 'all' | 'watched' | 'unwatched';

const CATEGORY_ORDER: MediaKind[] = ['movie', 'series', 'music', 'video', 'image', 'other'];

const CATEGORY_LABELS: Record<DownloadCategoryFilter, string> = {
  all: 'Alle Downloads',
  movie: 'Filme',
  series: 'Serien & Episoden',
  music: 'Audio',
  video: 'Video',
  image: 'Bilder',
  other: 'Dokumente & Sonstiges',
};

function CategoryIcon({ kind, className }: { kind: MediaKind; className?: string }) {
  switch (kind) {
    case 'movie':
      return <Film className={className} />;
    case 'series':
      return <Tv className={className} />;
    case 'music':
      return <Music className={className} />;
    case 'video':
      return <Video className={className} />;
    case 'image':
      return <ImageIcon className={className} />;
    case 'other':
    default:
      return <FileText className={className} />;
  }
}

export function isOfflineEntryWatched(
  entry: OfflineDownloadEntry,
  catalogById: Map<string, NasMediaItem>
): boolean {
  const liveItem = catalogById.get(entry.mediaId);
  if (entry.kind === 'series' && entry.episode) {
    const liveEpisode = liveItem?.episodes?.find(
      (ep) =>
        ep.season === entry.episode?.season && ep.episode === entry.episode?.episode
    );
    if (liveEpisode) return Boolean(liveEpisode.watched);
    const snapEpisode = entry.mediaSnapshot.episodes?.find(
      (ep) =>
        ep.season === entry.episode?.season && ep.episode === entry.episode?.episode
    );
    if (snapEpisode) return Boolean(snapEpisode.watched);
    return Boolean(entry.episode.watched);
  }

  const target = liveItem ?? entry.mediaSnapshot;
  const duration = Math.max(1, target.totalDurationMinutes || entry.totalDurationMinutes || 1);
  return (
    Boolean(target.lastWatchedAt) ||
    Boolean(target.watchedWithoutDate) ||
    (target.watchedMinutes > 0 && target.watchedMinutes >= Math.max(1, duration - 2))
  );
}

export const DownloadsView: React.FC<DownloadsViewProps> = ({
  downloads,
  catalogItems,
  progressMap,
  storageConsent,
  storageStatusMessage,
  onApproveDeviceStorage,
  onPickDeviceFolder,
  onRescanStorage,
  onRevokeStorageConsent,
  onPlayEntry,
  onToggleWatched,
  onDeleteEntry,
  onDeleteSeries,
  onClearAll,
  onGoToLibrary,
  loading = false,
  rescanning = false,
  error = null,
  onRetryError,
  retryingError = false,
  onReauth,
  reduceMotion = false,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<DownloadCategoryFilter>('all');
  const [watchedFilter, setWatchedFilter] = useState<WatchedFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const canPickFolder = useMemo(() => supportsDirectoryPicker(), []);

  const catalogById = useMemo(() => {
    const map = new Map<string, NasMediaItem>();
    for (const item of catalogItems) {
      map.set(item.id, item);
    }
    return map;
  }, [catalogItems]);

  const watchedByKey = useMemo(() => {
    const map = new Map<string, boolean>();
    for (const entry of downloads) {
      map.set(entry.downloadKey, isOfflineEntryWatched(entry, catalogById));
    }
    return map;
  }, [downloads, catalogById]);

  const watchedSummary = useMemo(() => {
    let watched = 0;
    let unwatched = 0;
    for (const entry of downloads) {
      if (watchedByKey.get(entry.downloadKey)) watched += 1;
      else unwatched += 1;
    }
    return { watched, unwatched };
  }, [downloads, watchedByKey]);

  const activeDownloads = useMemo(
    () => Object.values(progressMap).filter((p) => p.status === 'downloading'),
    [progressMap]
  );

  const totalBytes = useMemo(
    () => downloads.reduce((sum, entry) => sum + (entry.byteSize > 0 ? entry.byteSize : 0), 0),
    [downloads]
  );

  const totalSeriesEpisodes = useMemo(
    () => downloads.filter((entry) => entry.kind === 'series').length,
    [downloads]
  );

  const countsByCategory = useMemo(() => {
    const counts: Record<DownloadCategoryFilter, number> = {
      all: downloads.length,
      movie: 0,
      series: 0,
      music: 0,
      video: 0,
      image: 0,
      other: 0,
    };
    for (const item of downloads) {
      counts[item.kind] = (counts[item.kind] ?? 0) + 1;
    }
    return counts;
  }, [downloads]);

  const filteredDownloads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return downloads.filter((entry) => {
      if (selectedCategory !== 'all' && entry.kind !== selectedCategory) return false;
      const entryWatched = watchedByKey.get(entry.downloadKey) ?? false;
      if (watchedFilter === 'watched' && !entryWatched) return false;
      if (watchedFilter === 'unwatched' && entryWatched) return false;
      if (!q) return true;
      const haystack = [
        entry.title,
        entry.genre,
        entry.fileName,
        entry.nasPath,
        entry.episode?.title,
        entry.episode
          ? `S${String(entry.episode.season).padStart(2, '0')}E${String(
              entry.episode.episode
            ).padStart(2, '0')}`
          : '',
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [downloads, selectedCategory, watchedFilter, watchedByKey, searchQuery]);

  const visibleCategories = useMemo(() => {
    if (selectedCategory !== 'all') {
      return [selectedCategory];
    }
    return CATEGORY_ORDER.filter((kind) =>
      filteredDownloads.some((entry) => entry.kind === kind)
    );
  }, [selectedCategory, filteredDownloads]);

  const seriesGroups = useMemo(() => {
    const seriesEntries = filteredDownloads.filter((entry) => entry.kind === 'series');
    const grouped = new Map<
      string,
      {
        mediaId: string;
        title: string;
        coverUrl: string;
        year: number;
        genre: string;
        totalBytes: number;
        episodes: OfflineDownloadEntry[];
      }
    >();

    for (const entry of seriesEntries) {
      const existing = grouped.get(entry.mediaId);
      if (existing) {
        existing.episodes.push(entry);
        existing.totalBytes += entry.byteSize > 0 ? entry.byteSize : 0;
      } else {
        grouped.set(entry.mediaId, {
          mediaId: entry.mediaId,
          title: entry.title,
          coverUrl: entry.mediaSnapshot.coverUrl || entry.coverUrl,
          year: entry.year,
          genre: entry.genre,
          totalBytes: entry.byteSize > 0 ? entry.byteSize : 0,
          episodes: [entry],
        });
      }
    }

    return Array.from(grouped.values())
      .map((group) => ({
        ...group,
        episodes: [...group.episodes].sort((a, b) => {
          const sDiff = (a.episode?.season ?? 0) - (b.episode?.season ?? 0);
          if (sDiff !== 0) return sDiff;
          return (a.episode?.episode ?? 0) - (b.episode?.episode ?? 0);
        }),
      }))
      .sort((a, b) => a.title.localeCompare(b.title, 'de'));
  }, [filteredDownloads]);

  return (
    <div className="space-y-6">
      {/* Kopfzeile & Gerätespeicher-Übersicht */}
      <section className="rounded-2xl bg-[#121722] border border-slate-800/90 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-400/15 border border-amber-400/40 text-amber-400 flex items-center justify-center shrink-0">
                <Download className="w-4 h-4" />
              </div>
              <div>
                <h2 className="font-display text-lg font-semibold text-white">
                  Enten Download · Offline-Medien auf diesem Gerät
                </h2>
                <p className="text-xs text-slate-400 tabular-nums">
                  {downloads.length} {downloads.length === 1 ? 'Datei' : 'Dateien'} gespeichert
                  {totalSeriesEpisodes > 0 ? ` · davon ${totalSeriesEpisodes} Serien-Folgen` : ''}
                  {' · '}Belegter Speicher: {formatOfflineBytes(totalBytes)}
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Legende: Gesehen (grünes Auge) / Ungesehen (graues Auge) */}
            {storageConsent.granted && downloads.length > 0 && (
              <div className="flex items-center gap-3 px-3 py-1.5 rounded-lg bg-[#0B0E14] border border-slate-800 text-xs">
                <span className="inline-flex items-center gap-1.5 text-emerald-300 tabular-nums">
                  <Eye className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{watchedSummary.watched} gesehen</span>
                </span>
                <span className="text-slate-600">·</span>
                <span className="inline-flex items-center gap-1.5 text-slate-400 tabular-nums">
                  <Eye className="w-3.5 h-3.5 text-slate-400" />
                  <span>{watchedSummary.unwatched} ungesehen</span>
                </span>
              </div>
            )}

            {storageConsent.granted && downloads.length > 0 && !confirmClearAll && (
              <button
                type="button"
                onClick={() => setConfirmClearAll(true)}
                className="px-3.5 py-2 rounded-lg bg-[#0B0E14] hover:bg-rose-950/60 border border-slate-700 hover:border-rose-500/50 text-xs font-medium text-slate-200 hover:text-rose-200 flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                <span>Alle Downloads löschen</span>
              </button>
            )}
            {confirmClearAll && (
              <div className="flex flex-wrap items-center gap-2 bg-rose-950/40 border border-rose-700/60 rounded-xl px-3 py-1.5">
                <span className="text-xs text-rose-200">
                  Alle Offline-Dateien wirklich entfernen?
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmClearAll(false);
                    onClearAll();
                  }}
                  className="px-2.5 py-1 rounded-md bg-rose-500 hover:bg-rose-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  Ja, alle löschen
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(false)}
                  className="px-2.5 py-1 rounded-md bg-[#0B0E14] border border-slate-700 text-slate-300 hover:text-white text-xs font-medium transition-colors whitespace-nowrap"
                >
                  Abbrechen
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Statuszeile für Gerätezugriff & Speicherort */}
        {storageConsent.granted && (
          <div className="rounded-xl bg-[#0B0E14] border border-emerald-500/30 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-medium text-emerald-200 truncate">
                  Gerätezugriff genehmigt · Speicherort: {storageConsent.folderLabel}
                </p>
                {storageStatusMessage && (
                  <p className="text-[11px] text-slate-400 truncate">{storageStatusMessage}</p>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {canPickFolder && (
                <button
                  type="button"
                  onClick={onPickDeviceFolder}
                  className="px-2.5 py-1.5 rounded-lg bg-[#121722] hover:bg-slate-800 border border-slate-700 text-xs text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-amber-400" />
                  <span>Speicherort ändern</span>
                </button>
              )}
              <button
                type="button"
                onClick={onRescanStorage}
                className="px-2.5 py-1.5 rounded-lg bg-[#121722] hover:bg-slate-800 border border-slate-700 text-xs text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5 text-sky-400" />
                <span>Speicherort prüfen</span>
              </button>
              <button
                type="button"
                onClick={onRevokeStorageConsent}
                className="px-2.5 py-1.5 rounded-lg bg-[#121722] hover:bg-rose-950/60 border border-slate-700 hover:border-rose-500/40 text-xs text-slate-400 hover:text-rose-200 transition-colors whitespace-nowrap"
              >
                Freigabe widerrufen
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Freigabe-Abfrage für Gerätezugriff (wenn noch nicht genehmigt) */}
      {!storageConsent.granted ? (
        <section className="rounded-2xl bg-[#121722] border border-amber-400/50 p-6 sm:p-8 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-amber-400/15 border border-amber-400/40 text-amber-400 flex items-center justify-center mx-auto">
            <Lock className="w-7 h-7" />
          </div>
          <div className="space-y-2 max-w-xl mx-auto">
            <h3 className="font-display text-base sm:text-lg font-semibold text-white">
              Gerätezugriff für Downloads &amp; Speicherort bestätigen
            </h3>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Damit EntenCenter Filme, Serien, Musik, Bilder und Dokumente offline auf diesem Gerät
              speichern, auf den Speicherort zugreifen und deine heruntergeladenen Dateien hier
              übersichtlich anzeigen und abspielen kann, muss der Gerätezugriff einmalig genehmigt
              werden.
            </p>
            {storageStatusMessage && (
              <p className="text-xs text-amber-300 bg-amber-950/40 border border-amber-500/30 rounded-lg px-3 py-2 inline-block">
                {storageStatusMessage}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={onApproveDeviceStorage}
              className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Zugriff auf Gerät genehmigen</span>
            </button>
            {canPickFolder && (
              <button
                type="button"
                onClick={onPickDeviceFolder}
                className="px-4 py-2.5 rounded-xl bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 hover:border-amber-400/50 text-slate-100 text-xs sm:text-sm font-medium flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <FolderOpen className="w-4 h-4 text-amber-400" />
                <span>Geräte-Ordner auswählen &amp; freigeben</span>
              </button>
            )}
          </div>
        </section>
      ) : (
        <>
          {/* Aktive Downloads */}
          {activeDownloads.length > 0 && (
            <section className="rounded-2xl bg-[#121722] border border-sky-500/40 p-4 space-y-2.5">
              <p className="text-xs font-semibold text-sky-200 flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
                <span className="tabular-nums">
                  Laufende Downloads ({activeDownloads.length})
                </span>
              </p>
              <div className="space-y-2">
                {activeDownloads.map((prog) => (
                  <div
                    key={prog.downloadKey}
                    className="rounded-xl bg-[#0B0E14] border border-slate-800 px-3.5 py-2.5 flex items-center justify-between gap-3"
                  >
                    <span className="text-xs text-slate-100 truncate">{prog.title}</span>
                    <span className="text-xs font-mono text-sky-300 tabular-nums shrink-0">
                      {typeof prog.percent === 'number'
                        ? `${prog.percent}%`
                        : formatOfflineBytes(prog.loadedBytes)}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Suche, Kategorie-Filter & Gesehen-Filter */}
          <div className="space-y-3">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div
                className="flex flex-wrap items-center gap-1.5"
                role="tablist"
                aria-label="Download-Kategorien"
              >
                {(['all', ...CATEGORY_ORDER] as DownloadCategoryFilter[]).map((category) => {
                  const count = countsByCategory[category] ?? 0;
                  const active = selectedCategory === category;
                  return (
                    <button
                      key={category}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSelectedCategory(category)}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap tabular-nums ${
                        active
                          ? 'bg-amber-400 border-amber-400 text-slate-950 font-semibold'
                          : 'bg-[#121722] border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white'
                      }`}
                    >
                      <span>{CATEGORY_LABELS[category]}</span>
                      <span className={active ? 'text-slate-900/80' : 'text-slate-500'}>
                        ({count})
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 bg-[#121722] border border-slate-800 rounded-lg p-1">
                  <button
                    type="button"
                    onClick={() => setWatchedFilter('all')}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                      watchedFilter === 'all'
                        ? 'bg-amber-400 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Alle
                  </button>
                  <button
                    type="button"
                    onClick={() => setWatchedFilter('watched')}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                      watchedFilter === 'watched'
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : 'text-slate-300 hover:text-emerald-300'
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Gesehen</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setWatchedFilter('unwatched')}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                      watchedFilter === 'unwatched'
                        ? 'bg-slate-800 text-slate-100 border border-slate-600'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5 text-slate-400" />
                    <span>Ungesehen</span>
                  </button>
                </div>

                <div className="relative w-full md:w-64">
                  <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Downloads durchsuchen…"
                    aria-label="Heruntergeladene Inhalte durchsuchen"
                    className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#121722] border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Fehlerhinweis (bereits vorhandene Downloads bleiben sichtbar) */}
          {Boolean(error) && (
            <AppErrorBanner
              compact={downloads.length > 0}
              error={error}
              contextLabel="Offline-Downloads"
              onRetry={onRetryError ?? onRescanStorage}
              retrying={retryingError || rescanning}
              onReauth={onReauth}
            />
          )}

          {/* Ladezustand oder leerer Zustand */}
          {loading || (rescanning && downloads.length === 0) ? (
            <AppSkeleton variant="list" count={4} reduceMotion={reduceMotion} />
          ) : downloads.length === 0 ? (
            <div className="rounded-2xl bg-[#121722] border border-slate-800/80 p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-800/80 border border-slate-700 text-amber-400 flex items-center justify-center mx-auto">
                <HardDrive className="w-6 h-6" />
              </div>
              <h3 className="font-display text-base font-semibold text-white">
                Noch keine Offline-Downloads auf diesem Gerät
              </h3>
              <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
                Öffne in der EntenTheke bei einem Film, einer Serie, Audio, Video, Bild oder einem
                Dokument die Infokarte und wähle „Für offline speichern“, um den Titel hier jederzeit
                im internen Player anzusehen.
              </p>
              <button
                type="button"
                onClick={onGoToLibrary}
                className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold transition-colors"
              >
                Zur EntenTheke
              </button>
            </div>
          ) : filteredDownloads.length === 0 ? (
            <div className="rounded-2xl bg-[#121722] border border-slate-800/80 p-8 text-center text-xs text-slate-400">
              Keine gespeicherten Downloads für diesen Filter gefunden.
            </div>
          ) : (
            <div className="space-y-8">
              {visibleCategories.map((category) => {
                if (category === 'series') {
                  if (seriesGroups.length === 0) return null;
                  return (
                    <section key="series" className="space-y-3">
                      <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-2">
                        <h3 className="font-display text-sm font-semibold text-white flex items-center gap-2">
                          <Tv className="w-4 h-4 text-amber-400" />
                          <span>Serien &amp; Episoden</span>
                        </h3>
                        <span className="text-xs text-slate-400 tabular-nums">
                          {seriesGroups.length}{' '}
                          {seriesGroups.length === 1 ? 'Serie' : 'Serien'} ·{' '}
                          {seriesGroups.reduce((acc, g) => acc + g.episodes.length, 0)} Folgen
                        </span>
                      </div>

                      <div className="space-y-4">
                        {seriesGroups.map((group) => {
                          const groupWatchedCount = group.episodes.filter((ep) =>
                            watchedByKey.get(ep.downloadKey)
                          ).length;
                          const allGroupWatched =
                            group.episodes.length > 0 &&
                            groupWatchedCount === group.episodes.length;
                          return (
                            <div
                              key={group.mediaId}
                              className="rounded-2xl bg-[#121722] border border-slate-800/90 overflow-hidden"
                            >
                              <div className="p-4 bg-[#0F141E] border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
                                <div className="flex items-center gap-3 min-w-0">
                                  <img
                                    src={resolveEffectiveMediaCoverUrl({
                                      id: group.mediaId,
                                      kind: 'series',
                                      coverUrl: group.coverUrl,
                                    })}
                                    alt={group.title}
                                    referrerPolicy="no-referrer"
                                    onError={(e) => {
                                      if (e.currentTarget.dataset.coverFallbackApplied !== '1') {
                                        e.currentTarget.dataset.coverFallbackApplied = '1';
                                        e.currentTarget.src = MISSING_MEDIA_COVER_URL;
                                      }
                                    }}
                                    className="w-11 h-16 rounded-lg object-cover border border-slate-800 shrink-0 bg-slate-900"
                                  />
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2">
                                      <h4 className="font-display text-sm sm:text-base font-semibold text-white truncate">
                                        {group.title}
                                      </h4>
                                      <span
                                        title={
                                          allGroupWatched
                                            ? 'Alle Folgen gesehen'
                                            : `${groupWatchedCount} von ${group.episodes.length} Folgen gesehen`
                                        }
                                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-medium tabular-nums shrink-0 ${
                                          allGroupWatched
                                            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                            : 'bg-slate-800/80 border-slate-700 text-slate-400'
                                        }`}
                                      >
                                        <Eye
                                          className={`w-3.5 h-3.5 ${
                                            allGroupWatched ? 'text-emerald-400' : 'text-slate-400'
                                          }`}
                                        />
                                        <span>
                                          {groupWatchedCount}/{group.episodes.length}
                                        </span>
                                      </span>
                                    </div>
                                    <p className="text-xs text-slate-400 tabular-nums truncate mt-0.5">
                                      {group.year} · {group.genre} · {group.episodes.length}{' '}
                                      {group.episodes.length === 1 ? 'Folge' : 'Folgen'} offline
                                      {group.totalBytes > 0
                                        ? ` · ${formatOfflineBytes(group.totalBytes)}`
                                        : ''}
                                    </p>
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => onDeleteSeries(group.mediaId)}
                                  className="px-3 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-rose-950/70 border border-slate-700 hover:border-rose-500/50 text-xs font-medium text-slate-300 hover:text-rose-200 flex items-center gap-1.5 transition-colors whitespace-nowrap"
                                >
                                  <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                                  <span>Alle Folgen löschen</span>
                                </button>
                              </div>

                              <div className="divide-y divide-slate-800/70">
                                {group.episodes.map((entry) => {
                                  const sCode = `S${String(entry.episode?.season ?? 1).padStart(
                                    2,
                                    '0'
                                  )}E${String(entry.episode?.episode ?? 1).padStart(2, '0')}`;
                                  const isWatched = watchedByKey.get(entry.downloadKey) ?? false;
                                  return (
                                    <div
                                      key={entry.downloadKey}
                                      className="p-3.5 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-900/40 transition-colors"
                                    >
                                      <div className="flex items-center gap-3 min-w-0">
                                        {entry.episode?.screenshotUrl && (
                                          <img
                                            src={entry.episode.screenshotUrl}
                                            alt={`${entry.title} ${sCode}`}
                                            referrerPolicy="no-referrer"
                                            className="w-20 aspect-video rounded-md object-cover border border-slate-800 shrink-0 hidden sm:block bg-slate-900"
                                          />
                                        )}
                                        <div className="min-w-0 space-y-0.5">
                                          <p className="text-xs sm:text-sm font-medium text-white truncate">
                                            <span className="font-mono text-amber-400 mr-2 tabular-nums">
                                              {sCode}
                                            </span>
                                            {entry.episode?.title || entry.title}
                                          </p>
                                          <p className="text-[11px] text-slate-400 truncate tabular-nums">
                                            {entry.totalDurationMinutes} Min.
                                            {entry.byteSize > 0
                                              ? ` · ${formatOfflineBytes(entry.byteSize)}`
                                              : entry.fileSizeLabel
                                                ? ` · ${entry.fileSizeLabel}`
                                                : ''}
                                            {' · '}
                                            {entry.hasMediaBlob
                                              ? 'Mediendatei offline'
                                              : 'Vorschau offline'}
                                          </p>
                                        </div>
                                      </div>

                                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                                        <button
                                          type="button"
                                          onClick={() => onToggleWatched(entry, !isWatched)}
                                          title={
                                            isWatched
                                              ? 'Gesehen (klicken für ungesehen)'
                                              : 'Ungesehen (klicken für gesehen)'
                                          }
                                          aria-label={
                                            isWatched
                                              ? `${entry.title} ${sCode} ist gesehen`
                                              : `${entry.title} ${sCode} ist ungesehen`
                                          }
                                          className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                                            isWatched
                                              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25'
                                              : 'bg-[#0B0E14] border-slate-700 text-slate-400 hover:border-slate-600 hover:text-slate-200'
                                          }`}
                                        >
                                          <Eye
                                            className={`w-4 h-4 ${
                                              isWatched ? 'text-emerald-400' : 'text-slate-400'
                                            }`}
                                          />
                                          <span>{isWatched ? 'Gesehen' : 'Ungesehen'}</span>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => onPlayEntry(entry)}
                                          className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
                                        >
                                          <Play className="w-3.5 h-3.5 fill-current" />
                                          <span>Im Player ansehen</span>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => onDeleteEntry(entry.downloadKey)}
                                          aria-label={`${entry.title} ${sCode} löschen`}
                                          className="px-2.5 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-rose-950/70 border border-slate-700 hover:border-rose-500/50 text-slate-300 hover:text-rose-200 text-xs font-medium flex items-center gap-1 transition-colors whitespace-nowrap"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                          <span>Löschen</span>
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  );
                }

                const itemsInCategory = filteredDownloads.filter((entry) => entry.kind === category);
                if (itemsInCategory.length === 0) return null;

                return (
                  <section key={category} className="space-y-3">
                    <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-2">
                      <h3 className="font-display text-sm font-semibold text-white flex items-center gap-2">
                        <CategoryIcon kind={category} className="w-4 h-4 text-amber-400" />
                        <span>{CATEGORY_LABELS[category]}</span>
                      </h3>
                      <span className="text-xs text-slate-400 tabular-nums">
                        {itemsInCategory.length}{' '}
                        {itemsInCategory.length === 1 ? 'Eintrag' : 'Einträge'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                      {itemsInCategory.map((entry) => {
                        const isWatched = watchedByKey.get(entry.downloadKey) ?? false;
                        return (
                          <article
                            key={entry.downloadKey}
                            className="rounded-2xl bg-[#121722] border border-slate-800/90 p-4 flex flex-col justify-between gap-4 hover:border-slate-700 transition-colors"
                          >
                            <div className="flex gap-3.5 min-w-0">
                              {entry.kind === 'other' ? (
                                <div className="w-14 h-20 rounded-xl bg-[#0B0E14] border border-slate-800 flex items-center justify-center shrink-0 text-amber-400">
                                  <FileText className="w-6 h-6" />
                                </div>
                              ) : (
                                <img
                                  src={resolveEffectiveMediaCoverUrl({
                                    id: entry.mediaId,
                                    kind: entry.kind,
                                    coverUrl: entry.coverUrl,
                                  })}
                                  alt={entry.title}
                                  referrerPolicy="no-referrer"
                                  onError={(e) => {
                                    if (
                                      (entry.kind === 'movie' || entry.kind === 'series') &&
                                      e.currentTarget.dataset.coverFallbackApplied !== '1'
                                    ) {
                                      e.currentTarget.dataset.coverFallbackApplied = '1';
                                      e.currentTarget.src = MISSING_MEDIA_COVER_URL;
                                    }
                                  }}
                                  className="w-14 h-20 rounded-xl object-cover border border-slate-800 shrink-0 bg-slate-900"
                                />
                              )}
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex items-start justify-between gap-2">
                                  <h4 className="font-display text-sm font-semibold text-white line-clamp-2">
                                    {entry.title}
                                  </h4>
                                  <button
                                    type="button"
                                    onClick={() => onToggleWatched(entry, !isWatched)}
                                    title={
                                      isWatched
                                        ? 'Gesehen (klicken für ungesehen)'
                                        : 'Ungesehen (klicken für gesehen)'
                                    }
                                    aria-label={
                                      isWatched
                                        ? `${entry.title} ist gesehen`
                                        : `${entry.title} ist ungesehen`
                                    }
                                    className={`px-2 py-1 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 transition-colors shrink-0 ${
                                      isWatched
                                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25'
                                        : 'bg-[#0B0E14] border-slate-700 text-slate-400 hover:border-slate-600 hover:text-slate-200'
                                    }`}
                                  >
                                    <Eye
                                      className={`w-3.5 h-3.5 ${
                                        isWatched ? 'text-emerald-400' : 'text-slate-400'
                                      }`}
                                    />
                                    <span>{isWatched ? 'Gesehen' : 'Ungesehen'}</span>
                                  </button>
                                </div>
                                <p className="text-[11px] text-slate-400 truncate tabular-nums">
                                  {entry.year} · {entry.genre}
                                  {entry.fileFormat ? ` · ${entry.fileFormat}` : ''}
                                </p>
                                <p className="text-[11px] text-emerald-300 flex items-center gap-1 tabular-nums">
                                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                                  <span>
                                    {entry.hasMediaBlob ? 'Auf Gerät gespeichert' : 'Offline-Vorschau'}
                                    {entry.byteSize > 0
                                      ? ` · ${formatOfflineBytes(entry.byteSize)}`
                                      : entry.fileSizeLabel
                                        ? ` · ${entry.fileSizeLabel}`
                                        : ''}
                                  </span>
                                </p>
                                <p className="text-[10px] font-mono text-slate-500 truncate">
                                  {entry.fileName || entry.nasPath}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/70">
                              <button
                                type="button"
                                onClick={() => onPlayEntry(entry)}
                                className="flex-1 px-3 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                              >
                                <Play className="w-3.5 h-3.5 fill-current" />
                                <span>Im Player ansehen</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteEntry(entry.downloadKey)}
                                aria-label={`${entry.title} löschen`}
                                className="px-3 py-2 rounded-lg bg-[#0B0E14] hover:bg-rose-950/70 border border-slate-700 hover:border-rose-500/50 text-slate-300 hover:text-rose-200 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Löschen</span>
                              </button>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
};
