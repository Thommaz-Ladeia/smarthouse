/**
 * Cadeia de modelos Gemini com cooldown por modelo (429 → 10 min, 503 → 1 min, 404 → 24 h).
 * Usada tanto pelo Genkit (assistente) quanto pelo SDK @google/generative-ai (relatórios, visão).
 */
import { GoogleGenerativeAI, type GenerativeModel } from '@google/generative-ai';

export const DEFAULT_GEMINI_FALLBACK_CHAIN: string[] = [
  'gemini-2.5-flash',
  'gemini-3.8-flash',
  'gemini-3.7-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
];

const cooldowns = new Map<string, number>();

export function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && !key.includes('SUA_CHAVE') && !/^your_/i.test(key));
}

export function isModelInCooldown(model: string): boolean {
  const until = cooldowns.get(model);
  if (!until) return false;
  if (Date.now() >= until) {
    cooldowns.delete(model);
    return false;
  }
  return true;
}

/** Modelos sem `googleai/`, na ordem de preferência, os em cooldown por último. */
export function getAvailableModelChain(preferred?: string): string[] {
  const primary = (preferred || process.env.GEMINI_MODEL || 'gemini-2.5-flash').replace(/^googleai\//, '');
  const unique = Array.from(new Set([primary, ...DEFAULT_GEMINI_FALLBACK_CHAIN]));
  return [...unique.filter((m) => !isModelInCooldown(m)), ...unique.filter((m) => isModelInCooldown(m))];
}

/** Classifica o erro e aplica cooldown ao modelo. */
export function registerModelFailure(model: string, err: unknown): void {
  const msg = (err as Error)?.message || String(err);
  if (/429|Quota exceeded|ResourceExhausted|Too Many Requests/i.test(msg)) cooldowns.set(model, Date.now() + 10 * 60_000);
  else if (/503|high demand|Service Unavailable/i.test(msg)) cooldowns.set(model, Date.now() + 60_000);
  else if (/404|not found|no longer available/i.test(msg)) cooldowns.set(model, Date.now() + 24 * 3600_000);
}

export function clearModelCooldown(model: string): void {
  cooldowns.delete(model);
}

/** Executa `fn` com o SDK @google/generative-ai, trocando de modelo em caso de falha. */
export async function runGeminiWithFallback<T>(
  fn: (model: GenerativeModel, modelName: string) => Promise<T>,
  options: { systemInstruction?: string; preferredModel?: string } = {}
): Promise<{ result: T; modelUsed: string }> {
  if (!isGeminiConfigured()) throw new Error('GEMINI_API_KEY não configurada no backend/.env');
  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!.trim());
  const errors: string[] = [];
  for (const name of getAvailableModelChain(options.preferredModel)) {
    try {
      const model = genAI.getGenerativeModel({ model: name, ...(options.systemInstruction ? { systemInstruction: options.systemInstruction } : {}) });
      const result = await fn(model, name);
      clearModelCooldown(name);
      return { result, modelUsed: name };
    } catch (err) {
      registerModelFailure(name, err);
      errors.push(`[${name}: ${((err as Error)?.message || String(err)).slice(0, 100)}]`);
    }
  }
  throw new Error(`Todos os modelos Gemini falharam: ${errors.join('; ')}`);
}
