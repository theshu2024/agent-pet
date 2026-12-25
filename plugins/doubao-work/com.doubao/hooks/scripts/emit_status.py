#!/usr/bin/env python3
"""
DoubaoWork personal plugin hook emitter for agent-pet.
Reads DoubaoWork Hook JSON from stdin, strips all private prompt/input/reply content,
and posts a canonical RawAgentSignal to the local @agent-pet/agent-bus (127.0.0.1:47291).
Always exits 0 with empty stdout (fail-open, never blocks DoubaoWork).
"""

import json
import os
import sys
import time
import urllib.request


def build_signal(payload: dict) -> dict | None:
    event_name = str(payload.get("hook_event_name") or "").strip()
    lower = event_name.lower()
    if not lower:
        return None

    signal: dict = {
        "v": 1,
        "ts": int(time.time() * 1000),
        "agentId": "doubao-work",
        "source": "doubao-work",
        "leaseMs": 15000,
    }

    session_id = payload.get("session_id")
    if session_id is not None and str(session_id):
        signal["sessionId"] = str(session_id)

    call_id = payload.get("tool_use_id") or payload.get("call_id")
    if call_id is not None and str(call_id):
        signal["callId"] = str(call_id)

    tool_name = str(payload.get("tool_name") or "").strip()
    if tool_name:
        signal["toolName"] = tool_name

    if lower == "userpromptsubmit":
        signal["event"] = "turn_start"
        return signal

    if lower == "pretooluse":
        signal["event"] = "tool_start"
        if not tool_name:
            signal["toolName"] = "tool"
        return signal

    if lower == "posttooluse":
        resp = payload.get("tool_response")
        is_error = False
        if isinstance(resp, dict):
            is_error = bool(resp.get("isError") or resp.get("is_error") or resp.get("error"))
        signal["event"] = "tool_end"
        signal["isError"] = is_error
        return signal

    if lower == "stop":
        signal["event"] = "turn_end"
        signal["outcome"] = "completed"
        return signal

    return None


def main() -> None:
    try:
        raw = sys.stdin.read().strip()
        if not raw:
            return
        payload = json.loads(raw)
        if not isinstance(payload, dict):
            return
        signal = build_signal(payload)
        if not signal:
            return

        host = os.environ.get("AGENT_PET_HOST", "127.0.0.1")
        port = os.environ.get("AGENT_PET_PORT", "47291")
        url = f"http://{host}:{port}/v1/signals"
        body = json.dumps(signal, ensure_ascii=False).encode("utf-8")
        req = urllib.request.Request(
            url,
            data=body,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=0.35) as resp:
            resp.read()
    except Exception:
        # Fail-open: never block or surface errors to DoubaoWork
        return


if __name__ == "__main__":
    main()
