/**
 * Agent Event Protocol (AEP v1) — Unified, privacy-safe event contract
 * shared across DeepSeek Harness, WorkBuddy, Doubao Work, Codex, Claude Code, Cursor, etc.
 */

export const AEP_VERSION = 1;
export const DEFAULT_HUB_HOST = '127.0.0.1';
export const DEFAULT_HUB_PORT = 47291;

/**
 * Known Agent visual identity profiles (short badge + warm ribbon/brand accent).
 * @type {Record<string, { id: string, label: string, badge: string, colorHex: string }>}
 */
export const AGENT_PROFILES = {
  'deepseek-harness': {
    id: 'deepseek-harness',
    label: 'DeepSeek Harness',
    badge: 'DS',
    colorHex: '#3B82F6',
  },
  workbuddy: {
    id: 'workbuddy',
    label: 'WorkBuddy',
    badge: 'WB',
    colorHex: '#8B5CF6',
  },
  'doubao-work': {
    id: 'doubao-work',
    label: '豆包工作',
    badge: '豆包',
    colorHex: '#0EA5E9',
  },
  codex: {
    id: 'codex',
    label: 'Codex',
    badge: 'CX',
    colorHex: '#10B981',
  },
  'claude-code': {
    id: 'claude-code',
    label: 'Claude Code',
    badge: 'CC',
    colorHex: '#F97316',
  },
  cursor: {
    id: 'cursor',
    label: 'Cursor',
    badge: 'CU',
    colorHex: '#6366F1',
  },
  opencode: {
    id: 'opencode',
    label: 'OpenCode',
    badge: 'OC',
    colorHex: '#EC4899',
  },
};

const FALLBACK_COLORS = ['#F59E0B', '#3B82F6', '#10B981', '#8B5CF6', '#EC4899', '#14B8A6'];

/**
 * Normalize an arbitrary source name into a canonical Agent profile.
 * @param {string} source
 * @param {{ badge?: string, label?: string, colorHex?: string }} [overrides]
 */
export function resolveAgentProfile(source, overrides = {}) {
  const key = String(source || 'deepseek-harness')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-');

  const known = AGENT_PROFILES[key];
  if (known) {
    return {
      id: known.id,
      label: overrides.label || known.label,
      badge: overrides.badge || known.badge,
      colorHex: overrides.colorHex || known.colorHex,
    };
  }

  let hash = 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  const badge = overrides.badge || key.slice(0, 2).toUpperCase() || 'AI';
  return {
    id: key,
    label: overrides.label || source || 'Agent',
    badge,
    colorHex: overrides.colorHex || FALLBACK_COLORS[hash % FALLBACK_COLORS.length],
  };
}

/**
 * Compute cohesive, tightly grouped same-anchor multi-pet formation layout.
 * Pets share a unified studio mat so they read as ONE cohesive scene, never scattered.
 *
 * - 1 pet:  full size centered (1.0x)
 * - 2 pets: tightly side-by-side desks (0.72x)
 * - 3 pets: compact 品字型 pyramid (0.60x: 1 top center + 2 tucked snugly below)
 * - 4 pets: compact 田字型 2x2 studio (0.54x)
 * - 5 pets: compact 2-top + 3-bottom studio (0.48x)
 * - 6 pets: compact 2x3 studio grid (0.45x)
 *
 * @param {number} count
 * @returns {{ scale: number, slots: Array<{ x: number, y: number }> }}
 */
export function computeFormation(count) {
  const n = Math.max(1, Math.min(6, Math.floor(count || 1)));

  switch (n) {
    case 1:
      return {
        scale: 1.0,
        slots: [{ x: 0, y: 4 }],
      };
    case 2:
      // Tightly side-by-side desks forming one cohesive dual-workstation
      return {
        scale: 0.72,
        slots: [
          { x: -49, y: 12 },
          { x: 49, y: 12 },
        ],
      };
    case 3:
      // Compact 品字型: 1 centered above, 2 tucked right below as one unified triangle
      return {
        scale: 0.60,
        slots: [
          { x: 0, y: -40 },
          { x: -48, y: 34 },
          { x: 48, y: 34 },
        ],
      };
    case 4:
      // Compact 田字型 2x2 studio
      return {
        scale: 0.54,
        slots: [
          { x: -46, y: -38 },
          { x: 46, y: -38 },
          { x: -46, y: 36 },
          { x: 46, y: 36 },
        ],
      };
    case 5:
      // Compact 上2下3 studio
      return {
        scale: 0.48,
        slots: [
          { x: -38, y: -38 },
          { x: 38, y: -38 },
          { x: -64, y: 36 },
          { x: 0, y: 36 },
          { x: 64, y: 36 },
        ],
      };
    default:
      // Compact 2x3 studio
      return {
        scale: 0.45,
        slots: [
          { x: -64, y: -38 },
          { x: 0, y: -38 },
          { x: 64, y: -38 },
          { x: -64, y: 36 },
          { x: 0, y: 36 },
          { x: 64, y: 36 },
        ],
      };
  }
}
