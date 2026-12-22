/** Abertura de aplicativos no computador do servidor (lista fechada, macOS). */
import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';

interface AllowedProgram {
  file: string;
  args: string[];
  allowPathArg?: boolean;
}

export const ALLOWED_PROGRAMS: Record<string, AllowedProgram> = {
  vscode: { file: 'code', args: ['.'] },
  calculadora: { file: 'open', args: ['-a', 'Calculator'] },
  navegador: { file: 'open', args: ['-a', 'Google Chrome'] },
  terminal: { file: 'open', args: ['-a', 'Terminal'] },
  finder: { file: 'open', args: [], allowPathArg: true },
};

export interface DesktopResult {
  success: boolean;
  message: string;
}

/**
 * O argumento vem do modelo (que lê texto de terceiros), então o finder só aceita uma PASTA existente:
 * `open <arquivo>` executaria scripts .command/.app. Sucesso só depois que o programa de fato abriu.
 */
export async function executeDesktopCommand(program: string, extra = ''): Promise<DesktopResult> {
  const config = ALLOWED_PROGRAMS[program];
  if (!config) return { success: false, message: `Programa '${program}' não permitido.` };
  const args = [...config.args];
  const raw = extra.trim();
  if (config.allowPathArg && raw) {
    if (raw.startsWith('-')) return { success: false, message: 'Caminho inválido.' };
    const dir = path.resolve(raw.replace(/^~(?=$|\/)/, process.env.HOME || '~'));
    const isDir = fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory() ?? false;
    if (!isDir) return { success: false, message: `'${raw}' não é uma pasta existente.` };
    args.push(dir);
  }
  return new Promise((resolve) => {
    execFile(config.file, args, { timeout: 15_000 }, (err) => {
      if (err) {
        console.error(`[desktop] erro ao abrir ${program}: ${err.message}`);
        resolve({ success: false, message: `Não foi possível abrir '${program}': ${err.message}` });
      } else {
        resolve({ success: true, message: `Aplicativo '${program}' aberto no computador.` });
      }
    });
  });
}
