'use client';
/**
 * Mantém `Record<deviceId, DeviceInstance>` carregado da API e atualizado pelo SSE (`device_state`).
 */
import { listDevices } from '@/services/devicesApi';
import { realtimeClient, type RealtimeConnectionStatus } from '@/services/realtimeClient';
import type { DeviceInstance } from '@/types/devices';
import { useCallback, useEffect, useState } from 'react';

export function useRealtimeState(): {
  devices: Record<string, DeviceInstance>;
  connectionStatus: RealtimeConnectionStatus;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
} {
  const [devices, setDevices] = useState<Record<string, DeviceInstance>>({});
  const [connectionStatus, setConnectionStatus] = useState<RealtimeConnectionStatus>(realtimeClient.getStatus());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const list = await listDevices();
      setDevices(Object.fromEntries(list.map((d) => [d.id, d])));
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial assíncrona
    void reload();
    const offState = realtimeClient.on('device_state', (data) => {
      const { deviceId, state } = data as { deviceId: string; state: Record<string, unknown> };
      setDevices((prev) => {
        const current = prev[deviceId];
        if (!current) {
          void reload();
          return prev;
        }
        return { ...prev, [deviceId]: { ...current, state, lastUpdated: new Date().toISOString() } };
      });
    });
    const offStatus = realtimeClient.subscribeStatus((s) => {
      setConnectionStatus(s);
      if (s === 'connected') void reload();
    });
    return () => {
      offState();
      offStatus();
    };
  }, [reload]);

  return { devices, connectionStatus, loading, error, reload };
}
