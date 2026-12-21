# agent-pet 🐱⚡

A **DeepSeek Harness (`@deepseek-ai/dsh`)** plugin that abstracts DeepSeek's agent lifecycle (thinking, reading, searching, coding, running commands, delegating, replying) into expressive native **macOS Cyber Cat (赛博小猫)** actions and concise status captions.

> **MVP Scope:** macOS native (`AppKit` + `SwiftUI`, ~320 KB single binary, zero Electron bloat, zero npm runtime dependencies).

---

## ✨ Features

- **Clean Action Abstraction (No Raw Log / CoT Spam)**: Never dumps live chain-of-thought text or noisy tool arguments on your desktop. Every agent operation maps to a dedicated Cyber Cat animation + a sleek single-line caption pill (auto-hidden during idle & sleep).
- **Abstracted Cyber Cat Actions**:
  | DeepSeek Harness Activity | Abstracted Action | Cyber Cat Animation | Default Caption |
  | --- | --- | --- | --- |
  | `turn/start` / `user/message` | `listening` | Ears perk up + cyan sonar ring | `收到指令！` |
  | `step/start` / `reasoning-delta` | `thinking` | Head tilts left-right + glowing neon lightbulb | `烧脑思考中...` |
  | `read_file` / `list_dir` / `glob` | `reading` | Floating holographic file card + eyes scanning lines | `翻阅资料中...` |
  | `search_web` / `grep` / `fetch` | `searching` | Sweeping neon magnifying glass + radar wave | `雷达检索中...` |
  | `edit_file` / `write_file` / `patch` | `coding` | Holographic keyboard + paws hammering rapidly (疯狂敲键盘) | `疯狂敲代码中...` |
  | `bash` / `shell` / `run_command` | `running_cmd` | Neon `>_` terminal deck + emerald sparks | `执行命令中...` |
  | `invoke_subagent` / `swarm` | `delegating` | Orbiting mini holographic cyber-cat drone | `召唤分身协作...` |
  | Other MCP / API tools | `using_tool` | Spinning neon amber gear | `调用工具中...` |
  | `text-delta` / `assistant/message` | `responding` | Cheerful talking bounce + emerald sparkles | `整理回复中...` |
  | `turn/end` (`completed`) | `done` | Joyful `^ ^` eyes + celebration hop + stars | `搞定啦！` |
  | `tool/result` (`isError`) / error | `error` | Startled shake + dizzy `X X` eyes + `!` badge | `哎呀，卡壳了！` |
  | Inactivity (`sleepAfterMs`) | `sleeping` | Peaceful `- -` eyes + floating `Z z z` (no pill) | *(hidden)* |
  | Left-click the Cyber Cat | `petted` | Happy purr wiggle + floating pink hearts | `呼噜呼噜~ ♥` |
- **Desktop Controls**:
  - **Drag** anywhere on the cat to reposition.
  - **Left-click** to pet the cat (emits `agent-pet/petted` on Cordis).
  - **Right-click** or click the **macOS Menu Bar icon** to toggle captions, toggle always-on-top, resize (`0.8x / 1.0x / 1.25x`), play a built-in full-action preview, or quit.

---

## 🚀 Install in DeepSeek Harness

### Prerequisites (macOS)

- macOS 13+ with Xcode Command Line Tools (`swiftc`)
- Node.js `>= 20`
- DeepSeek Harness (`@deepseek-ai/dsh`) `>= 0.2.0`

### Desktop Client (DeepSeek Harness 客户端)

- **Via UI**: Open **Settings → Plugins** and add `github:theshu2024/agent-pet` (or your local path `file:/path/to/agent-pet`), enable it, and restart the client.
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

Replay all abstracted Cyber Cat actions locally on macOS:

```bash
git clone https://github.com/theshu2024/agent-pet.git
cd agent-pet
npm run demo
```

---

## ⚙️ Configuration & Custom Captions

Customize behavior or override any action caption in your profile's `cordis.patch.yml`:

```yaml
- patch:
    agent-pet:
      enabled: true
      showBubble: true
      alwaysOnTop: true
      scale: 1.0          # 0.7 - 1.5
      sleepAfterMs: 45000 # ms before napping (0 to disable)
      doneDurationMs: 3600
      errorDurationMs: 4200
      captions:
        thinking: "思考中..."
        coding: "写代码中..."
        running_cmd: "跑命令中..."
        done: "完成！"
```

---

## 🧪 Development & Testing

```bash
# Run unit tests
npm test

# Rebuild native macOS binary
npm run build:mac

# Launch interactive demo of all actions
npm run demo
```

---

## 📄 License

MIT
