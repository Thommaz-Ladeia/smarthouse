import { Router } from 'express';
import { z } from 'zod';
import type { Container } from '../container';
import { normalizeText } from '../core/resolveDevice';
import { toolName } from '../core/toolNames';
import { zodToJsonSchema } from '../core/executor';
import type { DeviceInstance } from '../core/types';

const createSchema = z.object({
  driverType: z.string().min(1),
  name: z.string().min(1),
  room: z.string().optional(),
  tags: z.array(z.string()).optional(),
  config: z.record(z.string(), z.unknown()).default({}),
});

const patchSchema = z.object({
  name: z.string().min(1).optional(),
  room: z.string().optional(),
  tags: z.array(z.string()).optional(),
});

function slug(text: string): string {
  return normalizeText(text).replace(/\s+/g, '-') || 'dispositivo';
}

export function devicesRoutes(c: Container): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    res.json({ devices: c.store.list() });
  });

  router.get('/drivers', (_req, res) => {
    const catalog = c.executor.catalog();
    res.json({
      drivers: c.registry.list().map((d) => ({
        type: d.type,
        label: d.label,
        category: d.category,
        events: d.events ?? [],
        canDiscover: Boolean(d.discover),
        configSchema: zodToJsonSchema(d.configSchema),
        capabilities: catalog.filter((t) => t.driverType === d.type),
      })),
    });
  });

  router.post('/discover/:driverType', async (req, res) => {
    const driver = c.registry.get(req.params.driverType);
    if (!driver) return res.status(404).json({ success: false, error: 'Driver não encontrado.' });
    if (!driver.discover) return res.json({ discovered: [] });
    try {
      res.json({ discovered: await driver.discover(c.ctx) });
    } catch (err) {
      res.json({ discovered: [], error: (err as Error).message });
    }
  });

  router.post('/', (req, res) => {
    const parsed = createSchema.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ success: false, issues: parsed.error.issues });
    const { driverType, name, room, tags, config } = parsed.data;
    const driver = c.registry.get(driverType);
    if (!driver) return res.status(400).json({ success: false, error: `Driver desconhecido: ${driverType}` });
    const cfg = driver.configSchema.safeParse(config);
    if (!cfg.success) return res.status(400).json({ success: false, issues: cfg.error.issues });

    const base = `${driverType}-${slug(name)}`;
    let id = base;
    for (let n = 2; c.store.get(id); n++) id = `${base}-${n}`;

    const device: DeviceInstance = {
      id,
      driverType,
      name,
      room,
      tags,
      config: cfg.data as Record<string, unknown>,
      state: {},
      online: true,
      lastUpdated: null,
    };
    c.store.upsert(device);
    if (driver.refreshState) {
      driver
        .refreshState(device, c.ctx)
        .then((state) => c.store.patchState(id, state))
        .catch((e) => c.ctx.log(`⚠️ [DEVICES] Falha ao ler estado inicial de ${name}: ${(e as Error).message}`));
    }
    res.status(201).json(device);
  });

  router.get('/:id', (req, res) => {
    const d = c.store.get(req.params.id);
    if (!d) return res.status(404).json({ success: false, error: 'Dispositivo não encontrado.' });
    res.json(d);
  });

  router.patch('/:id', (req, res) => {
    const d = c.store.get(req.params.id);
    if (!d) return res.status(404).json({ success: false, error: 'Dispositivo não encontrado.' });
    const parsed = patchSchema.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ success: false, issues: parsed.error.issues });
    res.json(c.store.upsert({ ...d, ...parsed.data }));
  });

  router.delete('/:id', (req, res) => {
    if (!c.store.remove(req.params.id)) {
      return res.status(404).json({ success: false, error: 'Dispositivo não encontrado.' });
    }
    res.json({ success: true });
  });

  router.post('/:id/refresh', async (req, res) => {
    const d = c.store.get(req.params.id);
    if (!d) return res.status(404).json({ success: false, error: 'Dispositivo não encontrado.' });
    const driver = c.registry.get(d.driverType);
    if (!driver?.refreshState) return res.json(d);
    try {
      const state = await driver.refreshState(d, c.ctx);
      c.store.setOnline(d.id, true);
      res.json(c.store.patchState(d.id, state));
    } catch (err) {
      c.store.setOnline(d.id, false);
      res.json({ ...c.store.get(d.id), error: (err as Error).message });
    }
  });

  router.post('/:id/capabilities/:cap', async (req, res) => {
    const d = c.store.get(req.params.id);
    if (!d) return res.status(404).json({ success: false, message: 'Dispositivo não encontrado.' });
    const result = await c.executor.execute(toolName(d.driverType, req.params.cap), {
      ...(req.body ?? {}),
      deviceId: d.id,
    });
    res.json(result);
  });

  return router;
}
