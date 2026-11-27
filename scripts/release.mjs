import path from "node:path";
import { mkdir, cp, writeFile, readFile, mkdtempDisposable } from "node:fs/promises";
import { createVSIX } from "@vscode/vsce";
import { packager } from "@electron/packager";
const root = process.cwd();
const release = path.resolve(process.env.CW_RELEASE_DIR || "release");
const pkg = JSON.parse(await readFile("package.json", "utf8"));
await using staging = await mkdtempDisposable(path.resolve("dist/package-input-"));
const stage = staging.path;
const wallpaper = "assets/wallpapers/lakeside-after-rain";
await Promise.all([
  cp("dist/desktop", path.join(stage, "dist/desktop"), { recursive: true }),
  cp("dist/ui", path.join(stage, "dist/ui"), { recursive: true }),
  cp("LICENSE", path.join(stage, "LICENSE")),
  cp("assets/brand/vesper-drift.ico", path.join(stage, "assets/brand/vesper-drift.ico")),
  ...["project.json", "wallpaper.mp4", "preview.jpg", "ORIGIN.md"].map((name) =>
    cp(path.join(wallpaper, name), path.join(stage, wallpaper, name)),
  ),
  cp(
    "dist/THIRD-PARTY-NOTICES.txt",
    path.join(stage, "THIRD-PARTY-NOTICES.txt"),
  ),
  writeFile(
    path.join(stage, "package.json"),
    JSON.stringify({
      name: pkg.name,
      productName: pkg.productName,
      version: pkg.version,
      main: pkg.main,
      description: pkg.description,
    }),
  ),
]);
await mkdir(release, { recursive: true });
await Promise.all([
  packager({
    dir: stage,
    name: pkg.productName,
    icon: path.join(root, "assets/brand/vesper-drift.ico"),
    out: release,
    platform: "win32",
    arch: "x64",
    electronVersion: pkg.devDependencies.electron,
    overwrite: true,
    asar: false,
    prune: false,
  }),
  createVSIX({
    cwd: path.join(root, "extension"),
    packagePath: path.join(
      release,
      pkg.name + "-" + pkg.version + ".vsix",
    ),
    dependencies: false,
  }),
]);
for (const name of ["Connect VS Code.cmd", "Restore VS Code.cmd"])
  await cp(path.join(root, name), path.join(release, name));
