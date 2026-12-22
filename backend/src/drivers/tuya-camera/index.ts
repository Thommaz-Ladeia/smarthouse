/**
 * Driver de câmeras Tuya com PTZ (ex: Elgin 360 Full HD).
 * PTZ: ptz_control ('0'=cima, '2'=direita, '4'=baixo, '6'=esquerda, ...), ptz_stop.
 * Ajustes: basic_private, basic_nightvision ('0' auto, '1' off, '2' on), basic_flip, basic_indicator,
 * siren_switch, motion_switch, motion_tracking, record_switch, decibel_switch, ipc_volume.
 */
import fs from 'fs';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { defineCapability, defineDriver, type CapabilityResult, type DeviceInstance, type DriverContext } from '../../core/types';
import { requireAuth, requireAuthOrInternalOrQuery, requireAuthOrQueryToken } from '../../middlewares/auth';
import {
  allocateTuyaCameraStream,
  fetchTuyaDeviceInfo,
  fetchTuyaUserDevices,
  initTuyaClient,
  isTuyaConfigured,
  sendTuyaDeviceCommands,
  TUYA_NOT_CONFIGURED_MESSAGE,
} from '../../integrations/tuyaClient';
import { allowStreamHost, getLatestFrame, isAllowedStreamUrl, placeholderSvg, setLatestFrame } from './frames';
import { startMotionPoller } from './motionPoller';

const PTZ_CODES: Record<string, string> = {
  up: '0',
  up_right: '1',
  right: '2',
  down_right: '3',
  down: '4',
  down_left: '5',
  left: '6',
  up_left: '7',
};
const NIGHT_VISION_CODES = { auto: '0', off: '1', on: '2' } as const;
const PROXY_PATH = '/api/drivers/tuya-camera/hls-proxy';

const ptzTimers = new Map<string, NodeJS.Timeout>();
const cruiseTimers = new Map<string, NodeJS.Timeout>();
const streamCache = new Map<string, { url: string; expiresAt: number }>();
let stopPoller: (() => void) | null = null;

const devId = (d: DeviceInstance) => String(d.config.tuyaDeviceId);

async function send(
  d: DeviceInstance,
  commands: Array<{ code: string; value: unknown }>,
  okMessage: string,
  state?: Record<string, unknown>
): Promise<CapabilityResult> {
  if (!isTuyaConfigured()) return { success: false, message: TUYA_NOT_CONFIGURED_MESSAGE };
  const res = await sendTuyaDeviceCommands(devId(d), commands);
  if (!res.success) return { success: false, message: `Falha ao comandar ${d.name}: ${res.msg ?? 'erro desconhecido'}` };
  return { success: true, message: okMessage, state };
}

const toggleCap = (name: string, code: string, stateKey: string, label: string) =>
  defineCapability({
    name,
    description: `Ativa/desativa: ${label}.`,
    kind: 'action',
    input: z.object({ enabled: z.boolean() }),
    run: (d, { enabled }) =>
      send(d, [{ code, value: enabled }], `${label} ${enabled ? 'ativado(a)' : 'desativado(a)'} em ${d.name}.`, { [stateKey]: enabled }),
  });

function stopCruise(deviceId: string): void {
  const t = cruiseTimers.get(deviceId);
  if (t) clearInterval(t);
  cruiseTimers.delete(deviceId);
}

export function parseCameraStatus(status: Array<{ code: string; value: unknown }>): Record<string, unknown> {
  const get = (code: string) => status.find((s) => s.code === code)?.value;
  const state: Record<string, unknown> = {};
  const map: Array<[string, string]> = [
    ['motion_switch', 'motionDetection'],
    ['motion_tracking', 'motionTracking'],
    ['basic_private', 'privacyMode'],
    ['basic_flip', 'flip'],
    ['basic_indicator', 'indicatorLed'],
    ['siren_switch', 'siren'],
    ['cruise_switch', 'cruise'],
    ['record_switch', 'recording'],
    ['decibel_switch', 'soundDetection'],
  ];
  for (const [code, key] of map) {
    const v = get(code);
    if (v !== undefined) state[key] = Boolean(v);
  }
  const nv = get('basic_nightvision');
  if (nv !== undefined) state.nightVision = String(nv) === '0' ? 'auto' : String(nv) === '2' ? 'on' : 'off';
  const vol = get('ipc_volume');
  if (vol !== undefined) state.speakerVolume = Number(vol);
  return state;
}

async function streamUrl(d: DeviceInstance, force = false): Promise<{ success: boolean; url?: string; msg?: string }> {
  const cached = streamCache.get(d.id);
  if (!force && cached && cached.expiresAt > Date.now()) return { success: true, url: cached.url };
  if (!isTuyaConfigured()) return { success: false, msg: TUYA_NOT_CONFIGURED_MESSAGE };
  const res = await allocateTuyaCameraStream(devId(d), 'hls');
  if (res.success && res.url) {
    allowStreamHost(res.url);
    streamCache.set(d.id, { url: res.url, expiresAt: Date.now() + 90_000 });
    return { success: true, url: res.url };
  }
  return { success: false, msg: res.msg };
}

function takeSnapshot(d: DeviceInstance, ctx: DriverContext, reason: string) {
  if (!ctx.snapshots) throw new Error('Armazenamento de snapshots indisponível.');
  const frame = getLatestFrame(d.id);
  return frame
    ? ctx.snapshots.save(d.id, frame, reason, 'jpg')
    : ctx.snapshots.save(d.id, Buffer.from(placeholderSvg(d.name)).toString('base64'), reason, 'svg');
}

async function hlsProxy(req: Request, res: Response): Promise<void> {
  const target = String(req.query.url || '');
  if (!isAllowedStreamUrl(target)) {
    res.status(403).json({ error: 'URL de stream não autorizada.' });
    return;
  }
  const tokenSuffix = typeof req.query.token === 'string' ? `&token=${encodeURIComponent(req.query.token)}` : '';
  const proxied = (u: string) => `${PROXY_PATH}?url=${encodeURIComponent(new URL(u, target).toString())}${tokenSuffix}`;
  try {
    const upstream = await fetch(target, { headers: { Accept: '*/*' }, signal: AbortSignal.timeout(15000) });
    if (!upstream.ok) {
      res.status(upstream.status).send(`Erro no stream de origem: ${upstream.statusText}`);
      return;
    }
    const type = upstream.headers.get('content-type') || '';
    if (target.includes('.m3u8') || /mpegurl/i.test(type)) {
      const text = await upstream.text();
      const rewritten = text
        .split('\n')
        .map((line) => {
          const t = line.trim();
          if (!t) return line;
          if (t.startsWith('#EXT') && t.includes('URI="')) {
            return t.replace(/URI="([^"]+)"/g, (_m, uri: string) => {
              allowStreamHost(new URL(uri, target).toString());
              return `URI="${proxied(uri)}"`;
            });
          }
          if (t.startsWith('#')) return line;
          allowStreamHost(new URL(t, target).toString());
          return proxied(t);
        })
        .join('\n');
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.send(rewritten);
      return;
    }
    res.setHeader('Content-Type', type || 'video/mp2t');
    res.send(Buffer.from(await upstream.arrayBuffer()));
  } catch (err) {
    res.status(502).json({ error: `Falha ao acessar stream: ${(err as Error).message}` });
  }
}

export const tuyaCamera = defineDriver({
  type: 'tuya-camera',
  label: 'Câmera Tuya',
  category: 'camera',
  configSchema: z.object({ tuyaDeviceId: z.string().min(1).describe('ID da câmera na Tuya Cloud') }),
  events: ['presence', 'state_changed'],

  async init(ctx) {
    initTuyaClient(ctx.dataDir);
    stopPoller?.();
    stopPoller = startMotionPoller(ctx);
  },

  async stop() {
    stopPoller?.();
    stopPoller = null;
    for (const id of [...cruiseTimers.keys()]) stopCruise(id);
  },

  async discover(ctx) {
    initTuyaClient(ctx.dataDir);
    const known = ctx.store.list().filter((d) => d.driverType.startsWith('tuya-')).map((d) => String(d.config.tuyaDeviceId));
    const res = await fetchTuyaUserDevices(undefined, known);
    if (!res.success) throw new Error(res.msg);
    return res.devices
      .filter((d) => d.driverType === 'tuya-camera')
      .map((d) => ({ externalId: d.id, driverType: 'tuya-camera', name: d.name, config: { tuyaDeviceId: d.id } }));
  },

  async refreshState(device) {
    if (!isTuyaConfigured()) throw new Error(TUYA_NOT_CONFIGURED_MESSAGE);
    const info = await fetchTuyaDeviceInfo(devId(device));
    if (!info.success) throw new Error(info.msg || 'Falha ao consultar a câmera na Tuya');
    return { ...parseCameraStatus(info.status ?? []), online: info.online ?? true };
  },

  routes(ctx) {
    const router = Router();
    const cam = (id: string) => ctx.store.get(id);

    router.get('/hls-proxy', requireAuthOrQueryToken, hlsProxy);

    router.get('/stream-url/:deviceId', requireAuth, async (req, res) => {
      const d = cam(req.params.deviceId);
      if (!d) return res.status(404).json({ success: false, error: 'Câmera não encontrada.' });
      const r = await streamUrl(d, req.query.refresh === '1');
      if (!r.success || !r.url) return res.json({ success: false, error: r.msg });
      res.json({ success: true, url: r.url, proxyUrl: `${PROXY_PATH}?url=${encodeURIComponent(r.url)}` });
    });

    router.post('/sync-frame', requireAuth, (req, res) => {
      const { deviceId, imageBase64 } = req.body ?? {};
      if (typeof deviceId !== 'string' || typeof imageBase64 !== 'string' || !cam(deviceId)) {
        return res.status(400).json({ success: false, error: 'deviceId e imageBase64 são obrigatórios.' });
      }
      setLatestFrame(deviceId, imageBase64);
      res.json({ success: true });
    });

    router.get('/capture-frame/:deviceId', requireAuthOrInternalOrQuery, (req, res) => {
      const frame = getLatestFrame(req.params.deviceId);
      if (!frame) return res.status(404).json({ error: 'Nenhum frame disponível' });
      res.setHeader('Content-Type', 'image/jpeg');
      res.send(Buffer.from(frame, 'base64'));
    });

    router.get('/snapshots', requireAuth, (req, res) => {
      res.json({ snapshots: ctx.snapshots?.list((req.query.deviceId as string) || undefined) ?? [] });
    });

    router.get('/snapshots/file/:file', requireAuthOrQueryToken, (req, res) => {
      const p = ctx.snapshots?.filePath(req.params.file);
      if (!p) return res.status(404).json({ error: 'Snapshot não encontrado.' });
      res.setHeader('Content-Type', p.endsWith('.svg') ? 'image/svg+xml' : 'image/jpeg');
      fs.createReadStream(p).pipe(res);
    });

    router.delete('/snapshots/:id', requireAuth, (req, res) => {
      res.json({ success: Boolean(ctx.snapshots?.remove(req.params.id)) });
    });

    router.delete('/snapshots', requireAuth, (_req, res) => {
      ctx.snapshots?.removeAll();
      res.json({ success: true });
    });

    return router;
  },

  capabilities: [
    defineCapability({
      name: 'ptz_move',
      description: 'Gira a câmera (up, down, left, right, diagonais) em um pulso curto, ou para (stop).',
      kind: 'action',
      input: z.object({
        direction: z.enum(['up', 'down', 'left', 'right', 'up_left', 'up_right', 'down_left', 'down_right', 'stop']),
        pulseMs: z.number().min(150).max(3000).optional().describe('Duração do giro em ms (padrão 500)'),
      }),
      run: async (d, { direction, pulseMs }) => {
        const pending = ptzTimers.get(d.id);
        if (pending) clearTimeout(pending);
        if (direction === 'stop') {
          stopCruise(d.id);
          return send(d, [{ code: 'ptz_stop', value: true }], `${d.name}: movimento parado.`, { cruise: false });
        }
        const r = await send(d, [{ code: 'ptz_control', value: PTZ_CODES[direction] }], `${d.name} girando: ${direction}.`);
        if (r.success) {
          const t = setTimeout(() => {
            ptzTimers.delete(d.id);
            void sendTuyaDeviceCommands(devId(d), [{ code: 'ptz_stop', value: true }]);
          }, pulseMs ?? 500);
          t.unref?.();
          ptzTimers.set(d.id, t);
        }
        return r;
      },
    }),
    defineCapability({
      name: 'goto_preset',
      description: 'Move a câmera para uma posição salva (preset) pelo nome.',
      kind: 'action',
      input: z.object({ name: z.string().min(1) }),
      run: async (d, { name }) => {
        const presets = (d.state.presets as Array<{ name: string; directions: string[] }> | undefined) ?? [];
        const p = presets.find((x) => x.name.toLowerCase() === name.toLowerCase());
        if (!p) {
          return { success: false, message: `Preset "${name}" não encontrado. Disponíveis: ${presets.map((x) => x.name).join(', ') || 'nenhum'}.` };
        }
        for (const dir of p.directions) {
          const r = await send(d, [{ code: 'ptz_control', value: PTZ_CODES[dir] }], '');
          if (!r.success) return r;
          await new Promise((ok) => setTimeout(ok, 500));
          await sendTuyaDeviceCommands(devId(d), [{ code: 'ptz_stop', value: true }]);
        }
        return { success: true, message: `${d.name} direcionada para "${p.name}".`, state: { lastPreset: p.name } };
      },
    }),
    defineCapability({
      name: 'save_preset',
      description: 'Salva a sequência de giros desde o último preset como uma posição nomeada.',
      kind: 'action',
      input: z.object({ name: z.string().min(1), directions: z.array(z.enum(['up', 'down', 'left', 'right'])).default([]) }),
      run: async (d, { name, directions }) => {
        const presets = ((d.state.presets as Array<{ name: string; directions: string[] }> | undefined) ?? []).filter(
          (x) => x.name.toLowerCase() !== name.toLowerCase()
        );
        presets.push({ name: name.trim(), directions });
        return { success: true, message: `Preset "${name}" salvo.`, state: { presets } };
      },
    }),
    defineCapability({
      name: 'set_cruise',
      description: 'Ativa/desativa a patrulha automática (giro contínuo esquerda-direita).',
      kind: 'action',
      input: z.object({ enabled: z.boolean() }),
      run: async (d, { enabled }) => {
        stopCruise(d.id);
        if (!enabled) return send(d, [{ code: 'ptz_stop', value: true }], `Patrulha de ${d.name} desativada.`, { cruise: false });
        if (!isTuyaConfigured()) return { success: false, message: TUYA_NOT_CONFIGURED_MESSAGE };
        const dirs = ['2', '2', '2', '2', '6', '6', '6', '6'];
        let step = 0;
        const t = setInterval(async () => {
          await sendTuyaDeviceCommands(devId(d), [{ code: 'ptz_control', value: dirs[step++ % dirs.length] }]);
          setTimeout(() => void sendTuyaDeviceCommands(devId(d), [{ code: 'ptz_stop', value: true }]), 700).unref?.();
        }, 2800);
        t.unref?.();
        cruiseTimers.set(d.id, t);
        return { success: true, message: `Patrulha de ${d.name} ativada.`, state: { cruise: true } };
      },
    }),
    toggleCap('set_motion_tracking', 'motion_tracking', 'motionTracking', 'Rastreamento de movimento'),
    toggleCap('set_privacy', 'basic_private', 'privacyMode', 'Modo privacidade'),
    defineCapability({
      name: 'set_night_vision',
      description: 'Visão noturna IR: auto, on ou off.',
      kind: 'action',
      input: z.object({ mode: z.enum(['auto', 'on', 'off']) }),
      run: (d, { mode }) =>
        send(d, [{ code: 'basic_nightvision', value: NIGHT_VISION_CODES[mode] }], `Visão noturna de ${d.name}: ${mode}.`, { nightVision: mode }),
    }),
    toggleCap('set_siren', 'siren_switch', 'siren', 'Sirene'),
    toggleCap('set_flip', 'basic_flip', 'flip', 'Imagem invertida 180°'),
    toggleCap('set_motion_detection', 'motion_switch', 'motionDetection', 'Detecção de movimento'),
    toggleCap('set_indicator_led', 'basic_indicator', 'indicatorLed', 'LED indicador'),
    toggleCap('set_recording', 'record_switch', 'recording', 'Gravação no cartão'),
    toggleCap('set_sound_detection', 'decibel_switch', 'soundDetection', 'Detecção de som'),
    defineCapability({
      name: 'set_mic_mute',
      description: 'Silencia (muted=true) ou ativa o áudio ambiente da câmera no player.',
      kind: 'action',
      input: z.object({ muted: z.boolean() }),
      run: async (d, { muted }) => ({ success: true, message: `Áudio de ${d.name} ${muted ? 'silenciado' : 'ativado'}.`, state: { micMuted: muted } }),
    }),
    defineCapability({
      name: 'set_speaker_volume',
      description: 'Volume do alto-falante da câmera (0 a 100).',
      kind: 'action',
      input: z.object({ volume: z.number().min(0).max(100) }),
      run: (d, { volume }) => {
        const v = Math.round(volume);
        return send(d, [{ code: 'ipc_volume', value: v }], `Volume de ${d.name}: ${v}%.`, { speakerVolume: v });
      },
    }),
    defineCapability({
      name: 'set_presence_snapshot',
      description: 'Ativa/desativa a foto automática quando houver presença.',
      kind: 'action',
      input: z.object({ enabled: z.boolean() }),
      run: async (d, { enabled }) => ({
        success: true,
        message: `Foto por presença ${enabled ? 'ativada' : 'desativada'} em ${d.name}.`,
        state: { presenceSnapshot: enabled },
      }),
    }),
    defineCapability({
      name: 'snapshot',
      description: 'Tira uma foto (snapshot) da câmera agora.',
      kind: 'action',
      input: z.object({ reason: z.string().optional() }),
      run: async (d, { reason }, ctx) => {
        const snap = takeSnapshot(d, ctx, reason ?? 'manual');
        return { success: true, message: `Snapshot salvo: ${snap.url}`, data: snap, state: { lastSnapshotUrl: snap.url } };
      },
    }),
    defineCapability({
      name: 'get_stream_url',
      description: 'Obtém a URL do vídeo ao vivo (HLS) da câmera.',
      kind: 'query',
      input: z.object({ refresh: z.boolean().optional() }),
      run: async (d, { refresh }) => {
        const r = await streamUrl(d, refresh);
        if (!r.success || !r.url) return { success: false, message: r.msg ?? 'Stream indisponível.' };
        const proxyUrl = `${PROXY_PATH}?url=${encodeURIComponent(r.url)}`;
        return { success: true, message: `Stream ao vivo de ${d.name} disponível.`, data: { url: r.url, proxyUrl } };
      },
    }),
  ],
});
