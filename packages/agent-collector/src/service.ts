import { spawn, type ChildProcess } from 'node:child_process';
import { closeSync, openSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  AgentStateRegistry,
  type RawAgentSignal,
} from '../../agent-state/src/index.js';
import {
  AgentBusServer,
  DEFAULT_BUS_HOST,
  DEFAULT_BUS_PORT,
  postSignal,
  probeBus,
} from '../../agent-bus/src/index.js';
import { DEFAULT_CLI_PATH, detectInstalledProviders } from './hooks/setup.js';
import { WATCHED_GUI_APPS, scanRunningGuiAgents } from './lifecycle/watcher.js';

const AUTOSTART_EVENTS = new Set([
  'turn_start',
  'listening',
  'thinking',
  'tool_start',
  'approval_requested',
  'approval_resolved',
  'responding',
]);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function shouldAutoStartService(signal: RawAgentSignal, eventHint?: string): boolean {
  const kind = String(signal.event ?? signal.type ?? '').toLowerCase();
  if (AUTOSTART_EVENTS.has(kind)) return true;
  if (kind === 'idle') {
    const hint = String(eventHint ?? '').toLowerCase();
    return hint === 'sessionstart' || hint === 'session_start';
  }
  return false;
}

function tryAcquireSpawnLock(lockPath: string, staleMs = 6000): boolean {
  try {
    const fd = openSync(lockPath, 'wx');
    writeFileSync(fd, String(process.pid));
    closeSync(fd);
    return true;
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException)?.code !== 'EEXIST') return false;
    try {
      const ageMs = Date.now() - statSync(lockPath).mtimeMs;
      if (ageMs > staleMs) {
        unlinkSync(lockPath);
        const fd = openSync(lockPath, 'wx');
        writeFileSync(fd, String(process.pid));
        closeSync(fd);
        return true;
      }
    } catch {
      // Another concurrent emit acquired the lock
    }
    return false;
  }
}

export interface DispatchHookSignalOptions {
  host?: string;
  port?: number;
  eventHint?: string;
  autoStart?: boolean;
  headless?: boolean;
  cliPath?: string;
}

/**
 * Delivers a normalized Hook signal to the middle-layer Hub; if no Hub is running
 * and `autoStart` is enabled for an active event, spawns `agent-pet service` detached.
 */
export async function dispatchHookSignal(
  signal: RawAgentSignal,
  options: DispatchHookSignalOptions = {},
): Promise<boolean> {
  const host = options.host ?? DEFAULT_BUS_HOST;
  const port = options.port ?? DEFAULT_BUS_PORT;
  const autoStart = options.autoStart !== false;
  const cliPath = options.cliPath ?? DEFAULT_CLI_PATH;

  const delivered = await postSignal(signal, { host, port, timeoutMs: 120 });
  if (delivered) return true;
  if (!autoStart || !shouldAutoStartService(signal, options.eventHint)) return false;

  const lockPath = join(tmpdir(), `agent-pet-hub-spawn-${port}.lock`);
  const acquired = tryAcquireSpawnLock(lockPath);

  if (acquired) {
    try {
      const svcArgs = [cliPath, 'service', '--host', host, '--port', String(port)];
      if (options.headless) {
        svcArgs.push('--headless');
      }
      const child = spawn(process.execPath, svcArgs, {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      });
      child.unref();
    } catch {
      try {
        unlinkSync(lockPath);
      } catch {
        // ignore
      }
      return false;
    }
  }

  try {
    const deadline = Date.now() + 2500;
    while (Date.now() < deadline) {
      await sleep(80);
      const probe = await probeBus({ host, port, timeoutMs: 150 });
      if (probe.running) {
        return await postSignal(signal, { host, port, timeoutMs: 250 });
      }
    }
    return false;
  } finally {
    if (acquired) {
      try {
        unlinkSync(lockPath);
      } catch {
        // ignore
      }
    }
  }
}

export interface MiddleLayerServiceOptions {
  host?: string;
  port?: number;
  headless?: boolean;
  intervalMs?: number;
  explicitWatch?: string[];
  cliPath?: string;
}

export interface RunningMiddleLayerService {
  registry: AgentStateRegistry;
  server: AgentBusServer;
  port: number;
  stop: () => Promise<void>;
}

/**
 * Unified Bus + Collector Service:
 * Hosts the single canonical AgentBusServer (`127.0.0.1:47291`) backed by pure
 * `@agent-pet/agent-state`, runs local GUI Agent Collectors (WorkBuddy / Cursor),
 * and supervises the independent Pet Consumer presenter (`agent-pet pet`).
 */
export async function startMiddleLayerService(
  options: MiddleLayerServiceOptions = {},
): Promise<{ ok: true; service: RunningMiddleLayerService } | { ok: false; reason: string }> {
  const host = options.host ?? DEFAULT_BUS_HOST;
  const port = options.port ?? DEFAULT_BUS_PORT;
  const headless = Boolean(options.headless);
  const intervalMs = Math.max(500, options.intervalMs ?? 1500);
  const explicitWatch = options.explicitWatch;
  const cliPath = options.cliPath ?? DEFAULT_CLI_PATH;

  const GUI_LEASE_MS = 15_000;
  const GUI_HEARTBEAT_MS = 5_000;

  const registry = new AgentStateRegistry();
  const server = new AgentBusServer(registry, { host, port });

  const started = await server.start();
  if (!started.ok) {
    registry.dispose();
    return { ok: false, reason: started.reason ?? 'unknown bind error' };
  }

  const boundPort = started.port ?? port;
  console.log(`[agent-pet service] Agent Bus listening on http://${host}:${boundPort} (SSE: /v1/stream, /v1/raw-stream)`);

  let petChild: ChildProcess | null = null;
  let petDismissed = false;
  let shuttingDown = false;
  let lastAgentCount = 0;

  const ensurePetPresenter = (): void => {
    if (headless || shuttingDown || petChild) return;
    const child = spawn(
      process.execPath,
      [cliPath, 'pet', '--host', host, '--port', String(boundPort)],
      {
        stdio: 'inherit',
        windowsHide: true,
      },
    );
    petChild = child;
    petDismissed = false;
    child.on('exit', (code) => {
      if (petChild === child) petChild = null;
      if (shuttingDown) return;
      if (code === 0) {
        petDismissed = true;
      } else {
        setTimeout(() => {
          if (!shuttingDown && !petDismissed) ensurePetPresenter();
        }, 1500).unref?.();
      }
    });
  };

  ensurePetPresenter();

  registry.subscribe((snap) => {
    const count = snap.agents.length;
    if (lastAgentCount === 0 && count > 0 && petDismissed) {
      ensurePetPresenter();
    }
    lastAgentCount = count;
  });

  const trackedApps = new Map<string, { pid: string; lastHeartbeatAt: number }>();
  let polling = false;

  const resolveWatchedIds = (): Set<string> => {
    if (explicitWatch && explicitWatch.length > 0) {
      return new Set(explicitWatch);
    }
    const connected = detectInstalledProviders()
      .filter((p) => p.connected && WATCHED_GUI_APPS.some((w) => w.agentId === p.id))
      .map((p) => p.id);
    return new Set(connected);
  };

  const pollOnce = async (): Promise<void> => {
    if (polling || shuttingDown) return;
    polling = true;
    try {
      const watchedIds = resolveWatchedIds();
      const running = watchedIds.size > 0 ? await scanRunningGuiAgents(watchedIds) : new Map<string, string>();
      const now = Date.now();

      for (const [agentId, pid] of running.entries()) {
        const prev = trackedApps.get(agentId);
        if (!prev || prev.pid !== pid) {
          trackedApps.set(agentId, { pid, lastHeartbeatAt: now });
          console.log(`[agent-pet service] Adapter detected ${agentId} launch (pid=${pid}) -> register`);
          registry.ingest({ agentId, source: agentId, event: 'register', leaseMs: GUI_LEASE_MS });
        } else if (now - prev.lastHeartbeatAt >= GUI_HEARTBEAT_MS) {
          prev.lastHeartbeatAt = now;
          registry.ingest({ agentId, source: agentId, event: 'heartbeat', leaseMs: GUI_LEASE_MS });
        }
      }

      for (const agentId of Array.from(trackedApps.keys())) {
        if (!running.has(agentId)) {
          trackedApps.delete(agentId);
          console.log(`[agent-pet service] Adapter detected ${agentId} exit -> client_exit`);
          registry.ingest({ agentId, source: agentId, event: 'client_exit' });
        }
      }
    } finally {
      polling = false;
    }
  };

  await pollOnce();
  const pollTimer = setInterval(() => {
    void pollOnce();
  }, intervalMs);

  const stop = async (): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    clearInterval(pollTimer);
    if (petChild && !petChild.killed) {
      try {
        petChild.kill('SIGTERM');
      } catch {
        // ignore
      }
    }
    await server.stop();
    registry.dispose();
  };

  return {
    ok: true,
    service: {
      registry,
      server,
      port: boundPort,
      stop,
    },
  };
}
