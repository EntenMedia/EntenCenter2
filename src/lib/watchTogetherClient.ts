import type { WatchTogetherRoomState } from '../types/marcente';
import { isLocalFallbackToken } from './localBufferStore';
import { getNasBaseUrl } from './nasClient';

export type WatchTogetherSocketStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export interface WatchTogetherServerEvent {
  type: 'wt:state' | 'wt:error' | 'wt:closed';
  room?: WatchTogetherRoomState;
  error?: string;
  actorClientId?: string;
  reason?: string;
}

export function buildWatchTogetherWsUrl(authToken: string): string | null {
  if (!authToken || isLocalFallbackToken(authToken)) return null;
  try {
    const base = getNasBaseUrl();
    const resolved = base
      ? new URL(base)
      : typeof window !== 'undefined'
        ? new URL(window.location.origin)
        : null;
    if (!resolved) return null;
    resolved.protocol = resolved.protocol === 'https:' ? 'wss:' : 'ws:';
    resolved.pathname = '/ws/watch-together';
    resolved.search = `?token=${encodeURIComponent(authToken)}`;
    return resolved.toString();
  } catch {
    return null;
  }
}

export class WatchTogetherClient {
  private ws: WebSocket | null = null;
  private status: WatchTogetherSocketStatus = 'disconnected';
  private authToken: string;
  private onEvent: (ev: WatchTogetherServerEvent) => void;
  private onStatusChange: (status: WatchTogetherSocketStatus) => void;
  private pendingQueue: string[] = [];
  private closedManually = false;

  constructor(params: {
    authToken: string;
    onEvent: (ev: WatchTogetherServerEvent) => void;
    onStatusChange: (status: WatchTogetherSocketStatus) => void;
  }) {
    this.authToken = params.authToken;
    this.onEvent = params.onEvent;
    this.onStatusChange = params.onStatusChange;
  }

  public connect(): boolean {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return true;
    }
    const url = buildWatchTogetherWsUrl(this.authToken);
    if (!url) {
      this.setStatus('error');
      return false;
    }
    this.closedManually = false;
    this.setStatus('connecting');
    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        this.setStatus('connected');
        while (this.pendingQueue.length > 0 && ws.readyState === WebSocket.OPEN) {
          const msg = this.pendingQueue.shift();
          if (msg) ws.send(msg);
        }
      };

      ws.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(String(evt.data || '{}')) as WatchTogetherServerEvent;
          if (parsed && typeof parsed.type === 'string') {
            this.onEvent(parsed);
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onerror = () => {
        this.setStatus('error');
      };

      ws.onclose = () => {
        this.ws = null;
        if (!this.closedManually) {
          this.setStatus('disconnected');
        }
      };
      return true;
    } catch {
      this.setStatus('error');
      return false;
    }
  }

  public disconnect(): void {
    this.closedManually = true;
    this.pendingQueue = [];
    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ type: 'wt:leave' }));
        }
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.setStatus('disconnected');
  }

  public getStatus(): WatchTogetherSocketStatus {
    return this.status;
  }

  private setStatus(next: WatchTogetherSocketStatus): void {
    if (this.status !== next) {
      this.status = next;
      this.onStatusChange(next);
    }
  }

  private sendRaw(payload: Record<string, unknown>): void {
    const serialized = JSON.stringify(payload);
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(serialized);
      return;
    }
    if (this.pendingQueue.length < 16) {
      this.pendingQueue.push(serialized);
    }
    if (!this.ws || this.ws.readyState === WebSocket.CLOSED) {
      this.connect();
    }
  }

  public createRoom(payload: {
    clientId: string;
    mediaId: string;
    mediaTitle: string;
    episodeSeason?: number;
    episodeNumber?: number;
    episodeTitle?: string;
    status: 'playing' | 'paused';
    positionSec: number;
    playbackRate: number;
    allowGuestControl: boolean;
  }): void {
    this.sendRaw({ type: 'wt:create', ...payload });
  }

  public joinRoom(roomCode: string, clientId: string): void {
    this.sendRaw({ type: 'wt:join', roomCode: roomCode.trim().toUpperCase(), clientId });
  }

  public leaveRoom(): void {
    this.sendRaw({ type: 'wt:leave' });
  }

  public sendPlayback(payload: {
    clientId: string;
    status: 'playing' | 'paused';
    positionSec: number;
    playbackRate: number;
  }): void {
    this.sendRaw({ type: 'wt:playback', ...payload });
  }

  public sendMediaSwitch(payload: {
    clientId: string;
    mediaId: string;
    mediaTitle: string;
    episodeSeason?: number;
    episodeNumber?: number;
    episodeTitle?: string;
    status: 'playing' | 'paused';
    positionSec: number;
    playbackRate: number;
  }): void {
    this.sendRaw({ type: 'wt:sync_media', ...payload });
  }

  public sendSettings(payload: { clientId: string; allowGuestControl: boolean }): void {
    this.sendRaw({ type: 'wt:settings', ...payload });
  }
}
