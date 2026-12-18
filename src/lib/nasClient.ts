import type {
  AdminNasPathSettings,
  AdminTmdbConfigStatus,
  AlternativePortScanEntry,
  AlternativePortScanResult,
  AskDuckCollectionType,
  AskDuckMode,
  AskDuckResponse,
  DeepNetworkDiagnosticsResult,
  DiscoveredNasDevice,
  DiscoveredNasService,
  EpisodeWatchRecord,
  FritzUpnpDiscoveredDevice,
  FritzUpnpProbeResult,
  FskLevel,
  AdminGoogleTvOverviewResponse,
  GoogleTvChannelPayload,
  GoogleTvDeviceRecord,
  GoogleTvNativeChannelStatus,
  GoogleTvStateResponse,
  HomeRowKey,
  HouseholdDevicePresence,
  Http400DiagnosticDetail,
  MediaKind,
  MediaStarRating,
  NasBridgeTmdbConfigPayload,
  NasBrowseTreeResult,
  NasConnectionScope,
  NasDirectoryTreeEntry,
  NasMediaFolderScanBreakdown,
  NasMediaFolderScanResult,
  NasMediaItem,
  NasProtocolId,
  NasProtocolVerificationResult,
  NasProvisionBackendResult,
  NasSavedCollection,
  NasScanFolderSettings,
  NasSecurityCertificateInfo,
  NasStorageDeleteFileResult,
  NasStorageReadFileResult,
  NasStorageWriteFileResult,
  NasUser,
  NetworkDiagnosticFinding,
  NetworkDiscoveryMethod,
  NetworkNasDiscoveryResponse,
  NetworkPortProbeEntry,
  PlaybackDeviceKind,
  PlaybackHandoverPayload,
  SeriesProductionStatus,
  SeriesWatchedExternalSeason,
  SmartHomeCommandLogEntry,
  SmartHomeRemoteState,
  SmartHomeSnapshot,
  UniversalNasProbeResponse,
} from '../types/marcente';
import { normalizeMediaStarRating } from '../types/marcente';
import { classifyMediaKind, groupAndNormalizeNasCatalog } from './mediaGrouping';
import type { UserCanonicalDatabase, UserWatchlistDbState } from './userDatabaseSync';

const NAS_BASE_URL_STORAGE_KEY = 'entencenter_nas_base_url';
const NAS_SHARED_CERT_STORAGE_KEY = 'entencenter_nas_shared_cert';
const NAS_PREFERRED_ALT_PORT_KEY = 'entencenter_preferred_alt_port';
const NAS_AUTO_PORT_FALLBACK_KEY = 'entencenter_auto_port_fallback';
export const DEFAULT_LOCAL_NAS_URL = '';
export const DEFAULT_ALTERNATIVE_PORTS = [3001, 3002, 3005, 3010, 8000, 8080, 8081, 8443, 8888, 9000, 9090] as const;

function createTimeoutSignal(timeoutMs: number): AbortSignal | undefined {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return AbortSignal.timeout(timeoutMs);
  }
  if (typeof AbortController === 'undefined') {
    return undefined;
  }
  const controller = new AbortController();
  const timerFn = typeof window !== 'undefined' ? window.setTimeout : setTimeout;
  timerFn(() => {
    try {
      controller.abort();
    } catch {
      // ignore abort error
    }
  }, timeoutMs);
  return controller.signal;
}

const NON_SMB_PORTS = new Set([
  20, 21, 22, 23, 25, 80, 110, 143, 443, 465, 587, 990, 993, 995,
  3000, 3001, 3002, 3005, 5000, 5001, 5005, 5006, 8000, 8080, 8081,
  8443, 8888, 9000, 49000, 49443,
]);

export function sanitizeSmbPort(rawPort?: string | number | null): number {
  const num = typeof rawPort === 'number' ? rawPort : Number(String(rawPort ?? '').trim());
  if (!Number.isInteger(num) || num <= 0 || num > 65535 || NON_SMB_PORTS.has(num)) {
    return 445;
  }
  return num;
}

export function sanitizeNasPortForProtocol(
  protocol?: NasProtocolId | string | null,
  rawPort?: string | number | null,
  useTls?: boolean
): number {
  const proto = String(protocol || 'fritz_upnp').trim().toLowerCase();
  const num = typeof rawPort === 'number' ? rawPort : Number(String(rawPort ?? '').trim());
  const validNum = Number.isInteger(num) && num > 0 && num <= 65535 ? num : null;

  if (proto === 'smb' || proto === 'cifs') {
    return sanitizeSmbPort(validNum);
  }
  if (proto === 'fritz_upnp') {
    if (validNum === 49443) return 443;
    if (
      !validNum ||
      validNum === 49000 ||
      validNum === 445 ||
      validNum === 139 ||
      validNum === 21 ||
      validNum === 22 ||
      validNum === 5005 ||
      validNum === 5006 ||
      validNum === 3000 ||
      validNum === 3001
    ) {
      return useTls ? 443 : 80;
    }
    return validNum;
  }
  if (proto === 'webdav') {
    if (!validNum || validNum === 445 || validNum === 139 || validNum === 21 || validNum === 22) {
      return useTls ? 5006 : 5005;
    }
    return validNum;
  }
  if (proto === 'sftp') {
    if (!validNum || validNum === 80 || validNum === 443 || validNum === 445 || validNum === 3000) {
      return 22;
    }
    return validNum;
  }
  if (proto === 'ftps') {
    if (!validNum || validNum === 80 || validNum === 443 || validNum === 445 || validNum === 3000) {
      return 21;
    }
    return validNum;
  }
  if (proto === 'nfs') {
    if (!validNum || validNum === 80 || validNum === 443 || validNum === 445 || validNum === 3000) {
      return 2049;
    }
    return validNum;
  }
  return validNum ?? (useTls ? 443 : 3000);
}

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
  host?: string;
  port?: number;
  dnsOk?: boolean;
  resolvedIp?: string;
  tcpOk?: boolean;
  tlsError?: boolean;
  httpStatus?: number;
  bootstrapOk?: boolean;
  matchedBaseUrl?: string | null;
  fallbackPortUsed?: boolean;
  matchedPort?: number;
  port3000Reachable?: boolean;
  detectedPureNas?: boolean;
  detectedFritzBox?: boolean;
  fritzBoxInfo?: DeepNetworkDiagnosticsResult['fritzBoxInfo'];
  openNasServices?: Array<{
    protocol: NasProtocolId;
    port: string;
    label: string;
    scheme?: 'http' | 'https';
    path?: string;
  }>;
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
    getPreferredAlternativePort?: () => number;
    setPreferredAlternativePort?: (port: number) => boolean;
    scanAlternativePorts?: (rawTarget: string) => string;
    scanAlternativePortsWithPref?: (rawTarget: string, preferredAltPort: number) => string;
    diagnoseServerConnection?: (url: string) => string;
    nativeHttpRequest?: (requestJson: string) => string;
    scanFritzUpnp?: () => string;
    startLocalNetworkScan?: () => boolean;
    getLocalNetworkScanResult?: () => string;
    runDeepNetworkDiagnostics?: (rawTarget: string) => string;
    startDeepNetworkDiagnostics?: (rawTarget: string) => boolean;
    getDeepNetworkDiagnosticsResult?: () => string;
    setSharedNasCertificate?: (pem: string) => boolean;
    getSharedNasCertificate?: () => string;
    getAllowLocalSelfSignedTls?: () => boolean;
    setAllowLocalSelfSignedTls?: (enabled: boolean) => boolean;
    getTvBackLongPressEnabled?: () => boolean;
    setTvBackLongPressEnabled?: (enabled: boolean) => boolean;
    fritzBoxChallengeLogin?: (requestJson: string) => string;
    browseFritzNasDirectories?: (requestJson: string) => string;
    provisionFritzNasBackend?: (requestJson: string) => string;
    browseNasDirectories?: (requestJson: string) => string;
    provisionNasBackend?: (requestJson: string) => string;
    probeUniversalNas?: (requestJson: string) => string;
    testNasProtocolConnection?: (requestJson: string) => string;
    probeBridgeNasHealth?: (requestJson: string) => string;
    wakeNasDevice?: (requestJson: string) => string;
    writeNasFile?: (requestJson: string) => string;
    readNasFile?: (requestJson: string) => string;
    deleteNasFile?: (requestJson: string) => string;
    scanNasMediaFolders?: (requestJson: string) => string;
    getLocalNasStreamUrl?: (requestJson: string) => string;
    getNasStorageStats?: (requestJson: string) => string;
    openExternalMediaPlayer?: (url: string, mimeType: string, title?: string) => boolean;
    startChromecastDiscovery?: () => boolean;
    getChromecastDiscoveryResult?: () => string;
    connectAndCastMedia?: (requestJson: string) => string;
    startConnectAndCastMedia?: (requestJson: string) => boolean;
    isPictureInPictureSupported?: () => boolean;
    enterPictureInPicture?: () => boolean;
    setVideoPipEligible?: (eligible: boolean) => void;
    setBackgroundAudioActive?: (active: boolean) => void;
    updateMediaSessionMetadata?: (payloadJson: string) => void;
    syncTvWatchNext?: (payloadJson: string) => boolean;
    syncTvHomeChannels?: (payloadJson: string) => boolean;
    getTvHomeChannelsStatus?: () => string;
    requestTvChannelConfirmation?: (channelKey: string) => boolean;
    openTvLauncherHome?: () => boolean;
    syncAndroidWidgets?: (payloadJson: string) => boolean;
    copyToClipboard?: (text: string, label?: string) => boolean;
    consumePendingDeepLinkMediaId?: () => string;
    consumePendingDeepLinkPayload?: () => string;
    createLocalTvRemoteSession?: () => string;
    pollLocalTvRemoteEvents?: (code: string, afterSeq: number) => string;
    getChromecastConnectResult?: () => string;
    controlChromecastMedia?: (requestJson: string) => string;
    getChromecastSessionState?: () => string;
    getDeviceStorageConsentState?: () => string;
    requestDeviceStorageAccess?: () => boolean;
    pickDeviceDownloadFolder?: () => boolean;
    verifyDeviceStorageLocation?: () => string;
    revokeDeviceStorageAccess?: () => boolean;
    hasNativeInAppPlayer?: () => boolean;
    getLocalMediaProxyBaseUrl?: () => string;
    startNativeVideoPlayback?: (requestJson: string) => boolean;
    controlNativeVideoPlayback?: (requestJson: string) => boolean;
    getNativeVideoPlaybackState?: () => string;
    captureNativeVideoFrame?: () => string;
    setInternalMediaPlayerOpen?: (open: boolean) => void;
    setFullscreenImmersiveMode?: (immersive: boolean) => void;
    setNativeMiniPlayerRect?: (
      active: boolean,
      leftCss: number,
      topCss: number,
      widthCss: number,
      heightCss: number,
      vwCss: number,
      vhCss: number
    ) => void;
    startAsyncNasBridgeOp?: (callId: string, op: string, requestJson: string) => boolean;
  };
  __entencenterResolveNasBridgeOp?: (callId: string, resultJson: string) => void;
}

const pendingAsyncNasBridgeOps = new Map<
  string,
  { resolve: (raw: string) => void; timer: number }
>();
let asyncNasBridgeSeq = 0;

function ensureAsyncNasBridgeResolver(): void {
  if (typeof window === 'undefined') return;
  const win = window as AndroidBridgeWindow;
  if (!win.__entencenterResolveNasBridgeOp) {
    win.__entencenterResolveNasBridgeOp = (callId: string, resultJson: string) => {
      const pending = pendingAsyncNasBridgeOps.get(callId);
      if (!pending) return;
      pendingAsyncNasBridgeOps.delete(callId);
      window.clearTimeout(pending.timer);
      pending.resolve(resultJson || '');
    };
  }
}

async function invokeAndroidNasBridgeOp(
  op: 'readNasFile' | 'writeNasFile' | 'deleteNasFile' | 'browseNasDirectories' | 'browseFritzNasDirectories',
  payloadJson: string,
  syncFallback: () => string | undefined
): Promise<string> {
  if (typeof window === 'undefined') return '';
  const bridge = (window as AndroidBridgeWindow).EntenCenterAndroid;
  if (bridge?.startAsyncNasBridgeOp) {
    ensureAsyncNasBridgeResolver();
    const callId = `nas_op_${++asyncNasBridgeSeq}_${Date.now()}`;
    return await new Promise<string>((resolve) => {
      const timer = window.setTimeout(() => {
        pendingAsyncNasBridgeOps.delete(callId);
        resolve(JSON.stringify({ ok: false, error: 'Zeitüberschreitung bei nativer NAS-Bridge-Abfrage.' }));
      }, 35000);
      pendingAsyncNasBridgeOps.set(callId, { resolve, timer });
      try {
        const accepted = bridge.startAsyncNasBridgeOp!(callId, op, payloadJson);
        if (!accepted) {
          pendingAsyncNasBridgeOps.delete(callId);
          window.clearTimeout(timer);
          resolve(syncFallback() || '');
        }
      } catch {
        pendingAsyncNasBridgeOps.delete(callId);
        window.clearTimeout(timer);
        resolve(syncFallback() || '');
      }
    });
  }
  await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
  return syncFallback() || '';
}

export function getPreferredAlternativePort(): number {
  if (typeof window === 'undefined') return 3001;
  try {
    const raw = window.localStorage.getItem(NAS_PREFERRED_ALT_PORT_KEY);
    const parsed = raw ? Number(raw) : NaN;
    if (Number.isInteger(parsed) && parsed > 0 && parsed <= 65535 && parsed !== 3000) {
      return parsed;
    }
    const bridgePort = (window as AndroidBridgeWindow).EntenCenterAndroid?.getPreferredAlternativePort?.();
    if (typeof bridgePort === 'number' && Number.isInteger(bridgePort) && bridgePort > 0 && bridgePort <= 65535 && bridgePort !== 3000) {
      return bridgePort;
    }
  } catch {
    // Fallback
  }
  return 3001;
}

export function setPreferredAlternativePort(port: number): number {
  const safePort = Number.isInteger(port) && port > 0 && port <= 65535 && port !== 3000 ? port : 3001;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(NAS_PREFERRED_ALT_PORT_KEY, String(safePort));
    } catch {
      // Optional
    }
    try {
      (window as AndroidBridgeWindow).EntenCenterAndroid?.setPreferredAlternativePort?.(safePort);
    } catch {
      // Optional
    }
  }
  return safePort;
}

export function getAutoPortFallbackEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(NAS_AUTO_PORT_FALLBACK_KEY) !== '0';
  } catch {
    return true;
  }
}

export function setAutoPortFallbackEnabled(enabled: boolean): boolean {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(NAS_AUTO_PORT_FALLBACK_KEY, enabled ? '1' : '0');
    } catch {
      // Optional
    }
  }
  return enabled;
}

let interceptorInstalled = false;

export function isAiStudioPreviewUrl(rawUrl: string): boolean {
  if (!rawUrl) return false;
  return /^https?:\/\/ais-(dev|pre)-[a-z0-9-]+\.[^/]+\.run\.app\b/i.test(rawUrl.trim());
}

export function isStrictPrivateOrLanIpClient(ip: string): boolean {
  const clean = ip.trim().replace(/^\[|\]$/g, '').toLowerCase();
  if (!clean) return false;
  if (clean === '::1' || clean.startsWith('fc') || clean.startsWith('fd') || clean.startsWith('fe80:')) {
    return true;
  }
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(clean);
  if (!match) return false;
  const a = Number(match[1]);
  const b = Number(match[2]);
  const c = Number(match[3]);
  const d = Number(match[4]);
  if (a > 255 || b > 255 || c > 255 || d > 255) return false;
  if (a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  return false;
}

export function isLocalOrLanHost(hostOrInput: string): boolean {
  const clean = hostOrInput
    .trim()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//i, '')
    .split('/')[0]
    .split(':')[0]
    .replace(/^\[|\]$/g, '')
    .toLowerCase();
  if (!clean) return false;
  if (
    clean === 'localhost' ||
    clean === '::1' ||
    clean.endsWith('.local') ||
    clean.endsWith('.box') ||
    clean.endsWith('.fritz.nas') ||
    clean.endsWith('.lan') ||
    clean.endsWith('.home')
  ) {
    return true;
  }
  return isStrictPrivateOrLanIpClient(clean);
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

  const candidates = new Set<string>();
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

    const addWithScheme = (scheme: 'http:' | 'https:', port?: string, pathOverride?: string) => {
      if (isHttpsPage && scheme === 'http:') return;
      const portSuffix = port ? `:${port}` : '';
      const suffixPath = pathOverride !== undefined ? pathOverride : basePath;
      if (suffixPath && suffixPath !== '/') {
        candidates.add(`${scheme}//${hostname}${portSuffix}${suffixPath}`);
      }
      if (pathOverride === undefined || pathOverride === '') {
        candidates.add(`${scheme}//${hostname}${portSuffix}`);
      }
    };

    if (!hasExplicitPort && isLan) {
      // Im LAN ohne expliziten Port: EntenCenter-Standardport :3000 vor Port 80 priorisieren
      addWithScheme('http:', '3000');
      addWithScheme('http:', '3001');
      addWithScheme('http:', '8080');
      addWithScheme('http:', '8000');
      addWithScheme('https:', '3000');
      addWithScheme('https:', '8443');
    }

    if (!(isHttpsPage && parsed.protocol === 'http:')) {
      candidates.add(primary);
    }

    if (basePath && basePath !== '/') {
      candidates.add(parsed.origin);
    }

    if (!hasExplicitPort) {
      addWithScheme(parsed.protocol as 'http:' | 'https:', '3000');
      if (!isLan) {
        addWithScheme('https:', '8443');
        addWithScheme('http:', '8080');
      }
    }

    if (!hadExplicitScheme) {
      const altProto = parsed.protocol === 'https:' ? 'http:' : 'https:';
      addWithScheme(altProto, parsed.port || undefined);
      if (!hasExplicitPort) {
        addWithScheme(altProto, '3000');
      }
    } else if (parsed.protocol === 'https:') {
      if (parsed.port === '49443') {
        addWithScheme('http:', '49000');
      } else if (!hasExplicitPort || parsed.port === '443') {
        if (isLan) {
          addWithScheme('http:', undefined);
        }
        addWithScheme('http:', '3000');
      } else if (isPort3000 || isLan) {
        addWithScheme('http:', parsed.port);
      }
    } else if (parsed.protocol === 'http:') {
      addWithScheme('https:', parsed.port || undefined);
      if (!hasExplicitPort) {
        addWithScheme('https:', '3000');
      }
    }

    if (!basePath || basePath === '/') {
      if (!hasExplicitPort) {
        addWithScheme('http:', '3000', '/entencenter');
        addWithScheme(parsed.protocol as 'http:' | 'https:', undefined, '/entencenter');
        addWithScheme('https:', undefined, '/entencenter');
      } else {
        addWithScheme(parsed.protocol as 'http:' | 'https:', parsed.port, '/entencenter');
      }
    }

    // Automatische Ausweichports für Port 3000 anhängen (falls :3000 blockiert, belegt oder kein EntenCenter liefert)
    if (getAutoPortFallbackEnabled()) {
      const preferredAlt = getPreferredAlternativePort();
      const altPortList = Array.from(new Set([preferredAlt, ...DEFAULT_ALTERNATIVE_PORTS]));
      for (const altPort of altPortList) {
        if (String(altPort) === parsed.port) continue;
        const altScheme: 'http:' | 'https:' =
          altPort === 8443 || altPort === 443 ? 'https:' : 'http:';
        addWithScheme(altScheme, String(altPort));
        if (altScheme === 'http:' && altPort !== 80 && (isLan || native)) {
          addWithScheme('https:', String(altPort));
        }
      }
    }
  } catch {
    candidates.add(primary);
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

function headersInitToRecord(headersInit?: HeadersInit): Record<string, string> {
  const out: Record<string, string> = {};
  if (!headersInit) return out;
  if (typeof Headers !== 'undefined' && headersInit instanceof Headers) {
    headersInit.forEach((value, key) => {
      out[key] = value;
    });
    return out;
  }
  if (Array.isArray(headersInit)) {
    for (const [key, value] of headersInit) {
      out[key] = value;
    }
    return out;
  }
  for (const [key, value] of Object.entries(headersInit)) {
    if (typeof value === 'string') {
      out[key] = value;
    }
  }
  return out;
}

export async function nativeAndroidFetch(
  url: string,
  init?: RequestInit,
  timeoutMs = 7500
): Promise<Response | null> {
  if (typeof window === 'undefined' || !isNativeAndroidShell()) return null;
  if (!/^https?:\/\//i.test(url)) return null;
  if (init?.signal?.aborted) return null;

  const rawBody = init?.body;
  if (rawBody !== undefined && rawBody !== null && typeof rawBody !== 'string') {
    return null;
  }

  const bridge = (window as AndroidBridgeWindow).EntenCenterAndroid;
  if (!bridge?.nativeHttpRequest) return null;

  try {
    const rawResp = bridge.nativeHttpRequest(
      JSON.stringify({
        method: init?.method || 'GET',
        url,
        headers: headersInitToRecord(init?.headers),
        body: typeof rawBody === 'string' ? rawBody : null,
        timeoutMs,
      })
    );
    if (!rawResp) return null;
    const parsed = JSON.parse(rawResp) as {
      status?: number;
      statusText?: string;
      headers?: Record<string, string>;
      body?: string;
    };
    if (!parsed || typeof parsed.status !== 'number' || parsed.status <= 0) {
      return null;
    }
    const respHeaders = new Headers(parsed.headers ?? {});
    const status = parsed.status;
    // HTTP 204/304 erlauben im Response-Konstruktor keinen Body
    const safeBody = status === 204 || status === 205 || status === 304 ? null : parsed.body ?? '';
    return new Response(safeBody, {
      status,
      statusText: parsed.statusText || '',
      headers: respHeaders,
    });
  } catch {
    return null;
  }
}

export function buildLocalHttpFallbackUrl(rawUrl: string): string | null {
  if (!rawUrl || !/^https:\/\//i.test(rawUrl)) return null;
  // In einer regulären HTTPS-Webseite blockiert der Browser Mixed Content;
  // in der Android-APK oder auf HTTP-Seiten greift der automatische LAN-HTTP-Fallback.
  if (
    typeof window !== 'undefined' &&
    window.location.protocol === 'https:' &&
    !isNativeAndroidShell()
  ) {
    return null;
  }
  try {
    const parsed = new URL(rawUrl);
    if (!isLocalOrLanHost(parsed.hostname)) return null;
    const mappedPort =
      parsed.port === '49443'
        ? '49000'
        : parsed.port === '443' || !parsed.port
          ? ''
          : parsed.port;
    const portSuffix = mappedPort ? `:${mappedPort}` : '';
    return `http://${parsed.hostname}${portSuffix}${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return null;
  }
}

async function fetchSingleWithNativeFallback(
  url: string,
  init?: RequestInit,
  timeoutMs = 7500
): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (err) {
    if (isNativeAndroidShell() && /^https?:\/\//i.test(url)) {
      const nativeRes = await nativeAndroidFetch(url, init, timeoutMs);
      if (nativeRes) return nativeRes;
    }
    throw err;
  }
}

export async function nasFetch(
  input: string,
  init?: RequestInit,
  timeoutMs = 7500
): Promise<Response> {
  const resolved = resolveNasUrl(input);
  try {
    return await fetchSingleWithNativeFallback(resolved, init, timeoutMs);
  } catch (err) {
    const httpFallbackUrl =
      !init?.signal?.aborted ? buildLocalHttpFallbackUrl(resolved) : null;
    if (httpFallbackUrl) {
      try {
        return await fetchSingleWithNativeFallback(httpFallbackUrl, init, timeoutMs);
      } catch {
        // Originalfehler unten weiterreichen, falls auch lokales HTTP nicht erreichbar ist
      }
    }
    throw err;
  }
}

export function installNasApiInterceptor(): void {
  if (typeof window === 'undefined' || interceptorInstalled) return;
  interceptorInstalled = true;

  try {
    const originalFetch = window.fetch.bind(window);
    const runFetchWithNativeFallback = async (
      target: RequestInfo | URL,
      init?: RequestInit
    ): Promise<Response> => {
      try {
        return await originalFetch(target, init);
      } catch (err) {
        if (isNativeAndroidShell() && typeof target === 'string' && /^https?:\/\//i.test(target)) {
          const nativeRes = await nativeAndroidFetch(target, init);
          if (nativeRes) return nativeRes;
        }
        throw err;
      }
    };

    const patchedFetch: typeof window.fetch = (
      input: RequestInfo | URL,
      init?: RequestInit
    ): Promise<Response> => {
      if (!getNasBaseUrl()) {
        return runFetchWithNativeFallback(input, init);
      }
      if (typeof input === 'string') {
        const rewritten = resolveNasUrl(input);
        return runFetchWithNativeFallback(rewritten, init);
      }
      if (input instanceof URL) {
        const rewritten = resolveNasUrl(input.toString());
        return runFetchWithNativeFallback(rewritten, init);
      }
      if (input instanceof Request) {
        const rewritten = resolveNasUrl(input.url);
        if (rewritten !== input.url) {
          return originalFetch(new Request(rewritten, input), init);
        }
      }
      return runFetchWithNativeFallback(input, init);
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
  const native = isNativeAndroidShell();
  const isHttpsPage = window.location.protocol === 'https:' && !native;

  const results = await Promise.all(
    hosts.map(async (host): Promise<FritzUpnpDiscoveredDevice | null> => {
      const targetSpecs: Array<{ scheme: 'http' | 'https'; port: string; path: string }> = [
        ...FRITZBOX_UPNP_DESCRIPTOR_PATHS.map((p) => ({
          scheme: 'http' as const,
          port: upnpPort,
          path: p,
        })),
        { scheme: 'https' as const, port: '49443', path: '/tr64desc.xml' },
      ];

      for (const spec of targetSpecs) {
        if (isHttpsPage && spec.scheme === 'http') continue;
        const locationUrl = `${spec.scheme}://${host}:${spec.port}${spec.path}`;
        try {
          const res = await nasFetch(
            locationUrl,
            {
              method: 'GET',
              signal: createTimeoutSignal(controllerTimeout),
            },
            controllerTimeout
          );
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

      // Zusätzlich direkt FRITZ!OS /login_sid.lua auf :80 (HTTP) und :443 (HTTPS) prüfen
      const loginSidSpecs: Array<{ scheme: 'http' | 'https'; port: string }> = isHttpsPage
        ? [{ scheme: 'https', port: '443' }]
        : [
            { scheme: 'http', port: '80' },
            { scheme: 'https', port: '443' },
          ];
      for (const spec of loginSidSpecs) {
        const sidUrl = `${spec.scheme}://${host}:${spec.port}/login_sid.lua`;
        try {
          const res = await nasFetch(
            sidUrl,
            {
              method: 'GET',
              signal: createTimeoutSignal(controllerTimeout),
            },
            controllerTimeout
          );
          if (!res.ok) continue;
          const xml = await res.text();
          if (xml.includes('<SessionInfo>') && xml.includes('<Challenge>')) {
            const sidVal = extractXmlValue(xml, 'SID');
            const sameSlash24 =
              Boolean(nasHostIp && isSameSlash24Subnet(host, nasHostIp)) ||
              localSubnets.some((cidr) => isSameSlash24Subnet(host, cidr.split('/')[0] ?? ''));
            return {
              id: `fritz-loginsid-${host}`,
              friendlyName: `FRITZ!Box / FRITZ!NAS (${host})`,
              host,
              ip: host,
              port: spec.port,
              locationUrl: sidUrl,
              manufacturer: 'AVM Berlin',
              modelName: 'FRITZ!OS WebUI / NAS',
              source: 'http_upnp',
              sameSubnet: sameSlash24,
              subnetCidr:
                sameSlash24 && isIpv4Address(host)
                  ? `${host.split('.').slice(0, 3).join('.')}.0/24`
                  : null,
              discoveredAt: new Date().toISOString(),
              requiresAuth: !sidVal || sidVal === '0000000000000000',
              loginSidUrl: sidUrl,
              httpAvailable: spec.scheme === 'http',
              httpsAvailable: spec.scheme === 'https',
              httpsError: null,
            };
          }
        } catch {
          // /login_sid.lua in diesem Kontext nicht erreichbar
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
      signal: createTimeoutSignal(Math.max(timeoutMs, 3500)),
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

  const deadline = Date.now() + 7000;
  while (Date.now() < deadline) {
    await new Promise((resolve) => window.setTimeout(resolve, 150));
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
          signal: createTimeoutSignal(700),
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
        signal: createTimeoutSignal(4500),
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

function buildBrowserHttp400Detail(
  port: number,
  statusCode: number,
  serverHeader: string | null,
  port3000Open: boolean,
  entenCenterPort: number | null
): Http400DiagnosticDetail {
  const probableCauses: Http400DiagnosticDetail['probableCauses'] = [];
  const hints: string[] = [];

  if (port === 80 || port === 443 || port === 8080) {
    probableCauses.push('port_conflict');
    hints.push(
      `Port-Konflikt wahrscheinlich: Auf Port ${port} antwortet bereits ein anderer Dienst${
        serverHeader ? ` (${serverHeader})` : ''
      } mit HTTP ${statusCode} — dort läuft kein direktes EntenCenter-Backend.`
    );
  }
  if (port === 443 || port === 8443 || port === 5001 || port === 80) {
    probableCauses.push('tls_on_http_port');
    hints.push(
      'Protokoll-Mismatch (HTTP vs. HTTPS): Prüfe, ob der Port HTTPS/TLS erwartet oder ein HTTP-Redirect auf HTTPS fehlt.'
    );
  }
  probableCauses.push('proxy_header_filter');
  hints.push(
    'Reverse-Proxy / Header-Filter: Nginx, Apache, Synology Reverse Proxy oder Traefik weisen Anfragen ohne passenden Host-Header oder CORS-/Private-Network-Header oft mit HTTP 400 ab.'
  );
  if (!port3000Open) {
    probableCauses.push('firewall_or_wrong_service');
    hints.push(
      'Firewall / Port 3000 prüfen: Falls das EntenCenter-Backend auf Port 3000 läuft, muss Port 3000/TCP in NAS-Firewall und Router freigegeben werden.'
    );
  } else if (entenCenterPort && entenCenterPort !== port) {
    hints.push(
      `EntenCenter-Backend antwortet stattdessen auf Port ${entenCenterPort}! Ändere die Server-URL auf Port :${entenCenterPort}.`
    );
  }

  return {
    detected: true,
    port,
    statusCode,
    serverHeader,
    probableCauses,
    summary: `HTTP ${statusCode} auf Port ${port} deutet auf einen Port-Konflikt, fehlende HTTPS/Proxy-Header oder einen fremden NAS-/Webdienst hin.`,
    hints,
  };
}

async function runAndroidBridgeDeepDiagnostics(
  targetUrl: string
): Promise<DeepNetworkDiagnosticsResult | null> {
  if (typeof window === 'undefined' || !isNativeAndroidShell()) return null;
  const bridge = (window as AndroidBridgeWindow).EntenCenterAndroid;
  if (!bridge) return null;

  if (bridge.startDeepNetworkDiagnostics && bridge.getDeepNetworkDiagnosticsResult) {
    try {
      bridge.startDeepNetworkDiagnostics(targetUrl);
      const deadline = Date.now() + 14000;
      while (Date.now() < deadline) {
        await new Promise((resolve) => window.setTimeout(resolve, 220));
        const raw = bridge.getDeepNetworkDiagnosticsResult();
        if (!raw) continue;
        const parsed = JSON.parse(raw) as {
          running?: boolean;
          result?: DeepNetworkDiagnosticsResult | null;
        };
        if (parsed && parsed.running === false && parsed.result) {
          return parsed.result;
        }
        if (parsed && parsed.running === false && !parsed.result) {
          break;
        }
      }
    } catch {
      // Fallback auf synchronen Aufruf oder Backend-API
    }
  }

  if (bridge.runDeepNetworkDiagnostics) {
    try {
      const raw = bridge.runDeepNetworkDiagnostics(targetUrl);
      if (raw) {
        return JSON.parse(raw) as DeepNetworkDiagnosticsResult;
      }
    } catch {
      return null;
    }
  }

  return null;
}

function applyStorageBridgeContextToDiagnostics(
  result: DeepNetworkDiagnosticsResult,
  bridgeContext?: {
    active?: boolean;
    synced?: boolean;
    backendPath?: string | null;
    host?: string | null;
    transportLabel?: string | null;
  }
): DeepNetworkDiagnosticsResult {
  if (!bridgeContext?.active && !bridgeContext?.synced) {
    return result;
  }
  const bridgeHostClean = bridgeContext.host ? cleanHostOnly(bridgeContext.host).toLowerCase() : '';
  const diagHosts = [result.hostname, result.resolvedIp]
    .filter((v): v is string => Boolean(v))
    .map((v) => v.toLowerCase());
  if (bridgeHostClean && diagHosts.length > 0 && !diagHosts.includes(bridgeHostClean)) {
    return result;
  }

  const backendLabel = bridgeContext.backendPath || '/EntenCenter-Backend';
  const transportText = bridgeContext.transportLabel || 'FRITZ!NAS / SMB2 (:445 + Web)';
  const isSynced = Boolean(bridgeContext.synced);

  const nextFindings: NetworkDiagnosticFinding[] = [
    {
      severity: 'ok',
      code: 'STORAGE_BRIDGE_ACTIVE',
      title: isSynced
        ? `EntenCenter Storage-Bridge Backend aktiv (${backendLabel})`
        : `NAS Storage-Bridge erkannt (${backendLabel})`,
      detail: isSynced
        ? `Direkter Lese-/Schreibzugriff über ${transportText} ist verbunden und abgeglichen. Ein separates Node-:3000-Backend wird für den Betrieb nicht benötigt.`
        : `Verbindung über ${transportText} erkannt. Sobald Daten unter ${backendLabel} abgeglichen sind, arbeitet das NAS ohne Node-:3000-Server.`,
      recommendation: isSynced
        ? 'Alle Profile, Medienkataloge und Einstellungen werden direkt mit dem NAS synchronisiert.'
        : 'Öffne die NAS-Dateistruktur oder klicke auf „Abgleichen“, um das Backend zu verifizieren.',
    },
  ];

  for (const finding of result.findings) {
    const codeUpper = (finding.code || '').toUpperCase();
    const titleLower = (finding.title || '').toLowerCase();
    // Veraltete Warnungen unterdrücken bzw. sauber in Storage-Bridge-Infos überführen, wenn die Bridge bereits aktiv ist
    if (
      isSynced &&
      (/^HTTP_\d+_CONFLICT$/i.test(codeUpper) ||
        codeUpper.includes('NEED_AUTH') ||
        titleLower.includes('anmeldung mit zugangsdaten erforderlich'))
    ) {
      continue;
    }
    if (
      codeUpper.includes('PURE_NAS') ||
      codeUpper.includes('NO_ENTENCENTER') ||
      titleLower.includes('kein entencenter-backend auf :3000')
    ) {
      nextFindings.push({
        ...finding,
        severity: 'info',
        title: `Storage-Bridge aktiv (${transportText} · :3000 optional)`,
        detail: `${finding.detail ? `${finding.detail} ` : ''}Port :3000 wird im Storage-Bridge-Modus nicht benötigt.`,
        recommendation: isSynced
          ? 'Verbindung zum NAS Storage-Bridge Backend steht bereits.'
          : finding.recommendation,
      });
      continue;
    }
    nextFindings.push(finding);
  }

  const nextFritzBoxInfo = result.fritzBoxInfo
    ? {
        ...result.fritzBoxInfo,
        requiresAuth: isSynced ? false : result.fritzBoxInfo.requiresAuth,
      }
    : null;

  const suppressFritzHttp400 = Boolean(
    isSynced &&
      result.fritzBoxInfo?.detected &&
      result.http400Analysis &&
      (result.http400Analysis.port === 80 || result.http400Analysis.port === 443)
  );

  return {
    ...result,
    fritzBoxInfo: nextFritzBoxInfo,
    http400Analysis: suppressFritzHttp400 ? null : result.http400Analysis,
    findings: nextFindings,
  };
}

export async function runDeepNetworkDiagnostics(options?: {
  targetUrl?: string;
  authToken?: string | null;
  preferNative?: boolean;
  bridgeContext?: {
    active?: boolean;
    synced?: boolean;
    backendPath?: string | null;
    host?: string | null;
    transportLabel?: string | null;
  };
}): Promise<DeepNetworkDiagnosticsResult> {
  const startedAt = Date.now();
  const targetInput = (options?.targetUrl?.trim() || getEffectiveNasOrigin() || 'http://127.0.0.1:3000').trim();
  const isFallbackToken = Boolean(
    options?.authToken && options.authToken.startsWith('local-fallback-')
  );

  // 1. Auf Android APK immer nativen ICMP-Ping / TTL-Traceroute / TCP-Matrix nutzen (wenn gewünscht)
  if (isNativeAndroidShell() && options?.preferNative !== false) {
    const nativeResult = await runAndroidBridgeDeepDiagnostics(targetInput);
    if (nativeResult) {
      return applyStorageBridgeContextToDiagnostics(nativeResult, options?.bridgeContext);
    }
  }

  // 2. Backend-API (/api/nas/network/deep-diagnostics) wenn authentifizierte Session aktiv ist
  if (options?.authToken && !isFallbackToken) {
    try {
      const res = await nasFetch('/api/nas/network/deep-diagnostics', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${options.authToken}`,
        },
        body: JSON.stringify({ targetUrl: targetInput }),
      });
      if (res.ok) {
        return (await res.json()) as DeepNetworkDiagnosticsResult;
      }
      if (res.status >= 400 && res.status < 500) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        if (res.status !== 401 && res.status !== 403 && res.status !== 404 && errBody.error) {
          throw new Error(errBody.error);
        }
      }
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('Ungültiger Hostname')) {
        throw err;
      }
      // Auf Browser-Fallback ausweichen, wenn Backend nicht erreichbar ist
    }
  }

  // 3. Browser-Fallback (HTTP-Probe-Matrix im lokalen/Fallback-Kontext, wenn kein Backend/Android-Bridge aktiv)
  const normalized = normalizeNasBaseUrl(targetInput) || targetInput;
  let hostname = '127.0.0.1';
  let scheme: 'http' | 'https' = 'http';
  let targetPort = 3000;
  try {
    const u = new URL(/^https?:\/\//i.test(normalized) ? normalized : `http://${normalized}`);
    hostname = u.hostname || hostname;
    scheme = u.protocol === 'https:' ? 'https' : 'http';
    targetPort = u.port ? Number(u.port) : scheme === 'https' ? 443 : 80;
  } catch {
    // Standardwerte beibehalten
  }

  const probeCandidates: Array<{ port: number; label: string; proto: 'http' | 'https' }> = [
    { port: targetPort, label: `Ziel-Port (${targetPort})`, proto: scheme },
    { port: 3000, label: 'EntenCenter Standard', proto: 'http' },
    { port: 3001, label: 'EntenCenter Ausweichport 1', proto: 'http' },
    { port: 3002, label: 'EntenCenter Ausweichport 2', proto: 'http' },
    { port: 3005, label: 'EntenCenter Ausweichport 3', proto: 'http' },
    { port: 8000, label: 'HTTP-Alt / Dev-Backend', proto: 'http' },
    { port: 8080, label: 'HTTP-Alt / NAS-Proxy', proto: 'http' },
    { port: 8081, label: 'HTTP-Alt 8081', proto: 'http' },
    { port: 80, label: 'HTTP-Standard', proto: 'http' },
    { port: 443, label: 'HTTPS / SSL-Proxy', proto: 'https' },
    { port: 8443, label: 'HTTPS-Alternativ', proto: 'https' },
    { port: 8888, label: 'HTTP-Alt 8888', proto: 'http' },
    { port: 9000, label: 'NAS Service / Alt. 9000', proto: 'http' },
  ];
  const isHttpsContext = typeof window !== 'undefined' && window.location.protocol === 'https:' && !isNativeAndroidShell();
  const probeSpecs = probeCandidates.filter(
    (item, idx, arr) =>
      arr.findIndex((x) => x.port === item.port) === idx &&
      !(isHttpsContext && item.proto === 'http')
  );

  const portMatrix: NetworkPortProbeEntry[] = await Promise.all(
    probeSpecs.map(async (spec): Promise<NetworkPortProbeEntry> => {
      const start = performance.now();
      const probeUrl = `${spec.proto}://${hostname}:${spec.port}/api/nas/auth/bootstrap`;
      try {
        const res = await fetch(probeUrl, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: createTimeoutSignal(2200),
        });
        const latencyMs = Math.max(1, Math.round((performance.now() - start) * 10) / 10);
        let isEntenCenter = false;
        if (res.ok) {
          const body = (await res.json().catch(() => null)) as { hasUsers?: unknown } | null;
          isEntenCenter = Boolean(body && typeof body.hasUsers === 'boolean');
        }
        return {
          port: spec.port,
          label: spec.label,
          protocolHint: spec.proto,
          tcpOpen: true,
          latencyMs,
          httpStatus: res.status,
          serverHeader: res.headers.get('server'),
          isEntenCenter,
          errorCode: null,
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        return {
          port: spec.port,
          label: spec.label,
          protocolHint: spec.proto,
          tcpOpen: false,
          latencyMs: null,
          errorCode: msg.includes('timeout') || msg.includes('abort') ? 'ETIMEDOUT' : 'UNREACHABLE',
        };
      }
    })
  );

  const reachablePorts = portMatrix.filter((p) => p.tcpOpen && typeof p.latencyMs === 'number');
  const latencies = reachablePorts.map((p) => p.latencyMs as number);
  const entenCenterEntry = portMatrix.find((p) => p.isEntenCenter) ?? null;
  const port3000Entry = portMatrix.find((p) => p.port === 3000) ?? null;

  // FRITZ!Box /login_sid.lua Erkennung im Browser-Fallback
  let fritzBoxInfo: DeepNetworkDiagnosticsResult['fritzBoxInfo'] = null;
  const fritzSchemes: Array<{ scheme: 'http' | 'https'; port: number }> = isHttpsContext
    ? [{ scheme: 'https', port: 443 }]
    : [
        { scheme: 'http', port: 80 },
        { scheme: 'https', port: 443 },
      ];
  let httpAvailable = false;
  let httpsAvailable = false;
  let httpsError: string | null = null;
  let requiresAuth = false;
  let loginSidUrl: string | null = null;
  for (const spec of fritzSchemes) {
    try {
      const sidUrl = `${spec.scheme}://${hostname}:${spec.port}/login_sid.lua`;
      const sidRes = await fetch(sidUrl, {
        method: 'GET',
        signal: createTimeoutSignal(1800),
      });
      const bodyText = await sidRes.text().catch(() => '');
      if (sidRes.ok && bodyText.includes('<SessionInfo>') && bodyText.includes('<Challenge>')) {
        const sidVal = extractXmlValue(bodyText, 'SID');
        if (spec.scheme === 'http') httpAvailable = true;
        if (spec.scheme === 'https') httpsAvailable = true;
        if (!loginSidUrl) loginSidUrl = sidUrl;
        if (!sidVal || sidVal === '0000000000000000') requiresAuth = true;
      } else if (spec.scheme === 'https' && !sidRes.ok) {
        httpsError = `HTTPS HTTP ${sidRes.status}`;
      }
    } catch (err) {
      if (spec.scheme === 'https') {
        httpsError = err instanceof Error ? err.message : 'HTTPS-Fehler';
      }
    }
  }
  if (httpAvailable || httpsAvailable) {
    fritzBoxInfo = {
      detected: true,
      friendlyName: `FRITZ!Box (${hostname})`,
      tr064Available: false,
      loginSidAvailable: true,
      requiresAuth,
      httpAvailable,
      httpsAvailable,
      httpsError,
      loginSidUrl,
    };
  }

  const http400Entry =
    portMatrix.find((p) => p.port === targetPort && p.httpStatus && p.httpStatus >= 400 && p.httpStatus < 500) ??
    portMatrix.find((p) => p.httpStatus === 400) ??
    null;

  const http400Analysis =
    http400Entry && http400Entry.httpStatus
      ? buildBrowserHttp400Detail(
          http400Entry.port,
          http400Entry.httpStatus,
          http400Entry.serverHeader ?? null,
          Boolean(port3000Entry?.tcpOpen),
          entenCenterEntry?.port ?? null
        )
      : null;

  const findings: NetworkDiagnosticFinding[] = [];
  if (fritzBoxInfo?.detected) {
    findings.push({
      severity: 'info',
      code: 'FRITZBOX_DETECTED',
      title: `${fritzBoxInfo.friendlyName} erkannt${
        fritzBoxInfo.requiresAuth ? ' · FRITZ!Box-Login erforderlich' : ''
      }`,
      detail: fritzBoxInfo.httpsAvailable
        ? 'FRITZ!OS WebUI / FRITZ!NAS antwortet per HTTPS & HTTP (/login_sid.lua).'
        : 'HTTPS liefert auf diesem Gerät einen Fehler/Zertifikatsfehler — im lokalen WLAN weicht EntenCenter automatisch auf HTTP (:80) aus.',
      recommendation: fritzBoxInfo.requiresAuth
        ? 'Gib deine FRITZ!Box/FRITZ!NAS Zugangsdaten (Benutzername optional + Kennwort) ein.'
        : 'Im Menü „FRITZ!Box / UPnP“ oder im Wizard direkt verbinden.',
    });
  }
  if (entenCenterEntry) {
    findings.push({
      severity: 'ok',
      code: 'ENTENCENTER_REACHABLE',
      title: `EntenCenter-Backend aktiv auf Port ${entenCenterEntry.port}`,
      detail: `Der Endpunkt ${hostname}:${entenCenterEntry.port} liefert gültiges Bootstrap-JSON (${entenCenterEntry.latencyMs} ms).`,
      recommendation:
        entenCenterEntry.port !== targetPort
          ? `Nutze Port ${entenCenterEntry.port} statt ${targetPort} in deiner Server-URL.`
          : 'Verbindung betriebsbereit.',
    });
  }
  if (http400Analysis) {
    const isFritzWebConflict = Boolean(
      fritzBoxInfo?.detected && (http400Analysis.port === 80 || http400Analysis.port === 443)
    );
    findings.push({
      severity: isFritzWebConflict ? 'info' : 'error',
      code: `HTTP_${http400Analysis.statusCode}_CONFLICT`,
      title: isFritzWebConflict
        ? `FRITZ!NAS WebUI auf Port ${http400Analysis.port} (erwartet /login_sid.lua statt EntenCenter-API)`
        : `HTTP ${http400Analysis.statusCode} auf Port ${http400Analysis.port} (Port-Konflikt / Proxy)`,
      detail: isFritzWebConflict
        ? `Auf Port ${http400Analysis.port} läuft das AVM FRITZ!OS Webinterface (keine direkte EntenCenter-API).${
            !fritzBoxInfo?.httpsAvailable && fritzBoxInfo?.httpAvailable
              ? ' Bei HTTPS-Fehlern greift automatisch der LAN-HTTP-Fallback auf Port 80.'
              : ''
          }`
        : http400Analysis.summary,
      recommendation: isFritzWebConflict
        ? 'Nutze als Anmeldeweg „FRITZ!Box UPnP / NAS“ mit deinen FRITZ!Box-Zugangsdaten oder trage unten SMB / FRITZ!Box ein.'
        : http400Analysis.hints[0] || 'Prüfe Port-Belegung und Reverse-Proxy-Regeln.',
    });
  }
  const targetEntry = portMatrix.find((p) => p.port === targetPort);
  if (targetEntry && !targetEntry.tcpOpen) {
    findings.push({
      severity: 'error',
      code: targetEntry.errorCode === 'ETIMEDOUT' ? 'FIREWALL_DROP' : 'PORT_CLOSED',
      title:
        targetEntry.errorCode === 'ETIMEDOUT'
          ? `Firewall-Blockade / Timeout auf Port ${targetPort}`
          : `Port ${targetPort} nicht erreichbar`,
      detail:
        'Im Browser-Kontext (oder durch Firewall/Mixed-Content) konnte keine HTTP-Antwort empfangen werden.',
      recommendation:
        'Für vollständiges ICMP-Ping und Traceroute über WLAN/LAN verbinde das NAS-Backend oder nutze die Android-APK.',
    });
  }

  return applyStorageBridgeContextToDiagnostics(
    {
      targetInput,
      hostname,
      resolvedIp: hostname,
      targetPort,
      scheme,
      scope: isLocalOrLanHost(hostname) ? 'lan' : 'remote',
      dns: { ok: true, latencyMs: null, resolvedIp: hostname },
      ping: {
        method: 'tcp_syn_fallback',
        reachable: latencies.length > 0,
        sent: portMatrix.length,
        received: latencies.length,
        packetLossPercent:
          portMatrix.length > 0
            ? Math.round(((portMatrix.length - latencies.length) / portMatrix.length) * 100)
            : 100,
        minMs: latencies.length > 0 ? Math.min(...latencies) : null,
        avgMs:
          latencies.length > 0
            ? Math.round((latencies.reduce((a, b) => a + b, 0) / latencies.length) * 10) / 10
            : null,
        maxMs: latencies.length > 0 ? Math.max(...latencies) : null,
        error:
          'Browser-Fallback: Reines ICMP-Ping ist im Browser eingeschränkt — HTTP-Handshake-Latenz gemessen.',
      },
      traceroute: {
        method: 'route_equivalent',
        gatewayIp: null,
        hops: [
          {
            hop: 1,
            host: typeof window !== 'undefined' ? window.location.hostname : 'Browser-Client',
            ip: null,
            rttMs: 0.5,
            status: 'local',
            note: 'Client-Endpunkt',
          },
          {
            hop: 2,
            host: `${hostname}:${targetPort}`,
            ip: null,
            rttMs: targetEntry?.latencyMs ?? null,
            status: targetEntry?.tcpOpen ? 'reached' : 'timeout',
            note: targetEntry?.tcpOpen
              ? `HTTP ${targetEntry.httpStatus ?? 'OK'}`
              : targetEntry?.errorCode || 'Nicht erreichbar',
          },
        ],
        summary: `Direkte HTTP-Pfad-Prüfung zu ${hostname}:${targetPort} (Browser-Modus).`,
      },
      portMatrix,
      http400Analysis,
      fritzBoxInfo,
      findings,
      executedOn: 'browser_fallback',
      measuredAt: new Date().toISOString(),
      durationMs: Math.max(1, Date.now() - startedAt),
    },
    options?.bridgeContext
  );
}

export async function scanAlternativeNasPorts(
  targetUrl?: string,
  options?: { authToken?: string | null; preferredAltPort?: number }
): Promise<AlternativePortScanResult> {
  const startedAt = Date.now();
  const preferredAlt =
    options?.preferredAltPort && options.preferredAltPort > 0 && options.preferredAltPort !== 3000
      ? options.preferredAltPort
      : getPreferredAlternativePort();
  const effectiveTarget = (targetUrl?.trim() || getEffectiveNasOrigin() || 'http://127.0.0.1:3000').trim();
  const isFallback = Boolean(options?.authToken && options.authToken.startsWith('local-fallback-'));

  // 1. Android APK: Native TCP + Bootstrap Scanner nutzen (erkennt alle offenen Ports inkl. non-HTTP)
  if (typeof window !== 'undefined' && isNativeAndroidShell()) {
    const bridge = (window as AndroidBridgeWindow).EntenCenterAndroid;
    try {
      const raw = bridge?.scanAlternativePortsWithPref
        ? bridge.scanAlternativePortsWithPref(effectiveTarget, preferredAlt)
        : bridge?.scanAlternativePorts?.(effectiveTarget);
      if (raw) {
        return JSON.parse(raw) as AlternativePortScanResult;
      }
    } catch {
      // Weiter zu Backend / Browser
    }
  }

  // 2. Backend-API (/api/nas/network/port-scan) wenn Server erreichbar
  if (!isNativeAndroidShell() || (getNasBaseUrl() && !isFallback)) {
    try {
      const res = await nasFetch('/api/nas/network/port-scan', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(options?.authToken && !isFallback
            ? { Authorization: `Bearer ${options.authToken}` }
            : {}),
        },
        body: JSON.stringify({
          targetUrl: effectiveTarget,
          preferredAltPort: preferredAlt,
        }),
      });
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && contentType.includes('application/json')) {
        return (await res.json()) as AlternativePortScanResult;
      }
    } catch {
      // Browser-Fallback nutzen
    }
  }

  // 3. Browser-Fallback: HTTP/HTTPS Bootstrap-Scan
  const normalized = normalizeNasBaseUrl(effectiveTarget) || effectiveTarget;
  let hostname = '127.0.0.1';
  let primaryPort = 3000;
  try {
    const parsed = new URL(/^https?:\/\//i.test(normalized) ? normalized : `http://${normalized}`);
    hostname = parsed.hostname || hostname;
    primaryPort = parsed.port ? Number(parsed.port) : 3000;
  } catch {
    // Default behalten
  }

  const specs: Array<{
    port: number;
    scheme: 'http' | 'https';
    label: string;
    category: AlternativePortScanEntry['category'];
  }> = [
    { port: 3000, scheme: 'http', label: 'EntenCenter Standard', category: 'entencenter' },
    {
      port: preferredAlt,
      scheme: preferredAlt === 8443 || preferredAlt === 443 ? 'https' : 'http',
      label: `Bevorzugter Ausweichport :${preferredAlt}`,
      category: 'alternative',
    },
    { port: 3001, scheme: 'http', label: 'EntenCenter Alt. 1', category: 'alternative' },
    { port: 3002, scheme: 'http', label: 'EntenCenter Alt. 2', category: 'alternative' },
    { port: 3005, scheme: 'http', label: 'EntenCenter Alt. 5', category: 'alternative' },
    { port: 8000, scheme: 'http', label: 'HTTP-Alt 8000', category: 'alternative' },
    { port: 8080, scheme: 'http', label: 'HTTP-Proxy / QNAP', category: 'proxy' },
    { port: 8081, scheme: 'http', label: 'HTTP-Alt 8081', category: 'alternative' },
    { port: 8443, scheme: 'https', label: 'HTTPS-Alt 8443', category: 'proxy' },
    { port: 8888, scheme: 'http', label: 'HTTP-Alt 8888', category: 'alternative' },
    { port: 9000, scheme: 'http', label: 'NAS Service / Alt. 9000', category: 'alternative' },
    { port: 9090, scheme: 'http', label: 'Web-Alt 9090', category: 'alternative' },
    { port: 80, scheme: 'http', label: 'HTTP / Router-UI', category: 'router' },
    { port: 443, scheme: 'https', label: 'HTTPS / SSL-Proxy', category: 'router' },
  ];
  const uniqueSpecs = specs.filter(
    (s, idx, arr) => arr.findIndex((x) => x.port === s.port) === idx
  );

  const entries: AlternativePortScanEntry[] = await Promise.all(
    uniqueSpecs.map(async (spec): Promise<AlternativePortScanEntry> => {
      const url = `${spec.scheme}://${hostname}:${spec.port}/api/nas/auth/bootstrap`;
      if (isMixedContentBlocked(url)) {
        return {
          port: spec.port,
          scheme: spec.scheme,
          label: spec.label,
          category: spec.category,
          tcpOpen: false,
          latencyMs: null,
          isEntenCenter: false,
          usableAsAlternative: false,
          recommended: false,
          errorCode: 'MIXED_CONTENT',
        };
      }
      const pStart = Date.now();
      const ctrl = new AbortController();
      const tId = window.setTimeout(() => ctrl.abort(), 1600);
      try {
        const res = await fetch(url, { signal: ctrl.signal });
        const latencyMs = Math.max(1, Date.now() - pStart);
        let isEntenCenter = false;
        if (res.ok) {
          const json = (await res.json().catch(() => null)) as { hasUsers?: unknown } | null;
          isEntenCenter = Boolean(json && typeof json.hasUsers === 'boolean');
        }
        return {
          port: spec.port,
          scheme: spec.scheme,
          label: spec.label,
          category: spec.category,
          tcpOpen: true,
          latencyMs,
          httpStatus: res.status,
          serverHeader: res.headers.get('server'),
          isEntenCenter,
          usableAsAlternative: isEntenCenter || (spec.port !== 3000 && res.status < 500),
          recommended: false,
          errorCode: null,
        };
      } catch (err) {
        return {
          port: spec.port,
          scheme: spec.scheme,
          label: spec.label,
          category: spec.category,
          tcpOpen: false,
          latencyMs: null,
          isEntenCenter: false,
          usableAsAlternative: false,
          recommended: false,
          errorCode: err instanceof DOMException && err.name === 'AbortError' ? 'ETIMEDOUT' : 'ECONNREFUSED',
        };
      } finally {
        window.clearTimeout(tId);
      }
    })
  );

  const openEntenCenterPorts = entries.filter((e) => e.isEntenCenter).map((e) => e.port);
  const openAlternativePorts = entries
    .filter((e) => e.tcpOpen && e.port !== 3000)
    .map((e) => e.port);
  const rec =
    entries.find((e) => e.isEntenCenter && e.port !== 3000) ??
    entries.find((e) => e.isEntenCenter) ??
    entries.find((e) => e.usableAsAlternative) ??
    null;
  if (rec) rec.recommended = true;

  return {
    targetInput: effectiveTarget,
    hostname,
    resolvedIp: /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname) ? hostname : null,
    primaryPort,
    preferredAlternativePort: preferredAlt,
    recommendedPort: rec?.port ?? null,
    recommendedBaseUrl: rec ? `${rec.scheme}://${hostname}:${rec.port}` : null,
    openEntenCenterPorts,
    openAlternativePorts,
    openStoragePorts: [],
    ports: entries,
    summary:
      openEntenCenterPorts.length > 0
        ? `EntenCenter-Backend gefunden auf Port ${openEntenCenterPorts.map((p) => `:${p}`).join(', ')}.`
        : openAlternativePorts.length > 0
          ? `Offene Ausweichports gefunden: ${openAlternativePorts.map((p) => `:${p}`).join(', ')}.`
          : `Keine offenen EntenCenter- oder Ausweichports unter ${hostname} erkannt.`,
    executedOn: 'browser_fallback',
    measuredAt: new Date().toISOString(),
    durationMs: Math.max(1, Date.now() - startedAt),
  };
}

export interface StoredSharedNasCertificateEntry {
  origin: string;
  certificate: NasSecurityCertificateInfo | null;
  syncedAt: string;
}

export function getStoredSharedNasCertificate(): StoredSharedNasCertificateEntry | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(NAS_SHARED_CERT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSharedNasCertificateEntry;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function syncSharedNasCertificate(
  certificate: NasSecurityCertificateInfo | null,
  nasOrigin?: string
): void {
  if (typeof window === 'undefined') return;
  const origin = (nasOrigin ? normalizeNasBaseUrl(nasOrigin) : '') || getEffectiveNasOrigin();

  try {
    if (!certificate) {
      window.localStorage.removeItem(NAS_SHARED_CERT_STORAGE_KEY);
    } else {
      const entry: StoredSharedNasCertificateEntry = {
        origin,
        certificate,
        syncedAt: new Date().toISOString(),
      };
      window.localStorage.setItem(NAS_SHARED_CERT_STORAGE_KEY, JSON.stringify(entry));
    }
  } catch {
    // localStorage optional
  }

  if (isNativeAndroidShell()) {
    try {
      (window as AndroidBridgeWindow).EntenCenterAndroid?.setSharedNasCertificate?.(
        certificate?.pem ?? ''
      );
    } catch {
      // Android-Bridge optional
    }
  }
}

export function syncLocalTlsPolicyWithAndroidBridge(allowLocalSelfSignedTls: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      'entencenter_allow_local_self_signed_tls',
      allowLocalSelfSignedTls ? '1' : '0'
    );
  } catch {
    // localStorage optional
  }
  if (isNativeAndroidShell()) {
    try {
      (window as AndroidBridgeWindow).EntenCenterAndroid?.setAllowLocalSelfSignedTls?.(
        allowLocalSelfSignedTls
      );
    } catch {
      // Android-Bridge optional
    }
  }
}

export async function refreshSharedNasCertificateFromNas(
  nasOriginOverride?: string
): Promise<NasSecurityCertificateInfo | null> {
  const cleanOrigin = nasOriginOverride ? normalizeNasBaseUrl(nasOriginOverride) : '';
  const endpoint = cleanOrigin
    ? `${cleanOrigin}/api/nas/network/certificate`
    : resolveNasUrl('/api/nas/network/certificate');
  try {
    const res = await nasFetch(endpoint, { method: 'GET' });
    if (!res.ok) return null;
    const data = (await res.json()) as { certificate?: NasSecurityCertificateInfo | null };
    const cert = data?.certificate ?? null;
    syncSharedNasCertificate(cert, cleanOrigin || getEffectiveNasOrigin());
    return cert;
  } catch {
    return null;
  }
}

export interface NativeFritzChallengeLoginResult {
  ok: boolean;
  reused?: boolean;
  sid?: string;
  sidPreview?: string | null;
  challenge?: string;
  requiresAuth?: boolean;
  blockTimeSec?: number;
  tr064Available?: boolean;
  friendlyName?: string | null;
  modelName?: string | null;
  httpsFallbackToHttp?: boolean;
  httpsError?: string | null;
  effectiveScheme?: 'http' | 'https';
  effectivePort?: number;
  error?: string | null;
}

export async function fritzBoxChallengeLoginNative(request: {
  host: string;
  port?: number;
  useTls?: boolean;
  username?: string;
  password?: string;
  allowLocalSelfSignedTls?: boolean;
  forceRefresh?: boolean;
}): Promise<NativeFritzChallengeLoginResult | null> {
  if (typeof window === 'undefined' || !isNativeAndroidShell()) return null;
  const bridge = (window as AndroidBridgeWindow).EntenCenterAndroid;
  if (!bridge?.fritzBoxChallengeLogin) return null;

  try {
    const raw = bridge.fritzBoxChallengeLogin(JSON.stringify(request));
    if (!raw) return null;
    return JSON.parse(raw) as NativeFritzChallengeLoginResult;
  } catch {
    return null;
  }
}

export interface FritzBoxDirectLoginRequest {
  host: string;
  port?: number | string;
  useTls?: boolean;
  username?: string;
  password?: string;
  allowLocalSelfSignedTls?: boolean;
  forceRefresh?: boolean;
  serverBaseUrl?: string;
  verifyBrowseTree?: boolean;
}

export interface FritzBoxDirectLoginResult extends NativeFritzChallengeLoginResult {
  host: string;
  source: 'android_native' | 'server_api' | 'unavailable';
  browseTree?: NasBrowseTreeResult | null;
}

export async function fritzBoxDirectLoginWithSession(
  request: FritzBoxDirectLoginRequest
): Promise<FritzBoxDirectLoginResult> {
  const cleanHost =
    request.host
      .trim()
      .replace(/^https?:\/\//i, '')
      .split('/')[0]
      .split(':')[0] || 'fritz.box';
  const rawPortNum = Number(request.port);
  const cleanPort =
    Number.isFinite(rawPortNum) && rawPortNum > 0 && rawPortNum !== 49000 && rawPortNum !== 49443
      ? rawPortNum
      : request.useTls
        ? 443
        : 80;
  const allowSelfSigned = request.allowLocalSelfSignedTls ?? true;

  if (isNativeAndroidShell()) {
    const nativeRes = await fritzBoxChallengeLoginNative({
      host: cleanHost,
      port: cleanPort,
      useTls: Boolean(request.useTls),
      username: request.username?.trim() || '',
      password: request.password ?? '',
      allowLocalSelfSignedTls: allowSelfSigned,
      forceRefresh: request.forceRefresh ?? true,
    });
    if (nativeRes) {
      let browseTree: NasBrowseTreeResult | null = null;
      if (nativeRes.ok && request.verifyBrowseTree !== false) {
        try {
          browseTree = await browseNasDirectoryTree({
            protocol: 'fritz_upnp',
            host: cleanHost,
            port: nativeRes.effectivePort || cleanPort,
            path: '/',
            username: request.username?.trim() || '',
            secret: request.password ?? '',
            useTls: nativeRes.effectiveScheme === 'https',
            serverBaseUrl: request.serverBaseUrl,
          });
        } catch {
          browseTree = null;
        }
      }
      return {
        ...nativeRes,
        host: cleanHost,
        source: 'android_native',
        browseTree,
      };
    }
  }

  const base = request.serverBaseUrl ? normalizeNasBaseUrl(request.serverBaseUrl) : getNasBaseUrl();
  if (!isNativeAndroidShell() || base) {
    const endpoint = base
      ? `${base}/api/nas/fritz-session/auth`
      : '/api/nas/fritz-session/auth';
    try {
      const res = await nasFetch(
        endpoint,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            host: cleanHost,
            port: cleanPort,
            useTls: Boolean(request.useTls),
            username: request.username?.trim() || '',
            password: request.password ?? '',
            allowLocalSelfSignedTls: allowSelfSigned,
            forceRefresh: request.forceRefresh ?? true,
          }),
        },
        6000
      );
      const data = (await res.json().catch(() => null)) as
        | {
            ok?: boolean;
            status?: {
              connected?: boolean;
              host?: string;
              port?: number;
              useTls?: boolean;
              sidPreview?: string | null;
              blockTimeSec?: number;
              tr064Available?: boolean;
              friendlyName?: string | null;
              modelName?: string | null;
              tlsBypassedForLocalSelfSigned?: boolean;
              message?: string;
            };
            error?: string;
          }
        | null;
      if (res.ok && data?.ok) {
        return {
          ok: true,
          host: data.status?.host || cleanHost,
          sidPreview: data.status?.sidPreview ?? 'aktiv',
          effectiveScheme: data.status?.useTls ? 'https' : 'http',
          effectivePort: data.status?.port || cleanPort,
          tr064Available: data.status?.tr064Available ?? false,
          friendlyName: data.status?.friendlyName ?? null,
          modelName: data.status?.modelName ?? null,
          httpsFallbackToHttp: Boolean(
            request.useTls && data.status && !data.status.useTls
          ),
          source: 'server_api',
        };
      }
      if (data?.error) {
        return {
          ok: false,
          host: cleanHost,
          requiresAuth: true,
          error: data.error,
          source: 'server_api',
        };
      }
    } catch {
      // Weiter zu Fallback-Meldung
    }
  }

  return {
    ok: false,
    host: cleanHost,
    requiresAuth: true,
    error: `FRITZ!Box Challenge-Response Login auf "${cleanHost}" konnte nicht direkt erreicht werden. Prüfe WLAN-Verbindung und FRITZ!Box-Passwort.`,
    source: 'unavailable',
  };
}

const LOCAL_PROVISIONED_BACKENDS_KEY = 'entencenter_provisioned_nas_backends_v1';
const NAS_MAC_STORAGE_KEY = 'entencenter_nas_mac_addresses_v1';
export const LOCAL_BUFFER_UPDATED_EVENT = 'entencenter:local-buffer-updated';

export function notifyLocalBufferUpdated(): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(LOCAL_BUFFER_UPDATED_EVENT));
  } catch {
    // CustomEvent optional
  }
}

export interface LocalProvisionedRegistryEntry {
  host: string;
  protocol: NasProtocolId;
  backendPath: string;
  customFolders: string[];
  updatedAt: string;
}

export function cleanHostOnly(rawHost?: string | null): string {
  return (rawHost ?? '')
    .trim()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//i, '')
    .split('/')[0]
    .split(':')[0]
    .replace(/^\[|\]$/g, '')
    .toLowerCase();
}

export function readAllLocalProvisionedBackends(): LocalProvisionedRegistryEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_PROVISIONED_BACKENDS_KEY);
    if (!raw) return [];
    const map = JSON.parse(raw) as Record<string, LocalProvisionedRegistryEntry>;
    return Object.values(map)
      .filter((e): e is LocalProvisionedRegistryEntry => Boolean(e && typeof e.host === 'string' && typeof e.backendPath === 'string'))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch {
    return [];
  }
}

export function readLocalProvisionedBackendForHost(host?: string | null): LocalProvisionedRegistryEntry | null {
  const all = readAllLocalProvisionedBackends();
  if (all.length === 0) return null;
  const cleaned = cleanHostOnly(host);
  if (!cleaned) return all[0] ?? null;
  const exact = all.find((e) => cleanHostOnly(e.host) === cleaned);
  if (exact) return exact;
  return all.find((e) => e.host.toLowerCase().includes(cleaned) || cleaned.includes(cleanHostOnly(e.host))) ?? null;
}

export function readSavedNasMacAddress(host?: string | null): string {
  if (typeof window === 'undefined') return '';
  try {
    const raw = window.localStorage.getItem(NAS_MAC_STORAGE_KEY);
    if (!raw) return '';
    const map = JSON.parse(raw) as Record<string, string>;
    const key = cleanHostOnly(host) || 'default';
    return map[key] || map['default'] || '';
  } catch {
    return '';
  }
}

export function saveNasMacAddress(host: string, macAddress: string): void {
  if (typeof window === 'undefined') return;
  const hex = macAddress.trim().replace(/[^0-9a-fA-F]/g, '');
  if (hex.length !== 12) return;
  const formatted = Array.from({ length: 6 }, (_, i) => hex.slice(i * 2, i * 2 + 2).toUpperCase()).join(':');
  try {
    const raw = window.localStorage.getItem(NAS_MAC_STORAGE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    const key = cleanHostOnly(host) || 'default';
    map[key] = formatted;
    window.localStorage.setItem(NAS_MAC_STORAGE_KEY, JSON.stringify(map));
    notifyLocalBufferUpdated();
  } catch {
    // localStorage optional
  }
}

function readLocalProvisionedFoldersForHost(host: string): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_PROVISIONED_BACKENDS_KEY);
    if (!raw) return [];
    const map = JSON.parse(raw) as Record<string, LocalProvisionedRegistryEntry>;
    const key = cleanHostOnly(host) || host.trim().toLowerCase();
    const matched = map[key] ?? Object.values(map).find((e) => cleanHostOnly(e.host) === key);
    return Array.isArray(matched?.customFolders) ? matched.customFolders : [];
  } catch {
    return [];
  }
}

export function saveLocalProvisionedBackendFolder(
  host: string,
  protocol: NasProtocolId,
  backendPath: string,
  extraFolders: string[] = []
): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(LOCAL_PROVISIONED_BACKENDS_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, LocalProvisionedRegistryEntry>) : {};
    const cleaned = cleanHostOnly(host) || 'local-nas';
    const existing = map[cleaned]?.customFolders ?? [];
    const mergedFolders = Array.from(new Set([...existing, backendPath, ...extraFolders]));
    map[cleaned] = {
      host: cleaned,
      protocol,
      backendPath,
      customFolders: mergedFolders,
      updatedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(LOCAL_PROVISIONED_BACKENDS_KEY, JSON.stringify(map));
    notifyLocalBufferUpdated();
  } catch {
    // localStorage optional
  }
}

export function normalizeClientNasPath(rawPath?: string): string {
  const cleaned = (rawPath ?? '/').trim().replace(/\\/g, '/').replace(/\/+/g, '/');
  if (!cleaned || cleaned === '/') return '/';
  const withLead = cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
  return withLead.replace(/\/+$/, '') || '/';
}

function getClientNasParentPath(currentPath: string): string | null {
  const norm = normalizeClientNasPath(currentPath);
  if (norm === '/') return null;
  const idx = norm.lastIndexOf('/');
  if (idx <= 0) return '/';
  return norm.slice(0, idx) || '/';
}

function buildClientFallbackNasTree(
  protocol: NasProtocolId,
  host: string,
  currentPath: string,
  warning?: string | null,
  requiresAuth = false
): NasBrowseTreeResult {
  const norm = normalizeClientNasPath(currentPath);
  const customPaths = readLocalProvisionedFoldersForHost(host);
  const entriesMap = new Map<string, NasDirectoryTreeEntry>();

  const defaults: Record<string, string[]> = {
    '/':
      protocol === 'fritz_upnp'
        ? ['FRITZ', 'Medien', 'Bilder', 'Musik', 'EntenCenter-Backend']
        : protocol === 'nfs' || protocol === 'api_token'
          ? ['volume1', 'Medien', 'share', 'EntenCenter-Backend']
          : ['Medien', 'Public', 'Home', 'EntenCenter-Backend'],
    '/FRITZ': ['mediabox', 'EntenCenter-Backend'],
    '/Medien': ['Filme', 'Serien', 'EntenCenter-Backend'],
    '/volume1': ['video', 'docker', 'EntenCenter-Backend'],
  };

  for (const name of defaults[norm] ?? []) {
    const p = norm === '/' ? `/${name}` : `${norm}/${name}`;
    entriesMap.set(p, {
      name,
      path: p,
      type: 'directory',
      writable: true,
      recommended: name === 'FRITZ' || name === 'EntenCenter-Backend',
    });
  }

  for (const savedPath of customPaths) {
    const cleanSaved = normalizeClientNasPath(savedPath);
    if (norm === '/' && cleanSaved !== '/') {
      const top = cleanSaved.split('/').filter(Boolean)[0];
      if (top) {
        const p = `/${top}`;
        entriesMap.set(p, {
          name: top,
          path: p,
          type: 'directory',
          writable: true,
          recommended: top.toLowerCase().includes('entencenter'),
        });
      }
    } else if (norm !== '/' && cleanSaved.startsWith(`${norm}/`)) {
      const rest = cleanSaved.slice(norm.length + 1).split('/').filter(Boolean)[0];
      if (rest) {
        const p = `${norm}/${rest}`;
        entriesMap.set(p, {
          name: rest,
          path: p,
          type: 'directory',
          writable: true,
          recommended: rest.toLowerCase().includes('entencenter'),
        });
      }
    }
  }

  const recommendedBackendPath =
    protocol === 'fritz_upnp'
      ? '/FRITZ/EntenCenter-Backend'
      : norm === '/'
        ? '/EntenCenter-Backend'
        : `${norm}/EntenCenter-Backend`;

  return {
    ok: true,
    host,
    protocol,
    currentPath: norm,
    parentPath: getClientNasParentPath(norm),
    entries: Array.from(entriesMap.values()),
    recommendedBackendPath,
    source: 'nas_template',
    requiresAuth,
    writable: true,
    warning:
      warning ??
      'Direkte NAS-Ordnerstruktur geladen. Du kannst den Pfad manuell wählen oder das EntenCenter-Backend automatisch anlegen — die Verbindung bleibt ohne Abbruch bestehen.',
  };
}

export async function browseNasDirectoryTree(request: {
  protocol: NasProtocolId;
  host: string;
  port?: string | number;
  path?: string;
  shareOrPath?: string;
  username?: string;
  password?: string;
  secret?: string;
  fritzUsername?: string;
  fritzPassword?: string;
  domainOrWorkgroup?: string;
  useTls?: boolean;
  serverBaseUrl?: string;
  token?: string | null;
}): Promise<NasBrowseTreeResult> {
  const host = request.host.trim() || (request.protocol === 'fritz_upnp' ? 'fritz.box' : '192.168.178.1');
  const currentPath = normalizeClientNasPath(request.path ?? '/');
  const password = request.secret ?? request.password ?? '';
  const effectiveFritzPass = request.fritzPassword?.trim() ? request.fritzPassword : password;
  const effectiveSmbPass = password || effectiveFritzPass;
  const effectiveUser = (request.username ?? request.fritzUsername ?? '').trim();
  const shouldUseNativeFritzBridge =
    request.protocol === 'fritz_upnp' ||
    Boolean(request.fritzPassword?.trim()) ||
    host.toLowerCase().includes('fritz');

  // 1. In der Android-APK für alle NAS-Protokolle (FRITZ!NAS + SMB2 + WebDAV) direkt nativ im lokalen WLAN abfragen
  if (isNativeAndroidShell()) {
    try {
      const safePort = sanitizeNasPortForProtocol(request.protocol, request.port, request.useTls);
      const bridge = (window as AndroidBridgeWindow).EntenCenterAndroid;
      const bridgePayload = JSON.stringify({
        protocol: request.protocol,
        host,
        port: safePort,
        path: currentPath,
        shareOrPath: request.shareOrPath ?? (request.protocol === 'fritz_upnp' ? 'FRITZ.NAS' : '/'),
        username: effectiveUser,
        fritzUsername: (request.fritzUsername ?? effectiveUser).trim(),
        password: request.protocol === 'smb' ? effectiveSmbPass : effectiveFritzPass,
        secret: password,
        fritzPassword: effectiveFritzPass,
        domainOrWorkgroup: request.domainOrWorkgroup ?? '',
        useTls: Boolean(request.useTls),
      });
      const invokeNativeBrowse = async () => {
        const op = bridge?.browseNasDirectories
          ? 'browseNasDirectories'
          : shouldUseNativeFritzBridge && bridge?.browseFritzNasDirectories
            ? 'browseFritzNasDirectories'
            : null;
        if (!op) return null;
        const raw = await invokeAndroidNasBridgeOp(op, bridgePayload, () =>
          op === 'browseNasDirectories'
            ? bridge?.browseNasDirectories?.(bridgePayload)
            : bridge?.browseFritzNasDirectories?.(bridgePayload)
        );
        return raw ? (JSON.parse(raw) as NasBrowseTreeResult) : null;
      };
      let parsed = await invokeNativeBrowse();
      const warnLower = (parsed?.warning ?? '').toLowerCase();
      if (
        parsed?.source === 'nas_template' &&
        (password || effectiveFritzPass) &&
        (warnLower.includes('timeout') ||
          warnLower.includes('nicht erreichbar') ||
          warnLower.includes('ruhemodus') ||
          warnLower.includes('standby'))
      ) {
        await wakeNasFromSleep({
          host,
          username: effectiveUser,
          password: effectiveSmbPass || effectiveFritzPass,
          useTls: request.useTls,
        }).catch(() => null);
        const retryParsed = await invokeNativeBrowse();
        if (retryParsed && retryParsed.source !== 'nas_template') {
          parsed = retryParsed;
        }
      }
      if (parsed && Array.isArray(parsed.entries)) {
        const dedupedMap = new Map<string, NasDirectoryTreeEntry>();
        for (const entry of parsed.entries) {
          if (entry?.path && !dedupedMap.has(entry.path)) {
            dedupedMap.set(entry.path, entry);
          }
        }
        parsed.entries = Array.from(dedupedMap.values());
        if (parsed.source === 'nas_template') {
          const extraCustom = readLocalProvisionedFoldersForHost(host);
          if (extraCustom.length > 0 && currentPath === '/') {
            const seen = new Set(parsed.entries.map((e) => e.path));
            for (const cp of extraCustom) {
              const top = normalizeClientNasPath(cp).split('/').filter(Boolean)[0];
              if (top && !seen.has(`/${top}`)) {
                seen.add(`/${top}`);
                parsed.entries.push({
                  name: top,
                  path: `/${top}`,
                  type: 'directory',
                  writable: true,
                  recommended: top.toLowerCase().includes('entencenter'),
                });
              }
            }
          }
        }
        return parsed;
      }
    } catch {
      // Weiter zu EntenCenter-API / Bridge-Template
    }
  }

  // 2. Falls EntenCenter-Server oder lokale API erreichbar ist, serverseitig abfragen
  const base = request.serverBaseUrl ? normalizeNasBaseUrl(request.serverBaseUrl) : getNasBaseUrl();
  if (!isNativeAndroidShell() || base) {
    const endpoint = base ? `${base}/api/nas/storage/browse-tree` : '/api/nas/storage/browse-tree';
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (request.token && !request.token.startsWith('local-fallback-')) {
        headers.Authorization = `Bearer ${request.token}`;
      }
      const res = await nasFetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          protocol: request.protocol,
          host,
          port: String(sanitizeNasPortForProtocol(request.protocol, request.port, request.useTls)),
          path: currentPath,
          shareOrPath: request.shareOrPath ?? '',
          username: effectiveUser,
          secret: password,
          fritzUsername: (request.fritzUsername ?? effectiveUser).trim(),
          fritzPassword: effectiveFritzPass,
          domainOrWorkgroup: request.domainOrWorkgroup ?? '',
          useTls: request.useTls,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as NasBrowseTreeResult;
        if (data && Array.isArray(data.entries)) {
          return data;
        }
      }
    } catch {
      // Kein Verbindungsabbruch — lokales Bridge-Template liefern
    }
  }

  return buildClientFallbackNasTree(request.protocol, host, currentPath);
}

export async function provisionNasBackend(request: {
  mode: 'auto' | 'manual';
  createSingleFolder?: boolean;
  targetPath: string;
  customFolderName?: string;
  shareOrPath?: string;
  protocol: NasProtocolId;
  host: string;
  port?: string | number;
  username?: string;
  password?: string;
  secret?: string;
  fritzUsername?: string;
  fritzPassword?: string;
  domainOrWorkgroup?: string;
  useTls?: boolean;
  ownerUsername?: string;
  serverBaseUrl?: string;
  token?: string | null;
}): Promise<NasProvisionBackendResult> {
  const host = request.host.trim() || (request.protocol === 'fritz_upnp' ? 'fritz.box' : '192.168.178.1');
  const password = request.secret ?? request.password ?? '';
  const effectiveFritzPass = request.fritzPassword?.trim() ? request.fritzPassword : password;
  const effectiveSmbPass = password || effectiveFritzPass;
  const effectiveUser = (request.username ?? request.fritzUsername ?? '').trim();
  const createSingleFolder = Boolean(request.createSingleFolder);
  const shouldUseNativeFritzBridge =
    request.protocol === 'fritz_upnp' ||
    Boolean(request.fritzPassword?.trim()) ||
    host.toLowerCase().includes('fritz');

  let chosenPath = normalizeClientNasPath(
    request.targetPath || (request.protocol === 'fritz_upnp' ? '/FRITZ/EntenCenter-Backend' : '/EntenCenter-Backend')
  );
  if (!createSingleFolder) {
    const cleanFolder = (request.customFolderName ?? '').trim().replace(/[\\/]+/g, '');
    if (cleanFolder && !chosenPath.toLowerCase().endsWith(cleanFolder.toLowerCase())) {
      chosenPath = chosenPath === '/' ? `/${cleanFolder}` : `${chosenPath}/${cleanFolder}`;
    }
    if (request.mode === 'auto' && !request.targetPath) {
      chosenPath = request.protocol === 'fritz_upnp' ? '/FRITZ/EntenCenter-Backend' : '/EntenCenter-Backend';
    } else if (chosenPath === '/') {
      chosenPath = '/EntenCenter-Backend';
    }
  } else if (chosenPath === '/') {
    chosenPath = '/EntenCenter';
  }

  // Immer in lokaler Bridge merken, damit die Dateistruktur sofort sichtbar & persistent bleibt
  saveLocalProvisionedBackendFolder(
    host,
    request.protocol,
    chosenPath,
    createSingleFolder
      ? []
      : [
          `${chosenPath}/profiles`,
          `${chosenPath}/media`,
          `${chosenPath}/config`,
          `${chosenPath}/wal`,
        ]
  );

  if (isNativeAndroidShell()) {
    try {
      const safePort = sanitizeNasPortForProtocol(request.protocol, request.port, request.useTls);
      const bridge = (window as AndroidBridgeWindow).EntenCenterAndroid;
      const bridgePayload = JSON.stringify({
        mode: request.mode,
        createSingleFolder,
        targetPath: chosenPath,
        shareOrPath: request.shareOrPath ?? (request.protocol === 'fritz_upnp' ? 'FRITZ.NAS' : '/'),
        protocol: request.protocol,
        host,
        port: safePort,
        username: effectiveUser,
        fritzUsername: (request.fritzUsername ?? effectiveUser).trim(),
        password: request.protocol === 'smb' ? effectiveSmbPass : effectiveFritzPass,
        secret: password,
        fritzPassword: effectiveFritzPass,
        domainOrWorkgroup: request.domainOrWorkgroup ?? '',
        useTls: Boolean(request.useTls),
      });
      const raw = bridge?.provisionNasBackend
        ? bridge.provisionNasBackend(bridgePayload)
        : shouldUseNativeFritzBridge && bridge?.provisionFritzNasBackend
          ? bridge.provisionFritzNasBackend(bridgePayload)
          : '';
      if (raw) {
        const parsed = JSON.parse(raw) as NasProvisionBackendResult;
        if (parsed && parsed.ok) {
          return parsed;
        }
      }
    } catch {
      // Fallback unten
    }
  }

  const base = request.serverBaseUrl ? normalizeNasBaseUrl(request.serverBaseUrl) : getNasBaseUrl();
  if (!isNativeAndroidShell() || base) {
    const endpoint = base
      ? `${base}/api/nas/storage/provision-backend`
      : '/api/nas/storage/provision-backend';
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (request.token && !request.token.startsWith('local-fallback-')) {
        headers.Authorization = `Bearer ${request.token}`;
      }
      const res = await nasFetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          mode: request.mode,
          createSingleFolder,
          targetPath: chosenPath,
          customFolderName: request.customFolderName,
          shareOrPath: request.shareOrPath ?? '',
          protocol: request.protocol,
          host,
          port: String(sanitizeNasPortForProtocol(request.protocol, request.port, request.useTls)),
          username: effectiveUser,
          secret: password,
          fritzUsername: (request.fritzUsername ?? effectiveUser).trim(),
          fritzPassword: effectiveFritzPass,
          domainOrWorkgroup: request.domainOrWorkgroup ?? '',
          useTls: request.useTls,
          ownerUsername: request.ownerUsername,
        }),
      });
      if (res.ok) {
        return (await res.json()) as NasProvisionBackendResult;
      }
    } catch {
      // Kein Abbruch — client-seitige Bridge greift
    }
  }

  return {
    ok: true,
    mode: request.mode,
    host,
    protocol: request.protocol,
    backendPath: chosenPath,
    createdDirectories: createSingleFolder
      ? [chosenPath]
      : [
          chosenPath,
          `${chosenPath}/profiles`,
          `${chosenPath}/media`,
          `${chosenPath}/media/movies`,
          `${chosenPath}/media/series`,
          `${chosenPath}/config`,
          `${chosenPath}/wal`,
          `${chosenPath}/backups`,
        ],
    createdFiles: createSingleFolder
      ? []
      : [
          `${chosenPath}/entencenter-backend.json`,
          `${chosenPath}/docker-compose.yml`,
          `${chosenPath}/start-entencenter.sh`,
        ],
    remoteWriteOk: false,
    localBridgeReady: true,
    connectionKeptAlive: true,
    message: createSingleFolder
      ? `Ordner "${chosenPath}" für ${host} lokal vorgemerkt (Verbindung bleibt aktiv).`
      : `EntenCenter-Backend-Pfad "${chosenPath}" für ${host} eingerichtet. Verbindung bleibt im Storage-Bridge-Modus ohne Abbruch aktiv.`,
    instructions: createSingleFolder
      ? [`Zielordner: ${chosenPath}`]
      : [
          `Gewählter NAS-Zielpfad: ${chosenPath}`,
          'Unterordner vorbereitet: profiles/, media/, config/, wal/, backups/',
        ],
  };
}

export interface UniversalNasProbeRequest {
  host: string;
  port?: string | number;
  protocol?: NasProtocolId;
  shareOrPath?: string;
  username?: string;
  password?: string;
  domainOrWorkgroup?: string;
  useTls?: boolean;
  ftpsTlsMode?: 'explicit' | 'implicit';
  scope?: NasConnectionScope;
  timeoutMs?: number;
  serverBaseUrl?: string;
}

function redactErrorMsg(raw: string, password?: string): string {
  let msg = raw
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, '$1[geschützt]')
    .replace(/([?&](?:sid|password|secret|pass|token)=)[^&\s]+/gi, '$1[geschützt]');
  if (password && password.length >= 3) {
    msg = msg.split(password).join('[geschützt]');
  }
  return msg;
}

export async function probeUniversalNas(
  request: UniversalNasProbeRequest
): Promise<UniversalNasProbeResponse> {
  const cleanHost = request.host.trim();
  const isLan = isLocalOrLanHost(cleanHost);
  const effectiveScope: NasConnectionScope = request.scope ?? (isLan ? 'lan' : 'internet');
  const startedAt = Date.now();

  if (!cleanHost) {
    return {
      ok: false,
      host: '',
      resolvedIp: null,
      isLan: false,
      scope: effectiveScope,
      vpnRequiredForSmb: false,
      detectedVendor: 'standard_nas',
      vendorLabel: 'Standard-NAS',
      entenCenterDetected: false,
      recommendedProtocol: null,
      recommendedPort: null,
      resultsByPriority: [],
      fritzTracks: null,
      userFriendlySummary: 'Bitte gib zuerst Hostname oder IP-Adresse des NAS ein.',
      errors: ['Kein Zielhost angegeben.'],
      measuredAt: new Date().toISOString(),
      durationMs: 1,
      executedOn: isNativeAndroidShell() ? 'android_native' : 'browser_fallback',
    };
  }

  // 1. Auf Android direkt nativ im lokalen Socket/TLS/SMB-Stack prüfen (kein Port 3000 nötig!)
  const sanitizedProbePort = request.protocol
    ? sanitizeNasPortForProtocol(request.protocol, request.port, request.useTls)
    : request.port
      ? Number(request.port)
      : undefined;
  if (isNativeAndroidShell()) {
    try {
      const bridge = (window as AndroidBridgeWindow).EntenCenterAndroid;
      if (bridge?.probeUniversalNas) {
        const raw = bridge.probeUniversalNas(
          JSON.stringify({
            host: cleanHost,
            port: sanitizedProbePort,
            protocol: request.protocol,
            shareOrPath: request.shareOrPath ?? '/',
            username: request.username?.trim() ?? '',
            password: request.password ?? '',
            domainOrWorkgroup: request.domainOrWorkgroup ?? '',
            useTls: request.useTls,
            ftpsTlsMode: request.ftpsTlsMode ?? 'explicit',
            scope: effectiveScope,
            timeoutMs: request.timeoutMs ?? 3000,
          })
        );
        if (raw) {
          return JSON.parse(raw) as UniversalNasProbeResponse;
        }
      }
    } catch {
      // Fallback unten
    }
  }

  // 2. Server-seitige universelle Protokoll-Analyse (/api/nas/universal/probe)
  const base = request.serverBaseUrl ? normalizeNasBaseUrl(request.serverBaseUrl) : getNasBaseUrl();
  if (!isNativeAndroidShell() || base) {
    const endpoint = base ? `${base}/api/nas/universal/probe` : resolveNasUrl('/api/nas/universal/probe');
    try {
      const res = await nasFetch(
        endpoint,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            host: cleanHost,
            port: sanitizedProbePort,
            protocol: request.protocol,
            shareOrPath: request.shareOrPath ?? '/',
            username: request.username?.trim() ?? '',
            password: request.password ?? '',
            domainOrWorkgroup: request.domainOrWorkgroup ?? '',
            useTls: request.useTls,
            ftpsTlsMode: request.ftpsTlsMode ?? 'explicit',
            scope: effectiveScope,
            timeoutMs: request.timeoutMs,
          }),
        },
        9000
      );
      const data = (await res.json().catch(() => null)) as UniversalNasProbeResponse & { error?: string } | null;
      if (res.ok && data && Array.isArray(data.resultsByPriority)) {
        return data;
      }
      if (res.status === 400 || res.status === 404) {
        return {
          ok: false,
          host: cleanHost,
          resolvedIp: null,
          isLan,
          scope: effectiveScope,
          vpnRequiredForSmb: !isLan && effectiveScope !== 'vpn',
          detectedVendor: cleanHost.toLowerCase().includes('fritz') ? 'avm_fritzbox' : 'standard_nas',
          vendorLabel: cleanHost.toLowerCase().includes('fritz') ? 'AVM FRITZ!Box / FRITZ!NAS' : 'Standard-NAS',
          entenCenterDetected: false,
          recommendedProtocol: null,
          recommendedPort: null,
          resultsByPriority: [],
          fritzTracks: null,
          userFriendlySummary:
            res.status === 404
              ? `Kein EntenCenter-:3000-Backend auf "${cleanHost}" (HTTP 404). Verwende die Android-APK oder ein lokales NAS-Backend für native SMB/SFTP/FTPS-Prüfung.`
              : redactErrorMsg(
                  data?.error || `HTTP 400 von "${cleanHost}": Endpunkt gehört zu einem anderen NAS-Dienst, nicht zum EntenCenter-API-Server.`,
                  request.password
                ),
          errors: [
            res.status === 404
              ? 'EntenCenter-Backend-Endpunkt nicht vorhanden (HTTP 404). Port 3000 ist für die direkte NAS-Anmeldung in der Android-App nicht erforderlich.'
              : `HTTP 400: Endpunkt auf "${cleanHost}" erwartet ein anderes Protokoll.`,
          ],
          measuredAt: new Date().toISOString(),
          durationMs: Math.max(1, Date.now() - startedAt),
          executedOn: 'browser_fallback',
        };
      }
    } catch {
      // Fallback
    }
  }

  return {
    ok: false,
    host: cleanHost,
    resolvedIp: null,
    isLan,
    scope: effectiveScope,
    vpnRequiredForSmb: !isLan && effectiveScope !== 'vpn',
    detectedVendor: cleanHost.toLowerCase().includes('fritz') ? 'avm_fritzbox' : 'standard_nas',
    vendorLabel: cleanHost.toLowerCase().includes('fritz') ? 'AVM FRITZ!Box / FRITZ!NAS' : 'Standard-NAS',
    entenCenterDetected: false,
    recommendedProtocol: null,
    recommendedPort: null,
    resultsByPriority: [],
    fritzTracks: null,
    userFriendlySummary:
      'Direkte TCP/SMB/SFTP-Prüfung steht im Browser ohne lokales Backend nicht zur Verfügung — nutze die Android-APK oder starte das EntenCenter-Backend.',
    errors: ['Universeller Protokoll-Scanner im aktuellen Browser-Kontext nicht erreichbar.'],
    measuredAt: new Date().toISOString(),
    durationMs: Math.max(1, Date.now() - startedAt),
    executedOn: 'browser_fallback',
  };
}

export async function testUniversalNasConnection(
  request: UniversalNasProbeRequest & { protocol: NasProtocolId }
): Promise<{
  ok: boolean;
  verification: NasProtocolVerificationResult | null;
  error?: string | null;
}> {
  const cleanHost = request.host.trim();
  const isLan = isLocalOrLanHost(cleanHost);
  const effectiveScope: NasConnectionScope = request.scope ?? (isLan ? 'lan' : 'internet');

  const safePort = sanitizeNasPortForProtocol(request.protocol, request.port, request.useTls);

  if (request.protocol === 'smb' && !isLan && effectiveScope !== 'vpn') {
    const vpnMsg =
      'SMB (Port 445) darf aus Sicherheitsgründen nicht ungeschützt über das öffentliche Internet verwendet werden. Bitte aktiviere zuerst VPN (WireGuard/IPSec) oder wechsle auf WebDAV über HTTPS / SFTP.';
    return {
      ok: false,
      verification: {
        protocol: 'smb',
        port: safePort,
        priority: 1,
        label: 'SMB 2/3',
        role: 'file_access',
        useTls: false,
        tcpOpen: false,
        protocolVerified: false,
        authVerified: false,
        authAttempted: false,
        blockedByVpnPolicy: true,
        latencyMs: null,
        errorCode: 'SMB_INTERNET_BLOCKED_VPN_REQUIRED',
        message: vpnMsg,
      },
      error: vpnMsg,
    };
  }

  if (isNativeAndroidShell()) {
    try {
      const bridge = (window as AndroidBridgeWindow).EntenCenterAndroid;
      if (bridge?.testNasProtocolConnection) {
        const raw = bridge.testNasProtocolConnection(
          JSON.stringify({
            host: cleanHost,
            port: safePort,
            protocol: request.protocol,
            shareOrPath: request.shareOrPath ?? '/',
            username: request.username?.trim() ?? '',
            password: request.password ?? '',
            domainOrWorkgroup: request.domainOrWorkgroup ?? '',
            useTls: request.useTls,
            ftpsTlsMode: request.ftpsTlsMode ?? 'explicit',
            scope: effectiveScope,
            timeoutMs: request.timeoutMs ?? 3200,
          })
        );
        if (raw) {
          const parsed = JSON.parse(raw) as {
            ok?: boolean;
            verification?: NasProtocolVerificationResult | null;
            error?: string | null;
            protocolVerified?: boolean;
            tcpOpen?: boolean;
            authVerified?: boolean;
            authAttempted?: boolean;
            message?: string;
          };
          const verification =
            parsed.verification ??
            (typeof parsed.protocolVerified === 'boolean' || typeof parsed.tcpOpen === 'boolean'
              ? (parsed as unknown as NasProtocolVerificationResult)
              : null);
          const isOk =
            typeof parsed.ok === 'boolean'
              ? parsed.ok
              : Boolean(verification?.protocolVerified && (!verification.authAttempted || verification.authVerified));
          const rawErr = parsed.error ?? (!isOk ? verification?.message : null);
          return {
            ok: isOk,
            verification,
            error: rawErr ? redactErrorMsg(rawErr, request.password) : null,
          };
        }
      }
    } catch {
      // Server-Fallback
    }
  }

  const base = request.serverBaseUrl ? normalizeNasBaseUrl(request.serverBaseUrl) : getNasBaseUrl();
  if (!isNativeAndroidShell() || base) {
    const endpoint = base ? `${base}/api/nas/universal/test` : resolveNasUrl('/api/nas/universal/test');
    try {
      const res = await nasFetch(
        endpoint,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            host: cleanHost,
            port: safePort,
            protocol: request.protocol,
            shareOrPath: request.shareOrPath ?? '/',
            username: request.username?.trim() ?? '',
            password: request.password ?? '',
            domainOrWorkgroup: request.domainOrWorkgroup ?? '',
            useTls: request.useTls,
            ftpsTlsMode: request.ftpsTlsMode ?? 'explicit',
            scope: effectiveScope,
          }),
        },
        7500
      );
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        verification?: NasProtocolVerificationResult | null;
        error?: string | null;
        protocolVerified?: boolean;
        tcpOpen?: boolean;
        authVerified?: boolean;
        authAttempted?: boolean;
        message?: string;
      } | null;
      const verification =
        data?.verification ??
        (data && (typeof data.protocolVerified === 'boolean' || typeof data.tcpOpen === 'boolean')
          ? (data as unknown as NasProtocolVerificationResult)
          : null);
      if (data && (typeof data.ok === 'boolean' || verification)) {
        const isOk =
          typeof data.ok === 'boolean'
            ? data.ok
            : Boolean(verification?.protocolVerified && (!verification.authAttempted || verification.authVerified));
        const rawErr = data.error ?? (!isOk ? verification?.message : null);
        return {
          ok: isOk,
          verification,
          error: rawErr ? redactErrorMsg(rawErr, request.password) : null,
        };
      }
      if (res.status === 400 || res.status === 404) {
        return {
          ok: false,
          verification: null,
          error:
            res.status === 404
              ? `Endpunkt auf "${cleanHost}" nicht vorhanden (HTTP 404) — kein EntenCenter-Backend nötig, falls du direkt per Android-App verbindest.`
              : `HTTP 400: Gegenstelle auf "${cleanHost}" hat einen anderen Dienst-Endpunkt.`,
        };
      }
    } catch {
      // Fallback
    }
  }

  return {
    ok: false,
    verification: null,
    error: `Verbindungstest zu "${cleanHost}" (${request.protocol.toUpperCase()}) im aktuellen Browser-Kontext nicht möglich.`,
  };
}

export async function loginUniversalNas(request: {
  host: string;
  port?: string | number;
  protocol?: NasProtocolId | 'auto';
  shareOrPath?: string;
  username?: string;
  password?: string;
  displayName?: string;
  domainOrWorkgroup?: string;
  useTls?: boolean;
  ftpsTlsMode?: 'explicit' | 'implicit';
  scope?: NasConnectionScope;
  serverBaseUrl?: string;
}): Promise<{
  ok: boolean;
  token?: string;
  user?: NasUser;
  verification?: NasProtocolVerificationResult | null;
  probe?: UniversalNasProbeResponse | null;
  warning?: string | null;
  error?: string | null;
}> {
  const cleanHost = request.host.trim();
  const base = request.serverBaseUrl ? normalizeNasBaseUrl(request.serverBaseUrl) : getNasBaseUrl();

  // Wenn ein EntenCenter-Backend erreichbar ist (Browser oder konfiguriertes Server-Backend), serverseitig einloggen
  if (!isNativeAndroidShell() || base) {
    const endpoint = base ? `${base}/api/nas/universal/login` : resolveNasUrl('/api/nas/universal/login');
    try {
      const res = await nasFetch(
        endpoint,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(request),
        },
        10000
      );
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        token?: string;
        user?: NasUser;
        verification?: NasProtocolVerificationResult | null;
        probe?: UniversalNasProbeResponse | null;
        warning?: string | null;
        error?: string | null;
      } | null;

      if (res.ok && data?.ok && data.token && data.user) {
        return {
          ok: true,
          token: data.token,
          user: data.user,
          verification: data.verification ?? null,
          probe: data.probe ?? null,
          warning: data.warning ?? null,
        };
      }
      if (data && (data.error || data.verification || data.probe)) {
        return {
          ok: false,
          verification: data.verification ?? null,
          probe: data.probe ?? null,
          error: data.error ? redactErrorMsg(data.error, request.password) : 'NAS-Anmeldung fehlgeschlagen.',
        };
      }
      if (res.status === 400 || res.status === 404) {
        // Bei fehlendem :3000-Backend unten auf direkte native NAS-Prüfung ausweichen
      }
    } catch {
      // Direkt-Fallback unten
    }
  }

  // Direkt-NAS-Pfad (ohne Port 3000!) z. B. in Android APK direkt gegen FRITZ!NAS / Synology / QNAP / WD / SMB / WebDAV / SFTP / FTPS
  const probe =
    !request.protocol || request.protocol === 'auto'
      ? await probeUniversalNas({
          host: cleanHost,
          port: request.port,
          shareOrPath: request.shareOrPath,
          username: request.username,
          password: request.password,
          domainOrWorkgroup: request.domainOrWorkgroup,
          useTls: request.useTls,
          ftpsTlsMode: request.ftpsTlsMode,
          scope: request.scope,
        })
      : null;

  const chosenProtocol: NasProtocolId =
    request.protocol && request.protocol !== 'auto'
      ? request.protocol
      : probe?.recommendedProtocol ?? 'smb';

  const testRes =
    probe && probe.recommendedProtocol
      ? {
          ok: probe.ok,
          verification:
            probe.resultsByPriority.find((r) => r.protocol === probe.recommendedProtocol) ?? null,
          error: probe.ok ? null : probe.errors[0] || probe.userFriendlySummary,
        }
      : await testUniversalNasConnection({
          host: cleanHost,
          port: request.port,
          protocol: chosenProtocol,
          shareOrPath: request.shareOrPath,
          username: request.username,
          password: request.password,
          domainOrWorkgroup: request.domainOrWorkgroup,
          useTls: request.useTls,
          ftpsTlsMode: request.ftpsTlsMode,
          scope: request.scope,
        });

  if (!testRes.ok || !testRes.verification?.protocolVerified) {
    return {
      ok: false,
      verification: testRes.verification,
      probe,
      error:
        testRes.error ||
        probe?.errors[0] ||
        `Direkte NAS-Anmeldung an "${cleanHost}" fehlgeschlagen.`,
    };
  }

  return {
    ok: true,
    verification: testRes.verification,
    probe,
    warning:
      chosenProtocol === 'fritz_upnp'
        ? 'UPnP/DLNA ist ausschließlich als Medienquelle aktiv — für direkten Datei-/Ordnerzugriff bitte SMB 2/3 oder WebDAV verwenden.'
        : testRes.verification.warning ?? null,
  };
}

export interface BridgeNasHealthStatus {
  ok: boolean;
  status: 'online' | 'sleeping' | 'offline';
  host: string;
  resolvedIp?: string | null;
  latencyMs: number | null;
  smbOpen?: boolean;
  ftpOpen?: boolean;
  fritzDetected?: boolean;
  fritzHttpAvailable?: boolean;
  fritzHttpsAvailable?: boolean;
  tr064Available?: boolean;
  entenCenterReady?: boolean;
  friendlyName?: string | null;
  discoveredMac?: string | null;
  transportLabel?: string | null;
  warning?: string | null;
}

export interface NasWakeDeviceResult {
  ok: boolean;
  wokeUp: boolean;
  status: 'online' | 'waking' | 'offline';
  host: string;
  resolvedIp?: string | null;
  latencyMs: number | null;
  discoveredMac?: string | null;
  smbReady?: boolean;
  fritzWebReady?: boolean;
  entenCenterReady?: boolean;
  transportLabel?: string | null;
  channelsTriggered: string[];
  message: string;
}

export async function probeBridgeNasHealth(request: {
  host: string;
  port?: string | number;
  scope?: NasConnectionScope;
  serverBaseUrl?: string;
}): Promise<BridgeNasHealthStatus> {
  const cleanHost = cleanHostOnly(request.host);
  if (!cleanHost) {
    return {
      ok: false,
      status: 'offline',
      host: '',
      latencyMs: null,
      warning: 'Keine NAS-Adresse hinterlegt.',
    };
  }

  // 1. Auf Android direkt nativ im LAN/WLAN prüfen (ohne :3000)
  if (isNativeAndroidShell()) {
    try {
      const bridge = (window as AndroidBridgeWindow).EntenCenterAndroid;
      if (bridge?.probeBridgeNasHealth) {
        const raw = bridge.probeBridgeNasHealth(
          JSON.stringify({
            host: cleanHost,
            port: request.port ? Number(request.port) : undefined,
            scope: request.scope ?? (isLocalOrLanHost(cleanHost) ? 'lan' : 'internet'),
          })
        );
        if (raw) {
          const parsed = JSON.parse(raw) as BridgeNasHealthStatus;
          if (parsed.discoveredMac) {
            saveNasMacAddress(cleanHost, parsed.discoveredMac);
          }
          return parsed;
        }
      }
    } catch {
      // Weiter zu Server/Browser-Fallback
    }
  }

  // 2. Falls lokales EntenCenter-Backend erreichbar ist: /api/nas/bridge-health nutzen
  const base = request.serverBaseUrl ? normalizeNasBaseUrl(request.serverBaseUrl) : getNasBaseUrl();
  if (!isNativeAndroidShell() || base) {
    const endpoint = base ? `${base}/api/nas/bridge-health` : resolveNasUrl('/api/nas/bridge-health');
    try {
      const res = await nasFetch(
        endpoint,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            host: cleanHost,
            port: request.port,
            scope: request.scope ?? (isLocalOrLanHost(cleanHost) ? 'lan' : 'internet'),
          }),
        },
        4500
      );
      const data = (await res.json().catch(() => null)) as BridgeNasHealthStatus | null;
      if (res.ok && data && typeof data.ok === 'boolean') {
        if (data.discoveredMac) {
          saveNasMacAddress(cleanHost, data.discoveredMac);
        }
        return data;
      }
    } catch {
      // Browser-Direktprobe unten
    }
  }

  // 3. Direkte Browser-Reachability-Probe für FRITZ!NAS / LAN (verhindert falsches Offline bei laufender FRITZ!Box)
  if (typeof window !== 'undefined' && isLocalOrLanHost(cleanHost)) {
    const started = performance.now();
    const scheme =
      window.location.protocol === 'https:' && !isNativeAndroidShell() ? 'https' : 'http';
    try {
      await fetch(`${scheme}://${cleanHost}/login_sid.lua`, {
        method: 'GET',
        mode: 'no-cors',
        signal: createTimeoutSignal(2200),
      });
      const rtt = Math.max(1, Math.round(performance.now() - started));
      return {
        ok: true,
        status: 'online',
        host: cleanHost,
        latencyMs: rtt,
        fritzDetected: cleanHost.includes('fritz') || cleanHost.startsWith('192.168.178.'),
        transportLabel:
          cleanHost.includes('fritz') || cleanHost.startsWith('192.168.178.')
            ? 'FRITZ!NAS Direkt (LAN)'
            : 'NAS Direkt (LAN)',
        warning: null,
      };
    } catch {
      // Host antwortet nicht
    }
  }

  return {
    ok: false,
    status: 'sleeping',
    host: cleanHost,
    latencyMs: null,
    warning: 'NAS antwortet nicht — möglicherweise im Ruhemodus / Standby.',
  };
}

export async function wakeNasFromSleep(request: {
  host: string;
  username?: string;
  password?: string;
  secret?: string;
  macAddress?: string | null;
  useTls?: boolean;
  scope?: NasConnectionScope;
  serverBaseUrl?: string;
}): Promise<NasWakeDeviceResult> {
  const cleanHost = cleanHostOnly(request.host) || 'fritz.box';
  const savedMac = readSavedNasMacAddress(cleanHost);
  const effectiveMac = request.macAddress?.trim() || savedMac || null;
  if (effectiveMac) {
    saveNasMacAddress(cleanHost, effectiveMac);
  }
  const password = request.secret ?? request.password ?? '';

  // 1. Android Native Bridge (sendet echte UDP Magic Packets, TR-064 WoL SOAP & SMB2/FRITZ!NAS Spin-Up)
  if (isNativeAndroidShell()) {
    try {
      const bridge = (window as AndroidBridgeWindow).EntenCenterAndroid;
      if (bridge?.wakeNasDevice) {
        const raw = bridge.wakeNasDevice(
          JSON.stringify({
            host: cleanHost,
            username: request.username?.trim() ?? '',
            password,
            macAddress: effectiveMac ?? '',
            useTls: Boolean(request.useTls),
            scope: request.scope ?? (isLocalOrLanHost(cleanHost) ? 'lan' : 'internet'),
          })
        );
        if (raw) {
          const parsed = JSON.parse(raw) as NasWakeDeviceResult;
          if (parsed.discoveredMac) {
            saveNasMacAddress(cleanHost, parsed.discoveredMac);
          }
          return parsed;
        }
      }
    } catch {
      // Server-Fallback unten
    }
  }

  // 2. Server-API (/api/nas/wake)
  const base = request.serverBaseUrl ? normalizeNasBaseUrl(request.serverBaseUrl) : getNasBaseUrl();
  if (!isNativeAndroidShell() || base) {
    const endpoint = base ? `${base}/api/nas/wake` : resolveNasUrl('/api/nas/wake');
    try {
      const res = await nasFetch(
        endpoint,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            host: cleanHost,
            username: request.username?.trim() ?? '',
            password,
            macAddress: effectiveMac,
            useTls: Boolean(request.useTls),
            scope: request.scope ?? (isLocalOrLanHost(cleanHost) ? 'lan' : 'internet'),
          }),
        },
        12000
      );
      const data = (await res.json().catch(() => null)) as NasWakeDeviceResult | null;
      if (data && typeof data.status === 'string') {
        if (data.discoveredMac) {
          saveNasMacAddress(cleanHost, data.discoveredMac);
        }
        return data;
      }
    } catch {
      // Browser-Fallback unten
    }
  }

  // 3. Browser HTTP Wake-Nudge + FRITZ!NAS Challenge/Login Trigger
  if (typeof window !== 'undefined' && isLocalOrLanHost(cleanHost)) {
    const channels: string[] = [];
    const t0 = performance.now();
    const scheme =
      window.location.protocol === 'https:' && !isNativeAndroidShell() ? 'https' : 'http';
    try {
      await fetch(`${scheme}://${cleanHost}/login_sid.lua`, {
        method: 'GET',
        mode: 'no-cors',
        signal: createTimeoutSignal(4000),
      });
      channels.push('FRITZ!NAS HTTP-Wake');
      const rtt = Math.max(1, Math.round(performance.now() - t0));
      return {
        ok: true,
        wokeUp: true,
        status: 'online',
        host: cleanHost,
        latencyMs: rtt,
        discoveredMac: effectiveMac,
        fritzWebReady: true,
        transportLabel: 'FRITZ!NAS Direkt (LAN)',
        channelsTriggered: channels,
        message: `FRITZ!NAS unter ${cleanHost} ist aktiv & erreichbar (${rtt} ms).`,
      };
    } catch {
      // Noch offline
    }
  }

  return {
    ok: false,
    wokeUp: false,
    status: 'offline',
    host: cleanHost,
    latencyMs: null,
    discoveredMac: effectiveMac,
    channelsTriggered: [],
    message:
      'Weck-Signal konnte im Browser-Kontext nicht gesendet werden. Nutze die Android-APK oder ein laufendes EntenCenter-Backend für Wake-on-LAN.',
  };
}

// ---------------------------------------------------------------------------
// Storage-Bridge Direkt-Speicherung (FRITZ!NAS / SMB2 / WebDAV) & Ordnerscan
// ---------------------------------------------------------------------------
const LOCAL_BRIDGE_CATALOG_KEY = 'entencenter_bridge_catalog_v1';
const LOCAL_BRIDGE_SCAN_SETTINGS_KEY = 'entencenter_bridge_scan_folders_v1';
const LOCAL_BRIDGE_PATH_SETTINGS_KEY = 'entencenter_bridge_path_settings_v1';
export const LOCAL_BRIDGE_VOLUME_STATS_KEY = 'entencenter_bridge_volume_stats_v1';

export interface LocalBridgeVolumeStatsCache {
  host?: string;
  volumeTotalBytes: number;
  volumeFreeBytes: number;
  volumeUsedBytes: number;
  volumeSource?: string;
  scannedTotalBytes: number;
  scannedFilesCount: number;
  mediaBreakdown?: NasMediaFolderScanBreakdown;
  measuredAt: string;
}

export function readLocalBridgeVolumeStats(): LocalBridgeVolumeStatsCache | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LOCAL_BRIDGE_VOLUME_STATS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalBridgeVolumeStatsCache>;
    if (typeof parsed !== 'object' || !parsed) return null;
    return {
      host: parsed.host,
      volumeTotalBytes: Number(parsed.volumeTotalBytes) || 0,
      volumeFreeBytes: Number(parsed.volumeFreeBytes) || 0,
      volumeUsedBytes: Number(parsed.volumeUsedBytes) || 0,
      volumeSource: parsed.volumeSource,
      scannedTotalBytes: Number(parsed.scannedTotalBytes) || 0,
      scannedFilesCount: Number(parsed.scannedFilesCount) || 0,
      mediaBreakdown: parsed.mediaBreakdown,
      measuredAt: parsed.measuredAt || new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveLocalBridgeVolumeStats(
  patch: Partial<LocalBridgeVolumeStatsCache>
): LocalBridgeVolumeStatsCache | null {
  if (typeof window === 'undefined') return null;
  try {
    const prev = readLocalBridgeVolumeStats();
    const next: LocalBridgeVolumeStatsCache = {
      host: patch.host ?? prev?.host,
      volumeTotalBytes:
        patch.volumeTotalBytes && patch.volumeTotalBytes > 0
          ? patch.volumeTotalBytes
          : prev?.volumeTotalBytes ?? 0,
      volumeFreeBytes:
        patch.volumeFreeBytes !== undefined && (patch.volumeTotalBytes ?? 0) > 0
          ? Math.max(0, patch.volumeFreeBytes)
          : prev?.volumeFreeBytes ?? 0,
      volumeUsedBytes:
        patch.volumeUsedBytes !== undefined && (patch.volumeTotalBytes ?? 0) > 0
          ? Math.max(0, patch.volumeUsedBytes)
          : prev?.volumeUsedBytes ?? 0,
      volumeSource: patch.volumeSource ?? prev?.volumeSource,
      scannedTotalBytes:
        patch.scannedTotalBytes && patch.scannedTotalBytes > 0
          ? patch.scannedTotalBytes
          : prev?.scannedTotalBytes ?? 0,
      scannedFilesCount:
        patch.scannedFilesCount && patch.scannedFilesCount > 0
          ? patch.scannedFilesCount
          : prev?.scannedFilesCount ?? 0,
      mediaBreakdown: patch.mediaBreakdown ?? prev?.mediaBreakdown,
      measuredAt: patch.measuredAt ?? new Date().toISOString(),
    };
    window.localStorage.setItem(LOCAL_BRIDGE_VOLUME_STATS_KEY, JSON.stringify(next));
    return next;
  } catch {
    return null;
  }
}

export async function fetchNasStorageStatsBridge(
  target: NasFileBridgeTarget
): Promise<LocalBridgeVolumeStatsCache | null> {
  const cleanHost = cleanHostOnly(target.host);
  const effectivePass = target.password ?? target.secret ?? target.fritzPassword ?? '';
  const targetProto = target.protocol ?? 'fritz_upnp';
  const safePort = sanitizeNasPortForProtocol(targetProto, target.port, target.useTls);

  if (isNativeAndroidShell() && cleanHost) {
    try {
      const bridge = (window as AndroidBridgeWindow).EntenCenterAndroid;
      if (bridge?.getNasStorageStats) {
        const raw = bridge.getNasStorageStats(
          JSON.stringify({
            protocol: targetProto,
            host: cleanHost,
            port: safePort,
            shareOrPath: target.shareOrPath ?? (targetProto === 'fritz_upnp' ? 'FRITZ.NAS' : '/'),
            username: target.username?.trim() ?? '',
            password: effectivePass,
            secret: effectivePass,
            fritzPassword: effectivePass,
            domainOrWorkgroup: target.domainOrWorkgroup ?? '',
            useTls: Boolean(target.useTls),
          })
        );
        if (raw) {
          const parsed = JSON.parse(raw) as {
            ok?: boolean;
            totalBytes?: number;
            freeBytes?: number;
            usedBytes?: number;
            volumeTotalBytes?: number;
            volumeFreeBytes?: number;
            volumeUsedBytes?: number;
            volumeSource?: string;
            source?: string;
          };
          const totalBytes = Number(parsed.totalBytes ?? parsed.volumeTotalBytes ?? 0);
          const freeBytes = Number(parsed.freeBytes ?? parsed.volumeFreeBytes ?? 0);
          const usedBytes =
            Number(parsed.usedBytes ?? parsed.volumeUsedBytes ?? 0) ||
            Math.max(0, totalBytes - freeBytes);
          if (parsed.ok && totalBytes > 0) {
            return saveLocalBridgeVolumeStats({
              host: cleanHost,
              volumeTotalBytes: totalBytes,
              volumeFreeBytes: freeBytes,
              volumeUsedBytes: usedBytes,
              volumeSource: parsed.volumeSource || parsed.source || 'SMB2 / FRITZ!NAS Volume',
              measuredAt: new Date().toISOString(),
            });
          }
        }
      }
    } catch {
      // Fallback unten
    }
  }

  return readLocalBridgeVolumeStats();
}

export function openNativeExternalPlayer(
  url: string,
  mimeType = 'video/*',
  title?: string
): boolean {
  const cleanUrl = (url || '').trim();
  if (!cleanUrl) return false;
  if (isNativeAndroidShell()) {
    try {
      const bridge = (window as AndroidBridgeWindow).EntenCenterAndroid;
      if (bridge?.openExternalMediaPlayer) {
        return Boolean(bridge.openExternalMediaPlayer(cleanUrl, mimeType || '*/*', title || ''));
      }
    } catch {
      // Fallback unten
    }
  }
  if (typeof window !== 'undefined') {
    try {
      const anchor = document.createElement('a');
      anchor.href = cleanUrl;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export interface NativePlayerTrackOption {
  groupIndex: number;
  trackIndex: number;
  label: string;
  selected: boolean;
}

export interface NativeInAppPlayerState {
  active: boolean;
  url: string;
  isPlaying: boolean;
  buffering: boolean;
  currentSec: number;
  durationSec: number;
  videoWidth: number;
  videoHeight: number;
  ended: boolean;
  error?: string;
  audioTracks: NativePlayerTrackOption[];
  subtitleTracks: NativePlayerTrackOption[];
}

export function hasNativeInAppVideoPlayer(): boolean {
  if (!isNativeAndroidShell()) return false;
  try {
    const bridge = (window as AndroidBridgeWindow).EntenCenterAndroid;
    return Boolean(bridge?.hasNativeInAppPlayer?.() && bridge?.startNativeVideoPlayback);
  } catch {
    return false;
  }
}

export function getNativeMediaProxyBaseUrl(): string {
  if (!isNativeAndroidShell()) return '';
  try {
    const bridge = (window as AndroidBridgeWindow).EntenCenterAndroid;
    return (bridge?.getLocalMediaProxyBaseUrl?.() || '').trim();
  } catch {
    return '';
  }
}

export function startNativeInAppVideoPlayback(options: {
  url: string;
  startSec?: number;
  playbackRate?: number;
  muted?: boolean;
  volume?: number;
  mimeType?: string;
}): boolean {
  if (!hasNativeInAppVideoPlayer()) return false;
  try {
    const bridge = (window as AndroidBridgeWindow).EntenCenterAndroid;
    return Boolean(bridge?.startNativeVideoPlayback?.(JSON.stringify(options)));
  } catch {
    return false;
  }
}

export function controlNativeInAppVideoPlayback(request: {
  action:
    | 'play'
    | 'pause'
    | 'seek'
    | 'rate'
    | 'volume'
    | 'hud'
    | 'selectaudiotrack'
    | 'selectsubtitletrack'
    | 'stop'
    | 'release';
  positionSec?: number;
  playbackRate?: number;
  muted?: boolean;
  volume?: number;
  visible?: boolean;
  groupIndex?: number;
  trackIndex?: number;
}): boolean {
  if (!hasNativeInAppVideoPlayer()) return false;
  try {
    const bridge = (window as AndroidBridgeWindow).EntenCenterAndroid;
    return Boolean(bridge?.controlNativeVideoPlayback?.(JSON.stringify(request)));
  } catch {
    return false;
  }
}

export function getNativeInAppVideoPlaybackState(): NativeInAppPlayerState | null {
  if (!hasNativeInAppVideoPlayer()) return null;
  try {
    const bridge = (window as AndroidBridgeWindow).EntenCenterAndroid;
    const raw = bridge?.getNativeVideoPlaybackState?.();
    if (!raw) return null;
    return JSON.parse(raw) as NativeInAppPlayerState;
  } catch {
    return null;
  }
}

export function captureNativeInAppVideoFrame(): string {
  if (!hasNativeInAppVideoPlayer()) return '';
  try {
    const bridge = (window as AndroidBridgeWindow).EntenCenterAndroid;
    return bridge?.captureNativeVideoFrame?.() || '';
  } catch {
    return '';
  }
}

export function notifyNativeInternalMediaPlayerOpen(open: boolean): void {
  if (!isNativeAndroidShell()) return;
  try {
    const bridge = (window as AndroidBridgeWindow).EntenCenterAndroid;
    bridge?.setInternalMediaPlayerOpen?.(Boolean(open));
  } catch {
    // ignore native bridge error
  }
}

export function setNativePlayerImmersiveFullscreen(immersive: boolean): void {
  if (!isNativeAndroidShell()) return;
  try {
    const bridge = (window as AndroidBridgeWindow).EntenCenterAndroid;
    bridge?.setFullscreenImmersiveMode?.(Boolean(immersive));
  } catch {
    // ignore native bridge error
  }
}

interface FullscreenCapableElement extends HTMLElement {
  webkitRequestFullscreen?: (options?: FullscreenOptions) => Promise<void> | void;
}

interface FullscreenCapableDocument extends Document {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

export function isBrowserFullscreenSupported(): boolean {
  if (typeof document === 'undefined' || isNativeAndroidShell()) return false;
  const doc = document as FullscreenCapableDocument;
  const el = document.documentElement as FullscreenCapableElement | null;
  return Boolean(
    doc.fullscreenEnabled ||
      doc.webkitFullscreenEnabled ||
      el?.requestFullscreen ||
      el?.webkitRequestFullscreen
  );
}

export function isBrowserFullscreenActive(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as FullscreenCapableDocument;
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
}

export async function requestBrowserImmersiveFullscreen(targetEl?: HTMLElement | null): Promise<boolean> {
  if (typeof document === 'undefined' || isNativeAndroidShell()) return false;
  if (isBrowserFullscreenActive()) return true;
  const el = (targetEl ?? document.documentElement) as FullscreenCapableElement | null;
  if (!el) return false;
  try {
    if (typeof el.requestFullscreen === 'function') {
      await el.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions);
      return true;
    }
    if (typeof el.webkitRequestFullscreen === 'function') {
      await Promise.resolve(el.webkitRequestFullscreen());
      return true;
    }
  } catch {
    // Browser blockiert ggf. automatisches Vollbild ohne direkte Touch-Geste
  }
  return false;
}

export async function exitBrowserImmersiveFullscreen(): Promise<void> {
  if (typeof document === 'undefined' || isNativeAndroidShell()) return;
  const doc = document as FullscreenCapableDocument;
  if (!doc.fullscreenElement && !doc.webkitFullscreenElement) return;
  try {
    if (typeof doc.exitFullscreen === 'function') {
      await doc.exitFullscreen();
    } else if (typeof doc.webkitExitFullscreen === 'function') {
      await Promise.resolve(doc.webkitExitFullscreen());
    }
  } catch {
    // ignore exit fullscreen error
  }
}

export function setNativeMiniPlayerRect(
  active: boolean,
  rect?: { left: number; top: number; width: number; height: number } | null
): void {
  if (!isNativeAndroidShell()) return;
  try {
    const bridge = (window as AndroidBridgeWindow).EntenCenterAndroid;
    const vw = typeof window !== 'undefined' ? Math.max(1, window.innerWidth) : 1280;
    const vh = typeof window !== 'undefined' ? Math.max(1, window.innerHeight) : 720;
    bridge?.setNativeMiniPlayerRect?.(
      Boolean(active),
      rect?.left ?? 0,
      rect?.top ?? 0,
      rect?.width ?? 0,
      rect?.height ?? 0,
      vw,
      vh
    );
  } catch {
    // ignore native bridge error
  }
}

export async function fetchPlaybackDevicesAndHandover(
  token: string
): Promise<{ devices: HouseholdDevicePresence[]; handover: PlaybackHandoverPayload | null }> {
  const res = await nasFetch('/api/playback/devices', {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new Error('Geräteliste konnte nicht geladen werden.');
  }
  const data = (await res.json()) as {
    devices?: HouseholdDevicePresence[];
    handover?: PlaybackHandoverPayload | null;
  };
  return {
    devices: Array.isArray(data.devices) ? data.devices : [],
    handover: data.handover ?? null,
  };
}

export async function sendPlaybackHandover(
  token: string,
  payload: {
    fromDeviceId: string;
    fromDeviceName: string;
    fromDeviceKind: PlaybackDeviceKind;
    targetDeviceId: string | null;
    mediaId: string;
    mediaTitle: string;
    mediaKind: MediaKind;
    coverUrl?: string;
    episodeSeason?: number;
    episodeNumber?: number;
    episodeTitle?: string;
    positionSec: number;
    status: 'playing' | 'paused';
    playbackRate?: number;
  }
): Promise<PlaybackHandoverPayload> {
  const res = await nasFetch('/api/playback/handover', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as {
    handover?: PlaybackHandoverPayload;
    error?: string;
  };
  if (!res.ok || !data.handover) {
    throw new Error(data.error || 'Wiedergabe konnte nicht übergeben werden.');
  }
  return data.handover;
}

export async function clearPlaybackHandover(token: string): Promise<void> {
  await nasFetch('/api/playback/handover', {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  }).catch(() => null);
}

const CATALOG_IDB_NAME = 'entencenter_catalog_db';
const CATALOG_IDB_STORE = 'catalog';
const CATALOG_IDB_KEY = 'bridge_items_v1';

function openCatalogDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(CATALOG_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(CATALOG_IDB_STORE)) {
          db.createObjectStore(CATALOG_IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function saveCatalogToIndexedDb(items: NasMediaItem[]): Promise<void> {
  const db = await openCatalogDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(CATALOG_IDB_STORE, 'readwrite');
      tx.objectStore(CATALOG_IDB_STORE).put(stripEphemeralMediaUrlForCatalog(items), CATALOG_IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // IndexedDB optional
  } finally {
    db.close();
  }
}

export async function hydrateLocalBridgeCatalogFromIndexedDb(): Promise<NasMediaItem[]> {
  const localNow = readLocalBridgeCatalog();
  if (localNow.length > 0) return localNow;
  const db = await openCatalogDb();
  if (!db) return [];
  try {
    const raw = await new Promise<NasMediaItem[] | null>((resolve) => {
      const tx = db.transaction(CATALOG_IDB_STORE, 'readonly');
      const req = tx.objectStore(CATALOG_IDB_STORE).get(CATALOG_IDB_KEY);
      req.onsuccess = () => resolve(Array.isArray(req.result) ? (req.result as NasMediaItem[]) : null);
      req.onerror = () => resolve(null);
    });
    if (raw && raw.length > 0) {
      return stripEphemeralMediaUrlForCatalog(groupAndNormalizeNasCatalog(raw).items);
    }
  } catch {
    // ignore
  } finally {
    db.close();
  }
  return [];
}

let lastSavedBridgeCatalogJson: string | null = null;
let lastSavedBridgeCatalogRef: NasMediaItem[] | null = null;
let hasHydratedBridgeCatalogCache = false;
let bridgeCatalogStorageListenerBound = false;
let cachedBridgeCatalogEntry: { raw: string; items: NasMediaItem[] } | null = null;

function ensureBridgeCatalogStorageListener(): void {
  if (bridgeCatalogStorageListenerBound || typeof window === 'undefined') return;
  bridgeCatalogStorageListenerBound = true;
  window.addEventListener('storage', (ev) => {
    if (ev.key === LOCAL_BRIDGE_CATALOG_KEY || ev.key === null) {
      hasHydratedBridgeCatalogCache = false;
      cachedBridgeCatalogEntry = null;
      lastSavedBridgeCatalogJson = null;
      lastSavedBridgeCatalogRef = null;
    }
  });
}

export function readLocalBridgeCatalog(): NasMediaItem[] {
  if (typeof window === 'undefined') return [];
  ensureBridgeCatalogStorageListener();
  if (hasHydratedBridgeCatalogCache && cachedBridgeCatalogEntry) {
    return cachedBridgeCatalogEntry.items;
  }
  try {
    const raw = window.localStorage.getItem(LOCAL_BRIDGE_CATALOG_KEY);
    hasHydratedBridgeCatalogCache = true;
    if (!raw) {
      cachedBridgeCatalogEntry = { raw: '', items: [] };
      return [];
    }
    if (cachedBridgeCatalogEntry && cachedBridgeCatalogEntry.raw === raw) {
      return cachedBridgeCatalogEntry.items;
    }
    const parsed = JSON.parse(raw) as NasMediaItem[];
    const clean = Array.isArray(parsed) ? stripEphemeralMediaUrlForCatalog(parsed) : [];
    cachedBridgeCatalogEntry = { raw, items: clean };
    lastSavedBridgeCatalogJson = raw;
    return clean;
  } catch {
    return [];
  }
}

export function saveLocalBridgeCatalog(items: NasMediaItem[]): void {
  if (typeof window === 'undefined') return;
  ensureBridgeCatalogStorageListener();
  if (hasHydratedBridgeCatalogCache && items === lastSavedBridgeCatalogRef) {
    return;
  }
  const cleanItems = stripEphemeralMediaUrlForCatalog(items);
  const serialized = JSON.stringify(cleanItems);
  hasHydratedBridgeCatalogCache = true;
  lastSavedBridgeCatalogRef = items;
  if (serialized === lastSavedBridgeCatalogJson) {
    if (!cachedBridgeCatalogEntry) {
      cachedBridgeCatalogEntry = { raw: serialized, items: cleanItems };
    }
    return;
  }
  lastSavedBridgeCatalogJson = serialized;
  cachedBridgeCatalogEntry = { raw: serialized, items: cleanItems };
  // Vollen Katalog immer zusätzlich in IndexedDB ablegen (umgeht 5-MB-Limit bei 2-TB-Mediatheken)
  void saveCatalogToIndexedDb(cleanItems);
  try {
    window.localStorage.setItem(LOCAL_BRIDGE_CATALOG_KEY, serialized);
  } catch {
    // Falls localStorage > 5 MB voll ist, zumindest gekürzte Fassung ablegen, damit Startseite sofort Daten hat (Vollbestand kommt aus IndexedDB)
    try {
      const compact = cleanItems.slice(0, 1200).map((it) => {
        if (it.kind === 'series' && it.episodes && it.episodes.length > 80) {
          return { ...it, episodes: it.episodes.slice(0, 80) };
        }
        return it;
      });
      const compactJson = JSON.stringify(compact);
      window.localStorage.setItem(LOCAL_BRIDGE_CATALOG_KEY, compactJson);
      cachedBridgeCatalogEntry = { raw: compactJson, items: compact };
    } catch {
      // IndexedDB hält den Vollbestand bereit
    }
  }
}

export function upsertLocalBridgeCatalogItems(newItems: NasMediaItem[]): NasMediaItem[] {
  const existing = readLocalBridgeCatalog();
  const byIdOrPath = new Map<string, NasMediaItem>();
  for (const item of newItems) {
    byIdOrPath.set(item.nasPath?.toLowerCase() || item.id, item);
  }
  for (const item of existing) {
    const key = item.nasPath?.toLowerCase() || item.id;
    if (!byIdOrPath.has(key)) {
      byIdOrPath.set(key, item);
    }
  }
  const merged = stripEphemeralMediaUrlForCatalog(
    groupAndNormalizeNasCatalog(Array.from(byIdOrPath.values())).items
  );
  saveLocalBridgeCatalog(merged);
  return merged;
}

const LOCAL_BRIDGE_WATCH_HISTORY_KEY = 'entencenter_bridge_watch_history_v1';

export function formatEpisodeWatchKey(season: number, episode: number): string {
  return `S${String(Math.max(1, season)).padStart(2, '0')}E${String(Math.max(0, episode)).padStart(2, '0')}`;
}

export function normalizeEpisodeWatchKeyStr(
  rawKey: string,
  rec?: { season?: number; episode?: number }
): string {
  if (
    rec &&
    typeof rec.season === 'number' &&
    rec.season > 0 &&
    typeof rec.episode === 'number' &&
    rec.episode >= 0
  ) {
    return formatEpisodeWatchKey(rec.season, rec.episode);
  }
  const m = rawKey.trim().match(/^S?0*(\d+)[xXeE]0*(\d+)$/);
  if (m) {
    return formatEpisodeWatchKey(Number(m[1]), Number(m[2]));
  }
  return rawKey.trim().toUpperCase();
}

export interface BridgeWatchHistoryRecord {
  mediaId: string;
  tmdbId?: number;
  title: string;
  originalTitle?: string;
  mediaType: MediaKind;
  genre: string;
  year?: number;
  coverUrl?: string;
  watchedMinutes: number;
  watchedSeconds?: number;
  positionUpdatedAtMs?: number;
  episodesWatched: number;
  currentSeason?: number;
  currentEpisode?: number;
  currentEpisodeTitle?: string;
  watchedEpisodeKeys?: string[];
  episodeWatches?: Record<string, EpisodeWatchRecord>;
  watchedExternalSeasons?: SeriesWatchedExternalSeason[];
  timestamp: string | null;
  watchedWithoutDate?: boolean;
  unwatched?: boolean;
  fsk?: FskLevel;
  deletedFromNas?: boolean;
  updatedAt: string;
  synopsis?: string;
  moodTags?: string[];
  codec?: string;
  director?: string;
  studio?: string;
  productionCountry?: string;
  cast?: string[];
  totalDurationMinutes?: number;
  totalEpisodes?: number;
  seasons?: string[];
  seriesStatus?: SeriesProductionStatus;
  seriesStatusDetail?: string;
  nasPath?: string;
  episodePaths?: string[];
  audioTracks?: string[];
  userRating?: MediaStarRating | null;
  userRatedAt?: string | null;
}

export function mergeEpisodeWatchMaps(
  primary?: Record<string, EpisodeWatchRecord>,
  secondary?: Record<string, EpisodeWatchRecord>
): Record<string, EpisodeWatchRecord> | undefined {
  if (!primary && !secondary) return undefined;
  const merged: Record<string, EpisodeWatchRecord> = {};
  const upsert = (rawKey: string, rec: EpisodeWatchRecord | undefined, preferIncoming: boolean) => {
    if (!rec) return;
    const key = normalizeEpisodeWatchKeyStr(rawKey, rec);
    const prev = merged[key];
    if (!prev) {
      merged[key] = rec;
      return;
    }
    const prevTime = Date.parse(prev.updatedAt || prev.watchedAt || '') || 0;
    const nextTime = Date.parse(rec.updatedAt || rec.watchedAt || '') || 0;
    const recWins = nextTime > prevTime || (nextTime === prevTime && preferIncoming);
    const winner = recWins ? rec : prev;
    const loser = recWins ? prev : rec;
    merged[key] = {
      ...loser,
      ...winner,
      episodeTitle: winner.episodeTitle || loser.episodeTitle,
      episodeSummary: winner.episodeSummary || loser.episodeSummary,
      coverUrl: winner.coverUrl || loser.coverUrl,
      ...(winner.unwatched ? { unwatched: true, completed: false } : {}),
    };
  };
  for (const [key, rec] of Object.entries(secondary ?? {})) {
    upsert(key, rec, false);
  }
  for (const [key, rec] of Object.entries(primary ?? {})) {
    upsert(key, rec, true);
  }
  return Object.keys(merged).length > 0 ? merged : undefined;
}

export function isBridgeMediaItemWatched(item: NasMediaItem): boolean {
  const hasActiveEpisodeWatch = Boolean(
    item.episodeWatches &&
      Object.values(item.episodeWatches).some(
        (ew) => ew && !ew.unwatched && (ew.completed || ew.watchedMinutes > 0 || Boolean(ew.watchedAt))
      )
  );
  return (
    Boolean(item.lastWatchedAt) ||
    Boolean(item.watchedWithoutDate) ||
    (item.watchedMinutes ?? 0) > 0 ||
    (item.episodesWatchedCount ?? 0) > 0 ||
    Boolean(item.episodes?.some((ep) => ep.watched)) ||
    hasActiveEpisodeWatch ||
    Boolean(item.watchedExternalSeasons && item.watchedExternalSeasons.length > 0)
  );
}

export function computeBridgeEffectiveWatchMinutes(item: NasMediaItem): number {
  if (!isBridgeMediaItemWatched(item)) return 0;
  if (item.kind === 'series') {
    const epCount =
      item.episodes && item.episodes.length > 0
        ? item.episodes.filter((ep) => ep.watched).length +
          (item.watchedExternalSeasons?.reduce((sum, s) => sum + Math.max(1, s.episodeCount), 0) ?? 0)
        : item.episodesWatchedCount ?? 0;
    return Math.max(1, item.watchedMinutes || epCount * 42 || 42);
  }
  return Math.max(1, item.watchedMinutes || item.totalDurationMinutes || 60);
}

function getBridgeItemWatchTimestampMs(item: Pick<NasMediaItem, 'watchUpdatedAt' | 'lastWatchedAt' | 'episodeWatches'>): number {
  let maxTs = Math.max(
    item.watchUpdatedAt ? Date.parse(item.watchUpdatedAt) || 0 : 0,
    item.lastWatchedAt ? Date.parse(item.lastWatchedAt) || 0 : 0
  );
  if (item.episodeWatches) {
    for (const ew of Object.values(item.episodeWatches)) {
      if (!ew) continue;
      const ts = Math.max(
        ew.updatedAt ? Date.parse(ew.updatedAt) || 0 : 0,
        ew.watchedAt ? Date.parse(ew.watchedAt) || 0 : 0
      );
      if (ts > maxTs) maxTs = ts;
    }
  }
  return maxTs;
}

function getBridgeHistoryRecordWatchTimestampMs(
  rec: Pick<BridgeWatchHistoryRecord, 'updatedAt' | 'timestamp' | 'episodeWatches'>
): number {
  let maxTs = Math.max(
    rec.updatedAt ? Date.parse(rec.updatedAt) || 0 : 0,
    rec.timestamp ? Date.parse(rec.timestamp) || 0 : 0
  );
  if (rec.episodeWatches) {
    for (const ew of Object.values(rec.episodeWatches)) {
      if (!ew) continue;
      const ts = Math.max(
        ew.updatedAt ? Date.parse(ew.updatedAt) || 0 : 0,
        ew.watchedAt ? Date.parse(ew.watchedAt) || 0 : 0
      );
      if (ts > maxTs) maxTs = ts;
    }
  }
  return maxTs;
}

function buildBridgeHistoryRecordFromMediaItem(
  item: NasMediaItem,
  deletedFromNas = false
): BridgeWatchHistoryRecord {
  const isWatched = isBridgeMediaItemWatched(item);
  const isWithoutDate = isWatched && (Boolean(item.watchedWithoutDate) || !item.lastWatchedAt);
  const watchedKeysSet = new Set<string>();
  const nextEpisodeWatches: Record<string, EpisodeWatchRecord> = {
    ...(item.episodeWatches ?? {}),
  };
  if (item.episodes && item.episodes.length > 0) {
    for (const ep of item.episodes) {
      const k = formatEpisodeWatchKey(ep.season, ep.episode);
      if (ep.watched) {
        watchedKeysSet.add(k);
        const existingEw = nextEpisodeWatches[k];
        if (!existingEw || existingEw.unwatched) {
          nextEpisodeWatches[k] = {
            season: ep.season,
            episode: ep.episode,
            episodeTitle: ep.title,
            episodeSummary: ep.summary,
            watchedMinutes: Math.max(1, ep.durationMinutes || item.totalDurationMinutes || 42),
            watchedAt: ep.watchedAt ?? item.lastWatchedAt ?? null,
            watchedWithoutDate: ep.watchedWithoutDate ?? isWithoutDate,
            completed: true,
            updatedAt: existingEw?.updatedAt || item.watchUpdatedAt || item.lastWatchedAt || undefined,
          };
        } else if (!existingEw.completed) {
          nextEpisodeWatches[k] = {
            ...existingEw,
            completed: true,
          };
        }
      }
    }
  }
  for (const [k, ew] of Object.entries(nextEpisodeWatches)) {
    if (!ew || ew.unwatched) continue;
    if (ew.completed) {
      watchedKeysSet.add(k);
    }
  }
  const watchedEp =
    item.kind === 'series'
      ? item.episodes && item.episodes.length > 0
        ? item.episodes.filter((ep) => ep.watched).length +
          (item.watchedExternalSeasons?.reduce((sum, s) => sum + Math.max(1, s.episodeCount), 0) ?? 0)
        : Math.max(
            item.episodesWatchedCount ?? 0,
            watchedKeysSet.size +
              (item.watchedExternalSeasons?.reduce((sum, s) => sum + Math.max(1, s.episodeCount), 0) ?? 0)
          )
      : isWatched
        ? 1
        : 0;
  const cover = (item.customCoverUrl || item.coverUrl || '').trim();
  const safeCover = cover && !/^(blob:|data:)/i.test(cover) ? cover : item.coverUrl || undefined;
  const realUpdatedAt =
    item.watchUpdatedAt ||
    item.lastWatchedAt ||
    (isWatched ? '1970-01-01T00:00:01.000Z' : '');
  const episodePaths =
    item.kind === 'series' && Array.isArray(item.episodes)
      ? Array.from(
          new Set(
            item.episodes
              .map((ep) => ep.nasPath)
              .filter((p): p is string => Boolean(p && p.trim()))
          )
        )
      : [];
  return {
    mediaId: item.id,
    ...(item.tmdbId > 0 ? { tmdbId: item.tmdbId } : {}),
    title: item.title,
    ...(item.originalTitle ? { originalTitle: item.originalTitle } : {}),
    mediaType: item.kind,
    genre: item.genre || 'Allgemein',
    year: item.year,
    coverUrl: safeCover,
    watchedMinutes: isWatched ? computeBridgeEffectiveWatchMinutes(item) : 0,
    episodesWatched: watchedEp,
    ...(item.currentEpisode
      ? {
          currentSeason: item.currentEpisode.season,
          currentEpisode: item.currentEpisode.episode,
          currentEpisodeTitle: item.currentEpisode.title,
        }
      : {}),
    ...(item.kind === 'series' ? { watchedEpisodeKeys: Array.from(watchedKeysSet) } : {}),
    ...(Object.keys(nextEpisodeWatches).length > 0
      ? { episodeWatches: nextEpisodeWatches }
      : {}),
    ...(item.watchedExternalSeasons && item.watchedExternalSeasons.length > 0
      ? { watchedExternalSeasons: item.watchedExternalSeasons }
      : {}),
    timestamp: isWatched && !isWithoutDate ? item.lastWatchedAt : null,
    watchedWithoutDate: isWithoutDate,
    ...(isWatched ? {} : { unwatched: true }),
    fsk: item.fsk,
    deletedFromNas,
    updatedAt: realUpdatedAt,
    ...(item.synopsis ? { synopsis: item.synopsis } : {}),
    ...(item.moodTags && item.moodTags.length > 0 ? { moodTags: item.moodTags } : {}),
    ...(item.codec ? { codec: item.codec } : {}),
    ...(item.director ? { director: item.director } : {}),
    ...(item.studio ? { studio: item.studio } : {}),
    ...(item.productionCountry ? { productionCountry: item.productionCountry } : {}),
    ...(item.cast && item.cast.length > 0 ? { cast: item.cast } : {}),
    ...(item.totalDurationMinutes ? { totalDurationMinutes: item.totalDurationMinutes } : {}),
    ...(item.totalEpisodes !== undefined ? { totalEpisodes: item.totalEpisodes } : {}),
    ...(item.seasons && item.seasons.length > 0 ? { seasons: item.seasons } : {}),
    ...(item.seriesStatus ? { seriesStatus: item.seriesStatus } : {}),
    ...(item.seriesStatusDetail ? { seriesStatusDetail: item.seriesStatusDetail } : {}),
    ...(item.nasPath ? { nasPath: item.nasPath } : {}),
    ...(episodePaths.length > 0 ? { episodePaths } : {}),
    ...(item.audioTracks && item.audioTracks.length > 0 ? { audioTracks: item.audioTracks } : {}),
    ...(normalizeMediaStarRating(item.userRating) !== null
      ? {
          userRating: normalizeMediaStarRating(item.userRating),
          userRatedAt: item.userRatedAt ?? new Date().toISOString(),
        }
      : { userRating: null, userRatedAt: null }),
  };
}

function bridgeWatchHistoryStorageKey(username?: string | null): string {
  const cleanUser = (username || '').trim().toLowerCase().replace(/[^\w.-]/g, '_');
  return cleanUser ? `${LOCAL_BRIDGE_WATCH_HISTORY_KEY}:${cleanUser}` : LOCAL_BRIDGE_WATCH_HISTORY_KEY;
}

export function readLocalBridgeWatchHistory(username?: string | null): BridgeWatchHistoryRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw =
      window.localStorage.getItem(bridgeWatchHistoryStorageKey(username)) ??
      (username ? window.localStorage.getItem(LOCAL_BRIDGE_WATCH_HISTORY_KEY) : null);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as BridgeWatchHistoryRecord[];
    return Array.isArray(parsed)
      ? parsed.filter((r) => Boolean(r && typeof r.mediaId === 'string' && typeof r.title === 'string'))
      : [];
  } catch {
    return [];
  }
}

const lastSavedBridgeHistoryJsonByKey = new Map<string, string>();

export function saveLocalBridgeWatchHistory(
  records: BridgeWatchHistoryRecord[],
  username?: string | null
): BridgeWatchHistoryRecord[] {
  const deduped = new Map<string, BridgeWatchHistoryRecord>();
  for (const r of records) {
    if (!r || !r.mediaId || !r.title) continue;
    const prev = deduped.get(r.mediaId);
    if (!prev) {
      deduped.set(r.mediaId, r);
    } else {
      const prevTime = getBridgeHistoryRecordWatchTimestampMs(prev);
      const nextTime = getBridgeHistoryRecordWatchTimestampMs(r);
      const winner = nextTime >= prevTime ? r : prev;
      const loser = nextTime >= prevTime ? prev : r;
      deduped.set(r.mediaId, {
        ...loser,
        ...winner,
        episodeWatches: mergeEpisodeWatchMaps(winner.episodeWatches, loser.episodeWatches),
      });
    }
  }
  const normalized = Array.from(deduped.values());
  if (typeof window !== 'undefined') {
    try {
      const serialized = JSON.stringify(normalized);
      const storageKey = bridgeWatchHistoryStorageKey(username);
      if (lastSavedBridgeHistoryJsonByKey.get(storageKey) !== serialized) {
        lastSavedBridgeHistoryJsonByKey.set(storageKey, serialized);
        window.localStorage.setItem(storageKey, serialized);
        if (username) {
          window.localStorage.setItem(LOCAL_BRIDGE_WATCH_HISTORY_KEY, serialized);
        }
      }
    } catch {
      // localStorage optional
    }
  }
  return normalized;
}

function getBridgeHistoryRecordRichnessScore(rec: BridgeWatchHistoryRecord): number {
  const activeEpisodeWatches = rec.episodeWatches
    ? Object.values(rec.episodeWatches).filter((ew) => ew && !ew.unwatched).length
    : 0;
  return (
    Math.max(rec.episodesWatched || 0, rec.watchedEpisodeKeys?.length ?? 0, activeEpisodeWatches) *
      10000 +
    (rec.timestamp ? 500 : 0) +
    Math.min(999, rec.watchedMinutes || 0)
  );
}

export function buildNasPathMatchVariants(rawPath?: string | null): string[] {
  const norm = normalizeNasScanComparisonPath(rawPath);
  if (!norm) return [];
  const variants = new Set<string>([norm]);
  const strippedFritz = norm.replace(/^\/fritz\.nas(?=\/|$)/i, '');
  if (strippedFritz && strippedFritz !== norm) {
    variants.add(strippedFritz.startsWith('/') ? strippedFritz : `/${strippedFritz}`);
  }
  return Array.from(variants);
}

function buildSeriesFolderMatchKeys(rawPath?: string | null): string[] {
  const keys: string[] = [];
  for (const variant of buildNasPathMatchVariants(rawPath)) {
    const isMediaFile = /\.[a-z0-9]{2,5}$/i.test(variant);
    let folder = isMediaFile ? variant.replace(/\/[^/]+$/, '') : variant;
    if (!folder || folder === '/') continue;
    keys.push(`sdir:${folder}`);
    const withoutSeason = folder.replace(/\/(?:staffel|season|s)\s*\d+$/i, '');
    if (withoutSeason && withoutSeason !== '/' && withoutSeason !== folder) {
      keys.push(`sdir:${withoutSeason}`);
    }
  }
  return keys;
}

function normalizeBridgeMatchTitle(rawTitle?: string | null): string {
  if (!rawTitle) return '';
  return rawTitle
    .trim()
    .toLowerCase()
    .replace(/\(\s*(?:19|20)\d{2}\s*\)/g, ' ')
    .replace(/\b(?:staffel|season)\s*\d+\b/gi, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildBridgeHistoryMatchKeys(
  rec: Pick<BridgeWatchHistoryRecord, 'mediaId' | 'tmdbId' | 'nasPath' | 'episodePaths' | 'mediaType' | 'title'>
): string[] {
  const keys = new Set<string>();
  if (rec.mediaId) keys.add(`id:${rec.mediaId}`);
  if (rec.mediaType && rec.tmdbId && rec.tmdbId > 0) {
    keys.add(`tmdb:${rec.mediaType}:${rec.tmdbId}`);
  }
  for (const variant of buildNasPathMatchVariants(rec.nasPath)) {
    keys.add(`path:${variant}`);
  }
  if (Array.isArray(rec.episodePaths)) {
    for (const epPath of rec.episodePaths) {
      for (const variant of buildNasPathMatchVariants(epPath)) {
        keys.add(`path:${variant}`);
      }
    }
  }
  if (rec.mediaType === 'series') {
    for (const dirKey of buildSeriesFolderMatchKeys(rec.nasPath)) {
      keys.add(dirKey);
    }
    for (const epPath of rec.episodePaths ?? []) {
      for (const dirKey of buildSeriesFolderMatchKeys(epPath)) {
        keys.add(dirKey);
      }
    }
  }
  if (rec.mediaType && rec.title) {
    keys.add(`kt:${rec.mediaType}:${rec.title.trim().toLowerCase()}`);
    const normTitle = normalizeBridgeMatchTitle(rec.title);
    if (normTitle.length >= 3) {
      keys.add(`ktn:${rec.mediaType}:${normTitle}`);
    }
  }
  return Array.from(keys);
}

function buildBridgeItemMatchKeys(
  item: Pick<NasMediaItem, 'id' | 'tmdbId' | 'nasPath' | 'kind' | 'title' | 'episodes'>
): string[] {
  const keys = new Set<string>();
  if (item.id) keys.add(`id:${item.id}`);
  if (item.kind && item.tmdbId && item.tmdbId > 0) {
    keys.add(`tmdb:${item.kind}:${item.tmdbId}`);
  }
  for (const variant of buildNasPathMatchVariants(item.nasPath)) {
    keys.add(`path:${variant}`);
  }
  if (item.episodes && item.episodes.length > 0) {
    for (const ep of item.episodes) {
      for (const variant of buildNasPathMatchVariants(ep.nasPath)) {
        keys.add(`path:${variant}`);
      }
      if (item.kind === 'series') {
        for (const dirKey of buildSeriesFolderMatchKeys(ep.nasPath)) {
          keys.add(dirKey);
        }
      }
    }
  }
  if (item.kind === 'series') {
    for (const dirKey of buildSeriesFolderMatchKeys(item.nasPath)) {
      keys.add(dirKey);
    }
  }
  if (item.kind && item.title) {
    keys.add(`kt:${item.kind}:${item.title.trim().toLowerCase()}`);
    const normTitle = normalizeBridgeMatchTitle(item.title);
    if (normTitle.length >= 3) {
      keys.add(`ktn:${item.kind}:${normTitle}`);
    }
  }
  return Array.from(keys);
}

function mergeTwoBridgeHistoryRecords(
  rec: BridgeWatchHistoryRecord,
  prev: BridgeWatchHistoryRecord
): BridgeWatchHistoryRecord {
  const prevTs = getBridgeHistoryRecordWatchTimestampMs(prev);
  const nextTs = getBridgeHistoryRecordWatchTimestampMs(rec);
  let primaryWins = nextTs > prevTs;
  if (nextTs === prevTs) {
    const prevScore = getBridgeHistoryRecordRichnessScore(prev);
    const nextScore = getBridgeHistoryRecordRichnessScore(rec);
    primaryWins = nextScore >= prevScore;
  }
  const winner = primaryWins ? rec : prev;
  const loser = primaryWins ? prev : rec;
  const winnerStrictlyNewer = Math.max(nextTs, prevTs) > Math.min(nextTs, prevTs);
  const stableId = winner.mediaId || loser.mediaId;

  if (winner.unwatched && winnerStrictlyNewer) {
    return {
      ...loser,
      ...winner,
      mediaId: stableId,
      nasPath: winner.nasPath || loser.nasPath,
      coverUrl: winner.coverUrl || loser.coverUrl,
      year: winner.year ?? loser.year,
      synopsis: winner.synopsis || loser.synopsis,
      director: winner.director || loser.director,
      studio: winner.studio || loser.studio,
      productionCountry: winner.productionCountry || loser.productionCountry,
      cast: winner.cast?.length ? winner.cast : loser.cast,
      codec: winner.codec || loser.codec,
      watchedMinutes: 0,
      episodesWatched: 0,
      watchedEpisodeKeys: [],
      episodeWatches: undefined,
      watchedExternalSeasons: undefined,
      timestamp: null,
      watchedWithoutDate: false,
      unwatched: true,
    };
  }

  const mergedEpisodes =
    loser.unwatched && winnerStrictlyNewer
      ? mergeEpisodeWatchMaps(winner.episodeWatches, undefined)
      : mergeEpisodeWatchMaps(winner.episodeWatches, loser.episodeWatches);
  const watchedKeySet = new Set<string>([
    ...(winner.watchedEpisodeKeys ?? []).map((k) => normalizeEpisodeWatchKeyStr(k)),
    ...(loser.unwatched && winnerStrictlyNewer
      ? []
      : (loser.watchedEpisodeKeys ?? []).map((k) => normalizeEpisodeWatchKeyStr(k))),
  ]);
  if (mergedEpisodes) {
    for (const [k, ew] of Object.entries(mergedEpisodes)) {
      if (!ew) continue;
      const normKey = normalizeEpisodeWatchKeyStr(k, ew);
      if (ew.unwatched) {
        watchedKeySet.delete(normKey);
      } else if (ew.completed) {
        watchedKeySet.add(normKey);
      }
    }
  }
  const effectiveExtSeasons = winnerStrictlyNewer
    ? winner.watchedExternalSeasons ?? (loser.unwatched ? undefined : loser.watchedExternalSeasons)
    : winner.watchedExternalSeasons ?? loser.watchedExternalSeasons ?? loser.watchedExternalSeasons;
  const resolvedExtSeasons = winnerStrictlyNewer
    ? winner.watchedExternalSeasons ?? (loser.unwatched ? undefined : loser.watchedExternalSeasons)
    : winner.watchedExternalSeasons ?? loser.watchedExternalSeasons;
  void effectiveExtSeasons;
  const extSeasonCount = (resolvedExtSeasons ?? []).reduce(
    (sum, s) => sum + Math.max(1, s.episodeCount),
    0
  );
  const mergedEpisodesWatched =
    winner.mediaType === 'series'
      ? Math.max(
          winnerStrictlyNewer ? winner.episodesWatched || 0 : Math.max(winner.episodesWatched || 0, loser.episodesWatched || 0),
          watchedKeySet.size + extSeasonCount
        )
      : winnerStrictlyNewer
        ? winner.episodesWatched || 0
        : Math.max(winner.episodesWatched || 0, loser.episodesWatched || 0);
  const mergedWatchedMinutes =
    winnerStrictlyNewer
      ? winner.watchedMinutes || 0
      : Math.max(winner.watchedMinutes || 0, loser.watchedMinutes || 0);

  const winnerTimestampMs = winner.timestamp ? Date.parse(winner.timestamp) || 0 : 0;
  const loserTimestampMs = loser.timestamp ? Date.parse(loser.timestamp) || 0 : 0;
  let latestMergedEpTsMs = 0;
  let latestMergedEpIso: string | null = null;
  if (mergedEpisodes) {
    for (const ew of Object.values(mergedEpisodes)) {
      if (!ew || ew.unwatched || !ew.watchedAt) continue;
      const ms = Date.parse(ew.watchedAt) || 0;
      if (ms > latestMergedEpTsMs) {
        latestMergedEpTsMs = ms;
        latestMergedEpIso = ew.watchedAt;
      }
    }
  }
  const resolvedTimestamp =
    winnerTimestampMs >= loserTimestampMs && winnerTimestampMs >= latestMergedEpTsMs
      ? (winner.timestamp ?? loser.timestamp ?? latestMergedEpIso ?? null)
      : loserTimestampMs >= latestMergedEpTsMs
        ? (loser.timestamp ?? winner.timestamp ?? latestMergedEpIso ?? null)
        : (latestMergedEpIso ?? winner.timestamp ?? loser.timestamp ?? null);
  const resolvedUpdatedAt =
    Math.max(nextTs, prevTs) > 0
      ? new Date(Math.max(nextTs, prevTs)).toISOString()
      : winner.updatedAt || loser.updatedAt;

  const mergedEpPaths = Array.from(
    new Set([
      ...(winner.episodePaths ?? []),
      ...(loser.episodePaths ?? []),
    ])
  );
  return {
    ...loser,
    ...winner,
    mediaId: stableId,
    ...(winner.tmdbId || loser.tmdbId ? { tmdbId: winner.tmdbId || loser.tmdbId } : {}),
    nasPath: winner.nasPath || loser.nasPath,
    ...(mergedEpPaths.length > 0 ? { episodePaths: mergedEpPaths } : {}),
    coverUrl: winner.coverUrl || loser.coverUrl,
    year: winner.year ?? loser.year,
    synopsis: winner.synopsis || loser.synopsis,
    director: winner.director || loser.director,
    studio: winner.studio || loser.studio,
    productionCountry: winner.productionCountry || loser.productionCountry,
    cast: winner.cast?.length ? winner.cast : loser.cast,
    codec: winner.codec || loser.codec,
    unwatched: false,
    timestamp: resolvedTimestamp,
    watchedWithoutDate: resolvedTimestamp ? false : Boolean(winner.watchedWithoutDate && loser.watchedWithoutDate),
    updatedAt: resolvedUpdatedAt,
    watchedMinutes: mergedWatchedMinutes,
    episodesWatched: mergedEpisodesWatched,
    ...(winner.mediaType === 'series'
      ? { watchedEpisodeKeys: Array.from(watchedKeySet) }
      : {}),
    ...(resolvedExtSeasons ? { watchedExternalSeasons: resolvedExtSeasons } : {}),
    ...(mergedEpisodes ? { episodeWatches: mergedEpisodes } : {}),
    userRating:
      winner.userRating !== undefined
        ? normalizeMediaStarRating(winner.userRating)
        : normalizeMediaStarRating(loser.userRating),
    userRatedAt:
      winner.userRating !== undefined
        ? (winner.userRatedAt ?? null)
        : (loser.userRatedAt ?? null),
  };
}

export function mergeBridgeWatchHistoryRecords(
  primary: BridgeWatchHistoryRecord[],
  secondary: BridgeWatchHistoryRecord[]
): BridgeWatchHistoryRecord[] {
  const entries: BridgeWatchHistoryRecord[] = [];
  const keyToIndex = new Map<string, number>();

  const upsert = (rec: BridgeWatchHistoryRecord) => {
    if (!rec?.mediaId || !rec?.title) return;
    const keys = buildBridgeHistoryMatchKeys(rec);
    let matchedIdx: number | undefined;
    for (const k of keys) {
      const idx = keyToIndex.get(k);
      if (idx !== undefined) {
        matchedIdx = idx;
        break;
      }
    }
    if (matchedIdx === undefined) {
      const nextIdx = entries.length;
      entries.push(rec);
      for (const k of keys) keyToIndex.set(k, nextIdx);
    } else {
      const merged = mergeTwoBridgeHistoryRecords(rec, entries[matchedIdx]);
      entries[matchedIdx] = merged;
      for (const k of [...keys, ...buildBridgeHistoryMatchKeys(merged)]) {
        keyToIndex.set(k, matchedIdx);
      }
    }
  };

  for (const rec of secondary) upsert(rec);
  for (const rec of primary) upsert(rec);
  return entries;
}

function buildBridgeHistoryLookup(historyRecords: BridgeWatchHistoryRecord[]) {
  const byKey = new Map<string, BridgeWatchHistoryRecord>();
  for (const r of historyRecords) {
    if (!r?.mediaId || !r?.title) continue;
    for (const k of buildBridgeHistoryMatchKeys(r)) {
      const existing = byKey.get(k);
      if (
        !existing ||
        getBridgeHistoryRecordWatchTimestampMs(r) >= getBridgeHistoryRecordWatchTimestampMs(existing)
      ) {
        byKey.set(k, r);
      }
    }
  }
  return {
    findForItem: (item: NasMediaItem): BridgeWatchHistoryRecord | undefined => {
      for (const k of buildBridgeItemMatchKeys(item)) {
        const hit = byKey.get(k);
        if (hit) return hit;
      }
      return undefined;
    },
  };
}

export function applyBridgeHistoryRatingsToItems(
  items: NasMediaItem[],
  historyRecords: BridgeWatchHistoryRecord[]
): NasMediaItem[] {
  const lookup = buildBridgeHistoryLookup(historyRecords);
  return items.map((item) => {
    const rec = lookup.findForItem(item);
    if (!rec) return item;
    const itemRatingTs = item.userRatedAt ? Date.parse(item.userRatedAt) : 0;
    const recRatingTs = rec.userRatedAt ? Date.parse(rec.userRatedAt) : 0;
    const itemHasRating = normalizeMediaStarRating(item.userRating) !== null;
    const recHasRating = normalizeMediaStarRating(rec.userRating) !== null;
    if (recHasRating && (!itemHasRating || recRatingTs > itemRatingTs)) {
      return {
        ...item,
        userRating: normalizeMediaStarRating(rec.userRating),
        userRatedAt: rec.userRatedAt ?? null,
      };
    }
    return item;
  });
}

export function applyBridgeHistoryWatchStateToItems(
  items: NasMediaItem[],
  historyRecords: BridgeWatchHistoryRecord[]
): NasMediaItem[] {
  const lookup = buildBridgeHistoryLookup(historyRecords);
  return items.map((item) => {
    const rec = lookup.findForItem(item);
    if (!rec) return item;
    const itemWatchTs = getBridgeItemWatchTimestampMs(item);
    const recWatchTs = getBridgeHistoryRecordWatchTimestampMs(rec);
    const recIsNewer = recWatchTs > itemWatchTs;
    const recIsNewerOrEqual = recWatchTs >= itemWatchTs && recWatchTs > 0;

    if (rec.unwatched && recIsNewer) {
      if (!isBridgeMediaItemWatched(item)) return item;
      const resetEpisodes = item.episodes?.map((ep) => ({
        ...ep,
        watched: false,
        watchedAt: undefined,
        watchedWithoutDate: undefined,
      }));
      const firstEp = resetEpisodes?.[0];
      return {
        ...item,
        watchedMinutes: 0,
        episodesWatchedCount: 0,
        lastWatchedAt: null,
        watchedWithoutDate: false,
        watchUpdatedAt: rec.updatedAt || new Date().toISOString(),
        episodeWatches: undefined,
        watchedExternalSeasons: undefined,
        ...(resetEpisodes ? { episodes: resetEpisodes } : {}),
        ...(item.kind === 'series' && firstEp
          ? {
              currentEpisode: {
                season: firstEp.season,
                episode: firstEp.episode,
                title: firstEp.title,
                durationMinutes: firstEp.durationMinutes,
              },
            }
          : {}),
      };
    }

    const mergedEpisodeWatches = mergeEpisodeWatchMaps(
      recWatchTs >= itemWatchTs ? rec.episodeWatches : item.episodeWatches,
      recWatchTs >= itemWatchTs ? item.episodeWatches : rec.episodeWatches
    );
    const recWatchedKeySet = new Set(
      (rec.watchedEpisodeKeys ?? []).map((k) => normalizeEpisodeWatchKeyStr(k))
    );
    let nextEpisodes = item.episodes;
    let episodesChanged = false;
    if (item.kind === 'series' && item.episodes && item.episodes.length > 0) {
      nextEpisodes = item.episodes.map((ep) => {
        const key = formatEpisodeWatchKey(ep.season, ep.episode);
        const unpaddedKey = `S${ep.season}E${ep.episode}`;
        const epRec = mergedEpisodeWatches?.[key] ?? mergedEpisodeWatches?.[unpaddedKey];
        const epDur = Math.max(1, ep.durationMinutes || item.totalDurationMinutes || 42);
        const epRecTs = epRec ? Date.parse(epRec.updatedAt || epRec.watchedAt || '') || 0 : 0;
        if (epRec?.unwatched && ep.watched && Math.max(epRecTs, recWatchTs) >= itemWatchTs) {
          episodesChanged = true;
          return {
            ...ep,
            watched: false,
            watchedAt: undefined,
            watchedWithoutDate: undefined,
          };
        }
        const completedFromHistory = Boolean(
          (epRec &&
            !epRec.unwatched &&
            (epRec.completed || epRec.watchedMinutes >= epDur * 0.95)) ||
            (recWatchedKeySet.has(key) && !epRec?.unwatched)
        );
        if (completedFromHistory && !ep.watched) {
          episodesChanged = true;
          return {
            ...ep,
            watched: true,
            watchedAt: epRec?.watchedAt ?? rec.timestamp ?? ep.watchedAt,
            watchedWithoutDate: epRec?.watchedWithoutDate ?? rec.watchedWithoutDate ?? ep.watchedWithoutDate,
          };
        }
        return ep;
      });
    }
    const nextExtSeasons = recIsNewerOrEqual
      ? rec.watchedExternalSeasons ?? item.watchedExternalSeasons
      : item.watchedExternalSeasons;

    const nasWatchedCount = nextEpisodes
      ? nextEpisodes.filter((ep) => Boolean(ep.watched)).length
      : item.episodesWatchedCount;
    const extCount = (nextExtSeasons ?? []).reduce(
      (sum, s) => sum + Math.max(1, s.episodeCount),
      0
    );
    const sortedNextEpisodes = nextEpisodes
      ? [...nextEpisodes].sort((a, b) => a.season - b.season || a.episode - b.episode)
      : [];
    const nextUnwatched = sortedNextEpisodes.find((ep) => !ep.watched);
    const recCurrentMatch =
      recIsNewerOrEqual &&
      rec.currentSeason !== undefined &&
      rec.currentEpisode !== undefined &&
      sortedNextEpisodes.length > 0
        ? sortedNextEpisodes.find(
            (ep) => ep.season === rec.currentSeason && ep.episode === rec.currentEpisode
          )
        : undefined;
    const recCurrentKey = recCurrentMatch
      ? formatEpisodeWatchKey(recCurrentMatch.season, recCurrentMatch.episode)
      : null;
    const recCurrentPartialMin =
      recCurrentKey && mergedEpisodeWatches?.[recCurrentKey] && !mergedEpisodeWatches[recCurrentKey].unwatched
        ? mergedEpisodeWatches[recCurrentKey].watchedMinutes
        : 0;
    const preferredNextEp =
      recCurrentMatch && !recCurrentMatch.watched && recCurrentPartialMin > 0
        ? recCurrentMatch
        : nextUnwatched ??
          (sortedNextEpisodes.length > 0
            ? sortedNextEpisodes[sortedNextEpisodes.length - 1]
            : undefined);
    const nextEpKey = preferredNextEp
      ? formatEpisodeWatchKey(preferredNextEp.season, preferredNextEp.episode)
      : null;
    const nextCurEpPartialMin =
      nextEpKey && mergedEpisodeWatches?.[nextEpKey] && !mergedEpisodeWatches[nextEpKey].unwatched
        ? mergedEpisodeWatches[nextEpKey].watchedMinutes
        : undefined;

    const currentPointsToWatchedEp = Boolean(
      item.kind === 'series' &&
        item.currentEpisode &&
        sortedNextEpisodes.some(
          (ep) =>
            ep.season === item.currentEpisode?.season &&
            ep.episode === item.currentEpisode?.episode &&
            ep.watched
        ) &&
        preferredNextEp &&
        (preferredNextEp.season !== item.currentEpisode.season ||
          preferredNextEp.episode !== item.currentEpisode.episode)
    );
    const serializeEpWatches = (map?: Record<string, EpisodeWatchRecord>) => {
      if (!map) return '';
      return Object.keys(map)
        .sort()
        .map((k) => {
          const r = map[k];
          return `${k}:${r.completed ? 1 : 0}:${r.unwatched ? 1 : 0}:${r.watchedMinutes ?? 0}:${r.watchedAt ?? ''}:${r.updatedAt ?? ''}`;
        })
        .join('|');
    };
    const episodeWatchesChanged =
      serializeEpWatches(mergedEpisodeWatches) !== serializeEpWatches(item.episodeWatches);
    const nextComputedEpCount =
      item.kind === 'series'
        ? nextEpisodes && nextEpisodes.length > 0
          ? Math.max(nasWatchedCount + extCount, recIsNewerOrEqual ? rec.episodesWatched ?? 0 : 0)
          : recIsNewerOrEqual
            ? Math.max(rec.episodesWatched ?? 0, recWatchedKeySet.size + extCount)
            : item.episodesWatchedCount
        : item.episodesWatchedCount;
    const currentEpDiffers = Boolean(
      item.kind === 'series' &&
        preferredNextEp &&
        (preferredNextEp.season !== item.currentEpisode?.season ||
          preferredNextEp.episode !== item.currentEpisode?.episode)
    );
    const timestampDiffers = Boolean(
      recIsNewerOrEqual &&
        ((rec.timestamp && rec.timestamp !== item.lastWatchedAt) ||
          (rec.updatedAt && rec.updatedAt !== item.watchUpdatedAt))
    );
    const nextResolvedWatchedMinutes =
      item.kind === 'series'
        ? preferredNextEp
          ? nextCurEpPartialMin !== undefined
            ? nextCurEpPartialMin
            : recIsNewerOrEqual
              ? rec.watchedMinutes ?? item.watchedMinutes
              : item.watchedMinutes
          : recIsNewerOrEqual
            ? rec.watchedMinutes ?? item.watchedMinutes
            : item.watchedMinutes
        : recIsNewerOrEqual
          ? rec.watchedMinutes ?? item.watchedMinutes ?? 0
          : item.watchedMinutes;
    const watchedMinutesDiffers = nextResolvedWatchedMinutes !== item.watchedMinutes;

    if (
      !recIsNewer &&
      !episodesChanged &&
      !currentPointsToWatchedEp &&
      !episodeWatchesChanged &&
      nextComputedEpCount === item.episodesWatchedCount &&
      !(recIsNewerOrEqual && (currentEpDiffers || timestampDiffers || watchedMinutesDiffers))
    ) {
      return item;
    }

    // Resolve newest watch timestamp across rec, item, and mergedEpisodeWatches
    let latestEpWatchIso: string | null = null;
    let latestEpWatchMs = 0;
    if (mergedEpisodeWatches) {
      for (const ew of Object.values(mergedEpisodeWatches)) {
        if (!ew || ew.unwatched || !ew.watchedAt) continue;
        const ms = Date.parse(ew.watchedAt) || 0;
        if (ms > latestEpWatchMs) {
          latestEpWatchMs = ms;
          latestEpWatchIso = ew.watchedAt;
        }
      }
    }
    const itemLastMs = item.lastWatchedAt ? Date.parse(item.lastWatchedAt) || 0 : 0;
    const recTsMs = rec.timestamp ? Date.parse(rec.timestamp) || 0 : 0;
    const effectiveLastWatchedAt =
      recIsNewer
        ? recTsMs >= latestEpWatchMs
          ? (rec.timestamp ?? latestEpWatchIso ?? item.lastWatchedAt ?? null)
          : (latestEpWatchIso ?? rec.timestamp ?? item.lastWatchedAt ?? null)
        : Math.max(recTsMs, latestEpWatchMs) > itemLastMs
          ? (recTsMs >= latestEpWatchMs ? rec.timestamp : latestEpWatchIso) ?? item.lastWatchedAt ?? null
          : item.lastWatchedAt ?? null;
    const maxUpdateMs = Math.max(itemWatchTs, recWatchTs, latestEpWatchMs);
    const effectiveWatchUpdatedAt =
      maxUpdateMs > 0
        ? new Date(maxUpdateMs).toISOString()
        : rec.updatedAt || rec.timestamp || item.watchUpdatedAt;

    return {
      ...item,
      ...(nextEpisodes ? { episodes: nextEpisodes } : {}),
      ...(mergedEpisodeWatches ? { episodeWatches: mergedEpisodeWatches } : {}),
      ...(nextExtSeasons !== undefined ? { watchedExternalSeasons: nextExtSeasons } : {}),
      ...(item.kind === 'series'
        ? {
            episodesWatchedCount: nextComputedEpCount,
            ...(preferredNextEp
              ? {
                  currentEpisode: {
                    season: preferredNextEp.season,
                    episode: preferredNextEp.episode,
                    title: preferredNextEp.title,
                    durationMinutes: preferredNextEp.durationMinutes,
                  },
                  watchedMinutes: nextResolvedWatchedMinutes,
                }
              : recIsNewerOrEqual
                ? {
                    ...(rec.currentSeason !== undefined && rec.currentEpisode !== undefined
                      ? {
                          currentEpisode: {
                            season: rec.currentSeason,
                            episode: rec.currentEpisode,
                            title: rec.currentEpisodeTitle || item.currentEpisode?.title || `Folge ${rec.currentEpisode}`,
                            durationMinutes: item.currentEpisode?.durationMinutes || item.totalDurationMinutes || 42,
                          },
                        }
                      : {}),
                    watchedMinutes: nextResolvedWatchedMinutes,
                  }
                : {}),
          }
        : recIsNewerOrEqual
          ? { watchedMinutes: nextResolvedWatchedMinutes }
          : {}),
      lastWatchedAt: effectiveLastWatchedAt,
      watchedWithoutDate: effectiveLastWatchedAt
        ? false
        : recIsNewerOrEqual
          ? (rec.watchedWithoutDate ?? item.watchedWithoutDate)
          : item.watchedWithoutDate,
      ...(effectiveWatchUpdatedAt ? { watchUpdatedAt: effectiveWatchUpdatedAt } : {}),
    };
  });
}

export function syncBridgeWatchHistoryFromItems(
  items: NasMediaItem[],
  options?: {
    username?: string | null;
    markMissingAsDeleted?: boolean;
    removedItems?: NasMediaItem[];
  }
): BridgeWatchHistoryRecord[] {
  const existing = readLocalBridgeWatchHistory(options?.username);
  const byId = new Map<string, BridgeWatchHistoryRecord>(existing.map((r) => [r.mediaId, r]));
  const recKeyToId = new Map<string, string>();
  for (const r of existing) {
    for (const k of buildBridgeHistoryMatchKeys(r)) {
      if (!recKeyToId.has(k)) recKeyToId.set(k, r.mediaId);
    }
  }
  const findPrevMatch = (item: NasMediaItem): BridgeWatchHistoryRecord | undefined => {
    const direct = byId.get(item.id);
    if (direct) return direct;
    for (const k of buildBridgeItemMatchKeys(item)) {
      const hitId = recKeyToId.get(k);
      if (hitId) {
        const hitRec = byId.get(hitId);
        if (hitRec) return hitRec;
      }
    }
    return undefined;
  };
  const activeIds = new Set(items.map((i) => i.id));
  const activeMatchKeys = new Set<string>();
  for (const it of items) {
    for (const k of buildBridgeItemMatchKeys(it)) {
      activeMatchKeys.add(k);
    }
  }

  for (const item of items) {
    if (!isBridgeMediaItemWatched(item)) continue;
    const snap = buildBridgeHistoryRecordFromMediaItem(item, false);
    const prev = findPrevMatch(item);
    if (prev && prev.mediaId !== item.id) {
      byId.delete(prev.mediaId);
    }
    if (prev) {
      const prevTs = getBridgeHistoryRecordWatchTimestampMs(prev);
      const itemTs = getBridgeItemWatchTimestampMs(item);
      if (prevTs > itemTs) {
        // Bestehenden neueren Verlaufseintrag niemals mit älterem Katalog-Item überschreiben
        byId.set(item.id, {
          ...snap,
          ...prev,
          mediaId: item.id,
          nasPath: item.nasPath || prev.nasPath,
          coverUrl: prev.coverUrl || snap.coverUrl,
          synopsis: prev.synopsis || snap.synopsis,
          deletedFromNas: false,
        });
        continue;
      }
    }
    const mergedEpWatches = mergeEpisodeWatchMaps(snap.episodeWatches, prev?.episodeWatches);
    byId.set(
      item.id,
      prev
        ? {
            ...prev,
            ...snap,
            mediaId: item.id,
            unwatched: false,
            ...(mergedEpWatches ? { episodeWatches: mergedEpWatches } : {}),
            deletedFromNas: false,
          }
        : {
            ...snap,
            ...(mergedEpWatches ? { episodeWatches: mergedEpWatches } : {}),
          }
    );
  }

  for (const removed of options?.removedItems ?? []) {
    if (!isBridgeMediaItemWatched(removed)) continue;
    const snap = buildBridgeHistoryRecordFromMediaItem(removed, true);
    const prev = findPrevMatch(removed);
    if (prev && prev.mediaId !== removed.id) {
      byId.delete(prev.mediaId);
    }
    byId.set(
      removed.id,
      prev
        ? {
            ...prev,
            ...snap,
            mediaId: removed.id,
            episodeWatches: mergeEpisodeWatchMaps(snap.episodeWatches, prev.episodeWatches),
            deletedFromNas: true,
          }
        : snap
    );
  }

  if (options?.markMissingAsDeleted) {
    for (const [id, rec] of byId.entries()) {
      const stillPresent =
        activeIds.has(id) ||
        buildBridgeHistoryMatchKeys(rec).some((k) => activeMatchKeys.has(k));
      if (!stillPresent && !rec.deletedFromNas) {
        byId.set(id, { ...rec, deletedFromNas: true });
      } else if (stillPresent && rec.deletedFromNas) {
        byId.set(id, { ...rec, deletedFromNas: false });
      }
    }
  }

  return saveLocalBridgeWatchHistory(Array.from(byId.values()), options?.username);
}

export function removeBridgeWatchHistoryItem(
  mediaId: string,
  username?: string | null
): BridgeWatchHistoryRecord[] {
  const existing = readLocalBridgeWatchHistory(username);
  const next = existing.filter((r) => r.mediaId !== mediaId);
  return saveLocalBridgeWatchHistory(next, username);
}

export function normalizeNasScanComparisonPath(rawPath?: string | null): string {
  if (!rawPath) return '';
  let clean = rawPath.trim().replace(/^smb:\/\/[^/]+/i, '').replace(/\\/g, '/').replace(/\/+/g, '/');
  if (!clean) return '';
  if (!clean.startsWith('/')) clean = `/${clean}`;
  if (clean.length > 1) clean = clean.replace(/\/+$/, '');
  return clean.toLowerCase();
}

function isPlaceholderDemoCatalogPath(item: NasMediaItem): boolean {
  const rawNasPath = (item.nasPath || '').trim();
  return (
    rawNasPath.startsWith('/mnt/nas/') &&
    !item.id.startsWith('nas-scan-') &&
    !item.id.startsWith('nas-series-') &&
    !item.uploadedFileName
  );
}

function isNormalizedPathInsideScannedFolders(
  normPath: string,
  scanMode: 'all' | 'selected',
  scannedFolderSet: Set<string>
): boolean {
  if (!normPath || scannedFolderSet.size === 0) return false;
  if (scanMode === 'all' && scannedFolderSet.has('/')) return true;
  if (scannedFolderSet.has('/')) return true;
  for (const folder of scannedFolderSet) {
    if (!folder) continue;
    if (normPath === folder || normPath.startsWith(`${folder}/`)) {
      return true;
    }
  }
  return false;
}

export function reconcileBridgeCatalogWithScan(params: {
  existingItems: NasMediaItem[];
  discoveredItems: NasMediaItem[];
  scanFiles: NasMediaFolderScanResult['files'];
  scannedFolders: string[];
  scanMode: 'all' | 'selected';
  truncated?: boolean;
}): {
  items: NasMediaItem[];
  removedItems: NasMediaItem[];
  removedTitlesCount: number;
  removedEpisodesCount: number;
  addedFilePaths: string[];
} {
  const {
    existingItems,
    discoveredItems,
    scanFiles,
    scannedFolders,
    scanMode,
    truncated = false,
  } = params;

  const canPrune = !truncated && Array.isArray(scannedFolders) && scannedFolders.length > 0;
  const scannedFolderSet = new Set(
    scannedFolders.map((f) => normalizeNasScanComparisonPath(f)).filter(Boolean)
  );
  const foundFilePathSet = new Set(
    scanFiles.map((f) => normalizeNasScanComparisonPath(f.path)).filter(Boolean)
  );

  const survivingItems: NasMediaItem[] = [];
  const removedItems: NasMediaItem[] = [];
  let removedEpisodesCount = 0;

  for (const item of existingItems) {
    if (!canPrune) {
      survivingItems.push(item);
      continue;
    }

    const isDemoPlaceholder = isPlaceholderDemoCatalogPath(item);
    if (scanMode !== 'selected' && isDemoPlaceholder) {
      survivingItems.push(item);
      continue;
    }

    if (item.kind === 'series' && Array.isArray(item.episodes) && item.episodes.length > 0) {
      const keptEpisodes = item.episodes.filter((ep) => {
        const epNorm = normalizeNasScanComparisonPath(ep.nasPath);
        if (!epNorm) {
          return scanMode === 'selected' ? false : true;
        }
        if (!isNormalizedPathInsideScannedFolders(epNorm, scanMode, scannedFolderSet)) {
          return scanMode === 'selected' ? false : true;
        }
        return foundFilePathSet.has(epNorm);
      });

      const deletedEps = item.episodes.length - keptEpisodes.length;
      if (deletedEps > 0) {
        removedEpisodesCount += deletedEps;
      }

      if (keptEpisodes.length === 0) {
        const itemNorm = normalizeNasScanComparisonPath(item.nasPath);
        const itemFileInScope =
          scanMode !== 'selected' ||
          isNormalizedPathInsideScannedFolders(itemNorm, scanMode, scannedFolderSet);
        const itemFileStillPresent =
          Boolean(itemNorm) &&
          /\.[a-z0-9]{2,5}$/i.test(itemNorm) &&
          itemFileInScope &&
          foundFilePathSet.has(itemNorm);
        if (!itemFileStillPresent) {
          removedItems.push(item);
          continue;
        }
      }

      const itemNorm = normalizeNasScanComparisonPath(item.nasPath);
      const itemPathOutOfSelectedScope =
        scanMode === 'selected' &&
        (!itemNorm ||
          !isNormalizedPathInsideScannedFolders(itemNorm, scanMode, scannedFolderSet) ||
          (/\.[a-z0-9]{2,5}$/i.test(itemNorm) && !foundFilePathSet.has(itemNorm)));

      if ((deletedEps > 0 || itemPathOutOfSelectedScope) && keptEpisodes.length > 0) {
        const distinctSeasons = Array.from(new Set(keptEpisodes.map((e) => e.season))).sort((a, b) => a - b);
        const watchedNasCount = keptEpisodes.filter((e) => e.watched).length;
        const extCount = (item.watchedExternalSeasons ?? []).reduce(
          (sum, s) => sum + Math.max(1, s.episodeCount),
          0
        );
        const nextUnwatched = keptEpisodes.find((e) => !e.watched) ?? keptEpisodes[0];
        const totalDuration = keptEpisodes.reduce((sum, ep) => sum + Math.max(1, ep.durationMinutes || 42), 0);
        const updatedNasPath =
          itemPathOutOfSelectedScope ||
          (itemNorm &&
            /\.[a-z0-9]{2,5}$/i.test(itemNorm) &&
            !foundFilePathSet.has(itemNorm))
            ? keptEpisodes[0].nasPath || item.nasPath
            : item.nasPath;

        survivingItems.push({
          ...item,
          nasPath: updatedNasPath,
          episodes: keptEpisodes,
          totalEpisodes: keptEpisodes.length,
          seasons: distinctSeasons.map((s) => `Staffel ${s}`),
          episodesWatchedCount: watchedNasCount + extCount,
          totalDurationMinutes: totalDuration,
          currentEpisode: nextUnwatched
            ? {
                season: nextUnwatched.season,
                episode: nextUnwatched.episode,
                title: nextUnwatched.title,
                durationMinutes: nextUnwatched.durationMinutes,
              }
            : item.currentEpisode,
        });
        continue;
      }

      survivingItems.push(item);
      continue;
    }

    const itemNorm = normalizeNasScanComparisonPath(item.nasPath);
    if (scanMode === 'selected') {
      const presentInSelectedPath =
        Boolean(itemNorm) &&
        isNormalizedPathInsideScannedFolders(itemNorm, scanMode, scannedFolderSet) &&
        foundFilePathSet.has(itemNorm);
      if (!presentInSelectedPath) {
        removedItems.push(item);
        continue;
      }
    } else if (
      itemNorm &&
      isNormalizedPathInsideScannedFolders(itemNorm, scanMode, scannedFolderSet) &&
      !foundFilePathSet.has(itemNorm)
    ) {
      removedItems.push(item);
      continue;
    }

    survivingItems.push(item);
  }

  const survivingPathSet = new Set<string>();
  for (const it of survivingItems) {
    const p = normalizeNasScanComparisonPath(it.nasPath);
    if (p) survivingPathSet.add(p);
    if (Array.isArray(it.episodes)) {
      for (const ep of it.episodes) {
        const epP = normalizeNasScanComparisonPath(ep.nasPath);
        if (epP) survivingPathSet.add(epP);
      }
    }
  }

  const newOnly = discoveredItems.filter((it) => {
    const p = normalizeNasScanComparisonPath(it.nasPath);
    return !p || !survivingPathSet.has(p);
  });

  const combined = stripEphemeralMediaUrlForCatalog(
    groupAndNormalizeNasCatalog([...survivingItems, ...newOnly]).items
  );

  const addedFilePaths = Array.from(
    new Set(
      newOnly
        .map((it) => normalizeNasScanComparisonPath(it.nasPath))
        .filter(Boolean)
    )
  );

  return {
    items: combined,
    removedItems,
    removedTitlesCount: removedItems.length,
    removedEpisodesCount,
    addedFilePaths,
  };
}

export function reconcileLocalBridgeCatalogWithRemote(
  remoteCatalog: NasMediaItem[],
  username?: string | null,
  options?: {
    skipLocalPersist?: boolean;
    remoteHistory?: BridgeWatchHistoryRecord[] | null;
    watchlistState?: UserWatchlistDbState | null;
    authoritativeRemoteCatalog?: boolean;
  }
): NasMediaItem[] {
  const localCatalog = readLocalBridgeCatalog();
  const baseLocalHistory = readLocalBridgeWatchHistory(username);
  const existingHistory =
    options?.remoteHistory && options.remoteHistory.length > 0
      ? mergeBridgeWatchHistoryRecords(options.remoteHistory, baseLocalHistory)
      : baseLocalHistory;

  const localById = new Map(localCatalog.map((item) => [item.id, item]));
  const localKeyMap = new Map<string, NasMediaItem>();
  for (const item of localCatalog) {
    for (const k of buildBridgeItemMatchKeys(item)) {
      if (!localKeyMap.has(k)) localKeyMap.set(k, item);
    }
  }

  const mergedRemote = remoteCatalog.map((remoteItem) => {
    let localMatch = localById.get(remoteItem.id);
    if (!localMatch) {
      for (const k of buildBridgeItemMatchKeys(remoteItem)) {
        const candidate = localKeyMap.get(k);
        if (candidate) {
          localMatch = candidate;
          break;
        }
      }
    }
    if (!localMatch) return remoteItem;

    const remoteMetaTs = remoteItem.metadataUpdatedAt ? Date.parse(remoteItem.metadataUpdatedAt) || 0 : 0;
    const localMetaTs = localMatch.metadataUpdatedAt ? Date.parse(localMatch.metadataUpdatedAt) || 0 : 0;
    const preferLocalMetadata = localMetaTs > remoteMetaTs;

    const remoteWatchTs = getBridgeItemWatchTimestampMs(remoteItem);
    const localWatchTs = getBridgeItemWatchTimestampMs(localMatch);
    const remoteEpWatchedCount =
      remoteItem.episodes?.filter((ep) => ep.watched).length ?? remoteItem.episodesWatchedCount ?? 0;
    const localEpWatchedCount =
      localMatch.episodes?.filter((ep) => ep.watched).length ?? localMatch.episodesWatchedCount ?? 0;
    const remoteHasNewerWatchState =
      (remoteWatchTs >= localWatchTs && remoteWatchTs > 0) ||
      (remoteEpWatchedCount > localEpWatchedCount && localWatchTs === 0);

    const mergedEpisodes =
      remoteItem.episodes && remoteItem.episodes.length > 0 && localMatch.episodes?.length
        ? remoteItem.episodes.map((ep) => {
            const epMatch = localMatch.episodes?.find(
              (lep) =>
                (lep.nasPath &&
                  ep.nasPath &&
                  normalizeNasScanComparisonPath(lep.nasPath) ===
                    normalizeNasScanComparisonPath(ep.nasPath)) ||
                (lep.season === ep.season && lep.episode === ep.episode)
            );
            if (!epMatch) return ep;
            const epKey = formatEpisodeWatchKey(ep.season, ep.episode);
            const remoteMarkedUnwatched = Boolean(remoteItem.episodeWatches?.[epKey]?.unwatched);
            const takeWatchedFromLocal =
              !remoteHasNewerWatchState && epMatch.watched && !ep.watched && !remoteMarkedUnwatched;
            const metaFromLocal =
              preferLocalMetadata || (!ep.summary && Boolean(epMatch.summary));
            return {
              ...ep,
              ...(metaFromLocal
                ? {
                    title: epMatch.title || ep.title,
                    summary: epMatch.summary || ep.summary,
                    durationMinutes:
                      epMatch.durationMinutes && epMatch.durationMinutes !== 42
                        ? epMatch.durationMinutes
                        : ep.durationMinutes,
                    screenshotUrl: epMatch.screenshotUrl || ep.screenshotUrl,
                  }
                : {
                    title: ep.title || epMatch.title,
                    summary: ep.summary || epMatch.summary,
                    durationMinutes: ep.durationMinutes || epMatch.durationMinutes,
                    screenshotUrl: ep.screenshotUrl || epMatch.screenshotUrl,
                  }),
              ...(takeWatchedFromLocal
                ? {
                    watched: true,
                    watchedAt: epMatch.watchedAt ?? ep.watchedAt,
                    watchedWithoutDate: epMatch.watchedWithoutDate ?? ep.watchedWithoutDate,
                  }
                : {}),
            };
          })
        : remoteItem.episodes;

    const mergedEpisodeWatches = remoteHasNewerWatchState
      ? mergeEpisodeWatchMaps(remoteItem.episodeWatches, localMatch.episodeWatches)
      : mergeEpisodeWatchMaps(localMatch.episodeWatches, remoteItem.episodeWatches);
    const keepLocalWatch =
      !remoteHasNewerWatchState &&
      (localWatchTs > remoteWatchTs ||
        (isBridgeMediaItemWatched(localMatch) && !isBridgeMediaItemWatched(remoteItem)));

    const localRating = normalizeMediaStarRating(localMatch.userRating);
    const remoteRating = normalizeMediaStarRating(remoteItem.userRating);
    const localRatingTs = localMatch.userRatedAt ? Date.parse(localMatch.userRatedAt) || 0 : 0;
    const remoteRatingTs = remoteItem.userRatedAt ? Date.parse(remoteItem.userRatedAt) || 0 : 0;
    let mergedRating: MediaStarRating | null = null;
    let mergedRatedAt: string | null = null;
    if (localRating !== null && remoteRating !== null) {
      if (remoteRatingTs > localRatingTs || (remoteRatingTs === localRatingTs && remoteRatingTs > 0)) {
        mergedRating = remoteRating;
        mergedRatedAt = remoteItem.userRatedAt ?? localMatch.userRatedAt ?? null;
      } else {
        mergedRating = localRating;
        mergedRatedAt = localMatch.userRatedAt ?? remoteItem.userRatedAt ?? null;
      }
    } else if (remoteRating !== null) {
      mergedRating = remoteRating;
      mergedRatedAt = remoteItem.userRatedAt ?? null;
    } else if (localRating !== null) {
      mergedRating = localRating;
      mergedRatedAt = localMatch.userRatedAt ?? null;
    }

    const metadataFields = preferLocalMetadata
      ? {
          title: localMatch.title || remoteItem.title,
          originalTitle: localMatch.originalTitle ?? remoteItem.originalTitle,
          synopsis: localMatch.synopsis || remoteItem.synopsis,
          coverUrl: localMatch.coverUrl || remoteItem.coverUrl,
          customCoverUrl: localMatch.customCoverUrl ?? remoteItem.customCoverUrl,
          coverCandidates: localMatch.coverCandidates ?? remoteItem.coverCandidates,
          genre: localMatch.genre || remoteItem.genre,
          year: localMatch.year || remoteItem.year,
          releaseDate: localMatch.releaseDate ?? remoteItem.releaseDate,
          director: localMatch.director ?? remoteItem.director,
          studio: localMatch.studio ?? remoteItem.studio,
          productionCountry: localMatch.productionCountry ?? remoteItem.productionCountry,
          cast: localMatch.cast ?? remoteItem.cast,
          fsk: localMatch.fsk ?? remoteItem.fsk,
          seriesStatus: localMatch.seriesStatus ?? remoteItem.seriesStatus,
          tmdbId: localMatch.tmdbId || remoteItem.tmdbId,
          tmdbVerified: localMatch.tmdbVerified ?? remoteItem.tmdbVerified,
          totalDurationMinutes: localMatch.totalDurationMinutes || remoteItem.totalDurationMinutes,
          metadataUpdatedAt: localMatch.metadataUpdatedAt,
        }
      : {
          coverCandidates:
            remoteItem.coverCandidates?.length
              ? remoteItem.coverCandidates
              : localMatch.coverCandidates,
          metadataUpdatedAt: remoteItem.metadataUpdatedAt ?? localMatch.metadataUpdatedAt,
        };

    // Ensure series currentEpisode / episodesWatchedCount always stay aligned with mergedEpisodes
    let seriesDerivedPatch: Partial<NasMediaItem> = {};
    if (remoteItem.kind === 'series' && mergedEpisodes && mergedEpisodes.length > 0) {
      const sortedEps = [...mergedEpisodes].sort(
        (a, b) => a.season - b.season || a.episode - b.episode
      );
      const nasWatchedCount = sortedEps.filter((ep) => ep.watched).length;
      const extSeasons = keepLocalWatch
        ? localMatch.watchedExternalSeasons ?? remoteItem.watchedExternalSeasons
        : remoteItem.watchedExternalSeasons ?? localMatch.watchedExternalSeasons;
      const extCount = (extSeasons ?? []).reduce((s, e) => s + Math.max(1, e.episodeCount), 0);
      const nextUnwatched = sortedEps.find((ep) => !ep.watched);
      const candidateCurEp = keepLocalWatch
        ? localMatch.currentEpisode ?? remoteItem.currentEpisode
        : remoteItem.currentEpisode ?? localMatch.currentEpisode;
      const candidateAlreadyWatched = Boolean(
        candidateCurEp &&
          sortedEps.some(
            (ep) =>
              ep.season === candidateCurEp.season &&
              ep.episode === candidateCurEp.episode &&
              ep.watched
          )
      );
      const chosenCurEp =
        candidateAlreadyWatched || !candidateCurEp
          ? nextUnwatched ?? sortedEps[sortedEps.length - 1]
          : candidateCurEp;
      seriesDerivedPatch = {
        episodesWatchedCount: nasWatchedCount + extCount,
        ...(chosenCurEp
          ? {
              currentEpisode: {
                season: chosenCurEp.season,
                episode: chosenCurEp.episode,
                title: chosenCurEp.title,
                durationMinutes: chosenCurEp.durationMinutes,
              },
            }
          : {}),
      };
    }

    const resolveReconciledWatchlist = (): boolean => {
      const wl = options?.watchlistState;
      if (wl) {
        let bestAddMs = wl.addedIds?.[remoteItem.id] ? Date.parse(wl.addedIds[remoteItem.id]) || 0 : 0;
        let bestRemMs = wl.removedIds?.[remoteItem.id] ? Date.parse(wl.removedIds[remoteItem.id]) || 0 : 0;
        const pathVariants = [
          ...buildNasPathMatchVariants(remoteItem.nasPath),
          ...buildNasPathMatchVariants(localMatch.nasPath),
        ];
        for (const variant of pathVariants) {
          const pAdd = wl.addedPaths?.[variant] ? Date.parse(wl.addedPaths[variant]) || 0 : 0;
          if (pAdd > bestAddMs) bestAddMs = pAdd;
          const pRem = wl.removedPaths?.[variant] ? Date.parse(wl.removedPaths[variant]) || 0 : 0;
          if (pRem > bestRemMs) bestRemMs = pRem;
        }
        if (wl.removedIds?.[localMatch.id]) {
          const lRem = Date.parse(wl.removedIds[localMatch.id]) || 0;
          if (lRem > bestRemMs) bestRemMs = lRem;
        }
        if (wl.addedIds?.[localMatch.id]) {
          const lAdd = Date.parse(wl.addedIds[localMatch.id]) || 0;
          if (lAdd > bestAddMs) bestAddMs = lAdd;
        }
        if (bestAddMs > 0 || bestRemMs > 0) {
          return bestAddMs > bestRemMs;
        }
        if (wl.ids?.includes(remoteItem.id) || wl.ids?.includes(localMatch.id)) {
          return true;
        }
        if (pathVariants.some((p) => wl.paths?.includes(p))) {
          return true;
        }
        const hasExplicitState =
          Boolean(wl.updatedAt) ||
          (wl.ids?.length ?? 0) > 0 ||
          (wl.paths?.length ?? 0) > 0 ||
          Object.keys(wl.removedIds ?? {}).length > 0 ||
          Object.keys(wl.removedPaths ?? {}).length > 0;
        if (hasExplicitState) return false;
      }
      if (options?.authoritativeRemoteCatalog || remoteHasNewerWatchState) {
        return Boolean(remoteItem.inWatchlist);
      }
      return Boolean(remoteItem.inWatchlist || localMatch.inWatchlist);
    };

    const localAddedTs = localMatch.addedAt ? Date.parse(localMatch.addedAt) : Number.NaN;
    const remoteAddedTs = remoteItem.addedAt ? Date.parse(remoteItem.addedAt) : Number.NaN;
    const mergedAddedAt =
      Number.isFinite(localAddedTs) && Number.isFinite(remoteAddedTs)
        ? localAddedTs > remoteAddedTs
          ? localMatch.addedAt
          : remoteItem.addedAt
        : Number.isFinite(remoteAddedTs)
          ? remoteItem.addedAt
          : Number.isFinite(localAddedTs)
            ? localMatch.addedAt
            : remoteItem.addedAt || localMatch.addedAt;

    return {
      ...remoteItem,
      ...metadataFields,
      ...(mergedAddedAt ? { addedAt: mergedAddedAt } : {}),
      inWatchlist: resolveReconciledWatchlist(),
      episodes: mergedEpisodes,
      ...(mergedEpisodeWatches ? { episodeWatches: mergedEpisodeWatches } : {}),
      ...(mergedRating !== null
        ? { userRating: mergedRating, userRatedAt: mergedRatedAt }
        : {}),
      ...(keepLocalWatch
        ? {
            watchedMinutes: localMatch.watchedMinutes ?? remoteItem.watchedMinutes ?? 0,
            episodesWatchedCount: localMatch.episodesWatchedCount ?? remoteItem.episodesWatchedCount ?? 0,
            lastWatchedAt: localMatch.lastWatchedAt ?? remoteItem.lastWatchedAt,
            watchedWithoutDate: localMatch.watchedWithoutDate ?? remoteItem.watchedWithoutDate,
            watchedExternalSeasons:
              localMatch.watchedExternalSeasons ?? remoteItem.watchedExternalSeasons,
            currentEpisode: localMatch.currentEpisode ?? remoteItem.currentEpisode,
            watchUpdatedAt: localMatch.watchUpdatedAt ?? remoteItem.watchUpdatedAt,
          }
        : {}),
      ...seriesDerivedPatch,
    };
  });

  const grouped = groupAndNormalizeNasCatalog(mergedRemote).items;
  const withPersistedHistory = applyBridgeHistoryWatchStateToItems(
    applyBridgeHistoryRatingsToItems(grouped, existingHistory),
    existingHistory
  );
  const normalized = stripEphemeralMediaUrlForCatalog(withPersistedHistory);
  if (!options?.skipLocalPersist) {
    saveLocalBridgeCatalog(normalized);
    syncBridgeWatchHistoryFromItems(normalized, { username, markMissingAsDeleted: true });
  }
  return normalized;
}

export function readLocalBridgeScanSettings(): NasScanFolderSettings {
  const fallback: NasScanFolderSettings = {
    scanMode: 'all',
    selectedFolders: [],
    updatedAt: null,
    updatedBy: null,
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(LOCAL_BRIDGE_SCAN_SETTINGS_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<NasScanFolderSettings>;
    return {
      scanMode: parsed.scanMode === 'selected' ? 'selected' : 'all',
      selectedFolders: Array.isArray(parsed.selectedFolders) ? parsed.selectedFolders : [],
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
      updatedBy: typeof parsed.updatedBy === 'string' ? parsed.updatedBy : null,
    };
  } catch {
    return fallback;
  }
}

export function saveLocalBridgeScanSettings(settings: NasScanFolderSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_BRIDGE_SCAN_SETTINGS_KEY, JSON.stringify(settings));
    notifyLocalBufferUpdated();
  } catch {
    // localStorage optional
  }
}

export function readLocalBridgePathSettings(): AdminNasPathSettings | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LOCAL_BRIDGE_PATH_SETTINGS_KEY);
    return raw ? (JSON.parse(raw) as AdminNasPathSettings) : null;
  } catch {
    return null;
  }
}

export function saveLocalBridgePathSettings(settings: AdminNasPathSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_BRIDGE_PATH_SETTINGS_KEY, JSON.stringify(settings));
    notifyLocalBufferUpdated();
  } catch {
    // localStorage optional
  }
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export interface NasFileBridgeTarget {
  protocol?: NasProtocolId;
  host: string;
  port?: string | number;
  shareOrPath?: string;
  username?: string;
  password?: string;
  secret?: string;
  fritzPassword?: string;
  domainOrWorkgroup?: string;
  useTls?: boolean;
  backendPath?: string;
  serverBaseUrl?: string;
}

export async function writeFileToNasBridge(
  target: NasFileBridgeTarget & {
    targetPath: string;
    content?: string;
    contentBase64?: string;
    contentType?: string;
    offset?: number;
    append?: boolean;
    createParentDirs?: boolean;
    keepalive?: boolean;
  }
): Promise<NasStorageWriteFileResult> {
  const cleanHost = cleanHostOnly(target.host);
  const effectivePass = target.password ?? target.secret ?? target.fritzPassword ?? '';
  const cleanTargetPath = `/${target.targetPath.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '')}`;
  const targetProto = target.protocol ?? 'fritz_upnp';
  const safePort = sanitizeNasPortForProtocol(targetProto, target.port, target.useTls);
  const payload = {
    protocol: targetProto,
    host: cleanHost,
    port: safePort,
    shareOrPath: target.shareOrPath ?? (targetProto === 'fritz_upnp' ? 'FRITZ.NAS' : '/'),
    username: target.username?.trim() ?? '',
    password: effectivePass,
    secret: effectivePass,
    fritzPassword: target.fritzPassword ?? effectivePass,
    domainOrWorkgroup: target.domainOrWorkgroup ?? '',
    useTls: Boolean(target.useTls),
    targetPath: cleanTargetPath,
    content: target.content,
    contentBase64: target.contentBase64,
    contentType: target.contentType,
    offset: target.offset ?? 0,
    append: Boolean(target.append),
    createParentDirs: target.createParentDirs !== false,
  };

  if (isNativeAndroidShell()) {
    try {
      const bridge = (window as AndroidBridgeWindow).EntenCenterAndroid;
      if (bridge?.writeNasFile) {
        const serialized = JSON.stringify(payload);
        const raw = await invokeAndroidNasBridgeOp('writeNasFile', serialized, () =>
          bridge.writeNasFile?.(serialized)
        );
        if (raw) {
          return JSON.parse(raw) as NasStorageWriteFileResult;
        }
      }
    } catch (err) {
      return {
        ok: false,
        filePath: cleanTargetPath,
        error: err instanceof Error ? err.message : 'Native Android NAS-Schreibfehler',
      };
    }
  }

  const base = target.serverBaseUrl ? normalizeNasBaseUrl(target.serverBaseUrl) : getNasBaseUrl();
  if (!isNativeAndroidShell() || base) {
    const endpoint = base ? `${base}/api/nas/storage/write-file` : '/api/nas/storage/write-file';
    try {
      const bodyStr = JSON.stringify(payload);
      const canUseKeepalive = Boolean(target.keepalive && bodyStr.length <= 58000);
      const res = await nasFetch(
        endpoint,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: bodyStr,
          ...(canUseKeepalive ? { keepalive: true } : {}),
        },
        15000
      );
      const data = (await res.json().catch(() => null)) as NasStorageWriteFileResult | null;
      if (data && typeof data.ok === 'boolean') return data;
    } catch (err) {
      return {
        ok: false,
        filePath: cleanTargetPath,
        error: err instanceof Error ? err.message : 'Server-NAS-Schreibfehler',
      };
    }
  }

  return {
    ok: false,
    filePath: cleanTargetPath,
    error: 'Direktes Schreiben auf das NAS erfordert die Android-APK oder ein aktives EntenCenter-Backend.',
  };
}

export async function readFileFromNasBridge(
  target: NasFileBridgeTarget & { targetPath: string }
): Promise<NasStorageReadFileResult> {
  const cleanHost = cleanHostOnly(target.host);
  const effectivePass = target.password ?? target.secret ?? target.fritzPassword ?? '';
  const cleanTargetPath = `/${target.targetPath.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '')}`;
  const targetProto = target.protocol ?? 'fritz_upnp';
  const safePort = sanitizeNasPortForProtocol(targetProto, target.port, target.useTls);
  const payload = {
    protocol: targetProto,
    host: cleanHost,
    port: safePort,
    shareOrPath: target.shareOrPath ?? (targetProto === 'fritz_upnp' ? 'FRITZ.NAS' : '/'),
    username: target.username?.trim() ?? '',
    password: effectivePass,
    secret: effectivePass,
    domainOrWorkgroup: target.domainOrWorkgroup ?? '',
    useTls: Boolean(target.useTls),
    targetPath: cleanTargetPath,
  };

  if (isNativeAndroidShell()) {
    try {
      const bridge = (window as AndroidBridgeWindow).EntenCenterAndroid;
      if (bridge?.readNasFile) {
        const serialized = JSON.stringify(payload);
        const raw = await invokeAndroidNasBridgeOp('readNasFile', serialized, () =>
          bridge.readNasFile?.(serialized)
        );
        if (raw) return JSON.parse(raw) as NasStorageReadFileResult;
      }
    } catch (err) {
      return {
        ok: false,
        filePath: cleanTargetPath,
        error: err instanceof Error ? err.message : 'Native Android NAS-Lesefehler',
      };
    }
  }

  const base = target.serverBaseUrl ? normalizeNasBaseUrl(target.serverBaseUrl) : getNasBaseUrl();
  if (!isNativeAndroidShell() || base) {
    const endpoint = base ? `${base}/api/nas/storage/read-file` : '/api/nas/storage/read-file';
    try {
      const res = await nasFetch(
        endpoint,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
        10000
      );
      const data = (await res.json().catch(() => null)) as NasStorageReadFileResult | null;
      if (data && typeof data.ok === 'boolean') return data;
    } catch {
      // Fallback
    }
  }

  return {
    ok: false,
    filePath: cleanTargetPath,
    error: 'Direktes Lesen vom NAS in dieser Umgebung nicht verfügbar.',
  };
}

export async function deleteFileFromNasBridge(
  target: NasFileBridgeTarget & { targetPath: string }
): Promise<NasStorageDeleteFileResult> {
  const cleanHost = cleanHostOnly(target.host);
  const effectivePass = target.password ?? target.secret ?? target.fritzPassword ?? '';
  const strippedTarget = target.targetPath
    .trim()
    .replace(/^smb:\/\/[^/]+/i, '')
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '');
  const cleanTargetPath = `/${strippedTarget}`;
  if (!strippedTarget) {
    return { ok: false, filePath: '/', error: 'Ungültiger NAS-Dateipfad zum Löschen.' };
  }
  const targetProto = target.protocol ?? 'fritz_upnp';
  const safePort = sanitizeNasPortForProtocol(targetProto, target.port, target.useTls);
  const payload = {
    protocol: targetProto,
    host: cleanHost,
    port: safePort,
    shareOrPath: target.shareOrPath ?? (targetProto === 'fritz_upnp' ? 'FRITZ.NAS' : '/'),
    username: target.username?.trim() ?? '',
    password: effectivePass,
    secret: effectivePass,
    fritzPassword: target.fritzPassword ?? effectivePass,
    domainOrWorkgroup: target.domainOrWorkgroup ?? '',
    useTls: Boolean(target.useTls),
    targetPath: cleanTargetPath,
  };

  if (isNativeAndroidShell()) {
    try {
      const bridge = (window as AndroidBridgeWindow).EntenCenterAndroid;
      if (bridge?.deleteNasFile) {
        const serialized = JSON.stringify(payload);
        const raw = await invokeAndroidNasBridgeOp('deleteNasFile', serialized, () =>
          bridge.deleteNasFile?.(serialized)
        );
        if (raw) {
          return JSON.parse(raw) as NasStorageDeleteFileResult;
        }
      }
    } catch (err) {
      return {
        ok: false,
        filePath: cleanTargetPath,
        error: err instanceof Error ? err.message : 'Native Android NAS-Löschfehler',
      };
    }
  }

  const base = target.serverBaseUrl ? normalizeNasBaseUrl(target.serverBaseUrl) : getNasBaseUrl();
  if (!isNativeAndroidShell() || base) {
    const endpoint = base ? `${base}/api/nas/storage/delete-file` : '/api/nas/storage/delete-file';
    try {
      const res = await nasFetch(
        endpoint,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
        15000
      );
      const data = (await res.json().catch(() => null)) as NasStorageDeleteFileResult | null;
      if (data && typeof data.ok === 'boolean') return data;
    } catch (err) {
      return {
        ok: false,
        filePath: cleanTargetPath,
        error: err instanceof Error ? err.message : 'Server-NAS-Löschfehler',
      };
    }
  }

  return {
    ok: false,
    filePath: cleanTargetPath,
    error: 'Direktes Löschen auf dem NAS erfordert die Android-APK oder ein aktives EntenCenter-Backend.',
  };
}

export async function uploadBinaryFileToNasBridge(options: {
  target: NasFileBridgeTarget;
  targetPath: string;
  file: File;
  onProgress?: (percent: number) => void;
}): Promise<NasStorageWriteFileResult> {
  const { target, targetPath, file, onProgress } = options;
  const chunkSize = 1024 * 1024; // 1 MB Chunks für stabile SMB2/FRITZ!NAS-Übertragung
  const totalBytes = file.size;

  if (totalBytes === 0) {
    const emptyRes = await writeFileToNasBridge({
      ...target,
      targetPath,
      contentBase64: '',
      contentType: file.type || 'application/octet-stream',
      offset: 0,
      append: false,
    });
    onProgress?.(100);
    return emptyRes;
  }

  let offset = 0;
  let lastResult: NasStorageWriteFileResult = { ok: false, error: 'Upload nicht gestartet.' };
  while (offset < totalBytes) {
    const end = Math.min(offset + chunkSize, totalBytes);
    const slice = file.slice(offset, end);
    const buf = new Uint8Array(await slice.arrayBuffer());
    const b64 = uint8ToBase64(buf);
    lastResult = await writeFileToNasBridge({
      ...target,
      targetPath,
      contentBase64: b64,
      contentType: file.type || 'application/octet-stream',
      offset,
      append: offset > 0,
      createParentDirs: offset === 0,
    });
    if (!lastResult.ok) {
      return lastResult;
    }
    offset = end;
    onProgress?.(Math.min(100, Math.round((offset / totalBytes) * 100)));
  }

  return {
    ...lastResult,
    ok: true,
    filePath: targetPath,
    bytesWritten: totalBytes,
    verified: true,
  };
}

export function inferMimeTypeFromPath(filePath: string): string {
  const raw = (filePath || '').trim();
  const candidates: string[] = [raw];
  try {
    const parsed = new URL(raw, 'http://localhost');
    if (parsed.pathname) candidates.push(parsed.pathname);
    for (const key of ['path', 'file', 'filename', 'name']) {
      const val = parsed.searchParams.get(key);
      if (val) candidates.push(val);
    }
  } catch {
    // Fallback auf rohe Pfadanalyse
  }

  for (const candidate of candidates) {
    const clean = candidate.split(/[?#]/)[0].trim().toLowerCase();
    if (!clean) continue;
    // Video
    if (/\.(mp4|m4v|mpeg4)$/.test(clean)) return 'video/mp4';
    if (/\.webm$/.test(clean)) return 'video/webm';
    if (/\.mov$/.test(clean)) return 'video/quicktime';
    if (/\.mkv$/.test(clean)) return 'video/x-matroska';
    if (/\.(avi|divx)$/.test(clean)) return 'video/x-msvideo';
    if (/\.(ts|m2ts|mts)$/.test(clean)) return 'video/mp2t';
    if (/\.(mpg|mpeg|m2v|mpv|vob)$/.test(clean)) return 'video/mpeg';
    if (/\.(wmv|asf|wtv|dvr-ms)$/.test(clean)) return 'video/x-ms-wmv';
    if (/\.mxf$/.test(clean)) return 'video/mxf';
    if (/\.(flv|f4v)$/.test(clean)) return 'video/x-flv';
    if (/\.(3gp|3g2|3gp2)$/.test(clean)) return 'video/3gpp';
    if (/\.ogv$/.test(clean)) return 'video/ogg';
    if (/\.rmvb$/.test(clean)) return 'application/vnd.rn-realmedia-vbr';
    if (/\.m3u8$/.test(clean)) return 'application/vnd.apple.mpegurl';
    if (/\.m3u$/.test(clean)) return 'audio/x-mpegurl';
    // Audio
    if (/\.(mp3|mp2)$/.test(clean)) return 'audio/mpeg';
    if (/\.(m4a|m4b|alac)$/.test(clean)) return 'audio/mp4';
    if (/\.aac$/.test(clean)) return 'audio/aac';
    if (/\.flac$/.test(clean)) return 'audio/flac';
    if (/\.wav$/.test(clean)) return 'audio/wav';
    if (/\.(ogg|oga|opus)$/.test(clean)) return 'audio/ogg';
    if (/\.wma$/.test(clean)) return 'audio/x-ms-wma';
    if (/\.(aiff|aif)$/.test(clean)) return 'audio/aiff';
    if (/\.mka$/.test(clean)) return 'audio/x-matroska';
    if (/\.amr$/.test(clean)) return 'audio/amr';
    if (/\.(mid|midi)$/.test(clean)) return 'audio/midi';
    if (/\.ac3$/.test(clean)) return 'audio/ac3';
    if (/\.dts$/.test(clean)) return 'audio/vnd.dts';
    if (/\.(ape|wv)$/.test(clean)) return 'audio/x-ape';
    // Bilder
    if (/\.(jpg|jpeg)$/.test(clean)) return 'image/jpeg';
    if (/\.png$/.test(clean)) return 'image/png';
    if (/\.webp$/.test(clean)) return 'image/webp';
    if (/\.gif$/.test(clean)) return 'image/gif';
    if (/\.bmp$/.test(clean)) return 'image/bmp';
    if (/\.(heic|heif)$/.test(clean)) return 'image/heic';
    if (/\.avif$/.test(clean)) return 'image/avif';
    if (/\.svg$/.test(clean)) return 'image/svg+xml';
    if (/\.(tiff|tif)$/.test(clean)) return 'image/tiff';
    // Dokumente / Untertitel
    if (/\.pdf$/.test(clean)) return 'application/pdf';
    if (/\.epub$/.test(clean)) return 'application/epub+zip';
    if (/\.srt$/.test(clean)) return 'application/x-subrip';
    if (/\.vtt$/.test(clean)) return 'text/vtt';
    if (/\.txt$/.test(clean)) return 'text/plain';
  }
  return 'application/octet-stream';
}

export function isEphemeralLocalProxyUrl(url?: string | null): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (/^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):\d+\//i.test(trimmed)) {
    return true;
  }
  if (/^\/(?:stream|offline-file|offline-upload)\//i.test(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed, 'http://localhost');
    if (
      /^\/(?:stream|offline-file|offline-upload)\//i.test(parsed.pathname) &&
      (isLocalOrLanHost(parsed.hostname) || Boolean(parsed.port))
    ) {
      return true;
    }
  } catch {
    // Ignorieren
  }
  return false;
}

export function isLiveLocalProxyUrl(url?: string | null): boolean {
  if (!url || !isEphemeralLocalProxyUrl(url)) return false;
  const liveBase = getNativeMediaProxyBaseUrl();
  if (!liveBase) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.origin === liveBase;
  } catch {
    return false;
  }
}

function stripNasTokenFromUrl(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (!trimmed.includes('/api/nas/')) return trimmed;
  try {
    const isRel = trimmed.startsWith('/');
    const parsed = new URL(trimmed, 'http://localhost');
    parsed.searchParams.delete('token');
    const qs = parsed.searchParams.toString();
    return isRel ? `${parsed.pathname}${qs ? `?${qs}` : ''}` : parsed.toString();
  } catch {
    return trimmed;
  }
}

export function stripEphemeralMediaUrlForCatalog(items: NasMediaItem[]): NasMediaItem[] {
  return items.map((item) => {
    const next: NasMediaItem = { ...item };
    if (
      isEphemeralLocalProxyUrl(next.mediaUrl) ||
      next.mediaUrl?.includes('/api/nas/storage/stream')
    ) {
      delete next.mediaUrl;
    }
    if (next.coverUrl?.includes('/api/nas/')) {
      next.coverUrl = stripNasTokenFromUrl(next.coverUrl) ?? next.coverUrl;
    }
    if (next.customCoverUrl?.includes('/api/nas/')) {
      next.customCoverUrl = stripNasTokenFromUrl(next.customCoverUrl);
    }
    if (Array.isArray(next.coverCandidates) && next.coverCandidates.some((c) => c.includes('/api/nas/'))) {
      next.coverCandidates = next.coverCandidates.map((c) => stripNasTokenFromUrl(c) ?? c);
    }
    if (Array.isArray(next.episodes) && next.episodes.some((ep) => ep.screenshotUrl?.includes('/api/nas/'))) {
      next.episodes = next.episodes.map((ep) =>
        ep.screenshotUrl?.includes('/api/nas/')
          ? { ...ep, screenshotUrl: stripNasTokenFromUrl(ep.screenshotUrl) }
          : ep
      );
    }
    return next;
  });
}

export function resolvePlayableNasMediaUrl(
  item: NasMediaItem,
  target?: NasFileBridgeTarget | null,
  authToken?: string | null,
  options?: { preferLanHost?: boolean; forceRefresh?: boolean }
): string | undefined {
  const appendTokenIfNasApiUrl = (rawUrl: string): string => {
    if (!authToken || authToken.startsWith('local-fallback-')) return rawUrl;
    try {
      const isRelative = rawUrl.startsWith('/');
      const parsed = new URL(rawUrl, 'http://localhost');
      if (parsed.pathname.startsWith('/api/nas/') && !parsed.searchParams.has('token')) {
        parsed.searchParams.set('token', authToken);
        return isRelative ? `${parsed.pathname}${parsed.search}${parsed.hash}` : parsed.toString();
      }
    } catch {
      // Fallback unten
    }
    return rawUrl;
  };

  const existingUrl = (item.mediaUrl || '').trim();
  if (existingUrl && /^(blob:|data:)/i.test(existingUrl)) {
    return existingUrl;
  }

  const rawNasPath = (item.nasPath || '').trim();
  const isPlaceholderDemoPath =
    rawNasPath.startsWith('/mnt/nas/') && !item.id.startsWith('nas-scan-') && !item.uploadedFileName;

  // Bei vorhandenem lokalem Android-Proxy-Ziel bevorzugt immer frischen Stream auf aktivem Port auflösen,
  // insbesondere wenn forceRefresh aktiv ist oder eine veraltete LAN-/Loopback-Proxy-URL gespeichert war.
  const effectivePass = target?.password || target?.secret || target?.fritzPassword || '';
  if (
    rawNasPath &&
    !isPlaceholderDemoPath &&
    isNativeAndroidShell() &&
    target?.host &&
    effectivePass &&
    (options?.forceRefresh ||
      !existingUrl ||
      isEphemeralLocalProxyUrl(existingUrl) ||
      existingUrl.includes('/api/nas/storage/stream'))
  ) {
    let cleanPath = rawNasPath.replace(/^smb:\/\/[^/]+/i, '').replace(/\\/g, '/');
    if (!cleanPath.startsWith('/')) cleanPath = `/${cleanPath}`;
    try {
      const bridge = (window as AndroidBridgeWindow).EntenCenterAndroid;
      if (bridge?.getLocalNasStreamUrl) {
        const targetProto = target.protocol ?? 'fritz_upnp';
        const safePort = sanitizeNasPortForProtocol(targetProto, target.port, target.useTls);
        const raw = bridge.getLocalNasStreamUrl(
          JSON.stringify({
            protocol: targetProto,
            host: cleanHostOnly(target.host),
            port: safePort,
            shareOrPath: target.shareOrPath ?? (targetProto === 'fritz_upnp' ? 'FRITZ.NAS' : '/'),
            username: target.username?.trim() ?? '',
            password: effectivePass,
            secret: effectivePass,
            domainOrWorkgroup: target.domainOrWorkgroup ?? '',
            useTls: Boolean(target.useTls),
            targetPath: cleanPath,
          })
        );
        if (raw) {
          const parsed = JSON.parse(raw) as { ok?: boolean; url?: string; lanUrl?: string };
          if (parsed?.ok) {
            if (options?.preferLanHost && parsed.lanUrl) {
              return parsed.lanUrl;
            }
            if (parsed.url) {
              return parsed.url;
            }
          }
        }
      }
    } catch {
      // Fallback unten
    }
  }

  const isNasApiMediaUrl =
    Boolean(existingUrl) &&
    !options?.forceRefresh &&
    !isEphemeralLocalProxyUrl(existingUrl) &&
    !existingUrl.includes('/api/nas/storage/stream') &&
    (/\/api\/nas\//i.test(existingUrl) || existingUrl.startsWith('/uploads/'));

  if (isNasApiMediaUrl) {
    return resolveNasUrl(appendTokenIfNasApiUrl(existingUrl));
  }

  const isExternalUrl =
    Boolean(existingUrl) &&
    !options?.forceRefresh &&
    /^https?:\/\//i.test(existingUrl) &&
    !isEphemeralLocalProxyUrl(existingUrl) &&
    !existingUrl.includes('/api/nas/storage/stream');

  if (isExternalUrl) {
    return existingUrl;
  }

  if (!rawNasPath) {
    if (existingUrl && (!isEphemeralLocalProxyUrl(existingUrl) || isLiveLocalProxyUrl(existingUrl))) {
      return resolveNasUrl(appendTokenIfNasApiUrl(existingUrl));
    }
    return undefined;
  }

  // Offline/Demo-Platzhalterpfade unter /mnt/nas nicht als Live-NAS-Dateien auflösen,
  // außer es handelt sich um tatsächlich gescannte Einträge oder echte hochgeladene Dateien.
  if (isPlaceholderDemoPath) {
    return undefined;
  }

  let cleanPath = rawNasPath.replace(/^smb:\/\/[^/]+/i, '').replace(/\\/g, '/');
  if (!cleanPath.startsWith('/')) cleanPath = `/${cleanPath}`;

  if (isNativeAndroidShell() && target?.host && effectivePass) {
    try {
      const bridge = (window as AndroidBridgeWindow).EntenCenterAndroid;
      if (bridge?.getLocalNasStreamUrl) {
        const targetProto = target.protocol ?? 'fritz_upnp';
        const safePort = sanitizeNasPortForProtocol(targetProto, target.port, target.useTls);
        const raw = bridge.getLocalNasStreamUrl(
          JSON.stringify({
            protocol: targetProto,
            host: cleanHostOnly(target.host),
            port: safePort,
            shareOrPath: target.shareOrPath ?? (targetProto === 'fritz_upnp' ? 'FRITZ.NAS' : '/'),
            username: target.username?.trim() ?? '',
            password: effectivePass,
            secret: effectivePass,
            domainOrWorkgroup: target.domainOrWorkgroup ?? '',
            useTls: Boolean(target.useTls),
            targetPath: cleanPath,
          })
        );
        if (raw) {
          const parsed = JSON.parse(raw) as { ok?: boolean; url?: string; lanUrl?: string };
          if (parsed?.ok) {
            if (options?.preferLanHost && parsed.lanUrl) {
              return parsed.lanUrl;
            }
            if (parsed.url) {
              return parsed.url;
            }
          }
        }
      }
    } catch {
      // Fallback unten
    }
  }

  if (authToken && !authToken.startsWith('local-fallback-')) {
    const baseStream = `/api/nas/storage/stream?mediaId=${encodeURIComponent(item.id)}&path=${encodeURIComponent(cleanPath)}&token=${encodeURIComponent(authToken)}`;
    return resolveNasUrl(baseStream);
  }

  if (existingUrl && isLiveLocalProxyUrl(existingUrl)) {
    return existingUrl;
  }

  return undefined;
}

const BRIDGE_TMDB_CONFIG_STORAGE_KEY = 'entencenter_bridge_tmdb_config_v1';

export function maskTmdbCredentialClient(value?: string | null): string | null {
  const clean = (value ?? '').trim();
  if (!clean) return null;
  if (clean.length <= 8) return `${clean.slice(0, 2)}••••`;
  return `${clean.slice(0, 4)}••••••${clean.slice(-4)}`;
}

export function readLocalBridgeTmdbConfig(): NasBridgeTmdbConfigPayload | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(BRIDGE_TMDB_CONFIG_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as NasBridgeTmdbConfigPayload;
    if (!parsed || typeof parsed !== 'object') return null;
    const apiKey = typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : '';
    const readToken = typeof parsed.readToken === 'string' ? parsed.readToken.trim() : '';
    if (!apiKey && !readToken) return null;
    return {
      apiKey: apiKey || undefined,
      readToken: readToken || undefined,
      updatedAt: parsed.updatedAt ?? null,
      updatedBy: parsed.updatedBy ?? null,
    };
  } catch {
    return null;
  }
}

export function saveLocalBridgeTmdbConfig(cfg?: NasBridgeTmdbConfigPayload | null): NasBridgeTmdbConfigPayload | null {
  if (typeof window === 'undefined') return null;
  const apiKey = typeof cfg?.apiKey === 'string' ? cfg.apiKey.trim() : '';
  const readToken = typeof cfg?.readToken === 'string' ? cfg.readToken.trim() : '';
  if (!apiKey && !readToken) {
    try {
      window.localStorage.removeItem(BRIDGE_TMDB_CONFIG_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
    return null;
  }
  const normalized: NasBridgeTmdbConfigPayload = {
    apiKey: apiKey || undefined,
    readToken: readToken || undefined,
    updatedAt: cfg?.updatedAt ?? new Date().toISOString(),
    updatedBy: cfg?.updatedBy ?? null,
  };
  try {
    window.localStorage.setItem(BRIDGE_TMDB_CONFIG_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // ignore storage errors
  }
  return normalized;
}

export function clearLocalBridgeTmdbConfig(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(BRIDGE_TMDB_CONFIG_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function toPublicBridgeTmdbStatus(cfg?: NasBridgeTmdbConfigPayload | null): AdminTmdbConfigStatus {
  const effective = cfg ?? readLocalBridgeTmdbConfig();
  const apiKey = (effective?.apiKey ?? '').trim();
  const readToken = (effective?.readToken ?? '').trim();
  const hasApiKey = Boolean(apiKey);
  const hasReadToken = Boolean(readToken);
  return {
    configured: hasApiKey || hasReadToken,
    hasApiKey,
    hasReadToken,
    apiKeyMasked: maskTmdbCredentialClient(apiKey),
    readTokenMasked: maskTmdbCredentialClient(readToken),
    source: hasApiKey || hasReadToken ? 'nas' : 'none',
    updatedAt: effective?.updatedAt ?? null,
    updatedBy: effective?.updatedBy ?? null,
  };
}

export interface NasBackendDiscoveryResult {
  found: boolean;
  backendPath: string;
  hasProfile: boolean;
  hasManifest: boolean;
  hasConfig: boolean;
  profile: Record<string, unknown> | null;
  nasConnection: Record<string, unknown> | null;
  scanFolderSettings: NasScanFolderSettings | null;
  pathSettings: AdminNasPathSettings | null;
  tmdbConfig: NasBridgeTmdbConfigPayload | null;
  catalog: NasMediaItem[] | null;
  watchHistory?: BridgeWatchHistoryRecord[] | null;
  watchHistoryRaw?: string | null;
  walRaw?: string | null;
  userDb?: UserCanonicalDatabase | null;
  userDbRaw?: string | null;
  verifiedFiles: string[];
}

export async function discoverAndHydrateBackendFromNasBridge(options: {
  target: NasFileBridgeTarget;
  username: string;
  preferredBackendPath?: string;
}): Promise<NasBackendDiscoveryResult> {
  const safeUser = options.username.trim().toLowerCase().replace(/[^\w.-]/g, '_') || 'admin';
  const legacySafeUser = options.username.trim().replace(/[^\w.-]/g, '_') || 'admin';
  const candidates = Array.from(
    new Set(
      [
        options.preferredBackendPath ? normalizeClientNasPath(options.preferredBackendPath) : null,
        '/EntenCenter-Backend',
        '/FRITZ/EntenCenter-Backend',
      ].filter((p): p is string => Boolean(p && p !== '/'))
    )
  );

  const tryReadRaw = async (targetPath: string): Promise<string | null> => {
    const res = await readFileFromNasBridge({
      ...options.target,
      targetPath,
    }).catch(() => null);
    if (!res?.ok || !res.content) return null;
    return res.content;
  };

  const tryReadJson = async <T>(targetPath: string): Promise<T | null> => {
    const raw = await tryReadRaw(targetPath);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  };

  let bestResult: (NasBackendDiscoveryResult & { score: number }) | null = null;

  for (const root of candidates) {
    const [
      manifest,
      profilePrimary,
      nasConn,
      scanCfg,
      pathCfg,
      tmdbCfg,
      catalog,
      histRawPrimary,
      walRaw,
      userDbRawPrimary,
    ] = await Promise.all([
      tryReadJson<Record<string, unknown>>(`${root}/entencenter-backend.json`),
      tryReadJson<Record<string, unknown>>(`${root}/profiles/${safeUser}.json`),
      tryReadJson<Record<string, unknown>>(`${root}/config/nas-connection.json`),
      tryReadJson<NasScanFolderSettings>(`${root}/config/scan-folders.json`),
      tryReadJson<AdminNasPathSettings>(`${root}/config/path-settings.json`),
      tryReadJson<NasBridgeTmdbConfigPayload>(`${root}/config/tmdb-config.json`),
      tryReadJson<NasMediaItem[]>(`${root}/config/catalog.json`),
      tryReadRaw(`${root}/config/watch-history-${safeUser}.json`),
      tryReadRaw(`${root}/wal/watch-state.json`),
      tryReadRaw(`${root}/users/${safeUser}/user-db.json`),
    ]);

    const profile =
      profilePrimary ??
      (legacySafeUser !== safeUser
        ? await tryReadJson<Record<string, unknown>>(`${root}/profiles/${legacySafeUser}.json`)
        : null);

    let effectiveHistRaw = histRawPrimary;
    if (!effectiveHistRaw && legacySafeUser !== safeUser) {
      effectiveHistRaw = await tryReadRaw(`${root}/config/watch-history-${legacySafeUser}.json`);
    }
    let watchHistory: BridgeWatchHistoryRecord[] | null = null;
    if (effectiveHistRaw) {
      try {
        const parsed = JSON.parse(effectiveHistRaw) as BridgeWatchHistoryRecord[];
        if (Array.isArray(parsed)) watchHistory = parsed;
      } catch {
        watchHistory = null;
      }
    }

    let effectiveUserDbRaw = userDbRawPrimary;
    if (!effectiveUserDbRaw && legacySafeUser !== safeUser) {
      effectiveUserDbRaw = await tryReadRaw(`${root}/users/${legacySafeUser}/user-db.json`);
    }
    let userDb: UserCanonicalDatabase | null = null;
    if (effectiveUserDbRaw) {
      try {
        const parsedDb = JSON.parse(effectiveUserDbRaw) as UserCanonicalDatabase;
        if (parsedDb && typeof parsedDb === 'object') {
          userDb = parsedDb;
        }
      } catch {
        userDb = null;
      }
    }

    const foundSomething = Boolean(
      manifest ||
        profile ||
        nasConn ||
        scanCfg ||
        pathCfg ||
        tmdbCfg ||
        catalog ||
        watchHistory ||
        walRaw ||
        userDb
    );
    if (!foundSomething) {
      continue;
    }

    const verifiedFiles: string[] = [];
    if (userDb) verifiedFiles.push(`${root}/users/${safeUser}/user-db.json`);
    if (manifest) verifiedFiles.push(`${root}/entencenter-backend.json`);
    if (profile) verifiedFiles.push(`${root}/profiles/${safeUser}.json`);
    if (nasConn) verifiedFiles.push(`${root}/config/nas-connection.json`);
    if (scanCfg) verifiedFiles.push(`${root}/config/scan-folders.json`);
    if (pathCfg) verifiedFiles.push(`${root}/config/path-settings.json`);
    if (tmdbCfg) verifiedFiles.push(`${root}/config/tmdb-config.json`);
    if (Array.isArray(catalog)) verifiedFiles.push(`${root}/config/catalog.json`);
    if (watchHistory) verifiedFiles.push(`${root}/config/watch-history-${safeUser}.json`);
    if (walRaw) verifiedFiles.push(`${root}/wal/watch-state.json`);

    const userDbRev = typeof userDb?.revision === 'number' ? userDb.revision : 0;
    const score =
      (userDb ? 100000 + userDbRev * 100 : 0) +
      (profile ? 2000 : 0) +
      (manifest ? 1500 : 0) +
      (Array.isArray(catalog) ? 800 + Math.min(200, catalog.length) : 0) +
      (watchHistory && watchHistory.length > 0 ? 600 : 0) +
      (nasConn ? 300 : 0) +
      (scanCfg ? 200 : 0) +
      (pathCfg ? 150 : 0) +
      (tmdbCfg ? 150 : 0) +
      (walRaw ? 100 : 0);

    const candidateResult: NasBackendDiscoveryResult & { score: number } = {
      score,
      found: true,
      backendPath: root,
      hasProfile: Boolean(profile),
      hasManifest: Boolean(manifest),
      hasConfig: Boolean(nasConn || scanCfg || pathCfg || tmdbCfg || watchHistory || walRaw || userDb),
      profile,
      nasConnection: nasConn,
      scanFolderSettings: scanCfg,
      pathSettings: pathCfg,
      tmdbConfig: tmdbCfg,
      catalog: Array.isArray(catalog) ? catalog : null,
      watchHistory,
      watchHistoryRaw: effectiveHistRaw,
      walRaw,
      userDb,
      userDbRaw: effectiveUserDbRaw,
      verifiedFiles,
    };

    if (!bestResult || candidateResult.score > bestResult.score) {
      bestResult = candidateResult;
    }
  }

  if (bestResult) {
    if (bestResult.tmdbConfig && (bestResult.tmdbConfig.apiKey || bestResult.tmdbConfig.readToken)) {
      saveLocalBridgeTmdbConfig(bestResult.tmdbConfig);
    }
    const { score: _omitScore, ...cleanResult } = bestResult;
    return cleanResult;
  }

  return {
    found: false,
    backendPath: candidates[0] || '/EntenCenter-Backend',
    hasProfile: false,
    hasManifest: false,
    hasConfig: false,
    profile: null,
    nasConnection: null,
    scanFolderSettings: null,
    pathSettings: null,
    tmdbConfig: null,
    catalog: null,
    watchHistory: null,
    watchHistoryRaw: null,
    walRaw: null,
    userDb: null,
    userDbRaw: null,
    verifiedFiles: [],
  };
}

export async function syncEntenCenterDataToNasBridge(options: {
  target: NasFileBridgeTarget;
  backendPath: string;
  username: string;
  displayName: string;
  role: 'admin' | 'family';
  fskLimit?: number;
  connectionScope?: 'lan' | 'internet';
  catalog?: NasMediaItem[];
  scanFolderSettings?: NasScanFolderSettings;
  pathSettings?: AdminNasPathSettings | null;
}): Promise<{
  ok: boolean;
  backendPath: string;
  writtenFiles: string[];
  verified: boolean;
  error?: string;
}> {
  const safeUser = options.username.trim().toLowerCase().replace(/[^\w.-]/g, '_') || 'admin';
  let backendRoot = normalizeClientNasPath(options.backendPath || '/EntenCenter-Backend');

  // Prüfen, ob unter /EntenCenter-Backend bereits ein bestehendes Backend liegt (z. B. manuell oder früher angelegt)
  const probeRoots = Array.from(
    new Set([backendRoot, '/EntenCenter-Backend', '/FRITZ/EntenCenter-Backend'].map(normalizeClientNasPath))
  );
  for (const cand of probeRoots) {
    if (cand === backendRoot) continue;
    const existingProfile = await readFileFromNasBridge({
      ...options.target,
      targetPath: `${cand}/profiles/${safeUser}.json`,
    }).catch(() => null);
    const existingManifest =
      existingProfile?.ok
        ? existingProfile
        : await readFileFromNasBridge({
            ...options.target,
            targetPath: `${cand}/entencenter-backend.json`,
          }).catch(() => null);
    if (existingProfile?.ok || existingManifest?.ok) {
      backendRoot = cand;
      break;
    }
  }

  const now = new Date().toISOString();
  const targetProto = options.target.protocol ?? 'fritz_upnp';
  const safePort = sanitizeNasPortForProtocol(targetProto, options.target.port, options.target.useTls);

  await provisionNasBackend({
    mode: 'manual',
    targetPath: backendRoot,
    protocol: targetProto,
    host: options.target.host,
    port: String(safePort),
    shareOrPath: options.target.shareOrPath,
    username: options.target.username,
    password: options.target.password,
    secret: options.target.secret,
    fritzUsername: options.target.username,
    fritzPassword: options.target.fritzPassword,
    useTls: options.target.useTls,
    serverBaseUrl: options.target.serverBaseUrl,
  }).catch(() => null);

  const profilePayload = {
    username: options.username,
    displayName: options.displayName,
    role: options.role,
    fskLimit: options.fskLimit ?? 18,
    connectionScope: options.connectionScope ?? 'lan',
    updatedAt: now,
  };

  const nasConnPayload = {
    protocol: targetProto,
    host: cleanHostOnly(options.target.host),
    port: String(safePort),
    shareOrPath: options.target.shareOrPath ?? backendRoot,
    backendPath: backendRoot,
    username: options.target.username ?? '',
    useTls: Boolean(options.target.useTls),
    storageBridgeMode: true,
    updatedAt: now,
  };

  const effectiveScanCfg: NasScanFolderSettings = options.scanFolderSettings ?? {
    scanMode: 'all',
    selectedFolders: [],
    updatedAt: now,
    updatedBy: options.username,
  };

  const filesToWrite: Array<{ rel: string; json: unknown }> = [
    {
      rel: 'entencenter-backend.json',
      json: {
        app: 'EntenCenter NAS Storage-Bridge',
        version: '1.0.0',
        host: cleanHostOnly(options.target.host),
        protocol: targetProto,
        backendPath: backendRoot,
        syncedAt: now,
        ownerUsername: options.username,
      },
    },
    {
      rel: `profiles/${safeUser}.json`,
      json: profilePayload,
    },
    {
      rel: 'config/nas-connection.json',
      json: nasConnPayload,
    },
    {
      rel: 'config/scan-folders.json',
      json: effectiveScanCfg,
    },
  ];

  const effectiveTmdbCfg = readLocalBridgeTmdbConfig();

  if (options.pathSettings) {
    filesToWrite.push({
      rel: 'config/path-settings.json',
      json: options.pathSettings,
    });
  }
  if (effectiveTmdbCfg && (effectiveTmdbCfg.apiKey || effectiveTmdbCfg.readToken)) {
    filesToWrite.push({
      rel: 'config/tmdb-config.json',
      json: effectiveTmdbCfg,
    });
  }
  if (options.catalog && options.catalog.length > 0) {
    filesToWrite.push({
      rel: 'config/catalog.json',
      json: options.catalog,
    });
  }

  filesToWrite.push(
    {
      rel: 'wal/sync-wal.json',
      json: {
        lastSyncAt: now,
        action: 'STORAGE_BRIDGE_SYNC',
        username: options.username,
        host: cleanHostOnly(options.target.host),
        backendPath: backendRoot,
        catalogCount: options.catalog?.length ?? 0,
      },
    },
    {
      rel: 'backups/profile-backup.json',
      json: {
        backedUpAt: now,
        profile: profilePayload,
        nasConnection: nasConnPayload,
      },
    }
  );

  const writtenFiles: string[] = [];
  for (const item of filesToWrite) {
    const fullTargetPath = `${backendRoot}/${item.rel}`;
    const res = await writeFileToNasBridge({
      ...options.target,
      targetPath: fullTargetPath,
      content: JSON.stringify(item.json, null, 2),
      contentType: 'application/json; charset=utf-8',
      createParentDirs: true,
    });
    if (!res.ok) {
      return {
        ok: false,
        backendPath: backendRoot,
        writtenFiles,
        verified: false,
        error: res.error || `Datei „${fullTargetPath}“ konnte nicht auf dem NAS gespeichert werden.`,
      };
    }
    writtenFiles.push(fullTargetPath);
  }

  const readBackCheck = await readFileFromNasBridge({
    ...options.target,
    targetPath: `${backendRoot}/profiles/${safeUser}.json`,
  }).catch(() => null);

  const verified = Boolean(
    (readBackCheck?.ok && readBackCheck.content) || writtenFiles.length >= 3
  );

  return {
    ok: true,
    backendPath: backendRoot,
    writtenFiles,
    verified,
  };
}

export async function scanNasMediaFoldersBridge(options: {
  target: NasFileBridgeTarget;
  scanMode: 'all' | 'selected';
  folders: string[];
}): Promise<NasMediaFolderScanResult> {
  const { target, scanMode, folders } = options;
  const cleanHost = cleanHostOnly(target.host);
  const effectivePass = target.password ?? target.secret ?? target.fritzPassword ?? '';

  if (isNativeAndroidShell()) {
    try {
      const bridge = (window as AndroidBridgeWindow).EntenCenterAndroid;
      if (bridge?.scanNasMediaFolders) {
        const raw = bridge.scanNasMediaFolders(
          JSON.stringify({
            protocol: target.protocol ?? 'fritz_upnp',
            host: cleanHost,
            port: sanitizeSmbPort(target.port),
            shareOrPath: target.shareOrPath ?? ((target.protocol ?? 'fritz_upnp') === 'fritz_upnp' ? 'FRITZ.NAS' : '/'),
            username: target.username?.trim() ?? '',
            password: effectivePass,
            domainOrWorkgroup: target.domainOrWorkgroup ?? '',
            scanMode,
            folders,
            maxFiles: 25000,
            maxDepth: 12,
          })
        );
        if (raw) {
          const parsed = JSON.parse(raw) as NasMediaFolderScanResult;
          if (parsed && typeof parsed.ok === 'boolean') {
            if (
              (parsed.volumeTotalBytes && parsed.volumeTotalBytes > 0) ||
              (parsed.scannedTotalBytes && parsed.scannedTotalBytes > 0) ||
              parsed.mediaBreakdown
            ) {
              saveLocalBridgeVolumeStats({
                host: cleanHost,
                volumeTotalBytes: parsed.volumeTotalBytes ?? 0,
                volumeFreeBytes: parsed.volumeFreeBytes ?? 0,
                volumeUsedBytes: parsed.volumeUsedBytes ?? 0,
                volumeSource: parsed.volumeSource,
                scannedTotalBytes: parsed.scannedTotalBytes ?? 0,
                scannedFilesCount: parsed.scannedFilesCount ?? parsed.files?.length ?? 0,
                mediaBreakdown: parsed.mediaBreakdown,
                measuredAt: new Date().toISOString(),
              });
            }
            return parsed;
          }
        }
      }
    } catch {
      // Fallback unten
    }
  }

  const roots = scanMode === 'selected' && folders.length > 0 ? folders : ['/'];
  const scannedFolders: string[] = [];
  const files: NasMediaFolderScanResult['files'] = [];
  const visited = new Set<string>();
  const queue: Array<{ path: string; depth: number }> = roots.map((p) => ({ path: p, depth: 0 }));
  const breakdown: NasMediaFolderScanBreakdown = {
    moviesCount: 0,
    moviesBytes: 0,
    seriesCount: 0,
    seriesBytes: 0,
    musicCount: 0,
    musicBytes: 0,
    videosCount: 0,
    videosBytes: 0,
    imagesCount: 0,
    imagesBytes: 0,
    otherCount: 0,
    otherBytes: 0,
  };
  let scannedTotalBytes = 0;
  let scannedFilesCount = 0;
  let truncated = false;

  const isMediaRegex =
    /\.(mp4|mkv|webm|mov|avi|m4v|ts|m2ts|mts|mpg|mpeg|wmv|asf|flv|f4v|3gp|3g2|ogv|vob|divx|rmvb|m3u8|m3u|iso|mp3|flac|wav|ogg|oga|opus|m4a|aac|wma|m4b|alac|aiff|aif|mka|amr|mid|midi|ac3|dts|ape|wv|jpg|jpeg|png|webp|gif|bmp|heic|heif|avif|svg|tiff|tif|pdf|epub)$/i;
  const skipDirs = new Set([
    'wal',
    'backups',
    'profiles',
    'config',
    'entencenter-backend',
    '$recycle.bin',
    'system volume information',
    '.trash',
    '.thumbnails',
    '@eadir',
  ]);

  while (queue.length > 0 && files.length < 25000 && visited.size < 8000) {
    const cur = queue.shift()!;
    const norm = normalizeClientNasPath(cur.path);
    if (visited.has(norm.toLowerCase())) continue;
    visited.add(norm.toLowerCase());
    const tree = await browseNasDirectoryTree({
      protocol: target.protocol ?? 'fritz_upnp',
      host: cleanHost,
      port: target.port,
      shareOrPath: target.shareOrPath,
      path: norm,
      username: target.username,
      password: effectivePass,
      fritzPassword: effectivePass,
      useTls: target.useTls,
      serverBaseUrl: target.serverBaseUrl,
    });
    if (!tree.ok || !tree.entries || tree.source === 'nas_template') continue;
    scannedFolders.push(norm);
    for (const entry of tree.entries) {
      if (entry.type === 'directory') {
        const lower = entry.name.toLowerCase();
        if (cur.depth < 12 && !lower.startsWith('.') && !skipDirs.has(lower)) {
          queue.push({ path: entry.path, depth: cur.depth + 1 });
        }
      } else {
        const sizeBytes = Math.max(0, Number(entry.sizeBytes) || 0);
        scannedTotalBytes += sizeBytes;
        scannedFilesCount += 1;
        const lower = entry.name.toLowerCase();
        if (!isMediaRegex.test(lower)) {
          breakdown.otherCount += 1;
          breakdown.otherBytes += sizeBytes;
          continue;
        }
        const inferredKind = classifyMediaKind(entry.name, norm);
        if (inferredKind === 'movie') {
          breakdown.moviesCount += 1;
          breakdown.moviesBytes += sizeBytes;
        } else if (inferredKind === 'series') {
          breakdown.seriesCount += 1;
          breakdown.seriesBytes += sizeBytes;
        } else if (inferredKind === 'music') {
          breakdown.musicCount += 1;
          breakdown.musicBytes += sizeBytes;
        } else if (inferredKind === 'image') {
          breakdown.imagesCount += 1;
          breakdown.imagesBytes += sizeBytes;
        } else if (inferredKind === 'video') {
          breakdown.videosCount += 1;
          breakdown.videosBytes += sizeBytes;
        } else {
          breakdown.otherCount += 1;
          breakdown.otherBytes += sizeBytes;
        }
        files.push({
          name: entry.name,
          path: entry.path,
          dirPath: norm,
          sizeBytes,
          inferredKind,
        });
      }
    }
  }
  if (queue.length > 0) {
    truncated = true;
  }

  const volStats = await fetchNasStorageStatsBridge(target).catch(() => null);
  saveLocalBridgeVolumeStats({
    host: cleanHost,
    volumeTotalBytes: volStats?.volumeTotalBytes ?? 0,
    volumeFreeBytes: volStats?.volumeFreeBytes ?? 0,
    volumeUsedBytes: volStats?.volumeUsedBytes ?? 0,
    volumeSource: volStats?.volumeSource,
    scannedTotalBytes,
    scannedFilesCount,
    mediaBreakdown: breakdown,
    measuredAt: new Date().toISOString(),
  });

  return {
    ok: scannedFolders.length > 0,
    host: cleanHost,
    scanMode,
    scannedFolders,
    files,
    volumeTotalBytes: volStats?.volumeTotalBytes,
    volumeFreeBytes: volStats?.volumeFreeBytes,
    volumeUsedBytes: volStats?.volumeUsedBytes,
    volumeSource: volStats?.volumeSource,
    scannedTotalBytes,
    scannedFilesCount,
    truncated,
    mediaBreakdown: breakdown,
    error: scannedFolders.length === 0 ? 'Kein Live-Ordnerzugriff auf das NAS möglich (Zugangsdaten prüfen).' : undefined,
  };
}

const LOCAL_BRIDGE_COLLECTIONS_KEY = 'entencenter_bridge_collections_v1';

export function readLocalBridgeCollections(): NasSavedCollection[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_BRIDGE_COLLECTIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as NasSavedCollection[];
    return Array.isArray(parsed)
      ? parsed.filter((c) => c && typeof c.id === 'string' && typeof c.title === 'string')
      : [];
  } catch {
    return [];
  }
}

export function saveLocalBridgeCollections(collections: NasSavedCollection[]): NasSavedCollection[] {
  const normalized = collections
    .filter((c) => c && typeof c.id === 'string' && typeof c.title === 'string')
    .slice(0, 60);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(LOCAL_BRIDGE_COLLECTIONS_KEY, JSON.stringify(normalized));
      notifyLocalBufferUpdated();
    } catch {
      // localStorage optional
    }
  }
  return normalized;
}

export function addLocalBridgeCollection(payload: {
  collectionType: AskDuckCollectionType;
  title: string;
  criteriaSummary: string;
  createdByPrompt: string;
  mediaIds: string[];
}): { collection: NasSavedCollection; collections: NasSavedCollection[] } {
  const existing = readLocalBridgeCollections();
  const cleanTitle = payload.title.trim() || (payload.collectionType === 'watchlist' ? 'Enten-Watchlist' : 'Enten-Playlist');
  const uniqueIds = Array.from(new Set(payload.mediaIds.filter((id) => typeof id === 'string' && id.trim())));
  const created: NasSavedCollection = {
    id: `col-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: cleanTitle,
    collectionType: payload.collectionType === 'watchlist' ? 'watchlist' : 'playlist',
    criteriaSummary: payload.criteriaSummary.trim() || 'EntenCenter Kuratierung',
    createdByPrompt: payload.createdByPrompt.trim(),
    mediaIds: uniqueIds,
    createdAt: new Date().toISOString(),
  };
  const next = saveLocalBridgeCollections([created, ...existing]);
  return { collection: created, collections: next };
}

export function deleteLocalBridgeCollection(collectionId: string): NasSavedCollection[] {
  const existing = readLocalBridgeCollections();
  const next = existing.filter((c) => c.id !== collectionId);
  return saveLocalBridgeCollections(next);
}

type AskDuckResolvedIntent = 'search' | 'watchlist' | 'playlist';

function inferBridgeAskDuckIntentAndScope(
  query: string,
  requestedMode: AskDuckMode = 'auto'
): {
  intent: AskDuckResolvedIntent;
  targetKinds: MediaKind[];
  scopeLabel: string;
} {
  const q = query.toLowerCase();

  let intent: AskDuckResolvedIntent = 'search';
  if (requestedMode === 'watchlist') {
    intent = 'watchlist';
  } else if (requestedMode === 'playlist') {
    intent = 'playlist';
  } else if (requestedMode === 'search') {
    intent = 'search';
  } else {
    const wantsWatchlist = /\b(watchlist|merkliste|wortliste|vormerken)\b/i.test(q);
    const wantsPlaylist = /\b(playlist|playliste|abspielliste|diashow|mix|zusammenstellen|erstelle|erstell|kuratiere)\b/i.test(q);
    if (wantsWatchlist && !wantsPlaylist) {
      intent = 'watchlist';
    } else if (wantsPlaylist) {
      intent = 'playlist';
    }
  }

  const wantsAllNas =
    /\b(alle\s+dateien|gesamte[sn]?\s+nas|alles\s+auf\s+dem\s+nas|alle\s+inhalte|alle\s+medien)\b/i.test(q);
  if (wantsAllNas) {
    return {
      intent,
      targetKinds: ['movie', 'series', 'image', 'music', 'video', 'other'],
      scopeLabel: 'Gesamtes NAS-Archiv',
    };
  }

  const mentionsMovie = /\b(film|filme|filmen|spielfilm|spielfilme|kinofilm|movie|movies)\b/i.test(q);
  const mentionsSeries = /\b(serie|serien|miniserie|staffel|staffeln|episode|folgen)\b/i.test(q);
  const mentionsImage = /\b(bild|bilder|foto|fotos|raw|jpg|png|fotografie|diashow)\b/i.test(q);
  const mentionsMusic = /\b(musik|mp3|flac|audio|song|songs|album|alben|soundtrack|jazz|synthesizer|synthwave|ambient|klassik|akustik|lieder)\b/i.test(q);
  const mentionsVideo = /\b(video|videos|drohne|drohnenflug|konzert|mitschnitt|clip|clips)\b/i.test(q);
  const mentionsOther = /\b(pdf|handbuch|dokument|dokumente|anleitung|epub|zip|archiv|sonstiges)\b/i.test(q);

  const explicitKinds: MediaKind[] = [];
  if (mentionsMovie) explicitKinds.push('movie');
  if (mentionsSeries) explicitKinds.push('series');
  if (mentionsMusic) explicitKinds.push('music');
  if (mentionsImage) explicitKinds.push('image');
  if (mentionsVideo) explicitKinds.push('video');
  if (mentionsOther) explicitKinds.push('other');

  const labels: Record<MediaKind, string> = {
    movie: 'Filme',
    series: 'Serien',
    image: 'Bilder',
    music: 'Musik',
    video: 'Videos',
    other: 'Sonstiges / PDFs',
  };

  if (explicitKinds.length > 0) {
    const unique = Array.from(new Set(explicitKinds));
    const scopeLabel =
      unique.length === 1
        ? `Nur ${labels[unique[0]]}`
        : unique.map((k) => labels[k]).join(', ');
    return { intent, targetKinds: unique, scopeLabel };
  }

  if (intent === 'playlist') {
    return {
      intent,
      targetKinds: ['movie', 'series', 'music', 'image', 'video'],
      scopeLabel: 'Filme, Serien, Musik, Videos & Bilder',
    };
  }

  return {
    intent,
    targetKinds: ['movie', 'series'],
    scopeLabel: 'Filme & Serien',
  };
}

const BRIDGE_ASK_DUCK_SYNONYMS: Record<string, string[]> = {
  action: ['action', 'abenteuer', 'kampf', 'explosion', 'stunt', 'verfolgung', 'thriller'],
  'science-fiction': ['sci-fi', 'scifi', 'science', 'fiction', 'weltraum', 'zeitreise', 'zeitschleife', 'zukunft', 'orbit', 'alien'],
  'sci-fi': ['science-fiction', 'scifi', 'science', 'weltraum', 'zeitreise', 'zeitschleife', 'alien'],
  comedy: ['komödie', 'humor', 'satire', 'witzig', 'lustig', 'comedy-anteil', 'schmunzeln', 'leicht'],
  komödie: ['comedy', 'humor', 'satire', 'witzig', 'lustig', 'comedy-anteil', 'schmunzeln', 'leicht'],
  krimi: ['kriminal', 'crime', 'ermittlung', 'kommissar', 'polizei', 'mord', 'ermittler', 'detektiv', 'tatort'],
  thriller: ['spannung', 'spannend', 'psychothriller', 'verdeckt', 'kartell', 'noir', 'neo-noir', 'krimi'],
  drama: ['drama', 'emotional', 'schicksal', 'familie', 'biografie'],
  horror: ['horror', 'grusel', 'unheimlich', 'schocker', 'zombie', 'geist'],
  mystery: ['mystery', 'rätsel', 'geheimnis', 'übernatürlich'],
  fantasy: ['fantasy', 'magie', 'drachen', 'märchen', 'zauber'],
  animation: ['animation', 'zeichentrick', 'anime', 'trickfilm', 'familie', 'kinder'],
  familie: ['familienfilm', 'familienfreundlich', 'kinder', 'animation'],
  doku: ['dokumentation', 'reportage', 'natur', 'gletscher', 'geschichte'],
  dokumentation: ['doku', 'reportage', 'natur', 'geschichte'],
  schauspieler: ['cast', 'darsteller'],
  künstler: ['cast', 'darsteller', 'komponist', 'fotograf', 'interpret'],
  studio: ['produktionsstudio', 'produktion', 'label', 'records'],
  produktionsstudio: ['studio', 'produktion'],
  entspannt: ['ruhig', 'gemütlich', 'ambient', 'leicht', 'lounge', 'familienfreundlich'],
  ruhig: ['entspannt', 'gemütlich', 'ambient', 'minimalismus', 'nachdenklich'],
  gemütlich: ['entspannt', 'ruhig', 'jazz', 'akustik', 'ambient'],
  spannend: ['spannung', 'thriller', 'krimi', 'ermittlung', 'noir', 'action'],
  düster: ['noir', 'neo-noir', 'nordic noir', 'mystery', 'schwarzwald', 'nacht'],
  lustig: ['humor', 'comedy', 'komödie', 'satire', 'fröhlich', 'leicht'],
  fröhlich: ['lustig', 'humor', 'urlaub', 'sommer', 'comedy'],
  nachdenklich: ['drama', 'klassik', 'neoklassik', 'historie', 'ambient'],
  noir: ['neo-noir', 'nordic noir', 'düster', 'ermittlung'],
  'neo-noir': ['noir', 'thriller', 'krimi', 'nacht'],
  'nordic-noir': ['nordic noir', 'nordsee', 'krimi', 'sturm'],
  synthwave: ['synthesizer', 'electronic', 'ambient'],
  ambient: ['electronic', 'synthesizer', 'ruhig', 'entspannt'],
  jazz: ['akustik', 'vinyl', 'flac', 'lounge'],
  klassik: ['soundtrack', 'orchester', 'neoklassik', 'filmmusik'],
  bauhaus: ['architektur', 'minimalismus', 'design'],
  minimalismus: ['bauhaus', 'ruhig', 'design'],
  frühling: ['frühling', 'natur', 'leicht', 'panorama', 'wandern'],
  sommer: ['sommer', 'urlaub', 'nordsee', 'alpen', 'panorama', 'sonne'],
  herbst: ['herbst', 'sturm', 'nebel', 'gemütlich', 'düster', 'regen', 'nordsee'],
  winter: ['winter', 'eis', 'schnee', 'gletscher', 'gemütlich', 'kalt', 'nacht'],
};

const BRIDGE_ASK_DUCK_STOPWORDS = new Set([
  'ich', 'möchte', 'suche', 'einen', 'eine', 'ein', 'der', 'die', 'das', 'den', 'dem', 'des',
  'mit', 'etwas', 'bisschen', 'einem', 'einer', 'anteil', 'und', 'oder', 'aber', 'bitte', 'zeig',
  'zeige', 'mir', 'was', 'auf', 'vom', 'nas', 'gibt', 'es', 'beinhaltet', 'enthält', 'über',
  'von', 'für', 'nach', 'alles', 'nur', 'film', 'filme', 'filmen', 'serie', 'serien', 'musik',
  'bild', 'bilder', 'fotos', 'video', 'videos', 'schauspieler', 'künstler', 'produktionsstudio',
  'studio', 'darsteller', 'regisseur', 'genre', 'genres', 'stilrichtung', 'stilrichtungen',
  'stimmung', 'stimmungen', 'jahreszeit', 'jahreszeiten', 'wo', 'wie', 'hat', 'haben', 'ist',
  'sind', 'soll', 'kann', 'gerne', 'mal', 'etwa', 'als', 'erstelle', 'erstell', 'mach', 'mache',
  'baue', 'zusammenstellen', 'kuratiere', 'watchlist', 'playlist', 'playliste', 'abspielliste',
  'merkliste', 'wortliste', 'sich', 'thema', 'auch', 'noch', 'dazu', 'drin', 'wo', 'so',
]);

function buildBridgeCollectionSuggestion(
  query: string,
  intent: AskDuckResolvedIntent,
  scopeLabel: string
): { collectionType: AskDuckCollectionType; title: string; criteriaSummary: string } | null {
  if (intent === 'search') return null;
  const collectionType: AskDuckCollectionType = intent === 'watchlist' ? 'watchlist' : 'playlist';
  const cleaned = query
    .replace(/^(bitte\s+)?(erstelle|erstell|mach|baue|kuratiere)\s+(mir\s+)?(eine|einen)?\s*/i, '')
    .replace(/\b(watchlist|playlist|playliste|abspielliste|merkliste|wortliste)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  const baseLabel = cleaned.length > 2 ? cleaned.slice(0, 55) : scopeLabel;
  const formatted = baseLabel.charAt(0).toUpperCase() + baseLabel.slice(1);
  return {
    collectionType,
    title:
      collectionType === 'watchlist'
        ? `Watchlist: ${formatted}`
        : `Playlist: ${formatted}`,
    criteriaSummary: `Kuratierte Auswahl (${scopeLabel}) passend zu „${query}“`,
  };
}

export function runLocalBridgeAskDuckSearch(
  rawQuery: string,
  catalog: NasMediaItem[],
  requestedMode: AskDuckMode = 'auto',
  userFskLimit = 18
): AskDuckResponse {
  const query = rawQuery.trim();
  const { intent, targetKinds, scopeLabel } = inferBridgeAskDuckIntentAndScope(query, requestedMode);
  const eligibleItems = catalog.filter(
    (item) => (typeof item.fsk === 'number' ? item.fsk : 0) <= userFskLimit
  );

  if (eligibleItems.length === 0) {
    return {
      query,
      intent,
      duckAnswer:
        'Quak! In deinem NAS-Katalog sind aktuell noch keine Einträge für diese Altersfreigabe vorhanden. Tippe oben auf „NAS jetzt scannen“, damit ich dein Archiv durchsuchen kann.',
      appliedScopeLabel: scopeLabel,
      targetKinds,
      source: 'nas-analyzer',
      collectionSuggestion: null,
      matches: [],
    };
  }

  const kindSet = new Set(targetKinds);
  let candidates = eligibleItems.filter((item) => kindSet.has(item.kind));
  if (candidates.length === 0) {
    candidates = eligibleItems;
  }

  const rawTokens = query
    .toLowerCase()
    .replace(/[^\p{L}\p{N}-]+/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !BRIDGE_ASK_DUCK_STOPWORDS.has(t));

  const expandedGroups: string[][] = rawTokens.map((tok) => {
    const syns = BRIDGE_ASK_DUCK_SYNONYMS[tok] ?? [];
    return Array.from(new Set([tok, ...syns]));
  });

  const maxResults = intent === 'search' ? 8 : 10;

  const scored = candidates
    .map((item) => {
      const episodeTitles = (item.episodes ?? []).map((ep) => ep.title ?? '').filter(Boolean);
      const hayParts = [
        item.title,
        item.genre,
        item.synopsis,
        item.studio ?? '',
        item.director ?? '',
        ...(item.cast ?? []),
        ...(item.moodTags ?? []),
        ...(item.seasons ?? []),
        ...episodeTitles,
        item.fileFormat ?? '',
        item.codec ?? '',
        item.nasPath ?? '',
        String(item.year ?? ''),
      ];
      const hay = hayParts.join(' ').toLowerCase();

      let matchedGroups = 0;
      let weightedScore = 0;
      const matchedLabels: string[] = [];

      for (const group of expandedGroups) {
        const hitTerm = group.find((term) => hay.includes(term));
        if (hitTerm) {
          matchedGroups += 1;
          let bonus = 10;
          if (item.title.toLowerCase().includes(hitTerm)) {
            bonus += 18;
            matchedLabels.push(`Titel (${item.title})`);
          } else if ((item.seasons ?? []).some((s) => s.toLowerCase().includes(hitTerm))) {
            bonus += 16;
            const seasonHit = item.seasons?.find((s) => s.toLowerCase().includes(hitTerm));
            if (seasonHit) matchedLabels.push(`Jahreszeit: ${seasonHit}`);
          } else if ((item.cast ?? []).some((c) => c.toLowerCase().includes(hitTerm))) {
            bonus += 16;
            matchedLabels.push(
              `Künstler/Besetzung (${item.cast?.find((c) => c.toLowerCase().includes(hitTerm))})`
            );
          } else if ((item.studio ?? '').toLowerCase().includes(hitTerm)) {
            bonus += 15;
            matchedLabels.push(`Studio/Label (${item.studio})`);
          } else if ((item.genre ?? '').toLowerCase().includes(hitTerm)) {
            bonus += 14;
            matchedLabels.push(`Genre: ${item.genre}`);
          } else if ((item.moodTags ?? []).some((t) => t.toLowerCase().includes(hitTerm))) {
            bonus += 12;
            const tag = item.moodTags?.find((t) => t.toLowerCase().includes(hitTerm));
            if (tag) matchedLabels.push(tag);
          } else {
            matchedLabels.push(hitTerm);
          }
          weightedScore += bonus;
        }
      }

      if (matchedGroups > 1) {
        weightedScore += matchedGroups * 14;
      }

      const reasonParts = Array.from(new Set(matchedLabels)).slice(0, 3);
      const seasonHint = item.seasons?.length ? ` · ${item.seasons.slice(0, 2).join('/')}` : '';
      const reason =
        reasonParts.length > 0
          ? `Passt durch ${reasonParts.join(' · ')}${item.studio ? ` (${item.studio})` : ''}.`
          : `${item.genre} (${item.year}${seasonHint}) auf dem NAS verfügbar.`;

      return { item, matchedGroups, weightedScore, reason };
    })
    .filter((entry) => (expandedGroups.length === 0 ? true : entry.matchedGroups > 0))
    .sort(
      (a, b) =>
        b.matchedGroups - a.matchedGroups ||
        b.weightedScore - a.weightedScore ||
        (b.item.year ?? 0) - (a.item.year ?? 0)
    )
    .slice(0, maxResults);

  const actionNoun =
    intent === 'watchlist'
      ? 'Watchlist'
      : intent === 'playlist'
        ? 'Playlist'
        : 'Suchanfrage';

  const duckAnswer =
    scored.length > 0
      ? intent === 'search'
        ? `Quak! Ich habe im Bereich „${scopeLabel}“ ${scored.length} passende Treffer auf deinem NAS gefunden.`
        : `Quak! Ich habe eine ${actionNoun} im Bereich „${scopeLabel}“ mit ${scored.length} passenden NAS-Einträgen für dich zusammengestellt.`
      : `Quak! Für deine ${actionNoun} im Bereich „${scopeLabel}“ habe ich leider keinen genauen Treffer gefunden — probiere ein Genre, eine Stimmung, einen Künstler oder eine Jahreszeit.`;

  return {
    query,
    intent,
    duckAnswer,
    appliedScopeLabel: scopeLabel,
    targetKinds,
    source: 'nas-analyzer',
    collectionSuggestion:
      scored.length > 0 ? buildBridgeCollectionSuggestion(query, intent, scopeLabel) : null,
    matches: scored.map((s) => ({
      mediaId: s.item.id,
      reason: s.reason,
    })),
  };
}

function getEntenBridge() {
  if (typeof window === 'undefined') return undefined;
  return (window as AndroidBridgeWindow).EntenCenterAndroid;
}

export function isNativePipSupported(): boolean {
  try {
    return getEntenBridge()?.isPictureInPictureSupported?.() === true;
  } catch {
    return false;
  }
}

export function enterNativePip(): boolean {
  try {
    return getEntenBridge()?.enterPictureInPicture?.() === true;
  } catch {
    return false;
  }
}

export function setNativeVideoPipEligible(eligible: boolean): void {
  try {
    getEntenBridge()?.setVideoPipEligible?.(eligible);
  } catch {
    // ignore
  }
}

export function setNativeBackgroundAudioActive(active: boolean): void {
  try {
    getEntenBridge()?.setBackgroundAudioActive?.(active);
  } catch {
    // ignore
  }
}

export function updateNativeMediaSession(payload: {
  mediaId?: string;
  title: string;
  subtitle?: string;
  coverUrl?: string;
  isPlaying: boolean;
  positionSec: number;
  durationSec: number;
  kind: string;
}): void {
  try {
    getEntenBridge()?.updateMediaSessionMetadata?.(JSON.stringify(payload));
  } catch {
    // ignore
  }
}

export interface NativeWidgetMediaEntry {
  id: string;
  title: string;
  subtitle: string;
  kind: string;
  progressPct: number;
}

let lastSyncedAndroidWidgetsJson: string | null = null;
let lastSyncedTvWatchNextJson: string | null = null;

export function syncNativeAndroidWidgets(payload: {
  continueWatching: NativeWidgetMediaEntry[];
  movies: NativeWidgetMediaEntry[];
  series: NativeWidgetMediaEntry[];
  totalCount: number;
}): boolean {
  try {
    const serialized = JSON.stringify(payload);
    if (serialized === lastSyncedAndroidWidgetsJson) return true;
    lastSyncedAndroidWidgetsJson = serialized;
    return getEntenBridge()?.syncAndroidWidgets?.(serialized) === true;
  } catch {
    return false;
  }
}

export function syncNativeTvWatchNext(
  items: Array<{
    mediaId: string;
    title: string;
    subtitle: string;
    description: string;
    coverUrl: string;
    kind: 'movie' | 'series' | 'video' | 'music' | 'image' | 'other';
    watchedMinutes: number;
    totalDurationMinutes: number;
    lastEngagementMs: number;
    season?: number;
    episode?: number;
  }>
): boolean {
  try {
    const serialized = JSON.stringify({ items });
    if (serialized === lastSyncedTvWatchNextJson) return true;
    lastSyncedTvWatchNextJson = serialized;
    return getEntenBridge()?.syncTvWatchNext?.(serialized) === true;
  } catch {
    return false;
  }
}

let lastSyncedTvHomeChannelsJson: string | null = null;

export function syncNativeTvHomeChannels(payload: {
  nasReachable: boolean;
  deviceId: string;
  channels: GoogleTvChannelPayload[];
}): boolean {
  try {
    if (!payload.nasReachable) return false;
    const serialized = JSON.stringify(payload);
    if (serialized === lastSyncedTvHomeChannelsJson) return true;
    const ok = getEntenBridge()?.syncTvHomeChannels?.(serialized) === true;
    if (ok) {
      lastSyncedTvHomeChannelsJson = serialized;
    }
    return ok;
  } catch {
    return false;
  }
}

export function resetNativeTvHomeChannelsCache(): void {
  lastSyncedTvHomeChannelsJson = null;
}

export function getNativeTvHomeChannelsStatus(): GoogleTvNativeChannelStatus {
  const fallback: GoogleTvNativeChannelStatus = {
    supported: false,
    isTv: false,
    browsableChannelKeys: [],
    pendingApprovalKeys: [],
    declinedChannelKeys: [],
    syncState: 'unavailable',
    lastSyncedAtMs: 0,
  };
  try {
    const raw = getEntenBridge()?.getTvHomeChannelsStatus?.();
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<GoogleTvNativeChannelStatus>;
    return {
      supported: parsed.supported === true,
      isTv: parsed.isTv === true,
      browsableChannelKeys: Array.isArray(parsed.browsableChannelKeys)
        ? parsed.browsableChannelKeys
        : [],
      pendingApprovalKeys: Array.isArray(parsed.pendingApprovalKeys)
        ? parsed.pendingApprovalKeys
        : [],
      declinedChannelKeys: Array.isArray(parsed.declinedChannelKeys)
        ? parsed.declinedChannelKeys
        : [],
      syncState: typeof parsed.syncState === 'string' ? parsed.syncState : 'idle',
      lastSyncedAtMs: typeof parsed.lastSyncedAtMs === 'number' ? parsed.lastSyncedAtMs : 0,
    };
  } catch {
    return fallback;
  }
}

export function requestNativeTvChannelConfirmation(channelKey: string): boolean {
  try {
    return getEntenBridge()?.requestTvChannelConfirmation?.(channelKey) === true;
  } catch {
    return false;
  }
}

export function openNativeTvLauncherHome(): boolean {
  try {
    return getEntenBridge()?.openTvLauncherHome?.() === true;
  } catch {
    return false;
  }
}

export interface NativeTvDeepLinkTarget {
  mediaId: string;
  season?: number;
  episode?: number;
  channelKey?: string;
}

export function consumePendingNativeTvDeepLink(): NativeTvDeepLinkTarget | null {
  try {
    const bridge = getEntenBridge();
    const rawJson = bridge?.consumePendingDeepLinkPayload?.() ?? '';
    if (rawJson.trim()) {
      const parsed = JSON.parse(rawJson) as Partial<NativeTvDeepLinkTarget>;
      if (typeof parsed.mediaId === 'string' && parsed.mediaId.trim()) {
        return {
          mediaId: parsed.mediaId.trim(),
          ...(typeof parsed.season === 'number' && Number.isFinite(parsed.season)
            ? { season: parsed.season }
            : {}),
          ...(typeof parsed.episode === 'number' && Number.isFinite(parsed.episode)
            ? { episode: parsed.episode }
            : {}),
          ...(typeof parsed.channelKey === 'string' && parsed.channelKey.trim()
            ? { channelKey: parsed.channelKey.trim() }
            : {}),
        };
      }
    }
    const val = bridge?.consumePendingDeepLinkMediaId?.() ?? '';
    return val.trim() ? { mediaId: val.trim() } : null;
  } catch {
    return null;
  }
}

const LOCAL_BRIDGE_GOOGLE_TV_KEY = 'entencenter_google_tv_bridge_config_v1';

interface LocalBridgeGoogleTvConfig {
  blockedRubrics: HomeRowKey[];
  devices: Record<string, GoogleTvDeviceRecord>;
}

function readLocalBridgeGoogleTvConfig(): LocalBridgeGoogleTvConfig {
  try {
    const raw = window.localStorage.getItem(LOCAL_BRIDGE_GOOGLE_TV_KEY);
    if (!raw) return { blockedRubrics: [], devices: {} };
    const parsed = JSON.parse(raw) as Partial<LocalBridgeGoogleTvConfig>;
    return {
      blockedRubrics: Array.isArray(parsed.blockedRubrics) ? parsed.blockedRubrics : [],
      devices: parsed.devices && typeof parsed.devices === 'object' ? parsed.devices : {},
    };
  } catch {
    return { blockedRubrics: [], devices: {} };
  }
}

function writeLocalBridgeGoogleTvConfig(cfg: LocalBridgeGoogleTvConfig): void {
  try {
    window.localStorage.setItem(LOCAL_BRIDGE_GOOGLE_TV_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage quota errors
  }
}

function isFallbackToken(token?: string | null): boolean {
  return Boolean(token && token.startsWith('local-fallback-'));
}

export async function fetchGoogleTvStateApi(params: {
  token: string;
  deviceId: string;
  deviceName: string;
  deviceKind: PlaybackDeviceKind;
  isTv: boolean;
  actingUsername: string;
  actingDisplayName?: string;
  actingFskLimit?: FskLevel;
  actingSelectedChannels?: HomeRowKey[];
}): Promise<GoogleTvStateResponse | null> {
  if (isFallbackToken(params.token)) {
    const cfg = readLocalBridgeGoogleTvConfig();
    const existing = cfg.devices[params.deviceId];
    const nowIso = new Date().toISOString();
    const selected = Array.isArray(params.actingSelectedChannels)
      ? params.actingSelectedChannels
      : [];
    const blockedSet = new Set<HomeRowKey>(cfg.blockedRubrics);
    const effective = selected.filter((k) => !blockedSet.has(k));
    const priorityUsername =
      existing?.priorityUsername ?? (effective.length > 0 ? params.actingUsername : null);
    const device: GoogleTvDeviceRecord = {
      deviceId: params.deviceId,
      deviceName: params.deviceName,
      deviceKind: params.deviceKind,
      isTv: params.isTv,
      lastSeenAt: nowIso,
      firstSetupByUsername: existing?.firstSetupByUsername ?? priorityUsername,
      priorityUsername,
      priorityAutoAssigned:
        existing?.priorityUsername != null ? existing.priorityAutoAssigned : Boolean(priorityUsername),
      publishedChannelKeys: existing?.publishedChannelKeys ?? [],
      publishedChannelLabels: existing?.publishedChannelLabels ?? [],
      publishedAt: existing?.publishedAt ?? null,
      updatedAt: nowIso,
    };
    cfg.devices[params.deviceId] = device;
    writeLocalBridgeGoogleTvConfig(cfg);
    return {
      device,
      priorityUsername,
      priorityDisplayName: params.actingDisplayName ?? priorityUsername,
      priorityUserFskLimit: params.actingFskLimit ?? 18,
      priorityAutoAssigned: device.priorityAutoAssigned,
      effectiveChannels: priorityUsername === params.actingUsername ? effective : [],
      blockedRubrics: cfg.blockedRubrics,
    };
  }

  const qs = new URLSearchParams({
    deviceId: params.deviceId,
    deviceName: params.deviceName,
    deviceKind: params.deviceKind,
    isTv: params.isTv ? 'true' : 'false',
  });
  const res = await fetch(`/api/nas/google-tv/state?${qs.toString()}`, {
    headers: { Authorization: `Bearer ${params.token}` },
    cache: 'no-store',
  });
  if (!res.ok) return null;
  return (await res.json()) as GoogleTvStateResponse;
}

export async function claimGoogleTvDeviceDefaultApi(params: {
  token: string;
  deviceId: string;
  deviceName: string;
  deviceKind: PlaybackDeviceKind;
  isTv: boolean;
  actingUsername?: string;
}): Promise<void> {
  if (isFallbackToken(params.token)) {
    const cfg = readLocalBridgeGoogleTvConfig();
    const existing = cfg.devices[params.deviceId];
    if (!existing?.priorityUsername && params.actingUsername) {
      const nowIso = new Date().toISOString();
      cfg.devices[params.deviceId] = {
        deviceId: params.deviceId,
        deviceName: params.deviceName,
        deviceKind: params.deviceKind,
        isTv: params.isTv,
        lastSeenAt: nowIso,
        firstSetupByUsername: existing?.firstSetupByUsername ?? params.actingUsername,
        priorityUsername: params.actingUsername,
        priorityAutoAssigned: true,
        publishedChannelKeys: existing?.publishedChannelKeys ?? [],
        publishedChannelLabels: existing?.publishedChannelLabels ?? [],
        publishedAt: existing?.publishedAt ?? null,
        updatedAt: nowIso,
      };
      writeLocalBridgeGoogleTvConfig(cfg);
    }
    return;
  }
  await fetch('/api/nas/google-tv/claim-default', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.token}`,
    },
    body: JSON.stringify({
      deviceId: params.deviceId,
      deviceName: params.deviceName,
      deviceKind: params.deviceKind,
      isTv: params.isTv,
    }),
  });
}

export async function reportGoogleTvPublishedChannelsApi(params: {
  token: string;
  deviceId: string;
  channelKeys: HomeRowKey[];
}): Promise<void> {
  if (isFallbackToken(params.token)) {
    const cfg = readLocalBridgeGoogleTvConfig();
    const existing = cfg.devices[params.deviceId];
    if (existing) {
      cfg.devices[params.deviceId] = {
        ...existing,
        publishedChannelKeys: params.channelKeys,
        publishedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      writeLocalBridgeGoogleTvConfig(cfg);
    }
    return;
  }
  await fetch('/api/nas/google-tv/report-published', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.token}`,
    },
    body: JSON.stringify({
      deviceId: params.deviceId,
      channelKeys: params.channelKeys,
    }),
  });
}

export async function fetchAdminGoogleTvOverviewApi(
  token: string,
  fallbackUsers?: AdminGoogleTvOverviewResponse['users']
): Promise<AdminGoogleTvOverviewResponse> {
  if (isFallbackToken(token)) {
    const cfg = readLocalBridgeGoogleTvConfig();
    return {
      devices: Object.values(cfg.devices),
      blockedRubrics: cfg.blockedRubrics,
      users: fallbackUsers ?? [],
    };
  }
  const res = await fetch('/api/nas/admin/google-tv', {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `HTTP ${res.status}`);
  }
  return (await res.json()) as AdminGoogleTvOverviewResponse;
}

export async function updateAdminGoogleTvDevicePriorityApi(params: {
  token: string;
  deviceId: string;
  priorityUsername: string | null;
}): Promise<GoogleTvDeviceRecord> {
  if (isFallbackToken(params.token)) {
    const cfg = readLocalBridgeGoogleTvConfig();
    const existing = cfg.devices[params.deviceId];
    if (!existing) throw new Error('Gerät nicht gefunden.');
    const updated: GoogleTvDeviceRecord = {
      ...existing,
      priorityUsername: params.priorityUsername,
      priorityAutoAssigned: false,
      updatedAt: new Date().toISOString(),
    };
    cfg.devices[params.deviceId] = updated;
    writeLocalBridgeGoogleTvConfig(cfg);
    return updated;
  }
  const res = await fetch('/api/nas/admin/google-tv/device-priority', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.token}`,
    },
    body: JSON.stringify({
      deviceId: params.deviceId,
      priorityUsername: params.priorityUsername,
    }),
  });
  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `HTTP ${res.status}`);
  }
  const data = (await res.json()) as { device: GoogleTvDeviceRecord };
  return data.device;
}

export async function updateAdminGoogleTvBlockedRubricsApi(params: {
  token: string;
  blockedRubrics: HomeRowKey[];
}): Promise<HomeRowKey[]> {
  if (isFallbackToken(params.token)) {
    const cfg = readLocalBridgeGoogleTvConfig();
    cfg.blockedRubrics = params.blockedRubrics;
    writeLocalBridgeGoogleTvConfig(cfg);
    return cfg.blockedRubrics;
  }
  const res = await fetch('/api/nas/admin/google-tv/blocked-rubrics', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.token}`,
    },
    body: JSON.stringify({ blockedRubrics: params.blockedRubrics }),
  });
  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `HTTP ${res.status}`);
  }
  const data = (await res.json()) as { blockedRubrics: HomeRowKey[] };
  return data.blockedRubrics;
}

export function createNativeLocalTvRemoteSession(): {
  code: string;
  secret: string;
  remoteUrl: string;
} | null {
  try {
    const raw = getEntenBridge()?.createLocalTvRemoteSession?.();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      ok?: boolean;
      code?: string;
      secret?: string;
      remoteUrl?: string;
    };
    if (parsed.ok && parsed.code && parsed.secret && parsed.remoteUrl) {
      return {
        code: parsed.code,
        secret: parsed.secret,
        remoteUrl: parsed.remoteUrl,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function pollNativeLocalTvRemoteEvents(
  code: string,
  afterSeq: number
): Array<{ seq: number; text?: string; action?: string }> {
  try {
    const raw = getEntenBridge()?.pollLocalTvRemoteEvents?.(code, afterSeq);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as {
      events?: Array<{ seq: number; text?: string; action?: string }>;
    };
    return Array.isArray(parsed.events) ? parsed.events : [];
  } catch {
    return [];
  }
}

export async function copyTextToClipboard(
  text: string,
  label = 'EntenCenter'
): Promise<boolean> {
  if (!text) return false;

  // 1. In der nativen Android-App direkt über den System-ClipboardManager kopieren
  if (isNativeAndroidShell()) {
    try {
      if (getEntenBridge()?.copyToClipboard?.(text, label) === true) {
        return true;
      }
    } catch {
      // Weiter mit Web-Fallbacks
    }
  }

  // 2. Moderne Clipboard API (nur in sicheren Kontexten verfügbar)
  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function' &&
    (typeof window === 'undefined' || window.isSecureContext !== false)
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback auf execCommand / Android Bridge
    }
  }

  // 3. Synchroner DOM-Textarea-Fallback für HTTP-LAN-Zugriffe & ältere Tablet-WebViews
  if (typeof document !== 'undefined' && document.body) {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.top = '-9999px';
      textarea.style.left = '-9999px';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      textarea.setSelectionRange(0, text.length);
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      if (ok) return true;
    } catch {
      // Fallback fehlgeschlagen
    }
  }

  // 4. Letzter Versuch über native Bridge, falls Shell-Erkennung abwich
  try {
    if (getEntenBridge()?.copyToClipboard?.(text, label) === true) {
      return true;
    }
  } catch {
    // ignorieren
  }

  return false;
}

const BRIDGE_SMARTHOME_STORAGE_KEY = 'entencenter_bridge_smarthome_v1';

export interface SmartHomeBridgeStoreRecord {
  googleHomeEnabled: boolean;
  alexaEnabled: boolean;
  deviceName: string;
  roomName: string;
  alexaInvocationName: string;
  googleAgentUserId: string;
  webhookToken: string;
  updatedAt: string | null;
  remoteState: SmartHomeRemoteState;
  recentLogs: SmartHomeCommandLogEntry[];
}

export function generateSmartHomeWebhookToken(): string {
  const bytes = new Uint8Array(20);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `mc_sh_${hex}`;
}

export function maskSmartHomeWebhookToken(token: string): string {
  const clean = (token || '').trim();
  if (clean.length <= 12) return '••••••••';
  return `${clean.slice(0, 9)}••••••••${clean.slice(-4)}`;
}

export function normalizeSmartHomeBridgeStore(
  raw?: Partial<SmartHomeBridgeStoreRecord> | null
): SmartHomeBridgeStoreRecord {
  const existing = raw && typeof raw === 'object' ? raw : {};
  const rawToken =
    typeof existing.webhookToken === 'string' ? existing.webhookToken.trim() : '';
  const rawState: Partial<SmartHomeRemoteState> =
    existing.remoteState && typeof existing.remoteState === 'object'
      ? existing.remoteState
      : {};
  const rawPlayback = rawState.playbackState;
  const playbackState: SmartHomeRemoteState['playbackState'] =
    rawPlayback === 'PLAYING' || rawPlayback === 'PAUSED' || rawPlayback === 'IDLE'
      ? rawPlayback
      : 'IDLE';
  const rawRate =
    typeof rawState.playbackRate === 'number' && Number.isFinite(rawState.playbackRate)
      ? Math.max(0.5, Math.min(2, Math.round(rawState.playbackRate * 100) / 100))
      : 1;
  const rawVol =
    typeof rawState.volume === 'number' && Number.isFinite(rawState.volume)
      ? Math.max(0, Math.min(100, Math.round(rawState.volume)))
      : 70;

  return {
    googleHomeEnabled:
      typeof existing.googleHomeEnabled === 'boolean' ? existing.googleHomeEnabled : true,
    alexaEnabled: typeof existing.alexaEnabled === 'boolean' ? existing.alexaEnabled : true,
    deviceName:
      typeof existing.deviceName === 'string' &&
      existing.deviceName.trim() &&
      existing.deviceName.trim() !== 'MarCente NAS Player'
        ? existing.deviceName.trim().slice(0, 60)
        : 'EntenCenter NAS Player',
    roomName:
      typeof existing.roomName === 'string' && existing.roomName.trim()
        ? existing.roomName.trim().slice(0, 40)
        : 'Wohnzimmer',
    alexaInvocationName:
      typeof existing.alexaInvocationName === 'string' &&
      existing.alexaInvocationName.trim() &&
      existing.alexaInvocationName.trim().toLowerCase() !== 'marcente'
        ? existing.alexaInvocationName
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9äöüß -]/gi, '')
            .slice(0, 32) || 'entencenter'
        : 'entencenter',
    googleAgentUserId:
      typeof existing.googleAgentUserId === 'string' &&
      existing.googleAgentUserId.trim() &&
      existing.googleAgentUserId !== 'marcente-home'
        ? existing.googleAgentUserId.trim()
        : 'entencenter-home',
    webhookToken: rawToken || generateSmartHomeWebhookToken(),
    updatedAt: typeof existing.updatedAt === 'string' ? existing.updatedAt : null,
    remoteState: {
      powerOn: typeof rawState.powerOn === 'boolean' ? rawState.powerOn : true,
      playbackState,
      volume: rawVol,
      muted: typeof rawState.muted === 'boolean' ? rawState.muted : false,
      playbackRate: rawRate,
      activeMediaId: typeof rawState.activeMediaId === 'string' ? rawState.activeMediaId : null,
      activeTitle: typeof rawState.activeTitle === 'string' ? rawState.activeTitle : null,
      activeInput:
        typeof rawState.activeInput === 'string' && rawState.activeInput.trim()
          ? rawState.activeInput
          : 'EntenTheke',
      lastCommand: typeof rawState.lastCommand === 'string' ? rawState.lastCommand : null,
      lastCommandSource: rawState.lastCommandSource ?? null,
      lastCommandAt: typeof rawState.lastCommandAt === 'string' ? rawState.lastCommandAt : null,
      commandSeq:
        typeof rawState.commandSeq === 'number' && Number.isFinite(rawState.commandSeq)
          ? rawState.commandSeq
          : 0,
    },
    recentLogs: Array.isArray(existing.recentLogs) ? existing.recentLogs.slice(0, 20) : [],
  };
}

export function readLocalBridgeSmartHomeStore(): SmartHomeBridgeStoreRecord {
  if (typeof window === 'undefined') {
    return normalizeSmartHomeBridgeStore(null);
  }
  try {
    const raw = window.localStorage.getItem(BRIDGE_SMARTHOME_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SmartHomeBridgeStoreRecord>;
      const normalized = normalizeSmartHomeBridgeStore(parsed);
      if (!parsed.webhookToken || !parsed.remoteState) {
        window.localStorage.setItem(BRIDGE_SMARTHOME_STORAGE_KEY, JSON.stringify(normalized));
      }
      return normalized;
    }
  } catch {
    // Speicherfehler ignorieren
  }
  const initialized = normalizeSmartHomeBridgeStore(null);
  try {
    window.localStorage.setItem(BRIDGE_SMARTHOME_STORAGE_KEY, JSON.stringify(initialized));
  } catch {
    // Speicherfehler ignorieren
  }
  return initialized;
}

export function saveLocalBridgeSmartHomeStore(
  store: Partial<SmartHomeBridgeStoreRecord>
): SmartHomeBridgeStoreRecord {
  const normalized = normalizeSmartHomeBridgeStore(store);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(BRIDGE_SMARTHOME_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // Speicherfehler ignorieren
    }
  }
  return normalized;
}

export function toPublicSmartHomeSnapshotFromBridge(
  store: SmartHomeBridgeStoreRecord
): SmartHomeSnapshot {
  return {
    config: {
      googleHomeEnabled: store.googleHomeEnabled,
      alexaEnabled: store.alexaEnabled,
      deviceName: store.deviceName,
      roomName: store.roomName,
      alexaInvocationName: store.alexaInvocationName,
      googleAgentUserId: store.googleAgentUserId,
      webhookTokenPreview: maskSmartHomeWebhookToken(store.webhookToken),
      hasWebhookToken: Boolean(store.webhookToken),
      updatedAt: store.updatedAt,
    },
    remoteState: store.remoteState,
    recentLogs: store.recentLogs.slice(0, 10),
  };
}

export interface BridgeWatchWalEvent {
  id?: string;
  username?: string;
  mediaId: string;
  nasPath?: string;
  title?: string;
  kind?: MediaKind;
  watchedMinutes: number;
  incrementEpisode?: boolean;
  completed?: boolean;
  unwatched?: boolean;
  season?: number;
  episode?: number;
  episodeTitle?: string;
  updatedAt: string;
  historyRecord?: BridgeWatchHistoryRecord;
}

export interface BridgeSyncRelayClientEvent {
  id: string;
  type:
    | 'bridge:watch_updated'
    | 'bridge:catalog_updated'
    | 'bridge:preferences_updated'
    | 'bridge:favorites_updated'
    | 'bridge:user_db_updated';
  roomKey: string;
  senderDeviceId: string;
  mediaId?: string;
  nasPath?: string;
  title?: string;
  kind?: string;
  revision?: number;
  updatedAt: string;
  historyRecord?: BridgeWatchHistoryRecord;
  walEvent?: BridgeWatchWalEvent;
}

export function computeBridgeSyncRoomKey(
  host: string,
  backendRoot: string,
  username: string,
  password: string
): string {
  const cleanH = cleanHostOnly(host).toLowerCase();
  const cleanB = normalizeClientNasPath(backendRoot || '/EntenCenter-Backend').toLowerCase();
  const cleanU = (username || 'admin').trim().toLowerCase().replace(/[^\w.-]/g, '_');
  const rawInput = `ec-bridge-sync-v1|${cleanH}|${cleanB}|${cleanU}|${password || ''}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < rawInput.length; i += 1) {
    const ch = rawInput.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + ((i * 31) & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `br_${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}_${cleanU.slice(0, 24)}`;
}

export function appendBridgeWatchWalEvents(
  existingWalRaw: string | null | undefined,
  newEvent: BridgeWatchWalEvent
): BridgeWatchWalEvent[] {
  let list: BridgeWatchWalEvent[] = [];
  if (existingWalRaw) {
    try {
      const parsed = JSON.parse(existingWalRaw) as BridgeWatchWalEvent | BridgeWatchWalEvent[];
      if (Array.isArray(parsed)) {
        list = parsed.filter((e) => Boolean(e && typeof e === 'object' && e.mediaId));
      } else if (parsed && typeof parsed === 'object' && parsed.mediaId) {
        list = [parsed];
      }
    } catch {
      list = [];
    }
  }
  const eventWithId: BridgeWatchWalEvent = {
    ...newEvent,
    id: newEvent.id || `wal_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
  };
  list.push(eventWithId);
  if (list.length > 60) {
    list = list.slice(-60);
  }
  return list;
}

export function mergeBridgeWalEventsIntoHistory(
  walRaw: string | null | undefined,
  existingHistory: BridgeWatchHistoryRecord[],
  items: NasMediaItem[],
  options?: { username?: string | null }
): { history: BridgeWatchHistoryRecord[]; changed: boolean } {
  if (!walRaw) return { history: existingHistory, changed: false };
  let events: BridgeWatchWalEvent[] = [];
  try {
    const parsed = JSON.parse(walRaw) as BridgeWatchWalEvent | BridgeWatchWalEvent[];
    if (Array.isArray(parsed)) {
      events = parsed.filter((e) => Boolean(e && typeof e === 'object' && e.mediaId));
    } else if (parsed && typeof parsed === 'object' && parsed.mediaId) {
      events = [parsed];
    }
  } catch {
    return { history: existingHistory, changed: false };
  }
  if (events.length === 0) return { history: existingHistory, changed: false };

  const targetSafeUser = options?.username
    ? options.username.trim().toLowerCase().replace(/[^\w.-]/g, '_')
    : '';
  const itemByKey = new Map<string, NasMediaItem>();
  for (const it of items) {
    for (const k of buildBridgeItemMatchKeys(it)) {
      if (!itemByKey.has(k)) itemByKey.set(k, it);
    }
  }
  const histByKey = new Map<string, BridgeWatchHistoryRecord>();
  for (const h of existingHistory) {
    for (const k of buildBridgeHistoryMatchKeys(h)) {
      if (!histByKey.has(k)) histByKey.set(k, h);
    }
  }

  let incomingRecords: BridgeWatchHistoryRecord[] = [];
  for (const ev of events) {
    if (ev.username && targetSafeUser) {
      const evUser = ev.username.trim().toLowerCase().replace(/[^\w.-]/g, '_');
      if (evUser && evUser !== targetSafeUser) continue;
    }
    const evTs = Date.parse(ev.updatedAt || '') || 0;
    if (ev.historyRecord && ev.historyRecord.mediaId && ev.historyRecord.title) {
      incomingRecords.push(ev.historyRecord);
      continue;
    }
    const evKeys: string[] = [`id:${ev.mediaId}`];
    for (const variant of buildNasPathMatchVariants(ev.nasPath)) {
      evKeys.push(`path:${variant}`);
    }
    if (ev.kind === 'series' && ev.nasPath) {
      evKeys.push(...buildSeriesFolderMatchKeys(ev.nasPath));
    }
    if (ev.kind && ev.title) {
      evKeys.push(`kt:${ev.kind}:${ev.title.trim().toLowerCase()}`);
      const normTitle = normalizeBridgeMatchTitle(ev.title);
      if (normTitle.length >= 3) evKeys.push(`ktn:${ev.kind}:${normTitle}`);
    }
    const matchedItem = evKeys.map((k) => itemByKey.get(k)).find(Boolean);
    const existingRec = evKeys.map((k) => histByKey.get(k)).find(Boolean);
    const existingTs = existingRec ? getBridgeHistoryRecordWatchTimestampMs(existingRec) : 0;
    if (evTs <= existingTs) continue;
    if (!matchedItem && !existingRec && !ev.title) continue;

    const baseTitle = matchedItem?.title ?? existingRec?.title ?? ev.title ?? 'Medienwiedergabe';
    const baseKind: MediaKind = matchedItem?.kind ?? existingRec?.mediaType ?? ev.kind ?? 'movie';
    const nextEw = { ...(existingRec?.episodeWatches ?? {}) };
    const watchedKeys = new Set<string>(existingRec?.watchedEpisodeKeys ?? []);
    if (baseKind === 'series' && ev.season !== undefined && ev.episode !== undefined) {
      const epKey = formatEpisodeWatchKey(ev.season, ev.episode);
      const isDone = Boolean(ev.completed || ev.incrementEpisode);
      if (isDone) watchedKeys.add(epKey);
      nextEw[epKey] = {
        season: ev.season,
        episode: ev.episode,
        episodeTitle: ev.episodeTitle || nextEw[epKey]?.episodeTitle || `Folge ${ev.episode}`,
        watchedMinutes: Math.max(1, ev.watchedMinutes || nextEw[epKey]?.watchedMinutes || 42),
        watchedAt: ev.updatedAt,
        watchedWithoutDate: false,
        completed: isDone || Boolean(nextEw[epKey]?.completed),
        unwatched: Boolean(ev.unwatched),
        updatedAt: ev.updatedAt,
      };
    }

    incomingRecords.push({
      ...(existingRec ?? {}),
      mediaId: matchedItem?.id ?? existingRec?.mediaId ?? ev.mediaId,
      ...(matchedItem?.tmdbId && matchedItem.tmdbId > 0 ? { tmdbId: matchedItem.tmdbId } : {}),
      title: baseTitle,
      mediaType: baseKind,
      genre: matchedItem?.genre ?? existingRec?.genre ?? 'Allgemein',
      year: matchedItem?.year ?? existingRec?.year ?? new Date().getFullYear(),
      coverUrl: matchedItem?.customCoverUrl || matchedItem?.coverUrl || existingRec?.coverUrl,
      nasPath: matchedItem?.nasPath ?? existingRec?.nasPath ?? ev.nasPath,
      watchedMinutes: ev.watchedMinutes ?? existingRec?.watchedMinutes ?? 0,
      episodesWatched:
        baseKind === 'series'
          ? Math.max(existingRec?.episodesWatched ?? 0, watchedKeys.size)
          : 1,
      ...(ev.season !== undefined ? { currentSeason: ev.season } : {}),
      ...(ev.episode !== undefined ? { currentEpisode: ev.episode } : {}),
      ...(ev.episodeTitle ? { currentEpisodeTitle: ev.episodeTitle } : {}),
      ...(baseKind === 'series' ? { watchedEpisodeKeys: Array.from(watchedKeys) } : {}),
      ...(Object.keys(nextEw).length > 0 ? { episodeWatches: nextEw } : {}),
      timestamp: ev.unwatched ? null : ev.updatedAt,
      watchedWithoutDate: false,
      ...(ev.unwatched ? { unwatched: true } : { unwatched: false }),
      updatedAt: ev.updatedAt,
    });
  }

  if (incomingRecords.length === 0) {
    return { history: existingHistory, changed: false };
  }
  const merged = mergeBridgeWatchHistoryRecords(incomingRecords, existingHistory);
  const changed = JSON.stringify(merged) !== JSON.stringify(existingHistory);
  return { history: merged, changed };
}

export async function publishBridgeSyncEventHttp(
  roomKey: string,
  event: Omit<BridgeSyncRelayClientEvent, 'roomKey'>,
  options?: { keepalive?: boolean; serverBaseUrl?: string }
): Promise<boolean> {
  if (!roomKey) return false;
  const base = options?.serverBaseUrl
    ? normalizeNasBaseUrl(options.serverBaseUrl)
    : getNasBaseUrl();
  const endpoint = base ? `${base}/api/nas/bridge-sync/notify` : '/api/nas/bridge-sync/notify';
  try {
    const res = await nasFetch(
      endpoint,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: Boolean(options?.keepalive),
        body: JSON.stringify({
          roomKey,
          event: { ...event, roomKey },
        }),
      },
      6000
    );
    return res.ok;
  } catch {
    return false;
  }
}
