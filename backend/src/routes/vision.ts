/**
 * Visão computacional: frame ao vivo das câmeras + operações delegadas ao servidor MCP de visão
 * (o banco de faces fica em data/faces, gerenciado pelo próprio servidor MCP).
 */
import { Router, type Response } from 'express';
import type { Container } from '../container';
import { getLatestFrame } from '../drivers/tuya-camera/frames';

/** Frame mais recente: da câmera pedida ou da primeira câmera com frame disponível (online primeiro). */
export function findLatestFrame(c: Container, deviceId?: string): string | null {
  if (deviceId) return getLatestFrame(deviceId);
  const cams = c.store.list({ driverType: 'tuya-camera' }).sort((a, b) => Number(b.online) - Number(a.online));
  for (const cam of cams) {
    const frame = getLatestFrame(cam.id);
    if (frame) return frame;
  }
  return null;
}

async function relay(c: Container, res: Response, tool: string, args: Record<string, unknown>): Promise<void> {
  const r = await c.mcpVision.callTool(tool, args);
  try {
    const parsed = JSON.parse(r.text) as Record<string, unknown>;
    res.json(r.success ? parsed : { ...parsed, success: false });
  } catch {
    res.json({ success: r.success, message: r.text });
  }
}

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v : undefined);
const clean = (args: Record<string, unknown>) => Object.fromEntries(Object.entries(args).filter(([, v]) => v !== undefined));

export function visionRoutes(c: Container): Router {
  const router = Router();

  router.get('/capture-frame', (req, res) => {
    const frame = findLatestFrame(c, str(req.query.deviceId));
    if (!frame) return res.status(404).json({ error: 'Nenhum frame disponível' });
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'no-store');
    res.send(Buffer.from(frame, 'base64'));
  });

  router.post('/capture-frame', (req, res) => {
    const frame = findLatestFrame(c, str(req.body?.deviceId) ?? str(req.query.deviceId));
    if (!frame) return res.status(404).json({ success: false, error: 'Nenhum frame disponível' });
    res.json({ success: true, imageBase64: `data:image/jpeg;base64,${frame}` });
  });

  router.get('/persons', (req, res) => relay(c, res, 'vision_list_registered_persons', req.query.photos === '1' ? { includePhotos: true } : {}));
  router.delete('/persons/:name', (req, res) => relay(c, res, 'vision_delete_person', { name: req.params.name }));

  router.post('/register', (req, res) => {
    const name = str(req.body?.name);
    const imageBase64 = str(req.body?.imageBase64);
    if (!name || !imageBase64) return res.status(400).json({ success: false, error: 'Nome e imagem base64 são obrigatórios.' });
    return relay(c, res, 'vision_register_person', { name, imageBase64, role: str(req.body?.role) ?? 'morador' });
  });

  router.post('/detect', (req, res) => relay(c, res, 'vision_detect_faces', clean({ imageBase64: str(req.body?.imageBase64) })));
  router.post('/identify', (req, res) =>
    relay(c, res, 'vision_identify_person', clean({ targetImageBase64: str(req.body?.imageBase64), personName: str(req.body?.personName) }))
  );
  router.post('/analyze', (req, res) =>
    relay(c, res, 'vision_analyze_security', clean({ prompt: str(req.body?.prompt), imageBase64: str(req.body?.imageBase64) }))
  );

  return router;
}
