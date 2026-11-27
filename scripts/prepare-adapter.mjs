import path from "node:path";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
export async function prepareAdapter(checkout) {
  const base = path.join(checkout, "src/vs/workbench");
  const metadata = JSON.parse(
    await readFile(path.join(checkout, "package.json"), "utf8"),
  );
  if (metadata.name !== "code-oss-dev" || metadata.version !== "1.148.0")
    throw Error("请选择 1.148.0 的 Code - OSS 源码目录");
  const entry = path.join(base, "workbench.desktop.main.ts"),
    original = await readFile(entry, "utf8");
  const folder = path.join(base, "contrib/connectionWallpaper/browser");
  await mkdir(folder, { recursive: true });
  const project = fileURLToPath(new URL("../", import.meta.url));
  for (const name of [
    "connectionWallpaper.contribution.ts",
    "connectionWallpaper.css",
    "wallpaperVisibility.ts",
  ])
    await copyFile(
      path.join(project, "adapter", name),
      path.join(folder, name),
    );
  for (const name of ["frame-html.ts", "text-theme.ts", "window-text-theme.ts"])
    await copyFile(path.join(project, "shared", name), path.join(folder, name));
  const contribution =
    "import './contrib/connectionWallpaper/browser/connectionWallpaper.contribution.js';";
  if (!original.includes(contribution))
    await writeFile(entry, original.trimEnd() + "\n" + contribution + "\n");
  const terminal = path.join(
    base,
    "contrib/terminal/browser/xterm/xtermTerminal.ts",
  );
  const originalTerminal = await readFile(terminal, "utf8");
  if (!originalTerminal.includes("onWallpaperVisibility")) {
    const substitutions = [
      [
        "allowTransparency: config.enableImages,",
        "allowTransparency: config.enableImages || hasWorkbenchWallpaper(),",
      ],
      [
        "this.raw.options.allowTransparency = config.enableImages;",
        "this.raw.options.allowTransparency = config.enableImages || hasWorkbenchWallpaper();",
      ],
      [
        "background: backgroundColor?.toString(),",
        "background: hasWorkbenchWallpaper() ? '#00000000' : backgroundColor?.toString(),",
      ],
      [
        "this._register(this._themeService.onDidColorThemeChange(theme => this._updateTheme(theme)));",
        "this._register(this._themeService.onDidColorThemeChange(theme => this._updateTheme(theme)));\n\t\t\tthis._register(onWallpaperVisibility(() => { this.updateConfig(); this._updateTheme(); }));",
      ],
    ];
    let next = originalTerminal;
    for (const [before, after] of substitutions) {
      if (!next.includes(before)) throw Error("终端源码与已验证版本不匹配");
      next = next.replace(before, after);
    }
    await writeFile(
      terminal,
      "import { hasWorkbenchWallpaper, onWallpaperVisibility } from '../../../connectionWallpaper/browser/wallpaperVisibility.js';\n" +
        next,
    );
  }
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  if (!process.argv[2])
    throw Error("用法：node scripts/prepare-adapter.mjs <Code - OSS 源码目录>");
  await prepareAdapter(path.resolve(process.argv[2]));
}
