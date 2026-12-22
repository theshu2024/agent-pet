/**
 * Canonical Agent State Model (CASM v1) — 100% UI-agnostic.
 * Any downstream consumer (desktop pets, notification daemons, menu bar widgets,
 * hardware status lights, analytics dashboards) builds purely on these phases & activities.
 */

export const PROTOCOL_VERSION = 1;
export const DEFAULT_HUB_HOST = '127.0.0.1';
export const DEFAULT_HUB_PORT = 47291;

/**
 * Top-level canonical lifecycle phases (9 clean states).
 * @typedef {
 *   | 'idle'
 *   | 'listening'
 *   | 'thinking'
 *   | 'working'
 *   | 'waiting_user'
 *   | 'responding'
 *   | 'completed'
 *   | 'error'
 *   | 'offline'
 * } AgentPhase
 */

/**
 * Optional granular activity within `working`, `waiting_user`, or `error`.
 * @typedef {
 *   | 'reading'
 *   | 'searching'
 *   | 'editing'
 *   | 'running_cmd'
 *   | 'delegating'
 *   | 'calling_tool'
 *   | 'approval_required'
 *   | 'question_asked'
 *   | 'tool_error'
 *   | 'model_error'
 *   | null
 * } AgentActivity
 */

/**
 * Built-in known Agent provider metadata & capability declarations.
 */
export const KNOWN_PROVIDERS = {
  'deepseek-harness': {
    id: 'deepseek-harness',
    displayName: 'DeepSeek Harness',
    shortBadge: 'DS',
    brandColor: '#3B82F6',
    capabilities: {
      thinking: true,
      toolGranularity: true,
      approval: true,
      subagent: true,
    },
  },
  workbuddy: {
    id: 'workbuddy',
    displayName: 'WorkBuddy',
    shortBadge: 'WB',
    brandColor: '#8B5CF6',
    capabilities: {
      thinking: false,
      toolGranularity: true,
      approval: true,
      subagent: false,
    },
  },
  'doubao-work': {
    id: 'doubao-work',
    displayName: '豆包工作',
    shortBadge: '豆包',
    brandColor: '#0EA5E9',
    capabilities: {
      thinking: true,
      toolGranularity: false,
      approval: true,
      subagent: false,
    },
  },
  codex: {
    id: 'codex',
    displayName: 'Codex',
    shortBadge: 'CX',
    brandColor: '#10B981',
    capabilities: {
      thinking: true,
      toolGranularity: true,
      approval: true,
      subagent: true,
    },
  },
  'claude-code': {
    id: 'claude-code',
    displayName: 'Claude Code',
    shortBadge: 'CC',
    brandColor: '#F97316',
    capabilities: {
      thinking: false,
      toolGranularity: true,
      approval: true,
      subagent: true,
    },
  },
  cursor: {
    id: 'cursor',
    displayName: 'Cursor',
    shortBadge: 'CU',
    brandColor: '#6366F1',
    capabilities: {
      thinking: false,
      toolGranularity: true,
      approval: false,
      subagent: false,
    },
  },
  opencode: {
    id: 'opencode',
    displayName: 'OpenCode',
    shortBadge: 'OC',
    brandColor: '#EC4899',
    capabilities: {
      thinking: true,
      toolGranularity: true,
      approval: true,
      subagent: true,
    },
  },
};

const FALLBACK_COLORS = ['#F59E0B', '#3B82F6', '#10B981', '#8B5CF6', '#EC4899', '#14B8A6'];

/**
 * Resolve canonical metadata for any Agent ID (known or custom).
 * @param {string} agentId
 * @param {{ displayName?: string, shortBadge?: string, brandColor?: string }} [overrides]
 */
export function resolveProviderMeta(agentId, overrides = {}) {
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
    capabilities: {
      thinking: true,
      toolGranularity: true,
      approval: true,
      subagent: false,
    },
  };
}
