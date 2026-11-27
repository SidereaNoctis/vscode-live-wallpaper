import * as vscode from "vscode";
import { randomUUID, randomBytes } from "node:crypto";
import { watch, type FSWatcher } from "node:fs";
import * as fs from "node:fs/promises";
import path from "node:path";
import {
  atomicJson,
  checkProfile,
  configRoot,
  fileRevision,
  isMissing,
  libraryId,
  readJson,
  sequence,
  sourceFile,
} from "../../shared/files";
import { prepareThemes, readTheme } from "../../shared/theme-files";
import type { ThemeFile } from "../../shared/text-theme";
import {
  defaults,
  frostedPresetPx,
  normalizeBlur,
  profileForWindow,
  sourceKey,
  type Profile,
  type Session,
  type Settings,
} from "../../shared/model";
import {
  frameHtml,
  type FrameReport,
  type FrameRequest,
} from "../../shared/frame";

const hostCommand = "connectionWallpaper.host.render";
export async function activate(context: vscode.ExtensionContext) {
  const dir = configRoot(context.extensionMode !== vscode.ExtensionMode.Production),
    instanceId = randomUUID(),
    sessionFile = path.join(dir, "sessions", instanceId + ".json");
  await fs.mkdir(path.join(dir, "sessions"), { recursive: true });
  const themeFolder = await prepareThemes(dir);
  let themeWatcher: FSWatcher | undefined, watchedId: string | undefined;
  let lastValidTheme: ThemeFile | undefined;
  let state: Session = {
    schemaVersion: 1,
    instanceId,
    lastSeen: new Date().toISOString(),
    seenChangeId: null,
    appliedChangeId: null,
    status: "waiting",
    appRoot: vscode.env.appRoot,
    windowLabel: vscode.workspace.name || "VS Code",
    hostKind: context.extensionMode === vscode.ExtensionMode.Production ? "installed" : "development",
    canTarget: (await vscode.commands.getCommands(true)).includes(hostCommand),
    lastFocusedAt: vscode.window.state.focused ? new Date().toISOString() : undefined,
  };
  let epoch = 0,
    readVersion = 0,
    percentBlur = false,
    manualPause = false,
    disposed = false,
    lastSignature = "",
    watcher: FSWatcher | undefined,
    timer: NodeJS.Timeout | undefined;
  let panel: vscode.WebviewPanel | undefined,
    online = false,
    preview: FrameRequest | undefined;
  let current: Profile | undefined,
    file: string | undefined,
    lastGood: Profile | undefined,
    lastFile: string | undefined,
    compatible = false, currentKey = "";
  const writes = sequence();
  const record = () =>
    writes(async () => {
      if (!disposed)
        await atomicJson(sessionFile, {
          ...state,
          lastSeen: new Date().toISOString(),
        });
    });
  function set(status: Session["status"], reason?: string, applied?: string) {
    state = {
      ...state,
      status,
      reason,
      appliedChangeId: applied ?? state.appliedChangeId,
    };
    void record().catch(() => {});
  }
  function options(p: Profile): Settings {
    return {
      appearance: p.appearance,
      playback: p.playback,
      properties: p.source?.properties || {},
    };
  }
  function isPlaying(p: Profile) {
    return (
      !manualPause &&
      p.appearance.alpha > 0 &&
      (!p.playback.pauseWhenUnfocused || vscode.window.state.focused)
    );
  }
  function updatePanel() {
    if (!panel) return;
    const p = current || lastGood,
      local = current ? file : lastFile;
    const resourceDir = vscode.Uri.joinPath(context.extensionUri, "out");
    const roots = [resourceDir];
    if (p?.source && local) roots.push(vscode.Uri.file(path.dirname(local)));
    panel.webview.options = { enableScripts: true, localResourceRoots: roots };
    preview = {
      token: randomUUID(),
      settings: p ? options(p) : defaults(),
      playing: !!p && isPlaying(p),
      source:
        p?.enabled && p.source && local
          ? {
              key: currentKey,
              kind: p.source.kind,
              url: panel.webview
                .asWebviewUri(vscode.Uri.file(local))
                .toString(),
            }
          : null,
    };
    if (online) void panel.webview.postMessage(preview);
  }
  function openPreview() {
    if (panel) {
      panel.reveal();
      return;
    }
    panel = vscode.window.createWebviewPanel(
      "connectionWallpaper.preview",
      "壁纸预览",
      vscode.ViewColumn.Active,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [],
      },
    );
    online = false;
    panel.webview.onDidReceiveMessage((report: FrameReport) => {
      if (report.type === "online") {
        online = true;
        if (preview) void panel?.webview.postMessage(preview);
      }
      if (report.type === "error" && report.token === preview?.token)
        void vscode.window.showErrorMessage("壁纸预览：" + report.detail);
    });
    panel.onDidDispose(() => {
      panel = undefined;
      online = false;
      preview = undefined;
    });
    updatePanel();
    panel.webview.html = frameHtml(
      panel.webview
        .asWebviewUri(
          vscode.Uri.joinPath(context.extensionUri, "out", "frame.js"),
        )
        .toString(),
      panel.webview.cspSource,
      randomBytes(16).toString("hex"),
    );
  }
  async function refresh(force = false) {
    const read = ++readVersion;
    let turn = epoch;
    try {
      const saved = await readJson(path.join(dir, "profile.json"));
      checkProfile(saved);
      let raw = profileForWindow(saved, instanceId, current);
      if (read !== readVersion || disposed) return;
      state.seenChangeId = raw.changeId;
      const location =
        raw.enabled && raw.source ? await sourceFile(raw.source) : undefined;
      const key = location && raw.source ? sourceKey(raw.source) + "@" + await fileRevision(location) : "";
      const themeId = raw.enabled && raw.source ? libraryId(raw.source) : undefined;
      const themeFile = themeId ? await readTheme(dir, themeId) : undefined;
      if (read !== readVersion || disposed) return;
      watchedId = themeId;
      if (!themeFile?.error) lastValidTheme = themeFile;
      const activeTheme = lastValidTheme?.document.wallpaperId === themeId ? lastValidTheme : undefined;
      const theme = activeTheme?.document;
      const playing = isPlaying(raw);
      const signature = [raw.changeId, key, playing, themeFile?.revision].join("/");
      if (!force && signature === lastSignature) return;
      let legacyFrost = false;
      if (!percentBlur && raw.appearance.frosted && raw.appearance.blurPx < frostedPresetPx) {
        // A pre-upgrade manager recorded the slider value before applying its 8 px floor.
        // A standalone profile also works without a library.
        try {
          percentBlur = (await readJson(path.join(dir, "library.json"))).blurControl === "percent";
          legacyFrost = !percentBlur;
        } catch {}
        if (read !== readVersion || disposed) return;
      }
      raw = { ...raw, appearance: normalizeBlur(raw.appearance, legacyFrost) };
      turn = ++epoch;
      lastSignature = signature;
      current = raw;
      currentKey = key;
      file = location;
      updatePanel();
      const hasHost = (await vscode.commands.getCommands(true)).includes(
        hostCommand,
      );
      if (turn !== epoch || disposed) return;
      if (!hasHost) {
        if (raw.enabled)
          set(
            "unsupported",
            "此窗口尚未载入整窗适配。接入后请运行“开发人员: 重新加载窗口”。",
          );
        else set("disabled", undefined, raw.changeId);
        return;
      }
      compatible = true;
      if (raw.enabled) set("loading");
      const result = await vscode.commands.executeCommand<{
        status:
          | "shown"
          | "paused"
          | "disabled"
          | "waiting"
          | "error"
          | "superseded";
        reason?: string;
        textThemeVersion?: number;
      }>(hostCommand, {
        version: 1,
        token: randomUUID(),
        file: location || null,
        kind: raw.source?.kind,
        key,
        settings: options(raw),
        textTheme: theme?.enabled ? theme : undefined,
        playing,
        enabled: raw.enabled,
      });
      if (turn !== epoch || disposed || result?.status === "superseded") return;
      if (!result || result.status === "error") {
        set("error", result?.reason || "工作台没有返回首帧回执");
        lastSignature = "";
        return;
      }
      if (result.status === "waiting") {
        set("waiting", result.reason);
        return;
      }
      lastGood = raw;
      lastFile = location;
      const needsInterface = theme?.workbench?.family !== undefined || theme?.workbench?.weight !== undefined;
      const supported = (result.textThemeVersion ?? 0) >= (needsInterface ? 2 : 1);
      state.appliedTextTheme = theme?.enabled && supported && activeTheme?.revision &&
        (result.status === "shown" || result.status === "paused")
        ? { wallpaperId: theme.wallpaperId, revision: activeTheme.revision } : undefined;
      const reason = themeFile?.error ? "文字主题文件无效：" + themeFile.error
        : theme?.enabled && !supported ? "请使用新版 Connect VS Code.cmd 接入并重新加载窗口，以应用完整的文字主题。" : undefined;
      set(result.status, reason, raw.changeId);
    } catch (e) {
      if (read !== readVersion || turn !== epoch || disposed) return;
      ++epoch;
      lastSignature = "";
      if (isMissing(e) && !current && state.seenChangeId === null) {
        set("waiting", "等待管理器保存配置");
        return;
      }
      set(
        "error",
        isMissing(e)
          ? "找不到已配置的素材或配置文件"
          : String((e as Error).message || e),
      );
    }
  }
  function queue(force = false) {
    clearTimeout(timer);
    timer = setTimeout(() => void refresh(force), 55);
  }
  function observe() {
    if (!themeWatcher && !disposed) {
      try {
        themeWatcher = watch(themeFolder, (_event, name) => {
          if (!name || String(name) === watchedId + ".json") queue();
        });
        themeWatcher.on("error", () => { themeWatcher?.close(); themeWatcher = undefined; });
      } catch {}
    }
    if (watcher || disposed) return;
    try {
      watcher = watch(dir, (_event, name) => {
        if (!name || String(name) === "profile.json") queue();
      });
      watcher.on("error", () => {
        watcher?.close();
        watcher = undefined;
      });
    } catch {}
  }
  observe();
  const heartbeat = setInterval(() => {
    observe();
    if (state.status !== "loading")
      queue(state.status === "waiting" || state.status === "error");
    void record().catch(() => {});
  }, 15000);
  context.subscriptions.push(
    vscode.commands.registerCommand("connectionWallpaper.preview", openPreview),
    vscode.commands.registerCommand("connectionWallpaper.pause", async () => {
      manualPause = !manualPause;
      await refresh(true);
    }),
    vscode.commands.registerCommand("connectionWallpaper.status", () =>
      vscode.window.showInformationMessage(
        state.reason ||
          {
            shown: "已在整个工作台显示",
            paused: "整窗背景已暂停",
            disabled: "背景已停用",
            loading: "正在加载背景",
            waiting: "等待配置",
            unsupported: "此工作台暂不支持",
            error: "背景加载失败",
          }[state.status],
      ),
    ),
    vscode.window.onDidChangeWindowState(windowState => {
      if (windowState.focused) {
        state.lastFocusedAt = new Date().toISOString();
        void record().catch(() => {});
      }
      queue();
    }),
  );
  close = async () => {
    disposed = true;
    epoch++;
    clearTimeout(timer);
    clearInterval(heartbeat);
    watcher?.close();
    themeWatcher?.close();
    panel?.dispose();
    if (compatible)
      await vscode.commands
        .executeCommand(hostCommand, {
          version: 1,
          token: randomUUID(),
          enabled: false,
        })
        .then(
          () => {},
          () => {},
        );
    await writes(() => fs.rm(sessionFile, { force: true }));
  };
  await record();
  await refresh();
  return { session: () => ({ ...state }) };
}
let close: (() => Promise<void>) | undefined;
export function deactivate() {
  return close?.();
}
