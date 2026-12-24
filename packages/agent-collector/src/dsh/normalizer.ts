import type { RawAgentSignal } from '../../../agent-state/src/index.js';

const SOURCE = 'deepseek-harness';

type UnknownRecord = Record<string, unknown>;

function asRecord(val: unknown): UnknownRecord {
  return val && typeof val === 'object' ? (val as UnknownRecord) : {};
}

export function fromDshSessionEvent(event: unknown): RawAgentSignal | null {
  if (!event || typeof event !== 'object') return null;
  const ev = event as UnknownRecord;
  // Ignore compaction/pruning replacement copies on the model surface
  if (ev.surfaceOp === 'replace') return null;
  const type = String(ev.type ?? '');
  const data = asRecord(ev.data ?? ev);

  switch (type) {
    case 'turn/start':
      return {
        agentId: SOURCE,
        event: 'turn_start',
        turn: typeof data.turn === 'number' ? data.turn : undefined,
      };

    case 'user/message': {
      // DSH injects synthetic user/message events (e.g. source.kind === "runtime-context")
      // inside step() before model requests; ignore non-human messages so they never
      // reset active state mid-turn.
      const msg = asRecord(data.message ?? data);
      const source = asRecord(msg.source ?? data.source);
      const sourceKind = source.kind != null ? String(source.kind) : '';
      if (sourceKind && sourceKind !== 'user' && sourceKind !== 'human') {
        return null;
      }
      return { agentId: SOURCE, event: 'listening' };
    }

    case 'step/start':
      return {
        agentId: SOURCE,
        event: 'thinking',
        step: typeof data.step === 'number' ? data.step : undefined,
      };

    case 'approval/asked':
      return fromDshApprovalAsked(data);

    case 'approval/decided':
      return fromDshApprovalDecided(data);

    case 'tool/call':
      return {
        agentId: SOURCE,
        event: 'tool_start',
        callId: data.callId != null ? String(data.callId) : data.id != null ? String(data.id) : undefined,
        toolName: String(data.name ?? data.toolName ?? 'tool'),
      };

    case 'tool/result': {
      // Real DSH tool/result wraps the tool message in data.message:
      // { turn, step, message: { role: 'tool', source: { kind: 'tool', callId }, toolCallId, isError, ... }, error?, meta? }
      const msg = asRecord(data.message);
      const msgSource = asRecord(msg.source);
      const rawCallId = data.callId ?? msg.toolCallId ?? msgSource.callId ?? data.toolCallId;
      const rawName = data.name ?? data.toolName ?? msg.toolName ?? msg.name;
      const isError = Boolean(data.isError ?? msg.isError ?? data.error);
      return {
        agentId: SOURCE,
        event: 'tool_end',
        ...(rawCallId != null && String(rawCallId) !== '' ? { callId: String(rawCallId) } : {}),
        toolName: String(rawName ?? 'tool'),
        isError,
      };
    }

    case 'assistant/message': {
      // Real DSH assistant/message wraps blocks in data.message.content
      const msg = asRecord(data.message);
      const blocks = Array.isArray(msg.content)
        ? msg.content
        : Array.isArray(data.content)
          ? data.content
          : Array.isArray(data.blocks)
            ? data.blocks
            : [];
      const hasToolCall = blocks.some((b) => {
        const rec = asRecord(b);
        return rec.type === 'tool-call' || rec.type === 'tool_use';
      });
      if (hasToolCall) return null;
      const hasText = blocks.some((b) => {
        const rec = asRecord(b);
        return rec.type === 'text' && typeof rec.text === 'string' && rec.text.trim().length > 0;
      });
      return hasText ? { agentId: SOURCE, event: 'responding' } : null;
    }

    case 'step/end':
      return data.error ? { agentId: SOURCE, event: 'error', activity: 'model_error' } : null;

    case 'turn/end': {
      const reasonObj = asRecord(data.reason);
      const reason = String(reasonObj.kind ?? data.reason ?? 'completed');
      return { agentId: SOURCE, event: 'turn_end', outcome: reason };
    }

    default:
      return null;
  }
}

export function fromDshAssistantStream(payload: unknown): RawAgentSignal | null {
  if (!payload || typeof payload !== 'object') return null;
  const p = payload as UnknownRecord;
  const frame = asRecord(p.frame ?? p);

  const kind = String(frame.kind ?? frame.type ?? '');
  if (kind === 'start') {
    return {
      agentId: SOURCE,
      event: 'thinking',
      ...(typeof frame.turn === 'number' ? { turn: frame.turn } : {}),
      ...(typeof frame.step === 'number' ? { step: frame.step } : {}),
    };
  }
  if (kind === 'end') return null;

  const chunk = asRecord(frame.chunk ?? frame);
  const chunkType = String(chunk.type ?? '');

  switch (chunkType) {
    case 'block-start': {
      const block = asRecord(chunk.block);
      const blockType = String(chunk.blockType ?? block.type ?? '');
      if (blockType === 'reasoning' || blockType === 'thinking') {
        return { agentId: SOURCE, event: 'thinking' };
      }
      if (blockType === 'tool-call' || blockType === 'tool_use') {
        const name = chunk.name ?? chunk.toolName ?? block.name;
        return {
          agentId: SOURCE,
          event: 'tool_preview',
          ...(name ? { toolName: String(name) } : {}),
        };
      }
      if (blockType === 'text') {
        return { agentId: SOURCE, event: 'responding' };
      }
      return null;
    }
    case 'reasoning-delta':
    case 'thinking-delta':
      return { agentId: SOURCE, event: 'thinking' };
    case 'tool-call-delta':
    case 'tool_call_delta': {
      // Streaming argument chunks usually omit toolName; never count them in activeTools
      const name = chunk.name ?? chunk.toolName;
      if (!name) return null;
      return {
        agentId: SOURCE,
        event: 'tool_preview',
        toolName: String(name),
      };
    }
    case 'text-delta':
      return { agentId: SOURCE, event: 'responding' };
    case 'block-end': {
      const block = asRecord(chunk.block);
      if (block.type === 'tool-call' || block.type === 'tool_use') {
        return {
          agentId: SOURCE,
          event: 'tool_preview',
          ...(block.name ? { toolName: String(block.name) } : {}),
        };
      }
      return null;
    }
    default:
      return null;
  }
}

export function fromDshApprovalAsked(data: unknown): RawAgentSignal {
  const rec = asRecord(data);
  return {
    agentId: SOURCE,
    event: 'approval_requested',
    approvalId:
      rec.id != null
        ? String(rec.id)
        : rec.requestId != null
          ? String(rec.requestId)
          : rec.callId != null
            ? String(rec.callId)
            : undefined,
    toolName: String(rec.toolName ?? rec.tool ?? rec.name ?? ''),
    callId: rec.callId != null ? String(rec.callId) : '',
  };
}

export function fromDshApprovalDecided(data: unknown): RawAgentSignal {
  const rec = asRecord(data);
  return {
    agentId: SOURCE,
    event: 'approval_resolved',
    approvalId:
      rec.id != null
        ? String(rec.id)
        : rec.requestId != null
          ? String(rec.requestId)
          : rec.callId != null
            ? String(rec.callId)
            : undefined,
    outcome: String(rec.outcome ?? rec.decision ?? 'allowed'),
    toolName: String(rec.toolName ?? ''),
  };
}

export function fromDshToolResult(_exec: unknown, result: unknown): RawAgentSignal | null {
  const rec = asRecord(result);
  if (!rec.isError) return null;
  return { agentId: SOURCE, event: 'error', activity: 'tool_error' };
}

export function fromDshError(): RawAgentSignal {
  return { agentId: SOURCE, event: 'error', activity: 'model_error' };
}
