/**
 * Normalized pet states rendered by the macOS Cyber Cat desktop companion.
 * @typedef {'idle' | 'listening' | 'thinking' | 'tool_calling' | 'responding' | 'done' | 'error' | 'sleeping'} PetState
 */

/**
 * Payload sent over NDJSON IPC to the desktop pet renderer.
 * @typedef {Object} PetMessage
 * @property {'state' | 'config' | 'pet' | 'quit'} kind
 * @property {PetState} [state]
 * @property {string} [title]
 * @property {string} [detail]
 * @property {string} [toolName]
 * @property {string} [toolCategory]
 * @property {number} [turn]
 * @property {number} [step]
 * @property {number} [thoughtChars]
 * @property {number} [activeTools]
 * @property {number} [timestamp]
 */

const DEFAULT_OPTIONS = {
  doneDurationMs: 4000,
  errorDurationMs: 5000,
  sleepAfterMs: 45000,
  streamThrottleMs: 90,
  maxDetailLength: 72,
};

/**
 * Classify a tool name into a visual category for the pet renderer.
 * @param {string} toolName
 * @returns {'terminal' | 'file' | 'edit' | 'search' | 'network' | 'agent' | 'generic'}
 */
export function classifyTool(toolName) {
  const lower = String(toolName || '').toLowerCase();
  if (/(bash|shell|exec|terminal|cmd|pty|run_command|\bsh\b)/.test(lower)) return 'terminal';
  if (/(subagent|agent|spawn|delegate|swarm|task)/.test(lower)) return 'agent';
  if (/(mcp|github|api|rpc|db|sql)/.test(lower)) return 'network';
  if (/(edit|write|patch|replace|create_file|save)/.test(lower)) return 'edit';
  if (/(search|grep|rg|query|web|browse|fetch|http|curl)/.test(lower)) return 'search';
  if (/(read|view|list|ls|glob|find|fs|file|cat|tree)/.test(lower)) return 'file';
  return 'generic';
}

/**
 * Compact and sanitize text for the floating pet speech/thought bubble.
 * @param {unknown} text
 * @param {number} maxLen
 * @returns {string}
 */
export function compactText(text, maxLen = 72) {
  if (text == null) return '';
  const cleaned = String(text)
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`;
}

/**
 * Extract a short readable summary from tool call arguments (string or object).
 * @param {unknown} args
 * @param {number} maxLen
 * @returns {string}
 */
export function summarizeToolArgs(args, maxLen = 56) {
  if (args == null) return '';
  let parsed = args;
  if (typeof args === 'string') {
    const trimmed = args.trim();
    if (!trimmed) return '';
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return compactText(trimmed, maxLen);
    }
  }
  if (typeof parsed === 'object' && parsed !== null) {
    const preferredKeys = [
      'command',
      'cmd',
      'CommandLine',
      'path',
      'file_path',
      'filePath',
      'Path',
      'query',
      'pattern',
      'url',
      'prompt',
      'target',
    ];
    for (const key of preferredKeys) {
      if (typeof parsed[key] === 'string' && parsed[key].trim()) {
        return compactText(parsed[key], maxLen);
      }
    }
    const firstString = Object.values(parsed).find(
      (v) => typeof v === 'string' && v.trim().length > 0,
    );
    if (firstString) return compactText(firstString, maxLen);
  }
  return '';
}

/**
 * Extract the tail snippet of streaming text so the bubble always feels alive.
 * @param {string} buffer
 * @param {number} maxLen
 * @returns {string}
 */
function tailSnippet(buffer, maxLen = 72) {
  const cleaned = String(buffer || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length <= maxLen) return cleaned;
  const slice = cleaned.slice(-(maxLen - 1)).trimStart();
  return `…${slice}`;
}

/**
 * Pure state machine translating DeepSeek Harness session, agent-stream, and tool events
 * into throttled, normalized desktop pet animation states.
 */
export class PetStateMachine {
  /**
   * @param {(msg: PetMessage) => void} emit
   * @param {Partial<typeof DEFAULT_OPTIONS>} [options]
   */
  constructor(emit, options = {}) {
    this.emit = emit;
    this.options = { ...DEFAULT_OPTIONS, ...options };

    /** @type {PetState} */
    this.state = 'idle';
    this.turn = 0;
    this.step = 0;
    this.thoughtBuffer = '';
    this.textBuffer = '';
    this.thoughtChars = 0;
    /** @type {Map<string, { name: string, summary: string }>} */
    this.activeTools = new Map();

    this._lastStreamEmitAt = 0;
    this._settleTimer = null;
    this._sleepTimer = null;

    this._scheduleSleep();
  }

  /**
   * Handle a DeepSeek Harness `session/event` payload.
   * Supports both `(session, event)` and normalized `(event)` objects.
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
        this.thoughtBuffer = '';
        this.textBuffer = '';
        this.thoughtChars = 0;
        this.activeTools.clear();
        this._transition('listening', {
          title: 'Listening...',
          detail: `Turn #${this.turn}`,
        });
        break;
      }

      case 'user/message': {
        this._clearTimers();
        const text = this._extractMessageText(data);
        this._transition('listening', {
          title: 'Got a task!',
          detail: compactText(text, this.options.maxDetailLength) || 'Reading your prompt...',
        });
        break;
      }

      case 'step/start': {
        this._clearTimers();
        this.step = typeof data.step === 'number' ? data.step : this.step + 1;
        this.thoughtBuffer = '';
        this.textBuffer = '';
        if (this.activeTools.size === 0) {
          this._transition('thinking', {
            title: 'DeepSeek Thinking...',
            detail: `Step ${this.step} reasoning`,
          });
        }
        break;
      }

      case 'tool/call': {
        this._clearTimers();
        const callId = String(data.callId ?? data.id ?? `${Date.now()}-${Math.random()}`);
        const toolName = String(data.name ?? data.toolName ?? 'tool');
        const summary = summarizeToolArgs(data.arguments ?? data.input ?? data.args);
        this.activeTools.set(callId, { name: toolName, summary });
        this._transition('tool_calling', {
          title: `Running ${toolName}`,
          detail: summary || `Invoking ${toolName}...`,
          toolName,
          toolCategory: classifyTool(toolName),
        });
        break;
      }

      case 'tool/result': {
        const callId = data.callId != null ? String(data.callId) : null;
        const finished = callId ? this.activeTools.get(callId) : null;
        if (callId) this.activeTools.delete(callId);

        const toolName = String(data.name ?? data.toolName ?? finished?.name ?? 'tool');
        const isError = Boolean(data.isError ?? data.error);

        if (isError) {
          const errText = compactText(
            data.error?.message ?? data.error ?? data.content ?? `${toolName} failed`,
            this.options.maxDetailLength,
          );
          this._transition('error', {
            title: `${toolName} error`,
            detail: errText,
            toolName,
            toolCategory: classifyTool(toolName),
          });
          if (this.activeTools.size === 0) {
            this._scheduleSettle('idle', this.options.errorDurationMs);
          }
          break;
        }

        if (this.activeTools.size > 0) {
          const nextTool = this.activeTools.values().next().value;
          this._transition('tool_calling', {
            title: `Running ${nextTool.name}`,
            detail: nextTool.summary || `Invoking ${nextTool.name}...`,
            toolName: nextTool.name,
            toolCategory: classifyTool(nextTool.name),
          });
        } else {
          this._transition('thinking', {
            title: 'Analyzing result...',
            detail: `Finished ${toolName}`,
            toolName,
            toolCategory: classifyTool(toolName),
          });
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

        const textBlock = blocks.find((b) => b && b.type === 'text' && b.text);
        if (textBlock) {
          this._transition('responding', {
            title: 'Replying...',
            detail: compactText(textBlock.text, this.options.maxDetailLength),
          });
        }
        break;
      }

      case 'step/end': {
        // Wait for next step or turn/end; clear stale tool list if step closed cleanly
        if (data.error) {
          this._transition('error', {
            title: 'Step error',
            detail: compactText(data.error?.message ?? data.error, this.options.maxDetailLength),
          });
          this._scheduleSettle('idle', this.options.errorDurationMs);
        }
        break;
      }

      case 'turn/end': {
        this._clearTimers();
        this.activeTools.clear();
        const reason = String(data.reason?.kind ?? data.reason ?? 'completed').toLowerCase();
        if (reason.includes('error') || reason.includes('fail')) {
          this._transition('error', {
            title: 'Turn failed',
            detail: compactText(data.error?.message ?? data.reason ?? 'Something went wrong'),
          });
          this._scheduleSettle('idle', this.options.errorDurationMs);
        } else if (reason.includes('abort') || reason.includes('cancel')) {
          this._transition('idle', {
            title: 'Paused',
            detail: 'Turn cancelled',
          });
          this._scheduleSleep();
        } else {
          this._transition('done', {
            title: 'All done!',
            detail: this.thoughtChars > 0
              ? `Thought ${this.thoughtChars} chars · Ready!`
              : 'Task completed!',
          });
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
   * Accepts `{ agent, frame }` or a direct `frame` / `chunk` object.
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
      this.thoughtBuffer = '';
      this.textBuffer = '';
      this._transition('thinking', {
        title: 'DeepSeek Thinking...',
        detail: 'Warming up neural circuits...',
      });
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
          this._transition('thinking', {
            title: 'DeepSeek Thinking...',
            detail: tailSnippet(this.thoughtBuffer, this.options.maxDetailLength) || 'Reasoning...',
          });
        } else if (blockType === 'tool-call' || blockType === 'tool_use') {
          const toolName = String(chunk.name ?? chunk.toolName ?? chunk.block?.name ?? 'tool');
          this._transition('tool_calling', {
            title: `Preparing ${toolName}`,
            detail: `Building arguments for ${toolName}...`,
            toolName,
            toolCategory: classifyTool(toolName),
          });
        } else if (blockType === 'text') {
          this._transition('responding', {
            title: 'Writing reply...',
            detail: tailSnippet(this.textBuffer, this.options.maxDetailLength) || 'Composing...',
          });
        }
        break;
      }

      case 'reasoning-delta':
      case 'thinking-delta': {
        this._clearTimers();
        const delta = String(chunk.text ?? chunk.delta ?? '');
        if (!delta) break;
        this.thoughtBuffer = (this.thoughtBuffer + delta).slice(-600);
        this.thoughtChars += delta.length;
        this._emitThrottled('thinking', {
          title: 'DeepSeek Thinking...',
          detail: tailSnippet(this.thoughtBuffer, this.options.maxDetailLength),
        });
        break;
      }

      case 'tool-call-delta':
      case 'tool_call_delta': {
        this._clearTimers();
        const toolName = String(chunk.name ?? chunk.toolName ?? 'tool');
        this._emitThrottled('tool_calling', {
          title: `Calling ${toolName}`,
          detail: `Preparing ${toolName}...`,
          toolName,
          toolCategory: classifyTool(toolName),
        });
        break;
      }

      case 'text-delta': {
        this._clearTimers();
        const delta = String(chunk.text ?? chunk.delta ?? '');
        if (!delta) break;
        this.textBuffer = (this.textBuffer + delta).slice(-400);
        this._emitThrottled('responding', {
          title: 'Writing reply...',
          detail: tailSnippet(this.textBuffer, this.options.maxDetailLength),
        });
        break;
      }

      case 'block-end': {
        const block = chunk.block;
        if (block?.type === 'tool-call' || block?.type === 'tool_use') {
          const toolName = String(block.name ?? 'tool');
          const summary = summarizeToolArgs(block.arguments ?? block.input);
          this._transition('tool_calling', {
            title: `Running ${toolName}`,
            detail: summary || `Invoking ${toolName}...`,
            toolName,
            toolCategory: classifyTool(toolName),
          });
        }
        break;
      }

      default:
        break;
    }
  }

  /**
   * Handle direct `tools/result` Cordis events if fired outside session/event.
   * @param {any} exec
   * @param {any} result
   */
  handleToolResult(exec, result) {
    if (!result || !result.isError) return;
    const toolName = String(exec?.name ?? exec?.toolName ?? 'tool');
    this._transition('error', {
      title: `${toolName} failed`,
      detail: compactText(result.error?.message ?? result.content ?? 'Tool execution error'),
      toolName,
      toolCategory: classifyTool(toolName),
    });
    this._scheduleSettle('idle', this.options.errorDurationMs);
  }

  /**
   * Handle model / request errors.
   * @param {unknown} error
   * @param {string} [title]
   */
  handleError(error, title = 'DeepSeek error') {
    this._clearTimers();
    this.activeTools.clear();
    const message =
      error && typeof error === 'object' && 'message' in error
        ? String(error.message)
        : String(error ?? 'Unexpected error');
    this._transition('error', {
      title,
      detail: compactText(message, this.options.maxDetailLength),
    });
    this._scheduleSettle('idle', this.options.errorDurationMs);
  }

  /**
   * Dispose all active timers cleanly.
   */
  dispose() {
    this._clearTimers();
  }

  /**
   * @param {any} data
   * @returns {string}
   */
  _extractMessageText(data) {
    if (typeof data?.text === 'string') return data.text;
    if (typeof data?.content === 'string') return data.content;
    if (Array.isArray(data?.content)) {
      const part = data.content.find((p) => p && typeof p.text === 'string');
      if (part) return part.text;
    }
    return '';
  }

  /**
   * @param {PetState} nextState
   * @param {Partial<PetMessage>} fields
   */
  _emitThrottled(nextState, fields) {
    const now = Date.now();
    const stateChanged = this.state !== nextState;
    if (!stateChanged && now - this._lastStreamEmitAt < this.options.streamThrottleMs) {
      return;
    }
    this._lastStreamEmitAt = now;
    this._transition(nextState, fields);
  }

  /**
   * @param {PetState} nextState
   * @param {Partial<PetMessage>} [fields]
   */
  _transition(nextState, fields = {}) {
    this.state = nextState;
    /** @type {PetMessage} */
    const msg = {
      kind: 'state',
      state: nextState,
      title: fields.title ?? '',
      detail: fields.detail ?? '',
      toolName: fields.toolName ?? '',
      toolCategory: fields.toolCategory ?? '',
      turn: this.turn,
      step: this.step,
      thoughtChars: this.thoughtChars,
      activeTools: this.activeTools.size,
      timestamp: Date.now(),
    };
    this.emit(msg);
  }

  /**
   * @param {PetState} targetState
   * @param {number} delayMs
   */
  _scheduleSettle(targetState, delayMs) {
    if (this._settleTimer) clearTimeout(this._settleTimer);
    this._settleTimer = setTimeout(() => {
      this._settleTimer = null;
      this._transition(targetState, { title: '', detail: '' });
      if (targetState === 'idle') {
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
        this._transition('sleeping', {
          title: 'Zzz...',
          detail: 'Waiting for DeepSeek...',
        });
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
