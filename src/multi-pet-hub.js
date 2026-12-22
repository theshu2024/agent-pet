import http from 'node:http';
import {
  DEFAULT_HUB_HOST,
  DEFAULT_HUB_PORT,
  computeFormation,
  resolveAgentProfile,
} from './protocol.js';
import { DEFAULT_CAPTIONS, PetStateMachine } from './state-machine.js';

const DEFAULT_REGISTRY_OPTIONS = {
  /** Max concurrent visible pets in the same-position formation */
  maxVisiblePets: 6,
  /** Evict secondary idle/sleeping agents after this many ms so active pets reclaim full size */
  secondaryIdleEvictMs: 120_000,
  /** Safety timeout: if an agent goes silent while stuck busy, settle it back to idle */
  staleBusyTimeoutMs: 90_000,
  /** State machine defaults for each registered agent */
  machineOptions: {},
};

/**
 * Manages multiple concurrent Agent pets sharing a single desktop anchor.
 * Each agent gets its own PetStateMachine + identity profile, and the registry
 * broadcasts cohesive `roster` snapshots (with formation coordinates & scales)
 * to the native macOS / Windows renderer.
 */
export class MultiPetRegistry {
  /**
   * @param {(rosterMsg: any) => void} onRosterUpdate
   * @param {Partial<typeof DEFAULT_REGISTRY_OPTIONS>} [options]
   */
  constructor(onRosterUpdate, options = {}) {
    this.onRosterUpdate = onRosterUpdate;
    this.options = { ...DEFAULT_REGISTRY_OPTIONS, ...options };

    /**
     * @type {Map<string, {
     *   key: string,
     *   profile: { id: string, label: string, badge: string, colorHex: string },
     *   machine: PetStateMachine,
     *   latest: { state: string, caption: string, timestamp: number },
     *   createdAt: number,
     *   lastEventAt: number,
     *   sticky: boolean,
     * }>}
     */
    this.agents = new Map();
    this._sweepTimer = null;
    this._startSweepTimer();
  }

  /**
   * Ensure a primary/sticky agent exists (e.g. DeepSeek Harness when launched as a DSH plugin).
   * @param {string} source
   * @param {{ sticky?: boolean, badge?: string, label?: string, colorHex?: string }} [meta]
   */
  ensureAgent(source, meta = {}) {
    const profile = resolveAgentProfile(source, meta);
    const key = profile.id;
    let entry = this.agents.get(key);
    if (!entry) {
      const now = Date.now();
      entry = {
        key,
        profile,
        machine: new PetStateMachine(
          (msg) => {
            entry.latest = {
              state: msg.state ?? 'idle',
              caption: msg.caption ?? '',
              timestamp: msg.timestamp ?? Date.now(),
            };
            this.broadcast();
          },
          this.options.machineOptions,
        ),
        latest: {
          state: 'idle',
          caption: DEFAULT_CAPTIONS.idle,
          timestamp: now,
        },
        createdAt: now,
        lastEventAt: now,
        sticky: Boolean(meta.sticky),
      };
      this.agents.set(key, entry);
      this.broadcast();
    } else if (meta.sticky) {
      entry.sticky = true;
    }
    return entry;
  }

  /**
   * Remove an agent cleanly (e.g. when a session closes or plugin disconnects).
   * @param {string} source
   */
  removeAgent(source) {
    const key = resolveAgentProfile(source).id;
    const entry = this.agents.get(key);
    if (!entry) return;
    entry.machine.dispose();
    this.agents.delete(key);
    this.broadcast();
  }

  /**
   * Ingest a normalized AEP v1 event from any Agent adapter (HTTP, CLI hook, Cordis plugin).
   * @param {any} evt
   */
  ingestAepEvent(evt) {
    if (!evt || typeof evt !== 'object') return;
    const source = evt.source || 'deepseek-harness';
    const entry = this.ensureAgent(source, {
      badge: evt.badge,
      label: evt.label,
      colorHex: evt.colorHex,
    });
    entry.lastEventAt = Date.now();

    const kind = String(evt.event || evt.type || '').toLowerCase();
    const m = entry.machine;

    switch (kind) {
      case 'session_end':
      case 'disconnect': {
        if (!entry.sticky && this.agents.size > 1) {
          this.removeAgent(source);
        } else {
          m.handleSessionEvent({ type: 'turn/end', data: { reason: 'cancelled' } });
        }
        break;
      }
      case 'turn_start':
      case 'listening':
        m.handleSessionEvent({ type: 'turn/start', data: { turn: evt.turn } });
        break;
      case 'thinking':
      case 'step_start':
        m.handleSessionEvent({ type: 'step/start', data: { step: evt.step } });
        break;
      case 'tool_start':
      case 'tool_call':
        m.handleSessionEvent({
          type: 'tool/call',
          data: {
            callId: evt.callId ?? `${source}-${Date.now()}`,
            name: evt.toolName ?? evt.name ?? 'tool',
          },
        });
        break;
      case 'tool_end':
      case 'tool_result':
        m.handleSessionEvent({
          type: 'tool/result',
          data: {
            callId: evt.callId,
            name: evt.toolName ?? evt.name ?? 'tool',
            isError: Boolean(evt.isError || evt.outcome === 'error'),
          },
        });
        break;
      case 'approval_requested':
      case 'approval_asked':
      case 'waiting_approval':
        m.handleApprovalAsked({
          id: evt.approvalId ?? evt.id ?? `${source}-apr`,
          toolName: evt.toolName ?? evt.name ?? '',
          callId: evt.callId ?? '',
        });
        break;
      case 'approval_resolved':
      case 'approval_decided':
        m.handleApprovalDecided({
          id: evt.approvalId ?? evt.id,
          outcome: evt.outcome ?? 'allowed',
          toolName: evt.toolName ?? evt.name ?? '',
        });
        break;
      case 'responding':
        m.handleAssistantStream({
          frame: { kind: 'chunk', chunk: { type: 'text-delta', index: 0, text: 'x' } },
        });
        break;
      case 'turn_end':
      case 'done':
        m.handleSessionEvent({
          type: 'turn/end',
          data: { reason: evt.outcome ?? 'completed' },
        });
        break;
      case 'error':
        m.handleError(evt.error ?? 'error');
        break;
      case 'idle':
        m.handleSessionEvent({ type: 'turn/end', data: { reason: 'cancelled' } });
        break;
      default:
        break;
    }
  }

  /**
   * Build the ordered `roster` snapshot payload sent to macOS / Windows renderers.
   * Priority ordering puts `waiting_approval` pets at slot 0 (top of 品字型!) so they stand out.
   */
  getRosterSnapshot() {
    const entries = Array.from(this.agents.values());
    if (entries.length === 0) {
      return {
        kind: 'roster',
        formationScale: 1.0,
        pets: [],
        timestamp: Date.now(),
      };
    }

    // Sort: waiting_approval first, then stable creation order so pets don't jump slots needlessly
    entries.sort((a, b) => {
      const aUrgent = a.latest.state === 'waiting_approval' ? 0 : 1;
      const bUrgent = b.latest.state === 'waiting_approval' ? 0 : 1;
      if (aUrgent !== bUrgent) return aUrgent - bUrgent;
      return a.createdAt - b.createdAt;
    });

    const visible = entries.slice(0, this.options.maxVisiblePets);
    const formation = computeFormation(visible.length);

    const pets = visible.map((entry, idx) => ({
      id: entry.key,
      source: entry.profile.id,
      label: entry.profile.label,
      badge: entry.profile.badge,
      colorHex: entry.profile.colorHex,
      state: entry.latest.state,
      caption: entry.latest.caption,
      slotX: formation.slots[idx]?.x ?? 0,
      slotY: formation.slots[idx]?.y ?? 0,
    }));

    return {
      kind: 'roster',
      formationScale: formation.scale,
      totalAgents: entries.length,
      pets,
      timestamp: Date.now(),
    };
  }

  broadcast() {
    this.onRosterUpdate(this.getRosterSnapshot());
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
  }

  _startSweepTimer() {
    this._sweepTimer = setInterval(() => {
      const now = Date.now();
      let changed = false;

      for (const [key, entry] of this.agents.entries()) {
        const silentMs = now - entry.lastEventAt;
        const st = entry.latest.state;

        // Safety fallback: prevent stuck busy animation if an external agent crashed
        const isBusy =
          st !== 'idle' &&
          st !== 'sleeping' &&
          st !== 'waiting_approval' &&
          st !== 'done' &&
          st !== 'error';
        if (isBusy && this.options.staleBusyTimeoutMs > 0 && silentMs > this.options.staleBusyTimeoutMs) {
          entry.machine.handleSessionEvent({ type: 'turn/end', data: { reason: 'cancelled' } });
          changed = true;
          continue;
        }

        // Evict long-idle non-sticky secondary agents when multiple pets are on screen
        if (
          !entry.sticky &&
          this.agents.size > 1 &&
          (st === 'idle' || st === 'sleeping') &&
          this.options.secondaryIdleEvictMs > 0 &&
          silentMs > this.options.secondaryIdleEvictMs
        ) {
          entry.machine.dispose();
          this.agents.delete(key);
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

/**
 * Lightweight local HTTP Hub (127.0.0.1:47291) enabling zero-friction multi-agent
 * event ingestion from DeepSeek Harness, Codex, WorkBuddy, Doubao Work, Claude Code, Cursor, etc.
 */
export class PetHubServer {
  /**
   * @param {MultiPetRegistry} registry
   * @param {{ host?: string, port?: number, logger?: any, onPetCommand?: () => void }} [options]
   */
  constructor(registry, options = {}) {
    this.registry = registry;
    this.host = options.host ?? DEFAULT_HUB_HOST;
    this.port = options.port ?? DEFAULT_HUB_PORT;
    this.logger = options.logger ?? console;
    this.onPetCommand = options.onPetCommand;
    this.server = null;
    this.actualPort = null;
  }

  /**
   * Start listening on localhost. Resolves `{ ok, port, reason }`.
   */
  async start() {
    if (this.server) {
      return { ok: true, port: this.actualPort ?? this.port };
    }

    return new Promise((resolve) => {
      const server = http.createServer((req, res) => {
        this._handleRequest(req, res);
      });

      server.on('error', (err) => {
        resolve({
          ok: false,
          code: err?.code,
          reason: err?.message ?? String(err),
        });
      });

      server.listen(this.port, this.host, () => {
        const addr = server.address();
        this.server = server;
        this.actualPort = typeof addr === 'object' && addr ? addr.port : this.port;
        resolve({ ok: true, port: this.actualPort });
      });
    });
  }

  async stop() {
    const srv = this.server;
    this.server = null;
    this.actualPort = null;
    if (!srv) return;
    await new Promise((resolve) => srv.close(() => resolve()));
  }

  /**
   * @param {http.IncomingMessage} req
   * @param {http.ServerResponse} res
   */
  _handleRequest(req, res) {
    const url = req.url || '/';
    res.setHeader('Content-Type', 'application/json; charset=utf-8');

    if (req.method === 'GET' && url === '/health') {
      const snapshot = this.registry.getRosterSnapshot();
      res.writeHead(200);
      res.end(
        JSON.stringify({
          ok: true,
          service: 'agent-pet-hub',
          port: this.actualPort ?? this.port,
          activePets: snapshot.pets.length,
        }),
      );
      return;
    }

    if (req.method === 'GET' && url === '/v1/state') {
      res.writeHead(200);
      res.end(JSON.stringify(this.registry.getRosterSnapshot()));
      return;
    }

    if (req.method === 'POST' && url === '/v1/pet') {
      this.onPetCommand?.();
      res.writeHead(200);
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    if (req.method === 'POST' && (url === '/v1/events' || url === '/event')) {
      const chunks = [];
      let totalBytes = 0;
      req.on('data', (chunk) => {
        totalBytes += chunk.length;
        if (totalBytes <= 65_536) {
          chunks.push(chunk);
        }
      });
      req.on('end', () => {
        try {
          const raw = Buffer.concat(chunks).toString('utf8');
          const parsed = JSON.parse(raw);
          const list = Array.isArray(parsed) ? parsed : [parsed];
          for (const item of list) {
            this.registry.ingestAepEvent(item);
          }
          res.writeHead(202);
          res.end(JSON.stringify({ ok: true, accepted: list.length }));
        } catch (err) {
          res.writeHead(400);
          res.end(JSON.stringify({ ok: false, error: err?.message ?? 'Invalid JSON' }));
        }
      });
      return;
    }

    res.writeHead(404);
    res.end(JSON.stringify({ ok: false, error: 'Not Found' }));
  }
}
