import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { buildContainer } from '../src/container';
import { tmpDir } from './helpers/tmp';

describe('app', () => {
  it('GET /health responde ok', async () => {
    const app = createApp(buildContainer({ dataDir: tmpDir() }));
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });
});
