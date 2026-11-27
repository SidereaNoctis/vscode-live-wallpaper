import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
export const patternTitle = "测试色条";
export async function makeVideoProject(parent) {
  const folder = await mkdtemp(path.join(parent, "test-pattern-"));
  const ffmpeg = require.resolve("@ffmpeg-installer/win32-x64/ffmpeg.exe");
  await promisify(execFile)(ffmpeg, [
    "-hide_banner", "-loglevel", "error", "-f", "lavfi",
    "-i", "testsrc2=size=640x360:rate=24",
    "-t", "2", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "pattern.mp4",
    "-frames:v", "1", "preview.jpg",
  ], { cwd: folder, windowsHide: true });
  await writeFile(path.join(folder, "project.json"), JSON.stringify({
    title: patternTitle, type: "video", file: "pattern.mp4", preview: "preview.jpg",
  }));
  return folder;
}

export async function chooseLibrary(app, page, folder) {
  await app.evaluate(({ dialog }, selected) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [selected] });
  }, folder);
  await page.getByRole("button", { name: "添加素材库根目录", exact: true }).click();
}
