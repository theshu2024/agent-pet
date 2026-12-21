/**
 * Abstracted Cyber Cat action states (decoupled from raw streaming text/logs).
 * @typedef {
 *   | 'idle'
 *   | 'listening'
 *   | 'thinking'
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
 * Only carries the abstracted action and curated caption — never raw CoT or log spam.
 * @typedef {Object} PetMessage
 * @property {'state' | 'config' | 'pet' | 'quit'} kind
 * @property {PetAction} [state]
 * @property {string} [caption]
 * @property {number} [turn]
 * @property {number} [step]
 * @property {number} [activeTools]
 * @property {number} [timestamp]
 */

/**
 * Default curated short captions for each abstracted Cyber Cat action.
 * Empty string means no bubble is shown (e.g. idle / sleeping).
 * @type {Record<PetAction, string>}
 */
export const DEFAULT_CAPTIONS = {
  idle: '',
  listening: '收到指令！',
  thinking: '烧脑思考中...',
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
  doneDurationMs: 3600,
  errorDurationMs: 4200,
  sleepAfterMs: 45000,
};

/**
 * Map a DeepSeek Harness tool name to an abstracted Cyber Cat action.
 * @param {string} toolName
 * @returns {'running_cmd' | 'delegating' | 'coding' | 'searching' | 'reading' | 'using_tool'}
 */
export function mapToolToAction(toolName) {
  const lower = String(toolName || '').toLowerCase();
  if (/(bash|shell|exec|terminal|cmd|pty|run_command|\bsh\b)/.test(lower)) return 'running_cmd';
  if (/(subagent|agent|spawn|delegate|swarm|task)/.test(lower)) return 'delegating';
  if (/(edit|write|patch|replace|create_file|save|str_replace|apply_diff)/.test(lower)) return 'coding';
  if (/(search|grep|rg|query|web|browse|fetch|http|curl|find_by_name)/.test(lower)) return 'searching';
  if (/(read|view|list|ls|glob|find|fs|file|cat|tree|dir)/.test(lower)) return 'reading';
  return 'using_tool';
}

/**
 * Pure state machine translating DeepSeek Harness session, assistant-stream,
 * and tool events into discrete, deduplicated Cyber Cat actions + curated captions.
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
        this._clearTimers();
        this.turn = typeof data.turn === 'number' ? data.turn : this.turn + 1;
        this.step = 0;
        this.activeTools.clear();
        this._setAction('listening');
        break;
      }

      case 'user/message': {
        this._clearTimers();
        this._setAction('listening');
        break;
      }

      case 'step/start': {
        this._clearTimers();
        this.step = typeof data.step === 'number' ? data.step : this.step + 1;
        if (this.activeTools.size === 0) {
          this._setAction('thinking');
        }
        break;
      }

      case 'tool/call': {
        this._clearTimers();
        const callId = String(data.callId ?? data.id ?? `${Date.now()}-${Math.random()}`);
        const toolName = String(data.name ?? data.toolName ?? 'tool');
        const action = mapToolToAction(toolName);
        this.activeTools.set(callId, action);
        this._setAction(action);
        break;
      }

      case 'tool/result': {
        const callId = data.callId != null ? String(data.callId) : null;
        if (callId) this.activeTools.delete(callId);

        const isError = Boolean(data.isError ?? data.error);
        if (isError) {
          this._setAction('error', { force: true });
          if (this.activeTools.size === 0) {
            this._scheduleSettle('idle', this.options.errorDurationMs);
          }
          break;
        }

        if (this.activeTools.size > 0) {
          const nextAction = this.activeTools.values().next().value;
          this._setAction(nextAction);
        } else {
          this._setAction('thinking');
        }
        break;
      }

      case 'assistant/message': {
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
          this._setAction('responding');
        }
        break;
      }

      case 'step/end': {
        if (data.error) {
          this._setAction('error', { force: true });
          this._scheduleSettle('idle', this.options.errorDurationMs);
        }
        break;
      }

      case 'turn/end': {
        this._clearTimers();
        this.activeTools.clear();
        const reason = String(data.reason?.kind ?? data.reason ?? 'completed').toLowerCase();
        if (reason.includes('error') || reason.includes('fail')) {
          this._setAction('error', { force: true });
          this._scheduleSettle('idle', this.options.errorDurationMs);
        } else if (reason.includes('abort') || reason.includes('cancel')) {
          this._setAction('idle');
          this._scheduleSleep();
        } else {
          this._setAction('done', { force: true });
          this._scheduleSettle('idle', this.options.doneDurationMs);
        }
        break;
      }

      default:
        break;
    }
  }

  /**
   * Handle a DeepSeek Harness `agent/assistant-stream` live frame payload.
   * Only triggers clean action transitions — raw reasoning/text tokens are ignored.
   * @param {any} payload
   */
  handleAssistantStream(payload) {
    if (!payload || typeof payload !== 'object') return;
    const frame = payload.frame ?? payload;
    if (!frame || typeof frame !== 'object') return;

    const kind = frame.kind ?? frame.type;

    if (kind === 'start') {
      this._clearTimers();
      if (typeof frame.turn === 'number') this.turn = frame.turn;
      if (typeof frame.step === 'number') this.step = frame.step;
      this._setAction('thinking');
      return;
    }

    if (kind === 'end') {
      return;
    }

    const chunk = frame.chunk ?? frame;
    if (!chunk || typeof chunk !== 'object') return;

    switch (chunk.type) {
      case 'block-start': {
        this._clearTimers();
        const blockType = chunk.blockType ?? chunk.block?.type;
        if (blockType === 'reasoning' || blockType === 'thinking') {
          this._setAction('thinking');
        } else if (blockType === 'tool-call' || blockType === 'tool_use') {
          const toolName = String(chunk.name ?? chunk.toolName ?? chunk.block?.name ?? 'tool');
          this._setAction(mapToolToAction(toolName));
        } else if (blockType === 'text') {
          this._setAction('responding');
        }
        break;
      }

      case 'reasoning-delta':
      case 'thinking-delta': {
        this._clearTimers();
        // Deduplicated: stays cleanly in 'thinking' without streaming text
        this._setAction('thinking');
        break;
      }

      case 'tool-call-delta':
      case 'tool_call_delta': {
        this._clearTimers();
        const toolName = String(chunk.name ?? chunk.toolName ?? 'tool');
        this._setAction(mapToolToAction(toolName));
        break;
      }

      case 'text-delta': {
        this._clearTimers();
        this._setAction('responding');
        break;
      }

      case 'block-end': {
        const block = chunk.block;
        if (block?.type === 'tool-call' || block?.type === 'tool_use') {
          const toolName = String(block.name ?? 'tool');
          this._setAction(mapToolToAction(toolName));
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
    this._setAction('error', { force: true });
    this._scheduleSettle('idle', this.options.errorDurationMs);
  }

  /**
   * Handle model / request errors.
   * @param {unknown} _error
   */
  handleError(_error) {
    this._clearTimers();
    this.activeTools.clear();
    this._setAction('error', { force: true });
    this._scheduleSettle('idle', this.options.errorDurationMs);
  }

  /**
   * Dispose all active timers cleanly.
   */
  dispose() {
    this._clearTimers();
  }

  /**
   * Transition to a new abstracted action. Duplicate transitions to the same action
   * are ignored unless `force` is true, preventing any UI flicker during streaming.
   * @param {PetAction} nextAction
   * @param {{ force?: boolean }} [opts]
   */
  _setAction(nextAction, opts = {}) {
    if (!opts.force && this.state === nextAction) {
      return;
    }
    this.state = nextAction;
    /** @type {PetMessage} */
    const msg = {
      kind: 'state',
      state: nextAction,
      caption: this.captions[nextAction] ?? '',
      turn: this.turn,
      step: this.step,
      activeTools: this.activeTools.size,
      timestamp: Date.now(),
    };
    this.emit(msg);
  }

  /**
   * @param {PetAction} targetAction
   * @param {number} delayMs
   */
  _scheduleSettle(targetAction, delayMs) {
    if (this._settleTimer) clearTimeout(this._settleTimer);
    this._settleTimer = setTimeout(() => {
      this._settleTimer = null;
      this._setAction(targetAction);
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
      if (this.state === 'idle') {
        this._setAction('sleeping');
      }
    }, this.options.sleepAfterMs);
    this._sleepTimer.unref?.();
  }

  _clearTimers() {
    if (this._settleTimer) {
      clearTimeout(this._settleTimer);
      this._settleTimer = null;
    }
    if (this._sleepTimer) {
      clearTimeout(this._sleepTimer);
      this._sleepTimer = null;
    }
  }
}
