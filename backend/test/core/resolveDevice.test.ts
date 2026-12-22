import { describe, expect, it } from 'vitest';
import { resolveDevice } from '../../src/core/resolveDevice';
import type { DeviceInstance } from '../../src/core/types';

const dev = (id: string, name: string, room?: string): DeviceInstance => ({
  id,
  driverType: 'fake-lamp',
  name,
  room,
  config: {},
  state: {},
  online: true,
  lastUpdated: null,
});

const sala = dev('l1', 'Luz Sala');
const quarto = dev('l2', 'Luz Quarto');

describe('resolveDevice', () => {
  it('casa target com o nome mais específico', () => {
    const r = resolveDevice([sala, quarto], { target: 'luz da sala' });
    expect(r.ok && r.device.id).toBe('l1');
  });

  it('target ambíguo retorna candidatos', () => {
    const r = resolveDevice([sala, quarto], { target: 'luz' });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.reason).toBe('ambiguous');
      expect(r.candidates).toHaveLength(2);
    }
  });

  it('ignora acentos e caixa e casa pelo cômodo', () => {
    const r = resolveDevice([dev('l3', 'Pendente', 'cozinha'), sala], { target: 'Cozinha' });
    expect(r.ok && r.device.id).toBe('l3');
  });

  it('sem referência e um único dispositivo retorna ele', () => {
    const r = resolveDevice([sala], {});
    expect(r.ok && r.device.id).toBe('l1');
  });

  it('sem referência e vários dispositivos é ambíguo', () => {
    const r = resolveDevice([sala, quarto], {});
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe('ambiguous');
  });

  it('deviceId inexistente é not_found', () => {
    const r = resolveDevice([sala], { deviceId: 'x' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe('not_found');
  });

  it('deviceId exato vence o target', () => {
    const r = resolveDevice([sala, quarto], { deviceId: 'l2', target: 'sala' });
    expect(r.ok && r.device.id).toBe('l2');
  });

  it('target sem correspondência é not_found', () => {
    const r = resolveDevice([sala, quarto], { target: 'garagem' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe('not_found');
  });

  it('não age em dispositivo de outro cômodo quando o cômodo pedido não casa', () => {
    const r = resolveDevice([dev('q', 'Luz do Quarto', 'quarto')], { target: 'luz da sala' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe('not_found');
    const semRoom = resolveDevice([dev('q', 'Luz do Quarto')], { target: 'luz da sala' });
    expect(semRoom.ok).toBe(false);
  });

  it('cômodo conhecido pelo cadastro (fora da lista padrão) também discrimina', () => {
    const r = resolveDevice([dev('q', 'Luz Principal', 'quarto')], { target: 'luz do estudio' }, { knownRooms: ['estudio'] });
    expect(r.ok).toBe(false);
  });

  it('cômodo que casa continua resolvendo', () => {
    const r = resolveDevice([dev('a', 'Abajur', 'sala'), dev('q', 'Luz do Quarto', 'quarto')], { target: 'luz da sala' });
    expect(r.ok && r.device.id).toBe('a');
  });
});
