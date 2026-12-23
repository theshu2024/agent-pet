import type { RawAgentSignal } from '../../../agent-state/src/index.js';

export interface HookHints {
  eventHint?: string;
  toolHint?: string;
}

export function translateHookToSignal(
  source: string,
  payload: unknown = {},
  hints: HookHints = {},
): RawAgentSignal | null {
  const data = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
  const toolObj = data.tool && typeof data.tool === 'object' ? (data.tool as Record<string, unknown>) : {};
  const toolResp =
    data.tool_response && typeof data.tool_response === 'object'
      ? (data.tool_response as Record<string, unknown>)
      : {};

  const rawEvent = String(
    hints.eventHint ??
      data.hook_event_name ??
      data.hookEventName ??
      data.event ??
      data.type ??
      '',
  ).trim();

  const lower = rawEvent.toLowerCase();
  const toolName = String(
    hints.toolHint ?? data.tool_name ?? data.toolName ?? toolObj.name ?? data.name ?? '',
  ).trim();

  const callId = data.tool_use_id ?? data.call_id ?? data.callId;
  const sessionId = data.session_id ?? data.sessionId ?? data.thread_id;

  const base: RawAgentSignal = {
    agentId: source,
    source,
    ...(sessionId != null ? { sessionId: String(sessionId) } : {}),
    ...(callId != null ? { callId: String(callId) } : {}),
    ...(toolName ? { toolName } : {}),
  };

  if (lower === 'sessionstart' || lower === 'session_start' || lower === 'session.created') {
    return { ...base, event: 'idle' };
  }
  if (lower === 'sessionend' || lower === 'session_end' || lower === 'disconnect') {
    return { ...base, event: 'session_end' };
  }

  if (
    lower === 'userpromptsubmit' ||
    lower === 'beforesubmitprompt' ||
    lower === 'turn_start' ||
    lower === 'listening'
  ) {
    return { ...base, event: 'turn_start' };
  }

  if (lower === 'premodelrequest' || lower === 'thinking' || lower === 'step_start') {
    return { ...base, event: 'thinking' };
  }

  if (
    lower === 'permissionrequest' ||
    lower === 'approval_requested' ||
    lower === 'approval_asked' ||
    lower === 'waiting_approval' ||
    lower === 'waiting_user'
  ) {
    return { ...base, event: 'approval_requested' };
  }

  if (lower === 'notification') {
    const notifType = String(
      data.notification_type ?? data.notificationType ?? '',
    ).toLowerCase();
    const notifText = `${notifType} ${String(data.title ?? '')} ${String(data.message ?? '')}`.toLowerCase();
    if (/idle_prompt/.test(notifText)) {
      return { ...base, event: 'idle' };
    }
    if (/(permission|approval|confirm|elicitation|question|waiting_for_input|授权|确认)/.test(notifText)) {
      return { ...base, event: 'approval_requested' };
    }
    return { ...base, event: 'idle' };
  }

  if (lower === 'approval_resolved' || lower === 'approval_decided') {
    return { ...base, event: 'approval_resolved', outcome: String(data.outcome ?? 'allowed') };
  }

  if (
    lower === 'pretooluse' ||
    lower === 'tool_start' ||
    lower === 'tool_call' ||
    lower === 'beforeshellexecution'
  ) {
    return {
      ...base,
      event: 'tool_start',
      toolName: toolName || (lower === 'beforeshellexecution' ? 'bash' : 'tool'),
    };
  }

  if (lower === 'subagentstart' || lower === 'subagent_start') {
    return { ...base, event: 'tool_start', toolName: 'subagent' };
  }

  if (lower === 'afterfileedit') {
    return { ...base, event: 'tool_start', toolName: 'edit_file' };
  }

  if (
    lower === 'posttooluse' ||
    lower === 'tool_end' ||
    lower === 'tool_result' ||
    lower === 'subagentstop'
  ) {
    const isError = Boolean(data.is_error ?? data.isError ?? data.error ?? toolResp.isError);
    return { ...base, event: 'tool_end', isError };
  }

  if (lower === 'posttoolusefailure' || lower === 'stopfailure' || lower === 'error') {
    return { ...base, event: 'error' };
  }

  if (lower === 'postmodelrequest' || lower === 'afteragentresponse' || lower === 'responding') {
    return { ...base, event: 'responding' };
  }

  if (
    lower === 'stop' ||
    lower === 'turn_end' ||
    lower === 'done' ||
    lower === 'completed' ||
    lower === 'agent-turn-complete'
  ) {
    return { ...base, event: 'turn_end', outcome: 'completed' };
  }

  if (lower === 'interrupt' || lower === 'cancel' || lower === 'aborted') {
    return { ...base, event: 'turn_end', outcome: 'cancelled' };
  }

  return null;
}
