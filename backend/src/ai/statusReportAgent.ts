/**
 * Agente de relatório periódico: envia o estado da casa + recomendação da IA a cada N segundos
 * (Telegram, e WhatsApp se habilitado na configuração de emergência).
 */
import path from 'path';
import type { Container } from '../container';
import { readJsonFile, writeJsonFileNow } from '../core/jsonFile';
import { toolName } from '../core/toolNames';
import { sendTelegramMessage } from '../integrations/telegram';
import { sendWhatsApp } from '../integrations/twilio';
import { buildStatusReport } from '../services/statusReport';
import { isGeminiConfigured, runGeminiWithFallback } from './geminiFallback';

export interface StatusReportAgentConfig {
  enabled: boolean;
  intervalSeconds: number;
  lastSentTimestamp: string | null;
  totalReportsSent: number;
}

/** Ação sugerida: o frontend executa via POST /api/agentic/actuate { tool, args }. */
export interface AiActionItem {
  id: string;
  label: string;
  icon: string;
  tool: string;
  args: Record<string, unknown>;
  severity: 'info' | 'warning' | 'critical' | 'action';
}

export interface AiRecommendation {
  analysis: string;
  suggestion: string;
  severity: 'optimal' | 'info' | 'warning' | 'critical' | 'action';
  timestamp: string;
  actions: AiActionItem[];
  reportConfig: StatusReportAgentConfig;
}

type Deps = Pick<Container, 'store' | 'alerts' | 'registry' | 'thoughts' | 'emergency' | 'dataDir'>;

const CACHE_TTL_MS = 2 * 3600_000;

export class StatusReportAgent {
  private config: StatusReportAgentConfig;
  private timer: NodeJS.Timeout | null = null;
  private cached: AiRecommendation | null = null;
  private cachedAt = 0;
  private dispatching = false;
  private lastDispatchMs = 0;
  private readonly file: string;

  constructor(private readonly c: Deps) {
    this.file = path.join(c.dataDir, 'report_agent.json');
    this.config = { enabled: true, intervalSeconds: 7200, lastSentTimestamp: null, totalReportsSent: 0, ...readJsonFile<Partial<StatusReportAgentConfig>>(this.file, {}) };
  }

  getConfig(): StatusReportAgentConfig {
    return this.config;
  }

  updateConfig(update: Partial<Pick<StatusReportAgentConfig, 'enabled' | 'intervalSeconds'>>): StatusReportAgentConfig {
    this.config = { ...this.config, ...update };
    if (this.config.intervalSeconds < 60) this.config.intervalSeconds = 60;
    writeJsonFileNow(this.file, this.config);
    if (this.timer) this.start();
    return this.config;
  }

  private suggestedActions(): AiActionItem[] {
    const actions: AiActionItem[] = [];
    for (const d of this.c.store.list()) {
      const driver = this.c.registry.get(d.driverType);
      if (driver?.category === 'light' && d.state.isOn === true && driver.capabilities.some((cap) => cap.name === 'set_power')) {
        actions.push({ id: `off-${d.id}`, label: `Apagar ${d.name}`, icon: '💡', tool: toolName(d.driverType, 'set_power'), args: { target: d.id, isOn: false }, severity: 'action' });
      }
    }
    return actions.slice(0, 6);
  }

  private localRecommendation(): Omit<AiRecommendation, 'timestamp' | 'reportConfig'> {
    const devices = this.c.store.list();
    const offline = devices.filter((d) => !d.online);
    const critical = this.c.alerts.list(20).filter((a) => a.level === 'critical' && Date.now() - Date.parse(a.at) < 3600_000);
    const actions = this.suggestedActions();
    if (critical.length) {
      return { analysis: `${critical.length} alerta(s) crítico(s) na última hora (${critical[0].title}).`, suggestion: 'Verifique a página de Alertas e as câmeras.', severity: 'critical', actions };
    }
    if (offline.length) {
      return { analysis: `${offline.length} dispositivo(s) offline: ${offline.map((d) => d.name).join(', ')}.`, suggestion: 'Confira a energia e a rede desses dispositivos.', severity: 'warning', actions };
    }
    if (actions.length) {
      return { analysis: `${actions.length} luz(es) ligada(s).`, suggestion: 'Apague as luzes de cômodos vazios para economizar energia.', severity: 'info', actions };
    }
    return { analysis: devices.length ? 'Todos os dispositivos estão online e em ordem.' : 'Nenhum dispositivo cadastrado.', suggestion: 'Nenhuma ação necessária.', severity: 'optimal', actions };
  }

  async getRecommendation(forceRefresh = false): Promise<AiRecommendation> {
    if (!forceRefresh && this.cached && Date.now() - this.cachedAt < CACHE_TTL_MS) {
      return { ...this.cached, reportConfig: this.config };
    }
    let rec = this.localRecommendation();
    if (isGeminiConfigured()) {
      try {
        const prompt = `Você é o assistente da casa inteligente smartfrank. Com base no relatório abaixo, responda APENAS em JSON puro com
"analysis" (diagnóstico em 1-2 frases), "suggestion" (uma sugestão prática) e "severity" (optimal | info | warning | critical).

${buildStatusReport(this.c)}`;
        const { result } = await runGeminiWithFallback(async (model) => (await model.generateContent(prompt)).response.text().trim());
        const parsed = JSON.parse(result.replace(/```json|```/g, '').trim()) as Partial<AiRecommendation>;
        if (parsed.analysis && parsed.suggestion) {
          const sev = ['optimal', 'info', 'warning', 'critical'].includes(String(parsed.severity)) ? (parsed.severity as AiRecommendation['severity']) : rec.severity;
          rec = { ...rec, analysis: parsed.analysis, suggestion: parsed.suggestion, severity: sev };
        }
      } catch (err) {
        console.warn(`[agente status] IA indisponível: ${(err as Error).message}`);
      }
    }
    this.cached = { ...rec, timestamp: new Date().toISOString(), reportConfig: this.config };
    this.cachedAt = Date.now();
    return this.cached;
  }

  /** Relatório textual com o parecer da IA anexado. */
  async buildReport(note?: string): Promise<string> {
    const rec = await this.getRecommendation();
    return `${buildStatusReport(this.c, note)}\n\n🧠 *IA:* ${rec.analysis}\n💡 ${rec.suggestion}`;
  }

  async dispatch(): Promise<{ success: boolean; message: string }> {
    if (this.dispatching || Date.now() - this.lastDispatchMs < 10_000) return { success: false, message: 'Envio em andamento ou muito recente.' };
    this.dispatching = true;
    this.lastDispatchMs = Date.now();
    try {
      const text = await this.buildReport();
      const tg = await sendTelegramMessage(text);
      const em = this.c.emergency.getConfig();
      let wa: { success: boolean; message: string } | null = null;
      if (em.whatsappEnabled && em.phoneNumber && em.activeChannel !== 'telegram') wa = await sendWhatsApp(em.phoneNumber, text);
      const ok = tg.success || Boolean(wa?.success);
      if (ok) {
        this.config.lastSentTimestamp = new Date().toISOString();
        this.config.totalReportsSent++;
        writeJsonFileNow(this.file, this.config);
      }
      this.c.thoughts.add({
        category: 'system',
        severity: ok ? 'info' : 'warning',
        title: ok ? `✈️ Relatório periódico enviado (#${this.config.totalReportsSent})` : '⚠️ Relatório periódico não enviado',
        reasoning: ok ? 'Estado dos dispositivos e parecer da IA enviados.' : `Telegram: ${tg.message}${wa ? ` | WhatsApp: ${wa.message}` : ''}`,
      });
      return { success: ok, message: ok ? 'Relatório enviado.' : tg.message };
    } finally {
      this.dispatching = false;
    }
  }

  start(): void {
    this.stop();
    if (!this.config.enabled) return;
    this.timer = setInterval(() => void this.dispatch().catch(() => undefined), Math.max(60, this.config.intervalSeconds) * 1000);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
