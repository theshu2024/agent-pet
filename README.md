# agent-pet 🐱💻

English | [简体中文](./README.zh-CN.md)

A high-performance, cross-platform (**macOS + Windows**) **4-Layer Monorepo** that brings **DeepSeek Harness (`● DS`)**, **WorkBuddy (`● WB`)**, and **豆包工作 (`● 豆包`)** to life on your desktop as native 60fps **Cozy Desk Kittens**.

<p align="center">
  <img src="./docs/assets/pets-showcase.png" alt="agent-pet Cozy Desk Kittens Showcase" width="100%" />
</p>

---

## 🏗️ 4-Layer Decoupled Architecture

<p align="center">
  <img src="./docs/assets/architecture.png" alt="agent-pet 4-Layer Decoupled Architecture" width="100%" />
</p>

1. **`@agent-pet/agent-state`** (`packages/agent-state`) — **Pure State Adapter Library**: Zero-I/O, zero-network canonical state machine (9 phases + granular activities) and lease-based in-memory multi-agent registry.
2. **`@agent-pet/agent-bus`** (`packages/agent-bus`) — **Local Message Bus**: Single persistent HTTP + one-to-many SSE broker (`127.0.0.1:47291`) that runs `@agent-pet/agent-state` once and fans out canonical snapshots (`/v1/stream`) plus raw signals (`/v1/raw-stream`) to concurrent consumers.
3. **`@agent-pet/agent-collector`** (`packages/agent-collector`) — **Collector Layer**: Agent-specific listeners & translators — DeepSeek Harness Cordis plugin, WorkBuddy local Hooks, official DoubaoWork personal plugin (`plugins/doubao-work/`), GUI open/quit watcher, and unified background `service`.
4. **`@agent-pet/pet-consumer`** (`packages/pet-consumer`) — **Presentation Consumer Layer**: Independent floating **Cozy Desk Kitten** consumer subscribing to Bus SSE, rendered natively at 60fps in **macOS Swift (`AppKit + SwiftUI`)** and **Windows `.NET 8 WPF`** (auto-hides at **0% CPU** when no agent is open).

See [docs/plans/monorepo-agent-state-architecture.md](docs/plans/monorepo-agent-state-architecture.md) for architecture notes.

---

## ✨ Highlights

- **3 Distinct Cozy Desk Kittens**:
  - **DeepSeek Harness (`● DS`)** — Warm Cream-Ginger Tabby (奶橘猫)
  - **WorkBuddy (`● WB`)** — Silver-Gray British Shorthair (银渐层蓝猫)
  - **豆包工作 (`● 豆包`)** — Creamy Milk-Tea Ragdoll (布丁布偶猫)
- **Zero-Friction Lifecycle**: Open any connected client and its kitten appears within ~1s; quit the client (`Cmd+Q`) and it cleanly disappears (0% CPU when hidden).
- **Unified Multi-Pet Studio**: Multiple concurrent Agents gather onto one stitched studio rug, smoothly scaling into cohesive formations (2 side-by-side, 3 **品字型** with `waiting_user` promoted to top center).
- **Dedicated Approval Pose (`waiting_user`)**: Waves both fluffy paws eagerly with starry eyes and a warm floor ripple whenever an Agent awaits your permission.

---

## 🚀 Quick Start

### 1. DeepSeek Harness (`● DS`)

```bash
# Install into DeepSeek Harness Desktop Client (GitHub or local path)
dsh plugin --profile desktop add github:theshu2024/agent-pet

# Or local path for development
dsh plugin --profile desktop add file:/path/to/agent-pet
```

### 2. WorkBuddy (`● WB`)

```bash
# One-click inject local Hooks (with .bak backup) + start background service
npm run connect -- workbuddy
```

Restart WorkBuddy once — opening WorkBuddy automatically wakes `● WB`, and `Cmd+Q` hides it cleanly.

### 3. 豆包工作 / DoubaoWork (`● 豆包`)

```bash
# Enable DoubaoWork open/quit watcher + build official personal plugin ZIP
npm run connect -- doubao-work
```

Then import `dist/agent-pet-doubao.zip` into DoubaoWork for zero-token async local Hooks:
- **DoubaoWork UI**: `插件 → + 添加 → 本地上传` → select `dist/agent-pet-doubao.zip`
- **Or via Doubao Dev CLI**: `cd plugins/doubao-work && dbx upload --source personal`

---

## 🔌 Useful CLI Commands

```bash
npm run setup                  # Scan installed Agents & show connection status
npm run service:install        # Install/restart macOS LaunchAgent (Bus + Collectors + Pet)
npm run stream                 # Subscribe to live canonical SSE state stream in terminal
npm run demo                   # Single-pet full action showcase
npm run demo:multi             # Multi-pet studio formation showcase (DS -> DS+WB -> DS+WB+豆包)
npm run pack:doubao            # Rebuild official DoubaoWork personal plugin ZIP
```

---

## 🧪 Testing & Native Builds

```bash
npm run typecheck  # Strict TypeScript check across all 4 packages
npm test           # Run full monorepo unit test suite
npm run build      # Compile native macOS Swift or Windows WPF binary
```

GitHub Actions ([.github/workflows/build.yml](.github/workflows/build.yml)) automatically tests Node.js on macOS + Windows and builds both native binaries.

## 📄 License

MIT
