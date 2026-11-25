import { useEffect, useState } from 'react';
import {
  BatterySaverConfig,
  BatterySaverMode,
  DEFAULT_BATTERY_SAVER_CONFIG,
} from '../types/marcente';

export type BatteryTelemetrySource = 'android_native' | 'web_battery_api' | 'unavailable';

export interface BatteryTelemetrySnapshot {
  levelPercent: number | null;
  isCharging: boolean | null;
  osPowerSaveMode: boolean;
  source: BatteryTelemetrySource;
  updatedAtMs: number;
}

export type BatterySaverReason =
  | 'manual_always'
  | 'manual_off'
  | 'os_power_save'
  | 'low_battery'
  | 'standby';

export interface BatterySaverStatus {
  config: BatterySaverConfig;
  telemetry: BatteryTelemetrySnapshot;
  isLowBattery: boolean;
  isActive: boolean;
  reduceUiPolling: boolean;
  pauseBackgroundSync: boolean;
  reason: BatterySaverReason;
}

interface NavigatorWithBattery extends Navigator {
  getBattery?: () => Promise<{
    level: number;
    charging: boolean;
    addEventListener: (type: string, listener: EventListenerOrEventListenerObject) => void;
    removeEventListener: (type: string, listener: EventListenerOrEventListenerObject) => void;
  }>;
}

interface AndroidBatteryBridge {
  getDeviceBatteryInfo?: () => string;
  setBatterySaverState?: (active: boolean, thresholdPercent: number) => boolean;
}

interface WindowWithNativeBattery extends Window {
  EntenCenterAndroid?: AndroidBatteryBridge;
  __entencenterNativeBattery?: {
    levelPercent?: number;
    isCharging?: boolean;
    osPowerSaveMode?: boolean;
  };
}

const DEFAULT_TELEMETRY: BatteryTelemetrySnapshot = {
  levelPercent: null,
  isCharging: null,
  osPowerSaveMode: false,
  source: 'unavailable',
  updatedAtMs: 0,
};

let runtimeStatus: BatterySaverStatus = evaluateBatterySaverStatus(
  DEFAULT_BATTERY_SAVER_CONFIG,
  DEFAULT_TELEMETRY
);

const runtimeListeners = new Set<(status: BatterySaverStatus) => void>();

export function normalizeBatterySaverConfig(
  raw?: Partial<BatterySaverConfig> | null
): BatterySaverConfig {
  const mode: BatterySaverMode =
    raw?.mode === 'always' || raw?.mode === 'off' || raw?.mode === 'auto'
      ? raw.mode
      : DEFAULT_BATTERY_SAVER_CONFIG.mode;

  const rawThreshold =
    typeof raw?.thresholdPercent === 'number'
      ? raw.thresholdPercent
      : Number(raw?.thresholdPercent);
  const thresholdPercent =
    Number.isFinite(rawThreshold) && rawThreshold >= 5 && rawThreshold <= 60
      ? Math.round(rawThreshold)
      : DEFAULT_BATTERY_SAVER_CONFIG.thresholdPercent;

  return {
    mode,
    thresholdPercent,
    reduceUiPolling: raw?.reduceUiPolling !== false,
    pauseBackgroundSync: raw?.pauseBackgroundSync !== false,
  };
}

export function readNativeAndroidBatterySnapshot(): BatteryTelemetrySnapshot | null {
  if (typeof window === 'undefined') return null;
  const win = window as WindowWithNativeBattery;
  try {
    const rawJson = win.EntenCenterAndroid?.getDeviceBatteryInfo?.();
    if (rawJson) {
      const parsed = JSON.parse(rawJson) as {
        levelPercent?: number;
        isCharging?: boolean;
        osPowerSaveMode?: boolean;
      };
      if (typeof parsed.levelPercent === 'number' || typeof parsed.osPowerSaveMode === 'boolean') {
        const level =
          typeof parsed.levelPercent === 'number' && parsed.levelPercent >= 0 && parsed.levelPercent <= 100
            ? Math.round(parsed.levelPercent)
            : null;
        return {
          levelPercent: level,
          isCharging: typeof parsed.isCharging === 'boolean' ? parsed.isCharging : null,
          osPowerSaveMode: parsed.osPowerSaveMode === true,
          source: 'android_native',
          updatedAtMs: Date.now(),
        };
      }
    }
  } catch {
    // Fallback auf gecachte Window-Daten
  }

  const cached = win.__entencenterNativeBattery;
  if (cached && (typeof cached.levelPercent === 'number' || typeof cached.osPowerSaveMode === 'boolean')) {
    const level =
      typeof cached.levelPercent === 'number' && cached.levelPercent >= 0 && cached.levelPercent <= 100
        ? Math.round(cached.levelPercent)
        : null;
    return {
      levelPercent: level,
      isCharging: typeof cached.isCharging === 'boolean' ? cached.isCharging : null,
      osPowerSaveMode: cached.osPowerSaveMode === true,
      source: 'android_native',
      updatedAtMs: Date.now(),
    };
  }
  return null;
}

export function evaluateBatterySaverStatus(
  configInput: BatterySaverConfig | Partial<BatterySaverConfig> | undefined,
  telemetry: BatteryTelemetrySnapshot
): BatterySaverStatus {
  const config = normalizeBatterySaverConfig(configInput);
  const isLowBattery =
    telemetry.levelPercent !== null &&
    telemetry.levelPercent <= config.thresholdPercent &&
    telemetry.isCharging !== true;

  let isActive = false;
  let reason: BatterySaverReason = 'standby';

  if (config.mode === 'always') {
    isActive = true;
    reason = 'manual_always';
  } else if (config.mode === 'off') {
    isActive = false;
    reason = 'manual_off';
  } else if (telemetry.osPowerSaveMode) {
    isActive = true;
    reason = 'os_power_save';
  } else if (isLowBattery) {
    isActive = true;
    reason = 'low_battery';
  }

  return {
    config,
    telemetry,
    isLowBattery,
    isActive,
    reduceUiPolling: isActive && config.reduceUiPolling,
    pauseBackgroundSync: isActive && config.pauseBackgroundSync,
    reason,
  };
}

export function publishBatterySaverRuntime(status: BatterySaverStatus): void {
  runtimeStatus = status;
  if (typeof window !== 'undefined') {
    const win = window as WindowWithNativeBattery;
    try {
      win.EntenCenterAndroid?.setBatterySaverState?.(
        status.reduceUiPolling,
        status.config.thresholdPercent
      );
    } catch {
      // Android Bridge optional
    }
  }
  runtimeListeners.forEach((listener) => {
    try {
      listener(status);
    } catch {
      // Listener-Fehler isolieren
    }
  });
}

export function getCurrentBatterySaverRuntime(): BatterySaverStatus {
  return runtimeStatus;
}

export function useBatterySaverRuntime(): BatterySaverStatus {
  const [status, setStatus] = useState<BatterySaverStatus>(() => runtimeStatus);

  useEffect(() => {
    setStatus(runtimeStatus);
    const handler = (next: BatterySaverStatus) => {
      setStatus(next);
    };
    runtimeListeners.add(handler);
    return () => {
      runtimeListeners.delete(handler);
    };
  }, []);

  return status;
}

export function useDeviceBatteryTelemetry(): BatteryTelemetrySnapshot {
  const [telemetry, setTelemetry] = useState<BatteryTelemetrySnapshot>(
    () => readNativeAndroidBatterySnapshot() ?? DEFAULT_TELEMETRY
  );

  useEffect(() => {
    let disposed = false;

    const applyNative = (candidate?: {
      levelPercent?: number;
      isCharging?: boolean;
      osPowerSaveMode?: boolean;
    }) => {
      if (disposed) return;
      if (candidate) {
        const level =
          typeof candidate.levelPercent === 'number' &&
          candidate.levelPercent >= 0 &&
          candidate.levelPercent <= 100
            ? Math.round(candidate.levelPercent)
            : null;
        setTelemetry({
          levelPercent: level,
          isCharging: typeof candidate.isCharging === 'boolean' ? candidate.isCharging : null,
          osPowerSaveMode: candidate.osPowerSaveMode === true,
          source: 'android_native',
          updatedAtMs: Date.now(),
        });
        return;
      }
      const nativeSnap = readNativeAndroidBatterySnapshot();
      if (nativeSnap) {
        setTelemetry(nativeSnap);
      }
    };

    const initialNative = readNativeAndroidBatterySnapshot();
    if (initialNative) {
      setTelemetry(initialNative);
    }

    const handleNativeEvent = (evt: Event) => {
      const detail = (evt as CustomEvent<{
        levelPercent?: number;
        isCharging?: boolean;
        osPowerSaveMode?: boolean;
      }>).detail;
      applyNative(detail);
    };
    window.addEventListener('entencenter-native-battery', handleNativeEvent);

    let cleanupWebBattery: (() => void) | null = null;
    const nav = navigator as NavigatorWithBattery;
    if (!initialNative && typeof nav.getBattery === 'function') {
      void nav
        .getBattery()
        .then((battery) => {
          if (disposed) return;
          const updateFromWebApi = () => {
            if (disposed) return;
            const pct = Number.isFinite(battery.level)
              ? Math.max(0, Math.min(100, Math.round(battery.level * 100)))
              : null;
            setTelemetry((prev) => {
              // Native Android Bridge hat Vorrang, falls nachträglich gemeldet
              if (prev.source === 'android_native') return prev;
              return {
                levelPercent: pct,
                isCharging: Boolean(battery.charging),
                osPowerSaveMode: false,
                source: 'web_battery_api',
                updatedAtMs: Date.now(),
              };
            });
          };
          updateFromWebApi();
          battery.addEventListener('levelchange', updateFromWebApi);
          battery.addEventListener('chargingchange', updateFromWebApi);
          cleanupWebBattery = () => {
            battery.removeEventListener('levelchange', updateFromWebApi);
            battery.removeEventListener('chargingchange', updateFromWebApi);
          };
        })
        .catch(() => null);
    }

    return () => {
      disposed = true;
      window.removeEventListener('entencenter-native-battery', handleNativeEvent);
      cleanupWebBattery?.();
    };
  }, []);

  return telemetry;
}
