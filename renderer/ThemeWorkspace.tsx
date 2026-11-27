import { useEffect, useRef, useState } from "react";
import { Bold, Braces, Check, Code2, Copy, FolderOpen, Palette, RotateCcw, Type, X } from "lucide-react";
import type { Item, Settings } from "../shared/model";
import { colorLabels, type TextTheme, type ThemeColors, type ThemeColor, type ThemeFile, type ThemeFont } from "../shared/text-theme";
import { Preview } from "./Preview";
import "./theme.css";

const palettes: Record<string, ThemeColors> = {
  "湖上薄暮": { foreground: "#E2EEE9", lineNumber: "#91A5A1", cursor: "#ADDDD0", selection: "#85BAAD",
    comment: "#A8B9A3", keyword: "#D8B8E8", string: "#B9DBA9", number: "#E8C792", function: "#AED6E2", type: "#9ED8C9" },
  "琥珀灯火": { foreground: "#F4E6CF", lineNumber: "#B5A18C", cursor: "#FFD596", selection: "#C99563",
    comment: "#B8AD9A", keyword: "#F4AC94", string: "#D4DBA4", number: "#F2CB88", function: "#A7D4DB", type: "#DDC1E9" },
  "晴昼墨色": { foreground: "#243540", lineNumber: "#52636B", cursor: "#17475D", selection: "#56839C",
    comment: "#4F655A", keyword: "#703E7A", string: "#315E40", number: "#7C4E17", function: "#1E5678", type: "#306761" },
};
const editorColors: ThemeColor[] = ["foreground", "lineNumber", "cursor", "selection"];
const syntaxColors: ThemeColor[] = ["comment", "keyword", "string", "number", "function", "type"];
const tabs = [{ name: "字体", icon: Type }, { name: "配色", icon: Palette }, { name: "JSON", icon: Braces }] as const;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
function withField<T extends object, K extends keyof T>(group: T, key: K, value: T[K] | undefined): T {
  const copy = { ...group };
  if (value === undefined) delete copy[key];
  else copy[key] = value;
  return copy;
}

export function ThemeWorkspace({ item, settings, file, active, onFile, onClose }: {
  item: Item; settings: Settings; file: ThemeFile; active: boolean;
  onFile: (file: ThemeFile) => void; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [base, setBase] = useState(file), [draft, setDraft] = useState(file.document);
  const [tab, setTab] = useState<(typeof tabs)[number]["name"]>("字体");
  const [fontScope, setFontScope] = useState<"font" | "workbench">("font");
  const editorFont = fontScope === "font";
  const face: ThemeFont = draft[fontScope] || {};
  const [busy, setBusy] = useState(false), [discard, setDiscard] = useState(false);
  const [message, setMessage] = useState("");
  const dirty = !same(draft, base.document);
  const conflict = file.revision !== base.revision && !same(file.document, base.document);
  function load(next: ThemeFile) { setBase(next); setDraft(next.document); setDiscard(false); setMessage(""); }
  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    if (file.revision === base.revision) return;
    if (!dirty) load(file);
    else if (same(file.document, base.document)) setBase(file);
  }, [file, base, dirty]);
  function change(next: TextTheme) { setDraft(next); setDiscard(false); setMessage(""); }
  function font<K extends keyof ThemeFont>(key: K, value: ThemeFont[K]) {
    change({ ...draft, [fontScope]: withField(face, key, value) });
  }
  function color(key: ThemeColor, value?: string) {
    change({ ...draft, colors: withField(draft.colors || {}, key, value) });
  }
  async function save() {
    setBusy(true);
    try {
      const next = await window.wallpaper.saveTheme(item.id, draft, base.revision);
      load(next); onFile(next); setMessage("主题已保存");
    } catch (error) {
      setMessage((error as Error).message);
      onFile(await window.wallpaper.readTheme(item.id));
    } finally { setBusy(false); }
  }
  async function agentFile(copy: boolean) {
    try {
      if (copy) await window.wallpaper.copyThemePath(item.id);
      else await window.wallpaper.revealTheme(item.id);
      onFile(await window.wallpaper.readTheme(item.id));
      setMessage(copy ? "已复制主题 JSON 路径" : "已在文件夹中定位主题 JSON");
    } catch (error) { setMessage((error as Error).message); }
  }
  function close() { if (dirty) setDiscard(true); else onClose(); }
  function colorRow(key: ThemeColor) {
    const value = draft.colors?.[key];
    return <div className="color-row" key={key}>
      <label htmlFor={"hex-" + key}>{colorLabels[key]}</label>
      <div className="swatch-field">
        <input type="color" aria-label={colorLabels[key] + "拾色器"}
          value={value && /^#[a-f\d]{6}$/i.test(value) ? value : palettes["湖上薄暮"][key]}
          onChange={e => color(key, e.target.value.toUpperCase())} />
        <input id={"hex-" + key} placeholder="继承" spellCheck={false} maxLength={7}
          value={value || ""} onChange={e => color(key, e.target.value || undefined)} />
      </div>
      <button className="inherit-field" title={"恢复继承" + colorLabels[key]} aria-label={"恢复继承" + colorLabels[key]}
        disabled={!value} onClick={() => color(key)}><RotateCcw size={13} /></button>
    </div>;
  }
  return <dialog className="theme-dialog" aria-labelledby="theme-title" ref={dialog}
    onCancel={e => { e.preventDefault(); close(); }}>
    <header className="theme-head">
      <div><p className="theme-item-name">{item.title}</p><h2 id="theme-title">文字主题</h2></div>
      <button className="icon-button" aria-label="关闭文字主题" onClick={close}><X size={19} /></button>
    </header>
    <div className="theme-body">
      <section className="specimen-column" aria-label="壁纸上的代码样张">
        <div className="theme-section-label"><Code2 size={16} /> 代码样张 <span>TypeScript</span></div>
        <Preview item={item} settings={settings} code setCode={() => {}} theme={draft} specimen />
        <p className="theme-hint">样张使用这张壁纸的强度和模糊。继承项在此使用示例样式，在编辑器中使用你的 VS Code 设置。</p>
      </section>
      <section className="theme-controls">
        <div className="theme-enable">
          <label htmlFor="theme-enable">启用专属主题</label>
          <button id="theme-enable" type="button" role="switch" aria-checked={draft.enabled}
            onClick={() => change({ ...draft, enabled: !draft.enabled })}><i /></button>
        </div>
        <div className="theme-tabs" aria-label="主题设置分组" role="group">
          {tabs.map(({name, icon: Icon}) => <button key={name} aria-pressed={tab === name}
            onClick={() => setTab(name)}><Icon size={15}/>{name}</button>)}
        </div>
        {tab === "字体" && <>
          <div className="font-scope" role="group" aria-label="字体作用范围">
            <button aria-pressed={editorFont} onClick={() => setFontScope("font")}>代码编辑器</button>
            <button aria-pressed={!editorFont} onClick={() => setFontScope("workbench")}>工作台界面</button>
          </div>
          <fieldset disabled={!draft.enabled} className="theme-fields">
          <label className="theme-input">字体族<input list="theme-font-list" value={face.family || ""} maxLength={200}
            placeholder={editorFont ? "继承编辑器字体" : "继承工作台系统字体"} onChange={e => font("family", e.target.value || undefined)}/></label>
          <datalist id="theme-font-list">{(editorFont ? ["Cascadia Code", "Consolas", "JetBrains Mono", "Fira Code", "Sarasa Mono SC"]
            : ["Microsoft YaHei UI", "Segoe UI", "Segoe UI Variable Text", "Microsoft JhengHei UI"]).map(name => <option key={name} value={name}/>)}</datalist>
          <p className="theme-hint">{editorFont ? "可输入本机字体，用英文逗号排列备用字体。" : "用于资源管理器、标签、菜单和状态栏。可用英文逗号列出备用字体。"}</p>
          {editorFont && <div className="theme-metrics">
            <label className="theme-input">字号（px）<input type="number" min={8} max={48} placeholder="继承"
              value={draft.font?.size ?? ""} onChange={e => font("size", e.target.value === "" ? undefined : Number(e.target.value))}/></label>
            <label className="theme-input">行高（px）<input type="number" min={8} max={96} placeholder="继承"
              value={draft.font?.lineHeight ?? ""} onChange={e => font("lineHeight", e.target.value === "" ? undefined : Number(e.target.value))}/></label>
          </div>}
          <div className="font-weight-row">
          <label className="theme-input">字重<select value={face.weight ?? ""} onChange={e => font("weight", Number(e.target.value) || undefined)}>
            <option value="">继承{editorFont ? "编辑器" : "工作台"}字重</option>{[100,200,300,400,500,600,700,800,900].map(n =>
              <option key={n} value={n}>{n}{n === 400 ? " · 常规" : n === 700 ? " · 粗体" : ""}</option>)}</select></label>
          <button type="button" disabled={face.weight === 700} onClick={() => font("weight", 700)}
            aria-label={editorFont ? "加粗代码文字" : "加粗工作台文字"}><Bold size={14}/>加粗</button>
          </div>
        </fieldset></>}
        {tab === "配色" && <fieldset disabled={!draft.enabled} className="theme-fields">
          <label className="theme-input">配色预设<select value="" onChange={e => change({ ...draft, colors: { ...palettes[e.target.value] } })}>
            <option value="" disabled>选择一组起始配色…</option>{Object.keys(palettes).map(name => <option key={name}>{name}</option>)}</select></label>
          <h3>编辑器</h3>{editorColors.map(colorRow)}
          <h3>语法高亮</h3>{syntaxColors.map(colorRow)}
        </fieldset>}
        {tab === "JSON" && <div className="theme-json">
          <h3>主题配置文件</h3><p className="theme-hint">把文件路径交给 Codex 或 AGY。保存合法的 JSON 后，使用这张壁纸的窗口会自动读取。</p>
          <code className="theme-path">{file.path}</code>
          <div className="theme-file-actions">
            <button onClick={() => void agentFile(true)}><Copy size={14}/>复制路径</button>
            <button onClick={() => void agentFile(false)}><FolderOpen size={15}/>定位文件</button>
          </div>
          <h3>{dirty ? "当前草稿" : "当前配置"}</h3><pre>{JSON.stringify(draft, null, 2)}</pre>
        </div>}
      </section>
    </div>
    <footer className="theme-footer">
      <div role="status" className={file.error || conflict || discard ? "theme-warning" : ""}>
        {discard ? "有尚未保存的主题更改。" : file.error ? "JSON 无效：" + file.error
          : conflict ? "磁盘配置已更新。重新载入后可继续编辑。" : message || (dirty ? "有未保存的更改" : active ? "保存后同步到使用此壁纸的窗口" : "保存后随这张壁纸一起应用")}
      </div>
      {discard ? <><button onClick={() => setDiscard(false)}>继续编辑</button><button onClick={onClose}>放弃更改</button></>
        : <>{conflict && <button onClick={() => load(file)}>重新载入</button>}
          <button className="apply" disabled={!dirty || busy || conflict || !!file.error} onClick={() => void save()}><Check size={15}/>保存主题</button></>}
    </footer>
  </dialog>;
}
