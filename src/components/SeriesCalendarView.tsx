import React, { useEffect, useMemo, useState } from 'react';
import {
  Star,
  Sparkles,
  VolumeX,
  Check,
  BellRing,
  Tv,
  Calendar,
  Plus,
  X,
  Trash2,
  Users,
  Info,
  Ban,
  CheckCircle2,
  ShieldCheck,
} from 'lucide-react';
import {
  CalendarRelease,
  FSK_LEVELS,
  FskLevel,
  SeriesProductionStatus,
  StreamingProviderDE,
} from '../types/marcente';

export interface ManualSeriesInput {
  title: string;
  season: number;
  episode: number;
  episodeTitle: string;
  releaseDate: string;
  provider: StreamingProviderDE;
  genre: string;
  synopsis?: string;
  cast?: string[];
  pinAsFavorite: boolean;
  seriesStatus?: SeriesProductionStatus;
  fsk?: FskLevel;
}

interface SeriesCalendarViewProps {
  releases: CalendarRelease[];
  userFskLimit?: FskLevel;
  onToggleFavorite: (seriesTitle: string, action: 'pin' | 'mute' | 'auto') => Promise<void>;
  onSimulateReleaseNow: (releaseId: string) => Promise<void>;
  onAddManualSeries: (input: ManualSeriesInput) => Promise<void>;
  onDeleteManualSeries: (releaseId: string) => Promise<void>;
}

type CalendarTab = 'all' | 'nas' | 'favorites' | 'available';

const PROVIDERS: Array<'Alle' | StreamingProviderDE> = [
  'Alle',
  'Netflix',
  'Prime Video',
  'Disney+',
  'WOW',
  'RTL+',
  'ARD Mediathek',
  'Apple TV+',
];

const STREAMING_PROVIDERS: StreamingProviderDE[] = [
  'Netflix',
  'Prime Video',
  'Disney+',
  'WOW',
  'RTL+',
  'ARD Mediathek',
  'Apple TV+',
];

export const SeriesCalendarView: React.FC<SeriesCalendarViewProps> = ({
  releases,
  userFskLimit = 18,
  onToggleFavorite,
  onSimulateReleaseNow,
  onAddManualSeries,
  onDeleteManualSeries,
}) => {
  const [tab, setTab] = useState<CalendarTab>('all');
  const [providerFilter, setProviderFilter] = useState<'Alle' | StreamingProviderDE>('Alle');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selectedReleaseId, setSelectedReleaseId] = useState<string | null>(null);

  const [showAddForm, setShowAddForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newSeason, setNewSeason] = useState(1);
  const [newEpisode, setNewEpisode] = useState(1);
  const [newEpisodeTitle, setNewEpisodeTitle] = useState('');
  const [newReleaseDate, setNewReleaseDate] = useState('2026-11-15');
  const [newProvider, setNewProvider] = useState<StreamingProviderDE>('Netflix');
  const [newGenre, setNewGenre] = useState('Drama & Thriller');
  const [newSynopsis, setNewSynopsis] = useState('');
  const [newCastInput, setNewCastInput] = useState('');
  const [newSeriesStatus, setNewSeriesStatus] = useState<'' | SeriesProductionStatus>('');
  const [newFsk, setNewFsk] = useState<FskLevel>(12);
  const [pinAsFavorite, setPinAsFavorite] = useState(true);
  const [submittingManual, setSubmittingManual] = useState(false);

  const selectedRelease = useMemo(
    () => releases.find((r) => r.id === selectedReleaseId) ?? null,
    [releases, selectedReleaseId]
  );

  useEffect(() => {
    if (!selectedRelease) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedReleaseId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedRelease]);

  const filtered = useMemo(() => {
    return releases.filter((rel) => {
      if (tab === 'nas' && !rel.nasMatch.matched) return false;
      if (tab === 'favorites' && !rel.favorite.isFavorite) return false;
      if (tab === 'available' && !rel.isAvailableNow) return false;
      if (providerFilter !== 'Alle' && rel.provider !== providerFilter) return false;
      return true;
    });
  }, [releases, tab, providerFilter]);

  const stats = useMemo(() => {
    const matched = releases.filter((r) => r.nasMatch.matched).length;
    const favorites = releases.filter((r) => r.favorite.isFavorite).length;
    const available = releases.filter((r) => r.isAvailableNow).length;
    return { total: releases.length, matched, favorites, available };
  }, [releases]);

  const handleAction = async (id: string, fn: () => Promise<void>) => {
    setBusyId(id);
    try {
      await fn();
    } finally {
      setBusyId(null);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || submittingManual) return;
    setSubmittingManual(true);
    try {
      const parsedCast = newCastInput
        .split(',')
        .map((name) => name.trim())
        .filter(Boolean);
      await onAddManualSeries({
        title: newTitle.trim(),
        season: newSeason,
        episode: newEpisode,
        episodeTitle: newEpisodeTitle.trim() || `Folge ${newEpisode}`,
        releaseDate: newReleaseDate,
        provider: newProvider,
        genre: newGenre.trim() || 'Drama & Thriller',
        synopsis: newSynopsis.trim() || undefined,
        cast: parsedCast.length > 0 ? parsedCast : undefined,
        pinAsFavorite,
        seriesStatus: newSeriesStatus || undefined,
        fsk: newFsk,
      });
      setNewTitle('');
      setNewEpisodeTitle('');
      setNewSynopsis('');
      setNewCastInput('');
      setNewSeriesStatus('');
      setNewFsk(12);
      setNewSeason(1);
      setNewEpisode(1);
      setShowAddForm(false);
    } finally {
      setSubmittingManual(false);
    }
  };

  return (
    <div className="space-y-6">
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
            Der Serienkalender zeigt nur Titel von FSK 0 bis FSK {userFskLimit} an.
          </span>
        </div>
      )}

      {/* KPI-Zusammenfassung */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 bg-[#121722] border border-slate-800/80 rounded-xl">
          <p className="text-xs text-slate-400">DE-Neustarts &amp; Folgen</p>
          <p className="font-display text-2xl font-bold text-white tabular-nums mt-1">
            {stats.total}
          </p>
        </div>
        <div className="p-4 bg-[#121722] border border-slate-800/80 rounded-xl">
          <p className="text-xs text-slate-400">NAS-Verlauf Treffer</p>
          <p className="font-display text-2xl font-bold text-amber-400 tabular-nums mt-1">
            {stats.matched}
          </p>
        </div>
        <div className="p-4 bg-[#121722] border border-slate-800/80 rounded-xl">
          <p className="text-xs text-slate-400">Aktive Favoriten (Auto + Manuell)</p>
          <p className="font-display text-2xl font-bold text-white tabular-nums mt-1">
            {stats.favorites}
          </p>
        </div>
        <div className="p-4 bg-[#121722] border border-slate-800/80 rounded-xl">
          <p className="text-xs text-slate-400">Heute im DE-Raum verfügbar</p>
          <p className="font-display text-2xl font-bold text-emerald-400 tabular-nums mt-1">
            {stats.available}
          </p>
        </div>
      </div>

      {/* Filterleiste + Manuell-Hinzufügen-Button */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#121722] border border-slate-800/80 rounded-lg w-fit">
          {(
            [
              { id: 'all', label: 'Alle DE-Starts' },
              { id: 'nas', label: 'NAS-Abgleich' },
              { id: 'favorites', label: 'Favoriten' },
              { id: 'available', label: 'Jetzt verfügbar' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === item.id
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-xs text-slate-400">
            <span>Anbieter:</span>
            <select
              value={providerFilter}
              onChange={(e) =>
                setProviderFilter(e.target.value as 'Alle' | StreamingProviderDE)
              }
              className="bg-[#121722] border border-slate-800/80 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
            >
              {PROVIDERS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="px-3.5 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            {showAddForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            <span>{showAddForm ? 'Schließen' : 'Serie manuell hinzufügen'}</span>
          </button>
        </div>
      </div>

      {/* Formular zum manuellen Hinzufügen einer Serie */}
      {showAddForm && (
        <form
          onSubmit={handleManualSubmit}
          className="p-6 bg-[#121722] border border-amber-400/40 rounded-xl space-y-4"
        >
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-base font-semibold text-white">
                Manuelle Serie in den DE-Kalender aufnehmen
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Wird zentral auf dem NAS in{' '}
                <code className="font-mono text-amber-300">calendar.json</code> gespeichert
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs text-slate-300 mb-1">Serientitel</label>
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="z. B. Der Schwarm"
                className="w-full px-3 py-2 bg-[#0B0E14] border border-slate-800 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Staffel</label>
              <input
                type="number"
                min={1}
                value={newSeason}
                onChange={(e) => setNewSeason(Math.max(1, Number(e.target.value)))}
                className="w-full px-3 py-2 bg-[#0B0E14] border border-slate-800 rounded-lg text-xs text-white tabular-nums focus:outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Folge</label>
              <input
                type="number"
                min={1}
                value={newEpisode}
                onChange={(e) => setNewEpisode(Math.max(1, Number(e.target.value)))}
                className="w-full px-3 py-2 bg-[#0B0E14] border border-slate-800 rounded-lg text-xs text-white tabular-nums focus:outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Folgentitel (optional)</label>
              <input
                type="text"
                value={newEpisodeTitle}
                onChange={(e) => setNewEpisodeTitle(e.target.value)}
                placeholder="z. B. Auftakt"
                className="w-full px-3 py-2 bg-[#0B0E14] border border-slate-800 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Startdatum (DE)</label>
              <input
                type="date"
                required
                value={newReleaseDate}
                onChange={(e) => setNewReleaseDate(e.target.value)}
                className="w-full px-3 py-2 bg-[#0B0E14] border border-slate-800 rounded-lg text-xs text-white tabular-nums focus:outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Streaming-Anbieter</label>
              <select
                value={newProvider}
                onChange={(e) => setNewProvider(e.target.value as StreamingProviderDE)}
                className="w-full px-3 py-2 bg-[#0B0E14] border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-amber-400"
              >
                {STREAMING_PROVIDERS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Genre</label>
              <input
                type="text"
                value={newGenre}
                onChange={(e) => setNewGenre(e.target.value)}
                placeholder="z. B. Sci-Fi & Mystery"
                className="w-full px-3 py-2 bg-[#0B0E14] border border-slate-800 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs text-slate-300 mb-1">
                Inhalt / Kurzbeschreibung (optional)
              </label>
              <input
                type="text"
                value={newSynopsis}
                onChange={(e) => setNewSynopsis(e.target.value)}
                placeholder="Worum geht es in der Serie?"
                className="w-full px-3 py-2 bg-[#0B0E14] border border-slate-800 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs text-slate-300 mb-1">
                Schauspieler (optional, kommagetrennt)
              </label>
              <input
                type="text"
                value={newCastInput}
                onChange={(e) => setNewCastInput(e.target.value)}
                placeholder="z. B. Leonie Benesch, Alexander Karim"
                className="w-full px-3 py-2 bg-[#0B0E14] border border-slate-800 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs text-slate-300 mb-1">
                Serienstatus (sofern bekannt)
              </label>
              <select
                value={newSeriesStatus}
                onChange={(e) =>
                  setNewSeriesStatus(e.target.value as '' | SeriesProductionStatus)
                }
                className="w-full px-3 py-2 bg-[#0B0E14] border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-amber-400"
              >
                <option value="">Unbekannt / keine Angabe</option>
                <option value="returning">Laufende Serie</option>
                <option value="ended">Serie beendet (abgeschlossen)</option>
                <option value="canceled">Serie eingestellt (abgesetzt)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Altersfreigabe (FSK)</label>
              <select
                value={newFsk}
                onChange={(e) => setNewFsk(Number(e.target.value) as FskLevel)}
                className="w-full px-3 py-2 bg-[#0B0E14] border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-amber-400"
              >
                {FSK_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    FSK {lvl}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-800/70">
            <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={pinAsFavorite}
                onChange={(e) => setPinAsFavorite(e.target.checked)}
                className="accent-amber-400 w-4 h-4"
              />
              <span>Direkt als manuellen Favoriten merken (löst Alert bei Start aus)</span>
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="px-3.5 py-2 rounded-lg bg-[#0B0E14] border border-slate-800 text-xs text-slate-300 hover:text-white"
              >
                Abbrechen
              </button>
              <button
                type="submit"
                disabled={submittingManual || !newTitle.trim()}
                className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 text-xs font-semibold"
              >
                {submittingManual ? 'Speichere auf NAS...' : 'Serie speichern'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Kalender-Liste mit Covern & Klick-Pop-up */}
      <div className="bg-[#121722] border border-slate-800/80 rounded-xl overflow-hidden divide-y divide-slate-800/80">
        {filtered.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm text-slate-300">
              Keine Einträge für diese Filterauswahl vorhanden.
            </p>
          </div>
        ) : (
          filtered.map((rel) => {
            const isBusy = busyId === rel.id;
            return (
              <div
                key={rel.id}
                className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-900/40 transition-colors"
              >
                {/* Klickbarer Serien-Bereich (Cover + Titel + Metadaten -> öffnet Info-Pop-up) */}
                <button
                  type="button"
                  onClick={() => setSelectedReleaseId(rel.id)}
                  className="flex items-start sm:items-center gap-4 min-w-0 text-left flex-1 group"
                >
                  <div className="relative w-16 h-24 sm:w-20 sm:h-28 rounded-lg overflow-hidden bg-slate-900 border border-slate-800 group-hover:border-amber-400/70 shrink-0 transition-colors">
                    {rel.coverUrl ? (
                      <img
                        src={rel.coverUrl}
                        alt={rel.seriesTitle}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-slate-600">
                        <Tv className="w-6 h-6" />
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      <span className="font-mono tabular-nums text-slate-300 flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 text-slate-500" />
                        {rel.releaseDate}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-white flex items-center gap-1">
                        <Tv className="w-3.5 h-3.5 text-amber-400" />
                        {rel.provider}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{rel.genre}</span>
                      {rel.fsk !== undefined && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums text-slate-300">FSK {rel.fsk}</span>
                        </>
                      )}
                      {rel.isSeasonPremiere && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-300 font-medium">Staffelneustart</span>
                        </>
                      )}
                      {rel.isAvailableNow && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-emerald-400 font-medium">Verfügbar</span>
                        </>
                      )}
                      {rel.seriesStatus === 'canceled' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-rose-400 font-semibold">Serie eingestellt</span>
                        </>
                      )}
                      {rel.seriesStatus === 'ended' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-sky-300 font-semibold">Serie beendet</span>
                        </>
                      )}
                    </div>

                    <h3 className="font-display text-lg font-semibold text-white group-hover:text-amber-300 transition-colors">
                      {rel.seriesTitle}{' '}
                      <span className="font-mono text-sm font-normal text-slate-300 tabular-nums">
                        S{String(rel.seasonNumber).padStart(2, '0')}E
                        {String(rel.episodeNumber).padStart(2, '0')}
                      </span>
                      <span className="text-sm font-normal text-slate-400">
                        {' '}
                        — {rel.episodeTitle}
                      </span>
                    </h3>

                    <p className="text-xs text-slate-400 line-clamp-1">{rel.synopsis}</p>

                    <div className="flex flex-wrap items-center gap-3 text-xs pt-0.5">
                      <span
                        className={
                          rel.nasMatch.matched ? 'text-amber-300 font-medium' : 'text-slate-400'
                        }
                      >
                        {rel.nasMatch.statusLabel}
                      </span>
                      <span aria-hidden="true" className="text-slate-600">
                        /
                      </span>
                      <span className="text-slate-300">{rel.favorite.reason}</span>
                      <span className="inline-flex items-center gap-1 text-amber-400/90 font-medium">
                        <Info className="w-3 h-3" />
                        <span>Inhalt &amp; Schauspieler</span>
                      </span>
                    </div>
                  </div>
                </button>

                {/* Favoriten & Test-Auslöser */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {rel.favorite.isFavorite ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        handleAction(rel.id, () =>
                          onToggleFavorite(
                            rel.seriesTitle,
                            rel.favorite.source === 'manual' ? 'auto' : 'mute'
                          )
                        )
                      }
                      className="px-3 py-2 rounded-lg bg-amber-400/15 border border-amber-400/40 text-amber-300 hover:bg-amber-400/25 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      {rel.favorite.source === 'auto' ? (
                        <Sparkles className="w-3.5 h-3.5" />
                      ) : (
                        <Star className="w-3.5 h-3.5 fill-current" />
                      )}
                      <span>
                        {rel.favorite.source === 'auto'
                          ? 'Auto-Favorit (NAS)'
                          : 'Manueller Favorit'}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        handleAction(rel.id, () => onToggleFavorite(rel.seriesTitle, 'pin'))
                      }
                      className="px-3 py-2 rounded-lg bg-[#0B0E14] border border-slate-700 text-slate-300 hover:text-white hover:border-slate-500 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <Star className="w-3.5 h-3.5" />
                      <span>Manuell favorisieren</span>
                    </button>
                  )}

                  {rel.favorite.isFavorite && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        handleAction(rel.id, () => onToggleFavorite(rel.seriesTitle, 'mute'))
                      }
                      title="Benachrichtigungen für diese Serie stummschalten"
                      className="px-2.5 py-2 rounded-lg bg-[#0B0E14] border border-slate-800 text-slate-400 hover:text-red-300 text-xs transition-colors flex items-center gap-1 whitespace-nowrap"
                    >
                      <VolumeX className="w-3.5 h-3.5" />
                      <span>Stumm</span>
                    </button>
                  )}

                  {!rel.isAvailableNow ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        handleAction(rel.id, () => onSimulateReleaseNow(rel.id))
                      }
                      className="px-3 py-2 rounded-lg bg-[#0B0E14] border border-slate-700 hover:border-emerald-500/60 text-slate-200 hover:text-emerald-300 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <BellRing className="w-3.5 h-3.5" />
                      <span>Release heute simulieren</span>
                    </button>
                  ) : (
                    <span className="px-3 py-2 text-xs text-emerald-400 flex items-center gap-1 whitespace-nowrap">
                      <Check className="w-3.5 h-3.5" />
                      <span>Alert aktiv</span>
                    </span>
                  )}

                  {rel.id.startsWith('de-manual-') && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleAction(rel.id, () => onDeleteManualSeries(rel.id))}
                      title="Manuell hinzugefügte Serie entfernen"
                      aria-label={`${rel.seriesTitle} entfernen`}
                      className="p-2 rounded-lg bg-[#0B0E14] border border-slate-800 text-slate-400 hover:text-red-300 hover:border-red-900/60 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Serien-Detail Pop-up (Cover, Inhalt & Schauspieler) */}
      {selectedRelease && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setSelectedReleaseId(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="series-popup-title"
            className="w-full max-w-2xl bg-[#121722] border border-slate-700/80 rounded-2xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-col sm:flex-row">
              {/* Großes Cover links im Pop-up */}
              <div className="sm:w-52 aspect-[3/4] sm:aspect-auto sm:min-h-[300px] bg-slate-900 shrink-0 relative">
                {selectedRelease.coverUrl ? (
                  <img
                    src={selectedRelease.coverUrl}
                    alt={selectedRelease.seriesTitle}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-slate-600">
                    <Tv className="w-10 h-10" />
                  </div>
                )}
              </div>

              {/* Infos: Inhalt & Schauspieler */}
              <div className="flex-1 p-6 flex flex-col justify-between gap-5 min-w-0">
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-amber-400">
                        {selectedRelease.provider} · Start {selectedRelease.releaseDate} (DE)
                      </p>
                      <h3
                        id="series-popup-title"
                        className="font-display text-2xl font-bold text-white mt-1"
                      >
                        {selectedRelease.seriesTitle}
                      </h3>
                      <p className="text-xs text-slate-400 mt-1 tabular-nums">
                        Staffel {selectedRelease.seasonNumber}, Folge{' '}
                        {selectedRelease.episodeNumber} — {selectedRelease.episodeTitle} ·{' '}
                        {selectedRelease.genre}
                        {selectedRelease.fsk !== undefined && ` · FSK ${selectedRelease.fsk}`}
                        {selectedRelease.seriesStatus && (
                          <>
                            {' · '}
                            <span
                              className={
                                selectedRelease.seriesStatus === 'canceled'
                                  ? 'text-rose-400 font-semibold'
                                  : selectedRelease.seriesStatus === 'ended'
                                    ? 'text-sky-300 font-semibold'
                                    : 'text-emerald-400 font-semibold'
                              }
                            >
                              {selectedRelease.seriesStatus === 'canceled'
                                ? 'Serie eingestellt'
                                : selectedRelease.seriesStatus === 'ended'
                                  ? 'Serie beendet'
                                  : 'Laufende Serie'}
                            </span>
                          </>
                        )}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedReleaseId(null)}
                      aria-label="Pop-up schließen"
                      className="p-2 rounded-lg bg-[#0B0E14] border border-slate-800 text-slate-400 hover:text-white shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {selectedRelease.seriesStatus && (
                    <div
                      role="status"
                      className={`p-3 rounded-lg border flex items-start gap-2.5 ${
                        selectedRelease.seriesStatus === 'canceled'
                          ? 'border-rose-500/45 bg-rose-950/35 text-rose-100'
                          : selectedRelease.seriesStatus === 'ended'
                            ? 'border-sky-500/45 bg-sky-950/35 text-sky-100'
                            : 'border-emerald-500/35 bg-emerald-950/25 text-emerald-100'
                      }`}
                    >
                      {selectedRelease.seriesStatus === 'canceled' ? (
                        <Ban className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      ) : selectedRelease.seriesStatus === 'ended' ? (
                        <CheckCircle2 className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                      ) : (
                        <Tv className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <p
                          className={`text-xs font-semibold ${
                            selectedRelease.seriesStatus === 'canceled'
                              ? 'text-rose-300'
                              : selectedRelease.seriesStatus === 'ended'
                                ? 'text-sky-300'
                                : 'text-emerald-300'
                          }`}
                        >
                          {selectedRelease.seriesStatus === 'canceled'
                            ? 'Serienstatus: Eingestellt'
                            : selectedRelease.seriesStatus === 'ended'
                              ? 'Serienstatus: Beendet'
                              : 'Serienstatus: Laufend'}
                        </p>
                        <p className="text-xs text-slate-200/90 mt-0.5">
                          {selectedRelease.seriesStatusDetail ??
                            (selectedRelease.seriesStatus === 'canceled'
                              ? 'Diese Serie wurde abgesetzt und wird nicht fortgesetzt.'
                              : selectedRelease.seriesStatus === 'ended'
                                ? 'Diese Serie ist regulär abgeschlossen.'
                                : 'Weitere Staffeln oder Folgen sind angekündigt.')}
                        </p>
                      </div>
                    </div>
                  )}

                  <div>
                    <h4 className="text-xs font-semibold text-slate-300 mb-1.5">Inhalt</h4>
                    <p className="text-sm text-slate-200 leading-relaxed">
                      {selectedRelease.synopsis}
                    </p>
                  </div>

                  <div>
                    <h4 className="text-xs font-semibold text-slate-300 mb-2 flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-amber-400" />
                      <span>Schauspieler</span>
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {selectedRelease.cast.map((actor) => (
                        <div
                          key={actor}
                          className="px-3 py-2 rounded-lg bg-[#0B0E14] border border-slate-800/80 text-xs text-slate-200 truncate"
                        >
                          {actor}
                        </div>
                      ))}
                    </div>
                  </div>

                  <p className="text-xs text-amber-300/90">
                    {selectedRelease.nasMatch.statusLabel} · {selectedRelease.favorite.reason}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-800/80">
                  {selectedRelease.favorite.isFavorite ? (
                    <button
                      type="button"
                      disabled={busyId === selectedRelease.id}
                      onClick={() =>
                        handleAction(selectedRelease.id, () =>
                          onToggleFavorite(selectedRelease.seriesTitle, 'mute')
                        )
                      }
                      className="px-3.5 py-2 rounded-lg bg-[#0B0E14] border border-slate-700 text-slate-300 hover:text-red-300 text-xs font-medium flex items-center gap-1.5"
                    >
                      <VolumeX className="w-3.5 h-3.5" />
                      <span>Benachrichtigungen stummschalten</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busyId === selectedRelease.id}
                      onClick={() =>
                        handleAction(selectedRelease.id, () =>
                          onToggleFavorite(selectedRelease.seriesTitle, 'pin')
                        )
                      }
                      className="px-3.5 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold flex items-center gap-1.5"
                    >
                      <Star className="w-3.5 h-3.5" />
                      <span>Als Favorit merken</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setSelectedReleaseId(null)}
                    className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-medium"
                  >
                    Schließen
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
