import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/integrations/telegram', () => ({
  sendTelegramMessage: vi.fn(async () => ({ success: true, message: 'enviado' })),
  isTelegramConfigured: vi.fn(() => true),
  getTelegramPublicConfig: vi.fn(() => ({ isConfigured: true })),
  saveTelegramConfig: vi.fn(),
  initTelegram: vi.fn(),
}));
vi.mock('../../src/integrations/twilio', () => ({
  sendWhatsApp: vi.fn(async () => ({ success: true, message: 'ok' })),
  makeVoiceCall: vi.fn(async () => ({ success: true, message: 'ok' })),
  isTwilioConfigured: vi.fn(() => true),
}));

import { TEST_INTERNAL_SECRET } from '../helpers/auth';
import * as telegram from '../../src/integrations/telegram';
import * as twilio from '../../src/integrations/twilio';
import { buildContainer } from '../../src/container';
import { createApp } from '../../src/app';
import { tmpDir } from '../helpers/tmp';

beforeEach(() => vi.clearAllMocks());

describe('EmergencyService', () => {
  it('dispara no Telegram uma vez e deduplica a segunda idêntica', async () => {
    const c = buildContainer({ dataDir: tmpDir() });
    const a = await c.emergency.dispatch({ title: 'Invasão', message: 'Porta aberta', severity: 'critical' });
    const b = await c.emergency.dispatch({ title: 'Invasão', message: 'Porta aberta', severity: 'critical' });
    expect(a.telegram).toBe('sent');
    expect(b.telegram).toBe('skipped_duplicate');
    expect(telegram.sendTelegramMessage).toHaveBeenCalledTimes(1);
  });

  it('respeita canal configurado (both → telegram + whatsapp)', async () => {
    const c = buildContainer({ dataDir: tmpDir() });
    c.emergency.updateConfig({ activeChannel: 'both', whatsappEnabled: true, phoneNumber: '+5511999999999' });
    await c.emergency.dispatch({ title: 'Teste', message: 'x', severity: 'critical' });
    expect(twilio.sendWhatsApp).toHaveBeenCalledTimes(1);
  });

  it('severidade abaixo do mínimo não dispara', async () => {
    const c = buildContainer({ dataDir: tmpDir() });
    const r = await c.emergency.dispatch({ title: 'Leve', message: 'x', severity: 'warning' });
    expect(r.telegram).toBe('below_min_severity');
    expect(telegram.sendTelegramMessage).not.toHaveBeenCalled();
  });

  it('rotas usadas pelo MCP de notificações aceitam segredo interno', async () => {
    const c = buildContainer({ dataDir: tmpDir() });
    const app = createApp(c);
    const send = await request(app).post('/api/emergency/telegram/send').set('x-internal-secret', TEST_INTERNAL_SECRET).send({ message: 'oi' });
    expect(send.body).toMatchObject({ success: true });
    const trig = await request(app).post('/api/emergency/trigger').set('x-internal-secret', TEST_INTERNAL_SECRET).send({ title: 'Alerta', message: 'm', severity: 'critical' });
    expect(trig.body.success).toBe(true);
    expect((await request(app).post('/api/emergency/trigger').send({ title: 'x', message: 'y' })).status).toBe(401);
  });

  it('trigger sem nenhum canal enviado responde success:false', async () => {
    const c = buildContainer({ dataDir: tmpDir() });
    c.emergency.updateConfig({ activeChannel: 'whatsapp', whatsappEnabled: false });
    const app = createApp(c);
    const r = await request(app).post('/api/emergency/trigger').set('x-internal-secret', TEST_INTERNAL_SECRET).send({ title: 'Invasão', message: 'm', severity: 'critical' });
    expect(r.body.success).toBe(false);
    const low = await request(app).post('/api/emergency/trigger').set('x-internal-secret', TEST_INTERNAL_SECRET).send({ title: 'Leve', message: 'm', severity: 'warning' });
    expect(low.body.success).toBe(false);
  });
});
