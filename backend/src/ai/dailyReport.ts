/** Relatório diário (20:00): consolida dispositivos, alertas e histórico, com parecer do Gemini. */
import path from 'path';
import type { Container } from '../container';
import { readJsonFile, writeJsonFileNow } from '../core/jsonFile';
import { sendTelegramMessage } from '../integrations/telegram';
import { isGeminiConfigured, runGeminiWithFallback } from './geminiFallback';

export interface DailyReportMetrics {
  devices: { total: number; online: number; offline: number };
  alertsByLevel: { info: number; warning: number; critical: number };
  presenceCount: number;
  lastPresence: string | null;
  historyStats: { total: number; byDevice: Record<string, number> };
  devicesOn: string[];
}

export interface DailyReportData {
  id: string;
  date: string;
  timestamp: string;
  scheduledTime: string;
  metrics: DailyReportMetrics;
  aiPerception: { summary: string; presencePatterns: string; suggestions: string[] };
  fullFormattedText: string;
}

type Deps = Pick<Container, 'store' | 'alerts' | 'history' | 'thoughts' | 'dataDir'>;

const REPORT_HOUR = 20;
const isPresence = (title: string) => /presen[çc]a|movimento/i.test(title);

export class DailyReportService {
  private latestReport: DailyReportData | null;
  private lastReportDate: string | null = null;
  private timer: NodeJS.Timeout | null = null;
  private readonly file: string;

  constructor(private readonly c: Deps) {
    this.file = path.join(c.dataDir, 'daily_report.json');
    this.latestReport = readJsonFile<DailyReportData | null>(this.file, null);
  }

  aggregate(): DailyReportMetrics {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const today = this.c.alerts.list().filter((a) => Date.parse(a.at) >= startOfDay.getTime());
    const presence = today.filter((a) => isPresence(a.title));
    const devices = this.c.store.list();
    const online = devices.filter((d) => d.online).length;
    return {
      devices: { total: devices.length, online, offline: devices.length - online },
      alertsByLevel: {
        info: today.filter((a) => a.level === 'info').length,
        warning: today.filter((a) => a.level === 'warning').length,
        critical: today.filter((a) => a.level === 'critical').length,
      },
      presenceCount: presence.length,
      lastPresence: presence[0]?.at ?? null,
      historyStats: this.c.history.stats(),
      devicesOn: devices.filter((d) => d.state.isOn === true || d.state.powerOn === true).map((d) => d.name),
    };
  }

  async generate(options: { sendNotifications?: boolean } = {}): Promise<DailyReportData> {
    const now = new Date();
    const time = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    const m = this.aggregate();
    const totalAlerts = m.alertsByLevel.info + m.alertsByLevel.warning + m.alertsByLevel.critical;

    let ai: DailyReportData['aiPerception'] = {
      summary: `${m.devices.online} de ${m.devices.total} dispositivos online, ${m.presenceCount} detecções de presença e ${totalAlerts} alertas hoje.`,
      presencePatterns: m.lastPresence ? `Última presença às ${new Date(m.lastPresence).toLocaleTimeString('pt-BR')}.` : 'Nenhuma presença registrada hoje.',
      suggestions: [
        m.devicesOn.length ? `Verificar se precisa manter ligados: ${m.devicesOn.join(', ')}.` : 'Todos os dispositivos estão desligados.',
        m.devices.offline ? `${m.devices.offline} dispositivo(s) offline: confira a conexão.` : 'Todos os dispositivos responderam.',
        m.alertsByLevel.critical ? 'Revise os alertas críticos do dia na página de Alertas.' : 'Nenhum alerta crítico hoje.',
      ],
    };

    if (isGeminiConfigured()) {
      try {
        const prompt = `Você é o consultor da casa inteligente smartfrank. Analise os dados do dia e responda APENAS em JSON puro com as chaves
"summary" (1-2 frases), "presencePatterns" (percepção sobre presença e segurança) e "suggestions" (array com 3 sugestões práticas para a noite e economia de energia).
DADOS DO DIA:
- Dispositivos: ${m.devices.total} (online ${m.devices.online}, offline ${m.devices.offline})
- Ligados agora: ${m.devicesOn.join(', ') || 'nenhum'}
- Presenças detectadas: ${m.presenceCount} (última: ${m.lastPresence ?? '—'})
- Alertas: ${m.alertsByLevel.critical} críticos, ${m.alertsByLevel.warning} avisos, ${m.alertsByLevel.info} informativos
- Pontos de histórico registrados: ${m.historyStats.total}`;
        const { result } = await runGeminiWithFallback(async (model) => (await model.generateContent(prompt)).response.text().trim());
        const parsed = JSON.parse(result.replace(/```json|```/g, '').trim()) as Partial<DailyReportData['aiPerception']>;
        if (parsed.summary && Array.isArray(parsed.suggestions)) {
          ai = { summary: parsed.summary, presencePatterns: parsed.presencePatterns || ai.presencePatterns, suggestions: parsed.suggestions.map(String) };
        }
      } catch (err) {
        console.warn(`[relatório] IA indisponível, usando resumo local: ${(err as Error).message}`);
      }
    }

    const text =
      `📋 *Resumo do Dia às ${time}*\n` +
      `🔌 Dispositivos: ${m.devices.online}/${m.devices.total} online\n` +
      `🚶 Presença: ${m.presenceCount} detecção(ões) | 🚨 Alertas: ${totalAlerts} (${m.alertsByLevel.critical} críticos)\n` +
      `\n🧠 ${ai.summary}\n` +
      `\n💡 Sugestões:\n${ai.suggestions.map((s, i) => `${i + 1}. ${s}`).join('\n')}`;

    const report: DailyReportData = {
      id: `report-${Date.now()}`,
      date: now.toLocaleDateString('pt-BR'),
      timestamp: time,
      scheduledTime: `${REPORT_HOUR}:00`,
      metrics: m,
      aiPerception: ai,
      fullFormattedText: text,
    };
    this.latestReport = report;
    this.lastReportDate = report.date;
    writeJsonFileNow(this.file, report);

    if (options.sendNotifications) {
      const r = await sendTelegramMessage(text);
      this.c.thoughts.add({
        category: 'system',
        severity: 'info',
        title: '📋 Relatório diário gerado',
        reasoning: ai.summary,
        actionTaken: r.success ? 'Enviado no Telegram.' : `Não enviado: ${r.message}`,
      });
    }
    return report;
  }

  latest(): DailyReportData | null {
    return this.latestReport;
  }

  startScheduler(): void {
    this.stop();
    this.timer = setInterval(() => {
      const now = new Date();
      const date = now.toLocaleDateString('pt-BR');
      if (now.getHours() === REPORT_HOUR && now.getMinutes() === 0 && this.lastReportDate !== date) {
        this.lastReportDate = date;
        void this.generate({ sendNotifications: true }).catch((err) => console.error('[relatório]', (err as Error).message));
      }
    }, 30_000);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
