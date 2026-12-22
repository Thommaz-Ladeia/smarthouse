/**
 * Driver de lavadoras LG ThinQ (API ThinQ Connect).
 * Ao detectar fim de ciclo, registra alerta e mostra aviso em todas as TVs LG cadastradas.
 */
import { Router } from 'express';
import { z } from 'zod';
import { defineCapability, defineDriver, type CapabilityResult, type DeviceInstance, type DriverContext } from '../../core/types';
import { requireAuth } from '../../middlewares/auth';
import {
  fetchWasherState,
  getThinqPublicConfig,
  initThinqClient,
  isThinqConfigured,
  listThinqDevices,
  saveThinqConfig,
  sendWasherOperation,
  THINQ_NOT_CONFIGURED_MESSAGE,
  type WasherOperation,
} from './thinqClient';

const POLL_MS = 60_000;
let pollTimer: NodeJS.Timeout | null = null;

const id = (d: DeviceInstance) => String(d.config.thinqDeviceId);

async function operate(d: DeviceInstance, op: WasherOperation, ok: string, state: Record<string, unknown>): Promise<CapabilityResult> {
  if (!isThinqConfigured()) return { success: false, message: THINQ_NOT_CONFIGURED_MESSAGE };
  const r = await sendWasherOperation(id(d), op);
  return r.success ? { success: true, message: ok, state } : { success: false, message: `Falha ao comandar ${d.name}: ${r.msg}` };
}

/** Avisa o fim do ciclo: alerta + toast nas TVs LG. */
export async function notifyCycleComplete(d: DeviceInstance, ctx: DriverContext): Promise<void> {
  const cycle = typeof d.state.cycleName === 'string' ? d.state.cycleName : 'de lavagem';
  ctx.alert?.({
    level: 'info',
    title: 'Ciclo da lavadora concluído',
    message: `O ciclo ${cycle} de ${d.name} terminou. As roupas estão prontas.`,
    deviceId: d.id,
  });
  for (const tv of ctx.store.list({ driverType: 'lg-webos' })) {
    await ctx.execute?.('lg_webos_show_toast', { deviceId: tv.id, message: `🧺 Lavagem concluída! (${d.name})` });
  }
}

async function readState(d: DeviceInstance, ctx: DriverContext): Promise<Record<string, unknown>> {
  if (!isThinqConfigured()) throw new Error(THINQ_NOT_CONFIGURED_MESSAGE);
  const r = await fetchWasherState(id(d));
  if (!r.success || !r.state) throw new Error(r.msg || 'Falha ao consultar a lavadora');
  if (r.state.runState === 'COMPLETE' && d.state.runState && d.state.runState !== 'COMPLETE') {
    await notifyCycleComplete(d, ctx);
  }
  return r.state;
}

export const lgThinq = defineDriver({
  type: 'lg-thinq',
  label: 'Lavadora LG ThinQ',
  category: 'appliance',
  configSchema: z.object({ thinqDeviceId: z.string().min(1).describe('ID do aparelho na LG ThinQ') }),
  events: ['state_changed'],

  async init(ctx) {
    initThinqClient(ctx.dataDir);
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(async () => {
      if (!isThinqConfigured()) return;
      for (const d of ctx.store.list({ driverType: 'lg-thinq' })) {
        try {
          ctx.store.patchState(d.id, await readState(d, ctx));
        } catch {
          // falha transitória: tenta na próxima rodada
        }
      }
    }, POLL_MS);
    pollTimer.unref?.();
  },

  async stop() {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = null;
  },

  async discover(ctx) {
    initThinqClient(ctx.dataDir);
    const r = await listThinqDevices();
    if (!r.success) throw new Error(r.msg);
    return r.devices
      .filter((d) => /WASHER|WASHTOWER/.test(d.type))
      .map((d) => ({ externalId: d.id, driverType: 'lg-thinq', name: d.name, config: { thinqDeviceId: d.id } }));
  },

  refreshState: (device, ctx) => readState(device, ctx),

  routes(ctx) {
    const router = Router();
    router.use(requireAuth);
    router.get('/config', (_req, res) => {
      initThinqClient(ctx.dataDir);
      res.json(getThinqPublicConfig());
    });
    router.post('/config', (req, res) => {
      const parsed = z.object({ patToken: z.string().min(10), countryCode: z.string().length(2).optional() }).safeParse(req.body ?? {});
      if (!parsed.success) return res.status(400).json({ success: false, issues: parsed.error.issues });
      initThinqClient(ctx.dataDir);
      saveThinqConfig(parsed.data);
      res.json({ success: true, config: getThinqPublicConfig() });
    });
    return router;
  },

  capabilities: [
    defineCapability({
      name: 'power',
      description: 'Liga (on=true, acorda) ou desliga (on=false) a lavadora.',
      kind: 'action',
      input: z.object({ on: z.boolean() }),
      run: (d, { on }) =>
        on
          ? operate(d, 'WAKE_UP', `${d.name} ligada.`, { powerOn: true, runState: 'STANDBY' })
          : operate(d, 'POWER_OFF', `${d.name} desligada.`, { powerOn: false, runState: 'POWER_OFF' }),
    }),
    defineCapability({
      name: 'start',
      description: 'Inicia o ciclo de lavagem (requer "Início Remoto" ativado no painel).',
      kind: 'action',
      input: z.object({}),
      run: (d) => operate(d, 'START', `Lavagem iniciada em ${d.name}.`, { powerOn: true, runState: 'WASHING' }),
    }),
    defineCapability({
      name: 'pause',
      description: 'Pausa o ciclo atual.',
      kind: 'action',
      input: z.object({}),
      run: (d) => operate(d, 'STOP', `${d.name} pausada.`, { runState: 'PAUSE' }),
    }),
    defineCapability({
      name: 'resume',
      description: 'Retoma um ciclo pausado.',
      kind: 'action',
      input: z.object({}),
      run: (d) => operate(d, 'START', `${d.name} retomada.`, { runState: 'WASHING' }),
    }),
    defineCapability({
      name: 'select_cycle',
      description: 'Registra o programa de lavagem desejado (ex: Algodão Turbo 39, Rápido 14 min, Delicados).',
      kind: 'action',
      input: z.object({ cycle: z.string().min(1) }),
      run: async (d, { cycle }) => ({
        success: true,
        message: `Programa "${cycle}" selecionado para ${d.name}. Confirme no painel se a lavadora não aceitar seleção remota.`,
        state: { cycleName: cycle },
      }),
    }),
    defineCapability({
      name: 'complete_test',
      description: 'Simula o fim do ciclo para testar as notificações (alerta + aviso nas TVs).',
      kind: 'action',
      input: z.object({}),
      run: async (d, _input, ctx) => {
        await notifyCycleComplete(d, ctx);
        return { success: true, message: 'Notificação de fim de ciclo enviada.', state: { runState: 'COMPLETE', currentStep: 'Pronto' } };
      },
    }),
    defineCapability({
      name: 'refresh',
      description: 'Lê o estado atual da lavadora na nuvem LG ThinQ.',
      kind: 'query',
      input: z.object({}),
      run: async (d, _input, ctx) => {
        try {
          const state = await readState(d, ctx);
          return { success: true, message: JSON.stringify(state), state };
        } catch (err) {
          return { success: false, message: (err as Error).message };
        }
      },
    }),
  ],
});
