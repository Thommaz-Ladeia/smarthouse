#!/usr/bin/env node
/**
 * Servidor MCP de dispositivos do smartfrank.
 * As ferramentas vêm do catálogo do backend (gerado a partir dos drivers registrados),
 * então qualquer driver novo aparece aqui sem alterar este arquivo.
 */
import { backendFetch, log, runStdioServer, type McpTool } from '../shared/stdioServer';

const NAME = 'smartfrank-devices';
const backendDown = () => `Backend smartfrank indisponível em ${process.env.BACKEND_URL || 'http://localhost:8080'}`;

runStdioServer({
  name: NAME,
  version: '1.0.0',
  async listTools() {
    try {
      const { tools } = await backendFetch<{ tools: McpTool[] }>('/api/mcp/catalog');
      return tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema }));
    } catch (err) {
      log(NAME, `${backendDown()}: ${(err as Error).message}`);
      return [];
    }
  },
  async callTool(name, args) {
    try {
      const r = await backendFetch<{ success: boolean; message: string; data?: unknown }>('/api/mcp/execute', {
        method: 'POST',
        body: { name, arguments: args },
      });
      const extra = r.data !== undefined && !r.message.includes('{') ? `\n${JSON.stringify(r.data)}` : '';
      return { text: `${r.message}${extra}`, isError: !r.success };
    } catch (err) {
      return { text: `${backendDown()}: ${(err as Error).message}`, isError: true };
    }
  },
});
