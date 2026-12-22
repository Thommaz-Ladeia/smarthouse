/**
 * Servidor MCP mínimo sobre STDIO (JSON-RPC 2.0, uma mensagem por linha).
 * stdout é exclusivo do protocolo; logs vão para stderr.
 */
import readline from 'readline';

export interface McpTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface StdioServerOptions {
  name: string;
  version: string;
  listTools: () => Promise<McpTool[]>;
  callTool: (name: string, args: Record<string, unknown>) => Promise<{ text: string; isError?: boolean }>;
}

interface RpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string };
}

export const PROTOCOL_VERSION = '2024-11-05';

export async function handleMessage(line: string, opts: StdioServerOptions): Promise<RpcResponse | null> {
  let msg: { id?: string | number; method?: string; params?: Record<string, unknown> };
  try {
    msg = JSON.parse(line);
  } catch {
    return { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } };
  }
  const id = msg.id ?? null;
  const isNotification = msg.id === undefined;
  const ok = (result: unknown): RpcResponse => ({ jsonrpc: '2.0', id, result });

  switch (msg.method) {
    case 'initialize':
      return ok({ protocolVersion: PROTOCOL_VERSION, capabilities: { tools: {} }, serverInfo: { name: opts.name, version: opts.version } });
    case 'notifications/initialized':
    case 'notifications/cancelled':
      return null;
    case 'ping':
      return ok({});
    case 'tools/list':
      try {
        return ok({ tools: await opts.listTools() });
      } catch (err) {
        log(opts.name, `tools/list falhou: ${(err as Error).message}`);
        return ok({ tools: [] });
      }
    case 'tools/call': {
      const name = String(msg.params?.name ?? '');
      const args = (msg.params?.arguments as Record<string, unknown>) ?? {};
      try {
        const r = await opts.callTool(name, args);
        return ok({ content: [{ type: 'text', text: r.text }], ...(r.isError ? { isError: true } : {}) });
      } catch (err) {
        return ok({ content: [{ type: 'text', text: `Erro em '${name}': ${(err as Error).message}` }], isError: true });
      }
    }
    default:
      return isNotification ? null : { jsonrpc: '2.0', id, error: { code: -32601, message: `Método não suportado: ${msg.method}` } };
  }
}

export function log(server: string, message: string): void {
  process.stderr.write(`[${server}] ${message}\n`);
}

export function runStdioServer(opts: StdioServerOptions): void {
  const rl = readline.createInterface({ input: process.stdin, terminal: false });
  rl.on('line', (line) => {
    if (!line.trim()) return;
    void handleMessage(line, opts).then((res) => {
      if (res) process.stdout.write(JSON.stringify(res) + '\n');
    });
  });
  process.on('uncaughtException', (err) => log(opts.name, `Exceção não tratada: ${err.message}`));
  process.on('unhandledRejection', (err) => log(opts.name, `Promise rejeitada: ${String(err)}`));
  log(opts.name, 'pronto (STDIO)');
}

/** Chamada HTTP ao backend smartfrank com o segredo interno. */
export async function backendFetch<T>(route: string, init: { method?: 'GET' | 'POST' | 'DELETE'; body?: unknown } = {}): Promise<T> {
  const base = (process.env.BACKEND_URL || 'http://localhost:8080').replace(/\/+$/, '');
  const res = await fetch(`${base}${route}`, {
    method: init.method ?? 'GET',
    headers: { 'Content-Type': 'application/json', 'x-internal-secret': process.env.INTERNAL_SECRET || '' },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Backend respondeu HTTP ${res.status} em ${route}`);
  return (await res.json()) as T;
}
