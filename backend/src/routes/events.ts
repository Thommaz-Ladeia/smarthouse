import { Router } from 'express';
import { z } from 'zod';
import type { Container } from '../container';

export function eventsRoutes(c: Container): Router {
  const router = Router();

  /** POST /api/events/presence — fontes externas (sensores, automações, detector do frontend). */
  router.post('/presence', (req, res) => {
    const parsed = z.object({ deviceId: z.string().optional(), source: z.string().min(1).default('externo') }).safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ success: false, issues: parsed.error.issues });
    c.events.emit('presence', { ...parsed.data, at: new Date().toISOString() });
    res.status(202).json({ success: true });
  });

  return router;
}
