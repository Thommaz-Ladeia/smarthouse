import type { DeviceInstance } from './types';

export type ResolveResult =
  | { ok: true; device: DeviceInstance }
  | { ok: false; reason: 'not_found' | 'ambiguous'; candidates: DeviceInstance[] };

const STOPWORDS = new Set(['a', 'o', 'as', 'os', 'da', 'do', 'das', 'dos', 'de', 'na', 'no', 'em', 'e']);

/** Cômodos comuns: se o pedido cita um deles, só servem dispositivos daquele cômodo. */
const DEFAULT_ROOM_WORDS = [
  'sala', 'quarto', 'cozinha', 'banheiro', 'escritorio', 'varanda', 'garagem', 'corredor', 'lavanderia',
  'jardim', 'suite', 'closet', 'entrada', 'quintal', 'area', 'porao', 'sotao', 'hall', 'copa', 'despensa',
];

export function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function tokens(text: string): string[] {
  return normalizeText(text)
    .split(' ')
    .filter((t) => t && !STOPWORDS.has(t));
}

/**
 * Resolve qual dispositivo uma chamada quer atingir.
 * deviceId exato vence; depois `target` em texto livre comparado com nome, cômodo e tags.
 * Cômodo citado no target precisa casar (lista padrão + `knownRooms` do cadastro).
 * Nunca escolhe ao acaso: empate ou falta de referência com vários dispositivos é `ambiguous`.
 */
export function resolveDevice(
  devices: DeviceInstance[],
  ref: { deviceId?: string; target?: string },
  opts: { knownRooms?: string[] } = {}
): ResolveResult {
  if (ref.deviceId) {
    const exact = devices.find((d) => d.id === ref.deviceId);
    if (exact) return { ok: true, device: exact };
    if (!ref.target) return { ok: false, reason: 'not_found', candidates: devices };
  }

  if (!ref.target?.trim()) {
    if (devices.length === 1) return { ok: true, device: devices[0] };
    return devices.length === 0
      ? { ok: false, reason: 'not_found', candidates: [] }
      : { ok: false, reason: 'ambiguous', candidates: devices };
  }

  const wanted = tokens(ref.target);
  // Cômodos citados no pedido são obrigatórios: "luz da sala" nunca cai na "Luz do Quarto".
  const roomWords = new Set([...DEFAULT_ROOM_WORDS, ...(opts.knownRooms ?? []).flatMap(tokens)]);
  const wantedRooms = wanted.filter((t) => roomWords.has(t));
  const scored = devices
    .map((device) => {
      const haystack = new Set(tokens([device.name, device.room ?? '', ...(device.tags ?? []), device.id].join(' ')));
      const roomsOk = wantedRooms.every((t) => haystack.has(t));
      const score = roomsOk ? wanted.filter((t) => haystack.has(t)).length : 0;
      return { device, score };
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score);

  if (scored.length === 0) return { ok: false, reason: 'not_found', candidates: devices };
  const best = scored[0].score;
  const top = scored.filter((s) => s.score === best).map((s) => s.device);
  if (top.length > 1) return { ok: false, reason: 'ambiguous', candidates: top };
  return { ok: true, device: top[0] };
}
