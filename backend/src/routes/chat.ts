import { Router } from 'express';
import { z } from 'zod';
import { runAssistant } from '../ai/assistant';
import type { Container } from '../container';

const body = z.object({
  message: z.string().trim().min(1),
  history: z.array(z.object({ role: z.enum(['user', 'assistant']), text: z.string() })).max(50).optional(),
});

export function chatRoutes(c: Container): Router {
  const router = Router();
  router.post('/', async (req, res) => {
    const parsed = body.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ error: 'message é obrigatório.' });
    try {
      const r = await runAssistant(c, parsed.data);
      // `response` mantém compatibilidade com o formato do frontend original
      res.json({ ...r, response: r.reply });
    } catch (err) {
      res.status(500).json({ error: `Falha no assistente: ${(err as Error).message}` });
    }
  });
  router.get('/thoughts', (_req, res) => res.json({ thoughts: c.thoughts.list() }));
  return router;
}
