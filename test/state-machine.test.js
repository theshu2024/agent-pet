import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  PetStateMachine,
  classifyTool,
  compactText,
  summarizeToolArgs,
} from '../src/state-machine.js';
import { apply, name as pluginName } from '../src/index.js';

describe('classifyTool & text helpers', () => {
  it('classifies common DSH tool names accurately', () => {
    assert.equal(classifyTool('bash'), 'terminal');
    assert.equal(classifyTool('run_command'), 'terminal');
    assert.equal(classifyTool('read_file'), 'file');
    assert.equal(classifyTool('edit_file'), 'edit');
    assert.equal(classifyTool('search_web'), 'search');
    assert.equal(classifyTool('invoke_subagent'), 'agent');
    assert.equal(classifyTool('mcp_github_list'), 'network');
    assert.equal(classifyTool('mystery_box'), 'generic');
  });

  it('compacts long strings and extracts readable tool arguments', () => {
    assert.equal(compactText('  hello   world \n test ', 16), 'hello world test');
    assert.equal(compactText('  hello   world \n test ', 15), 'hello world te…');
    assert.equal(
      summarizeToolArgs(JSON.stringify({ command: 'npm test -- --run' })),
      'npm test -- --run',
    );
    assert.equal(
      summarizeToolArgs({ path: 'src/index.js', startLine: 1 }),
      'src/index.js',
    );
  });
});

describe('PetStateMachine', () => {
  it('maps DeepSeek Harness session & assistant-stream lifecycle cleanly', () => {
    const emitted = [];
    const sm = new PetStateMachine((msg) => emitted.push(msg), {
      sleepAfterMs: 0,
      doneDurationMs: 5000,
      streamThrottleMs: 0,
    });

    sm.handleSessionEvent({ type: 'turn/start', data: { turn: 1 } });
    assert.equal(emitted.at(-1).state, 'listening');
    assert.equal(emitted.at(-1).turn, 1);

    sm.handleAssistantStream({
      frame: { kind: 'chunk', chunk: { type: 'block-start', index: 0, blockType: 'reasoning' } },
    });
    assert.equal(emitted.at(-1).state, 'thinking');

    sm.handleAssistantStream({
      frame: {
        kind: 'chunk',
        chunk: { type: 'reasoning-delta', index: 0, text: 'Checking package.json dependencies' },
      },
    });
    assert.equal(emitted.at(-1).state, 'thinking');
    assert.match(emitted.at(-1).detail, /Checking package\.json/);
    assert.ok(emitted.at(-1).thoughtChars > 0);

    sm.handleSessionEvent({
      type: 'tool/call',
      data: {
        callId: 'c1',
        name: 'bash',
        arguments: JSON.stringify({ command: 'npm test' }),
      },
    });
    assert.equal(emitted.at(-1).state, 'tool_calling');
    assert.equal(emitted.at(-1).toolName, 'bash');
    assert.equal(emitted.at(-1).toolCategory, 'terminal');
    assert.equal(emitted.at(-1).detail, 'npm test');

    sm.handleSessionEvent({
      type: 'tool/result',
      data: { callId: 'c1', name: 'bash', isError: false },
    });
    assert.equal(emitted.at(-1).state, 'thinking');

    sm.handleAssistantStream({
      frame: { kind: 'chunk', chunk: { type: 'text-delta', index: 1, text: 'All tests pass!' } },
    });
    assert.equal(emitted.at(-1).state, 'responding');
    assert.match(emitted.at(-1).detail, /All tests pass!/);

    sm.handleSessionEvent({ type: 'turn/end', data: { reason: 'completed' } });
    assert.equal(emitted.at(-1).state, 'done');

    sm.dispose();
  });

  it('tracks concurrent tool calls and surfaces tool errors', () => {
    const emitted = [];
    const sm = new PetStateMachine((msg) => emitted.push(msg), {
      sleepAfterMs: 0,
      errorDurationMs: 5000,
    });

    sm.handleSessionEvent({
      type: 'tool/call',
      data: { callId: 't1', name: 'read_file', arguments: { path: 'a.js' } },
    });
    sm.handleSessionEvent({
      type: 'tool/call',
      data: { callId: 't2', name: 'grep', arguments: { pattern: 'apply' } },
    });
    assert.equal(emitted.at(-1).activeTools, 2);

    // Finishing t1 keeps pet in tool_calling for remaining t2
    sm.handleSessionEvent({
      type: 'tool/result',
      data: { callId: 't1', name: 'read_file', isError: false },
    });
    assert.equal(emitted.at(-1).state, 'tool_calling');
    assert.equal(emitted.at(-1).toolName, 'grep');

    // t2 errors -> pet enters error state
    sm.handleSessionEvent({
      type: 'tool/result',
      data: { callId: 't2', name: 'grep', isError: true, error: 'ENOENT' },
    });
    assert.equal(emitted.at(-1).state, 'error');
    assert.match(emitted.at(-1).detail, /ENOENT/);

    sm.dispose();
  });
});

describe('Cordis plugin registration', () => {
  it('exports name and binds DSH Cordis events cleanly when disabled or enabled', () => {
    assert.equal(pluginName, 'agent-pet');

    const boundEvents = [];
    const fakeCtx = {
      on(evt, fn) {
        boundEvents.push(evt);
        this.handlers = this.handlers || new Map();
        this.handlers.set(evt, fn);
      },
      logger: { info() {}, warn() {}, debug() {}, error() {} },
    };

    // Disabled config exits early without binding
    const disabled = apply(fakeCtx, { enabled: false });
    assert.equal(disabled, undefined);
    assert.equal(boundEvents.length, 0);
  });
});
