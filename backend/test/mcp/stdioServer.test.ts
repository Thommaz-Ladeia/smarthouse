import { describe, expect, it } from 'vitest';
import { handleMessage } from '../../src/mcp-servers/shared/stdioServer';

const opts = {
  name: 'teste',
  version: '1.0.0',
  listTools: async () => [{ name: 'eco', description: 'eco', inputSchema: { type: 'object', properties: {} } }],
  callTool: async (name: string, args: Record<string, unknown>) => {
    if (name === 'boom') throw new Error('explodiu');
    return { text: JSON.stringify(args) };
  },
};

describe('stdioServer.handleMessage', () => {
  it('initialize responde protocolo 2024-11-05', async () => {
    const r = await handleMessage('{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}', opts);
    expect(r).toMatchObject({ id: 1, result: { protocolVersion: '2024-11-05', serverInfo: { name: 'teste' } } });
  });

  it('notifications/initialized não responde', async () => {
    expect(await handleMessage('{"jsonrpc":"2.0","method":"notifications/initialized"}', opts)).toBeNull();
  });

  it('JSON inválido → -32700', async () => {
    const r = await handleMessage('{oops', opts);
    expect(r?.error?.code).toBe(-32700);
  });

  it('método desconhecido → -32601', async () => {
    const r = await handleMessage('{"jsonrpc":"2.0","id":2,"method":"xyz"}', opts);
    expect(r?.error?.code).toBe(-32601);
  });

  it('tools/call com exceção → isError true', async () => {
    const r = await handleMessage('{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"boom","arguments":{}}}', opts);
    expect(r?.result).toMatchObject({ isError: true });
  });

  it('tools/list e ping', async () => {
    expect((await handleMessage('{"jsonrpc":"2.0","id":4,"method":"tools/list"}', opts))?.result).toMatchObject({ tools: [{ name: 'eco' }] });
    expect((await handleMessage('{"jsonrpc":"2.0","id":5,"method":"ping"}', opts))?.result).toEqual({});
  });
});
