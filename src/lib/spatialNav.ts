export type SpatialDirection = 'up' | 'down' | 'left' | 'right';

const BASE_FOCUSABLES = [
  'a[href]',
  'button:not(:disabled)',
  'input:not(:disabled):not([type="hidden"])',
  'select:not(:disabled)',
  'textarea:not(:disabled)',
  '[tabindex]:not([tabindex="-1"])',
  '[role="button"]:not([aria-disabled="true"])',
];

const FOCUSABLE_SELECTOR_DIALOG = BASE_FOCUSABLES.map(
  (s) => `${s}:not([data-dp-skip="true"])`
).join(', ');

const FOCUSABLE_SELECTOR_BROWSE = BASE_FOCUSABLES.map(
  (s) => `${s}:not([data-dp-skip="true"]):not([data-dp-skip-browse="true"])`
).join(', ');

interface MeasuredSpatialCandidate {
  el: HTMLElement;
  rect: DOMRect;
  cx: number;
  cy: number;
}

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

function isElementInteractableStrict(el: HTMLElement): boolean {
  if (!el.isConnected) return false;
  if (el.closest('[aria-hidden="true"], [inert]')) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || style.pointerEvents === 'none') {
    return false;
  }
  return true;
}

function collectMeasuredCandidates(scopeRoot: HTMLElement): MeasuredSpatialCandidate[] {
  const isDialogScope = scopeRoot.getAttribute('role') === 'dialog';
  const selector = isDialogScope ? FOCUSABLE_SELECTOR_DIALOG : FOCUSABLE_SELECTOR_BROWSE;
  const raw = scopeRoot.querySelectorAll<HTMLElement>(selector);
  const result: MeasuredSpatialCandidate[] = [];

  for (let i = 0; i < raw.length; i++) {
    const el = raw[i];
    if (el.hidden || el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true') {
      continue;
    }
    const rect = resolveElementRect(el);
    if (rect.width < 2 || rect.height < 2) {
      continue;
    }
    result.push({
      el,
      rect,
      cx: rect.left + rect.width * 0.5,
      cy: rect.top + rect.height * 0.5,
    });
  }

  return result;
}

export function getSpatialFocusables(scopeRoot: HTMLElement): HTMLElement[] {
  const measured = collectMeasuredCandidates(scopeRoot);
  const out: HTMLElement[] = [];
  for (let i = 0; i < measured.length; i++) {
    out.push(measured[i].el);
  }
  return out;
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
  const candidates = collectMeasuredCandidates(scopeRoot);
  if (candidates.length === 0) return null;

  if (!current || !scopeRoot.contains(current)) {
    return pickInitialSpatialElementFromMeasured(candidates);
  }

  const curRect = resolveElementRect(current);
  if (curRect.width < 2 || curRect.height < 2) {
    return pickInitialSpatialElementFromMeasured(candidates);
  }

  const curCx = curRect.left + curRect.width * 0.5;
  const curCy = curRect.top + curRect.height * 0.5;
  const isHorizontal = direction === 'left' || direction === 'right';

  interface ScoredCandidate {
    el: HTMLElement;
    aligned: boolean;
    score: number;
  }

  const scored: ScoredCandidate[] = [];

  for (let i = 0; i < candidates.length; i++) {
    const cand = candidates[i];
    if (cand.el === current) continue;
    const { rect, cx, cy } = cand;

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

    scored.push({ el: cand.el, aligned, score });
  }

  if (scored.length === 0) return null;

  let pool = scored;
  if (isHorizontal) {
    const aligned = scored.filter((item) => item.aligned);
    if (aligned.length > 0) {
      pool = aligned;
    }
  }

  pool.sort((a, b) => a.score - b.score);

  for (let i = 0; i < pool.length; i++) {
    const candidateEl = pool[i].el;
    if (isElementInteractableStrict(candidateEl)) {
      return candidateEl;
    }
  }

  return null;
}

function pickInitialSpatialElementFromMeasured(
  candidates: MeasuredSpatialCandidate[]
): HTMLElement | null {
  for (let i = 0; i < candidates.length; i++) {
    const el = candidates[i].el;
    if (
      (el.dataset.dpCardPrimary === 'true' || el.tagName === 'BUTTON') &&
      isElementInteractableStrict(el)
    ) {
      return el;
    }
  }
  for (let i = 0; i < candidates.length; i++) {
    const el = candidates[i].el;
    if (isElementInteractableStrict(el)) {
      return el;
    }
  }
  return null;
}

export function pickInitialSpatialElement(candidates: HTMLElement[]): HTMLElement | null {
  if (candidates.length === 0) return null;
  for (let i = 0; i < candidates.length; i++) {
    const el = candidates[i];
    if (
      (el.dataset.dpCardPrimary === 'true' || el.tagName === 'BUTTON') &&
      isElementInteractableStrict(el)
    ) {
      return el;
    }
  }
  for (let i = 0; i < candidates.length; i++) {
    if (isElementInteractableStrict(candidates[i])) {
      return candidates[i];
    }
  }
  return null;
}

export function focusSpatialElement(target: HTMLElement, instant = false): void {
  try {
    target.focus({ preventScroll: true });
  } catch {
    target.focus();
  }

  const scrollTarget =
    target.dataset.dpCardPrimary === 'true' ? (target.closest('article') ?? target) : target;

  const isTv = typeof document !== 'undefined' && document.documentElement.dataset.isTv === 'true';
  const rect = scrollTarget.getBoundingClientRect();
  const vw = window.innerWidth || document.documentElement.clientWidth || 1280;
  const vh = window.innerHeight || document.documentElement.clientHeight || 720;
  const inMain = Boolean(scrollTarget.closest('main'));
  const topMargin = isTv ? 88 : 72;
  const bottomMargin = isTv ? 28 : 16;
  const leftMargin = isTv ? (inMain ? 260 : 24) : 16;
  const rightMargin = isTv ? 32 : 16;

  let needsScroll =
    rect.top < topMargin ||
    rect.bottom > vh - bottomMargin ||
    rect.left < leftMargin ||
    rect.right > vw - rightMargin;

  if (!needsScroll) {
    const hScroller = scrollTarget.closest<HTMLElement>('.overflow-x-auto');
    if (hScroller) {
      const pRect = hScroller.getBoundingClientRect();
      if (rect.left < pRect.left + 8 || rect.right > pRect.right - 8) {
        needsScroll = true;
      }
    }
  }

  if (!needsScroll) {
    return;
  }

  try {
    scrollTarget.scrollIntoView({
      behavior: isTv || instant ? 'auto' : 'smooth',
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
  if (targetRegion.getClientRects().length === 0) return null;

  if (preferActiveNav) {
    const activeNav = targetRegion.querySelector<HTMLElement>('[aria-current="page"]');
    if (
      activeNav &&
      !activeNav.hasAttribute('disabled') &&
      activeNav.getClientRects().length > 0 &&
      isElementInteractableStrict(activeNav)
    ) {
      return activeNav;
    }
  }

  const candidates = collectMeasuredCandidates(targetRegion);
  if (candidates.length === 0) return null;
  if (!current || !current.isConnected) {
    return pickInitialSpatialElementFromMeasured(candidates);
  }

  const curRect = resolveElementRect(current);
  const curCx = curRect.left + curRect.width * 0.5;
  const curCy = curRect.top + curRect.height * 0.5;

  const scored: { el: HTMLElement; dist: number }[] = [];
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    const dist = Math.hypot(c.cx - curCx, c.cy - curCy);
    scored.push({ el: c.el, dist });
  }
  scored.sort((a, b) => a.dist - b.dist);

  for (let i = 0; i < scored.length; i++) {
    if (isElementInteractableStrict(scored[i].el)) {
      return scored[i].el;
    }
  }

  return pickInitialSpatialElementFromMeasured(candidates);
}
