import { Router } from 'express';
import type { Container } from '../container';

export function realtimeRoutes(c: Container): Router {
  const router = Router();

  /** GET /api/realtime/stream — eventos device_state, alert, presence, thought, ping. */
  router.get('/stream', (req, res) => c.sse.attach(req, res));

  router.get('/stats', (_req, res) => {
    res.json({ success: true, activeClients: c.sse.clientCount(), protocol: 'Server-Sent Events (SSE)' });
  });

  return router;
}
