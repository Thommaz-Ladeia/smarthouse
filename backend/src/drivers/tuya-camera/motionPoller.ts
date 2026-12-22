import type { DriverContext } from '../../core/types';
import { fetchTuyaDeviceInfo, isTuyaConfigured } from '../../integrations/tuyaClient';

/** Códigos DP Tuya que mudam quando a câmera detecta movimento. */
const MOTION_CODES = ['movement_detect_pic', 'alarm_message', 'motion_detect', 'pir_alarm'];

export interface MotionPollerState {
  lastValues: Map<string, string>;
  unavailable: Set<string>;
  loggedUnavailable: boolean;
}

export const createMotionPollerState = (): MotionPollerState => ({
  lastValues: new Map(),
  unavailable: new Set(),
  loggedUnavailable: false,
});

/** Uma rodada de verificação: emite `presence` quando o valor de um código de movimento muda. */
export async function checkMotionOnce(ctx: DriverContext, st: MotionPollerState): Promise<void> {
  if (!isTuyaConfigured()) return;
  const cameras = ctx.store
    .list({ driverType: 'tuya-camera' })
    .filter((d) => d.state.motionDetection !== false && !st.unavailable.has(d.id));

  for (const cam of cameras) {
    const info = await fetchTuyaDeviceInfo(String(cam.config.tuyaDeviceId));
    if (!info.success || !info.status) continue;
    const motion = info.status.find((s) => MOTION_CODES.includes(s.code));
    if (!motion) {
      st.unavailable.add(cam.id);
      if (!st.loggedUnavailable) {
        st.loggedUnavailable = true;
        ctx.log('ℹ️ [tuya-camera] movimento não disponível por polling; use POST /api/events/presence');
      }
      continue;
    }
    const value = JSON.stringify(motion.value);
    const previous = st.lastValues.get(cam.id);
    st.lastValues.set(cam.id, value);
    if (previous !== undefined && previous !== value && value !== '""' && value !== 'null') {
      ctx.events.emit('presence', { deviceId: cam.id, source: 'tuya-camera', at: new Date().toISOString() });
    }
  }
}

/** Inicia o polling periódico. Retorna função para parar. */
export function startMotionPoller(
  ctx: DriverContext,
  intervalMs = Number(process.env.PRESENCE_POLL_INTERVAL_MS ?? 5000)
): () => void {
  const st = createMotionPollerState();
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await checkMotionOnce(ctx, st);
    } catch (err) {
      ctx.log(`⚠️ [tuya-camera] Falha no polling de movimento: ${(err as Error).message}`);
    } finally {
      running = false;
    }
  }, Math.max(1000, intervalMs));
  timer.unref?.();
  return () => clearInterval(timer);
}
