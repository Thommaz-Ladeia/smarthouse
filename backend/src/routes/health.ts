import { Router } from 'express';

const router = Router();

// GET /health
router.get('/', (_req, res) => {
  res.json({ status: 'ok' });
});

export default router;
