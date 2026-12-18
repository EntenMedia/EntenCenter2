import {
  MEDIA_ERROR_REASON_OPTIONS,
  resolveCalendarNotificationSettings,
  type AdminBroadcastNotificationSummary,
  type AdminMediaErrorReport,
  type AdminNotificationMessageType,
  type CalendarNotificationMode,
  type CalendarNotificationSettings,
  type CalendarRelease,
  type FilmGroundSource,
  type FilmNotificationMode,
  type FilmStartRelease,
  type FilmStartsResponse,
  type FskLevel,
  type MediaErrorReason,
  type MediaErrorReportStatus,
  type MediaKind,
  type MediaOnlineSearchCandidate,
  type NasAddedCategoryEntry,
  type NasAddedCategoryGroup,
  type NasMediaItem,
  type NasNotification,
  type NasSeriesEpisode,
  type SeriesCalendarResponse,
  type SeriesLookupCandidate,
  type SeriesMissingEpisodeInfo,
  type SeriesMissingSeasonInfo,
  type SeriesProductionStatus,
  type StreamingProviderDE,
} from '../types/marcente';
import { MARCENTE_ASSETS } from '../data/coverAssets';
import { mapNetworkToGermanProvider } from '../data/germanProviders';
import {
  nativeAndroidFetch,
  isNativeAndroidShell,
  readLocalBridgeTmdbConfig,
  resolveNasUrl,
} from './nasClient';
import { parseSeriesEpisodeInfo } from './mediaGrouping';
import {
  BRIDGE_FAVORITES_UPDATED_AT_KEY,
  BRIDGE_FILM_PREFS_KEY,
  BRIDGE_SERIES_MANUAL_KEY,
  BRIDGE_SERIES_PREFS_KEY,
  buildEmptyFavoritesState,
  monotonicUpdatedAtIso,
  normalizeFavoritesDbState,
  readActiveSyncUsername,
  readLocalUserCanonicalDb,
  resolveCanonicalUsername,
  saveLocalUserCanonicalDb,
  toBridgeFavoritesSnapshot,
  toSafeUserKey,
  type UserCanonicalDatabase,
  type UserFavoritesDbState,
} from './userDatabaseSync';

let metadataSearchAuthToken: string | null = null;

export function setMetadataSearchAuthToken(token?: string | null): void {
  metadataSearchAuthToken = token && !token.startsWith('local-fallback-') ? token : null;
}

function getEffectiveBridgeTmdbCredentials(): { apiKey?: string; readToken?: string } {
  const cfg = readLocalBridgeTmdbConfig();
  let apiKey = (cfg?.apiKey ?? '').trim();
  let readToken = (cfg?.readToken ?? '').trim();
  if (!readToken && apiKey.startsWith('eyJ') && apiKey.length > 40) {
    readToken = apiKey;
    apiKey = '';
  }
  return {
    apiKey: apiKey || undefined,
    readToken: readToken || undefined,
  };
}

const BRIDGE_FILMSTARTS_CACHE_KEY = 'entencenter_bridge_filmstarts_v1';
const BRIDGE_SERIES_CACHE_KEY = 'entencenter_bridge_series_calendar_v1';
const BRIDGE_NOTIFICATIONS_KEY = 'entencenter_bridge_notifications_v1';
const BRIDGE_ADMIN_BROADCASTS_KEY = 'entencenter_bridge_admin_broadcasts_v1';
const BRIDGE_DISMISSED_BROADCASTS_KEY = 'entencenter_bridge_dismissed_broadcasts_v1';
const BRIDGE_DISMISSED_ALERTS_KEY = 'entencenter_bridge_dismissed_alerts_v1';
const BRIDGE_ADMIN_ERROR_REPORTS_KEY = 'entencenter_bridge_admin_error_reports_v1';

interface FavoritePrefsStore {
  pinned: string[];
  muted: string[];
}

export interface BridgeSyncedFavoritesSnapshot {
  seriesPinned: string[];
  seriesMuted: string[];
  filmPinned: string[];
  filmMuted: string[];
  manualSeries: CalendarRelease[];
  manualSeriesDeletedIds?: Record<string, string>;
  seriesAuto?: Record<string, string>;
  filmUnpinned?: Record<string, string>;
  seriesPinnedTs?: Record<string, string>;
  seriesMutedTs?: Record<string, string>;
  filmPinnedTs?: Record<string, string>;
  filmMutedTs?: Record<string, string>;
  updatedAt: string;
}

function getScopedFavoriteStorageKey(baseKey: string, username?: string | null): string {
  const safeUser = toSafeUserKey(resolveCanonicalUsername(username, readActiveSyncUsername()));
  return `${baseKey}_${safeUser}`;
}

export function readBridgeFavoritesUpdatedAt(username?: string | null): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const resolvedUser = resolveCanonicalUsername(username, readActiveSyncUsername());
    const localDb = readLocalUserCanonicalDb(resolvedUser);
    if (localDb?.favorites?.updatedAt) {
      return localDb.favorites.updatedAt;
    }
    const scopedRaw = window.localStorage.getItem(
      getScopedFavoriteStorageKey(BRIDGE_FAVORITES_UPDATED_AT_KEY, resolvedUser)
    );
    if (scopedRaw && scopedRaw.trim()) return scopedRaw.trim();
    if (!username) {
      const raw = window.localStorage.getItem(BRIDGE_FAVORITES_UPDATED_AT_KEY);
      return raw && raw.trim() ? raw.trim() : null;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveBridgeFavoritesUpdatedAt(
  updatedAt: string | null,
  username?: string | null
): void {
  if (typeof window === 'undefined') return;
  const resolvedUser = resolveCanonicalUsername(username, readActiveSyncUsername());
  const scopedKey = getScopedFavoriteStorageKey(BRIDGE_FAVORITES_UPDATED_AT_KEY, resolvedUser);
  try {
    if (updatedAt && updatedAt.trim()) {
      const clean = updatedAt.trim();
      window.localStorage.setItem(scopedKey, clean);
      window.localStorage.setItem(BRIDGE_FAVORITES_UPDATED_AT_KEY, clean);
    } else {
      window.localStorage.removeItem(scopedKey);
      window.localStorage.removeItem(BRIDGE_FAVORITES_UPDATED_AT_KEY);
    }
  } catch {
    // ignore
  }
}

function readFavoritePrefs(key: string, username?: string | null): FavoritePrefsStore {
  if (typeof window === 'undefined') return { pinned: [], muted: [] };
  const resolvedUser = resolveCanonicalUsername(username, readActiveSyncUsername());
  const localDb = readLocalUserCanonicalDb(resolvedUser);
  if (localDb && localDb.revision > 0) {
    const snap = toBridgeFavoritesSnapshot(localDb.favorites);
    if (key === BRIDGE_SERIES_PREFS_KEY) {
      return { pinned: snap.seriesPinned, muted: snap.seriesMuted };
    }
    if (key === BRIDGE_FILM_PREFS_KEY) {
      return { pinned: snap.filmPinned, muted: snap.filmMuted };
    }
  }
  try {
    const raw =
      window.localStorage.getItem(getScopedFavoriteStorageKey(key, resolvedUser)) ??
      (!username ? window.localStorage.getItem(key) : null);
    if (!raw) return { pinned: [], muted: [] };
    const parsed = JSON.parse(raw) as Partial<FavoritePrefsStore>;
    return {
      pinned: Array.isArray(parsed.pinned) ? parsed.pinned : [],
      muted: Array.isArray(parsed.muted) ? parsed.muted : [],
    };
  } catch {
    return { pinned: [], muted: [] };
  }
}

function saveFavoritePrefs(
  key: string,
  prefs: FavoritePrefsStore,
  username?: string | null
): void {
  if (typeof window === 'undefined') return;
  const resolvedUser = resolveCanonicalUsername(username, readActiveSyncUsername());
  try {
    const serialized = JSON.stringify(prefs);
    window.localStorage.setItem(getScopedFavoriteStorageKey(key, resolvedUser), serialized);
    window.localStorage.setItem(key, serialized);
  } catch {
    // ignore storage limits
  }
}

function readWorkingFavoritesDbState(username?: string | null): {
  resolvedUser: string;
  localDb: UserCanonicalDatabase | null;
  favorites: UserFavoritesDbState;
} {
  const resolvedUser = resolveCanonicalUsername(username, readActiveSyncUsername());
  const localDb = readLocalUserCanonicalDb(resolvedUser);
  if (localDb?.favorites) {
    return {
      resolvedUser,
      localDb,
      favorites: normalizeFavoritesDbState(localDb.favorites, localDb.favorites.updatedAt),
    };
  }
  const series = readFavoritePrefs(BRIDGE_SERIES_PREFS_KEY, resolvedUser);
  const film = readFavoritePrefs(BRIDGE_FILM_PREFS_KEY, resolvedUser);
  const manualSeries = readManualSeriesBridge(resolvedUser);
  const updatedAt = readBridgeFavoritesUpdatedAt(resolvedUser) ?? '';
  return {
    resolvedUser,
    localDb: null,
    favorites: normalizeFavoritesDbState(
      {
        seriesPinned: series.pinned,
        seriesMuted: series.muted,
        filmPinned: film.pinned,
        filmMuted: film.muted,
        manualSeries,
        updatedAt:
          updatedAt ||
          (series.pinned.length ||
          series.muted.length ||
          film.pinned.length ||
          film.muted.length ||
          manualSeries.length
            ? new Date().toISOString()
            : ''),
      },
      updatedAt
    ),
  };
}

function commitWorkingFavoritesDbState(
  resolvedUser: string,
  localDb: UserCanonicalDatabase | null,
  nextFavorites: UserFavoritesDbState
): UserFavoritesDbState {
  const normalized = normalizeFavoritesDbState(nextFavorites, nextFavorites.updatedAt);
  const snap = toBridgeFavoritesSnapshot(normalized);
  saveFavoritePrefs(
    BRIDGE_SERIES_PREFS_KEY,
    { pinned: snap.seriesPinned, muted: snap.seriesMuted },
    resolvedUser
  );
  saveFavoritePrefs(
    BRIDGE_FILM_PREFS_KEY,
    { pinned: snap.filmPinned, muted: snap.filmMuted },
    resolvedUser
  );
  saveManualSeriesBridge(snap.manualSeries, resolvedUser);
  saveBridgeFavoritesUpdatedAt(normalized.updatedAt || null, resolvedUser);
  if (localDb) {
    saveLocalUserCanonicalDb({
      ...localDb,
      favorites: normalized,
      updatedAt: monotonicUpdatedAtIso(normalized.updatedAt, localDb.updatedAt),
    });
  }
  return normalized;
}

export function syncBridgeFavoritesCachesFromUserDb(
  userDb: UserCanonicalDatabase,
  libraryItems: NasMediaItem[],
  modeOrSettings: CalendarNotificationSettings | CalendarNotificationMode,
  filmNotificationMode: FilmNotificationMode
): {
  calendar: { releases: CalendarRelease[]; alerts: NasNotification[] };
  filmStarts: FilmStartsResponse | null;
} {
  const normalized = normalizeFavoritesDbState(
    userDb.favorites,
    userDb.favorites.updatedAt || userDb.updatedAt
  );
  commitWorkingFavoritesDbState(userDb.username, userDb, normalized);
  return {
    calendar: readCachedSeriesCalendarBridge(libraryItems, modeOrSettings),
    filmStarts: readCachedFilmstartsBridge(libraryItems, filmNotificationMode),
  };
}

export async function fetchExternalText(
  url: string,
  timeoutMs = 8000,
  accept = 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
  extraHeaders?: Record<string, string>
): Promise<{ ok: boolean; status: number; text: string }> {
  const headers: Record<string, string> = {
    Accept: accept,
    'Accept-Language': 'de-DE,de;q=0.9,en;q=0.8',
    ...(extraHeaders ?? {}),
  };
  if (isNativeAndroidShell()) {
    try {
      const nativeRes = await nativeAndroidFetch(url, { method: 'GET', headers }, timeoutMs);
      if (nativeRes) {
        const text = await nativeRes.text().catch(() => '');
        return { ok: nativeRes.ok, status: nativeRes.status, text };
      }
    } catch {
      // Fallback below
    }
  }
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers,
      signal: controller?.signal,
    });
    const text = await res.text().catch(() => '');
    return { ok: res.ok, status: res.status, text };
  } catch {
    return { ok: false, status: 0, text: '' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function fetchExternalJson<T = unknown>(
  url: string,
  timeoutMs = 7500,
  extraHeaders?: Record<string, string>
): Promise<T | null> {
  const res = await fetchExternalText(url, timeoutMs, 'application/json,text/plain,*/*', extraHeaders);
  if (!res.ok || !res.text) return null;
  try {
    return JSON.parse(res.text) as T;
  } catch {
    return null;
  }
}

export function stripHtmlTags(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/p>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&uuml;/g, 'ü')
    .replace(/&auml;/g, 'ä')
    .replace(/&ouml;/g, 'ö')
    .replace(/&Uuml;/g, 'Ü')
    .replace(/&Auml;/g, 'Ä')
    .replace(/&Ouml;/g, 'Ö')
    .replace(/&szlig;/g, 'ß')
    .replace(/\s+/g, ' ')
    .trim();
}

const GENERIC_MEDIA_FILENAME_RE =
  /^(?:movie|film|video|feature|main|titel|title|clip|stream|part\s*\d+|teil\s*\d+|cd\s*\d+|dis[ck]\s*\d+|episode\s*\d+|folge\s*\d+|e\d{1,3}|s\d{1,2}e\d{1,2})$/i;

const GENERIC_CONTAINER_FOLDER_RE =
  /^(?:filme|movies|film|movie|serien|series|tv|tv-?shows|videos|video|downloads|download|media|medien|nas|share|shared|video_ts|bdmv|stream|streams|musik|music|bilder|images|sonstiges|dokumente|root|mnt|volume\d+|staffel\s*\d+|season\s*\d+|s\d{1,2}|cd\s*\d+|dis[ck]\s*\d+)$/i;

const TITLE_STOPWORDS = new Set([
  'der', 'die', 'das', 'ein', 'eine', 'einer', 'einem', 'einen', 'eines',
  'und', 'oder', 'im', 'in', 'am', 'an', 'auf', 'aus', 'bei', 'mit', 'nach',
  'von', 'vor', 'zu', 'zum', 'zur', 'fur', 'fuer', 'uber', 'ueber', 'unter',
  'the', 'a', 'an', 'and', 'or', 'of', 'in', 'on', 'at', 'to', 'for', 'with',
  'from', 'by', 'as', 'is', 'it', 'film', 'movie', 'serie', 'series', 'staffel', 'season',
]);

function stripSceneNoiseFromTitle(raw: string): {
  cleaned: string;
  yearHint?: number;
  seasonHint?: number;
  episodeHint?: number;
  explicitTmdbId?: number;
} {
  let s = (raw || '').trim();
  let explicitTmdbId: number | undefined;
  const tmdbTagMatch = /[{[(]\s*tmdb[-_:\s=]*(\d{1,9})\s*[})\]]|\btmdb[-_:](\d{1,9})\b/i.exec(s);
  if (tmdbTagMatch) {
    const parsedId = Number(tmdbTagMatch[1] || tmdbTagMatch[2]);
    if (Number.isFinite(parsedId) && parsedId > 0) {
      explicitTmdbId = parsedId;
    }
    s = s.replace(tmdbTagMatch[0], ' ');
  }

  s = s.replace(/\.[a-z0-9]{2,5}$/i, '');

  let seasonHint: number | undefined;
  let episodeHint: number | undefined;
  const seMatch = /(?:^|[\s._-])s(\d{1,2})e(\d{1,2})(?:$|[\s._-])/i.exec(s);
  if (seMatch) {
    seasonHint = Number(seMatch[1]);
    episodeHint = Number(seMatch[2]);
    const before = s.slice(0, seMatch.index).trim();
    s = before.length >= 2 ? before : s.replace(seMatch[0], ' ');
  } else {
    const xMatch = /(?:^|[\s._-])(\d{1,2})x(\d{1,2})(?:$|[\s._-])/i.exec(s);
    if (xMatch) {
      seasonHint = Number(xMatch[1]);
      episodeHint = Number(xMatch[2]);
      const before = s.slice(0, xMatch.index).trim();
      s = before.length >= 2 ? before : s.replace(xMatch[0], ' ');
    }
  }

  // Track numbers like "01 - Artist - Title"
  s = s.replace(/^\d{1,3}\s*[-._)]\s+/, '');
  // Bracketed release/codec tags
  s = s.replace(
    /\[[^\]]*\]|\([^)]*(?:1080p|720p|2160p|576p|480p|4k|uhd|x264|x265|h264|h265|hevc|bluray|blu-ray|web|flac|mp3|german|ger|deu|dl|ml|ac3|eac3|dts|atmos|hdr|remastered|uncut|extended)[^)]*\)/gi,
    ' '
  );
  s = s.replace(/[._]+/g, ' ');
  s = s.replace(
    /\b(2160p|1080p|720p|576p|480p|4k|uhd|hdr10\+?|hdr|dolby|atmos|vision|dv|10bit|8bit|bluray|blu-ray|bdrip|brrip|dvdrip|webrip|web-dl|webdl|hdtv|hdrip|remux|x264|x265|h264|h265|hevc|avc|vp9|av1|xvid|divx|aac|ac3|eac3|ddp5?\.?1|dd5?\.?1|opus|dts-hd|dtshd|dts-x|dts|truehd|flac|mp3|320kbps|vbr|german|deutsch|ger|deu|eng|english|ita|fre|spa|multi|dual|dl|ml|subbed|dubbed|uncut|unrated|remastered|restored|imax|extended|special\s*edition|final\s*cut|theatrical|directors\s*cut|criterion|proper|repack|internal)\b/gi,
    ' '
  );
  // Trailing release group tag ("Title -GROUP"), preserving hyphenated titles like "Spider-Man"
  s = s.replace(/\s+-[A-Za-z0-9]{2,14}$/, '');

  let yearHint: number | undefined;
  const yearRegex = /(?:^|[\s._([-])((?:19|20)\d{2})(?=$|[\s._)\]-])/g;
  const yearMatches: Array<{ raw: string; year: number; index: number }> = [];
  let ym: RegExpExecArray | null;
  while ((ym = yearRegex.exec(s)) !== null) {
    const yrNum = Number(ym[1]);
    if (yrNum >= 1920 && yrNum <= 2035) {
      yearMatches.push({ raw: ym[0], year: yrNum, index: ym.index });
    }
  }
  if (yearMatches.length > 0) {
    const lastMatch = yearMatches[yearMatches.length - 1];
    const withoutYear = (
      s.slice(0, lastMatch.index) +
      ' ' +
      s.slice(lastMatch.index + lastMatch.raw.length)
    )
      .replace(/[()[\]]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    // Numeric titles like "1917", "2001", "1984" must NOT be stripped if nothing remains
    if (withoutYear.replace(/[^a-zA-Z0-9äöüÄÖÜß]/g, '').length >= 2) {
      yearHint = lastMatch.year;
      s = withoutYear;
    } else if (yearMatches.length >= 2) {
      yearHint = lastMatch.year;
      s = withoutYear;
    }
  }

  s = s.replace(/[()[\]]/g, ' ').replace(/\s+-\s*$/, '').replace(/\s+/g, ' ').trim();
  return { cleaned: s, yearHint, seasonHint, episodeHint, explicitTmdbId };
}

export function cleanMediaTitleForLookup(
  rawTitleOrFile: string,
  nasPath?: string
): {
  query: string;
  yearHint?: number;
  seasonHint?: number;
  episodeHint?: number;
  explicitTmdbId?: number;
} {
  const primary = stripSceneNoiseFromTitle(rawTitleOrFile || '');
  let explicitTmdbId = primary.explicitTmdbId;
  let query = primary.cleaned;
  let yearHint = primary.yearHint;
  const seasonHint = primary.seasonHint;
  const episodeHint = primary.episodeHint;

  const needsFolderFallback =
    !query ||
    query.length < 2 ||
    GENERIC_MEDIA_FILENAME_RE.test(query);

  if (nasPath) {
    const segments = nasPath
      .replace(/\\/g, '/')
      .split('/')
      .map((seg) => seg.trim())
      .filter(Boolean);
    // Inspect parent folders from nearest to farthest (skip filename at segments.length - 1)
    for (let idx = segments.length - 2; idx >= 0; idx -= 1) {
      const seg = segments[idx];
      if (!explicitTmdbId) {
        const tagMatch = /[{[(]\s*tmdb[-_:\s=]*(\d{1,9})\s*[})\]]|\btmdb[-_:](\d{1,9})\b/i.exec(seg);
        if (tagMatch) {
          const id = Number(tagMatch[1] || tagMatch[2]);
          if (Number.isFinite(id) && id > 0) explicitTmdbId = id;
        }
      }
      if (GENERIC_CONTAINER_FOLDER_RE.test(seg)) continue;
      const folderParsed = stripSceneNoiseFromTitle(seg);
      if (!yearHint && folderParsed.yearHint) {
        yearHint = folderParsed.yearHint;
      }
      if (
        needsFolderFallback &&
        folderParsed.cleaned.length >= 2 &&
        !GENERIC_MEDIA_FILENAME_RE.test(folderParsed.cleaned) &&
        !GENERIC_CONTAINER_FOLDER_RE.test(folderParsed.cleaned)
      ) {
        query = folderParsed.cleaned;
        if (folderParsed.yearHint) yearHint = folderParsed.yearHint;
        break;
      }
    }
  }

  return {
    query: query || (rawTitleOrFile || '').trim(),
    yearHint,
    seasonHint,
    episodeHint,
    explicitTmdbId,
  };
}

function normalizeTitleKey(title: string): string {
  return title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function extractSignificantTitleTokens(title: string): string[] {
  const words = normalizeTitleKey(title)
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  const filtered = words.filter((w) => !TITLE_STOPWORDS.has(w) && w.length >= 2);
  return filtered.length > 0 ? filtered : words;
}

export function scoreTitleCandidateMatch(
  queryTitle: string,
  candidateTitle?: string,
  candidateOriginalTitle?: string,
  queryYear?: number,
  candidateYear?: number,
  positionIndex = 0
): number {
  const normQuery = normalizeTitleKey(queryTitle);
  if (!normQuery) return -100;
  const qTokens = extractSignificantTitleTokens(queryTitle);

  const scoreSingleVariant = (candRaw?: string): number => {
    const normCand = normalizeTitleKey(candRaw || '');
    if (!normCand) return -100;
    if (normQuery === normCand) return 100;

    const cTokens = extractSignificantTitleTokens(candRaw || '');
    if (qTokens.length === 0 || cTokens.length === 0) return -100;

    const qSet = new Set(qTokens);
    const cSet = new Set(cTokens);
    let shared = 0;
    for (const t of qSet) {
      if (cSet.has(t)) {
        shared += 1;
      } else if (t.length >= 4 && cTokens.some((ct) => ct.startsWith(t) || t.startsWith(ct))) {
        shared += 0.75;
      }
    }

    if (shared === 0) return -60;

    const recall = shared / qSet.size;
    const precision = shared / cSet.size;
    let base = recall * 52 + precision * 34;

    if (
      normQuery.length >= 4 &&
      (normCand.startsWith(`${normQuery} `) || normCand.includes(` ${normQuery}`))
    ) {
      base += 14;
    }
    if (qTokens.length === 1 && cTokens.length >= 4 && normCand !== normQuery) {
      // Single generic word matching a long unrelated title is penalized heavily
      base -= 22;
    }
    return base;
  };

  let score = Math.max(
    scoreSingleVariant(candidateTitle),
    scoreSingleVariant(candidateOriginalTitle)
  );

  if (score < 0) return score;

  // Reject soundtracks / making-of extras when query didn't ask for them
  const combinedCandLower = `${candidateTitle ?? ''} ${candidateOriginalTitle ?? ''}`.toLowerCase();
  const queryLower = queryTitle.toLowerCase();
  if (
    /\b(soundtrack|original\s+score|ost|making\s+of|behind\s+the\s+scenes|featurette)\b/i.test(
      combinedCandLower
    ) &&
    !/\b(soundtrack|score|ost|making\s+of)\b/i.test(queryLower)
  ) {
    score -= 60;
  }

  // Year match / penalty (only treat reliable years; ignore current-year upload default mismatch slightly less strictly if missing)
  if (queryYear && candidateYear && queryYear >= 1920 && candidateYear >= 1920) {
    const diff = Math.abs(queryYear - candidateYear);
    if (diff === 0) score += 26;
    else if (diff === 1) score += 16;
    else if (diff <= 2) score += 4;
    else if (diff >= 6) score -= 36;
    else score -= 20;
  }

  score += Math.max(0, 6 - positionIndex);
  return Math.round(score);
}

export function isPlaceholderEpisodeSummary(summary?: string | null): boolean {
  const trimmed = (summary ?? '').trim();
  if (!trimmed || trimmed.length < 16) return true;
  if (/^staffel\s*\d+\s*,\s*folge\s*\d+/i.test(trimmed)) return true;
  if (/^(?:folge|episode)\s*\d+\b/i.test(trimmed) && trimmed.length < 48) return true;
  if (/direkt vom nas|auf dem nas verfügbar|nas-ordnerscan/i.test(trimmed)) return true;
  return false;
}

export interface TmdbEpisodeLookupMeta {
  season: number;
  episode: number;
  title?: string;
  summary?: string;
  durationMinutes?: number;
  screenshotUrl?: string;
  airDate?: string;
}

const directTmdbSeasonEpisodeCache = new Map<string, TmdbEpisodeLookupMeta[]>();

interface DirectTmdbSeasonResp {
  season_number?: number;
  episodes?: Array<{
    episode_number?: number;
    name?: string;
    overview?: string;
    runtime?: number | null;
    still_path?: string | null;
    air_date?: string | null;
  }>;
}

export async function fetchSeriesEpisodesMetadataOnline(params: {
  tmdbId?: number;
  title?: string;
  seasons: number[];
}): Promise<TmdbEpisodeLookupMeta[]> {
  const uniqueSeasons = Array.from(
    new Set(
      params.seasons
        .map((s) => Math.max(1, Math.round(Number(s))))
        .filter((s) => Number.isFinite(s) && s >= 1 && s <= 60)
    )
  ).slice(0, 12);
  if (uniqueSeasons.length === 0) return [];

  const validTmdbId =
    params.tmdbId && Number.isFinite(params.tmdbId) && params.tmdbId > 0
      ? Math.round(params.tmdbId)
      : undefined;

  if (metadataSearchAuthToken && (validTmdbId || (params.title && params.title.trim().length >= 2))) {
    try {
      const qs = new URLSearchParams({
        seasons: uniqueSeasons.join(','),
      });
      if (validTmdbId) qs.set('tmdbId', String(validTmdbId));
      if (params.title?.trim()) qs.set('q', params.title.trim());
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 9000) : null;
      try {
        const resp = await fetch(resolveNasUrl(`/api/nas/metadata/tv-episodes?${qs.toString()}`), {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${metadataSearchAuthToken}`,
          },
          signal: controller?.signal,
        });
        if (resp.ok) {
          const data = (await resp.json()) as { episodes?: TmdbEpisodeLookupMeta[] };
          if (Array.isArray(data.episodes) && data.episodes.length > 0) {
            return data.episodes;
          }
        }
      } finally {
        if (timer) clearTimeout(timer);
      }
    } catch {
      // Fallback below on Bridge TMDB / TVMaze
    }
  }

  const out: TmdbEpisodeLookupMeta[] = [];
  let effectiveTmdbId = validTmdbId;
  const { apiKey, readToken } = getEffectiveBridgeTmdbCredentials();
  if ((apiKey || readToken) && !effectiveTmdbId && params.title?.trim()) {
    const tmdbSearch = await fetchDirectTmdbMetadataSearch(params.title.trim(), 'series');
    const best = tmdbSearch.candidates.find(
      (c) =>
        scoreTitleCandidateMatch(params.title!.trim(), c.title, c.originalTitle, undefined, c.year) >= 35
    );
    if (best?.tmdbId) {
      effectiveTmdbId = best.tmdbId;
    }
  }

  if ((apiKey || readToken) && effectiveTmdbId) {
    for (let i = 0; i < uniqueSeasons.length; i += 4) {
      const chunk = uniqueSeasons.slice(i, i + 4);
      const seasonResults = await Promise.all(
        chunk.map(async (seasonNum) => {
          const cacheKey = `${effectiveTmdbId}-S${seasonNum}`;
          const cached = directTmdbSeasonEpisodeCache.get(cacheKey);
          if (cached) return cached;
          const res = await fetchDirectTmdbJson<DirectTmdbSeasonResp>(
            `/tv/${effectiveTmdbId}/season/${seasonNum}`,
            { language: 'de-DE' },
            6500
          );
          const mapped: TmdbEpisodeLookupMeta[] = (res?.episodes ?? [])
            .filter((ep) => typeof ep.episode_number === 'number' && ep.episode_number > 0)
            .map((ep) => ({
              season: seasonNum,
              episode: ep.episode_number!,
              title: ep.name?.trim() || undefined,
              summary: ep.overview?.trim() || undefined,
              durationMinutes:
                typeof ep.runtime === 'number' && ep.runtime > 0 ? ep.runtime : undefined,
              screenshotUrl: ep.still_path
                ? `https://image.tmdb.org/t/p/w500${ep.still_path.startsWith('/') ? ep.still_path : `/${ep.still_path}`}`
                : undefined,
              airDate: ep.air_date || undefined,
            }));
          if (mapped.length > 0) {
            directTmdbSeasonEpisodeCache.set(cacheKey, mapped);
          }
          return mapped;
        })
      );
      for (const sList of seasonResults) {
        out.push(...sList);
      }
    }
    if (out.length > 0) return out;
  }

  // TVMaze fallback for episode titles, summaries & stills if TMDB didn't yield episodes
  if (params.title?.trim()) {
    const cleanQ = params.title.trim();
    interface TvMazeEpResp {
      id?: number;
      name?: string;
      _embedded?: {
        episodes?: Array<{
          season?: number;
          number?: number;
          name?: string;
          summary?: string | null;
          runtime?: number | null;
          airdate?: string | null;
          image?: { original?: string; medium?: string } | null;
        }>;
      };
    }
    const single = await fetchExternalJson<TvMazeEpResp>(
      `https://api.tvmaze.com/singlesearch/shows?q=${encodeURIComponent(cleanQ)}&embed=episodes`,
      6500
    );
    if (
      single?.name &&
      scoreTitleCandidateMatch(cleanQ, single.name) >= 35 &&
      Array.isArray(single._embedded?.episodes)
    ) {
      const seasonSet = new Set(uniqueSeasons);
      for (const ep of single._embedded.episodes) {
        if (!ep.season || !ep.number || !seasonSet.has(ep.season)) continue;
        const cleanSum = stripHtmlTags(ep.summary);
        out.push({
          season: ep.season,
          episode: ep.number,
          title: ep.name?.trim() || undefined,
          summary: cleanSum || undefined,
          durationMinutes:
            typeof ep.runtime === 'number' && ep.runtime > 0 ? ep.runtime : undefined,
          screenshotUrl: upscaleArtworkUrl(ep.image?.original || ep.image?.medium),
          airDate: ep.airdate || undefined,
        });
      }
    }
  }

  return out;
}

export function applyEpisodeMetadataToNasEpisodes(
  existingEpisodes: NasSeriesEpisode[],
  fetchedEpisodes: TmdbEpisodeLookupMeta[]
): { episodes: NasSeriesEpisode[]; changed: boolean } {
  if (!Array.isArray(existingEpisodes) || existingEpisodes.length === 0 || fetchedEpisodes.length === 0) {
    return { episodes: existingEpisodes, changed: false };
  }
  const byKey = new Map<string, TmdbEpisodeLookupMeta>();
  for (const ep of fetchedEpisodes) {
    byKey.set(`${ep.season}-${ep.episode}`, ep);
  }

  let changed = false;
  const nextEpisodes = existingEpisodes.map((ep) => {
    const fetched = byKey.get(`${ep.season}-${ep.episode}`);
    if (!fetched) return ep;
    let epChanged = false;
    const updated: NasSeriesEpisode = { ...ep };

    const curTitle = (ep.title || '').trim();
    const isGenericTitle =
      !curTitle ||
      /^(?:folge|episode)\s*\d+(?:\s*\(staffel\s*\d+\))?$/i.test(curTitle) ||
      /^s\d{1,2}e\d{1,2}/i.test(curTitle) ||
      /\.(mkv|mp4|avi|mov|m4v|wmv|ts|webm)$/i.test(curTitle) ||
      curTitle.includes('_');

    if (
      fetched.title &&
      isGenericTitle &&
      !/^episode\s+\d+$/i.test(fetched.title) &&
      fetched.title !== curTitle
    ) {
      updated.title = fetched.title;
      epChanged = true;
    }

    if (
      fetched.summary &&
      isPlaceholderEpisodeSummary(ep.summary) &&
      fetched.summary !== ep.summary
    ) {
      updated.summary = fetched.summary;
      epChanged = true;
    }

    if (
      fetched.durationMinutes &&
      fetched.durationMinutes > 0 &&
      (!ep.durationMinutes || ep.durationMinutes === 42 || ep.durationMinutes === 44 || ep.durationMinutes === 45)
    ) {
      if (updated.durationMinutes !== fetched.durationMinutes) {
        updated.durationMinutes = fetched.durationMinutes;
        epChanged = true;
      }
    }

    if (fetched.screenshotUrl && !ep.screenshotUrl) {
      updated.screenshotUrl = fetched.screenshotUrl;
      epChanged = true;
    }

    if (epChanged) changed = true;
    return epChanged ? updated : ep;
  });

  return { episodes: changed ? nextEpisodes : existingEpisodes, changed };
}

export function isPlaceholderCoverUrl(url?: string | null): boolean {
  if (!url || !url.trim()) return true;
  const trimmed = url.trim();
  if (trimmed.startsWith('data:image/')) return false;
  if (trimmed.includes('mzstatic.com') || trimmed.includes('tvmaze.com') || trimmed.includes('wikimedia.org')) {
    return false;
  }
  const placeholderValues = new Set<string>(Object.values(MARCENTE_ASSETS));
  if (placeholderValues.has(trimmed)) return true;
  return /\/assets\/|poster_dark_matter|poster_cyber_berlin|poster_nordic_crime|poster_alpine_doc|cover_nas_|duck_mascot|file_00000000e50c8210ba800f0fed21fa69_66b402e9/i.test(
    trimmed
  );
}

export const RELEASE_DISPLAY_LOOKBACK_DAYS = 7;
export const SERIES_CALENDAR_FETCH_DAYS = 14;
export const FILMSTARTS_MIN_LOOKAHEAD_DAYS = 90;
export const FILMSTARTS_DISPLAY_LOOKAHEAD_DAYS = 120;

function formatLocalIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayLocalIsoDate(): string {
  return formatLocalIsoDate(new Date());
}

export function getCalendarFilmMinDateIso(
  daysBack: number = RELEASE_DISPLAY_LOOKBACK_DAYS
): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - Math.max(0, daysBack));
  return formatLocalIsoDate(d);
}

export function getCalendarFilmMaxDateIso(
  daysAhead: number = FILMSTARTS_DISPLAY_LOOKAHEAD_DAYS
): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + Math.max(0, daysAhead));
  return formatLocalIsoDate(d);
}

export function isWithinReleaseDisplayWindow(
  releaseDate?: string | null,
  daysBack: number = RELEASE_DISPLAY_LOOKBACK_DAYS
): boolean {
  if (!releaseDate) return false;
  const normalized = releaseDate.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized)) return false;
  return normalized >= getCalendarFilmMinDateIso(daysBack);
}

export function isWithinFilmStartsDisplayWindow(
  releaseDate?: string | null,
  daysBack: number = RELEASE_DISPLAY_LOOKBACK_DAYS,
  daysAhead: number = FILMSTARTS_DISPLAY_LOOKAHEAD_DAYS
): boolean {
  if (!releaseDate) return false;
  const normalized = releaseDate.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized)) return false;
  return (
    normalized >= getCalendarFilmMinDateIso(daysBack) &&
    normalized <= getCalendarFilmMaxDateIso(daysAhead)
  );
}

export function hasExtendedFilmStartsCoverage(
  releases: Array<{ releaseDate?: string | null }>,
  minDaysAhead: number = FILMSTARTS_MIN_LOOKAHEAD_DAYS
): boolean {
  if (!Array.isArray(releases) || releases.length === 0) return false;
  const targetIso = getCalendarFilmMaxDateIso(minDaysAhead);
  return releases.some((r) => (r.releaseDate ?? '').trim().slice(0, 10) >= targetIso);
}

export function hasExtendedSeriesCalendarCoverage(
  releases: Array<{ releaseDate?: string | null }>,
  minDaysAhead: number = SERIES_CALENDAR_FETCH_DAYS - 4
): boolean {
  if (!Array.isArray(releases) || releases.length === 0) return false;
  const targetIso = getCalendarFilmMaxDateIso(minDaysAhead);
  return releases.some((r) => (r.releaseDate ?? '').trim().slice(0, 10) >= targetIso);
}

function parseGermanDateToIso(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
  const dotMatch = /(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(trimmed);
  if (dotMatch) {
    const d = dotMatch[1].padStart(2, '0');
    const m = dotMatch[2].padStart(2, '0');
    const y = dotMatch[3];
    return `${y}-${m}-${d}`;
  }
  const monthNames: Record<string, string> = {
    januar: '01',
    februar: '02',
    märz: '03',
    maerz: '03',
    april: '04',
    mai: '05',
    juni: '06',
    juli: '07',
    august: '08',
    september: '09',
    oktober: '10',
    november: '11',
    dezember: '12',
  };
  const textMatch = /(\d{1,2})\.\s*([A-Za-zäöüÄÖÜ]+)\s*(\d{4})/.exec(trimmed);
  if (textMatch) {
    const d = textMatch[1].padStart(2, '0');
    const m = monthNames[textMatch[2].toLowerCase()];
    if (m) return `${textMatch[3]}-${m}-${d}`;
  }
  return null;
}

export function upscaleArtworkUrl(url?: string | null): string | undefined {
  if (!url) return undefined;
  return url
    .replace(/\/\d+x\d+bb\.(jpg|png|webp)/i, '/600x600bb.$1')
    .replace(/^http:\/\//i, 'https://');
}

function mapNetworkToProviderDE(
  networkName?: string | null,
  isWebChannel = false
): StreamingProviderDE {
  return mapNetworkToGermanProvider(networkName, isWebChannel);
}

export function readBridgeNotifications(): NasNotification[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(BRIDGE_NOTIFICATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as NasNotification[]) : [];
  } catch {
    return [];
  }
}

export function saveBridgeNotifications(alerts: NasNotification[]): NasNotification[] {
  const deduped: NasNotification[] = [];
  const seen = new Set<string>();
  for (const a of alerts) {
    if (!a?.id || seen.has(a.id)) continue;
    seen.add(a.id);
    deduped.push(a);
  }
  const sliced = deduped.slice(0, 120);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(BRIDGE_NOTIFICATIONS_KEY, JSON.stringify(sliced));
    } catch {
      // ignore
    }
  }
  return sliced;
}

export function markBridgeNotificationsRead(notificationId?: string): NasNotification[] {
  const current = readBridgeNotifications();
  const next = current.map((n) =>
    !notificationId || n.id === notificationId ? { ...n, read: true } : n
  );
  return saveBridgeNotifications(next);
}

function getScopedDismissedAlertsKey(username?: string | null): string {
  const resolved = resolveCanonicalUsername(username, readActiveSyncUsername());
  return getScopedFavoriteStorageKey(BRIDGE_DISMISSED_ALERTS_KEY, resolved);
}

function readDismissedBridgeAlertKeys(username?: string | null): Set<string> {
  if (typeof window === 'undefined') return new Set();
  const out = new Set<string>();
  const scopedKey = getScopedDismissedAlertsKey(username);
  let hasScopedStore = false;
  try {
    const scopedRaw = window.localStorage.getItem(scopedKey);
    if (scopedRaw !== null) {
      hasScopedStore = true;
      const parsed = JSON.parse(scopedRaw);
      if (Array.isArray(parsed)) {
        for (const v of parsed) {
          if (typeof v === 'string' && v) out.add(v);
        }
      }
    }
  } catch {
    // ignore storage parse errors
  }
  if (!hasScopedStore && scopedKey !== BRIDGE_DISMISSED_ALERTS_KEY) {
    try {
      const legacyRaw = window.localStorage.getItem(BRIDGE_DISMISSED_ALERTS_KEY);
      if (legacyRaw) {
        const parsed = JSON.parse(legacyRaw);
        if (Array.isArray(parsed)) {
          for (const v of parsed) {
            if (typeof v === 'string' && v) out.add(v);
          }
        }
      }
    } catch {
      // ignore storage parse errors
    }
  }
  return out;
}

function writeDismissedBridgeAlertKeys(keys: Set<string>, username?: string | null): void {
  if (typeof window === 'undefined') return;
  const serialized = JSON.stringify(Array.from(keys).slice(-1500));
  const scopedKey = getScopedDismissedAlertsKey(username);
  try {
    window.localStorage.setItem(scopedKey, serialized);
  } catch {
    // ignore storage limits
  }
}

function recordDismissedBridgeAlertKeys(keys: string[], username?: string | null): void {
  if (typeof window === 'undefined' || keys.length === 0) return;
  const merged = readDismissedBridgeAlertKeys(username);
  for (const key of keys) {
    if (key) merged.add(key);
  }
  writeDismissedBridgeAlertKeys(merged, username);
}

function clearDismissedBridgeAlertKeys(keys: string[], username?: string | null): void {
  if (typeof window === 'undefined' || keys.length === 0) return;
  const removeSet = new Set(keys.filter(Boolean));
  if (removeSet.size === 0) return;
  const scopedKey = getScopedDismissedAlertsKey(username);
  const current = readDismissedBridgeAlertKeys(username);
  let changed = false;
  for (const k of removeSet) {
    if (current.delete(k)) changed = true;
  }
  if (changed) {
    writeDismissedBridgeAlertKeys(current, username);
  }
  if (scopedKey !== BRIDGE_DISMISSED_ALERTS_KEY) {
    try {
      const legacyRaw = window.localStorage.getItem(BRIDGE_DISMISSED_ALERTS_KEY);
      if (legacyRaw) {
        const parsed = JSON.parse(legacyRaw);
        if (Array.isArray(parsed)) {
          const next = parsed.filter((v): v is string => typeof v === 'string' && !removeSet.has(v));
          if (next.length !== parsed.length) {
            window.localStorage.setItem(BRIDGE_DISMISSED_ALERTS_KEY, JSON.stringify(next));
          }
        }
      }
    } catch {
      // ignore
    }
  }
}

function extractBridgeDismissKeysFromNotification(n: NasNotification): string[] {
  const keys: string[] = [];
  if (n.id) keys.push(`ID::${n.id}`);
  if (n.triggerType === 'duck_nas_added') {
    // Neue-NAS-Inhalte dürfen künftige Scans nicht dauerhaft blockieren.
    return keys;
  }
  const titleKey = normalizeTitleKey(n.seriesTitle || '');
  const datePart = (n.releaseDate || '').slice(0, 10);
  if (n.triggerType === 'film_favorite_start') {
    if (n.releaseId) keys.push(`FILM_REL::${n.releaseId}`);
    if (titleKey) {
      keys.push(`FILM::${titleKey}`);
      if (datePart) keys.push(`FILM_DATE::${titleKey}::${datePart}`);
    }
    return keys;
  }
  if (n.triggerType === 'auto_favorite' || n.triggerType === 'manual_favorite') {
    if (n.releaseId) keys.push(`CAL_REL::${n.releaseId}`);
    if (titleKey) {
      const seMatch =
        /\bS(\d+)E(\d+)\b/i.exec(n.info || '') ||
        /Staffel\s+(\d+)\s*[·,:\-–]\s*Folge\s+(\d+)/i.exec(n.info || '');
      if (seMatch) {
        const season = Number(seMatch[1]);
        const episode = Number(seMatch[2]);
        keys.push(`CAL::${titleKey}::S${season}E${episode}`);
      }
      if (datePart) {
        keys.push(`CAL_DATE::${titleKey}::${datePart}`);
      }
    }
    return keys;
  }
  if (n.releaseId) {
    keys.push(`REL::${n.releaseId}`);
  }
  return keys;
}

function buildBridgeCalendarReleaseDismissKeys(rel: CalendarRelease): string[] {
  const keys: string[] = [`ID::series-alert-${rel.id}`];
  if (rel.id) keys.push(`CAL_REL::${rel.id}`);
  const titleKey = normalizeTitleKey(rel.seriesTitle || '');
  if (titleKey) {
    keys.push(`CAL::${titleKey}::S${Number(rel.seasonNumber)}E${Number(rel.episodeNumber)}`);
    const datePart = (rel.releaseDate || '').slice(0, 10);
    if (datePart) keys.push(`CAL_DATE::${titleKey}::${datePart}`);
  }
  return keys;
}

function buildBridgeFilmReleaseDismissKeys(rel: FilmStartRelease): string[] {
  const keys: string[] = [`ID::film-alert-${rel.id}`];
  if (rel.id) keys.push(`FILM_REL::${rel.id}`);
  const titleKey = normalizeTitleKey(rel.title || '');
  if (titleKey) {
    keys.push(`FILM::${titleKey}`);
    const datePart = (rel.releaseDate || '').slice(0, 10);
    if (datePart) keys.push(`FILM_DATE::${titleKey}::${datePart}`);
  }
  return keys;
}

function isBridgeAlertDismissed(keys: string[], dismissedSet: Set<string>): boolean {
  return keys.some((k) => dismissedSet.has(k));
}

function readDismissedBridgeBroadcastIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(BRIDGE_DISMISSED_BROADCASTS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : []);
  } catch {
    return new Set();
  }
}

function recordDismissedBridgeBroadcastIds(ids: string[]): void {
  if (typeof window === 'undefined' || ids.length === 0) return;
  try {
    const merged = Array.from(new Set([...readDismissedBridgeBroadcastIds(), ...ids])).slice(-200);
    window.localStorage.setItem(BRIDGE_DISMISSED_BROADCASTS_KEY, JSON.stringify(merged));
  } catch {
    // ignore storage limits
  }
}

export function deleteBridgeNotification(notificationId: string): NasNotification[] {
  const current = readBridgeNotifications();
  const target = current.find((n) => n.id === notificationId);
  if (
    (target?.triggerType === 'admin_broadcast' || target?.triggerType === 'media_error_report') &&
    target.releaseId
  ) {
    recordDismissedBridgeBroadcastIds([target.releaseId]);
  }
  if (target) {
    recordDismissedBridgeAlertKeys(extractBridgeDismissKeysFromNotification(target));
  } else if (notificationId) {
    recordDismissedBridgeAlertKeys([`ID::${notificationId}`]);
  }
  return saveBridgeNotifications(current.filter((n) => n.id !== notificationId));
}

export function deleteAllBridgeNotifications(): NasNotification[] {
  const current = readBridgeNotifications();
  const dismissedBroadcastIds = current
    .filter(
      (n) =>
        (n.triggerType === 'admin_broadcast' || n.triggerType === 'media_error_report') &&
        n.releaseId
    )
    .map((n) => n.releaseId as string);
  recordDismissedBridgeBroadcastIds(dismissedBroadcastIds);
  const dismissedAlertKeys = current.flatMap((n) => extractBridgeDismissKeysFromNotification(n));
  recordDismissedBridgeAlertKeys(dismissedAlertKeys);
  return saveBridgeNotifications([]);
}

export function deleteBridgeNotificationsBatch(notificationIds: string[]): NasNotification[] {
  const del = new Set(notificationIds);
  const current = readBridgeNotifications();
  const targets = current.filter((n) => del.has(n.id));
  const dismissedBroadcastIds = targets
    .filter(
      (n) =>
        (n.triggerType === 'admin_broadcast' || n.triggerType === 'media_error_report') &&
        n.releaseId
    )
    .map((n) => n.releaseId as string);
  recordDismissedBridgeBroadcastIds(dismissedBroadcastIds);
  const dismissedAlertKeys = targets.flatMap((n) => extractBridgeDismissKeysFromNotification(n));
  recordDismissedBridgeAlertKeys(dismissedAlertKeys);
  return saveBridgeNotifications(current.filter((n) => !del.has(n.id)));
}

function appendUniqueNotifications(incoming: NasNotification[]): NasNotification[] {
  const existing = readBridgeNotifications();
  const dismissedKeys = readDismissedBridgeAlertKeys();
  const existingKeys = new Set<string>();
  for (const e of existing) {
    if (e?.id) existingKeys.add(`ID::${e.id}`);
    for (const k of extractBridgeDismissKeysFromNotification(e)) {
      if (!k.startsWith('CAL_DATE::') && !k.startsWith('FILM_DATE::')) {
        existingKeys.add(k);
      }
    }
  }
  const fresh: NasNotification[] = [];
  for (const a of incoming) {
    if (!a?.id) continue;
    const keys = extractBridgeDismissKeysFromNotification(a);
    if (isBridgeAlertDismissed(keys, dismissedKeys)) continue;
    const dedupeKeys = keys.filter(
      (k) => !k.startsWith('CAL_DATE::') && !k.startsWith('FILM_DATE::')
    );
    if (dedupeKeys.some((k) => existingKeys.has(k))) continue;
    for (const k of dedupeKeys) existingKeys.add(k);
    fresh.push(a);
  }
  return saveBridgeNotifications([...fresh, ...existing]);
}

const BRIDGE_NAS_CATEGORY_LABELS: Record<MediaKind, string> = {
  movie: 'Filme',
  series: 'Serien',
  music: 'Musik',
  image: 'Bilder',
  video: 'Video',
  other: 'Sonstiges',
};

const BRIDGE_NAS_CATEGORY_ORDER: MediaKind[] = [
  'movie',
  'series',
  'music',
  'image',
  'video',
  'other',
];

function extractBridgeGroupEntries(group: NasAddedCategoryGroup): NasAddedCategoryEntry[] {
  if (Array.isArray(group.items) && group.items.length > 0) {
    return group.items
      .filter((entry) => Boolean(entry?.title?.trim()))
      .map((entry) => ({
        ...(entry.mediaId ? { mediaId: entry.mediaId } : {}),
        title: entry.title.trim(),
        ...(typeof entry.year === 'number' && Number.isFinite(entry.year)
          ? { year: entry.year }
          : {}),
      }));
  }
  return (group.titles ?? [])
    .filter((t) => typeof t === 'string' && t.trim().length > 0)
    .map((t) => ({ title: t.trim() }));
}

function mergeBridgeNasCategoryGroups(
  existingGroups: NasAddedCategoryGroup[],
  incomingItems: NasMediaItem[]
): NasAddedCategoryGroup[] {
  const byKind = new Map<MediaKind, Map<string, NasAddedCategoryEntry>>();

  const upsert = (kind: MediaKind, entry: NasAddedCategoryEntry) => {
    const cleanTitle = entry.title.trim();
    if (!cleanTitle) return;
    const map = byKind.get(kind) ?? new Map<string, NasAddedCategoryEntry>();
    const key = cleanTitle.toLowerCase();
    const prev = map.get(key);
    if (!prev) {
      map.set(key, {
        ...(entry.mediaId ? { mediaId: entry.mediaId } : {}),
        title: cleanTitle,
        ...(typeof entry.year === 'number' && Number.isFinite(entry.year)
          ? { year: entry.year }
          : {}),
      });
    } else {
      map.set(key, {
        mediaId: entry.mediaId || prev.mediaId,
        title: prev.title,
        year: entry.year ?? prev.year,
      });
    }
    byKind.set(kind, map);
  };

  for (const g of existingGroups) {
    const kind: MediaKind = BRIDGE_NAS_CATEGORY_ORDER.includes(g.kind) ? g.kind : 'other';
    for (const entry of extractBridgeGroupEntries(g)) {
      upsert(kind, entry);
    }
  }

  for (const item of incomingItems) {
    const kind: MediaKind = BRIDGE_NAS_CATEGORY_ORDER.includes(item.kind) ? item.kind : 'other';
    upsert(kind, {
      mediaId: item.id,
      title: item.title,
      ...(typeof item.year === 'number' && Number.isFinite(item.year)
        ? { year: item.year }
        : {}),
    });
  }

  const groups: NasAddedCategoryGroup[] = [];
  for (const kind of BRIDGE_NAS_CATEGORY_ORDER) {
    const map = byKind.get(kind);
    if (!map || map.size === 0) continue;
    const sortedEntries = Array.from(map.values()).sort((a, b) =>
      a.title.localeCompare(b.title, 'de', { sensitivity: 'base', numeric: true })
    );
    groups.push({
      category: BRIDGE_NAS_CATEGORY_LABELS[kind],
      kind,
      titles: sortedEntries.map((e) => e.title),
      items: sortedEntries,
    });
  }
  return groups;
}

export function consolidateBridgeUnreadNasAddedNotifications(): NasNotification[] {
  const existing = readBridgeNotifications();
  const unreadDuck = existing.filter((n) => !n.read && n.triggerType === 'duck_nas_added');
  if (unreadDuck.length <= 1) return existing;

  const sortedByNewest = [...unreadDuck].sort((a, b) =>
    (b.createdAt || '').localeCompare(a.createdAt || '')
  );
  const primary = sortedByNewest[0];
  const mergedGroups = mergeBridgeNasCategoryGroups(
    sortedByNewest.flatMap((n) => n.categoryItems ?? []),
    []
  );
  const totalCount = mergedGroups.reduce(
    (sum, g) => sum + (g.items?.length ?? g.titles.length),
    0
  );
  const updatedPrimary: NasNotification = {
    ...primary,
    categoryItems: mergedGroups,
    totalAddedCount: totalCount,
    info:
      totalCount === 1
        ? 'Der Enten-Assistent hat 1 neuen Inhalt auf dem NAS gefunden und nach Kategorie aufgelistet.'
        : `Der Enten-Assistent hat ${totalCount} neue Inhalte auf dem NAS gefunden und nach Kategorien aufgelistet.`,
  };
  const unreadIds = new Set(unreadDuck.map((n) => n.id));
  const rest = existing.filter((n) => !unreadIds.has(n.id));
  return saveBridgeNotifications([updatedPrimary, ...rest]);
}

export function notifyBridgeNewNasItems(
  addedItems: NasMediaItem[],
  userFskLimit: FskLevel = 18
): NasNotification[] {
  if (!Array.isArray(addedItems) || addedItems.length === 0) {
    return readBridgeNotifications();
  }
  const uniqueItems: NasMediaItem[] = [];
  const seenIds = new Set<string>();
  for (const item of addedItems) {
    if (!item?.id || seenIds.has(item.id)) continue;
    if ((item.fsk ?? 0) > userFskLimit) continue;
    seenIds.add(item.id);
    uniqueItems.push(item);
  }
  if (uniqueItems.length === 0) {
    return readBridgeNotifications();
  }

  const existing = readBridgeNotifications();
  const existingUnreadDuck = existing.filter((n) => !n.read && n.triggerType === 'duck_nas_added');
  const existingGroups = existingUnreadDuck.flatMap((n) => n.categoryItems ?? []);
  const mergedGroups = mergeBridgeNasCategoryGroups(existingGroups, uniqueItems);
  const totalCount = mergedGroups.reduce(
    (sum, g) => sum + (g.items?.length ?? g.titles.length),
    0
  );

  const nowIso = new Date().toISOString();
  const dateStr = nowIso.slice(0, 10);
  const batchId = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const summaryText =
    totalCount === 1
      ? 'Der Enten-Assistent hat 1 neuen Inhalt auf dem NAS gefunden und nach Kategorie aufgelistet.'
      : `Der Enten-Assistent hat ${totalCount} neue Inhalte auf dem NAS gefunden und nach Kategorien aufgelistet.`;

  const unreadIds = new Set(existingUnreadDuck.map((n) => n.id));
  const primary = existingUnreadDuck[0];
  const nextAlert: NasNotification = primary
    ? {
        ...primary,
        seriesTitle: 'Enten-Assistent · Neue NAS-Inhalte',
        info: summaryText,
        provider: 'EntenCenter NAS',
        releaseDate: dateStr,
        releaseId: `nas-batch-${batchId}`,
        createdAt: nowIso,
        read: false,
        triggerType: 'duck_nas_added',
        senderLabel: 'Enten-Assistent',
        categoryItems: mergedGroups,
        totalAddedCount: totalCount,
      }
    : {
        id: `duck_nas_${batchId}`,
        seriesTitle: 'Enten-Assistent · Neue NAS-Inhalte',
        info: summaryText,
        provider: 'EntenCenter NAS',
        releaseDate: dateStr,
        releaseId: `nas-batch-${batchId}`,
        createdAt: nowIso,
        read: false,
        triggerType: 'duck_nas_added',
        senderLabel: 'Enten-Assistent',
        categoryItems: mergedGroups,
        totalAddedCount: totalCount,
      };

  const remaining = existing.filter((n) => !unreadIds.has(n.id));
  return saveBridgeNotifications([nextAlert, ...remaining]);
}

export function formatBridgeAdminBroadcast(
  messageType: AdminNotificationMessageType,
  rawTitle: string,
  rawMessage: string,
  actorName: string
): {
  formattedTitle: string;
  formattedMessage: string;
  provider: string;
  senderLabel: string;
} {
  if (messageType === 'maintenance') {
    const hasPrefix = /^(\[?wartung\]?:?\s*)/i.test(rawTitle);
    const formattedTitle = hasPrefix ? rawTitle : `[Wartung] ${rawTitle}`;
    const formattedMessage = `Wartungshinweis · System & NAS\n${rawMessage}`;
    return {
      formattedTitle,
      formattedMessage,
      provider: 'EntenCenter Wartung',
      senderLabel: `Wartung · Admin (${actorName})`,
    };
  }

  if (messageType === 'new_content') {
    const hasPrefix = /^(\[?neue\s+inhalte\]?:?\s*)/i.test(rawTitle);
    const formattedTitle = hasPrefix ? rawTitle : `[Neue Inhalte] ${rawTitle}`;
    const formattedMessage = `Neu in der Mediathek verfügbar\n${rawMessage}`;
    return {
      formattedTitle,
      formattedMessage,
      provider: 'EntenCenter Mediathek',
      senderLabel: `Neue Inhalte · Admin (${actorName})`,
    };
  }

  return {
    formattedTitle: rawTitle,
    formattedMessage: rawMessage,
    provider: 'EntenCenter Admin',
    senderLabel: `Allgemein · Admin (${actorName})`,
  };
}

export function readBridgeAdminBroadcasts(): AdminBroadcastNotificationSummary[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(BRIDGE_ADMIN_BROADCASTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? (parsed as AdminBroadcastNotificationSummary[]).sort((a, b) =>
          (b.createdAt || '').localeCompare(a.createdAt || '')
        )
      : [];
  } catch {
    return [];
  }
}

export function saveBridgeAdminBroadcasts(
  broadcasts: AdminBroadcastNotificationSummary[]
): AdminBroadcastNotificationSummary[] {
  const deduped: AdminBroadcastNotificationSummary[] = [];
  const seen = new Set<string>();
  for (const b of broadcasts) {
    if (!b?.broadcastId || seen.has(b.broadcastId)) continue;
    seen.add(b.broadcastId);
    deduped.push(b);
  }
  const sorted = deduped
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
    .slice(0, 80);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(BRIDGE_ADMIN_BROADCASTS_KEY, JSON.stringify(sorted));
    } catch {
      // ignore storage limits
    }
  }
  return sorted;
}

export function applyBridgeAdminBroadcastsToNotifications(
  broadcasts: AdminBroadcastNotificationSummary[]
): NasNotification[] {
  const activeIds = new Set(broadcasts.map((b) => b.broadcastId));
  const dismissedIds = readDismissedBridgeBroadcastIds();
  const existing = readBridgeNotifications().filter(
    (n) => n.triggerType !== 'admin_broadcast' || (n.releaseId && activeIds.has(n.releaseId))
  );
  const existingBroadcastIds = new Set(
    existing
      .filter((n) => n.triggerType === 'admin_broadcast' && n.releaseId)
      .map((n) => n.releaseId as string)
  );

  const fresh: NasNotification[] = [];
  for (const b of broadcasts) {
    if (!b?.broadcastId) continue;
    if (existingBroadcastIds.has(b.broadcastId) || dismissedIds.has(b.broadcastId)) continue;
    const provider =
      b.messageType === 'maintenance'
        ? 'EntenCenter Wartung'
        : b.messageType === 'new_content'
          ? 'EntenCenter Mediathek'
          : 'EntenCenter Admin';
    fresh.push({
      id: `admin_broadcast_${b.broadcastId}`,
      seriesTitle: b.title,
      info: b.message,
      provider,
      releaseDate: (b.createdAt || new Date().toISOString()).slice(0, 10),
      releaseId: b.broadcastId,
      createdAt: b.createdAt || new Date().toISOString(),
      read: false,
      triggerType: 'admin_broadcast',
      messageType: b.messageType,
      senderLabel: b.senderLabel,
    });
  }

  return saveBridgeNotifications([...fresh, ...existing]);
}

export function retractBridgeAdminBroadcast(broadcastId: string): {
  broadcasts: AdminBroadcastNotificationSummary[];
  alerts: NasNotification[];
} {
  const nextBroadcasts = saveBridgeAdminBroadcasts(
    readBridgeAdminBroadcasts().filter((b) => b.broadcastId !== broadcastId)
  );
  const nextAlerts = saveBridgeNotifications(
    readBridgeNotifications().filter(
      (n) => !(n.triggerType === 'admin_broadcast' && n.releaseId === broadcastId)
    )
  );
  return { broadcasts: nextBroadcasts, alerts: nextAlerts };
}

export function readBridgeAdminErrorReports(): NasNotification[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(BRIDGE_ADMIN_ERROR_REPORTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? (parsed as NasNotification[]).sort((a, b) =>
          (b.createdAt || '').localeCompare(a.createdAt || '')
        )
      : [];
  } catch {
    return [];
  }
}

export function saveBridgeAdminErrorReports(reports: NasNotification[]): NasNotification[] {
  const deduped: NasNotification[] = [];
  const seen = new Set<string>();
  for (const r of reports) {
    if (!r?.id || seen.has(r.id)) continue;
    seen.add(r.id);
    deduped.push(r);
  }
  const sorted = deduped
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
    .slice(0, 120);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(BRIDGE_ADMIN_ERROR_REPORTS_KEY, JSON.stringify(sorted));
    } catch {
      // ignore storage limits
    }
  }
  return sorted;
}

export function normalizeMediaErrorReportStatus(raw?: unknown): MediaErrorReportStatus {
  if (raw === 'resolved') return 'resolved';
  if (raw === 'in_progress') return 'in_progress';
  return 'open';
}

export function applyBridgeErrorReportsToNotifications(
  reports: NasNotification[],
  options?: { onlyReporterUsername?: string }
): NasNotification[] {
  const dismissedIds = readDismissedBridgeBroadcastIds();
  const existing = readBridgeNotifications();
  const reportByKey = new Map<string, NasNotification>();

  for (const rep of reports) {
    if (!rep?.id) continue;
    if (
      options?.onlyReporterUsername &&
      rep.reportedBy !== options.onlyReporterUsername
    ) {
      continue;
    }
    const key = rep.releaseId || rep.id;
    reportByKey.set(key, rep);
  }

  const updatedExisting = existing.map((n) => {
    if (n.triggerType !== 'media_error_report' && !n.isErrorReport) return n;
    const key = n.releaseId || n.id;
    const matched = reportByKey.get(key);
    if (!matched) return n;
    const nextStatus = normalizeMediaErrorReportStatus(matched.errorStatus);
    const prevStatus = normalizeMediaErrorReportStatus(n.errorStatus);
    const statusChanged = nextStatus !== prevStatus;
    return {
      ...n,
      errorStatus: nextStatus,
      inProgressAt: matched.inProgressAt,
      inProgressBy: matched.inProgressBy,
      resolvedAt: matched.resolvedAt,
      resolvedBy: matched.resolvedBy,
      read:
        options?.onlyReporterUsername && statusChanged
          ? false
          : nextStatus === 'resolved' && !options?.onlyReporterUsername
            ? true
            : n.read,
    };
  });

  const existingReportKeys = new Set(
    updatedExisting
      .filter((n) => n.triggerType === 'media_error_report' || n.isErrorReport)
      .map((n) => n.releaseId || n.id)
  );

  const fresh: NasNotification[] = [];
  for (const [key, rep] of reportByKey.entries()) {
    if (existingReportKeys.has(key) || dismissedIds.has(key)) continue;
    fresh.push({
      ...rep,
      triggerType: 'media_error_report',
      isErrorReport: true,
      errorStatus: normalizeMediaErrorReportStatus(rep.errorStatus),
    });
  }

  return saveBridgeNotifications([...fresh, ...updatedExisting]);
}

function inferErrorReasonCode(
  explicitReason?: MediaErrorReason,
  categoryLabel?: string
): MediaErrorReason {
  if (explicitReason) return explicitReason;
  const norm = (categoryLabel || '').trim().toLowerCase();
  if (norm.includes('ton')) return 'faulty_audio';
  if (norm.includes('bild')) return 'faulty_video';
  if (norm.includes('cover')) return 'faulty_cover';
  if (norm.includes('inhalt')) return 'faulty_synopsis';
  return 'other';
}

export function bridgeNotificationsToAdminErrorReports(
  sourceNotifications?: NasNotification[]
): AdminMediaErrorReport[] {
  const reports = sourceNotifications ?? readBridgeAdminErrorReports();
  return reports
    .filter((rep) => Boolean(rep?.id))
    .map((rep) => {
      const infoLines = (rep.info || '').split('\n');
      const categoryLine = infoLines.find(
        (l) => l.startsWith('Kategorie: ') || l.startsWith('Fehlerart: ')
      );
      const parsedCategory = categoryLine
        ? categoryLine.replace(/^(Kategorie|Fehlerart):\s*/, '').trim()
        : undefined;
      const reason = inferErrorReasonCode(rep.errorReason, rep.errorCategory || parsedCategory);
      const reasonOption = MEDIA_ERROR_REASON_OPTIONS.find((opt) => opt.id === reason);
      const reasonLabel =
        rep.errorCategory || parsedCategory || reasonOption?.label || 'Sonstige Fehler';
      const customLine = infoLines.find((l) => l.startsWith('Beschreibung: '));
      const parsedCustom = customLine ? customLine.slice('Beschreibung: '.length).trim() : undefined;

      return {
        id: rep.releaseId || rep.id,
        mediaId: rep.reportedMediaId || rep.id,
        mediaTitle:
          rep.reportedMediaTitle ||
          rep.seriesTitle.replace(/^\[Fehlermeldung\]\s*/i, '').trim() ||
          'Unbekanntes Medium',
        ...(rep.reportedMediaKind ? { mediaKind: rep.reportedMediaKind } : {}),
        ...(rep.reportedEpisodeCode ? { episodeCode: rep.reportedEpisodeCode } : {}),
        ...(rep.reportedEpisodeTitle ? { episodeTitle: rep.reportedEpisodeTitle } : {}),
        reason,
        reasonLabel,
        ...(rep.customMessage || parsedCustom
          ? { customMessage: rep.customMessage || parsedCustom }
          : {}),
        reportedBy: rep.reportedBy || 'Benutzer',
        createdAt: rep.createdAt || new Date().toISOString(),
        status: normalizeMediaErrorReportStatus(rep.errorStatus),
        ...(rep.inProgressAt ? { inProgressAt: rep.inProgressAt } : {}),
        ...(rep.inProgressBy ? { inProgressBy: rep.inProgressBy } : {}),
        ...(rep.resolvedAt ? { resolvedAt: rep.resolvedAt } : {}),
        ...(rep.resolvedBy ? { resolvedBy: rep.resolvedBy } : {}),
      } satisfies AdminMediaErrorReport;
    })
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

export function updateBridgeAdminErrorReportStatus(
  reportId: string,
  status: MediaErrorReportStatus,
  actorName?: string
): NasNotification[] {
  const nowIso = new Date().toISOString();
  const actor = actorName || 'Admin';
  const nextReports = readBridgeAdminErrorReports().map((rep) => {
    if (rep.id !== reportId && rep.releaseId !== reportId) return rep;
    return {
      ...rep,
      errorStatus: status,
      read: status === 'resolved' ? true : rep.read,
      ...(status === 'in_progress'
        ? {
            inProgressAt: rep.inProgressAt || nowIso,
            inProgressBy: actor,
            resolvedAt: undefined,
            resolvedBy: undefined,
          }
        : status === 'resolved'
          ? {
              inProgressAt: rep.inProgressAt,
              inProgressBy: rep.inProgressBy,
              resolvedAt: nowIso,
              resolvedBy: actor,
            }
          : {
              inProgressAt: undefined,
              inProgressBy: undefined,
              resolvedAt: undefined,
              resolvedBy: undefined,
            }),
    };
  });
  const saved = saveBridgeAdminErrorReports(nextReports);
  const nextNotifications = readBridgeNotifications().map((n) => {
    if (
      (n.triggerType === 'media_error_report' || n.isErrorReport) &&
      (n.releaseId === reportId || n.id === reportId)
    ) {
      return {
        ...n,
        errorStatus: status,
        read: status === 'resolved' ? true : n.read,
        ...(status === 'in_progress'
          ? {
              inProgressAt: n.inProgressAt || nowIso,
              inProgressBy: actor,
              resolvedAt: undefined,
              resolvedBy: undefined,
            }
          : status === 'resolved'
            ? {
                inProgressAt: n.inProgressAt,
                inProgressBy: n.inProgressBy,
                resolvedAt: nowIso,
                resolvedBy: actor,
              }
            : {
                inProgressAt: undefined,
                inProgressBy: undefined,
                resolvedAt: undefined,
                resolvedBy: undefined,
              }),
      };
    }
    return n;
  });
  saveBridgeNotifications(nextNotifications);
  return saved;
}

export function deleteBridgeAdminErrorReport(reportId: string): NasNotification[] {
  const nextReports = readBridgeAdminErrorReports().filter(
    (rep) => rep.id !== reportId && rep.releaseId !== reportId
  );
  const saved = saveBridgeAdminErrorReports(nextReports);
  deleteBridgeNotification(reportId);
  return saved;
}

// ============================================================================
// FILMSTARTS DE / AT (Live Scraping + iTunes DE/AT RSS)
// ============================================================================

export function isGenericFilmStartSynopsis(raw?: string | null): boolean {
  const clean = (raw ?? '').trim();
  if (clean.length < 24) return true;
  if (
    /^(?:Kinostart|Österreichischer Kinostart|Aktueller Kinostart|Digital- & Streaming-Start|Digitaler & Streaming-Filmstart|Aktueller Filmstart)\b/i.test(
      clean
    )
  ) {
    return true;
  }
  if (/^Alle Infos,\s*Trailer\s*&?\s*Kritiken/i.test(clean)) return true;
  if (/aktuell im streaming\s*\/\s*store/i.test(clean)) return true;
  if (/noch keine handlung/i.test(clean)) return true;
  return false;
}

function isSafeHttpsTrailerUrl(rawUrl?: string | null): string | undefined {
  const trimmed = (rawUrl ?? '').trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function parseFilmstartsHtml(html: string): Array<{
  title: string;
  releaseDate: string;
  genre: string;
  director?: string;
  cast: string[];
  synopsis: string;
  posterUrl?: string;
  sourceUrl?: string;
}> {
  if (!html || typeof DOMParser === 'undefined') return [];
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const cards = Array.from(doc.querySelectorAll('.entity-card, .card.entity-card-list, li.mdl'));
    const results: Array<{
      title: string;
      releaseDate: string;
      genre: string;
      director?: string;
      cast: string[];
      synopsis: string;
      posterUrl?: string;
      sourceUrl?: string;
    }> = [];
    const seen = new Set<string>();
    const todayIso = new Date().toISOString().slice(0, 10);

    for (const card of cards) {
      const titleEl = card.querySelector('.meta-title-link, h2 a, a.meta-title-link');
      const title = titleEl?.textContent?.trim() || '';
      if (!title) continue;
      const key = normalizeTitleKey(title);
      if (!key || seen.has(key)) continue;
      seen.add(key);

      const href = titleEl?.getAttribute('href') || '';
      const sourceUrl = href.startsWith('http')
        ? href
        : href.startsWith('/')
          ? `https://www.filmstarts.de${href}`
          : undefined;

      const dateText =
        card.querySelector('.date, .meta-body-info .date')?.textContent || card.textContent || '';
      const releaseDate = parseGermanDateToIso(dateText) || todayIso;

      const genreText = Array.from(card.querySelectorAll('.meta-body-info span'))
        .map((el) => el.textContent?.trim() || '')
        .filter((t) => t && !/\d{4}|Std\.|Min\./i.test(t) && t !== '/')
        .slice(0, 3)
        .join(', ');

      const dirText =
        card.querySelector('.meta-body-direction .blue-link, .meta-body-direction a')
          ?.textContent?.trim() || undefined;
      const castList = Array.from(card.querySelectorAll('.meta-body-actor .blue-link, .meta-body-actor a'))
        .map((el) => el.textContent?.trim() || '')
        .filter(Boolean)
        .slice(0, 4);
      const rawSyn = card.querySelector('.synopsis, .content-txt')?.textContent?.trim() || '';
      const synopsis = !isGenericFilmStartSynopsis(rawSyn) ? rawSyn : '';

      const img = card.querySelector('img');
      let posterUrl =
        img?.getAttribute('data-src') ||
        img?.getAttribute('src') ||
        undefined;
      if (posterUrl && (posterUrl.startsWith('data:image/gif') || posterUrl.includes('empty.gif'))) {
        posterUrl = img?.getAttribute('data-src') || undefined;
      }
      if (posterUrl && posterUrl.startsWith('//')) {
        posterUrl = `https:${posterUrl}`;
      }

      results.push({
        title,
        releaseDate,
        genre: genreText || 'Kino & Spielfilm',
        director: dirText,
        cast: castList,
        synopsis,
        posterUrl,
        sourceUrl,
      });
    }
    return results.slice(0, 120);
  } catch {
    return [];
  }
}

export function parseUncutAtHtml(html: string): Array<{
  title: string;
  releaseDate: string;
  synopsis: string;
  posterUrl?: string;
  sourceUrl?: string;
}> {
  if (!html || typeof DOMParser === 'undefined') return [];
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const links = Array.from(doc.querySelectorAll('a[href*="/movies/film.php"]'));
    const results: Array<{
      title: string;
      releaseDate: string;
      synopsis: string;
      posterUrl?: string;
      sourceUrl?: string;
    }> = [];
    const seen = new Set<string>();
    const todayIso = new Date().toISOString().slice(0, 10);

    for (const a of links) {
      const title = a.textContent?.trim() || '';
      if (!title || title.length < 2 || /^(mehr|details|trailer)$/i.test(title)) continue;
      const key = normalizeTitleKey(title);
      if (seen.has(key)) continue;
      seen.add(key);

      const containerText = a.closest('tr, li, div')?.textContent || '';
      const isoDate = parseGermanDateToIso(containerText) || todayIso;
      const href = a.getAttribute('href') || '';
      const sourceUrl = href.startsWith('http')
        ? href
        : href.startsWith('/')
          ? `https://www.uncut.at${href}`
          : `https://www.uncut.at/movies/${href}`;
      const img = a.closest('tr, li, div')?.querySelector('img');
      const rawPoster = img?.getAttribute('src');
      const posterUrl = rawPoster
        ? rawPoster.startsWith('http')
          ? rawPoster
          : `https://www.uncut.at${rawPoster.startsWith('/') ? rawPoster : `/${rawPoster}`}`
        : undefined;

      results.push({
        title,
        releaseDate: isoDate,
        synopsis: '',
        posterUrl,
        sourceUrl,
      });
    }
    return results.slice(0, 80);
  } catch {
    return [];
  }
}

interface ItunesRssFeed {
  feed?: {
    entry?: Array<{
      'im:name'?: { label?: string };
      'im:image'?: Array<{ label?: string }>;
      'im:releaseDate'?: { label?: string };
      'im:artist'?: { label?: string };
      category?: { attributes?: { label?: string } };
      summary?: { label?: string };
      id?: { label?: string };
    }>;
  };
}

function matchFilmOnNas(title: string, libraryItems: NasMediaItem[]): FilmStartRelease['nasMatch'] {
  const key = normalizeTitleKey(title);
  if (!key) return { availableOnNas: false, statusLabel: 'Nicht auf dem NAS' };
  const matched = libraryItems.find((item) => {
    if (item.kind !== 'movie' && item.kind !== 'video') return false;
    const itemKey = normalizeTitleKey(cleanMediaTitleForLookup(item.title).query);
    return itemKey === key || (itemKey.length >= 4 && (itemKey.includes(key) || key.includes(itemKey)));
  });
  if (!matched) {
    return { availableOnNas: false, statusLabel: 'Noch nicht auf dem NAS' };
  }
  return {
    availableOnNas: true,
    nasMediaId: matched.id,
    nasTitle: matched.title,
    nasKind: matched.kind,
    nasPath: matched.nasPath,
    codec: matched.codec,
    year: matched.year,
    statusLabel: 'Bereits auf deinem NAS verfügbar',
  };
}

export function applyFavoriteRulesToFilmStarts(
  rawReleases: FilmStartRelease[],
  libraryItems: NasMediaItem[],
  notificationMode: FilmNotificationMode
): { releases: FilmStartRelease[]; alerts: NasNotification[] } {
  const { favorites } = readWorkingFavoritesDbState();
  const snap = toBridgeFavoritesSnapshot(favorites);
  const pinnedSet = new Set(snap.filmPinned.map(normalizeTitleKey));
  const mutedSet = new Set(snap.filmMuted.map(normalizeTitleKey));
  const newAlerts: NasNotification[] = [];
  const todayIso = getTodayLocalIsoDate();

  const dismissedSet = readDismissedBridgeAlertKeys();
  const updated = rawReleases
    .filter((rel) => isWithinFilmStartsDisplayWindow(rel.releaseDate))
    .map((rel) => {
      const key = normalizeTitleKey(rel.title);
      const isMuted = mutedSet.has(key);
      const isFav = !isMuted && pinnedSet.has(key);
      const nasMatch = matchFilmOnNas(rel.title, libraryItems);
      const isReleasedNow = rel.releaseDate.slice(0, 10) <= todayIso;

      if (
        isReleasedNow &&
        !isMuted &&
        (notificationMode === 'all' || isFav) &&
        !isBridgeAlertDismissed(buildBridgeFilmReleaseDismissKeys(rel), dismissedSet)
      ) {
        newAlerts.push({
          id: `film-alert-${rel.id}`,
          seriesTitle: rel.title,
          info: `${rel.channel} (${rel.region}) gestartet · ${rel.providerOrDistributor}`,
          provider: rel.providerOrDistributor || 'Filmstarts',
          releaseDate: rel.releaseDate,
          releaseId: rel.id,
          createdAt: new Date().toISOString(),
          read: false,
          triggerType: 'film_favorite_start',
        });
      }

      return {
        ...rel,
        isReleasedNow,
        nasMatch,
        favorite: {
          isFavorite: isFav,
          source: isFav ? ('manual' as const) : ('none' as const),
          reason: isFav
            ? 'Als Film-Favorit vorgemerkt'
            : isMuted
              ? 'Benachrichtigungen für diesen Titel stummgeschaltet'
              : 'Nicht favorisiert',
        },
      };
    })
    .sort((a, b) => {
      const aUpcoming = a.releaseDate >= todayIso;
      const bUpcoming = b.releaseDate >= todayIso;
      if (aUpcoming && !bUpcoming) return -1;
      if (!aUpcoming && bUpcoming) return 1;
      return aUpcoming
        ? a.releaseDate.localeCompare(b.releaseDate)
        : b.releaseDate.localeCompare(a.releaseDate);
    });

  const alerts = newAlerts.length > 0 ? appendUniqueNotifications(newAlerts) : readBridgeNotifications();
  return { releases: updated, alerts };
}

function applyFilmPrefsAndAlerts(
  rawReleases: FilmStartRelease[],
  libraryItems: NasMediaItem[],
  notificationMode: FilmNotificationMode
): { releases: FilmStartRelease[]; alerts: NasNotification[] } {
  return applyFavoriteRulesToFilmStarts(rawReleases, libraryItems, notificationMode);
}

export function readCachedFilmstartsBridge(
  libraryItems: NasMediaItem[],
  notificationMode: FilmNotificationMode
): FilmStartsResponse | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(BRIDGE_FILMSTARTS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<FilmStartsResponse>;
    if (!Array.isArray(parsed.releases) || parsed.releases.length === 0) return null;
    const applied = applyFilmPrefsAndAlerts(parsed.releases, libraryItems, notificationMode);
    return {
      releases: applied.releases,
      alerts: applied.alerts,
      sources: Array.isArray(parsed.sources) ? parsed.sources : [],
      lastFetchedAt: parsed.lastFetchedAt ?? null,
      fetchMethod: parsed.fetchMethod ?? 'cache',
      fetchWarning: parsed.fetchWarning ?? null,
    };
  } catch {
    return null;
  }
}

const TMDB_BRIDGE_FILM_GENRE_NAMES: Record<number, string> = {
  28: 'Action',
  12: 'Abenteuer',
  16: 'Animation',
  35: 'Komödie',
  80: 'Krimi',
  99: 'Dokumentarfilm',
  18: 'Drama',
  10751: 'Familie',
  14: 'Fantasy',
  36: 'Historie',
  27: 'Horror',
  10402: 'Musik',
  9648: 'Mystery',
  10749: 'Liebesfilm',
  878: 'Science-Fiction',
  10770: 'TV-Film',
  53: 'Thriller',
  10752: 'Kriegsfilm',
  37: 'Western',
};

export async function fetchLiveFilmstartsBridge(
  libraryItems: NasMediaItem[],
  notificationMode: FilmNotificationMode = 'favorites'
): Promise<FilmStartsResponse> {
  const minIso = getCalendarFilmMinDateIso(RELEASE_DISPLAY_LOOKBACK_DAYS);
  const maxIso = getCalendarFilmMaxDateIso(FILMSTARTS_DISPLAY_LOOKAHEAD_DAYS);

  type TmdbDiscoverFilmResp = {
    results?: Array<{
      id: number;
      title?: string;
      original_title?: string;
      overview?: string;
      release_date?: string;
      poster_path?: string | null;
      genre_ids?: number[];
      adult?: boolean;
    }>;
  };

  const dePreviewUrls = [
    'https://www.filmstarts.de/filme/vorschau/kinostarts/',
    'https://www.filmstarts.de/filme/vorschau/kinostarts/?page=2',
    'https://www.filmstarts.de/filme/vorschau/kinostarts/?page=3',
    'https://www.filmstarts.de/filme/vorschau/kinostarts/?page=4',
    'https://www.filmstarts.de/filme-vorschau/de/',
    'https://www.filmstarts.de/filme-vorschau/de/?page=2',
    'https://www.filmstarts.de/filme-vorschau/de/?page=3',
    'https://www.filmstarts.de/filme-vorschau/de/?page=4',
    'https://www.filmstarts.de/filme-vorschau/de/?page=5',
  ];

  const tmdbQueries: Array<{
    region: 'DE' | 'AT';
    channel: 'Kino' | 'Streaming';
    releaseType: string;
    page: string;
    label: string;
  }> = [
    { region: 'DE', channel: 'Kino', releaseType: '2|3', page: '1', label: 'TMDB Kinostarts (DE)' },
    { region: 'DE', channel: 'Kino', releaseType: '2|3', page: '2', label: 'TMDB Kinostarts (DE)' },
    { region: 'DE', channel: 'Kino', releaseType: '2|3', page: '3', label: 'TMDB Kinostarts (DE)' },
    { region: 'DE', channel: 'Kino', releaseType: '2|3', page: '4', label: 'TMDB Kinostarts (DE)' },
    { region: 'DE', channel: 'Kino', releaseType: '2|3', page: '5', label: 'TMDB Kinostarts (DE)' },
    { region: 'AT', channel: 'Kino', releaseType: '2|3', page: '1', label: 'TMDB Kinostarts (AT)' },
    { region: 'AT', channel: 'Kino', releaseType: '2|3', page: '2', label: 'TMDB Kinostarts (AT)' },
    { region: 'AT', channel: 'Kino', releaseType: '2|3', page: '3', label: 'TMDB Kinostarts (AT)' },
    {
      region: 'DE',
      channel: 'Streaming',
      releaseType: '4',
      page: '1',
      label: 'TMDB Digital & Streaming (DE)',
    },
    {
      region: 'DE',
      channel: 'Streaming',
      releaseType: '4',
      page: '2',
      label: 'TMDB Digital & Streaming (DE)',
    },
  ];

  const [deHtmlResults, atHtmlRes, itunesDe, itunesAt, tmdbResults] = await Promise.all([
    Promise.all(dePreviewUrls.map((u) => fetchExternalText(u, 8000))),
    fetchExternalText('https://www.uncut.at/movies/filmstarts.php', 8000),
    fetchExternalJson<ItunesRssFeed>('https://itunes.apple.com/de/rss/topmovies/limit=25/json', 7500),
    fetchExternalJson<ItunesRssFeed>('https://itunes.apple.com/at/rss/topmovies/limit=15/json', 7500),
    Promise.all(
      tmdbQueries.map(async (q) => ({
        q,
        data: await fetchDirectTmdbJson<TmdbDiscoverFilmResp>(
          '/discover/movie',
          {
            language: 'de-DE',
            region: q.region,
            'release_date.gte': minIso,
            'release_date.lte': maxIso,
            with_release_type: q.releaseType,
            sort_by: 'popularity.desc',
            include_adult: 'false',
            page: q.page,
          },
          6500
        ),
      }))
    ),
  ]);

  const byKey = new Map<string, FilmStartRelease>();
  const todayIso = getTodayLocalIsoDate();
  const sources: FilmStartsResponse['sources'] = [];

  let anyDeSourceAdded = false;
  for (const res of deHtmlResults) {
    if (!res.ok) continue;
    const deKino = parseFilmstartsHtml(res.text).filter((item) =>
      isWithinFilmStartsDisplayWindow(item.releaseDate)
    );
    if (deKino.length > 0 && !anyDeSourceAdded) {
      anyDeSourceAdded = true;
      sources.push({
        title: 'Filmstarts.de Kinostarts (DE)',
        uri: 'https://www.filmstarts.de/filme/vorschau/kinostarts/',
      });
    }
    for (const item of deKino) {
      const k = normalizeTitleKey(item.title);
      if (!k || byKey.has(k)) continue;
      byKey.set(k, {
        id: `film-de-${k.replace(/\s+/g, '-').slice(0, 32)}`,
        title: item.title,
        releaseDate: item.releaseDate,
        releaseDateDE: item.releaseDate,
        region: 'DE',
        channel: 'Kino',
        providerOrDistributor: item.director ? `Kino (Regie: ${item.director})` : 'Deutscher Kinoverleih',
        genre: item.genre,
        director: item.director,
        cast: item.cast,
        synopsis: item.synopsis,
        coverUrl: item.posterUrl,
        posterUrl: item.posterUrl,
        sourceUrl: item.sourceUrl,
        sourceLabel: 'Filmstarts.de',
        isReleasedNow: item.releaseDate <= todayIso,
        nasMatch: { availableOnNas: false, statusLabel: 'Prüfe…' },
        favorite: { isFavorite: false, source: 'none', reason: '' },
      });
    }
  }

  if (atHtmlRes.ok) {
    const atKino = parseUncutAtHtml(atHtmlRes.text).filter((item) =>
      isWithinFilmStartsDisplayWindow(item.releaseDate)
    );
    if (atKino.length > 0) {
      sources.push({ title: 'Uncut.at Filmstarts (AT)', uri: 'https://www.uncut.at/movies/filmstarts.php' });
    }
    for (const item of atKino) {
      const k = normalizeTitleKey(item.title);
      if (!k) continue;
      const existing = byKey.get(k);
      if (existing) {
        existing.region = 'DE/AT';
        existing.releaseDateAT = item.releaseDate;
        if (!existing.coverUrl && item.posterUrl) {
          existing.coverUrl = item.posterUrl;
          existing.posterUrl = item.posterUrl;
        }
      } else {
        byKey.set(k, {
          id: `film-at-${k.replace(/\s+/g, '-').slice(0, 32)}`,
          title: item.title,
          releaseDate: item.releaseDate,
          releaseDateAT: item.releaseDate,
          region: 'AT',
          channel: 'Kino',
          providerOrDistributor: 'Österreichischer Kinostart',
          genre: 'Kino & Spielfilm',
          cast: [],
          synopsis: item.synopsis,
          coverUrl: item.posterUrl,
          posterUrl: item.posterUrl,
          sourceUrl: item.sourceUrl,
          sourceLabel: 'Uncut.at',
          isReleasedNow: item.releaseDate <= todayIso,
          nasMatch: { availableOnNas: false, statusLabel: 'Prüfe…' },
          favorite: { isFavorite: false, source: 'none', reason: '' },
        });
      }
    }
  }

  const tmdbSeenLabels = new Set<string>();
  for (const { q, data } of tmdbResults) {
    const rows = data?.results ?? [];
    if (rows.length > 0 && !tmdbSeenLabels.has(q.label)) {
      tmdbSeenLabels.add(q.label);
      sources.push({
        title: q.label,
        uri: 'https://www.themoviedb.org/movie/upcoming?language=de-DE',
      });
    }
    for (const m of rows) {
      const title = (m.title || m.original_title || '').trim();
      const relDate = (m.release_date || '').trim().slice(0, 10);
      if (!title || !isWithinFilmStartsDisplayWindow(relDate)) continue;
      const k = normalizeTitleKey(title);
      if (!k) continue;
      const genres = (m.genre_ids ?? [])
        .map((gid) => TMDB_BRIDGE_FILM_GENRE_NAMES[gid])
        .filter(Boolean)
        .slice(0, 3);
      const genreText = genres.length > 0 ? genres.join(' · ') : 'Spielfilm';
      const posterUrl = m.poster_path ? `https://image.tmdb.org/t/p/w500${m.poster_path}` : undefined;
      const rawOverview = m.overview?.trim() || '';
      const synopsis = !isGenericFilmStartSynopsis(rawOverview) ? rawOverview : '';

      const existing = byKey.get(k);
      if (existing) {
        if (q.region === 'DE' && !existing.releaseDateDE) existing.releaseDateDE = relDate;
        if (q.region === 'AT' && !existing.releaseDateAT) existing.releaseDateAT = relDate;
        if (existing.region !== q.region && existing.region !== 'DE/AT') {
          existing.region = 'DE/AT';
        }
        if (existing.channel !== q.channel) {
          existing.channel = 'Kino & Streaming';
        }
        if (!existing.coverUrl && posterUrl) {
          existing.coverUrl = posterUrl;
          existing.posterUrl = posterUrl;
        }
        if (!existing.tmdbId && m.id) {
          existing.tmdbId = m.id;
        }
        const existingReal = !isGenericFilmStartSynopsis(existing.synopsis);
        const newReal = !isGenericFilmStartSynopsis(synopsis);
        if (newReal && (!existingReal || synopsis.length > existing.synopsis.length)) {
          existing.synopsis = synopsis;
        }
      } else {
        byKey.set(k, {
          id: `film-tmdb-${k.replace(/\s+/g, '-').slice(0, 32)}`,
          title,
          releaseDate: relDate,
          ...(q.region === 'DE' ? { releaseDateDE: relDate } : { releaseDateAT: relDate }),
          region: q.region,
          channel: q.channel,
          providerOrDistributor:
            q.channel === 'Streaming' ? `Digital / Streaming (${q.region})` : `Kino (${q.region})`,
          genre: genreText,
          fsk: m.adult ? 18 : 12,
          cast: [],
          synopsis,
          coverUrl: posterUrl,
          posterUrl,
          sourceUrl: `https://www.themoviedb.org/movie/${m.id}?language=de-DE`,
          sourceLabel: 'TMDB',
          tmdbId: m.id,
          isReleasedNow: relDate <= todayIso,
          nasMatch: { availableOnNas: false, statusLabel: 'Prüfe…' },
          favorite: { isFavorite: false, source: 'none', reason: '' },
        });
      }
    }
  }

  const mergeItunesEntries = (feed: ItunesRssFeed | null, region: 'DE' | 'AT', label: string) => {
    const entries = feed?.feed?.entry ?? [];
    if (entries.length > 0) {
      sources.push({ title: label, uri: `https://www.apple.com/${region.toLowerCase()}/itunes/` });
    }
    for (const entry of entries) {
      const title = entry['im:name']?.label?.trim();
      if (!title) continue;
      const k = normalizeTitleKey(title);
      const rawDate = entry['im:releaseDate']?.label?.slice(0, 10) || todayIso;
      if (!isWithinFilmStartsDisplayWindow(rawDate)) continue;
      const imgs = entry['im:image'] ?? [];
      const bestImg = upscaleArtworkUrl(imgs[imgs.length - 1]?.label);
      const genre = entry.category?.attributes?.label || 'Spielfilm';
      const rawSummary = stripHtmlTags(entry.summary?.label);
      const summary = !isGenericFilmStartSynopsis(rawSummary) ? rawSummary : '';
      const existing = byKey.get(k);
      if (existing) {
        if (existing.region !== region && existing.region !== 'DE/AT') {
          existing.region = 'DE/AT';
        }
        existing.channel = existing.channel === 'Kino' ? 'Kino & Streaming' : existing.channel;
        if (!existing.coverUrl && bestImg) {
          existing.coverUrl = bestImg;
          existing.posterUrl = bestImg;
        }
        const existingReal = !isGenericFilmStartSynopsis(existing.synopsis);
        const newReal = !isGenericFilmStartSynopsis(summary);
        if (newReal && (!existingReal || summary.length > existing.synopsis.length)) {
          existing.synopsis = summary;
        }
      } else {
        byKey.set(k, {
          id: `film-stream-${k.replace(/\s+/g, '-').slice(0, 32)}`,
          title,
          releaseDate: rawDate,
          ...(region === 'DE' ? { releaseDateDE: rawDate } : { releaseDateAT: rawDate }),
          region,
          channel: 'Streaming',
          providerOrDistributor: 'Apple TV / Digital-Premiere',
          genre,
          director: entry['im:artist']?.label?.trim(),
          cast: [],
          synopsis: summary,
          coverUrl: bestImg,
          posterUrl: bestImg,
          sourceUrl: entry.id?.label,
          sourceLabel: label,
          isReleasedNow: rawDate <= todayIso,
          nasMatch: { availableOnNas: false, statusLabel: 'Prüfe…' },
          favorite: { isFavorite: false, source: 'none', reason: '' },
        });
      }
    }
  };

  mergeItunesEntries(itunesDe, 'DE', 'iTunes Store Charts (DE)');
  mergeItunesEntries(itunesAt, 'AT', 'iTunes Store Charts (AT)');

  // Fehlende Handlungen für aktuelle/kommende Titel über iTunes DE / Wikipedia DE / Filmstarts anreichern
  const upcomingNeedsPlot = Array.from(byKey.values())
    .filter((it) => isGenericFilmStartSynopsis(it.synopsis) && it.releaseDate >= todayIso)
    .slice(0, 14);
  if (upcomingNeedsPlot.length > 0) {
    await Promise.all(
      upcomingNeedsPlot.map(async (item) => {
        try {
          const yr = Number(item.releaseDate.slice(0, 4));
          const itunesHit = await fetchItunesMovieBridgeHelper(
            item.title,
            Number.isFinite(yr) ? yr : undefined
          );
          if (itunesHit.synopsis && !isGenericFilmStartSynopsis(itunesHit.synopsis)) {
            item.synopsis = itunesHit.synopsis;
          }
          if (itunesHit.trailerVideoUrl && !item.trailerVideoUrl) {
            item.trailerVideoUrl = itunesHit.trailerVideoUrl;
            item.trailerLabel = itunesHit.trailerLabel;
          }
          if (isGenericFilmStartSynopsis(item.synopsis)) {
            const wiki = await fetchWikipediaSummaryDE(item.title, 'movie');
            if (wiki?.extract && !isGenericFilmStartSynopsis(wiki.extract)) {
              item.synopsis = wiki.extract;
            }
          }
        } catch {
          // optional
        }
      })
    );
  }

  const list = Array.from(byKey.values())
    .filter((item) => isWithinFilmStartsDisplayWindow(item.releaseDate))
    .sort((a, b) => {
      const aUpcoming = a.releaseDate >= todayIso;
      const bUpcoming = b.releaseDate >= todayIso;
      if (aUpcoming && !bUpcoming) return -1;
      if (!aUpcoming && bUpcoming) return 1;
      return aUpcoming
        ? a.releaseDate.localeCompare(b.releaseDate)
        : b.releaseDate.localeCompare(a.releaseDate);
    });

  if (list.length === 0) {
    const cached = readCachedFilmstartsBridge(libraryItems, notificationMode);
    if (cached) {
      return {
        ...cached,
        fetchMethod: 'cache',
        fetchWarning:
          'Keine direkte Internetverbindung zu den Filmportalen — zeige zuletzt gespeicherte Filmstarts.',
      };
    }
    return {
      releases: [],
      alerts: readBridgeNotifications(),
      sources: [],
      lastFetchedAt: null,
      fetchMethod: 'live-web',
      fetchWarning:
        'Filmstarts konnten aktuell nicht aus dem Internet geladen werden (Internetzugriff/WLAN prüfen).',
    };
  }

  const applied = applyFilmPrefsAndAlerts(list, libraryItems, notificationMode);
  const response: FilmStartsResponse = {
    releases: applied.releases,
    alerts: applied.alerts,
    sources,
    lastFetchedAt: new Date().toISOString(),
    fetchMethod: 'live-web',
    fetchWarning: null,
  };

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(BRIDGE_FILMSTARTS_CACHE_KEY, JSON.stringify(response));
    } catch {
      // ignore
    }
  }
  return response;
}

export function toggleFilmFavoriteBridge(
  filmTitle: string,
  action: 'pin' | 'unpin' | 'mute',
  libraryItems: NasMediaItem[],
  notificationMode: FilmNotificationMode
): FilmStartsResponse {
  const key = normalizeTitleKey(filmTitle);
  const { resolvedUser, localDb, favorites } = readWorkingFavoritesDbState();
  const ts = monotonicUpdatedAtIso(undefined, favorites.updatedAt);
  const filmPinned = { ...favorites.filmPinned };
  const filmMuted = { ...favorites.filmMuted };
  const filmUnpinned = { ...favorites.filmUnpinned };

  if (action === 'pin') {
    filmPinned[key] = ts;
    delete filmMuted[key];
    delete filmUnpinned[key];
  } else if (action === 'unpin') {
    filmUnpinned[key] = ts;
    delete filmPinned[key];
  } else if (action === 'mute') {
    filmMuted[key] = ts;
    delete filmPinned[key];
    delete filmUnpinned[key];
  }

  commitWorkingFavoritesDbState(resolvedUser, localDb, {
    ...favorites,
    filmPinned,
    filmMuted,
    filmUnpinned,
    updatedAt: ts,
  });

  const cached = readCachedFilmstartsBridge(libraryItems, notificationMode);
  if (cached) {
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(BRIDGE_FILMSTARTS_CACHE_KEY, JSON.stringify(cached));
      } catch {
        // ignore
      }
    }
    return cached;
  }
  return {
    releases: [],
    alerts: readBridgeNotifications(),
    sources: [],
    lastFetchedAt: null,
    fetchMethod: 'cache',
  };
}

export function simulateFilmReleaseBridge(
  filmId: string,
  libraryItems: NasMediaItem[],
  notificationMode: FilmNotificationMode
): FilmStartsResponse | null {
  const cached = readCachedFilmstartsBridge(libraryItems, notificationMode);
  if (!cached) return null;
  const target = cached.releases.find((r) => r.id === filmId);
  if (!target) return cached;

  const updatedReleases = cached.releases.map((r) =>
    r.id === filmId ? { ...r, isReleasedNow: true } : r
  );
  clearDismissedBridgeAlertKeys(buildBridgeFilmReleaseDismissKeys(target));
  const alert: NasNotification = {
    id: `film-sim-${filmId}-${Date.now()}`,
    seriesTitle: target.title,
    info: `Kinostart / Release jetzt verfügbar: ${target.channel} (${target.region})`,
    provider: target.providerOrDistributor,
    releaseDate: target.releaseDate,
    releaseId: target.id,
    createdAt: new Date().toISOString(),
    read: false,
    triggerType: 'film_favorite_start',
  };
  const alerts = appendUniqueNotifications([alert]);
  const next: FilmStartsResponse = {
    ...cached,
    releases: updatedReleases,
    alerts,
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(BRIDGE_FILMSTARTS_CACHE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }
  return next;
}

// ============================================================================
// SERIENKALENDER & ONLINE-SERIENSUCHE (TVMaze + iTunes Store DE)
// ============================================================================

interface TvMazeShow {
  id: number;
  name?: string;
  genres?: string[];
  status?: string;
  premiered?: string;
  summary?: string;
  image?: { medium?: string; original?: string };
  network?: { name?: string; country?: { name?: string; code?: string } };
  webChannel?: { name?: string; country?: { name?: string; code?: string } };
  _embedded?: {
    cast?: Array<{ person?: { name?: string } }>;
    nextepisode?: {
      season?: number;
      number?: number;
      name?: string;
      airdate?: string;
      summary?: string;
    };
    previousepisode?: {
      season?: number;
      number?: number;
      name?: string;
      airdate?: string;
      summary?: string;
    };
  };
}

interface TvMazeEpisodeSchedule {
  id: number;
  name?: string;
  season?: number;
  number?: number;
  airdate?: string;
  summary?: string;
  show?: TvMazeShow;
  _embedded?: { show?: TvMazeShow };
}

function mapTvMazeStatus(status?: string): SeriesProductionStatus {
  const s = (status || '').toLowerCase();
  if (s === 'ended') return 'ended';
  if (s.includes('cancel')) return 'canceled';
  return 'returning';
}

export function readManualSeriesBridge(username?: string | null): CalendarRelease[] {
  if (typeof window === 'undefined') return [];
  const resolvedUser = resolveCanonicalUsername(username, readActiveSyncUsername());
  const localDb = readLocalUserCanonicalDb(resolvedUser);
  if (localDb && localDb.revision > 0) {
    return localDb.favorites.manualSeries;
  }
  try {
    const raw =
      window.localStorage.getItem(getScopedFavoriteStorageKey(BRIDGE_SERIES_MANUAL_KEY, resolvedUser)) ??
      (!username ? window.localStorage.getItem(BRIDGE_SERIES_MANUAL_KEY) : null);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CalendarRelease[]) : [];
  } catch {
    return [];
  }
}

function saveManualSeriesBridge(list: CalendarRelease[], username?: string | null): void {
  if (typeof window === 'undefined') return;
  const resolvedUser = resolveCanonicalUsername(username, readActiveSyncUsername());
  try {
    const serialized = JSON.stringify(list);
    window.localStorage.setItem(
      getScopedFavoriteStorageKey(BRIDGE_SERIES_MANUAL_KEY, resolvedUser),
      serialized
    );
    window.localStorage.setItem(BRIDGE_SERIES_MANUAL_KEY, serialized);
  } catch {
    // ignore
  }
}

function matchSeriesOnNas(seriesTitle: string, libraryItems: NasMediaItem[]): CalendarRelease['nasMatch'] {
  const key = normalizeTitleKey(seriesTitle);
  const matches = libraryItems.filter((item) => {
    if (item.kind !== 'series') return false;
    const ik = normalizeTitleKey(cleanMediaTitleForLookup(item.title).query);
    return ik === key || (ik.length >= 4 && (ik.includes(key) || key.includes(ik)));
  });
  if (matches.length === 0) {
    return {
      matched: false,
      availableOnNas: false,
      seriesOnNas: false,
      seasonOnNas: false,
      episodeOnNas: false,
      availableSeasonsOnNas: [],
      seasonEpisodesOnNasCount: 0,
      episodesWatchedOnNas: 0,
      statusLabel: 'Nicht auf dem NAS',
    };
  }
  const first = matches[0];
  return {
    matched: true,
    availableOnNas: true,
    seriesOnNas: true,
    seasonOnNas: true,
    episodeOnNas: false,
    availableSeasonsOnNas: [1],
    seasonEpisodesOnNasCount: matches.length,
    nasMediaId: first.id,
    nasTitle: first.title,
    nasPath: first.nasPath,
    codec: first.codec,
    episodesWatchedOnNas: first.episodesWatchedCount ?? 0,
    statusLabel: `${matches.length} Datei(en) bereits auf deinem NAS`,
  };
}

const DEFAULT_CALENDAR_SCOPES: CalendarNotificationSettings = {
  seriesStartsScope: 'favorites',
  newEpisodesScope: 'favorites',
};

function normalizeCalendarScopes(
  modeOrSettings?: CalendarNotificationSettings | CalendarNotificationMode
): CalendarNotificationSettings {
  if (!modeOrSettings) return DEFAULT_CALENDAR_SCOPES;
  if (typeof modeOrSettings === 'string') {
    return resolveCalendarNotificationSettings({ calendarNotificationMode: modeOrSettings });
  }
  return {
    seriesStartsScope: modeOrSettings.seriesStartsScope === 'all' ? 'all' : 'favorites',
    newEpisodesScope: modeOrSettings.newEpisodesScope === 'all' ? 'all' : 'favorites',
  };
}

export function applyFavoriteRulesToCalendarReleases(
  rawReleases: CalendarRelease[],
  libraryItems: NasMediaItem[],
  modeOrSettings: CalendarNotificationSettings | CalendarNotificationMode
): { releases: CalendarRelease[]; alerts: NasNotification[] } {
  const scopes = normalizeCalendarScopes(modeOrSettings);
  const { favorites } = readWorkingFavoritesDbState();
  const snap = toBridgeFavoritesSnapshot(favorites);
  const pinnedSet = new Set(snap.seriesPinned.map(normalizeTitleKey));
  const mutedSet = new Set(snap.seriesMuted.map(normalizeTitleKey));
  const newAlerts: NasNotification[] = [];
  const todayIso = getTodayLocalIsoDate();

  const manualById = new Map<string, CalendarRelease>();
  for (const m of snap.manualSeries) {
    if (m?.id) manualById.set(m.id, m);
  }
  const combinedRaw = new Map<string, CalendarRelease>();
  for (const m of manualById.values()) {
    combinedRaw.set(m.id, m);
  }
  for (const rel of rawReleases) {
    if (!rel?.id) continue;
    if (favorites.manualSeriesDeletedIds[rel.id]) continue;
    if (!combinedRaw.has(rel.id)) {
      combinedRaw.set(rel.id, rel);
    }
  }

  const dismissedSet = readDismissedBridgeAlertKeys();
  const updated = Array.from(combinedRaw.values())
    .filter((rel) => isWithinReleaseDisplayWindow(rel.releaseDate))
    .map((rel) => {
      const key = normalizeTitleKey(rel.seriesTitle);
      const nasMatch = matchSeriesOnNas(rel.seriesTitle, libraryItems);
      const isMuted = mutedSet.has(key);
      const isManualFav = pinnedSet.has(key);
      const isAutoFav = !isManualFav && nasMatch.availableOnNas;
      const isFav = !isMuted && (isManualFav || isAutoFav);
      const isAvailableNow = rel.releaseDate.slice(0, 10) <= todayIso;

      const isSeriesOrSeasonStart = Boolean(rel.isSeasonPremiere || rel.episodeNumber <= 1);
      const isNewSeries = rel.seasonNumber === 1 && rel.episodeNumber <= 1;
      const activeScope = isSeriesOrSeasonStart ? scopes.seriesStartsScope : scopes.newEpisodesScope;
      const modeMatchesScope = activeScope === 'all' ? true : isFav;

      if (
        isAvailableNow &&
        !isMuted &&
        modeMatchesScope &&
        !isBridgeAlertDismissed(buildBridgeCalendarReleaseDismissKeys(rel), dismissedSet)
      ) {
        newAlerts.push({
          id: `series-alert-${rel.id}`,
          seriesTitle: rel.seriesTitle,
          info: isNewSeries
            ? `Neue Serie · S${String(rel.seasonNumber).padStart(2, '0')}E${String(rel.episodeNumber).padStart(2, '0')} · ${rel.episodeTitle}`
            : isSeriesOrSeasonStart
              ? `Staffelstart · S${String(rel.seasonNumber).padStart(2, '0')}E${String(rel.episodeNumber).padStart(2, '0')} · ${rel.episodeTitle}`
              : `Neue Folge · S${String(rel.seasonNumber).padStart(2, '0')}E${String(rel.episodeNumber).padStart(2, '0')} · ${rel.episodeTitle}`,
          provider: rel.provider,
          releaseDate: rel.releaseDate,
          releaseId: rel.id,
          createdAt: new Date().toISOString(),
          read: false,
          triggerType: isManualFav ? 'manual_favorite' : 'auto_favorite',
        });
      }

      return {
        ...rel,
        isAvailableNow,
        nasMatch,
        favorite: {
          isFavorite: isFav,
          source: isManualFav ? ('manual' as const) : isAutoFav ? ('auto' as const) : ('none' as const),
          reason: isMuted
            ? 'Benachrichtigungen deaktiviert'
            : isManualFav
              ? 'Manuell als Serien-Favorit markiert'
              : isAutoFav
                ? 'Automatisch favorisiert (Serie auf NAS vorhanden)'
                : 'Nicht favorisiert',
        },
      };
    })
    .sort((a, b) => {
      const aUpcoming = a.releaseDate >= todayIso;
      const bUpcoming = b.releaseDate >= todayIso;
      if (aUpcoming && !bUpcoming) return -1;
      if (!aUpcoming && bUpcoming) return 1;
      return aUpcoming
        ? a.releaseDate.localeCompare(b.releaseDate)
        : b.releaseDate.localeCompare(a.releaseDate);
    });

  const alerts = newAlerts.length > 0 ? appendUniqueNotifications(newAlerts) : readBridgeNotifications();
  return { releases: updated, alerts };
}

function applySeriesPrefsAndAlerts(
  rawReleases: CalendarRelease[],
  libraryItems: NasMediaItem[],
  modeOrSettings: CalendarNotificationSettings | CalendarNotificationMode
): { releases: CalendarRelease[]; alerts: NasNotification[] } {
  return applyFavoriteRulesToCalendarReleases(rawReleases, libraryItems, modeOrSettings);
}

export function readCachedSeriesCalendarBridge(
  libraryItems: NasMediaItem[],
  modeOrSettings: CalendarNotificationSettings | CalendarNotificationMode = DEFAULT_CALENDAR_SCOPES
): SeriesCalendarResponse {
  const manual = readManualSeriesBridge();
  let cachedList: CalendarRelease[] = [];
  let lastFetchedAt: string | null = null;
  let sources: FilmGroundSource[] = [];
  let fetchMethod: SeriesCalendarResponse['fetchMethod'] = 'cache';
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(BRIDGE_SERIES_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as
          | CalendarRelease[]
          | {
              releases?: CalendarRelease[];
              lastFetchedAt?: string | null;
              sources?: FilmGroundSource[];
              fetchMethod?: SeriesCalendarResponse['fetchMethod'];
            };
        if (Array.isArray(parsed)) {
          cachedList = parsed;
        } else if (parsed && Array.isArray(parsed.releases)) {
          cachedList = parsed.releases;
          lastFetchedAt = parsed.lastFetchedAt ?? null;
          sources = Array.isArray(parsed.sources) ? parsed.sources : [];
          fetchMethod = parsed.fetchMethod ?? 'cache';
        }
      }
    } catch {
      // ignore
    }
  }
  const merged = new Map<string, CalendarRelease>();
  for (const item of [...manual, ...cachedList]) {
    if (item?.id && !merged.has(item.id)) merged.set(item.id, item);
  }
  const applied = applySeriesPrefsAndAlerts(
    Array.from(merged.values()),
    libraryItems,
    modeOrSettings
  );
  return {
    ...applied,
    sources,
    lastFetchedAt,
    fetchMethod,
    fetchWarning: null,
  };
}

export async function fetchLiveSeriesCalendarBridge(
  libraryItems: NasMediaItem[],
  modeOrSettings: CalendarNotificationSettings | CalendarNotificationMode = DEFAULT_CALENDAR_SCOPES
): Promise<SeriesCalendarResponse> {
  const todayDate = new Date();
  const todayIso = todayDate.toISOString().slice(0, 10);
  const dateOffsets = Array.from({ length: SERIES_CALENDAR_FETCH_DAYS }, (_, offset) => offset).map(
    (offset) => {
      const d = new Date(todayDate.getTime() + offset * 24 * 60 * 60 * 1000);
      return d.toISOString().slice(0, 10);
    }
  );

  const scheduleResults = await Promise.all(
    dateOffsets.flatMap((isoDate) => [
      fetchExternalJson<TvMazeEpisodeSchedule[]>(
        `https://api.tvmaze.com/schedule?country=DE&date=${isoDate}`,
        8000
      ),
      fetchExternalJson<TvMazeEpisodeSchedule[]>(
        `https://api.tvmaze.com/schedule/web?country=DE&date=${isoDate}`,
        8000
      ),
    ])
  );

  // Globale Streaming-Neustarts (Netflix, Prime Video, Disney+, Apple TV+, Paramount+, Crunchyroll) für heute prüfen
  const globalWebToday = await fetchExternalJson<TvMazeEpisodeSchedule[]>(
    `https://api.tvmaze.com/schedule/web?date=${todayIso}`,
    8000
  );

  const byKey = new Map<string, CalendarRelease>();
  for (const m of readManualSeriesBridge()) {
    byKey.set(m.id, m);
  }

  const deEntries = scheduleResults.flatMap((arr) => arr ?? []);
  const globalStreamingRegex =
    /netflix|amazon|prime video|disney\+|apple tv\+|paramount\+|crunchyroll|sky|hbo|max|discovery\+/i;
  const globalEntries = (globalWebToday ?? []).filter((ep) => {
    const show = ep.show ?? ep._embedded?.show;
    const wc = show?.webChannel?.name || '';
    return globalStreamingRegex.test(wc);
  });

  const allEntries = [...deEntries, ...globalEntries];
  for (const ep of allEntries) {
    const show = ep.show ?? ep._embedded?.show;
    const title = show?.name?.trim();
    if (!title) continue;
    const seasonNumber = Math.max(1, Number(ep.season ?? 1));
    const episodeNumber = Math.max(1, Number(ep.number ?? 1));
    const releaseDate = (ep.airdate || todayIso).slice(0, 10);
    if (!isWithinReleaseDisplayWindow(releaseDate)) continue;
    const id = `tvmaze-${show?.id ?? normalizeTitleKey(title)}-s${seasonNumber}e${episodeNumber}`;
    if (byKey.has(id)) continue;

    const isWeb = Boolean(show?.webChannel?.name);
    const netName = show?.webChannel?.name || show?.network?.name || '';
    const provider = mapNetworkToProviderDE(netName, isWeb);
    const genre = show?.genres && show.genres.length > 0 ? show.genres.slice(0, 2).join(', ') : 'Serie';
    const synopsis =
      stripHtmlTags(ep.summary) ||
      stripHtmlTags(show?.summary) ||
      `${title} — Staffel ${seasonNumber}, Folge ${episodeNumber} (${provider}).`;

    byKey.set(id, {
      id,
      tmdbId: Number(show?.id ?? 0),
      seriesTitle: title,
      seasonNumber,
      episodeNumber,
      episodeTitle: ep.name?.trim() || `Folge ${episodeNumber}`,
      releaseDate,
      region: 'DE',
      provider,
      genre,
      coverUrl: upscaleArtworkUrl(show?.image?.original || show?.image?.medium),
      synopsis,
      cast: [],
      isSeasonPremiere: episodeNumber === 1,
      isAvailableNow: releaseDate <= todayIso,
      fsk: 12,
      seriesStatus: mapTvMazeStatus(show?.status),
      seriesStatusDetail: show?.status || undefined,
      nasMatch: {
        matched: false,
        availableOnNas: false,
        seriesOnNas: false,
        seasonOnNas: false,
        episodeOnNas: false,
        availableSeasonsOnNas: [],
        seasonEpisodesOnNasCount: 0,
        episodesWatchedOnNas: 0,
        statusLabel: 'Nicht auf dem NAS',
      },
      favorite: { isFavorite: false, source: 'none', reason: '' },
    });
    if (byKey.size >= 900) break;
  }

  // NAS-Serien zusätzlich bei TVMaze abgleichen
  const nasSeriesTitles = Array.from(
    new Set(
      libraryItems
        .filter((i) => i.kind === 'series')
        .map((i) => cleanMediaTitleForLookup(i.title).query)
        .filter((t) => t.length >= 2)
    )
  ).slice(0, 16);

  await Promise.allSettled(
    nasSeriesTitles.map(async (seriesName) => {
      const hit = await fetchExternalJson<TvMazeShow>(
        `https://api.tvmaze.com/singlesearch/shows?q=${encodeURIComponent(seriesName)}&embed[]=nextepisode&embed[]=previousepisode`,
        6000
      );
      if (!hit?.name) return;
      const nextEp = hit._embedded?.nextepisode;
      const prevEp = hit._embedded?.previousepisode;
      const chosenEp =
        nextEp?.airdate && isWithinReleaseDisplayWindow(nextEp.airdate)
          ? nextEp
          : prevEp?.airdate && isWithinReleaseDisplayWindow(prevEp.airdate)
            ? prevEp
            : null;
      const candidateReleaseDate = (
        chosenEp?.airdate ||
        (hit.premiered && isWithinReleaseDisplayWindow(hit.premiered) ? hit.premiered : '')
      ).slice(0, 10);
      if (!isWithinReleaseDisplayWindow(candidateReleaseDate)) return;

      const seasonNumber = Math.max(1, Number(chosenEp?.season ?? 1));
      const episodeNumber = Math.max(1, Number(chosenEp?.number ?? 1));
      const id = chosenEp
        ? `tvmaze-nas-${hit.id}-s${seasonNumber}e${episodeNumber}`
        : `tvmaze-nas-${hit.id}`;
      if (byKey.has(id)) return;
      const isWeb = Boolean(hit.webChannel?.name);
      const netName = hit.webChannel?.name || hit.network?.name || '';
      const provider = mapNetworkToProviderDE(netName, isWeb);
      const episodeTitle =
        chosenEp?.name?.trim() || (chosenEp ? `Folge ${episodeNumber}` : 'Serienstart (DE)');
      byKey.set(id, {
        id,
        tmdbId: hit.id,
        seriesTitle: hit.name,
        seasonNumber,
        episodeNumber,
        episodeTitle,
        releaseDate: candidateReleaseDate,
        region: 'DE',
        provider,
        genre: hit.genres?.slice(0, 2).join(', ') || 'Serie',
        coverUrl: upscaleArtworkUrl(hit.image?.original || hit.image?.medium),
        synopsis:
          stripHtmlTags(chosenEp?.summary) ||
          stripHtmlTags(hit.summary) ||
          `${hit.name} auf deinem NAS.`,
        cast: [],
        isSeasonPremiere: episodeNumber === 1,
        isAvailableNow: candidateReleaseDate <= todayIso,
        fsk: 12,
        seriesStatus: mapTvMazeStatus(hit.status),
        nasMatch: {
          matched: true,
          availableOnNas: true,
          seriesOnNas: true,
          seasonOnNas: true,
          episodeOnNas: false,
          availableSeasonsOnNas: [1],
          seasonEpisodesOnNasCount: 1,
          episodesWatchedOnNas: 0,
          statusLabel: 'Auf dem NAS vorhanden',
        },
        favorite: { isFavorite: true, source: 'auto', reason: 'Serie auf dem NAS' },
      });
    })
  );

  const rawList = Array.from(byKey.values())
    .filter((item) => isWithinReleaseDisplayWindow(item.releaseDate))
    .sort((a, b) => {
      const aUpcoming = a.releaseDate >= todayIso;
      const bUpcoming = b.releaseDate >= todayIso;
      if (aUpcoming && !bUpcoming) return -1;
      if (!aUpcoming && bUpcoming) return 1;
      return aUpcoming
        ? a.releaseDate.localeCompare(b.releaseDate)
        : b.releaseDate.localeCompare(a.releaseDate);
    });
  const sources: FilmGroundSource[] = [
    {
      title: 'TVMaze Deutschland TV-Programm (Free-TV & Pay-TV)',
      uri: `https://api.tvmaze.com/schedule?country=DE&date=${todayIso}`,
    },
    {
      title: 'TVMaze Streaming & Mediatheken (DE)',
      uri: `https://api.tvmaze.com/schedule/web?country=DE&date=${todayIso}`,
    },
  ];
  const lastFetchedAt = new Date().toISOString();

  if (rawList.length > 0 && typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(
        BRIDGE_SERIES_CACHE_KEY,
        JSON.stringify({
          releases: rawList,
          sources,
          lastFetchedAt,
          fetchMethod: 'live-web',
        })
      );
    } catch {
      // ignore
    }
  }
  if (rawList.length === 0) {
    const cached = readCachedSeriesCalendarBridge(libraryItems, modeOrSettings);
    return {
      ...cached,
      fetchWarning:
        'Serienkalender konnte aktuell nicht aus dem Internet geladen werden (Internetzugriff prüfen).',
    };
  }
  const applied = applySeriesPrefsAndAlerts(rawList, libraryItems, modeOrSettings);
  return {
    ...applied,
    sources,
    lastFetchedAt,
    fetchMethod: 'live-web',
    fetchWarning: null,
  };
}

export async function searchSeriesOnlineBridge(query: string): Promise<SeriesLookupCandidate[]> {
  const clean = query.trim();
  if (!clean) return [];

  interface TvMazeSearchHit {
    score?: number;
    show?: TvMazeShow;
  }
  interface ItunesSearchResp {
    results?: Array<{
      collectionId?: number;
      collectionName?: string;
      artistName?: string;
      primaryGenreName?: string;
      releaseDate?: string;
      artworkUrl100?: string;
      longDescription?: string;
      shortDescription?: string;
    }>;
  }

  const [tmdbRes, tvmazeHits, itunesResp, wikiDe] = await Promise.all([
    fetchBackendMetadataSearch(clean, 'series'),
    fetchExternalJson<TvMazeSearchHit[]>(
      `https://api.tvmaze.com/search/shows?q=${encodeURIComponent(clean)}`,
      7000
    ),
    fetchExternalJson<ItunesSearchResp>(
      `https://itunes.apple.com/search?term=${encodeURIComponent(clean)}&country=de&entity=tvSeason&limit=8`,
      7000
    ),
    fetchWikipediaSummaryDE(clean, 'series'),
  ]);

  const candidates: SeriesLookupCandidate[] = [];
  const seen = new Set<string>();
  const todayIso = new Date().toISOString().slice(0, 10);

  for (const cand of tmdbRes.candidates) {
    const key = normalizeTitleKey(cand.title);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    if (cand.originalTitle) seen.add(normalizeTitleKey(cand.originalTitle));
    candidates.push({
      id: cand.id,
      title: cand.title,
      year: cand.year,
      season: 1,
      episode: 1,
      episodeTitle: 'Neue Folge / Serienstart',
      releaseDate: (cand.releaseDate || todayIso).slice(0, 10),
      provider: mapNetworkToProviderDE(cand.studio, true),
      networkLabel: cand.studio || 'TMDB (DE)',
      genre: cand.genre || 'Serie',
      synopsis: cand.synopsis,
      cast: cand.cast ?? [],
      coverUrl: cand.coverUrl,
      seriesStatus: cand.seriesStatus ?? 'returning',
      fsk: cand.fsk ?? 12,
      sourceLabel: cand.sourceLabel,
    });
  }

  for (const item of itunesResp?.results ?? []) {
    const rawName = (item.collectionName || item.artistName || '').replace(/,\s*Staffel\s*\d+/i, '').trim();
    if (!rawName) continue;
    const key = normalizeTitleKey(rawName);
    if (seen.has(key)) continue;
    seen.add(key);
    const yearNum = item.releaseDate ? Number(item.releaseDate.slice(0, 4)) : undefined;
    candidates.push({
      id: `itunes-tv-${item.collectionId ?? key}`,
      title: rawName,
      year: Number.isFinite(yearNum) ? yearNum : undefined,
      season: 1,
      episode: 1,
      episodeTitle: item.collectionName || 'Staffel 1',
      releaseDate: (item.releaseDate || todayIso).slice(0, 10),
      provider: 'Apple TV+',
      networkLabel: 'iTunes DE',
      genre: item.primaryGenreName || 'Serie',
      synopsis:
        stripHtmlTags(item.longDescription || item.shortDescription) ||
        wikiDe?.extract ||
        `${rawName} im Apple TV / iTunes Katalog.`,
      cast: [],
      coverUrl: upscaleArtworkUrl(item.artworkUrl100),
      seriesStatus: 'returning',
      fsk: 12,
      sourceLabel: 'Apple TV / iTunes DE',
    });
  }

  for (const hit of tvmazeHits ?? []) {
    const show = hit.show;
    if (!show?.name) continue;
    const key = normalizeTitleKey(show.name);
    if (seen.has(key)) continue;
    seen.add(key);
    const isTopHit = hit === tvmazeHits?.[0];
    const germanTitle =
      isTopHit && wikiDe?.title && normalizeTitleKey(wikiDe.title).length >= 2
        ? wikiDe.title
        : show.name;
    if (germanTitle !== show.name) seen.add(normalizeTitleKey(germanTitle));
    const isWeb = Boolean(show.webChannel?.name);
    const netName = show.webChannel?.name || show.network?.name || 'Streaming / TV';
    const yearNum = show.premiered ? Number(show.premiered.slice(0, 4)) : undefined;
    candidates.push({
      id: `tvmaze-${show.id}`,
      title: germanTitle,
      year: Number.isFinite(yearNum) ? yearNum : undefined,
      season: 1,
      episode: 1,
      episodeTitle: 'Neue Folge / Serienstart',
      releaseDate: (show.premiered || todayIso).slice(0, 10),
      provider: mapNetworkToProviderDE(netName, isWeb),
      networkLabel: netName,
      genre: show.genres?.slice(0, 2).join(', ') || 'Serie',
      synopsis:
        (isTopHit && wikiDe?.extract) ||
        stripHtmlTags(show.summary) ||
        `${germanTitle} (${netName}).`,
      cast: [],
      coverUrl: upscaleArtworkUrl(show.image?.original || show.image?.medium),
      seriesStatus: mapTvMazeStatus(show.status),
      fsk: 12,
      sourceLabel: isTopHit && wikiDe?.extract ? 'TVMaze + Wikipedia DE' : 'TVMaze Live',
    });
  }

  return candidates.slice(0, 15);
}

export function addManualSeriesBridge(
  input: {
    title: string;
    season?: number;
    episode?: number;
    episodeTitle?: string;
    releaseDate?: string;
    provider?: StreamingProviderDE;
    genre?: string;
    synopsis?: string;
    cast?: string[];
    coverUrl?: string;
    pinAsFavorite: boolean;
    seriesStatus?: SeriesProductionStatus;
    fsk?: FskLevel;
  },
  libraryItems: NasMediaItem[],
  modeOrSettings: CalendarNotificationSettings | CalendarNotificationMode
): { releases: CalendarRelease[]; alerts: NasNotification[] } {
  const cleanTitle = input.title.trim();
  const id = `manual-${Date.now()}-${normalizeTitleKey(cleanTitle).replace(/\s+/g, '-').slice(0, 20)}`;
  const todayIso = new Date().toISOString().slice(0, 10);
  const releaseDate = (input.releaseDate || todayIso).slice(0, 10);

  const entry: CalendarRelease = {
    id,
    tmdbId: 0,
    seriesTitle: cleanTitle,
    seasonNumber: input.season ?? 1,
    episodeNumber: input.episode ?? 1,
    episodeTitle: input.episodeTitle?.trim() || 'Neue Folge',
    releaseDate,
    region: 'DE',
    provider: input.provider || 'Netflix',
    genre: input.genre || 'Serie',
    coverUrl: input.coverUrl,
    synopsis: input.synopsis || `${cleanTitle} — manuell zum Serienkalender hinzugefügt.`,
    cast: input.cast ?? [],
    isSeasonPremiere: (input.episode ?? 1) === 1,
    isAvailableNow: releaseDate <= todayIso,
    fsk: input.fsk ?? 12,
    seriesStatus: input.seriesStatus ?? 'returning',
    nasMatch: matchSeriesOnNas(cleanTitle, libraryItems),
    favorite: {
      isFavorite: input.pinAsFavorite,
      source: input.pinAsFavorite ? 'manual' : 'none',
      reason: input.pinAsFavorite ? 'Manuell favorisiert' : 'Nicht favorisiert',
    },
  };

  const { resolvedUser, localDb, favorites } = readWorkingFavoritesDbState();
  const ts = monotonicUpdatedAtIso(undefined, favorites.updatedAt);
  const seriesPinned = { ...favorites.seriesPinned };
  const seriesMuted = { ...favorites.seriesMuted };
  const seriesAuto = { ...favorites.seriesAuto };
  const manualSeriesDeletedIds = { ...favorites.manualSeriesDeletedIds };
  delete manualSeriesDeletedIds[id];

  if (input.pinAsFavorite) {
    const key = normalizeTitleKey(cleanTitle);
    if (key) {
      seriesPinned[key] = ts;
      delete seriesMuted[key];
      delete seriesAuto[key];
    }
  }

  commitWorkingFavoritesDbState(resolvedUser, localDb, {
    ...favorites,
    seriesPinned,
    seriesMuted,
    seriesAuto,
    manualSeries: [entry, ...favorites.manualSeries.filter((r) => r.id !== id)],
    manualSeriesDeletedIds,
    updatedAt: ts,
  });
  return readCachedSeriesCalendarBridge(libraryItems, modeOrSettings);
}

export function deleteManualSeriesBridge(
  releaseId: string,
  libraryItems: NasMediaItem[],
  modeOrSettings: CalendarNotificationSettings | CalendarNotificationMode
): { releases: CalendarRelease[]; alerts: NasNotification[] } {
  const { resolvedUser, localDb, favorites } = readWorkingFavoritesDbState();
  const ts = monotonicUpdatedAtIso(undefined, favorites.updatedAt);
  commitWorkingFavoritesDbState(resolvedUser, localDb, {
    ...favorites,
    manualSeries: favorites.manualSeries.filter((r) => r.id !== releaseId),
    manualSeriesDeletedIds: {
      ...favorites.manualSeriesDeletedIds,
      [releaseId]: ts,
    },
    updatedAt: ts,
  });
  return readCachedSeriesCalendarBridge(libraryItems, modeOrSettings);
}

export function toggleSeriesFavoriteBridge(
  seriesTitle: string,
  action: 'pin' | 'mute' | 'auto',
  libraryItems: NasMediaItem[],
  modeOrSettings: CalendarNotificationSettings | CalendarNotificationMode
): { releases: CalendarRelease[]; alerts: NasNotification[] } {
  const key = normalizeTitleKey(seriesTitle);
  const { resolvedUser, localDb, favorites } = readWorkingFavoritesDbState();
  const ts = monotonicUpdatedAtIso(undefined, favorites.updatedAt);
  const seriesPinned = { ...favorites.seriesPinned };
  const seriesMuted = { ...favorites.seriesMuted };
  const seriesAuto = { ...favorites.seriesAuto };

  if (action === 'pin') {
    seriesPinned[key] = ts;
    delete seriesMuted[key];
    delete seriesAuto[key];
  } else if (action === 'mute') {
    seriesMuted[key] = ts;
    delete seriesPinned[key];
    delete seriesAuto[key];
  } else {
    seriesAuto[key] = ts;
    delete seriesPinned[key];
    delete seriesMuted[key];
  }

  commitWorkingFavoritesDbState(resolvedUser, localDb, {
    ...favorites,
    seriesPinned,
    seriesMuted,
    seriesAuto,
    updatedAt: ts,
  });
  return readCachedSeriesCalendarBridge(libraryItems, modeOrSettings);
}

export function readBridgeFavoritesSnapshot(): BridgeSyncedFavoritesSnapshot {
  const { favorites } = readWorkingFavoritesDbState();
  return toBridgeFavoritesSnapshot(favorites);
}

export function mergeBridgeFavoritesSnapshot(
  remote: Partial<BridgeSyncedFavoritesSnapshot> | null | undefined,
  libraryItems: NasMediaItem[],
  modeOrSettings: CalendarNotificationSettings | CalendarNotificationMode,
  filmNotificationMode: FilmNotificationMode
): {
  applied: boolean;
  calendar: { releases: CalendarRelease[]; alerts: NasNotification[] };
  filmStarts: FilmStartsResponse | null;
} {
  if (!remote || typeof remote !== 'object') {
    return {
      applied: false,
      calendar: readCachedSeriesCalendarBridge(libraryItems, modeOrSettings),
      filmStarts: readCachedFilmstartsBridge(libraryItems, filmNotificationMode),
    };
  }
  const { resolvedUser, localDb, favorites } = readWorkingFavoritesDbState();
  const remoteNorm = normalizeFavoritesDbState(
    remote,
    typeof remote.updatedAt === 'string' ? remote.updatedAt : ''
  );
  const remoteTsMs = remoteNorm.updatedAt ? Date.parse(remoteNorm.updatedAt) : NaN;
  const localTsMs = favorites.updatedAt ? Date.parse(favorites.updatedAt) : NaN;

  const hasRemoteContent =
    Object.keys(remoteNorm.seriesPinned).length > 0 ||
    Object.keys(remoteNorm.seriesMuted).length > 0 ||
    Object.keys(remoteNorm.filmPinned).length > 0 ||
    Object.keys(remoteNorm.filmMuted).length > 0 ||
    remoteNorm.manualSeries.length > 0 ||
    Object.keys(remoteNorm.manualSeriesDeletedIds).length > 0;

  const shouldApply =
    (Number.isFinite(remoteTsMs) && (!Number.isFinite(localTsMs) || remoteTsMs > localTsMs)) ||
    (!Number.isFinite(localTsMs) && hasRemoteContent);

  if (!shouldApply) {
    return {
      applied: false,
      calendar: readCachedSeriesCalendarBridge(libraryItems, modeOrSettings),
      filmStarts: readCachedFilmstartsBridge(libraryItems, filmNotificationMode),
    };
  }

  const nextFavorites = remoteNorm.updatedAt
    ? remoteNorm
    : { ...buildEmptyFavoritesState(new Date().toISOString()), ...remoteNorm };
  commitWorkingFavoritesDbState(resolvedUser, localDb, nextFavorites);

  const calendar = readCachedSeriesCalendarBridge(libraryItems, modeOrSettings);
  const filmStarts = readCachedFilmstartsBridge(libraryItems, filmNotificationMode);
  return {
    applied: true,
    calendar,
    filmStarts,
  };
}

export function simulateSeriesReleaseBridge(
  releaseId: string,
  libraryItems: NasMediaItem[],
  modeOrSettings: CalendarNotificationSettings | CalendarNotificationMode
): { releases: CalendarRelease[]; alerts: NasNotification[] } {
  const cur = readCachedSeriesCalendarBridge(libraryItems, modeOrSettings);
  const target = cur.releases.find((r) => r.id === releaseId);
  if (!target) return cur;

  const updated = cur.releases.map((r) =>
    r.id === releaseId ? { ...r, isAvailableNow: true } : r
  );
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(BRIDGE_SERIES_CACHE_KEY, JSON.stringify(updated));
    } catch {
      // ignore
    }
  }
  const scopes = normalizeCalendarScopes(modeOrSettings);
  const isSeriesOrSeasonStart = Boolean(target.isSeasonPremiere || target.episodeNumber <= 1);
  const activeScope = isSeriesOrSeasonStart ? scopes.seriesStartsScope : scopes.newEpisodesScope;
  const shouldEmit =
    target.favorite.source !== 'none' ||
    (activeScope === 'all' && target.favorite.reason !== 'Benachrichtigungen deaktiviert');
  if (shouldEmit) {
    clearDismissedBridgeAlertKeys(buildBridgeCalendarReleaseDismissKeys(target));
  }
  const alerts = shouldEmit
    ? appendUniqueNotifications([
        {
          id: `series-sim-${releaseId}-${Date.now()}`,
          seriesTitle: target.seriesTitle,
          info: `${isSeriesOrSeasonStart ? 'Staffel-/Serienstart' : 'Neue Folge'} verfügbar: S${String(target.seasonNumber).padStart(2, '0')}E${String(target.episodeNumber).padStart(2, '0')} · ${target.episodeTitle}`,
          provider: target.provider,
          releaseDate: target.releaseDate,
          releaseId: target.id,
          createdAt: new Date().toISOString(),
          read: false,
          triggerType: target.favorite.source === 'manual' ? 'manual_favorite' : 'auto_favorite',
        },
      ])
    : cur.alerts;
  return { releases: updated, alerts };
}

// ============================================================================
// INHALTSINFOS & COVER-ANREICHERUNG (Movies, Series, Music/MP3, Wikipedia DE)
// ============================================================================

interface WikipediaSummaryResp {
  title?: string;
  extract?: string;
  thumbnail?: { source?: string };
  originalimage?: { source?: string };
}

interface TvMazeShowImageEntry {
  id?: number;
  type?: string;
  main?: boolean;
  resolutions?: {
    original?: { url?: string };
    medium?: { url?: string };
  };
}

interface ItunesMovieOrTvResp {
  results?: Array<{
    collectionId?: number;
    trackId?: number;
    collectionName?: string;
    trackName?: string;
    artistName?: string;
    primaryGenreName?: string;
    releaseDate?: string;
    artworkUrl100?: string;
    longDescription?: string;
    shortDescription?: string;
    trackTimeMillis?: number;
    contentAdvisoryRating?: string;
  }>;
}

export function dedupeCoverUrls(urls: Array<string | undefined | null>, limit = 16): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of urls) {
    if (!raw || typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed || isPlaceholderCoverUrl(trimmed)) continue;
    const normalized = trimmed.replace(/^http:\/\//i, 'https://');
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    out.push(normalized);
    if (out.length >= limit) break;
  }
  return out;
}

async function fetchTvMazeShowCovers(showId: number): Promise<string[]> {
  const images = await fetchExternalJson<TvMazeShowImageEntry[]>(
    `https://api.tvmaze.com/shows/${showId}/images`,
    5000
  );
  if (!Array.isArray(images)) return [];
  const sorted = [...images].sort((a, b) => {
    const score = (img: TvMazeShowImageEntry) =>
      (img.type === 'poster' ? 4 : img.type === 'banner' ? 1 : 2) + (img.main ? 3 : 0);
    return score(b) - score(a);
  });
  return dedupeCoverUrls(
    sorted.map((img) => upscaleArtworkUrl(img.resolutions?.original?.url || img.resolutions?.medium?.url)),
    10
  );
}

const germanRegionDisplayNames: Intl.DisplayNames | null = (() => {
  try {
    return typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function'
      ? new Intl.DisplayNames(['de'], { type: 'region' })
      : null;
  } catch {
    return null;
  }
})();

export function formatProductionCountryDE(
  productionCountries?: Array<{ iso_3166_1?: string; name?: string }>,
  originCodes?: string[]
): string | undefined {
  const labels: string[] = [];
  const seen = new Set<string>();
  const addLabel = (rawCode?: string, fallbackName?: string) => {
    const code = (rawCode ?? '').trim().toUpperCase();
    let label = '';
    if (code && /^[A-Z]{2}$/.test(code) && germanRegionDisplayNames) {
      try {
        const translated = germanRegionDisplayNames.of(code);
        if (translated && translated.toUpperCase() !== code) {
          label = translated;
        }
      } catch {
        // Fallback below
      }
    }
    if (!label && fallbackName) {
      label = fallbackName.trim();
    }
    if (!label && code) {
      label = code;
    }
    if (!label) return;
    const key = label.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    labels.push(label);
  };

  for (const entry of productionCountries ?? []) {
    addLabel(entry?.iso_3166_1, entry?.name);
    if (labels.length >= 3) break;
  }
  if (labels.length === 0) {
    for (const code of originCodes ?? []) {
      addLabel(code);
      if (labels.length >= 3) break;
    }
  }
  return labels.length > 0 ? labels.join(', ') : undefined;
}

interface DirectTmdbPosterItem {
  file_path?: string;
  iso_639_1?: string | null;
  vote_average?: number;
  vote_count?: number;
}

interface DirectTmdbTranslationItem {
  iso_639_1?: string;
  iso_3166_1?: string;
  data?: { title?: string; name?: string; overview?: string };
}

interface DirectTmdbMovieSearchResp {
  results?: Array<{
    id: number;
    title?: string;
    original_title?: string;
    overview?: string;
    release_date?: string;
    poster_path?: string | null;
    backdrop_path?: string | null;
  }>;
}

interface DirectTmdbMovieDetailResp {
  id: number;
  title?: string;
  original_title?: string;
  overview?: string;
  release_date?: string;
  runtime?: number | null;
  poster_path?: string | null;
  backdrop_path?: string | null;
  genres?: Array<{ name?: string }>;
  production_companies?: Array<{ name?: string }>;
  production_countries?: Array<{ iso_3166_1?: string; name?: string }>;
  credits?: {
    cast?: Array<{ name?: string }>;
    crew?: Array<{ name?: string; job?: string }>;
  };
  images?: { posters?: DirectTmdbPosterItem[] };
  translations?: { translations?: DirectTmdbTranslationItem[] };
  release_dates?: {
    results?: Array<{
      iso_3166_1?: string;
      release_dates?: Array<{ certification?: string; release_date?: string }>;
    }>;
  };
}

interface DirectTmdbTvSearchResp {
  results?: Array<{
    id: number;
    name?: string;
    original_name?: string;
    overview?: string;
    first_air_date?: string;
    poster_path?: string | null;
    backdrop_path?: string | null;
  }>;
}

interface DirectTmdbTvDetailResp {
  id: number;
  name?: string;
  original_name?: string;
  overview?: string;
  first_air_date?: string;
  episode_run_time?: number[];
  status?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  genres?: Array<{ name?: string }>;
  networks?: Array<{ name?: string }>;
  production_countries?: Array<{ iso_3166_1?: string; name?: string }>;
  origin_country?: string[];
  credits?: { cast?: Array<{ name?: string }> };
  images?: { posters?: DirectTmdbPosterItem[] };
  translations?: { translations?: DirectTmdbTranslationItem[] };
  content_ratings?: { results?: Array<{ iso_3166_1?: string; rating?: string }> };
  'watch/providers'?: {
    results?: { DE?: { flatrate?: Array<{ provider_name?: string }> } };
  };
}

function buildDirectTmdbImageUrl(filePath?: string | null): string | undefined {
  if (!filePath || typeof filePath !== 'string') return undefined;
  const clean = filePath.trim();
  if (!clean) return undefined;
  return `https://image.tmdb.org/t/p/w500${clean.startsWith('/') ? clean : `/${clean}`}`;
}

function pickDirectGermanTranslation(
  translations?: DirectTmdbTranslationItem[]
): DirectTmdbTranslationItem | undefined {
  if (!Array.isArray(translations)) return undefined;
  return (
    translations.find((t) => t.iso_639_1 === 'de' && t.iso_3166_1 === 'DE') ??
    translations.find((t) => t.iso_639_1 === 'de')
  );
}

function mapDirectTmdbCertificationToFsk(cert?: string | null): FskLevel | undefined {
  if (!cert) return undefined;
  const digits = cert.replace(/\D/g, '');
  if (!digits) return undefined;
  const num = Number(digits);
  if (num === 0 || num === 6 || num === 12 || num === 16 || num === 18) {
    return num as FskLevel;
  }
  return undefined;
}

function pickSortedDirectTmdbPosters(
  posters?: DirectTmdbPosterItem[],
  primaryPoster?: string | null,
  backdropPath?: string | null,
  limit = 16
): string[] {
  const ranked = [...(posters ?? [])].sort((a, b) => {
    const langScore = (iso?: string | null) =>
      iso === 'de' ? 4 : iso === null || iso === undefined ? 3 : iso === 'en' ? 2 : 1;
    const diff = langScore(b.iso_639_1) - langScore(a.iso_639_1);
    if (diff !== 0) return diff;
    return (
      (b.vote_average ?? 0) * (1 + (b.vote_count ?? 0) * 0.1) -
      (a.vote_average ?? 0) * (1 + (a.vote_count ?? 0) * 0.1)
    );
  });

  const out: string[] = [];
  const seen = new Set<string>();
  const addUrl = (u?: string) => {
    if (!u || seen.has(u) || out.length >= limit) return;
    seen.add(u);
    out.push(u);
  };
  for (const p of ranked) {
    if (p.iso_639_1 === 'de') addUrl(buildDirectTmdbImageUrl(p.file_path));
  }
  addUrl(buildDirectTmdbImageUrl(primaryPoster));
  for (const p of ranked) {
    addUrl(buildDirectTmdbImageUrl(p.file_path));
  }
  addUrl(buildDirectTmdbImageUrl(backdropPath));
  return out;
}

async function fetchDirectTmdbJson<T>(
  endpointPath: string,
  params: Record<string, string> = {},
  timeoutMs = 6000,
  authOverride?: { apiKey?: string; readToken?: string }
): Promise<T | null> {
  const creds = authOverride ?? getEffectiveBridgeTmdbCredentials();
  let apiKey = (creds.apiKey ?? '').trim();
  let readToken = (creds.readToken ?? '').trim();
  if (!readToken && apiKey.startsWith('eyJ') && apiKey.length > 40) {
    readToken = apiKey;
    apiKey = '';
  }
  if (!apiKey && !readToken) return null;

  const buildUrl = (withKey?: string) => {
    const url = new URL(`https://api.themoviedb.org/3${endpointPath}`);
    if (!params.language) {
      url.searchParams.set('language', 'de-DE');
    }
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '') {
        url.searchParams.set(k, v);
      }
    }
    if (withKey) {
      url.searchParams.set('api_key', withKey);
    }
    return url.toString();
  };

  if (readToken) {
    const res = await fetchExternalJson<T>(buildUrl(), timeoutMs, {
      Authorization: `Bearer ${readToken}`,
    });
    if (res) return res;
  }
  if (apiKey) {
    return fetchExternalJson<T>(buildUrl(apiKey), timeoutMs);
  }
  return null;
}

export async function testDirectTmdbCredentialsBridge(credentials: {
  apiKey?: string;
  readToken?: string;
}): Promise<{ valid: boolean; message: string }> {
  const apiKey = (credentials.apiKey ?? '').trim();
  const readToken = (credentials.readToken ?? '').trim();
  if (!apiKey && !readToken) {
    return {
      valid: false,
      message: 'Bitte mindestens einen TMDB API-Schlüssel oder ein API-Token eingeben.',
    };
  }
  const authRes = await fetchDirectTmdbJson<{ success?: boolean }>(
    '/authentication',
    {},
    5500,
    { apiKey, readToken }
  );
  if (authRes?.success) {
    return {
      valid: true,
      message: 'TMDB-Verbindung erfolgreich geprüft — Zugangsdaten gültig.',
    };
  }
  const cfgRes = await fetchDirectTmdbJson<{ images?: { base_url?: string } }>(
    '/configuration',
    {},
    5500,
    { apiKey, readToken }
  );
  if (cfgRes?.images?.base_url) {
    return {
      valid: true,
      message: 'TMDB API-Schlüssel ist gültig und einsatzbereit.',
    };
  }
  return {
    valid: false,
    message: 'TMDB hat den API-Schlüssel oder das API-Token abgelehnt. Bitte Eingaben prüfen.',
  };
}

async function fetchDirectTmdbMetadataSearch(
  query: string,
  kind: 'movie' | 'series',
  yearHint?: number,
  tmdbId?: number
): Promise<{ tmdbConfigured: boolean; candidates: MediaOnlineSearchCandidate[] }> {
  const { apiKey, readToken } = getEffectiveBridgeTmdbCredentials();
  if (!apiKey && !readToken) {
    return { tmdbConfigured: false, candidates: [] };
  }

  const out: MediaOnlineSearchCandidate[] = [];
  const seenIds = new Set<number>();

  if (kind === 'movie') {
    if (tmdbId && Number.isFinite(tmdbId) && tmdbId > 0) {
      const detail = await fetchDirectTmdbJson<DirectTmdbMovieDetailResp>(
        `/movie/${Math.round(tmdbId)}`,
        {
          language: 'de-DE',
          append_to_response: 'credits,images,translations,release_dates',
          include_image_language: 'de,en,null',
        }
      );
      if (detail?.id) {
        const deTrans = pickDirectGermanTranslation(detail.translations?.translations);
        const germanTitle =
          deTrans?.data?.title?.trim() || detail.title?.trim() || detail.original_title?.trim() || '';
        const orig = detail.original_title?.trim();
        const directScore =
          query.trim().length >= 2
            ? scoreTitleCandidateMatch(query.trim(), germanTitle, orig, yearHint)
            : 100;
        if (germanTitle && directScore >= 35) {
          seenIds.add(detail.id);
          const deReleaseEntry = detail.release_dates?.results?.find((r) => r.iso_3166_1 === 'DE');
          const deCert = deReleaseEntry?.release_dates?.find((d) => d.certification?.trim())?.certification;
          const deReleaseDate =
            deReleaseEntry?.release_dates?.find((d) => d.release_date)?.release_date?.slice(0, 10) ||
            detail.release_date ||
            undefined;
          const yr = deReleaseDate ? Number(deReleaseDate.slice(0, 4)) : undefined;
          const covers = pickSortedDirectTmdbPosters(
            detail.images?.posters,
            detail.poster_path,
            detail.backdrop_path
          );
          const director = detail.credits?.crew?.find((c) => c.job === 'Director')?.name?.trim();
          const cast = (detail.credits?.cast ?? [])
            .map((c) => c.name?.trim())
            .filter((n): n is string => Boolean(n))
            .slice(0, 6);
          const genresDe = (detail.genres ?? [])
            .map((g) => g.name?.trim())
            .filter(Boolean)
            .slice(0, 2)
            .join(', ');
          const syn = deTrans?.data?.overview?.trim() || detail.overview?.trim() || '';
          out.push({
            id: `tmdb-movie-${detail.id}`,
            tmdbId: detail.id,
            title: germanTitle,
            originalTitle: orig && orig !== germanTitle ? orig : undefined,
            kind: 'movie',
            year: Number.isFinite(yr) ? yr : undefined,
            releaseDate: deReleaseDate,
            genre: genresDe || 'Film',
            synopsis: syn || `${germanTitle}${director ? ` (Regie: ${director})` : ''} auf TMDB.`,
            coverUrl: covers[0],
            coverCandidates: covers,
            director,
            studio: detail.production_companies?.[0]?.name?.trim() || undefined,
            productionCountry: formatProductionCountryDE(detail.production_countries),
            cast: cast.length > 0 ? cast : undefined,
            durationMinutes:
              typeof detail.runtime === 'number' && detail.runtime > 0 ? detail.runtime : undefined,
            fsk: mapDirectTmdbCertificationToFsk(deCert),
            sourceLabel: 'TMDB (DE)',
          });
        }
      }
    }

    if (query.trim().length >= 2) {
      let search = await fetchDirectTmdbJson<DirectTmdbMovieSearchResp>('/search/movie', {
        query: query.trim(),
        language: 'de-DE',
        region: 'DE',
        include_adult: 'false',
        ...(yearHint ? { year: String(yearHint) } : {}),
      });
      if ((!search?.results || search.results.length === 0) && yearHint) {
        search = await fetchDirectTmdbJson<DirectTmdbMovieSearchResp>('/search/movie', {
          query: query.trim(),
          language: 'de-DE',
          region: 'DE',
          include_adult: 'false',
        });
      }
      const topHits = (search?.results ?? []).filter((h) => !seenIds.has(h.id)).slice(0, 5);
      const details = await Promise.all(
        topHits.map((h) =>
          fetchDirectTmdbJson<DirectTmdbMovieDetailResp>(`/movie/${h.id}`, {
            language: 'de-DE',
            append_to_response: 'credits,images,translations,release_dates',
            include_image_language: 'de,en,null',
          })
        )
      );
      for (let i = 0; i < topHits.length; i += 1) {
        const hit = topHits[i];
        const detail = details[i];
        const deTrans = pickDirectGermanTranslation(detail?.translations?.translations);
        const germanTitle =
          deTrans?.data?.title?.trim() ||
          detail?.title?.trim() ||
          hit.title?.trim() ||
          hit.original_title?.trim() ||
          '';
        if (!germanTitle) continue;
        const orig = (detail?.original_title || hit.original_title || '').trim() || undefined;
        const deReleaseEntry = detail?.release_dates?.results?.find((r) => r.iso_3166_1 === 'DE');
        const deCert = deReleaseEntry?.release_dates?.find((d) => d.certification?.trim())?.certification;
        const deReleaseDate =
          deReleaseEntry?.release_dates?.find((d) => d.release_date)?.release_date?.slice(0, 10) ||
          detail?.release_date ||
          hit.release_date ||
          undefined;
        const yr = deReleaseDate ? Number(deReleaseDate.slice(0, 4)) : undefined;
        const covers = pickSortedDirectTmdbPosters(
          detail?.images?.posters,
          detail?.poster_path ?? hit.poster_path,
          detail?.backdrop_path ?? hit.backdrop_path
        );
        const director = detail?.credits?.crew?.find((c) => c.job === 'Director')?.name?.trim();
        const cast = (detail?.credits?.cast ?? [])
          .map((c) => c.name?.trim())
          .filter((n): n is string => Boolean(n))
          .slice(0, 6);
        const genresDe = (detail?.genres ?? [])
          .map((g) => g.name?.trim())
          .filter(Boolean)
          .slice(0, 2)
          .join(', ');
        const syn =
          deTrans?.data?.overview?.trim() || detail?.overview?.trim() || hit.overview?.trim() || '';
        out.push({
          id: `tmdb-movie-${hit.id}`,
          tmdbId: hit.id,
          title: germanTitle,
          originalTitle: orig && orig !== germanTitle ? orig : undefined,
          kind: 'movie',
          year: Number.isFinite(yr) ? yr : undefined,
          releaseDate: deReleaseDate,
          genre: genresDe || 'Film',
          synopsis: syn || `${germanTitle}${director ? ` (Regie: ${director})` : ''} auf TMDB.`,
          coverUrl: covers[0],
          coverCandidates: covers,
          director,
          studio: detail?.production_companies?.[0]?.name?.trim() || undefined,
          productionCountry: formatProductionCountryDE(detail?.production_countries),
          cast: cast.length > 0 ? cast : undefined,
          durationMinutes:
            typeof detail?.runtime === 'number' && detail.runtime > 0 ? detail.runtime : undefined,
          fsk: mapDirectTmdbCertificationToFsk(deCert),
          sourceLabel: 'TMDB (DE)',
        });
      }
      if (query.trim().length >= 2) {
        const scored = out
          .map((cand, idx) => ({
            cand,
            score: scoreTitleCandidateMatch(
              query.trim(),
              cand.title,
              cand.originalTitle,
              yearHint,
              cand.year,
              idx
            ),
          }))
          .filter((entry) => entry.score >= 15)
          .sort((a, b) => b.score - a.score);
        return {
          tmdbConfigured: true,
          candidates: scored.length > 0 ? scored.map((s) => s.cand) : out,
        };
      }
    }
    return { tmdbConfigured: true, candidates: out };
  }

  // Serien direkt über TMDB (de-DE)
  if (tmdbId && Number.isFinite(tmdbId) && tmdbId > 0) {
    const detail = await fetchDirectTmdbJson<DirectTmdbTvDetailResp>(
      `/tv/${Math.round(tmdbId)}`,
      {
        language: 'de-DE',
        append_to_response: 'credits,images,translations,content_ratings,watch/providers',
        include_image_language: 'de,en,null',
      }
    );
    if (detail?.id) {
      const deTrans = pickDirectGermanTranslation(detail.translations?.translations);
      const germanTitle =
        deTrans?.data?.name?.trim() || detail.name?.trim() || detail.original_name?.trim() || '';
      const orig = detail.original_name?.trim();
      const directScore =
        query.trim().length >= 2
          ? scoreTitleCandidateMatch(query.trim(), germanTitle, orig, yearHint)
          : 100;
      if (germanTitle && directScore >= 35) {
        seenIds.add(detail.id);
        const deRating = detail.content_ratings?.results?.find((r) => r.iso_3166_1 === 'DE')?.rating;
        const firstAir = detail.first_air_date || undefined;
        const yr = firstAir ? Number(firstAir.slice(0, 4)) : undefined;
        const covers = pickSortedDirectTmdbPosters(
          detail.images?.posters,
          detail.poster_path,
          detail.backdrop_path
        );
        const cast = (detail.credits?.cast ?? [])
          .map((c) => c.name?.trim())
          .filter((n): n is string => Boolean(n))
          .slice(0, 6);
        const genresDe = (detail.genres ?? [])
          .map((g) => g.name?.trim())
          .filter(Boolean)
          .slice(0, 2)
          .join(', ');
        const deProvider =
          detail['watch/providers']?.results?.DE?.flatrate?.[0]?.provider_name?.trim() ||
          detail.networks?.[0]?.name?.trim() ||
          undefined;
        const statusLower = (detail.status ?? '').toLowerCase();
        const seriesStatus: SeriesProductionStatus = statusLower.includes('cancel')
          ? 'canceled'
          : statusLower.includes('end')
            ? 'ended'
            : 'returning';
        const syn = deTrans?.data?.overview?.trim() || detail.overview?.trim() || '';
        out.push({
          id: `tmdb-tv-${detail.id}`,
          tmdbId: detail.id,
          title: germanTitle,
          originalTitle: orig && orig !== germanTitle ? orig : undefined,
          kind: 'series',
          year: Number.isFinite(yr) ? yr : undefined,
          releaseDate: firstAir,
          genre: genresDe || 'Serie',
          synopsis: syn || `${germanTitle}${deProvider ? ` (${deProvider})` : ''} auf TMDB.`,
          coverUrl: covers[0],
          coverCandidates: covers,
          studio: deProvider,
          productionCountry: formatProductionCountryDE(
            detail.production_countries,
            detail.origin_country
          ),
          cast: cast.length > 0 ? cast : undefined,
          durationMinutes: detail.episode_run_time?.[0],
          seriesStatus,
          fsk: mapDirectTmdbCertificationToFsk(deRating) ?? 12,
          sourceLabel: 'TMDB (DE)',
        });
      }
    }
  }

  if (query.trim().length >= 2) {
    const search = await fetchDirectTmdbJson<DirectTmdbTvSearchResp>('/search/tv', {
      query: query.trim(),
      language: 'de-DE',
      include_adult: 'false',
    });
    const topHits = (search?.results ?? []).filter((h) => !seenIds.has(h.id)).slice(0, 5);
    const details = await Promise.all(
      topHits.map((h) =>
        fetchDirectTmdbJson<DirectTmdbTvDetailResp>(`/tv/${h.id}`, {
          language: 'de-DE',
          append_to_response: 'credits,images,translations,content_ratings,watch/providers',
          include_image_language: 'de,en,null',
        })
      )
    );
    for (let i = 0; i < topHits.length; i += 1) {
      const hit = topHits[i];
      const detail = details[i];
      const deTrans = pickDirectGermanTranslation(detail?.translations?.translations);
      const germanTitle =
        deTrans?.data?.name?.trim() ||
        detail?.name?.trim() ||
        hit.name?.trim() ||
        hit.original_name?.trim() ||
        '';
      if (!germanTitle) continue;
      const orig = (detail?.original_name || hit.original_name || '').trim() || undefined;
      const deRating = detail?.content_ratings?.results?.find((r) => r.iso_3166_1 === 'DE')?.rating;
      const firstAir = detail?.first_air_date || hit.first_air_date || undefined;
      const yr = firstAir ? Number(firstAir.slice(0, 4)) : undefined;
      const covers = pickSortedDirectTmdbPosters(
        detail?.images?.posters,
        detail?.poster_path ?? hit.poster_path,
        detail?.backdrop_path ?? hit.backdrop_path
      );
      const cast = (detail?.credits?.cast ?? [])
        .map((c) => c.name?.trim())
        .filter((n): n is string => Boolean(n))
        .slice(0, 6);
      const genresDe = (detail?.genres ?? [])
        .map((g) => g.name?.trim())
        .filter(Boolean)
        .slice(0, 2)
        .join(', ');
      const deProvider =
        detail?.['watch/providers']?.results?.DE?.flatrate?.[0]?.provider_name?.trim() ||
        detail?.networks?.[0]?.name?.trim() ||
        undefined;
      const statusLower = (detail?.status ?? '').toLowerCase();
      const seriesStatus: SeriesProductionStatus = statusLower.includes('cancel')
        ? 'canceled'
        : statusLower.includes('end')
          ? 'ended'
          : 'returning';
      const syn =
        deTrans?.data?.overview?.trim() || detail?.overview?.trim() || hit.overview?.trim() || '';
      out.push({
        id: `tmdb-tv-${hit.id}`,
        tmdbId: hit.id,
        title: germanTitle,
        originalTitle: orig && orig !== germanTitle ? orig : undefined,
        kind: 'series',
        year: Number.isFinite(yr) ? yr : undefined,
        releaseDate: firstAir,
        genre: genresDe || 'Serie',
        synopsis: syn || `${germanTitle}${deProvider ? ` (${deProvider})` : ''} auf TMDB.`,
        coverUrl: covers[0],
        coverCandidates: covers,
        studio: deProvider,
        productionCountry: formatProductionCountryDE(
          detail?.production_countries,
          detail?.origin_country
        ),
        cast: cast.length > 0 ? cast : undefined,
        durationMinutes: detail?.episode_run_time?.[0],
        seriesStatus,
        fsk: mapDirectTmdbCertificationToFsk(deRating) ?? 12,
        sourceLabel: 'TMDB (DE)',
      });
    }
  }

  if (query.trim().length >= 2) {
    const scored = out
      .map((cand, idx) => ({
        cand,
        score: scoreTitleCandidateMatch(
          query.trim(),
          cand.title,
          cand.originalTitle,
          yearHint,
          cand.year,
          idx
        ),
      }))
      .filter((entry) => entry.score >= 15)
      .sort((a, b) => b.score - a.score);
    return {
      tmdbConfigured: true,
      candidates: scored.length > 0 ? scored.map((s) => s.cand) : out,
    };
  }

  return { tmdbConfigured: true, candidates: out };
}

async function fetchDirectTmdbExtraCovers(
  query: string,
  kind: 'movie' | 'series'
): Promise<string[]> {
  const { apiKey, readToken } = getEffectiveBridgeTmdbCredentials();
  if ((!apiKey && !readToken) || query.trim().length < 2) return [];

  if (kind === 'series') {
    const search = await fetchDirectTmdbJson<DirectTmdbTvSearchResp>('/search/tv', {
      query: query.trim(),
      language: 'de-DE',
      include_adult: 'false',
    });
    const top = search?.results?.[0];
    if (!top) return [];
    const imgs = await fetchDirectTmdbJson<{ posters?: DirectTmdbPosterItem[] }>(
      `/tv/${top.id}/images`,
      { include_image_language: 'de,en,null' }
    );
    return pickSortedDirectTmdbPosters(imgs?.posters, top.poster_path, top.backdrop_path, 16);
  }

  const search = await fetchDirectTmdbJson<DirectTmdbMovieSearchResp>('/search/movie', {
    query: query.trim(),
    language: 'de-DE',
    region: 'DE',
    include_adult: 'false',
  });
  const top = search?.results?.[0];
  if (!top) return [];
  const imgs = await fetchDirectTmdbJson<{ posters?: DirectTmdbPosterItem[] }>(
    `/movie/${top.id}/images`,
    { include_image_language: 'de,en,null' }
  );
  return pickSortedDirectTmdbPosters(imgs?.posters, top.poster_path, top.backdrop_path, 16);
}

export async function fetchBackendMetadataSearch(
  query: string,
  kind: 'movie' | 'series',
  yearHint?: number,
  tmdbId?: number
): Promise<{ tmdbConfigured: boolean; candidates: MediaOnlineSearchCandidate[] }> {
  if (query.trim().length < 2 && !(tmdbId && tmdbId > 0)) {
    return { tmdbConfigured: false, candidates: [] };
  }

  if (metadataSearchAuthToken) {
    try {
      const params = new URLSearchParams({
        q: query.trim(),
        kind,
      });
      if (yearHint) params.set('year', String(yearHint));
      if (tmdbId && Number.isFinite(tmdbId) && tmdbId > 0) {
        params.set('tmdbId', String(Math.round(tmdbId)));
      }
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 7500) : null;
      try {
        const resp = await fetch(resolveNasUrl(`/api/nas/metadata/search?${params.toString()}`), {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${metadataSearchAuthToken}`,
          },
          signal: controller?.signal,
        });
        if (resp.ok) {
          const data = (await resp.json()) as {
            tmdbConfigured?: boolean;
            candidates?: MediaOnlineSearchCandidate[];
          };
          const backendCandidates = Array.isArray(data.candidates) ? data.candidates : [];
          if (data.tmdbConfigured || backendCandidates.length > 0) {
            return {
              tmdbConfigured: Boolean(data.tmdbConfigured),
              candidates: backendCandidates,
            };
          }
        }
      } finally {
        if (timer) clearTimeout(timer);
      }
    } catch {
      // Fallback unten auf direkten NAS-Bridge-TMDB-Abruf falls konfiguriert
    }
  }

  return fetchDirectTmdbMetadataSearch(query, kind, yearHint, tmdbId);
}

async function fetchBackendMetadataCovers(
  query: string,
  kind: 'movie' | 'series'
): Promise<string[]> {
  if (query.trim().length < 2) return [];
  if (metadataSearchAuthToken) {
    try {
      const params = new URLSearchParams({ q: query.trim(), kind });
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 6500) : null;
      try {
        const resp = await fetch(resolveNasUrl(`/api/nas/metadata/covers?${params.toString()}`), {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${metadataSearchAuthToken}`,
          },
          signal: controller?.signal,
        });
        if (resp.ok) {
          const data = (await resp.json()) as { tmdbConfigured?: boolean; covers?: string[] };
          const covers = Array.isArray(data.covers) ? data.covers : [];
          if (covers.length > 0 || data.tmdbConfigured) {
            return covers;
          }
        }
      } finally {
        if (timer) clearTimeout(timer);
      }
    } catch {
      // Fallback unten auf direkten NAS-Bridge-TMDB-Abruf
    }
  }
  return fetchDirectTmdbExtraCovers(query, kind);
}

export function cleanWikipediaDeTitle(rawTitle?: string): string {
  return (rawTitle || '')
    .replace(
      /\s*\((?:Film|Spielfilm|Kinofilm|Fernsehfilm|Fernsehserie|Miniserie|Serie|Anime|US-amerikanische Fernsehserie|Deutsche Fernsehserie)[^)]*\)\s*$/i,
      ''
    )
    .trim();
}

export function isLikelyEnglishText(text?: string | null): boolean {
  if (!text || text.trim().length < 30) return false;
  const enWords = (text.match(/\b(the|and|with|his|her|their|when|after|into|from|who|that|which|where|series|follows|story)\b/gi) ?? []).length;
  const deWords = (text.match(/\b(der|die|das|und|mit|ein|eine|einer|einem|einen|von|auf|für|über|nach|als|wird|sind|sich|durch|aus)\b/gi) ?? []).length;
  return enWords >= 3 && enWords > deWords * 1.5;
}

export async function fetchWikipediaSummaryDE(
  query: string,
  kindHint?: 'movie' | 'series'
): Promise<WikipediaSummaryResp | null> {
  const clean = query.trim();
  if (clean.length < 2) return null;

  interface WikiQuerySearchResp {
    query?: { search?: Array<{ title?: string; snippet?: string }> };
  }
  const searchUrl = `https://de.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    clean
  )}&srlimit=6&format=json&origin=*`;
  const searchData = await fetchExternalJson<WikiQuerySearchResp>(searchUrl, 5000);
  const hits = (searchData?.query?.search ?? []).filter((h) => {
    const t = h.title ?? '';
    return Boolean(t) && !/\/(Episodenliste|Figuren|Staffel)/i.test(t) && !/^Liste\s+der/i.test(t);
  });

  const kindRe =
    kindHint === 'series'
      ? /fernsehserie|miniserie|serie|zeichentrickserie|animeserie|sitcom|staffel/i
      : /spielfilm|kinofilm|fernsehfilm|film|animationsfilm|dokumentarfilm|komödie|thriller|actionfilm|drama/i;
  const prioritized = [
    ...hits.filter((h) => kindRe.test(`${h.title ?? ''} ${stripHtmlTags(h.snippet)}`)),
    ...hits.filter((h) => !kindRe.test(`${h.title ?? ''} ${stripHtmlTags(h.snippet)}`)),
  ].slice(0, 3);

  for (const candidate of prioritized) {
    if (!candidate.title) continue;
    const cleanedCandTitle = cleanWikipediaDeTitle(candidate.title);
    if (scoreTitleCandidateMatch(clean, cleanedCandTitle) < 25) continue;
    const summaryUrl = `https://de.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(candidate.title)}`;
    const sum = await fetchExternalJson<WikipediaSummaryResp & { type?: string; description?: string }>(
      summaryUrl,
      5000
    );
    if (!sum || sum.type === 'disambiguation' || !sum.extract?.trim()) continue;
    const finalTitle = cleanWikipediaDeTitle(sum.title || candidate.title);
    if (scoreTitleCandidateMatch(clean, finalTitle) < 28) continue;
    const checkText = `${sum.description ?? ''} ${sum.extract}`;
    if (kindHint && !kindRe.test(checkText) && prioritized.length > 1) continue;
    return {
      ...sum,
      title: finalTitle,
    };
  }

  // Fallback auf opensearch falls query/list=search leer war
  const openUrl = `https://de.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(
    clean
  )}&limit=1&namespace=0&format=json&origin=*`;
  const openRes = await fetchExternalJson<[string, string[]]>(openUrl, 4500);
  const pageTitle = openRes?.[1]?.[0];
  if (!pageTitle) return null;
  if (scoreTitleCandidateMatch(clean, cleanWikipediaDeTitle(pageTitle)) < 30) return null;
  const sum = await fetchExternalJson<WikipediaSummaryResp>(
    `https://de.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(pageTitle)}`,
    4500
  );
  if (!sum?.extract?.trim()) return null;
  const finalTitle = cleanWikipediaDeTitle(sum.title || pageTitle);
  if (scoreTitleCandidateMatch(clean, finalTitle) < 30) return null;
  return {
    ...sum,
    title: finalTitle,
  };
}

export async function fetchExtraCoverCandidatesForMedia(
  rawTitle: string,
  kind: MediaKind
): Promise<string[]> {
  const cleanTitle =
    kind === 'series'
      ? parseSeriesEpisodeInfo(rawTitle).seriesTitle
      : cleanMediaTitleForLookup(rawTitle).query;
  if (!cleanTitle || cleanTitle.length < 2) return [];

  if (kind === 'series') {
    interface TvMazeSearchHit {
      show?: TvMazeShow;
    }
    const [tmdbCovers, tvHits, itunesTv, wiki] = await Promise.all([
      fetchBackendMetadataCovers(cleanTitle, 'series'),
      fetchExternalJson<TvMazeSearchHit[]>(
        `https://api.tvmaze.com/search/shows?q=${encodeURIComponent(cleanTitle)}`,
        6000
      ),
      fetchExternalJson<ItunesMovieOrTvResp>(
        `https://itunes.apple.com/search?term=${encodeURIComponent(cleanTitle)}&country=de&entity=tvSeason&limit=8`,
        6000
      ),
      fetchWikipediaSummaryDE(cleanTitle, 'series'),
    ]);
    const topShowId = tvHits?.[0]?.show?.id;
    const showGallery = topShowId ? await fetchTvMazeShowCovers(topShowId) : [];
    return dedupeCoverUrls(
      [
        ...tmdbCovers,
        ...showGallery,
        ...(tvHits ?? []).map((h) => upscaleArtworkUrl(h.show?.image?.original || h.show?.image?.medium)),
        ...(itunesTv?.results ?? []).map((r) => upscaleArtworkUrl(r.artworkUrl100)),
        wiki?.originalimage?.source,
        wiki?.thumbnail?.source,
      ],
      20
    );
  }

  if (kind === 'music') {
    const itunesMusic = await fetchExternalJson<ItunesMovieOrTvResp>(
      `https://itunes.apple.com/search?term=${encodeURIComponent(cleanTitle)}&country=de&media=music&limit=10`,
      6000
    );
    return dedupeCoverUrls(
      (itunesMusic?.results ?? []).map((r) => upscaleArtworkUrl(r.artworkUrl100)),
      12
    );
  }

  // Bei Filmen immer zuerst TMDB abfragen; iTunes/Wikipedia nur ergänzen, falls TMDB zu wenig Cover liefert
  const tmdbCovers = await fetchBackendMetadataCovers(cleanTitle, 'movie');
  if (tmdbCovers.length >= 6) {
    return dedupeCoverUrls(tmdbCovers, 18);
  }

  const [itunesMovie, wiki] = await Promise.all([
    fetchExternalJson<ItunesMovieOrTvResp>(
      `https://itunes.apple.com/search?term=${encodeURIComponent(cleanTitle)}&country=de&media=movie&limit=10`,
      6000
    ),
    fetchWikipediaSummaryDE(cleanTitle, 'movie'),
  ]);
  return dedupeCoverUrls(
    [
      ...tmdbCovers,
      ...(itunesMovie?.results ?? []).map((r) => upscaleArtworkUrl(r.artworkUrl100)),
      wiki?.originalimage?.source,
      wiki?.thumbnail?.source,
    ],
    18
  );
}

export async function searchMediaMetadataOnline(
  query: string,
  kind: 'movie' | 'series'
): Promise<MediaOnlineSearchCandidate[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  if (kind === 'series') {
    // Bei Serien strikt nur nach dem kompletten Serientitel suchen (keine Episodennummern mitsenden)
    const seriesQuery =
      parseSeriesEpisodeInfo(trimmed).seriesTitle || cleanMediaTitleForLookup(trimmed).query || trimmed;
    interface TvMazeSearchHit {
      show?: TvMazeShow;
    }
    const [tmdbRes, tvHits, itunesTv, wiki] = await Promise.all([
      fetchBackendMetadataSearch(seriesQuery, 'series'),
      fetchExternalJson<TvMazeSearchHit[]>(
        `https://api.tvmaze.com/search/shows?q=${encodeURIComponent(seriesQuery)}`,
        7000
      ),
      fetchExternalJson<ItunesMovieOrTvResp>(
        `https://itunes.apple.com/search?term=${encodeURIComponent(seriesQuery)}&country=de&entity=tvSeason&limit=8`,
        7000
      ),
      fetchWikipediaSummaryDE(seriesQuery, 'series'),
    ]);

    const topShowImages = tvHits?.[0]?.show?.id ? await fetchTvMazeShowCovers(tvHits[0].show.id) : [];
    const itunesCovers = dedupeCoverUrls(
      (itunesTv?.results ?? []).map((r) => upscaleArtworkUrl(r.artworkUrl100)),
      8
    );

    const results: MediaOnlineSearchCandidate[] = [];
    const seenKeys = new Set<string>();

    // 1. TMDB (DE) priorisieren — liefert deutschen Titel, deutsche Inhaltsangabe & deutsche Cover
    for (const cand of tmdbRes.candidates) {
      if (cand.kind !== 'series') continue;
      const k = normalizeTitleKey(cand.title);
      const dedupeKey = `${k}-${cand.year ?? ''}`;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);
      if (cand.originalTitle) {
        seenKeys.add(`${normalizeTitleKey(cand.originalTitle)}-${cand.year ?? ''}`);
      }
      const mergedCovers = dedupeCoverUrls([
        ...(cand.coverCandidates ?? []),
        ...itunesCovers,
        ...topShowImages,
      ]);
      results.push({
        ...cand,
        synopsis:
          cand.synopsis && !isLikelyEnglishText(cand.synopsis)
            ? cand.synopsis
            : wiki?.extract || cand.synopsis,
        coverUrl: cand.coverUrl ?? mergedCovers[0],
        coverCandidates: mergedCovers,
      });
    }

    // 2. iTunes DE (deutsche Serientitel & deutsche Beschreibungen)
    const scoredItunesTv = (itunesTv?.results ?? [])
      .map((item, idx) => {
        const cleanName = (item.collectionName || item.artistName || '')
          .replace(/[,:\s-]*staffel\s*\d+/i, '')
          .replace(/[,:\s-]*season\s*\d+/i, '')
          .trim();
        const yr = item.releaseDate ? Number(item.releaseDate.slice(0, 4)) : undefined;
        return {
          item,
          cleanName,
          yr: Number.isFinite(yr) ? yr : undefined,
          score: scoreTitleCandidateMatch(seriesQuery, cleanName, undefined, undefined, yr, idx),
        };
      })
      .filter((entry) => Boolean(entry.cleanName) && entry.score >= 30)
      .sort((a, b) => b.score - a.score);

    for (const { item, cleanName, yr } of scoredItunesTv) {
      const dedupeKey = `${normalizeTitleKey(cleanName)}-${yr ?? ''}`;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);
      const mainCover = upscaleArtworkUrl(item.artworkUrl100);
      results.push({
        id: `itunes-series-${item.collectionId ?? dedupeKey}`,
        title: cleanName,
        kind: 'series',
        year: yr,
        releaseDate: item.releaseDate ? item.releaseDate.slice(0, 10) : undefined,
        genre: item.primaryGenreName || 'Serie',
        synopsis:
          stripHtmlTags(item.longDescription || item.shortDescription) ||
          wiki?.extract ||
          `${cleanName} (Apple TV / iTunes DE).`,
        coverUrl: mainCover,
        coverCandidates: dedupeCoverUrls([mainCover, ...itunesCovers]),
        studio: 'Apple TV / iTunes DE',
        seriesStatus: 'returning',
        fsk: 12,
        sourceLabel: 'iTunes DE',
      });
    }

    // 3. TVMaze (mit deutschem Titel/Inhalt aus Wikipedia DE für Top-Treffer aufgewertet)
    const scoredTvMaze = (tvHits ?? [])
      .map((hit, idx) => {
        const show = hit.show;
        const yr = show?.premiered ? Number(show.premiered.slice(0, 4)) : undefined;
        return {
          hit,
          show,
          yr: Number.isFinite(yr) ? yr : undefined,
          score: show?.name
            ? scoreTitleCandidateMatch(seriesQuery, show.name, undefined, undefined, yr, idx)
            : -100,
        };
      })
      .filter((entry) => Boolean(entry.show?.name) && entry.score >= 30)
      .sort((a, b) => b.score - a.score);

    for (const { hit, show, yr } of scoredTvMaze) {
      if (!show?.name) continue;
      const isTopHit = hit === scoredTvMaze[0]?.hit;
      const germanTitle =
        isTopHit && wiki?.title && wiki.title.length >= 2 ? wiki.title : show.name;
      const dedupeOriginal = `${normalizeTitleKey(show.name)}-${yr ?? ''}`;
      const dedupeGerman = `${normalizeTitleKey(germanTitle)}-${yr ?? ''}`;
      if (seenKeys.has(dedupeOriginal) || seenKeys.has(dedupeGerman)) continue;
      seenKeys.add(dedupeOriginal);
      seenKeys.add(dedupeGerman);
      const mainCover = upscaleArtworkUrl(show.image?.original || show.image?.medium);
      const covers = dedupeCoverUrls([
        mainCover,
        ...(isTopHit ? topShowImages : []),
        ...itunesCovers,
      ]);
      results.push({
        id: `tvmaze-${show.id}`,
        title: germanTitle,
        originalTitle: germanTitle !== show.name ? show.name : undefined,
        kind: 'series',
        year: yr,
        releaseDate: show.premiered ? show.premiered.slice(0, 10) : undefined,
        genre: show.genres?.slice(0, 2).join(', ') || 'Serie',
        synopsis:
          (isTopHit && wiki?.extract) ||
          stripHtmlTags(show.summary) ||
          `${germanTitle} (${show.network?.name || show.webChannel?.name || 'TV/Streaming'}).`,
        coverUrl: covers[0] ?? mainCover,
        coverCandidates: covers,
        studio: show.network?.name || show.webChannel?.name || undefined,
        productionCountry: formatProductionCountryDE(
          show.network?.country || show.webChannel?.country
            ? [
                {
                  iso_3166_1: show.network?.country?.code || show.webChannel?.country?.code,
                  name: show.network?.country?.name || show.webChannel?.country?.name,
                },
              ]
            : undefined
        ),
        seriesStatus: mapTvMazeStatus(show.status),
        fsk: 12,
        sourceLabel: isTopHit && wiki?.extract ? 'TVMaze + Wikipedia DE' : 'TVMaze',
      });
    }

    if (results.length === 0 && wiki?.extract) {
      const wCovers = dedupeCoverUrls([wiki.originalimage?.source, wiki.thumbnail?.source]);
      results.push({
        id: `wiki-series-${Date.now()}`,
        title: wiki.title || seriesQuery,
        kind: 'series',
        genre: 'Serie',
        synopsis: wiki.extract,
        coverUrl: wCovers[0],
        coverCandidates: wCovers,
        sourceLabel: 'Wikipedia DE',
      });
    }

    return results.slice(0, 14);
  }

  // Filme-Suche: Immer zuerst bei TMDB (DE) suchen; iTunes DE & Wikipedia DE erst als Fallback/Ergänzung
  const { query: cleanQuery, yearHint } = cleanMediaTitleForLookup(trimmed);
  const qTerm = yearHint ? `${cleanQuery} ${yearHint}` : cleanQuery || trimmed;

  const tmdbRes = await fetchBackendMetadataSearch(cleanQuery || trimmed, 'movie', yearHint);
  const tmdbMovieCandidates = tmdbRes.candidates.filter((c) => c.kind === 'movie');
  const topTmdbSynopsis = tmdbMovieCandidates[0]?.synopsis?.trim() ?? '';
  const needsSynopsisFallback =
    tmdbMovieCandidates.length === 0 ||
    !topTmdbSynopsis ||
    topTmdbSynopsis.endsWith('auf TMDB.') ||
    isLikelyEnglishText(topTmdbSynopsis);
  const needsMoreMovieCandidates = tmdbMovieCandidates.length < 3;

  const [movieResp, wiki] = await Promise.all([
    needsMoreMovieCandidates
      ? fetchExternalJson<ItunesMovieOrTvResp>(
          `https://itunes.apple.com/search?term=${encodeURIComponent(qTerm)}&country=de&media=movie&limit=10`,
          7000
        )
      : Promise.resolve(null),
    needsSynopsisFallback
      ? fetchWikipediaSummaryDE(cleanQuery || trimmed, 'movie')
      : Promise.resolve(null),
  ]);

  const allMovieCovers = dedupeCoverUrls(
    [
      ...tmdbMovieCandidates.flatMap((c) => c.coverCandidates ?? []),
      ...(movieResp?.results ?? []).map((r) => upscaleArtworkUrl(r.artworkUrl100)),
      wiki?.originalimage?.source,
      wiki?.thumbnail?.source,
    ],
    18
  );

  const results: MediaOnlineSearchCandidate[] = [];
  const seenKeys = new Set<string>();

  // 1. TMDB (DE) immer an erster Stelle
  for (const cand of tmdbMovieCandidates) {
    const key = `${normalizeTitleKey(cand.title)}-${cand.year ?? ''}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    if (cand.originalTitle) {
      seenKeys.add(`${normalizeTitleKey(cand.originalTitle)}-${cand.year ?? ''}`);
    }
    const covers = dedupeCoverUrls([...(cand.coverCandidates ?? []), ...allMovieCovers]);
    results.push({
      ...cand,
      synopsis:
        cand.synopsis && !isLikelyEnglishText(cand.synopsis) && !cand.synopsis.endsWith('auf TMDB.')
          ? cand.synopsis
          : wiki?.extract || cand.synopsis,
      coverUrl: cand.coverUrl ?? covers[0],
      coverCandidates: covers,
    });
  }

  // 2. iTunes DE Filme (Fallback / Ergänzung — nur passende Titel übernehmen)
  const scoredItunesMovies = (movieResp?.results ?? [])
    .map((hit, idx) => {
      const title = (hit.trackName || '').trim();
      const yr = hit.releaseDate ? Number(hit.releaseDate.slice(0, 4)) : undefined;
      return {
        hit,
        title,
        yr: Number.isFinite(yr) ? yr : undefined,
        score: scoreTitleCandidateMatch(cleanQuery || trimmed, title, undefined, yearHint, yr, idx),
      };
    })
    .filter((entry) => Boolean(entry.title) && entry.score >= 30)
    .sort((a, b) => b.score - a.score);

  for (const { hit, title, yr } of scoredItunesMovies) {
    const key = `${normalizeTitleKey(title)}-${yr ?? ''}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    const mainCover = upscaleArtworkUrl(hit.artworkUrl100);
    const durMin = hit.trackTimeMillis ? Math.max(5, Math.round(hit.trackTimeMillis / 60000)) : undefined;
    results.push({
      id: `itunes-movie-${hit.trackId ?? results.length}`,
      title,
      kind: 'movie',
      year: yr,
      releaseDate: hit.releaseDate ? hit.releaseDate.slice(0, 10) : undefined,
      genre: hit.primaryGenreName || 'Film',
      synopsis:
        stripHtmlTags(hit.longDescription || hit.shortDescription) ||
        (results.length === 0 ? wiki?.extract : undefined) ||
        `${title}${hit.artistName ? ` · Regie: ${hit.artistName}` : ''}.`,
      coverUrl: mainCover,
      coverCandidates: dedupeCoverUrls([mainCover, ...allMovieCovers]),
      director: hit.artistName || undefined,
      durationMinutes: durMin,
      sourceLabel: 'iTunes DE',
    });
  }

  // 3. Wikipedia DE Fallback (nur hinzufügen, falls noch nicht als TMDB/iTunes-Titel enthalten oder zur Ergänzung)
  if (wiki?.extract) {
    const wikiTitle = cleanWikipediaDeTitle(wiki.title || cleanQuery);
    const wikiKey = `${normalizeTitleKey(wikiTitle)}-`;
    const alreadyHasExact = Array.from(seenKeys).some((k) => k.startsWith(wikiKey));
    if (!alreadyHasExact || results.length === 0) {
      const wCovers = dedupeCoverUrls([wiki.originalimage?.source, wiki.thumbnail?.source, ...allMovieCovers]);
      results.push({
        id: `wiki-movie-${Date.now()}`,
        title: wikiTitle,
        kind: 'movie',
        genre: 'Film',
        synopsis: wiki.extract,
        coverUrl: wCovers[0],
        coverCandidates: wCovers,
        sourceLabel: 'Wikipedia DE',
      });
    }
  }

  return results.slice(0, 14);
}

export async function enrichNasItemFromInternet(
  item: NasMediaItem,
  forceGermanRefresh = false
): Promise<NasMediaItem> {
  const isSeries = item.kind === 'series';
  const rawSeriesTitle = isSeries
    ? parseSeriesEpisodeInfo(item.title || item.uploadedFileName || '', item.nasPath).seriesTitle
    : '';
  const { query, yearHint: parsedYearHint, explicitTmdbId } = cleanMediaTitleForLookup(
    isSeries ? rawSeriesTitle || item.title : item.title || item.uploadedFileName || item.nasPath,
    item.nasPath
  );
  if (!query || query.length < 2) return item;
  const reliableItemYear =
    item.year >= 1920 && item.year < new Date().getFullYear() ? item.year : undefined;
  const yearHint = parsedYearHint ?? reliableItemYear;
  const verifiedTmdbHint =
    explicitTmdbId ??
    (item.tmdbVerified === true && !forceGermanRefresh && item.tmdbId > 0 ? item.tmdbId : undefined);

  const hasCustomCover = Boolean(item.customCoverUrl);
  const needsCover = !hasCustomCover && isPlaceholderCoverUrl(item.coverUrl);
  const needsSynopsis =
    !item.synopsis ||
    item.synopsis.startsWith('Beim NAS-Ordnerscan') ||
    item.synopsis.startsWith('Beim Live-NAS-Ordnerscan') ||
    item.synopsis.startsWith('Direkt auf das NAS hochgeladene') ||
    item.synopsis.startsWith('Serie „') ||
    (forceGermanRefresh && isLikelyEnglishText(item.synopsis));
  const needsMoreCovers = !item.coverCandidates || item.coverCandidates.length === 0;
  const needsGermanTitleOrTmdb =
    forceGermanRefresh &&
    (!item.originalTitle || !item.tmdbVerified || (item.tmdbId >= 100000 && item.tmdbId <= 999999));
  const needsEpisodePlots =
    isSeries &&
    Boolean(item.episodes?.length) &&
    (!item.episodesEnrichedAt || forceGermanRefresh) &&
    item.episodes!.some((ep) => isPlaceholderEpisodeSummary(ep.summary) || !ep.screenshotUrl);

  if (
    !needsCover &&
    !needsSynopsis &&
    !needsMoreCovers &&
    !needsGermanTitleOrTmdb &&
    !needsEpisodePlots
  ) {
    return item;
  }

  if (isSeries) {
    const [tmdbRes, wiki, itunesTv, tvMazeSearchHits] = await Promise.all([
      fetchBackendMetadataSearch(query, 'series', yearHint, verifiedTmdbHint),
      fetchWikipediaSummaryDE(query, 'series'),
      fetchExternalJson<ItunesMovieOrTvResp>(
        `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&country=de&entity=tvSeason&limit=6`,
        5500
      ),
      fetchExternalJson<Array<{ show?: TvMazeShow }>>(
        `https://api.tvmaze.com/search/shows?q=${encodeURIComponent(query)}`,
        6000
      ),
    ]);

    const tmdbSeriesPool = tmdbRes.candidates.filter((c) => c.kind === 'series');
    const bestTmdbScored = tmdbSeriesPool
      .map((c, idx) => ({
        c,
        score:
          verifiedTmdbHint && c.tmdbId === verifiedTmdbHint
            ? 120
            : scoreTitleCandidateMatch(query, c.title, c.originalTitle, yearHint, c.year, idx),
      }))
      .filter((entry) => entry.score >= 35)
      .sort((a, b) => b.score - a.score);
    const tmdbTop = bestTmdbScored[0]?.c;

    const bestTvMazeEntry = (tvMazeSearchHits ?? [])
      .map((h, idx) => {
        const sh = h.show;
        const yr = sh?.premiered ? Number(sh.premiered.slice(0, 4)) : undefined;
        return {
          show: sh,
          score: sh?.name
            ? scoreTitleCandidateMatch(query, sh.name, undefined, yearHint, yr, idx)
            : -100,
        };
      })
      .filter((entry) => Boolean(entry.show) && entry.score >= 35)
      .sort((a, b) => b.score - a.score)[0];
    const show = bestTvMazeEntry?.show ?? null;
    const showGallery = show?.id ? await fetchTvMazeShowCovers(show.id) : [];

    const bestItunesTv = (itunesTv?.results ?? [])
      .map((r, idx) => {
        const cleanItunesTitle = (r.artistName || r.collectionName || '')
          .replace(/[,:\s-]*(staffel|season)\s*\d+.*$/i, '')
          .trim();
        const yr = r.releaseDate ? Number(r.releaseDate.slice(0, 4)) : undefined;
        return {
          r,
          cleanTitle: cleanItunesTitle,
          score: scoreTitleCandidateMatch(query, cleanItunesTitle, undefined, yearHint, yr, idx),
        };
      })
      .filter((entry) => Boolean(entry.cleanTitle) && entry.score >= 35)
      .sort((a, b) => b.score - a.score)[0];

    const candidates = dedupeCoverUrls([
      item.customCoverUrl,
      ...(item.coverCandidates ?? []),
      ...(tmdbTop?.coverCandidates ?? []),
      upscaleArtworkUrl(show?.image?.original || show?.image?.medium),
      ...showGallery,
      ...(bestItunesTv ? [upscaleArtworkUrl(bestItunesTv.r.artworkUrl100)] : []),
      wiki?.originalimage?.source,
      wiki?.thumbnail?.source,
    ]);

    let nextEpisodes = item.episodes;
    let nextEpisodesEnrichedAt = item.episodesEnrichedAt;
    if (item.episodes && item.episodes.length > 0) {
      const seasons = Array.from(new Set(item.episodes.map((e) => e.season))).sort((a, b) => a - b);
      const fetchedEps = await fetchSeriesEpisodesMetadataOnline({
        tmdbId: tmdbTop?.tmdbId ?? (item.tmdbVerified ? item.tmdbId : undefined),
        title: tmdbTop?.title || query,
        seasons,
      });
      if (fetchedEps.length > 0) {
        const merged = applyEpisodeMetadataToNasEpisodes(item.episodes, fetchedEps);
        nextEpisodes = merged.episodes;
      }
      nextEpisodesEnrichedAt = new Date().toISOString();
    }

    if (tmdbTop) {
      const nextCover = needsCover ? candidates[0] ?? item.coverUrl : item.coverUrl;
      const germanSynopsis =
        tmdbTop.synopsis && !isLikelyEnglishText(tmdbTop.synopsis)
          ? tmdbTop.synopsis
          : wiki?.extract ||
            stripHtmlTags(bestItunesTv?.r.longDescription || bestItunesTv?.r.shortDescription) ||
            tmdbTop.synopsis ||
            item.synopsis;
      return {
        ...item,
        tmdbId: tmdbTop.tmdbId ?? item.tmdbId,
        tmdbVerified: true,
        metadataUpdatedAt: new Date().toISOString(),
        episodesEnrichedAt: nextEpisodesEnrichedAt,
        title: tmdbTop.title || rawSeriesTitle || query,
        originalTitle: tmdbTop.originalTitle ?? item.originalTitle,
        coverUrl: nextCover,
        coverCandidates: candidates.length > 0 ? candidates : item.coverCandidates,
        genre: tmdbTop.genre || item.genre,
        year: tmdbTop.year ?? item.year,
        releaseDate: tmdbTop.releaseDate ?? item.releaseDate,
        synopsis: germanSynopsis,
        cast: tmdbTop.cast && tmdbTop.cast.length > 0 ? tmdbTop.cast : item.cast,
        seriesStatus: tmdbTop.seriesStatus ?? item.seriesStatus,
        studio: tmdbTop.studio ?? item.studio,
        productionCountry: tmdbTop.productionCountry ?? item.productionCountry,
        fsk: tmdbTop.fsk ?? item.fsk,
        episodes: nextEpisodes,
      };
    }

    const firstItunes = bestItunesTv?.r;
    const itunesSeriesTitle = bestItunesTv?.cleanTitle || '';
    const germanSeriesTitle =
      (wiki?.title && wiki.title.length >= 2 ? wiki.title : '') ||
      itunesSeriesTitle ||
      show?.name ||
      rawSeriesTitle ||
      query;
    const origSeriesTitle =
      show?.name && normalizeTitleKey(show.name) !== normalizeTitleKey(germanSeriesTitle)
        ? show.name
        : item.originalTitle;

    if (show || wiki?.extract || firstItunes || nextEpisodes !== item.episodes) {
      const nextCover = needsCover ? candidates[0] ?? item.coverUrl : item.coverUrl;
      const yr = show?.premiered ? Number(show.premiered.slice(0, 4)) : item.year;
      return {
        ...item,
        metadataUpdatedAt: new Date().toISOString(),
        episodesEnrichedAt: nextEpisodesEnrichedAt,
        title: germanSeriesTitle,
        originalTitle: origSeriesTitle,
        coverUrl: nextCover,
        coverCandidates: candidates.length > 0 ? candidates : item.coverCandidates,
        genre:
          show?.genres && show.genres.length > 0
            ? show.genres.slice(0, 2).join(', ')
            : firstItunes?.primaryGenreName || item.genre,
        year: Number.isFinite(yr) && yr > 1920 ? yr : item.year,
        releaseDate: show?.premiered ? show.premiered.slice(0, 10) : item.releaseDate,
        synopsis:
          wiki?.extract ||
          stripHtmlTags(firstItunes?.longDescription || firstItunes?.shortDescription) ||
          stripHtmlTags(show?.summary) ||
          item.synopsis,
        seriesStatus: show ? mapTvMazeStatus(show.status) : item.seriesStatus,
        studio: show?.network?.name || show?.webChannel?.name || item.studio,
        productionCountry:
          formatProductionCountryDE(
            show?.network?.country || show?.webChannel?.country
              ? [
                  {
                    iso_3166_1: show?.network?.country?.code || show?.webChannel?.country?.code,
                    name: show?.network?.country?.name || show?.webChannel?.country?.name,
                  },
                ]
              : undefined
          ) ?? item.productionCountry,
        episodes: nextEpisodes,
      };
    }
    return item;
  }

  if (item.kind === 'music') {
    const music = await fetchExternalJson<ItunesMovieOrTvResp>(
      `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&country=de&media=music&limit=5`,
      6500
    );
    const scoredMusic = (music?.results ?? [])
      .map((r, idx) => ({
        r,
        score: scoreTitleCandidateMatch(query, r.trackName, r.collectionName, yearHint, undefined, idx),
      }))
      .filter((e) => e.score >= 30)
      .sort((a, b) => b.score - a.score);
    const hit = scoredMusic[0]?.r;
    if (hit) {
      const yr = hit.releaseDate ? Number(hit.releaseDate.slice(0, 4)) : item.year;
      const durMin = hit.trackTimeMillis
        ? Math.max(1, Math.round(hit.trackTimeMillis / 60000))
        : item.totalDurationMinutes;
      const titleClean =
        hit.artistName && hit.trackName
          ? `${hit.artistName} – ${hit.trackName}`
          : hit.trackName || item.title;
      const candidates = dedupeCoverUrls([
        item.customCoverUrl,
        ...(item.coverCandidates ?? []),
        ...scoredMusic.map((e) => upscaleArtworkUrl(e.r.artworkUrl100)),
      ]);
      return {
        ...item,
        title: titleClean,
        coverUrl: needsCover ? candidates[0] || item.coverUrl : item.coverUrl,
        coverCandidates: candidates.length > 0 ? candidates : item.coverCandidates,
        genre: hit.primaryGenreName || item.genre,
        year: Number.isFinite(yr) && yr > 1920 ? yr : item.year,
        director: hit.artistName || item.director,
        studio: hit.collectionName || item.studio,
        totalDurationMinutes: durMin,
        synopsis: needsSynopsis
          ? `${hit.trackName || query} von ${hit.artistName || 'Unbekannter Künstler'}${hit.collectionName ? ` (Album: ${hit.collectionName})` : ''}.`
          : item.synopsis,
      };
    }
    return item;
  }

  if (item.kind === 'movie' || item.kind === 'video') {
    const qTerm = yearHint ? `${query} ${yearHint}` : query;
    // Bei Filmen immer zuerst TMDB abfragen; Kandidaten anhand Titel + Jahr streng bewerten
    const tmdbRes = await fetchBackendMetadataSearch(query, 'movie', yearHint, verifiedTmdbHint);
    const scoredTmdbMovies = tmdbRes.candidates
      .filter((c) => c.kind === 'movie')
      .map((c, idx) => ({
        c,
        score:
          verifiedTmdbHint && c.tmdbId === verifiedTmdbHint
            ? 120
            : scoreTitleCandidateMatch(query, c.title, c.originalTitle, yearHint, c.year, idx),
      }))
      .filter((entry) => entry.score >= 35)
      .sort((a, b) => b.score - a.score);
    const tmdbTop = scoredTmdbMovies[0]?.c;
    const tmdbSynopsisOk = Boolean(
      tmdbTop?.synopsis &&
        !isLikelyEnglishText(tmdbTop.synopsis) &&
        !tmdbTop.synopsis.endsWith('auf TMDB.')
    );
    const tmdbCoversOk = (tmdbTop?.coverCandidates?.length ?? 0) > 0;

    const [movieResp, wiki] = await Promise.all([
      !tmdbTop || !tmdbCoversOk
        ? fetchExternalJson<ItunesMovieOrTvResp>(
            `https://itunes.apple.com/search?term=${encodeURIComponent(qTerm)}&country=de&media=movie&limit=8`,
            6500
          )
        : Promise.resolve(null),
      !tmdbTop || !tmdbSynopsisOk
        ? fetchWikipediaSummaryDE(tmdbTop?.title || query, 'movie')
        : Promise.resolve(null),
    ]);

    const scoredItunesMovies = (movieResp?.results ?? [])
      .map((r, idx) => {
        const yr = r.releaseDate ? Number(r.releaseDate.slice(0, 4)) : undefined;
        return {
          r,
          score: scoreTitleCandidateMatch(query, r.trackName, undefined, yearHint, yr, idx),
        };
      })
      .filter((entry) => Boolean(entry.r.trackName) && entry.score >= 35)
      .sort((a, b) => b.score - a.score);
    const hit = scoredItunesMovies[0]?.r;

    const candidates = dedupeCoverUrls([
      item.customCoverUrl,
      ...(item.coverCandidates ?? []),
      ...(tmdbTop?.coverCandidates ?? []),
      ...scoredItunesMovies.map((e) => upscaleArtworkUrl(e.r.artworkUrl100)),
      wiki?.originalimage?.source,
      wiki?.thumbnail?.source,
    ]);

    if (tmdbTop) {
      const bestCover = needsCover ? candidates[0] || item.coverUrl : item.coverUrl;
      const bestSynopsis =
        (tmdbTop.synopsis && !isLikelyEnglishText(tmdbTop.synopsis) ? tmdbTop.synopsis : '') ||
        stripHtmlTags(hit?.longDescription || hit?.shortDescription) ||
        wiki?.extract ||
        tmdbTop.synopsis ||
        item.synopsis;
      return {
        ...item,
        tmdbId: tmdbTop.tmdbId ?? item.tmdbId,
        tmdbVerified: true,
        metadataUpdatedAt: new Date().toISOString(),
        title: tmdbTop.title || hit?.trackName || query,
        originalTitle: tmdbTop.originalTitle ?? item.originalTitle,
        coverUrl: bestCover,
        coverCandidates: candidates.length > 0 ? candidates : item.coverCandidates,
        genre: tmdbTop.genre || hit?.primaryGenreName || item.genre,
        year: tmdbTop.year ?? item.year,
        releaseDate: tmdbTop.releaseDate ?? item.releaseDate,
        director: tmdbTop.director ?? hit?.artistName ?? item.director,
        studio: tmdbTop.studio ?? item.studio,
        productionCountry: tmdbTop.productionCountry ?? item.productionCountry,
        cast: tmdbTop.cast && tmdbTop.cast.length > 0 ? tmdbTop.cast : item.cast,
        totalDurationMinutes: tmdbTop.durationMinutes ?? item.totalDurationMinutes,
        fsk: tmdbTop.fsk ?? item.fsk,
        synopsis: bestSynopsis,
      };
    }

    if (hit || wiki?.extract) {
      const yr = hit?.releaseDate ? Number(hit.releaseDate.slice(0, 4)) : yearHint ?? item.year;
      const durMin = hit?.trackTimeMillis
        ? Math.max(5, Math.round(hit.trackTimeMillis / 60000))
        : item.totalDurationMinutes;
      const bestCover = needsCover ? candidates[0] || item.coverUrl : item.coverUrl;
      const bestTitle = hit?.trackName || (wiki?.title ? cleanWikipediaDeTitle(wiki.title) : '') || query;
      const bestSynopsis =
        stripHtmlTags(hit?.longDescription || hit?.shortDescription) ||
        wiki?.extract ||
        item.synopsis;
      return {
        ...item,
        metadataUpdatedAt: new Date().toISOString(),
        title: bestTitle,
        coverUrl: bestCover,
        coverCandidates: candidates.length > 0 ? candidates : item.coverCandidates,
        genre: hit?.primaryGenreName || item.genre,
        year: Number.isFinite(yr) && yr > 1920 ? yr : item.year,
        releaseDate: hit?.releaseDate ? hit.releaseDate.slice(0, 10) : item.releaseDate,
        director: hit?.artistName || item.director,
        totalDurationMinutes: durMin,
        synopsis: bestSynopsis,
      };
    }
  }

  return item;
}

export async function enrichNasCatalogFromInternet(
  items: NasMediaItem[],
  maxItems = 24,
  forceGermanRefresh = false
): Promise<{ items: NasMediaItem[]; enrichedCount: number; remainingCount: number }> {
  const rawCandidates = items.filter((item) => {
    if (item.kind === 'image' || item.kind === 'other') return false;
    const needsCover = !item.customCoverUrl && isPlaceholderCoverUrl(item.coverUrl);
    const needsSynopsis =
      !item.synopsis ||
      item.synopsis.startsWith('Beim NAS-Ordnerscan') ||
      item.synopsis.startsWith('Beim Live-NAS-Ordnerscan') ||
      item.synopsis.startsWith('Direkt auf das NAS hochgeladene') ||
      item.synopsis.startsWith('Serie „') ||
      (forceGermanRefresh && isLikelyEnglishText(item.synopsis));
    const needsGermanTmdb =
      forceGermanRefresh &&
      (item.kind === 'movie' || item.kind === 'series') &&
      (!item.originalTitle || !item.tmdbVerified || (item.tmdbId >= 100000 && item.tmdbId <= 999999));
    const needsEpisodePlots =
      item.kind === 'series' &&
      Boolean(item.episodes?.length) &&
      (!item.episodesEnrichedAt || forceGermanRefresh) &&
      item.episodes!.some((ep) => isPlaceholderEpisodeSummary(ep.summary) || !ep.screenshotUrl);
    return needsCover || needsSynopsis || needsGermanTmdb || needsEpisodePlots;
  });

  if (rawCandidates.length === 0) {
    return { items, enrichedCount: 0, remainingCount: 0 };
  }

  // Serien und Filme immer priorisieren, danach Musik/Videos
  const priorityWeight = (kind: MediaKind) =>
    kind === 'series' ? 0 : kind === 'movie' ? 1 : kind === 'music' ? 2 : 3;
  const candidates = [...rawCandidates].sort((a, b) => priorityWeight(a.kind) - priorityWeight(b.kind));

  const batch = candidates.slice(0, maxItems);
  const updatedById = new Map<string, NasMediaItem>();
  let enrichedCount = 0;

  // Begrenzte Parallelität (4 gleichzeitige Lookups)
  for (let i = 0; i < batch.length; i += 4) {
    const chunk = batch.slice(i, i + 4);
    const results = await Promise.all(
      chunk.map((it) => enrichNasItemFromInternet(it, forceGermanRefresh).catch(() => it))
    );
    for (let j = 0; j < chunk.length; j += 1) {
      const orig = chunk[j];
      const next = results[j];
      if (
        next.coverUrl !== orig.coverUrl ||
        next.synopsis !== orig.synopsis ||
        next.title !== orig.title ||
        next.tmdbId !== orig.tmdbId ||
        next.tmdbVerified !== orig.tmdbVerified ||
        next.productionCountry !== orig.productionCountry ||
        next.episodes !== orig.episodes ||
        next.episodesEnrichedAt !== orig.episodesEnrichedAt ||
        (next.coverCandidates?.length ?? 0) !== (orig.coverCandidates?.length ?? 0)
      ) {
        enrichedCount += 1;
        updatedById.set(orig.id, next);
      }
    }
  }

  const remainingCount = Math.max(0, candidates.length - batch.length);
  if (enrichedCount === 0) {
    return { items, enrichedCount: 0, remainingCount };
  }

  return {
    items: items.map((it) => updatedById.get(it.id) ?? it),
    enrichedCount,
    remainingCount,
  };
}

interface RawSeasonLookupCacheEntry {
  cachedAt: string;
  sourceLabel: string;
  seasons: Array<{
    season: number;
    name: string;
    premiereDate?: string | null;
    endDate?: string | null;
    episodeOrder?: number;
    episodes: SeriesMissingEpisodeInfo[];
  }>;
}

const SERIES_SEASONS_RAW_CACHE_KEY = 'entencenter_series_seasons_raw_v1';

function readCachedRawSeriesSeasons(seriesKey: string): RawSeasonLookupCacheEntry | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SERIES_SEASONS_RAW_CACHE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, RawSeasonLookupCacheEntry>;
    const entry = map?.[seriesKey];
    if (!entry || !entry.cachedAt) return null;
    const ageMs = Date.now() - Date.parse(entry.cachedAt);
    if (Number.isNaN(ageMs) || ageMs > 12 * 60 * 60 * 1000) return null;
    return entry;
  } catch {
    return null;
  }
}

function writeCachedRawSeriesSeasons(seriesKey: string, entry: RawSeasonLookupCacheEntry): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(SERIES_SEASONS_RAW_CACHE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, RawSeasonLookupCacheEntry>) : {};
    map[seriesKey] = entry;
    const keys = Object.keys(map);
    if (keys.length > 80) {
      keys
        .sort((a, b) => Date.parse(map[a]?.cachedAt ?? '0') - Date.parse(map[b]?.cachedAt ?? '0'))
        .slice(0, keys.length - 80)
        .forEach((k) => {
          delete map[k];
        });
    }
    window.localStorage.setItem(SERIES_SEASONS_RAW_CACHE_KEY, JSON.stringify(map));
  } catch {
    // localStorage optional
  }
}

interface TvMazeSeasonRaw {
  id?: number;
  number?: number;
  name?: string;
  episodeOrder?: number | null;
  premiereDate?: string | null;
  endDate?: string | null;
}

interface TvMazeEpisodeRaw {
  id?: number;
  name?: string;
  season?: number;
  number?: number;
  airdate?: string | null;
  runtime?: number | null;
  summary?: string | null;
}

interface TvMazeShowWithSeasonsResp extends TvMazeShow {
  _embedded?: {
    seasons?: TvMazeSeasonRaw[];
    episodes?: TvMazeEpisodeRaw[];
    cast?: Array<{ person?: { name?: string } }>;
  };
}

export async function fetchSeriesMissingSeasonsFromInternet(
  item: NasMediaItem,
  calendarReleases: CalendarRelease[] = [],
  options?: { offlineOnly?: boolean }
): Promise<SeriesMissingSeasonInfo[]> {
  if (item.kind !== 'series') return [];

  const cleanPrimary =
    parseSeriesEpisodeInfo(item.title, item.nasPath).seriesTitle ||
    cleanMediaTitleForLookup(item.title).query ||
    item.title;
  const cleanOriginal = item.originalTitle
    ? parseSeriesEpisodeInfo(item.originalTitle).seriesTitle ||
      cleanMediaTitleForLookup(item.originalTitle).query ||
      item.originalTitle
    : '';
  const seriesKey = normalizeTitleKey(cleanPrimary || item.title);
  if (!seriesKey) return [];

  const todayIso = new Date().toISOString().slice(0, 10);

  let rawEntry = readCachedRawSeriesSeasons(seriesKey);
  if (!rawEntry && options?.offlineOnly) {
    rawEntry = {
      cachedAt: new Date().toISOString(),
      sourceLabel: 'NAS-Katalog',
      seasons: [],
    };
  } else if (!rawEntry) {
    const candidatesToTry = Array.from(
      new Set([cleanPrimary, cleanOriginal].map((s) => s.trim()).filter((s) => s.length >= 2))
    );

    let tvMazeDetail: TvMazeShowWithSeasonsResp | null = null;
    for (const q of candidatesToTry) {
      const single = await fetchExternalJson<TvMazeShowWithSeasonsResp>(
        `https://api.tvmaze.com/singlesearch/shows?q=${encodeURIComponent(q)}&embed[]=seasons&embed[]=episodes`,
        6500
      );
      if (single && (single._embedded?.seasons?.length || single._embedded?.episodes?.length)) {
        tvMazeDetail = single;
        break;
      }
      const hits = await fetchExternalJson<Array<{ show?: TvMazeShow }>>(
        `https://api.tvmaze.com/search/shows?q=${encodeURIComponent(q)}`,
        5500
      );
      const firstId = hits?.[0]?.show?.id;
      if (firstId) {
        const detailed = await fetchExternalJson<TvMazeShowWithSeasonsResp>(
          `https://api.tvmaze.com/shows/${firstId}?embed[]=seasons&embed[]=episodes`,
          6500
        );
        if (detailed && (detailed._embedded?.seasons?.length || detailed._embedded?.episodes?.length)) {
          tvMazeDetail = detailed;
          break;
        }
      }
    }

    const itunesQuery = candidatesToTry[0] || item.title;
    const itunesSeasons = await fetchExternalJson<{
      results?: Array<{
        collectionName?: string;
        artistName?: string;
        trackCount?: number;
        releaseDate?: string;
      }>;
    }>(
      `https://itunes.apple.com/search?term=${encodeURIComponent(itunesQuery)}&country=de&entity=tvSeason&limit=25`,
      5500
    );

    const seasonsMap = new Map<
      number,
      {
        season: number;
        name: string;
        premiereDate?: string | null;
        endDate?: string | null;
        episodeOrder?: number;
        episodes: SeriesMissingEpisodeInfo[];
      }
    >();

    if (tvMazeDetail) {
      const rawSeasons = tvMazeDetail._embedded?.seasons ?? [];
      const rawEpisodes = tvMazeDetail._embedded?.episodes ?? [];

      for (const s of rawSeasons) {
        const num = Number(s.number);
        if (!Number.isInteger(num) || num <= 0) continue;
        const premiere = typeof s.premiereDate === 'string' && s.premiereDate.trim() ? s.premiereDate.trim().slice(0, 10) : null;
        seasonsMap.set(num, {
          season: num,
          name: s.name?.trim() ? `Staffel ${num} · ${s.name.trim()}` : `Staffel ${num}`,
          premiereDate: premiere,
          endDate: typeof s.endDate === 'string' && s.endDate.trim() ? s.endDate.trim().slice(0, 10) : null,
          episodeOrder: typeof s.episodeOrder === 'number' && s.episodeOrder > 0 ? s.episodeOrder : undefined,
          episodes: [],
        });
      }

      for (const ep of rawEpisodes) {
        const sNum = Number(ep.season);
        const eNum = Number(ep.number);
        if (!Number.isInteger(sNum) || sNum <= 0 || !Number.isInteger(eNum) || eNum <= 0) continue;
        const airdate = typeof ep.airdate === 'string' && ep.airdate.trim() ? ep.airdate.trim().slice(0, 10) : null;
        const seasonBucket = seasonsMap.get(sNum) ?? {
          season: sNum,
          name: `Staffel ${sNum}`,
          premiereDate: airdate,
          endDate: null,
          episodes: [],
        };
        if (!seasonBucket.premiereDate && airdate) {
          seasonBucket.premiereDate = airdate;
        }
        // Nur bereits ausgestrahlte Folgen aufnehmen (oder Folgen einer bereits gestarteten Staffel ohne künftiges Airdate)
        const isFutureAirdate = Boolean(airdate && airdate > todayIso);
        if (!isFutureAirdate) {
          seasonBucket.episodes.push({
            season: sNum,
            episode: eNum,
            title: ep.name?.trim() || `Folge ${eNum}`,
            airdate,
            runtimeMinutes: typeof ep.runtime === 'number' && ep.runtime > 0 ? ep.runtime : item.totalDurationMinutes || 45,
            summary: stripHtmlTags(ep.summary) || undefined,
          });
        }
        seasonsMap.set(sNum, seasonBucket);
      }
    }

    // Ergänzung durch iTunes DE tvSeason (falls TVMaze Staffeln fehlen oder deutsche Staffeldaten vorhanden sind)
    const normArtistTarget = normalizeTitleKey(cleanPrimary);
    for (const r of itunesSeasons?.results ?? []) {
      const colName = r.collectionName?.trim() ?? '';
      const artistNorm = normalizeTitleKey(r.artistName ?? '');
      if (artistNorm && normArtistTarget && !artistNorm.includes(normArtistTarget) && !normArtistTarget.includes(artistNorm)) {
        continue;
      }
      const m = /(?:staffel|season)\s*(\d{1,2})/i.exec(colName);
      if (!m) continue;
      const sNum = Number(m[1]);
      if (!Number.isInteger(sNum) || sNum <= 0) continue;
      const relDate = r.releaseDate ? r.releaseDate.slice(0, 10) : null;
      if (relDate && relDate > todayIso) continue;
      const existing = seasonsMap.get(sNum);
      if (!existing) {
        seasonsMap.set(sNum, {
          season: sNum,
          name: `Staffel ${sNum}`,
          premiereDate: relDate,
          endDate: null,
          episodeOrder: typeof r.trackCount === 'number' && r.trackCount > 0 ? r.trackCount : undefined,
          episodes: [],
        });
      } else {
        if (!existing.premiereDate && relDate) existing.premiereDate = relDate;
        if (!existing.episodeOrder && typeof r.trackCount === 'number' && r.trackCount > 0) {
          existing.episodeOrder = r.trackCount;
        }
      }
    }

    // Nur Staffeln behalten, die bereits erschienen sind
    const releasedSeasons = Array.from(seasonsMap.values())
      .filter((s) => {
        if (s.episodes.length > 0) return true;
        if (s.premiereDate && s.premiereDate <= todayIso) return true;
        return false;
      })
      .map((s) => ({
        ...s,
        episodes: s.episodes.sort((a, b) => a.episode - b.episode),
      }))
      .sort((a, b) => a.season - b.season);

    rawEntry = {
      cachedAt: new Date().toISOString(),
      sourceLabel: tvMazeDetail ? 'TVMaze / Serien-Archiv' : 'iTunes / Serienkalender',
      seasons: releasedSeasons,
    };
    if (releasedSeasons.length > 0) {
      writeCachedRawSeriesSeasons(seriesKey, rawEntry);
    }
  }

  // Auch bereits ausgestrahlte Episoden aus dem internen Serienkalender ergänzen
  const mergedSeasonsMap = new Map<
    number,
    {
      season: number;
      name: string;
      premiereDate?: string | null;
      endDate?: string | null;
      episodeOrder?: number;
      episodes: SeriesMissingEpisodeInfo[];
    }
  >();

  for (const s of rawEntry.seasons) {
    mergedSeasonsMap.set(s.season, {
      ...s,
      episodes: [...s.episodes],
    });
  }

  for (const cal of calendarReleases) {
    if (!cal.isAvailableNow && cal.releaseDate > todayIso) continue;
    const calNorm = normalizeTitleKey(cal.seriesTitle);
    const matchesSeries =
      (cal.nasMatch.nasMediaId && cal.nasMatch.nasMediaId === item.id) ||
      calNorm === seriesKey ||
      (cleanOriginal && calNorm === normalizeTitleKey(cleanOriginal));
    if (!matchesSeries || cal.seasonNumber <= 0) continue;

    const bucket = mergedSeasonsMap.get(cal.seasonNumber) ?? {
      season: cal.seasonNumber,
      name: `Staffel ${cal.seasonNumber}`,
      premiereDate: cal.releaseDate,
      endDate: null,
      episodes: [],
    };
    if (!bucket.episodes.some((e) => e.episode === cal.episodeNumber)) {
      bucket.episodes.push({
        season: cal.seasonNumber,
        episode: cal.episodeNumber,
        title: cal.episodeTitle || `Folge ${cal.episodeNumber}`,
        airdate: cal.releaseDate,
        runtimeMinutes: item.totalDurationMinutes || 45,
        summary: cal.synopsis || undefined,
      });
    }
    mergedSeasonsMap.set(cal.seasonNumber, bucket);
  }

  // Mit den lokal auf dem NAS vorhandenen Folgen abgleichen
  const nasBySeason = new Map<number, Set<number>>();
  for (const ep of item.episodes ?? []) {
    const set = nasBySeason.get(ep.season) ?? new Set<number>();
    set.add(ep.episode);
    nasBySeason.set(ep.season, set);
  }

  const missingOut: SeriesMissingSeasonInfo[] = [];
  const sortedSeasons = Array.from(mergedSeasonsMap.values()).sort((a, b) => a.season - b.season);

  for (const s of sortedSeasons) {
    const nasEps = nasBySeason.get(s.season) ?? new Set<number>();
    const isCompletelyMissingFromNas = nasEps.size === 0;
    const missingEpisodes = s.episodes
      .filter((ep) => !nasEps.has(ep.episode))
      .sort((a, b) => a.episode - b.episode);

    if (isCompletelyMissingFromNas) {
      const totalCount = Math.max(missingEpisodes.length, s.episodeOrder ?? 0, 1);
      const effectiveEpisodes =
        missingEpisodes.length > 0
          ? missingEpisodes
          : Array.from({ length: totalCount }, (_, idx) => ({
              season: s.season,
              episode: idx + 1,
              title: `Folge ${idx + 1}`,
              airdate: s.premiereDate ?? null,
              runtimeMinutes: item.totalDurationMinutes || 45,
            }));
      missingOut.push({
        season: s.season,
        name: s.name,
        premiereDate: s.premiereDate ?? null,
        endDate: s.endDate ?? null,
        totalEpisodeCount: totalCount,
        missingEpisodeCount: effectiveEpisodes.length,
        isCompletelyMissingFromNas: true,
        episodes: effectiveEpisodes,
        sourceLabel: rawEntry.sourceLabel,
      });
    } else if (missingEpisodes.length > 0) {
      const totalCount = Math.max(s.episodes.length, s.episodeOrder ?? 0, nasEps.size + missingEpisodes.length);
      missingOut.push({
        season: s.season,
        name: s.name,
        premiereDate: s.premiereDate ?? null,
        endDate: s.endDate ?? null,
        totalEpisodeCount: totalCount,
        missingEpisodeCount: missingEpisodes.length,
        isCompletelyMissingFromNas: false,
        episodes: missingEpisodes,
        sourceLabel: rawEntry.sourceLabel,
      });
    }
  }

  return missingOut;
}

export interface MediaTrailerOption {
  id: string;
  key: string;
  name: string;
  type: string;
  language: string;
  official: boolean;
  embedUrl: string;
}

export async function fetchMediaTrailersOnline(params: {
  tmdbId?: number;
  title: string;
  year?: number;
  kind: 'movie' | 'series' | 'video';
}): Promise<{ tmdbConfigured: boolean; tmdbId: number | null; trailers: MediaTrailerOption[] }> {
  const effectiveKind: 'movie' | 'series' = params.kind === 'series' ? 'series' : 'movie';
  const cleanTitle = params.title.trim();
  const validTmdbId =
    params.tmdbId && Number.isFinite(params.tmdbId) && params.tmdbId > 0
      ? Math.round(params.tmdbId)
      : undefined;

  if (!validTmdbId && cleanTitle.length < 2) {
    return { tmdbConfigured: false, tmdbId: null, trailers: [] };
  }

  if (metadataSearchAuthToken) {
    try {
      const qs = new URLSearchParams({ kind: effectiveKind });
      if (validTmdbId) qs.set('tmdbId', String(validTmdbId));
      if (cleanTitle) qs.set('q', cleanTitle);
      if (params.year && params.year >= 1888 && params.year <= 2040) {
        qs.set('year', String(Math.round(params.year)));
      }
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 8500) : null;
      try {
        const resp = await fetch(resolveNasUrl(`/api/nas/metadata/trailer?${qs.toString()}`), {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${metadataSearchAuthToken}`,
          },
          signal: controller?.signal,
        });
        if (resp.ok) {
          const data = (await resp.json()) as {
            tmdbConfigured?: boolean;
            tmdbId?: number | null;
            trailers?: MediaTrailerOption[];
          };
          const trailers = (Array.isArray(data.trailers) ? data.trailers : []).filter(
            (t) =>
              t &&
              typeof t.key === 'string' &&
              /^[A-Za-z0-9_-]{6,20}$/.test(t.key.trim())
          );
          return {
            tmdbConfigured: Boolean(data.tmdbConfigured),
            tmdbId: typeof data.tmdbId === 'number' ? data.tmdbId : null,
            trailers,
          };
        }
      } finally {
        if (timer) clearTimeout(timer);
      }
    } catch {
      // Fallback below on direct Bridge TMDB credentials if present
    }
  }

  const { apiKey, readToken } = getEffectiveBridgeTmdbCredentials();
  if (!apiKey && !readToken) {
    return { tmdbConfigured: false, tmdbId: null, trailers: [] };
  }

  let targetId = validTmdbId;
  if (!targetId && cleanTitle.length >= 2) {
    const searchRes = await fetchDirectTmdbMetadataSearch(
      cleanTitle,
      effectiveKind,
      params.year
    );
    const best = searchRes.candidates[0];
    if (best?.tmdbId && best.tmdbId > 0) {
      targetId = best.tmdbId;
    }
  }

  if (!targetId) {
    return { tmdbConfigured: true, tmdbId: null, trailers: [] };
  }

  interface DirectTmdbVideosResp {
    results?: Array<{
      id?: string;
      key?: string;
      name?: string;
      site?: string;
      type?: string;
      official?: boolean;
      iso_639_1?: string;
    }>;
  }

  const endpointPrefix =
    effectiveKind === 'series' ? `/tv/${targetId}/videos` : `/movie/${targetId}/videos`;
  let videoResp = await fetchDirectTmdbJson<DirectTmdbVideosResp>(
    endpointPrefix,
    { language: 'de-DE', include_video_language: 'de,en,null' },
    6500
  );
  if (!videoResp?.results || videoResp.results.length === 0) {
    videoResp = await fetchDirectTmdbJson<DirectTmdbVideosResp>(
      endpointPrefix,
      { language: 'en-US' },
      6500
    );
  }

  const seenKeys = new Set<string>();
  const validYoutube = (videoResp?.results ?? []).filter((v) => {
    const key = (v.key ?? '').trim();
    if (v.site !== 'YouTube' || !/^[A-Za-z0-9_-]{6,20}$/.test(key)) return false;
    if (seenKeys.has(key)) return false;
    seenKeys.add(key);
    return true;
  });

  const typeScore = (t?: string) => (t === 'Trailer' ? 3 : t === 'Teaser' ? 2 : 1);
  const langScore = (l?: string) => (l === 'de' ? 3 : l === 'en' ? 2 : 1);

  validYoutube.sort((a, b) => {
    const td = typeScore(b.type) - typeScore(a.type);
    if (td !== 0) return td;
    const ld = langScore(b.iso_639_1) - langScore(a.iso_639_1);
    if (ld !== 0) return ld;
    return Number(Boolean(b.official)) - Number(Boolean(a.official));
  });

  const preferred = validYoutube.filter((v) => v.type === 'Trailer' || v.type === 'Teaser');
  const finalRaw = (preferred.length > 0 ? preferred : validYoutube).slice(0, 8);

  return {
    tmdbConfigured: true,
    tmdbId: targetId,
    trailers: finalRaw.map((v, idx) => {
      const key = v.key!.trim();
      return {
        id: v.id || `tmdb-vid-${key}-${idx}`,
        key,
        name: v.name?.trim() || 'Offizieller Trailer',
        type: v.type?.trim() || 'Trailer',
        language: (v.iso_639_1 || 'en').toUpperCase(),
        official: Boolean(v.official),
        embedUrl: `https://www.youtube-nocookie.com/embed/${key}?autoplay=1&rel=0&modestbranding=1`,
      };
    }),
  };
}

async function fetchItunesMovieBridgeHelper(
  title: string,
  yearHint?: number
): Promise<{
  synopsis?: string;
  director?: string;
  trailerVideoUrl?: string;
  trailerLabel?: string;
}> {
  const cleanTitle = title.trim();
  if (cleanTitle.length < 2) return {};
  try {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(
      cleanTitle
    )}&country=de&entity=movie&limit=5`;
    const data = await fetchExternalJson<{
      results?: Array<{
        trackName?: string;
        artistName?: string;
        releaseDate?: string;
        longDescription?: string;
        shortDescription?: string;
        previewUrl?: string;
      }>;
    }>(url, 4500);
    const results = data?.results ?? [];
    if (results.length === 0) return {};
    const targetKey = normalizeTitleKey(cleanTitle);
    const ranked = results
      .map((r, idx) => {
        const key = normalizeTitleKey(r.trackName || '');
        let score = 0;
        if (key === targetKey) score += 100;
        else if (key && targetKey && (key.includes(targetKey) || targetKey.includes(key))) score += 55;
        else score -= 30;
        const relYr = r.releaseDate ? Number(r.releaseDate.slice(0, 4)) : undefined;
        if (yearHint && relYr) {
          if (Math.abs(yearHint - relYr) <= 1) score += 20;
          else score -= 25;
        }
        return { r, score: score - idx };
      })
      .sort((a, b) => b.score - a.score);
    const best = ranked[0];
    if (!best || best.score < 35) return {};
    const desc = (best.r.longDescription || best.r.shortDescription || '').trim();
    const safePreview = isSafeHttpsTrailerUrl(best.r.previewUrl);
    return {
      ...(!isGenericFilmStartSynopsis(desc) ? { synopsis: desc } : {}),
      ...(best.r.artistName?.trim() ? { director: best.r.artistName.trim() } : {}),
      ...(safePreview
        ? { trailerVideoUrl: safePreview, trailerLabel: 'Vorschau (Apple TV)' }
        : {}),
    };
  } catch {
    return {};
  }
}

export interface FilmStartDetailsAndTrailersResult {
  synopsis?: string;
  director?: string;
  cast?: string[];
  posterUrl?: string;
  tmdbId?: number | null;
  trailerKey?: string;
  trailerVideoUrl?: string;
  trailerLabel?: string;
  trailers: MediaTrailerOption[];
}

export async function fetchFilmStartDetailsAndTrailers(
  release: Pick<
    FilmStartRelease,
    'id' | 'title' | 'releaseDate' | 'synopsis' | 'tmdbId' | 'sourceUrl' | 'trailerKey' | 'trailerVideoUrl' | 'trailerLabel'
  >
): Promise<FilmStartDetailsAndTrailersResult> {
  const yearRaw = Number(release.releaseDate?.slice(0, 4));
  const yearHint = Number.isFinite(yearRaw) && yearRaw >= 1900 && yearRaw <= 2040 ? yearRaw : undefined;

  if (metadataSearchAuthToken) {
    try {
      const qs = new URLSearchParams({
        id: release.id,
        title: release.title,
      });
      if (yearHint) qs.set('year', String(yearHint));
      if (release.tmdbId) qs.set('tmdbId', String(release.tmdbId));
      if (release.sourceUrl) qs.set('sourceUrl', release.sourceUrl);
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 9000) : null;
      try {
        const resp = await fetch(resolveNasUrl(`/api/nas/filmstarts/details?${qs.toString()}`), {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${metadataSearchAuthToken}`,
          },
          signal: controller?.signal,
        });
        if (resp.ok) {
          const data = (await resp.json()) as Partial<FilmStartDetailsAndTrailersResult>;
          const safeTrailers = (Array.isArray(data.trailers) ? data.trailers : []).filter(
            (t) => t && typeof t.key === 'string' && /^[A-Za-z0-9_-]{6,20}$/.test(t.key.trim())
          );
          const safeVideo = isSafeHttpsTrailerUrl(data.trailerVideoUrl);
          return {
            synopsis:
              data.synopsis && !isGenericFilmStartSynopsis(data.synopsis)
                ? data.synopsis.trim()
                : undefined,
            director: data.director,
            cast: Array.isArray(data.cast) ? data.cast : undefined,
            posterUrl: data.posterUrl,
            tmdbId: typeof data.tmdbId === 'number' ? data.tmdbId : release.tmdbId ?? null,
            trailerKey:
              data.trailerKey && /^[A-Za-z0-9_-]{6,20}$/.test(data.trailerKey)
                ? data.trailerKey
                : safeTrailers[0]?.key,
            trailerVideoUrl: safeVideo,
            trailerLabel: data.trailerLabel,
            trailers: safeTrailers,
          };
        }
      } finally {
        if (timer) clearTimeout(timer);
      }
    } catch {
      // Fallback unten
    }
  }

  let synopsis = !isGenericFilmStartSynopsis(release.synopsis) ? release.synopsis.trim() : undefined;
  let director: string | undefined;
  let trailerVideoUrl = isSafeHttpsTrailerUrl(release.trailerVideoUrl);
  let trailerLabel = release.trailerLabel;
  let trailers: MediaTrailerOption[] = [];
  let resolvedTmdbId: number | null = release.tmdbId ?? null;

  const trailerPromise = fetchMediaTrailersOnline({
    tmdbId: release.tmdbId,
    title: release.title,
    year: yearHint,
    kind: 'movie',
  });

  const itunesPromise =
    !synopsis || !trailerVideoUrl
      ? fetchItunesMovieBridgeHelper(release.title, yearHint)
      : Promise.resolve({});

  const wikiPromise = !synopsis
    ? fetchWikipediaSummaryDE(release.title, 'movie')
    : Promise.resolve(null);

  const [trailerRes, itunesRes, wikiRes] = await Promise.all([
    trailerPromise.catch(() => ({ tmdbConfigured: false, tmdbId: null, trailers: [] })),
    itunesPromise.catch(() => ({})),
    wikiPromise.catch(() => null),
  ]);

  if (trailerRes.trailers.length > 0) {
    trailers = trailerRes.trailers;
  }
  if (trailerRes.tmdbId) {
    resolvedTmdbId = trailerRes.tmdbId;
  }

  if (trailers.length === 0 && release.trailerKey && /^[A-Za-z0-9_-]{6,20}$/.test(release.trailerKey)) {
    trailers = [
      {
        id: `filmstart-yt-${release.trailerKey}`,
        key: release.trailerKey,
        name: release.trailerLabel || 'Offizieller Trailer',
        type: 'Trailer',
        language: 'DE',
        official: true,
        embedUrl: `https://www.youtube-nocookie.com/embed/${release.trailerKey}?autoplay=1&rel=0&modestbranding=1`,
      },
    ];
  }

  if (!synopsis && wikiRes?.extract && !isGenericFilmStartSynopsis(wikiRes.extract)) {
    synopsis = wikiRes.extract.trim();
  }
  const itunesTyped = itunesRes as {
    synopsis?: string;
    director?: string;
    trailerVideoUrl?: string;
    trailerLabel?: string;
  };
  if (!synopsis && itunesTyped.synopsis) {
    synopsis = itunesTyped.synopsis;
  }
  if (!director && itunesTyped.director) {
    director = itunesTyped.director;
  }
  if (!trailerVideoUrl && itunesTyped.trailerVideoUrl) {
    trailerVideoUrl = itunesTyped.trailerVideoUrl;
    trailerLabel = trailerLabel || itunesTyped.trailerLabel;
  }

  return {
    synopsis,
    director,
    tmdbId: resolvedTmdbId,
    trailerKey: trailers[0]?.key ?? release.trailerKey,
    trailerVideoUrl,
    trailerLabel,
    trailers,
  };
}

