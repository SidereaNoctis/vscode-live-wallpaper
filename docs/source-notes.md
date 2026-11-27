# 上游代码对照与复用决策

2026-11-27。以下记录对应实际检查过的仓库提交或发布包。控制、切换和恢复逻辑由本项目实现。播放层选用 WebWallGL 作为 Scene 候选库，素材选择和外观交互由[独立 Electron 应用](electron-gui.md)负责。

## 哪些逻辑值得借鉴

| 来源和许可证 | 在代码里看到什么 | 我们怎样用 |
| --- | --- | --- |
| Wallpaper Studio 1.0.2 · MIT | `out/wallpaperEngine.js` 中的 `resolveWallpaperMediaPath` 能处理项目入口名和实际文件名不同的情况，`readProjectProperties` 从清单整理作者公开的属性。 | 把作品解析与 UI 拆开。对磁盘实际文件做存在性检查，独立呈现作者参数与编辑器外观。作者标注的仓库复查时返回 404，因此这里核对的是微软分发的 VSIX。[市场说明](https://marketplace.visualstudio.com/items?itemName=Alin0907.wallpaper-studio) · [1.0.2 发布包](https://alin0907.gallerycdn.vsassets.io/extensions/alin0907/wallpaper-studio/1.0.2/1794567360787/Microsoft.VisualStudio.Services.VSIXPackage) |
| Wallpaper Studio 1.0.2 · MIT | `out/backgroundSelection.js` 的 `beginBackgroundSelection` 取消前一次加载并验证请求是否仍为当前选择。`out/sceneTransport.js` 的 `createRenderReceipt` 等待渲染结果，有取消和超时处理。 | 每窗口保留一个选图请求，取得真实首帧后经编辑器视图消息确认。插件再把窗口实际状态写回给 GUI。[1.0.2 发布包](https://alin0907.gallerycdn.vsassets.io/extensions/alin0907/wallpaper-studio/1.0.2/1794567360787/Microsoft.VisualStudio.Services.VSIXPackage) |
| Dynamic Wallpaper Renderer 1.0.7 · GPL-2.0-only | `readWallpaperEngineProject` 分开报告清单不可读、格式错误、类型未知和入口缺失。`framePacing.ts` 把渲染帧率和状态轮询分别限速。 | 独立编写来源解析与错误提示。壁纸绘制、配置变更和滑块拖动采用各自的更新频率。借鉴行为和测试场景，项目不引入该插件代码。[清单解析](https://github.com/Summer-DeZ/DynamicWallpaper-Extensions/blob/26645c166c8bb75384a5473eaa1c685e62181e83/src/importers/wallpaperEngine/project.ts#L23) · [帧率与轮询](https://github.com/Summer-DeZ/DynamicWallpaper-Extensions/blob/26645c166c8bb75384a5473eaa1c685e62181e83/runtime-src/framePacing.ts#L3) · [许可证标识](https://github.com/Summer-DeZ/DynamicWallpaper-Extensions/blob/26645c166c8bb75384a5473eaa1c685e62181e83/package.json) |
| GlassIt-VSC 0.2.6 · MIT | Windows 端的 `SetTransparency` 找到属于目标进程的窗口，把一个 Alpha 值应用给整个窗口。 | 可用作“透出桌面”的效果对照。要让低透明度壁纸上方的文字保持原色，Alpha 应由我们的背景层承担。[Windows 实现](https://github.com/hikarin522/GlassIt-VSC/blob/153c8c445b23ea6898121d4e33e63273fdb9e02c/SetTransparency.cs#L12) · [许可证](https://github.com/hikarin522/GlassIt-VSC/blob/153c8c445b23ea6898121d4e33e63273fdb9e02c/LICENSE) |
| Vibrancy Continued 1.6.3 · MIT | `planBackup` 根据当前文件和原有备份决定是否更新备份，`belongsTo` 检查安装记录是否对应这份安装。项目还提供能脱离编辑器运行的恢复脚本。 | 为每个受支持构建单独保留恢复记录，原型覆盖编辑器启动失败的场景。窗口级 Acrylic 会采样后面的其他窗口，我们选用只采样本地壁纸的毛玻璃。[备份决策](https://github.com/illixion/vscode-vibrancy-continued/blob/80375896aa2925f056b78aaedc6a2f7e334210e6/extension/patch-safety.js#L53) · [记录归属](https://github.com/illixion/vscode-vibrancy-continued/blob/80375896aa2925f056b78aaedc6a2f7e334210e6/extension/install-records.js#L58) · [独立恢复脚本](https://github.com/illixion/vscode-vibrancy-continued/blob/80375896aa2925f056b78aaedc6a2f7e334210e6/scripts/restore.ps1) · [许可证](https://github.com/illixion/vscode-vibrancy-continued/blob/80375896aa2925f056b78aaedc6a2f7e334210e6/LICENSE.txt) |
| WebWallGL 3.1.0 · MIT | npm 包实际导出 `bytesSource` 和 `mount`。实例提供 `pause`、`resume`、`setProperties`、`destroy`，允许关闭场景脚本，还能订阅首帧和有级别的诊断。 | 优先把现成场景播放器当库使用。固定版本、本地随包加载，仅传选定的包和清单。默认静音，脚本关闭。复杂场景如有降级，在面板给出原因。发行时随包保留许可证并核对捆绑依赖声明。[npm 发布元数据](https://registry.npmjs.org/webwallgl/3.1.0) · [3.1.0 类型声明](https://cdn.jsdelivr.net/npm/webwallgl@3.1.0/types.d.ts) · [项目许可证](https://github.com/oneincase/webwallgl/blob/28ab4381c806cf40e0577aba47b4520b31b19e57/LICENSE) |

## 两个直接影响设计的边界

**本地文件足以开始播放。** 样本试播时，播放器只收到了场景包字节和作品清单。Electron 因此可以直接从用户添加的素材库选作品，再把本地入口和外观写入配置。预览与编辑器各自拥有播放时钟，作者公开的属性按作品保存，Alpha 与模糊由背景合成层消费。[WebWallGL 包接口](https://cdn.jsdelivr.net/npm/webwallgl@3.1.0/webwallgl.d.ts)

**还原需要验证写入结果。** Wallpaper Studio 发布包里的 `out/uninstall.js` 在 `cleanAppOut` 中累计工作台清理结果，但随后仍遍历备份并调用 `removeBackupFile`。因此恢复失败时仍可能移除备份。我们的测试要故意让中途某个写入失败，再检查原件与修复入口是否都在。测试在独立副本进行。[1.0.2 发布包](https://alin0907.gallerycdn.vsassets.io/extensions/alin0907/wallpaper-studio/1.0.2/1794567360787/Microsoft.VisualStudio.Services.VSIXPackage)

## 拟实现的切换逻辑

下面是我们自己的伪代码，展示请求竞争和资源归属。适配器将 Scene 的首帧事件和 Video 的第一帧可呈现事件统一为同一项等待条件。

```text
收到配置(窗口, 快照):
    保存本窗口最新的期望配置
    如果已停用:
        取消加载、释放实例、恢复主题并确认停用
        返回
    来源 = 快照中的本地作品与素材版本
    如果 来源 等于 正在加载的作品及版本:
        更新候选的期望参数，等待已有的首帧请求
        返回
    如果 来源 等于 当前已显示作品及版本:
        取消其他待处理请求，在当前实例上更新参数并确认当前快照
        返回

    请求 = 窗口.替换待处理请求()          # 取消旧请求，分配新编号
    候选 = 空
    尝试:
        候选 = 创建可绘制的暂存层(来源)
        等待 候选.首帧(请求.取消信号, 截止时间)
        如果 请求 仍是窗口的最新请求:
            使用最新期望外观和属性
            旧实例 = 窗口.同步切换到(候选)
            候选 = 空                   # 所有权移交给窗口
            释放(旧实例)
            确认已显示当前作品和最新配置标识
    捕获错误:
        若请求仍有效，显示失败原因并保留旧画面
    最终:
        释放仍归本次请求所有的候选
        仅当编号仍匹配时清除待处理状态
```

调外观只改合成参数。将可见性、手动暂停和 Alpha 纳入同一播放决策，窗口重新获得焦点时就不会意外解除手动暂停。Electron 显示选定来源、各个编辑器窗口实际应用的配置和最近错误，区分素材缺失、解码失败与编辑器适配器不可用。

## 本机兼容性验证方法

1. 仅读取本机选作样本的 Scene，核对包索引边界、`scene.json` 的对象和项目清单的公开属性。
2. 比对下载的 `webwallgl@3.1.0` 包与 npm 发布元数据的 SHA-512，一次性临时浏览器使用独立用户目录。页面只加载本地播放器和素材，禁止外部连接，设置 `scripts: false`、`volume: 0` 和 `localAssets: "off"`。
3. 使用 `bytesSource` 和 `mount` 等待首帧，记录图层、诊断和暂停状态。对两次浏览器合成截图做同尺寸逐像素比较，只记录统计量。这个方法能验证当前样本在小窗口里产生不同的图像，原生引擎对照与编辑器输入性能留到真实宿主验证。

本次结果和后续通过条件见[产品与技术设计](../DESIGN.md)。
