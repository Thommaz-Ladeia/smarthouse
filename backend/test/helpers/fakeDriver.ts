import path from 'path';
import { vi } from 'vitest';
import { z } from 'zod';
import { DeviceStore } from '../../src/core/deviceStore';
import { DriverRegistry } from '../../src/core/driverRegistry';
import { EventBus } from '../../src/core/eventBus';
import { Executor } from '../../src/core/executor';
import { defineCapability, defineDriver, type DeviceInstance, type DriverContext } from '../../src/core/types';
import { tmpDir } from './tmp';

export function makeFakeLampDriver() {
  const runBrightness = vi.fn(async (_d: DeviceInstance, input: { brightness: number }) => ({
    success: true,
    message: `Brilho ${input.brightness}%`,
    state: { brightness: input.brightness },
  }));
  const driver = defineDriver({
    type: 'fake-lamp',
    label: 'Lâmpada Fake',
    category: 'light',
    configSchema: z.object({ externalId: z.string() }),
    capabilities: [
      defineCapability({
        name: 'set_brightness',
        description: 'Define o brilho',
        kind: 'action',
        input: z.object({ brightness: z.number().min(0).max(100) }),
        run: runBrightness,
      }),
      defineCapability({
        name: 'explode',
        description: 'Sempre falha',
        kind: 'action',
        input: z.object({}),
        run: async () => {
          throw new Error('Tuya offline');
        },
      }),
    ],
  });
  return { driver, runBrightness };
}

export const device = (id: string, name: string, driverType = 'fake-lamp', room?: string): DeviceInstance => ({
  id,
  driverType,
  name,
  room,
  config: { externalId: id },
  state: {},
  online: true,
  lastUpdated: null,
});

export function makeCore() {
  const dir = tmpDir();
  const events = new EventBus();
  const store = new DeviceStore(path.join(dir, 'devices.json'));
  const registry = new DriverRegistry();
  const ctx: DriverContext = { store, events, dataDir: dir, log: () => undefined };
  const executor = new Executor({ registry, store, ctx });
  return { dir, events, store, registry, ctx, executor };
}
