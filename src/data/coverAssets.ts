export const DEFAULT_ASSISTANT_AVATAR_URL = '/assets/assistant_duck_avatar.jpg';

export const MISSING_MEDIA_COVER_URL = '/assets/missing_media_cover.jpg';

export const MARCENTE_ASSETS = {
  duckMascot: '/assets/marcente_duck_mascot_1794527516120.jpg',
  assistantDuckAvatar: '/assets/assistant_duck_avatar.jpg',
  missingMediaCover: MISSING_MEDIA_COVER_URL,
  posterDarkMatter: '/assets/poster_dark_matter_1794527516073.jpg',
  posterCyberBerlin: '/assets/poster_cyber_berlin_1794527516776.jpg',
  posterNordicCrime: '/assets/poster_nordic_crime_1794527516622.jpg',
  posterAlpineDoc: '/assets/poster_alpine_doc_1794527516517.jpg',
  coverNasBilder: '/assets/cover_nas_bilder_1794644219299.jpg',
  coverNasMusik: '/assets/cover_nas_musik_1794644219223.jpg',
  coverNasVideo: '/assets/cover_nas_video_1794644220724.jpg',
  coverNasSonstiges: '/assets/cover_nas_sonstiges_1794644220792.jpg',
  stillSchattenwald: '/assets/still_schattenwald_forest_1794572323679.jpg',
  stillNordsee: '/assets/still_nordsee_lighthouse_1794572324833.jpg',
  stillFrankfurt: '/assets/still_frankfurt_datacenter_1794572325110.jpg',
  stillGrenzgrat: '/assets/still_grenzgrat_glacier_1794572325959.jpg',
  stillElbe: '/assets/still_elbe_harbor_1794572326134.jpg',
} as const;

export const DEMO_SEED_MEDIA_IDS = new Set([
  'nas-dark-01',
  'nas-nordic-02',
  'nas-berlin-03',
  'nas-alpen-04',
  'nas-krypto-05',
  'nas-bergwacht-06',
  'nas-bunker-07',
  'nas-leuchtturm-08',
  'nas-elbe-09',
  'nas-scificom-21',
  'nas-scificom-22',
  'nas-krimithrill-23',
]);

export function isLegacyPosterPlaceholderUrl(url?: string | null): boolean {
  if (!url || !url.trim()) return false;
  return /poster_dark_matter|poster_cyber_berlin|poster_nordic_crime|poster_alpine_doc/i.test(
    url.trim()
  );
}

export function resolveFallbackPosterForKind(kind?: string | null): string {
  switch (kind) {
    case 'image':
      return MARCENTE_ASSETS.coverNasBilder;
    case 'music':
      return MARCENTE_ASSETS.coverNasMusik;
    case 'video':
      return MARCENTE_ASSETS.coverNasVideo;
    case 'other':
      return MARCENTE_ASSETS.coverNasSonstiges;
    case 'movie':
    case 'series':
    default:
      return MISSING_MEDIA_COVER_URL;
  }
}

export function resolveEffectiveMediaCoverUrl(item: {
  id?: string | null;
  kind?: string | null;
  coverUrl?: string | null;
  customCoverUrl?: string | null;
  coverKey?: string | null;
}): string {
  const custom = (item.customCoverUrl ?? '').trim();
  if (custom) return custom;

  const coverFromUrl = (item.coverUrl ?? '').trim();
  const coverFromKey =
    item.coverKey && item.coverKey in MARCENTE_ASSETS
      ? MARCENTE_ASSETS[item.coverKey as keyof typeof MARCENTE_ASSETS]
      : '';
  const candidate = coverFromUrl || coverFromKey;

  if (item.kind === 'movie' || item.kind === 'series' || !item.kind) {
    if (!candidate) return MISSING_MEDIA_COVER_URL;
    if (isLegacyPosterPlaceholderUrl(candidate) && !DEMO_SEED_MEDIA_IDS.has(item.id ?? '')) {
      return MISSING_MEDIA_COVER_URL;
    }
    return candidate;
  }

  return candidate || resolveFallbackPosterForKind(item.kind);
}

export function resolveAssistantAvatarSrc(raw?: string | null): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return DEFAULT_ASSISTANT_AVATAR_URL;
  if (trimmed.startsWith('data:image/') || /^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  if (trimmed.startsWith('./assets/')) {
    return trimmed.slice(1);
  }
  if (trimmed.startsWith('assets/')) {
    return `/${trimmed}`;
  }
  if (trimmed.startsWith('/')) {
    return trimmed;
  }
  return DEFAULT_ASSISTANT_AVATAR_URL;
}

export type CoverSizeVariant = 'thumb' | 'card' | 'detail';

/**
 * Downsizes oversized TMDB poster/image URLs for Home/grid cards so browsers
 * download fewer bytes and decode faster on TV/mobile GPUs. Never upsizes and
 * leaves non-TMDB, NAS, local, and custom URLs untouched.
 */
export function resolveOptimalCoverUrl(
  rawUrl: string,
  variant: CoverSizeVariant = 'thumb'
): string {
  if (!rawUrl || variant === 'detail') return rawUrl;
  const targetSize = variant === 'card' ? 'w500' : 'w342';
  // Only downsize larger TMDB variants (w500 -> w342 for thumb; w780/w1280/original -> target).
  const pattern =
    variant === 'card'
      ? /^(https:\/\/image\.tmdb\.org\/t\/p\/)(?:w780|w1280|original)(\/.+)$/i
      : /^(https:\/\/image\.tmdb\.org\/t\/p\/)(?:w500|w780|w1280|original)(\/.+)$/i;
  return rawUrl.replace(pattern, `$1${targetSize}$2`);
}

