import type { LyricsCue, MediaChapterItem, PhotoExifInfo } from '../types/marcente.ts';

function readUint16(buf: Buffer, offset: number, littleEndian: boolean): number {
  if (offset < 0 || offset + 2 > buf.length) return 0;
  return littleEndian ? buf.readUInt16LE(offset) : buf.readUInt16BE(offset);
}

function readUint32(buf: Buffer, offset: number, littleEndian: boolean): number {
  if (offset < 0 || offset + 4 > buf.length) return 0;
  return littleEndian ? buf.readUInt32LE(offset) : buf.readUInt32BE(offset);
}

function readAscii(buf: Buffer, start: number, len: number): string {
  if (start < 0 || len <= 0 || start >= buf.length) return '';
  const end = Math.min(buf.length, start + len);
  return buf
    .subarray(start, end)
    .toString('latin1')
    .replace(/\0+$/g, '')
    .trim();
}

function readExifValueString(
  buf: Buffer,
  tiffStart: number,
  entryOffset: number,
  littleEndian: boolean
): string | undefined {
  const type = readUint16(buf, entryOffset + 2, littleEndian);
  const count = readUint32(buf, entryOffset + 4, littleEndian);
  if (type !== 2 || count <= 0 || count > 512) return undefined;
  let valueOffset = entryOffset + 8;
  if (count > 4) {
    const rel = readUint32(buf, entryOffset + 8, littleEndian);
    valueOffset = tiffStart + rel;
  }
  const str = readAscii(buf, valueOffset, count);
  return str || undefined;
}

function readExifRational(
  buf: Buffer,
  tiffStart: number,
  entryOffset: number,
  littleEndian: boolean
): { num: number; den: number; val: number } | undefined {
  const type = readUint16(buf, entryOffset + 2, littleEndian);
  const count = readUint32(buf, entryOffset + 4, littleEndian);
  if ((type !== 5 && type !== 10) || count < 1) return undefined;
  const rel = readUint32(buf, entryOffset + 8, littleEndian);
  const off = tiffStart + rel;
  if (off < 0 || off + 8 > buf.length) return undefined;
  const num =
    type === 10
      ? littleEndian
        ? buf.readInt32LE(off)
        : buf.readInt32BE(off)
      : readUint32(buf, off, littleEndian);
  const den =
    type === 10
      ? littleEndian
        ? buf.readInt32LE(off + 4)
        : buf.readInt32BE(off + 4)
      : readUint32(buf, off + 4, littleEndian);
  if (!den) return undefined;
  return { num, den, val: num / den };
}

function readExifShortOrLong(
  buf: Buffer,
  tiffStart: number,
  entryOffset: number,
  littleEndian: boolean
): number | undefined {
  const type = readUint16(buf, entryOffset + 2, littleEndian);
  const count = readUint32(buf, entryOffset + 4, littleEndian);
  if (count < 1) return undefined;
  if (type === 3) {
    const off = count <= 2 ? entryOffset + 8 : tiffStart + readUint32(buf, entryOffset + 8, littleEndian);
    if (off < 0 || off + 2 > buf.length) return undefined;
    return readUint16(buf, off, littleEndian);
  }
  if (type === 4) {
    const off = count <= 1 ? entryOffset + 8 : tiffStart + readUint32(buf, entryOffset + 8, littleEndian);
    if (off < 0 || off + 4 > buf.length) return undefined;
    return readUint32(buf, off, littleEndian);
  }
  return undefined;
}

function formatExifDateIso(raw?: string): string | undefined {
  if (!raw) return undefined;
  const m = /^(\d{4}):(\d{2}):(\d{2})(?:\s+(\d{2}):(\d{2}):(\d{2}))?/.exec(raw.trim());
  if (!m) return raw.trim();
  const datePart = `${m[1]}-${m[2]}-${m[3]}`;
  if (m[4] && m[5]) {
    return `${datePart} ${m[4]}:${m[5]}${m[6] ? `:${m[6]}` : ''}`;
  }
  return datePart;
}

function formatExposureTime(num: number, den: number): string | undefined {
  if (!Number.isFinite(num) || !Number.isFinite(den) || den <= 0 || num <= 0) return undefined;
  const sec = num / den;
  if (sec >= 0.8) {
    const rounded = Math.round(sec * 10) / 10;
    return `${rounded}s`;
  }
  const inv = Math.round(den / num);
  return inv > 1 ? `1/${inv}s` : `${sec.toFixed(2)}s`;
}

function parseTiffExifBlock(buf: Buffer, tiffStart: number, out: PhotoExifInfo): void {
  if (tiffStart < 0 || tiffStart + 8 > buf.length) return;
  const byteOrder = buf.subarray(tiffStart, tiffStart + 2).toString('latin1');
  if (byteOrder !== 'II' && byteOrder !== 'MM') return;
  const le = byteOrder === 'II';
  const magic = readUint16(buf, tiffStart + 2, le);
  if (magic !== 42) return;
  const ifd0Offset = readUint32(buf, tiffStart + 4, le);
  if (ifd0Offset < 8) return;

  let exifIfdPointer: number | null = null;

  const parseIfd = (ifdAbsOffset: number, isExifSub: boolean) => {
    if (ifdAbsOffset < tiffStart || ifdAbsOffset + 2 > buf.length) return;
    const count = readUint16(buf, ifdAbsOffset, le);
    if (count > 256) return;
    for (let i = 0; i < count; i += 1) {
      const entryOff = ifdAbsOffset + 2 + i * 12;
      if (entryOff + 12 > buf.length) break;
      const tag = readUint16(buf, entryOff, le);

      if (!isExifSub) {
        if (tag === 0x010f) {
          out.cameraMake = readExifValueString(buf, tiffStart, entryOff, le) ?? out.cameraMake;
        } else if (tag === 0x0110) {
          out.cameraModel = readExifValueString(buf, tiffStart, entryOff, le) ?? out.cameraModel;
        } else if (tag === 0x0112) {
          const orient = readExifShortOrLong(buf, tiffStart, entryOff, le);
          if (orient && orient >= 1 && orient <= 8) out.orientation = orient;
        } else if (tag === 0x0132 && !out.dateTaken) {
          out.dateTaken = formatExifDateIso(readExifValueString(buf, tiffStart, entryOff, le));
        } else if (tag === 0x8769) {
          const ptr = readExifShortOrLong(buf, tiffStart, entryOff, le);
          if (ptr && ptr > 0) exifIfdPointer = tiffStart + ptr;
        }
      } else {
        if (tag === 0x9003 || tag === 0x9004) {
          const dt = formatExifDateIso(readExifValueString(buf, tiffStart, entryOff, le));
          if (dt && (tag === 0x9003 || !out.dateTaken)) {
            out.dateTaken = dt;
          }
        } else if (tag === 0x829a) {
          const rat = readExifRational(buf, tiffStart, entryOff, le);
          if (rat) out.exposureTime = formatExposureTime(rat.num, rat.den) ?? out.exposureTime;
        } else if (tag === 0x829d) {
          const rat = readExifRational(buf, tiffStart, entryOff, le);
          if (rat && rat.val > 0 && rat.val < 128) {
            out.apertureF = Math.round(rat.val * 10) / 10;
          }
        } else if (tag === 0x8827) {
          const iso = readExifShortOrLong(buf, tiffStart, entryOff, le);
          if (iso && iso > 0 && iso < 2_000_000) out.iso = iso;
        } else if (tag === 0x920a) {
          const rat = readExifRational(buf, tiffStart, entryOff, le);
          if (rat && rat.val > 0 && rat.val < 5000) {
            out.focalLengthMm = Math.round(rat.val * 10) / 10;
          }
        } else if (tag === 0xa434) {
          out.lensModel = readExifValueString(buf, tiffStart, entryOff, le) ?? out.lensModel;
        } else if (tag === 0xa002 && !out.width) {
          const w = readExifShortOrLong(buf, tiffStart, entryOff, le);
          if (w && w > 0) out.width = w;
        } else if (tag === 0xa003 && !out.height) {
          const h = readExifShortOrLong(buf, tiffStart, entryOff, le);
          if (h && h > 0) out.height = h;
        }
      }
    }
  };

  parseIfd(tiffStart + ifd0Offset, false);
  if (exifIfdPointer !== null) {
    parseIfd(exifIfdPointer, true);
  }
}

export function parseImageMetadataFromBuffer(buf: Buffer): PhotoExifInfo {
  const out: PhotoExifInfo = {};
  if (!buf || buf.length < 16) return out;

  // PNG (IHDR)
  if (
    buf.length >= 24 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    out.width = buf.readUInt32BE(16);
    out.height = buf.readUInt32BE(20);
    out.source = 'header';
    return out;
  }

  // WebP (RIFF....WEBP)
  if (
    buf.length >= 30 &&
    buf.subarray(0, 4).toString('latin1') === 'RIFF' &&
    buf.subarray(8, 12).toString('latin1') === 'WEBP'
  ) {
    const chunkTag = buf.subarray(12, 16).toString('latin1');
    if (chunkTag === 'VP8X' && buf.length >= 30) {
      out.width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
      out.height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
      out.source = 'header';
    } else if (chunkTag === 'VP8 ' && buf.length >= 30) {
      out.width = buf.readUInt16LE(26) & 0x3fff;
      out.height = buf.readUInt16LE(28) & 0x3fff;
      out.source = 'header';
    }
    return out;
  }

  // JPEG (FF D8)
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let pos = 2;
    while (pos + 4 <= buf.length) {
      if (buf[pos] !== 0xff) {
        pos += 1;
        continue;
      }
      while (pos < buf.length && buf[pos] === 0xff) pos += 1;
      if (pos >= buf.length) break;
      const marker = buf[pos];
      pos += 1;
      if (marker === 0xd9 || marker === 0xda) break; // EOI or SOS
      if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (pos + 2 > buf.length) break;
      const segLen = buf.readUInt16BE(pos);
      if (segLen < 2) break;
      const segStart = pos + 2;
      const segEnd = Math.min(buf.length, pos + segLen);

      if (marker === 0xe1 && segStart + 6 <= segEnd) {
        if (buf.subarray(segStart, segStart + 6).toString('latin1') === 'Exif\0\0') {
          parseTiffExifBlock(buf, segStart + 6, out);
          out.source = 'exif';
        }
      } else if (
        (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) &&
        segStart + 7 <= segEnd
      ) {
        out.height = buf.readUInt16BE(segStart + 1);
        out.width = buf.readUInt16BE(segStart + 3);
        if (!out.source) out.source = 'header';
      }

      pos += segLen;
    }
  }

  // Clean duplicate brand prefix in cameraModel (e.g. "Canon" + "Canon EOS R6")
  if (out.cameraMake && out.cameraModel) {
    const makeLower = out.cameraMake.toLowerCase();
    if (out.cameraModel.toLowerCase().startsWith(makeLower)) {
      out.cameraMake = undefined;
    }
  }

  return out;
}

export interface ParsedId3Metadata {
  title?: string;
  artist?: string;
  album?: string;
  lyrics?: string;
  replayGainDb?: number;
}

function decodeId3TxxxFrame(frameBuf: Buffer): { description: string; value: string } | null {
  if (frameBuf.length < 3) return null;
  const enc = frameBuf[0];
  let idx = 1;
  if (enc === 1 || enc === 2) {
    while (idx + 1 < frameBuf.length) {
      if (frameBuf[idx] === 0 && frameBuf[idx + 1] === 0) {
        const desc = decodeId3TextPayload(frameBuf.subarray(1, idx), enc);
        const val = decodeId3TextPayload(frameBuf.subarray(idx + 2), enc);
        return { description: desc, value: val };
      }
      idx += 2;
    }
  } else {
    while (idx < frameBuf.length) {
      if (frameBuf[idx] === 0) {
        const desc = decodeId3TextPayload(frameBuf.subarray(1, idx), enc);
        const val = decodeId3TextPayload(frameBuf.subarray(idx + 1), enc);
        return { description: desc, value: val };
      }
      idx += 1;
    }
  }
  return null;
}

function decodeId3TextPayload(raw: Buffer, encodingByte: number): string {
  if (raw.length === 0) return '';
  if (encodingByte === 0) {
    return raw.toString('latin1').replace(/\0+$/g, '').trim();
  }
  if (encodingByte === 3) {
    return raw.toString('utf8').replace(/\0+$/g, '').trim();
  }
  if (encodingByte === 1 || encodingByte === 2) {
    // UTF-16 with BOM (1) or UTF-16BE (2)
    let isBe = encodingByte === 2;
    let payload = raw;
    if (raw.length >= 2 && raw[0] === 0xff && raw[1] === 0xfe) {
      isBe = false;
      payload = raw.subarray(2);
    } else if (raw.length >= 2 && raw[0] === 0xfe && raw[1] === 0xff) {
      isBe = true;
      payload = raw.subarray(2);
    }
    if (!isBe) {
      return payload.toString('utf16le').replace(/\0+$/g, '').trim();
    }
    const swapped = Buffer.alloc(payload.length - (payload.length % 2));
    for (let i = 0; i + 1 < payload.length; i += 2) {
      swapped[i] = payload[i + 1];
      swapped[i + 1] = payload[i];
    }
    return swapped.toString('utf16le').replace(/\0+$/g, '').trim();
  }
  return raw.toString('utf8').replace(/\0+$/g, '').trim();
}

function decodeId3UsltFrame(frameBuf: Buffer): string {
  if (frameBuf.length < 5) return '';
  const enc = frameBuf[0];
  // 3 bytes language after encoding
  let idx = 4;
  if (enc === 1 || enc === 2) {
    while (idx + 1 < frameBuf.length) {
      if (frameBuf[idx] === 0 && frameBuf[idx + 1] === 0) {
        idx += 2;
        break;
      }
      idx += 2;
    }
  } else {
    while (idx < frameBuf.length) {
      if (frameBuf[idx] === 0) {
        idx += 1;
        break;
      }
      idx += 1;
    }
  }
  if (idx >= frameBuf.length) return '';
  return decodeId3TextPayload(frameBuf.subarray(idx), enc);
}

function readSyncsafe32(buf: Buffer, offset: number): number {
  return (
    ((buf[offset] & 0x7f) << 21) |
    ((buf[offset + 1] & 0x7f) << 14) |
    ((buf[offset + 2] & 0x7f) << 7) |
    (buf[offset + 3] & 0x7f)
  );
}

export function parseId3MetadataFromBuffer(buf: Buffer): ParsedId3Metadata {
  const out: ParsedId3Metadata = {};
  if (!buf || buf.length < 16) return out;
  if (buf.subarray(0, 3).toString('latin1') !== 'ID3') return out;

  const majorVer = buf[3];
  if (majorVer < 3 || majorVer > 4) return out;
  const flags = buf[5];
  const tagSize = readSyncsafe32(buf, 6);
  let pos = 10;
  const tagEnd = Math.min(buf.length, 10 + tagSize);

  // Extended header
  if ((flags & 0x40) !== 0 && pos + 4 <= tagEnd) {
    const extSize = majorVer === 4 ? readSyncsafe32(buf, pos) : buf.readUInt32BE(pos);
    pos += Math.max(4, extSize);
  }

  while (pos + 10 <= tagEnd) {
    const frameId = buf.subarray(pos, pos + 4).toString('latin1');
    if (!/^[A-Z0-9]{4}$/.test(frameId)) break;
    const frameSize = majorVer === 4 ? readSyncsafe32(buf, pos + 4) : buf.readUInt32BE(pos + 4);
    if (frameSize <= 0 || frameSize > 512 * 1024) break;
    const dataStart = pos + 10;
    const dataEnd = Math.min(tagEnd, dataStart + frameSize);
    const frameData = buf.subarray(dataStart, dataEnd);

    if (frameData.length >= 2) {
      const enc = frameData[0];
      if (frameId === 'TIT2') {
        out.title = decodeId3TextPayload(frameData.subarray(1), enc) || out.title;
      } else if (frameId === 'TPE1') {
        out.artist = decodeId3TextPayload(frameData.subarray(1), enc) || out.artist;
      } else if (frameId === 'TALB') {
        out.album = decodeId3TextPayload(frameData.subarray(1), enc) || out.album;
      } else if (frameId === 'USLT' && !out.lyrics) {
        const text = decodeId3UsltFrame(frameData);
        if (text) out.lyrics = text;
      } else if (frameId === 'TXXX' && out.replayGainDb === undefined) {
        const txxx = decodeId3TxxxFrame(frameData);
        if (txxx) {
          const descNorm = txxx.description.trim().toLowerCase();
          if (
            descNorm === 'replaygain_track_gain' ||
            descNorm === 'r128_track_gain' ||
            descNorm === 'replaygain_album_gain'
          ) {
            const match = /([+-]?\d+(?:[.,]\d+)?)/.exec(txxx.value);
            if (match) {
              const parsed = Number(match[1].replace(',', '.'));
              if (Number.isFinite(parsed) && parsed >= -24 && parsed <= 24) {
                out.replayGainDb =
                  descNorm === 'r128_track_gain' && Math.abs(parsed) > 30
                    ? Math.round((parsed / 256) * 10) / 10
                    : Math.round(parsed * 10) / 10;
              }
            }
          }
        }
      }
    }

    pos = dataStart + frameSize;
  }

  return out;
}

export function parseLrcContent(rawContent: string): {
  cues: LyricsCue[];
  hasTimestamps: boolean;
} {
  const normalized = (rawContent || '').replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '');
  const lines = normalized.split('\n');
  const cues: LyricsCue[] = [];
  const timeTagRegex = /\[(\d{1,3}):(\d{2})(?:[.,](\d{1,3}))?\]/g;
  let hasTimestamps = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    // Skip LRC metadata tags like [ar:...], [ti:...], [al:...], [offset:...]
    if (/^\[(?:ar|ti|al|au|by|offset|re|ve|length):/i.test(line)) continue;

    timeTagRegex.lastIndex = 0;
    const timestamps: number[] = [];
    let match: RegExpExecArray | null;
    while ((match = timeTagRegex.exec(line)) !== null) {
      const mins = Number(match[1]);
      const secs = Number(match[2]);
      const fracRaw = match[3] || '0';
      const frac =
        fracRaw.length === 3
          ? Number(fracRaw) / 1000
          : fracRaw.length === 2
            ? Number(fracRaw) / 100
            : Number(fracRaw) / 10;
      if (Number.isFinite(mins) && Number.isFinite(secs) && Number.isFinite(frac)) {
        timestamps.push(mins * 60 + secs + frac);
      }
    }

    if (timestamps.length > 0) {
      hasTimestamps = true;
      const text = line.replace(timeTagRegex, '').trim();
      if (text) {
        for (const ts of timestamps) {
          cues.push({ timeSec: Math.round(ts * 100) / 100, text });
        }
      }
    }
  }

  cues.sort((a, b) => a.timeSec - b.timeSec);
  return { cues, hasTimestamps };
}

export function parseMp4ChaptersFromBuffer(buf: Buffer): MediaChapterItem[] {
  if (!buf || buf.length < 32) return [];
  const markerIdx = buf.indexOf('chpl');
  if (markerIdx < 4 || markerIdx + 13 > buf.length) return [];

  const boxStart = markerIdx - 4;
  const boxSize = buf.readUInt32BE(boxStart);
  if (boxSize < 14 || boxStart + boxSize > buf.length + 1024) return [];

  // FullBox: 4 bytes size + 4 bytes 'chpl' + 1 byte version + 3 bytes flags
  const version = buf[markerIdx + 4];
  let pos = markerIdx + 8;
  // Nero chpl version 1 has 4 reserved bytes before count (1 byte)
  if (version === 1) {
    pos += 4;
  }
  if (pos >= buf.length) return [];
  const entryCount = buf[pos];
  pos += 1;

  const boxLimit = Math.min(buf.length, boxStart + boxSize);
  const chapters: MediaChapterItem[] = [];

  for (let i = 0; i < entryCount && pos + 9 <= boxLimit; i += 1) {
    // Timestamp is 64-bit unsigned in 100-nanosecond ticks
    const high = buf.readUInt32BE(pos);
    const low = buf.readUInt32BE(pos + 4);
    const ticks100Ns = high * 4294967296 + low;
    const startSec = Math.max(0, Math.round((ticks100Ns / 10_000_000) * 10) / 10);
    pos += 8;
    const titleLen = buf[pos];
    pos += 1;
    if (pos + titleLen > boxLimit) break;
    const rawTitle = buf
      .subarray(pos, pos + titleLen)
      .toString('utf8')
      .replace(/\0+$/g, '')
      .trim();
    pos += titleLen;

    chapters.push({
      id: `chpl-${i + 1}`,
      title: rawTitle || `Kapitel ${i + 1}`,
      startSec,
      source: 'file',
    });
  }

  chapters.sort((a, b) => a.startSec - b.startSec);
  return chapters.map((ch, idx) => ({
    ...ch,
    endSec: chapters[idx + 1]?.startSec,
  }));
}
