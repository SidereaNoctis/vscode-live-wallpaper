import { bytesSource, mount } from "webwallgl";
import {
  effectiveAppearance,
  type Kind,
  type Settings,
  type Values,
} from "./model";

export interface PlaySource {
  key: string;
  url: string;
  kind: Kind;
}
export type PlayerState = "loading" | "ready" | "error";
interface PlaybackHandle {
  update(playing: boolean, fps: number, props: Values): void;
  dispose(): void;
}
const aborted = () => new DOMException("已切换作品", "AbortError");
async function videoPlayer(
  host: HTMLElement,
  source: PlaySource,
  signal: AbortSignal,
): Promise<PlaybackHandle> {
  const video = document.createElement("video");
  video.muted = true;
  video.loop = true;
  video.playsInline = true;
  video.preload = "auto";
  video.crossOrigin = "anonymous";
  const canvas = document.createElement("canvas");
  canvas.style.cssText =
    "width:100%;height:100%;object-fit:cover;display:block";
  const context = canvas.getContext("2d", { alpha: false })!;
  host.append(canvas);
  let frame = 0,
    fps = 30,
    last = -Infinity;
  function draw() {
    if (!video.videoWidth || !video.videoHeight) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const ratio = Math.min(
      1,
      Math.max(
        (host.clientWidth * dpr) / video.videoWidth,
        (host.clientHeight * dpr) / video.videoHeight,
        0.25,
      ),
    );
    const w = Math.round(video.videoWidth * ratio),
      h = Math.round(video.videoHeight * ratio);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    context.drawImage(video, 0, 0, w, h);
  }
  function tick(now: number) {
    if (now - last >= 1000 / fps - 2) {
      draw();
      last = now;
    }
    frame = video.requestVideoFrameCallback(tick);
  }
  function dispose() {
    video.cancelVideoFrameCallback(frame);
    video.pause();
    video.removeAttribute("src");
    video.load();
    canvas.remove();
  }
  try {
    await new Promise<void>((resolve, reject) => {
      const stop = () => finish(aborted());
      const fail = () =>
        finish(
          new Error(
            "无法播放视频：" + (video.error?.message || "视频读取或解码失败"),
          ),
        );
      const loaded = () => finish();
      const timer = setTimeout(
        () => finish(new Error("读取视频首帧超时")),
        20000,
      );
      function finish(error?: Error) {
        clearTimeout(timer);
        signal.removeEventListener("abort", stop);
        video.removeEventListener("error", fail);
        video.removeEventListener("loadeddata", loaded);
        error ? reject(error) : resolve();
      }
      signal.addEventListener("abort", stop, { once: true });
      video.addEventListener("error", fail);
      video.addEventListener("loadeddata", loaded);
      if (signal.aborted) stop();
      else video.src = source.url;
    });
    draw();
    frame = video.requestVideoFrameCallback(tick);
    return {
      update(playing, rate) {
        fps = rate;
        if (playing && video.paused) void video.play().catch(() => {});
        else if (!playing && !video.paused) video.pause();
      },
      dispose,
    };
  } catch (e) {
    dispose();
    throw e;
  }
}
async function scenePlayer(
  host: HTMLElement,
  source: PlaySource,
  settings: Settings,
  signal: AbortSignal,
): Promise<PlaybackHandle> {
  const response = await fetch(source.url, { signal });
  if (!response.ok) throw Error("无法读取场景包");
  const bytes = await response.arrayBuffer();
  signal.throwIfAborted();
  const properties = Object.fromEntries(
    Object.entries(settings.properties).map(([k, value]) => [k, { value }]),
  );
  const scene = await mount(host, {
    source: bytesSource(
      bytes,
      { type: "scene", file: "scene.pkg", general: { properties } },
      source.key,
    ),
    fit: "cover",
    fps: settings.playback.maxFps,
    volume: 0,
    renderDpr: 1,
    scripts: false,
    localAssets: "off",
    bake: false,
    properties: settings.properties,
    mountTimeoutMs: 20000,
  });
  return {
    update(playing, fps, props) {
      scene.setFps(fps);
      scene.setProperties(props);
      if (playing && scene.paused) scene.resume();
      else if (!playing && !scene.paused) scene.pause();
    },
    dispose() {
      scene.destroy({ releasePkgCache: true });
    },
  };
}
/** A replacement becomes visible only after it has decoded or rendered a frame. */
export class WallpaperPlayer {
  private active?: { key: string; node: HTMLElement; handle: PlaybackHandle };
  private pending?: {
    key: string;
    controller: AbortController;
    node: HTMLElement;
  };
  private settings!: Settings;
  private play = true;
  private original = false;
  constructor(
    private host: HTMLElement,
    private report: (status: PlayerState, detail?: string) => void,
  ) {}
  private paint() {
    const look = effectiveAppearance(this.settings.appearance);
    const radius = this.original ? 0 : look.radius;
    this.host.style.opacity = String(
      this.original ? 1 : look.opacity * (1 - look.tint),
    );
    this.host.style.filter = radius ? "blur(" + radius + "px)" : "";
    this.host.style.inset = -2 * radius + "px";
    this.active?.handle.update(
      this.play && (this.original || look.opacity > 0),
      this.settings.playback.maxFps,
      this.settings.properties,
    );
  }
  update(
    source: PlaySource,
    settings: Settings,
    play: boolean,
    original = false,
  ) {
    this.settings = settings;
    this.play = play;
    this.original = original;
    if (this.pending && this.pending.key !== source.key) this.cancel();
    if (this.active?.key === source.key) {
      this.paint();
      this.report("ready");
      return;
    }
    if (this.pending?.key === source.key) return;
    const node = document.createElement("div");
    node.style.cssText =
      "position:absolute;inset:0;visibility:hidden;overflow:hidden;pointer-events:none";
    this.host.append(node);
    const controller = new AbortController();
    this.pending = { key: source.key, controller, node };
    this.report("loading");
    const create =
      source.kind === "video"
        ? videoPlayer(node, source, controller.signal)
        : scenePlayer(node, source, settings, controller.signal);
    void create
      .then((handle) => {
        if (controller.signal.aborted) {
          handle.dispose();
          return;
        }
        this.active?.handle.dispose();
        this.active?.node.remove();
        this.active = { key: source.key, node, handle };
        this.pending = undefined;
        this.paint();
        node.style.visibility = "visible";
        node.dataset.playback = "ready";
        this.report("ready");
      })
      .catch((e) => {
        node.remove();
        if (controller.signal.aborted) return;
        this.pending = undefined;
        this.report("error", e instanceof Error ? e.message : String(e));
      });
  }
  private cancel() {
    this.pending?.controller.abort();
    this.pending?.node.remove();
    this.pending = undefined;
  }
  destroy() {
    this.cancel();
    this.active?.handle.dispose();
    this.active?.node.remove();
    this.active = undefined;
  }
}
