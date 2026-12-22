/**
 * Universal Hook-to-AEP v1 translator.
 * Converts native hook payloads from Codex CLI, WorkBuddy, Claude Code,
 * Cursor, Doubao Work, and generic webhooks into privacy-safe AEP v1 events.
 */

/**
 * Translate a raw hook payload + optional CLI event hint into an AEP v1 event.
 * Never retains prompt text, source code, or sensitive arguments.
 *
 * @param {string} source e.g. 'codex' | 'workbuddy' | 'claude-code' | 'cursor' | 'doubao-work'
 * @param {any} payload Raw JSON object passed by the agent hook (e.g. via stdin)
 * @param {{ eventHint?: string, toolHint?: string }} [hints]
 * @returns {Record<string, unknown> | null}
 */
export function translateHookPayload(source, payload = {}, hints = {}) {
  const data = payload && typeof payload === 'object' ? payload : {};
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
    hints.toolHint ??
      data.tool_name ??
      data.toolName ??
      data.tool?.name ??
      data.name ??
      '',
  ).trim();

  const callId = data.tool_use_id ?? data.call_id ?? data.callId ?? undefined;
  const sessionId = data.session_id ?? data.sessionId ?? data.thread_id ?? undefined;

  const base = {
    source,
    ...(sessionId ? { sessionId: String(sessionId) } : {}),
    ...(callId ? { callId: String(callId) } : {}),
    ...(toolName ? { toolName } : {}),
  };

  // Session lifecycle
  if (lower === 'sessionstart' || lower === 'session_start' || lower === 'session.created') {
    return { ...base, event: 'idle' };
  }
  if (lower === 'sessionend' || lower === 'session_end' || lower === 'disconnect') {
    return { ...base, event: 'session_end' };
  }

  // Prompt / turn start
  if (
    lower === 'userpromptsubmit' ||
    lower === 'beforesubmitprompt' ||
    lower === 'turn_start' ||
    lower === 'listening'
  ) {
    return { ...base, event: 'turn_start' };
  }

  // Model thinking
  if (lower === 'premodelrequest' || lower === 'thinking' || lower === 'step_start') {
    return { ...base, event: 'thinking' };
  }

  // Permission / approval / user input waiting
  if (
    lower === 'permissionrequest' ||
    lower === 'approval_requested' ||
    lower === 'approval_asked' ||
    lower === 'waiting_approval'
  ) {
    return { ...base, event: 'approval_requested' };
  }

  // WorkBuddy / Claude Code Notification hook (often fires when waiting for permission/input)
  if (lower === 'notification') {
    const notifType = String(data.notification_type ?? data.notificationType ?? data.title ?? '').toLowerCase();
    if (/(permission|approval|confirm|idle_prompt|waiting|input|question|授权|确认)/.test(notifType) || !notifType) {
      return { ...base, event: 'approval_requested' };
    }
    return { ...base, event: 'listening' };
  }

  if (lower === 'approval_resolved' || lower === 'approval_decided') {
    return { ...base, event: 'approval_resolved', outcome: data.outcome ?? 'allowed' };
  }

  // Tool calls (PreToolUse / Cursor beforeShellExecution / etc.)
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

  // Tool completion
  if (
    lower === 'posttooluse' ||
    lower === 'tool_end' ||
    lower === 'tool_result' ||
    lower === 'subagentstop'
  ) {
    const isError = Boolean(
      data.is_error ??
        data.isError ??
        data.error ??
        (data.tool_response && data.tool_response.isError),
    );
    return { ...base, event: 'tool_end', isError };
  }

  if (lower === 'posttoolusefailure' || lower === 'stopfailure' || lower === 'error') {
    return { ...base, event: 'error' };
  }

  // Responding / completion
  if (lower === 'postmodelrequest' || lower === 'afteragentresponse' || lower === 'responding') {
    return { ...base, event: 'responding' };
  }

  if (lower === 'stop' || lower === 'turn_end' || lower === 'done' || lower === 'agent-turn-complete') {
    return { ...base, event: 'turn_end', outcome: 'completed' };
  }

  if (lower === 'interrupt' || lower === 'cancel' || lower === 'aborted') {
    return { ...base, event: 'turn_end', outcome: 'cancelled' };
  }

  return null;
}
