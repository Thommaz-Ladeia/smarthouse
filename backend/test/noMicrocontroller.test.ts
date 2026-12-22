import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '../..');
const FORBIDDEN = /esp32|mqtt|mosquitto|aedes|\bota\b|CAMERA_IP/i;
const ABSOLUTE_HOME = /\/Users\/[a-z]/; // caminho absoluto de máquina (case-sensitive)
const EXT = /\.(ts|tsx|js|mjs|json|css|md)$/;

function scan(targets: string[]): string[] {
  const offenders: string[] = [];
  const walk = (p: string) => {
    if (!fs.existsSync(p)) return;
    const st = fs.statSync(p);
    if (st.isDirectory()) {
      if (['node_modules', '.next', 'dist'].includes(path.basename(p))) return;
      for (const f of fs.readdirSync(p)) walk(path.join(p, f));
      return;
    }
    if (!EXT.test(p) && !p.endsWith('.env.example')) return;
    fs.readFileSync(p, 'utf-8')
      .split('\n')
      .forEach((line, i) => {
        if (FORBIDDEN.test(line) || ABSOLUTE_HOME.test(line)) offenders.push(`${path.relative(ROOT, p)}:${i + 1}: ${line.trim()}`);
      });
  };
  targets.forEach((t) => walk(path.join(ROOT, t)));
  return offenders;
}

describe('sem microcontrolador', () => {
  it('não contém termos de microcontrolador', () => {
    expect(scan(['backend/src', 'frontend/src', 'mcp_config.json', 'backend/.env.example'])).toEqual([]);
  });
});
