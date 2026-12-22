import { readJsonFile, writeJsonFileDebounced } from './jsonFile';

export interface HistoryPoint {
  at: string;
  deviceId: string;
  metric: string;
  value: number | string | boolean;
}

/** Série temporal simples por dispositivo/métrica, limitada a `maxPoints`, persistida em JSON. */
export class HistoryStore {
  private points: HistoryPoint[];

  constructor(
    private readonly file: string,
    private readonly maxPoints = 5000
  ) {
    const data = readJsonFile<{ points: HistoryPoint[] }>(file, { points: [] });
    this.points = Array.isArray(data.points) ? data.points : [];
  }

  record(p: Omit<HistoryPoint, 'at'>): void {
    this.points.push({ ...p, at: new Date().toISOString() });
    if (this.points.length > this.maxPoints) this.points.splice(0, this.points.length - this.maxPoints);
    writeJsonFileDebounced(this.file, { points: this.points }, 2000);
  }

  query(f: { deviceId?: string; metric?: string; sinceMs?: number } = {}): HistoryPoint[] {
    const since = f.sinceMs ? Date.now() - f.sinceMs : 0;
    return this.points.filter(
      (p) =>
        (!f.deviceId || p.deviceId === f.deviceId) &&
        (!f.metric || p.metric === f.metric) &&
        (!since || Date.parse(p.at) >= since)
    );
  }

  stats(): { total: number; byDevice: Record<string, number> } {
    const byDevice: Record<string, number> = {};
    for (const p of this.points) byDevice[p.deviceId] = (byDevice[p.deviceId] ?? 0) + 1;
    return { total: this.points.length, byDevice };
  }

  clear(): void {
    this.points = [];
    writeJsonFileDebounced(this.file, { points: this.points });
  }
}
