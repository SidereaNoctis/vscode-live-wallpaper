import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  protocol,
  session,
  shell,
} from "electron";
import path from "node:path";
import { existsSync, mkdirSync } from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { configRoot } from "../shared/files";
import type { Settings } from "../shared/model";
import { mediaResponse } from "./media";
import { WallpaperStudio } from "./studio";

protocol.registerSchemesAsPrivileged([
  {
    scheme: "wallasset",
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      corsEnabled: true,
    },
  },
]);
// The portable EXE is also a normal development entry point when opened from
// the checkout's release directory. A copied distribution has no source tree.
const releaseDir = path.dirname(path.dirname(process.execPath));
const checkout = path.dirname(releaseDir);
const inCheckout = path.basename(releaseDir).toLowerCase() === "release"
  && existsSync(path.join(checkout, "scripts", "build-daily-adapter.mjs"))
  && existsSync(path.join(checkout, "desktop", "studio.ts"));
const development = !app.isPackaged || inCheckout;
const settingsDir = configRoot(development);
if (development || process.env.CONNECTION_WALLPAPER_HOME) {
  const isolated = path.resolve(settingsDir, "electron");
  mkdirSync(isolated, { recursive: true });
  app.setPath("userData", isolated);
} else if (!app.commandLine.hasSwitch("user-data-dir")) {
  // Reuse the old Chromium profile and single-instance lock on upgrades.
  const legacy = path.join(app.getPath("appData"), "Connection Wallpaper");
  if (existsSync(legacy)) app.setPath("userData", legacy);
}
let main: BrowserWindow;
let studio: WallpaperStudio;
let finished = false;
async function open() {
  let steamHome = process.env.SteamPath;
  if (!steamHome) {
    try {
      const { stdout } = await promisify(execFile)(
        "reg.exe",
        ["query", "HKCU\\Software\\Valve\\Steam", "/v", "SteamPath"],
        { windowsHide: true, timeout: 1500 },
      );
      steamHome = stdout.match(/REG_SZ\s+(.+)/)?.[1].trim();
    } catch {}
  }
  studio = new WallpaperStudio(
    settingsDir,
    () => {
      if (main && !main.isDestroyed()) main.webContents.send("wall:state");
    },
    steamHome,
  );
  await studio.open(path.join(app.getAppPath(), "assets", "wallpapers", "lakeside-after-rain"));
  protocol.handle("wallasset", (request) =>
    mediaResponse(request, studio.items),
  );
  session.defaultSession.setPermissionRequestHandler(
    (_wc, _permission, callback) => callback(false),
  );
  main = new BrowserWindow({
    width: 1360,
    height: 850,
    minWidth: 850,
    minHeight: 640,
    backgroundColor: "#101619",
    title: app.getName(),
    icon: path.join(app.getAppPath(), "assets", "brand", "vesper-drift.ico"),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  main.removeMenu();
  main.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  main.webContents.on("will-navigate", (event) => event.preventDefault());
  function handle(name: string, fn: (...args: any[]) => unknown) {
    ipcMain.handle("wall:" + name, (event, ...args) => {
      if (
        event.sender !== main.webContents ||
        event.senderFrame !== main.webContents.mainFrame
      )
        throw Error("未知窗口");
      return fn(...args);
    });
  }
  handle("read", () => studio.snapshot());
  handle("readTheme", (id: string) => studio.readTheme(id));
  handle("saveTheme", (id, document, revision) => studio.saveTheme(id, document, revision));
  handle("revealTheme", async (id: string) => shell.showItemInFolder(await studio.themeForAgent(id)));
  handle("copyThemePath", async (id: string) => clipboard.writeText(await studio.themeForAgent(id)));
  handle("apply", (id: string, s: Settings) => studio.apply(id, s));
  handle("edit", (id: string, s: Settings, flush: boolean) =>
    studio.edit(id, s, flush === true),
  );
  handle("disable", () => studio.disable());
  handle("rescan", () => studio.rescan());
  handle("removeRoot", (id: string) => studio.removeRoot(id));
  handle("pickRoot", async () => {
    const result = await dialog.showOpenDialog(main, {
      title: "选择 Wallpaper Engine 安装目录或媒体库根目录",
      defaultPath: steamHome,
      properties: ["openDirectory"],
    });
    if (result.canceled) return { count: 0, canceled: true };
    return {
      count: await studio.attachRoot(result.filePaths[0]),
      canceled: false,
    };
  });
  const reconcile = setInterval(() => void studio.rescan(), 120000);
  reconcile.unref();
  main.on("minimize", () => main.webContents.send("wall:visible", false));
  main.on("restore", () => main.webContents.send("wall:visible", true));
  main.on("close", (event) => {
    if (finished) return;
    event.preventDefault();
    clearInterval(reconcile);
    studio
      .close()
      .then(() => {
        finished = true;
        main.close();
      })
      .catch((e) => dialog.showErrorBox("配置保存失败", String(e)));
  });
  await main.loadFile(path.join(__dirname, "../ui/index.html"));
  void studio.rescan();
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    if (main) {
      if (main.isMinimized()) main.restore();
      main.focus();
    }
  });
  app
    .whenReady()
    .then(open)
    .catch((e) => {
      dialog.showErrorBox("无法打开 " + app.getName(), String(e));
      app.exit(1);
    });
  app.on("window-all-closed", () => app.quit());
}
