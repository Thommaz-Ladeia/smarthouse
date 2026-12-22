#!/usr/bin/env node
/**
 * Servidor MCP de notificações: Telegram, WhatsApp (Twilio) e alerta de emergência.
 * Delega ao backend (/api/emergency/*), que guarda as credenciais.
 */
import { backendFetch, runStdioServer, type McpTool } from '../shared/stdioServer';

const TOOLS: McpTool[] = [
  {
    name: 'send_telegram_notification',
    description: 'Envia uma mensagem para o Telegram do usuário (bot configurado).',
    inputSchema: { type: 'object', properties: { message: { type: 'string', description: 'Texto da mensagem' } }, required: ['message'] },
  },
  {
    name: 'send_telegram_status_report',
    description: 'Envia ao Telegram um relatório com o estado de todos os dispositivos, alertas recentes e o parecer da IA.',
    inputSchema: { type: 'object', properties: { customNote: { type: 'string', description: 'Observação opcional no início do relatório' } } },
  },
  {
    name: 'send_whatsapp_message',
    description: 'Envia uma mensagem para o WhatsApp do usuário via Twilio.',
    inputSchema: {
      type: 'object',
      properties: {
        message: { type: 'string', description: 'Texto da mensagem' },
        recipient: { type: 'string', description: 'Número destino em formato E.164 (opcional; padrão do .env)' },
      },
      required: ['message'],
    },
  },
  {
    name: 'trigger_emergency_alert',
    description: 'Dispara alerta de emergência em todos os canais configurados (Telegram, WhatsApp e ligação de voz).',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Título do alerta (ex: Invasão detectada)' },
        message: { type: 'string', description: 'Descrição detalhada' },
        severity: { type: 'string', enum: ['critical', 'action', 'warning'] },
      },
      required: ['title', 'message'],
    },
  },
];

const ROUTES: Record<string, string> = {
  send_telegram_notification: '/api/emergency/telegram/send',
  send_telegram_status_report: '/api/emergency/telegram/report',
  send_whatsapp_message: '/api/emergency/whatsapp',
  trigger_emergency_alert: '/api/emergency/trigger',
};

runStdioServer({
  name: 'smartfrank-notifications',
  version: '1.0.0',
  listTools: async () => TOOLS,
  async callTool(name, args) {
    const route = ROUTES[name];
    if (!route) return { text: `Ferramenta desconhecida: ${name}`, isError: true };
    const r = await backendFetch<{ success: boolean; message: string }>(route, { method: 'POST', body: args });
    return { text: r.message, isError: !r.success };
  },
});
