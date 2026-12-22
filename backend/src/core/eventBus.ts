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
  private listeners = new Map<keyof EventMap, Set<(payload: unknown) => void>>();

  on<K extends keyof EventMap>(event: K, fn: Listener<K>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    const wrapped = fn as (payload: unknown) => void;
    set.add(wrapped);
    return () => {
      set.delete(wrapped);
    };
  }

  emit<K extends keyof EventMap>(event: K, payload: EventMap[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of [...set]) {
      try {
        fn(payload);
      } catch (err) {
        console.warn(`⚠️ [EVENT BUS] Listener de '${event}' falhou:`, (err as Error).message);
      }
    }
  }
}
