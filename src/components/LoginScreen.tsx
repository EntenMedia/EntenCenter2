import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Lock,
  User,
  ArrowRight,
  ShieldCheck,
  HardDrive,
  UserPlus,
  LogIn,
  Globe,
  KeyRound,
  Eye,
  EyeOff,
  Server,
  RefreshCw,
  CheckCircle2,
  WifiOff,
  Wifi,
  Radar,
} from 'lucide-react';
import { MARCENTE_ASSETS } from '../data/coverAssets';
import {
  DEFAULT_LOCAL_NAS_URL,
  discoverFritzboxNas,
  FritzboxNasDiscoveryResult,
  getNasBaseUrl,
  hasSavedNasBaseUrl,
  isNativeAndroidShell,
  LOCAL_NAS_PRESETS,
  normalizeNasBaseUrl,
  resolveNasUrl,
  setNasBaseUrl,
} from '../lib/nasClient';
import {
  ALL_NAS_PROTOCOLS,
  AuthBootstrapResponse,
  FritzUpnpProbeResult,
  NAS_PROTOCOL_CATALOG,
  NasProtocolId,
  NasRegistrationConnectionPayload,
  NasUser,
} from '../types/marcente';

interface LoginScreenProps {
  onAuthenticated: (token: string, user: NasUser) => void;
}

const INITIAL_NAS_FORM: NasRegistrationConnectionPayload = {
  protocol: 'smb',
  host: '',
  port: '445',
  shareOrPath: '/Medien',
  username: '',
  secret: '',
  domainOrWorkgroup: 'WORKGROUP',
  nfsVersion: 'NFSv4.1',
  nfsAuthMode: 'AUTH_SYS',
  sftpAuthMode: 'password',
  ftpsTlsMode: 'explicit',
  apiVendor: 'Synology DSM',
  useTls: true,
};

export const LoginScreen: React.FC<LoginScreenProps> = ({ onAuthenticated }) => {
  const nativeShell = useMemo(() => isNativeAndroidShell(), []);
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [bootstrap, setBootstrap] = useState<AuthBootstrapResponse | null>(null);

  const [useCustomHomeNas, setUseCustomHomeNas] = useState<boolean>(
    () => nativeShell || hasSavedNasBaseUrl()
  );
  const [homeNasInput, setHomeNasInput] = useState<string>(() => {
    const existing = getNasBaseUrl();
    return existing || DEFAULT_LOCAL_NAS_URL;
  });
  const [nasStatus, setNasStatus] = useState<'idle' | 'checking' | 'online' | 'unreachable'>('idle');

  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');

  const [nasConn, setNasConn] = useState<NasRegistrationConnectionPayload>(INITIAL_NAS_FORM);
  const [showNasSecret, setShowNasSecret] = useState(false);

  const [fritzUpnpHost, setFritzUpnpHost] = useState('fritz.box');
  const [fritzLoading, setFritzLoading] = useState(false);
  const [discoveryProbe, setDiscoveryProbe] = useState<FritzUpnpProbeResult | null>(null);
  const [discoveryResult, setDiscoveryResult] = useState<FritzboxNasDiscoveryResult | null>(null);
  const [discoveryScanning, setDiscoveryScanning] = useState(false);
  const autoTokenlessAttemptedRef = React.useRef(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runTokenlessFritzLogin = useCallback(
    async (
      explicitBaseUrl?: string,
      customHost?: string,
      discoveredSummary?: FritzboxNasDiscoveryResult | null
    ): Promise<boolean> => {
      const targetBase =
        explicitBaseUrl !== undefined
          ? normalizeNasBaseUrl(explicitBaseUrl)
          : useCustomHomeNas
            ? normalizeNasBaseUrl(homeNasInput)
            : '';
      const endpoint = targetBase
        ? `${targetBase}/api/nas/auth/fritz-tokenless`
        : resolveNasUrl('/api/nas/auth/fritz-tokenless');

      const matchedDevice =
        discoveredSummary?.matchedProfileDevice ??
        discoveryResult?.matchedProfileDevice ??
        null;

      setFritzLoading(true);
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            host: customHost?.trim() || matchedDevice?.ip || undefined,
            port: matchedDevice?.port || undefined,
            clientDiscoveredDevice: matchedDevice
              ? {
                  host: matchedDevice.host,
                  ip: matchedDevice.ip,
                  friendlyName: matchedDevice.friendlyName,
                }
              : undefined,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          if (data.probe) {
            setDiscoveryProbe(data.probe as FritzUpnpProbeResult);
          }
          if (explicitBaseUrl === undefined) {
            setError(
              data.error ||
                'Tokenlose FRITZ!Box UPnP/DLNA-Anmeldung im selben Subnetz nicht möglich.'
            );
          }
          return false;
        }
        setNasStatus('online');
        onAuthenticated(data.token, data.user);
        return true;
      } catch {
        return false;
      } finally {
        setFritzLoading(false);
      }
    },
    [discoveryResult?.matchedProfileDevice, homeNasInput, onAuthenticated, useCustomHomeNas]
  );

  const runFritzDiscoveryCheck = useCallback(
    async (
      explicitBaseUrl?: string,
      allowAutoLogin = true
    ): Promise<FritzUpnpProbeResult | null> => {
      const targetBase =
        explicitBaseUrl !== undefined
          ? normalizeNasBaseUrl(explicitBaseUrl)
          : useCustomHomeNas
            ? normalizeNasBaseUrl(homeNasInput)
            : '';

      setDiscoveryScanning(true);
      try {
        const result = await discoverFritzboxNas({
          nasBaseUrl: targetBase,
          candidateHosts: bootstrap?.fritzDiscovery?.probeHosts,
          upnpPort: bootstrap?.fritzDiscovery?.probePort,
        });
        setDiscoveryResult(result);
        const probe = result.probeResult;
        setDiscoveryProbe(probe);

        if (result.recommendedHost) {
          setFritzUpnpHost(result.recommendedHost);
        }

        let manualLogout = false;
        try {
          manualLogout = window.sessionStorage.getItem('entencenter_manual_logout') === '1';
        } catch {
          manualLogout = false;
        }
        if (
          allowAutoLogin &&
          !manualLogout &&
          !autoTokenlessAttemptedRef.current &&
          result.tokenlessReady &&
          probe?.autoTokenlessLogin
        ) {
          autoTokenlessAttemptedRef.current = true;
          await runTokenlessFritzLogin(targetBase, result.recommendedHost ?? undefined, result);
        }
        return probe;
      } catch {
        return null;
      } finally {
        setDiscoveryScanning(false);
      }
    },
    [
      bootstrap?.fritzDiscovery?.probeHosts,
      bootstrap?.fritzDiscovery?.probePort,
      homeNasInput,
      runTokenlessFritzLogin,
      useCustomHomeNas,
    ]
  );

  const fetchBootstrap = useCallback(
    async (explicitBaseUrl?: string): Promise<boolean> => {
      const targetBase =
        explicitBaseUrl !== undefined
          ? normalizeNasBaseUrl(explicitBaseUrl)
          : useCustomHomeNas
            ? normalizeNasBaseUrl(homeNasInput)
            : '';

      if (nativeShell && !targetBase) {
        setNasStatus('idle');
        setBootstrap(null);
        return false;
      }

      setNasStatus('checking');
      try {
        const endpoint = targetBase
          ? `${targetBase}/api/nas/auth/bootstrap`
          : resolveNasUrl('/api/nas/auth/bootstrap');
        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), 5000);
        const res = await fetch(endpoint, { signal: controller.signal });
        window.clearTimeout(timeoutId);
        if (!res.ok) {
          setNasStatus('unreachable');
          setBootstrap(null);
          return false;
        }
        const data = (await res.json()) as AuthBootstrapResponse;
        setBootstrap(data);
        setNasStatus('online');
        if (!data.hasUsers) {
          setMode('register');
        }
        if (data.fritzDiscovery?.enabled) {
          void runFritzDiscoveryCheck(targetBase, true);
        } else {
          setDiscoveryProbe(null);
        }
        return true;
      } catch {
        setBootstrap(null);
        setNasStatus('unreachable');
        return false;
      }
    },
    [homeNasInput, nativeShell, runFritzDiscoveryCheck, useCustomHomeNas]
  );

  useEffect(() => {
    // Im nativen Tablet-APK oder bei bereits gespeichertem Heim-NAS still vorprüfen, ohne den Login zu blockieren
    if (!nativeShell || hasSavedNasBaseUrl()) {
      void fetchBootstrap();
    }
  }, [fetchBootstrap, nativeShell]);

  const applyHomeNasTarget = useCallback((): string => {
    if (!useCustomHomeNas && !nativeShell) {
      setNasBaseUrl('');
      return '';
    }
    const normalized = normalizeNasBaseUrl(homeNasInput) || DEFAULT_LOCAL_NAS_URL;
    setHomeNasInput(normalized);
    setNasBaseUrl(normalized);
    return normalized;
  }, [homeNasInput, nativeShell, useCustomHomeNas]);

  const handleTestHomeNas = async () => {
    setError(null);
    const activeTarget = applyHomeNasTarget();
    const ok = await fetchBootstrap(activeTarget);
    if (!ok) {
      setError(
        `Lokales Heim-NAS unter "${activeTarget || window.location.origin}" aktuell nicht erreichbar. Prüfe IP-Adresse, Port (Standard :3000) und WLAN-Verbindung.`
      );
    }
  };

  const isFirstUser = Boolean(
    bootstrap && (bootstrap.isFirstUserRegistration || !bootstrap.hasUsers)
  );

  const availableProtocols = useMemo(() => {
    if (!bootstrap) {
      return NAS_PROTOCOL_CATALOG;
    }
    if (isFirstUser) {
      return NAS_PROTOCOL_CATALOG;
    }
    const allowedSet = new Set<NasProtocolId>(
      Array.isArray(bootstrap.allowedNasProtocols) && bootstrap.allowedNasProtocols.length > 0
        ? bootstrap.allowedNasProtocols
        : ALL_NAS_PROTOCOLS
    );
    const filtered = NAS_PROTOCOL_CATALOG.filter((p) => allowedSet.has(p.id));
    return filtered.length > 0 ? filtered : NAS_PROTOCOL_CATALOG;
  }, [bootstrap, isFirstUser]);

  useEffect(() => {
    if (availableProtocols.length === 0) return;
    const isCurrentAvailable = availableProtocols.some((p) => p.id === nasConn.protocol);
    if (!isCurrentAvailable) {
      const nextProto = availableProtocols[0];
      setNasConn((prev) => ({
        ...prev,
        protocol: nextProto.id,
        port: nextProto.defaultPort,
        shareOrPath: nextProto.defaultPath,
      }));
    }
  }, [availableProtocols, nasConn.protocol]);

  const fritzUpnpAvailable = useMemo(() => {
    if (!bootstrap) return true;
    if (isFirstUser) return true;
    return (
      bootstrap.fritzUpnpEnabled ??
      availableProtocols.some((p) => p.id === 'fritz_upnp')
    );
  }, [availableProtocols, bootstrap, isFirstUser]);

  const handleSelectNasProtocol = (nextProtocol: NasProtocolId) => {
    const prevMeta = NAS_PROTOCOL_CATALOG.find((p) => p.id === nasConn.protocol);
    const nextMeta = NAS_PROTOCOL_CATALOG.find((p) => p.id === nextProtocol);
    if (!nextMeta) return;
    setError(null);
    setNasConn((prev) => {
      const nextHost =
        nextProtocol === 'fritz_upnp'
          ? prev.host.trim() || 'fritz.box'
          : prev.protocol === 'fritz_upnp' && prev.host.trim() === 'fritz.box'
            ? ''
            : prev.host;
      return {
        ...prev,
        protocol: nextProtocol,
        host: nextHost,
        port:
          nextProtocol === 'fritz_upnp' || !prev.port || (prevMeta && prev.port === prevMeta.defaultPort)
            ? nextMeta.defaultPort
            : prev.port,
        shareOrPath:
          nextProtocol === 'fritz_upnp' ||
          !prev.shareOrPath ||
          (prevMeta && prev.shareOrPath === prevMeta.defaultPath)
            ? nextMeta.defaultPath
            : prev.shareOrPath,
        useTls: nextProtocol === 'fritz_upnp' ? false : prev.useTls,
      };
    });
  };

  const handleFritzUpnpAccess = async (customHost?: string) => {
    const targetNas = applyHomeNasTarget();
    setError(null);
    setFritzLoading(true);
    try {
      const endpoint = targetNas ? `${targetNas}/api/nas/auth/fritz-upnp` : '/api/nas/auth/fritz-upnp';
      const effectiveHost = (customHost ?? fritzUpnpHost).trim() || 'fritz.box';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          host: effectiveHost,
          port: '49000',
          shareOrPath: '/MediaServer',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'FRITZ!Box UPnP/DLNA Zugriff fehlgeschlagen.');
        return;
      }
      setNasStatus('online');
      onAuthenticated(data.token, data.user);
    } catch {
      setNasStatus('unreachable');
      setError(
        `Verbindung zum lokalen Heim-NAS (${targetNas || window.location.origin}) für FRITZ!Box UPnP/DLNA fehlgeschlagen.`
      );
    } finally {
      setFritzLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) return;

    const targetNas = applyHomeNasTarget();
    setError(null);
    setLoading(true);
    try {
      const loginEndpoint = targetNas ? `${targetNas}/api/nas/login` : '/api/nas/login';
      const res = await fetch(loginEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Anmeldung am NAS fehlgeschlagen.');
        return;
      }
      setNasStatus('online');
      onAuthenticated(data.token, data.user);
    } catch {
      setNasStatus('unreachable');
      setError(
        `Verbindung zum lokalen Heim-NAS (${targetNas || window.location.origin}) fehlgeschlagen. Bitte prüfe NAS-Adresse, Port (:3000) und ob das Heim-NAS läuft.`
      );
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const targetNas = applyHomeNasTarget();
    const isFritzUpnp = nasConn.protocol === 'fritz_upnp';
    const trimmedHost = nasConn.host.trim() || (isFritzUpnp ? 'fritz.box' : '');
    const trimmedNasUser = isFritzUpnp ? '' : nasConn.username.trim();
    const hasNasSecret = !isFritzUpnp && Boolean(nasConn.secret && nasConn.secret.length > 0);
    const hasAnyNasDetails = Boolean(trimmedHost || trimmedNasUser || hasNasSecret || isFritzUpnp);

    if (hasAnyNasDetails && !trimmedHost) {
      setError(
        'Bitte gib eine NAS-IP-Adresse, einen Hostnamen oder eine Server-URL für die NAS-Anmeldedaten ein.'
      );
      return;
    }

    setLoading(true);
    try {
      const registerEndpoint = targetNas ? `${targetNas}/api/nas/register` : '/api/nas/register';
      const res = await fetch(registerEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: username.trim(),
          password,
          displayName: displayName.trim() || username.trim(),
          nasConnection: hasAnyNasDetails
            ? {
                ...nasConn,
                host: trimmedHost,
                port: nasConn.port.trim() || (isFritzUpnp ? '49000' : ''),
                shareOrPath: nasConn.shareOrPath.trim() || (isFritzUpnp ? '/MediaServer' : '/'),
                username: trimmedNasUser,
                secret: isFritzUpnp ? '' : nasConn.secret,
              }
            : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Profil konnte nicht angelegt werden.');
        return;
      }
      setNasStatus('online');
      onAuthenticated(data.token, data.user);
    } catch {
      setNasStatus('unreachable');
      setError(
        `Verbindung zum lokalen Heim-NAS (${targetNas || window.location.origin}) fehlgeschlagen. Bitte prüfe NAS-Adresse und Port (:3000).`
      );
    } finally {
      setLoading(false);
    }
  };

  const switchMode = (nextMode: 'login' | 'register') => {
    setMode(nextMode);
    setError(null);
    if (nextMode === 'register') {
      void fetchBootstrap();
    }
  };

  return (
    <div className="min-h-screen bg-[#0B0E14] text-slate-100 flex items-center justify-center p-4 sm:p-6">
      <div
        className={`w-full ${
          mode === 'register' ? 'max-w-5xl' : 'max-w-4xl'
        } grid grid-cols-1 lg:grid-cols-12 border border-slate-800/80 bg-[#121722] rounded-2xl overflow-hidden shadow-2xl transition-all`}
      >
        {/* Linke Brand- & Architektur-Seite */}
        <div
          className={`${
            mode === 'register' ? 'lg:col-span-4' : 'lg:col-span-5'
          } bg-[#0F141E] p-7 sm:p-8 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-slate-800/80`}
        >
          <div>
            <div className="flex items-center gap-4 mb-6">
              <img
                src={MARCENTE_ASSETS.duckMascot}
                alt="EntenCenter Gummi-Ente Maskottchen"
                referrerPolicy="no-referrer"
                className="w-16 h-16 rounded-xl object-cover border border-slate-700/70 shrink-0"
              />
              <div>
                <h1 className="font-display text-2xl font-bold tracking-tight text-white">
                  EntenCenter
                </h1>
                <p className="text-xs text-slate-400 mt-0.5">
                  Android TV · Tablet · Smartphone
                </p>
              </div>
            </div>

            <h2 className="font-display text-xl font-semibold text-slate-100 leading-snug mb-3 text-balance">
              Lokales Heim-NAS direkt in der App anmelden
            </h2>
            <p className="text-sm text-slate-400 leading-relaxed">
              Alle Watch-States, Benutzerkonten, Altersfreigaben und Statistiken liegen direkt und
              geschützt auf deinem lokalen Heim-NAS — die Anmeldung erfolgt erst hier in der App.
            </p>
          </div>

          <div className="mt-8 space-y-3 pt-6 border-t border-slate-800/80">
            <div className="flex items-start gap-3">
              <HardDrive className="w-4 h-4 text-amber-400 mt-0.5 shrink-0" />
              <div className="text-xs text-slate-300 leading-relaxed">
                <span className="font-medium text-white">Privatsphäre &amp; Rollen:</span> Die erste
                angemeldete Person ist automatisch Administrator. Andere Nutzer sehen keine
                fremden Profile.
              </div>
            </div>
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-4 h-4 text-amber-400 mt-0.5 shrink-0" />
              <div className="text-xs text-slate-300 leading-relaxed">
                <span className="font-medium text-white">Lokaler Tresor &amp; Ledger:</span>{' '}
                Zentrale FSK-Steuerung &amp; Write-Ahead-Log auf{' '}
                <code className="font-mono text-amber-300">/mnt/nas/.entencenter/</code>
              </div>
            </div>
          </div>
        </div>

        {/* Rechte Seite: Lokales Heim-NAS + Direkte Anmeldung / Registrierung */}
        <div
          className={`${
            mode === 'register' ? 'lg:col-span-8' : 'lg:col-span-7'
          } p-6 sm:p-8 lg:p-10 flex flex-col justify-center space-y-5`}
        >
          {/* Lokales Heim-NAS Zielauswahl (direkt in der App vor/bei der Anmeldung) */}
          <div className="rounded-xl bg-[#0B0E14] border border-slate-800 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Server className="w-4 h-4 text-amber-400 shrink-0" />
                <span className="text-xs font-semibold text-white">Lokales Heim-NAS</span>
              </div>
              <div className="flex items-center gap-2">
                {nasStatus === 'online' ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Heim-NAS erreichbar
                  </span>
                ) : nasStatus === 'checking' ? (
                  <span className="inline-flex items-center gap-1 text-[11px] text-amber-300">
                    <RefreshCw className="w-3 h-3 animate-spin" />
                    Prüfe Verbindung…
                  </span>
                ) : nasStatus === 'unreachable' ? (
                  <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                    <WifiOff className="w-3 h-3 text-slate-500" />
                    Anmeldung beim Einloggen
                  </span>
                ) : (
                  <span className="text-[11px] text-slate-400">
                    Verbindung beim Anmelden
                  </span>
                )}
              </div>
            </div>

            {!nativeShell && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setUseCustomHomeNas(true);
                    setError(null);
                  }}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                    useCustomHomeNas
                      ? 'bg-amber-400/15 text-amber-300 border border-amber-400/50'
                      : 'bg-[#121722] text-slate-400 border border-slate-800 hover:text-slate-200'
                  }`}
                >
                  Lokales Heim-NAS (IP / Host)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setUseCustomHomeNas(false);
                    setNasBaseUrl('');
                    setError(null);
                    void fetchBootstrap('');
                  }}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                    !useCustomHomeNas
                      ? 'bg-amber-400/15 text-amber-300 border border-amber-400/50'
                      : 'bg-[#121722] text-slate-400 border border-slate-800 hover:text-slate-200'
                  }`}
                >
                  Dieser Server (Standard)
                </button>
              </div>
            )}

            {(useCustomHomeNas || nativeShell) ? (
              <div className="space-y-2.5">
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <Globe className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="login-home-nas-url"
                      type="text"
                      value={homeNasInput}
                      onChange={(e) => {
                        setHomeNasInput(e.target.value);
                        setNasStatus('idle');
                      }}
                      placeholder="http://192.168.178.10:3000"
                      autoComplete="url"
                      aria-label="Lokales Heim-NAS Server-Adresse"
                      className="w-full pl-8 pr-3 py-2 bg-[#121722] border border-slate-800 rounded-lg text-xs sm:text-sm font-mono text-white placeholder-slate-600 focus:outline-none focus:border-amber-400 transition-colors"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleTestHomeNas()}
                    disabled={nasStatus === 'checking'}
                    className="px-3 py-2 rounded-lg bg-[#121722] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 text-amber-400 ${nasStatus === 'checking' ? 'animate-spin' : ''}`}
                    />
                    <span>Verbindung testen</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-500 mr-1">Schnellwahl:</span>
                  {LOCAL_NAS_PRESETS.map((preset) => (
                    <button
                      key={preset.url}
                      type="button"
                      onClick={() => {
                        setHomeNasInput(preset.url);
                        setNasStatus('idle');
                        setError(null);
                      }}
                      title={preset.hint}
                      className="px-2 py-0.5 rounded bg-[#121722] hover:bg-slate-800 border border-slate-800 text-[11px] font-mono text-slate-300 hover:text-amber-300 transition-colors"
                    >
                      {preset.url.replace(/^http:\/\//, '')}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-slate-400">
                Verbunden über aktuellen EntenCenter-Host ({window.location.origin}). Optional oben
                auf eine andere Heim-NAS IP im WLAN umschalten.
              </p>
            )}
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B0E14] border border-slate-800 w-fit">
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`px-3.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                mode === 'login'
                  ? 'bg-amber-400 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Anmelden</span>
            </button>
            <button
              type="button"
              onClick={() => switchMode('register')}
              className={`px-3.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                mode === 'register'
                  ? 'bg-amber-400 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Neues Profil anlegen</span>
            </button>
          </div>

          {bootstrap && !bootstrap.hasAdmin && (
            <div
              role="status"
              className="p-3 rounded-lg bg-amber-400/10 border border-amber-400/40 text-xs text-amber-200 flex items-start gap-2.5"
            >
              <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                Noch kein Administrator eingerichtet: Die erste Person, die sich anmeldet oder ein
                Profil anlegt, erhält automatisch Administrator-Rechte.
              </span>
            </div>
          )}

          {mode === 'login' ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <h3 className="font-display text-xl font-semibold text-white">
                  Am Heim-NAS anmelden
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  Gib deinen Benutzernamen und dein Passwort ein. Fremde Profile bleiben verborgen.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Benutzername
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    autoFocus={!nativeShell}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Benutzernamen eingeben"
                    autoComplete="username"
                    className="w-full pl-10 pr-4 py-2.5 bg-[#0B0E14] border border-slate-800 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400 transition-colors"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Passwort
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="NAS-Passwort eingeben"
                    autoComplete="current-password"
                    className="w-full pl-10 pr-4 py-2.5 bg-[#0B0E14] border border-slate-800 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400 transition-colors"
                  />
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-red-950/50 border border-red-800/70 text-xs text-red-200"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading || fritzLoading}
                className="w-full py-2.5 px-4 bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 font-semibold text-sm rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <span>{loading ? 'Verbinde mit Heim-NAS...' : 'Mit Heim-NAS verbinden'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              {fritzUpnpAvailable && (
                <div className="pt-2">
                  <div className="rounded-xl bg-[#0B0E14] border border-emerald-500/35 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Wifi className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span className="text-xs sm:text-sm font-semibold text-white">
                          FRITZ!Box UPnP / DLNA
                        </span>
                      </div>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 whitespace-nowrap">
                        Ohne extra Anmeldung
                      </span>
                    </div>

                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      Du hast eine FRITZ!Box im Heimnetz? Greife direkt über UPnP/DLNA auf den NVS
                      zu — ohne extra Benutzername oder Passwort.
                    </p>

                    {bootstrap?.fritzDiscovery?.enabled && (
                      <div className="rounded-lg bg-[#121722] border border-slate-800 p-2.5 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <Radar
                              className={`w-3.5 h-3.5 text-emerald-400 ${
                                discoveryScanning ? 'animate-spin' : ''
                              }`}
                            />
                            <span className="text-[11px] font-semibold text-slate-200">
                              Fritzbox UPnP/DLNA-Discovery
                            </span>
                          </div>
                          <button
                            type="button"
                            disabled={discoveryScanning}
                            onClick={() => void runFritzDiscoveryCheck(undefined, false)}
                            className="text-[10px] font-medium text-amber-300 hover:text-amber-200 flex items-center gap-1"
                          >
                            <RefreshCw
                              className={`w-3 h-3 ${discoveryScanning ? 'animate-spin' : ''}`}
                            />
                            <span>{discoveryScanning ? 'Suche...' : 'Netzwerk suchen'}</span>
                          </button>
                        </div>

                        {(discoveryResult || discoveryProbe) ? (
                          <div className="space-y-1 text-[11px]">
                            <p
                              className={
                                discoveryResult?.tokenlessReady || discoveryProbe?.tokenlessEligible
                                  ? 'text-emerald-300'
                                  : 'text-slate-400'
                              }
                            >
                              {discoveryResult?.summary || discoveryProbe?.reason}
                            </p>
                            {(discoveryResult?.devices ?? discoveryProbe?.discoveredDevices ?? []).length > 0 && (
                              <div className="flex flex-wrap gap-1.5 pt-1">
                                {(discoveryResult?.devices ?? discoveryProbe?.discoveredDevices ?? []).map((dev) => (
                                  <button
                                    key={dev.id}
                                    type="button"
                                    onClick={() => setFritzUpnpHost(dev.ip)}
                                    className="px-2 py-0.5 rounded bg-[#0B0E14] border border-emerald-500/40 text-[10px] font-mono text-emerald-200"
                                  >
                                    {dev.friendlyName} ({dev.ip})
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        ) : (
                          <p className="text-[11px] text-slate-400">
                            Automatische Suche nach FRITZ!Box-Geräten im selben Subnetz aktiv.
                          </p>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-1.5">
                      {['fritz.box', '192.168.178.1'].map((presetHost) => (
                        <button
                          key={presetHost}
                          type="button"
                          onClick={() => setFritzUpnpHost(presetHost)}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-mono border transition-colors ${
                            fritzUpnpHost.trim() === presetHost
                              ? 'bg-emerald-500/15 text-emerald-200 border-emerald-500/50'
                              : 'bg-[#121722] text-slate-400 border-slate-800 hover:text-slate-200'
                          }`}
                        >
                          {presetHost}
                        </button>
                      ))}
                      <input
                        type="text"
                        value={fritzUpnpHost}
                        onChange={(e) => setFritzUpnpHost(e.target.value)}
                        placeholder="fritz.box"
                        aria-label="FRITZ!Box Hostname oder IP"
                        className="flex-1 min-w-[130px] px-2.5 py-1 rounded-md bg-[#121722] border border-slate-800 text-[11px] font-mono text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-400"
                      />
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2">
                      {bootstrap?.fritzDiscovery?.enabled && (
                        <button
                          type="button"
                          disabled={loading || fritzLoading}
                          onClick={() => {
                            setError(null);
                            const targetBase = applyHomeNasTarget();
                            void runTokenlessFritzLogin(targetBase, fritzUpnpHost);
                          }}
                          className="flex-1 py-2.5 px-3 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-60 text-slate-950 font-semibold text-xs rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
                        >
                          <Radar className="w-3.5 h-3.5" />
                          <span>
                            {fritzLoading ? 'Prüfe Subnetz...' : 'Tokenlos per Discovery anmelden'}
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={loading || fritzLoading}
                        onClick={() => void handleFritzUpnpAccess()}
                        className="flex-1 py-2.5 px-3 bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-60 text-emerald-200 border border-emerald-500/45 font-semibold text-xs rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        <Wifi className="w-3.5 h-3.5 text-emerald-300" />
                        <span>
                          {fritzLoading
                            ? 'Verbinde via FRITZ!Box...'
                            : 'Ohne extra Anmeldung zugreifen'}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </form>
          ) : (
            <form onSubmit={handleRegister} className="space-y-5">
              <div>
                <h3 className="font-display text-xl font-semibold text-white">
                  Neues NAS-Profil anlegen
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  {isFirstUser || (bootstrap && !bootstrap.hasAdmin)
                    ? 'Dieses erste Konto wird automatisch als Administrator angelegt.'
                    : 'Konto und optionale NAS-Anmeldedaten werden zentral und geschützt auf dem Heim-NAS gespeichert.'}
                </p>
              </div>

              {/* Teil 1: EntenCenter-Profil */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Benutzername
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      autoFocus
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="z. B. wohnzimmer"
                      autoComplete="username"
                      className="w-full pl-9 pr-3 py-2.5 bg-[#0B0E14] border border-slate-800 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Anzeigename (optional)
                  </label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="z. B. Wohnzimmer TV"
                    className="w-full px-3.5 py-2.5 bg-[#0B0E14] border border-slate-800 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Passwort (mind. 4 Zeichen)
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      minLength={4}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Passwort festlegen"
                      autoComplete="new-password"
                      className="w-full pl-9 pr-3 py-2.5 bg-[#0B0E14] border border-slate-800 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                    />
                  </div>
                </div>
              </div>

              {/* Teil 2: NAS-Anmeldedaten & unterstützte Anmeldewege */}
              <div className="rounded-xl bg-[#0B0E14]/80 border border-slate-800 p-4 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <KeyRound className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <h4 className="text-xs sm:text-sm font-semibold text-white">
                        NAS-Anmeldedaten gleichzeitig hinterlegen
                      </h4>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {isFirstUser
                          ? 'Erstbenutzer: Alle verfügbaren NAS-Anmeldewege stehen dir zur Auswahl.'
                          : `Vom Administrator freigegebene Anmeldewege (${availableProtocols.length} unterstützt) — optional jetzt oder später im Profil.`}
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-slate-800/90 text-slate-300 border border-slate-700/80 whitespace-nowrap">
                    AES-256-GCM Vault
                  </span>
                </div>

                {/* Auswahl des Anmeldewegs */}
                <div className="space-y-1.5">
                  <span className="text-[11px] font-medium text-slate-300 block">
                    Anmeldeweg / NAS-Protokoll
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                    {availableProtocols.map((proto) => {
                      const selected = nasConn.protocol === proto.id;
                      return (
                        <button
                          key={proto.id}
                          type="button"
                          onClick={() => handleSelectNasProtocol(proto.id)}
                          aria-pressed={selected}
                          className={`text-left p-2.5 rounded-lg border transition-colors flex flex-col justify-between gap-1 ${
                            selected
                              ? 'bg-amber-400/10 border-amber-400/75 text-white'
                              : 'bg-[#121722] border-slate-800 text-slate-300 hover:border-slate-700'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-white">{proto.label}</span>
                            <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                              :{proto.defaultPort}
                            </span>
                          </div>
                          <p className="text-[10px] text-slate-400 leading-snug line-clamp-2">
                            {proto.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* NAS Host, Port, Pfad & Zugangsdaten */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="reg-nas-host"
                      className="text-[11px] font-medium text-slate-300 flex items-center gap-1.5 mb-1"
                    >
                      <Globe className="w-3.5 h-3.5 text-amber-400" />
                      <span>
                        {nasConn.protocol === 'webdav' || nasConn.protocol === 'api_token'
                          ? 'NAS-Server-URL / Host'
                          : 'NAS Host / IP-Adresse'}
                      </span>
                    </label>
                    <input
                      id="reg-nas-host"
                      type="text"
                      value={nasConn.host}
                      onChange={(e) => setNasConn({ ...nasConn, host: e.target.value })}
                      placeholder={
                        nasConn.protocol === 'fritz_upnp'
                          ? 'fritz.box oder 192.168.178.1'
                          : nasConn.protocol === 'webdav'
                            ? 'https://nas.mein-netz.de'
                            : nasConn.protocol === 'api_token'
                              ? 'https://192.168.178.50'
                              : '192.168.178.50 oder entencenter-nas.local'
                      }
                      autoComplete="off"
                      className="w-full px-3 py-2 rounded-lg bg-[#121722] border border-slate-800 text-xs sm:text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-amber-400"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label
                        htmlFor="reg-nas-port"
                        className="text-[11px] font-medium text-slate-300 block mb-1"
                      >
                        Port
                      </label>
                      <input
                        id="reg-nas-port"
                        type="text"
                        value={nasConn.port}
                        onChange={(e) => setNasConn({ ...nasConn, port: e.target.value })}
                        placeholder="445"
                        className="w-full px-3 py-2 rounded-lg bg-[#121722] border border-slate-800 text-xs sm:text-sm font-mono text-white placeholder:text-slate-600 focus:outline-none focus:border-amber-400 tabular-nums"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="reg-nas-path"
                        className="text-[11px] font-medium text-slate-300 block mb-1"
                      >
                        {nasConn.protocol === 'smb'
                          ? 'Freigabe (Share)'
                          : nasConn.protocol === 'nfs'
                            ? 'Export-Pfad'
                            : 'Medien-Pfad'}
                      </label>
                      <input
                        id="reg-nas-path"
                        type="text"
                        value={nasConn.shareOrPath}
                        onChange={(e) => setNasConn({ ...nasConn, shareOrPath: e.target.value })}
                        placeholder="/Medien"
                        className="w-full px-3 py-2 rounded-lg bg-[#121722] border border-slate-800 text-xs sm:text-sm font-mono text-white placeholder:text-slate-600 focus:outline-none focus:border-amber-400"
                      />
                    </div>
                  </div>

                  {/* Protokoll-spezifische Optionen */}
                  {nasConn.protocol === 'smb' && (
                    <div className="sm:col-span-2">
                      <label
                        htmlFor="reg-nas-domain"
                        className="text-[11px] font-medium text-slate-300 block mb-1"
                      >
                        Arbeitsgruppe / Domäne
                      </label>
                      <input
                        id="reg-nas-domain"
                        type="text"
                        value={nasConn.domainOrWorkgroup ?? 'WORKGROUP'}
                        onChange={(e) =>
                          setNasConn({ ...nasConn, domainOrWorkgroup: e.target.value })
                        }
                        placeholder="WORKGROUP"
                        className="w-full px-3 py-2 rounded-lg bg-[#121722] border border-slate-800 text-xs sm:text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-amber-400"
                      />
                    </div>
                  )}

                  {nasConn.protocol === 'nfs' && (
                    <>
                      <div>
                        <label
                          htmlFor="reg-nas-nfs-ver"
                          className="text-[11px] font-medium text-slate-300 block mb-1"
                        >
                          NFS-Version
                        </label>
                        <select
                          id="reg-nas-nfs-ver"
                          value={nasConn.nfsVersion ?? 'NFSv4.1'}
                          onChange={(e) =>
                            setNasConn({
                              ...nasConn,
                              nfsVersion: e.target.value as NasRegistrationConnectionPayload['nfsVersion'],
                            })
                          }
                          className="w-full px-3 py-2 rounded-lg bg-[#121722] border border-slate-800 text-xs sm:text-sm text-white focus:outline-none focus:border-amber-400"
                        >
                          <option value="NFSv4.1">NFSv4.1 (Empfohlen)</option>
                          <option value="NFSv4">NFSv4</option>
                          <option value="NFSv3">NFSv3</option>
                        </select>
                      </div>
                      <div>
                        <label
                          htmlFor="reg-nas-nfs-auth"
                          className="text-[11px] font-medium text-slate-300 block mb-1"
                        >
                          NFS-Authentifizierung
                        </label>
                        <select
                          id="reg-nas-nfs-auth"
                          value={nasConn.nfsAuthMode ?? 'AUTH_SYS'}
                          onChange={(e) =>
                            setNasConn({
                              ...nasConn,
                              nfsAuthMode: e.target.value as NasRegistrationConnectionPayload['nfsAuthMode'],
                            })
                          }
                          className="w-full px-3 py-2 rounded-lg bg-[#121722] border border-slate-800 text-xs sm:text-sm text-white focus:outline-none focus:border-amber-400"
                        >
                          <option value="AUTH_SYS">AUTH_SYS (UID/GID im LAN)</option>
                          <option value="Kerberos (krb5p)">Kerberos (krb5p verschlüsselt)</option>
                        </select>
                      </div>
                    </>
                  )}

                  {nasConn.protocol === 'webdav' && (
                    <div className="sm:col-span-2">
                      <label className="flex items-center gap-2.5 px-3 py-2 rounded-lg bg-[#121722] border border-slate-800 text-xs text-slate-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={nasConn.useTls ?? true}
                          onChange={(e) => setNasConn({ ...nasConn, useTls: e.target.checked })}
                          className="accent-amber-400 rounded"
                        />
                        <span>HTTPS / TLS-Zertifikat für WebDAV erzwingen</span>
                      </label>
                    </div>
                  )}

                  {nasConn.protocol === 'sftp' && (
                    <div className="sm:col-span-2">
                      <label
                        htmlFor="reg-nas-sftp-mode"
                        className="text-[11px] font-medium text-slate-300 block mb-1"
                      >
                        SFTP-Anmeldeart
                      </label>
                      <select
                        id="reg-nas-sftp-mode"
                        value={nasConn.sftpAuthMode ?? 'password'}
                        onChange={(e) =>
                          setNasConn({
                            ...nasConn,
                            sftpAuthMode: e.target.value as NasRegistrationConnectionPayload['sftpAuthMode'],
                          })
                        }
                        className="w-full px-3 py-2 rounded-lg bg-[#121722] border border-slate-800 text-xs sm:text-sm text-white focus:outline-none focus:border-amber-400"
                      >
                        <option value="password">Benutzername &amp; Passwort</option>
                        <option value="ssh_key">SSH-Schlüssel (Ed25519 / RSA)</option>
                      </select>
                    </div>
                  )}

                  {nasConn.protocol === 'ftps' && (
                    <div className="sm:col-span-2">
                      <label
                        htmlFor="reg-nas-ftps-mode"
                        className="text-[11px] font-medium text-slate-300 block mb-1"
                      >
                        FTPS-Verschlüsselung
                      </label>
                      <select
                        id="reg-nas-ftps-mode"
                        value={nasConn.ftpsTlsMode ?? 'explicit'}
                        onChange={(e) =>
                          setNasConn({
                            ...nasConn,
                            ftpsTlsMode: e.target.value as NasRegistrationConnectionPayload['ftpsTlsMode'],
                          })
                        }
                        className="w-full px-3 py-2 rounded-lg bg-[#121722] border border-slate-800 text-xs sm:text-sm text-white focus:outline-none focus:border-amber-400"
                      >
                        <option value="explicit">Explizites TLS (FTPES · Port 21)</option>
                        <option value="implicit">Implizites TLS (FTPS · Port 990)</option>
                      </select>
                    </div>
                  )}

                  {nasConn.protocol === 'api_token' && (
                    <div className="sm:col-span-2">
                      <label
                        htmlFor="reg-nas-api-vendor"
                        className="text-[11px] font-medium text-slate-300 block mb-1"
                      >
                        NAS-Betriebssystem
                      </label>
                      <select
                        id="reg-nas-api-vendor"
                        value={nasConn.apiVendor ?? 'Synology DSM'}
                        onChange={(e) =>
                          setNasConn({
                            ...nasConn,
                            apiVendor: e.target.value as NasRegistrationConnectionPayload['apiVendor'],
                          })
                        }
                        className="w-full px-3 py-2 rounded-lg bg-[#121722] border border-slate-800 text-xs sm:text-sm text-white focus:outline-none focus:border-amber-400"
                      >
                        <option value="Synology DSM">Synology DSM</option>
                        <option value="QNAP QTS">QNAP QTS / QuTS hero</option>
                        <option value="TrueNAS Scale">TrueNAS Scale / Core</option>
                        <option value="Unraid">Unraid OS</option>
                        <option value="OpenMediaVault">OpenMediaVault</option>
                      </select>
                    </div>
                  )}

                  {nasConn.protocol === 'fritz_upnp' ? (
                    <div className="sm:col-span-2 rounded-lg bg-emerald-500/10 border border-emerald-500/35 p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Wifi className="w-4 h-4 text-emerald-400 shrink-0" />
                          <span className="text-xs font-semibold text-white">
                            FRITZ!Box UPnP / DLNA · Keine extra Anmeldung nötig
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {['fritz.box', '192.168.178.1'].map((presetHost) => (
                            <button
                              key={presetHost}
                              type="button"
                              onClick={() => setNasConn({ ...nasConn, host: presetHost })}
                              className={`px-2 py-0.5 rounded text-[10px] font-mono border transition-colors ${
                                nasConn.host.trim() === presetHost
                                  ? 'bg-emerald-500/20 text-emerald-200 border-emerald-500/50'
                                  : 'bg-[#121722] text-slate-400 border-slate-800 hover:text-slate-200'
                              }`}
                            >
                              {presetHost}
                            </button>
                          ))}
                        </div>
                      </div>
                      <p className="text-[11px] text-slate-300 leading-relaxed">
                        Im Heimnetz einer FRITZ!Box werden für den UPnP/DLNA-Mediaserver keine extra
                        NAS-Anmeldedaten benötigt. Du kannst das Profil oben speichern oder direkt
                        auf den NVS zugreifen:
                      </p>
                      <button
                        type="button"
                        disabled={loading || fritzLoading}
                        onClick={() => void handleFritzUpnpAccess(nasConn.host || 'fritz.box')}
                        className="px-3.5 py-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/45 text-xs font-semibold text-emerald-200 flex items-center gap-2 transition-colors whitespace-nowrap"
                      >
                        <Wifi className="w-3.5 h-3.5 text-emerald-300" />
                        <span>
                          {fritzLoading
                            ? 'Verbinde via FRITZ!Box UPnP/DLNA...'
                            : 'Direkt ohne extra Anmeldung auf NVS zugreifen'}
                        </span>
                      </button>
                    </div>
                  ) : (
                    <>
                      <div>
                        <label
                          htmlFor="reg-nas-user"
                          className="text-[11px] font-medium text-slate-300 block mb-1"
                        >
                          {nasConn.protocol === 'api_token'
                            ? 'NAS-Benutzer / Client-ID'
                            : nasConn.protocol === 'nfs' && nasConn.nfsAuthMode === 'AUTH_SYS'
                              ? 'Benutzer / UID:GID (optional bei AUTH_SYS)'
                              : 'NAS-Benutzername'}
                        </label>
                        <input
                          id="reg-nas-user"
                          type="text"
                          value={nasConn.username}
                          onChange={(e) => setNasConn({ ...nasConn, username: e.target.value })}
                          placeholder={
                            nasConn.protocol === 'nfs' && nasConn.nfsAuthMode === 'AUTH_SYS'
                              ? '1000:1000'
                              : 'z. B. entencenter_nas'
                          }
                          autoComplete="off"
                          className="w-full px-3 py-2 rounded-lg bg-[#121722] border border-slate-800 text-xs sm:text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-amber-400"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="reg-nas-secret"
                          className="text-[11px] font-medium text-slate-300 block mb-1"
                        >
                          {nasConn.protocol === 'api_token'
                            ? 'API-Token / App-Schlüssel'
                            : nasConn.protocol === 'sftp' && nasConn.sftpAuthMode === 'ssh_key'
                              ? 'SSH-Private-Key / Passphrase'
                              : 'NAS-Passwort'}
                        </label>
                        <div className="relative">
                          <input
                            id="reg-nas-secret"
                            type={showNasSecret ? 'text' : 'password'}
                            value={nasConn.secret ?? ''}
                            onChange={(e) => setNasConn({ ...nasConn, secret: e.target.value })}
                            placeholder="NAS-Passwort oder Token"
                            autoComplete="new-password"
                            className="w-full px-3 py-2 pr-9 rounded-lg bg-[#121722] border border-slate-800 text-xs sm:text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-amber-400"
                          />
                          <button
                            type="button"
                            onClick={() => setShowNasSecret((s) => !s)}
                            aria-label={showNasSecret ? 'Passwort verbergen' : 'Passwort anzeigen'}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                          >
                            {showNasSecret ? (
                              <EyeOff className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-red-950/50 border border-red-800/70 text-xs text-red-200"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 font-semibold text-sm rounded-lg transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <span>{loading ? 'Speichere auf NAS...' : 'Profil anlegen & anmelden'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
