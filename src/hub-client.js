import http from 'node:http';
import { AEP_VERSION, DEFAULT_HUB_HOST, DEFAULT_HUB_PORT } from './protocol.js';

/**
 * Check whether an agent-pet Hub is already running on localhost.
 * @param {{ host?: string, port?: number, timeoutMs?: number }} [options]
 * @returns {Promise<{ running: boolean, port: number, activePets?: number }>}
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
            running: Boolean(body?.ok && body?.service === 'agent-pet-hub'),
            port,
            activePets: body?.activePets,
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
 * Fire-and-forget AEP v1 event emitter to the local Hub.
 * Strictly bounded by `timeoutMs` so it NEVER blocks a host Agent hook or loop.
 *
 * @param {Record<string, unknown>} event
 * @param {{ host?: string, port?: number, timeoutMs?: number }} [options]
 * @returns {Promise<boolean>}
 */
export function postEventToHub(event, options = {}) {
  const host = options.host ?? DEFAULT_HUB_HOST;
  const port = options.port ?? Number(process.env.AGENT_PET_PORT || DEFAULT_HUB_PORT);
  const timeoutMs = options.timeoutMs ?? 120;

  const payload = JSON.stringify({
    v: AEP_VERSION,
    ts: Date.now(),
    ...event,
  });

  return new Promise((resolve) => {
    const req = http.request(
      {
        host,
        port,
        path: '/v1/events',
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
