export interface AgentPetConfig {
  /** Enable or disable the desktop pet plugin. Default: true */
  enabled?: boolean;
  /** Show the floating thought/tool speech bubble above the Cyber Cat. Default: true */
  showBubble?: boolean;
  /** Keep the Cyber Cat floating above other windows. Default: true */
  alwaysOnTop?: boolean;
  /** Visual scale multiplier (0.75 - 1.5). Default: 1.0 */
  scale?: number;
  /** Milliseconds of inactivity before the Cyber Cat curls up to sleep. Default: 45000 */
  sleepAfterMs?: number;
  /** Milliseconds to hold the celebration animation after turn/end. Default: 4000 */
  doneDurationMs?: number;
  /** Milliseconds to hold the startled error animation. Default: 5000 */
  errorDurationMs?: number;
  /** Throttle interval in ms for streaming reasoning/text deltas. Default: 90 */
  streamThrottleMs?: number;
  /** Optional Unix socket path exposed by the macOS companion app. */
  socketPath?: string;
}

export const name: 'agent-pet';

export function apply(ctx: unknown, config?: AgentPetConfig): {
  bridge: unknown;
  machine: unknown;
} | void;
