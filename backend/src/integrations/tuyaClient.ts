/**
 * Cliente da Tuya Cloud OpenAPI (assinatura HMAC-SHA256, cache de token).
 * Credenciais: data/tuya.json (salvo pela UI) ou variáveis TUYA_CLIENT_ID / TUYA_CLIENT_SECRET / TUYA_ENDPOINT.
 * Sem credenciais, isTuyaConfigured() é false e nenhuma chamada de rede é feita.
 */
import crypto from 'crypto';
import path from 'path';
import { readJsonFile, writeJsonFileNow } from '../core/jsonFile';

export interface TuyaStoredConfig {
  clientId: string;
  clientSecret: string;
  uid?: string;
  endpoint?: string;
}

export interface DiscoveredTuyaDevice {
  id: string;
  name: string;
  category: string;
  online: boolean;
  ip: string;
  driverType: 'tuya-light' | 'tuya-camera' | null;
}

export type TuyaStatus = Array<{ code: string; value: unknown }>;

let configPath: string | null = null;
let tokenCache: { accessToken: string; expiresAt: number } | null = null;
const deviceUidCache = new Map<string, string>();

/** Define o diretório de dados onde fica tuya.json. */
export function initTuyaClient(dataDir: string): void {
  configPath = path.join(dataDir, 'tuya.json');
}

function storedConfig(): Partial<TuyaStoredConfig> {
  return configPath ? readJsonFile<Partial<TuyaStoredConfig>>(configPath, {}) : {};
}

export function getTuyaConfig() {
  const stored = storedConfig();
  return {
    clientId: stored.clientId || process.env.TUYA_CLIENT_ID || '',
    clientSecret: stored.clientSecret || process.env.TUYA_CLIENT_SECRET || '',
    baseUrl: stored.endpoint || process.env.TUYA_ENDPOINT || 'https://openapi.tuyaus.com',
    uid: stored.uid || process.env.TUYA_UID || '',
  };
}

const PLACEHOLDER = /^seu_|^your_/i;

export function isTuyaConfigured(): boolean {
  const { clientId, clientSecret } = getTuyaConfig();
  return Boolean(clientId && clientSecret && !PLACEHOLDER.test(clientId) && !PLACEHOLDER.test(clientSecret));
}

export function saveTuyaConfig(cfg: TuyaStoredConfig): void {
  if (!configPath) throw new Error('Tuya client não inicializado (initTuyaClient).');
  writeJsonFileNow(configPath, cfg);
  tokenCache = null;
}

export function getTuyaPublicConfig() {
  const { clientId, baseUrl, uid } = getTuyaConfig();
  return {
    isConfigured: isTuyaConfigured(),
    isCustom: Boolean(storedConfig().clientId),
    clientIdMasked: clientId ? `${clientId.slice(0, 4)}...${clientId.slice(-4)}` : '',
    uid,
    endpoint: baseUrl,
  };
}

export function mapTuyaCategoryToType(category: string): 'tuya-light' | 'tuya-camera' | null {
  const cat = (category || '').toLowerCase().trim();
  if (cat === 'dj' || cat === 'dd' || cat === 'xdd') return 'tuya-light';
  if (cat === 'sp') return 'tuya-camera';
  return null;
}

export function calculateSign(
  clientId: string,
  secret: string,
  timestamp: number,
  method: string,
  url: string,
  body = '',
  accessToken = ''
): string {
  const contentHash = crypto.createHash('sha256').update(body).digest('hex');
  const stringToSign = [method.toUpperCase(), contentHash, '', url].join('\n');
  const signStr = clientId + accessToken + timestamp + stringToSign;
  return crypto.createHmac('sha256', secret).update(signStr).digest('hex').toUpperCase();
}

export async function getTuyaAccessToken(): Promise<string | null> {
  if (!isTuyaConfigured()) return null;
  const now = Date.now();
  if (tokenCache && tokenCache.expiresAt > now + 60_000) return tokenCache.accessToken;

  const { clientId, clientSecret, baseUrl } = getTuyaConfig();
  const url = '/v1.0/token?grant_type=1';
  const sign = calculateSign(clientId, clientSecret, now, 'GET', url);
  try {
    const res = await fetch(`${baseUrl}${url}`, {
      headers: { client_id: clientId, sign, t: String(now), sign_method: 'HMAC-SHA256' },
      signal: AbortSignal.timeout(8000),
    });
    const data = (await res.json()) as { success: boolean; result?: { access_token: string; expire_time: number }; msg?: string };
    if (data.success && data.result) {
      tokenCache = { accessToken: data.result.access_token, expiresAt: now + data.result.expire_time * 1000 };
      return tokenCache.accessToken;
    }
    console.error('❌ [TUYA] Erro ao obter access token:', data.msg);
  } catch (err) {
    console.error('❌ [TUYA] Falha de requisição ao obter token:', (err as Error).message);
  }
  return null;
}

/** Requisição assinada genérica. */
async function tuyaRequest<T>(method: 'GET' | 'POST', url: string, payload?: unknown): Promise<{ success: boolean; result?: T; msg?: string; code?: number }> {
  const token = await getTuyaAccessToken();
  if (!token) return { success: false, msg: 'Falha ao autenticar na Tuya Cloud' };
  const { clientId, clientSecret, baseUrl } = getTuyaConfig();
  const body = payload === undefined ? '' : JSON.stringify(payload);
  const t = Date.now();
  const sign = calculateSign(clientId, clientSecret, t, method, url, body, token);
  try {
    const res = await fetch(`${baseUrl}${url}`, {
      method,
      headers: {
        client_id: clientId,
        access_token: token,
        sign,
        t: String(t),
        sign_method: 'HMAC-SHA256',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body || undefined,
      signal: AbortSignal.timeout(8000),
    });
    return (await res.json()) as { success: boolean; result?: T; msg?: string; code?: number };
  } catch (err) {
    return { success: false, msg: (err as Error).message };
  }
}

export async function sendTuyaDeviceCommands(
  deviceId: string,
  commands: Array<{ code: string; value: unknown }>
): Promise<{ success: boolean; msg?: string }> {
  if (!deviceId) return { success: false, msg: 'ID do dispositivo Tuya não configurado' };
  const data = await tuyaRequest<boolean>('POST', `/v1.0/devices/${deviceId}/commands`, { commands });
  return data.success ? { success: true } : { success: false, msg: data.msg || 'Erro na resposta da Tuya Cloud' };
}

export async function fetchTuyaDeviceInfo(deviceId: string): Promise<{
  success: boolean;
  online?: boolean;
  name?: string;
  ip?: string;
  status?: TuyaStatus;
  msg?: string;
}> {
  if (!deviceId) return { success: false, msg: 'ID do dispositivo não informado' };
  const data = await tuyaRequest<{ name?: string; online: boolean; ip?: string; uid?: string; status: TuyaStatus }>(
    'GET',
    `/v1.0/devices/${deviceId}`
  );
  if (data.success && data.result) {
    if (data.result.uid) deviceUidCache.set(deviceId, data.result.uid);
    return { success: true, online: data.result.online, name: data.result.name, ip: data.result.ip, status: data.result.status || [] };
  }
  return { success: false, msg: data.msg };
}

export async function getTuyaDeviceUid(deviceId: string): Promise<string | null> {
  if (deviceUidCache.has(deviceId)) return deviceUidCache.get(deviceId)!;
  await fetchTuyaDeviceInfo(deviceId);
  return deviceUidCache.get(deviceId) ?? null;
}

/** Aloca stream ao vivo (HLS/WebRTC/RTSP) para câmeras Tuya. */
export async function allocateTuyaCameraStream(
  deviceId: string,
  type: 'hls' | 'webrtc' | 'rtsp' = 'hls'
): Promise<{ success: boolean; url?: string; msg?: string; code?: number }> {
  if (!deviceId) return { success: false, msg: 'ID da câmera Tuya não informado' };
  const uid = await getTuyaDeviceUid(deviceId);
  const url = uid
    ? `/v1.0/users/${uid}/devices/${deviceId}/stream/actions/allocate`
    : `/v1.0/devices/${deviceId}/stream/actions/allocate`;
  const data = await tuyaRequest<{ url?: string }>('POST', url, { type });
  if (data.success && data.result?.url) return { success: true, url: data.result.url };
  const msg =
    data.code === 28841101
      ? 'A API "IoT Video Live Stream" precisa ser assinada na plataforma Tuya Cloud (iot.tuya.com -> Cloud -> Service API).'
      : data.msg || 'Stream não retornado pela Tuya Cloud';
  return { success: false, msg, code: data.code };
}

/** Lista dispositivos da conta Tuya (GET /v1.0/users/{uid}/devices). */
export async function fetchTuyaUserDevices(customUid?: string, knownDeviceIds: string[] = []): Promise<{
  success: boolean;
  devices: DiscoveredTuyaDevice[];
  msg?: string;
}> {
  let uid = (customUid || getTuyaConfig().uid || '').trim();
  for (const id of knownDeviceIds) {
    if (uid) break;
    uid = (await getTuyaDeviceUid(id)) ?? '';
  }
  if (!uid) {
    return {
      success: false,
      devices: [],
      msg: 'UID da conta Tuya não configurado. Informe o UID da conta vinculada (iot.tuya.com) nas configurações Tuya.',
    };
  }
  const data = await tuyaRequest<
    Array<{ id: string; name?: string; custom_name?: string; category?: string; is_online?: boolean; online?: boolean; ip?: string; product_name?: string }>
  >('GET', `/v1.0/users/${uid}/devices`);
  if (data.success && Array.isArray(data.result)) {
    return {
      success: true,
      devices: data.result.map((d) => {
        const cat = d.category || '';
        return {
          id: d.id,
          name: d.custom_name || d.name || d.product_name || `Tuya ${cat.toUpperCase()} (${d.id.slice(-6)})`,
          category: cat,
          online: Boolean(d.is_online ?? d.online),
          ip: d.ip || '',
          driverType: mapTuyaCategoryToType(cat),
        };
      }),
    };
  }
  return { success: false, devices: [], msg: data.msg || `Tuya Cloud retornou erro (código ${data.code ?? 'desconhecido'})` };
}

export const TUYA_NOT_CONFIGURED_MESSAGE =
  'Tuya Cloud não configurada. Defina TUYA_CLIENT_ID/TUYA_CLIENT_SECRET.';
