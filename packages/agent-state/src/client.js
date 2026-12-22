import http from 'node:http';
import { DEFAULT_HUB_HOST, DEFAULT_HUB_PORT, PROTOCOL_VERSION } from './types.js';

/**
 * Probe whether a local `@agent-pet/agent-state` Hub is already running.
 */
export function probeHub(options = {}) {
  const host = options.host ?? DEFAULT_HUB_HOST;
  const port = options.port ?? Number(process.env.AGENT_PET_PORT || DEFAULT_HUB_PORT);
  const timeoutMs = options.timeoutMs ?? 250;

  return new Promise((resolve) => {
    const req = http.get({ host, port, path: '/health', timeout: timeoutMs }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          resolve({
            running: Boolean(body?.ok && (body?.service === 'agent-state-hub' || body?.service === 'agent-pet-hub')),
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

/**
 * Post one or more RawAgentSignals to the local Hub (strictly bounded by `timeoutMs`).
 */
export function postSignal(signal, options = {}) {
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

/**
 * Remote SSE consumer client for `@agent-pet/agent-state`.
 * Any external plugin (desktop pet, notification center, menu bar widget) can subscribe
 * to unified agent state in 3 lines without knowing anything about individual Agents!
 */
export class AgentStateClient {
  /**
   * @param {{ host?: string, port?: number, reconnectMs?: number }} [options]
   */
  constructor(options = {}) {
    this.host = options.host ?? DEFAULT_HUB_HOST;
    this.port = options.port ?? Number(process.env.AGENT_PET_PORT || DEFAULT_HUB_PORT);
    this.reconnectMs = options.reconnectMs ?? 1500;
    this._snapshotListeners = new Set();
    this._commandListeners = new Set();
    this._req = null;
    this._reconnectTimer = null;
    this._closed = false;
  }

  onSnapshot(listener) {
    this._snapshotListeners.add(listener);
    return () => this._snapshotListeners.delete(listener);
  }

  onCommand(listener) {
    this._commandListeners.add(listener);
    return () => this._commandListeners.delete(listener);
  }

  connect() {
    this._closed = false;
    this._openStream();
    return this;
  }

  close() {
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

  _openStream() {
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
        res.on('data', (chunk) => {
          buffer += chunk;
          let sep;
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

  _dispatchSseBlock(block) {
    let eventName = 'message';
    const dataLines = [];
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }
    if (dataLines.length === 0) return;
    try {
      const payload = JSON.parse(dataLines.join('\n'));
      if (eventName === 'snapshot') {
        for (const fn of this._snapshotListeners) fn(payload);
      } else if (eventName === 'command') {
        for (const fn of this._commandListeners) fn(payload);
      }
    } catch {
      // ignore malformed SSE payload
    }
  }

  _scheduleReconnect() {
    if (this._closed || this._reconnectTimer) return;
    this._reconnectTimer = setTimeout(() => {
      this._reconnectTimer = null;
      this._openStream();
    }, this.reconnectMs);
    this._reconnectTimer.unref?.();
  }
}
