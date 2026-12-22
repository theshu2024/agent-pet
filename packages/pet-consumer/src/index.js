import { DesktopPetBridge, ensureMacBinary, ensureNativeBinary, ensureWinBinary } from './bridge.js';
import {
  DEFAULT_PET_CAPTIONS,
  computeFormation,
  mapCanonicalToPetAction,
  snapshotToPetRoster,
} from './mapper.js';

/**
 * Pure Consumer connecting `@agent-pet/agent-state` snapshots (from either an in-process
 * `AgentStateRegistry` or a remote SSE `AgentStateClient`) to the native macOS/Windows
 * Cozy Desk Kitten renderer.
 */
export class PetConsumer {
  /**
   * @param {{
   *   showBubble?: boolean,
   *   alwaysShowBadge?: boolean,
   *   alwaysOnTop?: boolean,
   *   scale?: number,
   *   maxVisiblePets?: number,
   *   sleepAfterMs?: number,
   *   captions?: Record<string, string>,
   *   logger?: any,
   *   onInteraction?: (evt: any) => void,
   *   onExit?: (code: number | null, signal: string | null) => void,
   * }} [options]
   */
  constructor(options = {}) {
    this.options = options;
    this.bridge = new DesktopPetBridge({
      showBubble: options.showBubble ?? true,
      alwaysShowBadge: options.alwaysShowBadge ?? true,
      alwaysOnTop: options.alwaysOnTop ?? true,
      scale: options.scale ?? 1.0,
      logger: options.logger ?? console,
      onInteraction: options.onInteraction,
      onExit: options.onExit,
    });
    this._latestSnapshot = null;
    this._lastRosterKey = '';
    this._sleepCheckTimer = null;
    this._unsubscribe = null;
  }

  /**
   * Launch native desktop pet window and start periodic idle->sleep visual checks.
   */
  start() {
    const ok = this.bridge.start();
    if (ok) {
      this._startSleepTicker();
      if (this._latestSnapshot) {
        this.applySnapshot(this._latestSnapshot, { force: true });
      }
    }
    return ok;
  }

  /**
   * Attach directly to an in-process `AgentStateRegistry`.
   * @param {any} registry
   */
  attachRegistry(registry) {
    this._unsubscribe?.();
    this._unsubscribe = registry.subscribe(
      (snapshot) => {
        this.applySnapshot(snapshot);
      },
      { emitInitial: true },
    );
    return this;
  }

  /**
   * Attach to a remote SSE `AgentStateClient` (`GET /v1/stream`).
   * @param {any} client
   */
  attachClient(client) {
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

  /**
   * Convert a canonical `AgentSnapshot` to a pet `roster` and push to the renderer if changed.
   * @param {any} snapshot
   * @param {{ force?: boolean }} [opts]
   */
  applySnapshot(snapshot, opts = {}) {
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

  pet() {
    this.bridge.send({ kind: 'pet' });
  }

  dispose() {
    this._unsubscribe?.();
    this._unsubscribe = null;
    if (this._sleepCheckTimer) {
      clearInterval(this._sleepCheckTimer);
      this._sleepCheckTimer = null;
    }
    this.bridge.dispose();
  }

  _startSleepTicker() {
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
};
