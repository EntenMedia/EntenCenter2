import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  Globe,
  HardDrive,
  Network,
  Radar,
  RefreshCw,
  Save,
  Shield,
  ShieldCheck,
  Trash2,
  Upload,
  Wifi,
} from 'lucide-react';
import {
  AdminNetworkConfig,
  AdminNetworkConfigResponse,
  AdminNetworkConfigTestResult,
  DiscoveredNasDevice,
  NasSecurityCertificateInfo,
  NetworkProfileMode,
  RemoteNasTransportType,
} from '../types/marcente';
import {
  discoverLocalNasDevices,
  getEffectiveNasOrigin,
  getNasBaseUrl,
  isMixedContentBlocked,
  normalizeNasBaseUrl,
  resolveNasUrl,
  setNasBaseUrl,
  syncSharedNasCertificate,
} from '../lib/nasClient';

interface AdminNetworkConfigSectionProps {
  token: string;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}

const REMOTE_TRANSPORT_OPTIONS: Array<{
  id: RemoteNasTransportType;
  label: string;
  placeholder: string;
  hint: string;
}> = [
  {
    id: 'wan_dyndns',
    label: 'WAN / DynDNS / MyFRITZ',
    placeholder: 'https://mein-nas.myfritz.net:3000',
    hint: 'Öffentliche Domain oder DynDNS mit Router-Portweiterleitung.',
  },
  {
    id: 'vpn',
    label: 'VPN (WireGuard / Tailscale)',
    placeholder: 'http://100.64.0.10:3000',
    hint: 'Verschlüsselter VPN-Tunnel über WireGuard, Tailscale oder FRITZ!VPN.',
  },
  {
    id: 'reverse_proxy',
    label: 'Reverse Proxy (HTTPS)',
    placeholder: 'https://nas.meinedomain.de/entencenter',
    hint: 'NGINX, Caddy oder Synology Reverse Proxy inkl. optionalem Unterpfad.',
  },
];

export const AdminNetworkConfigSection: React.FC<AdminNetworkConfigSectionProps> = ({
  token,
  collapsed,
  onToggleCollapse,
}) => {
  const [internalCollapsed, setInternalCollapsed] = useState(false);
  const isCollapsed = collapsed ?? internalCollapsed;
  const handleToggleCollapse = () => {
    if (onToggleCollapse) {
      onToggleCollapse();
    } else {
      setInternalCollapsed((prev) => !prev);
    }
  };
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testingMode, setTestingMode] = useState<NetworkProfileMode | null>(null);
  const [applyingDevice, setApplyingDevice] = useState(false);
  const [scanningLan, setScanningLan] = useState(false);

  const [savedConfig, setSavedConfig] = useState<AdminNetworkConfig | null>(null);
  const [activeModeDraft, setActiveModeDraft] = useState<NetworkProfileMode>('lan');
  const [lanAddressDraft, setLanAddressDraft] = useState('');
  const [remoteAddressDraft, setRemoteAddressDraft] = useState('');
  const [remoteTransportDraft, setRemoteTransportDraft] =
    useState<RemoteNasTransportType>('wan_dyndns');
  const [autoFallbackDraft, setAutoFallbackDraft] = useState(true);

  const [detectedLanUrls, setDetectedLanUrls] = useState<string[]>([]);
  const [localSubnets, setLocalSubnets] = useState<string[]>([]);
  const [clientIp, setClientIp] = useState<string>('');
  const [discoveredLanServers, setDiscoveredLanServers] = useState<DiscoveredNasDevice[]>([]);
  const [deviceBaseUrl, setDeviceBaseUrl] = useState<string>(() => getNasBaseUrl());

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<AdminNetworkConfigTestResult | null>(null);
  const [mixedContentDirectUrl, setMixedContentDirectUrl] = useState<string | null>(null);

  // Gemeinsames NAS-Sicherheitszertifikat (gilt für alle Nutzer dieses NAS)
  const [securityCertificate, setSecurityCertificate] =
    useState<NasSecurityCertificateInfo | null>(null);
  const [certUploading, setCertUploading] = useState(false);
  const [certDeleting, setCertDeleting] = useState(false);
  const [certLabelDraft, setCertLabelDraft] = useState('');
  const [certShowPaste, setCertShowPaste] = useState(false);
  const [certPemPasteDraft, setCertPemPasteDraft] = useState('');

  const applyResponseToState = useCallback((data: AdminNetworkConfigResponse) => {
    setSavedConfig(data.config);
    setSecurityCertificate(data.securityCertificate ?? null);
    syncSharedNasCertificate(data.securityCertificate ?? null);
    setActiveModeDraft(data.config.activeMode);
    setLanAddressDraft(data.config.lanAddress);
    setRemoteAddressDraft(data.config.remoteAddress);
    setRemoteTransportDraft(data.config.remoteTransport);
    setAutoFallbackDraft(data.config.autoFallbackToRemote);
    setDetectedLanUrls(data.detectedLanUrls ?? []);
    setLocalSubnets(data.localSubnets ?? []);
    setClientIp(data.clientIp ?? '');
  }, []);

  const loadNetworkConfig = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/nas/admin/network-config', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as AdminNetworkConfigResponse & { error?: string };
      if (!res.ok || !data.config) {
        setError(data.error || 'Netzwerk-Konfiguration konnte nicht vom NAS geladen werden.');
        return;
      }
      applyResponseToState(data);
    } catch {
      setError('Verbindung zum NAS beim Laden der Netzwerk-Konfiguration fehlgeschlagen.');
    } finally {
      setLoading(false);
    }
  }, [applyResponseToState, token]);

  useEffect(() => {
    void loadNetworkConfig();
  }, [loadNetworkConfig]);

  const isDirty = Boolean(
    savedConfig &&
      (activeModeDraft !== savedConfig.activeMode ||
        lanAddressDraft.trim() !== savedConfig.lanAddress ||
        remoteAddressDraft.trim() !== savedConfig.remoteAddress ||
        remoteTransportDraft !== savedConfig.remoteTransport ||
        autoFallbackDraft !== savedConfig.autoFallbackToRemote)
  );

  const saveNetworkConfig = async (
    overrideMode?: NetworkProfileMode
  ): Promise<AdminNetworkConfig | null> => {
    const targetMode = overrideMode ?? activeModeDraft;
    setSaving(true);
    setError(null);
    setNotice(null);
    setMixedContentDirectUrl(null);
    try {
      const res = await fetch('/api/nas/admin/network-config', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          activeMode: targetMode,
          lanAddress: lanAddressDraft.trim(),
          remoteAddress: remoteAddressDraft.trim(),
          remoteTransport: remoteTransportDraft,
          autoFallbackToRemote: autoFallbackDraft,
        }),
      });
      const data = (await res.json()) as AdminNetworkConfigResponse & { error?: string };
      if (!res.ok || !data.config) {
        setError(data.error || 'Netzwerk-Konfiguration konnte nicht gespeichert werden.');
        return null;
      }
      applyResponseToState(data);
      setNotice(
        data.config.activeMode === 'remote'
          ? `Netzwerk-Konfiguration gespeichert. Aktives Profil: Remote-NAS (${data.config.remoteAddress || 'WAN/VPN'}).`
          : `Netzwerk-Konfiguration gespeichert. Aktives Profil: Lokal LAN (${data.config.lanAddress || 'Standard-Heimnetz'}).`
      );
      return data.config;
    } catch {
      setError('Verbindung zum NAS beim Speichern fehlgeschlagen.');
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleTestEndpoint = async (modeToTest: NetworkProfileMode) => {
    const addressToTest =
      modeToTest === 'remote' ? remoteAddressDraft.trim() : lanAddressDraft.trim();
    setTestingMode(modeToTest);
    setError(null);
    setNotice(null);
    setTestResult(null);
    setMixedContentDirectUrl(null);
    try {
      const res = await fetch('/api/nas/admin/network-config/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          mode: modeToTest,
          address: addressToTest,
          remoteTransport: remoteTransportDraft,
        }),
      });
      const data = (await res.json()) as AdminNetworkConfigTestResult;
      setTestResult(data);
      if (!res.ok || !data.ok) {
        setError(data.error || 'Erreichbarkeitsprüfung fehlgeschlagen.');
      }
    } catch {
      setError('Netzwerktest konnte nicht ausgeführt werden.');
    } finally {
      setTestingMode(null);
    }
  };

  const handleApplyToCurrentDevice = async (modeToApply: NetworkProfileMode) => {
    const rawTarget =
      modeToApply === 'remote' ? remoteAddressDraft.trim() : lanAddressDraft.trim();
    const normalized = normalizeNasBaseUrl(rawTarget);

    setError(null);
    setNotice(null);
    setMixedContentDirectUrl(null);

    if (!normalized) {
      setError(
        modeToApply === 'remote'
          ? 'Bitte gib zuerst eine gültige Remote-NAS-Adresse (WAN/VPN) ein.'
          : 'Bitte gib zuerst eine gültige lokale LAN-Adresse ein.'
      );
      return;
    }

    if (isMixedContentBlocked(normalized)) {
      setMixedContentDirectUrl(normalized);
      setError(
        `Dein Browser blockiert direkte http://-Verbindungen (${normalized}) von einer HTTPS-Seite aus. Öffne die Adresse direkt im neuen Tab oder wechsle in der Android-App.`
      );
      return;
    }

    setApplyingDevice(true);
    try {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 5000);
      const probeRes = await fetch(`${normalized}/api/nas/auth/bootstrap`, {
        signal: controller.signal,
      }).finally(() => window.clearTimeout(timeoutId));

      if (!probeRes.ok) {
        setError(
          `Dieses Gerät konnte ${normalized} nicht erreichen (HTTP ${probeRes.status}). Die gespeicherte Server-Verbindung dieses Geräts wurde sicherheitshalber nicht umgestellt.`
        );
        return;
      }
      const probeJson = (await probeRes.json().catch(() => null)) as {
        hasUsers?: unknown;
      } | null;
      if (typeof probeJson?.hasUsers !== 'boolean') {
        setError(
          `Unter ${normalized} antwortet kein gültiges EntenCenter-NAS-Backend.`
        );
        return;
      }

      const applied = setNasBaseUrl(normalized);
      setDeviceBaseUrl(applied);
      setActiveModeDraft(modeToApply);
      await saveNetworkConfig(modeToApply);
      setNotice(
        `Dieses Gerät nutzt ab sofort den ${modeToApply === 'remote' ? 'Remote-NAS (WAN/VPN)' : 'lokalen LAN'}-Endpunkt ${applied}.`
      );
    } catch {
      setError(
        `Dieses Gerät konnte ${normalized} direkt nicht erreichen. Prüfe WLAN/VPN bzw. Port-Freigabe, bevor du die Geräte-Verbindung umschaltest.`
      );
    } finally {
      setApplyingDevice(false);
    }
  };

  const handleResetDeviceTarget = () => {
    setNasBaseUrl('');
    setDeviceBaseUrl('');
    setMixedContentDirectUrl(null);
    setNotice('Geräte-Override zurückgesetzt. Die App nutzt wieder den Standard-Ursprung.');
  };

  const handleScanLanServers = async () => {
    setScanningLan(true);
    setError(null);
    try {
      const res = await discoverLocalNasDevices({ includeSubnetProbe: true });
      const servers = res.devices.filter((d) => d.isEntenCenterServer && d.baseUrl);
      setDiscoveredLanServers(servers);
      if (servers.length === 1 && servers[0].baseUrl && !lanAddressDraft.trim()) {
        setLanAddressDraft(servers[0].baseUrl);
      }
    } catch {
      setError('mDNS-/Heimnetz-Suche konnte nicht ausgeführt werden.');
    } finally {
      setScanningLan(false);
    }
  };

  const uploadCertificatePayload = async (fileName: string, content: string) => {
    setCertUploading(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/nas/admin/network-config/certificate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          fileName,
          content,
          label: certLabelDraft.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        certificate?: NasSecurityCertificateInfo;
        error?: string;
      };
      if (!res.ok || !data.certificate) {
        setError(data.error || 'Sicherheitszertifikat konnte nicht hochgeladen werden.');
        return;
      }
      setSecurityCertificate(data.certificate);
      syncSharedNasCertificate(data.certificate);
      setCertLabelDraft('');
      setCertPemPasteDraft('');
      setCertShowPaste(false);
      setNotice(
        `Sicherheitszertifikat "${data.certificate.label}" gespeichert. Es gilt ab sofort für alle Nutzer, die auf dieses NAS zugreifen.`
      );
    } catch {
      setError('Verbindung zum NAS beim Hochladen des Sicherheitszertifikats fehlgeschlagen.');
    } finally {
      setCertUploading(false);
    }
  };

  const handleCertificateFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 512 * 1024) {
      setError('Die Zertifikatsdatei darf maximal 512 KB groß sein.');
      return;
    }
    try {
      const buf = await file.arrayBuffer();
      const textCandidate = new TextDecoder('utf-8', { fatal: false }).decode(buf);
      const isPemText = textCandidate.includes('-----BEGIN CERTIFICATE-----');
      let contentToSend = textCandidate;
      if (!isPemText) {
        const bytes = new Uint8Array(buf);
        let binary = '';
        for (let i = 0; i < bytes.length; i += 1) {
          binary += String.fromCharCode(bytes[i]);
        }
        contentToSend = window.btoa(binary);
      }
      await uploadCertificatePayload(file.name, contentToSend);
    } catch {
      setError('Zertifikatsdatei konnte im Browser nicht gelesen werden.');
    }
  };

  const handleDeleteCertificate = async () => {
    setCertDeleting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/nas/admin/network-config/certificate', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        setError(errData.error || 'Sicherheitszertifikat konnte nicht entfernt werden.');
        return;
      }
      setSecurityCertificate(null);
      syncSharedNasCertificate(null);
      setNotice('Gemeinsames NAS-Sicherheitszertifikat entfernt.');
    } catch {
      setError('Verbindung zum NAS beim Entfernen des Sicherheitszertifikats fehlgeschlagen.');
    } finally {
      setCertDeleting(false);
    }
  };

  const selectedTransportMeta =
    REMOTE_TRANSPORT_OPTIONS.find((opt) => opt.id === remoteTransportDraft) ??
    REMOTE_TRANSPORT_OPTIONS[0];

  return (
    <section
      aria-labelledby="admin-network-config-heading"
      className="bg-[#121722] border border-slate-800/80 rounded-2xl overflow-hidden"
    >
      <button
        type="button"
        aria-expanded={!isCollapsed}
        onClick={handleToggleCollapse}
        className={`w-full px-6 py-5 flex flex-wrap items-center justify-between gap-4 text-left hover:bg-slate-800/30 transition-colors ${
          !isCollapsed ? 'border-b border-slate-800/80' : ''
        }`}
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <span className="w-10 h-10 rounded-xl bg-[#0B0E14] border border-slate-800 text-amber-400 flex items-center justify-center shrink-0">
            <Network className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <h3
              id="admin-network-config-heading"
              className="font-display text-base font-semibold text-white"
            >
              Netzwerk-Konfiguration (LAN &amp; Remote-NAS)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Wechsle zwischen lokalem Heimnetz (LAN) und externer Remote-NAS-Adresse (WAN/VPN) und
              speichere beide Profile dauerhaft im NAS-Tresor.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <span
            className={`text-xs font-semibold px-3 py-1 rounded-lg border whitespace-nowrap flex items-center gap-1.5 ${
              activeModeDraft === 'remote'
                ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
            }`}
          >
            {activeModeDraft === 'remote' ? (
              <>
                <Globe className="w-3.5 h-3.5" />
                <span>Aktiv: Remote-NAS (WAN/VPN)</span>
              </>
            ) : (
              <>
                <Wifi className="w-3.5 h-3.5" />
                <span>Aktiv: Lokal (LAN)</span>
              </>
            )}
          </span>
          <span className="p-1.5 rounded-lg bg-[#0B0E14] border border-slate-800 text-slate-300">
            {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </span>
        </div>
      </button>

      {!isCollapsed && (
      <div className="p-6 space-y-5">
        {loading ? (
          <div className="py-6 text-center text-xs text-slate-400">
            Lade Netzwerk-Konfiguration vom NAS...
          </div>
        ) : (
          <>
            {/* Profil-Umschalter: Lokal (LAN) vs. Remote-NAS (WAN/VPN) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setActiveModeDraft('lan');
                  setError(null);
                  setNotice(null);
                }}
                aria-pressed={activeModeDraft === 'lan'}
                className={`p-4 rounded-xl border text-left transition-colors flex flex-col justify-between gap-2.5 ${
                  activeModeDraft === 'lan'
                    ? 'bg-emerald-500/10 border-emerald-500/60'
                    : 'bg-[#0B0E14] border-slate-800/80 hover:border-slate-700'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${
                        activeModeDraft === 'lan'
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                          : 'bg-[#121722] border-slate-800 text-slate-400'
                      }`}
                    >
                      <Wifi className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-semibold text-white">
                        Lokales Netzwerk (LAN)
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Direkte Verbindung im Heim-WLAN / LAN
                      </p>
                    </div>
                  </div>
                  <span
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded border whitespace-nowrap ${
                      activeModeDraft === 'lan'
                        ? 'bg-emerald-400 text-slate-950 border-emerald-400'
                        : 'bg-slate-900 text-slate-400 border-slate-700'
                    }`}
                  >
                    {activeModeDraft === 'lan' ? 'Ausgewählt' : 'Wechseln'}
                  </span>
                </div>
                <p className="text-[11px] font-mono text-slate-300 truncate">
                  {lanAddressDraft.trim() || 'Noch keine LAN-Adresse hinterlegt'}
                </p>
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setActiveModeDraft('remote');
                  setError(null);
                  setNotice(null);
                }}
                aria-pressed={activeModeDraft === 'remote'}
                className={`p-4 rounded-xl border text-left transition-colors flex flex-col justify-between gap-2.5 ${
                  activeModeDraft === 'remote'
                    ? 'bg-sky-500/10 border-sky-500/60'
                    : 'bg-[#0B0E14] border-slate-800/80 hover:border-slate-700'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${
                        activeModeDraft === 'remote'
                          ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                          : 'bg-[#121722] border-slate-800 text-slate-400'
                      }`}
                    >
                      <Globe className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-semibold text-white">
                        Remote-NAS (WAN / VPN)
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Fernzugriff via DynDNS, HTTPS-Proxy oder VPN
                      </p>
                    </div>
                  </div>
                  <span
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded border whitespace-nowrap ${
                      activeModeDraft === 'remote'
                        ? 'bg-sky-400 text-slate-950 border-sky-400'
                        : 'bg-slate-900 text-slate-400 border-slate-700'
                    }`}
                  >
                    {activeModeDraft === 'remote' ? 'Ausgewählt' : 'Wechseln'}
                  </span>
                </div>
                <p className="text-[11px] font-mono text-slate-300 truncate">
                  {remoteAddressDraft.trim() || 'Noch keine Remote-Adresse hinterlegt'}
                </p>
              </button>
            </div>

            {/* Adressfelder: LAN und Remote */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Lokale LAN-Adresse */}
              <div className="rounded-xl bg-[#0B0E14] border border-slate-800 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="admin-net-lan-url"
                    className="text-xs font-semibold text-white flex items-center gap-2"
                  >
                    <Wifi className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Lokale NAS-Adresse (LAN)</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => void handleScanLanServers()}
                    disabled={scanningLan}
                    className="text-[11px] px-2.5 py-1 rounded bg-[#121722] hover:bg-slate-800 border border-slate-700 text-emerald-300 flex items-center gap-1 transition-colors"
                  >
                    <Radar className={`w-3 h-3 ${scanningLan ? 'animate-spin' : ''}`} />
                    <span>{scanningLan ? 'Suche...' : 'mDNS suchen'}</span>
                  </button>
                </div>

                <input
                  id="admin-net-lan-url"
                  type="text"
                  value={lanAddressDraft}
                  onChange={(e) => {
                    setLanAddressDraft(e.target.value);
                    setError(null);
                  }}
                  placeholder="http://192.168.178.50:3000 oder http://entencenter.local:3000"
                  className="w-full px-3 py-2 bg-[#121722] border border-slate-800 rounded-lg text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-emerald-400 transition-colors"
                />

                {(detectedLanUrls.length > 0 || discoveredLanServers.length > 0) && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] text-slate-500">Erkannt:</span>
                    {detectedLanUrls.map((url) => (
                      <button
                        key={url}
                        type="button"
                        onClick={() => setLanAddressDraft(url)}
                        className="px-2 py-0.5 rounded bg-[#121722] hover:bg-slate-800 border border-slate-700 text-[10px] font-mono text-emerald-300 transition-colors"
                      >
                        {url}
                      </button>
                    ))}
                    {discoveredLanServers.map(
                      (dev) =>
                        dev.baseUrl &&
                        !detectedLanUrls.includes(dev.baseUrl) && (
                          <button
                            key={dev.id}
                            type="button"
                            onClick={() => setLanAddressDraft(dev.baseUrl || '')}
                            className="px-2 py-0.5 rounded bg-[#121722] hover:bg-slate-800 border border-slate-700 text-[10px] font-mono text-amber-200 transition-colors"
                          >
                            {dev.baseUrl}
                          </button>
                        )
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={testingMode !== null || !lanAddressDraft.trim()}
                    onClick={() => void handleTestEndpoint('lan')}
                    className="px-3 py-1.5 rounded-lg bg-[#121722] hover:bg-slate-800 disabled:opacity-50 border border-slate-700 text-[11px] font-medium text-slate-200 flex items-center gap-1.5 transition-colors"
                  >
                    <RefreshCw
                      className={`w-3 h-3 text-emerald-400 ${testingMode === 'lan' ? 'animate-spin' : ''}`}
                    />
                    <span>LAN testen</span>
                  </button>
                  <button
                    type="button"
                    disabled={applyingDevice || saving || !lanAddressDraft.trim()}
                    onClick={() => void handleApplyToCurrentDevice('lan')}
                    className="px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-50 border border-emerald-500/40 text-[11px] font-medium text-emerald-200 flex items-center gap-1.5 transition-colors"
                  >
                    <ArrowLeftRight className="w-3 h-3" />
                    <span>Gerät auf LAN umschalten</span>
                  </button>
                </div>
              </div>

              {/* Remote-NAS Adresse (WAN / VPN) */}
              <div className="rounded-xl bg-[#0B0E14] border border-slate-800 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="admin-net-remote-url"
                    className="text-xs font-semibold text-white flex items-center gap-2"
                  >
                    <Shield className="w-3.5 h-3.5 text-sky-400" />
                    <span>Remote-NAS-Adresse (WAN / VPN)</span>
                  </label>
                  <select
                    aria-label="Remote-Verbindungsart"
                    value={remoteTransportDraft}
                    onChange={(e) =>
                      setRemoteTransportDraft(e.target.value as RemoteNasTransportType)
                    }
                    className="px-2 py-1 rounded bg-[#121722] border border-slate-700 text-[11px] text-slate-200 focus:outline-none focus:border-sky-400"
                  >
                    {REMOTE_TRANSPORT_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <input
                  id="admin-net-remote-url"
                  type="text"
                  value={remoteAddressDraft}
                  onChange={(e) => {
                    setRemoteAddressDraft(e.target.value);
                    setError(null);
                  }}
                  placeholder={selectedTransportMeta.placeholder}
                  className="w-full px-3 py-2 bg-[#121722] border border-slate-800 rounded-lg text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-sky-400 transition-colors"
                />

                <p className="text-[11px] text-slate-400 leading-snug">
                  {selectedTransportMeta.hint}
                </p>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={testingMode !== null || !remoteAddressDraft.trim()}
                    onClick={() => void handleTestEndpoint('remote')}
                    className="px-3 py-1.5 rounded-lg bg-[#121722] hover:bg-slate-800 disabled:opacity-50 border border-slate-700 text-[11px] font-medium text-slate-200 flex items-center gap-1.5 transition-colors"
                  >
                    <RefreshCw
                      className={`w-3 h-3 text-sky-400 ${testingMode === 'remote' ? 'animate-spin' : ''}`}
                    />
                    <span>WAN/VPN testen</span>
                  </button>
                  <button
                    type="button"
                    disabled={applyingDevice || saving || !remoteAddressDraft.trim()}
                    onClick={() => void handleApplyToCurrentDevice('remote')}
                    className="px-3 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 disabled:opacity-50 border border-sky-500/40 text-[11px] font-medium text-sky-200 flex items-center gap-1.5 transition-colors"
                  >
                    <ArrowLeftRight className="w-3 h-3" />
                    <span>Gerät auf Remote umschalten</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Fallback- & Geräte-Statuszeile */}
            <div className="rounded-xl bg-[#0B0E14] border border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <label className="flex items-start sm:items-center gap-2.5 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoFallbackDraft}
                  onChange={(e) => setAutoFallbackDraft(e.target.checked)}
                  className="accent-amber-400 rounded mt-0.5 sm:mt-0"
                />
                <span>
                  Automatischer Remote-Fallback, wenn die lokale LAN-Adresse unterwegs nicht
                  erreichbar ist
                </span>
              </label>

              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                <HardDrive className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>
                  Geräte-Ziel:{' '}
                  <code className="font-mono text-slate-200">
                    {deviceBaseUrl || getEffectiveNasOrigin()}
                  </code>
                </span>
                {deviceBaseUrl && (
                  <button
                    type="button"
                    onClick={handleResetDeviceTarget}
                    className="text-[11px] text-amber-300 hover:text-amber-200 underline"
                  >
                    Zurücksetzen
                  </button>
                )}
              </div>
            </div>

            {/* Sicherheitszertifikat hochladen (gilt für alle Nutzer dieses NAS) */}
            <div className="rounded-xl bg-[#0B0E14] border border-slate-800 p-4 space-y-3.5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <span
                    className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${
                      securityCertificate
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                        : 'bg-[#121722] border-slate-800 text-amber-400'
                    }`}
                  >
                    <ShieldCheck className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <h4 className="text-xs sm:text-sm font-semibold text-white">
                      Sicherheitszertifikat hochladen
                    </h4>
                    <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                      Dieses Sicherheitszertifikat wird zentral auf dem NAS gespeichert und gilt
                      automatisch für alle Nutzer, die auf das gleiche NAS zugreifen.
                    </p>
                  </div>
                </div>

                <span
                  className={`text-[10px] font-semibold px-2.5 py-1 rounded-md border whitespace-nowrap ${
                    securityCertificate
                      ? securityCertificate.isExpired
                        ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                        : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      : 'bg-slate-900 border-slate-700 text-slate-400'
                  }`}
                >
                  {securityCertificate
                    ? securityCertificate.isExpired
                      ? 'Zertifikat abgelaufen'
                      : 'Aktiv für alle NAS-Nutzer'
                    : 'Kein Zertifikat hinterlegt'}
                </span>
              </div>

              {securityCertificate && (
                <div className="rounded-lg bg-[#121722] border border-slate-800/90 p-3 space-y-2 text-[11px]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-semibold text-white">
                      {securityCertificate.label}{' '}
                      <span className="font-mono text-[10px] font-normal text-slate-400">
                        ({securityCertificate.fileName})
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <a
                        href={resolveNasUrl('/api/nas/network/certificate/download')}
                        download={securityCertificate.fileName}
                        className="px-2.5 py-1 rounded bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-[11px] font-medium text-amber-300 inline-flex items-center gap-1 transition-colors"
                      >
                        <Download className="w-3 h-3" />
                        <span>.pem laden</span>
                      </a>
                      <button
                        type="button"
                        disabled={certDeleting || certUploading}
                        onClick={() => void handleDeleteCertificate()}
                        className="px-2.5 py-1 rounded bg-rose-500/10 hover:bg-rose-500/20 disabled:opacity-50 border border-rose-500/35 text-[11px] font-medium text-rose-300 inline-flex items-center gap-1 transition-colors"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>{certDeleting ? 'Entferne...' : 'Entfernen'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-[11px]">
                    <div className="text-slate-400 truncate" title={securityCertificate.subject}>
                      Subject:{' '}
                      <span className="font-mono text-slate-200">{securityCertificate.subject}</span>
                    </div>
                    <div className="text-slate-400 truncate" title={securityCertificate.issuer}>
                      Aussteller:{' '}
                      <span className="font-mono text-slate-200">{securityCertificate.issuer}</span>
                    </div>
                    <div className="text-slate-400">
                      Gültig:{' '}
                      <span className="font-mono text-slate-200 tabular-nums">
                        {new Date(securityCertificate.validFrom).toLocaleDateString('de-DE')} –{' '}
                        {new Date(securityCertificate.validTo).toLocaleDateString('de-DE')}
                      </span>
                    </div>
                    <div className="text-slate-400">
                      Hochgeladen:{' '}
                      <span className="text-slate-200">
                        {securityCertificate.uploadedBy} (
                        {new Date(securityCertificate.uploadedAt).toLocaleString('de-DE')})
                      </span>
                    </div>
                    {securityCertificate.subjectAltName && (
                      <div
                        className="sm:col-span-2 text-slate-400 truncate"
                        title={securityCertificate.subjectAltName}
                      >
                        SAN:{' '}
                        <span className="font-mono text-slate-300">
                          {securityCertificate.subjectAltName}
                        </span>
                      </div>
                    )}
                    <div
                      className="sm:col-span-2 text-slate-400 truncate"
                      title={securityCertificate.fingerprint256}
                    >
                      SHA-256:{' '}
                      <span className="font-mono text-[10px] text-emerald-300">
                        {securityCertificate.fingerprint256}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                <input
                  type="text"
                  value={certLabelDraft}
                  onChange={(e) => setCertLabelDraft(e.target.value)}
                  placeholder="Optional: Bezeichnung (z. B. Heim-NAS TLS-Zertifikat)"
                  aria-label="Optionale Bezeichnung für das Sicherheitszertifikat"
                  className="flex-1 px-3 py-1.5 bg-[#121722] border border-slate-800 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                />

                <label className="px-3.5 py-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/45 text-xs font-semibold text-amber-200 inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap">
                  <Upload className="w-3.5 h-3.5 text-amber-300" />
                  <span>
                    {certUploading
                      ? 'Lade hoch...'
                      : securityCertificate
                        ? 'Zertifikat ersetzen (.crt / .pem / .cer)'
                        : 'Sicherheitszertifikat hochladen (.crt / .pem / .cer)'}
                  </span>
                  <input
                    type="file"
                    accept=".pem,.crt,.cer,.der,application/x-x509-ca-cert,application/pkix-cert"
                    disabled={certUploading || certDeleting}
                    onChange={(e) => void handleCertificateFileSelect(e)}
                    className="sr-only"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => setCertShowPaste((prev) => !prev)}
                  className="px-3 py-2 rounded-lg bg-[#121722] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 whitespace-nowrap transition-colors"
                >
                  {certShowPaste ? 'PEM-Feld schließen' : 'PEM einfügen'}
                </button>
              </div>

              {certShowPaste && (
                <div className="space-y-2 pt-1">
                  <textarea
                    rows={4}
                    value={certPemPasteDraft}
                    onChange={(e) => setCertPemPasteDraft(e.target.value)}
                    placeholder="-----BEGIN CERTIFICATE-----&#10;...&#10;-----END CERTIFICATE-----"
                    aria-label="PEM-Zertifikatstext einfügen"
                    className="w-full px-3 py-2 rounded-lg bg-[#121722] border border-slate-800 text-[11px] font-mono text-slate-200 placeholder-slate-500 focus:outline-none focus:border-amber-400"
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={certUploading || !certPemPasteDraft.trim()}
                      onClick={() =>
                        void uploadCertificatePayload('pasted-nas-cert.pem', certPemPasteDraft)
                      }
                      className="px-3.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 text-xs font-semibold transition-colors"
                    >
                      PEM-Zertifikat speichern
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Live-Testergebnis */}
            {testResult && (
              <div
                className={`p-3.5 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
                  testResult.ok
                    ? 'bg-emerald-950/40 border-emerald-800/70 text-emerald-200'
                    : 'bg-rose-950/40 border-rose-800/70 text-rose-200'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  {testResult.ok ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  )}
                  <span className="break-words">{testResult.message || testResult.error}</span>
                </div>
                {testResult.resolvedIp && (
                  <span className="font-mono text-[11px] text-slate-300 tabular-nums whitespace-nowrap">
                    {testResult.resolvedIp}
                    {testResult.latencyMs ? ` · ${testResult.latencyMs} ms` : ''}
                  </span>
                )}
              </div>
            )}

            {mixedContentDirectUrl && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-xs text-amber-200 flex flex-wrap items-center justify-between gap-2">
                <span>
                  Direkte HTTP-Verbindungen zu{' '}
                  <code className="font-mono">{mixedContentDirectUrl}</code> werden im HTTPS-Browser
                  blockiert:
                </span>
                <a
                  href={mixedContentDirectUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 font-semibold hover:bg-amber-300 transition-colors"
                >
                  <span>Direkt öffnen</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-rose-950/60 border border-rose-800/80 text-xs text-rose-200 flex items-center gap-2"
              >
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {notice && (
              <div
                role="status"
                className="p-3 rounded-lg bg-emerald-950/50 border border-emerald-800/70 text-xs text-emerald-200 flex items-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{notice}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="text-[11px] text-slate-400">
                {isDirty ? (
                  'Ungespeicherte Änderungen in der Netzwerk-Konfiguration.'
                ) : savedConfig?.updatedAt ? (
                  <>
                    Zuletzt gespeichert: {new Date(savedConfig.updatedAt).toLocaleString('de-DE')}
                    {savedConfig.updatedBy ? ` (${savedConfig.updatedBy})` : ''}
                    {localSubnets.length > 0 ? ` · NAS-Subnetz: ${localSubnets.join(', ')}` : ''}
                    {clientIp ? ` · Client: ${clientIp}` : ''}
                  </>
                ) : (
                  'Lege hier feste Adressen für Heim-LAN und Remote-Zugriff (WAN/VPN) fest.'
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5 ml-auto">
                <button
                  type="button"
                  disabled={loading || saving}
                  onClick={() => void loadNetworkConfig()}
                  className="px-3.5 py-2 rounded-lg bg-[#0B0E14] hover:bg-slate-800 disabled:opacity-50 border border-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Neu laden</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void saveNetworkConfig()}
                  className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>
                    {saving ? 'Speichere...' : 'Netzwerk-Konfiguration speichern'}
                  </span>
                </button>
              </div>
            </div>
          </>
        )}
      </div>
      )}
    </section>
  );
};
