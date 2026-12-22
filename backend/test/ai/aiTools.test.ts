import { describe, expect, it, vi } from 'vitest';
import { buildAiToolSpecs } from '../../src/ai/aiTools';
import { buildContainer } from '../../src/container';
import { exampleSwitch } from '../../src/drivers/example-switch';
import { tmpDir } from '../helpers/tmp';

describe('buildAiToolSpecs', () => {
  it('uma ferramenta por item do catálogo + fixas de notificação/visão', () => {
    const c = buildContainer({ dataDir: tmpDir(), drivers: [exampleSwitch] });
    const names = buildAiToolSpecs(c).map((t) => t.name);
    for (const t of c.executor.catalog()) expect(names).toContain(t.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'send_telegram_notification',
        'send_telegram_status_report',
        'vision_analyze_security',
        'vision_list_registered_persons',
        'camera_get_snapshots',
      ])
    );
    expect(new Set(names).size).toBe(names.length);
  });

  it('ferramenta de dispositivo executa via executor', async () => {
    const c = buildContainer({ dataDir: tmpDir(), drivers: [exampleSwitch] });
    c.store.upsert({ id: 'sw', driverType: 'example-switch', name: 'Tomada', config: {}, state: {}, online: true, lastUpdated: null });
    const tool = buildAiToolSpecs(c).find((t) => t.name === 'example_switch_set_power')!;
    const r = await tool.run({ isOn: true });
    expect(r.success).toBe(true);
    expect(c.store.get('sw')?.state.isOn).toBe(true);
  });

  it('ferramenta de notificação delega ao MCP de notificações', async () => {
    const c = buildContainer({ dataDir: tmpDir() });
    const spy = vi.spyOn(c.mcpNotifications, 'callTool').mockResolvedValue({ success: true, text: 'enviado' });
    const tool = buildAiToolSpecs(c).find((t) => t.name === 'send_telegram_notification')!;
    expect(await tool.run({ message: 'oi' })).toEqual({ success: true, message: 'enviado' });
    expect(spy).toHaveBeenCalledWith('send_telegram_notification', { message: 'oi' });
  });
});
