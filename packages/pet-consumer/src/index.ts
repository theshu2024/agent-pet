import type { AgentSnapshot, AgentStateRegistry } from '../../agent-state/src/index.js';
import type { AgentBusClient } from '../../agent-bus/src/index.js';
import {
  DesktopPetBridge,
  ensureMacBinary,
  ensureNativeBinary,
  ensureWinBinary,
  type DesktopPetBridgeOptions,
  type LoggerLike,
} from './bridge.js';
import {
  DEFAULT_PET_CAPTIONS,
  computeFormation,
  mapCanonicalToPetAction,
  snapshotToPetRoster,
  type FormationLayout,
  type FormationSlot,
  type PetAction,
  type PetRosterMessage,
  type PetRosterSlot,
  type RosterProjectionOptions,
} from './mapper.js';

export interface PetConsumerOptions extends DesktopPetBridgeOptions {
  maxVisiblePets?: number;
  sleepAfterMs?: number;
  captions?: Partial<Record<PetAction, string>>;
}

export class PetConsumer {
  private readonly options: PetConsumerOptions;
  public readonly bridge: DesktopPetBridge;
  private _latestSnapshot: AgentSnapshot | null = null;
  private _lastRosterKey = '';
  private _sleepCheckTimer: ReturnType<typeof setInterval> | null = null;
  private _unsubscribe: (() => void) | null = null;

  constructor(options: PetConsumerOptions = {}) {
    this.options = options;
    this.bridge = new DesktopPetBridge({
      showBubble: options.showBubble ?? true,
      alwaysShowBadge: options.alwaysShowBadge ?? true,
      alwaysOnTop: options.alwaysOnTop ?? true,
      scale: options.scale ?? 1.0,
      startHidden: options.startHidden ?? false,
      logger: options.logger ?? console,
      onInteraction: options.onInteraction,
      onExit: options.onExit,
    });
  }

  start(): boolean {
    const ok = this.bridge.start();
    if (ok) {
      this._startSleepTicker();
      if (this._latestSnapshot) {
        this.applySnapshot(this._latestSnapshot, { force: true });
      }
    }
    return ok;
  }

  attachRegistry(registry: AgentStateRegistry): this {
    this._unsubscribe?.();
    this._unsubscribe = registry.subscribe(
      (snapshot) => {
        this.applySnapshot(snapshot);
      },
      { emitInitial: true },
    );
    return this;
  }

  attachClient(client: AgentBusClient): this {
    this._unsubscribe?.();
    const unsubSnap = client.onSnapshot((snapshot) => this.applySnapshot(snapshot));
    const unsubCmd = client.onCommand((cmd) => {
      if (cmd?.kind === 'pet') this.pet();
    });
    this._unsubscribe = () => {
      unsubSnap();
      unsubCmd();
    };
    return this;
  }

  applySnapshot(snapshot: AgentSnapshot, opts: { force?: boolean } = {}): PetRosterMessage {
    this._latestSnapshot = snapshot;
    const roster = snapshotToPetRoster(snapshot, {
      maxVisiblePets: this.options.maxVisiblePets ?? 6,
      sleepAfterMs: this.options.sleepAfterMs ?? 45_000,
      captions: this.options.captions,
    });

    const key = JSON.stringify(
      roster.pets.map((p) => [p.id, p.state, p.caption, p.badge, p.slotX, p.slotY]),
    );
    if (!opts.force && key === this._lastRosterKey) {
      return roster;
    }
    this._lastRosterKey = key;
    this.bridge.send(roster);
    return roster;
  }

  pet(): void {
    this.bridge.send({ kind: 'pet' });
  }

  dispose(): void {
    this._unsubscribe?.();
    this._unsubscribe = null;
    if (this._sleepCheckTimer) {
      clearInterval(this._sleepCheckTimer);
      this._sleepCheckTimer = null;
    }
    this.bridge.dispose();
  }

  private _startSleepTicker(): void {
    if (this._sleepCheckTimer) return;
    const sleepMs = this.options.sleepAfterMs ?? 45_000;
    if (sleepMs <= 0) return;
    this._sleepCheckTimer = setInterval(() => {
      if (this._latestSnapshot) {
        this.applySnapshot(this._latestSnapshot);
      }
    }, Math.min(3000, Math.max(500, Math.floor(sleepMs / 4))));
    this._sleepCheckTimer.unref?.();
  }
}

export {
  DesktopPetBridge,
  DEFAULT_PET_CAPTIONS,
  computeFormation,
  mapCanonicalToPetAction,
  snapshotToPetRoster,
  ensureMacBinary,
  ensureWinBinary,
  ensureNativeBinary,
  type LoggerLike,
  type DesktopPetBridgeOptions,
  type PetAction,
  type FormationSlot,
  type FormationLayout,
  type PetRosterSlot,
  type PetRosterMessage,
  type RosterProjectionOptions,
};
