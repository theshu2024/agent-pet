import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { AgentStateRegistry } from '../packages/agent-state/src/index.js';
import {
  DEFAULT_PET_CAPTIONS,
  computeFormation,
  mapCanonicalToPetAction,
  snapshotToPetRoster,
} from '../packages/pet-consumer/src/index.js';
import { apply, name as pluginName } from '../src/index.js';

describe('@agent-pet/pet-consumer — pure canonical snapshot consumer', () => {
  it('maps canonical (phase, activity) to cozy desk kitten actions & sleep timeout', () => {
    const now = 1_000_000;
    assert.equal(mapCanonicalToPetAction({ phase: 'idle', activity: null, since: now - 5_000 }, { now, sleepAfterMs: 45_000 }), 'idle');
    assert.equal(mapCanonicalToPetAction({ phase: 'idle', activity: null, since: now - 50_000 }, { now, sleepAfterMs: 45_000 }), 'sleeping');
    assert.equal(mapCanonicalToPetAction({ phase: 'thinking', activity: null }), 'thinking');
    assert.equal(mapCanonicalToPetAction({ phase: 'waiting_user', activity: 'approval_required' }), 'waiting_approval');
    assert.equal(mapCanonicalToPetAction({ phase: 'working', activity: 'editing' }), 'coding');
    assert.equal(mapCanonicalToPetAction({ phase: 'working', activity: 'running_cmd' }), 'running_cmd');
    assert.equal(mapCanonicalToPetAction({ phase: 'working', activity: 'reading' }), 'reading');
    assert.equal(mapCanonicalToPetAction({ phase: 'working', activity: 'searching' }), 'searching');
    assert.equal(mapCanonicalToPetAction({ phase: 'working', activity: 'delegating' }), 'delegating');
    assert.equal(mapCanonicalToPetAction({ phase: 'completed', activity: null }), 'done');
  });

  it('projects a 3-agent canonical snapshot into a tight 品字型 roster with badges', () => {
    const registry = new AgentStateRegistry({
      machineOptions: { minDwellMs: 0, toolReturnGraceMs: 0 },
    });

    registry.ensureAgent('deepseek-harness', { sticky: true });
    registry.ingest({ agentId: 'deepseek-harness', event: 'thinking' });
    registry.ingest({ agentId: 'doubao-work', event: 'tool_start', toolName: 'edit_file', callId: 'c1' });
    registry.ingest({ agentId: 'workbuddy', event: 'approval_requested', approvalId: 'a1', toolName: 'bash' });

    const roster = snapshotToPetRoster(registry.getSnapshot(), {
      captions: { coding: '写代码中...' },
    });

    assert.equal(roster.kind, 'roster');
    assert.equal(roster.formationScale, computeFormation(3).scale);
    assert.equal(roster.pets.length, 3);

    assert.equal(roster.pets[0].badge, 'WB');
    assert.equal(roster.pets[0].state, 'waiting_approval');
    assert.equal(roster.pets[0].caption, DEFAULT_PET_CAPTIONS.waiting_approval);
    assert.equal(roster.pets[0].slotX, 0);
    assert.ok(roster.pets[0].slotY < 0);

    const db = roster.pets.find((p) => p.badge === '豆包');
    if (!db) throw new Error('Expected 豆包 pet slot');
    assert.equal(db.state, 'coding');
    assert.equal(db.caption, '写代码中...');

    registry.dispose();
  });
});

describe('Root DeepSeek Harness Cordis bundle entry', () => {
  it('exports name and exits cleanly when disabled', () => {
    assert.equal(pluginName, 'agent-pet');
    const events: string[] = [];
    const ctx = {
      on(e: string) {
        events.push(e);
      },
      logger: { info() {}, warn() {}, debug() {}, error() {} },
    };
    assert.equal(apply(ctx, { enabled: false }), undefined);
    assert.equal(events.length, 0);
  });
});
