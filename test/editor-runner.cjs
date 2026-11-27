const vscode = require("vscode");
const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const { PNG } = require("pngjs");
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(fn, description, limit = 45000) {
  const start = Date.now();
  let last;
  do {
    try {
      last = await fn();
      if (last) return last;
    } catch (e) {
      last = e.message;
    }
    await delay(200);
  } while (Date.now() - start < limit);
  throw Error("Timeout: " + description + " (" + String(last) + ")");
}
exports.run = async function () {
  const cfg = process.env.CONNECTION_WALLPAPER_HOME,
    file = path.join(cfg, "profile.json");
  const entry = vscode.extensions.getExtension(
    "connection-wallpaper.connection-wallpaper",
  );
  const api = await entry.activate();
  const fixture = path.join(cfg, "landscape.ts");
  await fs.writeFile(
    fixture,
    "export const landscape = {\n  name: 'Aurora',\n  layers: ['sky', 'mountains'],\n  motion: 'gentle',\n} as const;\n",
  );
  const code = await vscode.workspace.openTextDocument(
    vscode.Uri.file(fixture),
  );
  let editor = await vscode.window.showTextDocument(
    code,
    vscode.ViewColumn.One,
  );
  const baseline = JSON.parse(await fs.readFile(file, "utf8")),
    native = process.env.CW_TEST_NATIVE === "1";
  async function write(change) {
    const config = { ...baseline, ...change, changeId: crypto.randomUUID() };
    const temp = file + ".new";
    await fs.writeFile(temp, JSON.stringify(config));
    await fs.rename(temp, file);
    return config;
  }
  const endpoint = "http://127.0.0.1:" + process.env.CW_TEST_PORT;
  const browser = await chromium.connectOverCDP(endpoint, { timeout: 10000 });
  const page = browser
    .contexts()
    .flatMap((c) => c.pages())
    .find((p) => p.url().includes("workbench.html"));
  assert(page, "real workbench page");
  try {
    const on = await write({
      enabled: true,
      appearance: { alpha: 0.82, blurPx: 0, frosted: false },
      playback: { maxFps: 30, pauseWhenUnfocused: false },
    });
    const status = await until(() => {
      const s = api.session();
      return (
        s.seenChangeId === on.changeId &&
        !["waiting", "loading"].includes(s.status) &&
        s
      );
    }, "first frame / compatibility");
    console.log(
      "EDITOR",
      JSON.stringify({ status: status.status, reason: status.reason }),
    );
    if (native && status.status === "error") {
      for (const frame of page.frames())
        if (await frame.locator("#wall").count()) {
          console.log(
            "MEDIA",
            await frame.evaluate(async () => {
              const entry = performance
                .getEntriesByType("resource")
                .find((e) => /aurora\.(mp4|webm)/.test(e.name));
              const v = document.createElement("video");
              let sample;
              if (entry) {
                const r = await fetch(entry.name, {
                  headers: { Range: "bytes=0-15" },
                });
                sample = [
                  r.status,
                  r.headers.get("content-type"),
                  Array.from(
                    new Uint8Array((await r.arrayBuffer()).slice(0, 12)),
                  ),
                ];
              }
              return {
                name: !!entry,
                vp8: v.canPlayType('video/webm; codecs="vp8"'),
                vp9: v.canPlayType('video/webm; codecs="vp9"'),
                sample,
              };
            }),
          );
        }
    }
    if (!native) {
      assert.equal(status.status, "unsupported");
      assert.equal(status.appliedChangeId, null);
      await vscode.commands.executeCommand("connectionWallpaper.preview");
      await until(
        () =>
          page
            .frames()
            .some(
              (f) =>
                f.url().includes("index.html") || f.url().includes("fake.html"),
            ) && countCanvases(page),
        "native preview tab",
      );
      assert.equal(api.session().status, "unsupported");
      console.log(
        "Official build reported unsupported and displayed its separate preview.",
      );
      return;
    }
    assert.equal(status.status, "shown", status.reason);
    const shell = page.locator(".monaco-workbench.cw-show").first();
    await shell.waitFor();
    const background = shell.locator(":scope > .connection-wallpaper-host");
    const area = await background.boundingBox();
    const bounds = await shell.boundingBox();
    assert(
      Math.abs(area.width - bounds.width) < 2 &&
        Math.abs(area.height - bounds.height) < 2,
      "single window-sized surface",
    );
    await vscode.commands.executeCommand("workbench.view.explorer");
    const emitter = new vscode.EventEmitter();
    const terminal = vscode.window.createTerminal({
      name: "Workspace",
      pty: {
        onDidWrite: emitter.event,
        open: () =>
          emitter.fire("Vesper Drift\r\nWorkspace ready.\r\n› "),
        close() {},
      },
    });
    terminal.show(true);
    await page.locator(".part.panel .xterm-screen").first().waitFor();
    await vscode.window.showTextDocument(code, vscode.ViewColumn.One);
    await delay(450);
    const selectors = {
      title: ".part.titlebar",
      activity: ".part.activitybar",
      sidebar: ".part.sidebar",
      editor: ".part.editor .overflow-guard",
      tabs: ".part.editor .tabs-and-actions-container",
      minimap: ".part.editor .minimap",
      panel: ".part.panel",
      terminal: ".part.panel .xterm-screen",
      status: ".part.statusbar",
      auxiliary: ".part.auxiliarybar",
    };
    const regions = {};
    for (const [name, selector] of Object.entries(selectors)) {
      const b = await page.locator(selector).first().boundingBox();
      if (b && b.width >= 8 && b.height >= 8) regions[name] = b;
    }
    if (process.env.CW_INSPECT_SURFACES)
      for (const [name, b] of Object.entries(regions)) {
        const layers = await page.evaluate(
          ({ x, y }) =>
            document
              .elementsFromPoint(x, y)
              .map((el) => {
                const s = getComputedStyle(el),
                  pseudo = ["::before", "::after"].filter((p) => {
                    const c = getComputedStyle(el, p);
                    return (
                      c.content !== "none" &&
                      (c.backgroundColor !== "rgba(0, 0, 0, 0)" ||
                        c.backgroundImage !== "none")
                    );
                  });
                return s.backgroundColor !== "rgba(0, 0, 0, 0)" ||
                  s.backgroundImage !== "none" ||
                  pseudo.length
                  ? [
                      String(el.className).slice(0, 95),
                      s.backgroundColor,
                      pseudo.join(","),
                    ]
                  : null;
              })
              .filter(Boolean),
          { x: b.x + b.width * 0.45, y: b.y + b.height * 0.56 },
        );
        console.log("LAYERS", name, JSON.stringify(layers));
      }
    for (const name of [
      "title",
      "activity",
      "sidebar",
      "editor",
      "panel",
      "terminal",
      "status",
    ])
      assert(regions[name], name + " visible for coverage");
    const activeImage = PNG.sync.read(
      await page.screenshot({
        path: path.join(cfg, "editor.png"),
        scale: "css",
      }),
    );
    const baselineOff = await write({ enabled: false });
    await until(
      () =>
        api.session().status === "disabled" &&
        api.session().appliedChangeId === baselineOff.changeId,
      "off comparison",
    );
    await delay(250);
    const plain = PNG.sync.read(await page.screenshot({ scale: "css" }));
    const coverage = Object.fromEntries(
      Object.entries(regions).map(([name, box]) => [
        name,
        changedPixels(activeImage, plain, box),
      ]),
    );
    console.log("Whole-window pixel differences (%)", JSON.stringify(coverage));
    for (const [name, pct] of Object.entries(coverage))
      assert(pct > 7, name + " has visible wallpaper");
    const restored = await write({
      enabled: true,
      playback: { maxFps: 30, pauseWhenUnfocused: false },
    });
    await until(
      () => api.session().appliedChangeId === restored.changeId,
      "restore",
    );
    const before = code.getText();
    editor.selection = new vscode.Selection(0, 0, 0, 0);
    await vscode.commands.executeCommand("type", { text: "/* Wallpaper */ " });
    assert.equal(code.getText(), "/* Wallpaper */ " + before);
    const first = await background.locator("iframe").getAttribute("src");
    const latest = await write({
      appearance: { alpha: 0.55, blurPx: 3.7, frosted: true },
      playback: { maxFps: 24, pauseWhenUnfocused: false },
    });
    await until(
      () => api.session().appliedChangeId === latest.changeId,
      "hot appearance",
    );
    assert.equal(await background.locator("iframe").getAttribute("src"), first);
    await until(async () => {
      for (const frame of page.frames()) {
        const wall = frame.locator("#wall");
        if (await wall.count() && await wall.evaluate(el => getComputedStyle(el).filter) === "blur(3.7px)") return true;
      }
      return false;
    }, "3.7 px in the workbench with frosted glass enabled");
    console.log("Native hot adjustment passed.");
    const themeId = crypto.createHash("sha256").update(JSON.stringify(
      [baseline.source.root, baseline.source.entry].map(p => p.replaceAll("\\", "/").toLowerCase()),
    )).digest("hex").slice(0, 24);
    const themeFile = path.join(cfg, "themes", themeId + ".json");
    const originalSettings = await fs.readFile(process.env.CW_TEST_PREFERENCES, "utf8");
    const lines = page.locator(".part.editor .view-lines").first();
    const font = () => lines.evaluate(el => getComputedStyle(el).fontSize);
    const gutter = () => page.locator(".monaco-workbench").first().evaluate(el =>
      getComputedStyle(el).getPropertyValue("--vscode-editorLineNumber-foreground").trim().toLowerCase());
    const originalFont = await font(), originalGutter = await gutter();
    const tabLabel = page.locator(".part.editor .tab.active .label-name").first();
    const uiFace = () => tabLabel.evaluate(el => [getComputedStyle(el).fontFamily, getComputedStyle(el).fontWeight]);
    const originalUI = await uiFace();
    const theme = { version: 1, wallpaperId: themeId, enabled: true,
      font: { family: "Courier New", size: 23, weight: 600, lineHeight: 34 },
      workbench: { family: "Microsoft YaHei UI, sans-serif", weight: 700 },
      colors: { lineNumber: "#DEA123", string: "#66DDAA", keyword: "#EE99BB" } };
    await fs.writeFile(themeFile, JSON.stringify(theme));
    await until(async () => await font() === "23px" && await gutter() === "#dea123", "agent JSON updates live Monaco font and gutter");
    await until(async () => lines.locator("span").evaluateAll(nodes => nodes.some(el =>
      !el.children.length && el.textContent.includes("Aurora") && getComputedStyle(el).color === "rgb(102, 221, 170)")), "actual TextMate string color");
    assert.equal(await lines.evaluate(el => getComputedStyle(el).lineHeight), "34px");
    assert.match(await lines.evaluate(el => getComputedStyle(el).fontFamily), /Courier New/);
    const revision = crypto.createHash("sha256").update(JSON.stringify(theme)).digest("hex");
    await until(() => api.session().appliedTextTheme?.revision === revision, "window acknowledged the exact theme document");
    const [interfaceFamily, interfaceWeight] = await uiFace();
    assert.match(interfaceFamily, /Microsoft YaHei UI/);
    assert.equal(interfaceWeight, "700");
    assert.equal(await lines.evaluate(el => getComputedStyle(el).fontWeight), "600");
    const statusText = page.locator(".part.statusbar .statusbar-item-label").first();
    assert.equal(await statusText.evaluate(el => getComputedStyle(el).fontWeight), "700");
    assert.match(await page.locator(".codicon").first().evaluate(el => getComputedStyle(el, "::before").fontFamily), /codicon/i);
    await fs.writeFile(themeFile, "{bad");
    await until(() => api.session().reason?.includes("文字主题文件无效"), "invalid JSON reported");
    assert.equal(await font(), "23px");
    assert.equal(api.session().appliedTextTheme.revision, revision);
    await fs.writeFile(themeFile, JSON.stringify({ ...theme, workbench: undefined, font: { size: 19 } }));
    await until(async () => await font() === "19px" && !api.session().reason, "valid JSON recovers after malformed edit");
    assert.equal(api.session().appliedChangeId, latest.changeId);
    assert.deepEqual(await uiFace(), originalUI);
    assert.equal(await background.locator("iframe").getAttribute("src"), first);
    const secondRoot = path.join(cfg, "second-wallpaper");
    await fs.mkdir(secondRoot);
    const secondEntry = path.basename(baseline.source.entry);
    await fs.copyFile(path.join(baseline.source.root, baseline.source.entry), path.join(secondRoot, secondEntry));
    const other = await write({ source: { ...baseline.source, root: secondRoot, entry: secondEntry } });
    await until(async () => api.session().appliedChangeId === other.changeId && await font() === originalFont && await gutter() === originalGutter, "switch to wallpaper without a theme");
    const back = await write({ playback: { maxFps: 30, pauseWhenUnfocused: false } });
    await until(async () => api.session().appliedChangeId === back.changeId && await font() === "19px", "return to saved wallpaper theme");
    await fs.unlink(themeFile);
    await until(async () => await font() === originalFont && await gutter() === originalGutter, "removing a theme restores editor preferences");
    await fs.writeFile(themeFile, JSON.stringify(theme));
    await until(async () => await font() === "23px", "theme restored before disabling background");
    console.log("Real Monaco font, gutter, syntax, external edits, malformed JSON recovery and per-wallpaper switching passed.");
    await vscode.commands.executeCommand("workbench.action.splitEditorRight");
    await until(
      () => vscode.window.visibleTextEditors.length >= 2,
      "native split editors",
    );
    assert.equal(await page.locator(".connection-wallpaper-host").count(), 1);
    console.log("Native split passed.");
    await vscode.commands.executeCommand("connectionWallpaper.pause");
    console.log(
      "Pause request",
      api.session().status,
      api.session().reason,
      "visible editors",
      vscode.window.visibleTextEditors.length,
    );
    await until(() => api.session().status === "paused", "manual pause");
    await vscode.commands.executeCommand("connectionWallpaper.pause");
    await until(() => api.session().status === "shown", "resume");
    const off = await write({ enabled: false });
    await until(
      () =>
        api.session().appliedChangeId === off.changeId &&
        api.session().status === "disabled",
      "disable",
    );
    await until(
      async () =>
        (await page.locator(".connection-wallpaper-host").count()) === 0,
      "background removal",
    );
    assert.equal(await font(), originalFont);
    assert.equal(await gutter(), originalGutter);
    assert.deepEqual(await uiFace(), originalUI);
    assert.equal(api.session().appliedTextTheme, undefined);
    assert.equal(await fs.readFile(process.env.CW_TEST_PREFERENCES, "utf8"), originalSettings);
    if (process.env.CW_TEST_SCENE) {
      const scene = await write({
        enabled: true,
        source: {
          kind: "scene",
          root: process.env.CW_TEST_SCENE,
          entry: "scene.pkg",
        },
        appearance: { alpha: 0.75, blurPx: 0, frosted: false },
        playback: { maxFps: 30, pauseWhenUnfocused: false },
      });
      const sceneResult = await until(
        () => {
          const value = api.session();
          return value.seenChangeId === scene.changeId && (value.status === "error" || value.appliedChangeId === scene.changeId && value.status === "shown") && value;
        },
        "local Workshop scene in the whole workbench",
        60000,
      );
      assert.equal(sceneResult.status,"shown",sceneResult.reason);
      const a = PNG.sync.read(await page.screenshot({ scale: "css" }));
      await delay(1200);
      const b = PNG.sync.read(await page.screenshot({ scale: "css" }));
      const whole = await shell.boundingBox(),
        change = changedPixels(a, b, whole);
      assert(change > 0.1, "local Scene produces animated frames");
      console.log(
        "Local Scene first frame and animation passed (% changed)",
        change,
      );
      const clear = await write({ enabled: false });
      await until(
        () => api.session().appliedChangeId === clear.changeId,
        "restore after Scene",
      );
    }
    terminal.dispose();
    emitter.dispose();
    console.log(
      "Native whole-window background, editable text, first frame, hot adjustments, split, pause and restoration passed.",
    );
  } finally {
    await browser.close();
  }
};
function changedPixels(a, b, box) {
  let count = 0,
    diff = 0;
  const left = Math.max(0, Math.ceil(box.x) + 2),
    top = Math.max(0, Math.ceil(box.y) + 2);
  for (let y = top; y < Math.min(a.height, box.y + box.height - 2); y += 2)
    for (let x = left; x < Math.min(a.width, box.x + box.width - 2); x += 2) {
      const n = 4 * (a.width * y + x);
      count++;
      if (
        Math.max(
          ...[0, 1, 2].map((c) => Math.abs(a.data[n + c] - b.data[n + c])),
        ) > 10
      )
        diff++;
    }
  return Math.round((1000 * diff) / Math.max(count, 1)) / 10;
}
async function countCanvases(page) {
  for (const frame of page.frames()) {
    try {
      const locator = frame.locator("#wall [data-playback=ready] canvas");
      const n = await locator.count();
      if (
        n &&
        (await locator.first().evaluate((el) => el.width > 0 && el.height > 0))
      )
        return n;
    } catch {}
  }
  return 0;
}
