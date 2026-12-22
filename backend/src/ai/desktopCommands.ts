/** Abertura de aplicativos no computador do servidor (lista fechada, macOS). */
import { execFile } from 'child_process';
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

export function executeDesktopCommand(program: string, extra = ''): boolean {
  const config = ALLOWED_PROGRAMS[program];
  if (!config) return false;
  const args = [...config.args];
  if (config.allowPathArg && extra.trim()) {
    args.push(path.normalize(extra.trim().replace(/^~/, process.env.HOME || '')));
  }
  execFile(config.file, args, (err) => {
    if (err) console.error(`[desktop] erro ao abrir ${program}: ${err.message}`);
  });
  return true;
}
