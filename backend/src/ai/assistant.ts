/**
 * Assistente conversacional: Genkit + ferramentas geradas do catálogo, com troca de
 * modelo em caso de cota/indisponibilidade. As ferramentas são reconstruídas a cada
 * mensagem porque o catálogo muda quando dispositivos/drivers mudam.
 */
import type { MessageData } from 'genkit';
import type { Container } from '../container';
import { buildAiToolSpecs, type AiToolResult } from './aiTools';
import { ai } from './genkit';
import { clearModelCooldown, getAvailableModelChain, isGeminiConfigured, registerModelFailure } from './geminiFallback';
import { buildSystemPrompt } from './systemPrompt';

export interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface AssistantResult {
  reply: string;
  toolCalls: Array<{ name: string; args: unknown; result: AiToolResult }>;
  modelUsed?: string;
}

type AssistantDeps = Pick<
  Container,
  'executor' | 'mcpNotifications' | 'mcpVision' | 'snapshots' | 'store' | 'registry' | 'instructions' | 'thoughts'
>;

const MAX_TOOL_TURNS = 6;

export async function runAssistant(c: AssistantDeps, input: { message: string; history?: ChatTurn[] }): Promise<AssistantResult> {
  const message = input.message.trim();
  if (!isGeminiConfigured()) {
    return {
      reply: '⚠️ A IA não está configurada: defina GEMINI_API_KEY no backend/.env e reinicie o servidor.',
      toolCalls: [],
    };
  }

  const toolCalls: AssistantResult['toolCalls'] = [];
  const tools = buildAiToolSpecs(c).map((spec) =>
    ai.dynamicTool(
      { name: spec.name, description: spec.description, inputJsonSchema: spec.inputSchema as never },
      async (args: unknown) => {
        const safeArgs = (args && typeof args === 'object' ? args : {}) as Record<string, unknown>;
        let result: AiToolResult;
        try {
          result = await spec.run(safeArgs);
        } catch (err) {
          result = { success: false, message: `Falha ao executar ${spec.name}: ${(err as Error).message}` };
        }
        toolCalls.push({ name: spec.name, args: safeArgs, result });
        return result;
      }
    )
  );

  const system = buildSystemPrompt(c, c.instructions.activePrompt());
  const messages: MessageData[] = (input.history ?? []).slice(-10).map((t) => ({
    role: t.role === 'assistant' ? 'model' : 'user',
    content: [{ text: t.text }],
  }));
  messages.push({ role: 'user', content: [{ text: message }] });

  const errors: string[] = [];
  for (const model of getAvailableModelChain()) {
    toolCalls.length = 0;
    try {
      const response = await ai.generate({ model: `googleai/${model}`, system, messages, tools, maxTurns: MAX_TOOL_TURNS });
      clearModelCooldown(model);
      const reply = response.text?.trim() || (toolCalls.length ? toolCalls.map((t) => t.result.message).join('\n') : 'Pronto.');
      c.thoughts.add({
        category: toolCalls.length ? 'mcp_execution' : 'user_command',
        severity: toolCalls.some((t) => !t.result.success) ? 'warning' : toolCalls.length ? 'action' : 'info',
        title: `Comando: "${message.slice(0, 60)}"`,
        reasoning: reply.slice(0, 500),
        ...(toolCalls.length ? { actionTaken: toolCalls.map((t) => `${t.name} → ${t.result.success ? 'ok' : 'falhou'}`).join(', ') } : {}),
      });
      return { reply, toolCalls: [...toolCalls], modelUsed: model };
    } catch (err) {
      registerModelFailure(model, err);
      errors.push(`${model}: ${((err as Error)?.message || String(err)).slice(0, 120)}`);
      // Se ferramentas já agiram, não repete as ações em outro modelo.
      if (toolCalls.length) {
        return {
          reply: `Executei: ${toolCalls.map((t) => t.result.message).join(' ')} (a IA falhou ao concluir a resposta).`,
          toolCalls: [...toolCalls],
          modelUsed: model,
        };
      }
    }
  }
  c.thoughts.add({ category: 'system', severity: 'warning', title: 'IA indisponível', reasoning: errors.join('; ').slice(0, 500) });
  return { reply: '⚠️ Não consegui falar com a IA agora (todos os modelos falharam). Tente novamente em instantes.', toolCalls: [] };
}
