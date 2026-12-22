/** Relatório textual do estado da casa (dispositivos + alertas recentes), usado no Telegram/WhatsApp. */
import type { Container } from '../container';
import type { DeviceInstance } from '../core/types';

function describeState(d: DeviceInstance): string {
  const s = d.state;
  const parts: string[] = [];
  if (typeof s.isOn === 'boolean') parts.push(s.isOn ? 'ligado' : 'desligado');
  if (typeof s.powerOn === 'boolean') parts.push(s.powerOn ? 'ligado' : 'desligado');
  if (typeof s.brightness === 'number') parts.push(`brilho ${s.brightness}%`);
  if (typeof s.color === 'string' && s.mode === 'colour') parts.push(`cor ${s.color}`);
  if (typeof s.volume === 'number') parts.push(`volume ${s.volume}`);
  if (typeof s.runState === 'string') parts.push(`estado ${s.runState}`);
  if (typeof s.remainTimeMinutes === 'number' && s.remainTimeMinutes > 0) parts.push(`${s.remainTimeMinutes} min restantes`);
  if (typeof s.privacyMode === 'boolean' && s.privacyMode) parts.push('privacidade ativa');
  return parts.join(', ') || 'sem leitura';
}

export function buildStatusReport(c: Pick<Container, 'store' | 'alerts' | 'registry'>, note?: string): string {
  const now = new Date().toLocaleString('pt-BR');
  const lines: string[] = [`📊 *Relatório smartfrank* — ${now}`];
  if (note) lines.push('', `📝 ${note}`);
  lines.push('', '*Dispositivos*');
  const devices = c.store.list();
  if (devices.length === 0) lines.push('— nenhum dispositivo cadastrado');
  for (const d of devices) {
    const label = c.registry.get(d.driverType)?.label ?? d.driverType;
    lines.push(`${d.online ? '🟢' : '🔴'} ${d.name} (${label}${d.room ? `, ${d.room}` : ''}): ${describeState(d)}`);
  }
  const alerts = c.alerts.list(5);
  lines.push('', '*Alertas recentes*');
  if (alerts.length === 0) lines.push('— nenhum');
  for (const a of alerts) lines.push(`• ${new Date(a.at).toLocaleTimeString('pt-BR')} ${a.title}`);
  return lines.join('\n');
}
