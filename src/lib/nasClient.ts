import type {
  FritzUpnpDiscoveredDevice,
  FritzUpnpProbeResult,
} from '../types/marcente';

const NAS_BASE_URL_STORAGE_KEY = 'entencenter_nas_base_url';
export const DEFAULT_LOCAL_NAS_URL = 'http://192.168.178.10:3000';

export const LOCAL_NAS_PRESETS: Array<{ label: string; url: string; hint: string }> = [
  { label: 'Fritz!Box / LAN IP', url: 'http://192.168.178.10:3000', hint: 'Standard-LAN (:3000)' },
  { label: 'mDNS (.local)', url: 'http://entencenter.local:3000', hint: 'Lokaler Hostname' },
  { label: 'Router-Netz (.1.x)', url: 'http://192.168.1.100:3000', hint: 'Subnetz 192.168.1.x' },
];

export const FRITZBOX_UPNP_DEFAULT_PORT = '49000';
export const FRITZBOX_UPNP_PROFILE_HOSTS = [
  'fritz.box',
  'fritz.nas',
  '192.168.178.1',
  '192.168.179.1',
];
export const FRITZBOX_UPNP_DESCRIPTOR_PATHS = [
  '/MediaServerDevDesc.xml',
  '/igddesc.xml',
  '/tr64desc.xml',
];

export interface DiscoverFritzboxNasOptions {
  nasBaseUrl?: string;
  candidateHosts?: string[];
  upnpPort?: string;
  timeoutMs?: number;
  includeSubnetGatewayScan?: boolean;
}

export interface FritzboxNasDiscoveryResult {
  found: boolean;
  devices: FritzUpnpDiscoveredDevice[];
  matchedProfileDevice: FritzUpnpDiscoveredDevice | null;
  recommendedHost: string | null;
  recommendedNasBaseUrl: string | null;
  sameSubnetVerified: boolean;
  tokenlessReady: boolean;
  localSubnets: string[];
  probeResult: FritzUpnpProbeResult | null;
  scannedAt: string;
  summary: string;
}

interface AndroidBridgeWindow extends Window {
  EntenCenterAndroid?: {
    isNativeApp?: () => boolean;
    getPlatform?: () => string;
    scanFritzUpnp?: () => string;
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

function isIpv4Address(value: string): boolean {
  const parts = value.trim().split('.');
  if (parts.length !== 4) return false;
  return parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) >= 0 && Number(part) <= 255);
}

function isSameSlash24Subnet(ipA: string, ipB: string): boolean {
  if (!isIpv4Address(ipA) || !isIpv4Address(ipB)) return false;
  const a = ipA.trim().split('.').slice(0, 3).join('.');
  const b = ipB.trim().split('.').slice(0, 3).join('.');
  return a === b;
}

function extractHostnameFromBaseUrl(baseUrl: string): string {
  if (!baseUrl) return '';
  try {
    return new URL(normalizeNasBaseUrl(baseUrl)).hostname;
  } catch {
    return '';
  }
}

function extractXmlValue(xml: string, tagName: string): string {
  const match = new RegExp(`<${tagName}[^>]*>([^<]+)</${tagName}>`, 'i').exec(xml);
  return match?.[1]?.trim() ?? '';
}

export function matchesFritzboxUpnpProfile(
  deviceOrXml:
    | string
    | Pick<
        FritzUpnpDiscoveredDevice,
        'friendlyName' | 'manufacturer' | 'modelName' | 'deviceType' | 'host'
      >
): boolean {
  if (typeof deviceOrXml === 'string') {
    const lower = deviceOrXml.toLowerCase();
    const hasAvmOrFritz =
      lower.includes('fritz!box') ||
      lower.includes('fritzbox') ||
      lower.includes('fritz!nas') ||
      lower.includes('avm berlin') ||
      lower.includes('urn:schemas-any-com:service') ||
      lower.includes('x_avm-de_');
    const hasUpnpMediaOrGateway =
      lower.includes('mediaserver') ||
      lower.includes('contentdirectory') ||
      lower.includes('internetgatewaydevice');
    return (hasAvmOrFritz && hasUpnpMediaOrGateway) || lower.includes('fritz!box');
  }

  const combined = [
    deviceOrXml.friendlyName,
    deviceOrXml.manufacturer,
    deviceOrXml.modelName ?? '',
    deviceOrXml.deviceType ?? '',
    deviceOrXml.host,
  ]
    .join(' ')
    .toLowerCase();

  return (
    combined.includes('fritz!box') ||
    combined.includes('fritzbox') ||
    combined.includes('fritz!nas') ||
    combined.includes('avm') ||
    (combined.includes('fritz') && combined.includes('mediaserver'))
  );
}

function parseFritzboxUpnpXmlDescriptor(
  xml: string,
  locationUrl: string,
  nasHostIp: string,
  localSubnets: string[]
): FritzUpnpDiscoveredDevice | null {
  if (!matchesFritzboxUpnpProfile(xml)) return null;

  let parsedUrl: URL | null = null;
  try {
    parsedUrl = new URL(locationUrl);
  } catch {
    return null;
  }

  const host = parsedUrl.hostname;
  const port = parsedUrl.port || FRITZBOX_UPNP_DEFAULT_PORT;
  const friendlyName = extractXmlValue(xml, 'friendlyName') || `FRITZ!Box UPnP/DLNA (${host})`;
  const manufacturer = extractXmlValue(xml, 'manufacturer') || 'AVM Berlin';
  const modelName = extractXmlValue(xml, 'modelName') || undefined;
  const udn = extractXmlValue(xml, 'UDN') || undefined;
  const deviceType = extractXmlValue(xml, 'deviceType') || undefined;

  const sameSlash24 =
    Boolean(nasHostIp && isSameSlash24Subnet(host, nasHostIp)) ||
    localSubnets.some((cidr) => {
      const prefixIp = cidr.split('/')[0] ?? '';
      return isSameSlash24Subnet(host, prefixIp);
    });

  return {
    id: udn || `${host}:${port}`,
    friendlyName,
    host,
    ip: isIpv4Address(host) ? host : host,
    port,
    locationUrl,
    manufacturer,
    modelName,
    udn,
    deviceType,
    source: 'http_upnp',
    sameSubnet: sameSlash24,
    subnetCidr: sameSlash24 && isIpv4Address(host)
      ? `${host.split('.').slice(0, 3).join('.')}.0/24`
      : null,
    discoveredAt: new Date().toISOString(),
  };
}

function buildUpnpCandidateHosts(
  explicitCandidates: string[] | undefined,
  nasHost: string,
  localSubnets: string[],
  includeSubnetGatewayScan: boolean
): string[] {
  const hosts = new Set<string>(explicitCandidates ?? []);
  for (const presetHost of FRITZBOX_UPNP_PROFILE_HOSTS) {
    hosts.add(presetHost);
  }
  if (includeSubnetGatewayScan) {
    if (isIpv4Address(nasHost)) {
      const parts = nasHost.split('.');
      hosts.add(`${parts[0]}.${parts[1]}.${parts[2]}.1`);
    }
    for (const cidr of localSubnets) {
      const baseIp = cidr.split('/')[0] ?? '';
      if (isIpv4Address(baseIp)) {
        const parts = baseIp.split('.');
        hosts.add(`${parts[0]}.${parts[1]}.${parts[2]}.1`);
      }
    }
    if (typeof window !== 'undefined' && isIpv4Address(window.location.hostname)) {
      const parts = window.location.hostname.split('.');
      hosts.add(`${parts[0]}.${parts[1]}.${parts[2]}.1`);
    }
  }
  return Array.from(hosts).filter((h) => h.trim().length > 0);
}

async function probeClientUpnpDescriptors(
  hosts: string[],
  upnpPort: string,
  timeoutMs: number,
  nasHostIp: string,
  localSubnets: string[]
): Promise<FritzUpnpDiscoveredDevice[]> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return [];

  const controllerTimeout = Math.max(500, Math.min(timeoutMs, 3500));
  const results = await Promise.all(
    hosts.map(async (host): Promise<FritzUpnpDiscoveredDevice | null> => {
      for (const descriptorPath of FRITZBOX_UPNP_DESCRIPTOR_PATHS) {
        const locationUrl = `http://${host}:${upnpPort}${descriptorPath}`;
        try {
          const res = await fetch(locationUrl, {
            method: 'GET',
            signal: AbortSignal.timeout(controllerTimeout),
          });
          if (!res.ok) continue;
          const xml = await res.text();
          const device = parseFritzboxUpnpXmlDescriptor(
            xml,
            locationUrl,
            nasHostIp,
            localSubnets
          );
          if (device) return device;
        } catch {
          // Host im aktuellen Browser/WebView-Kontext nicht erreichbar oder CORS-geschützt
        }
      }
      return null;
    })
  );

  return results.filter((d): d is FritzUpnpDiscoveredDevice => d !== null);
}

function readNativeAndroidUpnpScan(): FritzUpnpDiscoveredDevice[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = (window as AndroidBridgeWindow).EntenCenterAndroid?.scanFritzUpnp?.();
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is FritzUpnpDiscoveredDevice =>
        Boolean(item && typeof item === 'object' && typeof (item as FritzUpnpDiscoveredDevice).ip === 'string')
    );
  } catch {
    return [];
  }
}

export async function scanUpnpDlnaDevices(
  options: DiscoverFritzboxNasOptions = {}
): Promise<{
  devices: FritzUpnpDiscoveredDevice[];
  probeResult: FritzUpnpProbeResult | null;
  effectiveBaseUrl: string;
}> {
  const timeoutMs = options.timeoutMs ?? 2500;
  const upnpPort = options.upnpPort?.trim() || FRITZBOX_UPNP_DEFAULT_PORT;
  const effectiveBaseUrl =
    options.nasBaseUrl !== undefined ? normalizeNasBaseUrl(options.nasBaseUrl) : getNasBaseUrl();

  let probeResult: FritzUpnpProbeResult | null = null;
  try {
    const probeEndpoint = effectiveBaseUrl
      ? `${effectiveBaseUrl}/api/nas/fritz-discovery/probe`
      : resolveNasUrl('/api/nas/fritz-discovery/probe');
    const res = await fetch(probeEndpoint, {
      method: 'GET',
      signal: AbortSignal.timeout(Math.max(timeoutMs, 3500)),
    });
    if (res.ok) {
      probeResult = (await res.json()) as FritzUpnpProbeResult;
    }
  } catch {
    probeResult = null;
  }

  const nasHostIp = extractHostnameFromBaseUrl(effectiveBaseUrl);
  const localSubnets = probeResult?.localSubnets ?? [];
  const candidateHosts = buildUpnpCandidateHosts(
    options.candidateHosts,
    nasHostIp,
    localSubnets,
    options.includeSubnetGatewayScan ?? true
  );

  const clientProbedDevices = await probeClientUpnpDescriptors(
    candidateHosts,
    upnpPort,
    timeoutMs,
    nasHostIp,
    localSubnets
  );
  const androidBridgeDevices = readNativeAndroidUpnpScan();

  const merged = new Map<string, FritzUpnpDiscoveredDevice>();
  for (const dev of [
    ...(probeResult?.discoveredDevices ?? []),
    ...clientProbedDevices,
    ...androidBridgeDevices,
  ]) {
    const dedupeKey = dev.udn || `${dev.ip}:${dev.port}`;
    const existing = merged.get(dedupeKey);
    if (!existing || (!existing.sameSubnet && dev.sameSubnet)) {
      merged.set(dedupeKey, dev);
    }
  }

  const devices = Array.from(merged.values()).filter((dev) => matchesFritzboxUpnpProfile(dev));
  devices.sort((a, b) => {
    if (a.sameSubnet !== b.sameSubnet) return a.sameSubnet ? -1 : 1;
    const aMedia = (a.deviceType ?? '').toLowerCase().includes('mediaserver');
    const bMedia = (b.deviceType ?? '').toLowerCase().includes('mediaserver');
    if (aMedia !== bMedia) return aMedia ? -1 : 1;
    return a.friendlyName.localeCompare(b.friendlyName);
  });

  return {
    devices,
    probeResult,
    effectiveBaseUrl,
  };
}

export async function discoverFritzboxNas(
  options: DiscoverFritzboxNasOptions = {}
): Promise<FritzboxNasDiscoveryResult> {
  const scannedAt = new Date().toISOString();
  const { devices, probeResult, effectiveBaseUrl } = await scanUpnpDlnaDevices(options);

  const matchedProfileDevice =
    devices.find((dev) => dev.sameSubnet) ?? devices[0] ?? null;
  const localSubnets = probeResult?.localSubnets ?? [];
  const nasHost = extractHostnameFromBaseUrl(effectiveBaseUrl);

  const clientSameSubnetFallback = Boolean(
    matchedProfileDevice &&
      (matchedProfileDevice.sameSubnet ||
        (nasHost && isSameSlash24Subnet(matchedProfileDevice.ip, nasHost)))
  );

  const sameSubnetVerified = Boolean(
    (probeResult?.clientInSameSubnet && probeResult?.sameSubnetDeviceFound) ||
      (probeResult?.clientInSameSubnet && clientSameSubnetFallback)
  );

  const tokenlessReady = Boolean(
    probeResult
      ? probeResult.tokenlessEligible ||
          (probeResult.enabled &&
            (!probeResult.subnetMatchRequired || sameSubnetVerified))
      : false
  );

  const recommendedHost =
    matchedProfileDevice?.ip || matchedProfileDevice?.host || null;

  let summary = '';
  if (probeResult && !probeResult.enabled) {
    summary = probeResult.reason;
  } else if (devices.length === 0) {
    summary =
      probeResult?.reason ||
      'Keine FRITZ!Box UPnP/DLNA-Geräte im lokalen Netzwerk gefunden.';
  } else if (tokenlessReady && matchedProfileDevice) {
    summary = `${matchedProfileDevice.friendlyName} (${matchedProfileDevice.ip}) im selben Subnetz erkannt · tokenlose Erstverbindung bereit.`;
  } else if (matchedProfileDevice) {
    summary = `${matchedProfileDevice.friendlyName} (${matchedProfileDevice.ip}) erkannt, jedoch ohne bestätigtes gemeinsames Subnetz.`;
  }

  return {
    found: devices.length > 0,
    devices,
    matchedProfileDevice,
    recommendedHost,
    recommendedNasBaseUrl: effectiveBaseUrl || (typeof window !== 'undefined' ? window.location.origin : null),
    sameSubnetVerified,
    tokenlessReady,
    localSubnets,
    probeResult,
    scannedAt,
    summary,
  };
}

