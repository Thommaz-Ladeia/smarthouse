import { describe, expect, it } from 'vitest';
import { executeDesktopCommand } from '../../src/ai/desktopCommands';

describe('executeDesktopCommand', () => {
  it('finder recusa arquivo (não pasta), sem executar nada', async () => {
    const r = await executeDesktopCommand('finder', __filename);
    expect(r.success).toBe(false);
  });

  it('finder recusa argumento que parece opção', async () => {
    const r = await executeDesktopCommand('finder', '-a Terminal');
    expect(r.success).toBe(false);
  });

  it('programa fora da lista é recusado', async () => {
    const r = await executeDesktopCommand('rm', '/');
    expect(r.success).toBe(false);
  });
});
