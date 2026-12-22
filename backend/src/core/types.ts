/**
 * Contrato central do smartfrank: drivers, capacidades e instâncias de dispositivos.
 *
 * Um driver descreve um TIPO de dispositivo (ex: lâmpada Tuya). Cada capacidade declara
 * um schema zod de entrada; a partir dele o núcleo gera ferramentas MCP, ferramentas da IA,
 * rotas REST e controles no frontend.
 */
import type { Router } from 'express';
import type { z } from 'zod';
import type { EventBus } from './eventBus';
import type { DeviceStore } from './deviceStore';

export interface CapabilityResult {
  success: boolean;
  message: string;
  state?: Record<string, unknown>;
  data?: unknown;
}

export interface DeviceInstance {
  id: string;
  driverType: string;
  name: string;
  room?: string;
  tags?: string[];
  config: Record<string, unknown>;
  state: Record<string, unknown>;
  online: boolean;
  /** ISO 8601 */
  lastUpdated: string | null;
}

export interface DiscoveredDevice {
  externalId: string;
  driverType: string;
  name: string;
  config: Record<string, unknown>;
}

export interface ThoughtLog {
  id: string;
  timestamp: string;
  category: 'climate' | 'security' | 'anomaly' | 'system' | 'user_command' | 'mcp_execution';
  severity: 'info' | 'warning' | 'critical' | 'action';
  title: string;
  reasoning: string;
  actionTaken?: string;
}

export interface AlertRecord {
  id: string;
  at: string;
  level: 'info' | 'warning' | 'critical';
  title: string;
  message: string;
  deviceId?: string;
  snapshotUrl?: string;
}

/** Repositório de snapshots de câmera (implementado em services/snapshots.ts). */
export interface SnapshotRecord {
  id: string;
  deviceId: string;
  at: string;
  reason: string;
  file: string;
  url: string;
}

export interface SnapshotStoreLike {
  save(deviceId: string, imageBase64: string, reason: string, ext?: 'jpg' | 'svg'): SnapshotRecord;
  list(deviceId?: string): SnapshotRecord[];
  remove(id: string): boolean;
  removeAll(): void;
  filePath(file: string): string | null;
}

export interface DriverContext {
  store: DeviceStore;
  events: EventBus;
  dataDir: string;
  log: (msg: string) => void;
  snapshots?: SnapshotStoreLike;
  /** Registra um alerta (preenchido pelo container). */
  alert?: (a: Omit<AlertRecord, 'id' | 'at'>) => AlertRecord;
  /** Executa qualquer ferramenta do catálogo (preenchido pelo container). */
  execute?: (toolName: string, args: Record<string, unknown>) => Promise<CapabilityResult>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyZodObject = z.ZodObject<any>;

export interface Capability<I extends AnyZodObject = AnyZodObject> {
  name: string;
  description: string;
  kind: 'action' | 'query';
  input: I;
  run(device: DeviceInstance, input: z.infer<I>, ctx: DriverContext): Promise<CapabilityResult>;
}

export type DriverEvent = 'presence' | 'state_changed' | 'offline';

export interface Driver {
  type: string;
  label: string;
  category: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  capabilities: Capability<any>[];
  configSchema: AnyZodObject;
  events?: DriverEvent[];
  init?(ctx: DriverContext): Promise<void>;
  discover?(ctx: DriverContext): Promise<DiscoveredDevice[]>;
  refreshState?(device: DeviceInstance, ctx: DriverContext): Promise<Record<string, unknown>>;
  /** Rotas específicas do driver, montadas em /api/drivers/<type>. */
  routes?(ctx: DriverContext): Router;
  stop?(): Promise<void>;
}

export const defineDriver = (d: Driver): Driver => d;

/** Helper para declarar capacidades com inferência do tipo de entrada. */
export const defineCapability = <I extends AnyZodObject>(c: Capability<I>): Capability<I> => c;
