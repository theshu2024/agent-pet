import { DesktopPetBridge } from './bridge.js';
import { postEventToHub } from './hub-client.js';
import { MultiPetRegistry, PetHubServer } from './multi-pet-hub.js';
import { DEFAULT_HUB_HOST, DEFAULT_HUB_PORT } from './protocol.js';
import { DEFAULT_CAPTIONS, PetStateMachine } from './state-machine.js';

export const name = 'agent-pet';

/**
 * DeepSeek Harness (Cordis) plugin entry point.
 *
 * Hosts an embedded Multi-Agent Hub (`127.0.0.1:47291`) + native macOS/Windows
 * Cyber Cat renderer so DeepSeek Harness works out of the box AND automatically
 * welcomes other agents (Codex, WorkBuddy, 豆包工作, Claude Code, Cursor) into
 * the same desktop huddle formation (品字型 / 田字型).
 *
 * If another agent-pet Hub is already listening on the port, DSH seamlessly runs
 * in Hub-Client mode and joins the existing formation without spawning a duplicate window!
 *
 * @param {any} ctx Cordis Context
 * @param {import('./index.d.ts').AgentPetConfig} [config]
 */
export function apply(ctx, config = {}) {
  if (config.enabled === false) return;

  const logger = resolveLogger(ctx);
  const hubHost = config.hubHost ?? DEFAULT_HUB_HOST;
  const hubPort = config.hubPort ?? Number(process.env.AGENT_PET_PORT || DEFAULT_HUB_PORT);
  const enableHub = config.enableHub !== false;

  const bridge = new DesktopPetBridge({
    showBubble: config.showBubble ?? true,
    alwaysShowBadge: config.alwaysShowBadge ?? false,
    alwaysOnTop: config.alwaysOnTop ?? true,
    scale: config.scale ?? 1.0,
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

  const registry = new MultiPetRegistry((rosterMsg) => bridge.send(rosterMsg), {
    maxVisiblePets: config.maxVisiblePets ?? 6,
    secondaryIdleEvictMs: config.secondaryIdleEvictMs ?? 120_000,
    staleBusyTimeoutMs: config.staleBusyTimeoutMs ?? 90_000,
    machineOptions: {
      minDwellMs: config.minDwellMs ?? 1500,
      toolReturnGraceMs: config.toolReturnGraceMs ?? 480,
      doneDurationMs: config.doneDurationMs ?? 3800,
      errorDurationMs: config.errorDurationMs ?? 4200,
      sleepAfterMs: config.sleepAfterMs ?? 45000,
      captions: config.captions,
    },
  });

  const dshEntry = registry.ensureAgent('deepseek-harness', { sticky: true });
  const machine = dshEntry.machine;

  let hubServer = null;
  let remoteHubMode = false;

  const startLocalRenderer = () => {
    const started = bridge.start();
    if (started) {
      registry.broadcast();
      logger.info?.(`[agent-pet] Cyber Cat is awake (${process.platform})!`);
    }
  };

  if (enableHub) {
    hubServer = new PetHubServer(registry, {
      host: hubHost,
      port: hubPort,
      logger,
      onPetCommand: () => bridge.send({ kind: 'pet' }),
    });

    hubServer.start().then((res) => {
      if (res.ok) {
        logger.info?.(`[agent-pet] Multi-Agent Hub listening on http://${hubHost}:${res.port}`);
        startLocalRenderer();
      } else if (res.code === 'EADDRINUSE') {
        // Another AgentPet Hub is already running — join it as a client!
        remoteHubMode = true;
        hubServer = null;
        logger.info?.(
          `[agent-pet] Joined existing Multi-Agent Hub on http://${hubHost}:${hubPort}`,
        );
        postEventToHub({ source: 'deepseek-harness', event: 'idle' }, { host: hubHost, port: hubPort });
      } else {
        // Fallback cleanly to local-only mode if localhost binding is restricted
        logger.debug?.(`[agent-pet] Hub listen skipped (${res.reason}); running local renderer only.`);
        hubServer = null;
        startLocalRenderer();
      }
    });
  } else {
    startLocalRenderer();
  }

  /**
   * Forward normalized AEP event if running in remote Hub client mode.
   * @param {Record<string, unknown>} evt
   */
  const forwardIfRemote = (evt) => {
    if (!remoteHubMode) return false;
    postEventToHub({ source: 'deepseek-harness', ...evt }, { host: hubHost, port: hubPort });
    return true;
  };

  const safeOn = (eventName, listener) => {
    if (typeof ctx?.on !== 'function') return;
    try {
      ctx.on(eventName, listener);
    } catch (err) {
      logger.debug?.(`[agent-pet] Could not bind ${eventName}: ${err?.message ?? err}`);
    }
  };

  // 1. Live streaming frames
  safeOn('agent/assistant-stream', (payload) => {
    if (remoteHubMode) {
      const frame = payload?.frame ?? payload;
      const chunk = frame?.chunk ?? frame;
      if (chunk?.type === 'reasoning-delta' || chunk?.blockType === 'reasoning') {
        forwardIfRemote({ event: 'thinking' });
      } else if (chunk?.type === 'text-delta' || chunk?.blockType === 'text') {
        forwardIfRemote({ event: 'responding' });
      }
      return;
    }
    machine.handleAssistantStream(payload);
  });

  // 2. Durable session events
  safeOn('session/event', (firstArg, secondArg) => {
    const event = secondArg ?? firstArg;
    if (!event || typeof event !== 'object') return;
    if (remoteHubMode) {
      const data = event.data ?? event;
      switch (event.type) {
        case 'turn/start':
          forwardIfRemote({ event: 'turn_start', turn: data.turn });
          break;
        case 'step/start':
          forwardIfRemote({ event: 'thinking', step: data.step });
          break;
        case 'tool/call':
          forwardIfRemote({ event: 'tool_start', callId: data.callId, toolName: data.name ?? data.toolName });
          break;
        case 'tool/result':
          forwardIfRemote({ event: 'tool_end', callId: data.callId, toolName: data.name ?? data.toolName, isError: Boolean(data.isError ?? data.error) });
          break;
        case 'approval/asked':
          forwardIfRemote({ event: 'approval_requested', approvalId: data.id, toolName: data.toolName, callId: data.callId });
          break;
        case 'approval/decided':
          forwardIfRemote({ event: 'approval_resolved', approvalId: data.id, outcome: data.outcome, toolName: data.toolName });
          break;
        case 'turn/end':
          forwardIfRemote({ event: 'turn_end', outcome: data.reason?.kind ?? data.reason ?? 'completed' });
          break;
        default:
          break;
      }
      return;
    }
    machine.handleSessionEvent(event);
  });

  // 3. Direct approval audit channels
  safeOn('approval/asked', (payload) => {
    if (!forwardIfRemote({ event: 'approval_requested', approvalId: payload?.id, toolName: payload?.toolName, callId: payload?.callId })) {
      machine.handleApprovalAsked(payload);
    }
  });

  safeOn('approval/decided', (payload) => {
    if (!forwardIfRemote({ event: 'approval_resolved', approvalId: payload?.id, outcome: payload?.outcome, toolName: payload?.toolName })) {
      machine.handleApprovalDecided(payload);
    }
  });

  // 4. Tool execution results
  safeOn('tools/result', (exec, result) => {
    if (result?.isError && !forwardIfRemote({ event: 'error' })) {
      machine.handleToolResult(exec, result);
    }
  });

  // 5. Request & agent-loop error telemetry
  safeOn('agent/request-error', (payload) => {
    if (!forwardIfRemote({ event: 'error' })) {
      machine.handleError(payload?.error ?? payload);
    }
  });

  safeOn('agent-loop/config-start-failed', (payload) => {
    if (!forwardIfRemote({ event: 'error' })) {
      machine.handleError(payload?.error ?? payload);
    }
  });

  // 6. Clean teardown
  safeOn('dispose', () => {
    if (remoteHubMode) {
      postEventToHub({ source: 'deepseek-harness', event: 'disconnect' }, { host: hubHost, port: hubPort });
    }
    hubServer?.stop();
    registry.dispose();
    bridge.dispose();
  });

  return {
    bridge,
    registry,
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

export { DEFAULT_CAPTIONS, PetStateMachine, DesktopPetBridge, MultiPetRegistry, PetHubServer };
export default { name, apply };
