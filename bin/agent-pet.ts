#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { closeSync, openSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import {
  AgentStateClient,
  AgentStateHubServer,
  AgentStateRegistry,
  DEFAULT_HUB_HOST,
  DEFAULT_HUB_PORT,
  WATCHED_GUI_APPS,
  detectInstalledProviders,
  installCompanionDaemon,
  installProviderHooks,
  isCompanionDaemonInstalled,
  postSignal,
  probeHub,
  scanRunningGuiAgents,
  translateHookToSignal,
  uninstallCompanionDaemon,
  uninstallProviderHooks,
  type RawAgentSignal,
} from '../packages/agent-state/src/index.js';
import {
  DesktopPetBridge,
  PetConsumer,
  ensureNativeBinary,
} from '../packages/pet-consumer/src/index.js';

const args = process.argv.slice(2);
const command = args[0] ?? 'help';

function getFlag(name: string): string | undefined {
  const idx = args.indexOf(name);
  if (idx === -1 || idx + 1 >= args.length) return undefined;
  return args[idx + 1];
}

function printHelp(): void {
  console.log(`
agent-pet — Universal Agent State Hub (@agent-pet/agent-state) + Cozy Desk Kitten (@agent-pet/pet-consumer)

Usage:
  agent-pet hub                 Start persistent Agent State Hub (HTTP + SSE /v1/stream) + Desk Kitty
  agent-pet daemon [install|uninstall|status]
                                Watch connected GUI Agents (WorkBuddy / Cursor): show pet on open, hide on quit
  agent-pet stream              Subscribe to live canonical AgentSnapshot SSE stream in your terminal
  agent-pet setup               Auto-detect installed Agents & show hook connection status
  agent-pet connect <agent>     One-click inject hooks (workbuddy | codex | claude-code | cursor)
  agent-pet disconnect <agent>  Cleanly remove managed hooks without touching user hooks
  agent-pet emit --source <id>  Fast stdin hook emitter -> posts signal to local Hub (<20ms)
  agent-pet build               Compile native macOS (Swift) or Windows (WPF) desktop pet binary
  agent-pet demo                Replay single-pet full action showcase (incl. waiting_approval)
  agent-pet demo-multi          Replay multi-pet same-anchor studio formation (1 -> 2 -> 3品字型 -> 4田字型)
  agent-pet watch               Launch desktop pet and stream raw NDJSON messages from stdin
`);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runBuild(): Promise<void> {
  const silentUnsupported = args.includes('--silent-non-mac') || args.includes('--silent');
  const force = args.includes('--force');

  if (process.platform !== 'darwin' && process.platform !== 'win32') {
    if (!silentUnsupported) {
      console.log(`[agent-pet] Skipping native binary build on ${process.platform}.`);
    }
    return;
  }

  const res = ensureNativeBinary({ force, logger: console });
  if (!res.ok) {
    if (!silentUnsupported) {
      console.error(`[agent-pet] Build failed: ${res.reason}`);
      process.exitCode = 1;
    }
    return;
  }
  console.log(`[agent-pet] Built native Desk Kitty binary at ${res.binaryPath}`);
}

async function runHub(): Promise<void> {
  const port = Number(getFlag('--port') || process.env.AGENT_PET_PORT || DEFAULT_HUB_PORT);
  const host = getFlag('--host') || DEFAULT_HUB_HOST;
  const headless = args.includes('--headless');
  const primaryAgent = getFlag('--primary');
  const noDefaultAgent = args.includes('--no-default-agent');
  const autoExit = args.includes('--auto-exit');

  const registry = new AgentStateRegistry();
  if (primaryAgent) {
    registry.ensureAgent(primaryAgent, { sticky: true });
  } else if (!noDefaultAgent) {
    registry.ensureAgent('deepseek-harness', { sticky: true });
  }

  let server: AgentStateHubServer | null = null;
  let consumer: PetConsumer | null = null;
  let shuttingDown = false;

  const cleanup = async (): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    await server?.stop();
    consumer?.dispose();
    registry.dispose();
    process.exit(0);
  };

  if (autoExit) {
    let sawAgent = registry.agents.size > 0;
    registry.subscribe((snap) => {
      if (snap.agents.length > 0) {
        sawAgent = true;
      } else if (sawAgent) {
        void cleanup();
      }
    });
  }

  consumer = headless
    ? null
    : new PetConsumer({
        showBubble: true,
        alwaysShowBadge: !args.includes('--hide-badge'),
        alwaysOnTop: true,
        scale: 1.0,
        logger: console,
        onExit: () => {
          void cleanup();
        },
      }).attachRegistry(registry);

  server = new AgentStateHubServer(registry, {
    host,
    port,
    onCommand: (cmd) => {
      if (cmd?.kind === 'pet') consumer?.pet();
    },
  });

  const started = await server.start();
  if (!started.ok) {
    console.error(`[agent-pet] Failed to start Hub on ${host}:${port}: ${started.reason}`);
    process.exitCode = 1;
    return;
  }

  if (consumer && !consumer.start()) {
    console.warn('[agent-pet] Running headless Hub (native renderer unavailable on this OS).');
  }

  console.log(`[agent-pet] @agent-pet/agent-state Hub listening on http://${host}:${started.port}`);
  console.log(`[agent-pet]   POST /v1/signals   — ingest agent signals`);
  console.log(`[agent-pet]   GET  /v1/stream    — subscribe to canonical AgentSnapshot SSE stream`);
  console.log(`[agent-pet]   GET  /v1/snapshot  — fetch current snapshot JSON`);

  process.on('SIGINT', () => void cleanup());
  process.on('SIGTERM', () => void cleanup());
}

function runStream(): void {
  const port = Number(getFlag('--port') || process.env.AGENT_PET_PORT || DEFAULT_HUB_PORT);
  const host = getFlag('--host') || DEFAULT_HUB_HOST;

  console.log(`[agent-state] Subscribing to SSE stream at http://${host}:${port}/v1/stream ...`);
  const client = new AgentStateClient({ host, port });
  client.onSnapshot((snap) => {
    const summary = snap.agents
      .map((a) => `${a.shortBadge}(${a.agentId}): ${a.phase}${a.activity ? `/${a.activity}` : ''}`)
      .join(' | ');
    console.log(`[${new Date(snap.timestamp).toLocaleTimeString()}] ${summary || '(no agents)'}`);
  });
  client.connect();

  const cleanup = (): void => {
    client.close();
    process.exit(0);
  };
  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);
}

const AUTOSTART_EVENTS = new Set([
  'turn_start',
  'listening',
  'thinking',
  'tool_start',
  'approval_requested',
  'approval_resolved',
  'responding',
]);

function shouldAutoStartHub(signal: RawAgentSignal, eventHint?: string): boolean {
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

async function ensureHubAndPost(
  signal: RawAgentSignal,
  options: {
    host: string;
    port: number;
    source: string;
    eventHint?: string;
    autoStart: boolean;
    autoExit?: boolean;
  },
): Promise<boolean> {
  const delivered = await postSignal(signal, { host: options.host, port: options.port, timeoutMs: 120 });
  if (delivered) return true;
  if (!options.autoStart || !shouldAutoStartHub(signal, options.eventHint)) return false;

  const lockPath = join(tmpdir(), `agent-pet-hub-spawn-${options.port}.lock`);
  const acquired = tryAcquireSpawnLock(lockPath);

  if (acquired) {
    try {
      const cliEntryPath = fileURLToPath(import.meta.url);
      const hubArgs = [
        cliEntryPath,
        'hub',
        '--host',
        options.host,
        '--port',
        String(options.port),
        '--primary',
        options.source,
      ];
      if (options.autoExit) {
        hubArgs.push('--auto-exit');
      }
      if (args.includes('--headless')) {
        hubArgs.push('--headless');
      }
      const child = spawn(process.execPath, hubArgs, {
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
      const probe = await probeHub({ host: options.host, port: options.port, timeoutMs: 150 });
      if (probe.running) {
        return await postSignal(signal, { host: options.host, port: options.port, timeoutMs: 250 });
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

async function runEmit(): Promise<void> {
  const source = getFlag('--source') || 'custom';
  const eventHint = getFlag('--event');
  const toolHint = getFlag('--tool');
  const host = getFlag('--host') || DEFAULT_HUB_HOST;
  const port = Number(getFlag('--port') || process.env.AGENT_PET_PORT || DEFAULT_HUB_PORT);
  const autoStart = !args.includes('--no-autostart') && process.env.AGENT_PET_NO_AUTOSTART !== '1';

  let rawStdin = '';
  if (!process.stdin.isTTY) {
    rawStdin = await new Promise<string>((resolve) => {
      let buf = '';
      const timer = setTimeout(() => resolve(buf), 80);
      process.stdin.setEncoding('utf8');
      process.stdin.on('data', (chunk: string) => {
        buf += chunk;
      });
      process.stdin.on('end', () => {
        clearTimeout(timer);
        resolve(buf);
      });
      process.stdin.on('error', () => {
        clearTimeout(timer);
        resolve(buf);
      });
    });
  }

  let parsed: unknown = {};
  if (rawStdin.trim()) {
    try {
      parsed = JSON.parse(rawStdin);
    } catch {
      parsed = {};
    }
  }

  const signal = translateHookToSignal(source, parsed, { eventHint, toolHint });
  if (signal) {
    const autoExit = WATCHED_GUI_APPS.some((a) => a.agentId === source);
    await ensureHubAndPost(signal, { host, port, source, eventHint, autoStart, autoExit });
  }
}

async function runDaemon(): Promise<void> {
  const sub = args[1];
  if (sub === 'install') {
    const res = installCompanionDaemon();
    if (!res.ok) {
      console.error(`[agent-pet] Failed to install companion daemon: ${res.reason}`);
      process.exitCode = 1;
      return;
    }
    console.log(`[agent-pet] Companion daemon installed & started (${res.plistPath})`);
    console.log('[agent-pet] Pet will now appear automatically when WorkBuddy/Cursor opens and hide when it quits.');
    return;
  }

  if (sub === 'uninstall') {
    const res = uninstallCompanionDaemon();
    if (!res.ok) {
      console.error(`[agent-pet] Failed to uninstall companion daemon: ${res.reason}`);
      process.exitCode = 1;
      return;
    }
    console.log(`[agent-pet] Companion daemon uninstalled${res.plistPath ? ` (${res.plistPath})` : ''}.`);
    return;
  }

  if (sub === 'status') {
    const installed = isCompanionDaemonInstalled();
    console.log(`[agent-pet] Companion LaunchAgent: ${installed ? 'INSTALLED' : 'not installed'}`);
    return;
  }

  const port = Number(getFlag('--port') || process.env.AGENT_PET_PORT || DEFAULT_HUB_PORT);
  const host = getFlag('--host') || DEFAULT_HUB_HOST;
  const intervalMs = Math.max(500, Number(getFlag('--interval') || 1500));
  const explicitWatch = getFlag('--watch')
    ?.split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const trackedPids = new Map<string, string>();
  let polling = false;
  let stopped = false;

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
    if (polling || stopped) return;
    polling = true;
    try {
      const watchedIds = resolveWatchedIds();
      const running = watchedIds.size > 0 ? await scanRunningGuiAgents(watchedIds) : new Map<string, string>();

      for (const [agentId, pid] of running.entries()) {
        if (trackedPids.get(agentId) !== pid) {
          trackedPids.set(agentId, pid);
          console.log(`[agent-pet daemon] Detected ${agentId} launch (pid=${pid}) -> waking Desk Kitty`);
          await ensureHubAndPost(
            { agentId, source: agentId, event: 'idle' },
            {
              host,
              port,
              source: agentId,
              eventHint: 'SessionStart',
              autoStart: true,
              autoExit: true,
            },
          );
        }
      }

      for (const agentId of Array.from(trackedPids.keys())) {
        if (!running.has(agentId)) {
          trackedPids.delete(agentId);
          console.log(`[agent-pet daemon] Detected ${agentId} exit -> dismissing pet`);
          await postSignal({ agentId, source: agentId, event: 'client_exit' }, { host, port, timeoutMs: 250 });
        }
      }
    } finally {
      polling = false;
    }
  };

  console.log(`[agent-pet daemon] Watching connected GUI Agents every ${intervalMs}ms (Hub ${host}:${port})...`);
  await pollOnce();
  const timer = setInterval(() => {
    void pollOnce();
  }, intervalMs);

  const shutdown = (): void => {
    stopped = true;
    clearInterval(timer);
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

function runSetup(): void {
  const providers = detectInstalledProviders();
  console.log('\n@agent-pet/agent-state — Local Agent Provider Discovery\n');
  for (const p of providers) {
    const installedMark = p.detected ? 'detected' : 'not found';
    const connMark = p.connected ? 'CONNECTED' : p.mode === 'cordis-plugin' ? 'plugin' : 'not connected';
    console.log(`  - ${p.id.padEnd(18)} [${installedMark.padEnd(9)}] (${connMark}) — ${p.label}`);
  }
  console.log('\nOne-click connect commands (local repo):');
  console.log('  npm run connect -- workbuddy');
  console.log('  npm run connect -- codex');
  console.log('  npm run connect -- claude-code');
  console.log('  npm run connect -- cursor');
  console.log('  dsh plugin --profile desktop add github:theshu2024/agent-pet');
  if (process.platform === 'darwin') {
    console.log(`\nCompanion daemon (auto-show on open / hide on quit): ${isCompanionDaemonInstalled() ? 'INSTALLED' : 'not installed (run: npm run daemon:install)'}\n`);
  } else {
    console.log('');
  }
}

function runConnect(disconnect = false): void {
  const target = args[1];
  if (!target) {
    console.error(`Usage: agent-pet ${disconnect ? 'disconnect' : 'connect'} <workbuddy|codex|claude-code|cursor>`);
    process.exitCode = 1;
    return;
  }
  if (disconnect) {
    const res = uninstallProviderHooks(target);
    if (!res.ok) {
      console.error(`[agent-pet] ${res.reason}`);
      process.exitCode = 1;
      return;
    }
    console.log(`[agent-pet] Removed ${res.removed ?? 0} hook entries from ${res.configPath}`);
    const stillWatchingGui = detectInstalledProviders().some(
      (p) => p.connected && WATCHED_GUI_APPS.some((w) => w.agentId === p.id),
    );
    if (!stillWatchingGui && isCompanionDaemonInstalled()) {
      uninstallCompanionDaemon();
      console.log('[agent-pet] Uninstalled companion daemon (no connected GUI Agents remain).');
    }
  } else {
    const res = installProviderHooks(target);
    if (!res.ok) {
      console.error(`[agent-pet] ${res.reason}`);
      process.exitCode = 1;
      return;
    }
    console.log(`[agent-pet] Connected ${res.provider}! Updated ${res.configPath} (backup saved as .agent-pet.bak)`);
    const isGuiApp = WATCHED_GUI_APPS.some((w) => w.agentId === target);
    if (isGuiApp && process.platform === 'darwin' && !args.includes('--no-daemon')) {
      const daemonRes = installCompanionDaemon();
      if (daemonRes.ok) {
        console.log('[agent-pet] Companion daemon installed & started (pet appears on app open, hides on quit).');
      } else {
        console.warn(`[agent-pet] Could not auto-install companion daemon: ${daemonRes.reason}`);
      }
    }
  }
}

async function runDemo(multi = false): Promise<void> {
  const registry = new AgentStateRegistry({
    machineOptions: {
      minDwellMs: 1200,
      toolReturnGraceMs: 420,
      completedDurationMs: 3200,
      errorDurationMs: 2600,
    },
  });

  const consumer = new PetConsumer({
    showBubble: true,
    alwaysShowBadge: true,
    alwaysOnTop: true,
    scale: 1.0,
    sleepAfterMs: 9000,
    logger: console,
    onInteraction: (evt) => {
      if (evt?.kind === 'petted') {
        console.log('[agent-pet] 呼噜呼噜~ ♥ You petted the Desk Kitty!');
      }
    },
    onExit: () => process.exit(0),
  }).attachRegistry(registry);

  if (!consumer.start()) {
    process.exitCode = 1;
    return;
  }

  const cleanup = (): void => {
    consumer.dispose();
    registry.dispose();
    process.exit(0);
  };
  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);

  if (multi) {
    console.log('[agent-pet] Replaying Multi-Pet Studio Formation Demo (1 -> 2 -> 3品字型 -> 4田字型)...');
    registry.ensureAgent('deepseek-harness', { sticky: true });
    await sleep(900);

    registry.ingest({ agentId: 'deepseek-harness', event: 'thinking' });
    await sleep(2000);

    registry.ingest({ agentId: 'codex', event: 'tool_start', toolName: 'edit_file', callId: 'cx1' });
    await sleep(2400);

    registry.ingest({ agentId: 'deepseek-harness', event: 'tool_start', toolName: 'read_file', callId: 'ds1' });
    registry.ingest({ agentId: 'workbuddy', event: 'approval_requested', approvalId: 'wb1', toolName: 'bash' });
    await sleep(3400);

    registry.ingest({ agentId: 'workbuddy', event: 'approval_resolved', approvalId: 'wb1', outcome: 'allowed', toolName: 'bash' });
    registry.ingest({ agentId: 'doubao-work', event: 'tool_start', toolName: 'search_web', callId: 'db1' });
    await sleep(3200);

    registry.ingest({ agentId: 'deepseek-harness', event: 'turn_end', outcome: 'completed' });
    registry.ingest({ agentId: 'codex', event: 'turn_end', outcome: 'completed' });
    registry.ingest({ agentId: 'workbuddy', event: 'turn_end', outcome: 'completed' });
    registry.ingest({ agentId: 'doubao-work', event: 'turn_end', outcome: 'completed' });
    await sleep(3400);

    registry.removeAgent('codex');
    registry.removeAgent('workbuddy');
    registry.removeAgent('doubao-work');
    console.log('[agent-pet] Multi-pet formation demo complete! Press Ctrl+C to quit.');
    return;
  }

  console.log('[agent-pet] Replaying Single-Pet full action demo (incl. waiting_approval)...');
  registry.ensureAgent('deepseek-harness', { sticky: true });
  await sleep(1000);

  registry.ingest({ agentId: 'deepseek-harness', event: 'turn_start' });
  await sleep(1600);
  registry.ingest({ agentId: 'deepseek-harness', event: 'thinking' });
  await sleep(2200);
  registry.ingest({ agentId: 'deepseek-harness', event: 'tool_start', toolName: 'read_file', callId: 'c1' });
  await sleep(2400);
  registry.ingest({ agentId: 'deepseek-harness', event: 'tool_end', callId: 'c1' });
  await sleep(200);
  registry.ingest({ agentId: 'deepseek-harness', event: 'tool_start', toolName: 'search_web', callId: 'c2' });
  await sleep(2400);
  registry.ingest({ agentId: 'deepseek-harness', event: 'tool_end', callId: 'c2' });
  await sleep(200);
  registry.ingest({ agentId: 'deepseek-harness', event: 'approval_requested', approvalId: 'a1', toolName: 'bash' });
  await sleep(3000);
  registry.ingest({ agentId: 'deepseek-harness', event: 'approval_resolved', approvalId: 'a1', outcome: 'allowed', toolName: 'bash' });
  await sleep(2400);
  registry.ingest({ agentId: 'deepseek-harness', event: 'tool_start', toolName: 'edit_file', callId: 'c4' });
  await sleep(2600);
  registry.ingest({ agentId: 'deepseek-harness', event: 'tool_end', callId: 'c4' });
  await sleep(200);
  registry.ingest({ agentId: 'deepseek-harness', event: 'responding' });
  await sleep(2200);
  registry.ingest({ agentId: 'deepseek-harness', event: 'turn_end', outcome: 'completed' });
  console.log('[agent-pet] Demo complete! Pet will celebrate -> idle -> nap on desk. Press Ctrl+C to quit.');
}

async function runWatch(): Promise<void> {
  const bridge = new DesktopPetBridge({
    showBubble: true,
    alwaysShowBadge: true,
    alwaysOnTop: true,
    logger: console,
    onExit: () => process.exit(0),
  });
  if (!bridge.start()) {
    process.exitCode = 1;
    return;
  }
  const rl = createInterface({ input: process.stdin });
  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      bridge.send(JSON.parse(trimmed));
    } catch {
      console.error('[agent-pet] Invalid JSON line:', trimmed);
    }
  });
  const cleanup = (): void => {
    rl.close();
    bridge.dispose();
    process.exit(0);
  };
  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);
}

switch (command) {
  case 'build':
    await runBuild();
    break;
  case 'hub':
    await runHub();
    break;
  case 'daemon':
    await runDaemon();
    break;
  case 'stream':
    runStream();
    break;
  case 'emit':
    await runEmit();
    break;
  case 'setup':
    runSetup();
    break;
  case 'connect':
    runConnect(false);
    break;
  case 'disconnect':
    runConnect(true);
    break;
  case 'demo':
    await runDemo(false);
    break;
  case 'demo-multi':
    await runDemo(true);
    break;
  case 'watch':
    await runWatch();
    break;
  default:
    printHelp();
    break;
}
