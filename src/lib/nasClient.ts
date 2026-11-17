const NAS_BASE_URL_STORAGE_KEY = 'entencenter_nas_base_url';
export const DEFAULT_LOCAL_NAS_URL = 'http://192.168.178.10:3000';

export const LOCAL_NAS_PRESETS: Array<{ label: string; url: string; hint: string }> = [
  { label: 'Fritz!Box / LAN IP', url: 'http://192.168.178.10:3000', hint: 'Standard-LAN (:3000)' },
  { label: 'mDNS (.local)', url: 'http://entencenter.local:3000', hint: 'Lokaler Hostname' },
  { label: 'Router-Netz (.1.x)', url: 'http://192.168.1.100:3000', hint: 'Subnetz 192.168.1.x' },
];

interface AndroidBridgeWindow extends Window {
  EntenCenterAndroid?: {
    isNativeApp?: () => boolean;
    getPlatform?: () => string;
  };
}

let interceptorInstalled = false;

export function isNativeAndroidShell(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.location.hostname === 'app.entencenter.local') return true;
  try {
    return Boolean((window as AndroidBridgeWindow).EntenCenterAndroid?.isNativeApp?.());
  } catch {
    return false;
  }
}

export function normalizeNasBaseUrl(raw: string): string {
  const cleaned = raw.trim().replace(/\/+$/, '');
  if (!cleaned) return '';
  if (/^https?:\/\//i.test(cleaned)) {
    return cleaned;
  }
  return `http://${cleaned}`;
}

export function hasSavedNasBaseUrl(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(window.localStorage.getItem(NAS_BASE_URL_STORAGE_KEY)?.trim());
  } catch {
    return false;
  }
}

export function getNasBaseUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    const stored = window.localStorage.getItem(NAS_BASE_URL_STORAGE_KEY);
    if (stored && stored.trim()) {
      return normalizeNasBaseUrl(stored);
    }
  } catch {
    // localStorage nicht verfügbar
  }
  return isNativeAndroidShell() ? DEFAULT_LOCAL_NAS_URL : '';
}

export function setNasBaseUrl(rawUrl: string): string {
  const normalized = normalizeNasBaseUrl(rawUrl);
  if (typeof window === 'undefined') return normalized;
  try {
    if (!normalized && !isNativeAndroidShell()) {
      window.localStorage.removeItem(NAS_BASE_URL_STORAGE_KEY);
    } else if (normalized) {
      window.localStorage.setItem(NAS_BASE_URL_STORAGE_KEY, normalized);
    }
  } catch {
    // Speicherfehler ignorieren
  }
  return normalized;
}

export function getEffectiveNasOrigin(): string {
  const base = getNasBaseUrl();
  if (base) return base;
  if (typeof window !== 'undefined') return window.location.origin;
  return DEFAULT_LOCAL_NAS_URL;
}

export function resolveNasUrl(urlOrPath: string): string {
  if (!urlOrPath) return urlOrPath;
  if (/^https?:\/\//i.test(urlOrPath)) {
    if (
      typeof window !== 'undefined' &&
      urlOrPath.startsWith(`${window.location.origin}/api/`)
    ) {
      const base = getNasBaseUrl();
      if (base) {
        return `${base}${urlOrPath.slice(window.location.origin.length)}`;
      }
    }
    return urlOrPath;
  }
  if (urlOrPath.startsWith('/api/') || urlOrPath.startsWith('/uploads/')) {
    const base = getNasBaseUrl();
    if (base) {
      return `${base}${urlOrPath}`;
    }
  }
  return urlOrPath;
}

export function resolveNasWsUrl(wsPathAndQuery: string): string {
  const cleanPath = wsPathAndQuery.startsWith('/') ? wsPathAndQuery : `/${wsPathAndQuery}`;
  const base = getNasBaseUrl();
  if (base) {
    const wsBase = base.replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:');
    return `${wsBase}${cleanPath}`;
  }
  if (typeof window !== 'undefined') {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}${cleanPath}`;
  }
  return `ws://127.0.0.1:3000${cleanPath}`;
}

export function installNasApiInterceptor(): void {
  if (typeof window === 'undefined' || interceptorInstalled) return;
  interceptorInstalled = true;

  try {
    const originalFetch = window.fetch.bind(window);
    const patchedFetch: typeof window.fetch = (
      input: RequestInfo | URL,
      init?: RequestInit
    ): Promise<Response> => {
      if (!getNasBaseUrl()) {
        return originalFetch(input, init);
      }
      if (typeof input === 'string') {
        const rewritten = resolveNasUrl(input);
        return originalFetch(rewritten, init);
      }
      if (input instanceof URL) {
        const rewritten = resolveNasUrl(input.toString());
        return originalFetch(rewritten, init);
      }
      if (input instanceof Request) {
        const rewritten = resolveNasUrl(input.url);
        if (rewritten !== input.url) {
          return originalFetch(new Request(rewritten, input), init);
        }
      }
      return originalFetch(input, init);
    };

    const ownDesc = Object.getOwnPropertyDescriptor(window, 'fetch');
    if (!ownDesc || ownDesc.configurable) {
      Object.defineProperty(window, 'fetch', {
        value: patchedFetch,
        writable: true,
        configurable: true,
      });
    } else if (ownDesc.writable) {
      window.fetch = patchedFetch;
    } else if (typeof globalThis !== 'undefined' && globalThis !== window) {
      const globalDesc = Object.getOwnPropertyDescriptor(globalThis, 'fetch');
      if (!globalDesc || globalDesc.configurable) {
        Object.defineProperty(globalThis, 'fetch', {
          value: patchedFetch,
          writable: true,
          configurable: true,
        });
      }
    }
  } catch {
    // Host-Umgebung erlaubt kein Überschreiben von window.fetch (z. B. schreibgeschützter Getter)
  }

  try {
    if (typeof XMLHttpRequest !== 'undefined') {
      const originalOpen = XMLHttpRequest.prototype.open;
      XMLHttpRequest.prototype.open = function (
        method: string,
        url: string | URL,
        asyncFlag?: boolean,
        username?: string | null,
        password?: string | null
      ) {
        const rawUrl = typeof url === 'string' ? url : url.toString();
        const rewritten = resolveNasUrl(rawUrl);
        if (asyncFlag === undefined) {
          return originalOpen.call(this, method, rewritten, true);
        }
        return originalOpen.call(
          this,
          method,
          rewritten,
          asyncFlag,
          username ?? null,
          password ?? null
        );
      };
    }
  } catch {
    // XMLHttpRequest-Override optional
  }
}
