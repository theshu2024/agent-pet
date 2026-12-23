import { AgentStateMachine, type AgentStateMachineOptions } from './normalizer.js';
import {
  PROTOCOL_VERSION,
  resolveProviderMeta,
  type AgentProviderMeta,
  type AgentSnapshot,
  type CanonicalAgentState,
  type RawAgentSignal,
} from './types.js';

export interface AgentStateRegistryOptions {
  secondaryIdleEvictMs?: number;
  staleBusyTimeoutMs?: number;
  sweepIntervalMs?: number;
  machineOptions?: AgentStateMachineOptions;
}

interface AgentRegistryEntry {
  id: string;
  profile: AgentProviderMeta;
  machine: AgentStateMachine;
  createdAt: number;
  lastSignalAt: number;
  sticky: boolean;
  leaseMs: number | null;
}

const DEFAULT_REGISTRY_OPTIONS: Required<AgentStateRegistryOptions> = {
  secondaryIdleEvictMs: 120_000,
  staleBusyTimeoutMs: 90_000,
  sweepIntervalMs: 3_000,
  machineOptions: {},
};

export class AgentStateRegistry {
  private readonly options: Required<AgentStateRegistryOptions>;
  public readonly agents = new Map<string, AgentRegistryEntry>();
  private readonly subscribers = new Set<(snapshot: AgentSnapshot) => void>();
  private _sweepTimer: ReturnType<typeof setInterval> | null = null;

  constructor(options: AgentStateRegistryOptions = {}) {
    this.options = { ...DEFAULT_REGISTRY_OPTIONS, ...options };
    this._startSweepTimer();
  }

  subscribe(
    listener: (snapshot: AgentSnapshot) => void,
    opts: { emitInitial?: boolean } = {},
  ): () => void {
    this.subscribers.add(listener);
    if (opts.emitInitial) {
      listener(this.getSnapshot());
    }
    return () => {
      this.subscribers.delete(listener);
    };
  }

  ensureAgent(
    agentId: string,
    meta: {
      sticky?: boolean;
      leaseMs?: number;
      displayName?: string;
      shortBadge?: string;
      brandColor?: string;
    } = {},
  ): AgentRegistryEntry {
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
        leaseMs: typeof meta.leaseMs === 'number' && meta.leaseMs > 0 ? meta.leaseMs : null,
      };
      this.agents.set(profile.id, entry);
      this.broadcast();
    } else {
      if (meta.sticky) entry.sticky = true;
      if (typeof meta.leaseMs === 'number' && meta.leaseMs > 0) entry.leaseMs = meta.leaseMs;
    }
    return entry;
  }

  removeAgent(agentId: string): void {
    const id = resolveProviderMeta(agentId).id;
    const entry = this.agents.get(id);
    if (!entry) return;
    entry.machine.dispose();
    this.agents.delete(id);
    this.broadcast();
  }

  ingest(signal: RawAgentSignal): void {
    if (!signal || typeof signal !== 'object') return;
    const source = signal.agentId || signal.source || 'deepseek-harness';
    const kind = String(signal.event || signal.type || '').toLowerCase();

    if (kind === 'client_exit') {
      this.removeAgent(source);
      return;
    }

    const entry = this.ensureAgent(source, {
      displayName: signal.displayName || signal.label,
      shortBadge: signal.shortBadge || signal.badge,
      brandColor: signal.brandColor || signal.colorHex,
      leaseMs: signal.leaseMs,
    });
    entry.lastSignalAt = Date.now();

    if (kind === 'register' || kind === 'heartbeat') {
      return;
    }

    if (
      (kind === 'session_end' || kind === 'disconnect' || kind === 'offline') &&
      !entry.sticky &&
      this.agents.size > 1
    ) {
      this.removeAgent(source);
      return;
    }

    entry.machine.applySignal(signal);
  }

  getSnapshot(): AgentSnapshot {
    const entries = Array.from(this.agents.values());
    entries.sort((a, b) => {
      const aUrgent = a.machine.phase === 'waiting_user' ? 0 : 1;
      const bUrgent = b.machine.phase === 'waiting_user' ? 0 : 1;
      if (aUrgent !== bUrgent) return aUrgent - bUrgent;
      return a.createdAt - b.createdAt;
    });

    const agents: CanonicalAgentState[] = entries.map((entry) => {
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

  broadcast(): void {
    const snap = this.getSnapshot();
    for (const listener of this.subscribers) {
      try {
        listener(snap);
      } catch {
        // Isolate failing downstream consumers
      }
    }
  }

  dispose(): void {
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

  private _startSweepTimer(): void {
    this._sweepTimer = setInterval(() => {
      const now = Date.now();
      let changed = false;

      for (const [id, entry] of this.agents.entries()) {
        const silentMs = now - entry.lastSignalAt;

        // Lease-based eviction: automatically removes crashed/vanished producers
        if (entry.leaseMs != null && entry.leaseMs > 0 && silentMs > entry.leaseMs) {
          entry.machine.dispose();
          this.agents.delete(id);
          changed = true;
          continue;
        }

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
          entry.leaseMs == null &&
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
    }, this.options.sweepIntervalMs);
    this._sweepTimer.unref?.();
  }
}
