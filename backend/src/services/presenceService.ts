/**
 * Reação central a eventos de presença (de qualquer driver ou fonte externa):
 * alerta, foto nas câmeras com "foto por presença" ativa e luz de presença.
 */
import type { Container } from '../container';
import type { LightAutoOff } from './lightAutoOff';

export function startPresenceService(c: Container, lights: LightAutoOff): () => void {
  return c.events.on('presence', (p) => {
    void (async () => {
      const source = c.store.get(p.deviceId ?? '');
      const alert = c.alerts.add({
        level: 'warning',
        title: 'Presença detectada',
        message: `Movimento detectado${source ? ` por ${source.name}` : ''} (${p.source}).`,
        deviceId: p.deviceId,
      });

      for (const cam of c.store.list({ driverType: 'tuya-camera' })) {
        if (cam.state.presenceSnapshot !== true) continue;
        const r = await c.executor.execute('tuya_camera_snapshot', { deviceId: cam.id, reason: 'presença' });
        const url = (r.data as { url?: string } | undefined)?.url;
        if (r.success && url && !alert.snapshotUrl) {
          c.alerts.update(alert.id, { snapshotUrl: url });
          alert.snapshotUrl = url;
        }
      }

      await lights.handle();
    })().catch((err) => console.warn('⚠️ [PRESENÇA] Falha ao processar presença:', (err as Error).message));
  });
}
