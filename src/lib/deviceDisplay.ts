import { useEffect, useState } from 'react';

export type DeviceFormFactor = 'tv' | 'tablet' | 'phone' | 'desktop';
export type DisplayOrientation = 'portrait' | 'landscape';
export type TvScaleTier = 'compact' | 'standard' | 'large';

// TEMP TV PREVIEW OVERRIDE START (für fertiges Release problemlos entfernbar)
export type TvPreviewOverrideMode = 'auto' | 'tv';
const TV_PREVIEW_STORAGE_KEY = 'entencenter.tempTvPreviewOverride';
export const TV_PREVIEW_CHANGE_EVENT = 'entencenter-tv-preview-change';

export function getTvPreviewOverride(): TvPreviewOverrideMode {
  if (typeof window === 'undefined') return 'auto';
  try {
    return window.localStorage.getItem(TV_PREVIEW_STORAGE_KEY) === 'tv' ? 'tv' : 'auto';
  } catch {
    return 'auto';
  }
}

export function setTvPreviewOverride(mode: TvPreviewOverrideMode): void {
  if (typeof window === 'undefined') return;
  try {
    if (mode === 'tv') {
      window.localStorage.setItem(TV_PREVIEW_STORAGE_KEY, 'tv');
    } else {
      window.localStorage.removeItem(TV_PREVIEW_STORAGE_KEY);
    }
  } catch {
    // Speicherfehler ignorieren
  }
  applyDeviceDisplayCssVars();
  window.dispatchEvent(new CustomEvent(TV_PREVIEW_CHANGE_EVENT, { detail: { mode } }));
}

export function useTvPreviewOverride(): [
  TvPreviewOverrideMode,
  (next: TvPreviewOverrideMode) => void,
] {
  const [mode, setMode] = useState<TvPreviewOverrideMode>(() => getTvPreviewOverride());

  useEffect(() => {
    const sync = () => setMode(getTvPreviewOverride());
    window.addEventListener(TV_PREVIEW_CHANGE_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(TV_PREVIEW_CHANGE_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  return [mode, setTvPreviewOverride];
}
// TEMP TV PREVIEW OVERRIDE END

export interface DisplayInsetsSnapshot {
  deviceForm: DeviceFormFactor;
  orientation: DisplayOrientation;
  viewportWidth: number;
  viewportHeight: number;
  density: number;
  screenWidthPx: number;
  screenHeightPx: number;
  screenWidthDp: number;
  screenHeightDp: number;
  tvScaleTier: TvScaleTier;
  isCompactHeight: boolean;
  isNarrowWidth: boolean;
  isNativeAndroid: boolean;
  isTouch: boolean;
  isTv: boolean;
  isAndroidTv: boolean;
  isGoogleTv: boolean;
  nativeContainerPadded: boolean;
  topInsetDp: number;
  bottomInsetDp: number;
  leftInsetDp: number;
  rightInsetDp: number;
}

interface NativeInsetsPayload {
  isNativeApp?: boolean;
  isTv?: boolean;
  isAndroidTv?: boolean;
  isGoogleTv?: boolean;
  deviceType?: 'tv' | 'tablet' | 'phone' | 'desktop';
  isTablet?: boolean;
  isTouch?: boolean;
  nativeContainerPadded?: boolean;
  density?: number;
  screenWidthPx?: number;
  screenHeightPx?: number;
  screenWidthDp?: number;
  screenHeightDp?: number;
  topInsetDp?: number;
  bottomInsetDp?: number;
  leftInsetDp?: number;
  rightInsetDp?: number;
}

interface NativeBridgeWindow extends Window {
  __entencenterNativeInsets?: NativeInsetsPayload;
  EntenCenterAndroid?: {
    isNativeApp?: () => boolean;
    isTvDevice?: () => boolean;
    getDisplayInsetsInfo?: () => string;
  };
}

function readNativeInsetsPayload(): NativeInsetsPayload | null {
  if (typeof window === 'undefined') return null;
  const win = window as NativeBridgeWindow;
  if (win.__entencenterNativeInsets) {
    return win.__entencenterNativeInsets;
  }
  try {
    const raw = win.EntenCenterAndroid?.getDisplayInsetsInfo?.();
    if (raw) {
      const parsed = JSON.parse(raw) as NativeInsetsPayload;
      win.__entencenterNativeInsets = parsed;
      return parsed;
    }
  } catch {
    // Fallback to browser detection
  }
  return null;
}

export function detectDisplayInsetsSnapshot(): DisplayInsetsSnapshot {
  if (typeof window === 'undefined') {
    return {
      deviceForm: 'desktop',
      orientation: 'landscape',
      viewportWidth: 1280,
      viewportHeight: 800,
      density: 1,
      screenWidthPx: 1280,
      screenHeightPx: 800,
      screenWidthDp: 1280,
      screenHeightDp: 800,
      tvScaleTier: 'large',
      isCompactHeight: false,
      isNarrowWidth: false,
      isNativeAndroid: false,
      isTouch: false,
      isTv: false,
      isAndroidTv: false,
      isGoogleTv: false,
      nativeContainerPadded: false,
      topInsetDp: 0,
      bottomInsetDp: 0,
      leftInsetDp: 0,
      rightInsetDp: 0,
    };
  }

  const visualW = typeof window.visualViewport?.width === 'number' ? window.visualViewport.width : 0;
  const visualH = typeof window.visualViewport?.height === 'number' ? window.visualViewport.height : 0;
  const vw = Math.max(
    0,
    Math.round(visualW || window.innerWidth || document.documentElement?.clientWidth || 0)
  );
  const vh = Math.max(
    0,
    Math.round(visualH || window.innerHeight || document.documentElement?.clientHeight || 0)
  );
  const orientation: DisplayOrientation = vw >= vh ? 'landscape' : 'portrait';
  const isCompactHeight = vh > 0 && vh < 620;
  const isNarrowWidth = vw > 0 && vw < 640;

  const androidBridge = (window as NativeBridgeWindow).EntenCenterAndroid;
  const isNativeAndroid = Boolean(androidBridge?.isNativeApp?.());
  const nativePayload = readNativeInsetsPayload();
  const nativeContainerPadded = Boolean(nativePayload?.nativeContainerPadded);

  const dpr = Math.max(1, Number(nativePayload?.density || window.devicePixelRatio || 1));
  const screenWidthDp = Math.max(0, Math.round(Number(nativePayload?.screenWidthDp || vw || 0)));
  const screenHeightDp = Math.max(0, Math.round(Number(nativePayload?.screenHeightDp || vh || 0)));
  const screenWidthPx = Math.max(
    0,
    Math.round(Number(nativePayload?.screenWidthPx || (screenWidthDp > 0 ? screenWidthDp * dpr : 0)))
  );
  const screenHeightPx = Math.max(
    0,
    Math.round(Number(nativePayload?.screenHeightPx || (screenHeightDp > 0 ? screenHeightDp * dpr : 0)))
  );

  const coarsePointer = Boolean(window.matchMedia?.('(pointer: coarse)')?.matches);
  const maxTouchPoints = typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0;
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';

  const tvPreviewForced = getTvPreviewOverride() === 'tv';

  const isGoogleTv =
    tvPreviewForced ||
    Boolean(nativePayload?.isGoogleTv) ||
    /google\s*tv|chromecast.*google\s*tv|sabrina|boreal|kirkwood/i.test(ua);
  const isAndroidTv =
    tvPreviewForced ||
    Boolean(nativePayload?.isAndroidTv) ||
    isGoogleTv ||
    /android\s*tv|adt-|shield|bravia|mibox|mitv|aft[a-z0-9]|fire\s*tv|entencenterandroidtv/i.test(ua) ||
    (/android/i.test(ua) && /android\s*tv|leanback|\btv\b|television/i.test(ua)) ||
    (isNativeAndroid && nativePayload?.isTouch === false) ||
    (/android/i.test(ua) && !/mobile/i.test(ua) && !coarsePointer && maxTouchPoints === 0 && vw >= 900 && vw >= vh);
  const isGenericSmartTvUa =
    /smart[- ]?tv|tizen|web0s|webos|appletv|crkey|roku|xbox|playstation|kodi|viera|netcast|hbbtv/i.test(
      ua
    );
  const isNativeBridgeTv =
    Boolean(nativePayload?.isTv) ||
    nativePayload?.deviceType === 'tv' ||
    Boolean(androidBridge?.isTvDevice?.());
  const isBigScreenFullscreenTv =
    vw >= 1920 && !coarsePointer && maxTouchPoints === 0 && Boolean(document.fullscreenElement);

  const isTv =
    tvPreviewForced ||
    isNativeBridgeTv ||
    isGoogleTv ||
    isAndroidTv ||
    isGenericSmartTvUa ||
    isBigScreenFullscreenTv;

  const isTouch =
    !isTv &&
    (Boolean(nativePayload?.isTouch) ||
      isNativeAndroid ||
      coarsePointer ||
      maxTouchPoints > 0 ||
      /android|iphone|ipad|ipod|tablet|mobile/i.test(ua));

  const shortSide = Math.min(vw, vh);
  const isIpadOs = /macintosh/i.test(ua) && maxTouchPoints > 1;
  const isTabletHint =
    !isTv &&
    (Boolean(nativePayload?.isTablet) ||
      nativePayload?.deviceType === 'tablet' ||
      isIpadOs ||
      /ipad|tablet|playbook|silk|sm-t|xiaomi\s*pad|redmi\s*pad|mi\s*pad/i.test(ua) ||
      (/android/i.test(ua) && !/mobile/i.test(ua)));

  let deviceForm: DeviceFormFactor = 'desktop';
  if (isTv) {
    deviceForm = 'tv';
  } else if (isTabletHint || (isTouch && shortSide >= 600)) {
    deviceForm = 'tablet';
  } else if (isTouch || isNativeAndroid || (vw > 0 && vw < 768)) {
    deviceForm = 'phone';
  }

  const effectiveTvWidth = vw > 0 ? vw : screenWidthDp || 1280;
  const effectiveTvHeight = vh > 0 ? vh : screenHeightDp || 720;
  let tvScaleTier: TvScaleTier = 'large';
  if (effectiveTvHeight <= 640 || effectiveTvWidth <= 1040) {
    tvScaleTier = 'compact';
  } else if (effectiveTvHeight < 900 || effectiveTvWidth < 1400) {
    tvScaleTier = 'standard';
  }

  return {
    deviceForm,
    orientation,
    viewportWidth: vw,
    viewportHeight: vh,
    density: dpr,
    screenWidthPx,
    screenHeightPx,
    screenWidthDp,
    screenHeightDp,
    tvScaleTier,
    isCompactHeight,
    isNarrowWidth,
    isNativeAndroid,
    isTouch,
    isTv,
    isAndroidTv,
    isGoogleTv,
    nativeContainerPadded,
    topInsetDp: Number(nativePayload?.topInsetDp ?? 0) || 0,
    bottomInsetDp: Number(nativePayload?.bottomInsetDp ?? 0) || 0,
    leftInsetDp: Number(nativePayload?.leftInsetDp ?? 0) || 0,
    rightInsetDp: Number(nativePayload?.rightInsetDp ?? 0) || 0,
  };
}

export function applyDeviceDisplayCssVars(): DisplayInsetsSnapshot {
  const snapshot = detectDisplayInsetsSnapshot();
  if (typeof document === 'undefined') return snapshot;

  const root = document.documentElement;
  root.dataset.deviceForm = snapshot.deviceForm;
  root.dataset.orientation = snapshot.orientation;
  root.dataset.compactHeight = snapshot.isCompactHeight ? 'true' : 'false';
  root.dataset.nativeShell = snapshot.isNativeAndroid ? 'android' : 'web';
  root.dataset.isTv = snapshot.isTv ? 'true' : 'false';
  root.dataset.androidTv = snapshot.isAndroidTv ? 'true' : 'false';
  root.dataset.googleTv = snapshot.isGoogleTv ? 'true' : 'false';
  root.dataset.tvTier = snapshot.isTv ? snapshot.tvScaleTier : 'none';

  const isHandheldOrTablet = snapshot.deviceForm === 'tablet' || snapshot.deviceForm === 'phone';
  const safeEnvActive = isHandheldOrTablet && !snapshot.nativeContainerPadded;

  root.style.setProperty('--app-vw', `${snapshot.viewportWidth}px`);
  root.style.setProperty('--app-vh', `${snapshot.viewportHeight}px`);
  root.style.setProperty(
    '--app-safe-top',
    safeEnvActive ? 'env(safe-area-inset-top, 0px)' : '0px'
  );
  root.style.setProperty(
    '--app-safe-bottom',
    safeEnvActive ? 'env(safe-area-inset-bottom, 0px)' : '0px'
  );
  root.style.setProperty(
    '--app-safe-left',
    safeEnvActive ? 'env(safe-area-inset-left, 0px)' : '0px'
  );
  root.style.setProperty(
    '--app-safe-right',
    safeEnvActive ? 'env(safe-area-inset-right, 0px)' : '0px'
  );

  const effW = snapshot.viewportWidth > 0 ? snapshot.viewportWidth : snapshot.screenWidthDp || 1280;
  const effH = snapshot.viewportHeight > 0 ? snapshot.viewportHeight : snapshot.screenHeightDp || 720;

  // Zusätzlicher Abstand oben & unten für Tablet & Smartphone, damit Header & Modals
  // in Hoch- und Querformat nie von Statusleisten oder Navigationsleisten verdeckt werden.
  // Auf Android TV / Google TV wird das Layout automatisch an die erkannte Bildschirmgröße angepasst
  // und schützt zusätzlich alle vier Ränder vor typischem TV-Overscan.
  const tvOverscanXPx = snapshot.isTv
    ? snapshot.tvScaleTier === 'compact'
      ? Math.max(18, Math.min(28, Math.round(effW * 0.02)))
      : snapshot.tvScaleTier === 'standard'
        ? Math.max(24, Math.min(34, Math.round(effW * 0.02)))
        : Math.max(30, Math.min(44, Math.round(effW * 0.02)))
    : 0;
  const tvOverscanYPx = snapshot.isTv
    ? snapshot.tvScaleTier === 'compact'
      ? Math.max(14, Math.min(22, Math.round(effH * 0.024)))
      : snapshot.tvScaleTier === 'standard'
        ? Math.max(18, Math.min(28, Math.round(effH * 0.024)))
        : Math.max(24, Math.min(36, Math.round(effH * 0.024)))
    : 0;
  const tvOverscanX = `${tvOverscanXPx}px`;
  const tvOverscanY = `${tvOverscanYPx}px`;
  root.style.setProperty('--app-tv-overscan-x', tvOverscanX);
  root.style.setProperty('--app-tv-overscan-y', tvOverscanY);

  if (snapshot.isTv) {
    const footerReserve = snapshot.tvScaleTier === 'compact' ? 102 : 114;
    const targetCardRatio =
      snapshot.tvScaleTier === 'compact'
        ? 0.56
        : snapshot.tvScaleTier === 'standard'
          ? 0.55
          : 0.48;
    const maxCardH = snapshot.tvScaleTier === 'compact' ? 330 : snapshot.tvScaleTier === 'standard' ? 420 : 480;
    const targetCardH = Math.max(230, Math.min(maxCardH, Math.round(effH * targetCardRatio)));
    const posterH = Math.max(165, targetCardH - footerReserve);
    const maxCardW = snapshot.tvScaleTier === 'compact' ? 184 : snapshot.tvScaleTier === 'standard' ? 228 : 260;
    const adaptiveCardW = Math.max(148, Math.min(maxCardW, Math.round(posterH * 0.75)));

    // Design 3 TV Vollbild-Rubriken: Karten und Banner passen sich exakt der sichtbaren
    // TV-Fläche innerhalb der Overscan-Schutzränder an, ohne oben, unten oder seitlich abzuschneiden.
    const d3VerticalOverhead =
      snapshot.tvScaleTier === 'compact' ? 220 : snapshot.tvScaleTier === 'standard' ? 255 : 275;
    const d3MaxPosterH = Math.max(150, Math.round((effH - d3VerticalOverhead) * 0.72));
    const d3WidthByHeight = Math.round(d3MaxPosterH * 0.75);
    const d3WidthCap = Math.max(175, Math.min(300, Math.round(effW * 0.21)));
    const adaptiveD3CardW = Math.max(168, Math.min(d3WidthCap, d3WidthByHeight));
    const adaptiveD3ContinueW = Math.max(
      260,
      Math.min(Math.round(effW * 0.34), Math.round(d3MaxPosterH * 0.98), 440)
    );

    // Design 4 TV (Nachtviolett): 5% sicherer Overscan-Rand, 16:9-Karten & Hero mit Blick auf Reihe 2
    const d4OverscanXPx = Math.max(24, Math.round(effW * 0.05));
    const d4OverscanYPx = Math.max(18, Math.round(effH * 0.05));
    const d4ContentW = Math.max(480, effW - 120 - d4OverscanXPx * 2);
    const adaptiveD4CardW = Math.max(250, Math.min(390, Math.round(d4ContentW * 0.275)));
    const d4HeroHeightPx =
      snapshot.tvScaleTier === 'compact'
        ? Math.max(230, Math.min(300, Math.round(effH * 0.39)))
        : snapshot.tvScaleTier === 'standard'
          ? Math.max(280, Math.min(370, Math.round(effH * 0.40)))
          : Math.max(340, Math.min(450, Math.round(effH * 0.41)));

    root.style.setProperty('--app-tv-card-w', `${adaptiveCardW}px`);
    root.style.setProperty('--app-tv-d3-card-w', `${adaptiveD3CardW}px`);
    root.style.setProperty('--app-tv-d3-continue-w', `${adaptiveD3ContinueW}px`);
    root.style.setProperty('--app-tv-d4-overscan-x', `${d4OverscanXPx}px`);
    root.style.setProperty('--app-tv-d4-overscan-y', `${d4OverscanYPx}px`);
    root.style.setProperty('--app-tv-d4-card-w', `${adaptiveD4CardW}px`);
    root.style.setProperty('--app-tv-d4-hero-h', `${d4HeroHeightPx}px`);
    root.style.setProperty('--app-sticky-header-h', '0px');
    root.style.setProperty(
      '--app-tv-section-h',
      'calc(min(100dvh, var(--app-vh, 100dvh)) - 2.25rem - 2 * var(--app-tv-overscan-y, 0px))'
    );
    root.style.setProperty(
      '--app-tv-first-section-h',
      snapshot.tvScaleTier === 'compact'
        ? 'calc(min(100dvh, var(--app-vh, 100dvh)) - 6.75rem - 2 * var(--app-tv-overscan-y, 0px))'
        : 'calc(min(100dvh, var(--app-vh, 100dvh)) - 7.5rem - 2 * var(--app-tv-overscan-y, 0px))'
    );
    root.style.setProperty(
      '--app-tv-first-controls-section-h',
      snapshot.tvScaleTier === 'compact'
        ? 'calc(min(100dvh, var(--app-vh, 100dvh)) - 10.25rem - 2 * var(--app-tv-overscan-y, 0px))'
        : 'calc(min(100dvh, var(--app-vh, 100dvh)) - 11.25rem - 2 * var(--app-tv-overscan-y, 0px))'
    );
  } else {
    root.style.setProperty('--app-tv-card-w', '14rem');
    root.style.setProperty('--app-tv-d3-card-w', '14rem');
    root.style.setProperty('--app-tv-d3-continue-w', '18rem');
    root.style.setProperty('--app-tv-d4-overscan-x', '0px');
    root.style.setProperty('--app-tv-d4-overscan-y', '0px');
    root.style.setProperty('--app-tv-d4-card-w', '18.5rem');
    root.style.setProperty('--app-tv-d4-hero-h', 'auto');
    root.style.setProperty('--app-sticky-header-h', '4.5rem');
    root.style.setProperty('--app-tv-section-h', 'auto');
    root.style.setProperty('--app-tv-first-section-h', 'auto');
    root.style.setProperty('--app-tv-first-controls-section-h', 'auto');
  }

  const topClearance =
    snapshot.isTv && snapshot.topInsetDp === 0
      ? snapshot.tvScaleTier === 'compact'
        ? '6px'
        : '10px'
      : '0px';
  const headerOffset =
    snapshot.deviceForm === 'tablet'
      ? snapshot.isCompactHeight
        ? '10px'
        : '16px'
      : snapshot.deviceForm === 'phone'
        ? snapshot.isCompactHeight
          ? '8px'
          : '12px'
        : topClearance;
  const bottomClearance =
    snapshot.deviceForm === 'tablet'
      ? snapshot.isCompactHeight
        ? '14px'
        : '24px'
      : snapshot.deviceForm === 'phone'
        ? snapshot.isCompactHeight
          ? '12px'
          : '18px'
        : snapshot.isTv && snapshot.bottomInsetDp === 0
          ? snapshot.tvScaleTier === 'compact'
            ? '8px'
            : '14px'
          : '0px';
  root.style.setProperty('--app-top-clearance', topClearance);
  root.style.setProperty('--app-header-offset', headerOffset);
  root.style.setProperty('--app-bottom-clearance', bottomClearance);

  return snapshot;
}

export function initDeviceDisplayListener(
  onUpdate?: (snapshot: DisplayInsetsSnapshot) => void
): () => void {
  let rafId = 0;
  const sync = () => {
    if (rafId) window.cancelAnimationFrame(rafId);
    rafId = window.requestAnimationFrame(() => {
      rafId = 0;
      const snap = applyDeviceDisplayCssVars();
      onUpdate?.(snap);
    });
  };

  const initial = applyDeviceDisplayCssVars();
  onUpdate?.(initial);

  const onNativeInsets = () => sync();
  window.addEventListener('resize', sync, { passive: true });
  window.addEventListener('orientationchange', sync, { passive: true });
  window.addEventListener('entencenter-native-insets', onNativeInsets);
  window.addEventListener(TV_PREVIEW_CHANGE_EVENT, onNativeInsets);

  const mq = window.matchMedia?.('(pointer: coarse)');
  if (mq?.addEventListener) {
    mq.addEventListener('change', sync);
  }

  return () => {
    if (rafId) window.cancelAnimationFrame(rafId);
    window.removeEventListener('resize', sync);
    window.removeEventListener('orientationchange', sync);
    window.removeEventListener('entencenter-native-insets', onNativeInsets);
    window.removeEventListener(TV_PREVIEW_CHANGE_EVENT, onNativeInsets);
    if (mq?.removeEventListener) {
      mq.removeEventListener('change', sync);
    }
  };
}

export function useDeviceDisplay(): DisplayInsetsSnapshot {
  const [snapshot, setSnapshot] = useState<DisplayInsetsSnapshot>(() =>
    detectDisplayInsetsSnapshot()
  );

  useEffect(() => {
    return initDeviceDisplayListener((next) => {
      setSnapshot((prev) => {
        if (
          prev.deviceForm === next.deviceForm &&
          prev.orientation === next.orientation &&
          prev.viewportWidth === next.viewportWidth &&
          prev.viewportHeight === next.viewportHeight &&
          prev.tvScaleTier === next.tvScaleTier &&
          prev.screenWidthDp === next.screenWidthDp &&
          prev.screenHeightDp === next.screenHeightDp &&
          prev.isCompactHeight === next.isCompactHeight &&
          prev.isNarrowWidth === next.isNarrowWidth &&
          prev.isNativeAndroid === next.isNativeAndroid &&
          prev.isTv === next.isTv &&
          prev.isAndroidTv === next.isAndroidTv &&
          prev.isGoogleTv === next.isGoogleTv
        ) {
          return prev;
        }
        return next;
      });
    });
  }, []);

  return snapshot;
}

export interface MediaInfoCardLayoutClasses {
  overlayClass: string;
  dialogClass: string;
  rowClass: string;
  coverWrapClass: string;
  coverWrapUnpaddedClass: string;
  coverImageClass: string;
}

export function getMediaInfoCardLayout(
  displayInfo: DisplayInsetsSnapshot,
  size: 'wide' | 'medium' = 'wide'
): MediaInfoCardLayoutClasses {
  const overlayClass =
    'fixed inset-0 z-50 bg-black/80 flex items-center justify-center pl-[calc(0.5rem+var(--app-safe-left,0px)+var(--app-tv-overscan-x,0px))] pr-[calc(0.5rem+var(--app-safe-right,0px)+var(--app-tv-overscan-x,0px))] sm:pl-[calc(1rem+var(--app-safe-left,0px)+var(--app-tv-overscan-x,0px))] sm:pr-[calc(1rem+var(--app-safe-right,0px)+var(--app-tv-overscan-x,0px))] pt-[calc(0.5rem+var(--app-top-clearance,0px)+var(--app-tv-overscan-y,0px))] pb-[calc(0.5rem+var(--app-bottom-clearance,0px)+var(--app-tv-overscan-y,0px))] overflow-hidden';

  let widthClass: string;
  if (size === 'wide') {
    if (displayInfo.isTv) {
      widthClass =
        displayInfo.tvScaleTier === 'compact'
          ? 'max-w-[min(52rem,calc(min(100vw,var(--app-vw,100vw))-1rem-var(--app-safe-left,0px)-var(--app-safe-right,0px)-2*var(--app-tv-overscan-x,0px)))]'
          : displayInfo.tvScaleTier === 'standard'
            ? 'max-w-[min(58rem,calc(min(100vw,var(--app-vw,100vw))-2rem-var(--app-safe-left,0px)-var(--app-safe-right,0px)-2*var(--app-tv-overscan-x,0px)))]'
            : 'max-w-[min(64rem,calc(min(100vw,var(--app-vw,100vw))-2rem-var(--app-safe-left,0px)-var(--app-safe-right,0px)-2*var(--app-tv-overscan-x,0px)))]';
    } else {
      widthClass =
        'max-w-[min(56rem,calc(min(100vw,var(--app-vw,100vw))-1rem-var(--app-safe-left,0px)-var(--app-safe-right,0px)))] sm:max-w-[min(58rem,calc(min(100vw,var(--app-vw,100vw))-2rem-var(--app-safe-left,0px)-var(--app-safe-right,0px)))]';
    }
  } else if (displayInfo.isTv) {
    widthClass =
      displayInfo.tvScaleTier === 'compact'
        ? 'max-w-[min(46rem,calc(min(100vw,var(--app-vw,100vw))-1rem-var(--app-safe-left,0px)-var(--app-safe-right,0px)-2*var(--app-tv-overscan-x,0px)))]'
        : displayInfo.tvScaleTier === 'standard'
          ? 'max-w-[min(50rem,calc(min(100vw,var(--app-vw,100vw))-2rem-var(--app-safe-left,0px)-var(--app-safe-right,0px)-2*var(--app-tv-overscan-x,0px)))]'
          : 'max-w-[min(54rem,calc(min(100vw,var(--app-vw,100vw))-2rem-var(--app-safe-left,0px)-var(--app-safe-right,0px)-2*var(--app-tv-overscan-x,0px)))]';
  } else {
    widthClass =
      'max-w-[min(44rem,calc(min(100vw,var(--app-vw,100vw))-1rem-var(--app-safe-left,0px)-var(--app-safe-right,0px)))] sm:max-w-[min(46rem,calc(min(100vw,var(--app-vw,100vw))-2rem-var(--app-safe-left,0px)-var(--app-safe-right,0px)))]';
  }

  const heightClass =
    'max-h-[calc(min(100dvh,var(--app-vh,100dvh))-1rem-var(--app-top-clearance,0px)-var(--app-bottom-clearance,0px)-2*var(--app-tv-overscan-y,0px))]';

  const dialogClass = `w-full ${widthClass} ${heightClass} bg-[#121722] border border-slate-700/80 rounded-2xl overflow-hidden shadow-2xl flex flex-col box-border`;

  const rowClass = displayInfo.isNarrowWidth
    ? 'flex flex-col min-w-0 w-full'
    : 'flex flex-row items-start min-w-0 w-full';

  const isTallDesktopOrLargeTv =
    !displayInfo.isCompactHeight &&
    ((displayInfo.isTv && displayInfo.tvScaleTier === 'large') ||
      (!displayInfo.isTv && displayInfo.viewportHeight >= 860));

  let coverWrapClass: string;
  let coverWrapUnpaddedClass: string;
  let coverImageClass: string;

  if (displayInfo.isNarrowWidth) {
    coverWrapClass = 'w-full px-3.5 pt-3.5 pb-1 flex justify-center shrink-0 min-w-0';
    coverWrapUnpaddedClass = 'w-full flex justify-center shrink-0 min-w-0';
    coverImageClass =
      'block w-auto h-auto max-w-[min(12.5rem,100%)] max-h-[min(16rem,calc(min(100dvh,var(--app-vh,100dvh))*0.34))] object-contain rounded-xl border border-slate-800/80 bg-[#0B0E14] shadow-lg';
  } else if (displayInfo.isCompactHeight) {
    coverWrapClass =
      'shrink-0 self-start p-3 sm:p-4 pr-0 flex items-center justify-center min-w-0 max-w-[min(10.5rem,28vw)]';
    coverWrapUnpaddedClass =
      'shrink-0 self-start flex items-center justify-center min-w-0 max-w-[min(10rem,28vw)]';
    coverImageClass =
      'block w-auto h-auto max-w-full max-h-[min(16rem,calc(min(100dvh,var(--app-vh,100dvh))*0.56))] object-contain rounded-xl border border-slate-800/80 bg-[#0B0E14] shadow-lg';
  } else if (isTallDesktopOrLargeTv) {
    coverWrapClass =
      'shrink-0 self-start p-5 sm:p-6 pr-0 flex items-center justify-center min-w-0 max-w-[min(15.5rem,26vw)]';
    coverWrapUnpaddedClass =
      'shrink-0 self-start flex items-center justify-center min-w-0 max-w-[min(14.5rem,26vw)]';
    coverImageClass =
      'block w-auto h-auto max-w-full max-h-[min(26rem,calc(min(100dvh,var(--app-vh,100dvh))-10.5rem-var(--app-top-clearance,0px)-var(--app-bottom-clearance,0px)-2*var(--app-tv-overscan-y,0px)))] object-contain rounded-xl border border-slate-800/80 bg-[#0B0E14] shadow-lg';
  } else {
    coverWrapClass =
      'shrink-0 self-start p-4 sm:p-5 pr-0 flex items-center justify-center min-w-0 max-w-[min(13.5rem,26vw)]';
    coverWrapUnpaddedClass =
      'shrink-0 self-start flex items-center justify-center min-w-0 max-w-[min(12.5rem,26vw)]';
    coverImageClass =
      'block w-auto h-auto max-w-full max-h-[min(22rem,calc(min(100dvh,var(--app-vh,100dvh))-9.5rem-var(--app-top-clearance,0px)-var(--app-bottom-clearance,0px)-2*var(--app-tv-overscan-y,0px)))] object-contain rounded-xl border border-slate-800/80 bg-[#0B0E14] shadow-lg';
  }

  return {
    overlayClass,
    dialogClass,
    rowClass,
    coverWrapClass,
    coverWrapUnpaddedClass,
    coverImageClass,
  };
}

