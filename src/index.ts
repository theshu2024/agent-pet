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
  type AgentActivity,
  type AgentCapabilities,
  type AgentPhase,
  type AgentSnapshot,
  type CanonicalAgentState,
  type RawAgentSignal,
} from '../packages/agent-state/src/index.js';
import {
  DEFAULT_PET_CAPTIONS,
  DesktopPetBridge,
  PetConsumer,
  type LoggerLike,
  type PetAction,
} from '../packages/pet-consumer/src/index.js';

export const name = 'agent-pet' as const;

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
  secondaryIdleEvictMs?: number;
  staleBusyTimeoutMs?: number;
  minDwellMs?: number;
  toolReturnGraceMs?: number;
  sleepAfterMs?: number;
  doneDurationMs?: number;
  errorDurationMs?: number;
  captions?: Partial<Record<PetAction, string>>;
}

interface CordisContextLike {
  on?: (event: string, listener: (...args: unknown[]) => void) => void;
  emit?: (event: string, ...args: unknown[]) => void;
  logger?: LoggerLike | ((name: string) => LoggerLike);
}

export function apply(
  ctx: CordisContextLike,
  config: AgentPetConfig = {},
): { registry: AgentStateRegistry; consumer: PetConsumer; bridge: DesktopPetBridge } | void {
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

  let hubServer: AgentStateHubServer | null = null;
  let remoteHubMode = false;

  const startLocalConsumer = (): void => {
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

    void hubServer.start().then((res) => {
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
        void postSignal({ agentId: 'deepseek-harness', event: 'idle' }, { host: hubHost, port: hubPort });
      } else {
        logger.debug?.(`[agent-pet] Hub listen skipped (${res.reason}); running local consumer only.`);
        hubServer = null;
        startLocalConsumer();
      }
    });
  } else {
    startLocalConsumer();
  }

  const dispatchSignal = (signal: RawAgentSignal | null): void => {
    if (!signal) return;
    if (remoteHubMode) {
      void postSignal(signal, { host: hubHost, port: hubPort });
      return;
    }
    registry.ingest(signal);
  };

  const safeOn = (eventName: string, listener: (...args: unknown[]) => void): void => {
    if (typeof ctx?.on !== 'function') return;
    try {
      ctx.on(eventName, listener);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.debug?.(`[agent-pet] Could not bind ${eventName}: ${msg}`);
    }
  };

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

  safeOn('agent/error', () => {
    dispatchSignal(fromDshError());
  });

  safeOn('agent/request-error', () => {
    dispatchSignal(fromDshError());
  });

  safeOn('agent-loop/config-start-failed', () => {
    dispatchSignal(fromDshError());
  });

  safeOn('dispose', () => {
    if (remoteHubMode) {
      void postSignal({ agentId: 'deepseek-harness', event: 'client_exit' }, { host: hubHost, port: hubPort });
    }
    void hubServer?.stop();
    consumer.dispose();
    registry.dispose();
  });

  return {
    registry,
    consumer,
    bridge: consumer.bridge,
  };
}

function resolveLogger(ctx: CordisContextLike): LoggerLike {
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
  type AgentPhase,
  type AgentActivity,
  type AgentCapabilities,
  type CanonicalAgentState,
  type AgentSnapshot,
  type PetAction,
};
export default { name, apply };
