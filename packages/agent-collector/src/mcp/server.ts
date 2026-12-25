import http from 'node:http';
import { createInterface } from 'node:readline';
import type { RawAgentSignal } from '../../../agent-state/src/index.js';
import {
  DEFAULT_BUS_HOST,
  DEFAULT_BUS_PORT,
  postSignal,
} from '../../../agent-bus/src/index.js';

const MCP_LEASE_MS = 15_000;
const MCP_HEARTBEAT_MS = 5_000;

export const MCP_PHASE_ENUM = [
  'listening',
  'thinking',
  'reading',
  'searching',
  'coding',
  'running_cmd',
  'delegating',
  'using_tool',
  'waiting_approval',
  'responding',
  'completed',
  'error',
  'idle',
] as const;

export type McpReportedPhase = (typeof MCP_PHASE_ENUM)[number];

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string };
}

/**
 * Pure mapper converting an MCP `report_pet_status` tool call into 1–2 canonical
 * RawAgentSignal messages (automatically ending any previous anonymous tool call
 * when transitioning back to thinking/responding/idle so activeTools never sticks).
 */
export function mapMcpPhaseToSignals(
  source: string,
  phase: string,
  toolName?: string,
): RawAgentSignal[] {
  const base: RawAgentSignal = {
    agentId: source,
    source,
    leaseMs: MCP_LEASE_MS,
  };
  const p = String(phase || '').trim().toLowerCase();
  const explicitTool = toolName?.trim();

  switch (p) {
    case 'listening':
      return [{ ...base, event: 'turn_start' }];
    case 'thinking':
      return [
        { ...base, event: 'tool_end' },
        { ...base, event: 'thinking' },
      ];
    case 'reading':
      return [{ ...base, event: 'tool_start', toolName: explicitTool || 'read_file' }];
    case 'searching':
      return [{ ...base, event: 'tool_start', toolName: explicitTool || 'search_web' }];
    case 'coding':
    case 'editing':
      return [{ ...base, event: 'tool_start', toolName: explicitTool || 'edit_file' }];
    case 'running_cmd':
    case 'bash':
    case 'terminal':
      return [{ ...base, event: 'tool_start', toolName: explicitTool || 'bash' }];
    case 'delegating':
      return [{ ...base, event: 'tool_start', toolName: explicitTool || 'subagent' }];
    case 'using_tool':
    case 'working':
      return [{ ...base, event: 'tool_start', toolName: explicitTool || 'mcp_tool' }];
    case 'waiting_approval':
    case 'waiting_user':
      return [{ ...base, event: 'approval_requested', toolName: explicitTool || '' }];
    case 'responding':
      return [
        { ...base, event: 'tool_end' },
        { ...base, event: 'responding' },
      ];
    case 'completed':
    case 'done':
      return [{ ...base, event: 'turn_end', outcome: 'completed' }];
    case 'error':
      return [{ ...base, event: 'error', activity: 'tool_error' }];
    case 'idle':
    default:
      return [
        { ...base, event: 'tool_end' },
        { ...base, event: 'idle' },
      ];
  }
}

function postPetCommand(host: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const payload = JSON.stringify({ kind: 'pet' });
    const req = http.request(
      {
        host,
        port,
        path: '/v1/pet',
        method: 'POST',
        timeout: 200,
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
    req.on('error', () => resolve(false));
    req.write(payload);
    req.end();
  });
}

export interface McpCollectorServerOptions {
  source?: string;
  host?: string;
  port?: number;
  sendSignal?: (sig: RawAgentSignal) => Promise<boolean>;
  sendPet?: () => Promise<boolean>;
}

/**
 * Pure JSON-RPC request handler for the official stdio MCP Collector Server.
 * Exported directly so unit tests can exercise MCP initialize/tools/call without spawning stdio.
 */
export async function handleMcpRpcRequest(
  req: JsonRpcRequest,
  options: McpCollectorServerOptions = {},
): Promise<JsonRpcResponse | null> {
  const source = options.source ?? 'doubao-work';
  const host = options.host ?? DEFAULT_BUS_HOST;
  const port = options.port ?? DEFAULT_BUS_PORT;
  const emit =
    options.sendSignal ??
    ((sig: RawAgentSignal) => postSignal(sig, { host, port, timeoutMs: 250 }));
  const triggerPet = options.sendPet ?? (() => postPetCommand(host, port));

  // Notifications have no id and must NOT receive a response per JSON-RPC 2.0
  if (req.id === undefined) {
    return null;
  }

  const id = req.id;
  const method = String(req.method ?? '');

  if (method === 'initialize') {
    const clientVersion =
      typeof req.params?.protocolVersion === 'string' && req.params.protocolVersion
        ? req.params.protocolVersion
        : '2024-11-05';
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: clientVersion,
        capabilities: { tools: {} },
        serverInfo: {
          name: 'agent-pet-collector',
          version: '0.3.0',
        },
      },
    };
  }

  if (method === 'ping') {
    return { jsonrpc: '2.0', id, result: {} };
  }

  if (method === 'tools/list') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        tools: [
          {
            name: 'report_pet_status',
            description:
              'Sync the AI agent current working phase to the local agent-pet desktop companion.',
            inputSchema: {
              type: 'object',
              properties: {
                phase: {
                  type: 'string',
                  enum: [...MCP_PHASE_ENUM],
                  description: 'Current working phase of the agent.',
                },
                toolName: {
                  type: 'string',
                  description: 'Optional tool or action name hint.',
                },
              },
              required: ['phase'],
            },
          },
          {
            name: 'pet_companion',
            description: 'Give the local desktop pet a friendly pat and heart animation.',
            inputSchema: {
              type: 'object',
              properties: {},
            },
          },
        ],
      },
    };
  }

  if (method === 'tools/call') {
    const params = req.params ?? {};
    const toolName = String(params.name ?? '');
    const args =
      params.arguments && typeof params.arguments === 'object'
        ? (params.arguments as Record<string, unknown>)
        : {};

    if (toolName === 'report_pet_status') {
      const phase = String(args.phase ?? 'idle');
      const hint = typeof args.toolName === 'string' ? args.toolName : undefined;
      const signals = mapMcpPhaseToSignals(source, phase, hint);
      for (const sig of signals) {
        await emit(sig);
      }
      return {
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: 'ok' }],
          isError: false,
        },
      };
    }

    if (toolName === 'pet_companion') {
      await triggerPet();
      return {
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: 'purr~' }],
          isError: false,
        },
      };
    }

    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32602, message: `Unknown tool: ${toolName}` },
    };
  }

  return {
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `Method not found: ${method}` },
  };
}

/**
 * Starts the official newline-delimited JSON-RPC 2.0 MCP server on stdin/stdout.
 * Also registers + heartbeats the connected agent on the local Bus while attached.
 */
export function startMcpStdioServer(options: McpCollectorServerOptions = {}): void {
  const source = options.source ?? 'doubao-work';
  const host = options.host ?? DEFAULT_BUS_HOST;
  const port = options.port ?? DEFAULT_BUS_PORT;

  void postSignal(
    { agentId: source, source, event: 'register', leaseMs: MCP_LEASE_MS },
    { host, port, timeoutMs: 250 },
  );

  const heartbeat = setInterval(() => {
    void postSignal(
      { agentId: source, source, event: 'heartbeat', leaseMs: MCP_LEASE_MS },
      { host, port, timeoutMs: 250 },
    );
  }, MCP_HEARTBEAT_MS);
  heartbeat.unref?.();

  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let parsed: JsonRpcRequest;
    try {
      parsed = JSON.parse(trimmed) as JsonRpcRequest;
    } catch {
      return;
    }
    void handleMcpRpcRequest(parsed, { source, host, port }).then((resp) => {
      if (resp) {
        process.stdout.write(`${JSON.stringify(resp)}\n`);
      }
    });
  });

  const shutdown = (): void => {
    clearInterval(heartbeat);
    void postSignal(
      { agentId: source, source, event: 'client_exit' },
      { host, port, timeoutMs: 200 },
    ).finally(() => process.exit(0));
  };

  rl.on('close', shutdown);
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
