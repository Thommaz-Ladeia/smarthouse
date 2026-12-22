import { Router } from 'express';
import type { Container } from '../container';

/** Ponte usada pelo servidor MCP `devices` (e por qualquer cliente autenticado). */
export function mcpRoutes(c: Container): Router {
  const router = Router();

  router.get('/catalog', (_req, res) => {
    res.json({ tools: c.executor.catalog() });
  });

  router.post('/execute', async (req, res) => {
    const { name, arguments: args } = req.body ?? {};
    if (typeof name !== 'string') return res.status(400).json({ success: false, message: 'Campo "name" obrigatório.' });
    res.json(await c.executor.execute(name, (args as Record<string, unknown>) ?? {}));
  });

  return router;
}
