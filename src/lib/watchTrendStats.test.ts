import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeWatchPeriodTrends,
  getCalendarWeekStartLocal,
  pickLatestWatchTimestamp,
} from './watchTrendStats.ts';

test('returns 7 weekday, 4 month, and 4 quarter bars and never falls back to all-time totals', () => {
  // Wednesday, 16 Dec 2026
  const now = new Date(2026, 11, 16, 18, 0, 0);
  const res = computeWatchPeriodTrends(
    [
      // Season 1 released & watched last year ("Als Release gesehen")
      { watchedMinutes: 480, episodesWatched: 8, mediaType: 'series', timestamp: '2025-10-12' },
      // Undated watch
      { watchedMinutes: 120, episodesWatched: 2, mediaType: 'series', timestamp: null, watchedWithoutDate: true },
    ],
    now
  );

  assert.equal(res.weeklyTrend.length, 7);
  assert.deepEqual(
    res.weeklyTrend.map((b) => b.label),
    ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']
  );
  assert.equal(res.monthlyTrend.length, 4);
  assert.deepEqual(
    res.monthlyTrend.map((b) => b.label),
    ['Sep', 'Okt', 'Nov', 'Dez']
  );
  assert.equal(res.yearlyTrend.length, 4);
  assert.deepEqual(
    res.yearlyTrend.map((b) => b.label),
    ['Q1', 'Q2', 'Q3', 'Q4']
  );

  assert.equal(res.totals.weekHours, 0);
  assert.equal(res.totals.monthHours, 0);
  assert.equal(res.totals.yearHours, 0);
  assert.equal(res.weeklyTrend.every((b) => b.hours === 0), true);
  assert.equal(res.monthlyTrend.every((b) => b.hours === 0), true);
  assert.equal(res.yearlyTrend.every((b) => b.hours === 0), true);
});

test('buckets current week, previous months, and quarters accurately without leaking last year', () => {
  // Wednesday, 16 Dec 2026 (week Mon 14 Dec .. Sun 20 Dec)
  const now = new Date(2026, 11, 16, 18, 0, 0);
  const weekStart = getCalendarWeekStartLocal(now);
  assert.equal(weekStart.getFullYear(), 2026);
  assert.equal(weekStart.getMonth(), 11);
  assert.equal(weekStart.getDate(), 14);

  const res = computeWatchPeriodTrends(
    [
      // This week Monday (14 Dec 2026) -> 60 min
      { watchedMinutes: 60, episodesWatched: 1, mediaType: 'series', timestamp: '2026-12-14T20:00:00' },
      // This week Wednesday (16 Dec 2026) -> 90 min
      { watchedMinutes: 90, episodesWatched: 0, mediaType: 'movie', timestamp: '2026-12-16T15:00:00' },
      // Earlier in Dec 2026 (before this week) -> 120 min
      { watchedMinutes: 120, episodesWatched: 2, mediaType: 'series', timestamp: '2026-12-03T19:00:00' },
      // Oct 2026 (Q4) -> 180 min
      { watchedMinutes: 180, episodesWatched: 3, mediaType: 'series', timestamp: '2026-10-15' },
      // Feb 2026 (Q1) -> 60 min
      { watchedMinutes: 60, episodesWatched: 1, mediaType: 'movie', timestamp: '2026-02-20' },
      // Last year Season 1 release watch -> excluded from 2026 totals and bars
      { watchedMinutes: 600, episodesWatched: 10, mediaType: 'series', timestamp: '2025-12-15' },
    ],
    now
  );

  assert.equal(res.totals.weekHours, 2.5);
  assert.equal(res.weeklyTrend[0].hours, 1); // Mo
  assert.equal(res.weeklyTrend[0].episodes, 1);
  assert.equal(res.weeklyTrend[2].hours, 1.5); // Mi
  assert.equal(res.weeklyTrend[1].hours, 0); // Di

  assert.equal(res.totals.monthHours, 4.5);
  assert.deepEqual(
    res.monthlyTrend.map((b) => b.hours),
    [0, 3, 0, 4.5]
  );

  assert.equal(res.totals.yearHours, 8.5);
  assert.deepEqual(
    res.yearlyTrend.map((b) => b.hours),
    [1, 0, 0, 7.5]
  );
});

test('pickLatestWatchTimestamp preserves newer watch date when marking an older season as released', () => {
  const picked = pickLatestWatchTimestamp([
    { watchedAt: '2026-12-16T19:30:00.000Z', watchedWithoutDate: false },
    { watchedAt: '2025-04-10', watchedWithoutDate: false },
    { watchedAt: null, watchedWithoutDate: true },
  ]);

  assert.equal(picked.lastWatchedAt, '2026-12-16T19:30:00.000Z');
  assert.equal(picked.watchedWithoutDate, false);
});

test('pickLatestWatchTimestamp marks undated when only undated entries remain', () => {
  const picked = pickLatestWatchTimestamp([
    { watchedAt: null, watchedWithoutDate: true },
  ]);

  assert.equal(picked.lastWatchedAt, null);
  assert.equal(picked.watchedWithoutDate, true);
});
