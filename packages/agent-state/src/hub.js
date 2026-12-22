import http from 'node:http';
import { DEFAULT_HUB_HOST, DEFAULT_HUB_PORT, PROTOCOL_VERSION } from './types.js';

/**
 * Localhost HTTP + SSE Hub for `@agent-pet/agent-state`.
 *
 * Endpoints:
 * - `GET  /health`       Health & connected agent/subscriber counts
 * - `GET  /v1/snapshot`  Current canonical AgentSnapshot (also aliased at `/v1/state`)
 * - `GET  /v1/stream`    One-to-many Server-Sent Events (SSE) stream of canonical snapshots!
 * - `POST /v1/signals`   Ingest one or more RawAgentSignals (also aliased at `/v1/events` & `/event`)
 * - `POST /v1/command`   Broadcast a custom consumer command (e.g. `{ kind: 'pet' }`)
 */
export class AgentStateHubServer {
  /**
   * @param {import('./registry.js').AgentStateRegistry} registry
   * @param {{ host?: string, port?: number, onCommand?: (cmd: any) => void }} [options]
   */
  constructor(registry, options = {}) {
    this.registry = registry;
    this.host = options.host ?? DEFAULT_HUB_HOST;
    this.port = options.port ?? DEFAULT_HUB_PORT;
    this.onCommand = options.onCommand;
    this.server = null;
    this.actualPort = null;
    /** @type {Set<http.ServerResponse>} */
    this.sseClients = new Set();
    this._unsubscribe = null;
  }

  async start() {
    if (this.server) {
      return { ok: true, port: this.actualPort ?? this.port };
    }

    this._unsubscribe = this.registry.subscribe((snapshot) => {
      this._pushSse('snapshot', snapshot);
    });

    return new Promise((resolve) => {
      const server = http.createServer((req, res) => {
        this._handleRequest(req, res);
      });

      server.on('error', (err) => {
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

  async stop() {
    this._unsubscribe?.();
    this._unsubscribe = null;
    for (const res of this.sseClients) {
      try {
        res.end();
      } catch {
        // ignore
      }
    }
    this.sseClients.clear();

    const srv = this.server;
    this.server = null;
    this.actualPort = null;
    if (!srv) return;
    await new Promise((resolve) => srv.close(() => resolve()));
  }

  _pushSse(eventName, payload) {
    if (this.sseClients.size === 0) return;
    const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of this.sseClients) {
      try {
        res.write(frame);
      } catch {
        this.sseClients.delete(res);
      }
    }
  }

  /**
   * @param {http.IncomingMessage} req
   * @param {http.ServerResponse} res
   */
  _handleRequest(req, res) {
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

    res.setHeader('Content-Type', 'application/json; charset=utf-8');

    if (req.method === 'GET' && url === '/health') {
      const snap = this.registry.getSnapshot();
      res.writeHead(200);
      res.end(
        JSON.stringify({
          ok: true,
          service: 'agent-state-hub',
          v: PROTOCOL_VERSION,
          port: this.actualPort ?? this.port,
          activeAgents: snap.agents.length,
          streamSubscribers: this.sseClients.size,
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
        const cmd = !err && body && typeof body === 'object' ? body : { kind: 'pet' };
        this.onCommand?.(cmd);
        this._pushSse('command', cmd);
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
        const list = Array.isArray(parsed) ? parsed : [parsed];
        for (const item of list) {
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

  _readJsonBody(req, cb) {
    const chunks = [];
    let totalBytes = 0;
    req.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes <= 65_536) chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return cb(null, {});
      try {
        cb(null, JSON.parse(raw));
      } catch (err) {
        cb(err);
      }
    });
  }
}
