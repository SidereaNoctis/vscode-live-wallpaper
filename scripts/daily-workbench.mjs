import path from "node:path";
import os from "node:os";
import net from "node:net";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const run = promisify(execFile);

const commit = "661626d0e72f97806550790a98fb87116c9db825";
const originals = {
  js: "c4a265211bce1a29f8af904740ecc09f73bc2f6aa57ebf6c4969dcd6e58ce901",
  css: "525367da85742498047673047eba0f5b969e7c0dca493cc9d3415af79f0ca9b8",
};
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const fileHash = async file => hash(await readFile(file));
const optional = async file => {
  try { return await readFile(file); }
  catch (error) { if (error.code !== "ENOENT") throw error; }
};
async function atomic(file, bytes) {
  const stage = file + "." + randomUUID() + ".tmp";
  try {
    await writeFile(stage, bytes, { flag: "wx", flush: true });
    await rename(stage, file);
  } finally {
    await rm(stage, { force: true });
  }
}

// Four terminal changes mirror prepare-adapter.mjs. Every anchor is unique in
// this exact official build. The last line retains Microsoft's source-map URL.
function withWallpaper(source, contribution) {
  const changes = [
    ["allowTransparency:I.enableImages,", "allowTransparency:I.enableImages||cwDailyWallpaper.hasWorkbenchWallpaper(),"],
    ["this.raw.options.allowTransparency=e.enableImages,", "this.raw.options.allowTransparency=e.enableImages||cwDailyWallpaper.hasWorkbenchWallpaper(),"],
    ["return{background:r?.toString(),foreground:n?.toString(),cursor:a?.toString()", 'return{background:cwDailyWallpaper.hasWorkbenchWallpaper()?"#00000000":r?.toString(),foreground:n?.toString(),cursor:a?.toString()'],
    ["this._register(this._themeService.onDidColorThemeChange(k=>this._updateTheme(k))),this._register(this._logService.onDidChangeLogLevel", "this._register(this._themeService.onDidColorThemeChange(k=>this._updateTheme(k))),this._register(cwDailyWallpaper.onWallpaperVisibility(()=>{this.updateConfig();this._updateTheme()})),this._register(this._logService.onDidChangeLogLevel"],
    ["//# sourceMappingURL=https://main.vscode-cdn.net/sourcemaps/" + commit, "\n" + contribution + "\n//# sourceMappingURL=https://main.vscode-cdn.net/sourcemaps/" + commit],
  ];
  let text = source.toString("utf8");
  for (const [before, after] of changes) {
    const position = text.indexOf(before);
    if (position < 0 || text.indexOf(before, position + 1) >= 0) throw Error("工作台与 1.148.0 的适配位置不符。");
    text = text.slice(0, position) + after + text.slice(position + before.length);
  }
  return Buffer.from(text);
}

async function dailyExecutable() {
  const uninstall = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\{771FD6B0-FA20-440A-A002-3B3BAC16DC50}_is1";
  let registered;
  try {
    const { stdout } = await run("reg.exe", ["query", uninstall, "/v", "InstallLocation"], { windowsHide: true });
    registered = stdout.match(/REG_SZ\s+([^\r\n]+)/i)?.[1].trim();
  } catch {}
  for (const folder of [registered, path.join(process.env.LOCALAPPDATA || "", "Programs/Microsoft VS Code"), path.join(process.env.ProgramFiles || "", "Microsoft VS Code")]) {
    if (!folder || !path.isAbsolute(folder)) continue;
    try { return await realpath(path.join(folder, "Code.exe")); } catch {}
  }
  throw Error("未找到 VS Code。请在命令后传入日常使用的 Code.exe 完整路径。");
}
async function apply(mode, location) {
  if (process.platform !== "win32" || !["install", "connect", "restore"].includes(mode))
    throw Error("用法：node daily-workbench.mjs connect|restore [Code.exe 路径]");
  const exe = location ? await realpath(location) : await dailyExecutable();
  if (path.basename(exe).toLowerCase() !== "code.exe") throw Error("请选择桌面版 VS Code 的 Code.exe。");
  const base = path.dirname(exe);
  const app = path.join(base, commit.slice(0, 10), "resources", "app");
  const cli = await readFile(path.join(base, "bin", "code.cmd"), "utf8");
  if (!cli.includes(commit.slice(0, 10) + "\\resources\\app\\out\\cli.js"))
    throw Error("这份 VS Code 已更新。此适配器支持 1.148.0 Stable。");
  const product = JSON.parse(await readFile(path.join(app, "product.json"), "utf8"));
  const pkg = JSON.parse(await readFile(path.join(app, "package.json"), "utf8"));
  if (pkg.version !== "1.148.0" || product.commit !== commit || product.quality !== "stable" || product.nameShort !== "Code")
    throw Error("当前安装与已验证的 VS Code 1.148.0 Stable 不匹配。");
  if (!(await realpath(app)).toLowerCase().startsWith(base.toLowerCase() + path.sep)) throw Error("工作台资源位于安装目录以外。");
  const connect = mode === "connect";
  let vsix;
  if (connect) {
    const release = JSON.parse(await readFile(new URL("release.json", import.meta.url), "utf8"));
    if (!/^vesper-drift-[\d.]+\.vsix$/.test(release.vsix)) throw Error("配套扩展文件名无效。");
    vsix = fileURLToPath(new URL("../" + release.vsix, import.meta.url));
    if (!(await optional(vsix))) throw Error("找不到配套扩展 " + release.vsix);
    mode = "install";
  }
  const key = hash(base.toLowerCase()).slice(0, 24);
  const home = process.env.CONNECTION_WALLPAPER_HOME || path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"), "ConnectionWallpaper");
  const backup = path.join(home, "workbench-backups", key, commit);
  const resources = [];
  for (const [ext, original] of Object.entries(originals)) {
    const name = "workbench.desktop.main." + ext;
    const target = path.join(app, "out", "vs", "workbench", name);
    if ((await realpath(target)).toLowerCase() !== target.toLowerCase()) throw Error("工作台文件路径已经变化。");
    resources.push({ ext, name, target, original, copy: path.join(backup, name) });
  }
  // Windows releases this per-installation named pipe lock even after a crash.
  // It accepts no requests or data.
  const lock = net.createServer(socket => socket.destroy());
  await new Promise((resolve, reject) => {
    lock.once("error", reject);
    lock.listen("\\\\.\\pipe\\connection-wallpaper-setup-" + key, resolve);
  });
  try {
    const receiptFile = path.join(backup, "installed.json");
    const saved = await optional(receiptFile);
    const known = saved ? JSON.parse(saved) : undefined;
    if (known && (known.commit !== commit || known.exe.toLowerCase() !== exe.toLowerCase())) throw Error("备份记录与当前安装不符。");
    for (const f of resources) {
      const current = await readFile(f.target);
      f.before = hash(current);
      if (f.before !== f.original && f.before !== known?.installed?.[f.ext])
        throw Error("文件已由其他程序修改，已停止：" + f.name);
      const copy = await optional(f.copy);
      if ((copy && hash(copy) !== f.original) || (!copy && f.before !== f.original))
        throw Error("原件备份缺失或校验失败：" + f.name);
      f.pristine = copy ?? current;
      f.needsBackup = !copy;
    }
    if (mode === "restore" && resources.every(f => f.before === f.original)) {
      console.log("工作台已是官方原件。");
      return;
    }
    await mkdir(backup, { recursive: true });
    for (const f of resources) {
      if (f.needsBackup) await atomic(f.copy, f.pristine);
      if (await fileHash(f.copy) !== f.original) throw Error("原件备份写入失败：" + f.name);
      if (mode === "restore") {
        f.desired = f.pristine;
      } else if (f.ext === "js") {
        f.desired = withWallpaper(f.pristine, await readFile(new URL("wallpaper-contribution.txt", import.meta.url), "utf8"));
      } else {
        f.desired = Buffer.concat([f.pristine, Buffer.from("\n"), await readFile(new URL("wallpaper.css", import.meta.url))]);
      }
      f.after = hash(f.desired);
    }
    if (mode === "install") {
      // Keep the old receipt valid until all old resources have reached a known
      // pristine state. An interrupted upgrade can then resume with either receipt.
      if (resources.some(f => f.before !== f.original && f.before !== f.after)) {
        for (const f of resources) {
          if (await fileHash(f.target) !== f.before) throw Error("升级期间安装文件发生变化：" + f.name);
          if (f.before === f.original) continue;
          await atomic(f.target, f.pristine);
          if (await fileHash(f.target) !== f.original) throw Error("升级前原件还原失败：" + f.name);
          f.before = f.original;
        }
      }
      await atomic(receiptFile, JSON.stringify({ exe, commit, installed: Object.fromEntries(resources.map(f => [f.ext, f.after])) }, null, 2));
    }
    try {
      for (const f of resources) {
        if (await fileHash(f.target) !== f.before) throw Error("安装文件在操作期间发生变化：" + f.name);
        if (f.before !== f.after) await atomic(f.target, f.desired);
      }
      for (const f of resources)
        if (await fileHash(f.target) !== f.after) throw Error("写入后的校验失败：" + f.name);
    } catch (error) {
      const errors = [error];
      for (const f of resources) {
        try {
          const now = await fileHash(f.target);
          if (now === f.original) continue;
          if (now !== f.before && now !== f.after) throw Error("出现未知文件版本：" + f.name);
          await atomic(f.target, f.pristine);
          if (await fileHash(f.target) !== f.original) throw Error("原件还原失败：" + f.name);
        } catch (rollback) { errors.push(rollback); }
      }
      throw Error(errors.map(e => e.message).join("\n"));
    }
    console.log(mode === "restore" ? "已逐项核对 SHA-256，工作台已还原。" : "已核对原件备份并接入整窗壁纸。");
    console.log("VS Code: " + exe + "\n备份: " + backup);
    if (connect) {
      const { stdout } = await run(exe, [path.join(app, "out", "cli.js"), "--install-extension", vsix], {
        env: { ...process.env, ELECTRON_RUN_AS_NODE: "1", VSCODE_DEV: "" },
        windowsHide: true,
      });
      console.log(stdout.trim());
      console.log("在已打开的 VS Code 中运行“开发人员: 重新加载窗口”，即可从管理器应用壁纸。");
    }
  } finally {
    lock.close();
  }
}
apply(...process.argv.slice(2)).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
