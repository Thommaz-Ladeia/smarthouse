/** Registro do "raciocínio" da IA (exibido na página de automação e via SSE). */
import type { EventBus } from '../core/eventBus';
import type { ThoughtLog } from '../core/types';

export type { ThoughtLog };

export class ThoughtLogStore {
  private logs: ThoughtLog[] = [];

  constructor(private readonly events: EventBus, private readonly max = 50) {}

  add(log: Omit<ThoughtLog, 'id' | 'timestamp'>): ThoughtLog {
    const full: ThoughtLog = {
      ...log,
      id: `thought-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
    };
    this.logs.unshift(full);
    if (this.logs.length > this.max) this.logs.length = this.max;
    this.events.emit('thought', full);
    return full;
  }

  list(): ThoughtLog[] {
    return [...this.logs];
  }
}
