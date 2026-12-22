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
  /** Enable or disable the desktop pet plugin. Default: true */
  enabled?: boolean;
  /** Show the compact action caption pill above each Cyber Cat. Default: true */
  showBubble?: boolean;
  /** Always show identity badge even when only 1 agent is active. Default: false */
  alwaysShowBadge?: boolean;
  /** Keep the desktop pet floating above other windows. Default: true */
  alwaysOnTop?: boolean;
  /** Visual scale multiplier (0.7 - 1.5). Default: 1.0 */
  scale?: number;
  /** Enable embedded Multi-Agent HTTP Hub (127.0.0.1:47291). Default: true */
  enableHub?: boolean;
  /** Host for local Multi-Agent Hub. Default: '127.0.0.1' */
  hubHost?: string;
  /** Port for local Multi-Agent Hub. Default: 47291 */
  hubPort?: number;
  /** Maximum concurrent pets rendered in the same-position formation. Default: 6 */
  maxVisiblePets?: number;
  /** Minimum dwell time (ms) between normal actions to avoid rapid flickering. Default: 1500 */
  minDwellMs?: number;
  /** Brief hold (ms) after a tool returns before falling back to thinking. Default: 480 */
  toolReturnGraceMs?: number;
  /** Milliseconds of inactivity before the Cyber Cat curls up to sleep. Default: 45000 */
  sleepAfterMs?: number;
  /** Milliseconds to hold the celebration animation after turn/end. Default: 3800 */
  doneDurationMs?: number;
  /** Milliseconds to hold the startled error animation. Default: 4200 */
  errorDurationMs?: number;
  /** Optional custom short captions per abstracted action. */
  captions?: Partial<Record<PetAction, string>>;
}

export const name: 'agent-pet';
export const DEFAULT_CAPTIONS: Record<PetAction, string>;

export function apply(ctx: unknown, config?: AgentPetConfig): {
  bridge: unknown;
  registry: unknown;
  machine: unknown;
} | void;
