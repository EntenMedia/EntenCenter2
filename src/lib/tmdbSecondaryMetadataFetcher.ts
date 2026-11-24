import type { MediaKind, MediaOnlineSearchCandidate, NasMediaItem } from '../types/marcente';
import { parseSeriesEpisodeInfo } from './mediaGrouping';
import { resolveNasUrl } from './nasClient';
import {
  cleanMediaTitleForLookup,
  cleanWikipediaDeTitle,
  dedupeCoverUrls,
  fetchBackendMetadataSearch,
  fetchExternalJson,
  fetchWikipediaSummaryDE,
  isLikelyEnglishText,
  isPlaceholderCoverUrl,
  stripHtmlTags,
  upscaleArtworkUrl,
} from './internetMediaService';

export type SecondaryMetadataSource =
  | 'tmdb-api'
  | 'tmdb+wikipedia-de'
  | 'itunes-de'
  | 'wikipedia-de'
  | 'none';

export interface SecondaryMetadataFetchResult {
  item: NasMediaItem;
  updated: boolean;
  fieldsUpdated: string[];
  source: SecondaryMetadataSource;
  tmdbMatched: boolean;
}

export interface SecondaryBatchEnrichmentResult {
  items: NasMediaItem[];
  enrichedCount: number;
  remainingCount: number;
  tmdbMatchedCount: number;
  updatedItemIds: string[];
}

export interface ServerSecondaryTmdbEnrichResponse {
  ok: boolean;
  tmdbConfigured: boolean;
  totalChecked: number;
  enrichedCount: number;
  remainingCount: number;
  updatedItems: Array<NasMediaItem & { coverKey?: string }>;
}

const PLACEHOLDER_SYNOPSIS_PREFIXES = [
  'beim nas-ordnerscan',
  'beim live-nas-ordnerscan',
  'direkt auf das nas hochgeladen',
  'direkt auf das entencenter nas hochgeladen',
  'neu auf dem nas hinzugefügt',
  'serie „',
];

const FILENAME_NOISE_REGEX =
  /\.(mkv|mp4|avi|mov|m4v|wmv|ts|webm|mpg|mpeg|flv)$|_|\b(1080p|2160p|720p|4k|uhd|x264|x265|hevc|bluray|blu-ray|web-dl|webdl|webrip|german|dl|hdr10|atmos|dts)\b/i;

export function isNasSynopsisIncomplete(synopsis?: string | null): boolean {
  const trimmed = (synopsis ?? '').trim();
  if (!trimmed || trimmed.length < 24) return true;
  const lower = trimmed.toLowerCase();
  if (PLACEHOLDER_SYNOPSIS_PREFIXES.some((prefix) => lower.startsWith(prefix))) {
    return true;
  }
  if (lower.endsWith('auf tmdb.') || lower.endsWith('im apple tv / itunes katalog.')) {
    return true;
  }
  return isLikelyEnglishText(trimmed);
}

export function isNasTitleUnlocalizedOrRaw(item: Pick<NasMediaItem, 'title' | 'originalTitle'>): boolean {
  const title = (item.title ?? '').trim();
  if (!title || title.length < 2) return true;
  if (FILENAME_NOISE_REGEX.test(title)) return true;
  // Title has not yet been matched against a German localized entry
  if (!item.originalTitle && /\b(the|of|and|with|return|awakens|chronicles|adventures)\b/i.test(title)) {
    return true;
  }
  return false;
}

/**
 * Determines whether internal NAS metadata for a media item is unavailable or incomplete
 * and should be completed by the secondary TMDB (de-DE) metadata fetcher.
 */
export function isInternalNasMetadataIncomplete(
  item: NasMediaItem,
  options?: { forceGermanRefresh?: boolean }
): boolean {
  if (item.kind === 'image' || item.kind === 'other' || item.kind === 'music') {
    return false;
  }
  const missingCover = !item.customCoverUrl && isPlaceholderCoverUrl(item.coverUrl);
  const missingSynopsis = isNasSynopsisIncomplete(item.synopsis);
  const rawOrUnlocalizedTitle = isNasTitleUnlocalizedOrRaw(item);
  const needsGermanVerification =
    Boolean(options?.forceGermanRefresh) &&
    (item.kind === 'movie' || item.kind === 'series') &&
    (!item.originalTitle || (item.tmdbId >= 100000 && item.tmdbId <= 999999));

  return missingCover || missingSynopsis || rawOrUnlocalizedTitle || needsGermanVerification;
}

function buildLookupQueryForItem(item: NasMediaItem): {
  query: string;
  searchKind: 'movie' | 'series';
  yearHint?: number;
} {
  const isSeries = item.kind === 'series';
  const rawSource = item.title || item.uploadedFileName || item.nasPath || '';
  const seriesParsed = isSeries
    ? parseSeriesEpisodeInfo(rawSource, item.nasPath).seriesTitle
    : '';
  const { query, yearHint } = cleanMediaTitleForLookup(
    isSeries ? seriesParsed || rawSource : rawSource
  );
  return {
    query: query.trim(),
    searchKind: isSeries ? 'series' : 'movie',
    yearHint: yearHint ?? (item.year >= 1920 && item.year <= 2035 ? item.year : undefined),
  };
}

function pickBestCandidate(
  candidates: MediaOnlineSearchCandidate[],
  searchKind: 'movie' | 'series',
  yearHint?: number
): MediaOnlineSearchCandidate | undefined {
  const matchingKind = candidates.filter((c) => c.kind === searchKind);
  const pool = matchingKind.length > 0 ? matchingKind : candidates;
  if (pool.length === 0) return undefined;
  if (yearHint) {
    const exactYear = pool.find((c) => c.year && Math.abs(c.year - yearHint) <= 1);
    if (exactYear) return exactYear;
  }
  return pool[0];
}

/**
 * Secondary metadata fetcher using TMDB (de-DE) via the authenticated backend API
 * with automatic German Wikipedia & iTunes DE fallback to fill missing German titles
 * and synopses when internal NAS metadata is unavailable or incomplete.
 */
export async function fetchSecondaryTmdbMetadataForItem(
  item: NasMediaItem,
  options?: { forceGermanRefresh?: boolean }
): Promise<SecondaryMetadataFetchResult> {
  if (item.kind === 'image' || item.kind === 'other' || item.kind === 'music') {
    return { item, updated: false, fieldsUpdated: [], source: 'none', tmdbMatched: false };
  }

  const forceGermanRefresh = Boolean(options?.forceGermanRefresh);
  if (!isInternalNasMetadataIncomplete(item, { forceGermanRefresh })) {
    return { item, updated: false, fieldsUpdated: [], source: 'none', tmdbMatched: false };
  }

  const { query, searchKind, yearHint } = buildLookupQueryForItem(item);
  if (!query || query.length < 2) {
    return { item, updated: false, fieldsUpdated: [], source: 'none', tmdbMatched: false };
  }

  interface ItunesSearchResp {
    results?: Array<{
      collectionName?: string;
      trackName?: string;
      artistName?: string;
      primaryGenreName?: string;
      releaseDate?: string;
      artworkUrl100?: string;
      longDescription?: string;
      shortDescription?: string;
      trackTimeMillis?: number;
    }>;
  }

  const itunesMedia = searchKind === 'series' ? 'tvSeason' : 'movie';
  const itunesTerm = yearHint && searchKind === 'movie' ? `${query} ${yearHint}` : query;

  const [tmdbRes, wikiDe, itunesResp] = await Promise.all([
    fetchBackendMetadataSearch(query, searchKind, yearHint, item.tmdbId > 0 ? item.tmdbId : undefined),
    fetchWikipediaSummaryDE(query, searchKind),
    fetchExternalJson<ItunesSearchResp>(
      `https://itunes.apple.com/search?term=${encodeURIComponent(itunesTerm)}&country=de&entity=${itunesMedia}&limit=4`,
      6000
    ),
  ]);

  // For ambiguous 'video' files, also check series if movie TMDB returned nothing
  let tmdbCandidate = pickBestCandidate(tmdbRes.candidates, searchKind, yearHint);
  let resolvedKind: MediaKind = item.kind;
  if (!tmdbCandidate && item.kind === 'video') {
    const seriesFallback = await fetchBackendMetadataSearch(query, 'series', yearHint);
    const seriesHit = pickBestCandidate(seriesFallback.candidates, 'series', yearHint);
    if (seriesHit) {
      tmdbCandidate = seriesHit;
      if (!item.manualKindLock) resolvedKind = 'series';
    }
  }

  const itunesHit = itunesResp?.results?.[0];
  const itunesGermanTitle =
    searchKind === 'series'
      ? (itunesHit?.artistName || itunesHit?.collectionName || '')
          .replace(/[,:\s-]*(staffel|season)\s*\d+.*$/i, '')
          .trim()
      : (itunesHit?.trackName || '').trim();
  const itunesSynopsis = stripHtmlTags(itunesHit?.longDescription || itunesHit?.shortDescription);

  const mergedCovers = dedupeCoverUrls([
    item.customCoverUrl,
    ...(item.coverCandidates ?? []),
    ...(tmdbCandidate?.coverCandidates ?? []),
    ...(itunesResp?.results ?? []).map((r) => upscaleArtworkUrl(r.artworkUrl100)),
    wikiDe?.originalimage?.source,
    wikiDe?.thumbnail?.source,
  ]);

  const fieldsUpdated: string[] = [];
  const next: NasMediaItem = { ...item, kind: resolvedKind };

  const shouldReplaceTitle =
    isNasTitleUnlocalizedOrRaw(item) ||
    forceGermanRefresh ||
    item.id.startsWith('nas-scan-') ||
    item.id.startsWith('nas-upload-');

  let source: SecondaryMetadataSource = 'none';
  const tmdbMatched = Boolean(tmdbCandidate?.tmdbId);

  if (tmdbCandidate) {
    source = 'tmdb-api';
    if (tmdbCandidate.tmdbId && tmdbCandidate.tmdbId !== item.tmdbId) {
      next.tmdbId = tmdbCandidate.tmdbId;
      fieldsUpdated.push('tmdbId');
    }

    const germanTmdbTitle = tmdbCandidate.title?.trim();
    if (
      germanTmdbTitle &&
      shouldReplaceTitle &&
      germanTmdbTitle.toLowerCase() !== item.title.trim().toLowerCase()
    ) {
      if (!item.originalTitle && !FILENAME_NOISE_REGEX.test(item.title)) {
        next.originalTitle = tmdbCandidate.originalTitle || item.title;
      } else if (tmdbCandidate.originalTitle) {
        next.originalTitle = tmdbCandidate.originalTitle;
      }
      next.title = germanTmdbTitle;
      fieldsUpdated.push('title');
    } else if (tmdbCandidate.originalTitle && !item.originalTitle) {
      next.originalTitle = tmdbCandidate.originalTitle;
      fieldsUpdated.push('originalTitle');
    }

    // German synopsis priority: TMDB (de-DE) -> Wikipedia DE -> iTunes DE
    const tmdbGermanSynopsis =
      tmdbCandidate.synopsis &&
      !isLikelyEnglishText(tmdbCandidate.synopsis) &&
      !isNasSynopsisIncomplete(tmdbCandidate.synopsis)
        ? tmdbCandidate.synopsis.trim()
        : '';
    const bestGermanSynopsis =
      tmdbGermanSynopsis ||
      (wikiDe?.extract && !isLikelyEnglishText(wikiDe.extract) ? wikiDe.extract.trim() : '') ||
      (itunesSynopsis && !isLikelyEnglishText(itunesSynopsis) ? itunesSynopsis.trim() : '') ||
      tmdbCandidate.synopsis?.trim() ||
      '';

    if (!tmdbGermanSynopsis && wikiDe?.extract) {
      source = 'tmdb+wikipedia-de';
    }

    if (
      bestGermanSynopsis &&
      (isNasSynopsisIncomplete(item.synopsis) ||
        (forceGermanRefresh && isLikelyEnglishText(item.synopsis))) &&
      bestGermanSynopsis !== item.synopsis
    ) {
      next.synopsis = bestGermanSynopsis;
      fieldsUpdated.push('synopsis');
    }

    if (tmdbCandidate.genre && (!item.genre || item.genre === 'Filme' || item.genre === 'Serien' || item.genre === 'Videos')) {
      next.genre = tmdbCandidate.genre;
      fieldsUpdated.push('genre');
    }
    if (tmdbCandidate.year && (!item.year || item.year >= new Date().getFullYear())) {
      next.year = tmdbCandidate.year;
      fieldsUpdated.push('year');
    }
    if (tmdbCandidate.releaseDate && !item.releaseDate) {
      next.releaseDate = tmdbCandidate.releaseDate;
      fieldsUpdated.push('releaseDate');
    }
    if (tmdbCandidate.director && !item.director) {
      next.director = tmdbCandidate.director;
      fieldsUpdated.push('director');
    }
    if (tmdbCandidate.studio && !item.studio) {
      next.studio = tmdbCandidate.studio;
      fieldsUpdated.push('studio');
    }
    if (tmdbCandidate.cast && tmdbCandidate.cast.length > 0 && (!item.cast || item.cast.length === 0)) {
      next.cast = tmdbCandidate.cast;
      fieldsUpdated.push('cast');
    }
    if (tmdbCandidate.fsk !== undefined && (!item.fsk || Number(item.fsk) === 0)) {
      next.fsk = tmdbCandidate.fsk;
      fieldsUpdated.push('fsk');
    }
    if (tmdbCandidate.seriesStatus && resolvedKind === 'series' && !item.seriesStatus) {
      next.seriesStatus = tmdbCandidate.seriesStatus;
      fieldsUpdated.push('seriesStatus');
    }
    if (tmdbCandidate.durationMinutes && (!item.totalDurationMinutes || item.totalDurationMinutes === 102)) {
      next.totalDurationMinutes = tmdbCandidate.durationMinutes;
      fieldsUpdated.push('totalDurationMinutes');
    }
  } else if (wikiDe?.extract || itunesHit) {
    source = wikiDe?.extract ? 'wikipedia-de' : 'itunes-de';
    const wikiCleanTitle = wikiDe?.title ? cleanWikipediaDeTitle(wikiDe.title) : '';
    const fallbackGermanTitle = wikiCleanTitle || itunesGermanTitle;

    if (
      fallbackGermanTitle &&
      shouldReplaceTitle &&
      fallbackGermanTitle.toLowerCase() !== item.title.trim().toLowerCase()
    ) {
      if (!item.originalTitle && !FILENAME_NOISE_REGEX.test(item.title)) {
        next.originalTitle = item.title;
      }
      next.title = fallbackGermanTitle;
      fieldsUpdated.push('title');
    }

    const fallbackSynopsis =
      (wikiDe?.extract && !isLikelyEnglishText(wikiDe.extract) ? wikiDe.extract.trim() : '') ||
      (itunesSynopsis && !isLikelyEnglishText(itunesSynopsis) ? itunesSynopsis.trim() : '');

    if (fallbackSynopsis && isNasSynopsisIncomplete(item.synopsis) && fallbackSynopsis !== item.synopsis) {
      next.synopsis = fallbackSynopsis;
      fieldsUpdated.push('synopsis');
    }

    if (itunesHit?.primaryGenreName && (!item.genre || item.genre === 'Filme' || item.genre === 'Serien')) {
      next.genre = itunesHit.primaryGenreName;
      fieldsUpdated.push('genre');
    }
    if (itunesHit?.releaseDate && !item.releaseDate) {
      next.releaseDate = itunesHit.releaseDate.slice(0, 10);
      const parsedYr = Number(itunesHit.releaseDate.slice(0, 4));
      if (Number.isFinite(parsedYr) && parsedYr >= 1920) {
        next.year = parsedYr;
      }
      fieldsUpdated.push('releaseDate');
    }
  }

  if (!item.customCoverUrl && isPlaceholderCoverUrl(item.coverUrl) && mergedCovers[0]) {
    next.coverUrl = mergedCovers[0];
    fieldsUpdated.push('coverUrl');
  }
  if (mergedCovers.length > (item.coverCandidates?.length ?? 0)) {
    next.coverCandidates = mergedCovers;
    fieldsUpdated.push('coverCandidates');
  }

  return {
    item: next,
    updated: fieldsUpdated.length > 0,
    fieldsUpdated,
    source: fieldsUpdated.length > 0 ? source : 'none',
    tmdbMatched,
  };
}

/**
 * Batch runner for the secondary TMDB metadata fetcher across the client/bridge catalog.
 * Prioritizes series and movies with missing German titles, missing/English synopses, or placeholder covers.
 */
export async function runSecondaryTmdbMetadataBatch(
  items: NasMediaItem[],
  options?: { maxItems?: number; forceGermanRefresh?: boolean }
): Promise<SecondaryBatchEnrichmentResult> {
  const maxItems = options?.maxItems ?? 24;
  const forceGermanRefresh = Boolean(options?.forceGermanRefresh);

  const candidates = items.filter((item) =>
    isInternalNasMetadataIncomplete(item, { forceGermanRefresh })
  );
  if (candidates.length === 0) {
    return {
      items,
      enrichedCount: 0,
      remainingCount: 0,
      tmdbMatchedCount: 0,
      updatedItemIds: [],
    };
  }

  const priorityWeight = (kind: MediaKind) =>
    kind === 'series' ? 0 : kind === 'movie' ? 1 : kind === 'video' ? 2 : 3;
  const prioritized = [...candidates].sort(
    (a, b) => priorityWeight(a.kind) - priorityWeight(b.kind)
  );
  const batch = prioritized.slice(0, maxItems);
  const updatedById = new Map<string, NasMediaItem>();
  const updatedItemIds: string[] = [];
  let tmdbMatchedCount = 0;

  for (let i = 0; i < batch.length; i += 4) {
    const chunk = batch.slice(i, i + 4);
    const results = await Promise.all(
      chunk.map((entry) =>
        fetchSecondaryTmdbMetadataForItem(entry, { forceGermanRefresh }).catch(
          (): SecondaryMetadataFetchResult => ({
            item: entry,
            updated: false,
            fieldsUpdated: [],
            source: 'none',
            tmdbMatched: false,
          })
        )
      )
    );
    for (const res of results) {
      if (res.updated) {
        updatedById.set(res.item.id, res.item);
        updatedItemIds.push(res.item.id);
        if (res.tmdbMatched) tmdbMatchedCount += 1;
      }
    }
  }

  const remainingCount = Math.max(0, candidates.length - batch.length);
  if (updatedById.size === 0) {
    return {
      items,
      enrichedCount: 0,
      remainingCount,
      tmdbMatchedCount: 0,
      updatedItemIds: [],
    };
  }

  return {
    items: items.map((it) => updatedById.get(it.id) ?? it),
    enrichedCount: updatedById.size,
    remainingCount,
    tmdbMatchedCount,
    updatedItemIds,
  };
}

/**
 * Triggers the server-side secondary TMDB metadata fetcher on `catalog.json`
 * so missing German titles and synopses are fetched directly using the server TMDB API key.
 */
export async function runServerSecondaryTmdbEnrichment(
  authHeaders: Record<string, string>,
  options?: { itemIds?: string[]; maxItems?: number; forceGermanRefresh?: boolean }
): Promise<ServerSecondaryTmdbEnrichResponse> {
  try {
    const res = await fetch(resolveNasUrl('/api/nas/metadata/enrich-catalog'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders,
      },
      body: JSON.stringify({
        itemIds: options?.itemIds,
        maxItems: options?.maxItems ?? 36,
        forceGermanRefresh: Boolean(options?.forceGermanRefresh),
      }),
    });
    if (!res.ok) {
      return {
        ok: false,
        tmdbConfigured: false,
        totalChecked: 0,
        enrichedCount: 0,
        remainingCount: 0,
        updatedItems: [],
      };
    }
    const data = (await res.json()) as Partial<ServerSecondaryTmdbEnrichResponse>;
    return {
      ok: true,
      tmdbConfigured: Boolean(data.tmdbConfigured),
      totalChecked: data.totalChecked ?? 0,
      enrichedCount: data.enrichedCount ?? 0,
      remainingCount: data.remainingCount ?? 0,
      updatedItems: Array.isArray(data.updatedItems) ? data.updatedItems : [],
    };
  } catch {
    return {
      ok: false,
      tmdbConfigured: false,
      totalChecked: 0,
      enrichedCount: 0,
      remainingCount: 0,
      updatedItems: [],
    };
  }
}
