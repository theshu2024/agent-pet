import type { AgentSnapshot, CanonicalAgentState } from '../../agent-state/src/index.js';

export type PetAction =
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'waiting_approval'
  | 'reading'
  | 'searching'
  | 'coding'
  | 'running_cmd'
  | 'delegating'
  | 'using_tool'
  | 'responding'
  | 'done'
  | 'error'
  | 'sleeping';

export const DEFAULT_PET_CAPTIONS: Record<PetAction, string> = {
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

export interface FormationSlot {
  x: number;
  y: number;
}

export interface FormationLayout {
  scale: number;
  slots: FormationSlot[];
}

export function computeFormation(count: number): FormationLayout {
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
      return {
        scale: 0.60,
        slots: [
          { x: 0, y: -40 },
          { x: -48, y: 34 },
          { x: 48, y: 34 },
        ],
      };
    case 4:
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

export function mapCanonicalToPetAction(
  agent: Pick<CanonicalAgentState, 'phase' | 'activity'> & { since?: number },
  options: { sleepAfterMs?: number; now?: number } = {},
): PetAction {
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

export interface PetRosterSlot {
  id: string;
  source: string;
  label: string;
  badge: string;
  colorHex: string;
  state: PetAction;
  caption: string;
  slotX: number;
  slotY: number;
}

export interface PetRosterMessage {
  kind: 'roster';
  formationScale: number;
  totalAgents: number;
  pets: PetRosterSlot[];
  timestamp: number;
}

export interface RosterProjectionOptions {
  maxVisiblePets?: number;
  sleepAfterMs?: number;
  captions?: Partial<Record<PetAction, string>>;
  now?: number;
}

export function snapshotToPetRoster(
  snapshot: AgentSnapshot,
  options: RosterProjectionOptions = {},
): PetRosterMessage {
  const maxVisiblePets = options.maxVisiblePets ?? 6;
  const captions: Record<PetAction, string> = {
    ...DEFAULT_PET_CAPTIONS,
    ...(options.captions ?? {}),
  };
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

  const pets: PetRosterSlot[] = visible.map((agent, idx) => {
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
