import { AgentStateMachine } from './normalizer.js';
import { PROTOCOL_VERSION, resolveProviderMeta } from './types.js';

const DEFAULT_REGISTRY_OPTIONS = {
  /** Evict secondary idle non-sticky agents after this many ms */
  secondaryIdleEvictMs: 120_000,
  /** Safety timeout: settle stuck busy agents back to idle if silent */
  staleBusyTimeoutMs: 90_000,
  /** State machine pacing defaults */
  machineOptions: {},
};

/**
 * UI-agnostic multi-Agent state registry with one-to-many pub/sub fan-out.
 * Multiple independent consumers (desktop pets, notification daemons, menu bar monitors,
 * hardware lights) can all call `subscribe(listener)` on the exact same registry.
 */
export class AgentStateRegistry {
  /**
   * @param {Partial<typeof DEFAULT_REGISTRY_OPTIONS>} [options]
   */
  constructor(options = {}) {
    this.options = { ...DEFAULT_REGISTRY_OPTIONS, ...options };
    this.agents = new Map();
    /** @type {Set<(snapshot: any) => void>} */
    this.subscribers = new Set();
    this._sweepTimer = null;
    this._startSweepTimer();
  }

  /**
   * Subscribe to canonical AgentSnapshot updates.
   * Immediately emits the current snapshot if `emitInitial` is true.
   * @param {(snapshot: any) => void} listener
   * @param {{ emitInitial?: boolean }} [opts]
   * @returns {() => void} Unsubscribe handle
   */
  subscribe(listener, opts = {}) {
    this.subscribers.add(listener);
    if (opts.emitInitial) {
      listener(this.getSnapshot());
    }
    return () => {
      this.subscribers.delete(listener);
    };
  }

  /**
   * Ensure an Agent entry exists in the registry.
   * @param {string} agentId
   * @param {{ sticky?: boolean, displayName?: string, shortBadge?: string, brandColor?: string }} [meta]
   */
  ensureAgent(agentId, meta = {}) {
    const profile = resolveProviderMeta(agentId, meta);
    let entry = this.agents.get(profile.id);
    if (!entry) {
      const now = Date.now();
      entry = {
        id: profile.id,
        profile,
        machine: new AgentStateMachine(() => {
          this.broadcast();
        }, this.options.machineOptions),
        createdAt: now,
        lastSignalAt: now,
        sticky: Boolean(meta.sticky),
      };
      this.agents.set(profile.id, entry);
      this.broadcast();
    } else if (meta.sticky) {
      entry.sticky = true;
    }
    return entry;
  }

  /**
   * Remove an agent from the active registry.
   * @param {string} agentId
   */
  removeAgent(agentId) {
    const id = resolveProviderMeta(agentId).id;
    const entry = this.agents.get(id);
    if (!entry) return;
    entry.machine.dispose();
    this.agents.delete(id);
    this.broadcast();
  }

  /**
   * Ingest a normalized `RawAgentSignal` from any provider (DSH, Codex, WorkBuddy, Doubao, etc.).
   * @param {Record<string, any>} signal
   */
  ingest(signal) {
    if (!signal || typeof signal !== 'object') return;
    const source = signal.agentId || signal.source || 'deepseek-harness';
    const entry = this.ensureAgent(source, {
      displayName: signal.displayName || signal.label,
      shortBadge: signal.shortBadge || signal.badge,
      brandColor: signal.brandColor || signal.colorHex,
    });
    entry.lastSignalAt = Date.now();

    const kind = String(signal.event || signal.type || '').toLowerCase();
    if ((kind === 'session_end' || kind === 'disconnect' || kind === 'offline') && !entry.sticky && this.agents.size > 1) {
      this.removeAgent(source);
      return;
    }

    entry.machine.applySignal(signal);
  }

  /**
   * Produce a clean, UI-agnostic snapshot of all connected agents.
   * Priority ordering places `waiting_user` agents first so every consumer surfaces urgent attention.
   */
  getSnapshot() {
    const entries = Array.from(this.agents.values());
    entries.sort((a, b) => {
      const aUrgent = a.machine.phase === 'waiting_user' ? 0 : 1;
      const bUrgent = b.machine.phase === 'waiting_user' ? 0 : 1;
      if (aUrgent !== bUrgent) return aUrgent - bUrgent;
      return a.createdAt - b.createdAt;
    });

    const agents = entries.map((entry) => {
      const st = entry.machine.getState();
      return {
        agentId: entry.profile.id,
        displayName: entry.profile.displayName,
        shortBadge: entry.profile.shortBadge,
        brandColor: entry.profile.brandColor,
        capabilities: entry.profile.capabilities,
        phase: st.phase,
        activity: st.activity,
        activeTools: st.activeTools,
        pendingApprovals: st.pendingApprovals,
        turn: st.turn,
        step: st.step,
        since: st.since,
        lastSignalAt: entry.lastSignalAt,
      };
    });

    return {
      v: PROTOCOL_VERSION,
      kind: 'snapshot',
      primaryAgentId: agents[0]?.agentId ?? null,
      agents,
      timestamp: Date.now(),
    };
  }

  broadcast() {
    const snap = this.getSnapshot();
    for (const listener of this.subscribers) {
      try {
        listener(snap);
      } catch {
        // Isolate failing downstream consumers
      }
    }
  }

  dispose() {
    if (this._sweepTimer) {
      clearInterval(this._sweepTimer);
      this._sweepTimer = null;
    }
    for (const entry of this.agents.values()) {
      entry.machine.dispose();
    }
    this.agents.clear();
    this.subscribers.clear();
  }

  _startSweepTimer() {
    this._sweepTimer = setInterval(() => {
      const now = Date.now();
      let changed = false;

      for (const [id, entry] of this.agents.entries()) {
        const silentMs = now - entry.lastSignalAt;
        const phase = entry.machine.phase;
        const isBusy =
          phase === 'listening' ||
          phase === 'thinking' ||
          phase === 'working' ||
          phase === 'responding';

        if (isBusy && this.options.staleBusyTimeoutMs > 0 && silentMs > this.options.staleBusyTimeoutMs) {
          entry.machine.applySignal({ event: 'idle' });
          changed = true;
          continue;
        }

        if (
          !entry.sticky &&
          this.agents.size > 1 &&
          (phase === 'idle' || phase === 'offline') &&
          this.options.secondaryIdleEvictMs > 0 &&
          silentMs > this.options.secondaryIdleEvictMs
        ) {
          entry.machine.dispose();
          this.agents.delete(id);
          changed = true;
        }
      }

      if (changed) {
        this.broadcast();
      }
    }, 5000);
    this._sweepTimer.unref?.();
  }
}
