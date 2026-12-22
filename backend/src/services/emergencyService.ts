/**
 * Disparo de alertas de emergência nos canais configurados (Telegram, WhatsApp, ligação),
 * com deduplicação e cooldown (presença: 10 min; demais: 15 s).
 */
import path from 'path';
import { readJsonFile, writeJsonFileNow } from '../core/jsonFile';
import { sendTelegramMessage } from '../integrations/telegram';
import { makeVoiceCall, sendWhatsApp } from '../integrations/twilio';

export type Severity = 'critical' | 'action' | 'warning';

export interface EmergencyConfig {
  phoneNumber: string;
  whatsappEnabled: boolean;
  phoneCallEnabled: boolean;
  activeChannel: 'telegram' | 'whatsapp' | 'both';
  minSeverity: Severity;
  lastTriggered: string | null;
}

export interface EmergencyLog {
  id: string;
  at: string;
  type: 'telegram' | 'whatsapp' | 'call';
  status: 'sent' | 'failed';
  message: string;
  details?: string;
}

export type ChannelStatus = 'sent' | 'failed' | 'disabled' | 'skipped_duplicate' | 'below_min_severity';

const SEVERITY_RANK: Record<Severity, number> = { warning: 0, action: 1, critical: 2 };
const PRESENCE_COOLDOWN_MS = 10 * 60_000;
const DEFAULT_COOLDOWN_MS = 15_000;

export class EmergencyService {
  private config: EmergencyConfig;
  private logs: EmergencyLog[] = [];
  private recent = new Map<string, number>();
  private readonly file: string;

  constructor(dataDir: string) {
    this.file = path.join(dataDir, 'emergency.json');
    this.config = {
      phoneNumber: process.env.WHATSAPP_DESTINATION_NUMBER || '',
      whatsappEnabled: false,
      phoneCallEnabled: false,
      activeChannel: 'telegram',
      minSeverity: 'critical',
      lastTriggered: null,
      ...readJsonFile<Partial<EmergencyConfig>>(this.file, {}),
    };
  }

  getConfig(): EmergencyConfig {
    return this.config;
  }

  updateConfig(update: Partial<EmergencyConfig>): EmergencyConfig {
    this.config = { ...this.config, ...update };
    writeJsonFileNow(this.file, this.config);
    return this.config;
  }

  getLogs(): EmergencyLog[] {
    return this.logs;
  }

  private isDuplicate(title: string, message: string): boolean {
    const key = `${title}|${message}`.toLowerCase().replace(/\d{1,2}:\d{2}(:\d{2})?/g, '').slice(0, 160);
    const cooldown = /presen|movimento/i.test(title) ? PRESENCE_COOLDOWN_MS : DEFAULT_COOLDOWN_MS;
    const now = Date.now();
    if ((this.recent.get(key) ?? 0) > now - cooldown) return true;
    this.recent.set(key, now);
    for (const [k, t] of this.recent) if (now - t > PRESENCE_COOLDOWN_MS) this.recent.delete(k);
    return false;
  }

  private log(type: EmergencyLog['type'], ok: boolean, message: string, details: string): void {
    this.logs.unshift({ id: `em-${Date.now()}-${type}`, at: new Date().toISOString(), type, status: ok ? 'sent' : 'failed', message, details });
    if (this.logs.length > 100) this.logs.length = 100;
  }

  async dispatch(p: { title: string; message: string; severity?: Severity; force?: boolean }): Promise<{
    telegram: ChannelStatus;
    whatsapp: ChannelStatus;
    call: ChannelStatus;
  }> {
    const severity = p.severity ?? 'critical';
    if (!p.force && SEVERITY_RANK[severity] < SEVERITY_RANK[this.config.minSeverity]) {
      return { telegram: 'below_min_severity', whatsapp: 'below_min_severity', call: 'below_min_severity' };
    }
    if (!p.force && this.isDuplicate(p.title, p.message)) {
      return { telegram: 'skipped_duplicate', whatsapp: 'skipped_duplicate', call: 'skipped_duplicate' };
    }
    const time = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    const text = `🚨 ${p.title}${p.message && p.message !== p.title ? `: ${p.message}` : ''} (${time})`;
    this.config.lastTriggered = new Date().toISOString();

    const result = { telegram: 'disabled' as ChannelStatus, whatsapp: 'disabled' as ChannelStatus, call: 'disabled' as ChannelStatus };
    const ch = this.config.activeChannel;
    if (ch === 'telegram' || ch === 'both') {
      const r = await sendTelegramMessage(text);
      result.telegram = r.success ? 'sent' : 'failed';
      this.log('telegram', r.success, text, r.message);
    }
    if ((ch === 'whatsapp' || ch === 'both') && this.config.whatsappEnabled && this.config.phoneNumber) {
      const r = await sendWhatsApp(this.config.phoneNumber, text);
      result.whatsapp = r.success ? 'sent' : 'failed';
      this.log('whatsapp', r.success, text, r.message);
    }
    if (this.config.phoneCallEnabled && this.config.phoneNumber && severity === 'critical') {
      const r = await makeVoiceCall(this.config.phoneNumber, `Alerta smartfrank. ${p.title}. ${p.message}`);
      result.call = r.success ? 'sent' : 'failed';
      this.log('call', r.success, p.title, r.message);
    }
    return result;
  }
}
