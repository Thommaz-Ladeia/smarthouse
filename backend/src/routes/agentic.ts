import { Router } from 'express';
import { z } from 'zod';
import { AGENT_MODES, type AgentMode } from '../ai/agenticEngine';
import type { Container } from '../container';

export function agenticRoutes(c: Container): Router {
  const router = Router();

  router.get('/status', (_req, res) => res.json(c.agentic.getStatus()));
  router.post(['/autopilot', '/toggle'], (req, res) => {
    const enabled = typeof req.body?.enabled === 'boolean' ? req.body.enabled : undefined;
    res.json(c.agentic.toggleAutopilot(enabled));
  });
  router.post('/mode', (req, res) => {
    const mode = req.body?.mode as AgentMode;
    if (!AGENT_MODES.includes(mode)) return res.status(400).json({ error: `Modo inválido. Use: ${AGENT_MODES.join(', ')}.` });
    res.json(c.agentic.setMode(mode));
  });
  router.post('/evaluate', async (_req, res) => res.json(await c.agentic.evaluateAndAct()));
  router.post('/command', async (req, res) => {
    const command = String(req.body?.command ?? req.body?.message ?? '').trim();
    if (!command) return res.status(400).json({ error: 'command é obrigatório.' });
    res.json(await c.agentic.processCommand(command));
  });
  router.get('/thoughts', (_req, res) => res.json({ thoughts: c.thoughts.list() }));

  /** Executa uma ferramenta do catálogo (ações sugeridas pela IA na UI). */
  router.post('/actuate', async (req, res) => {
    const parsed = z.object({ tool: z.string().min(1), args: z.record(z.string(), z.unknown()).default({}) }).safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ success: false, message: 'tool é obrigatório.' });
    res.json(await c.executor.execute(parsed.data.tool, parsed.data.args));
  });

  // Instruções personalizadas
  router.get('/instructions', (_req, res) => res.json({ instructions: c.instructions.list() }));
  router.post('/instructions', (req, res) => {
    const text = String(req.body?.text ?? '').trim();
    if (!text) return res.status(400).json({ error: 'text é obrigatório.' });
    res.status(201).json({ instruction: c.instructions.add(text) });
  });
  router.patch('/instructions/:id', (req, res) => {
    let item = typeof req.body?.text === 'string' && req.body.text.trim() ? c.instructions.update(req.params.id, req.body.text) : null;
    if (typeof req.body?.enabled === 'boolean' || !item) {
      item = c.instructions.toggle(req.params.id, typeof req.body?.enabled === 'boolean' ? req.body.enabled : undefined) ?? item;
    }
    if (!item) return res.status(404).json({ error: 'Instrução não encontrada.' });
    res.json({ instruction: item });
  });
  router.delete('/instructions/:id', (req, res) => {
    if (!c.instructions.remove(req.params.id)) return res.status(404).json({ error: 'Instrução não encontrada.' });
    res.json({ success: true });
  });

  // Tarefas agendadas
  router.get('/tasks', (_req, res) => res.json({ tasks: c.tasks.list() }));
  router.delete('/tasks/:id', (req, res) => {
    const task = c.tasks.cancel(req.params.id);
    if (!task) return res.status(404).json({ error: 'Tarefa não encontrada.' });
    res.json({ task });
  });
  router.post('/tasks/:id/execute', async (req, res) => {
    const ok = await c.tasks.trigger(req.params.id);
    if (!ok) return res.status(404).json({ error: 'Tarefa não encontrada ou já executada.' });
    res.json({ success: true });
  });

  // Relatórios
  router.get('/reports/daily/latest', (_req, res) => res.json({ report: c.dailyReport.latest() }));
  router.post('/reports/daily/generate', async (req, res) => {
    res.json({ report: await c.dailyReport.generate({ sendNotifications: req.body?.sendNotifications === true }) });
  });
  router.get('/report-agent', (_req, res) => res.json(c.statusAgent.getConfig()));
  router.post('/report-agent', (req, res) => {
    const parsed = z.object({ enabled: z.boolean().optional(), intervalSeconds: z.number().int().min(60).optional() }).safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ error: 'intervalSeconds deve ser ≥ 60.' });
    res.json(c.statusAgent.updateConfig(parsed.data));
  });
  router.post('/report-trigger', async (_req, res) => res.json(await c.statusAgent.dispatch()));
  router.get('/recommendation', async (_req, res) => res.json(await c.statusAgent.getRecommendation()));
  router.post('/recommendation/refresh', async (_req, res) => res.json(await c.statusAgent.getRecommendation(true)));

  return router;
}
