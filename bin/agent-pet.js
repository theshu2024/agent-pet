#!/usr/bin/env node
import { createInterface } from 'node:readline';
import { DesktopPetBridge, ensureMacBinary } from '../src/bridge.js';
import { PetStateMachine } from '../src/state-machine.js';

const args = process.argv.slice(2);
const command = args[0] ?? 'help';

function printHelp() {
  console.log(`
agent-pet — DeepSeek Harness Cyber Cat desktop pet (macOS MVP)

Usage:
  agent-pet build     Compile the native macOS Swift Cyber Cat binary
  agent-pet demo      Launch the Cyber Cat and replay all abstracted actions (incl. approval)
  agent-pet watch     Launch the Cyber Cat and stream NDJSON PetMessage events from stdin
  agent-pet help      Show this help message

DeepSeek Harness installation:
  dsh plugin --profile desktop add github:theshu2024/agent-pet
`);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runBuild() {
  const silentNonMac = args.includes('--silent-non-mac');
  const force = args.includes('--force');

  if (process.platform !== 'darwin') {
    if (!silentNonMac) {
      console.log(`[agent-pet] Skipping macOS binary build on ${process.platform}.`);
    }
    return;
  }

  const res = ensureMacBinary({ force, logger: console });
  if (!res.ok) {
    console.error(`[agent-pet] Build failed: ${res.reason}`);
    process.exitCode = 1;
    return;
  }
  console.log(`[agent-pet] Built native macOS Cyber Cat at ${res.binaryPath}`);
}

async function runDemo() {
  if (process.platform !== 'darwin') {
    console.error('[agent-pet] Demo UI requires macOS.');
    process.exitCode = 1;
    return;
  }

  const bridge = new DesktopPetBridge({
    showBubble: true,
    alwaysOnTop: true,
    scale: 1.0,
    logger: console,
    onInteraction: (evt) => {
      if (evt?.kind === 'petted') {
        console.log('[agent-pet] 呼噜呼噜~ ♥ You petted the Cyber Cat!');
      }
    },
    onExit: () => {
      process.exit(0);
    },
  });

  const machine = new PetStateMachine((msg) => bridge.send(msg), {
    minDwellMs: 1400,
    toolReturnGraceMs: 450,
    doneDurationMs: 3600,
    errorDurationMs: 2600,
    sleepAfterMs: 9000,
  });

  if (!bridge.start()) {
    process.exitCode = 1;
    return;
  }

  const cleanup = () => {
    machine.dispose();
    bridge.dispose();
    process.exit(0);
  };
  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);

  console.log('[agent-pet] Cyber Cat launched! Drag to move, click to pet, right-click for menu.');
  console.log('[agent-pet] Replaying smoothly paced DeepSeek actions (Press Ctrl+C to quit)...');

  await sleep(1200);

  // 1. Listening
  machine.handleSessionEvent({ type: 'turn/start', data: { turn: 1 } });
  await sleep(1700);

  // 2. Thinking (paw-to-chin + lightbulb)
  machine.handleSessionEvent({ type: 'step/start', data: { step: 1 } });
  for (let i = 0; i < 4; i += 1) {
    machine.handleAssistantStream({
      frame: { kind: 'chunk', chunk: { type: 'reasoning-delta', index: 0, text: `thought ${i} ` } },
    });
    await sleep(550);
  }

  // 3. Reading files (holo book + page flip)
  machine.handleSessionEvent({
    type: 'tool/call',
    data: { callId: 'c1', name: 'read_file', arguments: { path: 'src/parser.ts' } },
  });
  await sleep(2600);
  machine.handleSessionEvent({ type: 'tool/result', data: { callId: 'c1', name: 'read_file', isError: false } });
  await sleep(250);

  // 4. Searching (magnifying glass radar)
  machine.handleSessionEvent({
    type: 'tool/call',
    data: { callId: 'c2', name: 'search_web', arguments: { query: 'deepseek harness' } },
  });
  await sleep(2600);
  machine.handleSessionEvent({ type: 'tool/result', data: { callId: 'c2', name: 'search_web', isError: false } });
  await sleep(250);

  // 5. Waiting for User Approval! (raises both paws + puppy eyes + shield badge)
  machine.handleSessionEvent({
    type: 'approval/asked',
    data: { id: 'apr_1', toolName: 'bash', callId: 'c3' },
  });
  await sleep(3200);
  machine.handleSessionEvent({
    type: 'approval/decided',
    data: { id: 'apr_1', outcome: 'allowed-once', toolName: 'bash' },
  });

  // 6. Running command right after user approved!
  machine.handleSessionEvent({
    type: 'tool/call',
    data: { callId: 'c3', name: 'bash', arguments: { command: 'npm test' } },
  });
  await sleep(2600);
  machine.handleSessionEvent({
    type: 'tool/result',
    data: { callId: 'c3', name: 'bash', isError: false },
  });
  await sleep(250);

  // 7. Coding (forward lean + burst typing on holographic keyboard)
  machine.handleSessionEvent({
    type: 'tool/call',
    data: { callId: 'c4', name: 'edit_file', arguments: { path: 'src/parser.ts' } },
  });
  await sleep(2800);
  machine.handleSessionEvent({ type: 'tool/result', data: { callId: 'c4', name: 'edit_file', isError: false } });
  await sleep(250);

  // 8. Delegating (orbiting double mini-cat drones)
  machine.handleSessionEvent({
    type: 'tool/call',
    data: { callId: 'c5', name: 'invoke_subagent', arguments: { prompt: 'verify' } },
  });
  await sleep(2600);
  machine.handleSessionEvent({ type: 'tool/result', data: { callId: 'c5', name: 'invoke_subagent', isError: false } });
  await sleep(300);

  // 9. Responding
  machine.handleAssistantStream({
    frame: { kind: 'chunk', chunk: { type: 'text-delta', index: 1, text: 'Done!' } },
  });
  await sleep(2400);

  // 10. Done (paws-up double hop cheer) -> idle (natural behaviors) -> sleeping (curled cat loaf!)
  machine.handleSessionEvent({ type: 'turn/end', data: { reason: 'completed' } });
  console.log('[agent-pet] Demo cycle complete! Pet will celebrate -> idle -> curl up to sleep. Press Ctrl+C to quit.');
}

async function runWatch() {
  if (process.platform !== 'darwin') {
    console.error('[agent-pet] Watch UI requires macOS.');
    process.exitCode = 1;
    return;
  }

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
      const msg = JSON.parse(trimmed);
      bridge.send(msg);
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
  case 'demo':
    await runDemo();
    break;
  case 'watch':
    await runWatch();
    break;
  default:
    printHelp();
    break;
}
