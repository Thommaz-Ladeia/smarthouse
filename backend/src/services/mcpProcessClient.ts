/**
 * Cliente MCP para servidores em processo filho (STDIO JSON-RPC 2.0).
 * Spawn sob demanda, handshake `initialize`, correlação por id e reinício após crash.
 * Nunca lança em callTool: falhas viram `{ success: false, text }`.
 */
import { spawn, type ChildProcessWithoutNullStreams } from 'child_process';
import fs from 'fs';
import { createInterface } from 'readline';

export interface McpToolInfo {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

interface Pending {
  resolve: (v: unknown) => void;
  reject: (e: Error) => void;
  timer: NodeJS.Timeout;
}

export class McpProcessClient {
  private child: ChildProcessWithoutNullStreams | null = null;
  private ready: Promise<void> | null = null;
  private pending = new Map<number, Pending>();
  private nextId = 1;

  constructor(
    private readonly name: string,
    private readonly scriptPath: string,
    private readonly timeoutMs = 30_000,
    private readonly env: Record<string, string> = {}
  ) {}

  private start(): Promise<void> {
    if (this.ready) return this.ready;
    if (!fs.existsSync(this.scriptPath)) {
      return Promise.reject(new Error(`Servidor MCP '${this.name}' não encontrado em ${this.scriptPath}. Rode "npm run build:mcp".`));
    }
    const child = spawn(process.execPath, [this.scriptPath], { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, ...this.env } });
    this.child = child;
    child.stderr.on('data', (d: Buffer) => process.stderr.write(`[MCP ${this.name}] ${d}`));
    createInterface({ input: child.stdout }).on('line', (line) => {
      if (!line.trim()) return;
      try {
        const msg = JSON.parse(line) as { id: number; result?: unknown; error?: { code: number; message: string } };
        const p = this.pending.get(msg.id);
        if (!p) return;
        clearTimeout(p.timer);
        this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(`MCP erro ${msg.error.code}: ${msg.error.message}`));
        else p.resolve(msg.result);
      } catch {
        // linha não-JSON no stdout: ignora
      }
    });
    // Falha do processo (exit, erro de spawn, EPIPE no stdin): rejeita pendentes e libera para reinício.
    const fail = (reason: string) => {
      if (this.child !== child) return;
      this.child = null;
      this.ready = null;
      for (const p of this.pending.values()) {
        clearTimeout(p.timer);
        p.reject(new Error(reason));
      }
      this.pending.clear();
      if (child.exitCode === null) child.kill();
    };
    child.on('exit', () => fail(`Servidor MCP '${this.name}' encerrou inesperadamente.`));
    child.on('error', (err) => fail(`Servidor MCP '${this.name}' falhou: ${err.message}`));
    child.stdin.on('error', (err) => fail(`Servidor MCP '${this.name}' fechou a entrada: ${err.message}`));
    this.ready = this.request('initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'smartfrank-backend', version: '1.0.0' },
    }).then(() => {
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
    });
    this.ready.catch(() => {
      // initialize falhou (ex.: timeout): não deixa o filho órfão — a próxima chamada cria outro.
      if (this.child === child) {
        this.child = null;
        child.kill();
      }
      this.ready = null;
    });
    return this.ready;
  }

  private request(method: string, params: unknown): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const child = this.child;
      if (!child) return reject(new Error(`Servidor MCP '${this.name}' indisponível.`));
      const id = this.nextId++;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Timeout do servidor MCP '${this.name}' (${method}).`));
      }, this.timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  }

  async callTool(name: string, args: Record<string, unknown> = {}): Promise<{ success: boolean; text: string }> {
    try {
      await this.start();
      const result = (await this.request('tools/call', { name, arguments: args })) as {
        content?: Array<{ text?: string }>;
        isError?: boolean;
      };
      const text = result?.content?.map((c) => c.text ?? '').join('\n') ?? '';
      return { success: !result?.isError, text };
    } catch (err) {
      return { success: false, text: (err as Error).message };
    }
  }

  async listTools(): Promise<McpToolInfo[]> {
    try {
      await this.start();
      const r = (await this.request('tools/list', {})) as { tools?: McpToolInfo[] };
      return r.tools ?? [];
    } catch {
      return [];
    }
  }

  shutdown(): void {
    const child = this.child;
    this.child = null;
    this.ready = null;
    child?.kill();
  }
}
