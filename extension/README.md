# Vesper Drift

在日常 VS Code 的编辑区、侧栏、标签和终端下播放自己选定的动态壁纸。打开配套的 Windows 管理器即可试播《雨歇湖畔》，也可添加自己的 Wallpaper Engine 或媒体库根目录。选中作品，点 **应用到 VS Code**，再用透明度、模糊和毛玻璃调整文字的可读性。

## 首次使用

Windows x64 上的 VS Code Stable 1.148.0 可使用发布包中的 **Connect VS Code.cmd** 接入整窗工作台。它会备份工作台文件、安装适配器和这个扩展。重载窗口后，从管理器右上角查看显示结果。VS Code 可能显示安装完整性提示。**Restore VS Code.cmd** 可以还原官方工作台。

在命令面板搜索 **Vesper Drift**，可以打开独立预览、暂停或恢复本窗口的壁纸、查看背景状态。已保存的配置在管理器退出后仍然有效。旧版 Connection Wallpaper 通过相同的扩展 ID 原位升级。

项目代码采用 MIT 许可证。扩展从用户本机读取已选择的作品，壁纸和预览图的权利归各自权利人。[源码与构建说明](https://github.com/SidereaNoctis/vscode-live-wallpaper)
