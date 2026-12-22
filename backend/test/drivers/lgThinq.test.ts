import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/drivers/lg-thinq/thinqClient', () => ({
  isThinqConfigured: vi.fn(() => true),
  initThinqClient: vi.fn(),
  getThinqPublicConfig: vi.fn(() => ({ isConfigured: true })),
  saveThinqConfig: vi.fn(),
  fetchWasherState: vi.fn(async () => ({ success: true, state: { runState: 'STANDBY', powerOn: true } })),
  listThinqDevices: vi.fn(async () => ({ success: true, devices: [{ id: 'w1', name: 'Lavadora', type: 'WASHER', model: 'X' }] })),
  sendWasherOperation: vi.fn(async () => ({ success: true })),
  THINQ_NOT_CONFIGURED_MESSAGE: 'LG ThinQ não configurado.',
}));

import * as thinq from '../../src/drivers/lg-thinq/thinqClient';
import { lgThinq } from '../../src/drivers/lg-thinq';
import { lgWebos } from '../../src/drivers/lg-webos';
import { buildContainer } from '../../src/container';
import { tmpDir } from '../helpers/tmp';

vi.mock('../../src/drivers/lg-webos/webosClient', () => ({
  webosClient: { request: vi.fn(async () => ({ success: true })), isReachable: vi.fn(async () => true) },
}));
import { webosClient } from '../../src/drivers/lg-webos/webosClient';

const setup = () => {
  const c = buildContainer({ dataDir: tmpDir(), drivers: [lgThinq, lgWebos] });
  c.store.upsert({ id: 'lg-thinq-lavadora', driverType: 'lg-thinq', name: 'Lavadora', config: { thinqDeviceId: 'w1' }, state: {}, online: true, lastUpdated: null });
  c.store.upsert({ id: 'lg-webos-tv', driverType: 'lg-webos', name: 'TV', config: { ip: '10.0.0.5', clientKey: 'k' }, state: {}, online: true, lastUpdated: null });
  return c;
};

beforeEach(() => vi.clearAllMocks());

describe('driver lg-thinq', () => {
  it('start envia operação START', async () => {
    const c = setup();
    const r = await c.executor.execute('lg_thinq_start', {});
    expect(r.success).toBe(true);
    expect(thinq.sendWasherOperation).toHaveBeenCalledWith('w1', 'START');
  });

  it('power off envia POWER_OFF', async () => {
    const c = setup();
    await c.executor.execute('lg_thinq_power', { on: false });
    expect(thinq.sendWasherOperation).toHaveBeenCalledWith('w1', 'POWER_OFF');
  });

  it('select_cycle guarda o ciclo no estado', async () => {
    const c = setup();
    const r = await c.executor.execute('lg_thinq_select_cycle', { cycle: 'Rápido 14 min' });
    expect(r.success).toBe(true);
    expect(c.store.get('lg-thinq-lavadora')?.state.cycleName).toBe('Rápido 14 min');
  });

  it('complete_test gera alerta e toast nas TVs', async () => {
    const c = setup();
    await c.executor.execute('lg_thinq_complete_test', {});
    expect(c.alerts.list()[0].title).toBe('Ciclo da lavadora concluído');
    expect(webosClient.request).toHaveBeenCalledWith(
      expect.objectContaining({ ip: '10.0.0.5' }),
      'ssap://system.notifications/createToast',
      expect.objectContaining({ message: expect.stringContaining('Lavagem concluída') })
    );
  });

  it('refreshState detecta transição para COMPLETE e notifica', async () => {
    const c = setup();
    c.store.patchState('lg-thinq-lavadora', { runState: 'SPINNING' });
    vi.mocked(thinq.fetchWasherState).mockResolvedValueOnce({ success: true, state: { runState: 'COMPLETE', powerOn: true } });
    await lgThinq.refreshState!(c.store.get('lg-thinq-lavadora')!, c.ctx);
    expect(c.alerts.list()).toHaveLength(1);
  });

  it('ThinQ não configurado → success:false', async () => {
    vi.mocked(thinq.isThinqConfigured).mockReturnValueOnce(false);
    const c = setup();
    const r = await c.executor.execute('lg_thinq_start', {});
    expect(r.success).toBe(false);
    expect(thinq.sendWasherOperation).not.toHaveBeenCalled();
  });
});
