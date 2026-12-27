# Android CLI for DeepSeek Harness

把官方 Android CLI 的 **Device Hub**、**Compose Preview** 和 **Agent Skills** 接入 DeepSeek Harness（DSH）右侧栏的开源插件。npm 包：[`dsh-android-cli`](https://www.npmjs.com/package/dsh-android-cli)。

> 社区移植项目，非 Google 或 DeepSeek 官方项目。本插件不捆绑 Google 的二进制文件，只调用你本机安装的官方 Android CLI。

## 界面预览

![DSH Desktop 中打开的 Android Compose Preview 总览](docs/images/overview.png)

*总览：DSH Desktop 实际运行画面。为保护隐私，顶部会话标题已用占位条打码，左侧栏的会话与工作区文字已遮挡，中间对话区已模糊；右侧为 Android Compose Preview 正在渲染官方模板生成的 README Demo。*

<p align="center">
  <img src="docs/images/device-hub.png" width="30%" alt="Android Device Hub：已连接的 Android 真机列表">
  <img src="docs/images/device-hub-mirror.png" width="30%" alt="Android Device Hub Mirror：真机屏幕实时投屏">
  <img src="docs/images/compose-preview.png" width="30%" alt="Android Compose Preview：渲染 README Demo 的 MainScreenPreview">
</p>

*从左到右：Device Hub 真机列表、同一台真机的 Mirror 实时投屏、Compose Preview 渲染结果。最后一张图来自官方模板生成的 README Demo 工程；细节截图只保留 DSH 右侧的 Android 面板。*

## 功能

- **Android Device Hub**：在右侧栏列出已连接的 Android 真机与本机 AVD，创建、启动、停止和删除模拟器，并通过 Mirror 实时查看屏幕，用鼠标、键盘和滚轮操作设备。
- **Android Compose Preview**：在右侧栏展示 Jetpack Compose `@Preview` 的渲染结果；预览会话按当前 DSH 对话隔离，不同对话互不串预览。
- **三个 Agent Skills**：注册 `android-cli`、`android-device-hub`、`compose-preview`，让 Agent 知道如何用官方 CLI 管理设备、检查界面和渲染预览。
- **每步运行时上下文**：每次模型调用前注入当前 `sessionId`、解析到的 `android` / `adb` 路径、两个 sidecar 的状态、回环地址与 DSH 代理路径。
- **完整的生命周期管理**：插件加载时自动启动 sidecar；重试、插件卸载或 DSH 进程退出时回收整个 sidecar 进程树。启动失败时面板显示原因、重试按钮、安装/更新提示和 sidecar 输出。
- **融入 DSH 界面**：提供中英文文案；面板随 DSH 明暗模式和主题变量同步样式，并提供右侧栏入口和对话标题栏快捷图标。

## 环境要求

| 项目 | 要求 |
| --- | --- |
| DSH | `^0.4.0-rc.1`，通过 DSH Web 或 DSH Desktop 使用右侧面板。当前 `0.2.0` 已在 `0.4.0-rc.1` 上验证。 |
| 官方 Android CLI | 已安装且支持 `android sidecar run`。需要更新时面板会提示运行 `android update`。 |
| adb | 做设备与 UI 自动化时需要；不参与 sidecar 启动，插件会把找到的路径注入给 Agent。 |
| 浏览器 / WebView | Device Hub 的 Mirror 需要安全上下文和 WebCodecs `VideoDecoder`，建议使用较新的 Chromium 内核；Compose Preview 不依赖 WebCodecs。 |
| Android SDK | 创建或运行 AVD 另需本机 Android SDK 与可用的系统镜像。 |

## 安装与使用

1. **安装官方 Android CLI**：按 [官方指南](https://developer.android.com/tools/agents/android-cli) 安装，确认 `android --version` 可用。即使当前 `PATH` 尚未刷新，插件也会检查安装器的默认目录；装在其它位置时可在插件配置中填写 `cliPath`。
2. **安装并启用插件**：先确认终端里的 `dsh --version` 是 `0.4.0-rc.1` 或更高版本，然后从 npm 安装到目标 profile（将 `web` 换成实际 profile 名，例如 `desktop`）：

   ```bash
   dsh plugin --profile web add dsh-android-cli
   ```

   然后在 DSH 的 **Plugins** 中确认 **Android CLI** 已启用。也可以直接安装 GitHub 源码：`dsh plugin --profile web add github:Muzimi2/dsh-android-cli`；本地开发还可以用 **Plugins → Add plugin** 选择本目录（`项目/dsh-android-cli`）。推荐 npm 安装，便于后续在插件中心更新。
3. **打开面板**：新建或打开一个对话，右侧栏的 Guide 中会出现 **Android Device Hub** 与 **Android Compose Preview** 两个入口；也可以点击对话标题旁的两个 Android 图标一键打开或收起对应面板。Compose Preview 需要活动对话提供的 `sessionId`。
4. **交给 Agent**：直接描述目标即可，例如“列出当前连接的设备并镜像屏幕”或“渲染刚才改动的 Compose 页面预览”。Agent 会从注入的上下文取得路径、端口和会话信息，通常不需要手动指定。

首次启动某个 sidecar 时，官方 CLI 可能会下载或准备 Sidecars pack，期间面板显示“正在准备 Sidecars pack…”，通常稍等即可。若页面刚更新过插件而状态异常，刷新 DSH 页面后重试。

## 配置

Loader row id 为 `android-cli-plugin`，包名为 `dsh-android-cli`。在 DSH 的插件设置中可修改以下配置：

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `autoStart` | `true` | 插件加载时启动 Device Hub 与 Compose Preview 两个 sidecar；设为 `false` 后，首次打开对应面板才启动。 |
| `cliPath` | `''` | 可选的 `android` 可执行文件路径，支持 `~`。非空时优先级最高；路径无效会报错，不会回退到自动查找。 |

插件自带的默认值（[`cordis.patch.yml`](cordis.patch.yml)）：

```yaml
- insert:
    - id: android-cli-plugin
      name: 'dsh-android-cli'
      config:
        autoStart: true
        cliPath: ''
```

### 可执行文件查找规则

- **`android`**：`cliPath`（若填写）→ `PATH` → 安装器默认目录。Windows 默认检查 `%USERPROFILE%\AppData\AndroidCLI\android.exe` 和 `%USERPROFILE%\AppData\Local\AndroidCLI\android.exe`；macOS / Linux 检查 `~/.local/bin/android` 和 `~/.android-cli/bin/android`。每次启动和重试 sidecar 时都会重新解析。
- **`adb`**：`PATH` → `ANDROID_HOME/platform-tools` → `ANDROID_SDK_ROOT/platform-tools` → 各平台默认 Android SDK 目录下的 `platform-tools`。它只影响注入给 Agent 的路径提示，不阻止 sidecar 启动。

## 工作原理

插件不自带投屏器或 Compose 渲染器，而是托管官方 Android CLI 提供的两个本地 sidecar，并把它们接到 DSH 已有的 Web 载体上：

```text
DSH 页面（Web / Desktop）
  └─ 右侧栏 iframe ── 同源代理 /api/plugins/android/<sidecar>/*
                            │
                            ▼
                  dsh-android-cli（Host）
                    ├─ SidecarManager：启动、探测、回收
                    ├─ proxy.js：HTTP / WebSocket 同源转发
                    └─ bridge.js：iframe 内 URL 适配
                            │ spawn `android sidecar run <id>`
                            ▼
                  官方 sidecar（仅监听 127.0.0.1:<临时端口>）

Agent ── Skills + 每步运行时上下文 ──▶ android / adb / sidecar HTTP API
```

- **Sidecar 托管**：`SidecarManager` 为 `device-hub` 和 `compose-preview` 各分配一个 `127.0.0.1` 临时端口，执行 `android sidecar run <id>`，并轮询其 `/api/status`；返回 `status: "ok"` 才会标记为 `ready`。状态快照包含阶段、端口、PID、错误和日志尾部。
- **同源代理与 URL 桥接**：Host 注册 `/api/plugins/android/...` 的 HTTP 路由和 `/api/plugins/android/device-hub/mirror/ws` 的 WebSocket 升级路由。代理向 sidecar 返回的 HTML 注入 `<base>` 与 `/__dsh/bridge.js`；桥接脚本只改写**同源、尚未带前缀**的根绝对 `/api/*` 路径（Compose Preview），以及 `/api/*`、`/mirror/*` 路径（Device Hub），覆盖 `fetch`、`XMLHttpRequest`、`WebSocket` 和媒体元素的 `src`。在 Desktop 的 `dsh-app://` 自定义协议页面里，Device Hub 回退产生的 `ws://127.0.0.1:<port>/mirror/ws` 也会被改写到 DSH Host 代理路径，由主进程完成鉴权。
- **会话隔离**：Compose Preview 的 iframe 地址携带 `conversationId=<sessionId>`。代理把 `conversation` / `conversationId` 查询参数或 `X-Sidecar-Conversation` 请求头统一为上游的 `X-Sidecar-Conversation`；同一请求出现多个不同标识时返回 `400`。Device Hub 是跨会话共享的设备视图。
- **进程回收**：插件卸载或重试时先结束旧 sidecar 的整个进程树（Windows 使用 `taskkill /T`，先优雅后强制；macOS / Linux 终止进程组），并注册 `process` 的 `exit` 钩子做同步兜底，避免残留 Java / CLI 子进程。
- **安全边界**：sidecar 只监听回环地址；所有路由沿用 DSH Web 的鉴权，不新增 CORS 放行。代理会剥离 `cookie`、`authorization`、`origin`、`referer`、`x-forwarded-*` 等头，不把 DSH 侧的浏览器凭据转发给 sidecar；上游响应中的逐跳头与 `set-cookie` 也会被移除。

### Mirror 不是循环截图

Device Hub 的 Mirror 由官方 `device-hub` sidecar 通过持久 WebSocket `/mirror/ws` 推送 H.264 / AVC 视频帧，浏览器用 WebCodecs 解码；鼠标、键盘和滚轮事件经同一连接回传。插件**不运行 `adb exec-out screencap` 循环，也不在 DSH Host 内拼接图片帧**。

AVD 管理和 Compose Preview 渲染同样来自官方 sidecar。设备脚本自动化仍通过 `android layout`、`android screen` 和 `adb` 完成。

## Agent 集成

### 内置 Skills

| Skill | 用途 |
| --- | --- |
| `android-cli` | 使用官方 `android` CLI：创建项目、构建与运行应用、管理设备和模拟器、管理 SDK 组件、查询官方文档与技能。附带 `references/interact.md` 与 `references/journeys.md`。 |
| `android-device-hub` | 操作 Device Hub sidecar：查看设备、管理 AVD、镜像与控制设备，以及用 `android layout`、`android screen`、`adb` 检查屏幕与输入。 |
| `compose-preview` | 用 `android preview render` 渲染 Compose `@Preview` 并在面板中展示；修改代码后重新渲染以检查结果。 |

三个 Skill 从插件包内的 `skills/<name>/SKILL.md` 读取，按需向 Agent 提供正文，并以各自目录作为 `references/` 的资源基准。

### 每步运行时上下文

`lib/skills.js` 通过 `systemPrompt.context` 在每个模型步骤生成一段动态上下文（不是固定的 system prompt 段落）：

- 当前 DSH `sessionId`；
- `android` 的解析路径及来源（`config` / `path` / `installer-fallback`），未找到时附安装地址与 `cliPath` 提示；
- `adb` 的解析路径及来源（`path` / `sdk-fallback`），未找到时给出查找建议；
- 两个 sidecar 的当前状态、回环地址和 DSH 代理前缀；失败时带错误码；
- DSH Web origin（如可获得）；
- Compose Preview HTTP API 的使用提示：直接访问 sidecar 的 `/api/session`、`/api/render`、`/api/state` 时必须发送 `X-Sidecar-Conversation: <sessionId>`，并且不要通过 Antigravity / Jetski 日志猜端口。

因为上下文按步骤读取最新状态快照，sidecar 重试后端口变化无需重开对话。

## 路由与 HTTP 接口

`<id>` 为 `device-hub` 或 `compose-preview`。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/api/plugins/android/status` | 插件状态：CLI 查找结果与两个 sidecar 的快照。 |
| `POST` | `/api/plugins/android/sidecars/<id>/ensure` | 按需启动：仅对 `idle` / `stopped` 的 sidecar 执行启动；运行中或已失败时不做任何事。返回 `202` 和当前快照。 |
| `POST` | `/api/plugins/android/sidecars/<id>/retry` | 停止现有进程树、清空错误并重新启动。返回 `202` 和当前快照。 |
| `*` | `/api/plugins/android/device-hub/*` | Device Hub 页面、静态资源与 API 的同源代理。未就绪时 HTML 请求返回带状态页的 `503`，其它请求返回 JSON `503`。 |
| `WebSocket` | `/api/plugins/android/device-hub/mirror/ws` | Mirror 的 WebSocket 隧道，转发到 sidecar 的 `/mirror/ws`。 |
| `*` | `/api/plugins/android/compose-preview/*` | Compose Preview 面板与 API 的同源代理，并处理会话头转换。 |
| `GET` / `HEAD` | `/api/plugins/android/<id>/__dsh/bridge.js` | 注入 sidecar 页面的 URL 适配脚本（供代理页面内部使用）。 |

浏览器经 DSH 代理访问 Compose Preview 时，可以用 `?conversation=<sessionId>` 或 `?conversationId=<sessionId>` 传递会话；代理会发送给上游 `X-Sidecar-Conversation`。Agent 直接访问 sidecar 的回环地址时，应自行携带该请求头。

## 常见问题

| 现象 | 处理 |
| --- | --- |
| 面板提示“未检测到 Android CLI” | 安装官方 Android CLI 后点击 **重试**；装在非默认位置时设置 `cliPath`。 |
| 面板提示“Android CLI 需要更新” | 当前 CLI 不支持 `sidecar run`，运行 `android update` 后点击 **重试**。 |
| 面板提示“配置的 Android CLI 路径无效” | 修正或清空 `cliPath`，然后重试。 |
| 面板提示“投屏需要安全上下文” | 通过 `http://localhost`、`http://127.0.0.1` 或 HTTPS 打开 DSH。 |
| 面板提示“WebCodecs 不可用” | 换用较新的 Chromium 内核浏览器。 |
| 面板提示“没有活动会话” | 从活动的 DSH 对话中打开 Compose Preview；该面板需要 `sessionId`。 |
| 长时间停在“正在准备 Sidecars pack…” | 官方 CLI 首次下载或解压 sidecars pack 可能耗时几分钟；展开“Sidecar 输出”查看进度。 |
| Agent 报告找不到 adb | 确认已安装 platform-tools，且 `adb` 在 `PATH` 中，或已设置 `ANDROID_HOME` / `ANDROID_SDK_ROOT`。 |

## 限制与说明

- 需要支持 `sidecar run` 的 Android CLI 版本；不支持时面板会引导运行 `android update`。
- 首次启动 sidecar 需要从官方渠道获取 Sidecars pack（需要网络）；插件本身不打包这些二进制文件。
- 没有可用的 Android SDK 系统镜像时，AVD 列表为空且无法创建新的模拟器；不影响真机列表与 Mirror。
- Device Hub 是跨会话共享的设备视图；Compose Preview 的预览会话状态按 DSH `sessionId` 隔离，并且只能在活动对话中打开。
- Antigravity 专属的宿主协议（例如把预览评论写回 Antigravity 对话）不在 DSH 移植范围内；预览、渲染、状态与主题同步是核心适配目标。
- 本插件与基于 adb 循环截图的 `@zseven-w/dsh-android` 是不同实现，可以并存；后者提供的 Android 工具与 `android-ui-automation` Skill 不会被本插件注册或覆盖。

## 项目结构

```text
dsh-android-cli/
├─ index.js              # Host 入口：配置、SidecarManager、路由、Skills 与上下文挂载
├─ client.js             # DSH 客户端：右侧栏标签、Guide 入口、标题栏按钮、iframe 壳、状态与主题同步
├─ assets/
│  └─ bridge.js          # 注入 sidecar 页面的同源 URL 适配脚本
├─ lib/
│  ├─ cli.js             # android / adb 路径解析
│  ├─ proxy.js           # HTTP / WebSocket 同源代理、HTML 注入与会话头转换
│  ├─ sidecars.js        # 两个 sidecar 的启动、就绪探测、日志、状态与进程树回收
│  └─ skills.js          # 读取并注册三个 Skill；生成每步运行时上下文
├─ skills/               # Android CLI 官方技能的 DSH 适配版
├─ locale/               # 插件元数据的中英文文案
├─ docs/images/          # README 截图
├─ test/                 # Node.js 冒烟测试
├─ cordis.patch.yml      # bundle 补丁，插入 android-cli-plugin 配置行
├─ package.json
├─ THIRD_PARTY_NOTICES.md
└─ LICENSE
```

## 测试

项目是纯 ESM JavaScript，无构建步骤。安装依赖后运行：

```bash
pnpm test
# 或 npm test
```

测试会依次执行：

| 脚本 | 覆盖内容 | 依赖 |
| --- | --- | --- |
| `test/smoke-proxy.mjs` | 状态、HTML 注入、桥接脚本、会话头转换与冲突保护、`ensure`、WebSocket 隧道 | 仅 Node.js |
| `test/smoke-bridge.mjs` | 前缀挂载、根绝对 API / WS 改写、Desktop 自定义协议回退 | 仅 Node.js |
| `test/smoke-sidecars.mjs` | 真实启动官方 `device-hub` 与 `compose-preview`、探测 `/api/status`、`dispose` 回收 | 已安装可用的 Android CLI |

## 社区收录

本项目授权 [DSH Plugin](https://dsh-plugin.org/) 收录本仓库，并在该站展示插件信息。

## 许可与来源

- 插件代码以 Apache-2.0 许可发布，见 [`LICENSE`](LICENSE)。
- `skills/` 下三个 Agent Skill 改编自 Google 官方的 Apache-2.0 `android-cli-plugin`（其 `plugin.json` 标注版本 `1.0.16625370`），保留原始指令并补充 DSH 路径、sidecar 发现与会话头说明，详见 [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)。
- 官方 Android CLI、sidecar 与 Sidecars pack 不随本插件分发，由用户自行安装；相关项目与链接：
  - <https://developer.android.com/tools/agents/android-cli>
  - <https://goo.gle/android-cli>

本项目为社区移植，与 Google 或 DeepSeek 不存在隶属、合作或背书关系。
