export type SpatialDirection = 'up' | 'down' | 'left' | 'right';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not(:disabled)',
  'input:not(:disabled):not([type="hidden"])',
  'select:not(:disabled)',
  'textarea:not(:disabled)',
  '[tabindex]:not([tabindex="-1"])',
  '[role="button"]:not([aria-disabled="true"])',
].join(', ');

function resolveElementRect(el: HTMLElement): DOMRect {
  const rect = el.getBoundingClientRect();
  if (rect.width >= 2 && rect.height >= 2) {
    return rect;
  }
  if (el.dataset.dpCardPrimary === 'true') {
    const article = el.closest('article');
    if (article) {
      return article.getBoundingClientRect();
    }
  }
  return rect;
}

function isElementEffectivelyVisible(el: HTMLElement, isDialogScope: boolean): boolean {
  if (!el.isConnected) return false;
  if (el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true') return false;
  if (el.dataset.dpSkip === 'true') return false;
  if (!isDialogScope && el.dataset.dpSkipBrowse === 'true') return false;

  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || style.pointerEvents === 'none') {
    return false;
  }

  const rect = resolveElementRect(el);
  if (rect.width < 2 || rect.height < 2) {
    return false;
  }

  const hiddenAncestor = el.closest('[aria-hidden="true"], [inert]');
  if (hiddenAncestor) {
    return false;
  }

  return true;
}

export function getSpatialFocusables(scopeRoot: HTMLElement): HTMLElement[] {
  const isDialogScope = scopeRoot.getAttribute('role') === 'dialog';
  const raw = Array.from(scopeRoot.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
  const seen = new Set<HTMLElement>();
  const result: HTMLElement[] = [];

  for (const el of raw) {
    if (seen.has(el)) continue;
    if (!isElementEffectivelyVisible(el, isDialogScope)) continue;
    seen.add(el);
    result.push(el);
  }

  return result;
}

function intervalGap(aStart: number, aEnd: number, bStart: number, bEnd: number): number {
  if (aEnd >= bStart && bEnd >= aStart) return 0;
  return aEnd < bStart ? bStart - aEnd : aStart - bEnd;
}

function intervalOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): number {
  return Math.max(0, Math.min(aEnd, bEnd) - Math.max(aStart, bStart));
}

export function findNextSpatialElement(
  current: HTMLElement | null,
  direction: SpatialDirection,
  scopeRoot: HTMLElement
): HTMLElement | null {
  const candidates = getSpatialFocusables(scopeRoot);
  if (candidates.length === 0) return null;

  if (!current || !scopeRoot.contains(current)) {
    return pickInitialSpatialElement(candidates);
  }

  const curRect = resolveElementRect(current);
  if (curRect.width < 2 || curRect.height < 2) {
    return pickInitialSpatialElement(candidates);
  }

  const curCx = curRect.left + curRect.width / 2;
  const curCy = curRect.top + curRect.height / 2;
  const isHorizontal = direction === 'left' || direction === 'right';

  interface ScoredCandidate {
    el: HTMLElement;
    aligned: boolean;
    score: number;
  }

  const scored: ScoredCandidate[] = [];

  for (const cand of candidates) {
    if (cand === current) continue;
    const rect = resolveElementRect(cand);
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;

    if (direction === 'right' && cx <= curCx + 4) continue;
    if (direction === 'left' && cx >= curCx - 4) continue;
    if (direction === 'down' && cy <= curCy + 4) continue;
    if (direction === 'up' && cy >= curCy - 4) continue;

    let primaryEdgeGap = 0;
    let primaryCenterDist = 0;
    let orthGap = 0;
    let orthOverlap = 0;
    let orthCenterDist = 0;

    if (isHorizontal) {
      primaryEdgeGap =
        direction === 'right'
          ? Math.max(0, rect.left - curRect.right)
          : Math.max(0, curRect.left - rect.right);
      primaryCenterDist = Math.abs(cx - curCx);
      orthGap = intervalGap(curRect.top, curRect.bottom, rect.top, rect.bottom);
      orthOverlap = intervalOverlap(curRect.top, curRect.bottom, rect.top, rect.bottom);
      orthCenterDist = Math.abs(cy - curCy);

      // Horizontal D-Pad movements should stay within the same visual row/strip
      const maxVerticalDrift = Math.max(curRect.height, rect.height) * 0.75 + 24;
      if (orthGap > maxVerticalDrift) continue;
    } else {
      primaryEdgeGap =
        direction === 'down'
          ? Math.max(0, rect.top - curRect.bottom)
          : Math.max(0, curRect.top - rect.bottom);
      primaryCenterDist = Math.abs(cy - curCy);
      orthGap = intervalGap(curRect.left, curRect.right, rect.left, rect.right);
      orthOverlap = intervalOverlap(curRect.left, curRect.right, rect.left, rect.right);
      orthCenterDist = Math.abs(cx - curCx);
    }

    const aligned = orthOverlap > 0 || orthGap <= 8;
    const primaryMetric = primaryEdgeGap > 0 ? primaryEdgeGap : primaryCenterDist * 0.65;
    const score = isHorizontal
      ? primaryMetric + orthGap * 4.5 + orthCenterDist * 0.25
      : primaryMetric * 3.5 + orthGap + orthCenterDist * 0.2;

    scored.push({ el: cand, aligned, score });
  }

  if (scored.length === 0) return null;

  if (isHorizontal) {
    const aligned = scored.filter((item) => item.aligned);
    const pool = aligned.length > 0 ? aligned : scored;
    pool.sort((a, b) => a.score - b.score);
    return pool[0]?.el ?? null;
  }

  // For vertical moves, sort globally by row-preserving score (primaryMetric * 3.5 + orthGap),
  // which aligns vertically when rows have matching columns while never skipping over a closer row.
  scored.sort((a, b) => a.score - b.score);
  return scored[0]?.el ?? null;
}

export function pickInitialSpatialElement(candidates: HTMLElement[]): HTMLElement | null {
  if (candidates.length === 0) return null;
  const preferred = candidates.find(
    (el) => el.dataset.dpCardPrimary === 'true' || el.tagName === 'BUTTON'
  );
  return preferred ?? candidates[0];
}

export function focusSpatialElement(target: HTMLElement): void {
  try {
    target.focus({ preventScroll: true });
  } catch {
    target.focus();
  }

  const scrollTarget =
    target.dataset.dpCardPrimary === 'true' ? (target.closest('article') ?? target) : target;

  try {
    scrollTarget.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest',
      inline: 'nearest',
    });
  } catch {
    scrollTarget.scrollIntoView();
  }
}

export function shouldYieldNavigationKey(
  activeEl: Element | null,
  directionOrEnter: SpatialDirection | 'enter'
): boolean {
  if (!(activeEl instanceof HTMLElement)) return false;

  if (activeEl.isContentEditable) return true;

  const tag = activeEl.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') {
    return true;
  }

  if (tag === 'INPUT') {
    const input = activeEl as HTMLInputElement;
    const type = (input.type || 'text').toLowerCase();

    if (directionOrEnter === 'enter') {
      return true;
    }

    if (directionOrEnter === 'left' || directionOrEnter === 'right') {
      return true;
    }

    // Number / date / time / range inputs use Up/Down arrows natively
    if (
      type === 'number' ||
      type === 'date' ||
      type === 'time' ||
      type === 'datetime-local' ||
      type === 'month' ||
      type === 'week' ||
      type === 'range'
    ) {
      return true;
    }
  }

  return false;
}

export function findCrossRegionSpatialTarget(
  current: HTMLElement | null,
  targetRegion: HTMLElement | null,
  preferActiveNav = false
): HTMLElement | null {
  if (!targetRegion || !targetRegion.isConnected) return null;
  const style = window.getComputedStyle(targetRegion);
  if (style.display === 'none' || style.visibility === 'hidden') return null;
  if (targetRegion.getClientRects().length === 0) return null;

  if (preferActiveNav) {
    const activeNav = targetRegion.querySelector<HTMLElement>('[aria-current="page"]');
    if (activeNav && !activeNav.hasAttribute('disabled') && activeNav.getClientRects().length > 0) {
      return activeNav;
    }
  }

  const candidates = getSpatialFocusables(targetRegion);
  if (candidates.length === 0) return null;
  if (!current || !current.isConnected) {
    return pickInitialSpatialElement(candidates);
  }

  const curRect = resolveElementRect(current);
  const curCx = curRect.left + curRect.width / 2;
  const curCy = curRect.top + curRect.height / 2;

  let best: HTMLElement | null = null;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const cand of candidates) {
    const r = resolveElementRect(cand);
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const dist = Math.hypot(cx - curCx, cy - curCy);
    if (dist < bestDist) {
      bestDist = dist;
      best = cand;
    }
  }

  return best ?? pickInitialSpatialElement(candidates);
}

