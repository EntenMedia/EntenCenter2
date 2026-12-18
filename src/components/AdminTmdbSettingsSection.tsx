import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  Film,
  Info,
  KeyRound,
  Loader2,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type { AdminTmdbConfigStatus, NasBridgeTmdbConfigPayload } from '../types/marcente';
import { isLocalFallbackToken, readLocalOnboardingBuffer } from '../lib/localBufferStore';
import {
  cleanHostOnly,
  clearLocalBridgeTmdbConfig,
  readAllLocalProvisionedBackends,
  readFileFromNasBridge,
  readLocalBridgeTmdbConfig,
  readLocalProvisionedBackendForHost,
  sanitizeNasPortForProtocol,
  saveLocalBridgeTmdbConfig,
  toPublicBridgeTmdbStatus,
  writeFileToNasBridge,
} from '../lib/nasClient';
import { testDirectTmdbCredentialsBridge } from '../lib/internetMediaService';

interface AdminTmdbSettingsSectionProps {
  token: string;
  username: string;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}

const EMPTY_STATUS: AdminTmdbConfigStatus = {
  configured: false,
  hasApiKey: false,
  hasReadToken: false,
  apiKeyMasked: null,
  readTokenMasked: null,
  source: 'none',
  updatedAt: null,
  updatedBy: null,
};

export const AdminTmdbSettingsSection: React.FC<AdminTmdbSettingsSectionProps> = React.memo(({
  token,
  username,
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

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [status, setStatus] = useState<AdminTmdbConfigStatus>(EMPTY_STATUS);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [readTokenInput, setReadTokenInput] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [showReadToken, setShowReadToken] = useState(false);
  const [infoModalOpen, setInfoModalOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!infoModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setInfoModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [infoModalOpen]);

  const resolveBridgeForTmdb = useCallback(() => {
    const buf = readLocalOnboardingBuffer();
    const conn = buf?.nasConnection;
    const provisioned =
      readLocalProvisionedBackendForHost(conn?.host || buf?.serverUrl || '') ??
      readAllLocalProvisionedBackends()[0] ??
      null;
    const host =
      cleanHostOnly(conn?.host) ||
      cleanHostOnly(buf?.serverUrl) ||
      cleanHostOnly(provisioned?.host) ||
      '';
    const pass = conn?.fritzPassword || conn?.secret || '';
    const protocol = conn?.protocol ?? provisioned?.protocol ?? 'fritz_upnp';
    const useTls = protocol === 'smb' ? false : Boolean(conn?.useTls);
    const port = String(
      sanitizeNasPortForProtocol(
        protocol,
        conn?.port || (protocol === 'smb' ? '445' : useTls ? '443' : '80'),
        useTls
      )
    );
    const backendRoot = (
      buf?.syncedBackendPath ||
      conn?.backendPath ||
      provisioned?.backendPath ||
      '/EntenCenter-Backend'
    ).replace(/\/+$/, '');
    return { conn, host, pass, protocol, useTls, port, backendRoot };
  }, []);

  const loadTmdbConfig = useCallback(async () => {
    setLoading(true);
    setError(null);

    if (isLocalFallbackToken(token)) {
      try {
        const { conn, host, pass, protocol, useTls, port, backendRoot } = resolveBridgeForTmdb();
        let effectiveCfg = readLocalBridgeTmdbConfig();
        if (host && pass) {
          const remoteRes = await readFileFromNasBridge({
            protocol,
            host,
            port,
            shareOrPath: protocol === 'fritz_upnp' ? 'FRITZ.NAS' : conn?.shareOrPath || '/',
            username: conn?.username || '',
            password: pass,
            fritzPassword: pass,
            useTls,
            targetPath: `${backendRoot}/config/tmdb-config.json`,
          }).catch(() => null);
          if (remoteRes?.ok && remoteRes.content) {
            try {
              const parsed = JSON.parse(remoteRes.content) as NasBridgeTmdbConfigPayload;
              if (parsed && (parsed.apiKey || parsed.readToken)) {
                effectiveCfg = saveLocalBridgeTmdbConfig(parsed);
              }
            } catch {
              // ignore malformed remote config
            }
          }
        }
        setStatus(toPublicBridgeTmdbStatus(effectiveCfg));
      } catch {
        setStatus(toPublicBridgeTmdbStatus(readLocalBridgeTmdbConfig()));
      } finally {
        setLoading(false);
      }
      return;
    }

    try {
      const res = await fetch('/api/nas/admin/tmdb-config', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json().catch(() => ({}))) as {
        status?: AdminTmdbConfigStatus;
        error?: string;
      };
      if (!res.ok || !data.status) {
        setError(data.error || 'TMDB-Konfiguration konnte nicht vom NAS geladen werden.');
        return;
      }
      setStatus(data.status);
    } catch {
      setError('Verbindung zum NAS beim Laden der TMDB-Konfiguration fehlgeschlagen.');
    } finally {
      setLoading(false);
    }
  }, [token, resolveBridgeForTmdb]);

  const loadedForTokenRef = useRef<string | null>(null);
  useEffect(() => {
    if (isCollapsed) return;
    const loadKey = token || '__anon__';
    if (loadedForTokenRef.current === loadKey) return;
    loadedForTokenRef.current = loadKey;
    void loadTmdbConfig();
  }, [isCollapsed, loadTmdbConfig, token]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedKey = apiKeyInput.trim();
    const trimmedToken = readTokenInput.trim();
    if (!trimmedKey && !trimmedToken) {
      setError('Bitte mindestens einen API-Schlüssel oder ein API-Token zum Speichern eingeben.');
      setNotice(null);
      return;
    }

    setSaving(true);
    setError(null);
    setNotice(null);

    if (isLocalFallbackToken(token)) {
      try {
        const existing = readLocalBridgeTmdbConfig();
        const nextPayload: NasBridgeTmdbConfigPayload = {
          apiKey: trimmedKey || existing?.apiKey || undefined,
          readToken: trimmedToken || existing?.readToken || undefined,
          updatedAt: new Date().toISOString(),
          updatedBy: username,
        };
        const savedLocal = saveLocalBridgeTmdbConfig(nextPayload);
        setStatus(toPublicBridgeTmdbStatus(savedLocal));

        const { conn, host, pass, protocol, useTls, port, backendRoot } = resolveBridgeForTmdb();
        if (host && pass) {
          const wr = await writeFileToNasBridge({
            protocol,
            host,
            port,
            shareOrPath: protocol === 'fritz_upnp' ? 'FRITZ.NAS' : conn?.shareOrPath || '/',
            username: conn?.username || '',
            password: pass,
            fritzPassword: pass,
            useTls,
            targetPath: `${backendRoot}/config/tmdb-config.json`,
            content: JSON.stringify(nextPayload, null, 2),
            contentType: 'application/json; charset=utf-8',
            createParentDirs: true,
          });
          if (!wr.ok) {
            setError(
              wr.error ||
                'TMDB-Schlüssel lokal zwischengespeichert, aber Schreiben auf das NAS fehlgeschlagen.'
            );
            return;
          }
          setNotice(
            `TMDB API-Schlüssel & Token direkt auf ${host} (${backendRoot}/config/tmdb-config.json) gespeichert — für alle Nutzer aktiv.`
          );
        } else {
          setNotice('TMDB API-Zugangsdaten gespeichert — bereit für die Bridge-Synchronisation.');
        }
        setApiKeyInput('');
        setReadTokenInput('');
      } catch {
        setError('TMDB-Zugangsdaten konnten nicht auf dem NAS gespeichert werden.');
      } finally {
        setSaving(false);
      }
      return;
    }

    try {
      const res = await fetch('/api/nas/admin/tmdb-config', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          ...(trimmedKey ? { apiKey: trimmedKey } : {}),
          ...(trimmedToken ? { readToken: trimmedToken } : {}),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        status?: AdminTmdbConfigStatus;
        error?: string;
      };
      if (!res.ok || !data.status) {
        setError(data.error || 'TMDB-Konfiguration konnte nicht auf dem NAS gespeichert werden.');
        return;
      }
      setStatus(data.status);
      setApiKeyInput('');
      setReadTokenInput('');
      setNotice(
        'TMDB API-Schlüssel & API-Token verschlüsselt auf dem NAS gespeichert. Sie stehen jetzt automatisch allen Nutzern bei der Suche nach Covern und Filminfos zur Verfügung.'
      );
    } catch {
      setError('Verbindung zum NAS beim Speichern fehlgeschlagen.');
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setError(null);
    setNotice(null);
    const trimmedKey = apiKeyInput.trim();
    const trimmedToken = readTokenInput.trim();

    if (isLocalFallbackToken(token)) {
      try {
        const stored = readLocalBridgeTmdbConfig();
        const res = await testDirectTmdbCredentialsBridge({
          apiKey: trimmedKey || stored?.apiKey,
          readToken: trimmedToken || stored?.readToken,
        });
        if (res.valid) {
          setNotice(res.message);
        } else {
          setError(res.message);
        }
      } finally {
        setTesting(false);
      }
      return;
    }

    try {
      const res = await fetch('/api/nas/admin/tmdb-config/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          ...(trimmedKey ? { apiKey: trimmedKey } : {}),
          ...(trimmedToken ? { readToken: trimmedToken } : {}),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        valid?: boolean;
        message?: string;
        error?: string;
      };
      if (res.ok && data.valid) {
        setNotice(data.message || 'TMDB-Verbindung erfolgreich geprüft.');
      } else {
        setError(data.message || data.error || 'TMDB-Prüfung fehlgeschlagen.');
      }
    } catch {
      setError('TMDB-Verbindungstest konnte nicht ausgeführt werden.');
    } finally {
      setTesting(false);
    }
  };

  const handleClear = async () => {
    setSaving(true);
    setError(null);
    setNotice(null);

    if (isLocalFallbackToken(token)) {
      try {
        clearLocalBridgeTmdbConfig();
        setStatus(EMPTY_STATUS);
        const { conn, host, pass, protocol, useTls, port, backendRoot } = resolveBridgeForTmdb();
        if (host && pass) {
          await writeFileToNasBridge({
            protocol,
            host,
            port,
            shareOrPath: protocol === 'fritz_upnp' ? 'FRITZ.NAS' : conn?.shareOrPath || '/',
            username: conn?.username || '',
            password: pass,
            fritzPassword: pass,
            useTls,
            targetPath: `${backendRoot}/config/tmdb-config.json`,
            content: JSON.stringify({ updatedAt: new Date().toISOString(), updatedBy: username }, null, 2),
            contentType: 'application/json; charset=utf-8',
            createParentDirs: true,
          }).catch(() => null);
        }
        setApiKeyInput('');
        setReadTokenInput('');
        setNotice('Gespeicherte TMDB-Zugangsdaten wurden vom NAS entfernt.');
      } finally {
        setSaving(false);
      }
      return;
    }

    try {
      const res = await fetch('/api/nas/admin/tmdb-config', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ clearAll: true }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        status?: AdminTmdbConfigStatus;
        error?: string;
      };
      if (!res.ok || !data.status) {
        setError(data.error || 'TMDB-Zugangsdaten konnten nicht entfernt werden.');
        return;
      }
      setStatus(data.status);
      setApiKeyInput('');
      setReadTokenInput('');
      setNotice('Gespeicherte TMDB-Zugangsdaten wurden entfernt.');
    } catch {
      setError('Verbindung zum NAS beim Entfernen fehlgeschlagen.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="bg-[#121722] border border-slate-800/80 rounded-2xl overflow-hidden">
      <div
        className={`px-6 py-5 flex flex-wrap items-center justify-between gap-4 ${
          !isCollapsed ? 'border-b border-slate-800/80' : ''
        }`}
      >
        <button
          type="button"
          aria-expanded={!isCollapsed}
          onClick={handleToggleCollapse}
          className="flex items-center gap-3.5 min-w-0 flex-1 text-left group"
        >
          <span className="w-10 h-10 rounded-xl bg-amber-400/15 border border-amber-400/40 text-amber-400 flex items-center justify-center shrink-0">
            <Film className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <h3 className="font-display text-base sm:text-lg font-semibold text-white group-hover:text-amber-300 transition-colors truncate">
              TMDB API (The Movie Database)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Speichere API-Schlüssel und API-Token zentral auf dem NAS — gültig für alle Nutzer. Bei Filmen wird immer zuerst bei TMDB gesucht.
            </p>
          </div>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`text-xs font-medium px-3 py-1 rounded-lg border whitespace-nowrap ${
              status.configured
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : 'bg-slate-900 border-slate-700 text-slate-400'
            }`}
          >
            {status.configured ? 'Aktiv auf NAS' : 'Nicht konfiguriert'}
          </span>
          <button
            type="button"
            onClick={() => setInfoModalOpen(true)}
            aria-label="TMDB API Hinweise und Anleitung anzeigen"
            title="Hinweise & Schritt-für-Schritt-Anleitung für den TMDB API-Schlüssel"
            className="px-2.5 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 hover:border-amber-400/60 text-xs font-medium text-amber-300 hover:text-amber-200 flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Info className="w-3.5 h-3.5" />
            <span>Info</span>
          </button>
          <button
            type="button"
            aria-expanded={!isCollapsed}
            aria-label={isCollapsed ? 'TMDB API aufklappen' : 'TMDB API zuklappen'}
            onClick={handleToggleCollapse}
            className="p-2 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-800 text-slate-300 transition-colors"
          >
            {isCollapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      {!isCollapsed && (
        <div className="p-6 space-y-5">
          {loading ? (
            <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
              <span>Lade TMDB API-Konfiguration vom NAS...</span>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
              <div className="p-4 rounded-xl bg-[#0B0E14] border border-slate-800/80 flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div className="text-xs text-slate-300 space-y-1">
                    <p>
                      Beide Zugangsdaten werden zentral auf dem NAS hinterlegt und automatisch bei jeder Cover- und Informationssuche für alle angemeldeten Benutzer verwendet.
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Such-Priorität bei Filmen: <strong className="text-amber-300">1. TMDB (DE)</strong> → danach iTunes DE &amp; Wikipedia DE als Fallback.
                    </p>
                  </div>
                </div>
                {status.updatedAt && (
                  <span className="text-[11px] font-mono text-slate-400 whitespace-nowrap">
                    Stand: {new Date(status.updatedAt).toLocaleString('de-DE')}
                    {status.updatedBy ? ` · @${status.updatedBy}` : ''}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Eingabefeld 1: API-Schlüssel */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="admin-tmdb-api-key"
                      className="text-xs font-medium text-slate-200 flex items-center gap-1.5"
                    >
                      <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                      <span>API-Schlüssel (TMDB v3 Key)</span>
                    </label>
                    {status.hasApiKey && status.apiKeyMasked && (
                      <span className="text-[11px] font-mono text-emerald-300">
                        Gespeichert: {status.apiKeyMasked}
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      id="admin-tmdb-api-key"
                      type={showApiKey ? 'text' : 'password'}
                      value={apiKeyInput}
                      onChange={(e) => setApiKeyInput(e.target.value)}
                      autoComplete="off"
                      spellCheck={false}
                      placeholder={
                        status.hasApiKey
                          ? 'Neuen API-Schlüssel eingeben, um gespeicherten zu ersetzen...'
                          : 'z. B. 32-stelligen TMDB API-Schlüssel eingeben'
                      }
                      className="w-full pl-3.5 pr-10 py-2.5 rounded-lg bg-[#0B0E14] border border-slate-800 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                    />
                    <button
                      type="button"
                      onClick={() => setShowApiKey((v) => !v)}
                      aria-label={
                        showApiKey ? 'API-Schlüssel verbergen' : 'API-Schlüssel anzeigen'
                      }
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white transition-colors"
                    >
                      {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Eingabefeld 2: API-Token */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="admin-tmdb-api-token"
                      className="text-xs font-medium text-slate-200 flex items-center gap-1.5"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
                      <span>API-Token (TMDB Read Access Token)</span>
                    </label>
                    {status.hasReadToken && status.readTokenMasked && (
                      <span className="text-[11px] font-mono text-emerald-300">
                        Gespeichert: {status.readTokenMasked}
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      id="admin-tmdb-api-token"
                      type={showReadToken ? 'text' : 'password'}
                      value={readTokenInput}
                      onChange={(e) => setReadTokenInput(e.target.value)}
                      autoComplete="off"
                      spellCheck={false}
                      placeholder={
                        status.hasReadToken
                          ? 'Neues API-Token eingeben, um gespeichertes zu ersetzen...'
                          : 'TMDB Bearer Read Access Token (eyJ...) eingeben'
                      }
                      className="w-full pl-3.5 pr-10 py-2.5 rounded-lg bg-[#0B0E14] border border-slate-800 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                    />
                    <button
                      type="button"
                      onClick={() => setShowReadToken((v) => !v)}
                      aria-label={showReadToken ? 'API-Token verbergen' : 'API-Token anzeigen'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white transition-colors"
                    >
                      {showReadToken ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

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
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={testing || saving || (!status.configured && !apiKeyInput.trim() && !readTokenInput.trim())}
                    onClick={() => void handleTest()}
                    className="px-3.5 py-2 rounded-lg bg-[#0B0E14] hover:bg-slate-800 disabled:opacity-50 border border-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${testing ? 'animate-spin' : ''}`} />
                    <span>{testing ? 'Prüfe TMDB...' : 'Verbindung testen'}</span>
                  </button>

                  {status.configured && (
                    <button
                      type="button"
                      disabled={saving || testing}
                      onClick={() => void handleClear()}
                      className="px-3.5 py-2 rounded-lg bg-[#0B0E14] hover:bg-rose-950/50 disabled:opacity-50 border border-slate-800 hover:border-rose-700/70 text-xs font-medium text-rose-300 flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Vom NAS entfernen</span>
                    </button>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={saving || testing || (!apiKeyInput.trim() && !readTokenInput.trim())}
                  className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ml-auto"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? 'Speichere auf NAS...' : 'Auf NAS speichern'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {infoModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center pl-[calc(0.5rem+var(--app-safe-left,0px))] pr-[calc(0.5rem+var(--app-safe-right,0px))] sm:pl-[calc(1rem+var(--app-safe-left,0px))] sm:pr-[calc(1rem+var(--app-safe-right,0px))] pt-[calc(1rem+var(--app-top-clearance,0px))] pb-[calc(1rem+var(--app-bottom-clearance,0px))] overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-labelledby="tmdb-api-info-card-title"
          onClick={() => setInfoModalOpen(false)}
        >
          <div
            className="w-full max-w-[min(32rem,calc(min(100vw,var(--app-vw,100vw))-1rem-var(--app-safe-left,0px)-var(--app-safe-right,0px)))] sm:max-w-[min(32rem,calc(min(100vw,var(--app-vw,100vw))-2rem-var(--app-safe-left,0px)-var(--app-safe-right,0px)))] max-h-[calc(min(100dvh,var(--app-vh,100dvh))-2rem-var(--app-top-clearance,0px)-var(--app-bottom-clearance,0px))] flex flex-col bg-[#121722] border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden box-border"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0 min-w-0">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <span className="w-9 h-9 rounded-xl bg-amber-400/15 border border-amber-400/40 text-amber-400 flex items-center justify-center shrink-0">
                  <Info className="w-4 h-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <h4
                    id="tmdb-api-info-card-title"
                    className="font-display text-sm sm:text-base font-semibold text-white truncate"
                  >
                    Hinweise zum TMDB API-Schlüssel
                  </h4>
                  <p className="text-[11px] text-slate-400 truncate">
                    Nutzungsbedingungen &amp; Einrichtung bei The Movie Database
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setInfoModalOpen(false)}
                aria-label="Infokarte schließen"
                className="p-2 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-white transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain space-y-4 text-xs sm:text-sm text-slate-200 leading-relaxed">
              <p className="p-3.5 rounded-xl bg-[#0B0E14] border border-slate-800/80 text-slate-200">
                Der API-Schlüssel von The Movie Database (TMDB) ist für nicht-kommerzielle Projekte
                kostenlos, solange die Nutzungsbedingungen eingehalten und die Quelle genannt
                werden. Bei kommerzieller Nutzung verlangt TMDB eine separate Vereinbarung.
              </p>

              <div className="space-y-2.5">
                <h5 className="font-display text-xs sm:text-sm font-semibold text-amber-300">
                  Schritt-für-Schritt-Anleitung
                </h5>
                <ol className="space-y-2.5 text-xs sm:text-[13px] text-slate-300">
                  <li className="p-3 rounded-xl bg-[#0B0E14] border border-slate-800/70">
                    <span className="font-semibold text-white">1. Konto erstellen:</span>{' '}
                    Registriere dich kostenlos auf The Movie Database und bestätige bei Bedarf deine
                    E-Mail-Adresse.
                  </li>
                  <li className="p-3 rounded-xl bg-[#0B0E14] border border-slate-800/70">
                    <span className="font-semibold text-white">2. API-Bereich öffnen:</span>{' '}
                    Melde dich an, klicke oben rechts auf dein Profilbild, wähle Settings
                    (Einstellungen) und öffne links den Punkt API.
                  </li>
                  <li className="p-3 rounded-xl bg-[#0B0E14] border border-slate-800/70">
                    <span className="font-semibold text-white">3. API-Schlüssel beantragen:</span>{' '}
                    Wähle die Option zum Anfordern eines API-Schlüssels und folge dem Formular für
                    Entwickler.
                  </li>
                  <li className="p-3 rounded-xl bg-[#0B0E14] border border-slate-800/70">
                    <span className="font-semibold text-white">4. Angaben ausfüllen:</span>{' '}
                    Gib den Nutzungstyp (z. B. Persönlich), einen Namen für deine Anwendung sowie
                    eine URL an und akzeptiere die Nutzungsbedingungen. Nach dem Absenden wird dein
                    Schlüssel in der Regel sofort freigeschaltet.
                  </li>
                </ol>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-800 bg-[#0B0E14] flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setInfoModalOpen(false)}
                className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold transition-colors"
              >
                Schließen
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
});
