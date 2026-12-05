import type { MediaKind, MediaOnlineSearchCandidate, NasMediaItem } from '../types/marcente';
import { parseSeriesEpisodeInfo } from './mediaGrouping';
import { resolveNasUrl } from './nasClient';
import {
  applyEpisodeMetadataToNasEpisodes,
  cleanMediaTitleForLookup,
  cleanWikipediaDeTitle,
  dedupeCoverUrls,
  fetchBackendMetadataSearch,
  fetchExternalJson,
  fetchSeriesEpisodesMetadataOnline,
  fetchWikipediaSummaryDE,
  isLikelyEnglishText,
  isPlaceholderCoverUrl,
  isPlaceholderEpisodeSummary,
  scoreTitleCandidateMatch,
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
  checkedCount: number;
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
  options?: { forceGermanRefresh?: boolean; forceRefresh?: boolean; allowCountryBackfill?: boolean }
): boolean {
  if (item.kind === 'image' || item.kind === 'other' || item.kind === 'music') {
    return false;
  }
  if (options?.forceRefresh) {
    return true;
  }
  const missingCover = !item.customCoverUrl && isPlaceholderCoverUrl(item.coverUrl);
  const missingSynopsis = isNasSynopsisIncomplete(item.synopsis);
  const rawOrUnlocalizedTitle = isNasTitleUnlocalizedOrRaw(item);
  const missingCountry =
    Boolean(options?.allowCountryBackfill) &&
    (item.kind === 'movie' || item.kind === 'series') &&
    !item.productionCountry;
  const needsGermanVerification =
    Boolean(options?.forceGermanRefresh) &&
    (item.kind === 'movie' || item.kind === 'series') &&
    (!item.originalTitle || !item.tmdbVerified || (item.tmdbId >= 100000 && item.tmdbId <= 999999));
  const needsEpisodePlots =
    item.kind === 'series' &&
    Boolean(item.episodes?.length) &&
    (!item.episodesEnrichedAt || Boolean(options?.forceGermanRefresh)) &&
    item.episodes!.some((ep) => isPlaceholderEpisodeSummary(ep.summary) || !ep.screenshotUrl);

  return (
    missingCover ||
    missingSynopsis ||
    rawOrUnlocalizedTitle ||
    missingCountry ||
    needsGermanVerification ||
    needsEpisodePlots
  );
}

function buildLookupQueryForItem(item: NasMediaItem): {
  query: string;
  searchKind: 'movie' | 'series';
  yearHint?: number;
  explicitTmdbId?: number;
} {
  const isSeries = item.kind === 'series';
  const rawSource = item.title || item.uploadedFileName || item.nasPath || '';
  const seriesParsed = isSeries
    ? parseSeriesEpisodeInfo(rawSource, item.nasPath).seriesTitle
    : '';
  const { query, yearHint, explicitTmdbId } = cleanMediaTitleForLookup(
    isSeries ? seriesParsed || rawSource : rawSource,
    item.nasPath
  );
  const reliableYear =
    item.year >= 1920 && item.year < new Date().getFullYear() ? item.year : undefined;
  return {
    query: query.trim(),
    searchKind: isSeries ? 'series' : 'movie',
    yearHint: yearHint ?? reliableYear,
    explicitTmdbId,
  };
}

function pickBestCandidate(
  candidates: MediaOnlineSearchCandidate[],
  searchKind: 'movie' | 'series',
  query: string,
  yearHint?: number,
  verifiedTmdbId?: number
): MediaOnlineSearchCandidate | undefined {
  const matchingKind = candidates.filter((c) => c.kind === searchKind);
  const pool = matchingKind.length > 0 ? matchingKind : candidates;
  if (pool.length === 0) return undefined;
  if (verifiedTmdbId && verifiedTmdbId > 0) {
    const direct = pool.find((c) => c.tmdbId === verifiedTmdbId);
    if (direct) return direct;
  }
  const scored = pool
    .map((c, idx) => ({
      c,
      score: scoreTitleCandidateMatch(query, c.title, c.originalTitle, yearHint, c.year, idx),
    }))
    .filter((entry) => entry.score >= 35)
    .sort((a, b) => b.score - a.score);
  return scored[0]?.c;
}

/**
 * Secondary metadata fetcher using TMDB (de-DE) via the authenticated backend API
 * with automatic German Wikipedia & iTunes DE fallback to fill missing German titles
 * and synopses when internal NAS metadata is unavailable or incomplete.
 */
export async function fetchSecondaryTmdbMetadataForItem(
  item: NasMediaItem,
  options?: { forceGermanRefresh?: boolean; forceRefresh?: boolean; allowCountryBackfill?: boolean }
): Promise<SecondaryMetadataFetchResult> {
  if (item.kind === 'image' || item.kind === 'other' || item.kind === 'music') {
    return { item, updated: false, fieldsUpdated: [], source: 'none', tmdbMatched: false };
  }

  const forceGermanRefresh = Boolean(options?.forceGermanRefresh);
  const forceRefresh = Boolean(options?.forceRefresh);
  const allowCountryBackfill = Boolean(options?.allowCountryBackfill);
  if (!isInternalNasMetadataIncomplete(item, { forceGermanRefresh, forceRefresh, allowCountryBackfill })) {
    return { item, updated: false, fieldsUpdated: [], source: 'none', tmdbMatched: false };
  }

  const { query, searchKind, yearHint, explicitTmdbId } = buildLookupQueryForItem(item);
  if (!query || query.length < 2) {
    return { item, updated: false, fieldsUpdated: [], source: 'none', tmdbMatched: false };
  }

  const verifiedTmdbHint =
    explicitTmdbId ??
    (item.tmdbVerified === true && !forceRefresh && !forceGermanRefresh && item.tmdbId > 0
      ? item.tmdbId
      : undefined);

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

  // Bei Filmen immer zuerst bei TMDB suchen; Wikipedia DE & iTunes DE nur als Fallback bei fehlendem Treffer/Synopsis/Cover
  const tmdbRes = await fetchBackendMetadataSearch(
    query,
    searchKind,
    yearHint,
    verifiedTmdbHint
  );

  let tmdbCandidate = pickBestCandidate(
    tmdbRes.candidates,
    searchKind,
    query,
    yearHint,
    verifiedTmdbHint
  );
  let resolvedKind: MediaKind = item.kind;
  if (!tmdbCandidate && item.kind === 'video') {
    const seriesFallback = await fetchBackendMetadataSearch(query, 'series', yearHint);
    const seriesHit = pickBestCandidate(seriesFallback.candidates, 'series', query, yearHint);
    if (seriesHit) {
      tmdbCandidate = seriesHit;
      if (!item.manualKindLock) resolvedKind = 'series';
    }
  }

  const effectiveKindForFallback: 'movie' | 'series' =
    resolvedKind === 'series' ? 'series' : searchKind;
  const hasGoodTmdbSynopsis = Boolean(
    tmdbCandidate?.synopsis &&
      !isLikelyEnglishText(tmdbCandidate.synopsis) &&
      !isNasSynopsisIncomplete(tmdbCandidate.synopsis)
  );
  const hasTmdbCover = (tmdbCandidate?.coverCandidates?.length ?? 0) > 0;

  const [wikiDe, itunesResp] = await Promise.all([
    !tmdbCandidate || !hasGoodTmdbSynopsis || effectiveKindForFallback === 'series'
      ? fetchWikipediaSummaryDE(tmdbCandidate?.title || query, effectiveKindForFallback)
      : Promise.resolve(null),
    !tmdbCandidate || !hasTmdbCover
      ? fetchExternalJson<ItunesSearchResp>(
          `https://itunes.apple.com/search?term=${encodeURIComponent(itunesTerm)}&country=de&entity=${itunesMedia}&limit=6`,
          6000
        )
      : Promise.resolve(null),
  ]);

  const scoredItunes = (itunesResp?.results ?? [])
    .map((r, idx) => {
      const candTitle =
        searchKind === 'series'
          ? (r.artistName || r.collectionName || '')
              .replace(/[,:\s-]*(staffel|season)\s*\d+.*$/i, '')
              .trim()
          : (r.trackName || '').trim();
      const yr = r.releaseDate ? Number(r.releaseDate.slice(0, 4)) : undefined;
      return {
        r,
        candTitle,
        score: scoreTitleCandidateMatch(query, candTitle, undefined, yearHint, yr, idx),
      };
    })
    .filter((entry) => Boolean(entry.candTitle) && entry.score >= 35)
    .sort((a, b) => b.score - a.score);
  const itunesHit = scoredItunes[0]?.r;
  const itunesGermanTitle = scoredItunes[0]?.candTitle || '';
  const itunesSynopsis = stripHtmlTags(itunesHit?.longDescription || itunesHit?.shortDescription);

  const mergedCovers = dedupeCoverUrls(
    forceRefresh
      ? [
          item.customCoverUrl,
          ...(tmdbCandidate?.coverCandidates ?? []),
          ...scoredItunes.map((e) => upscaleArtworkUrl(e.r.artworkUrl100)),
          wikiDe?.originalimage?.source,
          wikiDe?.thumbnail?.source,
          ...(item.coverCandidates ?? []),
        ]
      : [
          item.customCoverUrl,
          ...(item.coverCandidates ?? []),
          ...(tmdbCandidate?.coverCandidates ?? []),
          ...scoredItunes.map((e) => upscaleArtworkUrl(e.r.artworkUrl100)),
          wikiDe?.originalimage?.source,
          wikiDe?.thumbnail?.source,
        ]
  );

  const fieldsUpdated: string[] = [];
  const next: NasMediaItem = { ...item, kind: resolvedKind };

  const shouldReplaceTitle =
    isNasTitleUnlocalizedOrRaw(item) ||
    forceGermanRefresh ||
    forceRefresh ||
    item.id.startsWith('nas-scan-') ||
    item.id.startsWith('nas-upload-');

  let source: SecondaryMetadataSource = 'none';
  const tmdbMatched = Boolean(tmdbCandidate?.tmdbId);

  if (tmdbCandidate) {
    source = 'tmdb-api';
    if (!item.tmdbVerified) {
      next.tmdbVerified = true;
    }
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
    } else if (
      tmdbCandidate.originalTitle &&
      (!item.originalTitle || forceRefresh) &&
      tmdbCandidate.originalTitle !== item.originalTitle
    ) {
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
    const richFallbackSynopsis =
      (wikiDe?.extract && !isLikelyEnglishText(wikiDe.extract) ? wikiDe.extract.trim() : '') ||
      (itunesSynopsis && !isLikelyEnglishText(itunesSynopsis) ? itunesSynopsis.trim() : '');
    const richGermanSynopsis = tmdbGermanSynopsis || richFallbackSynopsis;
    const bestGermanSynopsis = richGermanSynopsis || tmdbCandidate.synopsis?.trim() || '';

    if (!tmdbGermanSynopsis && wikiDe?.extract) {
      source = 'tmdb+wikipedia-de';
    }

    if (
      bestGermanSynopsis &&
      bestGermanSynopsis !== item.synopsis &&
      (isNasSynopsisIncomplete(item.synopsis) ||
        (forceGermanRefresh && isLikelyEnglishText(item.synopsis)) ||
        (forceRefresh && Boolean(richGermanSynopsis)))
    ) {
      next.synopsis = bestGermanSynopsis;
      fieldsUpdated.push('synopsis');
    }

    if (
      tmdbCandidate.genre &&
      tmdbCandidate.genre !== item.genre &&
      (forceRefresh || !item.genre || item.genre === 'Filme' || item.genre === 'Serien' || item.genre === 'Videos')
    ) {
      next.genre = tmdbCandidate.genre;
      fieldsUpdated.push('genre');
    }
    if (
      tmdbCandidate.year &&
      tmdbCandidate.year !== item.year &&
      (forceRefresh || !item.year || item.year >= new Date().getFullYear())
    ) {
      next.year = tmdbCandidate.year;
      fieldsUpdated.push('year');
    }
    if (
      tmdbCandidate.releaseDate &&
      tmdbCandidate.releaseDate !== item.releaseDate &&
      (forceRefresh || !item.releaseDate)
    ) {
      next.releaseDate = tmdbCandidate.releaseDate;
      fieldsUpdated.push('releaseDate');
    }
    if (tmdbCandidate.director && tmdbCandidate.director !== item.director && (forceRefresh || !item.director)) {
      next.director = tmdbCandidate.director;
      fieldsUpdated.push('director');
    }
    if (tmdbCandidate.studio && tmdbCandidate.studio !== item.studio && (forceRefresh || !item.studio)) {
      next.studio = tmdbCandidate.studio;
      fieldsUpdated.push('studio');
    }
    if (
      tmdbCandidate.productionCountry &&
      tmdbCandidate.productionCountry !== item.productionCountry &&
      (forceRefresh || !item.productionCountry)
    ) {
      next.productionCountry = tmdbCandidate.productionCountry;
      fieldsUpdated.push('productionCountry');
    }
    if (tmdbCandidate.cast && tmdbCandidate.cast.length > 0 && (forceRefresh || !item.cast || item.cast.length === 0)) {
      const sameCast =
        item.cast &&
        item.cast.length === tmdbCandidate.cast.length &&
        item.cast.every((c, idx) => c === tmdbCandidate.cast?.[idx]);
      if (!sameCast) {
        next.cast = tmdbCandidate.cast;
        fieldsUpdated.push('cast');
      }
    }
    if (
      tmdbCandidate.fsk !== undefined &&
      tmdbCandidate.fsk !== item.fsk &&
      (forceRefresh || !item.fsk || Number(item.fsk) === 0)
    ) {
      next.fsk = tmdbCandidate.fsk;
      fieldsUpdated.push('fsk');
    }
    if (
      tmdbCandidate.seriesStatus &&
      resolvedKind === 'series' &&
      tmdbCandidate.seriesStatus !== item.seriesStatus &&
      (forceRefresh || !item.seriesStatus)
    ) {
      next.seriesStatus = tmdbCandidate.seriesStatus;
      fieldsUpdated.push('seriesStatus');
    }
    if (
      tmdbCandidate.durationMinutes &&
      tmdbCandidate.durationMinutes !== item.totalDurationMinutes &&
      (forceRefresh || !item.totalDurationMinutes || item.totalDurationMinutes === 102)
    ) {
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

    if (
      fallbackSynopsis &&
      (isNasSynopsisIncomplete(item.synopsis) || forceRefresh) &&
      fallbackSynopsis !== item.synopsis
    ) {
      next.synopsis = fallbackSynopsis;
      fieldsUpdated.push('synopsis');
    }

    if (
      itunesHit?.primaryGenreName &&
      itunesHit.primaryGenreName !== item.genre &&
      (forceRefresh || !item.genre || item.genre === 'Filme' || item.genre === 'Serien')
    ) {
      next.genre = itunesHit.primaryGenreName;
      fieldsUpdated.push('genre');
    }
    if (itunesHit?.releaseDate && (forceRefresh || !item.releaseDate)) {
      const nextDate = itunesHit.releaseDate.slice(0, 10);
      if (nextDate !== item.releaseDate) {
        next.releaseDate = nextDate;
        const parsedYr = Number(itunesHit.releaseDate.slice(0, 4));
        if (Number.isFinite(parsedYr) && parsedYr >= 1920) {
          next.year = parsedYr;
        }
        fieldsUpdated.push('releaseDate');
      }
    }
  }

  const freshCoverCandidate = mergedCovers[0];
  if (
    !item.customCoverUrl &&
    freshCoverCandidate &&
    (isPlaceholderCoverUrl(item.coverUrl) || (forceRefresh && tmdbMatched && freshCoverCandidate !== item.coverUrl))
  ) {
    next.coverUrl = freshCoverCandidate;
    fieldsUpdated.push('coverUrl');
  }
  if (
    mergedCovers.length > (item.coverCandidates?.length ?? 0) ||
    (forceRefresh && mergedCovers.length > 0 && mergedCovers[0] !== item.coverCandidates?.[0])
  ) {
    next.coverCandidates = mergedCovers;
    fieldsUpdated.push('coverCandidates');
  }

  if (
    resolvedKind === 'series' &&
    next.episodes &&
    next.episodes.length > 0 &&
    (forceRefresh ||
      forceGermanRefresh ||
      !item.episodesEnrichedAt ||
      next.episodes.some((ep) => isPlaceholderEpisodeSummary(ep.summary) || !ep.screenshotUrl))
  ) {
    const seasons = Array.from(new Set(next.episodes.map((e) => e.season))).sort((a, b) => a - b);
    const fetchedEps = await fetchSeriesEpisodesMetadataOnline({
      tmdbId: next.tmdbVerified ? next.tmdbId : tmdbCandidate?.tmdbId,
      title: next.title || query,
      seasons,
    });
    if (fetchedEps.length > 0) {
      const mergedEps = applyEpisodeMetadataToNasEpisodes(next.episodes, fetchedEps);
      if (mergedEps.changed) {
        next.episodes = mergedEps.episodes;
        fieldsUpdated.push('episodes');
      }
    }
    next.episodesEnrichedAt = new Date().toISOString();
  }

  if (fieldsUpdated.length > 0) {
    next.metadataUpdatedAt = new Date().toISOString();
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
  options?: { itemIds?: string[]; maxItems?: number; forceGermanRefresh?: boolean; forceRefresh?: boolean }
): Promise<SecondaryBatchEnrichmentResult> {
  const maxItems = options?.maxItems ?? 24;
  const forceGermanRefresh = Boolean(options?.forceGermanRefresh);
  const forceRefresh = Boolean(options?.forceRefresh);
  const targetIdSet = options?.itemIds?.length ? new Set(options.itemIds) : null;

  const candidates = items.filter((item) => {
    if (targetIdSet && !targetIdSet.has(item.id)) return false;
    return isInternalNasMetadataIncomplete(item, { forceGermanRefresh, forceRefresh });
  });
  if (candidates.length === 0) {
    return {
      items,
      checkedCount: 0,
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
        fetchSecondaryTmdbMetadataForItem(entry, { forceGermanRefresh, forceRefresh }).catch(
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
      checkedCount: batch.length,
      enrichedCount: 0,
      remainingCount,
      tmdbMatchedCount: 0,
      updatedItemIds: [],
    };
  }

  return {
    items: items.map((it) => updatedById.get(it.id) ?? it),
    checkedCount: batch.length,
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
  options?: { itemIds?: string[]; maxItems?: number; forceGermanRefresh?: boolean; forceRefresh?: boolean }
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
        forceRefresh: Boolean(options?.forceRefresh),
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
