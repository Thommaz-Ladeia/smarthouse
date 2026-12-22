import { execSync, spawn, type ChildProcessWithoutNullStreams } from 'child_process';
import http from 'http';
import type { AddressInfo } from 'net';
import path from 'path';
import readline from 'readline';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const BACKEND = path.resolve(__dirname, '../..');
const SCRIPT = path.join(BACKEND, 'dist/mcp-servers/devices/index.js');
const SECRET = 's'.repeat(40);

function startServer(backendUrl: string) {
  const child = spawn(process.execPath, [SCRIPT], { env: { ...process.env, BACKEND_URL: backendUrl, INTERNAL_SECRET: SECRET } });
  const rl = readline.createInterface({ input: child.stdout });
  const pending = new Map<number, (v: Record<string, unknown>) => void>();
  rl.on('line', (line) => {
    const msg = JSON.parse(line) as { id: number };
    pending.get(msg.id)?.(msg as unknown as Record<string, unknown>);
  });
  let id = 0;
  const rpc = (method: string, params: unknown = {}) =>
    new Promise<Record<string, unknown>>((resolve, reject) => {
      const myId = ++id;
      pending.set(myId, resolve);
      setTimeout(() => reject(new Error(`timeout ${method}`)), 5000);
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: myId, method, params }) + '\n');
    });
  return { child, rpc };
}

let fake: http.Server;
let fakeUrl = '';
const children: ChildProcessWithoutNullStreams[] = [];

beforeAll(async () => {
  execSync('npx tsc', { cwd: BACKEND, stdio: 'ignore' });
  fake = http.createServer((req, res) => {
    if (req.headers['x-internal-secret'] !== SECRET) {
      res.writeHead(401).end();
      return;
    }
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/api/mcp/catalog') {
      res.end(JSON.stringify({ tools: [{ name: 'tuya_light_set_power', description: 'liga', inputSchema: { type: 'object', properties: {} } }] }));
    } else if (req.url === '/api/mcp/execute') {
      res.end(JSON.stringify({ success: true, message: 'Luz ligada.' }));
    } else res.writeHead(404).end();
  });
  await new Promise<void>((r) => fake.listen(0, r));
  fakeUrl = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;
}, 60000);

afterAll(() => {
  children.forEach((c) => c.kill());
  fake?.close();
});

describe('servidor MCP devices', () => {
  it('lista e executa ferramentas do backend', async () => {
    const { child, rpc } = startServer(fakeUrl);
    children.push(child);
    expect(await rpc('initialize')).toMatchObject({ result: { protocolVersion: '2024-11-05' } });
    const list = (await rpc('tools/list')) as { result: { tools: Array<{ name: string }> } };
    expect(list.result.tools.map((t) => t.name)).toEqual(['tuya_light_set_power']);
    const call = (await rpc('tools/call', { name: 'tuya_light_set_power', arguments: { isOn: true } })) as { result: { content: Array<{ text: string }>; isError?: boolean } };
    expect(call.result.isError).toBeFalsy();
    expect(call.result.content[0].text).toContain('Luz ligada');
  });

  it('backend fora do ar: lista vazia, call com isError e processo vivo', async () => {
    const { child, rpc } = startServer('http://127.0.0.1:1');
    children.push(child);
    await rpc('initialize');
    expect(((await rpc('tools/list')) as { result: { tools: unknown[] } }).result.tools).toEqual([]);
    const call = (await rpc('tools/call', { name: 'x', arguments: {} })) as { result: { isError: boolean; content: Array<{ text: string }> } };
    expect(call.result.isError).toBe(true);
    expect(call.result.content[0].text).toContain('indisponível');
    expect(await rpc('ping')).toMatchObject({ result: {} });
  });
});
