import assert from "node:assert/strict";
import path from "node:path";
import { mkdir, mkdtemp, readFile } from "node:fs/promises";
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
