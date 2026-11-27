import { createHash, randomUUID } from "node:crypto";
import { watch, type FSWatcher } from "node:fs";
import * as fs from "node:fs/promises";
import path from "node:path";
import {
  atomicJson,
  checkProfile,
  isMissing,
  libraryId,
  readJson,
  sequence,
  sourceFile,
} from "../shared/files";
import {
  defaults,
  normalizeBlur,
  profileForWindow,
  sourceKey,
  wallpaperSnapshot,
  type LibraryEntry,
  type LibraryRoot,
  type Profile,
  type Session,
  type Settings,
  type Studio,
} from "../shared/model";
import { discover, loadBundledVideo, makeSource } from "./catalog";
import { prepareThemes, readTheme, saveTheme } from "../shared/theme-files";
import type { TextTheme } from "../shared/text-theme";
import { scanLibrary } from "./roots";
interface RootRecord extends LibraryRoot {
  members: string[];
}

export class WallpaperStudio {
  readonly items = new Map<string, LibraryEntry>();
  private roots = new Map<string, RootRecord>();
  private pendingScans = new Map<string, Promise<number>>();
  private observers = new Map<
    string,
    { watchers: FSWatcher[]; timer?: NodeJS.Timeout }
  >();
  private legacy = new Set<string>();
  private closed = false;
  private drafts: Record<string, Settings> = {};
  private profile: Profile | null = null;
  private scheduled?: ReturnType<typeof setTimeout>;
  private pendingId?: string;
  private dirty = false;
  private issue?: string;
  private indexContents?: string;
  private run = sequence();
  constructor(
    readonly dir: string,
    private notify: () => void,
    private steamHome?: string,
  ) {}
  private get stateFile() {
    return path.join(this.dir, "library.json");
  }
  private get profileFile() {
    return path.join(this.dir, "profile.json");
  }
  async open(bundledDirectory?: string) {
    await fs.mkdir(path.join(this.dir, "sessions"), { recursive: true });
    let legacyBlur = false;
    try {
      const saved = await readJson(this.stateFile);
      if (![1, 2].includes(saved.version) || !Array.isArray(saved.items))
        throw Error("素材库格式无效");
      for (const item of saved.items)
        if (
          item &&
          typeof item.id === "string" &&
          typeof item.root === "string" &&
          item.origin !== "demo" && item.origin !== "bundled"
        )
          this.items.set(item.id, item);
      this.legacy = new Set(
        saved.version === 1 ? [...this.items.keys()] : saved.legacy || [],
      );
      for (const r of saved.roots || [])
        if (
          typeof r.path === "string" &&
          path.isAbsolute(r.path) &&
          Array.isArray(r.members)
        )
          this.roots.set(r.id, { ...r, scanning: false });
      this.drafts = saved.drafts || {};
      legacyBlur = saved.blurControl !== "percent";
    } catch (e) {
      if (!isMissing(e)) this.issue = "素材库读取失败：" + String(e);
    }
    try {
      const current = await readJson(this.profileFile);
      checkProfile(current);
      this.profile = current;
    } catch (e) {
      if (!isMissing(e)) this.issue = "上次的配置读取失败：" + String(e);
    }
    await this.normalizeSavedBlur(legacyBlur);
    await this.restoreLegacyMedia();
    if (bundledDirectory) {
      try {
        const item = await loadBundledVideo(bundledDirectory, this.dir);
        this.items.set(item.id, item);
      } catch (error) {
        this.issue ??= "内置壁纸加载失败：" + String(error);
      }
    }
    await prepareThemes(this.dir);
    await this.writeThemeIndex();
  }
  private async writeThemeIndex() {
    const wallpapers = [...this.items.values()].map(({ id, title, kind, root, entry, cover, unavailable }) => ({
      id, title, kind, media: unavailable ? null : path.join(root, entry), unavailable,
      preview: cover ? path.join(root, cover) : null, themeFile: id + ".json",
    }));
    const contents = JSON.stringify(wallpapers);
    if (contents === this.indexContents) return;
    await atomicJson(path.join(this.dir, "themes", "index.json"), { version: 1, wallpapers });
    this.indexContents = contents;
  }
  readTheme(id: string) {
    if (!this.items.has(id)) throw Error("请先选择素材库中的作品");
    return readTheme(this.dir, id);
  }
  saveTheme(id: string, document: TextTheme, revision: string | null) {
    return this.run(() => {
      if (!this.items.has(id)) throw Error("壁纸已移出素材库");
      return saveTheme(this.dir, id, document, revision);
    });
  }
  themeForAgent(id: string) {
    return this.run(async () => {
      const file = await this.readTheme(id);
      if (file.revision === null) await saveTheme(this.dir, id, file.document, null);
      return file.path;
    });
  }
  private async normalizeSavedBlur(legacy: boolean) {
    let draftsChanged = false;
    for (const draft of Object.values(this.drafts)) {
      if (!Number.isFinite(draft?.appearance?.blurPx)) continue;
      const appearance = normalizeBlur(draft.appearance, legacy);
      if (appearance !== draft.appearance) {
        draft.appearance = appearance;
        draftsChanged = true;
      }
    }
    if (this.profile) {
      const changes = new Map<string, string>();
      for (const snapshot of [this.profile, ...Object.values(this.profile.windowRouting?.profiles ?? {})]) {
        const appearance = normalizeBlur(snapshot.appearance, legacy);
        if (appearance === snapshot.appearance) continue;
        const id = changes.get(snapshot.changeId) ?? randomUUID();
        changes.set(snapshot.changeId, id);
        snapshot.changeId = id;
        snapshot.appearance = appearance;
      }
      // Migrate the profile first. Repeating the conversion after a crash is safe.
      if (changes.size) await atomicJson(this.profileFile, this.profile);
    }
    if (legacy || draftsChanged) await this.saveLibrary();
  }
  private async restoreLegacyMedia() {
    if (!this.profile) return;
    // Older installations omitted their bundled selection from library.json.
    // Recover it only when an existing profile points to that original local file.
    const suffix = /\/(?:connection wallpaper|vesper drift)-win32-x64\/resources\/app\/assets\/demo$/i;
    let restored = false;
    for (const snapshot of [this.profile, ...Object.values(this.profile.windowRouting?.profiles ?? {})]) {
      const source = snapshot.source;
      if (source?.kind !== "video" || !suffix.test(source.root.replaceAll("\\", "/")) || this.items.has(libraryId(source))) continue;
      try {
        const item = await discover(source.root);
        if (item.unavailable || item.id !== libraryId(source)) continue;
        this.items.set(item.id, item);
        this.legacy.add(item.id);
        restored = true;
      } catch (error) {
        if (!isMissing(error)) this.issue = "旧版作品读取失败：" + String(error);
      }
    }
    if (restored) await this.saveLibrary();
  }
  activeId() {
    const source = this.profile?.source;
    return (
      (source &&
        [...this.items.values()].find((i) => sourceKey(i) === sourceKey(source))
          ?.id) ||
      null
    );
  }
  private async liveSessions(): Promise<Session[]> {
    const sessions: Session[] = [];
    const folder = path.join(this.dir, "sessions");
    const names = await fs.readdir(folder);
    await Promise.all(
      names
        .filter((n) => n.endsWith(".json"))
        .map(async (n) => {
          try {
            const s = await readJson(path.join(folder, n));
            const age = Date.now() - Date.parse(s.lastSeen);
            if (
              s.schemaVersion === 1 &&
              n === s.instanceId + ".json" &&
              age >= -5000 &&
              age < 45000
            )
              sessions.push(s);
          } catch {}
        }),
    );
    return sessions.sort((a, b) => a.instanceId.localeCompare(b.instanceId));
  }
  async snapshot(): Promise<Studio> {
    return {
      items: [...this.items.values()].map(
        ({ root, cover, ...publicItem }) => publicItem,
      ),
      roots: [...this.roots.values()].map(({ members, ...r }) => r),
      activeId: this.activeId(),
      profile: this.profile,
      drafts: this.drafts,
      sessions: await this.liveSessions(),
      issue: this.issue,
    };
  }
  private saveLibrary() {
    return atomicJson(this.stateFile, {
      version: 2,
      blurControl: "percent",
      roots: [...this.roots.values()],
      legacy: [...this.legacy],
      items: [...this.items.values()].filter((item) => item.origin !== "bundled"),
      drafts: this.drafts,
    });
  }
  async attachRoot(location: string) {
    const folder = await fs.realpath(location);
    const id = createHash("sha256")
      .update(folder.toLowerCase())
      .digest("hex")
      .slice(0, 24);
    if (!this.roots.has(id))
      this.roots.set(id, {
        id,
        path: folder,
        name: path.basename(folder) || folder,
        count: 0,
        scanning: false,
        members: [],
      });
    return this.scan(this.roots.get(id)!);
  }
  private prune() {
    const keep = new Set([
      ...this.legacy,
      ...[...this.roots.values()].flatMap((r) => r.members),
    ]);
    for (const [id, item] of this.items)
      if (item.origin !== "bundled" && !keep.has(id)) {
        this.items.delete(id);
        delete this.drafts[id];
      }
  }
  private stopWatch(id: string) {
    const existing = this.observers.get(id);
    if (existing) {
      clearTimeout(existing.timer);
      existing.watchers.forEach((w) => w.close());
      this.observers.delete(id);
    }
  }
  private watchRoot(root: RootRecord, paths: string[]) {
    this.stopWatch(root.id);
    if (this.closed) return;
    const observer: { watchers: FSWatcher[]; timer?: NodeJS.Timeout } = {
      watchers: [],
    };
    this.observers.set(root.id, observer);
    for (const p of paths) {
      try {
        const w = watch(p, { recursive: true, persistent: false }, () => {
          clearTimeout(observer.timer);
          observer.timer = setTimeout(() => {
            if (this.roots.get(root.id) === root)
              void this.scan(root).catch(() => {});
          }, 950);
        });
        w.on("error", () => w.close());
        observer.watchers.push(w);
      } catch {}
    }
  }
  private scan(root: RootRecord): Promise<number> {
    const ongoing = this.pendingScans.get(root.id);
    if (ongoing) return ongoing;
    root.scanning = true;
    this.notify();
    const job = (async () => {
      try {
        const result = await scanLibrary(root.path, this.steamHome);
        return await this.run(async () => {
          if (this.roots.get(root.id) !== root || this.closed) return 0;
          root.members = result.items.map((i) => i.id);
          root.count = root.members.length;
          root.issue = result.unreadable
            ? result.unreadable + " 个目录或清单暂时无法读取"
            : undefined;
          for (const item of result.items) {
            if (this.items.get(item.id)?.origin !== "bundled")
              this.items.set(item.id, item);
            this.legacy.delete(item.id);
          }
          this.prune();
          this.watchRoot(root, result.paths);
          await this.saveLibrary();
          await this.writeThemeIndex();
          return root.count;
        });
      } catch (e) {
        root.issue = "无法扫描此目录：" + String((e as Error).message || e);
        await this.run(() => this.saveLibrary());
        throw e;
      } finally {
        root.scanning = false;
        this.pendingScans.delete(root.id);
        this.notify();
      }
    })();
    this.pendingScans.set(root.id, job);
    return job;
  }
  async rescan() {
    await Promise.allSettled([...this.roots.values()].map((r) => this.scan(r)));
  }
  removeRoot(id: string) {
    return this.run(async () => {
      this.stopWatch(id);
      this.roots.delete(id);
      this.prune();
      await this.saveLibrary();
      await this.writeThemeIndex();
      this.notify();
    });
  }
  close() {
    this.closed = true;
    for (const id of this.observers.keys()) this.stopWatch(id);
    return this.flush();
  }
  private candidate(id: string, settings: Settings, enabled = true): Profile {
    const item = this.items.get(id);
    if (!item) throw Error("请先选择素材库中的作品");
    const result: Profile = {
      schemaVersion: 1,
      changeId: randomUUID(),
      enabled,
      source: makeSource(item, settings),
      appearance: settings.appearance,
      playback: settings.playback,
    };
    checkProfile(result);
    result.appearance = normalizeBlur(result.appearance);
    return result;
  }
  private async publish(value: Profile, adjust = false) {
    const windows = (await this.liveSessions()).filter(s => s.canTarget);
    if (windows.length > 1) {
      // The manager has focus when Apply is pressed. Use the previous editor
      // focus event, giving normal installed windows priority over test hosts.
      windows.sort((a, b) =>
        Number(b.hostKind === "installed") - Number(a.hostKind === "installed") ||
        (b.lastFocusedAt ?? "").localeCompare(a.lastFocusedAt ?? "") ||
        a.instanceId.localeCompare(b.instanceId));
      const previous = this.profile;
      const target = (adjust && windows.find(w => w.instanceId === previous?.windowRouting?.target)) || windows[0];
      const blank: Profile = { ...value, changeId: randomUUID(), enabled: false, source: null };
      value.windowRouting = {
        target: target.instanceId,
        profiles: Object.fromEntries(windows.map(w => [
          w.instanceId,
          w === target ? wallpaperSnapshot(value) : previous ? profileForWindow(previous, w.instanceId) : blank,
        ])),
      };
    }
    checkProfile(value);
    await atomicJson(this.profileFile, value);
    this.profile = value;
    this.issue = undefined;
  }
  private async flushNow() {
    clearTimeout(this.scheduled);
    this.scheduled = undefined;
    if (this.dirty) {
      await this.saveLibrary();
      this.dirty = false;
    }
    const id = this.pendingId;
    if (id && this.profile?.enabled && this.activeId() === id) {
      await this.publish(this.candidate(id, this.drafts[id]), true);
    }
    this.pendingId = undefined;
    this.notify();
  }
  flush() {
    return this.run(() => this.flushNow());
  }
  edit(id: string, settings: Settings, finish: boolean) {
    return this.run(async () => {
      const next = this.candidate(id, settings);
      this.drafts[id] = {
        appearance: next.appearance,
        playback: next.playback,
        properties: next.source?.properties || {},
      };
      this.dirty = true;
      if (this.profile?.enabled && this.activeId() === id) this.pendingId = id;
      if (finish) await this.flushNow();
      else if (!this.scheduled)
        this.scheduled = setTimeout(() => {
          this.flush().catch((e) => {
            this.issue = String(e);
            this.notify();
          });
        }, 120);
    });
  }
  apply(id: string, settings: Settings) {
    return this.run(async () => {
      const next = this.candidate(id, settings);
      await sourceFile(next.source!);
      clearTimeout(this.scheduled);
      this.scheduled = undefined;
      this.drafts[id] = { ...settings, appearance: next.appearance };
      await this.saveLibrary();
      await this.publish(next);
      this.pendingId = undefined;
      this.dirty = false;
      this.notify();
    });
  }
  disable() {
    return this.run(async () => {
      await this.flushNow();
      const previous = this.profile || {
        schemaVersion: 1 as const,
        source: null,
        ...defaults(),
      };
      const next: Profile = {
        schemaVersion: 1,
        changeId: randomUUID(),
        enabled: false,
        source: previous.source,
        appearance: previous.appearance,
        playback: previous.playback,
      };
      await this.publish(next);
      this.notify();
    });
  }
}
