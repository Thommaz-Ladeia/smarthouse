import { Router } from 'express';
import { z } from 'zod';
import type { Container } from '../container';
import { getTelegramPublicConfig, saveTelegramConfig, sendTelegramMessage } from '../integrations/telegram';
import { sendWhatsApp } from '../integrations/twilio';
import { buildStatusReport } from '../services/statusReport';

const severity = z.enum(['critical', 'action', 'warning']).optional();

export function emergencyRoutes(c: Container): Router {
  const router = Router();

  router.get('/config', (_req, res) => res.json(c.emergency.getConfig()));
  router.post('/config', (req, res) => {
    const parsed = z
      .object({
        phoneNumber: z.string().optional(),
        whatsappEnabled: z.boolean().optional(),
        phoneCallEnabled: z.boolean().optional(),
        activeChannel: z.enum(['telegram', 'whatsapp', 'both']).optional(),
        minSeverity: z.enum(['critical', 'action', 'warning']).optional(),
      })
      .safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ success: false, issues: parsed.error.issues });
    res.json(c.emergency.updateConfig(parsed.data));
  });
  router.get('/logs', (_req, res) => res.json({ logs: c.emergency.getLogs() }));

  /** Teste manual pelo painel (ignora deduplicação e severidade mínima). */
  router.post('/test', async (_req, res) => {
    const r = await c.emergency.dispatch({ title: 'Teste de alerta', message: 'Disparo de teste pelo painel smartfrank.', severity: 'critical', force: true });
    res.json({ success: Object.values(r).includes('sent'), ...r });
  });

  router.post('/trigger', async (req, res) => {
    const parsed = z.object({ title: z.string().min(1), message: z.string().default(''), severity }).safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ success: false, message: 'title é obrigatório.' });
    const r = await c.emergency.dispatch(parsed.data);
    const statuses = Object.values(r);
    const sent = statuses.includes('sent');
    const duplicate = !sent && statuses.includes('skipped_duplicate');
    const detail = `Telegram=${r.telegram}, WhatsApp=${r.whatsapp}, Ligação=${r.call}`;
    // Sucesso só quando algum canal realmente enviou; duplicata recente não é falha, mas é dita.
    const message = sent
      ? `Alerta enviado (${detail}).`
      : duplicate
        ? `Alerta idêntico já enviado há pouco; não reenviado (${detail}).`
        : `Nenhum canal enviou o alerta (${detail}). Verifique o canal ativo e a severidade mínima em Alertas.`;
    res.json({ success: sent || duplicate, message, ...r });
  });

  router.get('/telegram', (_req, res) => res.json(getTelegramPublicConfig()));
  router.post('/telegram', (req, res) => {
    const parsed = z.object({ enabled: z.boolean().optional(), botToken: z.string().optional(), chatId: z.string().optional() }).safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ success: false, issues: parsed.error.issues });
    saveTelegramConfig(parsed.data);
    res.json({ success: true, config: getTelegramPublicConfig() });
  });
  router.post('/telegram/send', async (req, res) => {
    const text = String(req.body?.message ?? req.body?.text ?? '').trim();
    if (!text) return res.status(400).json({ success: false, message: 'message é obrigatório.' });
    res.json(await sendTelegramMessage(text));
  });
  router.post('/telegram/report', async (req, res) => {
    const report = await c.buildReport(typeof req.body?.customNote === 'string' ? req.body.customNote : undefined);
    const r = await sendTelegramMessage(report);
    res.json({ ...r, report });
  });

  router.post('/whatsapp', async (req, res) => {
    const message = String(req.body?.message ?? '').trim();
    const to = String(req.body?.recipient ?? c.emergency.getConfig().phoneNumber ?? '');
    if (!message) return res.status(400).json({ success: false, message: 'message é obrigatório.' });
    if (!to) return res.json({ success: false, message: 'Nenhum número de destino configurado.' });
    res.json(await sendWhatsApp(to, message));
  });

  return router;
}

export { buildStatusReport };
