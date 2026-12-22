# Monorepo 架构设计：`@agent-pet/agent-state` 通用状态内核 + 消费端解耦

> **状态**：已落地（`v0.3.0`）

## 1. 分层目录结构

```text
agent-pet/
├── packages/
│   ├── agent-state/                   # @agent-pet/agent-state（完全 UI 无关的通用 Agent 状态内核）
│   │   ├── package.json
│   │   └── src/
│   │       ├── types.js               # 9 个标准 Phase + 细分 Activity + Provider 能力声明
│   │       ├── normalizer.js          # AgentStateMachine（防抖、工具分类、高优抢占）
│   │       ├── registry.js            # AgentStateRegistry（多 Agent 注册表、一对多 subscribe、超时兜底）
│   │       ├── hub.js                 # AgentStateHubServer（HTTP + 一对多 SSE /v1/stream）
│   │       ├── client.js              # AgentStateClient（外部插件 3 行代码订阅 SSE 状态流）
│   │       └── providers/
│   │           ├── dsh.js             # DeepSeek Harness Cordis 事件适配器
│   │           ├── hooks.js           # WorkBuddy / Codex / Claude Code / Cursor 通用 Hook 适配器
│   │           └── setup.js           # 本机 Agent 自动扫描 + 幂等注入/卸载
│   └── pet-consumer/                  # @agent-pet/pet-consumer（纯宠物消费端，不感知任何 Agent 原始协议）
│       ├── package.json
│       └── src/
│           ├── mapper.js              # Canonical (phase, activity) -> 宠物动作、文案、品字型编队
│           ├── bridge.js              # macOS (Swift) / Windows (WPF) 原生渲染进程桥接
│           └── index.js               # PetConsumer（支持直连 Registry 或远程订阅 SSE）
├── macos/AgentPet.swift               # macOS 原生工位小猫渲染器
├── windows/AgentPetWin/               # Windows 原生 .NET 8 WPF 工位小猫渲染器
├── src/index.js                       # DeepSeek Harness Bundle 兼容入口（装配 agent-state + pet-consumer）
├── bin/agent-pet.js                   # 统一 CLI（hub / stream / setup / connect / emit / demo / demo-multi）
└── cordis.patch.yml                   # DSH Bundle 清单
```

## 2. 第三方插件如何基于 `@agent-pet/agent-state` 开发

任何下游应用（桌面宠物、系统通知插件、状态栏、硬件灯带、番茄钟）都无需了解底层是 DeepSeek Harness、Codex 还是 WorkBuddy，只需订阅标准 `AgentSnapshot`：

```js
import { AgentStateClient } from '@agent-pet/agent-state';

const client = new AgentStateClient({ port: 47291 });
client.onSnapshot((snapshot) => {
  for (const agent of snapshot.agents) {
    // 只需关注 9 个标准 phase + 可选 activity
    if (agent.phase === 'waiting_user') {
      console.log(`⚠️ ${agent.displayName} 正在等你确认/授权！`);
    }
  }
});
client.connect();
```

或跨语言（Python / Swift / C# / Rust / 浏览器）直接订阅本地 SSE：

```bash
curl -N http://127.0.0.1:47291/v1/stream
```
