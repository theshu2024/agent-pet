export type AgentPhase =
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'working'
  | 'waiting_user'
  | 'responding'
  | 'completed'
  | 'error'
  | 'offline';

export type AgentActivity =
  | 'reading'
  | 'searching'
  | 'editing'
  | 'running_cmd'
  | 'delegating'
  | 'calling_tool'
  | 'approval_required'
  | 'question_asked'
  | 'tool_error'
  | 'model_error'
  | null;

export interface AgentCapabilities {
  thinking: boolean;
  toolGranularity: boolean;
  approval: boolean;
  subagent: boolean;
}

export interface CanonicalAgentState {
  agentId: string;
  displayName: string;
  shortBadge: string;
  brandColor: string;
  capabilities: AgentCapabilities;
  phase: AgentPhase;
  activity: AgentActivity;
  activeTools: number;
  pendingApprovals: number;
  turn: number;
  step: number;
  since: number;
  lastSignalAt: number;
}

export interface AgentSnapshot {
  v: number;
  kind: 'snapshot';
  primaryAgentId: string | null;
  agents: CanonicalAgentState[];
  timestamp: number;
}

export const PROTOCOL_VERSION: number;
export const DEFAULT_HUB_HOST: string;
export const DEFAULT_HUB_PORT: number;

export function resolveProviderMeta(agentId: string, overrides?: Partial<CanonicalAgentState>): {
  id: string;
  displayName: string;
  shortBadge: string;
  brandColor: string;
  capabilities: AgentCapabilities;
};

export function classifyToolActivity(toolName: string): {
  phase: 'waiting_user' | 'working';
  activity: Exclude<AgentActivity, null>;
};

export class AgentStateMachine {
  constructor(onChange: (state: unknown) => void, options?: Record<string, unknown>);
  getState(): unknown;
  applySignal(signal: Record<string, unknown>): void;
  dispose(): void;
}

export class AgentStateRegistry {
  constructor(options?: Record<string, unknown>);
  subscribe(listener: (snapshot: AgentSnapshot) => void, opts?: { emitInitial?: boolean }): () => void;
  ensureAgent(agentId: string, meta?: Record<string, unknown>): unknown;
  removeAgent(agentId: string): void;
  ingest(signal: Record<string, unknown>): void;
  getSnapshot(): AgentSnapshot;
  broadcast(): void;
  dispose(): void;
}

export class AgentStateHubServer {
  constructor(registry: AgentStateRegistry, options?: { host?: string; port?: number; onCommand?: (cmd: unknown) => void });
  start(): Promise<{ ok: boolean; port?: number; code?: string; reason?: string }>;
  stop(): Promise<void>;
}

export class AgentStateClient {
  constructor(options?: { host?: string; port?: number; reconnectMs?: number });
  onSnapshot(listener: (snapshot: AgentSnapshot) => void): () => void;
  onCommand(listener: (cmd: unknown) => void): () => void;
  connect(): this;
  close(): void;
}

export function probeHub(options?: { host?: string; port?: number; timeoutMs?: number }): Promise<{
  running: boolean;
  port: number;
  activeAgents?: number;
}>;
export function postSignal(signal: Record<string, unknown>, options?: { host?: string; port?: number; timeoutMs?: number }): Promise<boolean>;
export function translateHookToSignal(source: string, payload?: unknown, hints?: { eventHint?: string; toolHint?: string }): Record<string, unknown> | null;
export function detectInstalledProviders(home?: string): unknown[];
export function installProviderHooks(agentId: string, options?: { home?: string; cliPath?: string }): { ok: boolean; configPath?: string; provider?: string; reason?: string };
export function uninstallProviderHooks(agentId: string, options?: { home?: string }): { ok: boolean; configPath?: string; removed?: number; reason?: string };
