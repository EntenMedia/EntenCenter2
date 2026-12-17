import React, { useCallback, useEffect, useState } from 'react';
import {
  cleanHostOnly,
  copyTextToClipboard,
  generateSmartHomeWebhookToken,
  getEffectiveNasOrigin,
  getNasBaseUrl,
  nasFetch,
  readAllLocalProvisionedBackends,
  readFileFromNasBridge,
  readLocalBridgeSmartHomeStore,
  readLocalProvisionedBackendForHost,
  sanitizeNasPortForProtocol,
  saveLocalBridgeSmartHomeStore,
  type SmartHomeBridgeStoreRecord,
  toPublicSmartHomeSnapshotFromBridge,
  writeFileToNasBridge,
} from '../lib/nasClient';
import { isLocalFallbackToken, readLocalOnboardingBuffer } from '../lib/localBufferStore';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Copy,
  Eye,
  EyeOff,
  Gauge,
  Home,
  Mic,
  Minus,
  Pause,
  Play,
  Plus,
  Power,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Save,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  NasMediaItem,
  NasUser,
  SmartHomeRemoteState,
  SmartHomeSnapshot,
  SmartHomeSource,
} from '../types/marcente';

interface SmartHomeSectionProps {
  user: NasUser;
  token: string;
  isOpen: boolean;
  onToggleOpen: () => void;
  libraryItems: NasMediaItem[];
  liveRemoteState?: SmartHomeRemoteState | null;
  onRemoteStateChange?: (next: SmartHomeRemoteState) => void;
}

const SPEED_PRESETS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;
const VOLUME_PRESETS = [25, 50, 75, 100] as const;

function formatSpeedLabel(rate: number): string {
  const rounded = Math.round(rate * 100) / 100;
  return `${Number.isInteger(rounded) ? `${rounded}.0` : rounded}x`;
}

async function safeParseJsonResponse<T>(res: Response): Promise<T | null> {
  try {
    const raw = await res.text();
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('<')) return null;
    return JSON.parse(trimmed) as T;
  } catch {
    return null;
  }
}

const SOURCE_LABELS: Record<SmartHomeSource, string> = {
  google_home: 'Google Home',
  alexa: 'Amazon Alexa',
  home_assistant: 'Home Assistant',
  app: 'EntenCenter App',
};

const SmartHomeSectionComponent: React.FC<SmartHomeSectionProps> = ({
  user,
  token,
  isOpen,
  onToggleOpen,
  libraryItems,
  liveRemoteState,
  onRemoteStateChange,
}) => {
  const [snapshot, setSnapshot] = useState<SmartHomeSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tokenBusy, setTokenBusy] = useState<'reveal' | 'copy' | 'rotate' | null>(null);
  const [testing, setTesting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [googleEnabled, setGoogleEnabled] = useState(true);
  const [alexaEnabled, setAlexaEnabled] = useState(true);
  const [deviceName, setDeviceName] = useState('EntenCenter NAS Player');
  const [roomName, setRoomName] = useState('Wohnzimmer');
  const [invocationName, setInvocationName] = useState('entencenter');

  const [fullWebhookToken, setFullWebhookToken] = useState<string | null>(null);
  const [showWebhookToken, setShowWebhookToken] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [voiceMediaQuery, setVoiceMediaQuery] = useState<string>(
    libraryItems[0]?.title ?? ''
  );

  const isAdmin = user.role === 'admin';
  const isBridgeMode = isLocalFallbackToken(token);

  const resolveBridgeForSmartHome = useCallback(() => {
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

  const originUrl = (() => {
    const savedBase = getNasBaseUrl();
    if (savedBase) return savedBase;
    if (isBridgeMode) {
      const { host } = resolveBridgeForSmartHome();
      if (host) return `http://${host}:3000`;
    }
    return getEffectiveNasOrigin();
  })();
  const googleEndpointUrl = `${originUrl}/api/smarthome/google`;
  const alexaEndpointUrl = `${originUrl}/api/smarthome/alexa`;

  const applySnapshot = useCallback((data: SmartHomeSnapshot) => {
    setSnapshot(data);
    setGoogleEnabled(data.config.googleHomeEnabled);
    setAlexaEnabled(data.config.alexaEnabled);
    setDeviceName(data.config.deviceName);
    setRoomName(data.config.roomName);
    setInvocationName(data.config.alexaInvocationName);
  }, []);

  const readOrInitBridgeSmartHomeStore = useCallback(async (): Promise<SmartHomeBridgeStoreRecord> => {
    let localStore = readLocalBridgeSmartHomeStore();
    const { conn, host, pass, protocol, useTls, port, backendRoot } = resolveBridgeForSmartHome();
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
        targetPath: `${backendRoot}/config/smarthome.json`,
      }).catch(() => null);
      if (remoteRes?.ok && remoteRes.content) {
        try {
          const parsed = JSON.parse(remoteRes.content) as Partial<SmartHomeBridgeStoreRecord>;
          if (parsed && typeof parsed.webhookToken === 'string' && parsed.webhookToken.trim()) {
            localStore = saveLocalBridgeSmartHomeStore(parsed);
            return localStore;
          }
        } catch {
          // Fehlerhafte Remote-Datei ignorieren und lokalen Stand sichern
        }
      } else {
        // Noch keine smarthome.json auf dem NAS vorhanden -> initialen Stand auf dem NAS anlegen
        await writeFileToNasBridge({
          protocol,
          host,
          port,
          shareOrPath: protocol === 'fritz_upnp' ? 'FRITZ.NAS' : conn?.shareOrPath || '/',
          username: conn?.username || '',
          password: pass,
          fritzPassword: pass,
          useTls,
          targetPath: `${backendRoot}/config/smarthome.json`,
          content: JSON.stringify(localStore, null, 2),
          contentType: 'application/json; charset=utf-8',
          createParentDirs: true,
        }).catch(() => null);
      }
    }
    return localStore;
  }, [resolveBridgeForSmartHome]);

  const persistBridgeSmartHomeStore = useCallback(
    async (
      nextStore: SmartHomeBridgeStoreRecord
    ): Promise<{ savedRemote: boolean; remoteError?: string }> => {
      const savedLocal = saveLocalBridgeSmartHomeStore(nextStore);
      const { conn, host, pass, protocol, useTls, port, backendRoot } = resolveBridgeForSmartHome();
      if (!host || !pass) {
        return { savedRemote: false };
      }
      const wr = await writeFileToNasBridge({
        protocol,
        host,
        port,
        shareOrPath: protocol === 'fritz_upnp' ? 'FRITZ.NAS' : conn?.shareOrPath || '/',
        username: conn?.username || '',
        password: pass,
        fritzPassword: pass,
        useTls,
        targetPath: `${backendRoot}/config/smarthome.json`,
        content: JSON.stringify(savedLocal, null, 2),
        contentType: 'application/json; charset=utf-8',
        createParentDirs: true,
      }).catch(() => null);
      if (!wr?.ok) {
        return {
          savedRemote: false,
          remoteError: wr?.error || 'Konnte Smart-Home-Daten nicht direkt auf das NAS schreiben.',
        };
      }
      return { savedRemote: true };
    },
    [resolveBridgeForSmartHome]
  );

  const loadSmartHome = useCallback(async () => {
    if (isBridgeMode) {
      setLoading(true);
      try {
        const localImmediate = readLocalBridgeSmartHomeStore();
        applySnapshot(toPublicSmartHomeSnapshotFromBridge(localImmediate));
        const synced = await readOrInitBridgeSmartHomeStore();
        applySnapshot(toPublicSmartHomeSnapshotFromBridge(synced));
      } catch {
        applySnapshot(toPublicSmartHomeSnapshotFromBridge(readLocalBridgeSmartHomeStore()));
      } finally {
        setLoading(false);
      }
      return;
    }

    setLoading(true);
    try {
      const res = await nasFetch('/api/nas/smarthome', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await safeParseJsonResponse<SmartHomeSnapshot>(res);
        if (data?.config && data?.remoteState) {
          applySnapshot(data);
        }
      }
    } catch {
      // Netzwerkfehler still tolerieren
    } finally {
      setLoading(false);
    }
  }, [isBridgeMode, token, applySnapshot, readOrInitBridgeSmartHomeStore]);

  useEffect(() => {
    void loadSmartHome();
  }, [loadSmartHome]);

  useEffect(() => {
    if (!voiceMediaQuery && libraryItems[0]?.title) {
      setVoiceMediaQuery(libraryItems[0].title);
    }
  }, [libraryItems, voiceMediaQuery]);

  // Wenn via WebSocket ein neuer Smart-Home-Befehl eintrifft, Logliste und Status synchron halten
  useEffect(() => {
    if (!isBridgeMode && liveRemoteState?.commandSeq) {
      void loadSmartHome();
    }
  }, [isBridgeMode, liveRemoteState?.commandSeq, loadSmartHome]);

  const effectiveState = liveRemoteState ?? snapshot?.remoteState ?? null;
  const syncedVolume = effectiveState?.volume ?? 70;
  const syncedMuted = effectiveState?.muted ?? false;
  const syncedSpeed = effectiveState?.playbackRate ?? 1;

  const [draftVolume, setDraftVolume] = useState<number>(syncedVolume);
  const [draftSpeed, setDraftSpeed] = useState<number>(syncedSpeed);

  useEffect(() => {
    setDraftVolume(syncedVolume);
  }, [syncedVolume]);

  useEffect(() => {
    setDraftSpeed(syncedSpeed);
  }, [syncedSpeed]);

  const sendAppSmartHomeCommand = async (
    commandKey: string,
    payload: Record<string, unknown>,
    successLabel?: string
  ) => {
    if (isBridgeMode) {
      setTesting(commandKey);
      setError(null);
      if (successLabel) setNotice(null);
      try {
        const current = readLocalBridgeSmartHomeStore();
        const now = new Date().toISOString();
        const nextState: SmartHomeRemoteState = { ...current.remoteState };
        let cmdLabel = 'Steuerung';
        let cmdDetail = 'App-Steuerung';
        const action = String(payload.action || '');
        if (action === 'play') {
          nextState.powerOn = true;
          nextState.playbackState = 'PLAYING';
          cmdLabel = 'PLAY';
          cmdDetail = 'Wiedergabe gestartet';
        } else if (action === 'pause') {
          nextState.playbackState = 'PAUSED';
          cmdLabel = 'PAUSE';
          cmdDetail = 'Wiedergabe pausiert';
        } else if (action === 'volume_set' && typeof payload.volume === 'number') {
          const vol = Math.max(0, Math.min(100, Math.round(payload.volume)));
          nextState.volume = vol;
          nextState.muted = vol === 0 ? true : false;
          cmdLabel = 'VOLUME';
          cmdDetail = `Lautstärke ${vol}%`;
        } else if (action === 'mute') {
          const muted = Boolean(payload.muted);
          nextState.muted = muted;
          cmdLabel = muted ? 'MUTE' : 'UNMUTE';
          cmdDetail = muted ? 'Stummgeschaltet' : 'Ton aktiviert';
        } else if (action === 'speed_set' && typeof payload.playbackRate === 'number') {
          const rate = Math.max(0.5, Math.min(2, Math.round(payload.playbackRate * 100) / 100));
          nextState.playbackRate = rate;
          cmdLabel = 'SPEED';
          cmdDetail = `Geschwindigkeit ${formatSpeedLabel(rate)}`;
        }
        nextState.lastCommand = cmdDetail;
        nextState.lastCommandSource = 'app';
        nextState.lastCommandAt = now;
        nextState.commandSeq = (nextState.commandSeq ?? 0) + 1;

        const nextStore: SmartHomeBridgeStoreRecord = {
          ...current,
          updatedAt: now,
          remoteState: nextState,
          recentLogs: [
            {
              id: `sh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              source: 'app' as const,
              intent: `app.${action || 'command'}`,
              command: cmdLabel,
              detail: cmdDetail,
              timestamp: now,
            },
            ...current.recentLogs,
          ].slice(0, 20),
        };
        const saved = saveLocalBridgeSmartHomeStore(nextStore);
        applySnapshot(toPublicSmartHomeSnapshotFromBridge(saved));
        onRemoteStateChange?.(saved.remoteState);
        void persistBridgeSmartHomeStore(saved);
        if (successLabel) {
          setNotice(successLabel);
        }
      } catch {
        setError('Smart-Home-Status konnte lokal nicht aktualisiert werden.');
      } finally {
        setTesting(null);
      }
      return;
    }

    setTesting(commandKey);
    setError(null);
    if (successLabel) setNotice(null);
    try {
      const res = await nasFetch('/api/nas/smarthome/command', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ source: 'app', ...payload }),
      });
      const data = await safeParseJsonResponse<SmartHomeSnapshot & { error?: string }>(res);
      if (!res.ok || !data) {
        setError(data?.error || 'Smart-Home-Befehl konnte nicht ausgeführt werden.');
        return;
      }
      if (data.config && data.remoteState) {
        applySnapshot(data);
        onRemoteStateChange?.(data.remoteState);
      }
      if (successLabel) {
        setNotice(successLabel);
      }
    } catch {
      setError('Smart-Home-Steuerung über das NAS fehlgeschlagen.');
    } finally {
      setTesting(null);
    }
  };

  const copyText = async (key: string, value: string) => {
    setError(null);
    const ok = await copyTextToClipboard(value, 'EntenCenter SmartHome');
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2000);
      return;
    }
    if (key === 'webhookToken') {
      setShowWebhookToken(true);
      setError('Automatisches Kopieren blockiert — Token wurde zum Markieren eingeblendet.');
    } else {
      setError('Kopieren in die Zwischenablage wurde vom Gerät blockiert.');
    }
  };

  const resolveWebhookToken = useCallback(async (): Promise<string | null> => {
    if (fullWebhookToken) return fullWebhookToken;

    if (isBridgeMode) {
      const store = await readOrInitBridgeSmartHomeStore();
      setFullWebhookToken(store.webhookToken);
      applySnapshot(toPublicSmartHomeSnapshotFromBridge(store));
      return store.webhookToken;
    }

    const res = await nasFetch('/api/nas/smarthome/token', {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await safeParseJsonResponse<{ webhookToken?: string; error?: string }>(res);
    if (!res.ok || !data?.webhookToken) {
      throw new Error(
        data?.error ||
          'Webhook-Token konnte vom NAS-Server nicht abgerufen werden (Server-Verbindung oder Admin-Rechte prüfen).'
      );
    }
    setFullWebhookToken(data.webhookToken);
    return data.webhookToken;
  }, [fullWebhookToken, isBridgeMode, token, readOrInitBridgeSmartHomeStore, applySnapshot]);

  const handleRevealToken = async () => {
    if (!isAdmin || tokenBusy) return;
    setError(null);
    if (showWebhookToken && fullWebhookToken) {
      setShowWebhookToken(false);
      return;
    }
    if (fullWebhookToken) {
      setShowWebhookToken(true);
      return;
    }
    setTokenBusy('reveal');
    try {
      const resolved = await resolveWebhookToken();
      if (resolved) {
        setShowWebhookToken(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Webhook-Token konnte nicht geladen werden.');
    } finally {
      setTokenBusy(null);
    }
  };

  const handleCopyWebhookToken = async () => {
    if (!isAdmin || tokenBusy) return;
    setError(null);
    if (fullWebhookToken) {
      await copyText('webhookToken', fullWebhookToken);
      return;
    }
    setTokenBusy('copy');
    try {
      const resolved = await resolveWebhookToken();
      if (resolved) {
        await copyText('webhookToken', resolved);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Webhook-Token konnte zum Kopieren nicht geladen werden.'
      );
    } finally {
      setTokenBusy(null);
    }
  };

  const handleRotateToken = async () => {
    if (!isAdmin || tokenBusy) return;
    setError(null);
    setNotice(null);
    setTokenBusy('rotate');

    if (isBridgeMode) {
      try {
        const current = await readOrInitBridgeSmartHomeStore();
        const nextToken = generateSmartHomeWebhookToken();
        const nextStore: SmartHomeBridgeStoreRecord = {
          ...current,
          webhookToken: nextToken,
          updatedAt: new Date().toISOString(),
        };
        const { savedRemote, remoteError } = await persistBridgeSmartHomeStore(nextStore);
        setFullWebhookToken(nextToken);
        setShowWebhookToken(true);
        applySnapshot(toPublicSmartHomeSnapshotFromBridge(nextStore));
        if (remoteError) {
          setNotice(
            'Neuer Bearer-Token lokal generiert (Hinweis: NAS-Synchronisation aktuell nicht bestätigt).'
          );
        } else {
          setNotice(
            savedRemote
              ? 'Neuer Smart-Home Bearer-Token generiert und auf dem NAS gespeichert.'
              : 'Neuer Smart-Home Bearer-Token generiert.'
          );
        }
      } catch {
        setError('Neuer Smart-Home Bearer-Token konnte nicht generiert werden.');
      } finally {
        setTokenBusy(null);
      }
      return;
    }

    try {
      const res = await nasFetch('/api/nas/smarthome/rotate-token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: '{}',
      });
      const data = await safeParseJsonResponse<{
        webhookToken?: string;
        snapshot?: SmartHomeSnapshot;
        error?: string;
      }>(res);
      if (!res.ok || !data?.webhookToken || !data?.snapshot) {
        setError(data?.error || 'Token konnte nicht erneuert werden.');
        return;
      }
      setFullWebhookToken(data.webhookToken);
      setShowWebhookToken(true);
      applySnapshot(data.snapshot);
      setNotice('Neuer Smart-Home Bearer-Token generiert. Bitte in Google Home / Alexa aktualisieren.');
    } catch {
      setError('Verbindung zum NAS beim Token-Wechsel fehlgeschlagen.');
    } finally {
      setTokenBusy(null);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setSaving(true);
    setError(null);
    setNotice(null);

    if (isBridgeMode) {
      try {
        const current = await readOrInitBridgeSmartHomeStore();
        const nextStore: SmartHomeBridgeStoreRecord = {
          ...current,
          googleHomeEnabled: googleEnabled,
          alexaEnabled,
          deviceName: deviceName.trim() || 'EntenCenter NAS Player',
          roomName: roomName.trim() || 'Wohnzimmer',
          alexaInvocationName:
            invocationName
              .trim()
              .toLowerCase()
              .replace(/[^a-z0-9äöüß -]/gi, '')
              .slice(0, 32) || 'entencenter',
          updatedAt: new Date().toISOString(),
        };
        const { savedRemote, remoteError } = await persistBridgeSmartHomeStore(nextStore);
        applySnapshot(toPublicSmartHomeSnapshotFromBridge(nextStore));
        if (remoteError) {
          setError(remoteError);
        } else {
          setNotice(
            savedRemote
              ? 'Smart-Home-Konfiguration im Storage-Bridge-Modus auf dem NAS gespeichert.'
              : 'Smart-Home-Gerätenamen für Storage-Bridge lokal übernommen.'
          );
        }
      } catch {
        setError('Smart-Home-Einstellungen konnten nicht gespeichert werden.');
      } finally {
        setSaving(false);
      }
      return;
    }

    try {
      const res = await nasFetch('/api/nas/smarthome/config', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          googleHomeEnabled: googleEnabled,
          alexaEnabled,
          deviceName: deviceName.trim() || 'EntenCenter NAS Player',
          roomName: roomName.trim() || 'Wohnzimmer',
          alexaInvocationName: invocationName.trim() || 'entencenter',
        }),
      });
      const data = await safeParseJsonResponse<{ snapshot?: SmartHomeSnapshot; error?: string }>(res);
      if (!res.ok || !data?.snapshot) {
        setError(data?.error || 'Smart-Home-Einstellungen konnten nicht gespeichert werden.');
        return;
      }
      applySnapshot(data.snapshot);
      setNotice('Smart-Home-Konfiguration (Google Home & Amazon Alexa) auf dem NAS gespeichert.');
    } catch {
      setError('Verbindung zum NAS fehlgeschlagen.');
    } finally {
      setSaving(false);
    }
  };

  const runGoogleFulfillmentTest = async (
    testId: string,
    bodyPayload: Record<string, unknown>,
    successLabel: string
  ) => {
    if (isBridgeMode) {
      setNotice('Live-Webhook-Tests für Google Home benötigen den optionalen EntenCenter :3000-Server.');
      return;
    }
    setTesting(testId);
    setError(null);
    setNotice(null);
    try {
      const res = await nasFetch('/api/smarthome/google', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(bodyPayload),
      });
      const data = await safeParseJsonResponse<{ error?: string }>(res);
      if (!res.ok) {
        setError(data?.error || 'Google Home Testbefehl fehlgeschlagen.');
        return;
      }
      setNotice(successLabel);
      await loadSmartHome();
    } catch {
      setError('Google Home Fulfillment-Endpunkt nicht erreichbar.');
    } finally {
      setTesting(null);
    }
  };

  const runAlexaDirectiveTest = async (
    testId: string,
    directive: Record<string, unknown>,
    successLabel: string
  ) => {
    if (isBridgeMode) {
      setNotice('Live-Webhook-Tests für Amazon Alexa benötigen den optionalen EntenCenter :3000-Server.');
      return;
    }
    setTesting(testId);
    setError(null);
    setNotice(null);
    try {
      const res = await nasFetch('/api/smarthome/alexa', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ directive }),
      });
      const data = await safeParseJsonResponse<{ event?: { payload?: { message?: string } } }>(res);
      if (!res.ok) {
        setError(
          data?.event?.payload?.message || 'Amazon Alexa Test-Direktive fehlgeschlagen.'
        );
        return;
      }
      setNotice(successLabel);
      await loadSmartHome();
    } catch {
      setError('Amazon Alexa Skill-Endpunkt nicht erreichbar.');
    } finally {
      setTesting(null);
    }
  };

  const homeAssistantYaml = `rest_command:
  entencenter_google_pause:
    url: "${googleEndpointUrl}"
    method: POST
    headers:
      authorization: "Bearer ${fullWebhookToken || '<DEIN_SMARTHOME_TOKEN>'}"
      content-type: "application/json"
    payload: '{"requestId":"ha-pause","inputs":[{"intent":"action.devices.EXECUTE","payload":{"commands":[{"devices":[{"id":"entencenter-nas-player"}],"execution":[{"command":"action.devices.commands.mediaPause"}]}]}}]}'
  entencenter_alexa_play_title:
    url: "${alexaEndpointUrl}"
    method: POST
    headers:
      authorization: "Bearer ${fullWebhookToken || '<DEIN_SMARTHOME_TOKEN>'}"
      content-type: "application/json"
    payload: '{"directive":{"header":{"namespace":"Alexa.RemoteVideoPlayer","name":"SearchAndPlay","messageId":"ha-play","payloadVersion":"3"},"endpoint":{"endpointId":"entencenter-nas-player"},"payload":{"entities":[{"type":"Video","value":"${voiceMediaQuery || 'Nachtlinie Berlin'}"}]}}}'`;

  return (
    <section
      data-dp-accordion-section="true"
      data-dp-open={isOpen ? 'true' : undefined}
      className="bg-[#121722] border border-slate-800/80 rounded-2xl overflow-hidden"
    >
      <button
        type="button"
        data-dp-section-header="true"
        onClick={onToggleOpen}
        aria-expanded={isOpen}
        className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-800/25 transition-colors"
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <span className="w-9 h-9 rounded-xl bg-[#0B0E14] border border-slate-800 text-amber-400 flex items-center justify-center shrink-0">
            <Home className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <h3 className="font-display text-sm sm:text-base font-semibold text-white truncate">
              Smart Home (Google Home &amp; Amazon Alexa)
            </h3>
            <p className="text-xs text-slate-400 truncate mt-0.5">
              Google Home: {googleEnabled ? 'Aktiv' : 'Aus'} · Amazon Alexa:{' '}
              {alexaEnabled ? 'Aktiv' : 'Aus'} · Gerät: {deviceName} ({roomName})
            </p>
          </div>
        </div>
        <ChevronDown
          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
            isOpen ? 'rotate-180 text-amber-400' : ''
          }`}
        />
      </button>

      {isOpen && (
        <div className="px-6 pb-6 pt-4 border-t border-slate-800/80 space-y-5">
          {/* Live-Statusleiste */}
          <div className="p-4 rounded-xl bg-[#0B0E14] border border-slate-800/80 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-xs">
            <div>
              <p className="text-slate-400">Player-Status</p>
              <p className="font-semibold text-white mt-0.5 flex items-center gap-1.5">
                <Power
                  className={`w-3.5 h-3.5 ${
                    effectiveState?.powerOn ? 'text-emerald-400' : 'text-slate-500'
                  }`}
                />
                <span>
                  {effectiveState?.powerOn
                    ? effectiveState.playbackState === 'PLAYING'
                      ? 'Spielt ab'
                      : effectiveState.playbackState === 'PAUSED'
                        ? 'Pausiert'
                        : 'Bereit'
                    : 'Standby'}
                </span>
              </p>
            </div>
            <div>
              <p className="text-slate-400">Lautstärke</p>
              <p className="font-mono font-semibold text-amber-400 mt-0.5 tabular-nums flex items-center gap-1.5">
                {syncedMuted ? (
                  <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" />
                )}
                <span>{syncedMuted ? 'Stumm' : `${syncedVolume}%`}</span>
              </p>
            </div>
            <div>
              <p className="text-slate-400">Geschwindigkeit</p>
              <p className="font-mono font-semibold text-amber-400 mt-0.5 tabular-nums flex items-center gap-1.5">
                <Gauge className="w-3.5 h-3.5" />
                <span>{formatSpeedLabel(syncedSpeed)}</span>
              </p>
            </div>
            <div>
              <p className="text-slate-400">Aktiver Titel</p>
              <p className="font-medium text-slate-200 mt-0.5 truncate">
                {effectiveState?.activeTitle || 'Kein Titel aktiv'}
              </p>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <p className="text-slate-400">Letzter Befehl</p>
              <p className="font-medium text-slate-200 mt-0.5 truncate">
                {effectiveState?.lastCommand
                  ? `${
                      effectiveState.lastCommandSource
                        ? SOURCE_LABELS[effectiveState.lastCommandSource]
                        : 'Smart Home'
                    }: ${effectiveState.lastCommand}`
                  : 'Noch keiner'}
              </p>
            </div>
          </div>

          {/* Direkte Mediensteuerung über smartHomeState (Lautstärke & Wiedergabegeschwindigkeit) */}
          <div className="p-4 rounded-xl bg-[#0B0E14] border border-slate-800/80 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <SlidersHorizontal className="w-4 h-4 text-amber-400 shrink-0" />
                <div className="min-w-0">
                  <h4 className="text-xs sm:text-sm font-semibold text-white">
                    Aktive Medien direkt steuern
                  </h4>
                  <p className="text-[11px] text-slate-400 truncate">
                    Synchronisiert Lautstärke &amp; Wiedergabegeschwindigkeit in Echtzeit über den{' '}
                    <span className="font-mono text-slate-300">smartHomeState</span>
                    {effectiveState?.activeTitle ? ` · Aktiv: ${effectiveState.activeTitle}` : ''}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={Boolean(testing)}
                  onClick={() =>
                    void sendAppSmartHomeCommand(
                      'app_play',
                      { action: 'play' },
                      'Wiedergabe über Smart-Home-Steuerung gestartet.'
                    )
                  }
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1 transition-colors whitespace-nowrap ${
                    effectiveState?.playbackState === 'PLAYING'
                      ? 'bg-amber-400 border-amber-300 text-slate-950 font-semibold'
                      : 'bg-[#121722] hover:bg-slate-800 border-slate-700 text-slate-200'
                  }`}
                >
                  <Play className="w-3 h-3" />
                  <span>Abspielen</span>
                </button>
                <button
                  type="button"
                  disabled={Boolean(testing)}
                  onClick={() =>
                    void sendAppSmartHomeCommand(
                      'app_pause',
                      { action: 'pause' },
                      'Wiedergabe über Smart-Home-Steuerung pausiert.'
                    )
                  }
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1 transition-colors whitespace-nowrap ${
                    effectiveState?.playbackState === 'PAUSED'
                      ? 'bg-amber-400 border-amber-300 text-slate-950 font-semibold'
                      : 'bg-[#121722] hover:bg-slate-800 border-slate-700 text-slate-200'
                  }`}
                >
                  <Pause className="w-3 h-3" />
                  <span>Pause</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Lautstärke-Steuerung */}
              <div className="p-3.5 rounded-xl bg-[#121722] border border-slate-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {syncedMuted ? (
                      <VolumeX className="w-4 h-4 text-rose-400 shrink-0" />
                    ) : (
                      <Volume2 className="w-4 h-4 text-amber-400 shrink-0" />
                    )}
                    <span className="text-xs font-semibold text-white">Lautstärke</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-amber-400 tabular-nums">
                      {syncedMuted ? 'Stumm' : `${draftVolume}%`}
                    </span>
                    <button
                      type="button"
                      disabled={Boolean(testing)}
                      onClick={() =>
                        void sendAppSmartHomeCommand('app_mute', {
                          action: 'mute',
                          muted: !syncedMuted,
                        })
                      }
                      className={`px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap ${
                        syncedMuted
                          ? 'bg-rose-500/20 border-rose-500/50 text-rose-200 hover:bg-rose-500/30'
                          : 'bg-[#0B0E14] border-slate-700 text-slate-300 hover:text-white'
                      }`}
                    >
                      {syncedMuted ? 'Ton an' : 'Stumm'}
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Lautstärke um 10% verringern"
                    disabled={Boolean(testing) || draftVolume <= 0}
                    onClick={() => {
                      const nextVol = Math.max(0, draftVolume - 10);
                      setDraftVolume(nextVol);
                      void sendAppSmartHomeCommand('app_vol_minus', {
                        action: 'volume_set',
                        volume: nextVol,
                      });
                    }}
                    className="p-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-slate-200 disabled:opacity-40 transition-colors"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>

                  <input
                    type="range"
                    aria-label="Lautstärke aktiver Medien"
                    min={0}
                    max={100}
                    step={1}
                    value={draftVolume}
                    onChange={(e) => setDraftVolume(Number(e.target.value))}
                    onMouseUp={() =>
                      void sendAppSmartHomeCommand('app_vol_slider', {
                        action: 'volume_set',
                        volume: draftVolume,
                      })
                    }
                    onTouchEnd={() =>
                      void sendAppSmartHomeCommand('app_vol_slider', {
                        action: 'volume_set',
                        volume: draftVolume,
                      })
                    }
                    onKeyUp={() =>
                      void sendAppSmartHomeCommand('app_vol_slider', {
                        action: 'volume_set',
                        volume: draftVolume,
                      })
                    }
                    className="flex-1 h-1.5 accent-amber-400 cursor-pointer"
                  />

                  <button
                    type="button"
                    aria-label="Lautstärke um 10% erhöhen"
                    disabled={Boolean(testing) || draftVolume >= 100}
                    onClick={() => {
                      const nextVol = Math.min(100, draftVolume + 10);
                      setDraftVolume(nextVol);
                      void sendAppSmartHomeCommand('app_vol_plus', {
                        action: 'volume_set',
                        volume: nextVol,
                      });
                    }}
                    className="p-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-slate-200 disabled:opacity-40 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {VOLUME_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      disabled={Boolean(testing)}
                      onClick={() => {
                        setDraftVolume(preset);
                        void sendAppSmartHomeCommand('app_vol_preset', {
                          action: 'volume_set',
                          volume: preset,
                        });
                      }}
                      className={`px-2.5 py-1 rounded-md border text-[11px] font-mono tabular-nums transition-colors ${
                        !syncedMuted && draftVolume === preset
                          ? 'bg-amber-400 border-amber-300 text-slate-950 font-semibold'
                          : 'bg-[#0B0E14] hover:bg-slate-800 border-slate-700 text-slate-300'
                      }`}
                    >
                      {preset}%
                    </button>
                  ))}
                </div>
              </div>

              {/* Wiedergabegeschwindigkeit */}
              <div className="p-3.5 rounded-xl bg-[#121722] border border-slate-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Gauge className="w-4 h-4 text-amber-400 shrink-0" />
                    <span className="text-xs font-semibold text-white">
                      Wiedergabegeschwindigkeit
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-amber-400 tabular-nums">
                      {formatSpeedLabel(draftSpeed)}
                    </span>
                    {draftSpeed !== 1 && (
                      <button
                        type="button"
                        disabled={Boolean(testing)}
                        onClick={() => {
                          setDraftSpeed(1);
                          void sendAppSmartHomeCommand('app_speed_reset', {
                            action: 'speed_set',
                            playbackRate: 1,
                          });
                        }}
                        className="px-2 py-1 rounded-md bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-300 flex items-center gap-1 whitespace-nowrap"
                      >
                        <RotateCcw className="w-3 h-3 text-amber-400" />
                        <span>1.0x</span>
                      </button>
                    )}
                  </div>
                </div>

                <input
                  type="range"
                  aria-label="Wiedergabegeschwindigkeit aktiver Medien"
                  min={0.5}
                  max={2}
                  step={0.05}
                  value={draftSpeed}
                  onChange={(e) => setDraftSpeed(Number(e.target.value))}
                  onMouseUp={() =>
                    void sendAppSmartHomeCommand('app_speed_slider', {
                      action: 'speed_set',
                      playbackRate: draftSpeed,
                    })
                  }
                  onTouchEnd={() =>
                    void sendAppSmartHomeCommand('app_speed_slider', {
                      action: 'speed_set',
                      playbackRate: draftSpeed,
                    })
                  }
                  onKeyUp={() =>
                    void sendAppSmartHomeCommand('app_speed_slider', {
                      action: 'speed_set',
                      playbackRate: draftSpeed,
                    })
                  }
                  className="w-full h-1.5 accent-amber-400 cursor-pointer"
                />

                <div className="flex flex-wrap items-center gap-1.5">
                  {SPEED_PRESETS.map((rate) => {
                    const active = Math.abs(draftSpeed - rate) < 0.01;
                    return (
                      <button
                        key={rate}
                        type="button"
                        disabled={Boolean(testing)}
                        onClick={() => {
                          setDraftSpeed(rate);
                          void sendAppSmartHomeCommand('app_speed_preset', {
                            action: 'speed_set',
                            playbackRate: rate,
                          });
                        }}
                        className={`px-2.5 py-1 rounded-md border text-[11px] font-mono tabular-nums transition-colors ${
                          active
                            ? 'bg-amber-400 border-amber-300 text-slate-950 font-semibold'
                            : 'bg-[#0B0E14] hover:bg-slate-800 border-slate-700 text-slate-300'
                        }`}
                      >
                        {formatSpeedLabel(rate)}
                      </button>
                    );
                  })}
                </div>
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

          {/* Konfiguration */}
          <form onSubmit={(e) => void handleSaveConfig(e)} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="p-4 rounded-xl bg-[#0B0E14] border border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-white">Google Home / Assistant</p>
                    <p className="text-[11px] text-slate-400">
                      Smart Home Graph (SYNC · QUERY · EXECUTE)
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!isAdmin}
                    onClick={() => setGoogleEnabled((v) => !v)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      googleEnabled
                        ? 'bg-amber-400 border-amber-300 text-slate-950'
                        : 'bg-[#121722] border-slate-700 text-slate-400'
                    } disabled:opacity-60`}
                  >
                    {googleEnabled ? 'Aktiviert' : 'Deaktiviert'}
                  </button>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Sprachbefehle: „Hey Google, pausiere {deviceName}“, „Hey Google, Lautstärke auf 50 %“,
                  „Hey Google, schalte {deviceName} ein“.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-[#0B0E14] border border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-white">Amazon Alexa Skill v3</p>
                    <p className="text-[11px] text-slate-400">
                      Discovery · PlaybackController · RemoteVideoPlayer
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!isAdmin}
                    onClick={() => setAlexaEnabled((v) => !v)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      alexaEnabled
                        ? 'bg-amber-400 border-amber-300 text-slate-950'
                        : 'bg-[#121722] border-slate-700 text-slate-400'
                    } disabled:opacity-60`}
                  >
                    {alexaEnabled ? 'Aktiviert' : 'Deaktiviert'}
                  </button>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Sprachbefehle: „Alexa, suche Geräte“, „Alexa, spiele Nachtlinie Berlin auf{' '}
                  {deviceName}“, „Alexa, nächster Titel auf {deviceName}“.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-300 mb-1">Smart-Home Gerätename</label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={deviceName}
                  onChange={(e) => setDeviceName(e.target.value)}
                  className="w-full px-3 py-2 bg-[#0B0E14] border border-slate-800 rounded-lg text-xs text-white disabled:opacity-60 focus:outline-none focus:border-amber-400"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Raum (Room Hint)</label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  className="w-full px-3 py-2 bg-[#0B0E14] border border-slate-800 rounded-lg text-xs text-white disabled:opacity-60 focus:outline-none focus:border-amber-400"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Alexa Aufrufname</label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={invocationName}
                  onChange={(e) => setInvocationName(e.target.value)}
                  className="w-full px-3 py-2 bg-[#0B0E14] border border-slate-800 rounded-lg text-xs text-white disabled:opacity-60 focus:outline-none focus:border-amber-400"
                />
              </div>
            </div>

            {isAdmin ? (
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? 'Speichere...' : 'Smart-Home-Daten speichern'}</span>
                </button>
              </div>
            ) : (
              <p className="text-[11px] text-slate-500">
                Gerätename, Plattform-Schalter und Webhook-Tokens können nur vom Administrator
                geändert werden. Du kannst unten direkt Sprachbefehle testen und den Status steuern.
              </p>
            )}
          </form>

          {/* Endpunkt-URLs & Webhook-Token (Einbindung) */}
          <div className="p-4 rounded-xl bg-[#0B0E14] border border-slate-800/80 space-y-3">
            <h4 className="text-xs font-semibold text-white">
              Endpunkte für Google Home, Amazon Alexa &amp; Home Assistant
            </h4>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-[#121722] border border-slate-800 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-400">Google Home Fulfillment URL</p>
                  <p className="font-mono text-amber-300 truncate">{googleEndpointUrl}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void copyText('googleUrl', googleEndpointUrl)}
                  className="px-2.5 py-1.5 rounded-md bg-[#0B0E14] border border-slate-700 text-[11px] text-slate-200 hover:text-white flex items-center gap-1 shrink-0 whitespace-nowrap"
                >
                  <Copy className="w-3 h-3 text-amber-400" />
                  <span>{copiedKey === 'googleUrl' ? 'Kopiert' : 'Kopieren'}</span>
                </button>
              </div>

              <div className="p-3 rounded-lg bg-[#121722] border border-slate-800 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-400">Amazon Alexa Skill Endpoint URL</p>
                  <p className="font-mono text-amber-300 truncate">{alexaEndpointUrl}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void copyText('alexaUrl', alexaEndpointUrl)}
                  className="px-2.5 py-1.5 rounded-md bg-[#0B0E14] border border-slate-700 text-[11px] text-slate-200 hover:text-white flex items-center gap-1 shrink-0 whitespace-nowrap"
                >
                  <Copy className="w-3 h-3 text-amber-400" />
                  <span>{copiedKey === 'alexaUrl' ? 'Kopiert' : 'Kopieren'}</span>
                </button>
              </div>
            </div>

            {isAdmin && (
              <div className="p-3 rounded-lg bg-[#121722] border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] text-slate-400">Bearer Webhook-Token (OAuth/Skill)</p>
                  {showWebhookToken && fullWebhookToken ? (
                    <input
                      type="text"
                      readOnly
                      aria-label="Bearer Webhook-Token"
                      value={fullWebhookToken}
                      onFocus={(e) => e.currentTarget.select()}
                      onClick={(e) => e.currentTarget.select()}
                      className="mt-0.5 w-full bg-[#0B0E14] border border-slate-700/80 rounded px-2 py-1 font-mono text-xs text-amber-200 select-all focus:outline-none focus:border-amber-400"
                    />
                  ) : (
                    <p className="font-mono text-slate-200 truncate mt-0.5">
                      {snapshot?.config.webhookTokenPreview || 'mc_sh_••••••••'}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={Boolean(tokenBusy)}
                    onClick={() => void handleRevealToken()}
                    className="px-2.5 py-1.5 rounded-md bg-[#0B0E14] border border-slate-700 text-[11px] text-slate-200 hover:text-white disabled:opacity-50 flex items-center gap-1 whitespace-nowrap"
                  >
                    {showWebhookToken ? (
                      <EyeOff className="w-3 h-3 text-slate-400" />
                    ) : (
                      <Eye className="w-3 h-3 text-amber-400" />
                    )}
                    <span>
                      {tokenBusy === 'reveal'
                        ? 'Lade...'
                        : showWebhookToken
                          ? 'Verbergen'
                          : 'Anzeigen'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(tokenBusy)}
                    onClick={() => void handleCopyWebhookToken()}
                    className="px-2.5 py-1.5 rounded-md bg-[#0B0E14] border border-slate-700 text-[11px] text-slate-200 hover:text-white disabled:opacity-50 flex items-center gap-1 whitespace-nowrap"
                  >
                    <Copy className="w-3 h-3 text-amber-400" />
                    <span>
                      {tokenBusy === 'copy'
                        ? 'Kopiere...'
                        : copiedKey === 'webhookToken'
                          ? 'Kopiert'
                          : 'Kopieren'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(tokenBusy)}
                    onClick={() => void handleRotateToken()}
                    className="px-2.5 py-1.5 rounded-md bg-[#0B0E14] border border-amber-400/50 text-[11px] text-amber-300 hover:bg-slate-800 disabled:opacity-50 flex items-center gap-1 whitespace-nowrap"
                  >
                    <RotateCw className={`w-3 h-3 ${tokenBusy === 'rotate' ? 'animate-spin' : ''}`} />
                    <span>{tokenBusy === 'rotate' ? 'Generiere...' : 'Neu generieren'}</span>
                  </button>
                </div>
              </div>
            )}

            <div className="pt-1 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] text-slate-400">
                  Home Assistant / Smart-Home Bridge (`configuration.yaml`)
                </p>
                <button
                  type="button"
                  onClick={() => void copyText('haYaml', homeAssistantYaml)}
                  className="text-[11px] text-amber-400 hover:text-amber-300 font-medium flex items-center gap-1 whitespace-nowrap"
                >
                  <Copy className="w-3 h-3" />
                  <span>{copiedKey === 'haYaml' ? 'YAML kopiert' : 'YAML kopieren'}</span>
                </button>
              </div>
              <pre className="p-3 rounded-lg bg-[#121722] border border-slate-800 text-[11px] font-mono text-slate-300 overflow-x-auto">
                {homeAssistantYaml}
              </pre>
            </div>
          </div>

          {/* Live Sprachbefehl- & Schnittstellen-Tester */}
          <div className="p-4 rounded-xl bg-[#0B0E14] border border-slate-800/80 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Mic className="w-4 h-4 text-amber-400 shrink-0" />
                <h4 className="text-xs font-semibold text-white">
                  Sprachbefehle &amp; Smart-Home-Schnittstelle direkt testen
                </h4>
              </div>
              <button
                type="button"
                onClick={() => void loadSmartHome()}
                disabled={loading}
                className="text-[11px] text-slate-400 hover:text-white flex items-center gap-1 whitespace-nowrap"
              >
                <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
                <span>Status aktualisieren</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Titel für Alexa Sprachbefehl wählen"
                value={voiceMediaQuery}
                onChange={(e) => setVoiceMediaQuery(e.target.value)}
                className="flex-1 min-w-[180px] px-3 py-2 rounded-lg bg-[#121722] border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-400"
              >
                {libraryItems.map((item) => (
                  <option key={item.id} value={item.title}>
                    {item.title} ({item.kind === 'series' ? 'Serie' : item.kind === 'music' ? 'Musik' : 'Film'})
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={Boolean(testing) || !alexaEnabled || !voiceMediaQuery}
                onClick={() =>
                  void runAlexaDirectiveTest(
                    'alexa_play',
                    {
                      header: {
                        namespace: 'Alexa.RemoteVideoPlayer',
                        name: 'SearchAndPlay',
                        messageId: `msg-${Date.now()}`,
                        payloadVersion: '3',
                      },
                      endpoint: { endpointId: 'entencenter-nas-player' },
                      payload: {
                        entities: [{ type: 'Video', value: voiceMediaQuery }],
                      },
                    },
                    `Alexa Sprachbefehl ausgeführt: „Spiele ${voiceMediaQuery} auf ${deviceName}“`
                  )
                }
                className="px-3 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>„Alexa, spiele Titel“</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={Boolean(testing) || !googleEnabled}
                onClick={() =>
                  void runGoogleFulfillmentTest(
                    'gh_sync',
                    {
                      requestId: `sync-${Date.now()}`,
                      inputs: [{ intent: 'action.devices.SYNC' }],
                    },
                    'Google Home SYNC erfolgreich: EntenCenter NAS Player an Google Assistant gemeldet.'
                  )
                }
                className="px-3 py-1.5 rounded-lg bg-[#121722] hover:bg-slate-800 border border-slate-700 disabled:opacity-50 text-xs text-slate-200 whitespace-nowrap"
              >
                Google Home SYNC
              </button>

              <button
                type="button"
                disabled={Boolean(testing) || !googleEnabled}
                onClick={() =>
                  void runGoogleFulfillmentTest(
                    'gh_pause',
                    {
                      requestId: `pause-${Date.now()}`,
                      inputs: [
                        {
                          intent: 'action.devices.EXECUTE',
                          payload: {
                            commands: [
                              {
                                devices: [{ id: 'entencenter-nas-player' }],
                                execution: [{ command: 'action.devices.commands.mediaPause' }],
                              },
                            ],
                          },
                        },
                      ],
                    },
                    'Google Home Befehl: Wiedergabe pausiert.'
                  )
                }
                className="px-3 py-1.5 rounded-lg bg-[#121722] hover:bg-slate-800 border border-slate-700 disabled:opacity-50 text-xs text-slate-200 flex items-center gap-1.5 whitespace-nowrap"
              >
                <Pause className="w-3 h-3 text-amber-400" />
                <span>„Hey Google, Pause“</span>
              </button>

              <button
                type="button"
                disabled={Boolean(testing) || !googleEnabled}
                onClick={() =>
                  void runGoogleFulfillmentTest(
                    'gh_resume',
                    {
                      requestId: `resume-${Date.now()}`,
                      inputs: [
                        {
                          intent: 'action.devices.EXECUTE',
                          payload: {
                            commands: [
                              {
                                devices: [{ id: 'entencenter-nas-player' }],
                                execution: [{ command: 'action.devices.commands.mediaResume' }],
                              },
                            ],
                          },
                        },
                      ],
                    },
                    'Google Home Befehl: Wiedergabe fortgesetzt.'
                  )
                }
                className="px-3 py-1.5 rounded-lg bg-[#121722] hover:bg-slate-800 border border-slate-700 disabled:opacity-50 text-xs text-slate-200 flex items-center gap-1.5 whitespace-nowrap"
              >
                <Play className="w-3 h-3 text-amber-400" />
                <span>„Hey Google, Weiter“</span>
              </button>

              <button
                type="button"
                disabled={Boolean(testing) || !alexaEnabled}
                onClick={() =>
                  void runAlexaDirectiveTest(
                    'alexa_discover',
                    {
                      header: {
                        namespace: 'Alexa.Discovery',
                        name: 'Discover',
                        messageId: `disc-${Date.now()}`,
                        payloadVersion: '3',
                      },
                      payload: {},
                    },
                    'Amazon Alexa Discover erfolgreich: EntenCenter Endpunkt gemeldet.'
                  )
                }
                className="px-3 py-1.5 rounded-lg bg-[#121722] hover:bg-slate-800 border border-slate-700 disabled:opacity-50 text-xs text-slate-200 whitespace-nowrap"
              >
                Alexa Geräte-Suche
              </button>

              <button
                type="button"
                disabled={Boolean(testing) || !alexaEnabled}
                onClick={() =>
                  void runAlexaDirectiveTest(
                    'alexa_vol',
                    {
                      header: {
                        namespace: 'Alexa.Speaker',
                        name: 'SetVolume',
                        messageId: `vol-${Date.now()}`,
                        payloadVersion: '3',
                      },
                      endpoint: { endpointId: 'entencenter-nas-player' },
                      payload: { volume: 50, volumeDefault: false },
                    },
                    'Alexa Befehl: Lautstärke auf 50 % gesetzt.'
                  )
                }
                className="px-3 py-1.5 rounded-lg bg-[#121722] hover:bg-slate-800 border border-slate-700 disabled:opacity-50 text-xs text-slate-200 whitespace-nowrap"
              >
                „Alexa, Lautstärke 50 %“
              </button>
            </div>
          </div>

          {/* Protokoll der letzten Smart-Home-Befehle */}
          {snapshot && snapshot.recentLogs.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-400">
                Letzte Smart-Home-Ereignisse
              </p>
              <div className="divide-y divide-slate-800/70 border border-slate-800/80 rounded-xl bg-[#0B0E14] px-3">
                {snapshot.recentLogs.slice(0, 5).map((entry) => (
                  <div
                    key={entry.id}
                    className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-[11px] text-amber-400 shrink-0">
                        {SOURCE_LABELS[entry.source]}
                      </span>
                      <span className="text-slate-200 font-medium truncate">
                        {entry.command}
                      </span>
                      <span className="text-slate-500 truncate hidden sm:inline">
                        · {entry.detail}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
                      {new Date(entry.timestamp).toLocaleTimeString('de-DE', {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};

export const SmartHomeSection = React.memo(SmartHomeSectionComponent);
SmartHomeSection.displayName = 'SmartHomeSection';
