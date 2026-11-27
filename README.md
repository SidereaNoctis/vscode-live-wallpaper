# Vesper Drift

把一张动态壁纸铺在整个 VS Code 窗口下方。代码区、分栏、标签、两侧栏和集成终端共用同一幅画面。在独立的 Windows 管理器中选图、调透明度和模糊，桌面壁纸可以另选。

首次打开管理器即可试播内置动态壁纸《雨歇湖畔》。点击 **应用到 VS Code** 后，编辑器才会切换背景。也可以添加本机 Wallpaper Engine 或媒体库的根目录，自动发现自己的作品和封面。

## 第一次接入日常 VS Code

整窗适配支持 **Windows x64 的 VS Code Stable 1.148.0**，安装时会核对具体构建和两个工作台文件的 SHA-256。已在旧版 Connection Wallpaper 中接入这份安装的用户，可以用相同入口升级扩展。扩展 ID、素材库和外观设置沿用旧版。

1. 从源码开始请先完成下方的「构建」步骤，再把整个 `release/` 复制到源码树以外的日常使用目录。以下步骤均在这份副本中进行。
2. 双击发布目录中的 **Connect VS Code.cmd**。它会备份工作台原件、启用整窗适配，并把配套 VSIX 安装到日常 VS Code。改动工作台后，VS Code 可能显示安装完整性提示。
3. 在原窗口按 `Ctrl+Shift+P`，执行 **Developer: Reload Window**。若管理器仍提示窗口尚未载入适配，保存工作，完全退出日常 VS Code，再从原来的快捷方式打开。
4. 打开 `Vesper Drift-win32-x64/Vesper Drift.exe`。便携版需要保留 EXE 旁的文件。如果旧版管理器正在运行，先正常关闭旧窗口，再打开新版。

安装在自定义位置时，可将日常使用的 `Code.exe` 拖到 **Connect VS Code.cmd** 上。其他 VS Code 构建可单独安装 VSIX，在命令面板使用 **Vesper Drift: 打开壁纸预览**。整窗背景依赖与构建匹配的适配器。[VS Code 扩展能力](https://code.visualstudio.com/api/extension-capabilities/overview#no-dom-access)

## 选图和换图

1. 选择内置的《雨歇湖畔》，或点 **添加库目录**，选择 Wallpaper Engine 安装目录、Steam 库、Workshop 的 `431960` 目录或自建媒体库。管理器会自动读取作品及预览图，也会扫描后续新增的作品。
2. 点击作品封面试播。背景模糊按 **0–100%** 调节，每 1% 对应 0.1 px，50% 对应 5 px，最高 10 px。从 0% 开启毛玻璃时会选用 80% 的预设，仍可自行调低。壁纸强度（Alpha）和部分 Scene 作者开放的参数可分别调整。
3. 点 **应用到 VS Code**。若同时打开了多个日常窗口，先点一下目标编辑器，再切回管理器应用。右上角出现 **1 个窗口已应用** 表示该窗口已确认收到这一版壁纸的首帧。

已应用作品的参数会实时更新。默认开启「编辑器失焦时暂停」，因此在管理器里看到「已暂停」也可能表示壁纸已成功显示。切回编辑器即可继续播放。管理器关闭后，编辑器仍可独立播放。

| 素材 | 支持情况 |
| --- | --- |
| 本地视频 | 静音循环播放，解码能力取决于宿主。可用自己的 MP4 或 WebM 视频试播。 |
| Wallpaper Engine Scene | 通过 WebWallGL 读取本地 `scene.pkg`。不同作品的粒子和特效兼容性会有差异。 |
| Web、Application | 可在库中查看封面和作品信息。 |

## 给一张壁纸配文字主题

选中作品，点预览工作区右上方的 **文字主题**，开启 **启用专属主题**。左侧代码样张直接叠在所选壁纸上，右侧分为 **字体**、**配色** 和 **JSON** 三页。可以从「湖上薄暮」「琥珀灯火」「晴昼墨色」任选一组配色，再单独微调。

| 分组 | 可调整的内容 |
| --- | --- |
| 字体 → 代码编辑器 | 等宽字体及备用字体、字号 8–48 px、字重 100–900、行高 8–96 px |
| 字体 → 工作台界面 | 资源管理器、菜单、文件标签和状态栏的字体族及字重。点击「加粗」设置为 700 |
| 编辑器 | 正文、行号、光标、选区。选区以约三分之一的不透明度显示 |
| 语法高亮 | 注释、关键字、字符串、数值、函数及方法、类型 |

点 **保存主题**。正在显示这张壁纸的窗口会同步更新，其他作品可以各自配色。字体留空或点击颜色右侧的还原按钮会继承原值。关闭专属主题并保存可以保留设计，停用背景会恢复编辑器原样。使用 **0.2.1** 的工作台字体时，从新版发布目录运行一次 **Connect VS Code.cmd** 并重载 VS Code 窗口。

正文和语法配色作用于代码编辑器。管理器的样张用于选色，各语言实际的高亮范围由 VS Code 的语法和语言扩展提供，显式的细粒度规则仍按 VS Code 的优先级生效。[VS Code 主题设置](https://code.visualstudio.com/docs/configure/themes#_customizing-a-color-theme)

### 用 Codex 或 AGY 编辑

在 **文字主题 → JSON → 复制路径** 取得当前作品的配置文件。也可以先读取配置目录中的 `themes/index.json`，按标题找到作品。索引记录 `id`、媒体与封面的本机路径，以及相对于 `themes/` 的 `themeFile`。日常配置目录为 `%LOCALAPPDATA%\ConnectionWallpaper`，源码开发环境为 `%LOCALAPPDATA%\VesperDrift-Dev`，显式指定的 `CONNECTION_WALLPAPER_HOME` 优先。

可以把复制的路径和下面这句要求一起交给 Agent。

> 参考这张壁纸的封面，把注释调亮一些，字符串改为低饱和度绿色，保留我设过的字体和其他颜色。

人和 Agent 编辑同一份 UTF-8 JSON。`font` 控制代码文字，`workbench` 控制工作台界面文字。将示例中的 `wallpaperId` 替换为索引里的实际 ID，保存至对应的 `themeFile`。首次使用可以直接创建该文件。在线窗口的 `sessions/<窗口ID>.json` 会在应用成功后记录 `appliedTextTheme.wallpaperId` 和文件内容的 SHA-256 修订值 `revision`。[主题 Schema](protocol/text-theme-v1.schema.json)

```json
{
  "$schema": "./text-theme-v1.schema.json",
  "version": 1,
  "wallpaperId": "0123456789abcdef01234567",
  "enabled": true,
  "font": { "size": 16 },
  "workbench": { "family": "Segoe UI, Microsoft YaHei UI, sans-serif", "weight": 700 },
  "colors": { "comment": "#ACBEB0", "string": "#B3D6AC" }
}
```

修改前读取最新文件，只更新需要的字段，然后保存。管理器关闭时，扩展仍会读取当前壁纸的修改。JSON 暂时无效时，已运行的窗口会沿用该壁纸上一次有效的主题，可在管理器或扩展的背景状态中查看原因。删除单个配置文件即可恢复继承。

## 停用与恢复

临时关闭壁纸，在管理器中点 **停用背景**。要还原官方工作台文件，运行发布目录中的 **Restore VS Code.cmd**，然后重载或重开 VS Code。工具会按备份逐项校验还原结果。扩展可在 VS Code 的扩展列表里单独卸载。

VS Code 更新后，新构建需要对应版本的适配器。库目录、草稿、窗口回执和原件备份保存在 `%LOCALAPPDATA%\ConnectionWallpaper\`。

## 构建

在 Windows x64、Node.js 24.22 和 npm 环境中，从仓库根目录运行以下命令。

```powershell
npm.cmd ci
npm.cmd run check
npm.cmd test
npm.cmd run release
```

`release/` 中的 `Vesper Drift-win32-x64/` 是便携管理器，`vesper-drift-<版本>.vsix` 是扩展，`daily-adapter/` 和两个 CMD 脚本用于接入与还原。用作日常程序时，先把完整发布目录复制到源码树以外，再从该位置启动。

运行 `npm.cmd start`、在源码树的 `release/` 中双击 EXE，或启动 VS Code 扩展开发宿主时，默认使用 `%LOCALAPPDATA%\VesperDrift-Dev`。移出源码树的便携版和日常安装的扩展使用 `%LOCALAPPDATA%\ConnectionWallpaper`。测试可以用 `CONNECTION_WALLPAPER_HOME` 覆盖配置目录。自动化测试按需在临时目录生成几何测试图案。

## 许可证与壁纸素材

项目代码采用 MIT 许可证。第三方依赖遵循各自的许可证，构建产物附有相应声明。使用者添加的壁纸和创意工坊作品从本机加载，权利归各自权利人。请将个人素材库和配置保存在本机。[MIT 许可证](LICENSE)

《雨歇湖畔》的成片、封面和作品清单随管理器分发。[壁纸来源](assets/wallpapers/lakeside-after-rain/ORIGIN.md)

仓库跟踪运行、构建、测试和使用本项目所需的文件。交接记录、制作草稿、临时输出和个人配置留在本机，新增这类文件时同步更新 `.gitignore`。

[产品与技术设计](DESIGN.md) · [素材库与窗口协议](docs/electron-gui.md) · [上游调研](docs/source-notes.md) · [图标来源与生成提示词](assets/brand/ORIGIN.md)
