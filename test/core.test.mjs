import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  writeFile,
  readFile,
  rm,
  symlink,
  copyFile,
  cp,
  rename,
} from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { build } from "esbuild";
import { makeVideoProject } from "./media-fixture.mjs";
await mkdir(".local-test", { recursive: true });
const output = await mkdtemp(path.resolve(".local-test/cw-unit-"));
await build({
  entryPoints: [
    "desktop/studio.ts",
    "desktop/media.ts",
    "desktop/catalog.ts",
    "desktop/roots.ts",
    "shared/files.ts",
    "shared/model.ts",
    "shared/theme-files.ts",
    "shared/window-text-theme.ts",
  ],
  outbase: ".",
  outdir: output,
  bundle: true,
  platform: "node",
  format: "cjs",
  outExtension: { ".js": ".cjs" },
});
const require = createRequire(import.meta.url),
  { WallpaperStudio } = require(path.join(output, "desktop/studio.cjs"));
const { discover } = require(path.join(output, "desktop/catalog.cjs")),
  { mediaResponse } = require(path.join(output, "desktop/media.cjs")),
  { checkedFile, checkProfile } = require(
    path.join(output, "shared/files.cjs"),
  );
const sampleProject = await makeVideoProject(output),
  prefs = {
    appearance: { alpha: 0.2, blurPx: 3, frosted: false },
    playback: { maxFps: 30, pauseWhenUnfocused: true },
    properties: {},
  };
test.after(() => rm(output, { recursive: true, force: true }));
test("主题索引、独立草稿、外部写入与失效 JSON", async () => {
  const home = path.join(output, "theme-user");
  const studio = new WallpaperStudio(home, () => {});
  await studio.open(path.resolve("assets/wallpapers/lakeside-after-rain"));
  try {
    await studio.attachRoot(sampleProject);
    const { wallpapers } = JSON.parse(await readFile(path.join(home, "themes/index.json")));
    assert.equal(wallpapers.length, 2);
    const [a, b] = wallpapers;
    assert.ok(a.preview && a.media);
    const first = await studio.readTheme(a.id);
    assert.equal(first.revision, null);
    const theme = { ...first.document, enabled: true, font: { size: 19 }, colors: { string: "#90CAAC" } };
    const saved = await studio.saveTheme(a.id, theme, null);
    assert.deepEqual(saved.document, theme);
    assert.equal((await studio.readTheme(b.id)).revision, null);
    assert.equal(await studio.themeForAgent(b.id), path.join(home, "themes", b.themeFile));
    assert.equal((await studio.readTheme(b.id)).document.enabled, false);
    await writeFile(first.path, JSON.stringify({ ...theme, font: { family: "Consolas" } }));
    await assert.rejects(studio.saveTheme(a.id, theme, saved.revision), /重新载入/);
    await writeFile(first.path, '{"wrong":');
    assert.ok((await studio.readTheme(a.id)).error);
    const { checkTheme } = require(path.join(output, "shared/theme-files.cjs"));
    for (const change of [{ wallpaperId: b.id }, { font: { size: 200 } }, { colors: { keyword: "red" } },
      { font: { family: ";}" } }, { workbench: { weight: 350 } }, { workbench: { size: 22 } }, { unknown: true }])
      assert.throws(() => checkTheme({ ...theme, ...change }, a.id));
    const broken = await studio.readTheme(a.id);
    await studio.saveTheme(a.id, theme, broken.revision);
    assert.equal((await studio.snapshot()).profile, null);
    assert.throws(() => studio.readTheme("../escape"));
  } finally { await studio.close(); }
});
test("窗口内主题仅还原自己覆盖的值，支持主题范围和独立窗口", async () => {
  const { WindowTextTheme } = require(path.join(output, "shared/window-text-theme.cjs"));
  const key = "workbench.colorCustomizations";
  function windowState() {
    const values = new Map([["editor.fontSize", 13], [key, { "editor.foreground": "#FFFFFF", "badge.foreground": "#AABBCC" }]]);
    const service = { read: k => values.get(k), effective: k => k === key ? { "[Example]": {}, ...values.get(k) } : values.get(k),
      write: async (k, v) => v === undefined ? values.delete(k) : values.set(k, v) };
    return { values, service, overlay: new WindowTextTheme() };
  }
  const a = windowState(), b = windowState();
  const doc = { enabled: true, font: { size: 21, weight: 600 }, colors: { foreground: "#010203", keyword: "#CCAAFF" } };
  await a.overlay.apply(a.service, doc);
  assert.equal(a.values.get("editor.fontSize"), 21);
  assert.equal(b.values.get("editor.fontSize"), 13);
  assert.equal(a.values.get(key)["[Example]"]["editor.foreground"], "#010203");
  assert.equal(a.values.get("editor.semanticTokenColorCustomizations").rules.keyword, "#CCAAFF");
  a.values.set(key, { ...a.values.get(key), "badge.background": "#345678" });
  await a.overlay.apply(a.service, { ...doc, font: { family: "Consolas" }, colors: { cursor: "#AABB55" } });
  assert.equal(a.values.get("editor.fontSize"), 13);
  assert.equal(a.values.has("editor.fontWeight"), false);
  assert.equal(a.values.get(key)["editor.foreground"], "#FFFFFF");
  await a.overlay.apply(a.service);
  assert.deepEqual(a.values.get(key), { "editor.foreground": "#FFFFFF", "badge.foreground": "#AABBCC", "badge.background": "#345678" });
  assert.equal(a.values.has("editor.fontFamily"), false);
  const tokens = "editor.tokenColorCustomizations";
  a.values.set(tokens, { comments: { fontStyle: "italic" } });
  await a.overlay.apply(a.service, { ...doc, colors: { comment: "#A0B0C0" } });
  assert.deepEqual(a.values.get(tokens).comments, { fontStyle: "italic", foreground: "#A0B0C0" });
  await a.overlay.apply(a.service);
  assert.deepEqual(a.values.get(tokens).comments, { fontStyle: "italic" });
});
test("内置壁纸可直接试播，移动管理器和重新扫描都保留壁纸、草稿和用户选图", async () => {
  const home = path.join(output, "bundled-user");
  const slug = "lakeside-after-rain";
  const firstInstall = path.join(output, "first-install", slug);
  const movedInstall = path.join(output, "moved-install", slug);
  await cp(path.resolve("assets", "wallpapers", slug), firstInstall, { recursive: true });
  const studio = new WallpaperStudio(home, () => {});
  await studio.open(firstInstall);
  const initial = await studio.snapshot();
  assert.equal(initial.profile, null);
  assert.equal(initial.roots.length, 0);
  assert.equal(initial.items.length, 1);
  const [bundled] = initial.items;
  assert.equal(bundled.title, "雨歇湖畔");
  assert.equal(bundled.origin, "bundled");
  assert.ok(bundled.preview);
  await studio.apply(bundled.id, prefs);
  const applied = (await studio.snapshot()).profile;
  assert.equal(applied.source.root, path.join(home, "bundled", slug));
  await studio.attachRoot(applied.source.root);
  await studio.removeRoot((await studio.snapshot()).roots[0].id);
  assert.equal((await studio.snapshot()).activeId, bundled.id);
  assert.equal((await studio.snapshot()).items[0].origin, "bundled");
  await studio.attachRoot(sampleProject);
  const local = (await studio.snapshot()).items.find((item) => item.id !== bundled.id);
  await studio.apply(local.id, prefs);
  const personalChange = (await studio.snapshot()).profile.changeId;
  await studio.close();

  await mkdir(path.dirname(movedInstall));
  await rename(firstInstall, movedInstall);
  assert.deepEqual(await readFile(path.join(applied.source.root, applied.source.entry)),
    await readFile(path.join(movedInstall, applied.source.entry)));
  const reopened = new WallpaperStudio(home, () => {});
  await reopened.open(movedInstall);
  const restored = await reopened.snapshot();
  assert.equal(restored.activeId, local.id);
  assert.equal(restored.profile.changeId, personalChange);
  assert.equal(restored.items.filter((item) => item.origin === "bundled").length, 1);
  assert.deepEqual(restored.drafts[bundled.id], prefs);
  await reopened.close();
});
test("开发环境、日常环境和显式测试目录各自独立", () => {
  const { configRoot } = require(path.join(output, "shared/files.cjs"));
  const previous = process.env.CONNECTION_WALLPAPER_HOME;
  try {
    delete process.env.CONNECTION_WALLPAPER_HOME;
    assert.equal(path.basename(configRoot()), "ConnectionWallpaper");
    assert.equal(path.basename(configRoot(true)), "VesperDrift-Dev");
    process.env.CONNECTION_WALLPAPER_HOME = output;
    assert.equal(configRoot(true), output);
    assert.equal(configRoot(), output);
  } finally {
    if (previous === undefined) delete process.env.CONNECTION_WALLPAPER_HOME;
    else process.env.CONNECTION_WALLPAPER_HOME = previous;
  }
});
test("百分制的 101 档可往返，普通和毛玻璃模式均能微调", () => {
  const { blurPercent, blurPixels, effectiveAppearance } = require(path.join(output, "shared/model.cjs"));
  for (let percent = 0; percent <= 100; percent++) {
    const px = blurPixels(percent);
    assert.equal(px, percent / 10);
    assert.equal(blurPercent(px), percent);
    for (const frosted of [false, true])
      assert.equal(effectiveAppearance({ alpha: 1, blurPx: px, frosted }).radius, px);
  }
  assert.equal(blurPercent(24), 100);
});
test("旧草稿和多窗口配置按实际模糊迁移一次，重新打开保留低档毛玻璃", async () => {
  const dir = path.join(output, "blur-upgrade");
  const library = path.join(dir, "library.json"), profile = path.join(dir, "profile.json");
  const first = new WallpaperStudio(dir, () => {});
  await first.open();
  await first.attachRoot(sampleProject);
  const item = (await first.snapshot()).items[0];
  await first.apply(item.id, prefs);
  await first.close();
  const saved = JSON.parse(await readFile(profile, "utf8"));
  const catalog = JSON.parse(await readFile(library, "utf8"));
  delete catalog.blurControl;
  const oldGlass = { alpha: 0.2, blurPx: 2, frosted: true };
  catalog.drafts[item.id].appearance = oldGlass;
  const target = "6b80326a-daee-4e8d-8147-3319f0fd395c";
  const other = "ef24efba-a918-4d25-b19c-9c7c4a11d06c";
  saved.appearance.blurPx = 24;
  saved.windowRouting = { target, profiles: {
    [target]: { ...saved },
    [other]: { ...saved, changeId: other, appearance: oldGlass },
  } };
  await writeFile(library, JSON.stringify(catalog));
  await writeFile(profile, JSON.stringify(saved));
  const upgraded = new WallpaperStudio(dir, () => {});
  await upgraded.open();
  const state = await upgraded.snapshot();
  assert.equal(state.drafts[item.id].appearance.blurPx, 8);
  const migrated = JSON.parse(await readFile(profile, "utf8"));
  assert.equal(migrated.appearance.blurPx, 10);
  assert.equal(migrated.windowRouting.profiles[target].changeId, migrated.changeId);
  assert.notEqual(migrated.changeId, saved.changeId);
  assert.equal(migrated.windowRouting.profiles[other].appearance.blurPx, 8);
  await upgraded.edit(item.id, { ...prefs, appearance: { ...oldGlass, blurPx: 0.1 } }, true);
  const revision = (await upgraded.snapshot()).profile.changeId;
  await upgraded.close();
  const reopened = new WallpaperStudio(dir, () => {});
  await reopened.open();
  const current = await reopened.snapshot();
  assert.equal(current.drafts[item.id].appearance.blurPx, 0.1);
  assert.equal(current.profile.appearance.blurPx, 0.1);
  assert.equal(current.profile.changeId, revision);
  await reopened.close();
});
test("空库启动，并在升级时找回旧配置已引用的本地视频及草稿", async () => {
  const dir = path.join(output, "rename-user");
  const oldRoot = path.join(output, "Vesper Drift-win32-x64/resources/app/assets/demo");
  await cp(sampleProject, oldRoot, { recursive: true });
  const old = new WallpaperStudio(dir, () => {});
  await old.open();
  assert.deepEqual((await old.snapshot()).items, []);
  await old.attachRoot(oldRoot);
  const oldItem = (await old.snapshot()).items[0];
  await old.apply(oldItem.id, prefs);
  await old.close();
  const file = path.join(dir, "profile.json");
  const index = path.join(dir, "library.json");
  const library = JSON.parse(await readFile(index, "utf8"));
  await writeFile(index, JSON.stringify({ ...library, items: [], roots: [] }));
  const saved = JSON.parse(await readFile(file, "utf8"));
  const target = "295ee48a-e087-4255-aa94-04755eb70beb";
  saved.windowRouting = { target, profiles: { [target]: { ...saved } } };
  await writeFile(file, JSON.stringify(saved));
  const next = new WallpaperStudio(dir, () => {});
  await next.open();
  const state = await next.snapshot();
  const restored = JSON.parse(await readFile(file, "utf8"));
  checkProfile(restored);
  assert.equal(state.activeId, state.items[0].id);
  assert.deepEqual(state.drafts[state.activeId], prefs);
  assert.equal(state.activeId, oldItem.id);
  assert.equal(state.items[0].origin, "project");
  assert.deepEqual(restored.appearance, saved.appearance);
  assert.deepEqual(restored, saved);
  await next.close();
});
test("素材边界、场景清单入口与视频 Range", async () => {
  const folder = path.join(output, "project");
  await mkdir(folder);
  await writeFile(
    path.join(folder, "project.json"),
    JSON.stringify({
      title: "场景",
      type: "scene",
      file: "scene.json",
      general: { properties: { tint: { type: "color", value: "1 0 0" } } },
    }),
  );
  await writeFile(path.join(folder, "scene.pkg"), "PKG");
  const scene = await discover(folder);
  assert.equal(scene.entry, "scene.pkg");
  assert.equal(scene.fields.length, 1);
  await assert.rejects(checkedFile(folder, "../desktop/studio.cjs"));
  await assert.rejects(checkedFile(folder, "D:\\outside.mp4"));
  const junction = path.join(folder, "elsewhere");
  await symlink(sampleProject, junction, "junction");
  await assert.rejects(checkedFile(folder, "elsewhere/pattern.mp4"));
  const item = await discover(sampleProject),
    items = new Map([[item.id, item]]);
  const response = await mediaResponse(
    new Request("wallasset://library/" + item.id + "/media", {
      headers: { Range: "bytes=2-9" },
    }),
    items,
  );
  assert.equal(response.status, 206);
  assert.deepEqual(
    Buffer.from(await response.arrayBuffer()),
    (await readFile(path.join(sampleProject, item.entry))).subarray(2, 10),
  );
  const invalid = await mediaResponse(
    new Request("wallasset://library/" + item.id + "/media", {
      headers: { Range: "bytes=999999999999-" },
    }),
    items,
  );
  assert.equal(invalid.status, 416);
});
test("草稿、并发调参、退出刷新和断开 GUI 后的配置恢复", async () => {
  const dir = path.join(output, "user"),
    studio = new WallpaperStudio(dir, () => {});
  await studio.open();
  await studio.attachRoot(sampleProject);
  const sample = (await studio.snapshot()).items[0];
  await studio.edit(sample.id, prefs, true);
  await assert.rejects(readFile(path.join(dir, "profile.json")));
  await studio.apply(sample.id, prefs);
  const first = (await studio.snapshot()).profile;
  const other = await discover(path.join(sampleProject, "pattern.mp4"));
  assert.equal(other.id, sample.id);
  const media = path.join(output, "library");
  await mkdir(media);
  const file = path.join(media, "other.webm");
  await writeFile(file, "video");
  const second = await discover(file);
  await studio.attachRoot(media);
  await studio.edit(
    second.id,
    { ...prefs, appearance: { ...prefs.appearance, alpha: 0.9 } },
    true,
  );
  assert.equal((await studio.snapshot()).profile.changeId, first.changeId);
  await Promise.all(
    [0.3, 0.4, 0.57].map((alpha) =>
      studio.edit(
        sample.id,
        { ...prefs, appearance: { ...prefs.appearance, alpha } },
        false,
      ),
    ),
  );
  await studio.flush();
  const profile = JSON.parse(
    await readFile(path.join(dir, "profile.json"), "utf8"),
  );
  checkProfile(profile);
  assert.equal(profile.appearance.alpha, 0.57);
  assert.notEqual(profile.changeId, first.changeId);
  const resumed = new WallpaperStudio(dir, () => {});
  await resumed.open();
  assert.equal((await resumed.snapshot()).activeId, sample.id);
  await resumed.disable();
  const off = (await resumed.snapshot()).profile;
  assert.equal(off.enabled, false);
  assert.equal(off.source.entry, sample.entry);
  await assert.rejects(
    resumed.apply(sample.id, {
      ...prefs,
      appearance: { ...prefs.appearance, alpha: 3 },
    }),
  );
  assert.equal((await resumed.snapshot()).profile.changeId, off.changeId);
  await studio.close();
  await resumed.close();
});
test("安装目录关联跨盘工坊、封面、媒体目录变动、重叠目录与重启", async () => {
  const steam = path.join(output, "Steam"),
    apps = path.join(steam, "steamapps"),
    second = path.join(output, "another-library");
  const engine = path.join(apps, "common/wallpaper_engine"),
    own = path.join(engine, "projects/myprojects/author");
  const workshop = path.join(second, "steamapps/workshop/content/431960"),
    work = path.join(workshop, "1001");
  await Promise.all([
    mkdir(own, { recursive: true }),
    mkdir(work, { recursive: true }),
  ]);
  await writeFile(
    path.join(apps, "libraryfolders.vdf"),
    '"libraryfolders" { "1" { "path" "' +
      second.replaceAll("\\", "\\\\") +
      '" } }',
  );
  await writeFile(
    path.join(own, "project.json"),
    JSON.stringify({
      type: "web",
      file: "index.html",
      title: "网页作品",
      preview: "custom.jpeg",
    }),
  );
  await copyFile(path.join(sampleProject, "preview.jpg"), path.join(own, "custom.jpeg"));
  await writeFile(
    path.join(work, "project.json"),
    JSON.stringify({ type: "scene", file: "scene.json", title: "粒子" }),
  );
  await writeFile(path.join(work, "scene.pkg"), "PKG");
  await writeFile(path.join(work, "preview.gif"), "GIF");
  const config = path.join(output, "root-state"),
    studio = new WallpaperStudio(config, () => {});
  await studio.open();
  assert.equal(await studio.attachRoot(engine), 2);
  assert.equal(await studio.attachRoot(workshop), 1);
  let state = await studio.snapshot();
  assert.equal(state.roots.length, 2);
  assert.equal(state.items.length, 2);
  assert(state.items.find((i) => i.title === "网页作品").unavailable);
  assert(state.items.find((i) => i.title === "粒子").preview);
  assert(state.items.find((i) => i.title === "网页作品").preview);
  assert.equal(state.profile, null);
  const nested = path.join(workshop, "added/album");
  await mkdir(nested, { recursive: true });
  await writeFile(path.join(nested, "clip.mp4"), "demo");
  await writeFile(path.join(nested, "clip.webp"), "cover");
  for (
    let n = 0;
    n < 40 &&
    !(await studio.snapshot()).items.some((i) => i.entry === "clip.mp4");
    n++
  )
    await new Promise((r) => setTimeout(r, 100));
  state = await studio.snapshot();
  assert(
    state.items.find((i) => i.entry === "clip.mp4")?.preview,
    "new subscriptions indexed while running",
  );
  await studio.close();
  await rm(path.join(nested, "clip.mp4"));
  const restored = new WallpaperStudio(config, () => {});
  await restored.open();
  await restored.rescan();
  state = await restored.snapshot();
  assert.equal(state.items.length, 2);
  await restored.removeRoot(state.roots.find((r) => r.path === engine).id);
  assert.equal((await restored.snapshot()).items.length, 1);
  assert.equal(await readFile(path.join(work, "scene.pkg"), "utf8"), "PKG");
  await restored.close();
});
