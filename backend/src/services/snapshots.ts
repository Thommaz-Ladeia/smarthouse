import fs from 'fs';
import path from 'path';
import { readJsonFile, writeJsonFileDebounced } from '../core/jsonFile';
import type { SnapshotRecord, SnapshotStoreLike } from '../core/types';

const MAX_SNAPSHOTS = 200;

/** Snapshots de câmeras salvos em disco (<dataDir>/snapshots) com índice JSON. */
export class SnapshotStore implements SnapshotStoreLike {
  private records: SnapshotRecord[];
  private readonly index: string;

  constructor(
    private readonly dir: string,
    private readonly urlPrefix = '/api/drivers/tuya-camera/snapshots/file'
  ) {
    fs.mkdirSync(dir, { recursive: true });
    this.index = path.join(dir, 'index.json');
    const data = readJsonFile<{ snapshots: SnapshotRecord[] }>(this.index, { snapshots: [] });
    this.records = (Array.isArray(data.snapshots) ? data.snapshots : []).filter((r) => fs.existsSync(path.join(dir, r.file)));
  }

  save(deviceId: string, imageBase64: string, reason: string, ext: 'jpg' | 'svg' = 'jpg'): SnapshotRecord {
    const now = Date.now();
    const id = `snap-${now}-${Math.random().toString(36).slice(2, 6)}`;
    const file = `${id}.${ext}`;
    const clean = imageBase64.replace(/^data:[^;]+;base64,/, '');
    fs.writeFileSync(path.join(this.dir, file), Buffer.from(clean, 'base64'));
    const record: SnapshotRecord = { id, deviceId, at: new Date(now).toISOString(), reason, file, url: `${this.urlPrefix}/${file}` };
    this.records.unshift(record);
    while (this.records.length > MAX_SNAPSHOTS) {
      const old = this.records.pop()!;
      fs.rmSync(path.join(this.dir, old.file), { force: true });
    }
    this.persist();
    return record;
  }

  list(deviceId?: string): SnapshotRecord[] {
    return deviceId ? this.records.filter((r) => r.deviceId === deviceId) : [...this.records];
  }

  remove(id: string): boolean {
    const idx = this.records.findIndex((r) => r.id === id);
    if (idx < 0) return false;
    const [rec] = this.records.splice(idx, 1);
    fs.rmSync(path.join(this.dir, rec.file), { force: true });
    this.persist();
    return true;
  }

  removeAll(): void {
    for (const r of this.records) fs.rmSync(path.join(this.dir, r.file), { force: true });
    this.records = [];
    this.persist();
  }

  /** Caminho absoluto do arquivo, ou null se o nome não for de um snapshot conhecido (evita path traversal). */
  filePath(file: string): string | null {
    if (!/^snap-[\w-]+\.(jpg|svg)$/.test(file)) return null;
    const p = path.join(this.dir, file);
    return fs.existsSync(p) ? p : null;
  }

  private persist(): void {
    writeJsonFileDebounced(this.index, { snapshots: this.records });
  }
}
