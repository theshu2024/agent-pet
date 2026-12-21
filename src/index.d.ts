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
  /** Show the compact action caption pill above the Cyber Cat. Default: true */
  showBubble?: boolean;
  /** Keep the Cyber Cat floating above other windows. Default: true */
  alwaysOnTop?: boolean;
  /** Visual scale multiplier (0.7 - 1.5). Default: 1.0 */
  scale?: number;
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
  /** Optional Unix socket path exposed by the macOS companion app. */
  socketPath?: string;
}

export const name: 'agent-pet';
export const DEFAULT_CAPTIONS: Record<PetAction, string>;

export function apply(ctx: unknown, config?: AgentPetConfig): {
  bridge: unknown;
  machine: unknown;
} | void;
