import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { QrCode, RefreshCw, Smartphone, Wifi, X } from 'lucide-react';
import {
  createNativeLocalTvRemoteSession,
  getNasBaseUrl,
  nasFetch,
  pollNativeLocalTvRemoteEvents,
} from '../lib/nasClient';
import { isLocalFallbackToken } from '../lib/localBufferStore';

export interface TvQrInputModalProps {
  open: boolean;
  authToken: string | null;
  fieldLabel: string;
  initialText?: string;
  onTextReceived: (nextText: string) => void;
  onSubmitAction?: () => void;
  onClose: () => void;
}

interface ActiveSessionInfo {
  mode: 'server' | 'native';
  code: string;
  secret: string;
  remoteUrl: string;
  qrDataUrl: string;
}

function dispatchSyntheticRemoteKey(action: string): void {
  const keyMap: Record<string, string> = {
    up: 'ArrowUp',
    down: 'ArrowDown',
    left: 'ArrowLeft',
    right: 'ArrowRight',
    enter: 'Enter',
    back: 'Escape',
  };
  const key = keyMap[action];
  if (!key) return;
  const target = document.activeElement instanceof HTMLElement ? document.activeElement : window;
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  target.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true, cancelable: true }));
}

export const TvQrInputModal: React.FC<TvQrInputModalProps> = ({
  open,
  authToken,
  fieldLabel,
  onTextReceived,
  onSubmitAction,
  onClose,
}) => {
  const [session, setSession] = useState<ActiveSessionInfo | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [lastSyncedText, setLastSyncedText] = useState<string>('');
  const [refreshNonce, setRefreshNonce] = useState<number>(0);

  useEffect(() => {
    if (!open) {
      setSession(null);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    const init = async () => {
      try {
        // 1. In nativer Android TV APK bevorzugt den lokalen LAN-Server der Box/TV verwenden,
        // damit das Handy direkt über die WLAN-IP des Fernsehers zugreifen kann.
        const nativeSession = createNativeLocalTvRemoteSession();
        if (nativeSession) {
          const qrDataUrl = await QRCode.toDataURL(nativeSession.remoteUrl, {
            width: 320,
            margin: 2,
            color: { dark: '#0B0E14', light: '#FFFFFF' },
          });
          if (!cancelled) {
            setSession({
              mode: 'native',
              code: nativeSession.code,
              secret: nativeSession.secret,
              remoteUrl: nativeSession.remoteUrl,
              qrDataUrl,
            });
          }
          return;
        }

        // 2. Sonst über EntenCenter Express-Backend-Session erstellen
        if (!authToken || isLocalFallbackToken(authToken)) {
          if (!cancelled) {
            setError(
              'Für die QR-Handy-Tastatur wird eine aktive NAS-Server-Verbindung oder die Android TV App benötigt.'
            );
          }
          return;
        }

        const res = await nasFetch('/api/tv-input/session', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${authToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({}),
        });
        const data = (await res.json().catch(() => ({}))) as {
          code?: string;
          secret?: string;
          error?: string;
        };
        if (!res.ok || !data.code || !data.secret) {
          if (!cancelled) {
            setError(data.error || 'TV-Eingabesitzung konnte nicht gestartet werden.');
          }
          return;
        }

        const nasBase = getNasBaseUrl();
        const originBase =
          nasBase && /^https?:\/\//i.test(nasBase)
            ? nasBase.replace(/\/+$/, '')
            : window.location.origin;
        const remoteUrl = `${originBase}/tv-remote?code=${encodeURIComponent(
          data.code
        )}&secret=${encodeURIComponent(data.secret)}`;

        const qrDataUrl = await QRCode.toDataURL(remoteUrl, {
          width: 320,
          margin: 2,
          color: { dark: '#0B0E14', light: '#FFFFFF' },
        });

        if (!cancelled) {
          setSession({
            mode: 'server',
            code: data.code,
            secret: data.secret,
            remoteUrl,
            qrDataUrl,
          });
        }
      } catch {
        if (!cancelled) {
          setError('QR-Code konnte nicht erzeugt werden.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void init();
    return () => {
      cancelled = true;
    };
  }, [open, authToken, refreshNonce]);

  useEffect(() => {
    if (!open || !session) return;
    let cancelled = false;
    let lastSeq = 0;

    const handleEvents = (events: Array<{ seq: number; text?: string; action?: string }>) => {
      for (const ev of events) {
        if (ev.seq > lastSeq) lastSeq = ev.seq;
        if (typeof ev.text === 'string') {
          setLastSyncedText(ev.text);
          onTextReceived(ev.text);
        }
        if (ev.action === 'clear') {
          setLastSyncedText('');
          onTextReceived('');
        } else if (ev.action === 'submit') {
          onSubmitAction?.();
          onClose();
        } else if (ev.action) {
          dispatchSyntheticRemoteKey(ev.action);
        }
      }
    };

    const pollTick = async () => {
      if (cancelled) return;
      if (session.mode === 'native') {
        const events = pollNativeLocalTvRemoteEvents(session.code, lastSeq);
        if (events.length > 0) handleEvents(events);
        return;
      }
      if (!authToken) return;
      try {
        const res = await nasFetch(
          `/api/tv-input/${encodeURIComponent(session.code)}/poll?afterSeq=${lastSeq}`,
          {
            headers: { Authorization: `Bearer ${authToken}` },
          }
        );
        if (!res.ok) return;
        const data = (await res.json().catch(() => ({}))) as {
          events?: Array<{ seq: number; text?: string; action?: string }>;
        };
        if (Array.isArray(data.events) && data.events.length > 0) {
          handleEvents(data.events);
        }
      } catch {
        // transient network hiccup ignored
      }
    };

    const timerId = window.setInterval(() => {
      void pollTick();
    }, 650);

    return () => {
      cancelled = true;
      window.clearInterval(timerId);
    };
  }, [open, session, authToken, onTextReceived, onSubmitAction, onClose]);

  useEffect(() => {
    if (!open) return;
    const win = window as Window & {
      __entencenterTvQrBackStep?: () => boolean;
      __entencenterUnifiedBackCaptureActive?: boolean;
    };
    const backHandler = () => {
      onClose();
      return true;
    };
    win.__entencenterTvQrBackStep = backHandler;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'BrowserBack' || e.key === 'GoBack') {
        if (win.__entencenterUnifiedBackCaptureActive) return;
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      if (win.__entencenterTvQrBackStep === backHandler) {
        delete win.__entencenterTvQrBackStep;
      }
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[105] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Handy-Tastatur per QR-Code verbinden"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-[#121722] border border-slate-700/90 p-5 sm:p-6 shadow-2xl space-y-4 text-white"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-amber-400/15 border border-amber-400/40 text-amber-400 flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-white">
                Handy-Tastatur &amp; Remote (QR)
              </h3>
              <p className="text-xs text-slate-400">
                Ziel: <span className="text-amber-300 font-medium">{fieldLabel}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Schließen"
            className="min-h-[40px] min-w-[40px] rounded-xl bg-[#0B0E14] border border-slate-700 text-slate-300 hover:text-white flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {loading ? (
          <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-slate-300">
            <RefreshCw className="w-6 h-6 text-amber-400 animate-spin" />
            <span>Erzeuge QR-Code…</span>
          </div>
        ) : error ? (
          <div className="p-4 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-100 space-y-2">
            <p>{error}</p>
          </div>
        ) : session ? (
          <div className="space-y-4">
            <div className="flex justify-center">
              <div className="p-3 rounded-2xl bg-white shadow-lg">
                <img
                  src={session.qrDataUrl}
                  alt="QR-Code für Handy-Tastatur"
                  className="w-52 h-52 sm:w-60 sm:h-60"
                />
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#0B0E14] border border-slate-800 space-y-1.5 text-xs">
              <div className="flex items-center gap-1.5 text-amber-300 font-semibold">
                <Smartphone className="w-4 h-4" />
                <span>Mit der Smartphone-Kamera scannen</span>
              </div>
              <p className="text-slate-300 leading-relaxed">
                Öffne die gezeigte Seite im selben WLAN. Eingetippter Text erscheint sofort auf dem TV.
              </p>
              <div className="flex items-center gap-1.5 pt-1 text-[11px] font-mono text-slate-400 break-all">
                <Wifi className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>Code: {session.code}</span>
              </div>
            </div>

            {lastSyncedText && (
              <div className="p-2.5 rounded-xl bg-emerald-950/35 border border-emerald-500/40 text-xs text-emerald-100 truncate">
                Empfangen: <span className="font-semibold">„{lastSyncedText}“</span>
              </div>
            )}
          </div>
        ) : null}

        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => setRefreshNonce((n) => n + 1)}
            className="min-h-[40px] px-3 py-2 rounded-xl bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-xs text-slate-200 flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5 text-amber-400" />
            <span>Neuer Code</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold"
          >
            Fertig
          </button>
        </div>
      </div>
    </div>
  );
};
