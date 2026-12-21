import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CAPTIONS,
  PetStateMachine,
  mapToolToAction,
} from '../src/state-machine.js';
import { apply, name as pluginName } from '../src/index.js';

describe('mapToolToAction', () => {
  it('abstracts diverse DSH tools into curated Cyber Cat actions', () => {
    assert.equal(mapToolToAction('bash'), 'running_cmd');
    assert.equal(mapToolToAction('run_command'), 'running_cmd');
    assert.equal(mapToolToAction('read_file'), 'reading');
    assert.equal(mapToolToAction('list_dir'), 'reading');
    assert.equal(mapToolToAction('edit_file'), 'coding');
    assert.equal(mapToolToAction('str_replace_editor'), 'coding');
    assert.equal(mapToolToAction('search_web'), 'searching');
    assert.equal(mapToolToAction('grep'), 'searching');
    assert.equal(mapToolToAction('invoke_subagent'), 'delegating');
    assert.equal(mapToolToAction('mcp_github_issue'), 'using_tool');
    assert.equal(mapToolToAction('custom_widget'), 'using_tool');
  });
});

describe('PetStateMachine (abstracted actions & curated captions)', () => {
  it('never leaks raw thinking or reply text and deduplicates streaming deltas', () => {
    const emitted = [];
    const sm = new PetStateMachine((msg) => emitted.push(msg), {
      sleepAfterMs: 0,
      doneDurationMs: 5000,
    });

    sm.handleSessionEvent({ type: 'turn/start', data: { turn: 1 } });
    assert.equal(emitted.at(-1).state, 'listening');
    assert.equal(emitted.at(-1).caption, DEFAULT_CAPTIONS.listening);

    // Multiple reasoning chunks should only trigger ONE 'thinking' emission with fixed caption
    const beforeThinking = emitted.length;
    sm.handleAssistantStream({
      frame: { kind: 'chunk', chunk: { type: 'block-start', index: 0, blockType: 'reasoning' } },
    });
    sm.handleAssistantStream({
      frame: { kind: 'chunk', chunk: { type: 'reasoning-delta', index: 0, text: 'Secret CoT line 1' } },
    });
    sm.handleAssistantStream({
      frame: { kind: 'chunk', chunk: { type: 'reasoning-delta', index: 0, text: 'Secret CoT line 2' } },
    });

    assert.equal(emitted.length, beforeThinking + 1);
    assert.equal(emitted.at(-1).state, 'thinking');
    assert.equal(emitted.at(-1).caption, DEFAULT_CAPTIONS.thinking);
    assert.equal(JSON.stringify(emitted.at(-1)).includes('Secret CoT'), false);

    // Tool call maps to specific abstracted action without leaking raw args
    sm.handleSessionEvent({
      type: 'tool/call',
      data: {
        callId: 'c1',
        name: 'bash',
        arguments: JSON.stringify({ command: 'cat /etc/secret' }),
      },
    });
    assert.equal(emitted.at(-1).state, 'running_cmd');
    assert.equal(emitted.at(-1).caption, DEFAULT_CAPTIONS.running_cmd);
    assert.equal(JSON.stringify(emitted.at(-1)).includes('/etc/secret'), false);

    sm.handleSessionEvent({
      type: 'tool/result',
      data: { callId: 'c1', name: 'bash', isError: false },
    });
    assert.equal(emitted.at(-1).state, 'thinking');

    // Text deltas deduplicate cleanly into a single 'responding' action
    const beforeReply = emitted.length;
    sm.handleAssistantStream({
      frame: { kind: 'chunk', chunk: { type: 'text-delta', index: 1, text: 'Hello ' } },
    });
    sm.handleAssistantStream({
      frame: { kind: 'chunk', chunk: { type: 'text-delta', index: 1, text: 'world!' } },
    });
    assert.equal(emitted.length, beforeReply + 1);
    assert.equal(emitted.at(-1).state, 'responding');
    assert.equal(emitted.at(-1).caption, DEFAULT_CAPTIONS.responding);

    sm.handleSessionEvent({ type: 'turn/end', data: { reason: 'completed' } });
    assert.equal(emitted.at(-1).state, 'done');
    assert.equal(emitted.at(-1).caption, DEFAULT_CAPTIONS.done);

    sm.dispose();
  });

  it('tracks concurrent tools, supports custom captions, and surfaces errors', () => {
    const emitted = [];
    const sm = new PetStateMachine((msg) => emitted.push(msg), {
      sleepAfterMs: 0,
      errorDurationMs: 5000,
      captions: {
        reading: 'Looking through files...',
        searching: 'Scanning codebase...',
      },
    });

    sm.handleSessionEvent({
      type: 'tool/call',
      data: { callId: 't1', name: 'read_file', arguments: { path: 'a.js' } },
    });
    assert.equal(emitted.at(-1).state, 'reading');
    assert.equal(emitted.at(-1).caption, 'Looking through files...');

    sm.handleSessionEvent({
      type: 'tool/call',
      data: { callId: 't2', name: 'grep', arguments: { pattern: 'apply' } },
    });
    assert.equal(emitted.at(-1).state, 'searching');
    assert.equal(emitted.at(-1).caption, 'Scanning codebase...');
    assert.equal(emitted.at(-1).activeTools, 2);

    // Finishing t1 while t2 is still searching keeps pet in 'searching' (no redundant emission)
    const countBefore = emitted.length;
    sm.handleSessionEvent({
      type: 'tool/result',
      data: { callId: 't1', name: 'read_file', isError: false },
    });
    assert.equal(emitted.length, countBefore);
    assert.equal(sm.state, 'searching');

    // t2 errors -> pet enters startled 'error' action
    sm.handleSessionEvent({
      type: 'tool/result',
      data: { callId: 't2', name: 'grep', isError: true, error: 'ENOENT' },
    });
    assert.equal(emitted.at(-1).state, 'error');
    assert.equal(emitted.at(-1).caption, DEFAULT_CAPTIONS.error);

    sm.dispose();
  });
});

describe('Cordis plugin registration', () => {
  it('exports name and exits early when disabled', () => {
    assert.equal(pluginName, 'agent-pet');

    const boundEvents = [];
    const fakeCtx = {
      on(evt) {
        boundEvents.push(evt);
      },
      logger: { info() {}, warn() {}, debug() {}, error() {} },
    };

    const disabled = apply(fakeCtx, { enabled: false });
    assert.equal(disabled, undefined);
    assert.equal(boundEvents.length, 0);
  });
});
