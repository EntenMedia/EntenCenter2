import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  GitBranch,
  Info,
  KeyRound,
  PackageCheck,
  RefreshCw,
  Search,
  Settings2,
  SkipForward,
  Trash2,
} from 'lucide-react';
import {
  AppUpdateConfig,
  AppUpdateInstallResult,
  GithubUpdateCandidate,
} from '../types/marcente';

interface SystemUpdateViewProps {
  token: string;
}

function formatDateTime(iso: string | null): string {
  if (!iso) return 'Noch nicht';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  return new Date(ts).toLocaleString('de-DE');
}

export const SystemUpdateView: React.FC<SystemUpdateViewProps> = ({ token }) => {
  const [config, setConfig] = useState<AppUpdateConfig | null>(null);
  const [loadingConfig, setLoadingConfig] = useState(true);

  const [checking, setChecking] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [skipping, setSkipping] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);

  const [candidate, setCandidate] = useState<GithubUpdateCandidate | null>(null);
  const [installResult, setInstallResult] = useState<AppUpdateInstallResult | null>(null);
  const [declinedUpdate, setDeclinedUpdate] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [settingsNotice, setSettingsNotice] = useState<string | null>(null);

  const [repoSettingsOpen, setRepoSettingsOpen] = useState(false);
  const [repoInput, setRepoInput] = useState('EntenMedia/EntenCenter2');
  const [branchInput, setBranchInput] = useState('main');
  const [tokenInput, setTokenInput] = useState('');

  const loadStatus = useCallback(async () => {
    setLoadingConfig(true);
    try {
      const res = await fetch('/api/nas/system/update/status', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setErrorMessage(err.error || 'Update-Status konnte nicht geladen werden.');
        return;
      }
      const data = (await res.json()) as AppUpdateConfig;
      setConfig(data);
      setRepoInput(data.repository);
      setBranchInput(data.branch);
    } catch {
      setErrorMessage('Verbindung zum NAS-Backend fehlgeschlagen.');
    } finally {
      setLoadingConfig(false);
    }
  }, [token]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleCheckForUpdates = async () => {
    if (checking || installing) return;
    setChecking(true);
    setErrorMessage(null);
    setInstallResult(null);
    setDeclinedUpdate(false);
    setSettingsNotice(null);

    try {
      const res = await fetch('/api/nas/system/update/check', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          repository: repoInput.trim() || undefined,
          branch: branchInput.trim() || undefined,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
        requiresGithubToken?: boolean;
        candidate?: GithubUpdateCandidate;
        config?: AppUpdateConfig;
      };

      if (!res.ok || !payload.candidate) {
        setCandidate(null);
        setErrorMessage(
          payload.error || 'GitHub-Update-Suche fehlgeschlagen. Bitte prüfe die Repository-Angaben.'
        );
        if (payload.requiresGithubToken) {
          setRepoSettingsOpen(true);
        }
        return;
      }

      setCandidate(payload.candidate);
      if (payload.config) {
        setConfig(payload.config);
      }
    } catch {
      setErrorMessage('Netzwerkfehler bei der Verbindung mit GitHub.');
    } finally {
      setChecking(false);
    }
  };

  const handleInstallUpdate = async () => {
    if (!candidate || installing || checking) return;
    setInstalling(true);
    setErrorMessage(null);
    setDeclinedUpdate(false);

    try {
      const res = await fetch('/api/nas/system/update/install', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          repository: candidate.repository,
          branch: candidate.branch,
          targetVersion: candidate.latestVersion,
          targetTag: candidate.latestTag,
          targetCommitSha: candidate.latestCommitSha,
          downloadUrl: candidate.downloadUrl,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
        result?: AppUpdateInstallResult;
        config?: AppUpdateConfig;
      };

      if (!res.ok || !payload.result) {
        setErrorMessage(payload.error || 'Update konnte nicht heruntergeladen und installiert werden.');
        return;
      }

      setInstallResult(payload.result);
      if (payload.config) {
        setConfig(payload.config);
      }
      setCandidate((prev) =>
        prev
          ? {
              ...prev,
              updateAvailable: false,
              currentVersion: payload.result!.installedVersion,
              currentCommitSha: payload.result!.installedCommitSha,
            }
          : null
      );
    } catch {
      setErrorMessage('Netzwerkfehler beim Herunterladen oder Installieren des Updates.');
    } finally {
      setInstalling(false);
    }
  };

  const handleSkipUpdate = async () => {
    if (!candidate || skipping || installing) return;
    setSkipping(true);
    setErrorMessage(null);
    try {
      const targetKey = candidate.latestCommitSha || candidate.latestVersion;
      const res = await fetch('/api/nas/system/update/skip', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ versionOrSha: targetKey }),
      });
      if (res.ok) {
        const updatedConfig = (await res.json()) as AppUpdateConfig;
        setConfig(updatedConfig);
      }
      setDeclinedUpdate(true);
    } catch {
      setErrorMessage('Auswahl konnte nicht gespeichert werden.');
    } finally {
      setSkipping(false);
    }
  };

  const handleSaveRepoConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingSettings) return;
    setSavingSettings(true);
    setErrorMessage(null);
    setSettingsNotice(null);

    try {
      const res = await fetch('/api/nas/system/update/config', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          repository: repoInput.trim(),
          branch: branchInput.trim() || 'main',
          ...(tokenInput.trim() ? { githubToken: tokenInput.trim() } : {}),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as AppUpdateConfig & { error?: string };
      if (!res.ok) {
        setErrorMessage(data.error || 'GitHub-Einstellungen konnten nicht gespeichert werden.');
        return;
      }
      setConfig(data);
      setRepoInput(data.repository);
      setBranchInput(data.branch);
      setTokenInput('');
      setSettingsNotice('GitHub-Einstellungen gespeichert.');
    } catch {
      setErrorMessage('Verbindung zum NAS beim Speichern fehlgeschlagen.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleClearToken = async () => {
    if (savingSettings) return;
    setSavingSettings(true);
    setErrorMessage(null);
    setSettingsNotice(null);
    try {
      const res = await fetch('/api/nas/system/update/config', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ clearGithubToken: true }),
      });
      if (res.ok) {
        const data = (await res.json()) as AppUpdateConfig;
        setConfig(data);
        setTokenInput('');
        setSettingsNotice('GitHub-Token entfernt.');
      }
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI / Statusübersicht */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-4 bg-[#121722] border border-slate-800/80 rounded-xl">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <PackageCheck className="w-4 h-4 text-amber-400 shrink-0" />
            <span>Installierte Version</span>
          </div>
          <p className="font-display text-2xl font-bold text-white tabular-nums mt-1.5">
            {loadingConfig ? '—' : `v${config?.installedVersion ?? '0.0.0'}`}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5 font-mono truncate">
            {config?.installedCommitSha
              ? `Commit ${config.installedCommitSha.slice(0, 7)} · Installiert ${formatDateTime(config.installedAt)}`
              : 'Lokale EntenCenter-Installation'}
          </p>
        </div>

        <div className="p-4 bg-[#121722] border border-slate-800/80 rounded-xl">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <GitBranch className="w-4 h-4 text-amber-400 shrink-0" />
            <span>GitHub-Repository</span>
          </div>
          <p className="font-display text-base font-bold text-white truncate mt-2">
            {config?.repository ?? repoInput}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 flex items-center gap-2">
            <span>Branch: {config?.branch ?? branchInput}</span>
            <span>·</span>
            <span>{config?.hasGithubToken ? 'Token hinterlegt' : 'Öffentlicher Zugriff'}</span>
          </p>
        </div>

        <div className="p-4 bg-[#121722] border border-slate-800/80 rounded-xl">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Search className="w-4 h-4 text-amber-400 shrink-0" />
            <span>Letzte Update-Suche</span>
          </div>
          <p className="font-display text-base font-bold text-white tabular-nums mt-2">
            {formatDateTime(config?.lastCheckedAt ?? null)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Direkte Prüfung über die GitHub-API
          </p>
        </div>
      </div>

      {/* Hauptbereich: Update-Suche auf GitHub */}
      <div className="p-5 sm:p-6 bg-[#121722] border border-slate-800/80 rounded-xl space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Info className="w-4 h-4 text-amber-400 shrink-0" />
              <h2 className="font-display text-base font-semibold text-white">
                EntenCenter auf GitHub aktualisieren
              </h2>
            </div>
            <p className="text-xs text-slate-400">
              Prüft auf GitHub nach neuen Releases oder neueren Commits für{' '}
              <span className="text-slate-200 font-mono">{config?.repository ?? repoInput}</span>.
              Deine NAS-Mediathek und Einstellungen bleiben beim Update erhalten.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void handleCheckForUpdates()}
            disabled={checking || installing}
            className="px-4 py-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 text-xs font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
            <span>{checking ? 'Suche auf GitHub...' : 'Auf GitHub nach Updates suchen'}</span>
          </button>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="p-4 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-medium text-rose-100">{errorMessage}</p>
            </div>
          </div>
        )}

        {installResult && (
          <div
            role="status"
            className="p-4 rounded-xl bg-emerald-950/35 border border-emerald-500/40 text-xs text-emerald-100 flex items-start gap-3"
          >
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold text-emerald-200">{installResult.message}</p>
              <p className="text-emerald-300/80 tabular-nums">
                Version: v{installResult.installedVersion}
                {installResult.installedCommitSha
                  ? ` (${installResult.installedCommitSha.slice(0, 7)})`
                  : ''}{' '}
                · {installResult.updatedFilesCount} Dateien aktualisiert
                {installResult.dependenciesUpdated ? ' · Abhängigkeiten aktualisiert' : ''}
              </p>
            </div>
          </div>
        )}

        {candidate && !candidate.updateAvailable && !installResult && (
          <div
            role="status"
            className="p-4 rounded-xl bg-emerald-950/30 border border-emerald-500/35 text-xs text-emerald-100 flex items-start gap-3"
          >
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-1 flex-1 min-w-0">
              <p className="font-semibold text-emerald-200">
                EntenCenter ist auf dem neuesten Stand.
              </p>
              <p className="text-emerald-300/80 tabular-nums">
                Aktuell installiert: v{candidate.currentVersion}
                {candidate.currentCommitSha
                  ? ` (${candidate.currentCommitSha.slice(0, 7)})`
                  : ''}{' '}
                · Stand auf GitHub: v{candidate.latestVersion}
                {candidate.latestCommitSha ? ` (${candidate.latestCommitSha.slice(0, 7)})` : ''}
              </p>
            </div>
            {candidate.htmlUrl && (
              <a
                href={candidate.htmlUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-xs text-slate-200 flex items-center gap-1.5 shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5 text-amber-400" />
                <span>GitHub</span>
              </a>
            )}
          </div>
        )}

        {candidate && candidate.updateAvailable && (
          <div className="p-5 rounded-xl bg-[#0F141E] border border-amber-400/50 space-y-4">
            <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 text-[11px] font-bold">
                    Neues Update verfügbar
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[#121722] border border-slate-700 text-[11px] text-slate-200 font-mono">
                    {candidate.sourceType === 'release'
                      ? `Release ${candidate.latestTag ?? candidate.latestVersion}`
                      : `Commit ${candidate.latestCommitSha?.slice(0, 7) ?? candidate.latestVersion}`}
                  </span>
                  {candidate.publishedAt && (
                    <span className="text-[11px] text-slate-400 tabular-nums">
                      Veröffentlicht: {formatDateTime(candidate.publishedAt)}
                    </span>
                  )}
                </div>
                <h3 className="font-display text-base font-bold text-white">
                  {candidate.releaseName}
                </h3>
                <p className="text-xs text-slate-400 tabular-nums">
                  Installiert: v{candidate.currentVersion}
                  {candidate.currentCommitSha
                    ? ` (${candidate.currentCommitSha.slice(0, 7)})`
                    : ''}{' '}
                  → Neu auf GitHub: v{candidate.latestVersion}
                  {candidate.latestCommitSha ? ` (${candidate.latestCommitSha.slice(0, 7)})` : ''}
                </p>
              </div>

              {candidate.htmlUrl && (
                <a
                  href={candidate.htmlUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-lg bg-[#121722] hover:bg-slate-800 border border-slate-700 text-xs text-slate-200 hover:text-amber-300 flex items-center gap-1.5 shrink-0 w-fit"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-amber-400" />
                  <span>Auf GitHub ansehen</span>
                </a>
              )}
            </div>

            {candidate.changelog && (
              <div className="p-3.5 rounded-lg bg-[#0B0E14] border border-slate-800 text-xs text-slate-300 whitespace-pre-wrap max-h-48 overflow-y-auto font-mono">
                {candidate.changelog}
              </div>
            )}

            {declinedUpdate ? (
              <div className="p-3.5 rounded-lg bg-slate-900/70 border border-slate-700 text-xs text-slate-300 flex flex-wrap items-center justify-between gap-3">
                <span>
                  Du hast ausgewählt, dieses Update vorerst <strong>nicht zu installieren</strong>.
                  Deine aktuelle Installation bleibt unverändert.
                </span>
                <button
                  type="button"
                  onClick={() => setDeclinedUpdate(false)}
                  className="px-3 py-1.5 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/40 text-amber-300 font-medium transition-colors"
                >
                  Auswahl wieder öffnen
                </button>
              </div>
            ) : (
              <div className="pt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-slate-800/80">
                <p className="text-xs text-slate-300">
                  Möchtest du dieses Update jetzt von GitHub herunterladen und installieren?
                </p>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleSkipUpdate()}
                    disabled={installing || skipping}
                    className="px-4 py-2 rounded-lg bg-[#121722] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition-colors disabled:opacity-60"
                  >
                    <SkipForward className="w-3.5 h-3.5 text-slate-400" />
                    <span>{skipping ? 'Speichere...' : 'Nicht installieren'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleInstallUpdate()}
                    disabled={installing || skipping}
                    className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 text-xs font-semibold flex items-center gap-2 transition-colors"
                  >
                    <Download className={`w-4 h-4 ${installing ? 'animate-bounce' : ''}`} />
                    <span>
                      {installing
                        ? 'Lade von GitHub & installiere...'
                        : 'Herunterladen & Installieren'}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Aufklappbare GitHub-Repository- & Token-Konfiguration */}
      <div className="bg-[#121722] border border-slate-800/80 rounded-xl overflow-hidden">
        <button
          type="button"
          aria-expanded={repoSettingsOpen}
          onClick={() => setRepoSettingsOpen((prev) => !prev)}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-900/60 transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-slate-800/80 border border-slate-700/80 flex items-center justify-center shrink-0">
              <Settings2 className="w-4 h-4 text-amber-400" />
            </div>
            <div className="min-w-0">
              <p className="font-display text-sm font-semibold text-white">
                GitHub-Quelle &amp; Zugangsdaten konfigurieren
              </p>
              <p className="text-xs text-slate-400 truncate">
                Repository, Branch oder optionalen GitHub-Token für private Repositories festlegen
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-400 shrink-0">
            <span className="hidden sm:inline">
              {repoSettingsOpen ? 'Zuklappen' : 'Aufklappen'}
            </span>
            {repoSettingsOpen ? (
              <ChevronUp className="w-4 h-4 text-slate-300" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-300" />
            )}
          </div>
        </button>

        {repoSettingsOpen && (
          <form
            onSubmit={handleSaveRepoConfig}
            className="px-4 pb-4 pt-3 border-t border-slate-800/80 space-y-4 bg-[#0F141E]/60"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="block space-y-1.5 text-xs">
                <span className="text-slate-300 font-medium">
                  GitHub Repository (Besitzer/Name oder URL)
                </span>
                <input
                  type="text"
                  value={repoInput}
                  onChange={(e) => setRepoInput(e.target.value)}
                  placeholder="EntenMedia/EntenCenter2"
                  className="w-full bg-[#121722] border border-slate-800 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400 font-mono"
                />
              </label>

              <label className="block space-y-1.5 text-xs">
                <span className="text-slate-300 font-medium">Branch</span>
                <input
                  type="text"
                  value={branchInput}
                  onChange={(e) => setBranchInput(e.target.value)}
                  placeholder="main"
                  className="w-full bg-[#121722] border border-slate-800 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400 font-mono"
                />
              </label>
            </div>

            <div className="space-y-1.5">
              <label className="block space-y-1.5 text-xs">
                <span className="text-slate-300 font-medium flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                  <span>GitHub Personal Access Token (optional, für private Repositories)</span>
                </span>
                <input
                  type="password"
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder={
                    config?.hasGithubToken
                      ? '•••••••••••• (Token bereits verschlüsselt gespeichert — leer lassen zum Beibehalten)'
                      : 'github_pat_... oder ghp_...'
                  }
                  className="w-full bg-[#121722] border border-slate-800 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400 font-mono"
                />
              </label>
              <p className="text-[11px] text-slate-500">
                Wird AES-256-GCM-verschlüsselt in den zentralen NAS-Einstellungen gespeichert und
                nie im Klartext zurückgegeben.
              </p>
            </div>

            {settingsNotice && (
              <p className="text-xs text-emerald-300 font-medium">{settingsNotice}</p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              {config?.hasGithubToken ? (
                <button
                  type="button"
                  onClick={() => void handleClearToken()}
                  disabled={savingSettings}
                  className="px-3 py-2 rounded-lg bg-rose-950/40 hover:bg-rose-900/50 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-1.5 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Gespeicherten Token entfernen</span>
                </button>
              ) : (
                <span />
              )}

              <button
                type="submit"
                disabled={savingSettings}
                className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 text-xs font-semibold transition-colors"
              >
                {savingSettings ? 'Speichere...' : 'GitHub-Einstellungen speichern'}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Über das EntenCenter Infokarte */}
      <div className="p-5 bg-[#121722] border border-slate-800/80 rounded-xl space-y-2">
        <h3 className="font-display text-sm font-semibold text-white">Über das EntenCenter</h3>
        <p className="text-xs text-slate-400 leading-relaxed">
          EntenCenter ist dein zentrales Zero-Local-Footprint NAS-Mediacenter für Filme, Serien,
          Musik, Bilder, DE/AT-Film- &amp; Serienkalender, Smart-Home-Steuerung und automatische
          Enten-Empfehlungen. Updates werden direkt über das verbundene GitHub-Repository bezogen.
        </p>
      </div>
    </div>
  );
};
