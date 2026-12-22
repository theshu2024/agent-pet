import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { computeFormation, resolveAgentProfile } from '../src/protocol.js';
import { MultiPetRegistry } from '../src/multi-pet-hub.js';
import { translateHookPayload } from '../src/adapters/hooks.js';
import { connectAgentHooks, detectInstalledAgents, disconnectAgentHooks } from '../src/adapters/setup.js';

describe('Formation geometry & Agent profiles', () => {
  it('computes 1 solo, 2 duo, 3 品字型, 4 田字型, 5 and 6 grid formations', () => {
    const f1 = computeFormation(1);
    assert.equal(f1.scale, 1.0);
    assert.equal(f1.slots.length, 1);

    const f2 = computeFormation(2);
    assert.ok(f2.scale < 1.0);
    assert.equal(f2.slots[0].x, -f2.slots[1].x);

    // 3 pets = 品字型 (slot 0 centered on top, slots 1 & 2 symmetric below)
    const f3 = computeFormation(3);
    assert.equal(f3.slots.length, 3);
    assert.equal(f3.slots[0].x, 0);
    assert.ok(f3.slots[0].y < 0);
    assert.equal(f3.slots[1].y, f3.slots[2].y);
    assert.equal(f3.slots[1].x, -f3.slots[2].x);

    // 4 pets = 田字型 (2x2)
    const f4 = computeFormation(4);
    assert.equal(f4.slots.length, 4);
    assert.equal(f4.slots[0].y, f4.slots[1].y);
    assert.equal(f4.slots[2].y, f4.slots[3].y);

    assert.equal(computeFormation(6).slots.length, 6);
    assert.equal(computeFormation(12).slots.length, 6);
  });

  it('resolves known Agent badges and fallback profiles cleanly', () => {
    assert.equal(resolveAgentProfile('deepseek-harness').badge, 'DS');
    assert.equal(resolveAgentProfile('workbuddy').badge, 'WB');
    assert.equal(resolveAgentProfile('codex').badge, 'CX');
    assert.equal(resolveAgentProfile('doubao-work').badge, '豆包');
    assert.equal(resolveAgentProfile('my-custom-bot').badge, 'MY');
  });
});

describe('MultiPetRegistry', () => {
  it('places 3 concurrent agents into 品字型 with waiting_approval promoted to top slot 0', () => {
    const snapshots = [];
    const registry = new MultiPetRegistry((msg) => snapshots.push(msg), {
      machineOptions: { minDwellMs: 0, toolReturnGraceMs: 0, sleepAfterMs: 0 },
    });

    registry.ensureAgent('deepseek-harness', { sticky: true });
    registry.ingestAepEvent({ source: 'deepseek-harness', event: 'thinking' });
    registry.ingestAepEvent({ source: 'codex', event: 'tool_start', toolName: 'edit_file', callId: 'c1' });
    registry.ingestAepEvent({ source: 'workbuddy', event: 'approval_requested', approvalId: 'a1', toolName: 'bash' });

    const latest = snapshots.at(-1);
    assert.equal(latest.kind, 'roster');
    assert.equal(latest.pets.length, 3);
    assert.equal(latest.formationScale, 0.60);

    // WorkBuddy needing approval should occupy slot 0 (top center of 品字型!)
    assert.equal(latest.pets[0].source, 'workbuddy');
    assert.equal(latest.pets[0].badge, 'WB');
    assert.equal(latest.pets[0].state, 'waiting_approval');
    assert.equal(latest.pets[0].slotX, 0);
    assert.ok(latest.pets[0].slotY < 0);

    // Removing secondary agents expands DeepSeek back to solo full scale
    registry.removeAgent('codex');
    registry.removeAgent('workbuddy');
    const solo = snapshots.at(-1);
    assert.equal(solo.pets.length, 1);
    assert.equal(solo.formationScale, 1.0);
    assert.equal(solo.pets[0].source, 'deepseek-harness');

    registry.dispose();
  });
});

describe('Universal Hook Translator & Setup Installer', () => {
  it('translates Codex, WorkBuddy, Claude Code, and Cursor hook payloads cleanly', () => {
    assert.deepEqual(
      translateHookPayload('codex', { hook_event_name: 'PermissionRequest', tool_name: 'bash' }),
      { source: 'codex', toolName: 'bash', event: 'approval_requested' },
    );

    assert.deepEqual(
      translateHookPayload('workbuddy', { hook_event_name: 'PreToolUse', tool_name: 'read_file', tool_use_id: 'u1' }),
      { source: 'workbuddy', callId: 'u1', toolName: 'read_file', event: 'tool_start' },
    );

    assert.deepEqual(
      translateHookPayload('workbuddy', { hook_event_name: 'Notification', notification_type: 'permission_prompt' }),
      { source: 'workbuddy', event: 'approval_requested' },
    );

    assert.deepEqual(
      translateHookPayload('cursor', { hook_event_name: 'beforeShellExecution' }),
      { source: 'cursor', toolName: 'bash', event: 'tool_start' },
    );

    assert.deepEqual(
      translateHookPayload('codex', { hook_event_name: 'Stop' }),
      { source: 'codex', event: 'turn_end', outcome: 'completed' },
    );
  });

  it('idempotently connects, backs up, preserves existing hooks, and disconnects cleanly', () => {
    const fakeHome = mkdtempSync(join(tmpdir(), 'agent-pet-setup-test-'));
    try {
      const wbDir = join(fakeHome, '.workbuddy');
      mkdirSync(wbDir, { recursive: true });
      const settingsPath = join(wbDir, 'settings.json');
      writeFileSync(
        settingsPath,
        JSON.stringify({
          theme: 'dark',
          hooks: {
            Stop: [{ matcher: '', hooks: [{ type: 'command', command: 'echo user-hook' }] }],
          },
        }),
      );

      const before = detectInstalledAgents(fakeHome).find((a) => a.id === 'workbuddy');
      assert.equal(before.detected, true);
      assert.equal(before.connected, false);

      // Connect twice (idempotent!)
      const r1 = connectAgentHooks('workbuddy', { home: fakeHome });
      const r2 = connectAgentHooks('workbuddy', { home: fakeHome });
      assert.equal(r1.ok, true);
      assert.equal(r2.ok, true);
      assert.equal(existsSync(`${settingsPath}.agent-pet.bak`), true);

      const afterConnect = detectInstalledAgents(fakeHome).find((a) => a.id === 'workbuddy');
      assert.equal(afterConnect.connected, true);

      const parsed = JSON.parse(readFileSync(settingsPath, 'utf8'));
      assert.equal(parsed.theme, 'dark');
      // Preserves existing user Stop hook + adds exactly one agent-pet Stop hook
      assert.equal(parsed.hooks.Stop.length, 2);

      // Disconnect cleanly removes only agent-pet hooks, leaving user hook untouched
      const d1 = disconnectAgentHooks('workbuddy', { home: fakeHome });
      assert.equal(d1.ok, true);
      assert.ok(d1.removed >= 7);

      const parsedAfter = JSON.parse(readFileSync(settingsPath, 'utf8'));
      assert.equal(parsedAfter.hooks.Stop.length, 1);
      assert.equal(parsedAfter.hooks.Stop[0].hooks[0].command, 'echo user-hook');
    } finally {
      rmSync(fakeHome, { recursive: true, force: true });
    }
  });
});
