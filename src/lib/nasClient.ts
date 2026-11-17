import type {
  DiscoveredNasDevice,
  DiscoveredNasService,
  FritzUpnpDiscoveredDevice,
  FritzUpnpProbeResult,
  NasProtocolId,
  NetworkDiscoveryMethod,
  NetworkNasDiscoveryResponse,
} from '../types/marcente';

const NAS_BASE_URL_STORAGE_KEY = 'entencenter_nas_base_url';
export const DEFAULT_LOCAL_NAS_URL = '';

export const LOCAL_NAS_PRESETS: Array<{ label: string; url: string; hint: string }> = [];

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

export interface NativeServerDiagnosis {
  ok: boolean;
  dnsOk?: boolean;
  resolvedIp?: string;
  tcpOk?: boolean;
  tlsError?: boolean;
  httpStatus?: number;
  bootstrapOk?: boolean;
  errorKind?: string;
  detail?: string;
}

interface AndroidBridgeWindow extends Window {
  EntenCenterAndroid?: {
    isNativeApp?: () => boolean;
    getPlatform?: () => string;
    getDefaultServerUrl?: () => string;
    getSavedServerUrl?: () => string;
    setSavedServerUrl?: (url: string) => boolean;
    diagnoseServerConnection?: (url: string) => string;
    scanFritzUpnp?: () => string;
    startLocalNetworkScan?: () => boolean;
    getLocalNetworkScanResult?: () => string;
  };
}

let interceptorInstalled = false;

export function isAiStudioPreviewUrl(rawUrl: string): boolean {
  if (!rawUrl) return false;
  return /^https?:\/\/ais-(dev|pre)-[a-z0-9-]+\.[^/]+\.run\.app\b/i.test(rawUrl.trim());
}

export function isLocalOrLanHost(hostOrInput: string): boolean {
  const clean = hostOrInput.trim().replace(/^https?:\/\//i, '').split('/')[0].split(':')[0].toLowerCase();
  if (!clean) return false;
  if (
    clean === 'localhost' ||
    clean === '127.0.0.1' ||
    clean === '[::1]' ||
    clean === '::1' ||
    clean.endsWith('.local') ||
    clean.endsWith('.box') ||
    clean.endsWith('.fritz.nas') ||
    clean.endsWith('.lan') ||
    clean.endsWith('.home')
  ) {
    return true;
  }
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(clean);
}

export function isNativeAndroidShell(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.location.hostname === 'app.entencenter.local') return true;
  try {
    return Boolean((window as AndroidBridgeWindow).EntenCenterAndroid?.isNativeApp?.());
  } catch {
    return false;
  }
}

export function getAndroidDefaultServerUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    const bridge = (window as AndroidBridgeWindow).EntenCenterAndroid;
    const saved = bridge?.getSavedServerUrl?.()?.trim() || '';
    if (saved && !isAiStudioPreviewUrl(saved)) {
      return saved.replace(/\/+$/, '');
    }
    const raw = bridge?.getDefaultServerUrl?.()?.trim() || '';
    if (raw && !isAiStudioPreviewUrl(raw)) {
      return raw.replace(/\/+$/, '');
    }
  } catch {
    // Bridge-Methode nicht verfügbar
  }
  return '';
}

export function normalizeNasBaseUrl(raw: string): string {
  let cleaned = raw.trim().replace(/\s*:\s*/g, ':').replace(/\/+$/, '');
  if (!cleaned) return '';

  if (/^wss?:\/\//i.test(cleaned)) {
    cleaned = cleaned.replace(/^ws/i, 'http');
  }

  // Falls nur ein Port eingegeben wurde (z. B. "3000" oder ":3000"), im Web-Kontext aktuellen Host nutzen
  const portOnlyMatch = /^:?(\d{1,5})$/.exec(cleaned);
  if (portOnlyMatch) {
    const portNum = Number(portOnlyMatch[1]);
    if (
      portNum >= 1 &&
      portNum <= 65535 &&
      typeof window !== 'undefined' &&
      window.location.hostname &&
      window.location.hostname !== 'app.entencenter.local'
    ) {
      return `${window.location.protocol}//${window.location.hostname}:${portNum}`;
    }
    return '';
  }

  let defaultScheme = 'http://';
  if (!/^https?:\/\//i.test(cleaned)) {
    const hostPortPart = cleaned.split('/')[0];
    const portMatch = /:(\d{1,5})$/.exec(hostPortPart);
    const explicitPort = portMatch?.[1];
    if (explicitPort === '443' || explicitPort === '8443' || explicitPort === '5001' || explicitPort === '5006') {
      defaultScheme = 'https://';
    } else if (explicitPort === '3000' || explicitPort === '80') {
      defaultScheme =
        typeof window !== 'undefined' && window.location.protocol === 'https:' && !isNativeAndroidShell() && !isLocalOrLanHost(cleaned)
          ? 'https://'
          : 'http://';
    } else if (!isLocalOrLanHost(cleaned)) {
      // Internet-Domain / DynDNS / MyFRITZ ohne Port -> HTTPS bevorzugen
      defaultScheme = 'https://';
    } else if (
      typeof window !== 'undefined' &&
      window.location.protocol === 'https:' &&
      !isNativeAndroidShell() &&
      !isLocalOrLanHost(cleaned)
    ) {
      defaultScheme = 'https://';
    }
  }

  const withScheme = /^https?:\/\//i.test(cleaned) ? cleaned : `${defaultScheme}${cleaned}`;

  try {
    const parsed = new URL(withScheme);
    if (!parsed.hostname) return '';
    // Reverse-Proxy Unterpfad beibehalten (z. B. /entencenter), aber /api/*, /login, /register abschneiden
    const cleanPath = parsed.pathname
      .replace(/\/+(api\/.*|login|register|index\.html)?$/i, '')
      .replace(/\/+$/, '');
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return /^https?:\/\//i.test(cleaned) ? cleaned : `http://${cleaned}`;
  }
}

export function buildNasProbeCandidates(rawInput: string): string[] {
  const cleaned = rawInput.trim().replace(/\s*:\s*/g, ':').replace(/\/+$/, '');
  if (!cleaned) return [];

  const primary = normalizeNasBaseUrl(cleaned);
  if (!primary) return [];

  const candidates = new Set<string>([primary]);
  const hadExplicitScheme = /^https?:\/\//i.test(cleaned);
  const native = isNativeAndroidShell();
  const isHttpsPage =
    typeof window !== 'undefined' && window.location.protocol === 'https:' && !native;

  try {
    const parsed = new URL(primary);
    const hasExplicitPort = Boolean(parsed.port);
    const hostname = parsed.hostname;
    const basePath = parsed.pathname.replace(/\/+$/, '');
    const isPort3000 = parsed.port === '3000';
    const isLan = isLocalOrLanHost(hostname);

    if (basePath && basePath !== '/') {
      candidates.add(parsed.origin);
    }

    const addWithScheme = (scheme: 'http:' | 'https:', port?: string) => {
      if (isHttpsPage && scheme === 'http:') return;
      const portSuffix = port ? `:${port}` : '';
      if (basePath && basePath !== '/') {
        candidates.add(`${scheme}//${hostname}${portSuffix}${basePath}`);
      }
      candidates.add(`${scheme}//${hostname}${portSuffix}`);
    };

    // Ohne Port angegeben -> auch Standard-Serverport :3000 prüfen
    if (!hasExplicitPort) {
      addWithScheme(parsed.protocol as 'http:' | 'https:', '3000');
      if (!isLan) {
        addWithScheme('https:', '8443');
      }
    }

    if (!hadExplicitScheme) {
      const altProto = parsed.protocol === 'https:' ? 'http:' : 'https:';
      addWithScheme(altProto, parsed.port || undefined);
      if (!hasExplicitPort) {
        addWithScheme(altProto, '3000');
      }
    } else if (parsed.protocol === 'https:') {
      if (isPort3000 || !hasExplicitPort) {
        addWithScheme('http:', parsed.port || '3000');
      }
    } else if (parsed.protocol === 'http:') {
      addWithScheme('https:', parsed.port || undefined);
      if (!hasExplicitPort) {
        addWithScheme('https:', '3000');
      }
    }
  } catch {
    // Primärkandidat beibehalten
  }

  return Array.from(candidates);
}

export function isMixedContentBlocked(targetBaseUrl: string): boolean {
  if (typeof window === 'undefined' || !targetBaseUrl) return false;
  return (
    window.location.protocol === 'https:' &&
    !isNativeAndroidShell() &&
    /^http:\/\//i.test(targetBaseUrl)
  );
}

export function hasSavedNasBaseUrl(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const stored = window.localStorage.getItem(NAS_BASE_URL_STORAGE_KEY)?.trim() || '';
    if (stored && !(isNativeAndroidShell() && isAiStudioPreviewUrl(stored))) {
      return true;
    }
    if (isNativeAndroidShell()) {
      return Boolean(getAndroidDefaultServerUrl());
    }
    return false;
  } catch {
    return false;
  }
}

export function getNasBaseUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    const stored = window.localStorage.getItem(NAS_BASE_URL_STORAGE_KEY)?.trim() || '';
    if (stored) {
      if (isNativeAndroidShell() && isAiStudioPreviewUrl(stored)) {
        window.localStorage.removeItem(NAS_BASE_URL_STORAGE_KEY);
      } else {
        return normalizeNasBaseUrl(stored);
      }
    }
  } catch {
    // localStorage nicht verfügbar
  }
  return isNativeAndroidShell() ? getAndroidDefaultServerUrl() : '';
}

export function setNasBaseUrl(rawUrl: string): string {
  const normalized = normalizeNasBaseUrl(rawUrl);
  const safeNormalized =
    isNativeAndroidShell() && isAiStudioPreviewUrl(normalized) ? '' : normalized;
  if (typeof window === 'undefined') return safeNormalized;
  try {
    if (!safeNormalized) {
      window.localStorage.removeItem(NAS_BASE_URL_STORAGE_KEY);
    } else {
      window.localStorage.setItem(NAS_BASE_URL_STORAGE_KEY, safeNormalized);
    }
  } catch {
    // Speicherfehler ignorieren
  }
  if (isNativeAndroidShell()) {
    try {
      (window as AndroidBridgeWindow).EntenCenterAndroid?.setSavedServerUrl?.(safeNormalized);
    } catch {
      // Optional
    }
  }
  return safeNormalized;
}

export function diagnoseNativeServerConnection(rawUrl: string): NativeServerDiagnosis | null {
  if (typeof window === 'undefined' || !rawUrl) return null;
  try {
    const raw = (window as AndroidBridgeWindow).EntenCenterAndroid?.diagnoseServerConnection?.(rawUrl);
    if (!raw) return null;
    return JSON.parse(raw) as NativeServerDiagnosis;
  } catch {
    return null;
  }
}

export function getEffectiveNasOrigin(): string {
  const base = getNasBaseUrl();
  if (base) return base;
  if (typeof window !== 'undefined') return window.location.origin;
  return '';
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

const CLIENT_MDNS_HTTP_CANDIDATES = [
  'http://entencenter.local:3000',
  'http://nas.local:3000',
  'http://diskstation.local:3000',
  'http://synology.local:3000',
  'http://qnap.local:3000',
  'http://truenas.local:3000',
];

function inferVendorFromDevice(
  name: string,
  hostname: string,
  services: DiscoveredNasService[]
): DiscoveredNasDevice['vendor'] {
  const lower = `${name} ${hostname} ${services.map((s) => `${s.label} ${s.serviceType}`).join(' ')}`.toLowerCase();
  if (lower.includes('entencenter') || services.some((s) => s.protocol === 'entencenter')) {
    return 'EntenCenter';
  }
  if (lower.includes('synology') || lower.includes('diskstation') || services.some((s) => s.port === '5000' || s.port === '5001')) {
    return 'Synology';
  }
  if (lower.includes('qnap') || lower.includes('qts') || services.some((s) => s.port === '8080')) {
    return 'QNAP';
  }
  if (lower.includes('truenas') || lower.includes('freenas')) return 'TrueNAS';
  if (lower.includes('unraid') || lower.includes('tower')) return 'Unraid';
  if (lower.includes('openmediavault') || lower.includes('omv')) return 'OpenMediaVault';
  if (lower.includes('fritz') || lower.includes('avm') || services.some((s) => s.protocol === 'fritz_upnp')) {
    return 'FRITZ!Box';
  }
  return 'Standard NAS';
}

function normalizeAndroidDiscoveredDevices(rawList: unknown): DiscoveredNasDevice[] {
  if (!Array.isArray(rawList)) return [];
  const nowIso = new Date().toISOString();
  const mapped: DiscoveredNasDevice[] = [];

  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const ip = typeof obj.ip === 'string' ? obj.ip.trim() : '';
    if (!ip) continue;

    const servicesRaw = Array.isArray(obj.services) ? obj.services : [];
    const services: DiscoveredNasService[] = [];
    for (const svc of servicesRaw) {
      if (!svc || typeof svc !== 'object') continue;
      const s = svc as Record<string, unknown>;
      const proto = typeof s.protocol === 'string' ? s.protocol : 'smb';
      const port = typeof s.port === 'string' ? s.port : '445';
      services.push({
        protocol: proto as DiscoveredNasService['protocol'],
        serviceType: typeof s.serviceType === 'string' ? s.serviceType : '_smb._tcp.',
        port,
        label: typeof s.label === 'string' ? s.label : proto.toUpperCase(),
        scheme: s.scheme === 'https' || s.scheme === 'http' ? s.scheme : undefined,
        path: typeof s.path === 'string' ? s.path : '/Medien',
      });
    }

    const methodsRaw = Array.isArray(obj.discoveryMethods) ? obj.discoveryMethods : ['android_nsd'];
    const discoveryMethods = methodsRaw.filter(
      (m): m is NetworkDiscoveryMethod =>
        m === 'mdns' || m === 'ssdp' || m === 'port_probe' || m === 'android_nsd'
    );

    const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : `NAS (${ip})`;
    const hostname =
      typeof obj.hostname === 'string' && obj.hostname.trim() ? obj.hostname.trim() : ip;
    const vendor = inferVendorFromDevice(name, hostname, services);
    const primarySvc = services.find((s) => s.protocol !== 'entencenter') ?? services[0];
    const isEnten =
      Boolean(obj.isEntenCenterServer) || services.some((s) => s.protocol === 'entencenter');
    const entenSvc = services.find((s) => s.protocol === 'entencenter');
    const suggestedProtocol: NasProtocolId =
      primarySvc && primarySvc.protocol !== 'entencenter'
        ? primarySvc.protocol
        : vendor === 'FRITZ!Box'
          ? 'fritz_upnp'
          : 'smb';

    mapped.push({
      id: typeof obj.id === 'string' ? obj.id : `nas-${ip}`,
      name,
      hostname,
      ip,
      port: entenSvc?.port || primarySvc?.port || (typeof obj.port === 'string' ? obj.port : '445'),
      baseUrl:
        typeof obj.baseUrl === 'string' && obj.baseUrl.trim()
          ? obj.baseUrl.trim()
          : isEnten
            ? `http://${ip}:${entenSvc?.port || '3000'}`
            : undefined,
      isEntenCenterServer: isEnten,
      vendor,
      suggestedProtocol,
      suggestedShareOrPath: primarySvc?.path || '/Medien',
      services,
      discoveryMethods: discoveryMethods.length > 0 ? discoveryMethods : ['android_nsd'],
      sameSubnet: obj.sameSubnet !== false,
      discoveredAt: nowIso,
    });
  }

  return mapped;
}

async function runAndroidBridgeDiscovery(): Promise<DiscoveredNasDevice[]> {
  if (typeof window === 'undefined') return [];
  const bridge = (window as AndroidBridgeWindow).EntenCenterAndroid;
  if (!bridge?.startLocalNetworkScan || !bridge?.getLocalNetworkScanResult) return [];

  try {
    bridge.startLocalNetworkScan();
  } catch {
    return [];
  }

  const deadline = Date.now() + 3400;
  while (Date.now() < deadline) {
    await new Promise((resolve) => window.setTimeout(resolve, 250));
    try {
      const raw = bridge.getLocalNetworkScanResult();
      if (!raw) continue;
      const parsed = JSON.parse(raw) as { scanning?: boolean; devices?: unknown };
      if (parsed && parsed.scanning === false) {
        return normalizeAndroidDiscoveredDevices(parsed.devices);
      }
    } catch {
      return [];
    }
  }

  try {
    const fallbackRaw = bridge.getLocalNetworkScanResult();
    const parsed = JSON.parse(fallbackRaw) as { devices?: unknown };
    return normalizeAndroidDiscoveredDevices(parsed?.devices);
  } catch {
    return [];
  }
}

async function probeClientLocalMdnsUrls(): Promise<DiscoveredNasDevice[]> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return [];
  const canProbeHttp = window.location.protocol !== 'https:' || isNativeAndroidShell();
  if (!canProbeHttp) return [];

  const found: DiscoveredNasDevice[] = [];
  await Promise.all(
    CLIENT_MDNS_HTTP_CANDIDATES.map(async (baseUrl) => {
      try {
        const res = await fetch(`${baseUrl}/api/nas/auth/bootstrap`, {
          method: 'GET',
          signal: AbortSignal.timeout(700),
        });
        if (!res.ok) return;
        const data = (await res.json()) as { hasUsers?: unknown };
        if (typeof data?.hasUsers !== 'boolean') return;
        const parsed = new URL(baseUrl);
        found.push({
          id: `nas-${parsed.hostname}`,
          name: `EntenCenter (${parsed.hostname})`,
          hostname: parsed.hostname,
          ip: parsed.hostname,
          port: parsed.port || '3000',
          baseUrl,
          isEntenCenterServer: true,
          vendor: 'EntenCenter',
          suggestedProtocol: 'smb',
          suggestedShareOrPath: '/Medien',
          services: [
            {
              protocol: 'entencenter',
              serviceType: '_entencenter._tcp.local',
              port: parsed.port || '3000',
              label: 'EntenCenter Server',
              scheme: 'http',
              path: '/',
            },
          ],
          discoveryMethods: ['mdns'],
          sameSubnet: true,
          discoveredAt: new Date().toISOString(),
        });
      } catch {
        // Host nicht im lokalen Netzwerk vorhanden
      }
    })
  );
  return found;
}

export async function discoverLocalNasDevices(
  options: {
    baseUrl?: string;
    includeSubnetProbe?: boolean;
  } = {}
): Promise<NetworkNasDiscoveryResponse> {
  const startedAt = Date.now();
  const effectiveBase =
    options.baseUrl !== undefined ? normalizeNasBaseUrl(options.baseUrl) : getNasBaseUrl();
  const includeSubnetProbe = options.includeSubnetProbe ?? true;

  const serverScanPromise = (async (): Promise<NetworkNasDiscoveryResponse | null> => {
    try {
      const query = includeSubnetProbe ? '?subnetProbe=1' : '?subnetProbe=0';
      const endpoint = effectiveBase
        ? `${effectiveBase}/api/nas/discovery/scan${query}`
        : resolveNasUrl(`/api/nas/discovery/scan${query}`);
      const res = await fetch(endpoint, {
        method: 'GET',
        signal: AbortSignal.timeout(4500),
      });
      if (!res.ok) return null;
      return (await res.json()) as NetworkNasDiscoveryResponse;
    } catch {
      return null;
    }
  })();

  const [androidDevices, serverScan, clientMdnsDevices] = await Promise.all([
    runAndroidBridgeDiscovery(),
    serverScanPromise,
    probeClientLocalMdnsUrls(),
  ]);

  const byKey = new Map<string, DiscoveredNasDevice>();
  const methodsUsed = new Set<NetworkDiscoveryMethod>(serverScan?.methodsUsed ?? []);
  if (androidDevices.length > 0) methodsUsed.add('android_nsd');
  if (clientMdnsDevices.length > 0) methodsUsed.add('mdns');

  const mergeDevice = (incoming: DiscoveredNasDevice) => {
    const key = incoming.ip || incoming.hostname;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, {
        ...incoming,
        services: [...incoming.services],
        discoveryMethods: [...incoming.discoveryMethods],
      });
      return;
    }

    for (const m of incoming.discoveryMethods) {
      if (!existing.discoveryMethods.includes(m)) {
        existing.discoveryMethods.push(m);
      }
    }
    for (const svc of incoming.services) {
      if (!existing.services.some((s) => s.protocol === svc.protocol && s.port === svc.port)) {
        existing.services.push(svc);
      }
    }
    if (incoming.hostname && incoming.hostname.endsWith('.local') && !existing.hostname.endsWith('.local')) {
      existing.hostname = incoming.hostname;
    }
    if (incoming.name && !incoming.name.startsWith('Heim-NAS (') && existing.name.startsWith('Heim-NAS (')) {
      existing.name = incoming.name;
    }
    if (incoming.isEntenCenterServer && !existing.isEntenCenterServer) {
      existing.isEntenCenterServer = true;
      existing.baseUrl = incoming.baseUrl || existing.baseUrl;
    }
    if (existing.vendor === 'Standard NAS' && incoming.vendor !== 'Standard NAS') {
      existing.vendor = incoming.vendor;
    }
    existing.sameSubnet = existing.sameSubnet || incoming.sameSubnet;
  };

  for (const dev of [...androidDevices, ...(serverScan?.devices ?? []), ...clientMdnsDevices]) {
    mergeDevice(dev);
  }

  const devices = Array.from(byKey.values());
  devices.sort((a, b) => {
    if (a.isEntenCenterServer !== b.isEntenCenterServer) return a.isEntenCenterServer ? -1 : 1;
    if (a.sameSubnet !== b.sameSubnet) return a.sameSubnet ? -1 : 1;
    const aMdns = a.discoveryMethods.includes('mdns') || a.discoveryMethods.includes('android_nsd');
    const bMdns = b.discoveryMethods.includes('mdns') || b.discoveryMethods.includes('android_nsd');
    if (aMdns !== bMdns) return aMdns ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  const durationMs = Date.now() - startedAt;
  const entenCount = devices.filter((d) => d.isEntenCenterServer).length;
  const summary =
    devices.length === 0
      ? 'Keine NAS-Geräte im lokalen Netzwerk gefunden. Prüfe WLAN/LAN oder stelle sicher, dass mDNS/Bonjour auf dem NAS aktiv ist.'
      : `${devices.length} Gerät${devices.length === 1 ? '' : 'e'} im Heimnetz gefunden${
          entenCount > 0 ? ` (${entenCount} EntenCenter-Server)` : ''
        }.`;

  return {
    devices,
    localSubnets: serverScan?.localSubnets ?? [],
    methodsUsed: Array.from(methodsUsed),
    durationMs,
    scannedAt: new Date().toISOString(),
    summary,
  };
}

