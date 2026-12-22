import { z } from 'zod';
import type { DeviceStore } from './deviceStore';
import type { DriverRegistry } from './driverRegistry';
import { resolveDevice } from './resolveDevice';
import { toolName } from './toolNames';
import type { AnyZodObject, Capability, CapabilityResult, Driver, DriverContext } from './types';

export interface ToolDescriptor {
  name: string;
  description: string;
  /** JSON Schema do argumento. */
  inputSchema: Record<string, unknown>;
  kind: 'action' | 'query';
  driverType?: string;
  capability?: string;
}

export type GenericToolHandler = (args: Record<string, unknown>) => Promise<CapabilityResult>;

const targetFields = {
  deviceId: z.string().optional().describe('ID exato do dispositivo (opcional)'),
  target: z
    .string()
    .optional()
    .describe('Nome ou cômodo do dispositivo em texto livre, ex: "luz da sala" (opcional)'),
};

export function zodToJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const json = z.toJSONSchema(schema) as Record<string, unknown>;
  delete json.$schema;
  return json;
}

function formatIssues(err: z.ZodError): string {
  return err.issues
    .map((i) => `${i.path.length ? i.path.join('.') : 'entrada'}: ${i.message}`)
    .join('; ');
}

interface DriverTool {
  driver: Driver;
  capability: Capability;
  schema: AnyZodObject;
}

/**
 * Executa capacidades de drivers e ferramentas genéricas pelo nome da ferramenta.
 * Nunca lança: todo erro vira `{ success: false, message }` legível para a IA e para a UI.
 */
export class Executor {
  private generic = new Map<string, { desc: ToolDescriptor; handler: GenericToolHandler }>();

  constructor(private readonly deps: { registry: DriverRegistry; store: DeviceStore; ctx: DriverContext }) {
    this.registerGenericTool(
      {
        name: 'devices_list',
        description: 'Lista todos os dispositivos cadastrados (id, nome, tipo, cômodo, online).',
        kind: 'query',
        inputSchema: { type: 'object', properties: {} },
      },
      async () => {
        const devices = this.deps.store.list().map((d) => ({
          id: d.id,
          name: d.name,
          driverType: d.driverType,
          room: d.room,
          online: d.online,
        }));
        return { success: true, message: `${devices.length} dispositivo(s) cadastrado(s).`, data: devices };
      }
    );
    this.registerGenericTool(
      {
        name: 'devices_get_status',
        description: 'Obtém o estado atual de um dispositivo (deviceId/target) ou de todos.',
        kind: 'query',
        inputSchema: zodToJsonSchema(z.object(targetFields)),
      },
      async (args) => {
        const all = this.deps.store.list();
        if (!args.deviceId && !args.target) {
          return { success: true, message: JSON.stringify(all, null, 2), data: all };
        }
        const r = resolveDevice(all, { deviceId: args.deviceId as string, target: args.target as string });
        if (!r.ok) return { success: false, message: this.resolveMessage(r.reason, r.candidates.map((d) => d.name)) };
        return { success: true, message: JSON.stringify(r.device, null, 2), data: r.device };
      }
    );
  }

  registerGenericTool(desc: Omit<ToolDescriptor, 'driverType' | 'capability'>, handler: GenericToolHandler): void {
    this.generic.set(desc.name, { desc, handler });
  }

  private driverTools(): Map<string, DriverTool> {
    const tools = new Map<string, DriverTool>();
    for (const driver of this.deps.registry.list()) {
      for (const capability of driver.capabilities) {
        tools.set(toolName(driver.type, capability.name), {
          driver,
          capability,
          schema: capability.input.extend(targetFields),
        });
      }
    }
    return tools;
  }

  catalog(): ToolDescriptor[] {
    const fromDrivers: ToolDescriptor[] = [...this.driverTools()].map(([name, t]) => ({
      name,
      description: `[${t.driver.label}] ${t.capability.description}`,
      inputSchema: zodToJsonSchema(t.schema),
      kind: t.capability.kind,
      driverType: t.driver.type,
      capability: t.capability.name,
    }));
    return [...fromDrivers, ...[...this.generic.values()].map((g) => g.desc)];
  }

  async execute(name: string, args: Record<string, unknown>): Promise<CapabilityResult> {
    try {
      const generic = this.generic.get(name);
      if (generic) return await generic.handler(args ?? {});

      const tool = this.driverTools().get(name);
      if (!tool) return { success: false, message: `Ferramenta desconhecida: ${name}` };

      const parsed = tool.schema.safeParse(args ?? {});
      if (!parsed.success) {
        return { success: false, message: `Argumentos inválidos para ${name}: ${formatIssues(parsed.error)}` };
      }
      const { deviceId, target, ...input } = parsed.data as Record<string, unknown> & {
        deviceId?: string;
        target?: string;
      };

      const devices = this.deps.store.list({ driverType: tool.driver.type });
      const resolved = resolveDevice(devices, { deviceId, target });
      if (!resolved.ok) {
        return {
          success: false,
          message: this.resolveMessage(
            resolved.reason,
            (resolved.reason === 'ambiguous' ? resolved.candidates : devices).map((d) => d.name),
            tool.driver.label
          ),
        };
      }

      const result = await tool.capability.run(resolved.device, input, this.deps.ctx);
      if (result.state && Object.keys(result.state).length > 0) {
        this.deps.store.patchState(resolved.device.id, result.state);
      }
      return result;
    } catch (err) {
      return { success: false, message: err instanceof Error ? err.message : String(err) };
    }
  }

  private resolveMessage(reason: 'ambiguous' | 'not_found', names: string[], label?: string): string {
    if (reason === 'ambiguous') {
      return `Mais de um dispositivo corresponde: ${names.join(', ')}. Especifique qual.`;
    }
    const what = label ? `dispositivo do tipo ${label}` : 'dispositivo';
    return names.length
      ? `Nenhum ${what} corresponde. Disponíveis: ${names.join(', ')}.`
      : `Nenhum ${what} cadastrado.`;
  }
}
