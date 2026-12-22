/**
 * Composição de dependências do smartfrank.
 * Rotas, boot e testes recebem o Container pronto.
 */
import fs from 'fs';
import path from 'path';
import { DeviceStore } from './core/deviceStore';
import { DriverRegistry } from './core/driverRegistry';
import { EventBus } from './core/eventBus';
import { Executor } from './core/executor';
import type { Driver, DriverContext } from './core/types';

export interface ContainerOptions {
  dataDir: string;
  /** Drivers a registrar (padrão: nenhum; o boot passa a lista de drivers/index.ts). */
  drivers?: Driver[];
}

export interface Container {
  dataDir: string;
  events: EventBus;
  store: DeviceStore;
  registry: DriverRegistry;
  ctx: DriverContext;
  executor: Executor;
}

export function buildContainer(opts: ContainerOptions): Container {
  fs.mkdirSync(opts.dataDir, { recursive: true });
  const events = new EventBus();
  const store = new DeviceStore(path.join(opts.dataDir, 'devices.json'));
  const registry = new DriverRegistry();
  for (const d of opts.drivers ?? []) registry.register(d);
  const ctx: DriverContext = {
    store,
    events,
    dataDir: opts.dataDir,
    log: (msg) => console.log(msg),
  };
  const executor = new Executor({ registry, store, ctx });
  return { dataDir: opts.dataDir, events, store, registry, ctx, executor };
}
