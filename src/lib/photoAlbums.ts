import { MISSING_MEDIA_COVER_URL, resolveEffectiveMediaCoverUrl } from '../data/coverAssets';
import type { NasMediaItem, PhotoExifInfo } from '../types/marcente';
import { resolvePlayableNasMediaUrl } from './nasClient';

const GENERIC_PHOTO_ROOT_SEGMENTS = new Set([
  '',
  'fritz',
  'fritz.nas',
  'fritz!nas',
  'nas',
  'usb',
  'hdd',
  'ssd',
  'disk',
  'platte',
  'medien',
  'media',
  'bilder',
  'fotos',
  'photos',
  'pictures',
  'images',
  'image',
  'dcim',
  'camera',
  'kamera',
  'uploads',
  'share',
  'shared',
  'public',
  'eigene bilder',
]);

const GERMAN_MONTH_NAMES = [
  'Januar',
  'Februar',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'August',
  'September',
  'Oktober',
  'November',
  'Dezember',
];

export interface PhotoAlbumGroup {
  id: string;
  name: string;
  folderPath: string;
  photos: NasMediaItem[];
  coverUrl: string;
  latestDateLabel?: string;
}

export type PhotoMemoryMatchKind = 'exact_day' | 'this_week' | 'this_month' | 'past_year';

export interface PhotoMemoryAlbum {
  id: string;
  title: string;
  kicker: string;
  subtitle: string;
  albumTheme: string;
  yearsAgo: number;
  targetYear: number;
  matchKind: PhotoMemoryMatchKind;
  photos: NasMediaItem[];
  coverUrl: string;
  dateRangeLabel: string;
}

export function normalizeSlideshowAlbumKey(name?: string | null): string {
  return (name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function resolvePhotoDisplayUrl(photo: NasMediaItem): string {
  return (
    resolvePlayableNasMediaUrl(photo) ||
    photo.mediaUrl ||
    resolveEffectiveMediaCoverUrl(photo) ||
    MISSING_MEDIA_COVER_URL
  );
}

export function extractPhotoAlbumFolder(item: Pick<NasMediaItem, 'nasPath' | 'uploadedFileName' | 'exif'>): {
  albumName: string;
  folderPath: string;
} {
  if (item.exif?.albumName && item.exif.albumName.trim()) {
    const clean = item.exif.albumName.trim();
    const cleanPath = (item.nasPath || '').replace(/\\/g, '/').replace(/\/[^/]*$/, '') || `/${clean}`;
    return { albumName: clean, folderPath: cleanPath };
  }

  const rawPath = (item.nasPath || '').replace(/\\/g, '/').trim();
  const segments = rawPath.split('/').filter(Boolean);
  if (segments.length <= 1) {
    return { albumName: 'Einzelne Fotos', folderPath: '/' };
  }
  const dirSegments = segments.slice(0, -1);

  // Use the deepest meaningful folder (e.g. "/FRITZ.NAS/Bilder/Urlaub 2025/IMG_01.jpg" -> "Urlaub 2025")
  for (let i = dirSegments.length - 1; i >= 0; i -= 1) {
    const seg = dirSegments[i].trim();
    const lower = seg.toLowerCase();
    if (
      GENERIC_PHOTO_ROOT_SEGMENTS.has(lower) ||
      /^usb[-_\s]?\d*$/i.test(lower) ||
      /^sandisk|verbatim|toshiba|seagate|western|wd/i.test(lower) ||
      /^\d{3}andro$/i.test(lower)
    ) {
      continue;
    }
    return {
      albumName: seg,
      folderPath: `/${dirSegments.slice(0, i + 1).join('/')}`,
    };
  }

  const fallback = dirSegments[dirSegments.length - 1]?.trim();
  if (fallback) {
    return {
      albumName: fallback,
      folderPath: `/${dirSegments.join('/')}`,
    };
  }
  return { albumName: 'Einzelne Fotos', folderPath: '/' };
}

function deriveSemanticThemeFromPhoto(photo: NasMediaItem): string {
  const folder = extractPhotoAlbumFolder(photo).albumName;
  const rawPath = (photo.nasPath || '').replace(/\\/g, '/');
  const segments = rawPath
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, -1);
  // Look for parent context like /Bilder/Urlaub/Nordsee_2025 -> "Urlaub" or clean folder name
  for (let i = segments.length - 1; i >= 0; i -= 1) {
    const seg = segments[i];
    if (GENERIC_PHOTO_ROOT_SEGMENTS.has(seg.toLowerCase())) continue;
    const cleaned = seg
      .replace(/[_-]+/g, ' ')
      .replace(/\b(19|20)\d{2}\b/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleaned.length >= 3) {
      return cleaned;
    }
  }
  const cleanFolder = folder
    .replace(/[_-]+/g, ' ')
    .replace(/\b(19|20)\d{2}\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleanFolder || folder || 'Erinnerung';
}

function parseIsoOrCompactDateString(raw?: string | null): Date | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // YYYY-MM-DD or YYYY:MM:DD or YYYY_MM_DD
  const ymd = /(?:^|[^\d])((?:19|20)\d{2})[-:_/.](\d{2})[-:_/.](\d{2})(?:$|[^\d])/.exec(trimmed);
  if (ymd) {
    const y = Number(ymd[1]);
    const m = Number(ymd[2]);
    const d = Number(ymd[3]);
    if (y >= 1970 && y <= 2099 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      const candidate = new Date(y, m - 1, d);
      if (
        candidate.getFullYear() === y &&
        candidate.getMonth() === m - 1 &&
        candidate.getDate() === d
      ) {
        return candidate;
      }
    }
  }

  // Compact YYYYMMDD (common on cameras/phones like IMG_20241208_142210.jpg)
  const compact = /(?:^|[^\d])((?:19|20)\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])(?:$|[^\d])/.exec(
    trimmed
  );
  if (compact) {
    const y = Number(compact[1]);
    const m = Number(compact[2]);
    const d = Number(compact[3]);
    const candidate = new Date(y, m - 1, d);
    if (
      candidate.getFullYear() === y &&
      candidate.getMonth() === m - 1 &&
      candidate.getDate() === d
    ) {
      return candidate;
    }
  }

  const parsedMs = Date.parse(trimmed);
  if (Number.isFinite(parsedMs)) {
    const d = new Date(parsedMs);
    if (d.getFullYear() >= 1970 && d.getFullYear() <= 2099) {
      return new Date(d.getFullYear(), d.getMonth(), d.getDate());
    }
  }
  return null;
}

export function extractPhotoCaptureDate(photo: NasMediaItem): {
  date: Date;
  precision: 'day' | 'year';
  source: 'exif' | 'filename' | 'added' | 'year';
} | null {
  const fromExif = parseIsoOrCompactDateString(photo.exif?.dateTaken);
  if (fromExif) {
    return { date: fromExif, precision: 'day', source: 'exif' };
  }

  const fromName =
    parseIsoOrCompactDateString(photo.uploadedFileName) ||
    parseIsoOrCompactDateString(photo.nasPath) ||
    parseIsoOrCompactDateString(photo.title);
  if (fromName) {
    return { date: fromName, precision: 'day', source: 'filename' };
  }

  const fromRelease = parseIsoOrCompactDateString(photo.releaseDate);
  if (fromRelease) {
    return { date: fromRelease, precision: 'day', source: 'exif' };
  }

  const fromAdded = parseIsoOrCompactDateString(photo.addedAt);
  if (fromAdded) {
    return { date: fromAdded, precision: 'day', source: 'added' };
  }

  if (typeof photo.year === 'number' && Number.isFinite(photo.year) && photo.year >= 1970 && photo.year <= 2099) {
    return {
      date: new Date(photo.year, 0, 1),
      precision: 'year',
      source: 'year',
    };
  }
  return null;
}

function calendarDayDistanceIgnoringYear(a: Date, b: Date): number {
  const normA = Date.UTC(2024, a.getMonth(), a.getDate());
  const normB = Date.UTC(2024, b.getMonth(), b.getDate());
  const rawDiff = Math.abs(Math.round((normA - normB) / 86_400_000));
  return Math.min(rawDiff, 366 - rawDiff);
}

export function buildOnThisDayMemoryAlbums(
  photos: NasMediaItem[],
  now: Date = new Date()
): PhotoMemoryAlbum[] {
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();

  type BucketEntry = {
    photo: NasMediaItem;
    captureDate: Date;
    yearsAgo: number;
    targetYear: number;
    matchKind: PhotoMemoryMatchKind;
    theme: string;
  };

  const exactAndMonthBuckets = new Map<string, BucketEntry[]>();
  const pastYearFallbackBuckets = new Map<string, BucketEntry[]>();

  for (const photo of photos) {
    const info = extractPhotoCaptureDate(photo);
    if (!info) continue;
    const targetYear = info.date.getFullYear();
    const yearsAgo = currentYear - targetYear;
    if (yearsAgo < 1) continue;

    const theme = deriveSemanticThemeFromPhoto(photo);

    if (info.precision === 'day') {
      const dayDist = calendarDayDistanceIgnoringYear(info.date, now);
      let matchKind: PhotoMemoryMatchKind | null = null;
      if (dayDist === 0) {
        matchKind = 'exact_day';
      } else if (dayDist <= 7) {
        matchKind = 'this_week';
      } else if (info.date.getMonth() === currentMonth) {
        matchKind = 'this_month';
      }

      if (matchKind) {
        const key = `${yearsAgo}::${matchKind}::${theme.toLowerCase()}`;
        const arr = exactAndMonthBuckets.get(key) ?? [];
        arr.push({ photo, captureDate: info.date, yearsAgo, targetYear, matchKind, theme });
        exactAndMonthBuckets.set(key, arr);
        continue;
      }
    }

    const fallbackKey = `${yearsAgo}::past_year::${theme.toLowerCase()}`;
    const arr = pastYearFallbackBuckets.get(fallbackKey) ?? [];
    arr.push({
      photo,
      captureDate: info.date,
      yearsAgo,
      targetYear,
      matchKind: 'past_year',
      theme,
    });
    pastYearFallbackBuckets.set(fallbackKey, arr);
  }

  const buildFromBuckets = (sourceBuckets: Map<string, BucketEntry[]>): PhotoMemoryAlbum[] => {
    const out: PhotoMemoryAlbum[] = [];
    for (const [bucketKey, entries] of sourceBuckets.entries()) {
      const first = entries[0];
      if (!first) continue;
      const yearLabel = first.yearsAgo === 1 ? '1 Jahr' : `${first.yearsAgo} Jahren`;
      const monthName = GERMAN_MONTH_NAMES[first.captureDate.getMonth()] || '';
      const hasTheme =
        first.theme &&
        first.theme.toLowerCase() !== 'einzelne fotos' &&
        first.theme.toLowerCase() !== 'erinnerung';
      const themeSuffix = hasTheme ? ` · ${first.theme}` : '';

      let title = `Vor ${yearLabel}${themeSuffix}`;
      let kicker = `Rückblick ${first.targetYear}`;
      let subtitle = `${entries.length} ${entries.length === 1 ? 'Foto' : 'Fotos'} aus ${first.targetYear}`;
      let dateRangeLabel = String(first.targetYear);

      if (first.matchKind === 'exact_day') {
        title = `Heute vor ${yearLabel}${themeSuffix}`;
        kicker = 'Heute vor ' + yearLabel;
        const formatted = `${String(first.captureDate.getDate()).padStart(2, '0')}.${String(
          first.captureDate.getMonth() + 1
        ).padStart(2, '0')}.${first.targetYear}`;
        dateRangeLabel = formatted;
        subtitle = `Aufgenommen am ${formatted}`;
      } else if (first.matchKind === 'this_week') {
        title = `Vor ${yearLabel}${hasTheme ? ` im ${first.theme}` : ''}`;
        kicker = `Diese Woche vor ${yearLabel}`;
        const formatted = `${String(first.captureDate.getDate()).padStart(2, '0')}.${String(
          first.captureDate.getMonth() + 1
        ).padStart(2, '0')}.${first.targetYear}`;
        dateRangeLabel = formatted;
        subtitle = `Erinnerung rund um ${formatted}`;
      } else if (first.matchKind === 'this_month') {
        title = `Im ${monthName} vor ${yearLabel}${themeSuffix}`;
        kicker = `${monthName} ${first.targetYear}`;
        dateRangeLabel = `${monthName} ${first.targetYear}`;
        subtitle = `${entries.length} ${entries.length === 1 ? 'Aufnahme' : 'Aufnahmen'} aus ${monthName} ${first.targetYear}`;
      } else {
        title = `Vor ${yearLabel}${hasTheme ? ` · ${first.theme}` : ''}`;
        kicker = `Erinnerungs-Album ${first.targetYear}`;
        subtitle = `${entries.length} ${entries.length === 1 ? 'Foto' : 'Fotos'} aus ${first.targetYear}`;
      }

      const coverPhoto =
        entries.find((e) => resolvePhotoDisplayUrl(e.photo) !== MISSING_MEDIA_COVER_URL)?.photo ??
        first.photo;

      out.push({
        id: `memory-${bucketKey.replace(/[^a-z0-9äöüß]+/gi, '-')}`,
        title,
        kicker,
        subtitle,
        albumTheme: first.theme,
        yearsAgo: first.yearsAgo,
        targetYear: first.targetYear,
        matchKind: first.matchKind,
        photos: entries.map((e) => e.photo),
        coverUrl: resolvePhotoDisplayUrl(coverPhoto),
        dateRangeLabel,
      });
    }

    const matchPriority: Record<PhotoMemoryMatchKind, number> = {
      exact_day: 0,
      this_week: 1,
      this_month: 2,
      past_year: 3,
    };

    return out.sort(
      (a, b) =>
        matchPriority[a.matchKind] - matchPriority[b.matchKind] ||
        a.yearsAgo - b.yearsAgo ||
        b.photos.length - a.photos.length
    );
  };

  const primary = buildFromBuckets(exactAndMonthBuckets);
  if (primary.length > 0) {
    return primary;
  }
  return buildFromBuckets(pastYearFallbackBuckets);
}

export function groupPhotosByFolderAlbum(photos: NasMediaItem[]): PhotoAlbumGroup[] {
  const map = new Map<string, PhotoAlbumGroup>();
  for (const photo of photos) {
    const { albumName, folderPath } = extractPhotoAlbumFolder(photo);
    const key = albumName.toLowerCase();
    const existing = map.get(key);
    const coverCandidate = resolvePhotoDisplayUrl(photo);

    if (!existing) {
      map.set(key, {
        id: `album-${key.replace(/[^a-z0-9äöüß]+/gi, '-')}`,
        name: albumName,
        folderPath,
        photos: [photo],
        coverUrl: coverCandidate,
        latestDateLabel: photo.exif?.dateTaken || photo.addedAt?.slice(0, 10),
      });
    } else {
      existing.photos.push(photo);
      if (existing.coverUrl === MISSING_MEDIA_COVER_URL && coverCandidate !== MISSING_MEDIA_COVER_URL) {
        existing.coverUrl = coverCandidate;
      }
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    if (a.name === 'Einzelne Fotos' && b.name !== 'Einzelne Fotos') return 1;
    if (b.name === 'Einzelne Fotos' && a.name !== 'Einzelne Fotos') return -1;
    return b.photos.length - a.photos.length || a.name.localeCompare(b.name, 'de');
  });
}

export function formatExifDateGerman(raw?: string | null): string | null {
  if (!raw || !raw.trim()) return null;
  const trimmed = raw.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{2}):(\d{2}))?/.exec(trimmed);
  if (match) {
    const dateStr = `${match[3]}.${match[2]}.${match[1]}`;
    return match[4] && match[5] ? `${dateStr} · ${match[4]}:${match[5]} Uhr` : dateStr;
  }
  return trimmed;
}

export function formatExifCameraLabel(exif?: PhotoExifInfo | null): string | null {
  if (!exif) return null;
  const parts = [exif.cameraMake?.trim(), exif.cameraModel?.trim()].filter(Boolean) as string[];
  if (parts.length === 0) return null;
  return parts.join(' ');
}

export function formatExifExposureLine(exif?: PhotoExifInfo | null): string | null {
  if (!exif) return null;
  const parts: string[] = [];
  if (exif.focalLengthMm) parts.push(`${exif.focalLengthMm} mm`);
  if (exif.apertureF) parts.push(`f/${exif.apertureF}`);
  if (exif.exposureTime) parts.push(exif.exposureTime);
  if (exif.iso) parts.push(`ISO ${exif.iso}`);
  return parts.length > 0 ? parts.join(' · ') : null;
}
