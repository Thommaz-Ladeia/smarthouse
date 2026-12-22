/**
 * Driver de Smart TVs LG webOS (controle local via SSAP).
 */
import { Router } from 'express';
import { z } from 'zod';
import { defineCapability, defineDriver, type CapabilityResult, type DeviceInstance } from '../../core/types';
import { requireAuth } from '../../middlewares/auth';
import { webosClient, type TvTarget } from './webosClient';

const target = (d: DeviceInstance): TvTarget => ({
  ip: String(d.config.ip),
  clientKey: d.config.clientKey ? String(d.config.clientKey) : undefined,
  mac: d.config.mac ? String(d.config.mac) : undefined,
});

const noResponse = (d: DeviceInstance, detail?: string) =>
  `TV ${d.name} não respondeu (verifique se está ligada e na mesma rede)${detail ? `: ${detail}` : '.'}`;

async function ssap(
  d: DeviceInstance,
  uri: string,
  payload: Record<string, unknown> | undefined,
  okMessage: string,
  state?: Record<string, unknown>
): Promise<CapabilityResult> {
  const r = payload === undefined ? await webosClient.request(target(d), uri) : await webosClient.request(target(d), uri, payload);
  if (!r.success) return { success: false, message: noResponse(d, r.error) };
  return { success: true, message: okMessage, state };
}

const simple = (name: string, description: string, uri: string, ok: (d: DeviceInstance) => string, state?: Record<string, unknown>) =>
  defineCapability({
    name,
    description,
    kind: 'action',
    input: z.object({}),
    run: (d) => ssap(d, uri, undefined, ok(d), state),
  });

export const lgWebos = defineDriver({
  type: 'lg-webos',
  label: 'TV LG webOS',
  category: 'tv',
  configSchema: z.object({
    ip: z.string().min(7).describe('IP da TV na rede local'),
    mac: z.string().optional().describe('MAC para ligar via Wake-on-LAN'),
    clientKey: z.string().optional().describe('Chave de pareamento (preenchida ao parear)'),
  }),
  events: ['state_changed'],

  async discover() {
    const tvs = await webosClient.scan();
    return tvs.map((tv) => ({ externalId: tv.ip, driverType: 'lg-webos', name: tv.name, config: { ip: tv.ip } }));
  },

  async refreshState(device) {
    return webosClient.readState(target(device));
  },

  async stop() {
    (webosClient as { closeAll?: () => void }).closeAll?.();
  },

  routes(ctx) {
    const router = Router();
    router.use(requireAuth);
    router.get('/scan', async (_req, res) => {
      res.json({ tvs: await webosClient.scan() });
    });
    /** Inicia o pareamento: a TV mostra um aviso que deve ser aceito no controle remoto. */
    router.post('/pair', async (req, res) => {
      const d = ctx.store.get(String(req.body?.deviceId ?? ''));
      if (!d || d.driverType !== 'lg-webos') return res.status(404).json({ success: false, message: 'TV não encontrada.' });
      const r = await webosClient.pair(String(d.config.ip));
      if (r.success && r.clientKey) {
        ctx.store.upsert({ ...d, config: { ...d.config, clientKey: r.clientKey } });
        ctx.store.setOnline(d.id, true);
      }
      res.json({ success: r.success, message: r.message });
    });
    return router;
  },

  capabilities: [
    defineCapability({
      name: 'power_on',
      description: 'Liga a TV (Wake-on-LAN; requer MAC configurado).',
      kind: 'action',
      input: z.object({}),
      run: async (d) => {
        const t = target(d);
        if (!t.mac) return { success: false, message: `Configure o MAC da TV ${d.name} para ligá-la remotamente.` };
        const ok = await webosClient.wakeOnLan(t.mac, t.ip);
        return ok ? { success: true, message: `Ligando ${d.name}...`, state: { powerOn: true } } : { success: false, message: noResponse(d) };
      },
    }),
    simple('power_off', 'Desliga a TV.', 'ssap://system/turnOff', (d) => `${d.name} desligada.`, { powerOn: false }),
    defineCapability({
      name: 'power_toggle',
      description: 'Alterna a TV entre ligada e desligada.',
      kind: 'action',
      input: z.object({}),
      run: async (d) => {
        const on = await webosClient.isReachable(target(d).ip, 600);
        if (on) return ssap(d, 'ssap://system/turnOff', undefined, `${d.name} desligada.`, { powerOn: false });
        const t = target(d);
        if (!t.mac) return { success: false, message: `Configure o MAC da TV ${d.name} para ligá-la remotamente.` };
        const ok = await webosClient.wakeOnLan(t.mac, t.ip);
        return ok ? { success: true, message: `Ligando ${d.name}...`, state: { powerOn: true } } : { success: false, message: noResponse(d) };
      },
    }),
    defineCapability({
      name: 'set_volume',
      description: 'Define o volume (0 a 100).',
      kind: 'action',
      input: z.object({ volume: z.number().int().min(0).max(100) }),
      run: (d, { volume }) => ssap(d, 'ssap://audio/setVolume', { volume }, `Volume de ${d.name}: ${volume}.`, { volume }),
    }),
    simple('volume_up', 'Aumenta o volume.', 'ssap://audio/volumeUp', (d) => `Volume de ${d.name} aumentado.`),
    simple('volume_down', 'Diminui o volume.', 'ssap://audio/volumeDown', (d) => `Volume de ${d.name} diminuído.`),
    defineCapability({
      name: 'set_mute',
      description: 'Silencia (mute=true) ou reativa o som.',
      kind: 'action',
      input: z.object({ mute: z.boolean() }),
      run: (d, { mute }) => ssap(d, 'ssap://audio/setMute', { mute }, `${d.name} ${mute ? 'no mudo' : 'com som'}.`, { muted: mute }),
    }),
    simple('channel_up', 'Próximo canal.', 'ssap://tv/channelUp', (d) => `Canal acima em ${d.name}.`),
    simple('channel_down', 'Canal anterior.', 'ssap://tv/channelDown', (d) => `Canal abaixo em ${d.name}.`),
    defineCapability({
      name: 'home',
      description: 'Abre a tela inicial da TV.',
      kind: 'action',
      input: z.object({}),
      run: (d) => ssap(d, 'ssap://system.launcher/launch', { id: 'com.webos.app.home' }, `Tela inicial aberta em ${d.name}.`),
    }),
    defineCapability({
      name: 'launch_app',
      description: 'Abre um app pelo ID (ex: netflix, youtube.leanback.v4, amazon, com.webos.app.livetv).',
      kind: 'action',
      input: z.object({ appId: z.string().min(1) }),
      run: (d, { appId }) => ssap(d, 'ssap://system.launcher/launch', { id: appId }, `Abrindo ${appId} em ${d.name}.`, { currentApp: appId }),
    }),
    defineCapability({
      name: 'media_control',
      description: 'Controle de mídia: play, pause ou stop.',
      kind: 'action',
      input: z.object({ action: z.enum(['play', 'pause', 'stop']) }),
      run: (d, { action }) => ssap(d, `ssap://media.controls/${action}`, undefined, `${action} em ${d.name}.`),
    }),
    defineCapability({
      name: 'remote_button',
      description: 'Pressiona um botão do controle remoto.',
      kind: 'action',
      input: z.object({ button: z.enum(['UP', 'DOWN', 'LEFT', 'RIGHT', 'ENTER', 'BACK', 'HOME', 'MENU']) }),
      run: async (d, { button }) => {
        const ok = await webosClient.sendButton(target(d), button);
        return ok ? { success: true, message: `Botão ${button} enviado para ${d.name}.` } : { success: false, message: noResponse(d) };
      },
    }),
    defineCapability({
      name: 'show_toast',
      description: 'Mostra uma notificação na tela da TV.',
      kind: 'action',
      input: z.object({ message: z.string().min(1).max(200) }),
      run: (d, { message }) =>
        ssap(d, 'ssap://system.notifications/createToast', { message }, `Notificação exibida em ${d.name}.`, { lastNotification: message }),
    }),
  ],
});
