export type {
  AgentPhase,
  AgentActivity,
  AgentCapabilities,
  CanonicalAgentState,
  AgentSnapshot,
} from '../packages/agent-state/src/index.d.ts';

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

export interface AgentPetConfig {
  enabled?: boolean;
  showBubble?: boolean;
  alwaysShowBadge?: boolean;
  alwaysOnTop?: boolean;
  scale?: number;
  enableHub?: boolean;
  hubHost?: string;
  hubPort?: number;
  maxVisiblePets?: number;
  minDwellMs?: number;
  toolReturnGraceMs?: number;
  sleepAfterMs?: number;
  doneDurationMs?: number;
  errorDurationMs?: number;
  captions?: Partial<Record<PetAction, string>>;
}

export const name: 'agent-pet';
export const DEFAULT_PET_CAPTIONS: Record<PetAction, string>;

export function apply(ctx: unknown, config?: AgentPetConfig): {
  registry: unknown;
  consumer: unknown;
  bridge: unknown;
} | void;
