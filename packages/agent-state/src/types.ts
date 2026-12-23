/**
 * Canonical Agent State Model (CASM v1) — 100% UI-agnostic.
 */

export const PROTOCOL_VERSION = 1;
export const DEFAULT_HUB_HOST = '127.0.0.1';
export const DEFAULT_HUB_PORT = 47291;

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

export interface AgentProviderMeta {
  id: string;
  displayName: string;
  shortBadge: string;
  brandColor: string;
  capabilities: AgentCapabilities;
}

export interface AgentStateRecord {
  phase: AgentPhase;
  activity: AgentActivity;
  activeTools: number;
  pendingApprovals: number;
  turn: number;
  step: number;
  since: number;
}

export interface CanonicalAgentState extends AgentStateRecord {
  agentId: string;
  displayName: string;
  shortBadge: string;
  brandColor: string;
  capabilities: AgentCapabilities;
  lastSignalAt: number;
}

export interface AgentSnapshot {
  v: number;
  kind: 'snapshot';
  primaryAgentId: string | null;
  agents: CanonicalAgentState[];
  timestamp: number;
}

export interface RawAgentSignal {
  v?: number;
  agentId?: string;
  source?: string;
  displayName?: string;
  label?: string;
  shortBadge?: string;
  badge?: string;
  brandColor?: string;
  colorHex?: string;
  sessionId?: string;
  event?: string;
  type?: string;
  activity?: AgentActivity | string;
  toolName?: string;
  name?: string;
  callId?: string;
  approvalId?: string;
  id?: string;
  outcome?: string;
  isError?: boolean;
  turn?: number;
  step?: number;
  leaseMs?: number;
  ts?: number;
}

export const KNOWN_PROVIDERS: Record<string, AgentProviderMeta> = {
  'deepseek-harness': {
    id: 'deepseek-harness',
    displayName: 'DeepSeek Harness',
    shortBadge: 'DS',
    brandColor: '#3B82F6',
    capabilities: { thinking: true, toolGranularity: true, approval: true, subagent: true },
  },
  workbuddy: {
    id: 'workbuddy',
    displayName: 'WorkBuddy',
    shortBadge: 'WB',
    brandColor: '#8B5CF6',
    capabilities: { thinking: false, toolGranularity: true, approval: true, subagent: true },
  },
  'doubao-work': {
    id: 'doubao-work',
    displayName: '豆包工作',
    shortBadge: '豆包',
    brandColor: '#0EA5E9',
    capabilities: { thinking: true, toolGranularity: false, approval: true, subagent: false },
  },
  codex: {
    id: 'codex',
    displayName: 'Codex',
    shortBadge: 'CX',
    brandColor: '#10B981',
    capabilities: { thinking: true, toolGranularity: true, approval: true, subagent: true },
  },
  'claude-code': {
    id: 'claude-code',
    displayName: 'Claude Code',
    shortBadge: 'CC',
    brandColor: '#F97316',
    capabilities: { thinking: false, toolGranularity: true, approval: true, subagent: true },
  },
  cursor: {
    id: 'cursor',
    displayName: 'Cursor',
    shortBadge: 'CU',
    brandColor: '#6366F1',
    capabilities: { thinking: false, toolGranularity: true, approval: false, subagent: false },
  },
  opencode: {
    id: 'opencode',
    displayName: 'OpenCode',
    shortBadge: 'OC',
    brandColor: '#EC4899',
    capabilities: { thinking: true, toolGranularity: true, approval: true, subagent: true },
  },
};

const FALLBACK_COLORS = ['#F59E0B', '#3B82F6', '#10B981', '#8B5CF6', '#EC4899', '#14B8A6'];

export function resolveProviderMeta(
  agentId: string,
  overrides: Partial<Pick<AgentProviderMeta, 'displayName' | 'shortBadge' | 'brandColor'>> = {},
): AgentProviderMeta {
  const id = String(agentId || 'deepseek-harness')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-');

  const known = KNOWN_PROVIDERS[id];
  if (known) {
    return {
      id: known.id,
      displayName: overrides.displayName || known.displayName,
      shortBadge: overrides.shortBadge || known.shortBadge,
      brandColor: overrides.brandColor || known.brandColor,
      capabilities: { ...known.capabilities },
    };
  }

  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return {
    id,
    displayName: overrides.displayName || agentId || 'Agent',
    shortBadge: overrides.shortBadge || id.slice(0, 2).toUpperCase() || 'AI',
    brandColor: overrides.brandColor || FALLBACK_COLORS[hash % FALLBACK_COLORS.length],
    capabilities: { thinking: true, toolGranularity: true, approval: true, subagent: false },
  };
}
