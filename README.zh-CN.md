# agent-pet 🐱💻

[English](./README.md) | 简体中文

一个高性能、跨平台（**macOS + Windows**）的 **四层解耦 Monorepo** 项目，为 **DeepSeek Harness（`● DS`）**、**WorkBuddy（`● WB`）** 与 **豆包工作（`● 豆包`）** 提供原生 60fps 的**工位小猫**桌面伴侣体验。

<p align="center">
  <img src="./docs/assets/pets-showcase.png" alt="agent-pet 工位小猫家族展示" width="100%" />
</p>

---

## 🏗️ 四层解耦架构

<p align="center">
  <img src="./docs/assets/architecture.png" alt="agent-pet 四层解耦架构图" width="100%" />
</p>

1. **`@agent-pet/agent-state`**（`packages/agent-state`）—— **纯状态转换库**：零 I/O、零网络、纯内存的通用状态适配器（9 个标准阶段 + 细粒度活动 + 带心跳租约的多 Agent 注册表）。
2. **`@agent-pet/agent-bus`**（`packages/agent-bus`）—— **轻量本地消息总线**：唯一常驻本地 HTTP + 一对多 SSE 总线（`127.0.0.1:47291`），统一调用 `agent-state` 算出权威状态并向多个并发消费者扇出 `/v1/stream`（及原始流 `/v1/raw-stream`）。
3. **`@agent-pet/agent-collector`**（`packages/agent-collector`）—— **信号采集层**：抹平各 Agent 接入方式差异（DeepSeek Harness Cordis 插件、WorkBuddy 本地 Hooks、豆包工作官方个人插件 `plugins/doubao-work/`、GUI 客户端启停监听）以及常驻 `service` 编排。
4. **`@agent-pet/pet-consumer`**（`packages/pet-consumer`）—— **表现消费层**：众多并发消费者之一，通过 Bus SSE 订阅标准快照并驱动原生 **macOS Swift（`AppKit + SwiftUI`）** / **Windows `.NET 8 WPF`** 浮层宠物进程（无在线 Agent 时自动隐藏，**0% CPU** 待机）。

完整架构设计说明可参考 [docs/plans/monorepo-agent-state-architecture.md](docs/plans/monorepo-agent-state-architecture.md)。

---

## ✨ 亮点特性

- **三只专属工位小猫**：
  - **DeepSeek Harness（`● DS`）** — 奶橘猫
  - **WorkBuddy 腾讯（`● WB`）** — 银渐层蓝猫
  - **豆包工作（`● 豆包`）** — 布丁布偶猫
- **无感自动显隐**：打开任意已接入的客户端约 1 秒内自动现身；`Cmd+Q` 退出客户端即自动收起隐藏（待机 0% CPU）。
- **多宠同桌统一编队**：多个并发运行的 Agent 小猫会聚在同一块缝线工作室地毯上，自动平滑缩放成协调阵型（2 只并排、3 只**品字型**且处于 `waiting_user` 等待授权的小猫自动置顶居中）。
- **专属等待授权动作（`waiting_user`）**：每当 Agent 等待你确认权限时，小猫高举双爪挥舞并露出星星眼与暖色波纹提醒。

---

## 🚀 快速开始

### 1. 接入 DeepSeek Harness（`● DS`）

```bash
# 安装到 DeepSeek Harness 桌面客户端（支持 GitHub 或本地路径）
dsh plugin --profile desktop add github:theshu2024/agent-pet

# 或使用本地路径开发调试
dsh plugin --profile desktop add file:/path/to/agent-pet
```

### 2. 接入 WorkBuddy（`● WB`）

```bash
# 一键注入本地 Hooks（自动生成 .bak 备份）+ 安装启动常驻服务
npm run connect -- workbuddy
```

重启一次 WorkBuddy 即可生效——以后打开 WorkBuddy 自动出现 `● WB`，`Cmd+Q` 退出自动隐藏。

### 3. 接入豆包工作（`● 豆包`）

```bash
# 开启豆包工作启停监听 + 一键打包官方个人插件 ZIP
npm run connect -- doubao-work
```

随后将生成的 `dist/agent-pet-doubao.zip` 上传至豆包工作，即可开启零 Token 的异步本地 Hooks 实时同步（二选一）：
- **客户端上传**：打开豆包工作 → `插件 → + 添加 → 上传插件` → 选择 `dist/agent-pet-doubao.zip`
- **CLI 上传**：`cd plugins/doubao-work && dbx upload --source personal`

---

## 🔌 常用 CLI 命令

```bash
npm run setup                  # 扫描本机已安装的 Agent 与接入状态
npm run service:install        # 手动安装/重启 macOS LaunchAgent（Bus + Collector + Pet）
npm run stream                 # 在终端实时订阅标准 SSE 状态流
npm run demo                   # 单宠全动作演示
npm run demo:multi             # 多宠同桌编队演示（DS -> DS+WB -> DS+WB+豆包 品字型）
npm run pack:doubao            # 重新打包豆包工作官方个人插件 ZIP
```

---

## 🧪 测试与原生构建

```bash
npm run typecheck  # 全量 4 包严格 TypeScript 类型检查
npm test           # 运行完整 Monorepo 单元测试套件
npm run build      # 编译原生 macOS Swift 或 Windows WPF 可执行文件
```

GitHub Actions（[.github/workflows/build.yml](.github/workflows/build.yml)）会在 macOS 与 Windows 上自动运行 Node.js 测试并构建双端原生产物。

## 📄 开源协议

MIT
