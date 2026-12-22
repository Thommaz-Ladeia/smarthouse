import { randomBytes, timingSafeEqual } from 'crypto';

let cached: string | null = null;

/**
 * Segredo compartilhado entre o backend e os servidores MCP.
 * Usa INTERNAL_SECRET (>= 32 caracteres) se definido; senão gera um aleatório por boot,
 * repassado aos processos MCP filhos. Nunca exposto em respostas HTTP.
 */
export function getInternalSecret(): string {
  const env = process.env.INTERNAL_SECRET?.trim();
  if (env && env.length >= 32) return env;
  cached ??= randomBytes(32).toString('hex');
  return cached;
}

/** Comparação em tempo constante. */
export function isValidInternalSecret(candidate: unknown): boolean {
  if (typeof candidate !== 'string' || candidate.length === 0) return false;
  const expected = Buffer.from(getInternalSecret(), 'utf8');
  const received = Buffer.from(candidate, 'utf8');
  return expected.length === received.length && timingSafeEqual(expected, received);
}
