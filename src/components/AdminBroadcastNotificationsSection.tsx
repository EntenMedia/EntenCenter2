import React, { useState } from 'react';
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Film,
  Loader2,
  Megaphone,
  RefreshCw,
  Send,
  Trash2,
  Wrench,
} from 'lucide-react';
import {
  ADMIN_NOTIFICATION_TYPE_OPTIONS,
  AdminBroadcastNotificationSummary,
  AdminNotificationMessageType,
  NasProtocolId,
} from '../types/marcente';
import { isLocalFallbackToken } from '../lib/localBufferStore';
import { readFileFromNasBridge, writeFileToNasBridge } from '../lib/nasClient';
import {
  applyBridgeAdminBroadcastsToNotifications,
  formatBridgeAdminBroadcast,
  readBridgeAdminBroadcasts,
  retractBridgeAdminBroadcast,
  saveBridgeAdminBroadcasts,
} from '../lib/internetMediaService';

export interface AdminBridgeTargetInfo {
  host: string;
  protocol: NasProtocolId;
  port: string;
  shareOrPath: string;
  username: string;
  password: string;
  fritzPassword: string;
  useTls: boolean;
  backendRoot: string;
}

interface AdminBroadcastNotificationsSectionProps {
  token: string;
  actorName: string;
  recipientCount: number;
  broadcastHistory: AdminBroadcastNotificationSummary[];
  loadingBroadcasts: boolean;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onRefreshBroadcasts: () => Promise<void>;
  onBroadcastsChange: (nextBroadcasts: AdminBroadcastNotificationSummary[]) => void;
  onNotificationsBroadcasted?: () => void;
  resolveBridgeTarget: () => AdminBridgeTargetInfo;
}

export const AdminBroadcastNotificationsSection: React.FC<AdminBroadcastNotificationsSectionProps> =
  React.memo(
    ({
      token,
      actorName,
      recipientCount,
      broadcastHistory,
      loadingBroadcasts,
      collapsed,
      onToggleCollapse,
      onRefreshBroadcasts,
      onBroadcastsChange,
      onNotificationsBroadcasted,
      resolveBridgeTarget,
    }) => {
      const [broadcastMessageType, setBroadcastMessageType] =
        useState<AdminNotificationMessageType>('general');
      const [broadcastTitle, setBroadcastTitle] = useState('');
      const [broadcastMessage, setBroadcastMessage] = useState('');
      const [sendingBroadcast, setSendingBroadcast] = useState(false);
      const [broadcastError, setBroadcastError] = useState<string | null>(null);
      const [broadcastNotice, setBroadcastNotice] = useState<string | null>(null);
      const [deletingBroadcastId, setDeletingBroadcastId] = useState<string | null>(null);

      const handleSendAdminBroadcast = async (e: React.FormEvent) => {
        e.preventDefault();
        const cleanTitle = broadcastTitle.trim();
        const cleanMessage = broadcastMessage.trim();

        if (cleanTitle.length < 2) {
          setBroadcastError('Bitte gib einen Betreff mit mindestens 2 Zeichen ein.');
          setBroadcastNotice(null);
          return;
        }
        if (cleanMessage.length < 2) {
          setBroadcastError('Bitte gib eine Nachricht mit mindestens 2 Zeichen ein.');
          setBroadcastNotice(null);
          return;
        }

        setSendingBroadcast(true);
        setBroadcastError(null);
        setBroadcastNotice(null);
        const selectedTypeMeta = ADMIN_NOTIFICATION_TYPE_OPTIONS.find(
          (opt) => opt.id === broadcastMessageType
        );

        if (isLocalFallbackToken(token)) {
          try {
            const nowIso = new Date().toISOString();
            const batchId = `admin_msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
            const { formattedTitle, formattedMessage, senderLabel } = formatBridgeAdminBroadcast(
              broadcastMessageType,
              cleanTitle,
              cleanMessage,
              actorName
            );
            const effectiveRecipients = Math.max(1, recipientCount);
            const newBroadcast: AdminBroadcastNotificationSummary = {
              broadcastId: batchId,
              title: formattedTitle,
              message: formattedMessage,
              messageType: broadcastMessageType,
              createdAt: nowIso,
              senderLabel,
              recipientCount: effectiveRecipients,
              readCount: 0,
            };

            const target = resolveBridgeTarget();
            let existingList = readBridgeAdminBroadcasts();
            if (target.host && target.password) {
              const remoteExisting = await readFileFromNasBridge({
                protocol: target.protocol,
                host: target.host,
                port: target.port,
                shareOrPath: target.shareOrPath,
                username: target.username,
                password: target.password,
                fritzPassword: target.fritzPassword,
                useTls: target.useTls,
                targetPath: `${target.backendRoot}/config/admin-broadcasts.json`,
              }).catch(() => null);
              if (remoteExisting?.ok && remoteExisting.content) {
                try {
                  const parsed = JSON.parse(
                    remoteExisting.content
                  ) as AdminBroadcastNotificationSummary[];
                  if (Array.isArray(parsed)) {
                    existingList = parsed;
                  }
                } catch {
                  // Bestehende lokale Liste behalten
                }
              }
            }

            const nextBroadcasts = saveBridgeAdminBroadcasts([newBroadcast, ...existingList]);
            applyBridgeAdminBroadcastsToNotifications(nextBroadcasts);
            onBroadcastsChange(nextBroadcasts);

            let nasSynced = false;
            let nasSyncWarn: string | null = null;
            if (target.host && target.password) {
              const wr = await writeFileToNasBridge({
                protocol: target.protocol,
                host: target.host,
                port: target.port,
                shareOrPath: target.shareOrPath,
                username: target.username,
                password: target.password,
                fritzPassword: target.fritzPassword,
                useTls: target.useTls,
                targetPath: `${target.backendRoot}/config/admin-broadcasts.json`,
                content: JSON.stringify(nextBroadcasts, null, 2),
                contentType: 'application/json; charset=utf-8',
              }).catch((err) => ({
                ok: false,
                error: err instanceof Error ? err.message : 'NAS-Schreibfehler',
              }));
              nasSynced = Boolean(wr?.ok);
              if (!nasSynced) {
                nasSyncWarn =
                  wr?.error || 'NAS-Datei admin-broadcasts.json konnte nicht beschrieben werden.';
              }
            }

            setBroadcastTitle('');
            setBroadcastMessage('');
            setBroadcastNotice(
              nasSynced
                ? `${selectedTypeMeta?.label ?? 'Allgemein'}-Benachrichtigung „${formattedTitle}“ auf dem NAS gespeichert und an ${effectiveRecipients} Benutzer zugestellt.`
                : `${selectedTypeMeta?.label ?? 'Allgemein'}-Benachrichtigung „${formattedTitle}“ lokal zugestellt${nasSyncWarn ? ` (Hinweis NAS-Sync: ${nasSyncWarn})` : ''}.`
            );
            onNotificationsBroadcasted?.();
          } catch {
            setBroadcastError('Benachrichtigung konnte nicht im NAS-Speicher abgelegt werden.');
          } finally {
            setSendingBroadcast(false);
          }
          return;
        }

        try {
          const res = await fetch('/api/nas/admin/notifications', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              title: cleanTitle,
              message: cleanMessage,
              messageType: broadcastMessageType,
            }),
          });
          const data = (await res.json()) as {
            error?: string;
            notifiedUsers?: number;
            broadcast?: AdminBroadcastNotificationSummary;
            broadcasts?: AdminBroadcastNotificationSummary[];
          };
          if (!res.ok) {
            setBroadcastError(
              data.error || 'Benachrichtigung konnte nicht an alle Benutzer gesendet werden.'
            );
            return;
          }
          if (Array.isArray(data.broadcasts)) {
            onBroadcastsChange(data.broadcasts);
          }
          setBroadcastTitle('');
          setBroadcastMessage('');
          setBroadcastNotice(
            `${selectedTypeMeta?.label ?? 'Allgemein'}-Benachrichtigung „${data.broadcast?.title ?? cleanTitle}“ erfolgreich an alle ${data.notifiedUsers ?? recipientCount} Benutzer gesendet.`
          );
          onNotificationsBroadcasted?.();
        } catch {
          setBroadcastError('Verbindung zum NAS beim Senden der Benachrichtigung fehlgeschlagen.');
        } finally {
          setSendingBroadcast(false);
        }
      };

      const handleDeleteAdminBroadcast = async (broadcastId: string) => {
        setDeletingBroadcastId(broadcastId);
        setBroadcastError(null);
        setBroadcastNotice(null);

        if (isLocalFallbackToken(token)) {
          try {
            const { broadcasts: nextBroadcasts } = retractBridgeAdminBroadcast(broadcastId);
            onBroadcastsChange(nextBroadcasts);
            const target = resolveBridgeTarget();
            if (target.host && target.password) {
              await writeFileToNasBridge({
                protocol: target.protocol,
                host: target.host,
                port: target.port,
                shareOrPath: target.shareOrPath,
                username: target.username,
                password: target.password,
                fritzPassword: target.fritzPassword,
                useTls: target.useTls,
                targetPath: `${target.backendRoot}/config/admin-broadcasts.json`,
                content: JSON.stringify(nextBroadcasts, null, 2),
                contentType: 'application/json; charset=utf-8',
              }).catch(() => null);
            }
            setBroadcastNotice('Benachrichtigung wurde für alle Benutzer zurückgezogen.');
            onNotificationsBroadcasted?.();
          } catch {
            setBroadcastError('Benachrichtigung konnte nicht aus dem NAS-Speicher entfernt werden.');
          } finally {
            setDeletingBroadcastId(null);
          }
          return;
        }

        try {
          const res = await fetch(
            `/api/nas/admin/notifications/${encodeURIComponent(broadcastId)}`,
            {
              method: 'DELETE',
              headers: { Authorization: `Bearer ${token}` },
            }
          );
          const data = (await res.json()) as {
            error?: string;
            broadcasts?: AdminBroadcastNotificationSummary[];
          };
          if (!res.ok) {
            setBroadcastError(data.error || 'Benachrichtigung konnte nicht zurückgezogen werden.');
            return;
          }
          if (Array.isArray(data.broadcasts)) {
            onBroadcastsChange(data.broadcasts);
          }
          setBroadcastNotice('Benachrichtigung wurde für alle Benutzer zurückgezogen.');
          onNotificationsBroadcasted?.();
        } catch {
          setBroadcastError(
            'Verbindung zum NAS beim Entfernen der Benachrichtigung fehlgeschlagen.'
          );
        } finally {
          setDeletingBroadcastId(null);
        }
      };

      const selectedOption =
        ADMIN_NOTIFICATION_TYPE_OPTIONS.find((opt) => opt.id === broadcastMessageType) ??
        ADMIN_NOTIFICATION_TYPE_OPTIONS[2];

      const previewTitle =
        broadcastMessageType === 'maintenance'
          ? `[Wartung] ${broadcastTitle.trim() || 'Wartungsankündigung'}`
          : broadcastMessageType === 'new_content'
            ? `[Neue Inhalte] ${broadcastTitle.trim() || 'Neue Mediathek-Inhalte'}`
            : broadcastTitle.trim() || 'Allgemeiner Hinweis';

      const previewBody =
        broadcastMessageType === 'maintenance'
          ? `Wartungshinweis · System & NAS\n${broadcastMessage.trim() || 'Deine Wartungsnachricht erscheint hier...'}`
          : broadcastMessageType === 'new_content'
            ? `Neu in der Mediathek verfügbar\n${broadcastMessage.trim() || 'Deine Inhalts-Ankündigung erscheint hier...'}`
            : broadcastMessage.trim() || 'Deine allgemeine Nachricht erscheint hier...';

      return (
        <section className="bg-[#121722] border border-slate-800/80 rounded-2xl overflow-hidden">
          <button
            type="button"
            aria-expanded={!collapsed}
            onClick={onToggleCollapse}
            className={`w-full px-6 py-5 flex flex-wrap items-center justify-between gap-4 text-left hover:bg-slate-800/30 transition-colors ${
              !collapsed ? 'border-b border-slate-800/80' : ''
            }`}
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <span className="w-10 h-10 rounded-xl bg-amber-400/15 border border-amber-400/40 text-amber-400 flex items-center justify-center shrink-0">
                <Bell className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <h2 className="font-display text-base sm:text-lg font-semibold text-white truncate">
                  Benachrichtigungen an alle Benutzer
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Verfasse eine Mitteilung vom Administrator, die sofort in der
                  Benachrichtigungsglocke aller registrierten NAS-Benutzer erscheint.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <span className="text-[11px] font-mono text-slate-300 bg-[#0B0E14] border border-slate-800 px-3 py-1 rounded-lg whitespace-nowrap tabular-nums">
                Empfänger: {recipientCount} Benutzer
              </span>
              <span className="p-1.5 rounded-lg bg-[#0B0E14] border border-slate-800 text-slate-300">
                {collapsed ? (
                  <ChevronRight className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </span>
            </div>
          </button>

          {!collapsed && (
            <div className="p-6 space-y-6">
              <form onSubmit={(e) => void handleSendAdminBroadcast(e)} className="space-y-4">
                <div className="space-y-2">
                  <span className="block text-xs font-medium text-slate-300">
                    Nachrichtentyp auswählen
                  </span>
                  <div
                    role="radiogroup"
                    aria-label="Nachrichtentyp auswählen"
                    className="grid grid-cols-1 md:grid-cols-3 gap-3"
                  >
                    {ADMIN_NOTIFICATION_TYPE_OPTIONS.map((option) => {
                      const selected = broadcastMessageType === option.id;
                      const TypeIcon =
                        option.id === 'maintenance'
                          ? Wrench
                          : option.id === 'new_content'
                            ? Film
                            : Megaphone;
                      const accentClasses =
                        option.id === 'maintenance'
                          ? selected
                            ? 'bg-amber-400/15 border-amber-400 text-amber-200'
                            : 'bg-[#0B0E14] border-slate-800 text-slate-300 hover:border-slate-700'
                          : option.id === 'new_content'
                            ? selected
                              ? 'bg-emerald-500/15 border-emerald-400 text-emerald-200'
                              : 'bg-[#0B0E14] border-slate-800 text-slate-300 hover:border-slate-700'
                            : selected
                              ? 'bg-sky-500/15 border-sky-400 text-sky-200'
                              : 'bg-[#0B0E14] border-slate-800 text-slate-300 hover:border-slate-700';

                      const iconClasses =
                        option.id === 'maintenance'
                          ? selected
                            ? 'text-amber-300'
                            : 'text-slate-400'
                          : option.id === 'new_content'
                            ? selected
                              ? 'text-emerald-300'
                              : 'text-slate-400'
                            : selected
                              ? 'text-sky-300'
                              : 'text-slate-400';

                      return (
                        <button
                          key={option.id}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => setBroadcastMessageType(option.id)}
                          className={`p-3.5 rounded-xl border text-left transition-colors flex items-start gap-3 ${accentClasses}`}
                        >
                          <TypeIcon className={`w-4 h-4 mt-0.5 shrink-0 ${iconClasses}`} />
                          <div className="min-w-0 space-y-0.5">
                            <p className="text-xs font-semibold text-white">{option.label}</p>
                            <p className="text-[11px] text-slate-400 leading-snug">
                              {option.description}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="admin-broadcast-title"
                    className="block text-xs font-medium text-slate-300"
                  >
                    Betreff / Titel
                  </label>
                  <input
                    id="admin-broadcast-title"
                    type="text"
                    maxLength={120}
                    value={broadcastTitle}
                    onChange={(e) => setBroadcastTitle(e.target.value)}
                    placeholder={selectedOption.titlePlaceholder}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0E14] border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="admin-broadcast-message"
                      className="block text-xs font-medium text-slate-300"
                    >
                      Nachricht an alle Benutzer
                    </label>
                    <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                      {broadcastMessage.length} / 2000
                    </span>
                  </div>
                  <textarea
                    id="admin-broadcast-message"
                    rows={4}
                    maxLength={2000}
                    value={broadcastMessage}
                    onChange={(e) => setBroadcastMessage(e.target.value)}
                    placeholder={selectedOption.messagePlaceholder}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0E14] border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400 resize-y"
                  />
                </div>

                <div className="p-3.5 rounded-xl bg-[#0B0E14] border border-slate-800/80 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                    <span className="font-semibold text-slate-300">Vorschau bei Benutzern</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        broadcastMessageType === 'maintenance'
                          ? 'text-amber-300 font-medium'
                          : broadcastMessageType === 'new_content'
                            ? 'text-emerald-300 font-medium'
                            : 'text-sky-300 font-medium'
                      }
                    >
                      Typ: {selectedOption.label}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{selectedOption.providerLabel}</span>
                  </div>
                  <p className="text-xs font-semibold text-white">{previewTitle}</p>
                  <p className="text-xs text-slate-300 whitespace-pre-line">{previewBody}</p>
                </div>

                {broadcastError && (
                  <div
                    role="alert"
                    className="p-3 rounded-lg bg-rose-950/60 border border-rose-800/80 text-xs text-rose-200 flex items-center gap-2"
                  >
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>{broadcastError}</span>
                  </div>
                )}

                {broadcastNotice && (
                  <div
                    role="status"
                    className="p-3 rounded-lg bg-emerald-950/50 border border-emerald-800/70 text-xs text-emerald-200 flex items-center gap-2"
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>{broadcastNotice}</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <p className="text-[11px] text-slate-400">
                    Wird typgerecht formatiert auf dem NAS gespeichert und per Echtzeit-Sync an alle
                    angemeldeten Profile zugestellt.
                  </p>

                  <button
                    type="submit"
                    disabled={sendingBroadcast}
                    className="px-4 py-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap ml-auto"
                  >
                    {sendingBroadcast ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                    <span>
                      {sendingBroadcast
                        ? 'Sende Benachrichtigung...'
                        : `An alle Benutzer senden (${recipientCount})`}
                    </span>
                  </button>
                </div>
              </form>

              <div className="pt-5 border-t border-slate-800/80 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Gesendete Admin-Benachrichtigungen ({broadcastHistory.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => void onRefreshBroadcasts()}
                    disabled={loadingBroadcasts}
                    className="text-xs text-slate-400 hover:text-white flex items-center gap-1.5 transition-colors"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${loadingBroadcasts ? 'animate-spin' : ''}`}
                    />
                    <span>Aktualisieren</span>
                  </button>
                </div>

                {loadingBroadcasts ? (
                  <div className="p-4 rounded-xl bg-[#0B0E14] border border-slate-800/80 text-xs text-slate-400 flex items-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Lade gesendete Benachrichtigungen...</span>
                  </div>
                ) : broadcastHistory.length === 0 ? (
                  <div className="p-4 rounded-xl bg-[#0B0E14] border border-slate-800/80 text-xs text-slate-400">
                    Noch keine Admin-Benachrichtigungen an alle Benutzer gesendet.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {broadcastHistory.map((item) => {
                      const typeLabel =
                        item.messageType === 'maintenance'
                          ? 'Wartung'
                          : item.messageType === 'new_content'
                            ? 'Neue Inhalte'
                            : 'Allgemein';
                      const typeColor =
                        item.messageType === 'maintenance'
                          ? 'text-amber-300'
                          : item.messageType === 'new_content'
                            ? 'text-emerald-300'
                            : 'text-sky-300';

                      return (
                        <div
                          key={item.broadcastId}
                          className="p-4 rounded-xl bg-[#0B0E14] border border-slate-800/80 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                        >
                          <div className="space-y-1 min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              <p className="text-sm font-semibold text-white">{item.title}</p>
                              <span className={`text-[11px] font-semibold ${typeColor}`}>
                                · {typeLabel}
                              </span>
                              <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                                · {item.readCount}/{item.recipientCount} gelesen
                              </span>
                            </div>
                            <p className="text-xs text-slate-300 whitespace-pre-line">
                              {item.message}
                            </p>
                            <p className="text-[11px] text-slate-500 tabular-nums">
                              {item.senderLabel} ·{' '}
                              {new Date(item.createdAt).toLocaleString('de-DE')}
                            </p>
                          </div>

                          <button
                            type="button"
                            disabled={deletingBroadcastId === item.broadcastId}
                            onClick={() => void handleDeleteAdminBroadcast(item.broadcastId)}
                            className="px-3 py-1.5 rounded-lg bg-[#121722] hover:bg-rose-950/60 border border-slate-800 hover:border-rose-700/70 text-xs text-slate-300 hover:text-rose-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Für alle entfernen</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      );
    }
  );
