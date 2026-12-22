import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { buildContainer } from '../../src/container';
import { defineCapability, defineDriver } from '../../src/core/types';
import { tmpDir } from '../helpers/tmp';

const lightDriver = defineDriver({
  type: 'fake-light',
  label: 'Luz falsa',
  category: 'light',
  configSchema: z.object({}),
  capabilities: [
    defineCapability({
      name: 'set_power',
      description: 'Liga/desliga',
      kind: 'action',
      input: z.object({ isOn: z.boolean() }),
      run: async (_d, i) => ({ success: true, message: i.isOn ? 'ligada' : 'desligada', state: { isOn: i.isOn } }),
    }),
  ],
});

function setup() {
  const c = buildContainer({ dataDir: tmpDir(), drivers: [lightDriver] });
  const call = vi.spyOn(c.mcpNotifications, 'callTool').mockResolvedValue({ success: true, text: 'ok' });
  return { c, call };
}

const presence = () => ({ source: 'camera', at: new Date().toISOString() });

describe('AgenticEngine', () => {
  it('modo security: presença dispara trigger_emergency_alert uma vez (debounce 30 s)', async () => {
    const { c, call } = setup();
    c.agentic.setMode('security');
    await c.agentic.handlePresence(presence());
    await c.agentic.handlePresence(presence());
    expect(call).toHaveBeenCalledTimes(1);
    expect(call.mock.calls[0][0]).toBe('trigger_emergency_alert');
    expect(call.mock.calls[0][1]).toMatchObject({ severity: 'critical' });
  });

  it('evento presence no barramento aciona o motor', async () => {
    const { c, call } = setup();
    c.agentic.setMode('security');
    c.events.emit('presence', presence());
    await vi.waitFor(() => expect(call).toHaveBeenCalledTimes(1));
  });

  it('modo balanced ou piloto desligado: presença não dispara emergência', async () => {
    const { c, call } = setup();
    await c.agentic.handlePresence(presence());
    c.agentic.setMode('security');
    c.agentic.toggleAutopilot(false);
    await c.agentic.handlePresence(presence());
    expect(call).not.toHaveBeenCalled();
  });

  it('modo eco: apaga luzes ligadas sem presença há mais de ECO_IDLE_MINUTES', async () => {
    const { c } = setup();
    c.store.upsert({ id: 'l1', driverType: 'fake-light', name: 'Sala', config: {}, state: { isOn: true }, online: true, lastUpdated: null });
    c.store.upsert({ id: 'l2', driverType: 'fake-light', name: 'Quarto', config: {}, state: { isOn: false }, online: true, lastUpdated: null });
    c.agentic.setMode('eco');
    const early = await c.agentic.evaluateAndAct(Date.now() + 5 * 60_000);
    expect(early.actions).toEqual([]);
    const r = await c.agentic.evaluateAndAct(Date.now() + 31 * 60_000);
    expect(r.actions).toHaveLength(1);
    expect(c.store.get('l1')?.state.isOn).toBe(false);
  });

  it('getStatus expõe modo, piloto e contagem de ações', () => {
    const { c } = setup();
    expect(c.agentic.getStatus()).toMatchObject({ autopilotEnabled: true, activeMode: 'balanced', totalActionsTaken: 0 });
  });
});

describe('ScheduledTasks via processCommand', () => {
  it('"desligar a luz em 5 minutos" agenda sem chamar a IA', async () => {
    const { c } = setup();
    const r = await c.agentic.processCommand('desligar a luz em 5 minutos');
    expect(r.scheduledTask?.actionCommand).toBe('desligar a luz');
    expect(r.scheduledTask?.delaySeconds).toBe(300);
    expect(c.tasks.list()[0].status).toBe('pending');
    c.tasks.cancel(r.scheduledTask!.id);
    expect(c.tasks.list()[0].status).toBe('cancelled');
  });
});
