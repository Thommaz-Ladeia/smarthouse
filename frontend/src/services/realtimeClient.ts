/**
 * Cliente SSE de /api/realtime/stream (eventos: connected, device_state, alert, presence, thought).
 * EventSource não envia headers, então o token vai em ?token=. Pausa após 30 s com a aba oculta.
 */
import { apiUrl } from '@/config/api';
import { getStoredToken, withToken } from '@/utils/authFetch';

export type RealtimeConnectionStatus = 'connected' | 'connecting' | 'disconnected';
export type RealtimeEvent = 'device_state' | 'alert' | 'presence' | 'thought';

type Listener = (data: unknown) => void;
type StatusListener = (status: RealtimeConnectionStatus) => void;

const EVENTS: RealtimeEvent[] = ['device_state', 'alert', 'presence', 'thought'];

class RealtimeClient {
  private es: EventSource | null = null;
  private status: RealtimeConnectionStatus = 'disconnected';
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private backgroundTimer: ReturnType<typeof setTimeout> | null = null;
  private attempts = 0;
  private listeners = new Map<RealtimeEvent, Set<Listener>>();
  private statusListeners = new Set<StatusListener>();
  private started = false;

  /** Inicia a conexão (chamado pelo AuthGuard depois do login). */
  start(): void {
    if (typeof window === 'undefined' || this.started) return;
    this.started = true;
    document.addEventListener('visibilitychange', this.onVisibility);
    this.connect();
  }

  stop(): void {
    this.started = false;
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.disconnect();
  }

  private onVisibility = () => {
    if (document.visibilityState === 'hidden') {
      if (this.backgroundTimer) clearTimeout(this.backgroundTimer);
      this.backgroundTimer = setTimeout(() => this.disconnect(), 30_000);
    } else {
      if (this.backgroundTimer) clearTimeout(this.backgroundTimer);
      this.backgroundTimer = null;
      if (this.status === 'disconnected' && this.started) this.connect();
    }
  };

  connect(): void {
    if (typeof window === 'undefined' || !getStoredToken()) return;
    this.es?.close();
    this.setStatus('connecting');
    const es = new EventSource(withToken(apiUrl('/api/realtime/stream')));
    this.es = es;
    es.addEventListener('connected', () => {
      this.attempts = 0;
      this.setStatus('connected');
    });
    es.onopen = () => this.setStatus('connected');
    for (const name of EVENTS) {
      es.addEventListener(name, (e: MessageEvent) => {
        try {
          const data = JSON.parse(e.data);
          this.listeners.get(name)?.forEach((fn) => fn(data));
        } catch {
          // evento malformado: ignora
        }
      });
    }
    es.onerror = () => {
      es.close();
      if (this.es === es) this.es = null;
      this.setStatus('disconnected');
      if (!this.started) return;
      const delay = Math.min(30_000, 1000 * 2 ** this.attempts++);
      if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
      this.reconnectTimer = setTimeout(() => this.connect(), delay);
    };
  }

  disconnect(): void {
    this.es?.close();
    this.es = null;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    this.setStatus('disconnected');
  }

  on(event: RealtimeEvent, fn: Listener): () => void {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event)!.add(fn);
    return () => this.listeners.get(event)?.delete(fn);
  }

  subscribeStatus(fn: StatusListener): () => void {
    this.statusListeners.add(fn);
    return () => this.statusListeners.delete(fn);
  }

  getStatus(): RealtimeConnectionStatus {
    return this.status;
  }

  private setStatus(s: RealtimeConnectionStatus): void {
    if (this.status === s) return;
    this.status = s;
    this.statusListeners.forEach((fn) => fn(s));
  }
}

export const realtimeClient = new RealtimeClient();
