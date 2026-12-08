import type { NasMediaItem } from '../types/marcente';

export function extractDecade(year?: number | null): number | null {
  if (typeof year !== 'number' || !Number.isFinite(year) || year < 1920 || year > 2099) {
    return null;
  }
  return Math.floor(year / 10) * 10;
}

export function formatDecadeLabel(decade: number): string {
  return `${decade}er`;
}

export function tokenizeMusicGenres(genre?: string | null): string[] {
  if (!genre || typeof genre !== 'string') return [];
  const raw = genre
    .toLowerCase()
    .split(/[&,/;+|]+/)
    .map((part) => part.trim())
    .filter((part) => part.length >= 2 && part !== 'musik' && part !== 'music');
  return Array.from(new Set(raw));
}

export interface EndlessMixPickResult {
  tracks: NasMediaItem[];
  reason: string;
  matchedGenre: string | null;
  matchedDecade: number | null;
}

export function pickEndlessMixTracks(
  seedItem: NasMediaItem,
  libraryItems: NasMediaItem[],
  excludeIds: Set<string>,
  count = 5
): EndlessMixPickResult {
  const allMusic = libraryItems.filter((item) => item.kind === 'music');
  if (allMusic.length === 0) {
    return { tracks: [], reason: '', matchedGenre: null, matchedDecade: null };
  }

  const seedGenreFull = (seedItem.genre || '').trim().toLowerCase();
  const seedTokens = new Set(tokenizeMusicGenres(seedItem.genre));
  const seedDecade = extractDecade(seedItem.year);
  const seedMoods = new Set((seedItem.moodTags ?? []).map((m) => m.trim().toLowerCase()).filter(Boolean));
  const seedArtist = (seedItem.musicArtist || '').trim().toLowerCase();

  let pool = allMusic.filter((item) => item.id !== seedItem.id && !excludeIds.has(item.id));
  // If user exhausted every unplayed track in a compact library, recycle tracks except the immediate current track
  if (pool.length === 0) {
    pool = allMusic.filter((item) => item.id !== seedItem.id);
  }
  if (pool.length === 0) {
    return { tracks: [], reason: '', matchedGenre: null, matchedDecade: null };
  }

  const scored = pool.map((candidate) => {
    let score = 0;
    const candGenreFull = (candidate.genre || '').trim().toLowerCase();
    const candTokens = tokenizeMusicGenres(candidate.genre);
    const candDecade = extractDecade(candidate.year);

    if (seedGenreFull && candGenreFull && candGenreFull === seedGenreFull) {
      score += 55;
    } else {
      let overlap = 0;
      for (const tok of candTokens) {
        if (seedTokens.has(tok)) overlap += 1;
      }
      score += overlap * 28;
    }

    if (seedDecade !== null && candDecade !== null) {
      if (candDecade === seedDecade) {
        score += 32;
      } else if (Math.abs(candDecade - seedDecade) === 10) {
        score += 14;
      }
    }

    if (candidate.moodTags?.length && seedMoods.size > 0) {
      for (const tag of candidate.moodTags) {
        if (seedMoods.has(tag.trim().toLowerCase())) {
          score += 10;
        }
      }
    }

    const candArtist = (candidate.musicArtist || '').trim().toLowerCase();
    if (seedArtist && candArtist && candArtist !== seedArtist) {
      // Subtle variety boost when multiple matching tracks exist across artists
      score += 4;
    }

    // Small deterministic-ish jitter to keep endless sessions fresh
    score += Math.random() * 6;

    return { candidate, score, candDecade };
  });

  scored.sort((a, b) => b.score - a.score);
  const picked = scored.slice(0, Math.max(1, count)).map((entry) => entry.candidate);

  const primaryMatchedGenre =
    picked.find((t) => tokenizeMusicGenres(t.genre).some((tok) => seedTokens.has(tok)))?.genre ||
    (seedItem.genre ? seedItem.genre : null);
  const primaryMatchedDecade =
    picked.some((t) => extractDecade(t.year) === seedDecade) && seedDecade !== null
      ? seedDecade
      : extractDecade(picked[0]?.year);

  const reasonParts: string[] = [];
  if (primaryMatchedGenre) reasonParts.push(primaryMatchedGenre);
  if (primaryMatchedDecade !== null) reasonParts.push(formatDecadeLabel(primaryMatchedDecade));

  const reason =
    reasonParts.length > 0
      ? `Endlos-Mix: ${reasonParts.join(' · ')}`
      : 'Endlos-Mix: Passende Titel aus deiner Musiksammlung';

  return {
    tracks: picked,
    reason,
    matchedGenre: primaryMatchedGenre,
    matchedDecade: primaryMatchedDecade,
  };
}
