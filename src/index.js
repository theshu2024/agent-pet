import {
  AgentStateHubServer,
  AgentStateRegistry,
  DEFAULT_HUB_HOST,
  DEFAULT_HUB_PORT,
  fromDshApprovalAsked,
  fromDshApprovalDecided,
  fromDshAssistantStream,
  fromDshError,
  fromDshSessionEvent,
  fromDshToolResult,
  postSignal,
} from '../packages/agent-state/src/index.js';
import {
  DEFAULT_PET_CAPTIONS,
  DesktopPetBridge,
  PetConsumer,
} from '../packages/pet-consumer/src/index.js';

export const name = 'agent-pet';

/**
 * DeepSeek Harness (Cordis) plugin entry point.
 *
 * Composes `@agent-pet/agent-state` (DSH provider + canonical AgentStateRegistry +
 * one-to-many SSE/HTTP Hub) with `@agent-pet/pet-consumer` (Cozy Desk Kitten renderer).
 *
 * - If port `47291` is free: hosts the local Hub so other agents (Codex, WorkBuddy,
 *   豆包工作, Claude Code, Cursor) and other consumers (`agent-pet stream`, notifications,
 *   menu bar widgets) can connect simultaneously!
 * - If another Hub is already running: forwards canonical DSH signals as a client so DSH
 *   joins the existing multi-pet studio formation without opening a second window!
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

  const registry = new AgentStateRegistry({
    secondaryIdleEvictMs: config.secondaryIdleEvictMs ?? 120_000,
    staleBusyTimeoutMs: config.staleBusyTimeoutMs ?? 90_000,
    machineOptions: {
      minDwellMs: config.minDwellMs ?? 1500,
      toolReturnGraceMs: config.toolReturnGraceMs ?? 480,
      completedDurationMs: config.doneDurationMs ?? 3800,
      errorDurationMs: config.errorDurationMs ?? 4200,
    },
  });

  const consumer = new PetConsumer({
    showBubble: config.showBubble ?? true,
    alwaysShowBadge: config.alwaysShowBadge ?? true,
    alwaysOnTop: config.alwaysOnTop ?? true,
    scale: config.scale ?? 1.0,
    maxVisiblePets: config.maxVisiblePets ?? 6,
    sleepAfterMs: config.sleepAfterMs ?? 45_000,
    captions: config.captions,
    logger,
    onInteraction: (evt) => {
      if (evt?.kind === 'petted') {
        logger.debug?.('[agent-pet] Desk Kitty was petted!');
        try {
          ctx.emit?.('agent-pet/petted', evt);
        } catch {
          // ignore
        }
      }
    },
  });

  registry.ensureAgent('deepseek-harness', { sticky: true });
  consumer.attachRegistry(registry);

  let hubServer = null;
  let remoteHubMode = false;

  const startLocalConsumer = () => {
    const started = consumer.start();
    if (started) {
      logger.info?.(`[agent-pet] Desk Kitty is awake (${process.platform})!`);
    }
  };

  if (enableHub) {
    hubServer = new AgentStateHubServer(registry, {
      host: hubHost,
      port: hubPort,
      onCommand: (cmd) => {
        if (cmd?.kind === 'pet') consumer.pet();
      },
    });

    hubServer.start().then((res) => {
      if (res.ok) {
        logger.info?.(
          `[agent-pet] @agent-pet/agent-state Hub listening on http://${hubHost}:${res.port} (SSE: /v1/stream)`,
        );
        startLocalConsumer();
      } else if (res.code === 'EADDRINUSE') {
        remoteHubMode = true;
        hubServer = null;
        logger.info?.(
          `[agent-pet] Joined existing @agent-pet/agent-state Hub on http://${hubHost}:${hubPort}`,
        );
        postSignal({ agentId: 'deepseek-harness', event: 'idle' }, { host: hubHost, port: hubPort });
      } else {
        logger.debug?.(`[agent-pet] Hub listen skipped (${res.reason}); running local consumer only.`);
        hubServer = null;
        startLocalConsumer();
      }
    });
  } else {
    startLocalConsumer();
  }

  const dispatchSignal = (signal) => {
    if (!signal) return;
    if (remoteHubMode) {
      postSignal(signal, { host: hubHost, port: hubPort });
      return;
    }
    registry.ingest(signal);
  };

  const safeOn = (eventName, listener) => {
    if (typeof ctx?.on !== 'function') return;
    try {
      ctx.on(eventName, listener);
    } catch (err) {
      logger.debug?.(`[agent-pet] Could not bind ${eventName}: ${err?.message ?? err}`);
    }
  };

  // Bind DeepSeek Harness Cordis events via the DSH Provider translator
  safeOn('agent/assistant-stream', (payload) => {
    dispatchSignal(fromDshAssistantStream(payload));
  });

  safeOn('session/event', (firstArg, secondArg) => {
    dispatchSignal(fromDshSessionEvent(secondArg ?? firstArg));
  });

  safeOn('approval/asked', (payload) => {
    dispatchSignal(fromDshApprovalAsked(payload));
  });

  safeOn('approval/decided', (payload) => {
    dispatchSignal(fromDshApprovalDecided(payload));
  });

  safeOn('tools/result', (exec, result) => {
    dispatchSignal(fromDshToolResult(exec, result));
  });

  safeOn('agent/request-error', () => {
    dispatchSignal(fromDshError());
  });

  safeOn('agent-loop/config-start-failed', () => {
    dispatchSignal(fromDshError());
  });

  safeOn('dispose', () => {
    if (remoteHubMode) {
      postSignal({ agentId: 'deepseek-harness', event: 'disconnect' }, { host: hubHost, port: hubPort });
    }
    hubServer?.stop();
    consumer.dispose();
    registry.dispose();
  });

  return {
    registry,
    consumer,
    bridge: consumer.bridge,
  };
}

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

export {
  AgentStateRegistry,
  AgentStateHubServer,
  PetConsumer,
  DesktopPetBridge,
  DEFAULT_PET_CAPTIONS,
};
export default { name, apply };
