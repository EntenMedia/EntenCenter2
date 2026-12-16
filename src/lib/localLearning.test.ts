import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCompactLearningProfile,
  buildRecentActionSignals,
  isNewPlaybackSession,
  type LearningActionRecord,
} from './localLearning.ts';

const base = {
  hadPreviousEntry: true,
  previousUpdatedAt: '2026-12-01T10:00:00.000Z',
  nowIso: '2026-12-01T11:00:00.000Z',
  previousWatchedMinutes: 42,
  currentWatchedMinutes: 42,
  gapMs: 30 * 60 * 1000,
};

test('counts the first recorded playback as a new session', () => {
  assert.equal(isNewPlaybackSession({ ...base, hadPreviousEntry: false }), true);
});

test('does not count a long pause followed by resume at the same position', () => {
  assert.equal(isNewPlaybackSession(base), false);
});

test('does not count forward progress after a long pause as a rewatch', () => {
  assert.equal(isNewPlaybackSession({ ...base, currentWatchedMinutes: 45 }), false);
});

test('counts a restart after a long pause', () => {
  assert.equal(isNewPlaybackSession({ ...base, currentWatchedMinutes: 2 }), true);
});

test('counts a different series episode after a long pause', () => {
  assert.equal(isNewPlaybackSession({
    ...base,
    previousSeason: 1,
    previousEpisode: 2,
    currentSeason: 1,
    currentEpisode: 3,
  }), true);
});

test('does not count a restart-like seek during a short session', () => {
  assert.equal(isNewPlaybackSession({
    ...base,
    nowIso: '2026-12-01T10:05:00.000Z',
    currentWatchedMinutes: 2,
  }), false);
});

test('learning profile is isolated by normalized user and excludes invalid counters', () => {
  const profile = buildCompactLearningProfile([
    { username: ' Alice ', mediaId: 'movie-1', playSessionCount: 3 },
    { username: 'bob', mediaId: 'movie-2', playSessionCount: 9 },
    { username: 'alice', mediaId: 'movie-3', playSessionCount: 0 },
    { username: 'alice', mediaId: 'movie-4', playSessionCount: 1.5 },
  ], 'alice');
  assert.deepEqual(profile, [{ mediaId: 'movie-1', playSessionCount: 3 }]);
});

test('recent action scoring caps progress spam and counts unique items', () => {
  const now = Date.parse('2026-12-16T12:00:00.000Z');
  const actions: LearningActionRecord[] = Array.from({ length: 20 }, () => ({
    type: 'progress',
    mediaId: 'film-a',
    timestamp: '2026-12-16T11:00:00.000Z',
  }));
  actions.push({ type: 'play', mediaId: 'film-a', timestamp: '2026-12-16T11:30:00.000Z' });
  actions.push({ type: 'play', mediaId: 'film-b', timestamp: '2026-12-16T11:30:00.000Z' });
  actions.push({ type: 'watchlist_add', mediaId: 'film-a', timestamp: '2026-12-16T11:45:00.000Z' });
  const signals = buildRecentActionSignals(actions, now);
  assert.equal(signals.uniquePlayMediaCount, 2);
  assert.equal(signals.uniqueWatchlistMediaCount, 1);
  assert.equal(signals.boostByMediaId.get('film-a'), 28);
  assert.equal(signals.boostByMediaId.get('film-b'), 14);
});
