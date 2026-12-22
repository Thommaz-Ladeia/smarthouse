import type { EventBus } from './eventBus';
import { readJsonFile, writeJsonFileDebounced } from './jsonFile';
import type { AlertRecord } from './types';

const DEDUP_WINDOW_MS = 30_000;
const MAX_ALERTS = 500;

export class AlertsStore {
  private alerts: AlertRecord[];

  constructor(
    private readonly file: string,
    private readonly events: EventBus
  ) {
    const data = readJsonFile<{ alerts: AlertRecord[] }>(file, { alerts: [] });
    this.alerts = Array.isArray(data.alerts) ? data.alerts : [];
  }

  /** Registra um alerta; o mesmo título+dispositivo em menos de 30 s devolve o registro existente. */
  add(a: Omit<AlertRecord, 'id' | 'at'>): AlertRecord {
    const now = Date.now();
    const dup = this.alerts.find(
      (x) => x.title === a.title && x.deviceId === a.deviceId && now - Date.parse(x.at) < DEDUP_WINDOW_MS
    );
    if (dup) return dup;
    const record: AlertRecord = {
      ...a,
      id: `alert-${now}-${Math.random().toString(36).slice(2, 6)}`,
      at: new Date(now).toISOString(),
    };
    this.alerts.unshift(record);
    if (this.alerts.length > MAX_ALERTS) this.alerts.length = MAX_ALERTS;
    this.persist();
    this.events.emit('alert', record);
    return record;
  }

  update(id: string, patch: Partial<Omit<AlertRecord, 'id'>>): AlertRecord | undefined {
    const idx = this.alerts.findIndex((a) => a.id === id);
    if (idx < 0) return undefined;
    this.alerts[idx] = { ...this.alerts[idx], ...patch };
    this.persist();
    return this.alerts[idx];
  }

  list(limit?: number): AlertRecord[] {
    return limit ? this.alerts.slice(0, limit) : [...this.alerts];
  }

  clear(): void {
    this.alerts = [];
    this.persist();
  }

  private persist(): void {
    writeJsonFileDebounced(this.file, { alerts: this.alerts });
  }
}
