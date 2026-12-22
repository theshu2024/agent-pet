/**
 * DeepSeek Harness (`@deepseek-ai/dsh`) Provider translator.
 * Converts DSH Cordis events (`session/event`, `agent/assistant-stream`,
 * `approval/asked`, `approval/decided`, `tools/result`, `agent/request-error`)
 * into canonical `@agent-pet/agent-state` RawAgentSignals without leaking content.
 */

const SOURCE = 'deepseek-harness';

/**
 * Translate a DeepSeek Harness `session/event` payload into a RawAgentSignal.
 * @param {any} event
 */
export function fromDshSessionEvent(event) {
  if (!event || typeof event !== 'object') return null;
  const type = event.type;
  const data = event.data ?? event;

  switch (type) {
    case 'turn/start':
      return { agentId: SOURCE, event: 'turn_start', turn: data.turn };

    case 'user/message':
      return { agentId: SOURCE, event: 'listening' };

    case 'step/start':
      return { agentId: SOURCE, event: 'thinking', step: data.step };

    case 'approval/asked':
      return fromDshApprovalAsked(data);

    case 'approval/decided':
      return fromDshApprovalDecided(data);

    case 'tool/call':
      return {
        agentId: SOURCE,
        event: 'tool_start',
        callId: data.callId ?? data.id,
        toolName: String(data.name ?? data.toolName ?? 'tool'),
      };

    case 'tool/result':
      return {
        agentId: SOURCE,
        event: 'tool_end',
        callId: data.callId,
        toolName: String(data.name ?? data.toolName ?? 'tool'),
        isError: Boolean(data.isError ?? data.error),
      };

    case 'assistant/message': {
      const blocks = Array.isArray(data.content)
        ? data.content
        : Array.isArray(data.blocks)
          ? data.blocks
          : [];
      const hasToolCall = blocks.some(
        (b) => b && (b.type === 'tool-call' || b.type === 'tool_use'),
      );
      if (hasToolCall) return null;
      const hasText = blocks.some(
        (b) => b && b.type === 'text' && typeof b.text === 'string' && b.text.trim().length > 0,
      );
      return hasText ? { agentId: SOURCE, event: 'responding' } : null;
    }

    case 'step/end':
      return data.error ? { agentId: SOURCE, event: 'error', activity: 'model_error' } : null;

    case 'turn/end': {
      const reason = String(data.reason?.kind ?? data.reason ?? 'completed');
      return { agentId: SOURCE, event: 'turn_end', outcome: reason };
    }

    default:
      return null;
  }
}

/**
 * Translate a DeepSeek Harness `agent/assistant-stream` frame into a RawAgentSignal.
 * @param {any} payload
 */
export function fromDshAssistantStream(payload) {
  if (!payload || typeof payload !== 'object') return null;
  const frame = payload.frame ?? payload;
  if (!frame || typeof frame !== 'object') return null;

  const kind = frame.kind ?? frame.type;
  if (kind === 'start') {
    return {
      agentId: SOURCE,
      event: 'thinking',
      ...(typeof frame.turn === 'number' ? { turn: frame.turn } : {}),
      ...(typeof frame.step === 'number' ? { step: frame.step } : {}),
    };
  }
  if (kind === 'end') return null;

  const chunk = frame.chunk ?? frame;
  if (!chunk || typeof chunk !== 'object') return null;

  switch (chunk.type) {
    case 'block-start': {
      const blockType = chunk.blockType ?? chunk.block?.type;
      if (blockType === 'reasoning' || blockType === 'thinking') {
        return { agentId: SOURCE, event: 'thinking' };
      }
      if (blockType === 'tool-call' || blockType === 'tool_use') {
        return {
          agentId: SOURCE,
          event: 'tool_start',
          toolName: String(chunk.name ?? chunk.toolName ?? chunk.block?.name ?? 'tool'),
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
    case 'tool_call_delta':
      return {
        agentId: SOURCE,
        event: 'tool_start',
        toolName: String(chunk.name ?? chunk.toolName ?? 'tool'),
      };
    case 'text-delta':
      return { agentId: SOURCE, event: 'responding' };
    case 'block-end': {
      const block = chunk.block;
      if (block?.type === 'tool-call' || block?.type === 'tool_use') {
        return {
          agentId: SOURCE,
          event: 'tool_start',
          toolName: String(block.name ?? 'tool'),
        };
      }
      return null;
    }
    default:
      return null;
  }
}

export function fromDshApprovalAsked(data) {
  return {
    agentId: SOURCE,
    event: 'approval_requested',
    approvalId: data?.id ?? data?.requestId ?? data?.callId,
    toolName: String(data?.toolName ?? data?.tool ?? data?.name ?? ''),
    callId: data?.callId ?? '',
  };
}

export function fromDshApprovalDecided(data) {
  return {
    agentId: SOURCE,
    event: 'approval_resolved',
    approvalId: data?.id ?? data?.requestId ?? data?.callId,
    outcome: String(data?.outcome ?? data?.decision ?? 'allowed'),
    toolName: String(data?.toolName ?? ''),
  };
}

export function fromDshToolResult(_exec, result) {
  if (!result || !result.isError) return null;
  return { agentId: SOURCE, event: 'error', activity: 'tool_error' };
}

export function fromDshError() {
  return { agentId: SOURCE, event: 'error', activity: 'model_error' };
}
