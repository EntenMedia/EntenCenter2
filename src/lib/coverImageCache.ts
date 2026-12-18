import type React from 'react';

const MAX_RETAINED_COVER_IMAGES = 100;
const loadedCoverUrlSet = new Set<string>();
const retainedCoverImageMap = new Map<string, HTMLImageElement>();

function shouldRetainCoverUrl(url: string): boolean {
  if (!url) return false;
  if (url.startsWith('data:') || url.startsWith('blob:')) return false;
  return (
    url.startsWith('/') ||
    url.startsWith('http://') ||
    url.startsWith('https://')
  );
}

export function markCoverUrlLoaded(rawUrl?: string | null): void {
  const url = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!url || !shouldRetainCoverUrl(url)) return;
  loadedCoverUrlSet.add(url);

  if (typeof Image === 'undefined') return;
  const existing = retainedCoverImageMap.get(url);
  if (existing) {
    // Refresh LRU order
    retainedCoverImageMap.delete(url);
    retainedCoverImageMap.set(url, existing);
    return;
  }

  const img = new Image();
  img.referrerPolicy = 'no-referrer';
  img.decoding = 'async';
  img.src = url;
  retainedCoverImageMap.set(url, img);

  if (retainedCoverImageMap.size > MAX_RETAINED_COVER_IMAGES) {
    const oldestKey = retainedCoverImageMap.keys().next().value;
    if (oldestKey !== undefined) {
      retainedCoverImageMap.delete(oldestKey);
      loadedCoverUrlSet.delete(oldestKey);
    }
  }
}

export function isCoverUrlLoaded(rawUrl?: string | null): boolean {
  const url = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!url) return false;
  return loadedCoverUrlSet.has(url);
}

export function handleRetainedCoverLoad(
  e: React.SyntheticEvent<HTMLImageElement>
): void {
  const el = e.currentTarget;
  if (!el || !el.complete || el.naturalWidth <= 0) return;
  const resolved = el.currentSrc || el.getAttribute('src') || '';
  markCoverUrlLoaded(resolved);
}
