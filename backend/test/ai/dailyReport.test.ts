import { describe, expect, it } from 'vitest';
import { buildContainer } from '../../src/container';
import { tmpDir } from '../helpers/tmp';

describe('DailyReport', () => {
  it('aggregateReportData conta presenças do dia a partir dos alertas', () => {
    const c = buildContainer({ dataDir: tmpDir() });
    c.alerts.add({ level: 'warning', title: 'Presença detectada', message: 'cam', deviceId: 'a' });
    c.alerts.add({ level: 'warning', title: 'Presença detectada', message: 'cam', deviceId: 'b' });
    c.alerts.add({ level: 'critical', title: 'Outra coisa', message: 'x' });
    const data = c.dailyReport.aggregate();
    expect(data.presenceCount).toBe(2);
    expect(data.alertsByLevel).toEqual({ info: 0, warning: 2, critical: 1 });
    expect(data.devices).toEqual({ total: 0, online: 0, offline: 0 });
  });

  it('gera relatório sem IA configurada e guarda o último', async () => {
    const prev = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    const c = buildContainer({ dataDir: tmpDir() });
    const r = await c.dailyReport.generate({ sendNotifications: false });
    expect(r.fullFormattedText).toContain('Resumo do Dia');
    expect(c.dailyReport.latest()?.id).toBe(r.id);
    process.env.GEMINI_API_KEY = prev;
  });

  it('devices_generate_daily_report está no catálogo e executa', async () => {
    const prev = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    const c = buildContainer({ dataDir: tmpDir() });
    expect(c.executor.catalog().map((t) => t.name)).toContain('devices_generate_daily_report');
    const r = await c.executor.execute('devices_generate_daily_report', { sendNotifications: false });
    expect(r.success).toBe(true);
    expect(r.message).toContain('Resumo do Dia');
    process.env.GEMINI_API_KEY = prev;
  });
});
