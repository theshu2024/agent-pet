#!/usr/bin/env node
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { AgentStateRegistry } from '../packages/agent-state/src/index.js';
import {
  AgentBusClient,
  AgentBusServer,
  DEFAULT_BUS_HOST,
  DEFAULT_BUS_PORT,
  probeBus,
} from '../packages/agent-bus/src/index.js';
import {
  WATCHED_GUI_APPS,
  detectInstalledProviders,
  dispatchHookSignal,
  installCompanionDaemon,
  installProviderHooks,
  isCompanionDaemonInstalled,
  packDoubaoPluginZip,
  startMcpStdioServer,
  startMiddleLayerService,
  translateHookToSignal,
  uninstallCompanionDaemon,
  uninstallProviderHooks,
} from '../packages/agent-collector/src/index.js';
import {
  DesktopPetBridge,
  PetConsumer,
  ensureNativeBinary,
} from '../packages/pet-consumer/src/index.js';

const args = process.argv.slice(2);
const command = args[0] ?? 'help';
const CLI_ENTRY_PATH = fileURLToPath(import.meta.url);

function getFlag(name: string): string | undefined {
  const idx = args.indexOf(name);
  if (idx === -1 || idx + 1 >= args.length) return undefined;
  return args[idx + 1];
}

function printHelp(): void {
  console.log(`
agent-pet — 4-Layer Monorepo:
  1. @agent-pet/agent-state     (Pure zero-I/O canonical state adapter & registry)
  2. @agent-pet/agent-bus       (Lightweight local HTTP + one-to-many SSE bus)
  3. @agent-pet/agent-collector (DSH plugin, WorkBuddy/Codex/Claude/Cursor hooks & GUI watcher)
  4. @agent-pet/pet-consumer    (Cozy Desk Kitten floating consumer: macOS Swift + Windows WPF)

Usage:
  agent-pet service [install|uninstall|status]
                                Run/install unified Bus + Collector service & supervise Pet presenter
  agent-pet pet                 Run standalone Pet consumer process (subscribes to Bus SSE)
  agent-pet hub                 Start standalone Bus + Desk Kitty directly
  agent-pet stream              Subscribe to live canonical AgentSnapshot SSE stream in your terminal
  agent-pet setup               Auto-detect installed Agents & show hook connection status
  agent-pet connect <agent>     One-click connect (workbuddy | doubao-work | codex | claude-code | cursor)
  agent-pet disconnect <agent>  Cleanly remove managed hooks/skills without touching user config
  agent-pet emit --source <id>  Fast stdin hook emitter -> posts signal to local Bus
  agent-pet mcp --source <id>   Run official stdio MCP Collector Server (optional fallback)
  agent-pet pack-doubao         Package official DoubaoWork personal plugin zip (dist/agent-pet-doubao.zip)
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
  const port = Number(getFlag('--port') || process.env.AGENT_PET_PORT || DEFAULT_BUS_PORT);
  const host = getFlag('--host') || DEFAULT_BUS_HOST;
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

  let server: AgentBusServer | null = null;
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

  server = new AgentBusServer(registry, {
    host,
    port,
    onCommand: (cmd) => {
      if (cmd?.kind === 'pet') consumer?.pet();
    },
  });

  const started = await server.start();
  if (!started.ok) {
    console.error(`[agent-pet] Failed to start Bus on ${host}:${port}: ${started.reason}`);
    process.exitCode = 1;
    return;
  }

  if (consumer && !consumer.start()) {
    console.warn('[agent-pet] Running headless Bus (native renderer unavailable on this OS).');
  }

  console.log(`[agent-pet] @agent-pet/agent-bus listening on http://${host}:${started.port}`);
  console.log(`[agent-pet]   POST /v1/signals    — ingest raw agent signals`);
  console.log(`[agent-pet]   GET  /v1/stream     — subscribe to canonical AgentSnapshot SSE stream`);
  console.log(`[agent-pet]   GET  /v1/raw-stream — subscribe to raw signal SSE stream`);
  console.log(`[agent-pet]   GET  /v1/snapshot   — fetch current snapshot JSON`);

  process.on('SIGINT', () => void cleanup());
  process.on('SIGTERM', () => void cleanup());
}

function runStream(): void {
  const port = Number(getFlag('--port') || process.env.AGENT_PET_PORT || DEFAULT_BUS_PORT);
  const host = getFlag('--host') || DEFAULT_BUS_HOST;

  console.log(`[agent-bus] Subscribing to SSE stream at http://${host}:${port}/v1/stream ...`);
  const client = new AgentBusClient({ host, port });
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

async function runEmit(): Promise<void> {
  const source = getFlag('--source') || 'custom';
  const eventHint = getFlag('--event');
  const toolHint = getFlag('--tool');
  const host = getFlag('--host') || DEFAULT_BUS_HOST;
  const port = Number(getFlag('--port') || process.env.AGENT_PET_PORT || DEFAULT_BUS_PORT);
  const autoStart = !args.includes('--no-autostart') && process.env.AGENT_PET_NO_AUTOSTART !== '1';
  const headless = args.includes('--headless');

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
    await dispatchHookSignal(signal, {
      host,
      port,
      eventHint,
      autoStart,
      headless,
      cliPath: CLI_ENTRY_PATH,
    });
  }
}

function runPet(): void {
  const port = Number(getFlag('--port') || process.env.AGENT_PET_PORT || DEFAULT_BUS_PORT);
  const host = getFlag('--host') || DEFAULT_BUS_HOST;
  const startHidden = !args.includes('--visible');

  let shuttingDown = false;
  const client = new AgentBusClient({ host, port, reconnectMs: 1200 });
  const consumer = new PetConsumer({
    showBubble: true,
    alwaysShowBadge: !args.includes('--hide-badge'),
    alwaysOnTop: true,
    scale: Number(getFlag('--scale') || 1.0),
    startHidden,
    logger: console,
    onExit: (code) => {
      if (shuttingDown) return;
      shuttingDown = true;
      client.close();
      process.exit(code ?? 0);
    },
  }).attachClient(client);

  if (!consumer.start()) {
    console.error('[agent-pet pet] Native Desk Kitty binary unavailable on this OS.');
    process.exitCode = 1;
    return;
  }

  client.connect();
  console.log(`[agent-pet pet] Floating presenter subscribed to http://${host}:${port}/v1/stream`);

  const shutdown = (): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    client.close();
    consumer.dispose();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

async function runService(): Promise<void> {
  const sub = args[1];
  if (sub === 'install') {
    const res = installCompanionDaemon();
    if (!res.ok) {
      console.error(`[agent-pet] Failed to install agent-pet service: ${res.reason}`);
      process.exitCode = 1;
      return;
    }
    console.log(`[agent-pet] Service installed & started (${res.plistPath})`);
    console.log('[agent-pet] Bus + Collectors + Floating Pet Presenter are now active automatically.');
    return;
  }

  if (sub === 'uninstall') {
    const res = uninstallCompanionDaemon();
    if (!res.ok) {
      console.error(`[agent-pet] Failed to uninstall agent-pet service: ${res.reason}`);
      process.exitCode = 1;
      return;
    }
    console.log(`[agent-pet] Service uninstalled${res.plistPath ? ` (${res.plistPath})` : ''}.`);
    return;
  }

  if (sub === 'status') {
    const installed = isCompanionDaemonInstalled();
    const probe = await probeBus();
    console.log(`[agent-pet] Service LaunchAgent: ${installed ? 'INSTALLED' : 'not installed'}`);
    console.log(
      `[agent-pet] Bus (127.0.0.1:${probe.port}): ${probe.running ? `RUNNING (${probe.activeAgents ?? 0} active agents)` : 'stopped'}`,
    );
    return;
  }

  const port = Number(getFlag('--port') || process.env.AGENT_PET_PORT || DEFAULT_BUS_PORT);
  const host = getFlag('--host') || DEFAULT_BUS_HOST;
  const headless = args.includes('--headless');
  const intervalMs = Math.max(500, Number(getFlag('--interval') || 1500));
  const explicitWatch = getFlag('--watch')
    ?.split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const started = await startMiddleLayerService({
    host,
    port,
    headless,
    intervalMs,
    explicitWatch,
    cliPath: CLI_ENTRY_PATH,
  });

  if (!started.ok) {
    console.error(`[agent-pet service] Failed to bind Bus on ${host}:${port}: ${started.reason}`);
    process.exitCode = 1;
    return;
  }

  const shutdown = async (): Promise<void> => {
    await started.service.stop();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

function runSetup(): void {
  const providers = detectInstalledProviders();
  console.log('\n@agent-pet/agent-collector — Local Agent Discovery\n');
  for (const p of providers) {
    const installedMark = p.detected ? 'detected' : 'not found';
    const connMark = p.connected ? 'CONNECTED' : p.mode === 'cordis-plugin' ? 'plugin' : 'not connected';
    console.log(`  - ${p.id.padEnd(18)} [${installedMark.padEnd(9)}] (${connMark}) — ${p.label}`);
  }
  console.log('\nOne-click connect commands (local repo):');
  console.log('  npm run connect -- workbuddy');
  console.log('  npm run connect -- doubao-work');
  console.log('  npm run connect -- codex');
  console.log('  npm run connect -- claude-code');
  console.log('  npm run connect -- cursor');
  console.log('  dsh plugin --profile desktop add github:theshu2024/agent-pet');
  if (process.platform === 'darwin') {
    console.log(
      `\nMiddle-layer service (show on open / hide on quit): ${isCompanionDaemonInstalled() ? 'INSTALLED' : 'not installed (run: npm run service:install)'}\n`,
    );
  } else {
    console.log('');
  }
}

function runMcp(): void {
  const source = getFlag('--source') || 'doubao-work';
  const host = getFlag('--host') || DEFAULT_BUS_HOST;
  const port = Number(getFlag('--port') || process.env.AGENT_PET_PORT || DEFAULT_BUS_PORT);
  startMcpStdioServer({ source, host, port });
}

function runConnect(disconnect = false): void {
  const target = args[1];
  if (!target) {
    console.error(`Usage: agent-pet ${disconnect ? 'disconnect' : 'connect'} <workbuddy|doubao-work|codex|claude-code|cursor>`);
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
    console.log(`[agent-pet] Removed ${res.removed ?? 0} entries from ${res.configPath}`);
    const stillWatchingGui = detectInstalledProviders().some(
      (p) => p.connected && WATCHED_GUI_APPS.some((w) => w.agentId === p.id),
    );
    if (!stillWatchingGui && isCompanionDaemonInstalled()) {
      uninstallCompanionDaemon();
      console.log('[agent-pet] Uninstalled middle-layer service (no connected GUI Agents remain).');
    }
  } else {
    const res = installProviderHooks(target);
    if (!res.ok) {
      console.error(`[agent-pet] ${res.reason}`);
      process.exitCode = 1;
      return;
    }
    if (res.pluginDir) {
      console.log(`[agent-pet] Connected ${res.provider}! Enabled DoubaoWork lifecycle watcher.`);
      if (res.pluginZipPath) {
        console.log(`[agent-pet] Built official DoubaoWork personal plugin ZIP: ${res.pluginZipPath}`);
      }
      console.log('\n[agent-pet] Upload into DoubaoWork for zero-token live Hook animations (choose one):');
      if (res.pluginZipPath) {
        console.log(`  1. DoubaoWork UI -> 插件 -> + 添加 -> 本地上传: ${res.pluginZipPath}`);
      }
      console.log(`  2. Or via Doubao Dev CLI: cd ${res.pluginDir} && dbx upload --source personal\n`);
    } else if (res.mcpConfig) {
      console.log(`[agent-pet] Connected ${res.provider}! Installed Skill at ${res.configPath}`);
      console.log('\n[agent-pet] Add this stdio MCP server in DoubaoWork MCP settings for live task animations:');
      console.log(JSON.stringify(res.mcpConfig, null, 2));
      console.log('');
    } else {
      console.log(`[agent-pet] Connected ${res.provider}! Updated ${res.configPath} (backup saved as .agent-pet.bak)`);
    }
    const isGuiApp = WATCHED_GUI_APPS.some((w) => w.agentId === target);
    if (isGuiApp && process.platform === 'darwin' && !args.includes('--no-daemon')) {
      const daemonRes = installCompanionDaemon();
      if (daemonRes.ok) {
        console.log('[agent-pet] Service installed & started (pet appears on app open, hides on quit).');
      } else {
        console.warn(`[agent-pet] Could not auto-install service: ${daemonRes.reason}`);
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
  case 'service':
  case 'daemon':
    await runService();
    break;
  case 'pet':
    runPet();
    break;
  case 'stream':
    runStream();
    break;
  case 'emit':
    await runEmit();
    break;
  case 'mcp':
    runMcp();
    break;
  case 'pack-doubao': {
    const out = getFlag('--out');
    const packed = packDoubaoPluginZip(out);
    if (!packed.ok) {
      console.error(`[agent-pet] Failed to package DoubaoWork plugin: ${packed.reason}`);
      process.exitCode = 1;
    } else {
      console.log(`[agent-pet] Built DoubaoWork personal plugin ZIP: ${packed.zipPath}`);
    }
    break;
  }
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
