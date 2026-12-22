import fs from 'fs';
import path from 'path';
import { describe, expect, it, vi } from 'vitest';
import { DeviceStore } from '../../src/core/deviceStore';
import { flushJsonWrites } from '../../src/core/jsonFile';
import type { DeviceInstance } from '../../src/core/types';
import { tmpDir } from '../helpers/tmp';

const lamp = (over: Partial<DeviceInstance> = {}): DeviceInstance => ({
  id: 'lamp-1',
  driverType: 'fake-lamp',
  name: 'Luz Sala',
  config: {},
  state: {},
  online: true,
  lastUpdated: null,
  ...over,
});

describe('DeviceStore', () => {
  it('persiste e recarrega dispositivos', async () => {
    const file = path.join(tmpDir(), 'devices.json');
    const a = new DeviceStore(file);
    a.upsert(lamp());
    await flushJsonWrites();
    const b = new DeviceStore(file);
    expect(b.get('lamp-1')?.name).toBe('Luz Sala');
  });

  it('JSON corrompido sobe vazio e guarda backup .corrupt', () => {
    const dir = tmpDir();
    const file = path.join(dir, 'devices.json');
    fs.writeFileSync(file, '{oops');
    const store = new DeviceStore(file);
    expect(store.list()).toEqual([]);
    expect(fs.readdirSync(dir).some((f) => /^devices\.corrupt-\d+\.json$/.test(f))).toBe(true);
  });

  it('patchState atualiza estado, lastUpdated e chama onChange', () => {
    const onChange = vi.fn();
    const store = new DeviceStore(path.join(tmpDir(), 'devices.json'), onChange);
    store.upsert(lamp());
    const d = store.patchState('lamp-1', { isOn: true });
    expect(d.state.isOn).toBe(true);
    expect(d.lastUpdated).not.toBeNull();
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'lamp-1' }));
  });

  it('filtra por driverType e remove', () => {
    const store = new DeviceStore(path.join(tmpDir(), 'devices.json'));
    store.upsert(lamp());
    store.upsert(lamp({ id: 'tv-1', driverType: 'fake-tv', name: 'TV' }));
    expect(store.list({ driverType: 'fake-tv' }).map((d) => d.id)).toEqual(['tv-1']);
    expect(store.remove('tv-1')).toBe(true);
    expect(store.remove('tv-1')).toBe(false);
  });

  it('data/devices.example.json copiado como devices.json carrega os exemplos', () => {
    const file = path.join(tmpDir(), 'devices.json');
    fs.copyFileSync(path.resolve(__dirname, '../../data/devices.example.json'), file);
    const store = new DeviceStore(file);
    expect(store.list().map((d) => d.id)).toEqual(['tuya-light-luz-da-sala', 'example-switch-tomada-do-quarto']);
  });
});
