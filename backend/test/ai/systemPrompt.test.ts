import { describe, expect, it } from 'vitest';
import { buildSystemPrompt } from '../../src/ai/systemPrompt';
import { buildContainer } from '../../src/container';
import { exampleSwitch } from '../../src/drivers/example-switch';
import { tmpDir } from '../helpers/tmp';

describe('buildSystemPrompt', () => {
  it('lista dispositivos e não menciona hardware removido', () => {
    const c = buildContainer({ dataDir: tmpDir(), drivers: [exampleSwitch] });
    c.store.upsert({ id: 'sw-1', driverType: 'example-switch', name: 'Tomada Sala', room: 'sala', config: {}, state: {}, online: false, lastUpdated: null });
    const p = buildSystemPrompt(c, '\nDIRETRIZES: 1. teste');
    expect(p).toContain('Tomada Sala (id: sw-1, tipo: Interruptor de exemplo, cômodo: sala, online: não)');
    expect(p).toContain('Mais de um dispositivo corresponde');
    expect(p).toContain('DIRETRIZES: 1. teste');
    expect(p).not.toMatch(/\bled\b|portão|fechadura|ar.condicionado|cortina/i);
  });
});
