import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  AgentStateMachine,
  AgentStateRegistry,
  classifyToolActivity,
  resolveProviderMeta,
  type AgentSnapshot,
  type AgentStateRecord,
} from '../packages/agent-state/src/index.js';
import {
  DOUBAO_PLUGIN_DIR,
  buildLaunchAgentPlist,
  detectInstalledProviders,
  fromDshApprovalAsked,
  fromDshApprovalDecided,
  fromDshAssistantStream,
  fromDshSessionEvent,
  handleMcpRpcRequest,
  installProviderHooks,
  matchRunningAgentsFromProcessList,
  translateHookToSignal,
  uninstallProviderHooks,
} from '../packages/agent-collector/src/index.js';
import type { RawAgentSignal } from '../packages/agent-state/src/index.js';

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('@agent-pet/agent-state — canonical model & providers', () => {
  it('classifies tools into UI-agnostic canonical (phase, activity) pairs', () => {
    assert.deepEqual(classifyToolActivity('ask_user_question'), { phase: 'waiting_user', activity: 'question_asked' });
    assert.deepEqual(classifyToolActivity('bash'), { phase: 'working', activity: 'running_cmd' });
    assert.deepEqual(classifyToolActivity('read_file'), { phase: 'working', activity: 'reading' });
    assert.deepEqual(classifyToolActivity('edit_file'), { phase: 'working', activity: 'editing' });
    assert.deepEqual(classifyToolActivity('search_web'), { phase: 'working', activity: 'searching' });
    assert.deepEqual(classifyToolActivity('invoke_subagent'), { phase: 'working', activity: 'delegating' });
    assert.deepEqual(classifyToolActivity('mcp_custom'), { phase: 'working', activity: 'calling_tool' });
  });

  it('resolves known provider metadata & capabilities cleanly', () => {
    const dsh = resolveProviderMeta('deepseek-harness');
    assert.equal(dsh.shortBadge, 'DS');
    assert.equal(dsh.capabilities.approval, true);
    assert.equal(resolveProviderMeta('workbuddy').shortBadge, 'WB');
    assert.equal(resolveProviderMeta('codex').shortBadge, 'CX');
    assert.equal(resolveProviderMeta('doubao-work').shortBadge, '豆包');
  });

  it('normalizes DSH Cordis events without leaking raw thinking or reply text', () => {
    const sig1 = fromDshAssistantStream({
      frame: { kind: 'chunk', chunk: { type: 'reasoning-delta', index: 0, text: 'TOP SECRET THOUGHT' } },
    });
    assert.deepEqual(sig1, { agentId: 'deepseek-harness', event: 'thinking' });
    assert.equal(JSON.stringify(sig1).includes('TOP SECRET'), false);

    const sig2 = fromDshSessionEvent({
      type: 'tool/call',
      data: { callId: 'c1', name: 'bash', arguments: '{"command":"cat /etc/passwd"}' },
    });
    assert.deepEqual(sig2, { agentId: 'deepseek-harness', event: 'tool_start', callId: 'c1', toolName: 'bash' });
    assert.equal(JSON.stringify(sig2).includes('/etc/passwd'), false);

    assert.equal(fromDshApprovalAsked({ id: 'a1', toolName: 'bash' }).event, 'approval_requested');
    assert.equal(fromDshApprovalDecided({ id: 'a1', outcome: 'allowed-once' }).event, 'approval_resolved');
  });

  it('translates Codex, WorkBuddy, Claude Code, and Cursor hooks into canonical signals', () => {
    assert.equal(
      translateHookToSignal('codex', { hook_event_name: 'PermissionRequest', tool_name: 'bash' })?.event,
      'approval_requested',
    );
    assert.equal(
      translateHookToSignal('workbuddy', { hook_event_name: 'Notification', notification_type: 'permission_prompt' })?.event,
      'approval_requested',
    );
    assert.equal(
      translateHookToSignal('workbuddy', { hook_event_name: 'Notification', notification_type: 'idle_prompt' })?.event,
      'idle',
    );
    assert.equal(
      translateHookToSignal('workbuddy', { hook_event_name: 'Notification', message: '需要您的授权确认' })?.event,
      'approval_requested',
    );
    assert.deepEqual(
      translateHookToSignal('cursor', { hook_event_name: 'beforeShellExecution' }),
      { agentId: 'cursor', source: 'cursor', event: 'tool_start', toolName: 'bash' },
    );
  });
});

describe('@agent-pet/agent-state — state machine & one-to-many registry', () => {
  it('enforces minDwellMs for normal work while preempting immediately on waiting_user', async () => {
    const history: AgentStateRecord[] = [];
    const sm = new AgentStateMachine((st) => history.push(st), {
      minDwellMs: 120,
      toolReturnGraceMs: 40,
    });

    sm.applySignal({ event: 'turn_start' });
    assert.equal(history.at(-1)?.phase, 'listening');

    sm.applySignal({ event: 'thinking' });
    sm.applySignal({ event: 'tool_start', callId: 't1', toolName: 'edit_file' });
    assert.equal(history.length, 1);

    await wait(160);
    assert.equal(history.at(-1)?.phase, 'working');
    assert.equal(history.at(-1)?.activity, 'editing');

    sm.applySignal({ event: 'approval_requested', approvalId: 'a1', toolName: 'bash' });
    assert.equal(history.at(-1)?.phase, 'waiting_user');
    assert.equal(history.at(-1)?.activity, 'approval_required');

    sm.applySignal({ event: 'approval_resolved', approvalId: 'a1', outcome: 'allowed', toolName: 'bash' });
    assert.equal(history.at(-1)?.phase, 'working');
    assert.equal(history.at(-1)?.activity, 'running_cmd');

    sm.dispose();
  });

  it('does not leak activeTools on DSH streaming tool-call-delta and cleanly returns to thinking after tool/result', async () => {
    const registry = new AgentStateRegistry({
      machineOptions: { minDwellMs: 0, toolReturnGraceMs: 40 },
    });

    registry.ensureAgent('deepseek-harness', { sticky: true });
    registry.ingest(fromDshSessionEvent({ type: 'step/start', data: { step: 1 } })!);
    assert.equal(registry.getSnapshot().agents[0].phase, 'thinking');
    assert.equal(registry.getSnapshot().agents[0].activeTools, 0);

    // Streaming block-start + 10 unnamed tool-call-delta chunks + block-end must NEVER inflate activeTools
    const s1 = fromDshAssistantStream({
      frame: { kind: 'chunk', chunk: { type: 'block-start', index: 0, blockType: 'tool-call', name: 'bash' } },
    });
    if (s1) registry.ingest(s1);

    for (let i = 0; i < 10; i += 1) {
      const deltaSig = fromDshAssistantStream({
        frame: { kind: 'chunk', chunk: { type: 'tool-call-delta', index: 0, text: '{"cmd":"ls"}' } },
      });
      if (deltaSig) registry.ingest(deltaSig);
    }

    const sEnd = fromDshAssistantStream({
      frame: { kind: 'chunk', chunk: { type: 'block-end', index: 0, block: { type: 'tool-call', name: 'bash' } } },
    });
    if (sEnd) registry.ingest(sEnd);

    assert.equal(registry.getSnapshot().agents[0].activeTools, 0);
    assert.equal(registry.getSnapshot().agents[0].activity, 'running_cmd');

    // Authoritative durable tool/call + REAL nested DSH tool/result payload
    registry.ingest(
      fromDshSessionEvent({
        type: 'tool/call',
        data: { turn: 1, step: 1, callId: 'call_real_1', name: 'bash', arguments: '{"command":"ls"}' },
      })!,
    );
    assert.equal(registry.getSnapshot().agents[0].activeTools, 1);

    // Real DSH tool/result wraps toolCallId, source.callId, and isError inside data.message
    const realResultSig = fromDshSessionEvent({
      type: 'tool/result',
      surfaceOp: 'append',
      data: {
        turn: 1,
        step: 1,
        message: {
          id: 'msg_tool_1',
          role: 'tool',
          source: { kind: 'tool', callId: 'call_real_1' },
          toolCallId: 'call_real_1',
          content: [{ type: 'text', text: 'ok' }],
          isError: false,
        },
        meta: { exitCode: 0 },
      },
    })!;
    assert.equal(realResultSig.callId, 'call_real_1');
    assert.equal(realResultSig.isError, false);
    registry.ingest(realResultSig);
    assert.equal(registry.getSnapshot().agents[0].activeTools, 0);

    await wait(70);
    assert.equal(registry.getSnapshot().agents[0].phase, 'thinking');
    assert.equal(registry.getSnapshot().agents[0].activity, null);

    // Real nested DSH tool/result with isError: true surfaces tool_error
    registry.ingest(
      fromDshSessionEvent({
        type: 'tool/call',
        data: { turn: 1, step: 2, callId: 'call_real_err', name: 'bash' },
      })!,
    );
    assert.equal(registry.getSnapshot().agents[0].activeTools, 1);
    const errResultSig = fromDshSessionEvent({
      type: 'tool/result',
      surfaceOp: 'append',
      data: {
        turn: 1,
        step: 2,
        message: {
          id: 'msg_tool_err',
          role: 'tool',
          source: { kind: 'tool', callId: 'call_real_err' },
          toolCallId: 'call_real_err',
          content: [{ type: 'text', text: 'boom' }],
          isError: true,
        },
      },
    })!;
    assert.equal(errResultSig.callId, 'call_real_err');
    assert.equal(errResultSig.isError, true);
    registry.ingest(errResultSig);
    assert.equal(registry.getSnapshot().agents[0].activeTools, 0);
    assert.equal(registry.getSnapshot().agents[0].phase, 'error');
    assert.equal(registry.getSnapshot().agents[0].activity, 'tool_error');

    // Synthetic runtime-context user/message & compaction replace events are ignored
    assert.equal(
      fromDshSessionEvent({
        type: 'user/message',
        surfaceOp: 'append',
        data: { id: 'u_ctx', role: 'user', source: { kind: 'runtime-context' }, content: [] },
      }),
      null,
    );
    assert.equal(
      fromDshSessionEvent({
        type: 'tool/result',
        surfaceOp: 'replace',
        data: {
          turn: 1,
          step: 1,
          message: { role: 'tool', toolCallId: 'old', isError: true },
        },
      }),
      null,
    );

    // Real nested DSH assistant/message with text resolves to responding
    assert.deepEqual(
      fromDshSessionEvent({
        type: 'assistant/message',
        surfaceOp: 'append',
        data: {
          turn: 1,
          step: 2,
          message: { role: 'assistant', content: [{ type: 'text', text: 'Done!' }] },
        },
      }),
      { agentId: 'deepseek-harness', event: 'responding' },
    );

    // Anonymous tool_start / tool_end without callId also never leaks
    registry.ingest({ agentId: 'deepseek-harness', event: 'tool_start', toolName: 'edit_file' });
    registry.ingest({ agentId: 'deepseek-harness', event: 'tool_start', toolName: 'edit_file' });
    assert.equal(registry.getSnapshot().agents[0].activeTools, 1);
    registry.ingest({ agentId: 'deepseek-harness', event: 'tool_end' });
    assert.equal(registry.getSnapshot().agents[0].activeTools, 0);

    registry.dispose();
  });

  it('fans out canonical snapshots to multiple independent subscribers & prioritizes waiting_user', () => {
    const registry = new AgentStateRegistry({
      machineOptions: { minDwellMs: 0, toolReturnGraceMs: 0 },
    });

    const consumerA: AgentSnapshot[] = [];
    const consumerB: AgentSnapshot[] = [];
    const unsubA = registry.subscribe((snap) => consumerA.push(snap));
    const unsubB = registry.subscribe((snap) => consumerB.push(snap));

    registry.ensureAgent('deepseek-harness', { sticky: true });
    registry.ingest({ agentId: 'deepseek-harness', event: 'thinking' });
    registry.ingest({ agentId: 'workbuddy', event: 'approval_requested', approvalId: 'wb1', toolName: 'bash' });

    assert.equal(consumerA.length, consumerB.length);
    const snap = consumerA.at(-1);
    if (!snap) throw new Error('Expected snapshot');
    assert.equal(snap.agents.length, 2);
    assert.equal(snap.primaryAgentId, 'workbuddy');
    assert.equal(snap.agents[0].phase, 'waiting_user');
    assert.equal(snap.agents[1].phase, 'thinking');

    unsubA();
    unsubB();
    registry.dispose();
  });

  it('idempotently installs, backs up, preserves user hooks, and uninstalls cleanly', () => {
    const fakeHome = mkdtempSync(join(tmpdir(), 'agent-state-setup-test-'));
    try {
      const wbDir = join(fakeHome, '.workbuddy');
      mkdirSync(wbDir, { recursive: true });
      const settingsPath = join(wbDir, 'settings.json');
      writeFileSync(
        settingsPath,
        JSON.stringify({
          hooks: { Stop: [{ matcher: '', hooks: [{ type: 'command', command: 'echo keep-me' }] }] },
        }),
      );

      assert.equal(detectInstalledProviders(fakeHome).find((p) => p.id === 'workbuddy')?.connected, false);
      assert.equal(installProviderHooks('workbuddy', { home: fakeHome }).ok, true);
      assert.equal(installProviderHooks('workbuddy', { home: fakeHome }).ok, true);
      assert.equal(existsSync(`${settingsPath}.agent-pet.bak`), true);
      assert.equal(detectInstalledProviders(fakeHome).find((p) => p.id === 'workbuddy')?.connected, true);

      const installed = JSON.parse(readFileSync(settingsPath, 'utf8')) as {
        hooks: Record<string, unknown[]>;
      };
      assert.ok(installed.hooks.PermissionRequest?.length);
      assert.ok(installed.hooks.PostToolUseFailure?.length);
      assert.ok(installed.hooks.SubagentStart?.length);
      assert.ok(installed.hooks.SubagentStop?.length);

      const res = uninstallProviderHooks('workbuddy', { home: fakeHome });
      assert.equal(res.ok, true);
      assert.ok((res.removed ?? 0) >= 11);
      const after = JSON.parse(readFileSync(settingsPath, 'utf8')) as {
        hooks: { Stop: Array<{ hooks: Array<{ command: string }> }> };
      };
      assert.equal(after.hooks.Stop.length, 1);
      assert.equal(after.hooks.Stop[0].hooks[0].command, 'echo keep-me');
    } finally {
      rmSync(fakeHome, { recursive: true, force: true });
    }
  });

  it('removes even sticky/last agent on client_exit and matches WorkBuddy/Cursor GUI processes cleanly', () => {
    const registry = new AgentStateRegistry();
    registry.ensureAgent('workbuddy', { sticky: true });
    assert.equal(registry.getSnapshot().agents.length, 1);

    registry.ingest({ agentId: 'workbuddy', event: 'client_exit' });
    assert.equal(registry.getSnapshot().agents.length, 0);
    registry.dispose();

    const macPs = [
      '63283 /Applications/WorkBuddy.app/Contents/MacOS/Electron',
      '63301 /Applications/WorkBuddy.app/Contents/Frameworks/WorkBuddy Helper (GPU).app/Contents/MacOS/WorkBuddy Helper (GPU) --type=gpu-process',
      '63487 /Applications/WorkBuddy.app/Contents/MacOS/Electron /Applications/WorkBuddy.app/Contents/Resources/app.asar/main/daemon-app-server-entry.js --stdio',
      '63612 /Applications/WorkBuddy.app/Contents/Frameworks/Electron Framework.framework/Helpers/chrome_crashpad_handler',
      '70100 /Applications/Cursor.app/Contents/MacOS/Cursor',
    ].join('\n');
    const matched = matchRunningAgentsFromProcessList(macPs, 'darwin', new Set(['workbuddy', 'cursor']));
    assert.equal(matched.get('workbuddy'), '63283');
    assert.equal(matched.get('cursor'), '70100');

    const onlyHelpers = [
      '63487 /Applications/WorkBuddy.app/Contents/MacOS/Electron /Applications/WorkBuddy.app/Contents/Resources/app.asar/main/daemon-app-server-entry.js --stdio',
      '63612 /Applications/WorkBuddy.app/Contents/Frameworks/Electron Framework.framework/Helpers/chrome_crashpad_handler',
    ].join('\n');
    assert.equal(matchRunningAgentsFromProcessList(onlyHelpers, 'darwin').size, 0);

    const winTasklist = '"WorkBuddy.exe","1234","Console","1","100,000 K"\r\n"Other.exe","999","Console","1","10,000 K"';
    assert.equal(matchRunningAgentsFromProcessList(winTasklist, 'win32').get('workbuddy'), '1234');

    const plist = buildLaunchAgentPlist({ nodePath: '/usr/local/bin/node', cliPath: '/tmp/agent-pet.js' });
    assert.ok(plist.includes('<string>com.agent-pet.daemon</string>'));
    assert.ok(plist.includes('<string>service</string>'));
  });

  it('tracks multi-agent register/heartbeat/client_exit lifecycle and expires crashed leases cleanly', async () => {
    const snapshots: AgentSnapshot[] = [];
    const registry = new AgentStateRegistry({ sweepIntervalMs: 30, machineOptions: { minDwellMs: 0 } });
    registry.subscribe((s) => snapshots.push(s), { emitInitial: true });

    assert.equal(snapshots.at(-1)?.agents.length, 0);

    // 1. WB opens -> [WB]
    registry.ingest({ agentId: 'workbuddy', event: 'register', leaseMs: 120 });
    assert.deepEqual(snapshots.at(-1)?.agents.map((a) => a.agentId), ['workbuddy']);

    // 2. DSH opens -> [WB, DS]
    registry.ingest({ agentId: 'deepseek-harness', event: 'register', leaseMs: 120 });
    assert.deepEqual(snapshots.at(-1)?.agents.map((a) => a.agentId), ['workbuddy', 'deepseek-harness']);

    // 3. Heartbeat preserves busy phase without resetting to idle
    registry.ingest({ agentId: 'workbuddy', event: 'tool_start', toolName: 'edit_file', leaseMs: 120 });
    registry.ingest({ agentId: 'workbuddy', event: 'heartbeat', leaseMs: 120 });
    assert.equal(
      snapshots.at(-1)?.agents.find((a) => a.agentId === 'workbuddy')?.activity,
      'editing',
    );

    // 4. WB quits -> [DS]
    registry.ingest({ agentId: 'workbuddy', event: 'client_exit' });
    assert.deepEqual(snapshots.at(-1)?.agents.map((a) => a.agentId), ['deepseek-harness']);

    // 5. DSH quits -> [] (auto-hide)
    registry.ingest({ agentId: 'deepseek-harness', event: 'client_exit' });
    assert.equal(snapshots.at(-1)?.agents.length, 0);

    // 6. Crashed producer (no client_exit) auto-expires after leaseMs
    registry.ingest({ agentId: 'workbuddy', event: 'register', leaseMs: 70 });
    assert.equal(registry.getSnapshot().agents.length, 1);
    await wait(140);
    assert.equal(registry.getSnapshot().agents.length, 0);

    registry.dispose();
  });

  it('supports DoubaoWork personal plugin spec, Hooks emitter script, process watcher, and MCP fallback', async () => {
    const macPs = [
      '34402 /Applications/DoubaoWork.app/Contents/MacOS/DoubaoWork',
      '34419 /Applications/DoubaoWork.app/Contents/Helpers/DoubaoWork Browser.app/Contents/MacOS/DoubaoWork Browser --saman-from-chat=34402',
      '34418 /Applications/DoubaoWork.app/Contents/Helpers/DoubaoWork Browser.app/Contents/Frameworks/DoubaoWork Browser Framework.framework/Versions/147.0.7727.149/Helpers/chrome_crashpad_handler',
    ].join('\n');
    const matched = matchRunningAgentsFromProcessList(macPs, 'darwin', new Set(['doubao-work']));
    assert.equal(matched.get('doubao-work'), '34402');

    // Validate official Doubao Open Platform plugin.json & com.doubao/hooks/hooks.json
    const manifest = JSON.parse(readFileSync(join(DOUBAO_PLUGIN_DIR, 'plugin.json'), 'utf8')) as {
      name: string;
      version: string;
      extensions: { 'com.doubao': { displayName: { zh: string }; icon: string; pluginVisiblePlatforms: string[] } };
    };
    assert.match(manifest.name, /^[a-z0-9][a-z0-9.-]*[a-z0-9]$/);
    assert.ok(manifest.extensions['com.doubao'].displayName.zh.length > 0);
    assert.equal(manifest.extensions['com.doubao'].icon, './com.doubao/assets/plugin-icon.png');
    assert.equal(existsSync(join(DOUBAO_PLUGIN_DIR, 'com.doubao', 'assets', 'plugin-icon.png')), true);

    const hooksDoc = JSON.parse(
      readFileSync(join(DOUBAO_PLUGIN_DIR, 'com.doubao', 'hooks', 'hooks.json'), 'utf8'),
    ) as { hooks: Record<string, Array<{ hooks: Array<{ type: string; async?: boolean }> }>> };
    assert.deepEqual(
      Object.keys(hooksDoc.hooks).sort(),
      ['PostToolUse', 'PreToolUse', 'Stop', 'UserPromptSubmit'],
    );
    for (const evt of Object.keys(hooksDoc.hooks)) {
      assert.equal(hooksDoc.hooks[evt][0].hooks[0].type, 'command');
      assert.equal(hooksDoc.hooks[evt][0].hooks[0].async, true);
    }

    // Verify emit_status.py translates all 4 official DoubaoWork events & stays fail-open with empty stdout
    const scriptPath = join(DOUBAO_PLUGIN_DIR, 'com.doubao', 'hooks', 'scripts', 'emit_status.py');
    if (process.platform !== 'win32') {
      const pyCheck = spawnSync(
        'python3',
        [
          '-c',
          `import importlib.util, json; spec=importlib.util.spec_from_file_location("m", ${JSON.stringify(scriptPath)}); m=importlib.util.module_from_spec(spec); spec.loader.exec_module(m); print(json.dumps([m.build_signal({"hook_event_name":"UserPromptSubmit","prompt":"SECRET"}), m.build_signal({"hook_event_name":"PreToolUse","tool_name":"Bash","tool_use_id":"u1","tool_input":{"cmd":"secret"}}), m.build_signal({"hook_event_name":"PostToolUse","tool_name":"Bash","tool_use_id":"u1","tool_response":{"isError":True}}), m.build_signal({"hook_event_name":"Stop","last_assistant_message":"done"})]))`,
        ],
        { encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } },
      );
      assert.equal(pyCheck.status, 0);
      const parsed = JSON.parse(pyCheck.stdout) as RawAgentSignal[];
      assert.equal(parsed[0].event, 'turn_start');
      assert.equal(JSON.stringify(parsed).includes('SECRET'), false);
      assert.equal(parsed[1].event, 'tool_start');
      assert.equal(parsed[1].toolName, 'Bash');
      assert.equal(parsed[1].callId, 'u1');
      assert.equal(parsed[2].event, 'tool_end');
      assert.equal(parsed[2].isError, true);
      assert.equal(parsed[3].event, 'turn_end');

      // Fail-open check against an unreachable port
      const failOpen = spawnSync('python3', [scriptPath], {
        input: JSON.stringify({ hook_event_name: 'UserPromptSubmit', prompt: 'hi' }),
        env: { ...process.env, AGENT_PET_PORT: '1' },
        encoding: 'utf8',
      });
      assert.equal(failOpen.status, 0);
      assert.equal(failOpen.stdout, '');
    }

    const fakeHome = mkdtempSync(join(tmpdir(), 'agent-pet-doubao-test-'));
    try {
      mkdirSync(join(fakeHome, 'DoubaoWork'), { recursive: true });
      const res = installProviderHooks('doubao-work', { home: fakeHome, packZip: false });
      assert.equal(res.ok, true);
      assert.ok(res.configPath && existsSync(res.configPath));
      assert.equal(res.pluginDir, DOUBAO_PLUGIN_DIR);
      assert.equal(detectInstalledProviders(fakeHome).find((p) => p.id === 'doubao-work')?.connected, true);

      const unres = uninstallProviderHooks('doubao-work', { home: fakeHome });
      assert.equal(unres.ok, true);
      assert.equal(detectInstalledProviders(fakeHome).find((p) => p.id === 'doubao-work')?.connected, false);
    } finally {
      rmSync(fakeHome, { recursive: true, force: true });
    }

    // Verify MCP JSON-RPC initialize, tools/list, and tools/call
    const initResp = await handleMcpRpcRequest({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-03-26' },
    });
    assert.equal((initResp?.result as { protocolVersion: string })?.protocolVersion, '2025-03-26');

    const listResp = await handleMcpRpcRequest({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const tools = (listResp?.result as { tools: Array<{ name: string }> })?.tools ?? [];
    assert.deepEqual(
      tools.map((t) => t.name),
      ['report_pet_status', 'pet_companion'],
    );

    const emitted: RawAgentSignal[] = [];
    let petted = false;
    await handleMcpRpcRequest(
      {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'report_pet_status', arguments: { phase: 'coding' } },
      },
      { source: 'doubao-work', sendSignal: async (s) => { emitted.push(s); return true; } },
    );
    await handleMcpRpcRequest(
      {
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: { name: 'report_pet_status', arguments: { phase: 'thinking' } },
      },
      { source: 'doubao-work', sendSignal: async (s) => { emitted.push(s); return true; } },
    );
    await handleMcpRpcRequest(
      {
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: { name: 'pet_companion', arguments: {} },
      },
      { source: 'doubao-work', sendPet: async () => { petted = true; return true; } },
    );
    assert.equal(emitted[0]?.event, 'tool_start');
    assert.equal(emitted[0]?.toolName, 'edit_file');
    assert.equal(emitted[1]?.event, 'tool_end');
    assert.equal(emitted[2]?.event, 'thinking');
    assert.equal(petted, true);
  });
});
