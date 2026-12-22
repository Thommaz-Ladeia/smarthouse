import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { TEST_INTERNAL_SECRET } from '../helpers/auth';
import { buildContainer } from '../../src/container';
import { createApp } from '../../src/app';
import { defineCapability, defineDriver } from '../../src/core/types';
import { LightAutoOff } from '../../src/services/lightAutoOff';
import { startPresenceService } from '../../src/services/presenceService';
import { tmpDir } from '../helpers/tmp';

const calls: Array<{ cap: string; id: string; input: Record<string, unknown> }> = [];
const cap = (name: string, input: z.ZodObject, stateOf: (i: Record<string, unknown>) => Record<string, unknown>) =>
  defineCapability({
    name,
    description: name,
    kind: 'action',
    input,
    run: async (d, i) => {
      calls.push({ cap: name, id: d.id, input: i });
      return { success: true, message: 'ok', state: stateOf(i) };
    },
  });

const fakeLight = defineDriver({
  type: 'fake-light',
  label: 'Luz',
  category: 'light',
  configSchema: z.object({}),
  capabilities: [
    cap('set_power', z.object({ isOn: z.boolean() }), (i) => ({ isOn: i.isOn })),
    cap('set_color', z.object({ color: z.string(), brightness: z.number().optional() }), (i) => ({ isOn: true, color: i.color, mode: 'colour', ...(i.brightness ? { brightness: i.brightness } : {}) })),
    cap('set_brightness', z.object({ brightness: z.number() }), (i) => ({ isOn: true, brightness: i.brightness, mode: 'white' })),
  ],
});
const fakeCam = defineDriver({
  type: 'tuya-camera',
  label: 'Cam',
  category: 'camera',
  configSchema: z.object({}),
  capabilities: [
    defineCapability({
      name: 'snapshot',
      description: 'snap',
      kind: 'action',
      input: z.object({ reason: z.string().optional() }),
      run: async () => ({ success: true, message: 'ok', data: { url: '/snap.jpg' } }),
    }),
  ],
});

const light = (id: string, state: Record<string, unknown>) => ({ id, driverType: 'fake-light', name: id, config: {}, state, online: true, lastUpdated: null });

function setup() {
  const c = buildContainer({ dataDir: tmpDir(), drivers: [fakeLight, fakeCam] });
  c.store.upsert(light('com-trigger', { presenceTrigger: true, isOn: false }));
  c.store.upsert(light('sem-trigger', { isOn: false }));
  c.store.upsert(light('branca-ligada', { presenceTrigger: true, isOn: true, mode: 'white', brightness: 40 }));
  return c;
}

beforeEach(() => {
  calls.length = 0;
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

describe('LightAutoOff', () => {
  it('liga só luzes com gatilho, na cor de presença', async () => {
    const c = setup();
    c.store.patchState('com-trigger', { presenceColor: '#00ff00' });
    await new LightAutoOff(c, 5).handle();
    const ids = calls.map((x) => x.id);
    expect(ids).toContain('com-trigger');
    expect(ids).not.toContain('sem-trigger');
    expect(calls.find((x) => x.id === 'com-trigger')).toMatchObject({ cap: 'set_color', input: { color: '#00ff00', brightness: 100 } });
  });

  it('nova presença antes de expirar reinicia o timer', async () => {
    const c = setup();
    const auto = new LightAutoOff(c, 5);
    await auto.handle();
    await vi.advanceTimersByTimeAsync(4000);
    await auto.handle();
    calls.length = 0;
    await vi.advanceTimersByTimeAsync(4000);
    expect(calls).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1500);
    expect(calls.length).toBeGreaterThan(0);
  });

  it('ao expirar restaura o estado anterior', async () => {
    const c = setup();
    await new LightAutoOff(c, 5).handle();
    calls.length = 0;
    await vi.advanceTimersByTimeAsync(5100);
    expect(calls.find((x) => x.id === 'com-trigger')).toMatchObject({ cap: 'set_power', input: { isOn: false } });
    expect(calls.find((x) => x.id === 'branca-ligada')).toMatchObject({ cap: 'set_brightness', input: { brightness: 40 } });
  });
});

describe('presenceService', () => {
  it('presença gera alerta com snapshot da câmera com foto por presença', async () => {
    vi.useRealTimers();
    const c = setup();
    c.store.upsert({ id: 'cam', driverType: 'tuya-camera', name: 'Cam', config: {}, state: { presenceSnapshot: true }, online: true, lastUpdated: null });
    const stop = startPresenceService(c, new LightAutoOff(c, 5));
    c.events.emit('presence', { deviceId: 'cam', source: 'teste', at: new Date().toISOString() });
    await new Promise((r) => setTimeout(r, 20));
    const alert = c.alerts.list()[0];
    expect(alert.title).toBe('Presença detectada');
    expect(alert.snapshotUrl).toBe('/snap.jpg');
    stop();
  });

  it('POST /api/events/presence com segredo interno → 202 e emite evento', async () => {
    vi.useRealTimers();
    const c = setup();
    const seen: string[] = [];
    c.events.on('presence', (p) => seen.push(p.source));
    const res = await request(createApp(c)).post('/api/events/presence').set('x-internal-secret', TEST_INTERNAL_SECRET).send({ source: 'sensor-externo' });
    expect(res.status).toBe(202);
    expect(seen).toEqual(['sensor-externo']);
  });
});
