import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Film,
  Flame,
  Music,
  Pause,
  Play,
  Sparkles,
  Star,
  TrendingUp,
  Trophy,
  Tv,
  X,
} from 'lucide-react';
import {
  EntenWrappedPeriod,
  EntenWrappedSummary,
  EntenWrappedTopItem,
  MediaStarRating,
  NasMediaItem,
  WatchStatistics,
  normalizeMediaStarRating,
} from '../types/marcente';
import {
  MISSING_MEDIA_COVER_URL,
  resolveEffectiveMediaCoverUrl,
} from '../data/coverAssets';
import { useDeviceDisplay } from '../lib/deviceDisplay';

interface EntenWrappedModalProps {
  open: boolean;
  initialPeriod?: EntenWrappedPeriod;
  stats: WatchStatistics | null;
  libraryItems?: NasMediaItem[];
  onClose: () => void;
  onPlayMediaId?: (mediaId: string) => void;
}

interface SlideTheme {
  id: string;
  eyebrow: string;
  meshStyle: React.CSSProperties;
  accentText: string;
  barFill: string;
  cardBorder: string;
  canvasColors: [string, string, string];
}

const SLIDE_THEMES: SlideTheme[] = [
  {
    id: 'time',
    eyebrow: 'Heimkino-Bilanz',
    meshStyle: {
      backgroundColor: '#090D16',
      backgroundImage:
        'radial-gradient(ellipse 85% 65% at 15% 15%, rgba(245, 158, 11, 0.28), transparent 62%), radial-gradient(ellipse 70% 60% at 88% 82%, rgba(99, 102, 241, 0.28), transparent 65%), linear-gradient(155deg, #090D16 0%, #111827 52%, #070B12 100%)',
    },
    accentText: 'text-amber-300',
    barFill: 'bg-gradient-to-r from-amber-400 to-orange-400',
    cardBorder: 'border-amber-400/35',
    canvasColors: ['#090D16', '#F59E0B', '#6366F1'],
  },
  {
    id: 'genres',
    eyebrow: 'Klang & Genre-DNS',
    meshStyle: {
      backgroundColor: '#071117',
      backgroundImage:
        'radial-gradient(ellipse 80% 65% at 82% 18%, rgba(16, 185, 129, 0.28), transparent 60%), radial-gradient(ellipse 75% 65% at 18% 85%, rgba(6, 182, 212, 0.26), transparent 62%), linear-gradient(155deg, #071117 0%, #0D1B26 50%, #070D14 100%)',
    },
    accentText: 'text-emerald-300',
    barFill: 'bg-gradient-to-r from-emerald-400 to-cyan-400',
    cardBorder: 'border-emerald-400/35',
    canvasColors: ['#071117', '#10B981', '#06B6D4'],
  },
  {
    id: 'champion',
    eyebrow: 'Dein Spitzenreiter',
    meshStyle: {
      backgroundColor: '#0D0A1B',
      backgroundImage:
        'radial-gradient(ellipse 80% 70% at 50% 24%, rgba(168, 85, 247, 0.30), transparent 64%), radial-gradient(ellipse 70% 60% at 12% 88%, rgba(245, 158, 11, 0.22), transparent 64%), linear-gradient(160deg, #0D0A1B 0%, #17122D 55%, #090913 100%)',
    },
    accentText: 'text-violet-300',
    barFill: 'bg-gradient-to-r from-violet-400 to-amber-400',
    cardBorder: 'border-violet-400/35',
    canvasColors: ['#0D0A1B', '#A855F7', '#F59E0B'],
  },
  {
    id: 'rhythm',
    eyebrow: 'Wann das Kino lief',
    meshStyle: {
      backgroundColor: '#08101C',
      backgroundImage:
        'radial-gradient(ellipse 80% 65% at 22% 20%, rgba(56, 189, 248, 0.28), transparent 60%), radial-gradient(ellipse 75% 60% at 85% 85%, rgba(59, 130, 246, 0.26), transparent 62%), linear-gradient(160deg, #08101C 0%, #0F1D32 52%, #070C16 100%)',
    },
    accentText: 'text-sky-300',
    barFill: 'bg-gradient-to-t from-sky-500 to-cyan-300',
    cardBorder: 'border-sky-400/35',
    canvasColors: ['#08101C', '#38BDF8', '#3B82F6'],
  },
  {
    id: 'top5',
    eyebrow: 'Deine Top-5-Charts',
    meshStyle: {
      backgroundColor: '#130B14',
      backgroundImage:
        'radial-gradient(ellipse 80% 65% at 80% 18%, rgba(244, 63, 94, 0.26), transparent 60%), radial-gradient(ellipse 75% 65% at 15% 82%, rgba(245, 158, 11, 0.25), transparent 62%), linear-gradient(160deg, #130B14 0%, #1F1220 52%, #0B0910 100%)',
    },
    accentText: 'text-rose-300',
    barFill: 'bg-gradient-to-r from-rose-400 to-amber-400',
    cardBorder: 'border-rose-400/35',
    canvasColors: ['#130B14', '#F43F5E', '#F59E0B'],
  },
  {
    id: 'archetype',
    eyebrow: 'Dein Enten-Kino-Profil',
    meshStyle: {
      backgroundColor: '#091213',
      backgroundImage:
        'radial-gradient(ellipse 85% 65% at 20% 20%, rgba(245, 158, 11, 0.30), transparent 60%), radial-gradient(ellipse 80% 65% at 82% 80%, rgba(16, 185, 129, 0.26), transparent 62%), linear-gradient(160deg, #091213 0%, #122126 52%, #080E12 100%)',
    },
    accentText: 'text-amber-300',
    barFill: 'bg-gradient-to-r from-amber-400 to-emerald-400',
    cardBorder: 'border-amber-400/45',
    canvasColors: ['#091213', '#F59E0B', '#10B981'],
  },
];

const PERIOD_LABELS: Record<EntenWrappedPeriod, string> = {
  week: 'Woche',
  month: 'Monat',
  year: 'Jahr',
};

const PERIOD_FULL_LABELS: Record<EntenWrappedPeriod, string> = {
  week: 'Wochenrückblick',
  month: 'Monatsrückblick',
  year: 'Jahresrückblick',
};

function formatHoursDecimal(minutes: number): string {
  const hours = Math.round((Math.max(0, minutes) / 60) * 10) / 10;
  return hours.toLocaleString('de-DE', { maximumFractionDigits: 1 });
}

function buildClientWrappedFallback(
  period: EntenWrappedPeriod,
  stats: WatchStatistics | null,
  libraryItems: NasMediaItem[]
): EntenWrappedSummary {
  const now = new Date();
  const msDay = 24 * 60 * 60 * 1000;
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const windowStartMs =
    period === 'week'
      ? startOfToday - 6 * msDay
      : period === 'month'
        ? new Date(now.getFullYear(), now.getMonth(), 1).getTime()
        : new Date(now.getFullYear(), 0, 1).getTime();

  const dateRangeLabel =
    period === 'week'
      ? 'Letzte 7 Tage'
      : period === 'month'
        ? now.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })
        : `Jahr ${now.getFullYear()}`;

  const libById = new Map<string, NasMediaItem>();
  for (const item of libraryItems) {
    libById.set(item.id, item);
  }

  let totalMinutes = 0;
  let movieMinutes = 0;
  let seriesMinutes = 0;
  let musicMinutes = 0;
  let moviesCount = 0;
  let episodesCount = 0;
  const activeDaySet = new Set<string>();
  const weekdayTotals = [0, 0, 0, 0, 0, 0, 0];
  const windowBuckets = { morning: 0, afternoon: 0, evening: 0, night: 0 };
  const genreMap = new Map<string, number>();
  const mediaAggMap = new Map<string, EntenWrappedTopItem>();
  const uniqueTitles = new Set<string>();

  for (const entry of stats?.historyItems ?? []) {
    const parsedMs = entry.timestamp ? Date.parse(entry.timestamp) : Number.NaN;
    const isDated = !Number.isNaN(parsedMs);
    if (isDated) {
      if (parsedMs < windowStartMs || parsedMs > now.getTime() + msDay) continue;
    } else if (period !== 'year') {
      continue;
    }

    const mins = Math.max(0, Math.round(entry.watchedMinutes || 0));
    if (mins <= 0) continue;
    totalMinutes += mins;
    uniqueTitles.add(entry.mediaId || entry.title);
    if (entry.mediaType === 'movie') {
      movieMinutes += mins;
      moviesCount += 1;
    } else if (entry.mediaType === 'series') {
      seriesMinutes += mins;
      episodesCount += Math.max(1, entry.episodesWatched || 1);
    } else if (entry.mediaType === 'music') {
      musicMinutes += mins;
    }

    if (isDated) {
      const dt = new Date(parsedMs);
      const dayKey = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
        dt.getDate()
      ).padStart(2, '0')}`;
      activeDaySet.add(dayKey);
      weekdayTotals[dt.getDay()] += mins;
      const h = dt.getHours();
      if (h >= 6 && h < 12) windowBuckets.morning += mins;
      else if (h >= 12 && h < 18) windowBuckets.afternoon += mins;
      else if (h >= 18 && h < 23) windowBuckets.evening += mins;
      else windowBuckets.night += mins;
    }

    const genre = (entry.genre || 'Allgemein').trim() || 'Allgemein';
    genreMap.set(genre, (genreMap.get(genre) ?? 0) + mins);

    const live = libById.get(entry.mediaId);
    const aggKey = entry.mediaId || `${entry.mediaType}:${entry.title.toLowerCase()}`;
    const prev = mediaAggMap.get(aggKey);
    if (prev) {
      prev.minutes += mins;
      prev.episodesWatched += entry.mediaType === 'series' ? Math.max(1, entry.episodesWatched || 1) : 0;
    } else {
      mediaAggMap.set(aggKey, {
        mediaId: entry.mediaId,
        title: live?.title || entry.title,
        mediaType: entry.mediaType,
        genre,
        year: live?.year ?? entry.year,
        coverKey: entry.coverKey,
        coverUrl: live?.customCoverUrl || live?.coverUrl || entry.coverUrl,
        minutes: mins,
        episodesWatched: entry.mediaType === 'series' ? Math.max(1, entry.episodesWatched || 1) : 0,
        userRating: normalizeMediaStarRating(live?.userRating ?? entry.userRating) ?? null,
      });
    }
  }

  const weekdayNames = [
    'Sonntag',
    'Montag',
    'Dienstag',
    'Mittwoch',
    'Donnerstag',
    'Freitag',
    'Samstag',
  ];
  let bestDayIdx = 5;
  let bestDayMins = -1;
  weekdayTotals.forEach((m, idx) => {
    if (m > bestDayMins) {
      bestDayMins = m;
      bestDayIdx = idx;
    }
  });

  const windowMeta: Array<{ label: string; value: number }> = [
    { label: 'Vormittags (06–12 Uhr)', value: windowBuckets.morning },
    { label: 'Nachmittags (12–18 Uhr)', value: windowBuckets.afternoon },
    { label: 'Abends (18–23 Uhr)', value: windowBuckets.evening },
    { label: 'Nachts (23–06 Uhr)', value: windowBuckets.night },
  ];
  windowMeta.sort((a, b) => b.value - a.value);

  const topGenres = Array.from(genreMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([genre, minutes]) => ({
      genre,
      minutes,
      hours: Math.round((minutes / 60) * 10) / 10,
      percentage: totalMinutes > 0 ? Math.max(1, Math.round((minutes / totalMinutes) * 100)) : 0,
    }));

  const topItems = Array.from(mediaAggMap.values())
    .sort((a, b) => b.minutes - a.minutes)
    .slice(0, 5);

  const dayBars =
    period === 'week'
      ? (stats?.weeklyTrend ?? []).map((d) => ({
          label: d.label,
          minutes: Math.round((d.hours || 0) * 60),
        }))
      : period === 'month'
        ? (stats?.monthlyTrend ?? []).map((d) => ({
            label: d.label,
            minutes: Math.round((d.hours || 0) * 60),
          }))
        : (stats?.yearlyTrend ?? []).map((d) => ({
            label: d.label,
            minutes: Math.round((d.hours || 0) * 60),
          }));

  const archetypeTitle =
    totalMinutes === 0
      ? 'Startklar im Heimkino'
      : windowBuckets.night > windowBuckets.evening
        ? 'Nachtschicht-Cineast'
        : seriesMinutes > movieMinutes * 1.4
          ? 'Serien-Marathonläufer'
          : movieMinutes > seriesMinutes * 1.4
            ? 'Abendfüllender Kinogänger'
            : 'Allround-Heimkinofan';

  const archetypeSubtitle =
    totalMinutes === 0
      ? 'Sobald du Filme, Serien oder Musik im Enten Player startest, füllt sich dieser Rückblick automatisch.'
      : `${formatHoursDecimal(totalMinutes)} Stunden Heimkino · am liebsten ${
          topGenres[0]?.genre || 'querbeet'
        } (${windowMeta[0]?.label || 'Abends'}).`;

  return {
    period,
    periodLabel: PERIOD_FULL_LABELS[period],
    dateRangeLabel,
    totalMinutes,
    totalHours: Math.round((totalMinutes / 60) * 10) / 10,
    movieMinutes,
    seriesMinutes,
    musicMinutes,
    titlesCount: uniqueTitles.size,
    moviesCount,
    episodesCount,
    activeDays: activeDaySet.size,
    longestStreakDays: activeDaySet.size > 0 ? Math.min(activeDaySet.size, 7) : 0,
    peakWeekday: bestDayMins > 0 ? weekdayNames[bestDayIdx] : 'Freitag',
    peakTimeWindow: bestDayMins > 0 ? windowMeta[0].label : 'Abends (18–23 Uhr)',
    topGenres,
    topItems,
    dayBars:
      dayBars.length > 0
        ? dayBars
        : [
            { label: 'Mo', minutes: 0 },
            { label: 'Di', minutes: 0 },
            { label: 'Mi', minutes: 0 },
            { label: 'Do', minutes: 0 },
            { label: 'Fr', minutes: 0 },
            { label: 'Sa', minutes: 0 },
            { label: 'So', minutes: 0 },
          ],
    archetypeTitle,
    archetypeSubtitle,
    archetypeTag: totalMinutes > 0 ? `Top-Genre: ${topGenres[0]?.genre || 'Kino'}` : 'Enten Wrapped',
    highlights: [
      totalMinutes > 0
        ? `${formatHoursDecimal(totalMinutes)} Stunden Heimkino in diesem Zeitraum`
        : 'Noch keine Wiedergaben in diesem Zeitraum erfasst',
      episodesCount > 0
        ? `${episodesCount} Serienfolgen & ${moviesCount} Filme abgeschlossen`
        : `${moviesCount} Filme genossen`,
      topItems[0]
        ? `Spitzenreiter: ${topItems[0].title} (${Math.round(topItems[0].minutes)} Min.)`
        : 'Starte einen Film oder eine Serie für deine Top-Charts',
    ],
  };
}

export const EntenWrappedModal: React.FC<EntenWrappedModalProps> = ({
  open,
  initialPeriod = 'year',
  stats,
  libraryItems = [],
  onClose,
  onPlayMediaId,
}) => {
  const displayInfo = useDeviceDisplay();
  const isCompactTv = displayInfo.isTv && displayInfo.tvScaleTier === 'compact';
  const [period, setPeriod] = useState<EntenWrappedPeriod>(initialPeriod);
  const [slideIndex, setSlideIndex] = useState(0);
  const [autoAdvance, setAutoAdvance] = useState(true);
  const [shareBusy, setShareBusy] = useState(false);
  const [shareDone, setShareDone] = useState(false);
  const touchStartXRef = useRef<number | null>(null);

  useEffect(() => {
    if (open) {
      setPeriod(initialPeriod);
      setSlideIndex(0);
      setAutoAdvance(true);
      setShareDone(false);
    }
  }, [initialPeriod, open]);

  const summary = useMemo<EntenWrappedSummary>(() => {
    const serverWrapped = stats?.wrapped?.[period];
    if (serverWrapped) return serverWrapped;
    return buildClientWrappedFallback(period, stats, libraryItems);
  }, [libraryItems, period, stats, stats?.wrapped]);

  const libraryById = useMemo(() => {
    const map = new Map<string, NasMediaItem>();
    for (const m of libraryItems) {
      map.set(m.id, m);
    }
    return map;
  }, [libraryItems]);

  const resolveTopCover = useCallback(
    (entry: EntenWrappedTopItem): string => {
      const live = libraryById.get(entry.mediaId);
      if (live) return resolveEffectiveMediaCoverUrl(live);
      if (entry.coverUrl) return entry.coverUrl;
      return MISSING_MEDIA_COVER_URL;
    },
    [libraryById]
  );

  const totalSlides = SLIDE_THEMES.length;
  const activeTheme = SLIDE_THEMES[slideIndex] ?? SLIDE_THEMES[0];

  const goNextSlide = useCallback(() => {
    setSlideIndex((prev) => (prev + 1 < totalSlides ? prev + 1 : 0));
  }, [totalSlides]);

  const goPrevSlide = useCallback(() => {
    setSlideIndex((prev) => (prev > 0 ? prev - 1 : totalSlides - 1));
  }, [totalSlides]);

  useEffect(() => {
    if (!open || !autoAdvance) return;
    const timer = window.setInterval(() => {
      setSlideIndex((prev) => {
        if (prev + 1 >= totalSlides) {
          setAutoAdvance(false);
          return prev;
        }
        return prev + 1;
      });
    }, 7500);
    return () => window.clearInterval(timer);
  }, [autoAdvance, open, totalSlides]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setAutoAdvance(false);
        goNextSlide();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setAutoAdvance(false);
        goPrevSlide();
      } else if (e.key === ' ') {
        e.preventDefault();
        setAutoAdvance((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [goNextSlide, goPrevSlide, onClose, open]);

  const handleDownloadSharePng = useCallback(async () => {
    setShareBusy(true);
    try {
      const w = 1080;
      const h = 1350;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Multi-Layer Graphical Mesh Background
      ctx.fillStyle = '#070B13';
      ctx.fillRect(0, 0, w, h);

      const g1 = ctx.createRadialGradient(220, 220, 40, 220, 220, 620);
      g1.addColorStop(0, 'rgba(245, 158, 11, 0.42)');
      g1.addColorStop(1, 'rgba(245, 158, 11, 0)');
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, w, h);

      const g2 = ctx.createRadialGradient(900, 1080, 40, 900, 1080, 660);
      g2.addColorStop(0, 'rgba(16, 185, 129, 0.36)');
      g2.addColorStop(1, 'rgba(16, 185, 129, 0)');
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, w, h);

      const g3 = ctx.createRadialGradient(840, 280, 20, 840, 280, 460);
      g3.addColorStop(0, 'rgba(99, 102, 241, 0.28)');
      g3.addColorStop(1, 'rgba(99, 102, 241, 0)');
      ctx.fillStyle = g3;
      ctx.fillRect(0, 0, w, h);

      // Decorative Geometric Cinema Rings
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 2;
      [260, 380, 500].forEach((r) => {
        ctx.beginPath();
        ctx.arc(920, 180, r, 0, Math.PI * 2);
        ctx.stroke();
      });

      // Header Branding
      ctx.fillStyle = '#FBBF24';
      ctx.font = '700 28px system-ui, -apple-system, sans-serif';
      ctx.fillText('ENTEN WRAPPED', 84, 118);

      ctx.fillStyle = '#94A3B8';
      ctx.font = '500 24px system-ui, -apple-system, sans-serif';
      ctx.fillText(`${summary.periodLabel} · ${summary.dateRangeLabel}`, 84, 158);

      // Archetype Title
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 62px system-ui, -apple-system, sans-serif';
      ctx.fillText(summary.archetypeTitle, 84, 265);

      ctx.fillStyle = '#CBD5E1';
      ctx.font = '500 26px system-ui, -apple-system, sans-serif';
      ctx.fillText(summary.archetypeTag, 84, 315);

      // 4 KPI Cards
      const cards = [
        { label: 'GESAMTE KINOZEIT', value: `${formatHoursDecimal(summary.totalMinutes)} Std.` },
        { label: 'TOP-GENRE', value: summary.topGenres[0]?.genre || 'Vielfältig' },
        { label: 'AKTIVE TAGE', value: `${summary.activeDays} Tage` },
        { label: 'FILME & FOLGEN', value: `${summary.moviesCount + summary.episodesCount}` },
      ];
      cards.forEach((card, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const cx = 84 + col * 468;
        const cy = 385 + row * 176;
        ctx.fillStyle = 'rgba(18, 23, 34, 0.85)';
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(cx, cy, 444, 150, 22);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#94A3B8';
        ctx.font = '600 18px system-ui, -apple-system, sans-serif';
        ctx.fillText(card.label, cx + 28, cy + 48);

        ctx.fillStyle = idx === 0 ? '#FBBF24' : '#FFFFFF';
        ctx.font = '700 42px system-ui, -apple-system, sans-serif';
        ctx.fillText(card.value.slice(0, 18), cx + 28, cy + 108);
      });

      // Top Titles Box
      ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
      ctx.beginPath();
      ctx.roundRect(84, 770, w - 168, 430, 26);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FBBF24';
      ctx.font = '700 22px system-ui, -apple-system, sans-serif';
      ctx.fillText('DEINE TOP-TITEL', 120, 825);

      const list = summary.topItems.slice(0, 5);
      if (list.length === 0) {
        ctx.fillStyle = '#94A3B8';
        ctx.font = '500 24px system-ui, -apple-system, sans-serif';
        ctx.fillText('Noch keine abgespielten Titel in diesem Zeitraum.', 120, 890);
      } else {
        list.forEach((item, idx) => {
          const y = 890 + idx * 62;
          ctx.fillStyle = idx === 0 ? '#FBBF24' : '#64748B';
          ctx.font = '800 28px system-ui, -apple-system, sans-serif';
          ctx.fillText(`#${idx + 1}`, 120, y);

          ctx.fillStyle = '#FFFFFF';
          ctx.font = '600 26px system-ui, -apple-system, sans-serif';
          ctx.fillText(item.title.slice(0, 34), 190, y);

          ctx.fillStyle = '#CBD5E1';
          ctx.font = '600 22px system-ui, -apple-system, sans-serif';
          const rightTxt = `${Math.round(item.minutes)} Min.`;
          const textW = ctx.measureText(rightTxt).width;
          ctx.fillText(rightTxt, w - 120 - textW, y);
        });
      }

      // Footer
      ctx.fillStyle = '#64748B';
      ctx.font = '500 22px system-ui, -apple-system, sans-serif';
      ctx.fillText(`Spitzenzeit: ${summary.peakWeekday} · ${summary.peakTimeWindow}`, 84, 1272);
      ctx.fillStyle = '#FBBF24';
      ctx.fillText('EntenCenter', w - 210, 1272);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/png')
      );
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `enten-wrapped-${summary.period}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      setShareDone(true);
      window.setTimeout(() => setShareDone(false), 4000);
    } finally {
      setShareBusy(false);
    }
  }, [summary]);

  if (!open) return null;

  const topTitle = summary.topItems[0] ?? null;
  const maxDayBar = Math.max(1, ...summary.dayBars.map((b) => b.minutes));
  const totalGenreBase = Math.max(
    1,
    summary.movieMinutes + summary.seriesMinutes + summary.musicMinutes
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Enten Wrapped · ${summary.periodLabel}`}
      className="fixed inset-0 z-[95] bg-black/88 backdrop-blur-md flex items-center justify-center pl-[calc(0.5rem+var(--app-safe-left,0px)+var(--app-tv-overscan-x,0px))] pr-[calc(0.5rem+var(--app-safe-right,0px)+var(--app-tv-overscan-x,0px))] sm:pl-[calc(1.25rem+var(--app-safe-left,0px)+var(--app-tv-overscan-x,0px))] sm:pr-[calc(1.25rem+var(--app-safe-right,0px)+var(--app-tv-overscan-x,0px))] pt-[calc(0.5rem+var(--app-top-clearance,0px)+var(--app-tv-overscan-y,0px))] pb-[calc(0.5rem+var(--app-bottom-clearance,0px)+var(--app-tv-overscan-y,0px))] overflow-hidden"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => {
          touchStartXRef.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          const startX = touchStartXRef.current;
          touchStartXRef.current = null;
          if (startX === null) return;
          const endX = e.changedTouches[0]?.clientX ?? startX;
          const dx = endX - startX;
          if (Math.abs(dx) > 48) {
            setAutoAdvance(false);
            if (dx < 0) goNextSlide();
            else goPrevSlide();
          }
        }}
        style={activeTheme.meshStyle}
        className={`relative w-full ${
          displayInfo.isTv
            ? 'max-w-[min(62rem,calc(min(100vw,var(--app-vw,100vw))-1.5rem-var(--app-safe-left,0px)-var(--app-safe-right,0px)-2*var(--app-tv-overscan-x,0px)))] h-[calc(min(100dvh,var(--app-vh,100dvh))-1.25rem-var(--app-top-clearance,0px)-var(--app-bottom-clearance,0px)-2*var(--app-tv-overscan-y,0px))] max-h-[calc(min(100dvh,var(--app-vh,100dvh))-1.25rem-var(--app-top-clearance,0px)-var(--app-bottom-clearance,0px)-2*var(--app-tv-overscan-y,0px))]'
            : 'max-w-3xl min-h-[min(520px,calc(min(100dvh,var(--app-vh,100dvh))-2rem-var(--app-top-clearance,0px)-var(--app-bottom-clearance,0px)))] max-h-[calc(min(100dvh,var(--app-vh,100dvh))-1.5rem-var(--app-top-clearance,0px)-var(--app-bottom-clearance,0px))]'
        } rounded-3xl border ${activeTheme.cardBorder} shadow-2xl overflow-hidden flex flex-col text-white transition-all duration-500 box-border`}
      >
        {/* Kuratierte SVG-Hintergrundkunst (Wellen, Ringe & Sternstrahlen) */}
        <svg
          aria-hidden="true"
          viewBox="0 0 800 600"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full pointer-events-none opacity-35"
        >
          <defs>
            <linearGradient id={`wrapped-grad-${activeTheme.id}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={activeTheme.canvasColors[1]} stopOpacity="0.45" />
              <stop offset="100%" stopColor={activeTheme.canvasColors[2]} stopOpacity="0.08" />
            </linearGradient>
          </defs>
          <circle
            cx="690"
            cy="95"
            r="155"
            fill="none"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="1.5"
          />
          <circle
            cx="690"
            cy="95"
            r="235"
            fill="none"
            stroke="rgba(255,255,255,0.07)"
            strokeWidth="1"
          />
          <path
            d="M0,470 C180,395 330,520 520,445 C650,395 735,435 800,405 L800,600 L0,600 Z"
            fill={`url(#wrapped-grad-${activeTheme.id})`}
          />
          <path
            d="M0,515 C220,445 410,555 620,490 C710,462 765,480 800,465"
            fill="none"
            stroke="rgba(255,255,255,0.16)"
            strokeWidth="1.5"
          />
        </svg>

        {/* Oberer Story-Header: Progress-Balken, Zeitraum-Tabs & Schließen */}
        <div
          className={`relative z-10 ${
            displayInfo.isTv
              ? isCompactTv
                ? 'px-4 pt-2.5 pb-2 space-y-1.5'
                : 'px-6 pt-3.5 pb-2.5 space-y-2'
              : 'px-4 sm:px-6 pt-4 pb-3 space-y-3'
          } border-b border-white/10 bg-black/25 backdrop-blur-sm shrink-0`}
        >
          {/* 6-teilige Story-Leiste */}
          <div className="grid grid-cols-6 gap-1.5" aria-label="Rückblick-Fortschritt">
            {SLIDE_THEMES.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setAutoAdvance(false);
                  setSlideIndex(idx);
                }}
                aria-label={`Folie ${idx + 1}: ${s.eyebrow}`}
                className="py-1.5 group focus:outline-none"
              >
                <span className="block h-1.5 w-full rounded-sm bg-white/15 overflow-hidden">
                  <span
                    className={`block h-full transition-all duration-300 ${
                      idx <= slideIndex ? 'bg-amber-400 w-full' : 'w-0'
                    }`}
                  />
                </span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-amber-400/20 border border-amber-400/50 text-amber-300 flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="font-display text-sm font-bold text-white leading-tight truncate">
                  Enten Wrapped · {summary.periodLabel}
                </p>
                <p className="text-[11px] font-mono text-slate-300 tabular-nums truncate">
                  {summary.dateRangeLabel} · Folie {slideIndex + 1}/{totalSlides}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {/* Zeitraum-Umschalter: Woche / Monat / Jahr */}
              <div className="inline-flex rounded-xl bg-black/50 border border-white/15 p-0.5">
                {(['week', 'month', 'year'] as EntenWrappedPeriod[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => {
                      setPeriod(p);
                      setSlideIndex(0);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      period === p
                        ? 'bg-amber-400 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {PERIOD_LABELS[p]}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setAutoAdvance((prev) => !prev)}
                aria-label={autoAdvance ? 'Auto-Weiterschaltung pausieren' : 'Auto-Weiterschaltung starten'}
                title={autoAdvance ? 'Pausieren' : 'Automatisch abspielen'}
                className="min-h-[36px] min-w-[36px] rounded-xl bg-black/50 hover:bg-white/10 border border-white/15 text-slate-200 flex items-center justify-center transition-colors"
              >
                {autoAdvance ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label="Rückblick schließen"
                className="min-h-[36px] min-w-[36px] rounded-xl bg-black/50 hover:bg-white/10 border border-white/15 text-slate-200 flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Hauptbühne der aktuellen Story-Folie */}
        <div
          className={`relative z-10 flex-1 min-h-0 overflow-y-auto ${
            displayInfo.isTv
              ? isCompactTv
                ? 'px-4 sm:px-6 py-3'
                : 'px-6 sm:px-8 py-4'
              : 'px-5 sm:px-8 py-6'
          } flex flex-col`}
        >
          <div className="my-auto w-full">
          {slideIndex === 0 && (
            <div className={isCompactTv ? 'space-y-3.5' : displayInfo.isTv ? 'space-y-4' : 'space-y-6'}>
              <div>
                <p className={`text-xs font-mono uppercase tracking-wider ${activeTheme.accentText}`}>
                  {activeTheme.eyebrow}
                </p>
                <h2
                  className={`font-display ${
                    isCompactTv
                      ? 'text-2xl sm:text-3xl mt-1'
                      : displayInfo.isTv
                        ? 'text-3xl sm:text-4xl mt-1.5'
                        : 'text-3xl sm:text-5xl mt-2'
                  } font-extrabold text-white tracking-tight tabular-nums`}
                >
                  {summary.totalMinutes > 0
                    ? `${formatHoursDecimal(summary.totalMinutes)} Stunden`
                    : 'Noch kein Eintrag'}
                </h2>
                <p
                  className={`${
                    isCompactTv ? 'text-xs sm:text-sm mt-1' : 'text-sm sm:text-base mt-2'
                  } text-slate-200 max-w-xl`}
                >
                  {summary.totalMinutes > 0
                    ? `In diesem ${summary.periodLabel} lief dein Heimkino insgesamt ${summary.totalMinutes.toLocaleString(
                        'de-DE'
                      )} Minuten auf dem NAS.`
                    : `Sobald du im Enten Player Filme, Serien oder Musik abspielst, zeigt dir Enten Wrapped hier deinen ${summary.periodLabel}.`}
                </p>
              </div>

              <div className={`grid grid-cols-2 sm:grid-cols-4 ${isCompactTv ? 'gap-2.5' : 'gap-3'}`}>
                <div className={`${isCompactTv ? 'p-3' : 'p-4'} rounded-2xl bg-black/45 border border-white/12 backdrop-blur-sm`}>
                  <div className="flex items-center gap-1.5 text-xs text-slate-300">
                    <Film className="w-3.5 h-3.5 text-amber-400" />
                    <span>Filme</span>
                  </div>
                  <p className={`font-display ${isCompactTv ? 'text-xl mt-1' : 'text-2xl mt-1.5'} font-bold text-white tabular-nums`}>
                    {summary.moviesCount}
                  </p>
                  <p className="text-[11px] font-mono text-slate-400 tabular-nums">
                    {formatHoursDecimal(summary.movieMinutes)} Std.
                  </p>
                </div>

                <div className={`${isCompactTv ? 'p-3' : 'p-4'} rounded-2xl bg-black/45 border border-white/12 backdrop-blur-sm`}>
                  <div className="flex items-center gap-1.5 text-xs text-slate-300">
                    <Tv className="w-3.5 h-3.5 text-sky-400" />
                    <span>Serienfolgen</span>
                  </div>
                  <p className={`font-display ${isCompactTv ? 'text-xl mt-1' : 'text-2xl mt-1.5'} font-bold text-white tabular-nums`}>
                    {summary.episodesCount}
                  </p>
                  <p className="text-[11px] font-mono text-slate-400 tabular-nums">
                    {formatHoursDecimal(summary.seriesMinutes)} Std.
                  </p>
                </div>

                <div className={`${isCompactTv ? 'p-3' : 'p-4'} rounded-2xl bg-black/45 border border-white/12 backdrop-blur-sm`}>
                  <div className="flex items-center gap-1.5 text-xs text-slate-300">
                    <Calendar className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Aktive Tage</span>
                  </div>
                  <p className={`font-display ${isCompactTv ? 'text-xl mt-1' : 'text-2xl mt-1.5'} font-bold text-white tabular-nums`}>
                    {summary.activeDays}
                  </p>
                  <p className="text-[11px] font-mono text-slate-400 tabular-nums">
                    {summary.titlesCount} Titel
                  </p>
                </div>

                <div className={`${isCompactTv ? 'p-3' : 'p-4'} rounded-2xl bg-black/45 border border-white/12 backdrop-blur-sm`}>
                  <div className="flex items-center gap-1.5 text-xs text-slate-300">
                    <Flame className="w-3.5 h-3.5 text-orange-400" />
                    <span>Längste Serie</span>
                  </div>
                  <p className={`font-display ${isCompactTv ? 'text-xl mt-1' : 'text-2xl mt-1.5'} font-bold text-white tabular-nums`}>
                    {summary.longestStreakDays} Tage
                  </p>
                  <p className="text-[11px] font-mono text-slate-400 tabular-nums">
                    {summary.musicMinutes > 0
                      ? `${summary.musicMinutes} Min. Musik`
                      : 'Am Stück aktiv'}
                  </p>
                </div>
              </div>
            </div>
          )}

          {slideIndex === 1 && (
            <div className={isCompactTv ? 'space-y-3' : displayInfo.isTv ? 'space-y-4' : 'space-y-6'}>
              <div>
                <p className={`text-xs font-mono uppercase tracking-wider ${activeTheme.accentText}`}>
                  {activeTheme.eyebrow}
                </p>
                <h2
                  className={`font-display ${
                    isCompactTv ? 'text-2xl mt-1' : 'text-3xl sm:text-4xl mt-2'
                  } font-extrabold text-white`}
                >
                  {summary.topGenres[0]?.genre
                    ? `Platz 1: ${summary.topGenres[0].genre}`
                    : 'Dein Genre-Mix'}
                </h2>
                <p className={`${isCompactTv ? 'text-xs mt-1' : 'text-sm mt-1.5'} text-slate-200`}>
                  {summary.topGenres[0]
                    ? `${summary.topGenres[0].percentage}% deiner Spielzeit entfielen auf ${summary.topGenres[0].genre}.`
                    : 'Schau dir Filme oder Serien an, um deine Favoriten-Genres aufzuschlüsseln.'}
                </p>
              </div>

              <div className={isCompactTv ? 'space-y-2' : 'space-y-3'}>
                {summary.topGenres.length > 0 ? (
                  summary.topGenres.slice(0, isCompactTv ? 3 : 4).map((g, idx) => (
                    <div
                      key={g.genre}
                      className={`${isCompactTv ? 'p-2.5 space-y-1.5' : 'p-3.5 space-y-2'} rounded-2xl bg-black/45 border border-white/10`}
                    >
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="font-semibold text-white">
                          <span className="font-mono text-emerald-300 mr-2 tabular-nums">
                            #{idx + 1}
                          </span>
                          {g.genre}
                        </span>
                        <span className="font-mono text-xs text-slate-300 tabular-nums">
                          {g.hours} Std. · {g.percentage}%
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-md bg-white/10 overflow-hidden">
                        <div
                          className={`h-full rounded-md ${activeTheme.barFill} transition-all duration-500`}
                          style={{ width: `${Math.max(4, Math.min(100, g.percentage))}%` }}
                        />
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="p-5 rounded-2xl bg-black/40 border border-white/10 text-sm text-slate-300">
                    Noch keine Genre-Daten in diesem Zeitraum vorhanden.
                  </div>
                )}
              </div>

              {/* Film / Serie / Musik Anteil-Leiste */}
              <div className="p-4 rounded-2xl bg-black/45 border border-white/10 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Film className="w-3.5 h-3.5 text-amber-400" />
                    Filme {Math.round((summary.movieMinutes / totalGenreBase) * 100)}%
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Tv className="w-3.5 h-3.5 text-sky-400" />
                    Serien {Math.round((summary.seriesMinutes / totalGenreBase) * 100)}%
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Music className="w-3.5 h-3.5 text-emerald-400" />
                    Musik {Math.round((summary.musicMinutes / totalGenreBase) * 100)}%
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-md bg-white/10 overflow-hidden flex">
                  <div
                    className="h-full bg-amber-400"
                    style={{ width: `${(summary.movieMinutes / totalGenreBase) * 100}%` }}
                  />
                  <div
                    className="h-full bg-sky-400"
                    style={{ width: `${(summary.seriesMinutes / totalGenreBase) * 100}%` }}
                  />
                  <div
                    className="h-full bg-emerald-400"
                    style={{ width: `${(summary.musicMinutes / totalGenreBase) * 100}%` }}
                  />
                </div>
              </div>
            </div>
          )}

          {slideIndex === 2 && (
            <div className={isCompactTv ? 'space-y-3' : 'space-y-4'}>
              <p className={`text-xs font-mono uppercase tracking-wider ${activeTheme.accentText}`}>
                {activeTheme.eyebrow}
              </p>
              {topTitle ? (
                <div
                  className={`flex flex-col sm:flex-row items-center ${
                    isCompactTv ? 'gap-4 p-3.5' : 'gap-6 p-5 sm:p-6'
                  } rounded-3xl bg-black/45 border border-white/15 backdrop-blur-md`}
                >
                  <div
                    className={`relative ${
                      isCompactTv ? 'w-28 sm:w-32' : displayInfo.isTv ? 'w-32 sm:w-40' : 'w-36 sm:w-44'
                    } aspect-[2/3] rounded-2xl overflow-hidden border border-violet-300/40 shadow-2xl shrink-0 bg-slate-900`}
                  >
                    <img
                      src={resolveTopCover(topTitle)}
                      alt={topTitle.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-amber-400 text-slate-950 font-mono text-xs font-bold shadow">
                      #1
                    </div>
                  </div>
                  <div className="min-w-0 flex-1 space-y-2.5 text-center sm:text-left">
                    <h2
                      className={`font-display ${
                        isCompactTv ? 'text-xl sm:text-2xl' : 'text-2xl sm:text-4xl'
                      } font-extrabold text-white leading-tight`}
                    >
                      {topTitle.title}
                    </h2>
                    <p className="text-sm text-slate-300">
                      {topTitle.mediaType === 'series'
                        ? 'Serie'
                        : topTitle.mediaType === 'music'
                          ? 'Musik'
                          : 'Film'}{' '}
                      · {topTitle.genre}
                      {topTitle.year ? ` · ${topTitle.year}` : ''}
                    </p>
                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
                      <span className="px-3 py-1.5 rounded-xl bg-violet-500/20 border border-violet-400/40 text-xs font-mono text-violet-100 tabular-nums">
                        <Clock className="w-3.5 h-3.5 inline mr-1.5 text-violet-300" />
                        {topTitle.minutes} Min. geschaut
                      </span>
                      {topTitle.episodesWatched > 0 && (
                        <span className="px-3 py-1.5 rounded-xl bg-white/10 border border-white/15 text-xs font-mono text-slate-100 tabular-nums">
                          {topTitle.episodesWatched} Folgen
                        </span>
                      )}
                      {topTitle.userRating && (
                        <span className="px-3 py-1.5 rounded-xl bg-amber-400/15 border border-amber-400/40 text-xs font-mono text-amber-200 tabular-nums inline-flex items-center gap-1">
                          <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                          <span>{topTitle.userRating}/10</span>
                        </span>
                      )}
                    </div>
                    {onPlayMediaId && libraryById.has(topTitle.mediaId) && (
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onPlayMediaId(topTitle.mediaId);
                          }}
                          className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold inline-flex items-center gap-2 transition-colors"
                        >
                          <Play className="w-4 h-4 fill-current" />
                          <span>Erneut abspielen</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="p-6 rounded-2xl bg-black/45 border border-white/12 text-center space-y-2">
                  <Trophy className="w-10 h-10 text-violet-300 mx-auto" />
                  <h3 className="font-display text-xl font-bold text-white">
                    Dein Spitzenreiter wartet
                  </h3>
                  <p className="text-sm text-slate-300">
                    In diesem Zeitraum wurde noch kein Titel vollständig verbucht.
                  </p>
                </div>
              )}
            </div>
          )}

          {slideIndex === 3 && (
            <div className={isCompactTv ? 'space-y-3' : 'space-y-5'}>
              <div>
                <p className={`text-xs font-mono uppercase tracking-wider ${activeTheme.accentText}`}>
                  {activeTheme.eyebrow}
                </p>
                <h2
                  className={`font-display ${
                    isCompactTv ? 'text-2xl mt-1' : 'text-3xl sm:text-4xl mt-2'
                  } font-extrabold text-white`}
                >
                  {summary.peakWeekday} · {summary.peakTimeWindow}
                </h2>
                <p className={`${isCompactTv ? 'text-xs mt-1' : 'text-sm mt-1.5'} text-slate-200`}>
                  Das war dein stärkstes Zeitfenster im {summary.periodLabel}.
                </p>
              </div>

              {/* Grafisches Balkendiagramm */}
              <div className={`${isCompactTv ? 'p-3' : 'p-4 sm:p-5'} rounded-2xl bg-black/45 border border-white/12`}>
                <div
                  className={`${
                    isCompactTv ? 'h-32' : displayInfo.isTv ? 'h-40 sm:h-48' : 'h-44 sm:h-52'
                  } flex items-end gap-2 sm:gap-3`}
                >
                  {summary.dayBars.slice(0, 14).map((bar) => {
                    const pct = Math.max(
                      bar.minutes > 0 ? 10 : 3,
                      Math.round((bar.minutes / maxDayBar) * 100)
                    );
                    return (
                      <div
                        key={bar.label}
                        className="flex-1 min-w-0 h-full flex flex-col items-center justify-end gap-1.5"
                      >
                        <span className="text-[10px] font-mono text-sky-200/90 tabular-nums truncate">
                          {bar.minutes > 0 ? `${bar.minutes}m` : ''}
                        </span>
                        <div className="w-full max-w-[34px] flex-1 flex items-end">
                          <div
                            className={`w-full rounded-t-lg transition-all duration-500 ${
                              bar.minutes > 0 ? activeTheme.barFill : 'bg-white/10'
                            }`}
                            style={{ height: `${pct}%` }}
                          />
                        </div>
                        <span className="text-[10px] sm:text-[11px] font-mono text-slate-300 truncate max-w-full">
                          {bar.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {slideIndex === 4 && (
            <div className={isCompactTv ? 'space-y-2.5' : 'space-y-4'}>
              <div>
                <p className={`text-xs font-mono uppercase tracking-wider ${activeTheme.accentText}`}>
                  {activeTheme.eyebrow}
                </p>
                <h2
                  className={`font-display ${
                    isCompactTv ? 'text-xl mt-1' : 'text-2xl sm:text-3xl mt-1.5'
                  } font-extrabold text-white`}
                >
                  Deine Top 5 im {summary.periodLabel}
                </h2>
              </div>

              <div className={isCompactTv ? 'space-y-1.5' : 'space-y-2.5'}>
                {summary.topItems.length > 0 ? (
                  summary.topItems.slice(0, 5).map((entry, idx) => (
                    <div
                      key={`${entry.mediaId}-${idx}`}
                      className={`${
                        isCompactTv ? 'p-2 rounded-xl' : 'p-3 rounded-2xl'
                      } bg-black/45 border border-white/12 flex items-center justify-between gap-3`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-6 text-center font-display ${
                            isCompactTv ? 'text-base' : 'text-lg'
                          } font-extrabold tabular-nums shrink-0 ${
                            idx === 0 ? 'text-amber-400' : 'text-slate-400'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <img
                          src={resolveTopCover(entry)}
                          alt={entry.title}
                          referrerPolicy="no-referrer"
                          className={`${
                            isCompactTv ? 'w-7 h-10' : 'w-10 h-14'
                          } rounded-lg object-cover border border-white/15 shrink-0 bg-slate-900`}
                        />
                        <div className="min-w-0">
                          <p className="font-display text-sm sm:text-base font-semibold text-white truncate">
                            {entry.title}
                          </p>
                          <p className="text-xs text-slate-300 truncate">
                            {entry.genre}
                            {entry.episodesWatched > 0
                              ? ` · ${entry.episodesWatched} Folgen`
                              : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono text-xs sm:text-sm font-semibold text-amber-300 tabular-nums">
                          {entry.minutes} Min.
                        </span>
                        {onPlayMediaId && libraryById.has(entry.mediaId) && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onPlayMediaId(entry.mediaId);
                            }}
                            aria-label={`${entry.title} abspielen`}
                            className="w-8 h-8 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 flex items-center justify-center transition-colors"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="p-5 rounded-2xl bg-black/40 border border-white/10 text-sm text-slate-300">
                    Noch keine Top-5-Liste für diesen Zeitraum verfügbar.
                  </div>
                )}
              </div>
            </div>
          )}

          {slideIndex === 5 && (
            <div className={isCompactTv ? 'space-y-3' : 'space-y-5'}>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-400/20 border border-amber-400/45 text-xs font-mono text-amber-200">
                    <TrendingUp className="w-3.5 h-3.5" />
                    <span>{summary.archetypeTag}</span>
                  </span>
                  <h2
                    className={`font-display ${
                      isCompactTv ? 'text-2xl mt-1.5' : 'text-3xl sm:text-4xl mt-2.5'
                    } font-extrabold text-white`}
                  >
                    {summary.archetypeTitle}
                  </h2>
                  <p className={`${isCompactTv ? 'text-xs mt-1' : 'text-sm mt-1.5'} text-slate-200 max-w-xl`}>
                    {summary.archetypeSubtitle}
                  </p>
                </div>
              </div>

              <div className={`grid sm:grid-cols-2 ${isCompactTv ? 'gap-2.5' : 'gap-3'}`}>
                <div className={`${isCompactTv ? 'p-3' : 'p-4'} rounded-2xl bg-black/45 border border-white/12 space-y-2`}>
                  <p className="text-xs font-mono uppercase tracking-wider text-amber-300">
                    Highlights ({summary.periodLabel})
                  </p>
                  <ul className="space-y-1.5 text-xs sm:text-sm text-slate-200">
                    {summary.highlights.map((hl, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="text-amber-400 font-bold">·</span>
                        <span>{hl}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className={`${isCompactTv ? 'p-3' : 'p-4'} rounded-2xl bg-black/45 border border-white/12 grid grid-cols-2 gap-3`}>
                  <div>
                    <p className="text-[11px] text-slate-400">Spielzeit</p>
                    <p className="font-display text-xl font-bold text-amber-300 tabular-nums">
                      {formatHoursDecimal(summary.totalMinutes)} Std.
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-400">Top-Genre</p>
                    <p className="font-display text-lg font-bold text-white truncate">
                      {summary.topGenres[0]?.genre || '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-400">Aktive Tage</p>
                    <p className="font-display text-xl font-bold text-white tabular-nums">
                      {summary.activeDays}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-400">Spitzenreiter</p>
                    <p className="font-display text-sm font-semibold text-emerald-300 truncate">
                      {topTitle?.title || '—'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  disabled={shareBusy}
                  onClick={() => void handleDownloadSharePng()}
                  className={`${
                    isCompactTv ? 'min-h-[38px] px-3.5 py-2' : 'min-h-[44px] px-4 py-2.5'
                  } rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors`}
                >
                  <Download className="w-4 h-4" />
                  <span>
                    {shareBusy
                      ? 'Erstelle Grafikkarte…'
                      : shareDone
                        ? 'Grafik gespeichert!'
                        : 'Share-Karte als PNG herunterladen'}
                  </span>
                </button>
                <span className="text-xs text-slate-400">
                  Wischen oder Pfeiltasten zum Wechseln
                </span>
              </div>
            </div>
          )}
          </div>
        </div>

        {/* Untere Story-Navigation */}
        <div
          className={`relative z-10 ${
            displayInfo.isTv
              ? isCompactTv
                ? 'px-4 py-2'
                : 'px-6 py-3'
              : 'px-4 sm:px-6 py-3.5'
          } border-t border-white/10 bg-black/35 backdrop-blur-sm flex items-center justify-between gap-3 shrink-0`}
        >
          <button
            type="button"
            onClick={() => {
              setAutoAdvance(false);
              goPrevSlide();
            }}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white flex items-center gap-1.5 transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Zurück</span>
          </button>

          <div className="flex items-center gap-1.5">
            {SLIDE_THEMES.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setAutoAdvance(false);
                  setSlideIndex(idx);
                }}
                aria-label={`Zu Folie ${idx + 1}`}
                className={`h-2 rounded-sm transition-all ${
                  idx === slideIndex ? 'w-6 bg-amber-400' : 'w-2 bg-white/25 hover:bg-white/45'
                }`}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              setAutoAdvance(false);
              if (slideIndex + 1 >= totalSlides) onClose();
              else goNextSlide();
            }}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition-colors"
          >
            <span>{slideIndex + 1 >= totalSlides ? 'Fertig' : 'Weiter'}</span>
            {slideIndex + 1 < totalSlides && <ChevronRight className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </div>
  );
};
