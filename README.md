# agent-pet 🐱⚡

A **DeepSeek Harness (`@deepseek-ai/dsh`)** plugin that turns DeepSeek's live thinking (CoT reasoning) and tool-calling lifecycle into a native **macOS Cyber Cat (赛博小猫)** desktop pet.

> **MVP Scope:** macOS native (`AppKit` + `SwiftUI`, ~312 KB single binary, zero Electron bloat, zero npm runtime dependencies).

---

## ✨ Features

- **Native macOS Floating Companion**: Transparent, borderless, non-activating `NSPanel` that floats smoothly across Spaces without stealing keyboard focus while you work in DeepSeek Harness.
- **Live DeepSeek State Visualization**:
  | DeepSeek Harness Event | Cyber Cat State | Visual Animation |
  | --- | --- | --- |
  | `turn/start` / `user/message` | `listening` | Ears perk up + cyan sonar pulse |
  | `agent/assistant-stream` (`reasoning-delta`) / `step/start` | `thinking` | Tilts head curiously + glowing neon lightbulb + live CoT snippet bubble |
  | `tool/call` (`bash`, `read_file`, `edit_file`, `search_web`, ...) | `tool_calling` | Holographic mini-keyboard appears + paws rapidly type (疯狂敲键盘) + code sparks + tool name & args |
  | `agent/assistant-stream` (`text-delta`) / `assistant/message` | `responding` | Cheerful talking bounce + live reply preview |
  | `turn/end` (`completed`) | `done` | Joyful `^ ^` eyes + celebration hop + neon sparkles |
  | `tool/result` (`isError`) / `agent/request-error` | `error` | Startled bounce + dizzy `X X` eyes + alert badge |
  | Inactivity (`sleepAfterMs`) | `sleeping` | Peaceful `- -` eyes + floating `Z z z` |
  | Left-click the Cyber Cat | `petted` | Happy purr wiggle + floating pink hearts (emits `agent-pet/petted`) |
- **Desktop Controls**:
  - **Drag** anywhere on the cat to reposition.
  - **Left-click** to pet the cat.
  - **Right-click** or click the **macOS Menu Bar icon** to toggle thought bubbles, toggle always-on-top, change pet scale (`0.8x / 1.0x / 1.25x`), play a built-in preview, or quit.

---

## 🚀 Install as a DeepSeek Harness Plugin

### Prerequisites (macOS)

- macOS 13+ with Xcode Command Line Tools (`swiftc`)
- Node.js `>= 20`
- DeepSeek Harness (`@deepseek-ai/dsh`) `>= 0.2.0`

### Install from GitHub

```bash
dsh plugin add github:theshu2024/agent-pet
```

Or install into a specific profile (e.g. `web`):

```bash
dsh plugin --profile web add github:theshu2024/agent-pet
```

Or add from a local clone:

```bash
git clone https://github.com/theshu2024/agent-pet.git
dsh plugin --profile web add ./agent-pet
```

When DeepSeek Harness boots the profile, `agent-pet` automatically compiles `macos/AgentPet.swift` on first run (if not already built during `postinstall`) and wakes up your Cyber Cat on your desktop.

---

## 🎮 Try the Standalone Demo (No API Key Needed)

Want to see the Cyber Cat thinking, hammering its holographic keyboard, hitting a mock tool error, recovering, and celebrating right away?

```bash
git clone https://github.com/theshu2024/agent-pet.git
cd agent-pet
npm run demo
```

---

## ⚙️ Configuration

You can customize the plugin in your profile's `cordis.patch.yml`:

```yaml
- patch:
    agent-pet:
      enabled: true
      showBubble: true
      alwaysOnTop: true
      scale: 1.0          # 0.7 - 1.5
      sleepAfterMs: 45000 # ms before napping (0 to disable)
      doneDurationMs: 4000
      errorDurationMs: 5000
      streamThrottleMs: 90
```

---

## 🏗️ Architecture

```
DeepSeek Harness (Cordis Runtime)
  │  ctx.on('agent/assistant-stream')   # live reasoning-delta & text-delta
  │  ctx.on('session/event')            # turn/*, step/*, tool/call, tool/result
  │  ctx.on('tools/result')             # tool error telemetry
  ▼
src/index.js ──▶ src/state-machine.js (PetStateMachine: normalize & throttle)
                      │  NDJSON over stdin/stdout
                      ▼
                 src/bridge.js (DesktopPetBridge: auto-compile & lifecycle)
                      │
                      ▼
                 macos/AgentPet.swift (Native SwiftUI + AppKit 60fps Cyber Cat)
```

### Project Layout

- `cordis.patch.yml` — DeepSeek Harness bundle patch entry (`dsh.bundle.patch`)
- `src/index.js` / `src/index.d.ts` — Cordis plugin entry (`name`, `apply(ctx, config)`)
- `src/state-machine.js` — Pure, unit-tested DSH event → pet state translator
- `src/bridge.js` — macOS Swift compiler & NDJSON IPC bridge
- `macos/AgentPet.swift` — Single-file native macOS floating Cyber Cat app
- `bin/agent-pet.js` — CLI (`build`, `demo`, `watch`)
- `test/state-machine.test.js` — Node built-in test suite (`npm test`)

---

## 🧪 Development & Testing

```bash
# Run unit tests
npm test

# Rebuild native macOS binary
npm run build:mac

# Launch interactive simulated DeepSeek workflow
npm run demo
```

---

## 📄 License

MIT
