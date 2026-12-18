export interface WatchTrendSourceRow {
  watchedMinutes: number;
  episodesWatched?: number;
  mediaType?: string;
  timestamp?: string | null;
  watchedWithoutDate?: boolean;
}

export interface WatchPeriodTrendTotals {
  weekHours: number;
  monthHours: number;
  yearHours: number;
}

export interface WatchPeriodTrendsResult {
  totals: WatchPeriodTrendTotals;
  weeklyTrend: Array<{ label: string; hours: number; episodes: number }>;
  monthlyTrend: Array<{ label: string; hours: number }>;
  yearlyTrend: Array<{ label: string; hours: number }>;
}

const WEEKDAY_SHORT_MON_FIRST = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'] as const;
const MONTH_SHORT_DE = [
  'Jan',
  'Feb',
  'Mär',
  'Apr',
  'Mai',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Okt',
  'Nov',
  'Dez',
] as const;

/**
 * Parses a watch timestamp into a local Date.
 * Date-only ISO strings (YYYY-MM-DD) are interpreted as local midnight so
 * release dates never shift into the previous day in negative UTC offsets.
 */
export function parseLocalWatchDate(raw?: string | null): Date | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (dateOnly) {
    const year = Number(dateOnly[1]);
    const month = Number(dateOnly[2]);
    const day = Number(dateOnly[3]);
    const d = new Date(year, month - 1, day, 12, 0, 0, 0);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(trimmed);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Returns local Monday 00:00:00.000 of the calendar week containing `now`.
 */
export function getCalendarWeekStartLocal(now: Date): Date {
  const day = now.getDay(); // 0=So..6=Sa
  const daysSinceMonday = (day + 6) % 7;
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysSinceMonday, 0, 0, 0, 0);
}

/**
 * Picks the latest valid watch timestamp across remaining watched episodes and
 * external seasons so marking an older season ("Als Release gesehen") never
 * overwrites a newer watch timestamp.
 */
export function pickLatestWatchTimestamp(
  candidates: Array<{ watchedAt?: string | null; watchedWithoutDate?: boolean }>
): { lastWatchedAt: string | null; watchedWithoutDate: boolean } {
  let latestRaw: string | null = null;
  let latestMs = -Infinity;
  let sawUndated = false;

  for (const entry of candidates) {
    if (entry.watchedWithoutDate || !entry.watchedAt) {
      sawUndated = true;
      continue;
    }
    const parsed = parseLocalWatchDate(entry.watchedAt);
    if (!parsed) {
      sawUndated = true;
      continue;
    }
    const ms = parsed.getTime();
    if (ms > latestMs) {
      latestMs = ms;
      latestRaw = entry.watchedAt;
    }
  }

  if (latestRaw) {
    return { lastWatchedAt: latestRaw, watchedWithoutDate: false };
  }
  return { lastWatchedAt: null, watchedWithoutDate: sawUndated };
}

function roundHours(minutes: number): number {
  if (minutes <= 0) return 0;
  return Number((minutes / 60).toFixed(1));
}

/**
 * Computes strictly time-bucketed watch totals and multi-bar chart series from
 * dated history rows only. Undated rows and entries outside a window are never
 * folded into the current week/month/year, and empty periods always return 0.
 */
export function computeWatchPeriodTrends(
  rows: WatchTrendSourceRow[],
  now: Date = new Date()
): WatchPeriodTrendsResult {
  const weekStart = getCalendarWeekStartLocal(now);
  const weekStartMs = weekStart.getTime();
  const weekEndMs = new Date(
    weekStart.getFullYear(),
    weekStart.getMonth(),
    weekStart.getDate() + 7,
    0,
    0,
    0,
    0
  ).getTime();

  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();
  const monthStartMs = new Date(currentYear, currentMonth, 1, 0, 0, 0, 0).getTime();
  const monthEndMs = new Date(currentYear, currentMonth + 1, 1, 0, 0, 0, 0).getTime();
  const yearStartMs = new Date(currentYear, 0, 1, 0, 0, 0, 0).getTime();
  const yearEndMs = new Date(currentYear + 1, 0, 1, 0, 0, 0, 0).getTime();

  const weekMins = [0, 0, 0, 0, 0, 0, 0];
  const weekEps = [0, 0, 0, 0, 0, 0, 0];
  const quarterMins = [0, 0, 0, 0];

  const monthBuckets = [-3, -2, -1, 0].map((offset) => {
    const start = new Date(currentYear, currentMonth + offset, 1, 0, 0, 0, 0);
    const end = new Date(currentYear, currentMonth + offset + 1, 1, 0, 0, 0, 0);
    return {
      label: MONTH_SHORT_DE[start.getMonth()],
      startMs: start.getTime(),
      endMs: end.getTime(),
      minutes: 0,
    };
  });

  let weekTotalMins = 0;
  let monthTotalMins = 0;
  let yearTotalMins = 0;

  for (const row of rows) {
    if (row.watchedWithoutDate || !row.timestamp) continue;
    const parsed = parseLocalWatchDate(row.timestamp);
    if (!parsed) continue;
    const ts = parsed.getTime();
    const mins = Math.max(0, Number(row.watchedMinutes) || 0);
    if (mins <= 0) continue;

    if (ts >= weekStartMs && ts < weekEndMs) {
      const idx = (parsed.getDay() + 6) % 7; // 0=Mo..6=So
      weekMins[idx] += mins;
      weekEps[idx] +=
        row.mediaType === 'series'
          ? Math.max(1, Math.round(row.episodesWatched ?? 1))
          : 0;
      weekTotalMins += mins;
    }

    if (ts >= monthStartMs && ts < monthEndMs) {
      monthTotalMins += mins;
    }

    for (const bucket of monthBuckets) {
      if (ts >= bucket.startMs && ts < bucket.endMs) {
        bucket.minutes += mins;
        break;
      }
    }

    if (ts >= yearStartMs && ts < yearEndMs) {
      const q = Math.min(3, Math.floor(parsed.getMonth() / 3));
      quarterMins[q] += mins;
      yearTotalMins += mins;
    }
  }

  return {
    totals: {
      weekHours: roundHours(weekTotalMins),
      monthHours: roundHours(monthTotalMins),
      yearHours: roundHours(yearTotalMins),
    },
    weeklyTrend: WEEKDAY_SHORT_MON_FIRST.map((label, idx) => ({
      label,
      hours: roundHours(weekMins[idx]),
      episodes: weekEps[idx],
    })),
    monthlyTrend: monthBuckets.map((bucket) => ({
      label: bucket.label,
      hours: roundHours(bucket.minutes),
    })),
    yearlyTrend: quarterMins.map((mins, idx) => ({
      label: `Q${idx + 1}`,
      hours: roundHours(mins),
    })),
  };
}
