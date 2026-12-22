/** Tarefas agendadas ("desligue a luz em 10 minutos"): contagem regressiva em memória. */
export interface ScheduledTask {
  id: string;
  rawCommand: string;
  actionCommand: string;
  targetTimestamp: number;
  delaySeconds: number;
  status: 'pending' | 'completed' | 'cancelled';
  createdAt: string;
  executedAt?: string;
  source: 'voice' | 'text' | 'agentic';
}

type Executor = (command: string, task: ScheduledTask) => Promise<void>;

export class ScheduledTasks {
  private tasks: Array<ScheduledTask & { timer?: NodeJS.Timeout }> = [];
  private executor: Executor | null = null;

  setExecutor(fn: Executor): void {
    this.executor = fn;
  }

  schedule(rawCommand: string, delaySeconds: number, actionCommand: string, source: ScheduledTask['source'] = 'text'): ScheduledTask {
    const task: ScheduledTask & { timer?: NodeJS.Timeout } = {
      id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      rawCommand,
      actionCommand,
      targetTimestamp: Date.now() + delaySeconds * 1000,
      delaySeconds,
      status: 'pending',
      createdAt: new Date().toISOString(),
      source,
    };
    task.timer = setTimeout(() => void this.trigger(task.id), delaySeconds * 1000);
    task.timer.unref?.();
    this.tasks.unshift(task);
    if (this.tasks.length > 50) {
      const removed = this.tasks.pop();
      if (removed?.timer) clearTimeout(removed.timer);
    }
    return this.toPublic(task);
  }

  async trigger(id: string): Promise<boolean> {
    const task = this.tasks.find((t) => t.id === id);
    if (!task || task.status !== 'pending') return false;
    if (task.timer) clearTimeout(task.timer);
    task.timer = undefined;
    task.status = 'completed';
    task.executedAt = new Date().toISOString();
    try {
      await this.executor?.(task.actionCommand, this.toPublic(task));
    } catch (err) {
      console.error(`[tarefas] falha ao executar "${task.actionCommand}": ${(err as Error).message}`);
    }
    return true;
  }

  cancel(id: string): ScheduledTask | null {
    const task = this.tasks.find((t) => t.id === id);
    if (!task) return null;
    if (task.timer) clearTimeout(task.timer);
    task.timer = undefined;
    if (task.status === 'pending') task.status = 'cancelled';
    return this.toPublic(task);
  }

  list(): Array<ScheduledTask & { remainingSeconds: number }> {
    const now = Date.now();
    return this.tasks.map((t) => ({
      ...this.toPublic(t),
      remainingSeconds: t.status === 'pending' ? Math.max(0, Math.round((t.targetTimestamp - now) / 1000)) : 0,
    }));
  }

  stopAll(): void {
    for (const t of this.tasks) if (t.timer) clearTimeout(t.timer);
  }

  private toPublic(t: ScheduledTask & { timer?: NodeJS.Timeout }): ScheduledTask {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { timer, ...rest } = t;
    return rest;
  }
}

const TIME_PATTERN = /\b(?:em|daqui\s*a|ap[oó]s|depois\s*de)\s*(\d+)\s*(minutos?|min|m|segundos?|seg|s|horas?|h)\b/i;

/** Extrai "em N minutos/segundos/horas" do comando. */
export function parseDelayedCommand(text: string): { delaySeconds: number; action: string; label: string } | null {
  const m = text.match(TIME_PATTERN);
  if (!m) return null;
  const value = parseInt(m[1], 10);
  const unit = m[2].toLowerCase();
  let delaySeconds = value;
  let label = `${value} segundo(s)`;
  if (unit.startsWith('min') || unit === 'm') {
    delaySeconds = value * 60;
    label = `${value} minuto(s)`;
  } else if (unit.startsWith('h')) {
    delaySeconds = value * 3600;
    label = `${value} hora(s)`;
  }
  const action = text.replace(TIME_PATTERN, '').replace(/\s{2,}/g, ' ').trim();
  if (!action || delaySeconds <= 0) return null;
  return { delaySeconds, action, label };
}
