# agent-pet 🐱💻

[English](./README.md) | 简体中文

一个高性能、跨平台（**macOS + Windows**）的 **三层解耦 Monorepo** 项目：
1. **`@agent-pet/agent-state`**（`packages/agent-state`）—— **状态统一核心层**：UI 无关、Agent 无关的标准状态机（9 个标准阶段 + 细粒度活动）、带心跳租约的多 Agent 注册表，以及本地 HTTP + SSE Hub（`127.0.0.1:47291`）。
2. **`@agent-pet/agent-adapters`**（`packages/agent-adapters`）—— **适配与分发中间层**：负责所有不同形态 Agent 的监听与协议翻译（DeepSeek Harness Cordis 插件、WorkBuddy / Codex / Claude Code / Cursor Hooks 与配置注入、GUI 客户端启停监听）以及统一常驻 `service` 编排。
3. **`@agent-pet/pet-consumer`**（`packages/pet-consumer`）—— **表现消费层**：完全独立的桌面浮层**工位小猫**消费者进程，通过 SSE 订阅 Hub 快照，采用 **macOS Swift（`AppKit + SwiftUI`）** 与 **Windows `.NET 8 WPF`** 原生 60fps 渲染（无在线 Agent 时自动隐藏，0% CPU 待机）。

---

## 🏗️ 三层解耦 Monorepo 架构

```text
[DeepSeek Harness | WorkBuddy | Codex | 豆包工作 | Claude Code | Cursor]
                             │
                             ▼
      packages/agent-adapters (@agent-pet/agent-adapters)
        • dsh/        — DeepSeek Harness Cordis 插件与事件归一化
        • hooks/      — WorkBuddy / Codex / Claude / Cursor Hooks 与一键接入
        • lifecycle/  — GUI 客户端打开/退出监听 + macOS LaunchAgent 管理
        • service.ts  — 统一中间层中枢服务编排（Hub + 监听 + 表现层守护）
                             │  标准信号 RawAgentSignal
                             ▼
        packages/agent-state (@agent-pet/agent-state)
          • 9 个标准阶段 + 细粒度活动（零 UI / 具体 Agent 耦合）
          • 防抖防闪烁、授权审批抢占、心跳租约自动摘除
          • 本地 HTTP + 一对多 SSE Hub (http://127.0.0.1:47291/v1/stream)
                    │                         │
           (通过 SSE 订阅)             (通过 SSE 订阅)
                    ▼                         ▼
     packages/pet-consumer              任意其他消费者！
   (独立工位小猫浮层：macOS / Win)   (系统通知、菜单栏、CLI 状态流、硬件外设)
```

完整架构设计请参考 [docs/plans/monorepo-agent-state-architecture.md](docs/plans/monorepo-agent-state-architecture.md)。

---

## ✨ 工位小猫亮点

- **温馨插画风办公小猫**：毛茸茸的手绘风小猫坐在带软垫的木圆凳上，面前摆着橡木小桌、笔记本电脑、冒热气的陶瓷马克杯、多肉盆栽，以及嵌在桌面的 Agent 身份铭牌（`● DS`、`● WB`、`● CX`、`● 豆包`、`● CC`、`● CU`）。
- **多宠同桌统一编队**：多个并发运行的 Agent 小猫会聚在同一块缝线工作室地毯上，自动平滑缩放成协调阵型（2 只并排、3 只**品字型**且处于 `waiting_user` 审批态的小猫自动置顶居中、4 只**田字型**、5–6 只工作室网格）。
- **专属等待授权动作（`waiting_user`）**：每当任意 Agent 等待你确认或授权时，小猫会高举毛茸茸的双爪热情挥舞，露出星星眼，并伴随温暖的桌面波纹提醒。

---

## 🚀 快速开始（DeepSeek Harness）

```bash
# 安装到 DeepSeek Harness 桌面客户端（支持 GitHub 或本地路径）
dsh plugin --profile desktop add github:theshu2024/agent-pet

# 或使用本地路径进行开发调试
dsh plugin --profile desktop add file:/path/to/agent-pet
```

### 与 DSH 并行实时体验非宠物消费者

当 DeepSeek Harness 加载 `agent-pet` 运行时，可在任意终端订阅来自 `@agent-pet/agent-state` 的实时标准 SSE 状态流：

```bash
npm run stream
```

也可以手动模拟另一个 Agent 加入当前工位，与 DSH 小猫组成多宠工作室阵型：

```bash
curl -X POST http://127.0.0.1:47291/v1/signals \
  -H 'Content-Type: application/json' \
  -d '{"agentId":"codex","event":"tool_start","toolName":"edit_file"}'
```

---

## 🔌 零阻力多 Agent CLI

```bash
npm run setup                       # 扫描 macOS / Windows 上已安装的本地 Agent
npm run connect -- workbuddy        # 注入 Hook + 安装常驻中枢服务（打开客户端即出猫，退出即隐藏）
npm run connect -- codex
npm run connect -- claude-code
npm run connect -- cursor
npm run service:install             # 手动安装/重启三层架构常驻服务（Hub + 适配层 + 独立宠物浮层）
npm run pet                         # 可选：单独启动表现层浮层宠物进程（纯 SSE 监听）
npm run demo                        # 单宠全动作演示
npm run demo:multi                  # 多宠同桌编队演示（1->2->3品字型->4田字型）
```

---

## 🧪 测试与原生构建

```bash
npm test          # 运行完整 Monorepo 单元测试套件
npm run build     # 编译原生 macOS Swift 或 Windows WPF 可执行文件
```

GitHub Actions（[.github/workflows/build.yml](.github/workflows/build.yml)）会在 macOS 与 Windows 上自动运行 Node.js 测试并构建双端原生产物。

## 📄 开源协议

MIT
