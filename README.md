# agent-pet 🐱💻

English | [简体中文](./README.zh-CN.md)

A high-performance, cross-platform (**macOS + Windows**) **4-Layer Monorepo** cleanly separating:
1. **`@agent-pet/agent-state`** (`packages/agent-state`) — **Pure State Adapter Library**: Zero-I/O, zero-network canonical state machine (9 phases + granular activities) and lease-based in-memory multi-agent registry.
2. **`@agent-pet/agent-bus`** (`packages/agent-bus`) — **Local Message Bus**: Lightweight HTTP + one-to-many SSE broker (`127.0.0.1:47291`) that runs `@agent-pet/agent-state` once for all concurrent consumers and fans out canonical snapshots (`/v1/stream`) plus raw signals (`/v1/raw-stream`).
3. **`@agent-pet/agent-collector`** (`packages/agent-collector`) — **Collector Layer**: Agent-specific listeners & signal translators (DeepSeek Harness Cordis plugin, WorkBuddy / Codex / Claude Code / Cursor hooks, GUI process watcher, and unified background `service`).
4. **`@agent-pet/pet-consumer`** (`packages/pet-consumer`) — **Presentation Consumer Layer**: Independent floating **Cozy Desk Kitten** consumer subscribing to Bus SSE, rendered natively at 60fps in **macOS Swift (`AppKit + SwiftUI`)** and **Windows `.NET 8 WPF`** (auto-hides at 0% CPU when no agent is open!).

---

## 🏗️ 4-Layer Monorepo Architecture

```text
                       ┌──────────────────────────────────────────┐
                       │ packages/agent-state (Pure State Library) │
                       │ • Zero I/O, zero network, pure in-memory  │
                       │ • CASM v1 + StateMachine + Lease Registry │
                       └────────────────────▲─────────────────────┘
                                            │ (called as pure library)
[DeepSeek Harness | WorkBuddy | Codex | 豆包工作 | Claude Code | Cursor]
        │                               ┌───┴────────────────────────────┐
        ▼                               │ packages/agent-bus (Local Bus)  │
┌─────────────────────────────┐  POST   │ • Single port (127.0.0.1:47291) │
│ packages/agent-collector     │ ──────▶ │ • Authoritative state reduction │
│ • dsh / hooks / lifecycle   │         │ • SSE /v1/stream + /raw-stream  │
└─────────────────────────────┘         └───┬──────────────┬─────────────┘
                                            │ SSE          │ SSE
                                            ▼              ▼
                               packages/pet-consumer   Concurrent Consumers
                             (Floating Desk Kitten)   (Menu Bar, Notify, Hardware)
                                        │
                                        ▼
                             Native Pet App (Swift / WPF)
```

See [docs/plans/monorepo-agent-state-architecture.md](docs/plans/monorepo-agent-state-architecture.md) for the full design.

---

## ✨ Desk Kitten Highlights

- **Warm Cozy Office Kitten**: Fluffy illustrated cat sitting on a cushioned wooden stool behind an oak desk with a laptop, steaming ceramic mug, potted succulent, and desk-mounted Agent nameplate (`● DS`, `● WB`, `● CX`, `● 豆包`, `● CC`, `● CU`).
- **Unified Multi-Pet Studio**: Multiple concurrent Agents stay together on one stitched studio rug, smoothly scaling into cohesive formations (2 side-by-side, 3 **品字型** with `waiting_user` promoted to top center, 4 **田字型**, 5–6 studio grid).
- **Dedicated Approval Pose (`waiting_user`)**: Raises both fluffy paws waving eagerly with starry eyes and a warm floor ripple whenever any Agent awaits your permission.

---

## 🚀 Quick Start (DeepSeek Harness)

```bash
# Install into DeepSeek Harness Desktop Client (local path or GitHub)
dsh plugin --profile desktop add github:theshu2024/agent-pet

# Or local path for development
dsh plugin --profile desktop add file:/path/to/agent-pet
```

### Live Test Non-Pet Consumers Alongside DSH!

While DeepSeek Harness is running with `agent-pet`, open any terminal to see the live canonical SSE state stream from `@agent-pet/agent-state`:

```bash
npm run stream
```

Or simulate another Agent joining your DSH kitten in a multi-pet studio formation:

```bash
curl -X POST http://127.0.0.1:47291/v1/signals \
  -H 'Content-Type: application/json' \
  -d '{"agentId":"codex","event":"tool_start","toolName":"edit_file"}'
```

---

## 🔌 Zero-Friction Multi-Agent CLI

```bash
npm run setup                       # Scan installed Agents on macOS/Windows
npm run connect -- workbuddy        # Inject hooks + install background service (show on open, hide on quit!)
npm run connect -- doubao-work      # Build official DoubaoWork Hooks plugin ZIP (dist/agent-pet-doubao.zip) + enable watcher!
npm run connect -- codex
npm run connect -- claude-code
npm run connect -- cursor
npm run service:install             # Install/restart unified middle-layer service (Hub + Adapters + Pet)
npm run pet                         # Optionally run standalone floating Pet presenter process (SSE client)
npm run demo                        # Single-pet full action demo
npm run demo:multi                  # Multi-pet studio formation demo (1->2->3品字型->4田字型)
```

---

## 🧪 Testing & Native Builds

```bash
npm test          # Run full monorepo unit test suite
npm run build     # Build native macOS Swift or Windows WPF binary
```

GitHub Actions ([.github/workflows/build.yml](.github/workflows/build.yml)) automatically tests Node.js on macOS + Windows and builds both native binaries.

## 📄 License

MIT
