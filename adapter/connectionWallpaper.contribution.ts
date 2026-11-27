/* Source contribution for the desktop workbench in microsoft/vscode 1.148.0. */
import { getWindow } from "../../../../base/browser/dom.js";
import { URI } from "../../../../base/common/uri.js";
import { dirname } from "../../../../base/common/resources.js";
import { generateUuid } from "../../../../base/common/uuid.js";
import {
  CommandsRegistry,
  ICommandService,
} from "../../../../platform/commands/common/commands.js";
import {
  IWebviewService,
  type IWebviewElement,
} from "../../webview/browser/webview.js";
import {
  asWebviewUri,
  webviewGenericCspSource,
} from "../../webview/common/webview.js";
import { IWorkbenchLayoutService } from "../../../services/layout/browser/layoutService.js";
import { IExtensionService } from "../../../services/extensions/common/extensions.js";
import { IConfigurationService, ConfigurationTarget } from "../../../../platform/configuration/common/configuration.js";
import { WindowTextTheme } from "./window-text-theme.js";
import type { TextTheme } from "./text-theme.js";
import { frameHtml } from "./frame-html.js";
import { setWallpaperVisible } from "./wallpaperVisibility.js";
import "./connectionWallpaper.css";

interface Request {
  version: number;
  token: string;
  file: string | null;
  kind: "scene" | "video";
  key: string;
  enabled: boolean;
  playing: boolean;
  textTheme?: TextTheme;
  settings: {
    appearance: { alpha: number; blurPx: number; frosted: boolean };
    playback: { maxFps: number; pauseWhenUnfocused: boolean };
    properties: Record<string, string | number | boolean>;
  };
}
type Result = {
  status: "shown" | "paused" | "disabled" | "superseded" | "error" | "waiting";
  reason?: string;
  textThemeVersion?: 2;
};
interface Surface {
  node: HTMLElement;
  guard: HTMLElement;
  view: IWebviewElement;
  online: boolean;
  pending?: { request: Request; finish: (result: Result) => void };
}
const surfaces = new Map<HTMLElement, Surface>();
let generation = 0;
let latest: Request | undefined;
let observed = false;
const windowTheme = new WindowTextTheme();
function setWorkbenchTypeface(guard: HTMLElement, theme?: TextTheme) {
  const face = theme?.enabled ? theme.workbench : undefined;
  for (const property of ["family", "weight"] as const) {
    const value = face?.[property];
    const variable = "--cw-ui-font-" + property;
    if (value !== undefined) guard.style.setProperty(variable, String(value));
    else guard.style.removeProperty(variable);
    guard.classList.toggle("cw-ui-" + property, value !== undefined);
  }
}
function release(surface: Surface) {
  surface.pending?.finish({ status: "superseded" });
  surface.view.dispose();
  surface.node.remove();
  surface.guard.classList.remove("cw-show");
  setWorkbenchTypeface(surface.guard);
  surfaces.delete(surface.guard);
}
function requestFrame(s: Surface, req: Request) {
  if (!s.online || !req.file) {
    return;
  }
  void s.view.postMessage({
    token: req.token,
    source: {
      key: req.key,
      kind: req.kind,
      url: asWebviewUri(URI.file(req.file)).toString(),
    },
    settings: req.settings,
    playing: req.playing,
  });
}
function render(s: Surface, req: Request): Promise<Result> {
  s.pending?.finish({ status: "superseded" });
  return new Promise((resolve) => {
    const timeout = setTimeout(
      () => finish({ status: "error", reason: "编辑器播放器首帧超时" }),
      30000,
    );
    function finish(result: Result) {
      clearTimeout(timeout);
      s.pending = undefined;
      resolve(result);
    }
    s.pending = { request: req, finish };
    requestFrame(s, req);
  });
}
CommandsRegistry.registerCommand(
  "connectionWallpaper.host.render",
  async (accessor, req: Request): Promise<Result> => {
    const layout = accessor.get(IWorkbenchLayoutService),
      webviews = accessor.get(IWebviewService),
      extensions = accessor.get(IExtensionService);
    const configuration = accessor.get(IConfigurationService);
    const windowSettings = {
      read: (key: string) => configuration.inspect(key).memoryValue,
      effective: (key: string) => configuration.getValue(key),
      write: (key: string, value: unknown) => configuration.updateValue(key, value, ConfigurationTarget.MEMORY),
    };
    if (!req || req.version !== 1 || typeof req.token !== "string") {
      return { status: "error", reason: "不兼容的背景协议" };
    }
    const turn = ++generation;
    latest = req;
    if (!observed) {
      observed = true;
      const commands = accessor.get(ICommandService);
      layout.onDidAddContainer(({ container, disposables }) => {
        disposables.add({
          dispose: () => {
            const surface = surfaces.get(container);
            if (surface) {
              release(surface);
            }
          },
        });
        if (latest?.enabled) {
          const next = latest;
          setTimeout(() => {
            if (latest === next)
              void commands.executeCommand(
                "connectionWallpaper.host.render",
                next,
              );
          }, 0);
        }
      });
    }
    if (!req.enabled) {
      for (const s of [...surfaces.values()]) {
        release(s);
      }
      setWallpaperVisible(false);
      await windowTheme.apply(windowSettings);
      return { status: "disabled", textThemeVersion: 2 };
    }
    if (!req.file || !/\.(?:pkg|webm|mp4|m4v|mov|ogv)$/i.test(req.file)) {
      return { status: "error", reason: "不支持此素材入口" };
    }
    const extension = await extensions.getExtension(
      "connection-wallpaper.connection-wallpaper",
    );
    if (turn !== generation) {
      return { status: "superseded" };
    }
    if (!extension || extension.extensionLocation.scheme !== "file") {
      return { status: "error", reason: "缺少本地播放器扩展" };
    }
    const resources = URI.joinPath(extension.extensionLocation, "out"),
      script = asWebviewUri(URI.joinPath(resources, "frame.js")).toString();
    const roots = [resources, dirname(URI.file(req.file))];
    const guards = new Set(
      [...layout.containers].filter((container) => container.isConnected),
    );
    for (const s of [...surfaces.values()]) {
      if (!guards.has(s.guard)) {
        release(s);
      }
    }
    if (!guards.size) {
      return { status: "waiting", reason: "等待工作台窗口就绪" };
    }
    const results = await Promise.all(
      [...guards].map((guard) => {
        let s = surfaces.get(guard);
        if (!s) {
          const node = guard.ownerDocument.createElement("div");
          node.className = "connection-wallpaper-host";
          node.inert = true;
          node.setAttribute("aria-hidden", "true");
          guard.prepend(node);
          const view = webviews.createWebviewElement({
            title: "Connection Wallpaper",
            providedViewType: "connection-wallpaper.background",
            options: {},
            contentOptions: {
              allowScripts: true,
              allowForms: false,
              localResourceRoots: roots,
            },
            extension: {
              id: extension.identifier,
              location: extension.extensionLocation,
            },
          });
          const surface: Surface = { node, guard, view, online: false };
          view.onMessage(({ message }) => {
            if (message?.type === "online") {
              surface.online = true;
              if (surface.pending) {
                requestFrame(surface, surface.pending.request);
              }
              return;
            }
            const pending = surface.pending;
            if (!pending || message?.token !== pending.request.token) {
              return;
            }
            if (message.type === "ready") {
              const visible = pending.request.settings.appearance.alpha > 0;
              guard.classList.toggle("cw-show", visible);
              setWallpaperVisible(visible);
              pending.finish({
                status: pending.request.playing ? "shown" : "paused",
              });
            }
            if (message.type === "error") {
              pending.finish({
                status: "error",
                reason: String(message.detail || "读取素材失败").slice(0, 200),
              });
            }
          });
          view.setHtml(
            frameHtml(script, webviewGenericCspSource, generateUuid()),
          );
          view.mountTo(node, getWindow(guard));
          surfaces.set(guard, surface);
          s = surface;
        } else {
          s.view.localResourcesRoot = roots;
        }
        return render(s, req);
      }),
    );
    if (turn !== generation) {
      return { status: "superseded" };
    }
    const result = results.find((r) => r.status === "error") || results[0];
    if (result.status === "shown" || result.status === "paused") {
      await windowTheme.apply(windowSettings, req.textTheme);
      if (turn !== generation) return { status: "superseded" };
      for (const guard of guards) setWorkbenchTypeface(guard, req.textTheme);
    }
    return { ...result, textThemeVersion: 2 };
  },
);
