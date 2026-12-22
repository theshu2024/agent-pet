/**
 * Agent Event Protocol (AEP v1) — Unified, privacy-safe event contract
 * shared across DeepSeek Harness, WorkBuddy, Doubao Work, Codex, Claude Code, Cursor, etc.
 */

export const AEP_VERSION = 1;
export const DEFAULT_HUB_HOST = '127.0.0.1';
export const DEFAULT_HUB_PORT = 47291;

/**
 * Known Agent visual identity profiles (short badge + brand accent color).
 * @type {Record<string, { id: string, label: string, badge: string, colorHex: string }>}
 */
export const AGENT_PROFILES = {
  'deepseek-harness': {
    id: 'deepseek-harness',
    label: 'DeepSeek Harness',
    badge: 'DS',
    colorHex: '#38BDF8',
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

const FALLBACK_COLORS = ['#38BDF8', '#A855F7', '#10B981', '#F59E0B', '#EC4899', '#14B8A6'];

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
 * Compute cohesive same-anchor multi-pet formation layout.
 * - 1 pet:  full size centered
 * - 2 pets: side-by-side duo
 * - 3 pets: 品字型 (1 top center + 2 bottom)
 * - 4 pets: 田字型 (2x2 grid)
 * - 5 pets: 2 top + 3 bottom pyramid
 * - 6 pets: 2x3 tidy grid
 *
 * Coordinates (x, y) are offsets in logical points from the huddle center;
 * `scale` is the uniform pet scale multiplier so all pets fit cleanly in one spot.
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
        slots: [{ x: 0, y: 0 }],
      };
    case 2:
      return {
        scale: 0.72,
        slots: [
          { x: -64, y: 8 },
          { x: 64, y: 8 },
        ],
      };
    case 3:
      // 品字型: 1 on top center, 2 evenly spaced below
      return {
        scale: 0.60,
        slots: [
          { x: 0, y: -56 },
          { x: -62, y: 42 },
          { x: 62, y: 42 },
        ],
      };
    case 4:
      // 田字型: 2x2 grid
      return {
        scale: 0.55,
        slots: [
          { x: -58, y: -52 },
          { x: 58, y: -52 },
          { x: -58, y: 44 },
          { x: 58, y: 44 },
        ],
      };
    case 5:
      // 上2下3 编队
      return {
        scale: 0.48,
        slots: [
          { x: -48, y: -50 },
          { x: 48, y: -50 },
          { x: -78, y: 42 },
          { x: 0, y: 42 },
          { x: 78, y: 42 },
        ],
      };
    default:
      // 6只: 2x3 网格
      return {
        scale: 0.46,
        slots: [
          { x: -78, y: -50 },
          { x: 0, y: -50 },
          { x: 78, y: -50 },
          { x: -78, y: 42 },
          { x: 0, y: 42 },
          { x: 78, y: 42 },
        ],
      };
  }
}
