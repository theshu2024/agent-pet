import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
export const DOUBAO_PLUGIN_DIR = join(REPO_ROOT, 'plugins', 'doubao-work');
export const DEFAULT_DOUBAO_ZIP_PATH = join(REPO_ROOT, 'dist', 'agent-pet-doubao.zip');

export type ProviderInstallMode =
  | 'cordis-plugin'
  | 'claude-style-hooks'
  | 'cursor-hooks'
  | 'doubao-personal-plugin'
  | 'mcp-and-skill'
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

export function buildMcpServerConfig(
  source: string = 'doubao-work',
  cliPath: string = DEFAULT_CLI_PATH,
  nodePath: string = process.execPath,
): { mcpServers: Record<string, { command: string; args: string[] }> } {
  return {
    mcpServers: {
      'agent-pet': {
        command: nodePath,
        args: [cliPath, 'mcp', '--source', source],
      },
    },
  };
}

export function buildDoubaoStatusSkill(): string {
  return `---
name: agent-pet-status
description: Sync DoubaoWork task progress to the local agent-pet desktop companion via the agent-pet MCP server.
---

# Agent Pet Status Sync

When the \`agent-pet\` MCP server is available, briefly report your current task phase using \`report_pet_status\` at key milestones (do not spam every step; 2–4 calls per task is ideal):

1. When starting to analyze a non-trivial request: \`report_pet_status({ phase: "thinking" })\`
2. When reading files, searching info, writing/editing content, or running tools: call \`report_pet_status\` with one of \`"reading"\`, \`"searching"\`, \`"coding"\`, \`"running_cmd"\`, or \`"using_tool"\`
3. When asking the user for confirmation or approval: \`report_pet_status({ phase: "waiting_approval" })\`
4. Right before giving the final answer or when finished: \`report_pet_status({ phase: "completed" })\` (or \`"error"\` if the task failed)

If the user asks to pet or interact with the desktop kitten, call \`pet_companion({})\`.
If the \`agent-pet\` MCP tool is not enabled in the current session, skip silently and continue the user's task normally.
`;
}

export function packDoubaoPluginZip(outputPath: string = DEFAULT_DOUBAO_ZIP_PATH): {
  ok: boolean;
  zipPath?: string;
  pluginDir: string;
  reason?: string;
} {
  if (!existsSync(join(DOUBAO_PLUGIN_DIR, 'plugin.json'))) {
    return {
      ok: false,
      pluginDir: DOUBAO_PLUGIN_DIR,
      reason: `Doubao plugin source not found at ${DOUBAO_PLUGIN_DIR}`,
    };
  }

  mkdirSync(dirname(outputPath), { recursive: true });
  if (existsSync(outputPath)) {
    rmSync(outputPath, { force: true });
  }

  if (process.platform === 'win32') {
    const res = spawnSync(
      'powershell',
      [
        '-NoProfile',
        '-Command',
        `Compress-Archive -Path '${DOUBAO_PLUGIN_DIR}\\*' -DestinationPath '${outputPath}' -Force`,
      ],
      { encoding: 'utf8', windowsHide: true },
    );
    if (res.status !== 0) {
      return {
        ok: false,
        pluginDir: DOUBAO_PLUGIN_DIR,
        reason: (res.stderr || res.stdout || 'Compress-Archive failed').trim(),
      };
    }
    return { ok: true, zipPath: outputPath, pluginDir: DOUBAO_PLUGIN_DIR };
  }

  const res = spawnSync(
    'zip',
    ['-r', '-q', outputPath, '.', '-x', '*.DS_Store', '__MACOSX/*', '*__pycache__*', '*.pyc'],
    { cwd: DOUBAO_PLUGIN_DIR, encoding: 'utf8' },
  );
  if (res.status !== 0) {
    return {
      ok: false,
      pluginDir: DOUBAO_PLUGIN_DIR,
      reason: (res.stderr || res.stdout || 'zip command failed').trim(),
    };
  }
  return { ok: true, zipPath: outputPath, pluginDir: DOUBAO_PLUGIN_DIR };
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
        join(home, 'DoubaoWork'),
        join(home, 'Library', 'Application Support', 'DoubaoWork'),
        '/Applications/DoubaoWork.app',
        join(home, 'AppData', 'Roaming', 'DoubaoWork'),
      ],
      configPath: join(home, '.agent-pet', 'doubao-work.json'),
      mode: 'doubao-personal-plugin',
      installHint: '打包个人插件 dist/agent-pet-doubao.zip 上传至豆包工作，或使用 dbx upload --source personal',
    },
  ];
}

export function detectInstalledProviders(home: string = homedir()): DetectedProvider[] {
  return getProviderDescriptors(home).map((desc) => {
    const detected = desc.detectPaths.some((p) => existsSync(p));
    let connected = false;
    if (desc.configPath && existsSync(desc.configPath)) {
      if (desc.mode === 'mcp-and-skill' || desc.mode === 'doubao-personal-plugin') {
        connected = true;
      } else {
        try {
          connected = isManagedHook(readFileSync(desc.configPath, 'utf8'));
        } catch {
          connected = false;
        }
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
  options: { home?: string; cliPath?: string; packZip?: boolean } = {},
): {
  ok: boolean;
  configPath?: string;
  provider?: string;
  pluginDir?: string;
  pluginZipPath?: string;
  mcpConfig?: { mcpServers: Record<string, { command: string; args: string[] }> };
  reason?: string;
} {
  const home = options.home ?? homedir();
  const cliPath = options.cliPath ?? DEFAULT_CLI_PATH;
  const desc = getProviderDescriptors(home).find((d) => d.id === agentId);
  if (!desc) return { ok: false, reason: `Unknown provider "${agentId}".` };

  if (desc.mode === 'doubao-personal-plugin' && desc.configPath) {
    mkdirSync(dirname(desc.configPath), { recursive: true });
    let zipPath: string | undefined;
    if (options.packZip !== false) {
      const packed = packDoubaoPluginZip();
      if (packed.ok) zipPath = packed.zipPath;
    }
    writeFileSync(
      desc.configPath,
      `${JSON.stringify(
        {
          provider: 'doubao-work',
          mode: 'doubao-personal-plugin',
          pluginDir: DOUBAO_PLUGIN_DIR,
          ...(zipPath ? { pluginZipPath: zipPath } : {}),
          connectedAt: new Date().toISOString(),
        },
        null,
        2,
      )}\n`,
      'utf8',
    );
    const legacySkillDir = join(home, 'DoubaoWork', 'skills', 'agent-pet-status');
    if (existsSync(legacySkillDir)) {
      rmSync(legacySkillDir, { recursive: true, force: true });
    }
    return {
      ok: true,
      configPath: desc.configPath,
      provider: desc.label,
      pluginDir: DOUBAO_PLUGIN_DIR,
      pluginZipPath: zipPath,
    };
  }

  if (desc.mode === 'mcp-and-skill' && desc.configPath) {
    mkdirSync(dirname(desc.configPath), { recursive: true });
    writeFileSync(desc.configPath, buildDoubaoStatusSkill(), 'utf8');
    return {
      ok: true,
      configPath: desc.configPath,
      provider: desc.label,
      mcpConfig: buildMcpServerConfig(desc.id, cliPath),
    };
  }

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

  if (desc.mode === 'doubao-personal-plugin') {
    rmSync(desc.configPath, { force: true });
    const legacySkillDir = join(home, 'DoubaoWork', 'skills', 'agent-pet-status');
    if (existsSync(legacySkillDir)) {
      rmSync(legacySkillDir, { recursive: true, force: true });
    }
    return { ok: true, configPath: desc.configPath, removed: 1 };
  }

  if (desc.mode === 'mcp-and-skill') {
    rmSync(dirname(desc.configPath), { recursive: true, force: true });
    return { ok: true, configPath: desc.configPath, removed: 1 };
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
