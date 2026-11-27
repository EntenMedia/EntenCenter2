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
  const checkVis = (el as HTMLElement & {
    checkVisibility?: (opts?: { checkOpacity?: boolean; checkVisibilityCSS?: boolean }) => boolean;
  }).checkVisibility;
  if (typeof checkVis === 'function') {
    if (!checkVis.call(el, { checkOpacity: false, checkVisibilityCSS: true })) {
      return false;
    }
    return window.getComputedStyle(el).pointerEvents !== 'none';
  }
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
        // If at the very left/right boundary of a horizontal track, don't scan the entire page horizontally
        if (direction === 'right') return null;
        if (direction === 'left' && isRowOpener) return null;
      }
    }

    // 2. Section-scoped vertical fast path on EntenTheke home rows (avoids measuring 1,000+ offscreen cards)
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
            // Check inside multi-row sections (e.g. Frag die Ente, Radar) first, unless it's a single horizontal media row
            const isMediaRow = Boolean(curSection.querySelector('[data-dp-row-track="true"]'));
            if (!isMediaRow) {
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
                  collectMeasuredCandidates(homeSections[i]),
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
                collectMeasuredCandidates(homeSections[i]),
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

  const candidates = collectMeasuredCandidates(scopeRoot);
  if (candidates.length === 0) return null;

  if (!current || !scopeRoot.contains(current)) {
    return pickInitialSpatialElementFromMeasured(candidates);
  }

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

function getPinnedHeaderBottom(): number {
  const header = document.querySelector<HTMLElement>('header[data-app-header="true"]');
  if (!header) return 0;
  const pos = window.getComputedStyle(header).position;
  if (pos !== 'sticky' && pos !== 'fixed') return 0;
  const rect = header.getBoundingClientRect();
  if (rect.height <= 0 || rect.bottom <= 0 || rect.top > 4) return 0;
  return rect.bottom;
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
  const scrollBehavior: ScrollBehavior = isTv || instant ? 'auto' : 'smooth';

  // Dialogs have their own internal overflow containers
  if (scrollTarget.closest('[role="dialog"]')) {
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

  const rect = scrollTarget.getBoundingClientRect();
  const vh = window.innerHeight || document.documentElement.clientHeight || 720;

  // 1. Horizontal scroll inside row tracks (.overflow-x-auto)
  const hScroller = scrollTarget.closest<HTMLElement>('.overflow-x-auto');
  if (hScroller) {
    const pRect = hScroller.getBoundingClientRect();
    const hPad = 14;
    let deltaX = 0;
    if (rect.left < pRect.left + hPad) {
      deltaX = rect.left - (pRect.left + hPad);
    } else if (rect.right > pRect.right - hPad) {
      deltaX = rect.right - (pRect.right - hPad);
    }
    if (Math.abs(deltaX) > 1) {
      hScroller.scrollBy({ left: deltaX, behavior: scrollBehavior });
    }
  }

  // 2. If targeting inside a non-sticky header or sidebar, only scroll if actually clipped vertically
  const inSidebar = Boolean(scrollTarget.closest('aside'));
  if (inSidebar) {
    try {
      scrollTarget.scrollIntoView({ behavior: scrollBehavior, block: 'nearest', inline: 'nearest' });
    } catch {
      scrollTarget.scrollIntoView();
    }
    return;
  }

  const inHeader = Boolean(scrollTarget.closest('header[data-app-header="true"]'));
  const headerBottom = inHeader ? 0 : getPinnedHeaderBottom();
  const topMargin = headerBottom > 0 ? headerBottom + 12 : isTv ? 12 : 16;
  const bottomMargin = isTv ? 14 : 16;
  const safeHeight = Math.max(120, vh - topMargin - bottomMargin);

  let frameTop = rect.top;
  let frameBottom = rect.bottom;

  // Frame the entire category row section when scrolling vertically if the whole section fits in the safe viewport
  const homeSection = scrollTarget.closest<HTMLElement>('[data-dp-home-section="true"]');
  if (homeSection && homeSection.querySelector('[data-dp-row-track="true"]')) {
    const secRect = homeSection.getBoundingClientRect();
    if (secRect.height > 0 && secRect.height <= safeHeight) {
      frameTop = Math.min(rect.top, secRect.top);
      frameBottom = Math.max(rect.bottom, secRect.bottom);
    }
  }

  let deltaY = 0;
  if (frameTop < topMargin) {
    deltaY = frameTop - topMargin;
  } else if (frameBottom > vh - bottomMargin) {
    const pushDown = frameBottom - (vh - bottomMargin);
    // Never push the top edge above topMargin so the upper edge of cards/sections is never cut off
    const maxSafeDelta = Math.max(0, frameTop - topMargin);
    deltaY = Math.min(pushDown, maxSafeDelta);
    if (deltaY === 0 && rect.top < topMargin) {
      deltaY = rect.top - topMargin;
    }
  }

  if (Math.abs(deltaY) > 1) {
    window.scrollBy({ top: deltaY, behavior: scrollBehavior });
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
