import type { ClientWsMessage, ServerWsMessage } from '@cluelyclo/shared';

export type WsListener = (msg: ServerWsMessage) => void;

export class DesktopWsClient {
  private socket: WebSocket | null = null;
  private listeners = new Set<WsListener>();
  private statusListeners = new Set<(connected: boolean) => void>();
  private pingTimer: number | null = null;

  connect(wsUrl: string): void {
    this.disconnect();
    const ws = new WebSocket(wsUrl);
    this.socket = ws;

    ws.onopen = () => {
      this.notifyStatus(true);
      this.pingTimer = window.setInterval(() => {
        this.send({ type: 'ping' });
      }, 25_000);
    };

    ws.onmessage = (ev) => {
      try {
        const parsed = JSON.parse(String(ev.data)) as ServerWsMessage;
        for (const cb of this.listeners) cb(parsed);
      } catch {
        // Ignore malformed server payload
      }
    };

    ws.onclose = () => {
      this.notifyStatus(false);
      if (this.pingTimer !== null) {
        window.clearInterval(this.pingTimer);
        this.pingTimer = null;
      }
    };
  }

  disconnect(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.socket) {
      this.socket.close();
      this.socket = null;
    }
    this.notifyStatus(false);
  }

  send(msg: ClientWsMessage): boolean {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      return false;
    }
    this.socket.send(JSON.stringify(msg));
    return true;
  }

  onMessage(cb: WsListener): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  onStatusChange(cb: (connected: boolean) => void): () => void {
    this.statusListeners.add(cb);
    return () => this.statusListeners.delete(cb);
  }

  private notifyStatus(connected: boolean): void {
    for (const cb of this.statusListeners) cb(connected);
  }
}

export const wsClient = new DesktopWsClient();
