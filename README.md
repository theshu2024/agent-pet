# agent-pet 🐱💻

English | [简体中文](./README.zh-CN.md)

A high-performance, cross-platform (**macOS + Windows**) **Monorepo** separating:
1. **`@agent-pet/agent-state`** (`packages/agent-state`) — A **UI-agnostic universal local AI Agent state SDK & SSE Hub** that normalizes hooks/events from DeepSeek Harness, WorkBuddy, Codex, 豆包工作, Claude Code, and Cursor into 9 clean canonical phases (`idle`, `listening`, `thinking`, `working`, `waiting_user`, `responding`, `completed`, `error`, `offline`) + granular activities.
2. **`@agent-pet/pet-consumer`** (`packages/pet-consumer`) — A **Cozy Desk Kitten** desktop companion built purely on top of `@agent-pet/agent-state`, rendered natively at 60fps in **macOS Swift (`AppKit + SwiftUI`)** and **Windows `.NET 8 WPF`**!

---

## 🏗️ Monorepo Architecture

```text
[DeepSeek Harness | WorkBuddy | Codex | 豆包工作 | Claude Code | Cursor]
                             │  Providers (Cordis / Hooks / Webhook)
                             ▼
            packages/agent-state (@agent-pet/agent-state)
              • 9 Canonical Phases + Granular Activities (zero UI logic)
              • Anti-flicker pacing, approval preemption, privacy-safe
              • Local HTTP + One-to-Many SSE Hub (http://127.0.0.1:47291/v1/stream)
                    │                         │
          (Consume via SDK/SSE)      (Consume via SDK/SSE)
                    ▼                         ▼
     packages/pet-consumer          Any Other Consumer!
   (Cozy Desk Kitten: macOS/Win)   (Notifications, Menu Bar, CLI stream, Hardware)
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
