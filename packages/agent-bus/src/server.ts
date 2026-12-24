import http, { type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import {
  AgentStateRegistry,
  DEFAULT_HUB_HOST,
  DEFAULT_HUB_PORT,
  PROTOCOL_VERSION,
  type RawAgentSignal,
} from '../../agent-state/src/index.js';

export const DEFAULT_BUS_HOST = DEFAULT_HUB_HOST;
export const DEFAULT_BUS_PORT = DEFAULT_HUB_PORT;

export interface AgentBusServerOptions {
  host?: string;
  port?: number;
  onCommand?: (cmd: Record<string, unknown>) => void;
}

export interface BusStartResult {
  ok: boolean;
  port?: number;
  code?: string;
  reason?: string;
}

/**
 * Lightweight local HTTP + one-to-many SSE bus.
 * Receives raw signals from any number of collectors, delegates state normalization
 * to the pure `@agent-pet/agent-state` registry, and fans out canonical snapshots
 * (`/v1/stream`) and optional raw signals (`/v1/raw-stream`) to concurrent consumers.
 */
export class AgentBusServer {
  private readonly registry: AgentStateRegistry;
  private readonly host: string;
  private readonly port: number;
  private readonly onCommand?: (cmd: Record<string, unknown>) => void;
  private server: Server | null = null;
  public actualPort: number | null = null;
  private readonly sseClients = new Set<ServerResponse>();
  private readonly rawSseClients = new Set<ServerResponse>();
  private _unsubscribe: (() => void) | null = null;

  constructor(registry: AgentStateRegistry, options: AgentBusServerOptions = {}) {
    this.registry = registry;
    this.host = options.host ?? DEFAULT_BUS_HOST;
    this.port = options.port ?? DEFAULT_BUS_PORT;
    this.onCommand = options.onCommand;
  }

  async start(): Promise<BusStartResult> {
    if (this.server) {
      return { ok: true, port: this.actualPort ?? this.port };
    }

    this._unsubscribe = this.registry.subscribe((snapshot) => {
      this._pushSse(this.sseClients, 'snapshot', snapshot);
    });

    return new Promise((resolve) => {
      const server = http.createServer((req, res) => {
        this._handleRequest(req, res);
      });

      server.on('error', (err: NodeJS.ErrnoException) => {
        this._unsubscribe?.();
        this._unsubscribe = null;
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

  async stop(): Promise<void> {
    this._unsubscribe?.();
    this._unsubscribe = null;
    for (const group of [this.sseClients, this.rawSseClients]) {
      for (const res of group) {
        try {
          res.end();
        } catch {
          // ignore
        }
      }
      group.clear();
    }

    const srv = this.server;
    this.server = null;
    this.actualPort = null;
    if (!srv) return;
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }

  private _pushSse(clients: Set<ServerResponse>, eventName: string, payload: unknown): void {
    if (clients.size === 0) return;
    const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of clients) {
      try {
        res.write(frame);
      } catch {
        clients.delete(res);
      }
    }
  }

  private _handleRequest(req: IncomingMessage, res: ServerResponse): void {
    const url = (req.url || '/').split('?')[0];

    if (req.method === 'GET' && url === '/v1/stream') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      });
      res.write(`event: snapshot\ndata: ${JSON.stringify(this.registry.getSnapshot())}\n\n`);
      this.sseClients.add(res);
      req.on('close', () => {
        this.sseClients.delete(res);
      });
      return;
    }

    if (req.method === 'GET' && url === '/v1/raw-stream') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      });
      res.write(': connected\n\n');
      this.rawSseClients.add(res);
      req.on('close', () => {
        this.rawSseClients.delete(res);
      });
      return;
    }

    res.setHeader('Content-Type', 'application/json; charset=utf-8');

    if (req.method === 'GET' && url === '/health') {
      const snap = this.registry.getSnapshot();
      res.writeHead(200);
      res.end(
        JSON.stringify({
          ok: true,
          service: 'agent-bus',
          v: PROTOCOL_VERSION,
          port: this.actualPort ?? this.port,
          activeAgents: snap.agents.length,
          streamSubscribers: this.sseClients.size,
          rawSubscribers: this.rawSseClients.size,
        }),
      );
      return;
    }

    if (req.method === 'GET' && (url === '/v1/snapshot' || url === '/v1/state')) {
      res.writeHead(200);
      res.end(JSON.stringify(this.registry.getSnapshot()));
      return;
    }

    if (req.method === 'POST' && (url === '/v1/command' || url === '/v1/pet')) {
      this._readJsonBody(req, (err, body) => {
        const cmd =
          !err && body && typeof body === 'object' && !Array.isArray(body)
            ? (body as Record<string, unknown>)
            : { kind: 'pet' };
        this.onCommand?.(cmd);
        this._pushSse(this.sseClients, 'command', cmd);
        res.writeHead(200);
        res.end(JSON.stringify({ ok: true }));
      });
      return;
    }

    if (req.method === 'POST' && (url === '/v1/signals' || url === '/v1/events' || url === '/event')) {
      this._readJsonBody(req, (err, parsed) => {
        if (err) {
          res.writeHead(400);
          res.end(JSON.stringify({ ok: false, error: err.message }));
          return;
        }
        const list = (Array.isArray(parsed) ? parsed : [parsed]) as RawAgentSignal[];
        for (const item of list) {
          this._pushSse(this.rawSseClients, 'signal', item);
          this.registry.ingest(item);
        }
        res.writeHead(202);
        res.end(JSON.stringify({ ok: true, accepted: list.length }));
      });
      return;
    }

    res.writeHead(404);
    res.end(JSON.stringify({ ok: false, error: 'Not Found' }));
  }

  private _readJsonBody(req: IncomingMessage, cb: (err: Error | null, parsed?: unknown) => void): void {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    req.on('data', (chunk: Buffer) => {
      totalBytes += chunk.length;
      if (totalBytes <= 65_536) chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return cb(null, {});
      try {
        cb(null, JSON.parse(raw));
      } catch (err) {
        cb(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }
}

/** @deprecated Alias kept for backward compatibility; use `AgentBusServer`. */
export const AgentStateHubServer = AgentBusServer;
export type AgentStateHubOptions = AgentBusServerOptions;
export type HubStartResult = BusStartResult;
