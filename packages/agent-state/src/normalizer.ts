import type { AgentActivity, AgentPhase, AgentStateRecord, RawAgentSignal } from './types.js';

export interface AgentStateMachineOptions {
  /** Minimum ms before switching between normal working states to avoid flicker */
  minDwellMs?: number;
  /** Brief grace hold (ms) after a tool finishes before reverting to thinking */
  toolReturnGraceMs?: number;
  /** How long to hold `completed` before settling to `idle` */
  completedDurationMs?: number;
  /** How long to hold `error` before settling to `idle` */
  errorDurationMs?: number;
}

const DEFAULT_OPTIONS: Required<AgentStateMachineOptions> = {
  minDwellMs: 1500,
  toolReturnGraceMs: 480,
  completedDurationMs: 3800,
  errorDurationMs: 4200,
};

const URGENT_PHASES: ReadonlySet<AgentPhase> = new Set(['waiting_user', 'error', 'completed']);

export interface ClassifiedTool {
  phase: 'waiting_user' | 'working';
  activity: Exclude<AgentActivity, null>;
}

/**
 * Classify an arbitrary tool name into a canonical UI-agnostic `(phase, activity)` pair.
 */
export function classifyToolActivity(toolName: string): ClassifiedTool {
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
  private readonly onChange: (state: AgentStateRecord) => void;
  private readonly options: Required<AgentStateMachineOptions>;

  public phase: AgentPhase = 'idle';
  public activity: AgentActivity = null;
  public turn = 0;
  public step = 0;
  public since = Date.now();

  public readonly activeTools = new Map<string, ClassifiedTool>();
  public readonly pendingApprovals = new Map<string, { toolName: string; callId: string }>();

  private _lastTransitionAt = 0;
  private _queued: { phase: AgentPhase; activity: AgentActivity } | null = null;
  private _dwellTimer: ReturnType<typeof setTimeout> | null = null;
  private _graceTimer: ReturnType<typeof setTimeout> | null = null;
  private _settleTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(onChange: (state: AgentStateRecord) => void, options: AgentStateMachineOptions = {}) {
    this.onChange = onChange;
    this.options = { ...DEFAULT_OPTIONS, ...options };
  }

  getState(): AgentStateRecord {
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

  applySignal(signal: RawAgentSignal): void {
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
        const activity: AgentActivity =
          signal.activity === 'question_asked' ? 'question_asked' : 'approval_required';
        this._request('waiting_user', activity, { immediate: true });
        break;
      }

      case 'approval_resolved': {
        const id = signal.approvalId ?? signal.id ?? signal.callId;
        let info: { toolName: string; callId: string } | undefined;
        if (id != null && this.pendingApprovals.has(String(id))) {
          info = this.pendingApprovals.get(String(id));
          this.pendingApprovals.delete(String(id));
        } else if (this.pendingApprovals.size > 0) {
          const firstKey = this.pendingApprovals.keys().next().value;
          if (firstKey !== undefined) {
            info = this.pendingApprovals.get(firstKey);
            this.pendingApprovals.delete(firstKey);
          }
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
          if (next) this._request(next.phase, next.activity, { immediate: true });
        } else {
          this._request('thinking', null, { immediate: true });
        }
        break;
      }

      case 'tool_preview': {
        // Non-counting streaming preview (never mutates activeTools!)
        if (this.pendingApprovals.size > 0 || this.activeTools.size > 0) break;
        this._clearSettleTimer();
        this._clearGraceTimer();
        const mapped = classifyToolActivity(signal.toolName ?? 'tool');
        if (mapped.phase === 'waiting_user') {
          this._request('waiting_user', mapped.activity, { immediate: true });
        } else {
          // Avoid overwriting a specific preview (e.g. editing) with generic calling_tool
          if (this.phase === 'working' && this.activity && this.activity !== 'calling_tool' && mapped.activity === 'calling_tool') {
            break;
          }
          this._request(mapped.phase, mapped.activity);
        }
        break;
      }

      case 'tool_start': {
        this._clearSettleTimer();
        this._clearGraceTimer();
        // Coalesce anonymous tool calls under one stable key so missing callId never leaks
        const callId = signal.callId != null && String(signal.callId) !== '' ? String(signal.callId) : '__anon_tool__';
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
        const callId = signal.callId != null && String(signal.callId) !== '' ? String(signal.callId) : null;
        if (callId) {
          this.activeTools.delete(callId);
          for (const [aprId, info] of this.pendingApprovals.entries()) {
            if (info.callId && info.callId === callId) {
              this.pendingApprovals.delete(aprId);
            }
          }
        } else {
          this.activeTools.delete('__anon_tool__');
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
          if (next) this._request(next.phase, next.activity);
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
        const errAct: AgentActivity = signal.activity === 'tool_error' ? 'tool_error' : 'model_error';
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

  dispose(): void {
    this._clearAllTimers();
  }

  private _request(
    nextPhase: AgentPhase,
    nextActivity: AgentActivity,
    opts: { immediate?: boolean; force?: boolean } = {},
  ): void {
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

  private _commit(nextPhase: AgentPhase, nextActivity: AgentActivity, opts: { force?: boolean } = {}): void {
    if (!opts.force && this.phase === nextPhase && this.activity === nextActivity) {
      return;
    }
    this.phase = nextPhase;
    this.activity = nextActivity;
    this.since = Date.now();
    this._lastTransitionAt = this.since;
    this.onChange(this.getState());
  }

  private _scheduleToolReturnToThinking(): void {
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

  private _scheduleSettle(targetPhase: AgentPhase, delayMs: number): void {
    this._clearSettleTimer();
    this._settleTimer = setTimeout(() => {
      this._settleTimer = null;
      if (this.pendingApprovals.size > 0) return;
      this._request(targetPhase, null, { immediate: true });
    }, delayMs);
    this._settleTimer.unref?.();
  }

  private _clearDwellTimer(): void {
    if (this._dwellTimer) {
      clearTimeout(this._dwellTimer);
      this._dwellTimer = null;
    }
  }

  private _clearGraceTimer(): void {
    if (this._graceTimer) {
      clearTimeout(this._graceTimer);
      this._graceTimer = null;
    }
  }

  private _clearSettleTimer(): void {
    if (this._settleTimer) {
      clearTimeout(this._settleTimer);
      this._settleTimer = null;
    }
  }

  private _clearAllTimers(): void {
    this._clearDwellTimer();
    this._clearGraceTimer();
    this._clearSettleTimer();
    this._queued = null;
  }
}
