/**
 * Envio de mensagens pelo Telegram Bot API.
 * Credenciais: data/telegram.json (salvo pela UI) ou TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID.
 */
import path from 'path';
import { readJsonFile, writeJsonFileNow } from '../core/jsonFile';

interface TelegramConfig {
  enabled?: boolean;
  botToken?: string;
  chatId?: string;
}

let configPath: string | null = null;
let lastSent: string | null = null;
const recent = new Map<string, number>();
const PLACEHOLDER = /^seu_|^your_/i;
const clean = (v?: string) => (v ?? '').trim().replace(/^["']|["']$/g, '');

export function initTelegram(dataDir: string): void {
  configPath = path.join(dataDir, 'telegram.json');
}

function config(): Required<TelegramConfig> {
  const stored = configPath ? readJsonFile<TelegramConfig>(configPath, {}) : {};
  return {
    enabled: stored.enabled ?? true,
    botToken: clean(stored.botToken || process.env.TELEGRAM_BOT_TOKEN),
    chatId: clean(stored.chatId || process.env.TELEGRAM_CHAT_ID),
  };
}

export function isTelegramConfigured(): boolean {
  const c = config();
  return Boolean(c.botToken && c.chatId && !PLACEHOLDER.test(c.botToken) && !PLACEHOLDER.test(c.chatId));
}

export function getTelegramPublicConfig() {
  const c = config();
  return { enabled: c.enabled, isConfigured: isTelegramConfigured(), chatId: c.chatId, hasToken: Boolean(c.botToken), lastSent };
}

export function saveTelegramConfig(update: TelegramConfig): void {
  if (!configPath) throw new Error('Telegram não inicializado.');
  writeJsonFileNow(configPath, { ...readJsonFile<TelegramConfig>(configPath, {}), ...update });
}

export async function sendTelegramMessage(text: string): Promise<{ success: boolean; message: string }> {
  const c = config();
  if (!c.enabled) return { success: false, message: 'Notificações via Telegram estão desativadas.' };
  if (!isTelegramConfigured()) return { success: false, message: 'Telegram não configurado (TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID).' };

  const now = Date.now();
  const key = text.trim();
  if ((recent.get(key) ?? 0) > now - 5000) return { success: true, message: 'Mensagem idêntica enviada há instantes (duplicação evitada).' };
  recent.set(key, now);
  for (const [k, t] of recent) if (now - t > 30_000) recent.delete(k);

  const post = async (markdown: boolean) => {
    const res = await fetch(`https://api.telegram.org/bot${c.botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: c.chatId, text, ...(markdown ? { parse_mode: 'Markdown' } : {}) }),
      signal: AbortSignal.timeout(8000),
    });
    return (await res.json()) as { ok: boolean; description?: string };
  };
  try {
    let data = await post(true);
    // Markdown inválido no texto: reenvia sem formatação
    if (!data.ok && /parse/i.test(data.description ?? '')) data = await post(false);
    if (!data.ok) return { success: false, message: `Erro do Telegram: ${data.description}` };
    lastSent = new Date().toISOString();
    return { success: true, message: 'Mensagem enviada no Telegram.' };
  } catch (err) {
    return { success: false, message: `Falha de conexão com o Telegram: ${(err as Error).message}` };
  }
}
