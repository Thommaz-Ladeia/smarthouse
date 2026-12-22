import type { DeviceInstance } from './types';
import { readJsonFile, writeJsonFileDebounced } from './jsonFile';

interface StoreFile {
  devices: DeviceInstance[];
}

/** Estado e cadastro de todas as instâncias de dispositivos, persistidos em JSON. */
export class DeviceStore {
  private devices = new Map<string, DeviceInstance>();

  constructor(
    private readonly file: string,
    private onChange?: (d: DeviceInstance) => void
  ) {
    const data = readJsonFile<StoreFile>(file, { devices: [] });
    for (const d of Array.isArray(data.devices) ? data.devices : []) {
      this.devices.set(d.id, d);
    }
  }

  setOnChange(fn: (d: DeviceInstance) => void): void {
    this.onChange = fn;
  }

  list(filter?: { driverType?: string }): DeviceInstance[] {
    const all = [...this.devices.values()];
    return filter?.driverType ? all.filter((d) => d.driverType === filter.driverType) : all;
  }

  get(id: string): DeviceInstance | undefined {
    return this.devices.get(id);
  }

  upsert(device: DeviceInstance): DeviceInstance {
    this.devices.set(device.id, device);
    this.persist();
    this.onChange?.(device);
    return device;
  }

  patchState(id: string, partial: Record<string, unknown>): DeviceInstance {
    const current = this.devices.get(id);
    if (!current) throw new Error(`Dispositivo não encontrado: ${id}`);
    const next: DeviceInstance = {
      ...current,
      state: { ...current.state, ...partial },
      lastUpdated: new Date().toISOString(),
    };
    this.devices.set(id, next);
    this.persist();
    this.onChange?.(next);
    return next;
  }

  setOnline(id: string, online: boolean): void {
    const current = this.devices.get(id);
    if (!current || current.online === online) return;
    const next = { ...current, online };
    this.devices.set(id, next);
    this.persist();
    this.onChange?.(next);
  }

  remove(id: string): boolean {
    const removed = this.devices.delete(id);
    if (removed) this.persist();
    return removed;
  }

  private persist(): void {
    writeJsonFileDebounced(this.file, { devices: [...this.devices.values()] } satisfies StoreFile);
  }
}
