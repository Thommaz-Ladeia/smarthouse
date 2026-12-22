/**
 * Cliente da API LG ThinQ Connect (Personal Access Token).
 * Token gerado em https://connect-pat.lgthinq.com. Config em data/lg_thinq.json.
 */
import crypto from 'crypto';
import path from 'path';
import { readJsonFile, writeJsonFileNow } from '../../core/jsonFile';

export interface ThinqConfig {
  patToken?: string;
  countryCode?: string;
  endpoint?: string;
}

export type WasherRunState = 'STANDBY' | 'WASHING' | 'RINSING' | 'SPINNING' | 'DRYING' | 'COMPLETE' | 'PAUSE' | 'POWER_OFF';
export type WasherOperation = 'START' | 'STOP' | 'POWER_OFF' | 'WAKE_UP';

/** Chave pública da API ThinQ Connect (a mesma do SDK oficial). */
const THINQ_API_KEY = 'v6GFvkweNo7DK7yD3ylIZ9w52aKBU0eJ7wLXkSR3';
const RATE_LIMIT_COOLDOWN_MS = 5 * 60_000;

let configPath: string | null = null;
let cooldownUntil = 0;

export const THINQ_NOT_CONFIGURED_MESSAGE =
  'LG ThinQ não configurado. Informe o Personal Access Token em Dispositivos → LG ThinQ.';

export function initThinqClient(dataDir: string): void {
  configPath = path.join(dataDir, 'lg_thinq.json');
}

function config(): ThinqConfig {
  const stored = configPath ? readJsonFile<ThinqConfig>(configPath, {}) : {};
  return {
    patToken: stored.patToken || process.env.LG_THINQ_PAT || '',
    countryCode: stored.countryCode || process.env.LG_THINQ_COUNTRY || 'BR',
    endpoint: stored.endpoint || 'https://api-aic.lgthinq.com',
  };
}

export function isThinqConfigured(): boolean {
  return Boolean(config().patToken);
}

export function saveThinqConfig(cfg: ThinqConfig): void {
  if (!configPath) throw new Error('ThinQ client não inicializado.');
  writeJsonFileNow(configPath, { ...readJsonFile<ThinqConfig>(configPath, {}), ...cfg });
}

export function getThinqPublicConfig() {
  const c = config();
  return { isConfigured: Boolean(c.patToken), countryCode: c.countryCode };
}

function headers(extra: Record<string, string> = {}): Record<string, string> {
  const c = config();
  return {
    Authorization: `Bearer ${c.patToken}`,
    'x-country': c.countryCode || 'BR',
    'x-api-key': THINQ_API_KEY,
    'x-service-phase': 'OP',
    'x-client-id': `smartfrank-${crypto.randomUUID()}`,
    'x-message-id': crypto.randomBytes(16).toString('base64url').slice(0, 22),
    'Content-Type': 'application/json',
    ...extra,
  };
}

async function call<T>(method: 'GET' | 'POST', route: string, body?: unknown, extra?: Record<string, string>): Promise<{ ok: boolean; data?: T; error?: string }> {
  if (!isThinqConfigured()) return { ok: false, error: THINQ_NOT_CONFIGURED_MESSAGE };
  if (Date.now() < cooldownUntil) return { ok: false, error: 'Limite de chamadas da API LG ThinQ atingido; aguarde alguns minutos.' };
  try {
    const res = await fetch(`${config().endpoint!.replace(/\/+$/, '')}${route}`, {
      method,
      headers: headers(extra),
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    const text = await res.text();
    let json: { response?: T; error?: { code?: string; message?: string } } = {};
    try {
      json = text ? JSON.parse(text) : {};
    } catch {
      // resposta não-JSON
    }
    if (!res.ok) {
      if (json.error?.code === '1314' || json.error?.message?.includes('Exceeded')) cooldownUntil = Date.now() + RATE_LIMIT_COOLDOWN_MS;
      return { ok: false, error: `HTTP ${res.status}${json.error?.message ? ` (${json.error.message})` : ''}` };
    }
    return { ok: true, data: json.response };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}

export function mapRunState(raw: string | undefined): { runState: WasherRunState; currentStep: string } {
  switch (raw) {
    case 'POWER_OFF':
    case undefined:
      return { runState: 'POWER_OFF', currentStep: 'Em Espera' };
    case 'INITIAL':
    case 'STANDBY':
    case 'RESERVED':
      return { runState: 'STANDBY', currentStep: 'Em Espera' };
    case 'RUNNING':
    case 'WASHING':
    case 'DETECTING':
      return { runState: 'WASHING', currentStep: 'Lavagem' };
    case 'RINSING':
    case 'RINSE_HOLD':
      return { runState: 'RINSING', currentStep: 'Enxágue' };
    case 'SPINNING':
      return { runState: 'SPINNING', currentStep: 'Centrifugação' };
    case 'DRYING':
    case 'COOL_DOWN':
      return { runState: 'DRYING', currentStep: 'Secagem' };
    case 'PAUSE':
      return { runState: 'PAUSE', currentStep: 'Em Espera' };
    case 'END':
    case 'COMPLETE':
      return { runState: 'COMPLETE', currentStep: 'Pronto' };
    default:
      return { runState: 'WASHING', currentStep: 'Em Espera' };
  }
}

export async function fetchWasherState(deviceId: string): Promise<{ success: boolean; state?: Record<string, unknown>; msg?: string }> {
  const r = await call<
    Array<{
      runState?: { currentState?: string };
      remoteControlEnable?: { remoteControlEnabled?: boolean };
      timer?: { remainHour?: number; remainMinute?: number; totalHour?: number; totalMinute?: number };
    }>
  >('GET', `/devices/${deviceId}/state`);
  if (!r.ok) return { success: false, msg: r.error };
  const raw = Array.isArray(r.data) ? r.data[0] : (r.data as never);
  if (!raw) return { success: false, msg: 'Resposta vazia da LG ThinQ' };
  const { runState, currentStep } = mapRunState(raw.runState?.currentState);
  const t = raw.timer ?? {};
  return {
    success: true,
    state: {
      powerOn: runState !== 'POWER_OFF',
      runState,
      currentStep,
      remoteStart: Boolean(raw.remoteControlEnable?.remoteControlEnabled),
      remainTimeMinutes: (t.remainHour ?? 0) * 60 + (t.remainMinute ?? 0),
      totalTimeMinutes: (t.totalHour ?? 0) * 60 + (t.totalMinute ?? 0),
    },
  };
}

export async function listThinqDevices(): Promise<{ success: boolean; devices: Array<{ id: string; name: string; type: string; model: string }>; msg?: string }> {
  const r = await call<Array<{ deviceId: string; deviceInfo?: { deviceType?: string; alias?: string; modelName?: string } }>>('GET', '/devices');
  if (!r.ok) return { success: false, devices: [], msg: r.error };
  return {
    success: true,
    devices: (r.data ?? []).map((d) => ({
      id: d.deviceId,
      name: d.deviceInfo?.alias || 'Aparelho LG',
      type: d.deviceInfo?.deviceType || 'GENERIC',
      model: d.deviceInfo?.modelName || '',
    })),
  };
}

export async function sendWasherOperation(deviceId: string, op: WasherOperation): Promise<{ success: boolean; msg?: string }> {
  const r = await call('POST', `/devices/${deviceId}/control`, { operation: { washerOperationMode: op } }, { 'x-conditional-control': 'true' });
  return r.ok
    ? { success: true }
    : {
        success: false,
        msg: `${r.error}. Verifique se a lavadora está ligada no painel com "Início Remoto" ativado.`,
      };
}
