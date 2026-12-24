import http, { type ClientRequest } from 'node:http';
import {
  DEFAULT_HUB_HOST,
  DEFAULT_HUB_PORT,
  PROTOCOL_VERSION,
  type AgentSnapshot,
  type RawAgentSignal,
} from '../../agent-state/src/index.js';

export interface BusEndpointOptions {
  host?: string;
  port?: number;
  timeoutMs?: number;
}

export function probeBus(
  options: BusEndpointOptions = {},
): Promise<{ running: boolean; port: number; activeAgents?: number }> {
  const host = options.host ?? DEFAULT_HUB_HOST;
  const port = options.port ?? Number(process.env.AGENT_PET_PORT || DEFAULT_HUB_PORT);
  const timeoutMs = options.timeoutMs ?? 250;

  return new Promise((resolve) => {
    const req = http.get({ host, port, path: '/health', timeout: timeoutMs }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => {
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
            ok?: boolean;
            service?: string;
            activeAgents?: number;
            activePets?: number;
          };
          resolve({
            running: Boolean(
              body?.ok &&
                (body?.service === 'agent-bus' ||
                  body?.service === 'agent-state-hub' ||
                  body?.service === 'agent-pet-hub'),
            ),
            port,
            activeAgents: body?.activeAgents ?? body?.activePets ?? 0,
          });
        } catch {
          resolve({ running: false, port });
        }
      });
    });

    req.on('timeout', () => {
      req.destroy();
      resolve({ running: false, port });
    });
    req.on('error', () => {
      resolve({ running: false, port });
    });
  });
}

export function postSignal(signal: RawAgentSignal, options: BusEndpointOptions = {}): Promise<boolean> {
  const host = options.host ?? DEFAULT_HUB_HOST;
  const port = options.port ?? Number(process.env.AGENT_PET_PORT || DEFAULT_HUB_PORT);
  const timeoutMs = options.timeoutMs ?? 120;

  const payload = JSON.stringify({
    v: PROTOCOL_VERSION,
    ts: Date.now(),
    ...signal,
  });

  return new Promise((resolve) => {
    const req = http.request(
      {
        host,
        port,
        path: '/v1/signals',
        method: 'POST',
        timeout: timeoutMs,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
        },
      },
      (res) => {
        res.resume();
        resolve(res.statusCode != null && res.statusCode >= 200 && res.statusCode < 300);
      },
    );

    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
    req.on('error', () => {
      resolve(false);
    });

    req.write(payload);
    req.end();
  });
}

export class AgentBusClient {
  private readonly host: string;
  private readonly port: number;
  private readonly reconnectMs: number;
  private readonly _snapshotListeners = new Set<(snap: AgentSnapshot) => void>();
  private readonly _commandListeners = new Set<(cmd: Record<string, unknown>) => void>();
  private _req: ClientRequest | null = null;
  private _reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private _closed = false;

  constructor(options: { host?: string; port?: number; reconnectMs?: number } = {}) {
    this.host = options.host ?? DEFAULT_HUB_HOST;
    this.port = options.port ?? Number(process.env.AGENT_PET_PORT || DEFAULT_HUB_PORT);
    this.reconnectMs = options.reconnectMs ?? 1500;
  }

  onSnapshot(listener: (snap: AgentSnapshot) => void): () => void {
    this._snapshotListeners.add(listener);
    return () => this._snapshotListeners.delete(listener);
  }

  onCommand(listener: (cmd: Record<string, unknown>) => void): () => void {
    this._commandListeners.add(listener);
    return () => this._commandListeners.delete(listener);
  }

  connect(): this {
    this._closed = false;
    this._openStream();
    return this;
  }

  close(): void {
    this._closed = true;
    if (this._reconnectTimer) {
      clearTimeout(this._reconnectTimer);
      this._reconnectTimer = null;
    }
    if (this._req) {
      this._req.destroy();
      this._req = null;
    }
  }

  private _openStream(): void {
    if (this._closed) return;
    const req = http.get(
      {
        host: this.host,
        port: this.port,
        path: '/v1/stream',
        headers: { Accept: 'text/event-stream' },
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          this._scheduleReconnect();
          return;
        }
        let buffer = '';
        res.setEncoding('utf8');
        res.on('data', (chunk: string) => {
          buffer += chunk;
          let sep: number;
          while ((sep = buffer.indexOf('\n\n')) !== -1) {
            const block = buffer.slice(0, sep);
            buffer = buffer.slice(sep + 2);
            this._dispatchSseBlock(block);
          }
        });
        res.on('end', () => this._scheduleReconnect());
        res.on('error', () => this._scheduleReconnect());
      },
    );
    req.on('error', () => this._scheduleReconnect());
    this._req = req;
  }

  private _dispatchSseBlock(block: string): void {
    let eventName = 'message';
    const dataLines: string[] = [];
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }
    if (dataLines.length === 0) return;
    try {
      const payload = JSON.parse(dataLines.join('\n')) as unknown;
      if (eventName === 'snapshot') {
        for (const fn of this._snapshotListeners) fn(payload as AgentSnapshot);
      } else if (eventName === 'command') {
        for (const fn of this._commandListeners) fn(payload as Record<string, unknown>);
      }
    } catch {
      // ignore malformed SSE payload
    }
  }

  private _scheduleReconnect(): void {
    if (this._closed || this._reconnectTimer) return;
    this._reconnectTimer = setTimeout(() => {
      this._reconnectTimer = null;
      this._openStream();
    }, this.reconnectMs);
    this._reconnectTimer.unref?.();
  }
}

/** @deprecated Aliases kept for backward compatibility. */
export const AgentStateClient = AgentBusClient;
export const probeHub = probeBus;
export type HubEndpointOptions = BusEndpointOptions;
