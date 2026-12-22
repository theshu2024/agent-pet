/**
 * UI-agnostic single-Agent state normalizer.
 * Converts raw signals (`turn_start`, `thinking`, `tool_start`, `tool_end`,
 * `approval_requested`, `approval_resolved`, `responding`, `turn_end`, `error`)
 * into cleanly paced canonical `(phase, activity)` states with zero privacy leakage.
 */

const DEFAULT_OPTIONS = {
  /** Minimum ms before switching between normal working states to avoid flicker */
  minDwellMs: 1500,
  /** Brief grace hold (ms) after a tool finishes before reverting to thinking */
  toolReturnGraceMs: 480,
  /** How long to hold `completed` before settling to `idle` */
  completedDurationMs: 3800,
  /** How long to hold `error` before settling to `idle` */
  errorDurationMs: 4200,
};

const URGENT_PHASES = new Set(['waiting_user', 'error', 'completed']);

/**
 * Classify an arbitrary tool name into a canonical UI-agnostic activity.
 * @param {string} toolName
 * @returns {{ phase: 'waiting_user' | 'working', activity: string }}
 */
export function classifyToolActivity(toolName) {
  const lower = String(toolName || '').toLowerCase();
  if (/(ask_user|ask-user|confirm|approval|approve|permission)/.test(lower)) {
    return {
      phase: 'waiting_user',
      activity: /(ask_user|ask-user|question)/.test(lower) ? 'question_asked' : 'approval_required',
    };
  }
  if (/(bash|shell|exec|terminal|cmd|pty|run_command|\bsh\b)/.test(lower)) {
    return { phase: 'working', activity: 'running_cmd' };
  }
  if (/(subagent|agent|spawn|delegate|swarm|task)/.test(lower)) {
    return { phase: 'working', activity: 'delegating' };
  }
  if (/(edit|write|patch|replace|create_file|save|str_replace|apply_diff)/.test(lower)) {
    return { phase: 'working', activity: 'editing' };
  }
  if (/(search|grep|rg|query|web|browse|fetch|http|curl|find_by_name)/.test(lower)) {
    return { phase: 'working', activity: 'searching' };
  }
  if (/(read|view|list|ls|glob|find|fs|file|cat|tree|dir)/.test(lower)) {
    return { phase: 'working', activity: 'reading' };
  }
  return { phase: 'working', activity: 'calling_tool' };
}

export class AgentStateMachine {
  /**
   * @param {(state: {
   *   phase: import('./types.js').AgentPhase,
   *   activity: import('./types.js').AgentActivity,
   *   activeTools: number,
   *   pendingApprovals: number,
   *   turn: number,
   *   step: number,
   *   since: number,
   * }) => void} onChange
   * @param {Partial<typeof DEFAULT_OPTIONS>} [options]
   */
  constructor(onChange, options = {}) {
    this.onChange = onChange;
    this.options = { ...DEFAULT_OPTIONS, ...options };

    /** @type {import('./types.js').AgentPhase} */
    this.phase = 'idle';
    /** @type {import('./types.js').AgentActivity} */
    this.activity = null;
    this.turn = 0;
    this.step = 0;
    this.since = Date.now();

    /** @type {Map<string, { phase: string, activity: string }>} */
    this.activeTools = new Map();
    /** @type {Map<string, { toolName: string, callId: string }>} */
    this.pendingApprovals = new Map();

    this._lastTransitionAt = 0;
    this._queued = null;
    this._dwellTimer = null;
    this._graceTimer = null;
    this._settleTimer = null;
  }

  getState() {
    return {
      phase: this.phase,
      activity: this.activity,
      activeTools: this.activeTools.size,
      pendingApprovals: this.pendingApprovals.size,
      turn: this.turn,
      step: this.step,
      since: this.since,
    };
  }

  /**
   * Apply a normalized raw signal from any Agent provider.
   * @param {Record<string, any>} signal
   */
  applySignal(signal) {
    if (!signal || typeof signal !== 'object') return;
    const type = String(signal.event || signal.type || '').toLowerCase();

    switch (type) {
      case 'turn_start':
      case 'listening': {
        this._clearAllTimers();
        this.turn = typeof signal.turn === 'number' ? signal.turn : this.turn + 1;
        this.step = 0;
        this.activeTools.clear();
        this.pendingApprovals.clear();
        this._request('listening', null, { immediate: this.phase === 'idle' || this.phase === 'offline' });
        break;
      }

      case 'thinking':
      case 'step_start': {
        this._clearSettleTimer();
        if (typeof signal.step === 'number') this.step = signal.step;
        if (this.pendingApprovals.size === 0 && this.activeTools.size === 0) {
          this._request('thinking', null);
        }
        break;
      }

      case 'approval_requested':
      case 'waiting_approval':
      case 'waiting_user': {
        this._clearSettleTimer();
        this._clearGraceTimer();
        const id = String(signal.approvalId ?? signal.id ?? signal.callId ?? `apr-${Date.now()}`);
        const toolName = String(signal.toolName ?? '');
        const callId = String(signal.callId ?? '');
        this.pendingApprovals.set(id, { toolName, callId });
        const activity = signal.activity === 'question_asked' ? 'question_asked' : 'approval_required';
        this._request('waiting_user', activity, { immediate: true });
        break;
      }

      case 'approval_resolved': {
        const id = signal.approvalId ?? signal.id ?? signal.callId;
        let info = null;
        if (id != null && this.pendingApprovals.has(String(id))) {
          info = this.pendingApprovals.get(String(id));
          this.pendingApprovals.delete(String(id));
        } else if (this.pendingApprovals.size > 0) {
          const firstKey = this.pendingApprovals.keys().next().value;
          info = this.pendingApprovals.get(firstKey);
          this.pendingApprovals.delete(firstKey);
        }

        if (this.pendingApprovals.size > 0) {
          this._request('waiting_user', 'approval_required', { immediate: true });
          break;
        }

        const outcome = String(signal.outcome ?? 'allowed').toLowerCase();
        if (outcome.includes('reject') || outcome.includes('deny') || outcome.includes('cancel')) {
          this._request('thinking', null, { immediate: true });
          break;
        }

        const toolName = String(signal.toolName ?? info?.toolName ?? '');
        if (toolName) {
          const mapped = classifyToolActivity(toolName);
          this._request(
            mapped.phase === 'waiting_user' ? 'working' : mapped.phase,
            mapped.phase === 'waiting_user' ? 'calling_tool' : mapped.activity,
            { immediate: true },
          );
        } else if (this.activeTools.size > 0) {
          const next = this.activeTools.values().next().value;
          this._request(next.phase, next.activity, { immediate: true });
        } else {
          this._request('thinking', null, { immediate: true });
        }
        break;
      }

      case 'tool_start': {
        this._clearSettleTimer();
        this._clearGraceTimer();
        const callId = String(signal.callId ?? `tool-${Date.now()}-${Math.random()}`);
        const mapped = classifyToolActivity(signal.toolName ?? 'tool');
        this.activeTools.set(callId, mapped);

        if (mapped.phase === 'waiting_user') {
          this._request('waiting_user', mapped.activity, { immediate: true });
        } else if (this.pendingApprovals.size === 0) {
          this._request(mapped.phase, mapped.activity);
        }
        break;
      }

      case 'tool_end': {
        const callId = signal.callId != null ? String(signal.callId) : null;
        if (callId) {
          this.activeTools.delete(callId);
          for (const [aprId, info] of this.pendingApprovals.entries()) {
            if (info.callId && info.callId === callId) {
              this.pendingApprovals.delete(aprId);
            }
          }
        }

        if (this.pendingApprovals.size > 0) {
          this._request('waiting_user', 'approval_required', { immediate: true });
          break;
        }

        if (signal.isError || signal.outcome === 'error') {
          this._clearGraceTimer();
          this._request('error', 'tool_error', { immediate: true, force: true });
          if (this.activeTools.size === 0) {
            this._scheduleSettle('idle', this.options.errorDurationMs);
          }
          break;
        }

        if (this.activeTools.size > 0) {
          const next = this.activeTools.values().next().value;
          this._request(next.phase, next.activity);
        } else {
          this._scheduleToolReturnToThinking();
        }
        break;
      }

      case 'responding': {
        if (this.pendingApprovals.size > 0) break;
        this._clearSettleTimer();
        this._clearGraceTimer();
        this._request('responding', null);
        break;
      }

      case 'turn_end':
      case 'completed': {
        this._clearAllTimers();
        this.activeTools.clear();
        this.pendingApprovals.clear();
        const outcome = String(signal.outcome ?? 'completed').toLowerCase();
        if (outcome.includes('error') || outcome.includes('fail')) {
          this._request('error', 'model_error', { immediate: true, force: true });
          this._scheduleSettle('idle', this.options.errorDurationMs);
        } else if (outcome.includes('abort') || outcome.includes('cancel')) {
          this._request('idle', null, { immediate: true });
        } else {
          this._request('completed', null, { immediate: true, force: true });
          this._scheduleSettle('idle', this.options.completedDurationMs);
        }
        break;
      }

      case 'error': {
        this._clearAllTimers();
        this.activeTools.clear();
        this.pendingApprovals.clear();
        const errAct = signal.activity === 'tool_error' ? 'tool_error' : 'model_error';
        this._request('error', errAct, { immediate: true, force: true });
        this._scheduleSettle('idle', this.options.errorDurationMs);
        break;
      }

      case 'idle': {
        this._clearAllTimers();
        this.activeTools.clear();
        this.pendingApprovals.clear();
        this._request('idle', null, { immediate: true });
        break;
      }

      case 'offline':
      case 'session_end':
      case 'disconnect': {
        this._clearAllTimers();
        this.activeTools.clear();
        this.pendingApprovals.clear();
        this._request('offline', null, { immediate: true });
        break;
      }

      default:
        break;
    }
  }

  dispose() {
    this._clearAllTimers();
  }

  _request(nextPhase, nextActivity, opts = {}) {
    if (
      this.pendingApprovals.size > 0 &&
      nextPhase !== 'waiting_user' &&
      nextPhase !== 'idle' &&
      nextPhase !== 'completed' &&
      nextPhase !== 'error' &&
      nextPhase !== 'offline'
    ) {
      return;
    }

    const immediate = Boolean(
      opts.immediate ||
        URGENT_PHASES.has(nextPhase) ||
        this.phase === 'idle' ||
        this.phase === 'offline' ||
        this.options.minDwellMs <= 0,
    );

    if (immediate) {
      this._clearDwellTimer();
      this._queued = null;
      this._commit(nextPhase, nextActivity, { force: opts.force });
      return;
    }

    if (this.phase === nextPhase && this.activity === nextActivity) {
      this._clearDwellTimer();
      this._queued = null;
      return;
    }

    const elapsed = Date.now() - this._lastTransitionAt;
    const remaining = this.options.minDwellMs - elapsed;

    if (remaining <= 0) {
      this._clearDwellTimer();
      this._queued = null;
      this._commit(nextPhase, nextActivity, { force: opts.force });
      return;
    }

    this._queued = { phase: nextPhase, activity: nextActivity };
    if (!this._dwellTimer) {
      this._dwellTimer = setTimeout(() => {
        this._dwellTimer = null;
        const pending = this._queued;
        this._queued = null;
        if (pending && (pending.phase !== this.phase || pending.activity !== this.activity)) {
          this._commit(pending.phase, pending.activity);
        }
      }, remaining);
      this._dwellTimer.unref?.();
    }
  }

  _commit(nextPhase, nextActivity, opts = {}) {
    if (!opts.force && this.phase === nextPhase && this.activity === nextActivity) {
      return;
    }
    this.phase = nextPhase;
    this.activity = nextActivity;
    this.since = Date.now();
    this._lastTransitionAt = this.since;
    this.onChange(this.getState());
  }

  _scheduleToolReturnToThinking() {
    this._clearGraceTimer();
    if (!this.options.toolReturnGraceMs || this.options.toolReturnGraceMs <= 0) {
      this._request('thinking', null);
      return;
    }
    this._graceTimer = setTimeout(() => {
      this._graceTimer = null;
      if (
        this.pendingApprovals.size === 0 &&
        this.activeTools.size === 0 &&
        this.phase !== 'idle' &&
        this.phase !== 'completed' &&
        this.phase !== 'responding' &&
        this.phase !== 'offline'
      ) {
        this._request('thinking', null);
      }
    }, this.options.toolReturnGraceMs);
    this._graceTimer.unref?.();
  }

  _scheduleSettle(targetPhase, delayMs) {
    this._clearSettleTimer();
    this._settleTimer = setTimeout(() => {
      this._settleTimer = null;
      if (this.pendingApprovals.size > 0) return;
      this._request(targetPhase, null, { immediate: true });
    }, delayMs);
    this._settleTimer.unref?.();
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

  _clearSettleTimer() {
    if (this._settleTimer) {
      clearTimeout(this._settleTimer);
      this._settleTimer = null;
    }
  }

  _clearAllTimers() {
    this._clearDwellTimer();
    this._clearGraceTimer();
    this._clearSettleTimer();
    this._queued = null;
  }
}
