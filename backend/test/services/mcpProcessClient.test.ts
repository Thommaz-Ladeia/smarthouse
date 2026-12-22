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
});
