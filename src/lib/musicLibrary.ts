import { MISSING_MEDIA_COVER_URL, resolveEffectiveMediaCoverUrl } from '../data/coverAssets';
import type { LyricsCue, NasMediaItem } from '../types/marcente';

const GENERIC_MUSIC_ROOT_SEGMENTS = new Set([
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
  'musik',
  'music',
  'audio',
  'songs',
  'mp3',
  'flac',
  'alben',
  'albums',
  'uploads',
  'share',
  'shared',
  'downloads',
]);

export interface MusicTrackMeta {
  artist: string;
  album: string;
  trackTitle: string;
  trackNumber: number | null;
}

export interface MusicAlbumGroup {
  id: string;
  album: string;
  artist: string;
  coverUrl: string;
  tracks: NasMediaItem[];
  totalDurationMinutes: number;
}

export interface MusicArtistGroup {
  id: string;
  artist: string;
  coverUrl: string;
  albums: MusicAlbumGroup[];
  tracks: NasMediaItem[];
  totalDurationMinutes: number;
}

function cleanAudioToken(raw: string): string {
  return (raw || '')
    .replace(/\.(mp3|mp2|flac|wav|ogg|oga|opus|m4a|aac|wma|m4b|alac|aiff|aif|mka|amr)$/i, '')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractMusicTrackMeta(item: NasMediaItem): MusicTrackMeta {
  const rawBase = (item.nasPath?.split('/').pop() || item.uploadedFileName || item.title || '').trim();
  const stem = cleanAudioToken(rawBase);

  let trackNumber: number | null = null;
  let workingStem = stem;
  const numPrefix = /^0*(\d{1,3})\s*[-._)]\s+(.+)$/.exec(workingStem);
  if (numPrefix) {
    const parsedNum = Number(numPrefix[1]);
    if (Number.isInteger(parsedNum) && parsedNum > 0 && parsedNum < 500) {
      trackNumber = parsedNum;
      workingStem = numPrefix[2].trim();
    }
  }

  let parsedArtist = (item.musicArtist || '').trim();
  let parsedAlbum = (item.musicAlbum || '').trim();
  let parsedTitle = (item.title || '').trim();

  // Check "Artist - Title" in filename if artist missing
  if (!parsedArtist && workingStem.includes(' - ')) {
    const [left, ...rest] = workingStem.split(' - ');
    const right = rest.join(' - ').trim();
    if (left.trim().length >= 2 && right.length >= 1 && !/^\d+$/.test(left.trim())) {
      parsedArtist = left.trim();
      if (!parsedTitle || parsedTitle === stem) {
        parsedTitle = right;
      }
    }
  }

  // Extract from NAS folder hierarchy: /Musik/Artist/Album/Track.mp3
  const dirSegments = (item.nasPath || '')
    .replace(/\\/g, '/')
    .split('/')
    .filter(Boolean)
    .slice(0, -1)
    .filter(
      (seg) =>
        !GENERIC_MUSIC_ROOT_SEGMENTS.has(seg.trim().toLowerCase()) &&
        !/^usb[-_\s]?\d*$/i.test(seg.trim())
    );

  if (dirSegments.length >= 2) {
    if (!parsedAlbum) {
      parsedAlbum = cleanAudioToken(dirSegments[dirSegments.length - 1]);
    }
    if (!parsedArtist) {
      parsedArtist = cleanAudioToken(dirSegments[dirSegments.length - 2]);
    }
  } else if (dirSegments.length === 1) {
    const singleDir = cleanAudioToken(dirSegments[0]);
    if (singleDir.includes(' - ')) {
      const [dirArtist, ...dirRest] = singleDir.split(' - ');
      if (!parsedArtist && dirArtist.trim()) parsedArtist = dirArtist.trim();
      if (!parsedAlbum && dirRest.length > 0) parsedAlbum = dirRest.join(' - ').trim();
    } else if (!parsedAlbum) {
      parsedAlbum = singleDir;
    }
  }

  if (!parsedArtist && item.director && item.director.trim() && item.director.trim() !== 'NAS') {
    parsedArtist = item.director.trim();
  }
  if (
    !parsedAlbum &&
    item.studio &&
    item.studio.trim() &&
    !/^(NAS|FRITZ!NAS|EntenCenter)/i.test(item.studio.trim())
  ) {
    parsedAlbum = item.studio.trim();
  }

  return {
    artist: parsedArtist || 'Unbekannter Künstler',
    album: parsedAlbum || 'Einzelne Titel',
    trackTitle: parsedTitle || workingStem || item.title || 'Unbekannter Titel',
    trackNumber,
  };
}

export function groupMusicLibrary(tracks: NasMediaItem[]): {
  artists: MusicArtistGroup[];
  albums: MusicAlbumGroup[];
  trackMetaMap: Map<string, MusicTrackMeta>;
} {
  const trackMetaMap = new Map<string, MusicTrackMeta>();
  const albumMap = new Map<string, MusicAlbumGroup>();
  const artistMap = new Map<string, MusicArtistGroup>();

  for (const track of tracks) {
    const meta = extractMusicTrackMeta(track);
    trackMetaMap.set(track.id, meta);

    const coverCandidate = resolveEffectiveMediaCoverUrl(track) || MISSING_MEDIA_COVER_URL;
    const albumKey = `${meta.artist.toLowerCase()}::${meta.album.toLowerCase()}`;
    let albumGroup = albumMap.get(albumKey);
    if (!albumGroup) {
      albumGroup = {
        id: `album-${albumKey.replace(/[^a-z0-9äöüß]+/gi, '-')}`,
        album: meta.album,
        artist: meta.artist,
        coverUrl: coverCandidate,
        tracks: [],
        totalDurationMinutes: 0,
      };
      albumMap.set(albumKey, albumGroup);
    }
    albumGroup.tracks.push(track);
    albumGroup.totalDurationMinutes += Math.max(1, track.totalDurationMinutes || 3);
    if (albumGroup.coverUrl === MISSING_MEDIA_COVER_URL && coverCandidate !== MISSING_MEDIA_COVER_URL) {
      albumGroup.coverUrl = coverCandidate;
    }
  }

  // Sort tracks inside each album
  for (const albumGroup of albumMap.values()) {
    albumGroup.tracks.sort((a, b) => {
      const ma = trackMetaMap.get(a.id);
      const mb = trackMetaMap.get(b.id);
      const na = ma?.trackNumber ?? 9999;
      const nb = mb?.trackNumber ?? 9999;
      if (na !== nb) return na - nb;
      return (ma?.trackTitle || a.title).localeCompare(mb?.trackTitle || b.title, 'de');
    });

    const artistKey = albumGroup.artist.toLowerCase();
    let artistGroup = artistMap.get(artistKey);
    if (!artistGroup) {
      artistGroup = {
        id: `artist-${artistKey.replace(/[^a-z0-9äöüß]+/gi, '-')}`,
        artist: albumGroup.artist,
        coverUrl: albumGroup.coverUrl,
        albums: [],
        tracks: [],
        totalDurationMinutes: 0,
      };
      artistMap.set(artistKey, artistGroup);
    }
    artistGroup.albums.push(albumGroup);
    artistGroup.tracks.push(...albumGroup.tracks);
    artistGroup.totalDurationMinutes += albumGroup.totalDurationMinutes;
    if (artistGroup.coverUrl === MISSING_MEDIA_COVER_URL && albumGroup.coverUrl !== MISSING_MEDIA_COVER_URL) {
      artistGroup.coverUrl = albumGroup.coverUrl;
    }
  }

  const albums = Array.from(albumMap.values()).sort((a, b) => {
    if (a.album === 'Einzelne Titel' && b.album !== 'Einzelne Titel') return 1;
    if (b.album === 'Einzelne Titel' && a.album !== 'Einzelne Titel') return -1;
    return a.album.localeCompare(b.album, 'de');
  });

  const artists = Array.from(artistMap.values()).sort((a, b) => {
    if (a.artist === 'Unbekannter Künstler' && b.artist !== 'Unbekannter Künstler') return 1;
    if (b.artist === 'Unbekannter Künstler' && a.artist !== 'Unbekannter Künstler') return -1;
    return a.artist.localeCompare(b.artist, 'de');
  });

  return { artists, albums, trackMetaMap };
}

export function parseLrcTextClient(rawContent: string): {
  cues: LyricsCue[];
  format: 'lrc' | 'txt' | 'none';
} {
  const normalized = (rawContent || '').replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '');
  if (!normalized.trim()) return { cues: [], format: 'none' };
  const timeTagRegex = /\[(\d{1,3}):(\d{2})(?:[.,](\d{1,3}))?\]/g;
  const cues: LyricsCue[] = [];
  for (const rawLine of normalized.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/^\[(?:ar|ti|al|au|by|offset|re|ve|length):/i.test(line)) continue;
    timeTagRegex.lastIndex = 0;
    const times: number[] = [];
    let match: RegExpExecArray | null;
    while ((match = timeTagRegex.exec(line)) !== null) {
      const m = Number(match[1]);
      const s = Number(match[2]);
      const fracRaw = match[3] || '0';
      const frac =
        fracRaw.length === 3
          ? Number(fracRaw) / 1000
          : fracRaw.length === 2
            ? Number(fracRaw) / 100
            : Number(fracRaw) / 10;
      if (Number.isFinite(m) && Number.isFinite(s) && Number.isFinite(frac)) {
        times.push(m * 60 + s + frac);
      }
    }
    if (times.length > 0) {
      const text = line.replace(timeTagRegex, '').trim();
      if (text) {
        for (const t of times) {
          cues.push({ timeSec: Math.round(t * 100) / 100, text });
        }
      }
    }
  }
  cues.sort((a, b) => a.timeSec - b.timeSec);
  return {
    cues,
    format: cues.length > 0 ? 'lrc' : 'txt',
  };
}
