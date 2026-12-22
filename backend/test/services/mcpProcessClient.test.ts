import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { McpProcessClient } from '../../src/services/mcpProcessClient';

const ECHO = path.resolve(__dirname, '../helpers/echoMcpServer.js');
let client: McpProcessClient | null = null;
afterEach(() => client?.shutdown());

describe('McpProcessClient', () => {
  it('chama ferramenta e recebe texto', async () => {
    client = new McpProcessClient('echo', ECHO);
    const r = await client.callTool('echo', { a: 1 });
    expect(r).toEqual({ success: true, text: '{"a":1}' });
  });

  it('isError vira success:false', async () => {
    client = new McpProcessClient('echo', ECHO);
    expect(await client.callTool('fail', {})).toEqual({ success: false, text: 'falhou' });
  });

  it('processo morto é reiniciado na próxima chamada', async () => {
    client = new McpProcessClient('echo', ECHO, 3000);
    const dead = await client.callTool('die', {});
    expect(dead.success).toBe(false);
    const again = await client.callTool('echo', { b: 2 });
    expect(again).toEqual({ success: true, text: '{"b":2}' });
  });

  it('script inexistente → success:false sem lançar', async () => {
    client = new McpProcessClient('nada', '/caminho/que/nao/existe.js');
    const r = await client.callTool('x', {});
    expect(r.success).toBe(false);
  });

  it('listTools', async () => {
    client = new McpProcessClient('echo', ECHO);
    expect((await client.listTools()).map((t) => t.name)).toEqual(['echo']);
  });

  it('erro no stdin/processo filho (EPIPE, spawn) é tratado e rejeita pendentes', async () => {
    client = new McpProcessClient('echo', ECHO, 5000);
    await client.listTools();
    const internals = client as unknown as { child: { stdin: NodeJS.EventEmitter } & NodeJS.EventEmitter };
    const child = internals.child;
    const pending = client.callTool('hang', {});
    expect(() => child.stdin.emit('error', Object.assign(new Error('write EPIPE'), { code: 'EPIPE' }))).not.toThrow();
    expect(() => child.emit('error', new Error('spawn falhou'))).not.toThrow();
    const r = await pending;
    expect(r.success).toBe(false);
    expect(await client.callTool('echo', { ok: 1 })).toEqual({ success: true, text: '{"ok":1}' });
  });

  it('timeout no initialize encerra o processo filho antigo', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-mcp-'));
    const script = path.join(dir, 'hang.js');
    const pidFile = path.join(dir, 'pid');
    fs.writeFileSync(script, `require('fs').writeFileSync(${JSON.stringify(pidFile)}, String(process.pid)); setInterval(() => {}, 1000);`);
    client = new McpProcessClient('hang', script, 300);
    expect((await client.callTool('x', {})).success).toBe(false);
    const pid = Number(fs.readFileSync(pidFile, 'utf8'));
    await new Promise((res) => setTimeout(res, 200));
    expect(() => process.kill(pid, 0)).toThrow();
  });
});
