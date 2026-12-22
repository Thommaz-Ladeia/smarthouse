/**
 * Luz de presença com retorno automático.
 * Ao detectar presença, luzes com `state.presenceTrigger === true` acendem na cor de presença
 * (brilho máximo). Após N segundos sem nova presença, cada luz volta ao estado anterior.
 */
import type { Container } from '../container';
import { toolName } from '../core/toolNames';
import type { DeviceInstance } from '../core/types';

const DEFAULT_PRESENCE_COLOR = '#ff0000';

interface SavedLight {
  isOn: boolean;
  mode?: unknown;
  color?: unknown;
  brightness?: unknown;
}

export class LightAutoOff {
  private timer: NodeJS.Timeout | null = null;
  private saved = new Map<string, SavedLight>();

  constructor(
    private readonly c: Pick<Container, 'store' | 'registry' | 'executor'>,
    private readonly seconds = Number(process.env.PRESENCE_LIGHT_SECONDS ?? 5)
  ) {}

  private hasCap(d: DeviceInstance, cap: string): boolean {
    return Boolean(this.c.registry.get(d.driverType)?.capabilities.some((x) => x.name === cap));
  }

  private lights(): DeviceInstance[] {
    return this.c.store.list().filter((d) => d.state.presenceTrigger === true && this.hasCap(d, 'set_power'));
  }

  isActive(): boolean {
    return this.timer !== null;
  }

  async handle(): Promise<void> {
    if (this.timer) {
      // Já em alerta: só renova o prazo.
      this.schedule();
      return;
    }
    const lights = this.lights();
    for (const d of lights) {
      if (!this.saved.has(d.id)) {
        this.saved.set(d.id, { isOn: Boolean(d.state.isOn), mode: d.state.mode, color: d.state.color, brightness: d.state.brightness });
      }
      const color = typeof d.state.presenceColor === 'string' ? d.state.presenceColor : DEFAULT_PRESENCE_COLOR;
      if (this.hasCap(d, 'set_color')) {
        await this.c.executor.execute(toolName(d.driverType, 'set_color'), { deviceId: d.id, color, brightness: 100 });
      } else {
        await this.c.executor.execute(toolName(d.driverType, 'set_power'), { deviceId: d.id, isOn: true });
      }
    }
    this.schedule();
  }

  cancel(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private schedule(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.restore(), this.seconds * 1000);
    this.timer.unref?.();
  }

  private async restore(): Promise<void> {
    this.timer = null;
    const entries = [...this.saved];
    this.saved.clear();
    for (const [id, prev] of entries) {
      const d = this.c.store.get(id);
      if (!d) continue;
      const exec = (cap: string, args: Record<string, unknown>) =>
        this.c.executor.execute(toolName(d.driverType, cap), { deviceId: id, ...args });
      if (!prev.isOn) {
        await exec('set_power', { isOn: false });
      } else if (prev.mode === 'colour' && typeof prev.color === 'string' && this.hasCap(d, 'set_color')) {
        await exec('set_color', { color: prev.color, ...(typeof prev.brightness === 'number' ? { brightness: prev.brightness } : {}) });
      } else if (typeof prev.brightness === 'number' && this.hasCap(d, 'set_brightness')) {
        await exec('set_brightness', { brightness: prev.brightness });
      } else {
        await exec('set_power', { isOn: true });
      }
    }
  }
}
