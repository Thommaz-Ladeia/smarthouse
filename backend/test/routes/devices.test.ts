import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { TEST_INTERNAL_SECRET, testToken } from '../helpers/auth';
import { createApp } from '../../src/app';
import { buildContainer } from '../../src/container';
import { exampleSwitch } from '../../src/drivers/example-switch';
import { loadDrivers } from '../../src/drivers';
import { tmpDir } from '../helpers/tmp';

let token = '';
beforeAll(async () => {
  token = await testToken();
});

const setup = () => {
  const c = buildContainer({ dataDir: tmpDir(), drivers: [exampleSwitch] });
  return { c, app: createApp(c) };
};
const auth = () => ({ Authorization: `Bearer ${token}` });

describe('drivers/index', () => {
  it('example-switch só entra com SMARTFRANK_EXAMPLE_DRIVER=1', () => {
    expect(loadDrivers({ SMARTFRANK_EXAMPLE_DRIVER: '1' }).map((d) => d.type)).toContain('example-switch');
    expect(loadDrivers({}).map((d) => d.type)).not.toContain('example-switch');
  });
});

describe('rotas de dispositivos', () => {
  it('cadastra, aciona capacidade e reflete estado', async () => {
    const { c, app } = setup();
    const created = await request(app).post('/api/devices').set(auth()).send({ driverType: 'example-switch', name: 'Tomada Sala', room: 'sala', config: {} });
    expect(created.status).toBe(201);
    expect(created.body.id).toBe('example-switch-tomada-sala');

    const r = await request(app).post(`/api/devices/${created.body.id}/capabilities/set_power`).set(auth()).send({ isOn: true });
    expect(r.status).toBe(200);
    expect(r.body.success).toBe(true);
    expect(c.store.get(created.body.id)?.state.isOn).toBe(true);

    const t = await request(app).post(`/api/devices/${created.body.id}/capabilities/toggle`).set(auth()).send({});
    expect(t.body.success).toBe(true);
    expect(c.store.get(created.body.id)?.state.isOn).toBe(false);

    const list = await request(app).get('/api/devices').set(auth());
    expect(list.body.devices).toHaveLength(1);
  });

  it('id colidindo ganha sufixo numérico', async () => {
    const { app } = setup();
    const body = { driverType: 'example-switch', name: 'Tomada', config: {} };
    await request(app).post('/api/devices').set(auth()).send(body);
    const second = await request(app).post('/api/devices').set(auth()).send(body);
    expect(second.body.id).toBe('example-switch-tomada-2');
  });

  it('driver desconhecido ou config inválida → 400', async () => {
    const { app } = setup();
    const r = await request(app).post('/api/devices').set(auth()).send({ driverType: 'nao-existe', name: 'X', config: {} });
    expect(r.status).toBe(400);
    const r2 = await request(app).post('/api/devices').set(auth()).send({ driverType: 'example-switch', config: {} });
    expect(r2.status).toBe(400);
  });

  it('GET /api/devices/drivers expõe capacidades e configSchema', async () => {
    const { app } = setup();
    const r = await request(app).get('/api/devices/drivers').set(auth());
    const sw = r.body.drivers.find((d: { type: string }) => d.type === 'example-switch');
    expect(sw.capabilities.map((c: { name: string }) => c.name)).toContain('example_switch_set_power');
    expect(sw.configSchema.type).toBe('object');
  });

  it('PATCH, DELETE e 404', async () => {
    const { app } = setup();
    const created = await request(app).post('/api/devices').set(auth()).send({ driverType: 'example-switch', name: 'A', config: {} });
    const p = await request(app).patch(`/api/devices/${created.body.id}`).set(auth()).send({ name: 'B', room: 'quarto' });
    expect(p.body.name).toBe('B');
    expect((await request(app).delete(`/api/devices/${created.body.id}`).set(auth())).status).toBe(200);
    expect((await request(app).get(`/api/devices/${created.body.id}`).set(auth())).status).toBe(404);
  });

  it('sem token → 401', async () => {
    const { app } = setup();
    expect((await request(app).get('/api/devices')).status).toBe(401);
  });
});

describe('ponte MCP', () => {
  it('catálogo com segredo interno correto e recusa errado', async () => {
    const { app } = setup();
    const ok = await request(app).get('/api/mcp/catalog').set('x-internal-secret', TEST_INTERNAL_SECRET);
    expect(ok.status).toBe(200);
    expect(ok.body.tools.map((t: { name: string }) => t.name)).toContain('example_switch_toggle');
    expect((await request(app).get('/api/mcp/catalog').set('x-internal-secret', 'errado')).status).toBe(401);
  });

  it('execute de ferramenta inexistente → 200 success:false', async () => {
    const { app } = setup();
    const r = await request(app).post('/api/mcp/execute').set('x-internal-secret', TEST_INTERNAL_SECRET).send({ name: 'nao_existe', arguments: {} });
    expect(r.status).toBe(200);
    expect(r.body.success).toBe(false);
  });
});
