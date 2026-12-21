/**
 * Abstracted Cyber Cat action states (decoupled from raw streaming text/logs).
 * @typedef {
 *   | 'idle'
 *   | 'listening'
 *   | 'thinking'
 *   | 'waiting_approval'
 *   | 'reading'
 *   | 'searching'
 *   | 'coding'
 *   | 'running_cmd'
 *   | 'delegating'
 *   | 'using_tool'
 *   | 'responding'
 *   | 'done'
 *   | 'error'
 *   | 'sleeping'
 * } PetAction
 */

/**
 * Payload sent over NDJSON IPC to the desktop pet renderer.
 * @typedef {Object} PetMessage
 * @property {'state' | 'config' | 'pet' | 'quit'} kind
 * @property {PetAction} [state]
 * @property {string} [caption]
 * @property {number} [turn]
 * @property {number} [step]
 * @property {number} [activeTools]
 * @property {number} [pendingApprovals]
 * @property {number} [timestamp]
 */

/**
 * Curated short captions for each abstracted Cyber Cat action.
 * Empty string means no pill is shown (idle / sleeping).
 * @type {Record<PetAction, string>}
 */
export const DEFAULT_CAPTIONS = {
  idle: '',
  listening: '收到指令！',
  thinking: '烧脑思考中...',
  waiting_approval: '等你授权哦~',
  reading: '翻阅资料中...',
  searching: '雷达检索中...',
  coding: '疯狂敲代码中...',
  running_cmd: '执行命令中...',
  delegating: '召唤分身协作...',
  using_tool: '调用工具中...',
  responding: '整理回复中...',
  done: '搞定啦！',
  error: '哎呀，卡壳了！',
  sleeping: '',
};

const DEFAULT_OPTIONS = {
  /** Minimum dwell time (ms) before switching between normal working actions to avoid jitter */
  minDwellMs: 1500,
  /** Brief grace hold (ms) after a tool finishes before falling back to thinking */
  toolReturnGraceMs: 480,
  /** How long to hold the celebration pose after turn/end */
  doneDurationMs: 3800,
  /** How long to hold the startled pose after an error */
  errorDurationMs: 4200,
  /** Idle duration (ms) before curling up to sleep */
  sleepAfterMs: 45000,
};

/**
 * Actions that preempt normal dwell timing immediately because the user should notice right away.
 */
const URGENT_ACTIONS = new Set(['waiting_approval', 'error', 'done']);

/**
 * Map a DeepSeek Harness tool name to an abstracted Cyber Cat action.
 * @param {string} toolName
 * @returns {'waiting_approval' | 'running_cmd' | 'delegating' | 'coding' | 'searching' | 'reading' | 'using_tool'}
 */
export function mapToolToAction(toolName) {
  const lower = String(toolName || '').toLowerCase();
  if (/(ask_user|ask-user|confirm|approval|approve|permission)/.test(lower)) return 'waiting_approval';
  if (/(bash|shell|exec|terminal|cmd|pty|run_command|\bsh\b)/.test(lower)) return 'running_cmd';
  if (/(subagent|agent|spawn|delegate|swarm|task)/.test(lower)) return 'delegating';
  if (/(edit|write|patch|replace|create_file|save|str_replace|apply_diff)/.test(lower)) return 'coding';
  if (/(search|grep|rg|query|web|browse|fetch|http|curl|find_by_name)/.test(lower)) return 'searching';
  if (/(read|view|list|ls|glob|find|fs|file|cat|tree|dir)/.test(lower)) return 'reading';
  return 'using_tool';
}

/**
 * Pure state machine translating DeepSeek Harness session, approval, assistant-stream,
 * and tool events into smoothly paced, deduplicated Cyber Cat actions + curated captions.
 */
export class PetStateMachine {
  /**
   * @param {(msg: PetMessage) => void} emit
   * @param {Partial<typeof DEFAULT_OPTIONS> & { captions?: Partial<Record<PetAction, string>> }} [options]
   */
  constructor(emit, options = {}) {
    this.emit = emit;
    const { captions = {}, ...rest } = options;
    this.options = { ...DEFAULT_OPTIONS, ...rest };
    this.captions = { ...DEFAULT_CAPTIONS, ...captions };

    /** @type {PetAction} */
    this.state = 'idle';
    this.turn = 0;
    this.step = 0;
    /** @type {Map<string, PetAction>} */
    this.activeTools = new Map();
    /** @type {Map<string, { toolName: string, callId: string }>} */
    this.pendingApprovals = new Map();

    this._lastTransitionAt = 0;
    /** @type {PetAction | null} */
    this._queuedAction = null;
    this._dwellTimer = null;
    this._graceTimer = null;
    this._settleTimer = null;
    this._sleepTimer = null;

    this._scheduleSleep();
  }

  /**
   * Handle a DeepSeek Harness `session/event` payload.
   * @param {any} event
   */
  handleSessionEvent(event) {
    if (!event || typeof event !== 'object') return;
    const type = event.type;
    const data = event.data ?? event;

    switch (type) {
      case 'turn/start': {
        this._clearAllTimers();
        this.turn = typeof data.turn === 'number' ? data.turn : this.turn + 1;
        this.step = 0;
        this.activeTools.clear();
        this.pendingApprovals.clear();
        // Wake smoothly from idle/sleep into listening immediately
        this._requestAction('listening', { immediate: this.state === 'idle' || this.state === 'sleeping' });
        break;
      }

      case 'user/message': {
        this._clearSleepAndSettle();
        if (this.pendingApprovals.size === 0 && (this.state === 'idle' || this.state === 'sleeping')) {
          this._requestAction('listening', { immediate: true });
        }
        break;
      }

      case 'step/start': {
        this._clearSleepAndSettle();
        this.step = typeof data.step === 'number' ? data.step : this.step + 1;
        if (this.pendingApprovals.size === 0 && this.activeTools.size === 0) {
          this._requestAction('thinking');
        }
        break;
      }

      case 'approval/asked': {
        this.handleApprovalAsked(data);
        break;
      }

      case 'approval/decided': {
        this.handleApprovalDecided(data);
        break;
      }

      case 'tool/call': {
        this._clearSleepAndSettle();
        this._clearGraceTimer();
        const callId = String(data.callId ?? data.id ?? `${Date.now()}-${Math.random()}`);
        const toolName = String(data.name ?? data.toolName ?? 'tool');
        const action = mapToolToAction(toolName);
        this.activeTools.set(callId, action);

        if (action === 'waiting_approval') {
          this._requestAction('waiting_approval', { immediate: true });
        } else if (this.pendingApprovals.size === 0) {
          this._requestAction(action);
        }
        break;
      }

      case 'tool/result': {
        const callId = data.callId != null ? String(data.callId) : null;
        if (callId) {
          this.activeTools.delete(callId);
          // Clean up any lingering approval associated with this callId
          for (const [approvalId, info] of this.pendingApprovals.entries()) {
            if (info.callId && info.callId === callId) {
              this.pendingApprovals.delete(approvalId);
            }
          }
        }

        if (this.pendingApprovals.size > 0) {
          this._requestAction('waiting_approval', { immediate: true });
          break;
        }

        const isError = Boolean(data.isError ?? data.error);
        if (isError) {
          this._clearGraceTimer();
          this._requestAction('error', { immediate: true, force: true });
          if (this.activeTools.size === 0) {
            this._scheduleSettle('idle', this.options.errorDurationMs);
          }
          break;
        }

        if (this.activeTools.size > 0) {
          const nextAction = this.activeTools.values().next().value;
          this._requestAction(nextAction);
        } else {
          // Hold briefly before dropping back to thinking so consecutive tool calls transition cleanly
          this._scheduleToolReturnToThinking();
        }
        break;
      }

      case 'assistant/message': {
        if (this.pendingApprovals.size > 0) break;
        const blocks = Array.isArray(data.content)
          ? data.content
          : Array.isArray(data.blocks)
            ? data.blocks
            : [];
        const hasToolCall = blocks.some(
          (b) => b && (b.type === 'tool-call' || b.type === 'tool_use'),
        );
        if (hasToolCall || this.activeTools.size > 0) break;

        const hasText = blocks.some(
          (b) => b && b.type === 'text' && typeof b.text === 'string' && b.text.trim().length > 0,
        );
        if (hasText) {
          this._clearGraceTimer();
          this._requestAction('responding');
        }
        break;
      }

      case 'step/end': {
        if (data.error) {
          this._clearGraceTimer();
          this._requestAction('error', { immediate: true, force: true });
          this._scheduleSettle('idle', this.options.errorDurationMs);
        }
        break;
      }

      case 'turn/end': {
        this._clearAllTimers();
        this.activeTools.clear();
        this.pendingApprovals.clear();
        const reason = String(data.reason?.kind ?? data.reason ?? 'completed').toLowerCase();
        if (reason.includes('error') || reason.includes('fail')) {
          this._requestAction('error', { immediate: true, force: true });
          this._scheduleSettle('idle', this.options.errorDurationMs);
        } else if (reason.includes('abort') || reason.includes('cancel')) {
          this._requestAction('idle', { immediate: true });
          this._scheduleSleep();
        } else {
          this._requestAction('done', { immediate: true, force: true });
          this._scheduleSettle('idle', this.options.doneDurationMs);
        }
        break;
      }

      default:
        break;
    }
  }

  /**
   * Handle DeepSeek Harness `approval/asked` audit event.
   * Immediately enters the dedicated `waiting_approval` action so the user notices!
   * @param {any} data
   */
  handleApprovalAsked(data) {
    this._clearSleepAndSettle();
    this._clearGraceTimer();
    const id = String(data?.id ?? data?.requestId ?? data?.callId ?? `approval-${Date.now()}`);
    const toolName = String(data?.toolName ?? data?.tool ?? data?.name ?? '');
    const callId = String(data?.callId ?? '');
    this.pendingApprovals.set(id, { toolName, callId });
    this._requestAction('waiting_approval', { immediate: true });
  }

  /**
   * Handle DeepSeek Harness `approval/decided` audit event.
   * Resumes tool action if approved, or transitions smoothly back if rejected/cancelled.
   * @param {any} data
   */
  handleApprovalDecided(data) {
    const id = data?.id ?? data?.requestId ?? data?.callId;
    let decidedInfo = null;
    if (id != null && this.pendingApprovals.has(String(id))) {
      decidedInfo = this.pendingApprovals.get(String(id));
      this.pendingApprovals.delete(String(id));
    } else if (this.pendingApprovals.size > 0) {
      const firstKey = this.pendingApprovals.keys().next().value;
      decidedInfo = this.pendingApprovals.get(firstKey);
      this.pendingApprovals.delete(firstKey);
    }

    if (this.pendingApprovals.size > 0) {
      this._requestAction('waiting_approval', { immediate: true });
      return;
    }

    const outcome = String(data?.outcome ?? data?.decision ?? 'allowed').toLowerCase();
    if (outcome.includes('reject') || outcome.includes('deny') || outcome.includes('cancel')) {
      this._requestAction('thinking', { immediate: true });
      return;
    }

    // Approved! Dive right into the approved tool's action
    const toolName = String(data?.toolName ?? decidedInfo?.toolName ?? '');
    if (toolName) {
      const toolAction = mapToolToAction(toolName);
      this._requestAction(toolAction === 'waiting_approval' ? 'using_tool' : toolAction, {
        immediate: true,
      });
    } else if (this.activeTools.size > 0) {
      const nextAction = this.activeTools.values().next().value;
      this._requestAction(nextAction === 'waiting_approval' ? 'using_tool' : nextAction, {
        immediate: true,
      });
    } else {
      this._requestAction('thinking', { immediate: true });
    }
  }

  /**
   * Handle a DeepSeek Harness `agent/assistant-stream` live frame payload.
   * @param {any} payload
   */
  handleAssistantStream(payload) {
    if (!payload || typeof payload !== 'object') return;
    if (this.pendingApprovals.size > 0) return;

    const frame = payload.frame ?? payload;
    if (!frame || typeof frame !== 'object') return;

    const kind = frame.kind ?? frame.type;

    if (kind === 'start') {
      this._clearSleepAndSettle();
      if (typeof frame.turn === 'number') this.turn = frame.turn;
      if (typeof frame.step === 'number') this.step = frame.step;
      if (this.activeTools.size === 0) {
        this._requestAction('thinking');
      }
      return;
    }

    if (kind === 'end') {
      return;
    }

    const chunk = frame.chunk ?? frame;
    if (!chunk || typeof chunk !== 'object') return;

    switch (chunk.type) {
      case 'block-start': {
        this._clearSleepAndSettle();
        const blockType = chunk.blockType ?? chunk.block?.type;
        if (blockType === 'reasoning' || blockType === 'thinking') {
          if (this.activeTools.size === 0) this._requestAction('thinking');
        } else if (blockType === 'tool-call' || blockType === 'tool_use') {
          const toolName = String(chunk.name ?? chunk.toolName ?? chunk.block?.name ?? 'tool');
          this._clearGraceTimer();
          this._requestAction(mapToolToAction(toolName));
        } else if (blockType === 'text') {
          this._clearGraceTimer();
          this._requestAction('responding');
        }
        break;
      }

      case 'reasoning-delta':
      case 'thinking-delta': {
        this._clearSleepAndSettle();
        if (this.activeTools.size === 0) {
          this._requestAction('thinking');
        }
        break;
      }

      case 'tool-call-delta':
      case 'tool_call_delta': {
        this._clearSleepAndSettle();
        this._clearGraceTimer();
        const toolName = String(chunk.name ?? chunk.toolName ?? 'tool');
        this._requestAction(mapToolToAction(toolName));
        break;
      }

      case 'text-delta': {
        this._clearSleepAndSettle();
        this._clearGraceTimer();
        this._requestAction('responding');
        break;
      }

      case 'block-end': {
        const block = chunk.block;
        if (block?.type === 'tool-call' || block?.type === 'tool_use') {
          const toolName = String(block.name ?? 'tool');
          this._clearGraceTimer();
          this._requestAction(mapToolToAction(toolName));
        }
        break;
      }

      default:
        break;
    }
  }

  /**
   * Handle direct `tools/result` Cordis events if fired outside session/event.
   * @param {any} _exec
   * @param {any} result
   */
  handleToolResult(_exec, result) {
    if (!result || !result.isError) return;
    if (this.pendingApprovals.size > 0) return;
    this._clearGraceTimer();
    this._requestAction('error', { immediate: true, force: true });
    this._scheduleSettle('idle', this.options.errorDurationMs);
  }

  /**
   * Handle model / request errors.
   * @param {unknown} _error
   */
  handleError(_error) {
    this._clearAllTimers();
    this.activeTools.clear();
    this.pendingApprovals.clear();
    this._requestAction('error', { immediate: true, force: true });
    this._scheduleSettle('idle', this.options.errorDurationMs);
  }

  /**
   * Dispose all active timers cleanly.
   */
  dispose() {
    this._clearAllTimers();
  }

  /**
   * Request a transition to `nextAction`, enforcing `minDwellMs` pacing for normal
   * working states while allowing urgent states (`waiting_approval`, `error`, `done`)
   * to preempt immediately.
   *
   * @param {PetAction} nextAction
   * @param {{ immediate?: boolean, force?: boolean }} [opts]
   */
  _requestAction(nextAction, opts = {}) {
    // Pending user approval always takes top precedence until resolved
    if (this.pendingApprovals.size > 0 && nextAction !== 'waiting_approval' && nextAction !== 'idle' && nextAction !== 'done' && nextAction !== 'error') {
      return;
    }

    const immediate = Boolean(
      opts.immediate ||
      URGENT_ACTIONS.has(nextAction) ||
      this.state === 'idle' ||
      this.state === 'sleeping' ||
      this.options.minDwellMs <= 0,
    );

    if (immediate) {
      this._clearDwellTimer();
      this._queuedAction = null;
      this._commitAction(nextAction, { force: opts.force });
      return;
    }

    // If we are already in this action, cancel any pending switch away from it
    if (this.state === nextAction) {
      this._clearDwellTimer();
      this._queuedAction = null;
      return;
    }

    const now = Date.now();
    const elapsed = now - this._lastTransitionAt;
    const remaining = this.options.minDwellMs - elapsed;

    if (remaining <= 0) {
      this._clearDwellTimer();
      this._queuedAction = null;
      this._commitAction(nextAction, { force: opts.force });
      return;
    }

    // Queue the latest desired state and let the current animation breathe for `remaining` ms
    this._queuedAction = nextAction;
    if (!this._dwellTimer) {
      this._dwellTimer = setTimeout(() => {
        this._dwellTimer = null;
        const pending = this._queuedAction;
        this._queuedAction = null;
        if (pending && pending !== this.state) {
          this._commitAction(pending);
        }
      }, remaining);
      this._dwellTimer.unref?.();
    }
  }

  /**
   * Emit the transition over IPC.
   * @param {PetAction} nextAction
   * @param {{ force?: boolean }} [opts]
   */
  _commitAction(nextAction, opts = {}) {
    if (!opts.force && this.state === nextAction) {
      return;
    }
    this.state = nextAction;
    this._lastTransitionAt = Date.now();
    /** @type {PetMessage} */
    const msg = {
      kind: 'state',
      state: nextAction,
      caption: this.captions[nextAction] ?? '',
      turn: this.turn,
      step: this.step,
      activeTools: this.activeTools.size,
      pendingApprovals: this.pendingApprovals.size,
      timestamp: this._lastTransitionAt,
    };
    this.emit(msg);
  }

  _scheduleToolReturnToThinking() {
    this._clearGraceTimer();
    if (!this.options.toolReturnGraceMs || this.options.toolReturnGraceMs <= 0) {
      this._requestAction('thinking');
      return;
    }
    this._graceTimer = setTimeout(() => {
      this._graceTimer = null;
      if (this.pendingApprovals.size === 0 && this.activeTools.size === 0 && this.state !== 'idle' && this.state !== 'done' && this.state !== 'responding') {
        this._requestAction('thinking');
      }
    }, this.options.toolReturnGraceMs);
    this._graceTimer.unref?.();
  }

  /**
   * @param {PetAction} targetAction
   * @param {number} delayMs
   */
  _scheduleSettle(targetAction, delayMs) {
    if (this._settleTimer) clearTimeout(this._settleTimer);
    this._settleTimer = setTimeout(() => {
      this._settleTimer = null;
      if (this.pendingApprovals.size > 0) return;
      this._requestAction(targetAction, { immediate: true });
      if (targetAction === 'idle') {
        this._scheduleSleep();
      }
    }, delayMs);
    this._settleTimer.unref?.();
  }

  _scheduleSleep() {
    if (this._sleepTimer) clearTimeout(this._sleepTimer);
    if (!this.options.sleepAfterMs || this.options.sleepAfterMs <= 0) return;
    this._sleepTimer = setTimeout(() => {
      this._sleepTimer = null;
      if (this.state === 'idle' && this.pendingApprovals.size === 0) {
        this._requestAction('sleeping', { immediate: true });
      }
    }, this.options.sleepAfterMs);
    this._sleepTimer.unref?.();
  }

  _clearDwellTimer() {
    if (this._dwellTimer) {
      clearTimeout(this._dwellTimer);
      this._dwellTimer = null;
    }
  }

  _clearGraceTimer() {
    if (this._graceTimer) {
      clearTimeout(this._graceTimer);
      this._graceTimer = null;
    }
  }

  _clearSleepAndSettle() {
    if (this._settleTimer) {
      clearTimeout(this._settleTimer);
      this._settleTimer = null;
    }
    if (this._sleepTimer) {
      clearTimeout(this._sleepTimer);
      this._sleepTimer = null;
    }
  }

  _clearAllTimers() {
    this._clearDwellTimer();
    this._clearGraceTimer();
    this._clearSleepAndSettle();
    this._queuedAction = null;
  }
}
