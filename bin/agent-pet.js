#!/usr/bin/env node
import { createInterface } from 'node:readline';
import { DesktopPetBridge, ensureNativeBinary } from '../src/bridge.js';
import { postEventToHub } from '../src/hub-client.js';
import { MultiPetRegistry, PetHubServer } from '../src/multi-pet-hub.js';
import { DEFAULT_HUB_HOST, DEFAULT_HUB_PORT } from '../src/protocol.js';
import { translateHookPayload } from '../src/adapters/hooks.js';
import {
  connectAgentHooks,
  detectInstalledAgents,
  disconnectAgentHooks,
} from '../src/adapters/setup.js';

const args = process.argv.slice(2);
const command = args[0] ?? 'help';

function getFlag(name) {
  const idx = args.indexOf(name);
  if (idx === -1 || idx + 1 >= args.length) return undefined;
  return args[idx + 1];
}

function printHelp() {
  console.log(`
agent-pet — Cross-platform (macOS + Windows) Multi-Agent Cyber Cat companion

Usage:
  agent-pet hub                 Start persistent Multi-Agent Hub + Desktop Pet (127.0.0.1:${DEFAULT_HUB_PORT})
  agent-pet setup               Auto-detect installed Agents on this machine & show connection status
  agent-pet connect <agent>     One-click inject hooks (workbuddy | codex | claude-code | cursor)
  agent-pet disconnect <agent>  Cleanly remove agent-pet hooks without touching other user hooks
  agent-pet emit --source <id>  Fast stdin hook emitter -> posts AEP v1 event to local Hub (<20ms)
  agent-pet build               Compile native macOS (Swift) or Windows (WPF) desktop pet binary
  agent-pet demo                Replay single-pet full action showcase (incl. waiting_approval)
  agent-pet demo-multi          Replay multi-pet same-anchor formation (1 -> 2 -> 3品字型 -> 4田字型)
  agent-pet watch               Launch desktop pet and stream raw NDJSON messages from stdin
`);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runBuild() {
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
  console.log(`[agent-pet] Built native Cyber Cat binary at ${res.binaryPath}`);
}

async function runHub() {
  const port = Number(getFlag('--port') || process.env.AGENT_PET_PORT || DEFAULT_HUB_PORT);
  const host = getFlag('--host') || DEFAULT_HUB_HOST;

  const bridge = new DesktopPetBridge({
    showBubble: true,
    alwaysShowBadge: args.includes('--show-badge'),
    alwaysOnTop: true,
    scale: 1.0,
    logger: console,
    onExit: () => process.exit(0),
  });

  const registry = new MultiPetRegistry((rosterMsg) => bridge.send(rosterMsg));
  registry.ensureAgent('deepseek-harness', { sticky: true });

  const server = new PetHubServer(registry, {
    host,
    port,
    logger: console,
    onPetCommand: () => bridge.send({ kind: 'pet' }),
  });

  const started = await server.start();
  if (!started.ok) {
    console.error(`[agent-pet] Failed to start Hub on ${host}:${port}: ${started.reason}`);
    process.exitCode = 1;
    return;
  }

  if (!bridge.start()) {
    console.warn('[agent-pet] Running headless Hub (native renderer unavailable on this OS).');
  } else {
    registry.broadcast();
  }

  console.log(`[agent-pet] Multi-Agent Hub listening on http://${host}:${started.port}`);
  console.log('[agent-pet] Send AEP v1 events to POST /v1/events. Press Ctrl+C to quit.');

  const cleanup = async () => {
    await server.stop();
    registry.dispose();
    bridge.dispose();
    process.exit(0);
  };
  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);
}

async function runEmit() {
  const source = getFlag('--source') || 'custom';
  const eventHint = getFlag('--event');
  const toolHint = getFlag('--tool');
  const port = Number(getFlag('--port') || process.env.AGENT_PET_PORT || DEFAULT_HUB_PORT);

  let rawStdin = '';
  if (!process.stdin.isTTY) {
    rawStdin = await new Promise((resolve) => {
      let buf = '';
      const timer = setTimeout(() => resolve(buf), 80);
      process.stdin.setEncoding('utf8');
      process.stdin.on('data', (chunk) => {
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

  let parsed = {};
  if (rawStdin.trim()) {
    try {
      parsed = JSON.parse(rawStdin);
    } catch {
      parsed = {};
    }
  }

  const aep = translateHookPayload(source, parsed, { eventHint, toolHint });
  if (aep) {
    await postEventToHub(aep, { port, timeoutMs: 120 });
  }
  // Always exit 0 so we never block or break any host Agent hook!
}

function runSetup() {
  const agents = detectInstalledAgents();
  console.log('\nagent-pet — Local Agent Discovery\n');
  for (const a of agents) {
    const installedMark = a.detected ? 'detected' : 'not found';
    const connMark = a.connected ? 'CONNECTED' : a.mode === 'cordis-plugin' ? 'plugin' : 'not connected';
    console.log(`  - ${a.id.padEnd(18)} [${installedMark.padEnd(9)}] (${connMark}) — ${a.label}`);
  }
  console.log('\nOne-click connect commands:');
  console.log('  npx agent-pet connect workbuddy');
  console.log('  npx agent-pet connect codex');
  console.log('  npx agent-pet connect claude-code');
  console.log('  npx agent-pet connect cursor');
  console.log('  dsh plugin --profile desktop add github:theshu2024/agent-pet\n');
}

function runConnect(disconnect = false) {
  const target = args[1];
  if (!target) {
    console.error(`Usage: agent-pet ${disconnect ? 'disconnect' : 'connect'} <workbuddy|codex|claude-code|cursor>`);
    process.exitCode = 1;
    return;
  }
  const res = disconnect ? disconnectAgentHooks(target) : connectAgentHooks(target);
  if (!res.ok) {
    console.error(`[agent-pet] ${res.reason}`);
    process.exitCode = 1;
    return;
  }
  if (disconnect) {
    console.log(`[agent-pet] Removed ${res.removed} hook entries from ${res.configPath}`);
  } else {
    console.log(`[agent-pet] Connected ${res.agent}! Updated ${res.configPath} (backup saved as .agent-pet.bak)`);
  }
}

async function runDemo(multi = false) {
  const bridge = new DesktopPetBridge({
    showBubble: true,
    alwaysShowBadge: multi,
    alwaysOnTop: true,
    scale: 1.0,
    logger: console,
    onInteraction: (evt) => {
      if (evt?.kind === 'petted') {
        console.log('[agent-pet] 呼噜呼噜~ ♥ You petted the Cyber Cat!');
      }
    },
    onExit: () => process.exit(0),
  });

  const registry = new MultiPetRegistry((rosterMsg) => bridge.send(rosterMsg), {
    machineOptions: {
      minDwellMs: 1200,
      toolReturnGraceMs: 420,
      doneDurationMs: 3200,
      errorDurationMs: 2600,
      sleepAfterMs: 9000,
    },
  });

  if (!bridge.start()) {
    process.exitCode = 1;
    return;
  }

  const cleanup = () => {
    registry.dispose();
    bridge.dispose();
    process.exit(0);
  };
  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);

  if (multi) {
    console.log('[agent-pet] Replaying Multi-Pet Same-Anchor Formation Demo (1 -> 2 -> 3品字型 -> 4田字型)...');
    registry.ensureAgent('deepseek-harness', { sticky: true });
    await sleep(900);

    // 1 Pet: DeepSeek thinking
    registry.ingestAepEvent({ source: 'deepseek-harness', event: 'thinking' });
    await sleep(2000);

    // 2 Pets: Codex joins -> smooth side-by-side!
    registry.ingestAepEvent({ source: 'codex', event: 'tool_start', toolName: 'edit_file', callId: 'cx1' });
    await sleep(2400);

    // 3 Pets: WorkBuddy joins needing approval -> 品字型 with WorkBuddy on top!
    registry.ingestAepEvent({ source: 'deepseek-harness', event: 'tool_start', toolName: 'read_file', callId: 'ds1' });
    registry.ingestAepEvent({ source: 'workbuddy', event: 'approval_requested', approvalId: 'wb1', toolName: 'bash' });
    await sleep(3400);

    // Approve WorkBuddy + Doubao Work joins -> 4 Pets 田字型!
    registry.ingestAepEvent({ source: 'workbuddy', event: 'approval_resolved', approvalId: 'wb1', outcome: 'allowed', toolName: 'bash' });
    registry.ingestAepEvent({ source: 'doubao-work', event: 'tool_start', toolName: 'search_web', callId: 'db1' });
    await sleep(3200);

    // Finish tasks -> celebrate -> collapse smoothly back to solo DeepSeek!
    registry.ingestAepEvent({ source: 'deepseek-harness', event: 'turn_end', outcome: 'completed' });
    registry.ingestAepEvent({ source: 'codex', event: 'turn_end', outcome: 'completed' });
    registry.ingestAepEvent({ source: 'workbuddy', event: 'turn_end', outcome: 'completed' });
    registry.ingestAepEvent({ source: 'doubao-work', event: 'turn_end', outcome: 'completed' });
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

  registry.ingestAepEvent({ source: 'deepseek-harness', event: 'turn_start' });
  await sleep(1600);
  registry.ingestAepEvent({ source: 'deepseek-harness', event: 'thinking' });
  await sleep(2200);
  registry.ingestAepEvent({ source: 'deepseek-harness', event: 'tool_start', toolName: 'read_file', callId: 'c1' });
  await sleep(2400);
  registry.ingestAepEvent({ source: 'deepseek-harness', event: 'tool_end', callId: 'c1' });
  await sleep(200);
  registry.ingestAepEvent({ source: 'deepseek-harness', event: 'tool_start', toolName: 'search_web', callId: 'c2' });
  await sleep(2400);
  registry.ingestAepEvent({ source: 'deepseek-harness', event: 'tool_end', callId: 'c2' });
  await sleep(200);
  registry.ingestAepEvent({ source: 'deepseek-harness', event: 'approval_requested', approvalId: 'a1', toolName: 'bash' });
  await sleep(3000);
  registry.ingestAepEvent({ source: 'deepseek-harness', event: 'approval_resolved', approvalId: 'a1', outcome: 'allowed', toolName: 'bash' });
  await sleep(2400);
  registry.ingestAepEvent({ source: 'deepseek-harness', event: 'tool_start', toolName: 'edit_file', callId: 'c4' });
  await sleep(2600);
  registry.ingestAepEvent({ source: 'deepseek-harness', event: 'tool_end', callId: 'c4' });
  await sleep(200);
  registry.ingestAepEvent({ source: 'deepseek-harness', event: 'responding' });
  await sleep(2200);
  registry.ingestAepEvent({ source: 'deepseek-harness', event: 'turn_end', outcome: 'completed' });
  console.log('[agent-pet] Demo complete! Pet will celebrate -> idle -> curl up to sleep. Press Ctrl+C to quit.');
}

async function runWatch() {
  const bridge = new DesktopPetBridge({
    showBubble: true,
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
  const cleanup = () => {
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
