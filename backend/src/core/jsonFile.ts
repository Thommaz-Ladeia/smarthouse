import fs from 'fs';
import path from 'path';

/**
 * Lê um arquivo JSON. Ausente → fallback. Corrompido → renomeia para
 * `<base>.corrupt-<timestamp>.json` (preserva para inspeção) e retorna fallback.
 */
export function readJsonFile<T>(file: string, fallback: T): T {
  if (!fs.existsSync(file)) return fallback;
  const raw = fs.readFileSync(file, 'utf-8');
  try {
    return JSON.parse(raw) as T;
  } catch {
    const ext = path.extname(file);
    const backup = path.join(path.dirname(file), `${path.basename(file, ext)}.corrupt-${Date.now()}${ext || '.json'}`);
    fs.renameSync(file, backup);
    console.warn(`⚠️ [STORAGE] ${path.basename(file)} corrompido; backup salvo em ${path.basename(backup)}. Iniciando vazio.`);
    return fallback;
  }
}

export function writeJsonFileNow(file: string, data: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
}

const pending = new Map<string, { timer: NodeJS.Timeout; data: unknown }>();

/** Agenda a escrita (debounce por arquivo); a última chamada vence. */
export function writeJsonFileDebounced(file: string, data: unknown, ms = 500): void {
  const prev = pending.get(file);
  if (prev) clearTimeout(prev.timer);
  const timer = setTimeout(() => {
    pending.delete(file);
    try {
      writeJsonFileNow(file, data);
    } catch (err) {
      console.warn(`⚠️ [STORAGE] Falha ao gravar ${path.basename(file)}:`, (err as Error).message);
    }
  }, ms);
  timer.unref?.();
  pending.set(file, { timer, data });
}

/** Grava imediatamente todas as escritas pendentes. */
export async function flushJsonWrites(): Promise<void> {
  for (const [file, { timer, data }] of pending) {
    clearTimeout(timer);
    pending.delete(file);
    writeJsonFileNow(file, data);
  }
}
