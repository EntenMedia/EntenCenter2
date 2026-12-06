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

export interface PhotoAlbumGroup {
  id: string;
  name: string;
  folderPath: string;
  photos: NasMediaItem[];
  coverUrl: string;
  latestDateLabel?: string;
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

export function groupPhotosByFolderAlbum(photos: NasMediaItem[]): PhotoAlbumGroup[] {
  const map = new Map<string, PhotoAlbumGroup>();
  for (const photo of photos) {
    const { albumName, folderPath } = extractPhotoAlbumFolder(photo);
    const key = albumName.toLowerCase();
    const existing = map.get(key);
    const coverCandidate =
      resolvePlayableNasMediaUrl(photo) ||
      photo.mediaUrl ||
      resolveEffectiveMediaCoverUrl(photo) ||
      MISSING_MEDIA_COVER_URL;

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
