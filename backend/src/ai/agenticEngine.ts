/**
 * Motor agêntico: reage a eventos (presença, estado, alertas) segundo o modo ativo.
 * - security: presença → alerta de emergência via MCP de notificações (debounce 30 s)
 * - eco: apaga luzes ligadas quando não há presença há mais de ECO_IDLE_MINUTES
 * - balanced/performance: só registra raciocínio (as luzes de presença ficam com o presenceService)
 */
import type { Container } from '../container';
import { toolName } from '../core/toolNames';
import type { ThoughtLog } from '../core/types';
import { runAssistant } from './assistant';
import { parseDelayedCommand, type ScheduledTask } from './scheduledTasks';

export type AgentMode = 'eco' | 'security' | 'balanced' | 'performance';
export const AGENT_MODES: AgentMode[] = ['eco', 'security', 'balanced', 'performance'];

export interface AgenticStatus {
  autopilotEnabled: boolean;
  activeMode: AgentMode;
  lastEvaluation: string | null;
  totalActionsTaken: number;
  lastPresenceAt: string | null;
  thoughtLogs: ThoughtLog[];
}

const PRESENCE_DEBOUNCE_MS = 30_000;

type EngineDeps = Pick<
  Container,
  'events' | 'store' | 'registry' | 'executor' | 'thoughts' | 'mcpNotifications' | 'tasks' | 'instructions' | 'mcpVision' | 'snapshots'
>;

export class AgenticEngine {
  private autopilot = true;
  private mode: AgentMode = 'balanced';
  private lastEvaluation: string | null = null;
  private actions = 0;
  private lastPresenceMs = Date.now();
  private lastPresenceIso: string | null = null;
  private lastEmergencyMs = 0;
  private timer: NodeJS.Timeout | null = null;
  private readonly ecoIdleMs: number;

  constructor(private readonly c: EngineDeps) {
    this.ecoIdleMs = Math.max(1, Number(process.env.ECO_IDLE_MINUTES) || 30) * 60_000;
    c.events.on('presence', (p) => {
      void this.handlePresence(p).catch((err) => console.error('[agentic] presença:', (err as Error).message));
    });
    c.tasks.setExecutor(async (command) => {
      await this.processCommand(command, { isScheduled: true });
    });
  }

  getStatus(): AgenticStatus {
    return {
      autopilotEnabled: this.autopilot,
      activeMode: this.mode,
      lastEvaluation: this.lastEvaluation,
      totalActionsTaken: this.actions,
      lastPresenceAt: this.lastPresenceIso,
      thoughtLogs: this.c.thoughts.list(),
    };
  }

  toggleAutopilot(enabled?: boolean): AgenticStatus {
    this.autopilot = typeof enabled === 'boolean' ? enabled : !this.autopilot;
    this.c.thoughts.add({
      category: 'system',
      severity: this.autopilot ? 'info' : 'warning',
      title: this.autopilot ? '🟢 Piloto automático ativado' : '🟡 Piloto automático pausado',
      reasoning: this.autopilot
        ? 'O agente assumiu o monitoramento autônomo dos dispositivos.'
        : 'Modo autônomo pausado. Os dispositivos responderão apenas a comandos manuais.',
    });
    return this.getStatus();
  }

  setMode(mode: AgentMode): AgenticStatus {
    this.mode = mode;
    this.c.thoughts.add({ category: 'system', severity: 'info', title: `⚙️ Modo agêntico: ${mode.toUpperCase()}`, reasoning: `Perfil de decisão ajustado para ${mode}.` });
    return this.getStatus();
  }

  async handlePresence(p: { deviceId?: string; source: string; at: string }): Promise<void> {
    const now = Date.now();
    this.lastPresenceMs = now;
    this.lastPresenceIso = new Date(now).toISOString();
    if (!this.autopilot || this.mode !== 'security') return;
    if (now - this.lastEmergencyMs < PRESENCE_DEBOUNCE_MS) return;
    this.lastEmergencyMs = now;
    this.actions++;
    const where = p.deviceId ? this.c.store.get(p.deviceId)?.name ?? p.deviceId : p.source;
    const time = new Date(now).toLocaleTimeString('pt-BR');
    const r = await this.c.mcpNotifications.callTool('trigger_emergency_alert', {
      title: 'Presença detectada no modo segurança',
      message: `Movimento detectado (${where}) às ${time} com o modo segurança ativo.`,
      severity: 'critical',
    });
    this.c.thoughts.add({
      category: 'security',
      severity: 'critical',
      title: '🚨 Presença no modo segurança',
      reasoning: `Presença detectada por ${where} com o modo segurança ativo. Alerta de emergência disparado.`,
      actionTaken: r.success ? 'Alerta de emergência enviado.' : `Falha ao enviar alerta: ${r.text}`,
    });
  }

  /** Avaliação periódica (a cada minuto). `now` permite testar sem relógio real. */
  async evaluateAndAct(now = Date.now()): Promise<{ actions: string[] }> {
    if (!this.autopilot) return { actions: [] };
    this.lastEvaluation = new Date(now).toISOString();
    const actions: string[] = [];
    if (this.mode === 'eco' && now - this.lastPresenceMs > this.ecoIdleMs) {
      for (const d of this.c.store.list()) {
        const driver = this.c.registry.get(d.driverType);
        if (driver?.category !== 'light' || d.state.isOn !== true) continue;
        if (!driver.capabilities.some((cap) => cap.name === 'set_power')) continue;
        const r = await this.c.executor.execute(toolName(d.driverType, 'set_power'), { target: d.id, isOn: false });
        if (r.success) {
          this.actions++;
          actions.push(`Apagou ${d.name}`);
        }
      }
      if (actions.length) {
        const idleMin = Math.round((now - this.lastPresenceMs) / 60_000);
        this.c.thoughts.add({
          category: 'system',
          severity: 'action',
          title: '🌱 Modo eco: luzes apagadas',
          reasoning: `Sem presença há ${idleMin} min (limite ${this.ecoIdleMs / 60_000} min).`,
          actionTaken: actions.join(', '),
        });
      }
    }
    return { actions };
  }

  /** Comando em linguagem natural: agenda se tiver "em N minutos", senão vai para o assistente. */
  async processCommand(
    text: string,
    options: { isScheduled?: boolean } = {}
  ): Promise<{ response: string; scheduledTask?: ScheduledTask; toolCalls?: unknown[] }> {
    if (!options.isScheduled) {
      const delayed = parseDelayedCommand(text);
      if (delayed) {
        const task = this.c.tasks.schedule(text, delayed.delaySeconds, delayed.action, 'agentic');
        this.c.thoughts.add({
          category: 'user_command',
          severity: 'action',
          title: `⏳ Ação agendada: "${delayed.action}" (${delayed.label})`,
          reasoning: `Executar "${delayed.action}" em ${delayed.label}. Tarefa ${task.id}.`,
          actionTaken: `Agendado para ${new Date(task.targetTimestamp).toLocaleTimeString('pt-BR')}`,
        });
        return { response: `⏰ "${delayed.action}" agendado! Será executado em ${delayed.label}.`, scheduledTask: task };
      }
    }
    const r = await runAssistant(this.c, { message: text });
    return { response: r.reply, toolCalls: r.toolCalls };
  }

  start(intervalMs = 60_000): void {
    this.stop();
    this.timer = setInterval(() => void this.evaluateAndAct().catch(() => undefined), intervalMs);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
