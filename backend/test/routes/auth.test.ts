import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { TEST_INTERNAL_SECRET, TEST_PASSWORD } from '../helpers/auth';
import { createApp } from '../../src/app';
import { buildContainer } from '../../src/container';
import { tmpDir } from '../helpers/tmp';

const app = () => createApp(buildContainer({ dataDir: tmpDir() }));

describe('auth', () => {
  it('login correto devolve token e /me funciona com ele', async () => {
    const a = app();
    const res = await request(a).post('/api/auth/login').send({ username: 'admin', password: TEST_PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.token).toBeTypeOf('string');
    const me = await request(a).get('/api/auth/me').set('Authorization', `Bearer ${res.body.token}`);
    expect(me.status).toBe(200);
    expect(me.body.user.username).toBe('admin');
  });

  it('senha errada → 401', async () => {
    const res = await request(app()).post('/api/auth/login').send({ username: 'admin', password: 'nope' });
    expect(res.status).toBe(401);
  });

  it('/me sem token → 401', async () => {
    expect((await request(app()).get('/api/auth/me')).status).toBe(401);
  });

  it('rotas protegidas exigem token (alerts)', async () => {
    expect((await request(app()).get('/api/alerts')).status).toBe(401);
  });

  it('11ª tentativa de login → 429', async () => {
    const a = app();
    let last = 0;
    for (let i = 0; i < 11; i++) {
      last = (await request(a).post('/api/auth/login').send({ username: 'admin', password: 'x' })).status;
    }
    expect(last).toBe(429);
  });

  it('requireAuthOrInternal aceita o segredo interno e recusa outro', async () => {
    const { requireAuthOrInternal } = await import('../../src/middlewares/auth');
    const express = (await import('express')).default;
    const a = express();
    a.get('/x', requireAuthOrInternal, (_req, res) => res.json({ ok: true }));
    expect((await request(a).get('/x').set('x-internal-secret', TEST_INTERNAL_SECRET)).status).toBe(200);
    expect((await request(a).get('/x').set('x-internal-secret', 'errado')).status).toBe(401);
  });

  it('X-Forwarded-For forjado não contorna o limite de login (sem TRUST_PROXY)', async () => {
    const a = app();
    let last = 0;
    for (let i = 0; i < 11; i++) {
      last = (await request(a).post('/api/auth/login').set('X-Forwarded-For', `10.0.0.${i}`).send({ username: 'admin', password: 'x' })).status;
    }
    expect(last).toBe(429);
  });

  it('INTERNAL_SECRET curto gera aviso em vez de ser ignorado em silêncio', async () => {
    const { getInternalSecret, resetInternalSecretForTests } = await import('../../src/middlewares/internalSecret');
    const prev = process.env.INTERNAL_SECRET;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      process.env.INTERNAL_SECRET = 'curto';
      resetInternalSecretForTests();
      getInternalSecret();
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('INTERNAL_SECRET'));
    } finally {
      process.env.INTERNAL_SECRET = prev;
      resetInternalSecretForTests();
      warn.mockRestore();
    }
  });
});
