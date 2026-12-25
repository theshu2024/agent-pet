import { execFile, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DEFAULT_CLI_PATH } from '../hooks/setup.js';

export const LAUNCH_AGENT_LABEL = 'com.agent-pet.daemon';

export interface WatchedAppRule {
  agentId: string;
  matchDarwin: (args: string) => boolean;
  matchWin32: (imageName: string) => boolean;
}

export const WATCHED_GUI_APPS: ReadonlyArray<WatchedAppRule> = [
  {
    agentId: 'workbuddy',
    matchDarwin: (args) =>
      args.includes('WorkBuddy.app/Contents/MacOS/') &&
      !args.includes('--type=') &&
      !args.includes('daemon-app-server') &&
      !args.includes('crashpad') &&
      !args.includes('Helper'),
    matchWin32: (imageName) => imageName.toLowerCase() === 'workbuddy.exe',
  },
  {
    agentId: 'doubao-work',
    matchDarwin: (args) =>
      args.includes('DoubaoWork.app/Contents/MacOS/DoubaoWork') &&
      !args.includes('DoubaoWork Browser') &&
      !args.includes('--type=') &&
      !args.includes('crashpad') &&
      !args.includes('Helper'),
    matchWin32: (imageName) => imageName.toLowerCase() === 'doubaowork.exe',
  },
  {
    agentId: 'cursor',
    matchDarwin: (args) =>
      args.includes('Cursor.app/Contents/MacOS/Cursor') &&
      !args.includes('--type=') &&
      !args.includes('crashpad') &&
      !args.includes('Helper'),
    matchWin32: (imageName) => imageName.toLowerCase() === 'cursor.exe',
  },
];

/**
 * Pure parser: extracts currently running watched GUI Agent IDs and their primary PID
 * from raw `ps -axo pid=,args=` (macOS) or `tasklist /FO CSV /NH` (Windows) lines.
 */
export function matchRunningAgentsFromProcessList(
  rawOutput: string,
  platform: NodeJS.Platform = process.platform,
  allowedAgentIds?: ReadonlySet<string>,
): Map<string, string> {
  const running = new Map<string, string>();
  const rules = allowedAgentIds
    ? WATCHED_GUI_APPS.filter((r) => allowedAgentIds.has(r.agentId))
    : WATCHED_GUI_APPS;
  if (rules.length === 0) return running;

  for (const rawLine of rawOutput.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    if (platform === 'darwin') {
      const m = /^(\d+)\s+(.+)$/.exec(line);
      if (!m) continue;
      const pid = m[1];
      const cmdArgs = m[2];
      for (const rule of rules) {
        if (!running.has(rule.agentId) && rule.matchDarwin(cmdArgs)) {
          running.set(rule.agentId, pid);
        }
      }
    } else if (platform === 'win32') {
      // CSV format: "WorkBuddy.exe","12345","Console","1","120,000 K"
      const m = /^"([^"]+)","(\d+)"/.exec(line);
      if (!m) continue;
      const imageName = m[1];
      const pid = m[2];
      for (const rule of rules) {
        if (!running.has(rule.agentId) && rule.matchWin32(imageName)) {
          running.set(rule.agentId, pid);
        }
      }
    }
  }

  return running;
}

export function scanRunningGuiAgents(allowedAgentIds?: ReadonlySet<string>): Promise<Map<string, string>> {
  return new Promise((resolve) => {
    if (process.platform === 'darwin') {
      execFile('ps', ['-axo', 'pid=,args='], { maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => {
        if (err) {
          resolve(new Map());
          return;
        }
        resolve(matchRunningAgentsFromProcessList(stdout, 'darwin', allowedAgentIds));
      });
      return;
    }

    if (process.platform === 'win32') {
      execFile(
        'tasklist',
        ['/FO', 'CSV', '/NH'],
        { maxBuffer: 4 * 1024 * 1024, windowsHide: true },
        (err, stdout) => {
          if (err) {
            resolve(new Map());
            return;
          }
          resolve(matchRunningAgentsFromProcessList(stdout, 'win32', allowedAgentIds));
        },
      );
      return;
    }

    resolve(new Map());
  });
}

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export function getLaunchAgentPath(home: string = homedir()): string {
  return join(home, 'Library', 'LaunchAgents', `${LAUNCH_AGENT_LABEL}.plist`);
}

export function isCompanionDaemonInstalled(home: string = homedir()): boolean {
  if (process.platform !== 'darwin') return false;
  return existsSync(getLaunchAgentPath(home));
}

export function buildLaunchAgentPlist(options: {
  nodePath?: string;
  cliPath?: string;
  logPath?: string;
  command?: string;
} = {}): string {
  const nodePath = options.nodePath ?? process.execPath;
  const cliPath = options.cliPath ?? DEFAULT_CLI_PATH;
  const logPath = options.logPath ?? join(tmpdir(), 'agent-pet-service.log');
  const command = options.command ?? 'service';

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${escapeXml(LAUNCH_AGENT_LABEL)}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${escapeXml(nodePath)}</string>
    <string>${escapeXml(cliPath)}</string>
    <string>${escapeXml(command)}</string>
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>${escapeXml(logPath)}</string>
  <key>StandardErrorPath</key>
  <string>${escapeXml(logPath)}</string>
</dict>
</plist>
`;
}

export interface DaemonManageResult {
  ok: boolean;
  plistPath?: string;
  loaded?: boolean;
  reason?: string;
}

export function installCompanionDaemon(options: {
  home?: string;
  nodePath?: string;
  cliPath?: string;
  load?: boolean;
} = {}): DaemonManageResult {
  if (process.platform !== 'darwin') {
    return {
      ok: false,
      reason: `Auto-start LaunchAgent is currently supported on macOS; on ${process.platform}, run "npm run service" directly.`,
    };
  }

  const plistPath = getLaunchAgentPath(options.home);
  mkdirSync(dirname(plistPath), { recursive: true });
  const xml = buildLaunchAgentPlist({
    nodePath: options.nodePath,
    cliPath: options.cliPath,
  });
  writeFileSync(plistPath, xml, 'utf8');

  if (options.load === false) {
    return { ok: true, plistPath, loaded: false };
  }

  const uid = typeof process.getuid === 'function' ? process.getuid() : null;
  const domain = uid != null ? `gui/${uid}` : null;

  if (domain) {
    spawnSync('launchctl', ['bootout', domain, plistPath], { encoding: 'utf8' });
    const boot = spawnSync('launchctl', ['bootstrap', domain, plistPath], { encoding: 'utf8' });
    if (boot.status === 0) {
      return { ok: true, plistPath, loaded: true };
    }
  }

  spawnSync('launchctl', ['unload', plistPath], { encoding: 'utf8' });
  const load = spawnSync('launchctl', ['load', '-w', plistPath], { encoding: 'utf8' });
  if (load.status === 0) {
    return { ok: true, plistPath, loaded: true };
  }

  return {
    ok: false,
    plistPath,
    loaded: false,
    reason: (load.stderr || load.stdout || 'launchctl failed to load LaunchAgent').trim(),
  };
}

export function uninstallCompanionDaemon(options: {
  home?: string;
  unload?: boolean;
} = {}): DaemonManageResult {
  if (process.platform !== 'darwin') {
    return { ok: true, loaded: false };
  }

  const plistPath = getLaunchAgentPath(options.home);
  if (options.unload !== false && existsSync(plistPath)) {
    const uid = typeof process.getuid === 'function' ? process.getuid() : null;
    if (uid != null) {
      spawnSync('launchctl', ['bootout', `gui/${uid}`, plistPath], { encoding: 'utf8' });
    }
    spawnSync('launchctl', ['unload', plistPath], { encoding: 'utf8' });
  }

  if (existsSync(plistPath)) {
    unlinkSync(plistPath);
  }
  return { ok: true, plistPath, loaded: false };
}
