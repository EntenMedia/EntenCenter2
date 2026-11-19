export type DeviceFormFactor = 'tablet' | 'phone' | 'desktop';

export interface DisplayInsetsSnapshot {
  deviceForm: DeviceFormFactor;
  isNativeAndroid: boolean;
  isTouch: boolean;
  nativeContainerPadded: boolean;
  topInsetDp: number;
  bottomInsetDp: number;
  leftInsetDp: number;
  rightInsetDp: number;
}

interface NativeInsetsPayload {
  isNativeApp?: boolean;
  isTablet?: boolean;
  isTouch?: boolean;
  nativeContainerPadded?: boolean;
  topInsetDp?: number;
  bottomInsetDp?: number;
  leftInsetDp?: number;
  rightInsetDp?: number;
}

interface NativeBridgeWindow extends Window {
  __entencenterNativeInsets?: NativeInsetsPayload;
  EntenCenterAndroid?: {
    isNativeApp?: () => boolean;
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
      isNativeAndroid: false,
      isTouch: false,
      nativeContainerPadded: false,
      topInsetDp: 0,
      bottomInsetDp: 0,
      leftInsetDp: 0,
      rightInsetDp: 0,
    };
  }

  const isNativeAndroid = Boolean((window as NativeBridgeWindow).EntenCenterAndroid?.isNativeApp?.());
  const nativePayload = readNativeInsetsPayload();
  const nativeContainerPadded = Boolean(nativePayload?.nativeContainerPadded);

  const coarsePointer = Boolean(window.matchMedia?.('(pointer: coarse)')?.matches);
  const maxTouchPoints = typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0;
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const isTouch =
    Boolean(nativePayload?.isTouch) ||
    isNativeAndroid ||
    coarsePointer ||
    maxTouchPoints > 0 ||
    /android|iphone|ipad|ipod|tablet|mobile/i.test(ua);

  const shortSide = Math.min(window.innerWidth || 0, window.innerHeight || 0);
  const isTabletHint =
    Boolean(nativePayload?.isTablet) ||
    /ipad|tablet|sm-t|xiaomi\s*pad|redmi\s*pad|mi\s*pad/i.test(ua) ||
    (/android/i.test(ua) && !/mobile/i.test(ua));

  let deviceForm: DeviceFormFactor = 'desktop';
  if (isTabletHint || (isTouch && shortSide >= 600)) {
    deviceForm = 'tablet';
  } else if (isTouch || isNativeAndroid || (window.innerWidth > 0 && window.innerWidth < 768)) {
    deviceForm = 'phone';
  }

  return {
    deviceForm,
    isNativeAndroid,
    isTouch,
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
  root.dataset.nativeShell = snapshot.isNativeAndroid ? 'android' : 'web';

  const isHandheldOrTablet = snapshot.deviceForm === 'tablet' || snapshot.deviceForm === 'phone';
  const safeEnvActive = isHandheldOrTablet && !snapshot.nativeContainerPadded;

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

  // Zusätzlicher Abstand oben & unten für Tablet & Smartphone, damit Header & untere Bedienelemente
  // nie von Statusleisten, Notches, 3-Button-Navigationsleisten oder schwebenden Fensterleisten verdeckt werden.
  const headerOffset =
    snapshot.deviceForm === 'tablet'
      ? '16px'
      : snapshot.deviceForm === 'phone'
        ? '12px'
        : '0px';
  const bottomClearance =
    snapshot.deviceForm === 'tablet'
      ? '24px'
      : snapshot.deviceForm === 'phone'
        ? '18px'
        : '0px';
  root.style.setProperty('--app-header-offset', headerOffset);
  root.style.setProperty('--app-bottom-clearance', bottomClearance);

  return snapshot;
}

export function initDeviceDisplayListener(
  onUpdate?: (snapshot: DisplayInsetsSnapshot) => void
): () => void {
  const sync = () => {
    const snap = applyDeviceDisplayCssVars();
    onUpdate?.(snap);
  };

  sync();

  const onNativeInsets = () => sync();
  window.addEventListener('resize', sync);
  window.addEventListener('orientationchange', sync);
  window.addEventListener('entencenter-native-insets', onNativeInsets);

  const mq = window.matchMedia?.('(pointer: coarse)');
  if (mq?.addEventListener) {
    mq.addEventListener('change', sync);
  }

  return () => {
    window.removeEventListener('resize', sync);
    window.removeEventListener('orientationchange', sync);
    window.removeEventListener('entencenter-native-insets', onNativeInsets);
    if (mq?.removeEventListener) {
      mq.removeEventListener('change', sync);
    }
  };
}
