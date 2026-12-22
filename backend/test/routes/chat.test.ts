import request from 'supertest';
import { beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/ai/assistant', () => ({
  runAssistant: vi.fn(async () => ({ reply: 'Luz ligada! 💡', toolCalls: [] })),
}));

import { testToken } from '../helpers/auth';
import { createApp } from '../../src/app';
import { buildContainer } from '../../src/container';
import { tmpDir } from '../helpers/tmp';

let token = '';
beforeAll(async () => {
  token = await testToken();
});

describe('POST /api/chat', () => {
  it('responde com a resposta do assistente', async () => {
    const res = await request(createApp(buildContainer({ dataDir: tmpDir() })))
      .post('/api/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ message: 'liga a luz' });
    expect(res.status).toBe(200);
    expect(res.body.reply).toBe('Luz ligada! 💡');
    expect(res.body.response).toBe('Luz ligada! 💡');
  });

  it('sem token → 401; sem mensagem → 400', async () => {
    const app = createApp(buildContainer({ dataDir: tmpDir() }));
    expect((await request(app).post('/api/chat').send({ message: 'x' })).status).toBe(401);
    expect((await request(app).post('/api/chat').set('Authorization', `Bearer ${token}`).send({})).status).toBe(400);
  });
});

describe('instruções e thought logs', () => {
  it('instruções persistem e entram no prompt de diretrizes', () => {
    const dir = tmpDir();
    const c = buildContainer({ dataDir: dir });
    c.instructions.add('Apague as luzes às 23h');
    expect(c.instructions.activePrompt()).toContain('Apague as luzes às 23h');
  });

  it('thought log emite evento', () => {
    const c = buildContainer({ dataDir: tmpDir() });
    const seen: string[] = [];
    c.events.on('thought', (t) => seen.push(t.title));
    c.thoughts.add({ category: 'system', severity: 'info', title: 'Oi', reasoning: 'r' });
    expect(seen).toEqual(['Oi']);
    expect(c.thoughts.list()[0].title).toBe('Oi');
  });
});
