export type SpatialDirection = 'up' | 'down' | 'left' | 'right';

interface MeasuredSpatialCandidate {
  el: HTMLElement;
  rect: DOMRect;
  cx: number;
  cy: number;
}

let lastRepeatDirection = '';
let lastRepeatTimestampMs = 0;
let lastTvRemoteActivityMs = 0;

export function markTvRemoteActivity(): number {
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  lastTvRemoteActivityMs = now;
  return now;
}

export function getMsSinceTvRemoteActivity(): number {
  if (lastTvRemoteActivityMs <= 0) return Number.POSITIVE_INFINITY;
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return Math.max(0, now - lastTvRemoteActivityMs);
}

export function isTvRemoteBusy(idleWindowMs = 4000): boolean {
  if (lastTvRemoteActivityMs <= 0) return false;
  return getMsSinceTvRemoteActivity() < idleWindowMs;
}

const throttledEventDecisions = new WeakMap<KeyboardEvent, boolean>();

let passRectCache: WeakMap<HTMLElement, DOMRect> | null = null;
let passInteractableCache: WeakMap<HTMLElement, boolean> | null = null;
let passRootDialogsCache: HTMLElement[] | null = null;
let passClearScheduled = false;

let cachedHeaderEl: HTMLElement | null = null;
let cachedDesktopSidebarEl: HTMLElement | null = null;
let cachedMainEl: HTMLElement | null = null;
let cachedEntenRootEl: HTMLElement | null = null;

function resolveCachedSelector(
  slot: 'header' | 'sidebar' | 'main' | 'enten',
  selector: string
): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  let el =
    slot === 'header'
      ? cachedHeaderEl
      : slot === 'sidebar'
        ? cachedDesktopSidebarEl
        : slot === 'main'
          ? cachedMainEl
          : cachedEntenRootEl;
  if (!el || !el.isConnected) {
    el = document.querySelector<HTMLElement>(selector);
    if (slot === 'header') cachedHeaderEl = el;
    else if (slot === 'sidebar') cachedDesktopSidebarEl = el;
    else if (slot === 'main') cachedMainEl = el;
    else cachedEntenRootEl = el;
  }
  return el;
}

export function getCachedAppHeader(): HTMLElement | null {
  return resolveCachedSelector('header', 'header[data-app-header="true"]');
}

export function getCachedDesktopSidebar(): HTMLElement | null {
  return resolveCachedSelector('sidebar', 'aside[data-app-sidebar="desktop"]');
}

export function getCachedAppMain(): HTMLElement | null {
  return resolveCachedSelector('main', 'main[data-app-main="true"]');
}

export function getCachedEntenRoot(): HTMLElement | null {
  return resolveCachedSelector('enten', '[data-ententheke-root="true"]');
}

function clearSpatialPassCaches(): void {
  passRectCache = null;
  passInteractableCache = null;
  passRootDialogsCache = null;
  passClearScheduled = false;
}

function ensureSpatialPassCaches(): {
  rects: WeakMap<HTMLElement, DOMRect>;
  interactables: WeakMap<HTMLElement, boolean>;
} {
  if (!passRectCache) passRectCache = new WeakMap<HTMLElement, DOMRect>();
  if (!passInteractableCache) passInteractableCache = new WeakMap<HTMLElement, boolean>();
  if (!passClearScheduled && typeof Promise !== 'undefined') {
    passClearScheduled = true;
    Promise.resolve().then(clearSpatialPassCaches);
  }
  return { rects: passRectCache, interactables: passInteractableCache };
}

/**
 * Throttles held D-Pad / arrow key auto-repeat events while keeping TV single-tap response instant
 * and preventing multi-second event backlogs on Android TV / Google TV WebViews.
 */
export function shouldThrottleSpatialRepeat(
  e: KeyboardEvent,
  minIntervalMs?: number
): boolean {
  const cached = throttledEventDecisions.get(e);
  if (cached !== undefined) {
    return cached;
  }
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const isTv = typeof document !== 'undefined' && document.documentElement.dataset.isTv === 'true';
  if (!e.repeat) {
    lastRepeatDirection = e.key;
    lastRepeatTimestampMs = now;
    lastTvRemoteActivityMs = now;
    throttledEventDecisions.set(e, false);
    return false;
  }
  const eventDelay = e.timeStamp > 0 && e.timeStamp <= now ? now - e.timeStamp : 0;
  if (eventDelay > (isTv ? 140 : 380)) {
    throttledEventDecisions.set(e, true);
    return true;
  }
  const effectiveMinMs = minIntervalMs ?? (isTv ? 36 : 38);
  if (lastRepeatDirection === e.key && now - lastRepeatTimestampMs < effectiveMinMs) {
    throttledEventDecisions.set(e, true);
    return true;
  }
  lastRepeatDirection = e.key;
  lastRepeatTimestampMs = now;
  lastTvRemoteActivityMs = now;
  throttledEventDecisions.set(e, false);
  return false;
}

function resolveElementRect(el: HTMLElement): DOMRect {
  const { rects } = ensureSpatialPassCaches();
  const cached = rects.get(el);
  if (cached) return cached;

  let rect = el.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) {
    if (el.dataset.dpCardPrimary === 'true') {
      const article = el.closest('article');
      if (article) {
        rect = article.getBoundingClientRect();
      }
    }
  }
  rects.set(el, rect);
  return rect;
}

function isElementInteractableStrict(
  el: HTMLElement,
  ancestorsVerified = false
): boolean {
  const { interactables } = ensureSpatialPassCaches();
  const cached = interactables.get(el);
  if (cached !== undefined) return cached;

  let ok = false;
  if (
    el.isConnected &&
    !el.hidden &&
    !el.classList.contains('hidden') &&
    el.getClientRects().length > 0 &&
    (ancestorsVerified ||
      !el.closest('[aria-hidden="true"], [inert], [data-dp-inactive-view="true"], .hidden'))
  ) {
    const checkVis = (el as HTMLElement & {
      checkVisibility?: (opts?: { checkOpacity?: boolean; checkVisibilityCSS?: boolean }) => boolean;
    }).checkVisibility;
    if (typeof checkVis === 'function') {
      ok = Boolean(checkVis.call(el, { checkOpacity: false, checkVisibilityCSS: true }));
    } else {
      const style = window.getComputedStyle(el);
      ok =
        style.display !== 'none' &&
        style.visibility !== 'hidden' &&
        style.pointerEvents !== 'none';
    }
  }
  interactables.set(el, ok);
  return ok;
}

function isEligibleFocusableElement(el: HTMLElement, isDialogScope: boolean): boolean {
  if (el.hidden) return false;
  if (el.dataset.dpSkip === 'true') return false;
  if (!isDialogScope && el.dataset.dpSkipBrowse === 'true') return false;
  if (el.getAttribute('aria-disabled') === 'true') return false;

  const tag = el.tagName;
  if (tag === 'BUTTON' || tag === 'SELECT' || tag === 'TEXTAREA') {
    return !el.hasAttribute('disabled');
  }
  if (tag === 'INPUT') {
    if (el.hasAttribute('disabled')) return false;
    const type = el.getAttribute('type');
    return !type || type.toLowerCase() !== 'hidden';
  }
  if (tag === 'A') {
    return el.hasAttribute('href');
  }
  if (el.getAttribute('role') === 'button') {
    return true;
  }
  const tabIdx = el.getAttribute('tabindex');
  return tabIdx !== null && tabIdx !== '-1';
}

function collectFocusableElementsPruned(
  scopeRoot: HTMLElement,
  isDialogScope: boolean,
  maxItems = Number.POSITIVE_INFINITY
): HTMLElement[] {
  const out: HTMLElement[] = [];
  const stack: HTMLElement[] = [];

  for (let i = scopeRoot.children.length - 1; i >= 0; i--) {
    const ch = scopeRoot.children[i];
    if (ch instanceof HTMLElement) stack.push(ch);
  }

  while (stack.length > 0) {
    const el = stack.pop()!;
    if (
      el.hidden ||
      el.classList.contains('hidden') ||
      el.dataset.dpInactiveView === 'true' ||
      el.getAttribute('aria-hidden') === 'true' ||
      el.hasAttribute('inert')
    ) {
      continue;
    }

    if (!isDialogScope && el.dataset.dpTvGateLocked === 'true') {
      if (isEligibleFocusableElement(el, isDialogScope)) {
        out.push(el);
        if (out.length >= maxItems) break;
      }
      continue;
    }

    if (isEligibleFocusableElement(el, isDialogScope)) {
      out.push(el);
      if (out.length >= maxItems) break;
    }

    const children = el.children;
    for (let i = children.length - 1; i >= 0; i--) {
      const ch = children[i];
      if (ch instanceof HTMLElement) stack.push(ch);
    }
  }

  return out;
}

function collectVisibleSectionsPruned(scopeRoot: HTMLElement): HTMLElement[] {
  const accordionRoot =
    scopeRoot.dataset.dpAccordionRoot === 'true'
      ? scopeRoot
      : scopeRoot.querySelector<HTMLElement>('[data-dp-accordion-root="true"]');
  if (
    accordionRoot &&
    !accordionRoot.hidden &&
    !accordionRoot.classList.contains('hidden') &&
    accordionRoot.dataset.dpInactiveView !== 'true'
  ) {
    const directSections: HTMLElement[] = [];
    const children = accordionRoot.children;
    for (let i = 0; i < children.length; i++) {
      const ch = children[i];
      if (
        ch instanceof HTMLElement &&
        ch.tagName === 'SECTION' &&
        !ch.hidden &&
        !ch.classList.contains('hidden') &&
        ch.getAttribute('aria-hidden') !== 'true'
      ) {
        directSections.push(ch);
      }
    }
    if (directSections.length > 0) return directSections;
  }

  const sections: HTMLElement[] = [];
  const stack: HTMLElement[] = [];
  for (let i = scopeRoot.children.length - 1; i >= 0; i--) {
    const ch = scopeRoot.children[i];
    if (ch instanceof HTMLElement) stack.push(ch);
  }
  while (stack.length > 0) {
    const el = stack.pop()!;
    if (
      el.hidden ||
      el.classList.contains('hidden') ||
      el.dataset.dpInactiveView === 'true' ||
      el.getAttribute('aria-hidden') === 'true' ||
      el.hasAttribute('inert') ||
      el.tagName === 'ARTICLE' ||
      el.tagName === 'SVG' ||
      el.dataset.dpRowTrack === 'true' ||
      el.dataset.dpStructuralGrid === 'true'
    ) {
      continue;
    }
    if (el.tagName === 'SECTION') {
      sections.push(el);
    }
    const children = el.children;
    for (let i = children.length - 1; i >= 0; i--) {
      const ch = children[i];
      if (ch instanceof HTMLElement) stack.push(ch);
    }
  }
  return sections;
}

export function collectVisibleModalDialogsPruned(root?: HTMLElement | null): HTMLElement[] {
  if (typeof document === 'undefined') return [];
  const start = root ?? document.body;
  if (!start || !start.isConnected) return [];
  const isDefaultBody = start === document.body;
  if (isDefaultBody && passRootDialogsCache) {
    return passRootDialogsCache;
  }
  ensureSpatialPassCaches();
  const raw = start.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]');
  if (raw.length === 0) {
    if (isDefaultBody) passRootDialogsCache = [];
    return [];
  }
  const dialogs: HTMLElement[] = [];
  for (let i = 0; i < raw.length; i++) {
    const el = raw[i];
    if (
      el.hidden ||
      el.classList.contains('hidden') ||
      el.dataset.dpInactiveView === 'true' ||
      el.getAttribute('aria-hidden') === 'true' ||
      el.hasAttribute('inert')
    ) {
      continue;
    }
    const blockedAncestor = el.parentElement?.closest(
      '[hidden], .hidden, [data-dp-inactive-view="true"], [aria-hidden="true"], [inert]'
    );
    if (blockedAncestor) {
      continue;
    }
    dialogs.push(el);
  }
  if (isDefaultBody) {
    passRootDialogsCache = dialogs;
  }
  return dialogs;
}

export function findTopVisibleModalDialog(root?: HTMLElement | null): HTMLElement | null {
  const dialogs = collectVisibleModalDialogsPruned(root);
  return dialogs.length > 0 ? dialogs[dialogs.length - 1] : null;
}

function collectMeasuredCandidates(scopeRoot: HTMLElement): MeasuredSpatialCandidate[] {
  const isDialogScope = scopeRoot.getAttribute('role') === 'dialog';
  const raw = collectFocusableElementsPruned(scopeRoot, isDialogScope);
  const result: MeasuredSpatialCandidate[] = [];

  for (let i = 0; i < raw.length; i++) {
    const el = raw[i];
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
  direction: 'left' | 'right',
  knownArticle?: HTMLElement | null,
  knownTrack?: HTMLElement | null
): HTMLElement | null {
  if (current.dataset.dpCardPrimary === 'true') {
    const article = knownArticle ?? current.closest('article');
    const track = knownTrack ?? article?.closest<HTMLElement>('[data-dp-row-track="true"]');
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

function computeGridColumnCount(
  items: HTMLElement[],
  referenceParent: HTMLElement
): number {
  if (items.length <= 1) return 1;
  // Determine column count by scanning only the first visual row via offsetTop
  const firstItem = items[0];
  if (firstItem.offsetParent !== referenceParent && firstItem.offsetParent !== items[0].parentElement) {
    const firstTop = firstItem.getBoundingClientRect().top;
    let cols = 1;
    const limit = Math.min(items.length, 10);
    for (let i = 1; i < limit; i++) {
      if (Math.abs(items[i].getBoundingClientRect().top - firstTop) <= 14) {
        cols++;
      } else {
        break;
      }
    }
    return cols;
  }
  const firstTop = firstItem.offsetTop;
  let cols = 1;
  const limit = Math.min(items.length, 10);
  for (let i = 1; i < limit; i++) {
    if (Math.abs(items[i].offsetTop - firstTop) <= 14) {
      cols++;
    } else {
      break;
    }
  }
  return cols;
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

  const articles: HTMLElement[] = [];
  const primaries: HTMLElement[] = [];
  const children = grid.children;
  let curIdx = -1;

  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (!(child instanceof HTMLElement) || child.tagName !== 'ARTICLE' || child.hidden) continue;
    const primary = child.querySelector<HTMLElement>('[data-dp-card-primary="true"]');
    if (!primary || primary.hidden || primary.hasAttribute('disabled')) continue;
    if (child === article) {
      curIdx = articles.length;
    }
    articles.push(child);
    primaries.push(primary);
  }

  if (curIdx === -1) {
    return { handled: false, target: null };
  }

  const cols = computeGridColumnCount(articles, grid);

  if (direction === 'right') {
    if ((curIdx + 1) % cols === 0 || curIdx + 1 >= primaries.length) {
      return { handled: true, target: null };
    }
    return { handled: true, target: primaries[curIdx + 1] };
  }

  if (direction === 'left') {
    if (curIdx % cols === 0) {
      return { handled: false, target: null };
    }
    return { handled: true, target: primaries[curIdx - 1] };
  }

  if (direction === 'down') {
    const nextIdx = curIdx + cols;
    if (nextIdx < primaries.length) {
      return { handled: true, target: primaries[nextIdx] };
    }
    const curRow = Math.floor(curIdx / cols);
    const lastRow = Math.floor((primaries.length - 1) / cols);
    if (curRow < lastRow) {
      return { handled: true, target: primaries[primaries.length - 1] };
    }
    return { handled: true, target: null };
  }

  // Up
  const prevIdx = curIdx - cols;
  if (prevIdx >= 0) {
    return { handled: true, target: primaries[prevIdx] };
  }

  const controls = scopeRoot.querySelector<HTMLElement>('[data-dp-home-controls="true"]');
  if (controls) {
    const ctrl = pickFastFocusTargetInContainer(controls);
    if (ctrl) {
      return { handled: true, target: ctrl };
    }
  }
  return { handled: false, target: null };
}

function findFastStructuralGridNeighbor(
  current: HTMLElement,
  direction: SpatialDirection
): { handled: boolean; target: HTMLElement | null } {
  const sGrid = current.closest<HTMLElement>('[data-dp-structural-grid="true"]');
  if (!sGrid) {
    return { handled: false, target: null };
  }

  const items: HTMLElement[] = [];
  let curIdx = -1;
  const directChildren = sGrid.children;
  let usedDirectChildren = false;

  if (directChildren.length > 0 && current.parentElement === sGrid) {
    for (let i = 0; i < directChildren.length; i++) {
      const child = directChildren[i];
      if (!(child instanceof HTMLElement)) continue;
      if (child.tagName === 'BUTTON' || child.tagName === 'A' || child.getAttribute('role') === 'button') {
        usedDirectChildren = true;
        if (
          child.hidden ||
          child.hasAttribute('disabled') ||
          child.getAttribute('aria-disabled') === 'true' ||
          child.dataset.dpSkip === 'true' ||
          child.dataset.dpSkipBrowse === 'true'
        ) {
          continue;
        }
        if (child === current) {
          curIdx = items.length;
        }
        items.push(child);
      }
    }
  }

  if (!usedDirectChildren || curIdx === -1) {
    items.length = 0;
    curIdx = -1;
    const raw = collectFocusableElementsPruned(sGrid, false);
    for (let i = 0; i < raw.length; i++) {
      const el = raw[i];
      if (el === current) {
        curIdx = items.length;
      }
      items.push(el);
    }
  }

  if (curIdx === -1 || items.length <= 1) {
    return { handled: false, target: null };
  }

  const cols = computeGridColumnCount(items, sGrid);

  if (direction === 'right') {
    if ((curIdx + 1) % cols === 0 || curIdx + 1 >= items.length) {
      return { handled: true, target: null };
    }
    return { handled: true, target: items[curIdx + 1] };
  }

  if (direction === 'left') {
    if (curIdx % cols === 0) {
      return { handled: false, target: null };
    }
    return { handled: true, target: items[curIdx - 1] };
  }

  if (direction === 'down') {
    const nextIdx = curIdx + cols;
    if (nextIdx < items.length) {
      return { handled: true, target: items[nextIdx] };
    }
    return { handled: false, target: null };
  }

  const prevIdx = curIdx - cols;
  if (prevIdx >= 0) {
    return { handled: true, target: items[prevIdx] };
  }
  return { handled: false, target: null };
}

const homeFeedCache = new WeakMap<HTMLElement, HTMLElement>();

function resolveHomeSectionFromFeedChild(node: Element): HTMLElement | null {
  if (!(node instanceof HTMLElement)) return null;
  if (node.dataset.dpHomeSection === 'true') return node;
  if (node.dataset.dpTvStage === 'true') {
    const first = node.firstElementChild;
    if (first instanceof HTMLElement && first.dataset.dpHomeSection === 'true') {
      return first;
    }
    return node.querySelector<HTMLElement>('[data-dp-home-section="true"]');
  }
  return null;
}

function collectHomeSectionsFast(scopeRoot: HTMLElement): HTMLElement[] {
  let feed = homeFeedCache.get(scopeRoot);
  if (!feed || !feed.isConnected || !scopeRoot.contains(feed)) {
    const found = scopeRoot.querySelector<HTMLElement>('[data-dp-home-feed="true"]');
    if (found) {
      homeFeedCache.set(scopeRoot, found);
      feed = found;
    } else {
      feed = undefined;
    }
  }
  if (feed) {
    const sections: HTMLElement[] = [];
    const children = feed.children;
    for (let i = 0; i < children.length; i++) {
      const sec = resolveHomeSectionFromFeedChild(children[i]);
      if (sec) sections.push(sec);
    }
    if (sections.length > 0) return sections;
  }
  return Array.from(scopeRoot.querySelectorAll<HTMLElement>('[data-dp-home-section="true"]'));
}

function pickFastFocusTargetInContainer(container: HTMLElement): HTMLElement | null {
  if (container.dataset.dpTvGateLocked === 'true') {
    return !container.hidden && container.tabIndex >= 0 ? container : null;
  }
  const track = container.querySelector<HTMLElement>('[data-dp-row-track="true"]');
  if (track) {
    const scrollLeft = track.scrollLeft;
    const children = track.children;
    let firstPrimary: HTMLElement | null = null;
    for (let i = 0; i < children.length; i++) {
      const art = children[i];
      if (!(art instanceof HTMLElement) || art.tagName !== 'ARTICLE' || art.hidden) continue;
      const primary = art.querySelector<HTMLElement>('[data-dp-card-primary="true"]');
      if (!primary || primary.hidden || primary.hasAttribute('disabled')) continue;
      if (scrollLeft <= 2) {
        return primary;
      }
      if (!firstPrimary) firstPrimary = primary;
      if (art.offsetLeft + art.offsetWidth > scrollLeft + 8) {
        return primary;
      }
    }
    if (firstPrimary) return firstPrimary;
  }
  const raw = collectFocusableElementsPruned(container, false, 12);
  for (let i = 0; i < raw.length; i++) {
    return raw[i];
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
    if (isElementInteractableStrict(candidateEl, true)) {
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
  const isTv = typeof document !== 'undefined' && document.documentElement.dataset.isTv === 'true';

  if (current && scopeRoot.contains(current)) {
    // 1. O(1) fast path along horizontal poster rows & row opener buttons
    if (direction === 'left' || direction === 'right') {
      const isCardPrimary = current.dataset.dpCardPrimary === 'true';
      const isRowOpener = current.dataset.dpRowOpener === 'true';
      if (isCardPrimary) {
        const article = current.closest('article');
        const track = article?.closest<HTMLElement>('[data-dp-row-track="true"]');
        if (article && track) {
          const fastNeighbor = findFastRowHorizontalNeighbor(current, direction, article, track);
          if (fastNeighbor) {
            return fastNeighbor;
          }
          if (direction === 'right') return null;
        }
      } else if (isRowOpener) {
        const fastNeighbor = findFastRowHorizontalNeighbor(current, direction);
        if (fastNeighbor) {
          return fastNeighbor;
        }
        if (direction === 'right') return null;
        if (direction === 'left') return null;
      }
    }

    // 2. O(1) structural path inside Category Grid or any structural button/swatch grid (Home, Profile, Admin, Calendar)
    if (scopeRoot.dataset.ententhekeRoot === 'true') {
      const gridResult = findFastGridNeighbor(current, direction, scopeRoot);
      if (gridResult.handled) {
        return gridResult.target;
      }
    }
    const structResult = findFastStructuralGridNeighbor(current, direction);
    if (structResult.handled) {
      return structResult.target;
    }

    if (scopeRoot.dataset.ententhekeRoot === 'true') {
      const homeControls = current.closest<HTMLElement>('[data-dp-home-controls="true"]');
      if (homeControls) {
        const curCtrlRect = resolveElementRect(current);
        if (curCtrlRect.width >= 2 && curCtrlRect.height >= 2) {
          const ctrlMatch = scoreCandidatesFromRect(
            collectMeasuredCandidates(homeControls),
            current,
            curCtrlRect,
            direction
          );
          if (ctrlMatch) return ctrlMatch;
        }
        if (direction === 'left' || direction === 'right' || direction === 'up') {
          return null;
        }
      }
    }

    // 3. Structural section-scoped vertical fast path on EntenTheke home rows (zero coordinate-scan on TV)
    if (
      (direction === 'up' || direction === 'down') &&
      scopeRoot.dataset.ententhekeRoot === 'true'
    ) {
      const homeSections = collectHomeSectionsFast(scopeRoot);
      if (homeSections.length > 0) {
        const curSection = current.closest<HTMLElement>('[data-dp-home-section="true"]');
        if (curSection) {
          if (isTv) {
            // Fast TV structural intra-section check (skip if already in media row track or structural grid)
            const inStructGrid = Boolean(current.closest('[data-dp-structural-grid="true"]'));
            const onRowControl =
              current.dataset.dpCardPrimary === 'true' ||
              current.dataset.dpRowOpener === 'true' ||
              Boolean(current.closest('[data-dp-row-track="true"]'));
            if (
              !onRowControl &&
              !inStructGrid &&
              curSection.dataset.dpTvGateLocked !== 'true' &&
              !curSection.querySelector('[data-dp-row-track="true"]')
            ) {
              const enabledList = collectFocusableElementsPruned(curSection, false, 16);
              if (enabledList.length > 1 && enabledList.length <= 14) {
                let insideCurIdx = -1;
                for (let i = 0; i < enabledList.length; i++) {
                  const el = enabledList[i];
                  if (el === current) {
                    insideCurIdx = i;
                    break;
                  }
                }
                const nextInsideIdx = direction === 'down' ? insideCurIdx + 1 : insideCurIdx - 1;
                if (insideCurIdx !== -1 && nextInsideIdx >= 0 && nextInsideIdx < enabledList.length) {
                  // Only move within section when crossing between structural regions (e.g. header button -> cards)
                  const nextEl = enabledList[nextInsideIdx];
                  const curInGrid = current.closest('[data-dp-structural-grid="true"]');
                  const nextInGrid = nextEl.closest('[data-dp-structural-grid="true"]');
                  if (curInGrid !== nextInGrid) {
                    return nextEl;
                  }
                }
              }
            }

            let curIdx = -1;
            for (let i = 0; i < homeSections.length; i++) {
              if (homeSections[i] === curSection) {
                curIdx = i;
                break;
              }
            }

            if (curIdx !== -1) {
              const preferOpener = current.dataset.dpRowOpener === 'true';
              const step = direction === 'down' ? 1 : -1;
              for (let i = curIdx + step; i >= 0 && i < homeSections.length; i += step) {
                const targetSec = homeSections[i];
                if (targetSec.hidden) continue;
                if (targetSec.dataset.dpTvGateLocked === 'true') {
                  if (targetSec.tabIndex >= 0) return targetSec;
                  continue;
                }
                if (preferOpener) {
                  const nextOpener = targetSec.querySelector<HTMLElement>('[data-dp-row-opener="true"]');
                  if (nextOpener && !nextOpener.hidden && !nextOpener.hasAttribute('disabled')) {
                    return nextOpener;
                  }
                }
                const fastTarget = pickFastFocusTargetInContainer(targetSec);
                if (fastTarget) return fastTarget;
              }
              if (direction === 'up') {
                const controls = scopeRoot.querySelector<HTMLElement>('[data-dp-home-controls="true"]');
                if (controls) {
                  const ctrl = pickFastFocusTargetInContainer(controls);
                  if (ctrl) return ctrl;
                }
              }
              return null;
            }
          } else {
            const curRect = resolveElementRect(current);
            if (curRect.width >= 2 && curRect.height >= 2) {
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
            }
          }
        } else if (current.closest('[data-dp-home-controls="true"]') && direction === 'down') {
          if (isTv) {
            for (let i = 0; i < homeSections.length; i++) {
              if (homeSections[i].hidden) continue;
              const fastTarget = pickFastFocusTargetInContainer(homeSections[i]);
              if (fastTarget) return fastTarget;
            }
          } else {
            const curRect = resolveElementRect(current);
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

  const curRect = resolveElementRect(current);
  if (curRect.width < 2 || curRect.height < 2) {
    const fallbackAll = collectMeasuredCandidates(scopeRoot);
    return fallbackAll.length > 0 ? pickInitialSpatialElementFromMeasured(fallbackAll) : null;
  }

  // Section-scoped fast path for multi-section menus (ProfileView, AdminView, StatisticsView, etc.):
  // avoid measuring 200+ offscreen controls across collapsed/sibling sections or hidden inactive views on every keypress.
  if (scopeRoot.dataset.ententhekeRoot !== 'true') {
    const curSection = current.closest<HTMLElement>('section');
    if (curSection && scopeRoot.contains(curSection) && curSection !== scopeRoot) {
      // Zero-reflow O(1) fast path for collapsed accordion sections & section headers (e.g. ProfileView)
      const accordionRoot = curSection.closest<HTMLElement>('[data-dp-accordion-root="true"]');
      if (
        accordionRoot &&
        scopeRoot.contains(accordionRoot) &&
        (direction === 'up' || direction === 'down')
      ) {
        const isClosedAccordionSec =
          curSection.dataset.dpAccordionSection === 'true' && curSection.dataset.dpOpen !== 'true';
        const isAccordionHeader = current.dataset.dpSectionHeader === 'true';

        if (isClosedAccordionSec || (isAccordionHeader && direction === 'up')) {
          let siblingSec =
            direction === 'down'
              ? curSection.nextElementSibling
              : curSection.previousElementSibling;
          while (siblingSec) {
            if (
              siblingSec instanceof HTMLElement &&
              siblingSec.tagName === 'SECTION' &&
              !siblingSec.hidden &&
              !siblingSec.classList.contains('hidden') &&
              siblingSec.getAttribute('aria-hidden') !== 'true'
            ) {
              if (
                direction === 'up' &&
                siblingSec.dataset.dpAccordionSection === 'true' &&
                siblingSec.dataset.dpOpen === 'true'
              ) {
                const openRaw = collectFocusableElementsPruned(siblingSec, false);
                for (let j = openRaw.length - 1; j >= 0; j--) {
                  if (isElementInteractableStrict(openRaw[j], true)) {
                    return openRaw[j];
                  }
                }
              }
              const headerBtn = siblingSec.querySelector<HTMLElement>('[data-dp-section-header="true"]');
              if (
                headerBtn &&
                !headerBtn.hidden &&
                !headerBtn.hasAttribute('disabled') &&
                headerBtn.getAttribute('aria-disabled') !== 'true'
              ) {
                return headerBtn;
              }
              const fallbackInSec = pickFastFocusTargetInContainer(siblingSec);
              if (fallbackInSec) {
                return fallbackInSec;
              }
            }
            siblingSec =
              direction === 'down'
                ? siblingSec.nextElementSibling
                : siblingSec.previousElementSibling;
          }
          if (direction === 'down') {
            return null;
          }
        } else if (isAccordionHeader && direction === 'down' && curSection.dataset.dpOpen === 'true') {
          const openRaw = collectFocusableElementsPruned(curSection, false, 16);
          for (let j = 0; j < openRaw.length; j++) {
            const candidate = openRaw[j];
            if (candidate !== current && isElementInteractableStrict(candidate, true)) {
              return candidate;
            }
          }
        }
      }

      const sameSectionMatch = scoreCandidatesFromRect(
        collectMeasuredCandidates(curSection),
        current,
        curRect,
        direction
      );
      if (sameSectionMatch) {
        return sameSectionMatch;
      }

      const allSections = collectVisibleSectionsPruned(scopeRoot);
      let curSecIdx = -1;
      for (let i = 0; i < allSections.length; i++) {
        if (allSections[i] === curSection) {
          curSecIdx = i;
          break;
        }
      }

      if (curSecIdx !== -1 && allSections.length > 1) {
        if (direction === 'up' || direction === 'down') {
          const step = direction === 'down' ? 1 : -1;
          let checked = 0;
          for (let i = curSecIdx + step; i >= 0 && i < allSections.length; i += step) {
            const neighborSec = allSections[i];
            if (curSection.contains(neighborSec) || neighborSec.contains(curSection)) {
              continue;
            }
            if (
              accordionRoot &&
              neighborSec.parentElement === accordionRoot &&
              neighborSec.dataset.dpAccordionSection === 'true' &&
              neighborSec.dataset.dpOpen !== 'true'
            ) {
              const headerBtn = neighborSec.querySelector<HTMLElement>('[data-dp-section-header="true"]');
              if (headerBtn && !headerBtn.hidden && !headerBtn.hasAttribute('disabled')) {
                return headerBtn;
              }
            }
            const nbRect = resolveElementRect(neighborSec);
            if (nbRect.width < 2 || nbRect.height < 2) continue;
            if (direction === 'down' && nbRect.bottom <= curRect.top + 2) continue;
            if (direction === 'up' && nbRect.top >= curRect.bottom - 2) continue;
            const neighborCandidates = collectMeasuredCandidates(neighborSec);
            if (neighborCandidates.length === 0) continue;
            const neighborMatch = scoreCandidatesFromRect(
              neighborCandidates,
              current,
              curRect,
              direction
            );
            if (neighborMatch) {
              return neighborMatch;
            }
            checked++;
            if (checked >= 3) break;
          }
          if (!(direction === 'up' && curSecIdx === 0)) {
            return null;
          }
        } else {
          // Left/Right at edge of a section: check up to 2 adjacent sibling sections only if vertically aligned (e.g. 2-col layout)
          const step = direction === 'right' ? 1 : -1;
          let checked = 0;
          for (let i = curSecIdx + step; i >= 0 && i < allSections.length; i += step) {
            const neighborSec = allSections[i];
            if (curSection.contains(neighborSec) || neighborSec.contains(curSection)) {
              continue;
            }
            const nbRect = resolveElementRect(neighborSec);
            if (nbRect.width < 2 || nbRect.height < 2) continue;
            const vGap = intervalGap(curRect.top, curRect.bottom, nbRect.top, nbRect.bottom);
            if (vGap > Math.max(curRect.height, nbRect.height) * 0.75 + 24) {
              checked++;
              if (checked >= 2) break;
              continue;
            }
            const neighborCandidates = collectMeasuredCandidates(neighborSec);
            if (neighborCandidates.length === 0) continue;
            const neighborMatch = scoreCandidatesFromRect(
              neighborCandidates,
              current,
              curRect,
              direction
            );
            if (neighborMatch) {
              return neighborMatch;
            }
            checked++;
            if (checked >= 2) break;
          }
          return null;
        }
      }
    }
  }

  const candidates = collectMeasuredCandidates(scopeRoot);
  if (candidates.length === 0) return null;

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
  const raw = collectFocusableElementsPruned(scopeRoot, isDialogScope, 48);
  let firstFallback: HTMLElement | null = null;

  for (let i = 0; i < raw.length; i++) {
    const el = raw[i];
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

  const fullRaw = collectFocusableElementsPruned(scopeRoot, isDialogScope);
  for (let i = raw.length; i < fullRaw.length; i++) {
    const el = fullRaw[i];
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

let cachedTvOverscan: { x: number; y: number } | null = null;
let tvOverscanListenersBound = false;

function invalidateTvOverscanCache(): void {
  cachedTvOverscan = null;
}

function getCachedTvOverscanPx(): { overscanX: number; overscanY: number } {
  if (cachedTvOverscan) {
    return { overscanX: cachedTvOverscan.x, overscanY: cachedTvOverscan.y };
  }
  if (!tvOverscanListenersBound && typeof window !== 'undefined') {
    tvOverscanListenersBound = true;
    window.addEventListener('resize', invalidateTvOverscanCache, { passive: true });
    if (typeof MutationObserver !== 'undefined') {
      const obs = new MutationObserver(invalidateTvOverscanCache);
      obs.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['style', 'data-tv-scale', 'data-is-tv'],
      });
    }
  }
  const inlineX = document.documentElement.style.getPropertyValue('--app-tv-overscan-x');
  const inlineY = document.documentElement.style.getPropertyValue('--app-tv-overscan-y');
  let parsedX = Number.parseFloat(inlineX || '');
  let parsedY = Number.parseFloat(inlineY || '');
  if (!Number.isFinite(parsedX) || !Number.isFinite(parsedY)) {
    const rootStyle = window.getComputedStyle(document.documentElement);
    if (!Number.isFinite(parsedX)) {
      parsedX = Number.parseFloat(rootStyle.getPropertyValue('--app-tv-overscan-x') || '0') || 0;
    }
    if (!Number.isFinite(parsedY)) {
      parsedY = Number.parseFloat(rootStyle.getPropertyValue('--app-tv-overscan-y') || '0') || 0;
    }
  }
  const overscanX = Math.max(16, parsedX || 0);
  const overscanY = Math.max(14, parsedY || 0);
  cachedTvOverscan = { x: overscanX, y: overscanY };
  return { overscanX, overscanY };
}

let lastTvCenteredSection: HTMLElement | null = null;
let lastTvCenteredSectionFitsSafeHeight = false;

export function resetSpatialTvScrollCache(): void {
  lastTvCenteredSection = null;
  lastTvCenteredSectionFitsSafeHeight = false;
}

export function focusSpatialElement(target: HTMLElement, instant = false): void {
  const scrollTarget =
    target.dataset.dpCardPrimary === 'true' ? (target.closest('article') ?? target) : target;

  const isTv = typeof document !== 'undefined' && document.documentElement.dataset.isTv === 'true';
  const scrollBehavior: ScrollBehavior = isTv || instant ? 'auto' : 'smooth';

  const dialogEl = scrollTarget.closest<HTMLElement>('[role="dialog"]');
  const inSidebar = !dialogEl && Boolean(scrollTarget.closest('aside'));

  // On TV, keep text inputs highlighted without immediately popping open the on-screen keyboard
  // until the user explicitly confirms with OK (Enter / Select) or taps/clicks directly.
  if (isTv && isTvTextInputControl(target) && target.dataset.tvInputActive !== 'true') {
    prepareTvInputHighlightOnly(target);
  }

  if (dialogEl || inSidebar) {
    const rect = scrollTarget.getBoundingClientRect();
    const container =
      scrollTarget.closest<HTMLElement>('.overflow-y-auto, nav') ?? dialogEl ?? undefined;
    const cRect = container ? container.getBoundingClientRect() : null;
    const curScrollTop = container ? container.scrollTop : 0;
    const canScrollY = container ? container.scrollHeight > container.clientHeight : false;
    try {
      target.focus({ preventScroll: true });
    } catch {
      target.focus();
    }
    if (cRect && container) {
      const pad = 6;
      if (rect.top >= cRect.top + pad && rect.bottom <= cRect.bottom - pad) {
        return;
      }
      let deltaTop = 0;
      if (rect.top < cRect.top + pad) {
        deltaTop = rect.top - (cRect.top + pad);
      } else if (rect.bottom > cRect.bottom - pad) {
        deltaTop = rect.bottom - (cRect.bottom - pad);
      }
      if (Math.abs(deltaTop) > 1 && canScrollY) {
        if (scrollBehavior === 'auto') {
          container.scrollTop = Math.max(0, curScrollTop + deltaTop);
        } else {
          container.scrollBy({ top: deltaTop, behavior: 'smooth' });
        }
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

  const hScroller = scrollTarget.closest<HTMLElement>('.overflow-x-auto');
  const homeSection = scrollTarget.closest<HTMLElement>('[data-dp-home-section="true"]');

  // Fast TV path: perform ALL layout reads first, then batch scroll writes + target.focus()
  // so neither horizontal/vertical scroll updates nor :focus styles trigger forced synchronous reflows.
  if (isTv) {
    const { overscanX, overscanY } = getCachedTvOverscanPx();

    let nextHScrollLeft: number | null = null;
    let curHScrollLeft = 0;
    if (hScroller) {
      const hPad = Math.max(18, Math.round(overscanX * 0.75));
      curHScrollLeft = hScroller.scrollLeft;
      if (scrollTarget.offsetParent === hScroller) {
        const left = scrollTarget.offsetLeft;
        const right = left + scrollTarget.offsetWidth;
        const cw = hScroller.clientWidth;
        if (left < curHScrollLeft + hPad) {
          nextHScrollLeft = Math.max(0, left - hPad);
        } else if (right > curHScrollLeft + cw - hPad) {
          nextHScrollLeft = right - cw + hPad;
        }
      } else {
        const tRect = scrollTarget.getBoundingClientRect();
        const pRect = hScroller.getBoundingClientRect();
        if (tRect.left < pRect.left + hPad) {
          nextHScrollLeft = curHScrollLeft + (tRect.left - (pRect.left + hPad));
        } else if (tRect.right > pRect.right - hPad) {
          nextHScrollLeft = curHScrollLeft + (tRect.right - (pRect.right - hPad));
        }
      }
    }

    const inHeader = Boolean(scrollTarget.closest('header[data-app-header="true"]'));
    const inHomeControls = Boolean(scrollTarget.closest('[data-dp-home-controls="true"]'));
    const sameHomeSection = Boolean(homeSection && homeSection === lastTvCenteredSection);
    const needHScroll = Boolean(
      hScroller && nextHScrollLeft !== null && nextHScrollLeft !== curHScrollLeft
    );

    if (homeSection && sameHomeSection && lastTvCenteredSectionFitsSafeHeight && !inHeader && !inHomeControls) {
      if (needHScroll && hScroller && nextHScrollLeft !== null) {
        hScroller.scrollLeft = nextHScrollLeft;
        clearSpatialPassCaches();
      }
      try {
        target.focus({ preventScroll: true });
      } catch {
        target.focus();
      }
      return;
    }

    // Measure ALL vertical metrics BEFORE writing hScroller.scrollLeft or window.scrollTo
    const winScrollY = window.scrollY;
    const vh = window.innerHeight || document.documentElement.clientHeight || 720;
    const safeVerticalPad = Math.max(24, overscanY * 2 + 12);
    const safeHeight = Math.max(120, vh - safeVerticalPad);
    const homeSecRect =
      !inHeader && !inHomeControls && homeSection ? resolveElementRect(homeSection) : null;
    const homeSecHeight = homeSecRect ? homeSecRect.height : 0;
    const homeSecAbsTop = homeSecRect ? homeSecRect.top + winScrollY : 0;
    const targetRect =
      !inHeader && !inHomeControls && (!homeSection || homeSecHeight > safeHeight)
        ? resolveElementRect(scrollTarget)
        : null;

    let nextWinScrollY: number | null = null;
    if (inHeader || inHomeControls) {
      if (winScrollY > 0) {
        nextWinScrollY = 0;
      }
      lastTvCenteredSection = null;
      lastTvCenteredSectionFitsSafeHeight = false;
    } else {
      const computeVerticalSafeScrollY = (rect: DOMRect): number | null => {
        const topSafe = Math.max(18, overscanY + 14);
        const bottomSafe = vh - Math.max(18, overscanY + 14);
        let deltaY = 0;
        if (rect.top < topSafe) {
          deltaY = rect.top - topSafe;
        } else if (rect.bottom > bottomSafe) {
          const pushDown = rect.bottom - bottomSafe;
          const maxSafe = Math.max(0, rect.top - topSafe);
          deltaY =
            rect.height > bottomSafe - topSafe ? rect.top - topSafe : Math.min(pushDown, maxSafe);
        }
        if (Math.abs(deltaY) > 2) {
          return Math.max(0, Math.round(winScrollY + deltaY));
        }
        return null;
      };

      if (homeSection) {
        const fitsSafe = homeSecHeight <= safeHeight + 8;
        if (sameHomeSection) {
          if (!fitsSafe && targetRect) {
            nextWinScrollY = computeVerticalSafeScrollY(targetRect);
          }
        } else if (
          homeSecAbsTop <= safeHeight * 0.45 &&
          homeSecAbsTop + homeSecHeight <= vh - overscanY - 6
        ) {
          if (winScrollY > 0) {
            nextWinScrollY = 0;
          }
        } else if (fitsSafe) {
          const targetScrollY = Math.max(
            0,
            Math.round(homeSecAbsTop + (homeSecHeight - vh) * 0.5)
          );
          if (Math.abs(targetScrollY - winScrollY) > 4) {
            nextWinScrollY = targetScrollY;
          }
        } else if (targetRect) {
          nextWinScrollY = computeVerticalSafeScrollY(targetRect);
        }
        lastTvCenteredSection = homeSection;
        lastTvCenteredSectionFitsSafeHeight = fitsSafe;
      } else {
        lastTvCenteredSection = null;
        lastTvCenteredSectionFitsSafeHeight = false;
        if (targetRect) {
          nextWinScrollY = computeVerticalSafeScrollY(targetRect);
        }
      }
    }

    // Batch all DOM writes cleanly together
    if (needHScroll && hScroller && nextHScrollLeft !== null) {
      hScroller.scrollLeft = nextHScrollLeft;
    }
    if (nextWinScrollY !== null && nextWinScrollY !== winScrollY) {
      window.scrollTo(0, nextWinScrollY);
    }
    if (needHScroll || (nextWinScrollY !== null && nextWinScrollY !== winScrollY)) {
      clearSpatialPassCaches();
    }
    try {
      target.focus({ preventScroll: true });
    } catch {
      target.focus();
    }
    return;
  }

  // Non-TV smooth layout path
  const rect = scrollTarget.getBoundingClientRect();
  const vh = window.innerHeight || document.documentElement.clientHeight || 720;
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
  const headerBottom = inHeader ? 0 : getPinnedHeaderBottom(false);
  const topMargin = headerBottom > 0 ? headerBottom + 12 : 16;
  const bottomMargin = 16;
  const safeHeight = Math.max(120, vh - topMargin - bottomMargin);

  let frameTop = rect.top;
  let frameBottom = rect.bottom;
  let deltaY = 0;

  const targetOutsideVerticalSafe = rect.top < topMargin || rect.bottom > vh - bottomMargin;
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

  try {
    target.focus({ preventScroll: true });
  } catch {
    target.focus();
  }

  if (hScroller && Math.abs(deltaX) > 1) {
    hScroller.scrollBy({ left: deltaX, behavior: scrollBehavior });
  }

  if (Math.abs(deltaY) > 1) {
    window.scrollBy({ top: deltaY, behavior: scrollBehavior });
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
    const homeSections = collectHomeSectionsFast(entenRoot);
    const maxSec = Math.min(homeSections.length, 3);
    for (let i = 0; i < maxSec; i++) {
      partial.push(...collectVisibleRowSectionCandidates(homeSections[i]));
    }
    candidates = partial.length > 0 ? partial : collectMeasuredCandidates(entenRoot);
  } else {
    const targetSections = collectVisibleSectionsPruned(targetRegion);
    if (targetSections.length > 1) {
      if (!current || !current.isConnected) {
        for (let i = 0; i < targetSections.length; i++) {
          const secPick = pickInitialSpatialElementInScope(targetSections[i]);
          if (secPick) return secPick;
        }
        candidates = [];
      } else {
        const curAnchorRect = resolveElementRect(current);
        const curAnchorCy = curAnchorRect.top + curAnchorRect.height * 0.5;
        const rankedSections: { sec: HTMLElement; dy: number }[] = [];
        for (let i = 0; i < targetSections.length; i++) {
          const sec = targetSections[i];
          const secRect = resolveElementRect(sec);
          if (secRect.width < 2 || secRect.height < 2) continue;
          const dy =
            curAnchorRect.bottom <= secRect.top
              ? secRect.top - curAnchorRect.bottom
              : secRect.bottom <= curAnchorRect.top
                ? curAnchorRect.top - secRect.bottom
                : Math.abs(secRect.top + secRect.height * 0.5 - curAnchorCy) * 0.25;
          rankedSections.push({ sec, dy });
        }
        rankedSections.sort((a, b) => a.dy - b.dy);
        const pruned: MeasuredSpatialCandidate[] = [];
        const maxScan = Math.min(rankedSections.length, 2);
        for (let i = 0; i < maxScan; i++) {
          const secCands = collectMeasuredCandidates(rankedSections[i].sec);
          for (let j = 0; j < secCands.length; j++) {
            pruned.push(secCands[j]);
          }
          if (pruned.length > 0 && rankedSections[i].dy <= 48) {
            break;
          }
        }
        candidates = pruned.length > 0 ? pruned : collectMeasuredCandidates(targetRegion);
      }
    } else {
      candidates = collectMeasuredCandidates(targetRegion);
    }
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
