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
  agent-pet demo      Launch the Cyber Cat and replay a live DeepSeek thinking + tool-calling demo
  agent-pet watch     Launch the Cyber Cat and stream NDJSON PetMessage events from stdin
  agent-pet help      Show this help message

DeepSeek Harness installation:
  dsh plugin add github:theshu2024/agent-pet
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
        console.log('[agent-pet] Meow~ You petted the Cyber Cat!');
      }
    },
    onExit: () => {
      process.exit(0);
    },
  });

  const machine = new PetStateMachine((msg) => bridge.send(msg), {
    doneDurationMs: 4500,
    errorDurationMs: 3200,
    sleepAfterMs: 12000,
    streamThrottleMs: 65,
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
  console.log('[agent-pet] Playing simulated DeepSeek Harness workflow (Press Ctrl+C to quit)...');

  await sleep(1200);

  // Turn 1: User asks a question -> DeepSeek thinks -> calls tools -> replies -> Done!
  machine.handleSessionEvent({ type: 'turn/start', data: { turn: 1 } });
  machine.handleSessionEvent({
    type: 'user/message',
    data: { content: 'Inspect the repo, run tests, and fix the flaky parser bug' },
  });
  await sleep(1600);

  machine.handleSessionEvent({ type: 'step/start', data: { step: 1 } });
  machine.handleAssistantStream({ frame: { kind: 'start', turn: 1, step: 1 } });
  machine.handleAssistantStream({
    frame: { kind: 'chunk', chunk: { type: 'block-start', index: 0, blockType: 'reasoning' } },
  });

  const thoughts = [
    'Let me first inspect the repository structure and locate the parser module. ',
    'I should read src/parser.ts to understand how edge cases in token boundaries are handled, ',
    'and then run the unit test suite to reproduce the flaky failure deterministically.',
  ];
  for (const sentence of thoughts) {
    for (const word of sentence.split(' ')) {
      machine.handleAssistantStream({
        frame: {
          kind: 'chunk',
          chunk: { type: 'reasoning-delta', index: 0, text: `${word} ` },
        },
      });
      await sleep(95);
    }
  }

  // Tool Call 1: read_file
  machine.handleSessionEvent({
    type: 'tool/call',
    data: {
      callId: 'call_read_1',
      name: 'read_file',
      arguments: JSON.stringify({ path: 'src/parser.ts' }),
    },
  });
  await sleep(2400);
  machine.handleSessionEvent({
    type: 'tool/result',
    data: { callId: 'call_read_1', name: 'read_file', isError: false },
  });
  await sleep(900);

  // Tool Call 2: bash (run tests -> brief error reaction -> fix!)
  machine.handleSessionEvent({
    type: 'tool/call',
    data: {
      callId: 'call_bash_2',
      name: 'bash',
      arguments: JSON.stringify({ command: 'npm test -- parser.test.ts' }),
    },
  });
  await sleep(2600);
  machine.handleSessionEvent({
    type: 'tool/result',
    data: {
      callId: 'call_bash_2',
      name: 'bash',
      isError: true,
      error: 'AssertionError: trailing newline token dropped',
    },
  });
  await sleep(2400);

  // Step 2: DeepSeek reasons about the fix
  machine.handleSessionEvent({ type: 'step/start', data: { step: 2 } });
  const fixThought = 'Aha! The lookahead loop stops one byte early on EOF without trailing LF. Patching now.';
  for (const word of fixThought.split(' ')) {
    machine.handleAssistantStream({
      frame: {
        kind: 'chunk',
        chunk: { type: 'reasoning-delta', index: 0, text: `${word} ` },
      },
    });
    await sleep(90);
  }

  // Tool Call 3: edit_file
  machine.handleSessionEvent({
    type: 'tool/call',
    data: {
      callId: 'call_edit_3',
      name: 'edit_file',
      arguments: JSON.stringify({ path: 'src/parser.ts' }),
    },
  });
  await sleep(2400);
  machine.handleSessionEvent({
    type: 'tool/result',
    data: { callId: 'call_edit_3', name: 'edit_file', isError: false },
  });
  await sleep(700);

  // Streaming final answer
  machine.handleAssistantStream({
    frame: { kind: 'chunk', chunk: { type: 'block-start', index: 1, blockType: 'text' } },
  });
  const reply = 'Fixed the EOF boundary bug in src/parser.ts — all 24 unit tests now pass!';
  for (const word of reply.split(' ')) {
    machine.handleAssistantStream({
      frame: {
        kind: 'chunk',
        chunk: { type: 'text-delta', index: 1, text: `${word} ` },
      },
    });
    await sleep(95);
  }
  await sleep(700);

  machine.handleSessionEvent({ type: 'turn/end', data: { reason: 'completed' } });
  console.log('[agent-pet] Demo cycle complete! Pet will relax into idle -> sleep. Press Ctrl+C to quit.');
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
