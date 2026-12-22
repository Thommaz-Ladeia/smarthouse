import request from 'supertest';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app';
import { buildContainer } from '../../src/container';
import { tuyaCamera } from '../../src/drivers/tuya-camera';
import { testToken } from '../helpers/auth';
import { tmpDir } from '../helpers/tmp';

// JPEG mínimo (cabeçalho FFD8) em base64
const JPEG_B64 = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 0xff, 0xd9]).toString('base64');

let token = '';
beforeAll(async () => {
  token = await testToken();
});

function setup(withCamera = true) {
  const c = buildContainer({ dataDir: tmpDir(), drivers: [tuyaCamera] });
  if (withCamera) {
    c.store.upsert({ id: 'cam-1', driverType: 'tuya-camera', name: 'Câmera Sala', config: { tuyaDeviceId: 'x' }, state: {}, online: true, lastUpdated: null });
  }
  return { c, app: createApp(c) };
}

describe('/api/vision', () => {
  it('capture-frame sem câmera/frame → 404', async () => {
    const { app } = setup(false);
    const res = await request(app).get('/api/vision/capture-frame').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Nenhum frame disponível');
  });

  it('capture-frame devolve o frame sincronizado (image/jpeg) e aceita o segredo interno', async () => {
    const { app } = setup();
    const sync = await request(app)
      .post('/api/drivers/tuya-camera/sync-frame')
      .set('Authorization', `Bearer ${token}`)
      .send({ deviceId: 'cam-1', imageBase64: `data:image/jpeg;base64,${JPEG_B64}` });
    expect(sync.status).toBe(200);
    const res = await request(app).get('/api/vision/capture-frame').set('x-internal-secret', 'x'.repeat(40));
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('image/jpeg');
    expect(Buffer.from(res.body).toString('base64')).toBe(JPEG_B64);
    const json = await request(app).post('/api/vision/capture-frame').set('Authorization', `Bearer ${token}`).send({});
    expect(json.body).toEqual({ success: true, imageBase64: `data:image/jpeg;base64,${JPEG_B64}` });
  });

  it('POST /analyze repassa o resultado do MCP de visão', async () => {
    const { c, app } = setup();
    const spy = vi.spyOn(c.mcpVision, 'callTool').mockResolvedValue({ success: true, text: JSON.stringify({ success: true, threatLevel: 'baixo' }) });
    const res = await request(app).post('/api/vision/analyze').set('Authorization', `Bearer ${token}`).send({ prompt: 'portas' });
    expect(res.body).toEqual({ success: true, threatLevel: 'baixo' });
    expect(spy).toHaveBeenCalledWith('vision_analyze_security', { prompt: 'portas' });
  });

  it('GET /persons?photos=1 pede as fotos ao MCP', async () => {
    const { c, app } = setup();
    const spy = vi.spyOn(c.mcpVision, 'callTool').mockResolvedValue({ success: true, text: JSON.stringify({ success: true, persons: [] }) });
    await request(app).get('/api/vision/persons?photos=1').set('Authorization', `Bearer ${token}`);
    expect(spy).toHaveBeenCalledWith('vision_list_registered_persons', { includePhotos: true });
  });

  it('falha do MCP vira success:false legível; register valida campos; sem token → 401', async () => {
    const { c, app } = setup();
    vi.spyOn(c.mcpVision, 'callTool').mockResolvedValue({ success: false, text: 'GEMINI_API_KEY não configurada' });
    const auth = { Authorization: `Bearer ${token}` };
    expect((await request(app).get('/api/vision/persons').set(auth)).body).toEqual({ success: false, message: 'GEMINI_API_KEY não configurada' });
    expect((await request(app).post('/api/vision/register').set(auth).send({ name: 'Ana' })).status).toBe(400);
    expect((await request(app).get('/api/vision/persons')).status).toBe(401);
  });
});
