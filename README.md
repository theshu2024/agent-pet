# agent-pet 🐱⚡

A high-performance, cross-platform (**macOS + Windows**) Multi-Agent desktop pet — starting with **DeepSeek Harness (`@deepseek-ai/dsh`)** and ready for zero-friction onboarding of **WorkBuddy**, **Codex CLI**, **豆包工作**, **Claude Code**, and **Cursor**.

> **Performance-First Native Architecture:**  
> - **macOS**: Native `AppKit + SwiftUI` single binary (~330 KB, ~20 MB RAM, 60fps Metal/CoreAnimation)  
> - **Windows**: Native `.NET 8 WPF` single-file `AgentPet.exe` (zero WebView/Electron bloat)  
> - **Shared Multi-Agent Hub**: Zero-dependency `AEP v1` local HTTP Hub (`127.0.0.1:47291`)

---

## ✨ Key Features

- **Same-Anchor Multi-Pet Formations (同位置多宠自动编队 + 身份徽章)**:
  When multiple Agents work concurrently, all pets stay cleanly in the **same desktop spot**, smoothly shrinking into neat formations with brand-colored collars & identity badges (`DS`, `CX`, `WB`, `豆包`, `CC`, `CU`):
  - **1 Agent**: Full-size (`1.0x`) solo Cyber Cat
  - **2 Agents**: Side-by-side duo (`0.72x`)
  - **3 Agents**: **品字型** pyramid (`0.60x`, with any `waiting_approval` pet automatically promoted to top center!)
  - **4 Agents**: **田字型** 2×2 grid (`0.55x`)
  - **5–6 Agents**: Tidy 2-row formation (`0.48x–0.46x`)
- **60fps Smooth Skeletal Interpolation**: Every joint (body lean, squash-and-stretch, ears, articulated paws), neon glow color, floating prop, and formation slot smoothly glides via exponential damping.
- **Anti-Flicker Action Pacing**: Configurable `minDwellMs` (`1500ms`) & `toolReturnGraceMs` (`480ms`) keep work actions calm and readable while urgent states (`waiting_approval`, `error`, `done`) preempt immediately.
- **Dedicated User Approval State (`waiting_approval`)**: Immediately raises both paws waving with sparkly puppy eyes, warm orange shield badge, and floor ripple so you never miss an approval prompt!
- **Privacy-First**: Only transmits abstract action states (never sends chat prompts, chain-of-thought text, or source code).

---

## 🚀 Quick Start

### 1. DeepSeek Harness (Desktop Client / Web)

```bash
# Desktop client (recommended)
dsh plugin --profile desktop add github:theshu2024/agent-pet

# Or local path
dsh plugin --profile desktop add file:/path/to/agent-pet
```

When DeepSeek Harness starts, `agent-pet` automatically wakes up the Cyber Cat AND opens the local Multi-Agent Hub (`127.0.0.1:47291`) so other agents can join the exact same pet formation!

### 2. Zero-Friction Multi-Agent Setup (WorkBuddy / Codex / Claude Code / Cursor)

```bash
# Scan installed Agents on macOS or Windows
npx agent-pet setup

# One-click connect (auto-backs up existing config to .agent-pet.bak)
npx agent-pet connect workbuddy
npx agent-pet connect codex
npx agent-pet connect claude-code
npx agent-pet connect cursor

# Cleanly remove hooks anytime without touching your own hooks
npx agent-pet disconnect codex
```

### 3. Standalone Persistent Multi-Agent Hub (Use Without DSH)

```bash
npm run hub
```

Any tool (including **豆包工作** or custom agents) can push `AEP v1` events to `POST http://127.0.0.1:47291/v1/events`:

```bash
curl -X POST http://127.0.0.1:47291/v1/events \
  -H 'Content-Type: application/json' \
  -d '{"source":"doubao-work","event":"thinking"}'
```

---

## 🎮 Interactive Demos (No API Key Needed)

```bash
# Single Cyber Cat full action showcase (incl. waiting_approval, coding, sleeping)
npm run demo

# Multi-Pet same-anchor formation showcase (1 -> 2 -> 3品字型 -> 4田字型 -> 1)
npm run demo:multi
```

*(You can also trigger both demos anytime from the right-click menu or macOS Menu Bar icon!)*

---

## 🖥️ Windows & macOS Native Builds

- **macOS**: Compiles automatically via `swiftc` (`npm run build:mac` → `macos/bin/agent-pet`).
- **Windows**: Native `.NET 8 WPF` app located in [windows/AgentPetWin/](windows/AgentPetWin/). Run `npm run build` on Windows (requires .NET 8 SDK) or grab the prebuilt `AgentPet.exe` artifact from GitHub Actions ([.github/workflows/build.yml](.github/workflows/build.yml)).

---

## ⚙️ Configuration

Customize pacing, captions, or Hub settings in your `cordis.patch.yml`:

```yaml
- patch:
    agent-pet:
      enabled: true
      showBubble: true
      alwaysShowBadge: false
      alwaysOnTop: true
      scale: 1.0
      enableHub: true
      hubPort: 47291
      minDwellMs: 1500
      toolReturnGraceMs: 480
      sleepAfterMs: 45000
      captions:
        waiting_approval: "等你点允许哦~"
        thinking: "烧脑思考中..."
        coding: "疯狂敲代码中..."
        done: "搞定啦！"
```

---

## 🗺️ Roadmap

See [docs/plans/roadmap-windows-and-multi-agent.md](docs/plans/roadmap-windows-and-multi-agent.md).

## 📄 License

MIT
