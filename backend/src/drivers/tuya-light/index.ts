/**
 * Driver de lâmpadas inteligentes Tuya (ex: Elgin Smart Lamp).
 * Códigos DP: switch_led, work_mode, bright_value_v2, temp_value_v2, colour_data_v2.
 */
import { Router } from 'express';
import { z } from 'zod';
import { defineCapability, defineDriver, type CapabilityResult, type DeviceInstance } from '../../core/types';
import { requireAuth } from '../../middlewares/auth';
import {
  fetchTuyaDeviceInfo,
  fetchTuyaUserDevices,
  getTuyaPublicConfig,
  initTuyaClient,
  isTuyaConfigured,
  saveTuyaConfig,
  sendTuyaDeviceCommands,
  TUYA_NOT_CONFIGURED_MESSAGE,
} from '../../integrations/tuyaClient';
import { hexToTuyaHsv, tuyaHsvToHex } from './color';

const HEX = /^#[0-9a-fA-F]{6}$/;
const hexColor = z.string().regex(HEX, 'Cor deve estar no formato #RRGGBB');

const pct = (v: number) => Math.max(1, Math.min(100, Math.round(v)));
const toTuya = (percent: number) => Math.max(10, Math.min(1000, Math.round((percent / 100) * 1000)));

async function send(
  device: DeviceInstance,
  commands: Array<{ code: string; value: unknown }>,
  okMessage: string,
  state: Record<string, unknown>
): Promise<CapabilityResult> {
  if (!isTuyaConfigured()) return { success: false, message: TUYA_NOT_CONFIGURED_MESSAGE };
  const res = await sendTuyaDeviceCommands(String(device.config.tuyaDeviceId), commands);
  if (!res.success) return { success: false, message: `Falha ao comandar ${device.name}: ${res.msg ?? 'erro desconhecido'}` };
  return { success: true, message: okMessage, state };
}

export function parseLightStatus(
  status: Array<{ code: string; value: unknown }>,
  previous: Record<string, unknown> = {}
): Record<string, unknown> {
  const get = (code: string) => status.find((s) => s.code === code)?.value;
  const state: Record<string, unknown> = {};
  const sw = get('switch_led');
  if (sw !== undefined) state.isOn = Boolean(sw);
  const bright = get('bright_value_v2');
  if (bright !== undefined) state.brightness = pct((Number(bright) / 1000) * 100);
  const temp = get('temp_value_v2');
  if (temp !== undefined) state.temperature = Math.round((Number(temp) / 1000) * 100);
  const mode = get('work_mode');
  if (mode === 'white' || mode === 'colour') state.mode = mode;
  const colour = get('colour_data_v2');
  if (colour) {
    let c: { h?: number; s?: number; v?: number } | null = null;
    if (typeof colour === 'string') {
      try {
        c = JSON.parse(colour);
      } catch {
        c = null;
      }
    } else if (typeof colour === 'object') c = colour as { h?: number; s?: number; v?: number };
    if (c && typeof c.h === 'number' && typeof c.s === 'number' && typeof c.v === 'number') {
      state.color = tuyaHsvToHex(c.h, c.s, 1000);
      if ((state.mode ?? previous.mode) === 'colour') state.brightness = pct((c.v / 1000) * 100);
    }
  }
  return state;
}

export const tuyaLight = defineDriver({
  type: 'tuya-light',
  label: 'Lâmpada Tuya',
  category: 'light',
  configSchema: z.object({ tuyaDeviceId: z.string().min(1).describe('ID do dispositivo na Tuya Cloud') }),
  events: ['state_changed'],

  async init(ctx) {
    initTuyaClient(ctx.dataDir);
    if (!isTuyaConfigured()) ctx.log('ℹ️ [tuya-light] Tuya Cloud não configurada; lâmpadas Tuya ficam inativas.');
  },

  async discover(ctx) {
    initTuyaClient(ctx.dataDir);
    const known = ctx.store.list().filter((d) => d.driverType.startsWith('tuya-')).map((d) => String(d.config.tuyaDeviceId));
    const res = await fetchTuyaUserDevices(undefined, known);
    if (!res.success) throw new Error(res.msg);
    return res.devices
      .filter((d) => d.driverType === 'tuya-light')
      .map((d) => ({ externalId: d.id, driverType: 'tuya-light', name: d.name, config: { tuyaDeviceId: d.id } }));
  },

  async refreshState(device) {
    if (!isTuyaConfigured()) throw new Error(TUYA_NOT_CONFIGURED_MESSAGE);
    const info = await fetchTuyaDeviceInfo(String(device.config.tuyaDeviceId));
    if (!info.success) throw new Error(info.msg || 'Falha ao consultar status na Tuya');
    return { ...parseLightStatus(info.status ?? [], device.state), online: info.online ?? true };
  },

  routes(ctx) {
    const router = Router();
    router.use(requireAuth);
    router.get('/config', (_req, res) => {
      initTuyaClient(ctx.dataDir);
      res.json(getTuyaPublicConfig());
    });
    router.post('/config', (req, res) => {
      const parsed = z
        .object({ clientId: z.string().min(1), clientSecret: z.string().min(1), uid: z.string().optional(), endpoint: z.string().url().optional() })
        .safeParse(req.body ?? {});
      if (!parsed.success) return res.status(400).json({ success: false, issues: parsed.error.issues });
      initTuyaClient(ctx.dataDir);
      saveTuyaConfig(parsed.data);
      res.json({ success: true, config: getTuyaPublicConfig() });
    });
    return router;
  },

  capabilities: [
    defineCapability({
      name: 'set_power',
      description: 'Liga (isOn=true) ou desliga (isOn=false) a lâmpada.',
      kind: 'action',
      input: z.object({ isOn: z.boolean() }),
      run: (d, { isOn }) => send(d, [{ code: 'switch_led', value: isOn }], `${d.name} ${isOn ? 'ligada' : 'desligada'}.`, { isOn }),
    }),
    defineCapability({
      name: 'toggle',
      description: 'Alterna a lâmpada entre ligada e desligada.',
      kind: 'action',
      input: z.object({}),
      run: (d) => {
        const isOn = !d.state.isOn;
        return send(d, [{ code: 'switch_led', value: isOn }], `${d.name} ${isOn ? 'ligada' : 'desligada'}.`, { isOn });
      },
    }),
    defineCapability({
      name: 'set_brightness',
      description: 'Ajusta o brilho de 0 a 100% mantendo o modo atual (branco ou colorido).',
      kind: 'action',
      input: z.object({ brightness: z.number().min(0).max(100).describe('Brilho em %') }),
      run: (d, { brightness }) => {
        const value = pct(brightness);
        if (d.state.mode === 'colour') {
          const color = typeof d.state.color === 'string' && HEX.test(d.state.color) ? d.state.color : '#00bfff';
          const hsv = { ...hexToTuyaHsv(color), v: toTuya(value) };
          return send(
            d,
            [
              { code: 'switch_led', value: true },
              { code: 'work_mode', value: 'colour' },
              { code: 'colour_data_v2', value: hsv },
            ],
            `Brilho de ${d.name} ajustado para ${value}%.`,
            { isOn: true, brightness: value, mode: 'colour', color }
          );
        }
        return send(
          d,
          [
            { code: 'switch_led', value: true },
            { code: 'work_mode', value: 'white' },
            { code: 'bright_value_v2', value: toTuya(value) },
          ],
          `Brilho de ${d.name} ajustado para ${value}%.`,
          { isOn: true, brightness: value, mode: 'white' }
        );
      },
    }),
    defineCapability({
      name: 'set_color_temperature',
      description: 'Ajusta a tonalidade do branco: 0% quente a 100% frio.',
      kind: 'action',
      input: z.object({ temperature: z.number().min(0).max(100) }),
      run: (d, { temperature }) => {
        const value = Math.round(temperature);
        return send(
          d,
          [
            { code: 'switch_led', value: true },
            { code: 'work_mode', value: 'white' },
            { code: 'temp_value_v2', value: Math.round((value / 100) * 1000) },
          ],
          `Tonalidade de ${d.name} ajustada para ${value}%.`,
          { isOn: true, temperature: value, mode: 'white' }
        );
      },
    }),
    defineCapability({
      name: 'set_color',
      description: 'Define a cor RGB (#RRGGBB) e muda para o modo colorido.',
      kind: 'action',
      input: z.object({ color: hexColor, brightness: z.number().min(0).max(100).optional() }),
      run: (d, { color, brightness }) => {
        const value = pct(brightness ?? (typeof d.state.brightness === 'number' ? d.state.brightness : 100));
        const hsv = { ...hexToTuyaHsv(color), v: toTuya(value) };
        return send(
          d,
          [
            { code: 'switch_led', value: true },
            { code: 'work_mode', value: 'colour' },
            { code: 'colour_data_v2', value: hsv },
          ],
          `${d.name} agora está na cor ${color}.`,
          { isOn: true, color, mode: 'colour', brightness: value }
        );
      },
    }),
    defineCapability({
      name: 'set_presence_trigger',
      description: 'Ativa/desativa o acendimento automático desta lâmpada quando houver presença.',
      kind: 'action',
      input: z.object({ enabled: z.boolean() }),
      run: async (d, { enabled }) => ({
        success: true,
        message: `Gatilho de presença ${enabled ? 'ativado' : 'desativado'} em ${d.name}.`,
        state: { presenceTrigger: enabled },
      }),
    }),
    defineCapability({
      name: 'set_presence_color',
      description: 'Define a cor usada quando a lâmpada acende por presença.',
      kind: 'action',
      input: z.object({ color: hexColor }),
      run: async (d, { color }) => ({
        success: true,
        message: `Cor de presença de ${d.name} definida para ${color}.`,
        state: { presenceColor: color },
      }),
    }),
    defineCapability({
      name: 'refresh',
      description: 'Lê o estado atual da lâmpada na Tuya Cloud.',
      kind: 'query',
      input: z.object({}),
      run: async (d) => {
        if (!isTuyaConfigured()) return { success: false, message: TUYA_NOT_CONFIGURED_MESSAGE };
        const info = await fetchTuyaDeviceInfo(String(d.config.tuyaDeviceId));
        if (!info.success) return { success: false, message: info.msg || 'Falha ao consultar status' };
        const state = parseLightStatus(info.status ?? [], d.state);
        return { success: true, message: JSON.stringify(state), state: { ...state, online: info.online ?? true } };
      },
    }),
  ],
});
