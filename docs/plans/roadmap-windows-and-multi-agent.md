# agent-pet 跨平台（macOS + Windows）与多 Agent 零门槛接入实施计划

> **状态**：已确认方向，v0.2.0 实施中  
> **目标**：将 `agent-pet` 从当前的“DeepSeek Harness macOS 单插件 MVP”，演进为一个 **支持 macOS + Windows（极致原生性能）、同位置多宠编队并存（自动缩放 + 身份标识，如 3 宠品字型）、可零门槛接入主流 Agent 工具（DeepSeek Harness / WorkBuddy / 豆包工作 / Codex / Claude Code / Cursor 等）的通用桌面陪伴宠物平台**。

### ✅ 已确认架构决策（2026-12-22）
1. **极致原生性能优先**：macOS 采用原生 **Swift (`AppKit + SwiftUI`)**（~330KB、~20MB 内存），Windows 采用原生 **C# WPF (`.NET 8` 单文件 exe，无 WebView/Electron 开销)**，双端共享同一套零依赖 **AEP v1 本地 Hub + 多宠状态仲裁器** 与 NDJSON 协议，配合 GitHub Actions 自动产出双端原生二进制。
2. **同位置多宠物编队并存**：多 Agent 同时活跃时在**同一桌面位置**并存展示，自动缩小尺寸并佩戴 Agent 身份徽章（1 宠原尺寸、2 宠并排、3 宠 **品字型**、4 宠 **田字型**、5 宠上 2 下 3、6 宠 2×3 网格，进入/离开时 60fps 平滑缩放滑位）。
3. **接入节奏**：先完成 **DeepSeek Harness 接入新 Hub + 多宠编队验证**，同时内置 `agent-pet setup` 与 Codex / WorkBuddy / Claude Code / Cursor / 豆包工作 适配器底座，方便后续逐个零门槛启用。

---

## 1. 核心架构转型：从“单插件直连”到“本地 Hub + 跨平台桌面端 + 轻量适配器”

### 1.1 现状局限
当前 MVP 架构是 `DeepSeek Harness 插件 -> stdio 管道 -> macOS Swift 二进制`：
- **1 个 Agent 对应 1 个宠物进程**：同时开 Codex + WorkBuddy + DeepSeek Harness 会弹出多只重叠的猫。
- **渲染端与 macOS 强绑定**：`AppKit + SwiftUI` 无法运行在 Windows；若用 C# 再写一套 WinUI/WPF，后续每新增一个动作、道具或皮肤都要维护两套完全不同的动画代码。
- **接入方式不统一**：不同 Agent 暴露的扩展机制差异大（Cordis 插件、JSON Hooks、JSONL 会话日志、MCP、桌面端封闭客户端等）。

### 1.2 目标架构（三层解耦）

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                       主流 Agent 事件源（薄适配器层）                        │
│  DeepSeek Harness │ WorkBuddy │ Codex CLI │ 豆包工作 │ Claude Code/Cursor │
│   (Cordis 插件)    │  (Hooks)  │(Hooks/日志)│(插件/监听)│     (Hooks)        │
└─────────┬───────────────┬───────────┬──────────┬──────────────┬─────────┘
          │               │           │          │              │
          └───────────────┴─────┬─────┴──────────┴──────────────┘
                                │ 统一协议 AEP v1 (HTTP POST / Local WS)
                                │ http://127.0.0.1:47291/v1/events
                                ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                 AgentPet Desktop App (macOS + Windows)                  │
│  ┌───────────────────────────────────────────────────────────────────┐  │
│  │ 内置本地 Hub + 多 Agent 状态仲裁器 (Rust / Tauri v2 后端)             │  │
│  │ • 统一接收多源事件、多会话并发仲裁（授权优先 > 活跃工作 > 完成 > 休眠）   │  │
│  │ • 节奏防抖（minDwellMs / toolReturnGraceMs）                       │  │
│  │ • 零门槛向导：自动扫描本机已安装的 Agent，一键接入/卸载                 │  │
│  └───────────────────────────────┬───────────────────────────────────┘  │
│                                  │ Tauri Event (60fps 无抖动)            │
│                                  ▼                                      │
│  ┌───────────────────────────────────────────────────────────────────┐  │
│  │ 跨平台 60fps 宠物渲染引擎 (TypeScript + HTML5 Canvas2D / WebView)   │  │
│  │ • 复刻并升级 CatRigAnimator 骨骼插值、挤压拉伸、道具淡入淡出            │  │
│  │ • 透明无边框置顶窗 + 透明区鼠标穿透 + 拖拽/摸猫/托盘菜单                │  │
│  │ • 可插拔皮肤包（赛博小猫 / 蓝鲸 / 像素萌宠等）                         │  │
│  └───────────────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────┘
```

### 1.3 为什么选 **Tauri v2** 作为 macOS + Windows 统一桌面端？

| 方案 | 安装包体积 | 内存占用 | 双端视觉一致性 | 透明穿透/托盘/自启 | 后续扩展皮肤成本 |
| --- | --- | --- | --- | --- | --- |
| **Tauri v2（推荐）** | **~6–10 MB** | **~35–60 MB** | **100% 一致（单套 Canvas/TS 渲染）** | 原生支持（WKWebView / WebView2） | 低（前端 Canvas/SVG/Lottie/Live2D 通用） |
| Swift + C# 双原生 | ~1–15 MB | ~20–40 MB | 差（两套代码反复对齐动画曲线） | 原生支持 | 极高（每个新动作写两遍） |
| Electron | ~120–180 MB | ~150–300 MB | 100% 一致 | 原生支持 | 低，但体积与常驻内存过重 |

> **关键加分项**：
> - Windows 10/11 原生内置 **Edge WebView2**，无需额外打包浏览器内核。
> - Tauri Rust 后端可直接内嵌本地 HTTP Hub 服务器与文件监听器（Codex JSONL / 日志监听），**最终用户下载 `.dmg` 或 `.exe` 双击即用，甚至不需要在本机安装 Node.js！**
> - 同时保留轻量 `agent-pet-emit`（超快单文件二进制或极简脚本），供各种 CLI Hooks 以 `<15ms` 零阻塞上报事件，且在 Windows 下**完全不闪黑框（`CREATE_NO_WINDOW`）**。

---

## 2. 统一事件协议（AEP v1: Agent Event Protocol）

所有 Agent 适配器只负责把自身原生事件翻译成如下极简 JSON（**严格不采集对话正文、思考原文、文件路径或代码内容，保护隐私**）：

```json
{
  "v": 1,
  "source": "deepseek-harness | workbuddy | doubao-work | codex | claude-code | cursor | custom",
  "sessionId": "optional-session-id",
  "event": "turn_start | thinking | tool_start | tool_end | approval_requested | approval_resolved | responding | turn_end | error",
  "toolName": "optional-tool-name",
  "outcome": "optional: allowed | rejected | error",
  "ts": 1734800000000
}
```

### 多 Agent 并发状态仲裁规则
当用户同时运行多个 Agent（例如一边用 Codex 写代码，一边用 WorkBuddy 处理文档）：
1. **授权绝对优先**：任意一个 Agent 处于 `waiting_approval`，小猫立刻进入 `等你授权哦~` 举爪求批准状态，并可在胶囊左侧显示极简来源小徽章（如 `[Codex]` / `[WorkBuddy]` / `[DS]` / `[豆包]`），提示用户去哪个客户端点“允许”。
2. **活跃抢占**：无待授权任务时，展示最近处于活跃工作状态（`coding` / `running_cmd` / `searching` / `reading` / `thinking`）的 Agent 动作，并保持 `minDwellMs` 防抖平滑过渡。
3. **心跳超时兜底**：若某个 Agent 异常崩溃未发 `turn_end`，Hub 侧设置安全超时（如 90s 无新事件自动回落 `idle`），避免小猫卡死在某个动作上。

---

## 3. 主流 Agent 零门槛接入方案矩阵

### 3.1 “0 门槛”的核心体验设计
用户打开 AgentPet 客户端（或在命令行执行 `agent-pet setup`）：
1. **自动扫描本机已安装的 Agent**（检测 `~/.dsh`、`~/.workbuddy`、`~/.codex`、`~/.claude`、`~/.cursor`、豆包工作客户端路径）。
2. **图形化一键接入面板**：列出本机检测到的工具，每个工具只需点一下 **「一键接入」**：
   - 自动备份原配置文件（如 `settings.json.bak`）。
   - 幂等合并写入 Hook / 插件配置（绝不覆盖用户原有配置）。
   - 一键测试连通性（触发小猫招手验证）。
   - 支持随时 **「一键卸载」**，干净还原原配置。

### 3.2 各目标 Agent 具体技术接入方案

| Agent 工具 | 优先级 | 接入机制 | 关键事件映射 | 备注 / 风险控制 |
| --- | --- | --- | --- | --- |
| **DeepSeek Harness** | P0（已有，升级对接 Hub） | Cordis Bundle 插件 (`dsh.bundle.patch`) | `turn/*`, `step/*`, `agent/assistant-stream`, `tool/call`, `tool/result`, `approval/asked`, `approval/decided` | 优先向本地 Hub 发送事件；若 Hub 未启动，自动拉起桌面端或降级兼容旧逻辑。 |
| **OpenAI Codex CLI** | P0 | **双通道**：<br>① `~/.codex/hooks.json` Hooks（主通道）<br>② `~/.codex/sessions/**/rollout-*.jsonl` 实时文件监听（免配置备选） | `UserPromptSubmit` → `listening`<br>`PreModelRequest` → `thinking`<br>`PreToolUse`/`PostToolUse` → 分类动作<br>`PermissionRequest` → `waiting_approval`<br>`Stop`/`Interrupt` → `done`/`idle` | Codex 新加 Hook 需用户在 CLI 中 `/hooks` 信任一次；通过 **JSONL 实时监听模式** 可实现真正的零修改配置文件、开箱即用！ |
| **WorkBuddy（腾讯）** | P0 | **双通道**：<br>① `~/.workbuddy/settings.json` Hooks（主通道）<br>② `.workbuddy-plugin/plugin.json` 标准插件包 | `UserPromptSubmit` → `listening`<br>`PreToolUse`/`PostToolUse` → 分类动作<br>`Notification`（等待确认）→ `waiting_approval`<br>`Stop` → `done` | 与 CodeBuddy / Claude Code 同源 Hook 规范，适配成本低且稳定；支持一键写入或导出 `.workbuddy-plugin` 包。 |
| **豆包工作（Doubao Work）** | P1 | **分层探测适配**：<br>① 优先对接官方 `@doubao-dev/cli` (`dbx`) 插件/Webhook/MCP 扩展机制<br>② 若客户端侧未开放生命周期 Hook，则采用 **本地会话日志/状态文件监听** 或 **轻量 MCP 状态代理** | 会话活跃/思考/工具执行/等待确认/完成状态映射为统一 AEP v1 事件 | 豆包工作桌面端接口相对封闭且迭代较快，在 Phase 3 实测本机客户端数据目录与扩展能力后再锁定最稳妥的非侵入方案，严禁读取聊天隐私内容。 |
| **Claude Code / Cursor / OpenCode** | P1（顺带覆盖） | 标准 Hooks (`~/.claude/settings.json`, `~/.cursor/hooks.json`) / OpenCode 插件 | 与 WorkBuddy / Codex 共用同一套 Hook-to-AEP 转换器 | 复用同一套 `hook-adapter` 引擎，几乎零额外维护成本，大幅扩大社区通用性。 |
| **任意自定义 Agent** | P1 | 通用本地 Webhook (`POST /v1/events`) + 可选 MCP Server | 开发者一行 `curl` 即可驱动小猫 | 开放协议文档，方便社区自行接入 Dify / Coze / OpenClaw / 自研 Agent。 |

---

## 4. 目录结构规划（Monorepo 渐进演进）

为保证现有 `dsh plugin add github:theshu2024/agent-pet` 安装方式不破坏兼容性，根目录保持 DSH Bundle 入口，逐步拆分为清晰的模块化结构：

```text
agent-pet/
├── docs/
│   └── plans/
│       └── roadmap-windows-and-multi-agent.md   # 本规划文档
├── packages/
│   ├── core/                                    # AEP v1 协议定义、状态机、多 Agent 仲裁器、工具动作分类
│   ├── hook-emitter/                            # 超轻量跨平台 Hook 上报器（macOS/Windows 零闪窗）
│   └── adapters/
│       ├── deepseek-harness/                    # DeepSeek Harness Cordis 插件适配器
│       ├── codex/                               # Codex CLI (Hooks + JSONL Watcher)
│       ├── workbuddy/                           # WorkBuddy (Hooks + .workbuddy-plugin)
│       ├── doubao-work/                         # 豆包工作适配器
│       └── claude-cursor/                       # Claude Code & Cursor 兼容适配器
├── apps/
│   └── desktop/                                 # Tauri v2 跨平台桌面端 (macOS + Windows)
│       ├── src-tauri/                           # Rust: 透明置顶窗、托盘、内置 HTTP Hub、文件监听、自动扫描安装器
│       └── src/                                 # TS + Canvas2D: 60fps CatRigAnimator、皮肤引擎、一键接入设置面板
├── src/                                         # 根目录兼容入口（re-export packages/adapters/deepseek-harness）
├── cordis.patch.yml                             # 保持 DSH Bundle 兼容
└── package.json
```

---

## 5. 分阶段实施路线图（Milestones）

### Phase 1：协议标准化 + 多 Agent 仲裁核心（预计 3–4 天）
- **目标**：先把事件协议、状态机和多 Agent 并发仲裁抽离干净，不破坏当前 macOS 实战可用性。
- **交付物**：
  - 定义并文档化 `AEP v1` JSON 协议与错误码规范。
  - 将 `src/state-machine.js` 升级为支持 `source + sessionId` 的 **多 Agent 状态仲裁器**（支持授权抢占、来源徽章、心跳超时防卡死）。
  - 实现轻量本地 HTTP Hub 服务（默认 `127.0.0.1:47291`，支持 `/v1/events` 与 `/health`）。
  - 单元测试全覆盖（单 Agent / 多 Agent 并发 / 授权抢占 / 断联超时恢复）。

### Phase 2：跨平台桌面端（macOS + Windows via Tauri v2）（预计 1–1.5 周）
- **目标**：一套代码同时支持 **macOS (Apple Silicon & Intel)** 和 **Windows 10/11 (x64)**，且画质和丝滑度超越当前 Swift MVP。
- **交付物**：
  - 初始化 Tauri v2 桌面应用（`apps/desktop`），内置 Rust 本地 HTTP Hub（用户无需装 Node.js）。
  - 将现有 `macos/AgentPet.swift` 的 60fps `CatRigAnimator` 骨骼插值、挤压拉伸、RGB 渐变、14 套全身动作与紧凑胶囊标签完整迁移至 TypeScript + Canvas2D（高 DPI Retina / Windows 125%–200% 缩放清晰锐利）。
  - **Windows 专项打磨**：
    - 透明无边框置顶窗（`WS_EX_TOOLWINDOW` 不占任务栏、支持多显示器自由拖拽）。
    - 透明空白区域鼠标穿透（Click-through），只响应猫体与胶囊上的点击/拖拽。
    - Windows 系统托盘图标 + 右键菜单 + 开机自启开关。
    - Hook 子进程无黑框静默执行（`CREATE_NO_WINDOW`）。
  - **GitHub Actions 自动构建发布**：打 tag 自动产出 macOS `.dmg` 与 Windows `.exe/.msi` 安装包。

### Phase 3：零门槛多 Agent 接入（WorkBuddy + Codex + DeepSeek Harness + Claude/Cursor）（预计 1 周）
- **目标**：真正实现“打开客户端 → 点一下开关 → 立刻联动”。
- **交付物**：
  - **本机 Agent 自动探测器**：扫描并识别已安装的 DeepSeek Harness、WorkBuddy、Codex、Claude Code、Cursor。
  - **图形化「接入中心」面板 + CLI `agent-pet setup`**：一键写入/卸载配置、自动备份、连通性一键自检。
  - **DeepSeek Harness 适配器升级**：改为向本地 Hub 推送事件（如 Hub 未运行则自动拉起）。
  - **WorkBuddy 适配器**：支持 `~/.workbuddy/settings.json` 一键注入 Hooks，并提供标准 `.workbuddy-plugin` 包。
  - **Codex 适配器**：支持 `~/.codex/hooks.json` 注入 + **零配置 `~/.codex/sessions/**/*.jsonl` 实时监听**双模式。
  - **Claude Code & Cursor 适配器**：复用通用 Hook 引擎一并支持。

### Phase 4：豆包工作专项适配 & 形象皮肤生态（预计 1 周）
- **目标**：打通豆包工作接入，并为宠物形象扩展做好底座。
- **交付物**：
  - 实测本机「豆包工作」客户端的本地目录、插件/MCP/日志/窗口事件能力，按优先级落地最稳妥的零侵入适配器。
  - **宠物皮肤抽象层（`skin.json`）**：支持用户一键切换形象（赛博小猫 / DeepSeek 蓝鲸 / 像素柴犬，及后续 Sprite Sheet / Live2D 扩展）。
  - 细节打磨：来源小徽章开关、静音/轻提示音开关（仅在 `waiting_approval` / `done` 可选轻提示）、多显示器位置记忆。

---

## 6. 关键技术风险与应对策略

| 风险点 | 具体表现 | 应对策略 |
| --- | --- | --- |
| **Windows 透明窗与鼠标穿透兼容性** | Win10/Win11 不同缩放比例下 WebView2 透明区域误拦截点击或出现黑边 | 使用 Tauri v2 原生透明窗 + 基于像素/包围盒动态切换 `setIgnoreCursorEvents`（仅鼠标落入宠物实体区时捕获点击），并在 100%/150%/200% DPI 下实测验证。 |
| **Windows Hook 闪黑框 / 延迟高** | Shell/Node Hook 每次工具调用启动进程若耗时 300ms+ 会拖慢 Agent，且 Windows 下易闪 cmd 窗口 | 提供 Rust 编译的零依赖微型 CLI `agent-pet-emit.exe`（启动 <10ms、50ms 超时即返回 0、无控制台窗口），绝不阻塞宿主 Agent。 |
| **豆包工作客户端接口封闭性** | 桌面客户端可能未暴露标准生命周期 Hooks | 采用“官方扩展/MCP 优先 → 本地状态文件监听 → 可选非侵入状态探测”三级降级策略，明确隐私边界（绝不采集正文）。 |
| **Codex / WorkBuddy 配置文件冲突** | 用户原本已配置自定义 Hooks，粗暴覆盖会破坏用户环境 | 所有配置修改均采用 JSON AST 安全合并 + 自动生成 `.bak` 备份 + 唯一标记字段（方便干净一键卸载）。 |
| **旧版 DSH 用户平滑升级** | 已有用户通过 `dsh plugin add` 安装，不希望更新后不可用 | 保持根 `package.json` 和 `cordis.patch.yml` 协议稳定；插件检测本地 Hub 优先连 Hub，未安装桌面端时保持优雅提示或兼容回退。 |

---

## 7. 待确认决策（进入编码前对齐）

在正式启动 Phase 1 开发前，建议确认以下 3 个偏好：
1. **桌面端技术栈**：是否认可采用 **Tauri v2（Rust + Canvas2D）** 作为 macOS + Windows 统一桌面端？（需要本机或 CI 环境具备 Rust 工具链，或由 GitHub Actions 自动编译 Windows 安装包）
2. **多 Agent 并发时的呈现方式**：同时运行多个 Agent 时，偏好 **「单只宠物 + 来源小徽章（授权优先抢占）」**，还是允许 **「每个 Agent 一只独立宠物」**？
3. **接入优先级**：Phase 3/4 中，**WorkBuddy、Codex、豆包工作** 三个里你最先想在本机实战验证哪一个？我们可以按你的顺序优先打通。
