import { beforeEach, describe, expect, it } from 'vitest';
import { toolName } from '../../src/core/toolNames';
import { device, makeCore, makeFakeLampDriver } from '../helpers/fakeDriver';

describe('toolName', () => {
  it('troca hífen por underscore', () => {
    expect(toolName('tuya-light', 'set_power')).toBe('tuya_light_set_power');
  });
});

describe('Executor', () => {
  let core: ReturnType<typeof makeCore>;
  let fake: ReturnType<typeof makeFakeLampDriver>;

  beforeEach(() => {
    core = makeCore();
    fake = makeFakeLampDriver();
    core.registry.register(fake.driver);
    core.store.upsert(device('l1', 'Luz Sala'));
    core.store.upsert(device('l2', 'Luz Quarto'));
  });

  it('catálogo contém ferramenta do driver com deviceId/target e as genéricas', () => {
    const cat = core.executor.catalog();
    const tool = cat.find((t) => t.name === 'fake_lamp_set_brightness');
    expect(tool).toBeDefined();
    const props = (tool!.inputSchema as { properties: Record<string, unknown> }).properties;
    expect(Object.keys(props)).toEqual(expect.arrayContaining(['brightness', 'deviceId', 'target']));
    expect(tool!.description).toContain('[Lâmpada Fake]');
    expect(tool!.driverType).toBe('fake-lamp');
    expect(cat.map((t) => t.name)).toEqual(expect.arrayContaining(['devices_list', 'devices_get_status']));
  });

  it('argumento inválido devolve mensagem sem chamar o driver', async () => {
    const r = await core.executor.execute('fake_lamp_set_brightness', { brightness: 150, deviceId: 'l1' });
    expect(r.success).toBe(false);
    expect(r.message).toContain('brightness');
    expect(fake.runBrightness).not.toHaveBeenCalled();
  });

  it('resolve target, executa e persiste estado', async () => {
    const r = await core.executor.execute('fake_lamp_set_brightness', { brightness: 40, target: 'sala' });
    expect(r.success).toBe(true);
    expect(fake.runBrightness.mock.calls[0][0].id).toBe('l1');
    expect(core.store.get('l1')?.state.brightness).toBe(40);
  });

  it('target ambíguo não age e cita os candidatos', async () => {
    const r = await core.executor.execute('fake_lamp_set_brightness', { brightness: 40, target: 'luz' });
    expect(r.success).toBe(false);
    expect(r.message).toContain('Luz Sala');
    expect(r.message).toContain('Luz Quarto');
    expect(fake.runBrightness).not.toHaveBeenCalled();
  });

  it('dispositivo não encontrado lista os disponíveis', async () => {
    const r = await core.executor.execute('fake_lamp_set_brightness', { brightness: 1, target: 'garagem' });
    expect(r.success).toBe(false);
    expect(r.message).toContain('Luz Sala');
  });

  it('exceção do driver vira success:false', async () => {
    const r = await core.executor.execute('fake_lamp_explode', { deviceId: 'l1' });
    expect(r).toEqual({ success: false, message: 'Tuya offline' });
  });

  it('ferramenta desconhecida', async () => {
    const r = await core.executor.execute('nao_existe', {});
    expect(r.success).toBe(false);
    expect(r.message).toContain('nao_existe');
  });

  it('devices_list retorna os dispositivos', async () => {
    const r = await core.executor.execute('devices_list', {});
    expect(r.success).toBe(true);
    expect((r.data as Array<{ id: string }>).map((d) => d.id)).toEqual(['l1', 'l2']);
  });

  it('registerGenericTool adiciona ferramenta ao catálogo', async () => {
    core.executor.registerGenericTool(
      { name: 'devices_ping', description: 'ping', kind: 'query', inputSchema: { type: 'object', properties: {} } },
      async () => ({ success: true, message: 'pong' })
    );
    expect(core.executor.catalog().some((t) => t.name === 'devices_ping')).toBe(true);
    expect((await core.executor.execute('devices_ping', {})).message).toBe('pong');
  });

  it('devices_get_status/devices_list não expõem config (chaves de pareamento)', async () => {
    core.store.upsert({ ...device('tv', 'TV Sala'), config: { clientKey: 'segredo-123' } });
    const one = await core.executor.execute('devices_get_status', { deviceId: 'tv' });
    const all = await core.executor.execute('devices_get_status', {});
    const list = await core.executor.execute('devices_list', {});
    for (const r of [one, all, list]) {
      expect(r.message).not.toContain('segredo-123');
      expect(JSON.stringify(r.data ?? null)).not.toContain('segredo-123');
    }
  });
});
