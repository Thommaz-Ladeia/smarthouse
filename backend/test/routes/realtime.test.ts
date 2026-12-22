import http from 'http';
import type { AddressInfo } from 'net';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { buildContainer } from '../../src/container';
import { device } from '../helpers/fakeDriver';
import { tmpDir } from '../helpers/tmp';
import { testToken } from '../helpers/auth';

let server: http.Server | null = null;
afterEach(() => {
  server?.closeAllConnections();
  server?.close();
  server = null;
});

describe('GET /api/realtime/stream', () => {
  it('abre SSE e recebe device_state após patchState', async () => {
    const c = buildContainer({ dataDir: tmpDir() });
    c.store.upsert(device('l1', 'Luz Sala'));
    server = createApp(c).listen(0);
    const port = (server.address() as AddressInfo).port;
    const token = await testToken();

    const body = await new Promise<{ type: string; chunk: string }>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timeout')), 2000);
      http.get(`http://127.0.0.1:${port}/api/realtime/stream?token=${token}`, (res) => {
        let buf = '';
        res.on('data', (d: Buffer) => {
          buf += d.toString();
          if (buf.includes('event: device_state')) {
            clearTimeout(timer);
            resolve({ type: String(res.headers['content-type']), chunk: buf });
            res.destroy();
          }
        });
        setTimeout(() => c.store.patchState('l1', { isOn: true }), 50);
      });
    });

    expect(body.type).toContain('text/event-stream');
    expect(body.chunk).toContain('"deviceId":"l1"');
  });
});
