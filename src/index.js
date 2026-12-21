import { DesktopPetBridge } from './bridge.js';
import { DEFAULT_CAPTIONS, PetStateMachine } from './state-machine.js';

export const name = 'agent-pet';

/**
 * DeepSeek Harness (Cordis) plugin entry point.
 *
 * Abstracts live assistant streaming frames (`agent/assistant-stream`),
 * durable session lifecycle events (`session/event`, including `approval/asked`
 * and `approval/decided`), tool results (`tools/result`), and errors into
 * smoothly paced Cyber Cat actions with curated short captions.
 *
 * @param {any} ctx Cordis Context
 * @param {import('./index.d.ts').AgentPetConfig} [config]
 */
export function apply(ctx, config = {}) {
  if (config.enabled === false) return;

  const logger = resolveLogger(ctx);

  const bridge = new DesktopPetBridge({
    showBubble: config.showBubble ?? true,
    alwaysOnTop: config.alwaysOnTop ?? true,
    scale: config.scale ?? 1.0,
    socketPath: config.socketPath,
    logger,
    onInteraction: (evt) => {
      if (evt?.kind === 'petted') {
        logger.debug?.('[agent-pet] Cyber Cat was petted!');
        try {
          ctx.emit?.('agent-pet/petted', evt);
        } catch {
          // ignore if host context doesn't expose emit
        }
      }
    },
  });

  const machine = new PetStateMachine(
    (msg) => {
      bridge.send(msg);
    },
    {
      minDwellMs: config.minDwellMs ?? 1500,
      toolReturnGraceMs: config.toolReturnGraceMs ?? 480,
      doneDurationMs: config.doneDurationMs ?? 3800,
      errorDurationMs: config.errorDurationMs ?? 4200,
      sleepAfterMs: config.sleepAfterMs ?? 45000,
      captions: config.captions,
    },
  );

  // Start the macOS desktop pet helper (gracefully skips on non-macOS)
  const started = bridge.start();
  if (started) {
    logger.info?.('[agent-pet] Cyber Cat desktop pet is awake on macOS!');
  }

  /**
   * Register a Cordis event listener safely so missing/renamed events never break boot.
   * @param {string} eventName
   * @param {(...args: any[]) => void} listener
   */
  const safeOn = (eventName, listener) => {
    if (typeof ctx?.on !== 'function') return;
    try {
      ctx.on(eventName, listener);
    } catch (err) {
      logger.debug?.(`[agent-pet] Could not bind ${eventName}: ${err?.message ?? err}`);
    }
  };

  // 1. Live streaming frames -> abstract action transitions
  safeOn('agent/assistant-stream', (payload) => {
    machine.handleAssistantStream(payload);
  });

  // 2. Durable session events (turn/*, step/*, tool/call, tool/result, approval/asked, approval/decided)
  safeOn('session/event', (firstArg, secondArg) => {
    const event = secondArg ?? firstArg;
    machine.handleSessionEvent(event);
  });

  // 3. Direct approval audit channels (defensive compatibility if emitted on top-level bus)
  safeOn('approval/asked', (payload) => {
    machine.handleApprovalAsked(payload);
  });

  safeOn('approval/decided', (payload) => {
    machine.handleApprovalDecided(payload);
  });

  // 4. Tool execution results
  safeOn('tools/result', (exec, result) => {
    machine.handleToolResult(exec, result);
  });

  // 5. Request & agent-loop error telemetry
  safeOn('agent/request-error', (payload) => {
    machine.handleError(payload?.error ?? payload);
  });

  safeOn('agent-loop/config-start-failed', (payload) => {
    machine.handleError(payload?.error ?? payload);
  });

  // 6. Clean teardown when Cordis unloads or reloads the plugin
  safeOn('dispose', () => {
    machine.dispose();
    bridge.dispose();
  });

  return {
    bridge,
    machine,
  };
}

/**
 * @param {any} ctx
 */
function resolveLogger(ctx) {
  if (typeof ctx?.logger === 'function') {
    try {
      return ctx.logger('agent-pet');
    } catch {
      return console;
    }
  }
  if (ctx?.logger && typeof ctx.logger === 'object') {
    return ctx.logger;
  }
  return console;
}

export { DEFAULT_CAPTIONS, PetStateMachine, DesktopPetBridge };
export default { name, apply };
