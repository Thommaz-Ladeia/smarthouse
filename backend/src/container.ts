/**
 * Composição de dependências do smartfrank.
 * Rotas, boot e testes recebem o Container pronto.
 */
import fs from 'fs';
import path from 'path';
import { DeviceStore } from './core/deviceStore';
import { DriverRegistry } from './core/driverRegistry';
import { EventBus } from './core/eventBus';
import { Executor, zodToJsonSchema } from './core/executor';
import { AlertsStore } from './core/alertsStore';
import { HistoryStore } from './core/historyStore';
import { SseHub } from './core/sseHub';
import { SnapshotStore } from './services/snapshots';
import { LightAutoOff } from './services/lightAutoOff';
import { EmergencyService } from './services/emergencyService';
import { McpProcessClient } from './services/mcpProcessClient';
import { initTelegram } from './integrations/telegram';
import { InstructionsStore } from './ai/customInstructions';
import { ThoughtLogStore } from './ai/thoughtLog';
import { ScheduledTasks } from './ai/scheduledTasks';
import { AgenticEngine } from './ai/agenticEngine';
import { DailyReportService } from './ai/dailyReport';
import { StatusReportAgent } from './ai/statusReportAgent';
import { getInternalSecret } from './middlewares/internalSecret';
import { z } from 'zod';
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
  alerts: AlertsStore;
  history: HistoryStore;
  sse: SseHub;
  snapshots: SnapshotStore;
  lights: LightAutoOff;
  emergency: EmergencyService;
  mcpNotifications: McpProcessClient;
  mcpVision: McpProcessClient;
  /** Gera o relatório de status (a camada de IA pode substituir por uma versão com análise). */
  buildReport: (note?: string) => Promise<string>;
  instructions: InstructionsStore;
  thoughts: ThoughtLogStore;
  tasks: ScheduledTasks;
  agentic: AgenticEngine;
  dailyReport: DailyReportService;
  statusAgent: StatusReportAgent;
}

/** Caminho do servidor MCP compilado (funciona rodando de src/ via ts-node ou de dist/). */
export function mcpServerPath(name: string): string {
  return path.resolve(__dirname, '..', 'dist', 'mcp-servers', name, 'index.js');
}

export function buildContainer(opts: ContainerOptions): Container {
  fs.mkdirSync(opts.dataDir, { recursive: true });
  const events = new EventBus();
  const store = new DeviceStore(path.join(opts.dataDir, 'devices.json'));
  const registry = new DriverRegistry();
  const snapshots = new SnapshotStore(path.join(opts.dataDir, 'snapshots'));
  for (const d of opts.drivers ?? []) registry.register(d);
  const ctx: DriverContext = {
    store,
    events,
    dataDir: opts.dataDir,
    log: (msg) => console.log(msg),
    snapshots,
  };
  const executor = new Executor({ registry, store, ctx });
  const alerts = new AlertsStore(path.join(opts.dataDir, 'alerts.json'), events);
  const history = new HistoryStore(path.join(opts.dataDir, 'history.json'));
  const sse = new SseHub();
  initTelegram(opts.dataDir);
  const emergency = new EmergencyService(opts.dataDir);
  const mcpEnv = {
    INTERNAL_SECRET: getInternalSecret(),
    BACKEND_URL: process.env.BACKEND_URL || `http://localhost:${process.env.PORT || 8080}`,
    SMARTFRANK_DATA_DIR: opts.dataDir,
  };
  const mcpNotifications = new McpProcessClient('notifications', mcpServerPath('notifications'), 30_000, mcpEnv);
  const mcpVision = new McpProcessClient('vision', mcpServerPath('vision'), 60_000, mcpEnv);
  ctx.alert = (a) => alerts.add(a);
  ctx.execute = (name, args) => executor.execute(name, args);

  // Estado → barramento → SSE + histórico
  store.setOnChange((d) => events.emit('device_state', { deviceId: d.id, state: d.state }));
  events.on('device_state', (p) => {
    sse.broadcast('device_state', p);
    for (const [metric, value] of Object.entries(p.state)) {
      if (typeof value === 'number' || typeof value === 'boolean') history.record({ deviceId: p.deviceId, metric, value });
    }
  });
  events.on('alert', (a) => sse.broadcast('alert', a));
  events.on('presence', (p) => sse.broadcast('presence', p));
  events.on('thought', (t) => sse.broadcast('thought', t));

  executor.registerGenericTool(
    {
      name: 'devices_get_alerts_history',
      description: 'Retorna o histórico recente de alertas (presença, emergências, eventos de dispositivos).',
      kind: 'query',
      inputSchema: zodToJsonSchema(z.object({ limit: z.number().int().min(1).max(200).optional() })),
    },
    async (args) => {
      const list = alerts.list(Number(args.limit) || 20);
      return { success: true, message: JSON.stringify(list, null, 2), data: list };
    }
  );
  executor.registerGenericTool(
    {
      name: 'devices_query_history',
      description: 'Consulta o histórico de estados dos dispositivos (filtros opcionais: deviceId, metric, hours).',
      kind: 'query',
      inputSchema: zodToJsonSchema(
        z.object({ deviceId: z.string().optional(), metric: z.string().optional(), hours: z.number().positive().optional() })
      ),
    },
    async (args) => {
      const points = history.query({
        deviceId: args.deviceId as string | undefined,
        metric: args.metric as string | undefined,
        sinceMs: args.hours ? Number(args.hours) * 3600_000 : 24 * 3600_000,
      });
      const tail = points.slice(-200);
      return { success: true, message: `${points.length} ponto(s); últimos ${tail.length}: ${JSON.stringify(tail)}`, data: tail };
    }
  );

  const base = {
    dataDir: opts.dataDir,
    events,
    store,
    registry,
    ctx,
    executor,
    alerts,
    history,
    sse,
    snapshots,
    lights: new LightAutoOff({ store, registry, executor }),
    emergency,
    mcpNotifications,
    mcpVision,
    instructions: new InstructionsStore(opts.dataDir),
    thoughts: new ThoughtLogStore(events),
    tasks: new ScheduledTasks(),
  };
  const statusAgent = new StatusReportAgent(base);
  const dailyReport = new DailyReportService(base);
  const agentic = new AgenticEngine(base);
  const c: Container = { ...base, statusAgent, dailyReport, agentic, buildReport: (note) => statusAgent.buildReport(note) };

  executor.registerGenericTool(
    {
      name: 'devices_generate_daily_report',
      description: 'Gera o relatório consolidado do dia (dispositivos, presenças, alertas e sugestões da IA).',
      kind: 'query',
      inputSchema: zodToJsonSchema(z.object({ sendNotifications: z.boolean().optional().describe('Também enviar no Telegram') })),
    },
    async (args) => {
      const r = await dailyReport.generate({ sendNotifications: args.sendNotifications === true });
      return { success: true, message: r.fullFormattedText, data: r };
    }
  );
  return c;
}

/** Inicializa cada driver e sincroniza o estado dos dispositivos. Falha de um driver não derruba o boot. */
export async function initDrivers(c: Container): Promise<void> {
  for (const driver of c.registry.list()) {
    try {
      await driver.init?.(c.ctx);
    } catch (err) {
      console.warn(`⚠️ [DRIVER ${driver.type}] Falha na inicialização: ${(err as Error).message}`);
    }
    if (!driver.refreshState) continue;
    for (const device of c.store.list({ driverType: driver.type })) {
      driver
        .refreshState(device, c.ctx)
        .then((state) => {
          c.store.setOnline(device.id, true);
          c.store.patchState(device.id, state);
        })
        .catch((err) => {
          c.store.setOnline(device.id, false);
          console.warn(`⚠️ [DRIVER ${driver.type}] ${device.name}: ${(err as Error).message}`);
        });
    }
  }
}
