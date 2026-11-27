import { useEffect, useRef, useState } from "react";
import {
  Blocks,
  Code2,
  Eye,
  FileCode2,
  Files,
  GitBranch,
  Maximize,
  Minimize,
  Pause,
  Play,
  Search,
  VolumeX,
} from "lucide-react";
import { WallpaperPlayer, type PlayerState } from "../shared/player";
import type { Item, Settings } from "../shared/model";

function CodeSample() {
  return (
    <div className="code-sample mini-workbench">
      <div className="mini-title">
        <Code2 size={13} /> Visual Studio Code
      </div>
      <div className="mini-activity">
        <Files size={16} />
        <Search size={15} />
        <GitBranch size={15} />
        <Blocks size={15} />
      </div>
      <div className="mini-side">
        <strong>资源管理器</strong>
        <span>⌄ &nbsp;src</span>
        <small>　landscape.ts</small>
      </div>
      <div className="mini-editor">
        <div className="code-tab">
          <FileCode2 size={14} /> landscape.ts
        </div>
        <div className="code-lines">
          <div>
            <i>1</i>
            <span className="comment">// 给编辑器留一片夜空</span>
          </div>
          <div>
            <i>2</i>
            <b>export const</b> landscape = {"{"}
          </div>
          <div>
            <i>3</i>　 name: <em>'Aurora'</em>,
          </div>
          <div>
            <i>4</i>　 motion: <em>'gentle'</em>,
          </div>
          <div>
            <i>5</i>　 layers: [<em>'sky'</em>, <em>'mountains'</em>],
          </div>
          <div>
            <i>6</i>
            {"}"} <b>as const</b>;
          </div>
        </div>
      </div>
      <div className="mini-panel">
        <b>终端</b>
        <span>› npm run dev</span>
      </div>
      <div className="mini-status">
        <GitBranch size={10} /> main <span>TypeScript</span>
      </div>
    </div>
  );
}
export function Preview({
  item,
  settings,
  code,
  setCode,
}: {
  item: Item;
  settings: Settings;
  code: boolean;
  setCode: (v: boolean) => void;
}) {
  const host = useRef<HTMLDivElement>(null),
    frame = useRef<HTMLDivElement>(null),
    player = useRef<WallpaperPlayer | null>(null);
  const [playing, setPlaying] = useState(true),
    [visible, setVisible] = useState(true),
    [full, setFull] = useState(false);
  const [result, setResult] = useState<{
    state: PlayerState;
    message?: string;
  }>({ state: "loading" });
  useEffect(() => {
    player.current = new WallpaperPlayer(host.current!, (state, message) =>
      setResult((prev) =>
        prev.state === state && prev.message === message
          ? prev
          : { state, message },
      ),
    );
    const vis = window.wallpaper.onVisibility(setVisible);
    const changed = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", changed);
    return () => {
      vis();
      document.removeEventListener("fullscreenchange", changed);
      player.current?.destroy();
    };
  }, []);
  useEffect(() => {
    if (item.kind === "video" || item.kind === "scene")
      player.current?.update(
        {
          key: item.id + "@" + (item.mediaRevision || ""),
          url: "wallasset://library/" + item.id + "/media?v=" + (item.mediaRevision || ""),
          kind: item.kind,
        },
        settings,
        playing && visible,
        !code,
      );
  }, [item.id, item.kind, item.mediaRevision, settings, playing, visible, code]);
  return (
    <div className="preview-frame" ref={frame}>
      <div className="screen">
        <div className="wall-layer" ref={host} />
        {code && <CodeSample />}
        <div className="preview-tools">
          <div className="segmented">
            <button aria-pressed={!code} onClick={() => setCode(false)}>
              <Eye size={14} /> 原画
            </button>
            <button aria-pressed={code} onClick={() => setCode(true)}>
              <Code2 size={15} /> 整窗预览
            </button>
          </div>
        </div>
        {result.state !== "ready" && (
          <div className="screen-message" role="status">
            {result.state === "loading" ? "正在读取首帧…" : result.message}
          </div>
        )}
        <div className="transport">
          <button
            className="transport-button"
            onClick={() => setPlaying(!playing)}
            aria-label={playing ? "暂停预览" : "继续播放"}
          >
            {playing ? (
              <Pause size={15} fill="currentColor" />
            ) : (
              <Play size={15} fill="currentColor" />
            )}
          </button>
          <span className="transport-state">
            <i className={result.state === "ready" && playing ? "pulse" : ""} />
            {result.state === "error"
              ? "播放失败"
              : result.state === "loading"
                ? "正在加载"
                : playing
                  ? "正在试播"
                  : "已暂停"}
          </span>
          <div className="transport-right">
            <VolumeX size={16} aria-label="静音" />
            <button
              aria-label={full ? "退出全屏" : "全屏预览"}
              onClick={() => {
                void (full
                  ? document.exitFullscreen()
                  : frame.current?.requestFullscreen());
              }}
            >
              {full ? <Minimize size={16} /> : <Maximize size={16} />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
