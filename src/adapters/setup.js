import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CLI_PATH = resolve(__dirname, '..', '..', 'bin', 'agent-pet.js');

/**
 * Identify whether a command string or config file contains an agent-pet managed hook.
 * Works reliably across macOS/Windows quoted paths (`agent-pet.js" emit --source`).
 * @param {string} text
 */
function isAgentPetHook(text) {
  return typeof text === 'string' && text.includes('agent-pet') && text.includes('emit --source');
}

/**
 * Build the ultra-fast non-blocking hook command string for a given Agent source.
 * @param {string} source
 * @param {string} [eventHint]
 */
export function buildHookCommand(source, eventHint) {
  const quotedCli = JSON.stringify(CLI_PATH);
  const eventFlag = eventHint ? ` --event ${eventHint}` : '';
  return `node ${quotedCli} emit --source ${source}${eventFlag}`;
}

/**
 * Return platform-aware default config paths for supported主流 Agents.
 */
export function getAgentDescriptors(home = homedir()) {
  return [
    {
      id: 'deepseek-harness',
      label: 'DeepSeek Harness (dsh)',
      detectPaths: [join(home, '.dsh')],
      mode: 'cordis-plugin',
      installHint: `dsh plugin --profile desktop add file:${resolve(__dirname, '..', '..')}`,
    },
    {
      id: 'workbuddy',
      label: 'WorkBuddy (腾讯)',
      detectPaths: [join(home, '.workbuddy')],
      configPath: join(home, '.workbuddy', 'settings.json'),
      mode: 'claude-style-hooks',
      events: ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'Notification', 'Stop', 'SessionEnd'],
    },
    {
      id: 'codex',
      label: 'OpenAI Codex CLI',
      detectPaths: [join(home, '.codex')],
      configPath: join(home, '.codex', 'hooks.json'),
      mode: 'claude-style-hooks',
      events: [
        'SessionStart',
        'UserPromptSubmit',
        'PreModelRequest',
        'PreToolUse',
        'PermissionRequest',
        'PostToolUse',
        'SubagentStart',
        'SubagentStop',
        'Stop',
        'Interrupt',
        'SessionEnd',
      ],
    },
    {
      id: 'claude-code',
      label: 'Claude Code',
      detectPaths: [join(home, '.claude')],
      configPath: join(home, '.claude', 'settings.json'),
      mode: 'claude-style-hooks',
      events: ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'Notification', 'Stop', 'SessionEnd'],
    },
    {
      id: 'cursor',
      label: 'Cursor',
      detectPaths: [join(home, '.cursor')],
      configPath: join(home, '.cursor', 'hooks.json'),
      mode: 'cursor-hooks',
      events: ['sessionStart', 'beforeSubmitPrompt', 'beforeShellExecution', 'afterFileEdit', 'postToolUse', 'afterAgentResponse', 'stop'],
    },
    {
      id: 'doubao-work',
      label: '豆包工作 (Doubao Work)',
      detectPaths: [
        join(home, '.doubao'),
        join(home, 'Library', 'Application Support', 'Doubao'),
        join(home, 'AppData', 'Roaming', 'Doubao'),
      ],
      mode: 'webhook-or-cli',
      installHint: '可通过 AEP v1 Webhook (POST http://127.0.0.1:47291/v1/events) 或后续 dbx 插件接入',
    },
  ];
}

/**
 * Scan the local machine for installed Agent tools and their current hook status.
 */
export function detectInstalledAgents(home = homedir()) {
  return getAgentDescriptors(home).map((desc) => {
    const detected = desc.detectPaths.some((p) => existsSync(p));
    let connected = false;
    if (desc.configPath && existsSync(desc.configPath)) {
      try {
        const content = readFileSync(desc.configPath, 'utf8');
        connected = isAgentPetHook(content);
      } catch {
        connected = false;
      }
    }
    return {
      ...desc,
      detected,
      connected,
    };
  });
}

/**
 * Idempotently install agent-pet hooks into a supported agent config file,
 * creating a `.bak` backup before modifying an existing file.
 *
 * @param {string} agentId
 * @param {{ home?: string }} [options]
 */
export function connectAgentHooks(agentId, options = {}) {
  const home = options.home ?? homedir();
  const desc = getAgentDescriptors(home).find((d) => d.id === agentId);
  if (!desc) {
    return { ok: false, reason: `Unknown agent "${agentId}".` };
  }

  if (desc.mode !== 'claude-style-hooks' && desc.mode !== 'cursor-hooks') {
    return {
      ok: false,
      reason: `${desc.label} uses ${desc.mode}. Hint: ${desc.installHint}`,
    };
  }

  const configPath = desc.configPath;
  mkdirSync(dirname(configPath), { recursive: true });

  let json = {};
  if (existsSync(configPath)) {
    copyFileSync(configPath, `${configPath}.agent-pet.bak`);
    const raw = readFileSync(configPath, 'utf8').trim();
    if (raw) {
      json = JSON.parse(raw);
    }
  }

  if (!json.hooks || typeof json.hooks !== 'object') {
    json.hooks = {};
  }

  for (const evt of desc.events) {
    const cmd = buildHookCommand(desc.id, evt);
    if (!Array.isArray(json.hooks[evt])) {
      json.hooks[evt] = [];
    }

    if (desc.mode === 'claude-style-hooks') {
      const already = json.hooks[evt].some(
        (group) =>
          Array.isArray(group?.hooks) &&
          group.hooks.some((h) => isAgentPetHook(h?.command)),
      );
      if (!already) {
        json.hooks[evt].push({
          matcher: '',
          hooks: [{ type: 'command', command: cmd }],
        });
      }
    } else if (desc.mode === 'cursor-hooks') {
      const already = json.hooks[evt].some((h) => isAgentPetHook(h?.command));
      if (!already) {
        json.hooks[evt].push({ command: cmd });
      }
    }
  }

  writeFileSync(configPath, `${JSON.stringify(json, null, 2)}\n`, 'utf8');
  return { ok: true, configPath, agent: desc.label };
}

/**
 * Cleanly remove all agent-pet hook entries from an agent config file without touching user hooks.
 * @param {string} agentId
 * @param {{ home?: string }} [options]
 */
export function disconnectAgentHooks(agentId, options = {}) {
  const home = options.home ?? homedir();
  const desc = getAgentDescriptors(home).find((d) => d.id === agentId);
  if (!desc || !desc.configPath) {
    return { ok: false, reason: `No hook config file managed for "${agentId}".` };
  }
  if (!existsSync(desc.configPath)) {
    return { ok: true, configPath: desc.configPath, removed: 0 };
  }

  const json = JSON.parse(readFileSync(desc.configPath, 'utf8'));
  let removed = 0;

  if (json.hooks && typeof json.hooks === 'object') {
    for (const evt of Object.keys(json.hooks)) {
      if (!Array.isArray(json.hooks[evt])) continue;
      const before = json.hooks[evt].length;
      json.hooks[evt] = json.hooks[evt].filter((item) => {
        if (isAgentPetHook(item?.command)) {
          return false;
        }
        if (Array.isArray(item?.hooks)) {
          const hasMarker = item.hooks.some((h) => isAgentPetHook(h?.command));
          if (hasMarker) return false;
        }
        return true;
      });
      removed += before - json.hooks[evt].length;
    }
  }

  writeFileSync(desc.configPath, `${JSON.stringify(json, null, 2)}\n`, 'utf8');
  return { ok: true, configPath: desc.configPath, removed };
}
