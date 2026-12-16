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

export type LearningActionType = 'play' | 'progress' | 'mark_watched' | 'watchlist_add' | 'collection_save';

export interface LearningActionRecord {
  type: LearningActionType;
  mediaId?: string;
  timestamp?: string;
}

export interface RecentActionSignals {
  boostByMediaId: Map<string, number>;
  uniquePlayMediaCount: number;
  uniqueWatchlistMediaCount: number;
}

/**
 * Prevent frequent playback-progress writes from dominating recommendations.
 * For each media item and action type only the strongest recent event counts.
 */
export function buildRecentActionSignals(actions: readonly LearningActionRecord[], nowMs = Date.now()): RecentActionSignals {
  const perMedia = new Map<string, Map<LearningActionType, number>>();
  const playIds = new Set<string>();
  const watchlistIds = new Set<string>();
  for (const action of actions) {
    if (!action.mediaId) continue;
    const timestamp = action.timestamp ? Date.parse(action.timestamp) : Number.NaN;
    const ageDays = Number.isFinite(timestamp) ? Math.max(0, (nowMs - timestamp) / 86_400_000) : 30;
    const ageMultiplier = ageDays <= 2 ? 1 : ageDays <= 7 ? 0.75 : ageDays <= 30 ? 0.4 : 0.15;
    const base = action.type === 'play' ? 14 : action.type === 'progress' ? 3 : action.type === 'mark_watched' ? 9 : action.type === 'watchlist_add' ? 12 : 6;
    const points = Math.round(base * ageMultiplier);
    const signals = perMedia.get(action.mediaId) ?? new Map<LearningActionType, number>();
    signals.set(action.type, Math.max(signals.get(action.type) ?? 0, points));
    perMedia.set(action.mediaId, signals);
    if (action.type === 'play') playIds.add(action.mediaId);
    if (action.type === 'watchlist_add') watchlistIds.add(action.mediaId);
  }
  const boostByMediaId = new Map<string, number>();
  for (const [mediaId, signals] of perMedia) {
    const total = Array.from(signals.values()).reduce((sum, value) => sum + value, 0);
    boostByMediaId.set(mediaId, Math.min(28, total));
  }
  return { boostByMediaId, uniquePlayMediaCount: playIds.size, uniqueWatchlistMediaCount: watchlistIds.size };
}
