import { Router } from 'express';
import type { Container } from '../container';

export function alertsRoutes(c: Container): Router {
  const router = Router();
  router.get('/', (req, res) => {
    const limit = Number(req.query.limit) || undefined;
    res.json({ alerts: c.alerts.list(limit) });
  });
  router.delete('/', (_req, res) => {
    c.alerts.clear();
    res.json({ success: true });
  });
  return router;
}

export function historyRoutes(c: Container): Router {
  const router = Router();
  router.get('/', (req, res) => {
    const hours = Number(req.query.hours) || undefined;
    res.json({
      points: c.history.query({
        deviceId: (req.query.deviceId as string) || undefined,
        metric: (req.query.metric as string) || undefined,
        sinceMs: hours ? hours * 3600_000 : undefined,
      }),
    });
  });
  router.get('/stats', (_req, res) => res.json(c.history.stats()));
  router.delete('/', (_req, res) => {
    c.history.clear();
    res.json({ success: true });
  });
  return router;
}
