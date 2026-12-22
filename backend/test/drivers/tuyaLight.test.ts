import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/integrations/tuyaClient', () => ({
  isTuyaConfigured: vi.fn(() => true),
  sendTuyaDeviceCommands: vi.fn(async () => ({ success: true })),
  fetchTuyaDeviceInfo: vi.fn(async () => ({ success: true, online: true, status: [] })),
  fetchTuyaUserDevices: vi.fn(async () => ({ success: true, devices: [] })),
  mapTuyaCategoryToType: vi.fn(() => 'tuya-light'),
  getTuyaPublicConfig: vi.fn(() => ({})),
  saveTuyaConfig: vi.fn(),
  initTuyaClient: vi.fn(),
  TUYA_NOT_CONFIGURED_MESSAGE: 'Tuya Cloud não configurada. Defina TUYA_CLIENT_ID/TUYA_CLIENT_SECRET.',
}));

import * as tuya from '../../src/integrations/tuyaClient';
import { hexToTuyaHsv, tuyaHsvToHex } from '../../src/drivers/tuya-light/color';
import { tuyaLight } from '../../src/drivers/tuya-light';
import { buildContainer } from '../../src/container';
import { tmpDir } from '../helpers/tmp';

const setup = () => {
  const c = buildContainer({ dataDir: tmpDir(), drivers: [tuyaLight] });
  c.store.upsert({
    id: 'tuya-light-sala',
    driverType: 'tuya-light',
    name: 'Luz Sala',
    config: { tuyaDeviceId: 'dev123' },
    state: {},
    online: true,
    lastUpdated: null,
  });
  return c;
};

beforeEach(() => {
  vi.mocked(tuya.isTuyaConfigured).mockReturnValue(true);
  vi.mocked(tuya.sendTuyaDeviceCommands).mockClear();
});

describe('conversão de cor', () => {
  it('hex → HSV Tuya', () => {
    expect(hexToTuyaHsv('#ff0000')).toEqual({ h: 0, s: 1000, v: 1000 });
  });
  it('ida e volta #00bfff', () => {
    const { h, s, v } = hexToTuyaHsv('#00bfff');
    expect(tuyaHsvToHex(h, s, v)).toBe('#00bfff');
  });
});

describe('driver tuya-light', () => {
  it('set_color envia colour_data_v2 com HSV', async () => {
    const c = setup();
    const r = await c.executor.execute('tuya_light_set_color', { color: '#ff0000' });
    expect(r.success).toBe(true);
    expect(tuya.sendTuyaDeviceCommands).toHaveBeenCalledWith('dev123', [
      { code: 'switch_led', value: true },
      { code: 'work_mode', value: 'colour' },
      { code: 'colour_data_v2', value: { h: 0, s: 1000, v: 1000 } },
    ]);
    expect(c.store.get('tuya-light-sala')?.state).toMatchObject({ isOn: true, color: '#ff0000', mode: 'colour' });
  });

  it('set_brightness 50 em modo branco envia bright_value_v2 500', async () => {
    const c = setup();
    await c.executor.execute('tuya_light_set_brightness', { brightness: 50 });
    expect(tuya.sendTuyaDeviceCommands).toHaveBeenCalledWith('dev123', [
      { code: 'switch_led', value: true },
      { code: 'work_mode', value: 'white' },
      { code: 'bright_value_v2', value: 500 },
    ]);
  });

  it('Tuya não configurada → success:false sem chamar a nuvem', async () => {
    vi.mocked(tuya.isTuyaConfigured).mockReturnValue(false);
    const c = setup();
    const r = await c.executor.execute('tuya_light_set_power', { isOn: true });
    expect(r.success).toBe(false);
    expect(r.message).toContain('Tuya Cloud não configurada');
    expect(tuya.sendTuyaDeviceCommands).not.toHaveBeenCalled();
  });

  it('falha da nuvem vira success:false e não altera estado', async () => {
    vi.mocked(tuya.sendTuyaDeviceCommands).mockResolvedValueOnce({ success: false, msg: 'device offline' });
    const c = setup();
    const r = await c.executor.execute('tuya_light_set_power', { isOn: true });
    expect(r.success).toBe(false);
    expect(r.message).toContain('device offline');
    expect(c.store.get('tuya-light-sala')?.state.isOn).toBeUndefined();
  });

  it('cor inválida é rejeitada pela validação', async () => {
    const c = setup();
    const r = await c.executor.execute('tuya_light_set_color', { color: 'azul' });
    expect(r.success).toBe(false);
    expect(tuya.sendTuyaDeviceCommands).not.toHaveBeenCalled();
  });

  it('refreshState converte status Tuya', async () => {
    vi.mocked(tuya.fetchTuyaDeviceInfo).mockResolvedValueOnce({
      success: true,
      online: true,
      status: [
        { code: 'switch_led', value: true },
        { code: 'bright_value_v2', value: 750 },
        { code: 'temp_value_v2', value: 200 },
        { code: 'work_mode', value: 'white' },
      ],
    });
    const c = setup();
    const state = await tuyaLight.refreshState!(c.store.get('tuya-light-sala')!, c.ctx);
    expect(state).toMatchObject({ isOn: true, brightness: 75, temperature: 20, mode: 'white' });
  });

  it('presence trigger e cor de presença ficam no estado', async () => {
    const c = setup();
    await c.executor.execute('tuya_light_set_presence_trigger', { enabled: true });
    await c.executor.execute('tuya_light_set_presence_color', { color: '#00ff00' });
    expect(c.store.get('tuya-light-sala')?.state).toMatchObject({ presenceTrigger: true, presenceColor: '#00ff00' });
  });

  it('container sobe sem env Tuya', () => {
    expect(() => buildContainer({ dataDir: tmpDir(), drivers: [tuyaLight] })).not.toThrow();
  });
});
