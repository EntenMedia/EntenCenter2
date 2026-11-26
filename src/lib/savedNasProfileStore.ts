import type {
  NasConnectionConfig,
  NasConnectionScope,
  NasProtocolId,
  NasRegistrationConnectionPayload,
  NasVendorId,
} from '../types/marcente';
import {
  cleanHostOnly,
  getAutoPortFallbackEnabled,
  getNasBaseUrl,
  getPreferredAlternativePort,
  isLocalOrLanHost,
  normalizeNasBaseUrl,
  readLocalProvisionedBackendForHost,
  readSavedNasMacAddress,
  sanitizeNasPortForProtocol,
  saveLocalProvisionedBackendFolder,
  saveNasMacAddress,
  setAutoPortFallbackEnabled,
  setNasBaseUrl,
  setPreferredAlternativePort,
} from './nasClient';
import {
  getVaultNasSecret,
  listVaultNasEntries,
  loadProtectedVaultSecret,
  saveProtectedVaultSecret,
  upsertVaultNasEntry,
} from './secureCredentialVault';

const SAVED_NAS_PROFILE_STORAGE_KEY = 'entencenter_saved_nas_profile_v1';
const SAVED_NAS_SECRET_KEY = '__saved_nas_profile__:secret';
const SAVED_NAS_FRITZ_SECRET_KEY = '__saved_nas_profile__:fritz';
const EXPLICIT_LOGOUT_STORAGE_KEY = 'entencenter_explicit_logout_v1';

export interface SavedNasProfile {
  version: 1;
  authMode: 'server' | 'bridge';
  serverUrl: string;
  connectionScope: 'lan' | 'internet';
  preferredAltPort: number;
  autoPortFallback: boolean;
  appUsername: string;
  appDisplayName: string;
  nasConnection: NasRegistrationConnectionPayload | null;
  syncedBackendPath: string | null;
  nasMacAddress: string | null;
  fritzHost: string;
  fritzUsername: string;
  fritzUseTls: boolean;
  savedAt: string;
  updatedAt: string;
}

export interface SaveActiveNasProfileInput {
  authMode?: 'server' | 'bridge';
  serverUrl?: string;
  connectionScope?: 'lan' | 'internet';
  preferredAltPort?: number;
  autoPortFallback?: boolean;
  appUsername?: string;
  appDisplayName?: string;
  nasConnection?:
    | NasRegistrationConnectionPayload
    | (Partial<NasConnectionConfig> & {
        secret?: string;
        fritzPassword?: string;
        fritzUsername?: string;
      })
    | null;
  syncedBackendPath?: string | null;
  nasMacAddress?: string | null;
  fritzHost?: string;
  fritzUsername?: string;
  fritzPassword?: string;
  fritzUseTls?: boolean;
  preserveExistingSecrets?: boolean;
  clearSecrets?: boolean;
}

const memorySecretCache: {
  hostKey: string;
  secret: string;
  fritzPassword: string;
} = {
  hostKey: '',
  secret: '',
  fritzPassword: '',
};

function buildHostKey(host?: string | null, serverUrl?: string | null): string {
  return (cleanHostOnly(host) || cleanHostOnly(serverUrl) || '').toLowerCase();
}

export function setExplicitLogoutFlag(loggedOut: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (loggedOut) {
      window.localStorage.setItem(EXPLICIT_LOGOUT_STORAGE_KEY, '1');
      window.sessionStorage.setItem('entencenter_manual_logout', '1');
    } else {
      window.localStorage.removeItem(EXPLICIT_LOGOUT_STORAGE_KEY);
      window.sessionStorage.removeItem('entencenter_manual_logout');
    }
  } catch {
    // Speicherfehler ignorieren
  }
}

export function hasExplicitLogoutFlag(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return (
      window.localStorage.getItem(EXPLICIT_LOGOUT_STORAGE_KEY) === '1' ||
      window.sessionStorage.getItem('entencenter_manual_logout') === '1'
    );
  } catch {
    return false;
  }
}

function inferVendorFromHost(host: string): NasVendorId {
  const lower = host.toLowerCase();
  if (lower.includes('fritz') || lower === '192.168.178.1') return 'avm_fritzbox';
  if (lower.includes('synology') || lower.includes('diskstation')) return 'synology';
  if (lower.includes('qnap')) return 'qnap';
  if (lower.includes('wd') || lower.includes('mycloud')) return 'western_digital';
  if (lower.includes('truenas')) return 'truenas';
  if (lower.includes('unraid')) return 'unraid';
  return 'standard_nas';
}

function normalizeNasConnPayload(
  raw: SaveActiveNasProfileInput['nasConnection'],
  fallbackScope: 'lan' | 'internet',
  preserveSecrets: { secret: string; fritzPassword: string }
): NasRegistrationConnectionPayload | null {
  if (!raw) return null;
  const protocol: NasProtocolId = raw.protocol ?? 'smb';
  const host = (raw.host ?? '').trim();
  const useTls = protocol === 'smb' ? false : Boolean(raw.useTls ?? fallbackScope === 'internet');
  const port = String(
    sanitizeNasPortForProtocol(
      protocol,
      raw.port || (protocol === 'fritz_upnp' ? (useTls ? '443' : '80') : ''),
      useTls
    )
  );
  const shareOrPath = (
    raw.shareOrPath ||
    (protocol === 'fritz_upnp' ? '/MediaServer' : '/Medien')
  ).trim();
  const username = (raw.username ?? '').trim();
  const secret =
    typeof raw.secret === 'string' && raw.secret.length > 0
      ? raw.secret
      : preserveSecrets.secret;
  const fritzPassword =
    typeof raw.fritzPassword === 'string' && raw.fritzPassword.length > 0
      ? raw.fritzPassword
      : preserveSecrets.fritzPassword || undefined;

  if (!host && !username && !secret && !fritzPassword && !raw.backendPath) {
    return null;
  }

  return {
    protocol,
    host,
    port,
    shareOrPath: shareOrPath || '/',
    username,
    secret,
    domainOrWorkgroup: raw.domainOrWorkgroup,
    nfsVersion: raw.nfsVersion,
    nfsAuthMode: raw.nfsAuthMode,
    sftpAuthMode: raw.sftpAuthMode,
    ftpsTlsMode: raw.ftpsTlsMode,
    apiVendor: raw.apiVendor,
    useTls,
    backendPath: raw.backendPath,
    backendProvisioned: raw.backendProvisioned,
    storageBridgeMode: raw.storageBridgeMode,
    fritzUsername: raw.fritzUsername ?? username,
    fritzPassword,
    fritzSidVerifiedAt: raw.fritzSidVerifiedAt ?? null,
  };
}

function redactProfileForLocalStorage(profile: SavedNasProfile): SavedNasProfile {
  return {
    ...profile,
    nasConnection: profile.nasConnection
      ? {
          ...profile.nasConnection,
          secret: '',
          fritzPassword: undefined,
        }
      : null,
  };
}

export function readSavedNasProfile(): SavedNasProfile | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SAVED_NAS_PROFILE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedNasProfile>;
    if (!parsed || parsed.version !== 1) return null;

    const hostKey = buildHostKey(parsed.nasConnection?.host || parsed.fritzHost, parsed.serverUrl);
    const sameHostSecret =
      hostKey && memorySecretCache.hostKey === hostKey
        ? memorySecretCache.secret
        : '';
    const sameHostFritz =
      hostKey && memorySecretCache.hostKey === hostKey
        ? memorySecretCache.fritzPassword
        : '';

    const conn = parsed.nasConnection
      ? {
          ...parsed.nasConnection,
          secret: sameHostSecret || parsed.nasConnection.secret || '',
          fritzPassword: sameHostFritz || parsed.nasConnection.fritzPassword,
        }
      : null;

    return {
      version: 1,
      authMode: parsed.authMode === 'bridge' ? 'bridge' : 'server',
      serverUrl: typeof parsed.serverUrl === 'string' ? parsed.serverUrl : '',
      connectionScope: parsed.connectionScope === 'internet' ? 'internet' : 'lan',
      preferredAltPort:
        typeof parsed.preferredAltPort === 'number' && parsed.preferredAltPort > 0
          ? parsed.preferredAltPort
          : getPreferredAlternativePort(),
      autoPortFallback:
        typeof parsed.autoPortFallback === 'boolean'
          ? parsed.autoPortFallback
          : getAutoPortFallbackEnabled(),
      appUsername: typeof parsed.appUsername === 'string' ? parsed.appUsername : '',
      appDisplayName: typeof parsed.appDisplayName === 'string' ? parsed.appDisplayName : '',
      nasConnection: conn,
      syncedBackendPath:
        typeof parsed.syncedBackendPath === 'string' ? parsed.syncedBackendPath : null,
      nasMacAddress: typeof parsed.nasMacAddress === 'string' ? parsed.nasMacAddress : null,
      fritzHost: typeof parsed.fritzHost === 'string' ? parsed.fritzHost : '',
      fritzUsername: typeof parsed.fritzUsername === 'string' ? parsed.fritzUsername : '',
      fritzUseTls: Boolean(parsed.fritzUseTls),
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : new Date().toISOString(),
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export async function hydrateSavedNasProfile(): Promise<SavedNasProfile | null> {
  const base = readSavedNasProfile();
  if (!base) return null;

  let secret = base.nasConnection?.secret || '';
  let fritzPassword = base.nasConnection?.fritzPassword || '';

  if (!secret) {
    secret = await loadProtectedVaultSecret(SAVED_NAS_SECRET_KEY).catch(() => '');
  }
  if (!fritzPassword) {
    fritzPassword = await loadProtectedVaultSecret(SAVED_NAS_FRITZ_SECRET_KEY).catch(() => '');
  }

  // Fallback: falls Multi-NAS Vault bereits einen passenden aktiven Eintrag hält
  if (!secret && base.nasConnection?.host) {
    const cleanHost = cleanHostOnly(base.nasConnection.host).toLowerCase();
    const vaultEntry =
      listVaultNasEntries().find(
        (e) =>
          e.host.trim().toLowerCase() === cleanHost &&
          e.protocol === base.nasConnection?.protocol
      ) ?? listVaultNasEntries().find((e) => e.isActive && e.host.trim().toLowerCase() === cleanHost);
    if (vaultEntry) {
      const vaultSecret = await getVaultNasSecret(vaultEntry.id).catch(() => '');
      if (vaultSecret) {
        secret = vaultSecret;
      }
    }
  }

  const hostKey = buildHostKey(base.nasConnection?.host || base.fritzHost, base.serverUrl);
  if (hostKey && (secret || fritzPassword)) {
    memorySecretCache.hostKey = hostKey;
    memorySecretCache.secret = secret;
    memorySecretCache.fritzPassword = fritzPassword;
  }

  return {
    ...base,
    nasConnection: base.nasConnection
      ? {
          ...base.nasConnection,
          secret,
          fritzPassword: fritzPassword || undefined,
        }
      : base.fritzHost || fritzPassword
        ? {
            protocol: 'fritz_upnp',
            host: base.fritzHost || 'fritz.box',
            port: base.fritzUseTls ? '443' : '80',
            shareOrPath: 'FRITZ.NAS',
            username: base.fritzUsername,
            secret: fritzPassword || secret,
            fritzUsername: base.fritzUsername,
            fritzPassword: fritzPassword || secret || undefined,
            useTls: base.fritzUseTls,
            backendPath: base.syncedBackendPath ?? undefined,
          }
        : null,
  };
}

export function hasSavedNasConnectionData(profile?: SavedNasProfile | null): boolean {
  const target = profile ?? readSavedNasProfile();
  if (!target) return false;
  return Boolean(
    target.serverUrl.trim() ||
      target.nasConnection?.host?.trim() ||
      target.fritzHost.trim() ||
      target.syncedBackendPath?.trim()
  );
}

export async function saveActiveNasProfile(
  input: SaveActiveNasProfileInput
): Promise<SavedNasProfile | null> {
  if (typeof window === 'undefined') return null;

  const existing = readSavedNasProfile();
  const preserveExisting = input.preserveExistingSecrets !== false && !input.clearSecrets;

  const incomingServerUrlRaw =
    input.serverUrl !== undefined ? input.serverUrl.trim() : existing?.serverUrl ?? getNasBaseUrl();
  const normalizedServerUrl = incomingServerUrlRaw
    ? normalizeNasBaseUrl(incomingServerUrlRaw) || incomingServerUrlRaw
    : '';

  const incomingHost =
    (input.nasConnection?.host ?? '').trim() ||
    (input.fritzHost ?? '').trim() ||
    existing?.nasConnection?.host?.trim() ||
    existing?.fritzHost?.trim() ||
    cleanHostOnly(normalizedServerUrl);

  const existingHostKey = existing
    ? buildHostKey(existing.nasConnection?.host || existing.fritzHost, existing.serverUrl)
    : '';
  const nextHostKey = buildHostKey(incomingHost, normalizedServerUrl);
  const isSameTarget = !existingHostKey || !nextHostKey || existingHostKey === nextHostKey;

  let preservedSecret = '';
  let preservedFritz = '';
  if (preserveExisting && isSameTarget) {
    preservedSecret =
      (memorySecretCache.hostKey === nextHostKey ? memorySecretCache.secret : '') ||
      existing?.nasConnection?.secret ||
      (await loadProtectedVaultSecret(SAVED_NAS_SECRET_KEY).catch(() => ''));
    preservedFritz =
      (memorySecretCache.hostKey === nextHostKey ? memorySecretCache.fritzPassword : '') ||
      existing?.nasConnection?.fritzPassword ||
      (await loadProtectedVaultSecret(SAVED_NAS_FRITZ_SECRET_KEY).catch(() => ''));
  }

  const effectiveSecret = input.clearSecrets
    ? ''
    : (typeof input.nasConnection?.secret === 'string' && input.nasConnection.secret.length > 0
        ? input.nasConnection.secret
        : typeof input.fritzPassword === 'string' && input.fritzPassword.length > 0
          ? input.fritzPassword
          : preservedSecret) || '';
  const effectiveFritzPass = input.clearSecrets
    ? ''
    : (typeof input.fritzPassword === 'string' && input.fritzPassword.length > 0
        ? input.fritzPassword
        : typeof input.nasConnection?.fritzPassword === 'string' &&
            input.nasConnection.fritzPassword.length > 0
          ? input.nasConnection.fritzPassword
          : input.nasConnection?.protocol === 'fritz_upnp' && effectiveSecret
            ? effectiveSecret
            : preservedFritz) || '';

  const resolvedScope: 'lan' | 'internet' =
    input.connectionScope ??
    (normalizedServerUrl
      ? isLocalOrLanHost(normalizedServerUrl)
        ? 'lan'
        : 'internet'
      : incomingHost
        ? isLocalOrLanHost(incomingHost)
          ? 'lan'
          : 'internet'
        : existing?.connectionScope ?? 'lan');

  const baseConnSource =
    input.nasConnection !== undefined ? input.nasConnection : existing?.nasConnection ?? null;
  const normalizedConn = normalizeNasConnPayload(baseConnSource, resolvedScope, {
    secret: effectiveSecret,
    fritzPassword: effectiveFritzPass,
  });

  const resolvedFritzHost =
    (input.fritzHost ?? '').trim() ||
    (normalizedConn?.protocol === 'fritz_upnp' ? normalizedConn.host : '') ||
    existing?.fritzHost ||
    (incomingHost.toLowerCase().includes('fritz') ? incomingHost : '');

  const resolvedFritzUser =
    (input.fritzUsername ?? '').trim() ||
    normalizedConn?.fritzUsername?.trim() ||
    (normalizedConn?.protocol === 'fritz_upnp' ? normalizedConn.username.trim() : '') ||
    existing?.fritzUsername ||
    '';

  const resolvedFritzUseTls =
    input.fritzUseTls !== undefined
      ? input.fritzUseTls
      : normalizedConn?.protocol === 'fritz_upnp'
        ? Boolean(normalizedConn.useTls)
        : existing?.fritzUseTls ?? false;

  const resolvedBackendPath =
    (input.syncedBackendPath ?? '').trim() ||
    normalizedConn?.backendPath?.trim() ||
    (incomingHost ? readLocalProvisionedBackendForHost(incomingHost)?.backendPath : '') ||
    existing?.syncedBackendPath ||
    null;

  const resolvedMac =
    (input.nasMacAddress ?? '').trim() ||
    (incomingHost ? readSavedNasMacAddress(incomingHost) : '') ||
    existing?.nasMacAddress ||
    null;

  const resolvedAltPort = input.preferredAltPort ?? existing?.preferredAltPort ?? getPreferredAlternativePort();
  const resolvedAutoFallback =
    input.autoPortFallback !== undefined
      ? input.autoPortFallback
      : existing?.autoPortFallback ?? getAutoPortFallbackEnabled();

  const resolvedAuthMode: 'server' | 'bridge' =
    input.authMode ??
    (normalizedConn?.storageBridgeMode ||
    (normalizedConn?.protocol === 'fritz_upnp' && !normalizedServerUrl)
      ? 'bridge'
      : existing?.authMode ?? 'server');

  const nowIso = new Date().toISOString();
  const nextProfile: SavedNasProfile = {
    version: 1,
    authMode: resolvedAuthMode,
    serverUrl: normalizedServerUrl,
    connectionScope: resolvedScope,
    preferredAltPort: resolvedAltPort,
    autoPortFallback: resolvedAutoFallback,
    appUsername:
      (input.appUsername ?? '').trim() || existing?.appUsername || '',
    appDisplayName:
      (input.appDisplayName ?? '').trim() || existing?.appDisplayName || '',
    nasConnection: normalizedConn
      ? {
          ...normalizedConn,
          backendPath: resolvedBackendPath || normalizedConn.backendPath,
        }
      : null,
    syncedBackendPath: resolvedBackendPath,
    nasMacAddress: resolvedMac,
    fritzHost: resolvedFritzHost,
    fritzUsername: resolvedFritzUser,
    fritzUseTls: resolvedFritzUseTls,
    savedAt: existing?.savedAt || nowIso,
    updatedAt: nowIso,
  };

  if (!hasSavedNasConnectionData(nextProfile)) {
    return existing;
  }

  if (nextHostKey) {
    memorySecretCache.hostKey = nextHostKey;
    memorySecretCache.secret = effectiveSecret;
    memorySecretCache.fritzPassword = effectiveFritzPass;
  }

  try {
    window.localStorage.setItem(
      SAVED_NAS_PROFILE_STORAGE_KEY,
      JSON.stringify(redactProfileForLocalStorage(nextProfile))
    );
  } catch {
    // Speicherfehler ignorieren
  }

  if (normalizedServerUrl) {
    setNasBaseUrl(normalizedServerUrl);
  }
  setPreferredAlternativePort(resolvedAltPort);
  setAutoPortFallbackEnabled(resolvedAutoFallback);
  if (resolvedMac && incomingHost) {
    saveNasMacAddress(incomingHost, resolvedMac);
  }
  if (incomingHost && resolvedBackendPath && normalizedConn?.protocol) {
    saveLocalProvisionedBackendFolder(incomingHost, normalizedConn.protocol, resolvedBackendPath);
  }

  await saveProtectedVaultSecret(SAVED_NAS_SECRET_KEY, effectiveSecret);
  await saveProtectedVaultSecret(SAVED_NAS_FRITZ_SECRET_KEY, effectiveFritzPass);

  const vaultHost = normalizedConn?.host?.trim() || resolvedFritzHost;
  if (vaultHost) {
    const vaultProto: NasProtocolId = normalizedConn?.protocol ?? 'fritz_upnp';
    const vaultUseTls = vaultProto === 'smb' ? false : Boolean(normalizedConn?.useTls ?? resolvedFritzUseTls);
    const vaultPort =
      normalizedConn?.port ||
      String(sanitizeNasPortForProtocol(vaultProto, undefined, vaultUseTls));
    const vaultScope: NasConnectionScope = resolvedScope === 'internet' ? 'internet' : 'lan';
    const primaryVaultSecret = effectiveSecret || effectiveFritzPass;
    await upsertVaultNasEntry(
      {
        name: `${vaultHost} (${vaultProto.toUpperCase()})`,
        vendor: inferVendorFromHost(vaultHost),
        scope: vaultScope,
        protocol: vaultProto,
        host: vaultHost,
        port: vaultPort,
        shareOrPath: normalizedConn?.shareOrPath || (vaultProto === 'fritz_upnp' ? 'FRITZ.NAS' : '/Medien'),
        username: normalizedConn?.username || resolvedFritzUser,
        useTls: vaultUseTls,
        autoReconnect: true,
        capabilityTags: [vaultProto === 'fritz_upnp' ? 'media_only' : 'file_access'],
        lastStatus: 'online',
        lastMessage: 'Aktive NAS-Konfiguration automatisch gespeichert',
        setActive: true,
      },
      primaryVaultSecret || undefined
    ).catch(() => null);
  }

  return nextProfile;
}
