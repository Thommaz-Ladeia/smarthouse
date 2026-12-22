/**
 * Ferramentas da IA: uma por item do catálogo do Executor (geradas dos drivers) +
 * ferramentas fixas de notificação, visão, snapshots e aplicativos do computador.
 * As especificações são neutras (sem Genkit) — o assistente converte para tools do Genkit.
 */
import type { Container } from '../container';
import { ALLOWED_PROGRAMS, executeDesktopCommand } from './desktopCommands';

export interface AiToolResult {
  success: boolean;
  message: string;
  data?: unknown;
}

export interface AiToolSpec {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  run(args: Record<string, unknown>): Promise<AiToolResult>;
}

type Deps = Pick<Container, 'executor' | 'mcpNotifications' | 'mcpVision' | 'snapshots'>;

const obj = (properties: Record<string, unknown> = {}, required: string[] = []) => ({ type: 'object', properties, ...(required.length ? { required } : {}) });

function viaMcp(client: Deps['mcpNotifications'], tool: string) {
  return async (args: Record<string, unknown>): Promise<AiToolResult> => {
    const r = await client.callTool(tool, args);
    return { success: r.success, message: r.text };
  };
}

export function buildAiToolSpecs(c: Deps): AiToolSpec[] {
  const fromCatalog: AiToolSpec[] = c.executor.catalog().map((desc) => ({
    name: desc.name,
    description: desc.description,
    inputSchema: desc.inputSchema,
    run: async (args) => {
      const r = await c.executor.execute(desc.name, args ?? {});
      return { success: r.success, message: r.message, ...(r.data !== undefined ? { data: r.data } : {}) };
    },
  }));

  const fixed: AiToolSpec[] = [
    {
      name: 'send_telegram_notification',
      description: 'Envia uma mensagem avulsa para o Telegram do usuário.',
      inputSchema: obj({ message: { type: 'string', description: 'Texto da mensagem' } }, ['message']),
      run: viaMcp(c.mcpNotifications, 'send_telegram_notification'),
    },
    {
      name: 'send_telegram_status_report',
      description: 'Envia ao Telegram um relatório completo do estado da casa (dispositivos e alertas).',
      inputSchema: obj({ customNote: { type: 'string', description: 'Observação opcional no início do relatório' } }),
      run: viaMcp(c.mcpNotifications, 'send_telegram_status_report'),
    },
    {
      name: 'vision_analyze_security',
      description: 'Analisa com visão computacional a cena atual da câmera (pessoas, objetos, riscos).',
      inputSchema: obj({ prompt: { type: 'string', description: 'Foco da análise (opcional)' } }),
      run: viaMcp(c.mcpVision, 'vision_analyze_security'),
    },
    {
      name: 'vision_list_registered_persons',
      description: 'Lista as pessoas cadastradas no reconhecimento facial.',
      inputSchema: obj(),
      run: viaMcp(c.mcpVision, 'vision_list_registered_persons'),
    },
    {
      name: 'camera_get_snapshots',
      description: 'Consulta as fotos (snapshots) salvas pelas câmeras: quantidade, horários, origem e URLs.',
      inputSchema: obj({
        deviceId: { type: 'string', description: 'Filtrar por câmera (opcional)' },
        limit: { type: 'number', description: 'Quantidade máxima (padrão 10)' },
      }),
      run: async (args) => {
        const all = c.snapshots.list(typeof args.deviceId === 'string' ? args.deviceId : undefined);
        const limit = typeof args.limit === 'number' && args.limit > 0 ? Math.min(args.limit, 50) : 10;
        const recent = all.slice(0, limit);
        return {
          success: true,
          message: all.length ? `${all.length} foto(s) salvas; mais recente em ${new Date(all[0].at).toLocaleString('pt-BR')}.` : 'Nenhuma foto salva.',
          data: { total: all.length, snapshots: recent },
        };
      },
    },
    {
      name: 'execute_desktop_app',
      description: 'Abre um programa no computador onde o smartfrank roda (vscode, calculadora, navegador, terminal, finder).',
      inputSchema: obj(
        {
          program: { type: 'string', enum: Object.keys(ALLOWED_PROGRAMS) },
          pathOrArgs: { type: 'string', description: 'Caminho de pasta (apenas para finder)' },
        },
        ['program']
      ),
      run: async (args) => {
        const program = String(args.program ?? '');
        const ok = executeDesktopCommand(program, typeof args.pathOrArgs === 'string' ? args.pathOrArgs : '');
        return { success: ok, message: ok ? `Aplicativo '${program}' aberto no computador.` : `Programa '${program}' não permitido.` };
      },
    },
  ];
  const names = new Set(fromCatalog.map((t) => t.name));
  return [...fromCatalog, ...fixed.filter((t) => !names.has(t.name))];
}
