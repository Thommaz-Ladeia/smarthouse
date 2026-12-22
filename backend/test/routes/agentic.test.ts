import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { buildContainer } from '../../src/container';
import { testToken } from '../helpers/auth';
import { tmpDir } from '../helpers/tmp';

let token = '';
beforeAll(async () => {
  token = await testToken();
});
const mk = () => createApp(buildContainer({ dataDir: tmpDir() }));

describe('/api/agentic', () => {
  it('GET /status → autopilotEnabled, activeMode', async () => {
    const res = await request(mk()).get('/api/agentic/status').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ autopilotEnabled: true, activeMode: 'balanced' });
    expect(Array.isArray(res.body.thoughtLogs)).toBe(true);
  });

  it('POST /mode valida o modo', async () => {
    const app = mk();
    const auth = { Authorization: `Bearer ${token}` };
    expect((await request(app).post('/api/agentic/mode').set(auth).send({ mode: 'eco' })).body.activeMode).toBe('eco');
    expect((await request(app).post('/api/agentic/mode').set(auth).send({ mode: 'turbo' })).status).toBe(400);
  });

  it('CRUD de instruções', async () => {
    const app = mk();
    const auth = { Authorization: `Bearer ${token}` };
    const created = await request(app).post('/api/agentic/instructions').set(auth).send({ text: 'Seja breve' });
    expect(created.status).toBe(201);
    const id = created.body.instruction.id;
    expect((await request(app).patch(`/api/agentic/instructions/${id}`).set(auth).send({ enabled: false })).body.instruction.enabled).toBe(false);
    expect((await request(app).get('/api/agentic/instructions').set(auth)).body.instructions).toHaveLength(1);
    expect((await request(app).delete(`/api/agentic/instructions/${id}`).set(auth)).status).toBe(200);
    expect((await request(app).delete(`/api/agentic/instructions/${id}`).set(auth)).status).toBe(404);
  });

  it('comando com tempo cria tarefa; DELETE cancela', async () => {
    const app = mk();
    const auth = { Authorization: `Bearer ${token}` };
    const r = await request(app).post('/api/agentic/command').set(auth).send({ command: 'ligar a luz em 10 segundos' });
    expect(r.body.scheduledTask.delaySeconds).toBe(10);
    const tasks = await request(app).get('/api/agentic/tasks').set(auth);
    expect(tasks.body.tasks[0].status).toBe('pending');
    expect((await request(app).delete(`/api/agentic/tasks/${r.body.scheduledTask.id}`).set(auth)).body.task.status).toBe('cancelled');
  });

  it('POST /actuate executa ferramenta do catálogo; sem token → 401', async () => {
    const app = mk();
    const r = await request(app).post('/api/agentic/actuate').set('Authorization', `Bearer ${token}`).send({ tool: 'devices_list', args: {} });
    expect(r.body.success).toBe(true);
    expect((await request(app).get('/api/agentic/status')).status).toBe(401);
  });
});
