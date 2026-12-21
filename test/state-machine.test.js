import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CAPTIONS,
  PetStateMachine,
  mapToolToAction,
} from '../src/state-machine.js';
import { apply, name as pluginName } from '../src/index.js';

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('mapToolToAction', () => {
  it('abstracts diverse DSH tools into curated Cyber Cat actions', () => {
    assert.equal(mapToolToAction('ask_user_question'), 'waiting_approval');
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

describe('PetStateMachine (approval, pacing & anti-flicker)', () => {
  it('immediately enters waiting_approval on approval/asked and resumes tool on approval/decided', () => {
    const emitted = [];
    const sm = new PetStateMachine((msg) => emitted.push(msg), {
      minDwellMs: 2000,
      toolReturnGraceMs: 0,
      sleepAfterMs: 0,
    });

    sm.handleSessionEvent({ type: 'turn/start', data: { turn: 1 } });
    assert.equal(emitted.at(-1).state, 'listening');

    // Approval preempts minDwellMs immediately!
    sm.handleSessionEvent({
      type: 'approval/asked',
      data: { id: 'req-1', toolName: 'bash', callId: 'c1' },
    });
    assert.equal(emitted.at(-1).state, 'waiting_approval');
    assert.equal(emitted.at(-1).caption, DEFAULT_CAPTIONS.waiting_approval);

    // Background stream chunks cannot override pending approval
    sm.handleAssistantStream({
      frame: { kind: 'chunk', chunk: { type: 'reasoning-delta', index: 0, text: 'ignored' } },
    });
    assert.equal(sm.state, 'waiting_approval');

    // User approves -> jumps straight into running_cmd
    sm.handleSessionEvent({
      type: 'approval/decided',
      data: { id: 'req-1', outcome: 'allowed-once', toolName: 'bash' },
    });
    assert.equal(emitted.at(-1).state, 'running_cmd');

    sm.dispose();
  });

  it('enforces minDwellMs so rapid back-to-back events do not jitter', async () => {
    const emitted = [];
    const sm = new PetStateMachine((msg) => emitted.push(msg), {
      minDwellMs: 120,
      toolReturnGraceMs: 60,
      sleepAfterMs: 0,
    });

    // Wake into listening immediately from idle
    sm.handleSessionEvent({ type: 'turn/start', data: { turn: 1 } });
    assert.equal(emitted.at(-1).state, 'listening');

    // Rapid step/start + read_file + edit_file within 10ms should be coalesced until minDwellMs elapses
    sm.handleSessionEvent({ type: 'step/start', data: { step: 1 } });
    sm.handleSessionEvent({ type: 'tool/call', data: { callId: 'c1', name: 'read_file' } });
    sm.handleSessionEvent({ type: 'tool/result', data: { callId: 'c1', name: 'read_file' } });
    sm.handleSessionEvent({ type: 'tool/call', data: { callId: 'c2', name: 'edit_file' } });

    // Still calmly holding 'listening' right away — zero rapid flash!
    assert.equal(emitted.length, 1);
    assert.equal(sm.state, 'listening');

    // After minDwellMs, smoothly transitions directly to the latest queued action ('coding')
    await wait(160);
    assert.equal(emitted.length, 2);
    assert.equal(emitted.at(-1).state, 'coding');

    sm.dispose();
  });

  it('never leaks raw thinking or reply text and deduplicates streaming deltas', () => {
    const emitted = [];
    const sm = new PetStateMachine((msg) => emitted.push(msg), {
      minDwellMs: 0,
      toolReturnGraceMs: 0,
      sleepAfterMs: 0,
    });

    sm.handleSessionEvent({ type: 'turn/start', data: { turn: 1 } });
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
    assert.equal(JSON.stringify(emitted.at(-1)).includes('Secret CoT'), false);

    sm.handleSessionEvent({ type: 'turn/end', data: { reason: 'completed' } });
    assert.equal(emitted.at(-1).state, 'done');

    sm.dispose();
  });

  it('supports custom captions and handles tool errors cleanly', () => {
    const emitted = [];
    const sm = new PetStateMachine((msg) => emitted.push(msg), {
      minDwellMs: 0,
      toolReturnGraceMs: 0,
      sleepAfterMs: 0,
      captions: {
        waiting_approval: 'Need your OK!',
        reading: 'Scanning files...',
      },
    });

    sm.handleSessionEvent({
      type: 'tool/call',
      data: { callId: 't1', name: 'read_file' },
    });
    assert.equal(emitted.at(-1).caption, 'Scanning files...');

    sm.handleSessionEvent({
      type: 'approval/asked',
      data: { id: 'a1', toolName: 'bash' },
    });
    assert.equal(emitted.at(-1).state, 'waiting_approval');
    assert.equal(emitted.at(-1).caption, 'Need your OK!');

    sm.handleSessionEvent({
      type: 'approval/decided',
      data: { id: 'a1', outcome: 'rejected' },
    });
    assert.equal(emitted.at(-1).state, 'thinking');

    sm.handleSessionEvent({
      type: 'tool/result',
      data: { callId: 't1', name: 'read_file', isError: true, error: 'ENOENT' },
    });
    assert.equal(emitted.at(-1).state, 'error');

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
