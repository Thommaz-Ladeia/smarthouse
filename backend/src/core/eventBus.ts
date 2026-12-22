import type { AlertRecord, ThoughtLog } from './types';

export interface EventMap {
  presence: { deviceId?: string; source: string; at: string };
  device_state: { deviceId: string; state: Record<string, unknown> };
  alert: AlertRecord;
  thought: ThoughtLog;
}

type Listener<K extends keyof EventMap> = (payload: EventMap[K]) => void;

/** Barramento de eventos tipado e síncrono. Erros de um listener não afetam os demais. */
export class EventBus {
  private listeners: { [K in keyof EventMap]?: Set<Listener<K>> } = {};

  on<K extends keyof EventMap>(event: K, fn: Listener<K>): () => void {
    const set = (this.listeners[event] ??= new Set()) as Set<Listener<K>>;
    set.add(fn);
    return () => set.delete(fn);
  }

  emit<K extends keyof EventMap>(event: K, payload: EventMap[K]): void {
    const set = this.listeners[event] as Set<Listener<K>> | undefined;
    if (!set) return;
    for (const fn of set) {
      try {
        fn(payload);
      } catch (err) {
        console.warn(`⚠️ [EVENT BUS] Listener de '${event}' falhou:`, (err as Error).message);
      }
    }
  }
}
