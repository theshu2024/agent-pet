# agent-pet 🐱⚡

A **DeepSeek Harness (`@deepseek-ai/dsh`)** plugin that turns DeepSeek's agent lifecycle (thinking, reading, searching, waiting for your approval, coding, running commands, delegating, replying) into a silky-smooth 60fps native **macOS Cyber Cat (赛博小猫)** companion.

> **MVP Scope:** macOS native (`AppKit` + `SwiftUI`, ~300 KB single binary, zero Electron bloat, zero npm runtime dependencies).

---

## ✨ Features

- **60fps Smooth Skeletal Interpolation**: Every joint (head, ears, body lean, squash-and-stretch, articulated paws), neon glow color, and floating prop smoothly eases and cross-fades across states — zero abrupt snapping.
- **Smart Anti-Flicker Pacing**: Enforces a configurable minimum action dwell time (`minDwellMs: 1500ms`) and tool-return grace hold (`toolReturnGraceMs: 480ms`) so rapid tool bursts feel calm and expressive, while urgent states (`waiting_approval`, `error`, `done`) respond immediately.
- **Dedicated User Approval State (`waiting_approval`)**: Listens to DeepSeek Harness's `approval/asked` / `approval/decided` audit events and `ask_user_question` tool calls — the Cyber Cat immediately raises both paws with sparkly puppy eyes and a warm glowing approval shield so you never miss a permission prompt!
- **Rich Whole-Body Actions & Curated Single-Line Captions**:

  | DeepSeek Harness Activity | Abstracted Action | Cyber Cat Whole-Body Animation | Default Caption |
  | --- | --- | --- | --- |
  | `turn/start` / `user/message` | `listening` | Alert stretch + perked ears + cyan sonar ring | `收到指令！` |
  | `step/start` / `reasoning-delta` | `thinking` | Right paw on chin (托腮思考) + tilted head + glowing lightbulb | `烧脑思考中...` |
  | `approval/asked` / `ask_user_question` | `waiting_approval` | Raises both paws waving eagerly + sparkly eyes + approval shield + floor ripple | `等你授权哦~` |
  | `read_file` / `list_dir` / `glob` | `reading` | Leans back cradling holographic tablet + scanning eyes + periodic page-flip | `翻阅资料中...` |
  | `search_web` / `grep` / `fetch` | `searching` | Detective side-to-side peering + sweeping magnifying glass & radar wave | `雷达检索中...` |
  | `edit_file` / `write_file` / `patch` | `coding` | Leans forward over neon keyboard + variable-burst paw typing + `< />` sparks | `疯狂敲代码中...` |
  | `bash` / `shell` / `run_command` | `running_cmd` | Neon `>_` terminal deck + green visor scanline + matrix sparks | `执行命令中...` |
  | `invoke_subagent` / `swarm` | `delegating` | Commander paw conducting two orbiting holographic mini-cat drones | `召唤分身协作...` |
  | Other MCP / API tools | `using_tool` | Both paws tinkering + interlocking counter-rotating neon gears | `调用工具中...` |
  | `text-delta` / `assistant/message` | `responding` | Cheerful talking bounce + gesturing paw + floating emerald bubbles | `整理回复中...` |
  | `turn/end` (`completed`) | `done` | Double-hop cheer with both paws raised high + `^ ^` eyes + bursting stars | `搞定啦！` |
  | `tool/result` (`isError`) / error | `error` | Recoils back + flattened ears + dizzy `X X` eyes + sweat drop + `!` badge | `哎呀，卡壳了！` |
  | Idle (multi-behavior alive loop) | `idle` | Calm breathing + periodic curious look-around, paw groom, & cozy stretch | *(hidden)* |
  | Inactivity (`sleepAfterMs`) | `sleeping` | Flattens into a curled sleeping cat loaf (趴成猫饼) + `- -` eyes + `Z z z` | *(hidden)* |
  | Left-click the Cyber Cat | `petted` | Happy purr wiggle + floating pink hearts (emits `agent-pet/petted`) | `呼噜呼噜~ ♥` |

---

## 🚀 Install in DeepSeek Harness

### Prerequisites (macOS)

- macOS 13+ with Xcode Command Line Tools (`swiftc`)
- Node.js `>= 20`
- DeepSeek Harness (`@deepseek-ai/dsh`) `>= 0.2.0`

### Desktop Client (DeepSeek Harness 客户端)

- **Via UI**: Open **Settings → Plugins**, add `github:theshu2024/agent-pet` (or your local path `file:/path/to/agent-pet`), enable it, and restart the client.
- **Via CLI**:
  ```bash
  dsh plugin --profile desktop add github:theshu2024/agent-pet
  ```

### Web Profile (`dsh web`)

```bash
dsh plugin --profile web add github:theshu2024/agent-pet
```

---

## 🎮 Try the Standalone Demo (No API Key Needed)

```bash
git clone https://github.com/theshu2024/agent-pet.git
cd agent-pet
npm run demo
```

---

## ⚙️ Configuration & Custom Captions

Customize pacing or override any action caption in your profile's `cordis.patch.yml`:

```yaml
- patch:
    agent-pet:
      enabled: true
      showBubble: true
      alwaysOnTop: true
      scale: 1.0               # 0.7 - 1.5
      minDwellMs: 1500         # minimum ms before switching between normal work actions
      toolReturnGraceMs: 480   # grace hold after tool returns before reverting to thinking
      sleepAfterMs: 45000      # ms of inactivity before napping (0 to disable)
      doneDurationMs: 3800
      errorDurationMs: 4200
      captions:
        waiting_approval: "等你点允许哦~"
        thinking: "思考中..."
        coding: "写代码中..."
        done: "完成！"
```

---

## 🧪 Development & Testing

```bash
npm test          # Run unit tests
npm run build:mac # Rebuild native macOS binary
npm run demo      # Launch interactive full-action demo
```

---

## 📄 License

MIT
