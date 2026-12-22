import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const PACKAGE_ROOT = resolve(__dirname, '..');
export const SWIFT_SOURCE_PATH = join(PACKAGE_ROOT, 'macos', 'AgentPet.swift');
export const MAC_BINARY_PATH = join(PACKAGE_ROOT, 'macos', 'bin', 'agent-pet');
export const WIN_CSPROJ_PATH = join(PACKAGE_ROOT, 'windows', 'AgentPetWin', 'AgentPetWin.csproj');
export const WIN_BINARY_PATH = join(PACKAGE_ROOT, 'windows', 'bin', 'AgentPet.exe');

/**
 * Check whether the compiled macOS binary exists and is newer than the Swift source.
 * @returns {boolean}
 */
export function isMacBinaryUpToDate() {
  if (!existsSync(MAC_BINARY_PATH) || !existsSync(SWIFT_SOURCE_PATH)) {
    return false;
  }
  const binStat = statSync(MAC_BINARY_PATH);
  const srcStat = statSync(SWIFT_SOURCE_PATH);
  return binStat.mtimeMs >= srcStat.mtimeMs;
}

/**
 * Compile `macos/AgentPet.swift` into a native macOS binary using `swiftc`.
 * @param {{ force?: boolean, logger?: { info?: Function, warn?: Function, error?: Function } }} [options]
 * @returns {{ ok: boolean, binaryPath?: string, reason?: string }}
 */
export function ensureMacBinary(options = {}) {
  const { force = false, logger = console } = options;
  if (process.platform !== 'darwin') {
    return {
      ok: false,
      reason: `macOS binary build requires macOS (detected: ${process.platform}).`,
    };
  }

  if (!force && isMacBinaryUpToDate()) {
    return { ok: true, binaryPath: MAC_BINARY_PATH };
  }

  mkdirSync(dirname(MAC_BINARY_PATH), { recursive: true });
  const moduleCacheDir = join(tmpdir(), 'agent-pet-swift-module-cache');
  mkdirSync(moduleCacheDir, { recursive: true });
  logger.info?.('[agent-pet] Compiling native macOS Cyber Cat binary (first-time setup)...');

  const result = spawnSync(
    'swiftc',
    [
      '-O',
      '-parse-as-library',
      '-module-cache-path',
      moduleCacheDir,
      '-framework',
      'AppKit',
      '-framework',
      'SwiftUI',
      SWIFT_SOURCE_PATH,
      '-o',
      MAC_BINARY_PATH,
    ],
    { encoding: 'utf8' },
  );

  if (result.error) {
    return {
      ok: false,
      reason: `Failed to invoke swiftc (${result.error.message}). Install Xcode Command Line Tools via: xcode-select --install`,
    };
  }

  if (result.status !== 0) {
    return {
      ok: false,
      reason: `swiftc exited with code ${result.status}:\n${result.stderr || result.stdout}`,
    };
  }

  return { ok: true, binaryPath: MAC_BINARY_PATH };
}

/**
 * Ensure native Windows WPF binary (`windows/bin/AgentPet.exe`) exists, publishing via `dotnet` if needed.
 * @param {{ force?: boolean, logger?: { info?: Function, warn?: Function, error?: Function } }} [options]
 * @returns {{ ok: boolean, binaryPath?: string, reason?: string }}
 */
export function ensureWinBinary(options = {}) {
  const { force = false, logger = console } = options;
  if (process.platform !== 'win32') {
    return {
      ok: false,
      reason: `Windows binary build requires Windows (detected: ${process.platform}).`,
    };
  }

  if (!force && existsSync(WIN_BINARY_PATH)) {
    return { ok: true, binaryPath: WIN_BINARY_PATH };
  }

  mkdirSync(dirname(WIN_BINARY_PATH), { recursive: true });
  logger.info?.('[agent-pet] Publishing native Windows WPF Cyber Cat binary (first-time setup)...');

  const result = spawnSync(
    'dotnet',
    [
      'publish',
      WIN_CSPROJ_PATH,
      '-c',
      'Release',
      '-r',
      'win-x64',
      '-p:PublishSingleFile=true',
      '-o',
      dirname(WIN_BINARY_PATH),
    ],
    { encoding: 'utf8', windowsHide: true },
  );

  if (result.error) {
    return {
      ok: false,
      reason: `Failed to invoke dotnet (${result.error.message}). Install .NET 8 SDK or download prebuilt AgentPet.exe from GitHub Releases.`,
    };
  }

  if (result.status !== 0) {
    return {
      ok: false,
      reason: `dotnet publish exited with code ${result.status}:\n${result.stderr || result.stdout}`,
    };
  }

  return { ok: true, binaryPath: WIN_BINARY_PATH };
}

/**
 * Resolve & build the native desktop pet binary for the current OS (macOS or Windows).
 * @param {{ force?: boolean, logger?: any }} [options]
 */
export function ensureNativeBinary(options = {}) {
  if (process.platform === 'darwin') return ensureMacBinary(options);
  if (process.platform === 'win32') return ensureWinBinary(options);
  return {
    ok: false,
    reason: `Native desktop pet currently supports macOS and Windows (detected: ${process.platform}).`,
  };
}

/**
 * Manages lifecycle and NDJSON stdin/stdout IPC with the native macOS / Windows Cyber Cat renderer.
 */
export class DesktopPetBridge {
  /**
   * @param {{
   *   showBubble?: boolean,
   *   alwaysShowBadge?: boolean,
   *   alwaysOnTop?: boolean,
   *   scale?: number,
   *   logger?: { info?: Function, warn?: Function, error?: Function, debug?: Function },
   *   onInteraction?: (event: any) => void,
   *   onExit?: (code: number | null, signal: string | null) => void,
   * }} [options]
   */
  constructor(options = {}) {
    this.options = options;
    this.logger = options.logger ?? console;
    this.child = null;
    this.disposed = false;
    this._pending = [];
  }

  /**
   * Start the native macOS or Windows Cyber Cat process.
   * @returns {boolean}
   */
  start() {
    if (this.disposed) return false;
    if (this.child && !this.child.killed) return true;

    const build = ensureNativeBinary({ logger: this.logger });
    if (!build.ok || !build.binaryPath) {
      this.logger.warn?.(`[agent-pet] ${build.reason}`);
      return false;
    }

    const child = spawn(build.binaryPath, [], {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    this.child = child;

    const rl = createInterface({ input: child.stdout });
    rl.on('line', (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      try {
        const evt = JSON.parse(trimmed);
        this.options.onInteraction?.(evt);
      } catch {
        this.logger.debug?.(`[agent-pet] stdout: ${trimmed}`);
      }
    });

    child.stderr?.on('data', (chunk) => {
      const text = chunk.toString('utf8').trim();
      if (text) this.logger.debug?.(`[agent-pet] ${text}`);
    });

    child.on('exit', (code, signal) => {
      rl.close();
      if (this.child === child) {
        this.child = null;
      }
      this.options.onExit?.(code, signal);
    });

    this.send({
      kind: 'config',
      showBubble: this.options.showBubble ?? true,
      alwaysShowBadge: this.options.alwaysShowBadge ?? false,
      alwaysOnTop: this.options.alwaysOnTop ?? true,
      scale: this.options.scale ?? 1.0,
    });

    for (const msg of this._pending) {
      this.send(msg);
    }
    this._pending = [];
    return true;
  }

  /**
   * Send a single NDJSON message (`roster`, `state`, `config`, `pet`, `quit`) to the pet renderer.
   * @param {Record<string, unknown>} payload
   */
  send(payload) {
    if (this.disposed) return;
    if (!this.child || !this.child.stdin || this.child.stdin.destroyed) {
      if (this._pending.length < 32) {
        this._pending.push(payload);
      }
      return;
    }
    try {
      this.child.stdin.write(`${JSON.stringify(payload)}\n`);
    } catch (err) {
      this.logger.debug?.(`[agent-pet] Failed writing IPC message: ${err?.message ?? err}`);
    }
  }

  /**
   * Cleanly shut down the native desktop pet process.
   */
  dispose() {
    this.disposed = true;
    const child = this.child;
    this.child = null;
    if (!child) return;

    try {
      if (child.stdin && !child.stdin.destroyed) {
        child.stdin.write(`${JSON.stringify({ kind: 'quit' })}\n`);
        child.stdin.end();
      }
    } catch {
      // ignore broken pipe during teardown
    }

    setTimeout(() => {
      if (!child.killed) {
        try {
          child.kill('SIGTERM');
        } catch {
          // ignore
        }
      }
    }, 300).unref?.();
  }
}
