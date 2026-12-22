/** Tipos das rotas /api/agentic e /api/chat. */
export interface ThoughtLog {
  id: string;
  timestamp: string;
  category: 'climate' | 'security' | 'anomaly' | 'system' | 'user_command' | 'mcp_execution';
  severity: 'info' | 'warning' | 'critical' | 'action';
  title: string;
  reasoning: string;
  actionTaken?: string;
}

export type AgentMode = 'eco' | 'security' | 'balanced' | 'performance';

export interface AgenticStatus {
  autopilotEnabled: boolean;
  activeMode: AgentMode;
  lastEvaluation: string | null;
  totalActionsTaken: number;
  lastPresenceAt: string | null;
  thoughtLogs: ThoughtLog[];
}

export interface CustomInstruction {
  id: string;
  text: string;
  enabled: boolean;
  createdAt: string;
}

export interface ScheduledTask {
  id: string;
  rawCommand: string;
  actionCommand: string;
  targetTimestamp: number;
  delaySeconds: number;
  status: 'pending' | 'completed' | 'cancelled';
  createdAt: string;
  executedAt?: string;
  source: 'voice' | 'text' | 'agentic';
  remainingSeconds?: number;
}

export interface ReportAgentConfig {
  enabled: boolean;
  intervalSeconds: number;
  lastSentTimestamp: string | null;
  totalReportsSent: number;
}

export interface AiActionItem {
  id: string;
  label: string;
  icon: string;
  tool: string;
  args: Record<string, unknown>;
  severity: 'info' | 'warning' | 'critical' | 'action';
}

export interface AiRecommendation {
  analysis: string;
  suggestion: string;
  severity: 'optimal' | 'info' | 'warning' | 'critical' | 'action';
  timestamp: string;
  actions: AiActionItem[];
  reportConfig: ReportAgentConfig;
}

export interface ChatToolCall {
  name: string;
  args: unknown;
  result: { success: boolean; message: string; data?: unknown };
}

export interface ChatResponse {
  reply: string;
  response: string;
  toolCalls: ChatToolCall[];
  modelUsed?: string;
}
