/** Cliente da API de dispositivos (backend/src/routes/devices.ts). */
import { apiUrl } from '@/config/api';
import type { CapabilityResult, DeviceInstance, DiscoveredDevice, DriverInfo, NewDeviceInput } from '@/types/devices';
import { apiJson, authFetch } from '@/utils/authFetch';

const base = (path = '') => apiUrl(`/api/devices${path}`);
const post = (body: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(body) });

export async function listDevices(): Promise<DeviceInstance[]> {
  return (await apiJson<{ devices: DeviceInstance[] }>(base())).devices;
}

export async function listDrivers(): Promise<DriverInfo[]> {
  return (await apiJson<{ drivers: DriverInfo[] }>(base('/drivers'))).drivers;
}

/** Executa uma capacidade. Nunca lança: falhas de rede viram `{ success: false }`. */
export async function runCapability(id: string, cap: string, input: Record<string, unknown> = {}): Promise<CapabilityResult> {
  try {
    const res = await authFetch(base(`/${encodeURIComponent(id)}/capabilities/${encodeURIComponent(cap)}`), post(input));
    const data = (await res.json().catch(() => null)) as CapabilityResult | null;
    return data ?? { success: false, message: `Resposta inválida do servidor (${res.status}).` };
  } catch (err) {
    return { success: false, message: `Sem conexão com o backend: ${(err as Error).message}` };
  }
}

export async function refreshDevice(id: string): Promise<DeviceInstance> {
  return apiJson<DeviceInstance>(base(`/${encodeURIComponent(id)}/refresh`), post({}));
}

export async function addDevice(body: NewDeviceInput): Promise<DeviceInstance> {
  return apiJson<DeviceInstance>(base(), post(body));
}

export async function updateDevice(id: string, body: Partial<Pick<DeviceInstance, 'name' | 'room' | 'tags' | 'config'>>): Promise<DeviceInstance> {
  return apiJson<DeviceInstance>(base(`/${encodeURIComponent(id)}`), { method: 'PATCH', body: JSON.stringify(body) });
}

export async function removeDevice(id: string): Promise<void> {
  await apiJson(base(`/${encodeURIComponent(id)}`), { method: 'DELETE' });
}

export async function discover(driverType: string): Promise<{ discovered: DiscoveredDevice[]; error?: string }> {
  return apiJson(base(`/discover/${encodeURIComponent(driverType)}`), post({}));
}
