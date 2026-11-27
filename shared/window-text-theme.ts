import type { TextTheme } from "./text-theme.js";

// The workbench adapter supplies only the current window's in-memory configuration layer.
export interface WindowSettings {
  read(key: string): unknown;
  effective(key: string): unknown;
  write(key: string, value: unknown): Promise<void>;
}
type Value = string | number;
interface Change { path: string[]; value: Value }
const isObject = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v);

function at(value: unknown, path: string[]): unknown {
  for (const key of path) value = isObject(value) ? value[key] : undefined;
  return value;
}
function replace(value: unknown, path: string[], next: unknown): unknown {
  if (!path.length) return next;
  const [head, ...tail] = path;
  const copy = isObject(value) ? { ...value } : {};
  const child = replace(copy[head], tail, next);
  if (child === undefined) delete copy[head];
  else copy[head] = child;
  return Object.keys(copy).length ? copy : undefined;
}
function settingsForTheme(theme: TextTheme | undefined, service: WindowSettings) {
  const result = new Map<string, Change[]>();
  if (!theme?.enabled) return result;
  const { font = {}, colors = {} } = theme;
  for (const [key, value] of Object.entries({
    "editor.fontFamily": font.family, "editor.fontSize": font.size,
    "editor.fontWeight": font.weight && String(font.weight), "editor.lineHeight": font.lineHeight,
  })) {
    if (value !== undefined) result.set(key, [{ path: [], value }]);
  }
  function colorsFor(key: string, mapping: Record<string, string | undefined>, prefix: string[] = []) {
    const effective = service.effective(key);
    // Theme-scoped customizations are evaluated after unscoped rules by VS Code.
    const scopes = isObject(effective) ? Object.keys(effective).filter(s => s.startsWith("[") && s.endsWith("]")) : [];
    const changes: Change[] = [];
    for (const [name, color] of Object.entries(mapping)) {
      if (!color) continue;
      for (const scope of [undefined, ...scopes]) {
        const leaf = [...(scope ? [scope] : []), ...prefix, name];
        // TextMate and semantic rules can also carry italics, bold and other styles.
        if (isObject(at(effective, leaf))) leaf.push("foreground");
        changes.push({ path: leaf, value: color });
      }
    }
    if (changes.length) result.set(key, changes);
  }
  colorsFor("workbench.colorCustomizations", {
    "editor.foreground": colors.foreground, "editorCursor.foreground": colors.cursor,
    "editorLineNumber.foreground": colors.lineNumber, "editorLineNumber.activeForeground": colors.lineNumber,
    "editor.selectionBackground": colors.selection && colors.selection + "55",
  });
  colorsFor("editor.tokenColorCustomizations", {
    comments: colors.comment, keywords: colors.keyword, strings: colors.string,
    numbers: colors.number, functions: colors.function, types: colors.type,
  });
  colorsFor("editor.semanticTokenColorCustomizations", {
    comment: colors.comment, keyword: colors.keyword, string: colors.string, number: colors.number,
    function: colors.function, method: colors.function, type: colors.type, class: colors.type,
    enum: colors.type, interface: colors.type, struct: colors.type, typeParameter: colors.type,
  }, ["rules"]);
  return result;
}

export class WindowTextTheme {
  private previous = new Map<string, { before: unknown; after: unknown; changes: Change[] }>();
  // A focus update and a wallpaper change can arrive while configuration events are firing.
  private pending = Promise.resolve();
  apply(service: WindowSettings, theme?: TextTheme) {
    const job = this.pending.then(async () => {
      const next = settingsForTheme(theme, service);
      for (const key of new Set([...this.previous.keys(), ...next.keys()])) {
        const live = service.read(key);
        const old = this.previous.get(key);
        let base = live;
        if (old) {
          if (JSON.stringify(live) === JSON.stringify(old.after)) base = old.before;
          else for (const change of old.changes) {
            if (at(live, change.path) === change.value)
              base = replace(base, change.path, at(old.before, change.path));
          }
        }
        const changes = next.get(key) ?? [];
        let after = base;
        for (const change of changes) after = replace(after, change.path, change.value);
        if (JSON.stringify(after) !== JSON.stringify(live)) await service.write(key, after);
        if (changes.length) this.previous.set(key, { before: base, after, changes });
        else this.previous.delete(key);
      }
    });
    this.pending = job.catch(() => {});
    return job;
  }
}
