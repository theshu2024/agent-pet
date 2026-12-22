/**
 * Pure Consumer mapping: Canonical Agent State (phase + activity) -> Cozy Desk Kitten
 * animations, curated short captions, and tight multi-pet studio formations.
 */

export const DEFAULT_PET_CAPTIONS = {
  idle: '',
  listening: '收到指令！',
  thinking: '烧脑思考中...',
  waiting_approval: '等你授权哦~',
  reading: '翻阅资料中...',
  searching: '查找线索中...',
  coding: '疯狂敲代码中...',
  running_cmd: '执行命令中...',
  delegating: '派小帮手去了~',
  using_tool: '动手处理中...',
  responding: '整理回复中...',
  done: '搞定啦！',
  error: '哎呀，卡壳了！',
  sleeping: '',
};

/**
 * Compute tightly grouped same-anchor multi-pet formation layout.
 * @param {number} count
 * @returns {{ scale: number, slots: Array<{ x: number, y: number }> }}
 */
export function computeFormation(count) {
  const n = Math.max(1, Math.min(6, Math.floor(count || 1)));

  switch (n) {
    case 1:
      return { scale: 1.0, slots: [{ x: 0, y: 4 }] };
    case 2:
      return {
        scale: 0.72,
        slots: [
          { x: -49, y: 12 },
          { x: 49, y: 12 },
        ],
      };
    case 3:
      // Compact 品字型: 1 top center + 2 tucked below
      return {
        scale: 0.60,
        slots: [
          { x: 0, y: -40 },
          { x: -48, y: 34 },
          { x: 48, y: 34 },
        ],
      };
    case 4:
      // Compact 田字型: 2x2 studio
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

/**
 * Translate a single canonical agent state into a Cozy Desk Kitten action.
 * @param {any} agent CanonicalAgentState from `@agent-pet/agent-state`
 * @param {{ sleepAfterMs?: number, now?: number }} [options]
 */
export function mapCanonicalToPetAction(agent, options = {}) {
  const sleepAfterMs = options.sleepAfterMs ?? 45_000;
  const now = options.now ?? Date.now();
  const phase = agent?.phase ?? 'idle';
  const activity = agent?.activity ?? null;

  switch (phase) {
    case 'listening':
      return 'listening';
    case 'thinking':
      return 'thinking';
    case 'waiting_user':
      return 'waiting_approval';
    case 'working':
      switch (activity) {
        case 'reading':
          return 'reading';
        case 'searching':
          return 'searching';
        case 'editing':
          return 'coding';
        case 'running_cmd':
          return 'running_cmd';
        case 'delegating':
          return 'delegating';
        default:
          return 'using_tool';
      }
    case 'responding':
      return 'responding';
    case 'completed':
      return 'done';
    case 'error':
      return 'error';
    case 'offline':
      return 'sleeping';
    case 'idle':
    default: {
      if (sleepAfterMs > 0 && typeof agent?.since === 'number' && now - agent.since >= sleepAfterMs) {
        return 'sleeping';
      }
      return 'idle';
    }
  }
}

/**
 * Project a UI-agnostic `AgentSnapshot` into the native macOS/Windows renderer `roster` payload.
 * @param {any} snapshot
 * @param {{ maxVisiblePets?: number, sleepAfterMs?: number, captions?: Record<string, string>, now?: number }} [options]
 */
export function snapshotToPetRoster(snapshot, options = {}) {
  const maxVisiblePets = options.maxVisiblePets ?? 6;
  const captions = { ...DEFAULT_PET_CAPTIONS, ...(options.captions ?? {}) };
  const agents = Array.isArray(snapshot?.agents) ? snapshot.agents : [];

  if (agents.length === 0) {
    return {
      kind: 'roster',
      formationScale: 1.0,
      totalAgents: 0,
      pets: [],
      timestamp: snapshot?.timestamp ?? Date.now(),
    };
  }

  const visible = agents.slice(0, maxVisiblePets);
  const formation = computeFormation(visible.length);

  const pets = visible.map((agent, idx) => {
    const action = mapCanonicalToPetAction(agent, options);
    return {
      id: agent.agentId,
      source: agent.agentId,
      label: agent.displayName,
      badge: agent.shortBadge,
      colorHex: agent.brandColor,
      state: action,
      caption: captions[action] ?? '',
      slotX: formation.slots[idx]?.x ?? 0,
      slotY: formation.slots[idx]?.y ?? 4,
    };
  });

  return {
    kind: 'roster',
    formationScale: formation.scale,
    totalAgents: agents.length,
    pets,
    timestamp: snapshot?.timestamp ?? Date.now(),
  };
}
