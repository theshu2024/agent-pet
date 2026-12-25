# agent-pet 🐱💻

[English](./README.md) | 简体中文

一个高性能、跨平台（**macOS + Windows**）的 **四层解耦 Monorepo** 项目：
1. **`@agent-pet/agent-state`**（`packages/agent-state`）—— **纯状态转换库**：零 I/O、零网络、纯内存的通用状态适配器（9 个标准阶段 + 细粒度活动 + 带心跳租约的多 Agent 注册表）。
2. **`@agent-pet/agent-bus`**（`packages/agent-bus`）—— **轻量本地消息总线**：唯一常驻本地 HTTP + 一对多 SSE 总线（`127.0.0.1:47291`），统一调用 `agent-state` 算出权威状态并向多个并发消费者扇出 `/v1/stream`（及原始流 `/v1/raw-stream`）。
3. **`@agent-pet/agent-collector`**（`packages/agent-collector`）—— **信号采集层**：抹平不同 Agent 的采集方式差异（DeepSeek Harness Cordis 插件、WorkBuddy / Codex / Claude Code / Cursor Hooks 与一键接入、GUI 客户端启停监听）以及常驻 `service` 编排。
4. **`@agent-pet/pet-consumer`**（`packages/pet-consumer`）—— **表现消费层**：众多并发消费者之一，通过 Bus SSE 订阅标准快照并驱动原生 **macOS Swift（`AppKit + SwiftUI`）** / **Windows `.NET 8 WPF`** 浮层宠物进程（无在线 Agent 时自动隐藏，0% CPU 待机）。

---

## 🏗️ 四层解耦 Monorepo 架构

```text
                       ┌──────────────────────────────────────────┐
                       │ packages/agent-state（纯状态转换库·无I/O）│
                       │ • 零网络、零端口、纯内存                   │
                       │ • CASM v1 + 状态机 + 租约注册表            │
                       └────────────────────▲─────────────────────┘
                                            │（作为纯库被调用）
[DeepSeek Harness | WorkBuddy | Codex | 豆包工作 | Claude Code | Cursor]
        │                               ┌───┴────────────────────────────┐
        ▼                               │ packages/agent-bus（本地总线）   │
┌─────────────────────────────┐  POST   │ • 唯一常驻端口 (127.0.0.1:47291) │
│ packages/agent-collector     │ ──────▶ │ • 调 state 算唯一权威快照       │
│ • dsh / hooks / lifecycle   │         │ • SSE /v1/stream + /raw-stream  │
└─────────────────────────────┘         └───┬──────────────┬─────────────┘
                                            │ SSE          │ SSE
                                            ▼              ▼
                               packages/pet-consumer    其他并发消费者
                              （独立工位小猫消费层）     （菜单栏/通知/硬件屏）
                                        │
                                        ▼
                             原生 Pet 进程 (Swift / WPF)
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
npm run connect -- doubao-work      # 打包官方豆包工作个人插件（dist/agent-pet-doubao.zip，零 Token Hooks）+ 开启启停监听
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
