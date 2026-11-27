import assert from "node:assert/strict";
import path from "node:path";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { _electron } from "playwright-core";
import electronPath from "electron";
import { chooseLibrary, makeVideoProject, patternTitle } from "./media-fixture.mjs";
await mkdir(".local-test", { recursive: true });
const sandbox = await mkdtemp(path.resolve(".local-test/desktop-smoke-"));
const localAppData = path.join(sandbox, "local");
const packaged = process.env.CW_STUDIO_EXE;
const checkoutExe = path.resolve("release/Vesper Drift-win32-x64/Vesper Drift.exe");
const development = !packaged || path.resolve(packaged).toLowerCase() === checkoutExe.toLowerCase();
const home = process.env.CW_TEST_HOME || path.join(localAppData, development ? "VesperDrift-Dev" : "ConnectionWallpaper");
const env = { ...process.env, LOCALAPPDATA: localAppData };
if (process.env.CW_TEST_HOME) env.CONNECTION_WALLPAPER_HOME = home;
else delete env.CONNECTION_WALLPAPER_HOME;
const project = await makeVideoProject(sandbox);
const app = await _electron.launch({
  executablePath: packaged || electronPath,
  args: [...(packaged ? [] : [process.cwd()]), "--user-data-dir=" + path.join(sandbox, "chromium")],
  env,
  timeout: 35000,
});
try {
  const page = await app.firstWindow();
  page.on("pageerror", (e) => console.error("renderer:", e.message));
  await page.waitForFunction(() => document.querySelector("img.brandmark")?.naturalWidth > 0);
  assert.equal(await page.title(), "Vesper Drift");
  assert.equal(await page.locator(".brand strong").innerText(), "Vesper Drift");
  await page.getByRole("heading", { name: "雨歇湖畔" }).waitFor();
  await page.getByText("正在试播", { exact: true }).waitFor({ timeout: 30000 });
  const initial = await page.evaluate(() => window.wallpaper.read());
  assert.equal(initial.roots.length, 0);
  assert.equal(initial.profile, null);
  assert.equal(initial.items[0].origin, "bundled");
  await page.getByRole("button", { name: "文字主题", exact: true }).click();
  const design = page.getByRole("dialog", { name: "文字主题" });
  await design.getByRole("switch", { name: "启用专属主题" }).click();
  const size = design.getByRole("spinbutton", { name: "字号（px）" });
  await size.fill("18");
  await design.getByLabel("字体族").fill("Consolas");
  await design.getByRole("button", { name: "工作台界面", exact: true }).click();
  await design.getByLabel("字体族").fill("Microsoft YaHei UI");
  await design.getByRole("button", { name: "加粗工作台文字" }).click();
  assert.equal(await design.locator(".specimen-chrome").evaluate(el => getComputedStyle(el).fontWeight), "700");
  assert.equal(await design.locator(".specimen-page .code-lines").evaluate(el => getComputedStyle(el).fontWeight), "400");
  await design.getByRole("button", { name: "代码编辑器", exact: true }).click();
  assert.equal(await design.getByLabel("字体族").inputValue(), "Consolas");
  await design.getByRole("button", { name: "配色", exact: true }).click();
  await design.getByLabel("配色预设").selectOption({ label: "湖上薄暮" });
  await design.getByRole("textbox", { name: "关键字", exact: true }).fill("#FFBADD");
  await design.getByRole("button", { name: "保存主题" }).click();
  await design.getByText("主题已保存").waitFor();
  const designFile = path.join(home, "themes", initial.items[0].id + ".json");
  const theme = JSON.parse(await readFile(designFile, "utf8"));
  assert.equal(theme.colors.keyword, "#FFBADD");
  assert.equal(theme.font.size, 18);
  assert.deepEqual(theme.workbench, { family: "Microsoft YaHei UI", weight: 700 });
  await page.screenshot({ path: path.join(sandbox, "text-theme-wide.png"), scale: "css" });
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(850, 650));
  assert(await design.evaluate(el => el.scrollWidth <= el.clientWidth));
  const [sampleBox, panelBox, footerBox] = await Promise.all([".specimen-column", ".theme-controls", ".theme-footer"].map(sel => design.locator(sel).boundingBox()));
  assert(sampleBox.x + sampleBox.width <= panelBox.x + 1);
  assert(panelBox.y + panelBox.height <= footerBox.y + 1);
  await page.screenshot({ path: path.join(sandbox, "text-theme-narrow.png"), scale: "css" });
  await design.getByRole("button", { name: "字体", exact: true }).click();
  await size.fill("21");
  await writeFile(designFile, JSON.stringify({ ...theme, font: { size: 16 } }));
  await design.getByRole("button", { name: "重新载入" }).click();
  assert.equal(await size.inputValue(), "16");
  await design.getByRole("button", { name: "JSON", exact: true }).click();
  assert.equal(await design.locator(".theme-path").innerText(), designFile);
  await design.getByRole("button", { name: "关闭文字主题" }).click();
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1360, 850));
  assert.equal((await page.evaluate(() => window.wallpaper.read())).profile, null);
  console.log("Theme GUI, palettes, preview layout, JSON and external-edit conflict passed.", sandbox);
  await chooseLibrary(app, page, project);
  await page.getByRole("option").filter({ hasText: patternTitle }).click();
  await page
    .getByRole("heading", { name: patternTitle })
    .waitFor({ timeout: 15000 });
  await page.getByText("正在试播", { exact: true }).waitFor({ timeout: 30000 });
  await page.getByRole("button", { name: "暂停预览" }).click();
  await page.getByText("已暂停", { exact: true }).waitFor();
  await page.getByRole("button", { name: "继续播放" }).click();
  const alpha = page.getByRole("spinbutton", { name: "壁纸强度数值" });
  await alpha.fill("48");
  await alpha.press("Enter");
  await page.getByRole("switch", { name: "毛玻璃" }).click();
  const blur = page.getByRole("slider", { name: "背景模糊" });
  const blurInput = page.getByRole("spinbutton", { name: "背景模糊数值" });
  assert.equal(await blur.inputValue(), "80");
  await blur.focus();
  await blur.press("Home");
  await page.waitForFunction(() => getComputedStyle(document.querySelector(".wall-layer")).filter === "none");
  await blur.press("ArrowRight");
  await page.waitForFunction(() => getComputedStyle(document.querySelector(".wall-layer")).filter === "blur(0.1px)");
  assert.equal(await blur.getAttribute("aria-valuetext"), "1%");
  await blur.press("End");
  await page.waitForFunction(() => getComputedStyle(document.querySelector(".wall-layer")).filter === "blur(10px)");
  await blurInput.fill("37");
  await blurInput.press("Enter");
  await page.waitForFunction(() => getComputedStyle(document.querySelector(".wall-layer")).filter === "blur(3.7px)");
  assert.equal(
    await page
      .getByRole("button", { name: "整窗预览" })
      .getAttribute("aria-pressed"),
    "true",
  );
  await page.getByRole("button", { name: "应用到 VS Code" }).click();
  await page.getByText("配置已保存", { exact: true }).waitFor();
  const actual = JSON.parse(
    await readFile(path.join(home, "profile.json"), "utf8"),
  );
  assert.equal(actual.appearance.alpha, 0.48);
  assert.equal(actual.appearance.frosted, true);
  assert.equal(actual.appearance.blurPx, 3.7);
  await page.getByRole("button", { name: "恢复该作品默认参数" }).click();
  await page.getByRole("button", { name: "停用背景" }).click();
  await page.getByText("背景已停用", { exact: true }).waitFor();
  if (process.env.CW_TEST_LIBRARY && process.env.CW_TEST_SCENE) {
    await chooseLibrary(app, page, process.env.CW_TEST_LIBRARY);
    await page
      .getByRole("button", { name: /库目录 · 2/ })
      .waitFor({ timeout: 45000 });
    await page
      .getByText(/素材库已连接，发现 \d+ 个作品/)
      .waitFor({ timeout: 45000 });
    const index = await page.evaluate(async () => {
      const s = await window.wallpaper.read();
      return {
        total: s.items.length,
        covers: s.items.filter((i) => i.preview).length,
        playable: s.items.filter((i) => !i.unavailable).length,
      };
    });
    console.log("Root index:", JSON.stringify(index));
    const manifest = JSON.parse(
      (
        await readFile(
          path.join(process.env.CW_TEST_SCENE, "project.json"),
          "utf8",
        )
      ).replace(/^\uFEFF/, ""),
    );
    const search = page.getByRole("textbox", { name: "搜索作品" });
    await search.fill(manifest.title);
    await page
      .getByRole("option")
      .filter({ hasText: manifest.title })
      .first()
      .click();
    await page
      .getByText("scene.pkg", { exact: true })
      .waitFor({ timeout: 30000 });
    await page
      .getByText("正在试播", { exact: true })
      .waitFor({ timeout: 40000 });
    const real = await page.locator(".wall-layer canvas").count();
    assert(real >= 1);
    console.log("Scene imported through the project dialog and rendered.");
    await search.fill(patternTitle);
    await page.getByRole("option").filter({ hasText: patternTitle }).click();
  }
  const unfocused = page.getByRole("switch", { name: "编辑器失焦时暂停" });
  if ((await unfocused.getAttribute("aria-checked")) === "true")
    await unfocused.click();
  await alpha.fill("70");
  await alpha.press("Enter");
  await page.getByRole("button", { name: "应用到 VS Code" }).click();
  await page.getByText("配置已保存", { exact: true }).waitFor();
  console.log(
    "Desktop first frame, apply, playback, effects and disable passed.",
  );
} finally {
  await app.close();
}
