import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/integrations/tuyaClient', () => ({
  isTuyaConfigured: vi.fn(() => true),
  sendTuyaDeviceCommands: vi.fn(async () => ({ success: true })),
  fetchTuyaDeviceInfo: vi.fn(async () => ({ success: true, online: true, status: [] })),
  fetchTuyaUserDevices: vi.fn(async () => ({ success: true, devices: [] })),
  allocateTuyaCameraStream: vi.fn(async () => ({ success: true, url: 'https://stream.example.com/live.m3u8' })),
  initTuyaClient: vi.fn(),
  TUYA_NOT_CONFIGURED_MESSAGE: 'Tuya Cloud não configurada. Defina TUYA_CLIENT_ID/TUYA_CLIENT_SECRET.',
}));

import fs from 'fs';
import request from 'supertest';
import * as tuya from '../../src/integrations/tuyaClient';
import { tuyaCamera } from '../../src/drivers/tuya-camera';
import { checkMotionOnce, createMotionPollerState } from '../../src/drivers/tuya-camera/motionPoller';
import { setLatestFrame } from '../../src/drivers/tuya-camera/frames';
import { buildContainer } from '../../src/container';
import { createApp } from '../../src/app';
import { testToken } from '../helpers/auth';
import { tmpDir } from '../helpers/tmp';

const setup = () => {
  const c = buildContainer({ dataDir: tmpDir(), drivers: [tuyaCamera] });
  c.store.upsert({
    id: 'tuya-camera-sala',
    driverType: 'tuya-camera',
    name: 'Câmera Sala',
    config: { tuyaDeviceId: 'cam123' },
    state: { motionDetection: true },
    online: true,
    lastUpdated: null,
  });
  return c;
};

beforeEach(() => {
  vi.mocked(tuya.sendTuyaDeviceCommands).mockClear();
  vi.useRealTimers();
});

describe('driver tuya-camera', () => {
  it('ptz_move up envia ptz_control 0', async () => {
    const c = setup();
    const r = await c.executor.execute('tuya_camera_ptz_move', { direction: 'up' });
    expect(r.success).toBe(true);
    expect(tuya.sendTuyaDeviceCommands).toHaveBeenCalledWith('cam123', [{ code: 'ptz_control', value: '0' }]);
  });

  it('ptz_move stop envia ptz_stop', async () => {
    const c = setup();
    await c.executor.execute('tuya_camera_ptz_move', { direction: 'stop' });
    expect(tuya.sendTuyaDeviceCommands).toHaveBeenCalledWith('cam123', [{ code: 'ptz_stop', value: true }]);
  });

  it('set_night_vision on envia basic_nightvision 2', async () => {
    const c = setup();
    await c.executor.execute('tuya_camera_set_night_vision', { mode: 'on' });
    expect(tuya.sendTuyaDeviceCommands).toHaveBeenCalledWith('cam123', [{ code: 'basic_nightvision', value: '2' }]);
    expect(c.store.get('tuya-camera-sala')?.state.nightVision).toBe('on');
  });

  it('snapshot sem frame gera registro SVG', async () => {
    const c = setup();
    const r = await c.executor.execute('tuya_camera_snapshot', {});
    expect(r.success).toBe(true);
    const snap = c.snapshots.list('tuya-camera-sala')[0];
    expect(snap.file.endsWith('.svg')).toBe(true);
    expect(fs.existsSync(c.snapshots.filePath(snap.file)!)).toBe(true);
  });

  it('snapshot com frame sincronizado gera JPG', async () => {
    const c = setup();
    setLatestFrame('tuya-camera-sala', Buffer.from('fake-jpeg').toString('base64'));
    await c.executor.execute('tuya_camera_snapshot', {});
    expect(c.snapshots.list('tuya-camera-sala')[0].file.endsWith('.jpg')).toBe(true);
  });

  it('get_stream_url devolve URL via proxy', async () => {
    const c = setup();
    const r = await c.executor.execute('tuya_camera_get_stream_url', {});
    expect(r.success).toBe(true);
    expect((r.data as { proxyUrl: string }).proxyUrl).toContain('/api/drivers/tuya-camera/hls-proxy');
  });

  it('hls-proxy recusa host que não é de stream alocado', async () => {
    const c = setup();
    const token = await testToken();
    const res = await request(createApp(c)).get(`/api/drivers/tuya-camera/hls-proxy?url=${encodeURIComponent('http://169.254.169.254/x')}&token=${token}`);
    expect(res.status).toBe(403);
  });

  it('rotas de mídia exigem token', async () => {
    const c = setup();
    expect((await request(createApp(c)).get('/api/drivers/tuya-camera/snapshots')).status).toBe(401);
  });
});

describe('motionPoller', () => {
  it('emite presence uma vez quando o código de movimento muda', async () => {
    const c = setup();
    const seen: string[] = [];
    c.events.on('presence', (p) => seen.push(String(p.deviceId)));
    const st = createMotionPollerState();
    vi.mocked(tuya.fetchTuyaDeviceInfo).mockResolvedValueOnce({ success: true, status: [{ code: 'movement_detect_pic', value: 'a' }] });
    await checkMotionOnce(c.ctx, st);
    vi.mocked(tuya.fetchTuyaDeviceInfo).mockResolvedValueOnce({ success: true, status: [{ code: 'movement_detect_pic', value: 'b' }] });
    await checkMotionOnce(c.ctx, st);
    vi.mocked(tuya.fetchTuyaDeviceInfo).mockResolvedValueOnce({ success: true, status: [{ code: 'movement_detect_pic', value: 'b' }] });
    await checkMotionOnce(c.ctx, st);
    expect(seen).toEqual(['tuya-camera-sala']);
  });

  it('sem código de movimento não emite e loga uma vez', async () => {
    const c = setup();
    const logs: string[] = [];
    c.ctx.log = (m) => logs.push(m);
    const seen: unknown[] = [];
    c.events.on('presence', (p) => seen.push(p));
    const st = createMotionPollerState();
    vi.mocked(tuya.fetchTuyaDeviceInfo).mockResolvedValue({ success: true, status: [{ code: 'basic_flip', value: false }] });
    await checkMotionOnce(c.ctx, st);
    await checkMotionOnce(c.ctx, st);
    expect(seen).toEqual([]);
    expect(logs.filter((l) => l.includes('movimento não disponível'))).toHaveLength(1);
  });
});
