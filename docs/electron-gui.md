# Electron 壁纸管理器

用户在桌面应用里连接 Wallpaper Engine 或媒体库的根目录。应用发现本地作品、视频和封面，在整窗工作台缩略预览里试播和调参。编辑器独立读取用户已应用的选项。

## 主窗口

主窗口可调整大小。宽窗口采用三栏布局，库和属性栏各约 240–280 个逻辑像素，其余空间留给动态预览。窗口变窄时，属性栏收为“外观”抽屉，底部应用按钮始终可见。

| 左侧 · 素材库 | 中央 · 试播 | 右侧 · 外观 |
| --- | --- | --- |
| 添加库目录　搜索 | 所选作品名称　Scene / 视频 | 壁纸强度　［滑块］　20% |
| 全部 / 场景 / 视频 | 原画与整窗模拟预览，可检查侧栏、代码和终端的对比度 | 背景模糊　［滑块］　0–100%，步长 1% |
| 缩略图、名称、类型 | 播放 / 暂停，原画 / 整窗预览 | 毛玻璃开关 |
| 已应用作品带有标记 | 整窗预览随调节更新 | 作品参数（例如作者开放的颜色） |

底部显示保存状态、“应用到 VS Code”和“停用背景”。右上角显示窗口回执。添加库时使用系统目录选择器。库目录列表可刷新或断开某个根目录。列表引用原路径。[Electron 文件选择器](https://www.electronjs.org/docs/latest/api/dialog#dialogshowopendialogwindow-options)

### 日常操作

1. **首次使用。** 选一次 Wallpaper Engine 安装根目录，管理器会读取本机项目和 Steam 库清单中已下载的 Workshop 素材。也可直接添加自有媒体库。目录变化触发自动重扫，重新打开时也会刷新。
2. **挑选作品。** 在库里点 B 时，中部和属性栏编辑的是 B 的草稿。VS Code 继续显示已应用的 A。点“应用到 VS Code”一次提交 B 和它的外观。点回 A 时可继续调整 A，浏览过的草稿不覆盖已生效配置。
3. **调已应用的作品。** 滑块支持拖动、方向键和数值输入。GUI 按屏幕刷新更新预览，对当前生效作品最多约每 120 ms 提交一次中间值，松手、数值确认或正常退出时立即提交最终值。毛玻璃开关立即提交。插件在现有播放器上更新效果。
4. **辨认结果。** 底栏显示配置保存结果。右上角汇总活跃窗口的真实回执；点击可查看每个窗口的状态和原因。
5. **收起或退出。** 暂停预览只控制 GUI。最小化时停止预览绘制，关闭主窗口后结束应用进程。插件保留自己的播放器。停用背景是单独操作，编辑器恢复主题底色，选图和参数保留。

键盘首版支持 `Ctrl+F` 搜索、方向键选作品、`Ctrl+Enter` 应用。范围控件显示单位和当前数值，放大系统字体时属性栏允许单独滚动。

## Electron 技术分工

| 部分 | 职责 |
| --- | --- |
| **主进程 · Electron + TypeScript** | 使用 `BrowserWindow` 和单实例锁。管理系统文件选择器、素材索引和配置文件，汇总 VS Code 窗口结果。第二次启动聚焦已有窗口。 |
| **preload · contextBridge** | 提供选库目录、刷新、断开库、读取状态、提交配置和订阅状态等接口。主进程验证参数，文件访问保持在选择的素材范围内。 |
| **渲染进程 · React + TypeScript + Vite** | 实现库、预览、属性检查器、键盘操作和未提交草稿。使用隔离上下文和沙箱，Node 集成关闭。GUI 内部使用 Electron IPC 与主进程通信。 |
| **预览播放器** | Scene 使用随应用打包的 WebWallGL，Video 使用静音循环的视频元素。主进程按库条目标识提供受限的本地素材 URI。视频支持分段读取，Scene 的包只在换作品时读取。 |
| **VS Code 插件** | 单独打包为 VSIX。直接读取持久配置和本地素材，和编辑器适配器协商能力。GUI 与插件可各自运行，无需启动另一端或维持常驻服务。 |

Electron 内部的 `ipcRenderer` 和 `ipcMain` 属于同一应用。跨到 VS Code 的边界采用下述文件协议。两端分别构建和解析数据，版本兼容由 `schemaVersion` 决定。[Electron 进程模型](https://www.electronjs.org/docs/latest/tutorial/process-model) · [IPC](https://www.electronjs.org/docs/latest/tutorial/ipc) · [上下文隔离](https://www.electronjs.org/docs/latest/tutorial/context-isolation) · [本地资源协议](https://www.electronjs.org/docs/latest/api/protocol) · [单实例锁](https://www.electronjs.org/docs/latest/api/app#apprequestsingleinstancelockadditionaldata)

## 应用与插件之间的协议

首版采用当前 Windows 用户的本地目录 `%LOCALAPPDATA%\ConnectionWallpaper\`。GUI 开发版和测试使用单独的临时目录。以下职责按文件区分。

| 文件 | 写入方 | 读取方及用途 |
| --- | --- | --- |
| `library.json` | Electron | 保存素材库和草稿。`blurControl: "percent"` 表示旧版的毛玻璃最低模糊已折算到实际半径。插件也能独立读取一份没有素材库的配置。 |
| `profile.json` | Electron 主进程 | 插件读取的一份完整期望配置。作品路径和效果一并提交，足以离线恢复播放。 |
| `themes/index.json` | Electron 主进程 | 按作品名查找壁纸 ID、媒体、封面和专属文字主题文件。 |
| `themes/<id>.json` | 用户、管理器或本机 Agent | 使用同目录的 JSON Schema 校验。扩展按窗口正在显示的素材读取，管理器只在用户保存主题时写入设计。 |
| `sessions/<instanceId>.json` | 对应的 VS Code 窗口 | GUI 查看窗口状态、看到的配置标识、实际应用的配置标识和简短错误。正常退出移除，异常退出依心跳过期，例如 15 秒更新、45 秒失效。 |

每个窗口启动时生成独立的 `instanceId`。会话文件带 `schemaVersion`、`instanceId`、UTC 时间 `lastSeen`、`seenChangeId`、`appliedChangeId` 和 `status`。两项配置标识允许为 `null`。状态取 `waiting`、`loading`、`shown`、`paused`、`disabled`、`unsupported` 或 `error`，需要说明时附 `reason`。窗口原子替换自己的会话文件。GUI 分别显示当前配置和实际显示结果。

以下是已应用一个 Scene 的配置示例。这里的路径仅用于说明字段。完整约束见 [JSON Schema](../protocol/profile-v1.schema.json)。

```json
{
  "schemaVersion": 1,
  "changeId": "47cc78d4-10d3-41d6-b0f5-1ac5dc624938",
  "enabled": true,
  "source": {
    "kind": "scene",
    "root": "D:\\Wallpapers\\Evening",
    "entry": "scene.pkg",
    "properties": { "tint": "0.70 0.82 1.00" }
  },
  "appearance": { "alpha": 0.2, "blurPx": 0, "frosted": false },
  "playback": { "maxFps": 30, "pauseWhenUnfocused": true }
}
```

- **写入。** GUI 主进程是 `profile.json` 的唯一写者，按操作顺序串行发布。每次生成新的 `changeId`，先校验并写同目录临时文件，关闭后以重命名整体替换。占用导致替换失败时短暂重试，保留上一份有效文件并向用户报告。首次还没有作品时允许 `enabled: false`、`source: null`。
- **读取。** 插件先确保目录存在，订阅父目录变更后读取一次完整快照。原子替换可能产生多个通知或没有文件名，插件合并通知并重读。窗口重新获得焦点时也对账。监听器失效时重新建立并补读。两端分别校验协议版本、字段类型及范围。播放前还要解析真实路径，确认相对入口位于所选根目录并且素材存在。[Node 文件监听语义](https://nodejs.org/api/fs.html#caveats)
- **播放。** 外观更新与选图有各自的状态。加载 B 时继续拖 B 的 Alpha，沿用正在加载的实例并在提交首帧时使用最新外观。若改选 C 或停用，取消 B，并忽略迟到的回执。窗口手动暂停优先于自动恢复。开启状态下的 0% 强度暂停绘制。
- **回执。** 窗口只在收到整窗播放器首帧、完成参数调整或停用后确认对应 `changeId`。GUI 分别显示落盘结果和已确认的窗口数。标准官方版使用独立预览标签时仍报告整窗适配器不可用。
- **故障。** 缺少文件时从原主题开始。损坏、协议版本过高或素材缺失时，运行中的插件保留最后成功画面并反馈原因，冷启动回到主题底色。插件不改写 GUI 的配置。用户可以在 GUI 重新定位作品或保存有效配置。

## 交互验收

| 场景 | 应观察到的结果 |
| --- | --- |
| 两端分别启动和退出 | 仅启动 GUI 可完成添加、预览和保存。GUI 完全退出后启动 VS Code，插件按已存配置加载素材。 |
| 切换桌面壁纸或关掉 Wallpaper Engine | GUI 的选中作品、`profile.json` 和编辑器画面来源保持原选择。 |
| 两个窗口正在显示 A，在 GUI 试 B | 点击 B 只改变预览。应用 B 后，最近获得焦点的日常窗口显示 B，另一个窗口继续显示 A。两者分别回报状态。 |
| 快速调 Alpha 后关闭 GUI | 正常关闭完成最后一次写入。再次打开 GUI 和 VS Code 都恢复最终数值，粒子动画在调参过程中沿用原实例。 |
| 适配器不支持当前 VS Code | GUI 可独立完成预览和保存，对应窗口返回“不支持此编辑器版本”。 |

**本机验证。** 实际 Electron 已通过安装目录发现、封面索引、Scene 试播、强度、模糊、毛玻璃与保存测试。在 1.148.0 独立适配工作台验证了首帧、窗口各区域的截图差异、分栏、热调参、暂停和恢复。原版 VS Code 的独立预览标签与兼容回执也已分别验证。
