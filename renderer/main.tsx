import { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  ArrowUpRight,
  Check,
  ChevronDown,
  CircleAlert,
  Clapperboard,
  Film,
  FolderOpen,
  FolderPlus,
  Layers3,
  Library,
  Monitor,
  PauseCircle,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Trash2,
  Type,
  X,
} from "lucide-react";
import {
  settingsFor,
  type Bridge,
  type Item,
  type Kind,
  type Settings,
  type Studio,
} from "../shared/model";
import { Preview } from "./Preview";
import { Controls } from "./Controls";
import { ThemeWorkspace } from "./ThemeWorkspace";
import type { ThemeFile } from "../shared/text-theme";
import appIcon from "../assets/brand/vesper-drift.png";
import "./studio.css";
declare global {
  interface Window {
    wallpaper: Bridge;
  }
}
const kindName = {
  video: "视频",
  scene: "场景",
  web: "网页",
  application: "应用",
  other: "其他",
};
const originName = { project: "本地作品", file: "本地文件", bundled: "内置壁纸" };
const statusLabel = {
  waiting: "等待配置",
  loading: "正在加载",
  shown: "已显示",
  paused: "已暂停",
  disabled: "已停用",
  unsupported: "整窗背景暂不可用",
  error: "加载失败",
};

function App() {
  const [state, setState] = useState<Studio | null>(null),
    [selected, select] = useState(""),
    [search, setSearch] = useState(""),
    [kind, setKind] = useState<Kind | "all">("all");
  const [menu, setMenu] = useState(false),
    [details, setDetails] = useState(false),
    [drawer, setDrawer] = useState(false),
    [code, setCode] = useState(false),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  const [drafts, setDrafts] = useState<Record<string, Settings>>({});
  const [themeOpen, setThemeOpen] = useState(false), [themeFile, setThemeFile] = useState<ThemeFile>();
  const themeRead = useRef(0);
  function acceptTheme(file: ThemeFile) {
    ++themeRead.current;
    setThemeFile(file);
  }
  useEffect(() => {
    setThemeOpen(false);
    setThemeFile(undefined);
    if (!selected) return;
    const read = async () => {
      const request = ++themeRead.current;
      try {
        const next = await window.wallpaper.readTheme(selected);
        if (request !== themeRead.current) return;
        setThemeFile(old => old?.document.wallpaperId === selected && old.revision === next.revision ? old
          : next.error && old?.document.wallpaperId === selected ? { ...next, document: old.document } : next);
      } catch (e) { if (request === themeRead.current) setNotice(String(e)); }
    };
    void read();
    const timer = setInterval(() => void read(), 1600);
    window.addEventListener("focus", read);
    return () => { ++themeRead.current; clearInterval(timer); window.removeEventListener("focus", read); };
  }, [selected]);
  const initiated = useRef(false),
    version = useRef(0),
    input = useRef<HTMLInputElement>(null);
  const refresh = useCallback(async () => {
    const token = ++version.current;
    try {
      const data = await window.wallpaper.read();
      if (token !== version.current) return;
      setState(data);
      if (!initiated.current) {
        initiated.current = true;
        setDrafts(data.drafts);
      }
      select((previous) => data.items.some((item) => item.id === previous)
        ? previous : data.activeId || data.items[0]?.id || "");
    } catch (e) {
      setNotice(String(e));
    }
  }, []);
  useEffect(() => {
    void refresh();
    const remove = window.wallpaper.onState(() => {
      void refresh();
    });
    const timer = setInterval(() => void refresh(), 3500);
    return () => {
      remove();
      clearInterval(timer);
    };
  }, [refresh]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 6000);
    return () => clearTimeout(timer);
  }, [notice]);
  const item = state?.items.find((i) => i.id === selected);
  const current = item
    ? drafts[item.id] ||
      (state?.activeId === item.id && state.profile
        ? {
            appearance: state.profile.appearance,
            playback: state.profile.playback,
            properties: state.profile.source?.properties || {},
          }
        : settingsFor(item))
    : undefined;
  const active = Boolean(
    state?.profile?.enabled && state.activeId === selected,
  );
  async function perform(action: () => Promise<unknown>, message?: string) {
    try {
      await action();
      if (message) setNotice(message);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    }
  }
  const apply = () => {
    if (item && !item.unavailable && current)
      void perform(
        () => window.wallpaper.apply(item.id, current),
        "已保存当前配置",
      );
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (themeOpen) return;
      if (e.ctrlKey && e.key.toLowerCase() === "f") {
        e.preventDefault();
        input.current?.focus();
      }
      if (e.ctrlKey && e.key === "Enter") {
        e.preventDefault();
        apply();
      }
      if (e.key === "Escape") {
        setMenu(false);
        setDrawer(false);
        setDetails(false);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  async function pick() {
    setMenu(false);
    setBusy(true);
    await perform(async () => {
      const result = await window.wallpaper.pickRoot();
      if (result.canceled) return;
      await refresh();
      setKind("all");
      setSearch("");
      setNotice(
        result.count
          ? "素材库已连接，发现 " + result.count + " 个作品"
          : "目录已连接，等待作品加入",
      );
    });
    setBusy(false);
  }
  function update(next: Settings, finish: boolean, look = false) {
    if (!item) return;
    setDrafts((prev) => ({ ...prev, [item.id]: next }));
    if (look) setCode(true);
    void perform(() => window.wallpaper.edit(item.id, next, finish));
  }
  const items = (state?.items || []).filter(
    (i) =>
      (kind === "all" || i.kind === kind) &&
      i.title.toLowerCase().includes(search.toLowerCase()),
  );
  const sessions = state?.sessions || [],
    shown = sessions.filter(
      (s) =>
        s.appliedChangeId === state?.profile?.changeId &&
        (s.status === "shown" || s.status === "paused"),
    ).length;
  const failures = sessions.filter(
    (s) => s.status === "unsupported" || s.status === "error",
  );
  const liveLabel = shown
    ? shown + " 个窗口已应用"
    : failures.length
      ? "编辑器报告兼容性问题"
      : sessions.length
        ? sessions.length + " 个编辑器窗口"
        : "等待 VS Code 连接";
  const saved = state?.profile
    ? state.profile.enabled
      ? "配置已保存"
      : "背景已停用"
    : "尚未应用";
  const firstError = state?.issue;
  function libraryRow(i: Item, index: number) {
    return (
      <button
        role="option"
        aria-selected={i.id === selected}
        className={"library-row " + (i.id === selected ? "selected" : "")}
        key={i.id}
        onClick={() => select(i.id)}
        onKeyDown={(e) => {
          const delta =
            e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
          if (!delta) return;
          e.preventDefault();
          const next = items[index + delta];
          if (next) {
            select(next.id);
            const node = e.currentTarget.parentElement?.children[
              index + delta
            ] as HTMLElement;
            node?.focus();
          }
        }}
      >
        <span className="thumb">
          {i.preview ? (
            <img src={i.preview} alt="" loading="lazy" />
          ) : (
            <Clapperboard size={21} />
          )}
        </span>
        <span className="row-copy">
          <strong>{i.title}</strong>
          <small>
            {kindName[i.kind]}
            <span>·</span>
            {originName[i.origin]}
          </small>
        </span>
        {state?.activeId === i.id && state.profile?.enabled && (
          <Check size={13} aria-label="当前配置" />
        )}
      </button>
    );
  }
  return (
    <div className="application">
      <header className="topbar">
        <div className="brand">
          <img className="brandmark" src={appIcon} alt="" width={34} height={34} />
          <strong>
            Vesper <span>Drift</span>
          </strong>
        </div>
        <button
          className="connection"
          aria-expanded={details}
          onClick={() => setDetails(!details)}
        >
          <i className={shown ? "connected" : ""} />
          {liveLabel}
          <ChevronDown size={12} />
        </button>
        {details && (
          <div className="status-pop">
            <h3>编辑器窗口</h3>
            {sessions.length ? (
              sessions.map((s, i) => (
                <p key={s.instanceId}>
                  <strong>
                    {s.windowLabel || "窗口 " + (i + 1)} · {statusLabel[s.status]}
                  </strong>
                  {s.instanceId === state?.profile?.windowRouting?.target && <small>本次应用的窗口</small>}
                  {s.reason && <small>{s.reason}</small>}
                </p>
              ))
            ) : (
              <p>安装插件后打开一个 VS Code 窗口，即可在此查看回执。</p>
            )}
          </div>
        )}
      </header>
      <div className="work">
        <aside className="library">
          <div className="panel-title">
            <h2>
              <Library size={18} />
              素材库
            </h2>
            <button
              className="icon-button add-square"
              aria-label="添加素材库根目录"
              onClick={() => void pick()}
              disabled={busy}
              title="添加素材库根目录"
            >
              <Plus size={17} />
            </button>
          </div>
          <label className="search">
            <Search size={15} />
            <input
              ref={input}
              aria-label="搜索作品"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索作品…"
            />
            {search && (
              <button aria-label="清空搜索" onClick={() => setSearch("")}>
                <X size={13} />
              </button>
            )}
          </label>
          <div className="filters" role="group" aria-label="素材类型">
            {(["all", "scene", "video"] as const).map((k) => (
              <button
                key={k}
                aria-pressed={kind === k}
                onClick={() => setKind(k)}
              >
                {k === "all" ? "全部" : kindName[k]}
              </button>
            ))}
          </div>
          <div className="library-caption">
            我的作品<span>{state?.items.length || 0}</span>
          </div>
          <div className="library-list" role="listbox" aria-label="作品列表">
            {items.map(libraryRow)}
            {!items.length && !!state?.items.length && <p className="empty">没有匹配的作品</p>}
          </div>
          <div className="library-bottom">
            {state?.roots.length ? (
              <button
                className="import"
                onClick={() => setMenu(!menu)}
                aria-expanded={menu}
              >
                <FolderOpen size={16} />
                库目录 · {state.roots.length}
                <ChevronDown size={13} />
              </button>
            ) : (
              <>
                <p className="root-help">
                  选择 Wallpaper Engine 安装目录或媒体库，自动读取作品和封面。
                </p>
                <button
                  className="import"
                  onClick={() => void pick()}
                  disabled={busy}
                >
                  <FolderPlus size={16} />
                  {busy ? "正在扫描…" : "添加库目录"}
                </button>
              </>
            )}
          </div>
          {menu && (
            <>
              <button
                className="dismiss"
                aria-label="关闭库目录"
                onClick={() => setMenu(false)}
              />
              <div className="import-menu root-menu">
                <strong>已连接的目录</strong>
                {state?.roots.map((r) => (
                  <div className="root-entry" key={r.id}>
                    <div title={r.path}>
                      <b>{r.name}</b>
                      <small>
                        {r.scanning
                          ? "扫描中…"
                          : r.issue || r.count + " 个作品"}
                      </small>
                    </div>
                    <button
                      aria-label={"移除目录 " + r.name}
                      title="断开此目录"
                      onClick={() =>
                        void perform(async () => {
                          await window.wallpaper.removeRoot(r.id);
                          await refresh();
                          setMenu(false);
                        })
                      }
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
                <button
                  onClick={() =>
                    void perform(async () => {
                      await window.wallpaper.rescan();
                      setNotice("素材库已刷新");
                    })
                  }
                >
                  <RefreshCw size={15} />
                  重新扫描
                </button>
                <button onClick={() => void pick()}>
                  <FolderPlus size={15} />
                  添加库目录
                </button>
              </div>
            </>
          )}
        </aside>
        <main className="workspace">
          <div className="workspace-head">
            <div className="section-heading">
              <span className="section-icon">
                <Monitor size={16} />
              </span>
              预览工作区
            </div>
            <div className="workspace-actions">
            <button className="theme-open" disabled={!item || !!item.unavailable || themeFile?.document.wallpaperId !== selected}
              onClick={() => setThemeOpen(true)}><Type size={15} />文字主题</button>
            <button
              className="drawer-open"
              onClick={() => setDrawer(!drawer)}
              aria-label="打开参数面板"
            >
              <SlidersHorizontal size={16} />
              参数
            </button>
            </div>
          </div>
          {item && current ? (
            <>
              <div className="asset-heading">
                <div>
                  <h1>{item.title}</h1>
                  <div className="asset-meta">
                    <span>
                      {item.kind === "video" ? (
                        <Film size={14} />
                      ) : (
                        <Layers3 size={14} />
                      )}{" "}
                      {kindName[item.kind]}壁纸
                    </span>
                    <i />
                    {originName[item.origin]}
                  </div>
                </div>
                {active && (
                  <span className="active-tag">
                    <Check size={13} />
                    当前配置
                  </span>
                )}
              </div>
              {item.unavailable ? (
                <div className="cover-screen">
                  {item.preview && (
                    <img src={item.preview} alt={item.title + " 封面"} />
                  )}
                  <span>{item.unavailable}</span>
                </div>
              ) : !themeOpen && (
                <Preview
                  item={item}
                  settings={current}
                  code={code}
                  setCode={setCode}
                  theme={themeFile?.document.wallpaperId === selected ? themeFile.document : undefined}
                />
              )}
              <div className="source-info">
                <div className="file-symbol">
                  <FolderOpen size={19} />
                </div>
                <div>
                  <small>素材入口</small>
                  <strong>{item.entry}</strong>
                </div>
              </div>
            </>
          ) : (
            <div className="loading">
              {state ? (state.roots.length ? "等待库目录中的作品…" : "添加库目录后即可预览壁纸") : (notice || "正在打开素材库…")}
            </div>
          )}
        </main>
        {drawer && (
          <button
            className="drawer-shade"
            aria-label="收起参数面板"
            onClick={() => setDrawer(false)}
          />
        )}
        <aside className={"inspector " + (drawer ? "drawer" : "")}>
          {item && current && !item.unavailable && (
            <Controls item={item} current={current} update={update} />
          )}
        </aside>
      </div>
      <footer className="footer">
        <div className="save-state">
          <Activity size={16} />
          <span>{saved}</span>
          {firstError && (
            <button title={firstError} onClick={() => setNotice(firstError)}>
              <CircleAlert size={15} />
            </button>
          )}
        </div>
        <div className="footer-actions">
          <button
            className="disable"
            onClick={() =>
              void perform(() => window.wallpaper.disable(), "已停用编辑器背景")
            }
            disabled={!state?.profile?.enabled}
          >
            <PauseCircle size={15} />
            停用背景
          </button>
          <button
            className="apply"
            disabled={!item || !!item.unavailable}
            onClick={apply}
          >
            应用到 VS Code <ArrowUpRight size={16} />
          </button>
        </div>
      </footer>
      {themeOpen && item && current && themeFile?.document.wallpaperId === item.id &&
        <ThemeWorkspace key={item.id} item={item} settings={current} active={active} file={themeFile}
          onFile={acceptTheme} onClose={() => setThemeOpen(false)} />}
      {notice && (
        <div role="status" className="toast">
          {notice}
          <button onClick={() => setNotice("")} aria-label="关闭提示">
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
