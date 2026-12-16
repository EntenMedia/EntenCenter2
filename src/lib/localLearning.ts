export interface LearningWatchRecord {
  username: string;
  mediaId: string;
  playSessionCount?: number;
}

export interface PlaybackSessionInput {
  hadPreviousEntry: boolean;
  previousUpdatedAt?: string;
  nowIso: string;
  previousWatchedMinutes?: number;
  currentWatchedMinutes: number;
  previousSeason?: number;
  previousEpisode?: number;
  currentSeason?: number;
  currentEpisode?: number;
  gapMs: number;
}

/**
 * A long pause alone is not a new viewing session: resuming at the same or a
 * later position must not inflate the rewatch signal. Count a new session
 * after a long gap only when playback starts over or the active episode changes.
 */
export function isNewPlaybackSession(input: PlaybackSessionInput): boolean {
  if (!input.hadPreviousEntry) return true;

  const previousAtMs = input.previousUpdatedAt ? Date.parse(input.previousUpdatedAt) : Number.NaN;
  const nowMs = Date.parse(input.nowIso);
  if (!Number.isFinite(previousAtMs) || !Number.isFinite(nowMs)) return true;

  const elapsedMs = nowMs - previousAtMs;
  if (elapsedMs <= input.gapMs) return false;

  const hasPreviousEpisode =
    typeof input.previousSeason === 'number' && Number.isFinite(input.previousSeason) &&
    typeof input.previousEpisode === 'number' && Number.isFinite(input.previousEpisode);
  const hasCurrentEpisode =
    typeof input.currentSeason === 'number' && Number.isFinite(input.currentSeason) &&
    typeof input.currentEpisode === 'number' && Number.isFinite(input.currentEpisode);
  if (
    hasPreviousEpisode &&
    hasCurrentEpisode &&
    (input.previousSeason !== input.currentSeason || input.previousEpisode !== input.currentEpisode)
  ) {
    return true;
  }

  const previousMinutes = Number(input.previousWatchedMinutes);
  const currentMinutes = Number(input.currentWatchedMinutes);
  if (!Number.isFinite(previousMinutes) || !Number.isFinite(currentMinutes)) return false;

  // A backward jump of at least three minutes after a long pause is a
  // conservative signal that the title was restarted rather than resumed.
  return previousMinutes - currentMinutes >= 3;
}

export function buildCompactLearningProfile(
  watches: readonly LearningWatchRecord[],
  normalizedUsername: string
): Array<{ mediaId: string; playSessionCount: number }> {
  return watches
    .filter((watch) =>
      watch.username.trim().toLowerCase() === normalizedUsername &&
      typeof watch.playSessionCount === 'number' &&
      Number.isSafeInteger(watch.playSessionCount) &&
      watch.playSessionCount > 0
    )
    .map((watch) => ({
      mediaId: watch.mediaId,
      playSessionCount: watch.playSessionCount as number,
    }));
}
