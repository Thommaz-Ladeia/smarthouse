import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/drivers/lg-webos/webosClient', () => ({
  webosClient: {
    request: vi.fn(async () => ({ success: true, result: {} })),
    sendButton: vi.fn(async () => true),
    wakeOnLan: vi.fn(async () => true),
    isReachable: vi.fn(async () => true),
    scan: vi.fn(async () => [{ name: 'TV Sala', ip: '10.0.0.5', model: 'LG' }]),
    readState: vi.fn(async () => ({ online: true, powerOn: true, volume: 12, muted: false })),
    pair: vi.fn(async () => ({ success: true, clientKey: 'key-123', message: 'ok' })),
  },
}));

import request from 'supertest';
import { webosClient } from '../../src/drivers/lg-webos/webosClient';
import { lgWebos } from '../../src/drivers/lg-webos';
import { buildContainer } from '../../src/container';
import { createApp } from '../../src/app';
import { testToken } from '../helpers/auth';
import { tmpDir } from '../helpers/tmp';

const setup = () => {
  const c = buildContainer({ dataDir: tmpDir(), drivers: [lgWebos] });
  c.store.upsert({
    id: 'lg-webos-tv-sala',
    driverType: 'lg-webos',
    name: 'TV Sala',
    config: { ip: '10.0.0.5', clientKey: 'k', mac: 'aa:bb:cc:dd:ee:ff' },
    state: {},
    online: true,
    lastUpdated: null,
  });
  return c;
};
const target = { ip: '10.0.0.5', clientKey: 'k', mac: 'aa:bb:cc:dd:ee:ff' };

beforeEach(() => vi.clearAllMocks());

describe('driver lg-webos', () => {
  it('set_volume 30 envia ssap://audio/setVolume', async () => {
    const c = setup();
    const r = await c.executor.execute('lg_webos_set_volume', { volume: 30 });
    expect(r.success).toBe(true);
    expect(webosClient.request).toHaveBeenCalledWith(target, 'ssap://audio/setVolume', { volume: 30 });
    expect(c.store.get('lg-webos-tv-sala')?.state.volume).toBe(30);
  });

  it('falha da TV → success:false com mensagem de rede', async () => {
    vi.mocked(webosClient.request).mockResolvedValueOnce({ success: false, error: 'ECONNREFUSED' });
    const c = setup();
    const r = await c.executor.execute('lg_webos_power_off', {});
    expect(r.success).toBe(false);
    expect(r.message).toContain('não respondeu');
  });

  it('power_on usa Wake-on-LAN', async () => {
    const c = setup();
    const r = await c.executor.execute('lg_webos_power_on', {});
    expect(r.success).toBe(true);
    expect(webosClient.wakeOnLan).toHaveBeenCalledWith('aa:bb:cc:dd:ee:ff', '10.0.0.5');
  });

  it('remote_button inválido é rejeitado', async () => {
    const c = setup();
    const r = await c.executor.execute('lg_webos_remote_button', { button: 'X' });
    expect(r.success).toBe(false);
    expect(webosClient.sendButton).not.toHaveBeenCalled();
  });

  it('show_toast envia notificação', async () => {
    const c = setup();
    await c.executor.execute('lg_webos_show_toast', { message: 'Olá' });
    expect(webosClient.request).toHaveBeenCalledWith(target, 'ssap://system.notifications/createToast', { message: 'Olá' });
  });

  it('pareamento grava clientKey no config do dispositivo', async () => {
    const c = setup();
    const token = await testToken();
    const res = await request(createApp(c))
      .post('/api/drivers/lg-webos/pair')
      .set('Authorization', `Bearer ${token}`)
      .send({ deviceId: 'lg-webos-tv-sala' });
    expect(res.body.success).toBe(true);
    expect(c.store.get('lg-webos-tv-sala')?.config.clientKey).toBe('key-123');
  });

  it('discover usa o scan da rede', async () => {
    const c = setup();
    const found = await lgWebos.discover!(c.ctx);
    expect(found[0]).toMatchObject({ driverType: 'lg-webos', name: 'TV Sala', config: { ip: '10.0.0.5' } });
  });
});
