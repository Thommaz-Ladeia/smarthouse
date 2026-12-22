import { describe, expect, it } from 'vitest';
import { buildContainer } from '../../src/container';
import { device } from '../helpers/fakeDriver';
import { tmpDir } from '../helpers/tmp';

describe('histórico e alertas', () => {
  it('patchState gera pontos de histórico para campos numéricos/booleanos', () => {
    const c = buildContainer({ dataDir: tmpDir() });
    c.store.upsert(device('l1', 'Luz Sala'));
    c.store.patchState('l1', { brightness: 40, isOn: true, color: '#fff' });
    const pts = c.history.query({ deviceId: 'l1' });
    expect(pts.map((p) => p.metric).sort()).toEqual(['brightness', 'isOn']);
    expect(c.history.stats().byDevice.l1).toBe(2);
  });

  it('alerta duplicado em menos de 30s retorna o mesmo registro', () => {
    const c = buildContainer({ dataDir: tmpDir() });
    const a = c.alerts.add({ level: 'warning', title: 'Presença detectada', message: 'x', deviceId: 'cam' });
    const b = c.alerts.add({ level: 'warning', title: 'Presença detectada', message: 'y', deviceId: 'cam' });
    expect(b.id).toBe(a.id);
    expect(c.alerts.list()).toHaveLength(1);
  });

  it('alerta emite evento no barramento', () => {
    const c = buildContainer({ dataDir: tmpDir() });
    const seen: string[] = [];
    c.events.on('alert', (a) => seen.push(a.title));
    c.alerts.add({ level: 'info', title: 'Teste', message: 'ok' });
    expect(seen).toEqual(['Teste']);
  });

  it('ferramentas genéricas de alertas e histórico estão no catálogo', async () => {
    const c = buildContainer({ dataDir: tmpDir() });
    const names = c.executor.catalog().map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(['devices_get_alerts_history', 'devices_query_history']));
    c.alerts.add({ level: 'info', title: 'A', message: 'a' });
    const r = await c.executor.execute('devices_get_alerts_history', { limit: 5 });
    expect((r.data as unknown[]).length).toBe(1);
  });
});
