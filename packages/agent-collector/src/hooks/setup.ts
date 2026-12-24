import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

function findRepoRoot(startDir: string): string {
  let cur = startDir;
  for (let i = 0; i < 8; i += 1) {
    if (existsSync(join(cur, 'cordis.patch.yml'))) return cur;
    const parent = dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
  return resolve(startDir, '..', '..', '..', '..');
}

export const REPO_ROOT = findRepoRoot(__dirname);
export const DEFAULT_CLI_PATH = join(REPO_ROOT, 'dist', 'bin', 'agent-pet.js');

export type ProviderInstallMode =
  | 'cordis-plugin'
  | 'claude-style-hooks'
  | 'cursor-hooks'
  | 'webhook-or-cli';

export interface ProviderDescriptor {
  id: string;
  label: string;
  detectPaths: string[];
  mode: ProviderInstallMode;
  configPath?: string;
  events?: string[];
  installHint?: string;
}

export interface DetectedProvider extends ProviderDescriptor {
  detected: boolean;
  connected: boolean;
}

function isManagedHook(text: unknown): boolean {
  return typeof text === 'string' && text.includes('agent-pet') && text.includes('emit --source');
}

export function buildHookCommand(
  source: string,
  eventHint?: string,
  cliPath: string = DEFAULT_CLI_PATH,
  nodePath: string = process.execPath,
): string {
  const quotedNode = JSON.stringify(nodePath);
  const quotedCli = JSON.stringify(cliPath);
  const eventFlag = eventHint ? ` --event ${eventHint}` : '';
  return `${quotedNode} ${quotedCli} emit --source ${source}${eventFlag}`;
}

export function getProviderDescriptors(home: string = homedir()): ProviderDescriptor[] {
  return [
    {
      id: 'deepseek-harness',
      label: 'DeepSeek Harness (dsh)',
      detectPaths: [join(home, '.dsh')],
      mode: 'cordis-plugin',
      installHint: `dsh plugin --profile desktop add file:${REPO_ROOT}`,
    },
    {
      id: 'workbuddy',
      label: 'WorkBuddy (腾讯)',
      detectPaths: [join(home, '.workbuddy')],
      configPath: join(home, '.workbuddy', 'settings.json'),
      mode: 'claude-style-hooks',
      events: [
        'SessionStart',
        'UserPromptSubmit',
        'PreToolUse',
        'PermissionRequest',
        'PostToolUse',
        'PostToolUseFailure',
        'SubagentStart',
        'SubagentStop',
        'Notification',
        'Stop',
        'SessionEnd',
      ],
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
      installHint: '可通过 POST http://127.0.0.1:47291/v1/signals 上报状态，或后续对接 dbx 插件',
    },
  ];
}

export function detectInstalledProviders(home: string = homedir()): DetectedProvider[] {
  return getProviderDescriptors(home).map((desc) => {
    const detected = desc.detectPaths.some((p) => existsSync(p));
    let connected = false;
    if (desc.configPath && existsSync(desc.configPath)) {
      try {
        connected = isManagedHook(readFileSync(desc.configPath, 'utf8'));
      } catch {
        connected = false;
      }
    }
    return { ...desc, detected, connected };
  });
}

interface HookConfigFile {
  hooks?: Record<string, Array<{ matcher?: string; command?: string; hooks?: Array<{ type?: string; command?: string }> }>>;
  [key: string]: unknown;
}

export function installProviderHooks(
  agentId: string,
  options: { home?: string; cliPath?: string } = {},
): { ok: boolean; configPath?: string; provider?: string; reason?: string } {
  const home = options.home ?? homedir();
  const cliPath = options.cliPath ?? DEFAULT_CLI_PATH;
  const desc = getProviderDescriptors(home).find((d) => d.id === agentId);
  if (!desc) return { ok: false, reason: `Unknown provider "${agentId}".` };

  if ((desc.mode !== 'claude-style-hooks' && desc.mode !== 'cursor-hooks') || !desc.configPath || !desc.events) {
    return { ok: false, reason: `${desc.label} uses ${desc.mode}. Hint: ${desc.installHint}` };
  }

  const configPath = desc.configPath;
  mkdirSync(dirname(configPath), { recursive: true });

  let json: HookConfigFile = {};
  if (existsSync(configPath)) {
    copyFileSync(configPath, `${configPath}.agent-pet.bak`);
    const raw = readFileSync(configPath, 'utf8').trim();
    if (raw) json = JSON.parse(raw) as HookConfigFile;
  }

  if (!json.hooks || typeof json.hooks !== 'object') {
    json.hooks = {};
  }

  for (const evt of desc.events) {
    const cmd = buildHookCommand(desc.id, evt, cliPath);
    if (!Array.isArray(json.hooks[evt])) json.hooks[evt] = [];

    if (desc.mode === 'claude-style-hooks') {
      const already = json.hooks[evt].some(
        (group) => Array.isArray(group?.hooks) && group.hooks.some((h) => isManagedHook(h?.command)),
      );
      if (!already) {
        json.hooks[evt].push({ matcher: '', hooks: [{ type: 'command', command: cmd }] });
      }
    } else if (desc.mode === 'cursor-hooks') {
      const already = json.hooks[evt].some((h) => isManagedHook(h?.command));
      if (!already) {
        json.hooks[evt].push({ command: cmd });
      }
    }
  }

  writeFileSync(configPath, `${JSON.stringify(json, null, 2)}\n`, 'utf8');
  return { ok: true, configPath, provider: desc.label };
}

export function uninstallProviderHooks(
  agentId: string,
  options: { home?: string } = {},
): { ok: boolean; configPath?: string; removed?: number; reason?: string } {
  const home = options.home ?? homedir();
  const desc = getProviderDescriptors(home).find((d) => d.id === agentId);
  if (!desc || !desc.configPath) {
    return { ok: false, reason: `No hook config file managed for "${agentId}".` };
  }
  if (!existsSync(desc.configPath)) {
    return { ok: true, configPath: desc.configPath, removed: 0 };
  }

  const json = JSON.parse(readFileSync(desc.configPath, 'utf8')) as HookConfigFile;
  let removed = 0;

  if (json.hooks && typeof json.hooks === 'object') {
    for (const evt of Object.keys(json.hooks)) {
      if (!Array.isArray(json.hooks[evt])) continue;
      const before = json.hooks[evt].length;
      json.hooks[evt] = json.hooks[evt].filter((item) => {
        if (isManagedHook(item?.command)) return false;
        if (Array.isArray(item?.hooks) && item.hooks.some((h) => isManagedHook(h?.command))) {
          return false;
        }
        return true;
      });
      removed += before - json.hooks[evt].length;
    }
  }

  writeFileSync(desc.configPath, `${JSON.stringify(json, null, 2)}\n`, 'utf8');
  return { ok: true, configPath: desc.configPath, removed };
}
