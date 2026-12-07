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

let lastRepeatDirection = '';
let lastRepeatTimestampMs = 0;

/**
 * Throttles held D-Pad / arrow key auto-repeat events so rapid remote repeats never build a
 * multi-second input queue on Android TV / Google TV WebViews, while initial taps execute immediately.
 */
export function shouldThrottleSpatialRepeat(
  e: KeyboardEvent,
  minIntervalMs?: number
): boolean {
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (!e.repeat) {
    lastRepeatDirection = e.key;
    lastRepeatTimestampMs = now;
    return false;
  }
  const isTv = typeof document !== 'undefined' && document.documentElement.dataset.isTv === 'true';
  const effectiveMinMs = minIntervalMs ?? (isTv ? 72 : 36);
  if (lastRepeatDirection === e.key && now - lastRepeatTimestampMs < effectiveMinMs) {
    return true;
  }
  lastRepeatDirection = e.key;
  lastRepeatTimestampMs = now;
  return false;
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
  if (!el.isConnected || el.hidden || el.getClientRects().length === 0) return false;
  if (el.closest('[aria-hidden="true"], [inert]')) return false;
  const checkVis = (el as HTMLElement & {
    checkVisibility?: (opts?: { checkOpacity?: boolean; checkVisibilityCSS?: boolean }) => boolean;
  }).checkVisibility;
  if (typeof checkVis === 'function') {
    return Boolean(checkVis.call(el, { checkOpacity: false, checkVisibilityCSS: true }));
  }
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || style.pointerEvents === 'none') {
    return false;
  }
  return true;
}

function isInsideLockedTvGate(el: HTMLElement): boolean {
  const gate = el.closest<HTMLElement>('[data-dp-tv-gate-locked="true"]');
  return Boolean(gate && gate !== el);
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
    if (isInsideLockedTvGate(el)) {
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

/**
 * Collects candidates from a home row section without measuring offscreen cards scrolled far horizontally.
 */
function collectVisibleRowSectionCandidates(section: HTMLElement): MeasuredSpatialCandidate[] {
  if (section.dataset.dpTvGateLocked === 'true') {
    if (!section.hidden && section.tabIndex >= 0) {
      const rect = resolveElementRect(section);
      if (rect.width >= 2 && rect.height >= 2) {
        return [
          {
            el: section,
            rect,
            cx: rect.left + rect.width * 0.5,
            cy: rect.top + rect.height * 0.5,
          },
        ];
      }
    }
    return [];
  }

  const track = section.querySelector<HTMLElement>('[data-dp-row-track="true"]');
  if (!track) {
    return collectMeasuredCandidates(section);
  }

  const result: MeasuredSpatialCandidate[] = [];
  const opener = section.querySelector<HTMLElement>('[data-dp-row-opener="true"]');
  if (opener && !opener.hidden && !opener.hasAttribute('disabled')) {
    const rect = resolveElementRect(opener);
    if (rect.width >= 2 && rect.height >= 2) {
      result.push({
        el: opener,
        rect,
        cx: rect.left + rect.width * 0.5,
        cy: rect.top + rect.height * 0.5,
      });
    }
  }

  const scrollLeft = track.scrollLeft;
  const viewWidth = track.clientWidth || 1280;
  const minX = scrollLeft - 140;
  const maxX = scrollLeft + viewWidth + 140;
  const children = track.children;

  for (let i = 0; i < children.length; i++) {
    const art = children[i] as HTMLElement;
    if (art.tagName !== 'ARTICLE') continue;
    const left = art.offsetLeft;
    const width = art.offsetWidth;
    if (width > 0) {
      if (left + width < minX) continue;
      if (left > maxX) break;
    }
    const primary = art.querySelector<HTMLElement>('[data-dp-card-primary="true"]');
    if (!primary || primary.hidden || primary.hasAttribute('disabled')) continue;
    const rect = resolveElementRect(primary);
    if (rect.width < 2 || rect.height < 2) continue;
    result.push({
      el: primary,
      rect,
      cx: rect.left + rect.width * 0.5,
      cy: rect.top + rect.height * 0.5,
    });
    if (result.length >= 10) break;
  }

  if (result.length > 0) {
    return result;
  }
  return collectMeasuredCandidates(section);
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

function findFastRowHorizontalNeighbor(
  current: HTMLElement,
  direction: 'left' | 'right'
): HTMLElement | null {
  if (current.dataset.dpCardPrimary === 'true') {
    const article = current.closest('article');
    const track = article?.closest<HTMLElement>('[data-dp-row-track="true"]');
    if (article && track) {
      let sibling =
        direction === 'right' ? article.nextElementSibling : article.previousElementSibling;
      while (sibling) {
        if (sibling instanceof HTMLElement && sibling.tagName === 'ARTICLE') {
          const primary = sibling.querySelector<HTMLElement>('[data-dp-card-primary="true"]');
          if (primary && !primary.hidden && !primary.hasAttribute('disabled')) {
            return primary;
          }
        }
        sibling =
          direction === 'right' ? sibling.nextElementSibling : sibling.previousElementSibling;
      }
      if (direction === 'left') {
        const rowSection = track.closest<HTMLElement>('[data-dp-home-section="true"]');
        const opener = rowSection?.querySelector<HTMLElement>('[data-dp-row-opener="true"]');
        if (opener && !opener.hidden && !opener.hasAttribute('disabled')) {
          return opener;
        }
      }
      return null;
    }
  }

  if (current.dataset.dpRowOpener === 'true' && direction === 'right') {
    const rowSection = current.closest<HTMLElement>('[data-dp-home-section="true"]');
    const track = rowSection?.querySelector<HTMLElement>('[data-dp-row-track="true"]');
    const firstPrimary = track?.querySelector<HTMLElement>(
      'article [data-dp-card-primary="true"]'
    );
    if (firstPrimary && !firstPrimary.hidden && !firstPrimary.hasAttribute('disabled')) {
      return firstPrimary;
    }
  }

  return null;
}

function findFastGridNeighbor(
  current: HTMLElement,
  direction: SpatialDirection,
  scopeRoot: HTMLElement
): { handled: boolean; target: HTMLElement | null } {
  if (current.dataset.dpCardPrimary !== 'true') {
    return { handled: false, target: null };
  }
  const article = current.closest('article');
  const grid = article?.closest<HTMLElement>('[data-dp-grid="true"]');
  if (!article || !grid) {
    return { handled: false, target: null };
  }

  const curRect = resolveElementRect(current);
  if (curRect.width < 2 || curRect.height < 2) {
    return { handled: false, target: null };
  }

  if (direction === 'left' || direction === 'right') {
    let sibling =
      direction === 'right' ? article.nextElementSibling : article.previousElementSibling;
    while (sibling) {
      if (sibling instanceof HTMLElement && sibling.tagName === 'ARTICLE') {
        const primary = sibling.querySelector<HTMLElement>('[data-dp-card-primary="true"]');
        if (primary && !primary.hidden && !primary.hasAttribute('disabled')) {
          const sibRect = resolveElementRect(primary);
          if (Math.abs(sibRect.top - curRect.top) < Math.max(curRect.height, sibRect.height) * 0.5) {
            return { handled: true, target: primary };
          }
          // Reached start/end of visual row in grid
          if (direction === 'left') {
            return { handled: false, target: null };
          }
          return { handled: true, target: null };
        }
      }
      sibling =
        direction === 'right' ? sibling.nextElementSibling : sibling.previousElementSibling;
    }
    return { handled: direction === 'right', target: null };
  }

  // Vertical move inside grid: stop immediately after measuring the adjacent visual row
  const localCandidates: MeasuredSpatialCandidate[] = [];
  let sibling = direction === 'down' ? article.nextElementSibling : article.previousElementSibling;
  let inspected = 0;
  let adjacentRowTop: number | null = null;
  while (sibling && inspected < 12) {
    if (sibling instanceof HTMLElement && sibling.tagName === 'ARTICLE') {
      inspected++;
      const primary = sibling.querySelector<HTMLElement>('[data-dp-card-primary="true"]');
      if (primary && !primary.hidden && !primary.hasAttribute('disabled')) {
        const rect = resolveElementRect(primary);
        if (rect.width >= 2 && rect.height >= 2) {
          const isInAdjacentOrOtherRow =
            direction === 'down'
              ? rect.top > curRect.top + curRect.height * 0.45
              : rect.top < curRect.top - curRect.height * 0.45;
          if (isInAdjacentOrOtherRow) {
            if (adjacentRowTop === null) {
              adjacentRowTop = rect.top;
            } else if (Math.abs(rect.top - adjacentRowTop) > rect.height * 0.5) {
              break;
            }
          }
          localCandidates.push({
            el: primary,
            rect,
            cx: rect.left + rect.width * 0.5,
            cy: rect.top + rect.height * 0.5,
          });
        }
      }
    }
    sibling = direction === 'down' ? sibling.nextElementSibling : sibling.previousElementSibling;
  }

  const match = scoreCandidatesFromRect(localCandidates, current, curRect, direction);
  if (match) {
    return { handled: true, target: match };
  }

  if (direction === 'up') {
    const controls = scopeRoot.querySelector<HTMLElement>('[data-dp-home-controls="true"]');
    if (controls) {
      const controlsMatch = scoreCandidatesFromRect(
        collectMeasuredCandidates(controls),
        current,
        curRect,
        'up'
      );
      if (controlsMatch) {
        return { handled: true, target: controlsMatch };
      }
    }
    return { handled: false, target: null };
  }

  return { handled: true, target: null };
}

function scoreCandidatesFromRect(
  candidates: MeasuredSpatialCandidate[],
  current: HTMLElement | null,
  curRect: DOMRect,
  direction: SpatialDirection
): HTMLElement | null {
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

export function findNextSpatialElement(
  current: HTMLElement | null,
  direction: SpatialDirection,
  scopeRoot: HTMLElement
): HTMLElement | null {
  if (current && scopeRoot.contains(current)) {
    // 1. O(1) fast path along horizontal poster rows & row opener buttons
    if (direction === 'left' || direction === 'right') {
      const isRowTrackCard =
        current.dataset.dpCardPrimary === 'true' && Boolean(current.closest('[data-dp-row-track="true"]'));
      const isRowOpener = current.dataset.dpRowOpener === 'true';
      if (isRowTrackCard || isRowOpener) {
        const fastNeighbor = findFastRowHorizontalNeighbor(current, direction);
        if (fastNeighbor) {
          return fastNeighbor;
        }
        if (direction === 'right') return null;
        if (direction === 'left' && isRowOpener) return null;
      }
    }

    // 2. O(1) / local-window fast path inside Category Grid view
    if (scopeRoot.dataset.ententhekeRoot === 'true') {
      const gridResult = findFastGridNeighbor(current, direction, scopeRoot);
      if (gridResult.handled) {
        return gridResult.target;
      }
    }

    // 3. Section-scoped vertical fast path on EntenTheke home rows (only measures visible horizontal slice)
    if (
      (direction === 'up' || direction === 'down') &&
      scopeRoot.dataset.ententhekeRoot === 'true'
    ) {
      const homeSections = scopeRoot.querySelectorAll<HTMLElement>('[data-dp-home-section="true"]');
      if (homeSections.length > 0) {
        const curRect = resolveElementRect(current);
        if (curRect.width >= 2 && curRect.height >= 2) {
          const curSection = current.closest<HTMLElement>('[data-dp-home-section="true"]');
          if (curSection) {
            const isMediaRow = Boolean(curSection.querySelector('[data-dp-row-track="true"]'));
            if (!isMediaRow && curSection.dataset.dpTvGateLocked !== 'true') {
              const insideMatch = scoreCandidatesFromRect(
                collectMeasuredCandidates(curSection),
                current,
                curRect,
                direction
              );
              if (insideMatch) return insideMatch;
            }

            let curIdx = -1;
            for (let i = 0; i < homeSections.length; i++) {
              if (homeSections[i] === curSection) {
                curIdx = i;
                break;
              }
            }

            if (curIdx !== -1) {
              const step = direction === 'down' ? 1 : -1;
              for (let i = curIdx + step; i >= 0 && i < homeSections.length; i += step) {
                const match = scoreCandidatesFromRect(
                  collectVisibleRowSectionCandidates(homeSections[i]),
                  current,
                  curRect,
                  direction
                );
                if (match) return match;
              }
              if (direction === 'up') {
                const controls = scopeRoot.querySelector<HTMLElement>('[data-dp-home-controls="true"]');
                if (controls) {
                  const controlsMatch = scoreCandidatesFromRect(
                    collectMeasuredCandidates(controls),
                    current,
                    curRect,
                    direction
                  );
                  if (controlsMatch) return controlsMatch;
                }
              }
              return null;
            }
          } else if (current.closest('[data-dp-home-controls="true"]') && direction === 'down') {
            for (let i = 0; i < homeSections.length; i++) {
              const match = scoreCandidatesFromRect(
                collectVisibleRowSectionCandidates(homeSections[i]),
                current,
                curRect,
                'down'
              );
              if (match) return match;
            }
          }
        }
      }
    }
  }

  if (!current || !scopeRoot.contains(current)) {
    return pickInitialSpatialElementInScope(scopeRoot);
  }

  const candidates = collectMeasuredCandidates(scopeRoot);
  if (candidates.length === 0) return null;

  const curRect = resolveElementRect(current);
  if (curRect.width < 2 || curRect.height < 2) {
    return pickInitialSpatialElementFromMeasured(candidates);
  }

  return scoreCandidatesFromRect(candidates, current, curRect, direction);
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

/**
 * O(1) initial element picker that stops on the first visible interactable control without
 * running getBoundingClientRect() on every element in a large container.
 */
export function pickInitialSpatialElementInScope(scopeRoot: HTMLElement): HTMLElement | null {
  const isDialogScope = scopeRoot.getAttribute('role') === 'dialog';
  const selector = isDialogScope ? FOCUSABLE_SELECTOR_DIALOG : FOCUSABLE_SELECTOR_BROWSE;
  const raw = scopeRoot.querySelectorAll<HTMLElement>(selector);
  let firstFallback: HTMLElement | null = null;
  const scanLimit = Math.min(raw.length, 48);

  for (let i = 0; i < scanLimit; i++) {
    const el = raw[i];
    if (el.hidden || el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true') {
      continue;
    }
    if (isInsideLockedTvGate(el)) {
      continue;
    }
    const rect = resolveElementRect(el);
    if (rect.width < 2 || rect.height < 2) {
      continue;
    }
    if (!isElementInteractableStrict(el)) {
      continue;
    }
    if (
      el.dataset.dpTvGateLocked === 'true' ||
      el.dataset.dpCardPrimary === 'true' ||
      el.tagName === 'BUTTON'
    ) {
      return el;
    }
    if (!firstFallback) {
      firstFallback = el;
    }
  }

  if (firstFallback) return firstFallback;

  for (let i = scanLimit; i < raw.length; i++) {
    const el = raw[i];
    if (el.hidden || el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true') {
      continue;
    }
    if (isInsideLockedTvGate(el)) {
      continue;
    }
    const rect = resolveElementRect(el);
    if (rect.width >= 2 && rect.height >= 2 && isElementInteractableStrict(el)) {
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

function getPinnedHeaderBottom(isTv: boolean): number {
  if (isTv) return 0;
  const header = document.querySelector<HTMLElement>('header[data-app-header="true"]');
  if (!header) return 0;
  if (!header.classList.contains('sticky') && !header.classList.contains('fixed')) {
    const pos = window.getComputedStyle(header).position;
    if (pos !== 'sticky' && pos !== 'fixed') return 0;
  }
  const rect = header.getBoundingClientRect();
  if (rect.height <= 0 || rect.bottom <= 0 || rect.top > 4) return 0;
  return rect.bottom;
}

let lastTvCenteredSection: HTMLElement | null = null;
let lastTvCenteredScrollY = -1;

export function resetSpatialTvScrollCache(): void {
  lastTvCenteredSection = null;
  lastTvCenteredScrollY = -1;
}

export function focusSpatialElement(target: HTMLElement, instant = false): void {
  const scrollTarget =
    target.dataset.dpCardPrimary === 'true' ? (target.closest('article') ?? target) : target;

  const isTv = typeof document !== 'undefined' && document.documentElement.dataset.isTv === 'true';
  const scrollBehavior: ScrollBehavior = isTv || instant ? 'auto' : 'smooth';

  // Read all layout metrics BEFORE mutating focus so Blink never suffers synchronous reflow after style dirtying
  const dialogEl = scrollTarget.closest<HTMLElement>('[role="dialog"]');
  const inSidebar = !dialogEl && Boolean(scrollTarget.closest('aside'));
  const rect = scrollTarget.getBoundingClientRect();

  // On TV, keep text inputs highlighted without immediately popping open the on-screen keyboard
  // until the user explicitly confirms with OK (Enter / Select) or taps/clicks directly.
  if (isTv && isTvTextInputControl(target) && target.dataset.tvInputActive !== 'true') {
    prepareTvInputHighlightOnly(target);
  }

  if (dialogEl || inSidebar) {
    try {
      target.focus({ preventScroll: true });
    } catch {
      target.focus();
    }
    const container =
      scrollTarget.closest<HTMLElement>('.overflow-y-auto, nav') ?? dialogEl ?? undefined;
    if (container) {
      const cRect = container.getBoundingClientRect();
      if (rect.top >= cRect.top + 4 && rect.bottom <= cRect.bottom - 4) {
        return;
      }
    }
    try {
      scrollTarget.scrollIntoView({
        behavior: scrollBehavior,
        block: 'nearest',
        inline: 'nearest',
      });
    } catch {
      scrollTarget.scrollIntoView();
    }
    return;
  }

  const vh = window.innerHeight || document.documentElement.clientHeight || 720;
  const hScroller = scrollTarget.closest<HTMLElement>('.overflow-x-auto');
  let deltaX = 0;
  if (hScroller) {
    const pRect = hScroller.getBoundingClientRect();
    const hPad = 14;
    if (rect.left < pRect.left + hPad) {
      deltaX = rect.left - (pRect.left + hPad);
    } else if (rect.right > pRect.right - hPad) {
      deltaX = rect.right - (pRect.right - hPad);
    }
  }

  const inHeader = Boolean(scrollTarget.closest('header[data-app-header="true"]'));
  const inHomeControls = Boolean(scrollTarget.closest('[data-dp-home-controls="true"]'));
  const headerBottom = inHeader ? 0 : getPinnedHeaderBottom(isTv);
  const topMargin = headerBottom > 0 ? headerBottom + 12 : isTv ? 12 : 16;
  const bottomMargin = isTv ? 14 : 16;
  const safeHeight = Math.max(120, vh - topMargin - bottomMargin);

  let frameTop = rect.top;
  let frameBottom = rect.bottom;
  let deltaY = 0;

  const homeSection = scrollTarget.closest<HTMLElement>('[data-dp-home-section="true"]');

  if (isTv && (inHeader || inHomeControls) && window.scrollY > 0) {
    deltaY = -window.scrollY;
    lastTvCenteredSection = null;
  } else if (isTv && homeSection) {
    const curScrollY = window.scrollY;
    const sameAlreadyCenteredSection =
      lastTvCenteredSection === homeSection &&
      Math.abs(curScrollY - lastTvCenteredScrollY) <= 4 &&
      rect.top >= topMargin &&
      rect.bottom <= vh - bottomMargin;

    if (!sameAlreadyCenteredSection) {
      const secRect = homeSection.getBoundingClientRect();
      let hasPrevHomeSection = false;
      let prevEl = homeSection.previousElementSibling;
      while (prevEl) {
        if (
          prevEl instanceof HTMLElement &&
          (prevEl.dataset.dpHomeSection === 'true' || prevEl.querySelector('[data-dp-home-section="true"]'))
        ) {
          hasPrevHomeSection = true;
          break;
        }
        prevEl = prevEl.previousElementSibling;
      }
      const isFirstHomeSection = !hasPrevHomeSection;

      if (secRect.height > 0 && secRect.height <= safeHeight + 24) {
        const bottomAtZero = secRect.bottom + curScrollY;
        if (isFirstHomeSection && bottomAtZero <= vh - bottomMargin + 10) {
          deltaY = -curScrollY;
        } else {
          const desiredTop = topMargin + Math.max(0, Math.round((safeHeight - secRect.height) * 0.5));
          const rawDelta = secRect.top - desiredTop;
          if (Math.abs(rawDelta) >= 2) {
            deltaY = rawDelta;
          }
        }
      } else {
        // Section is taller than viewport (e.g. Frag die Ente with results): ensure focused target stays fully visible
        if (rect.top - secRect.top <= safeHeight * 0.5 && secRect.top < topMargin && rect.bottom - secRect.top <= safeHeight) {
          deltaY = secRect.top - topMargin;
        } else if (frameTop < topMargin) {
          deltaY = frameTop - topMargin;
        } else if (frameBottom > vh - bottomMargin) {
          const pushDown = frameBottom - (vh - bottomMargin);
          const maxSafeDelta = Math.max(0, frameTop - topMargin);
          deltaY = Math.min(pushDown, maxSafeDelta);
          if (deltaY === 0 && rect.top < topMargin) {
            deltaY = rect.top - topMargin;
          }
        }
      }
      lastTvCenteredSection = homeSection;
      lastTvCenteredScrollY = curScrollY + deltaY;
    }
  } else {
    // Skip measuring full section height when the target itself is already vertically inside safe bounds
    const targetOutsideVerticalSafe =
      rect.top < topMargin || rect.bottom > vh - bottomMargin;
    if (targetOutsideVerticalSafe && homeSection) {
      if (
        homeSection.dataset.dpTvGateLocked === 'true' ||
        homeSection.querySelector('[data-dp-row-track="true"]')
      ) {
        const secRect = homeSection.getBoundingClientRect();
        if (secRect.height > 0 && secRect.height <= safeHeight) {
          frameTop = Math.min(rect.top, secRect.top);
          frameBottom = Math.max(rect.bottom, secRect.bottom);
        }
      }
    }

    if (frameTop < topMargin) {
      deltaY = frameTop - topMargin;
    } else if (frameBottom > vh - bottomMargin) {
      const pushDown = frameBottom - (vh - bottomMargin);
      const maxSafeDelta = Math.max(0, frameTop - topMargin);
      deltaY = Math.min(pushDown, maxSafeDelta);
      if (deltaY === 0 && rect.top < topMargin) {
        deltaY = rect.top - topMargin;
      }
    }
  }

  // Now perform all DOM/focus/scroll writes together
  try {
    target.focus({ preventScroll: true });
  } catch {
    target.focus();
  }

  if (hScroller && Math.abs(deltaX) > 1) {
    if (scrollBehavior === 'auto') {
      hScroller.scrollLeft += deltaX;
    } else {
      hScroller.scrollBy({ left: deltaX, behavior: scrollBehavior });
    }
  }

  if (Math.abs(deltaY) > 1) {
    if (scrollBehavior === 'auto') {
      window.scrollBy(0, deltaY);
    } else {
      window.scrollBy({ top: deltaY, behavior: scrollBehavior });
    }
  }
}

export function isTvTextInputControl(
  el: Element | null
): el is HTMLInputElement | HTMLTextAreaElement {
  if (!(el instanceof HTMLElement)) return false;
  if (el.tagName === 'TEXTAREA') return true;
  if (el.tagName !== 'INPUT') return false;
  const type = ((el as HTMLInputElement).type || 'text').toLowerCase();
  return (
    type === 'text' ||
    type === 'search' ||
    type === 'email' ||
    type === 'password' ||
    type === 'url' ||
    type === 'tel' ||
    type === 'number' ||
    type === ''
  );
}

function cleanupTvInputGateOnBlur(el: HTMLInputElement | HTMLTextAreaElement): void {
  if (el.dataset.tvBlurBound === 'true') return;
  el.dataset.tvBlurBound = 'true';
  el.addEventListener(
    'blur',
    () => {
      delete el.dataset.tvBlurBound;
      delete el.dataset.tvInputActive;
      if (el.dataset.tvManagedReadonly === 'true') {
        el.readOnly = false;
        delete el.dataset.tvManagedReadonly;
      }
      if ('tvPrevInputmode' in el.dataset) {
        const prev = el.dataset.tvPrevInputmode ?? '';
        if (prev) {
          el.setAttribute('inputmode', prev);
        } else {
          el.removeAttribute('inputmode');
        }
        delete el.dataset.tvPrevInputmode;
      }
    },
    { once: true }
  );
}

export function prepareTvInputHighlightOnly(
  el: HTMLInputElement | HTMLTextAreaElement
): void {
  if (!('tvPrevInputmode' in el.dataset)) {
    el.dataset.tvPrevInputmode = el.getAttribute('inputmode') ?? '';
  }
  el.setAttribute('inputmode', 'none');
  if (!el.readOnly) {
    el.dataset.tvManagedReadonly = 'true';
    el.readOnly = true;
  }
  cleanupTvInputGateOnBlur(el);
}

export function activateTvTextInput(target: Element | null): boolean {
  if (!isTvTextInputControl(target)) return false;
  target.dataset.tvInputActive = 'true';
  if (target.dataset.tvManagedReadonly === 'true') {
    target.readOnly = false;
    delete target.dataset.tvManagedReadonly;
  }
  if ('tvPrevInputmode' in target.dataset) {
    const prev = target.dataset.tvPrevInputmode ?? '';
    if (prev) {
      target.setAttribute('inputmode', prev);
    } else {
      target.removeAttribute('inputmode');
    }
    delete target.dataset.tvPrevInputmode;
  }
  cleanupTvInputGateOnBlur(target);
  try {
    target.focus({ preventScroll: true });
  } catch {
    target.focus();
  }
  return true;
}

export function deactivateTvTextInput(target: Element | null): void {
  if (!isTvTextInputControl(target)) return;
  delete target.dataset.tvInputActive;
  const isTv = typeof document !== 'undefined' && document.documentElement.dataset.isTv === 'true';
  if (isTv) {
    prepareTvInputHighlightOnly(target);
  }
}

export function shouldYieldNavigationKey(
  activeEl: Element | null,
  directionOrEnter: SpatialDirection | 'enter'
): boolean {
  if (!(activeEl instanceof HTMLElement)) return false;

  if (activeEl.isContentEditable) return true;

  const isTv = typeof document !== 'undefined' && document.documentElement.dataset.isTv === 'true';
  const tag = activeEl.tagName;
  if (tag === 'SELECT') {
    return isTv ? directionOrEnter === 'enter' : true;
  }

  if (isTv && isTvTextInputControl(activeEl)) {
    // Auf TV-Geräten werden Textfelder per D-Pad erst nur hervorgehoben und öffnen
    // erst nach Druck auf OK (tvInputActive === 'true'). Pfeiltasten verlassen das Feld sofort.
    if (activeEl.dataset.tvInputActive !== 'true') {
      return false;
    }
    if (directionOrEnter === 'up' || directionOrEnter === 'down') {
      if (tag === 'TEXTAREA') return true;
      const type = ((activeEl as HTMLInputElement).type || 'text').toLowerCase();
      return type === 'number';
    }
    return true;
  }

  if (tag === 'TEXTAREA') {
    return true;
  }

  if (tag === 'INPUT') {
    const input = activeEl as HTMLInputElement;
    const type = (input.type || 'text').toLowerCase();

    if (type === 'range') {
      // Seekbar / Slider: horizontal adjustment stays on slider, vertical arrows navigate out spatially
      return directionOrEnter === 'left' || directionOrEnter === 'right';
    }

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
      type === 'week'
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

  // Fast scoped candidate collection when entering <main> with EntenTheke sections
  let candidates: MeasuredSpatialCandidate[];
  const entenRoot = targetRegion.matches('[data-ententheke-root="true"]')
    ? targetRegion
    : targetRegion.querySelector<HTMLElement>('[data-ententheke-root="true"]');

  if (entenRoot) {
    const partial: MeasuredSpatialCandidate[] = [];
    const controls = entenRoot.querySelector<HTMLElement>('[data-dp-home-controls="true"]');
    if (controls) {
      partial.push(...collectMeasuredCandidates(controls));
    }
    const homeSections = entenRoot.querySelectorAll<HTMLElement>('[data-dp-home-section="true"]');
    const maxSec = Math.min(homeSections.length, 3);
    for (let i = 0; i < maxSec; i++) {
      partial.push(...collectVisibleRowSectionCandidates(homeSections[i]));
    }
    candidates = partial.length > 0 ? partial : collectMeasuredCandidates(entenRoot);
  } else {
    candidates = collectMeasuredCandidates(targetRegion);
  }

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
    const dx =
      curRect.right <= c.rect.left
        ? c.rect.left - curRect.right
        : c.rect.right <= curRect.left
          ? curRect.left - c.rect.right
          : Math.abs(c.cx - curCx) * 0.25;
    const dy =
      curRect.bottom <= c.rect.top
        ? c.rect.top - curRect.bottom
        : c.rect.bottom <= curRect.top
          ? curRect.top - c.rect.bottom
          : Math.abs(c.cy - curCy) * 0.25;
    const dist = Math.hypot(dx, dy);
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
