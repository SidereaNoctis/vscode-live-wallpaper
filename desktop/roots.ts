import { promises as fs } from "node:fs";
import path from "node:path";
import { discover } from "./catalog";
import { videos } from "../shared/files";
import type { LibraryEntry } from "../shared/model";

const basename = (p: string) => path.basename(p).toLowerCase();
async function directory(p: string) {
  try {
    return (await fs.stat(p)).isDirectory();
  } catch {
    return false;
  }
}
async function exists(p: string) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}
async function steamLibraries(apps: string, steamHome?: string) {
  const candidates = new Set([apps]);
  if (steamHome) candidates.add(path.join(steamHome, "steamapps"));
  for (const source of [...candidates]) {
    try {
      const text = await fs.readFile(
        path.join(source, "libraryfolders.vdf"),
        "utf8",
      );
      for (const m of text.matchAll(/"path"\s+"((?:\\.|[^"\\])+)"/gi)) {
        const folder = m[1].replace(/\\(["\\])/g, "$1");
        if (path.isAbsolute(folder))
          candidates.add(path.join(folder, "steamapps"));
      }
    } catch {}
  }
  return candidates;
}
export async function resolveMediaRoots(selected: string, steamHome?: string) {
  const root = await fs.realpath(selected);
  if (!(await directory(root))) throw Error("请选择目录");
  const paths = new Set<string>(),
    name = basename(root);
  let apps: string | undefined;
  const engine =
    (await exists(path.join(root, "wallpaper64.exe"))) ||
    (await exists(path.join(root, "wallpaper32.exe"))) ||
    name === "wallpaper_engine";
  if (engine) {
    paths.add(path.join(root, "projects/defaultprojects"));
    paths.add(path.join(root, "projects/myprojects"));
    if (basename(path.dirname(root)) === "common")
      apps = path.resolve(root, "../..");
    else if (steamHome) apps = path.join(steamHome, "steamapps");
  } else if (name === "steamapps") apps = root;
  else if (await directory(path.join(root, "steamapps")))
    apps = path.join(root, "steamapps");
  else if (name === "common" && basename(path.dirname(root)) === "steamapps")
    apps = path.dirname(root);
  else if (name === "workshop") paths.add(path.join(root, "content/431960"));
  else if (
    name === "content" &&
    (basename(path.dirname(root)) === "workshop" ||
      (await directory(path.join(root, "431960"))))
  )
    paths.add(path.join(root, "431960"));
  else if (
    name === "projects" &&
    ((await directory(path.join(root, "myprojects"))) ||
      (await directory(path.join(root, "defaultprojects"))))
  ) {
    paths.add(path.join(root, "defaultprojects"));
    paths.add(path.join(root, "myprojects"));
  } else paths.add(root);
  if (apps)
    for (const folder of await steamLibraries(apps, steamHome)) {
      paths.add(path.join(folder, "workshop/content/431960"));
      paths.add(
        path.join(folder, "common/wallpaper_engine/projects/defaultprojects"),
      );
      paths.add(
        path.join(folder, "common/wallpaper_engine/projects/myprojects"),
      );
    }
  const valid = new Set<string>();
  for (const p of paths)
    if (await directory(p)) valid.add(await fs.realpath(p));
  return [...valid];
}
const skip = new Set([
  ".git",
  "node_modules",
  "$recycle.bin",
  "system volume information",
]);
export async function scanLibrary(selected: string, steamHome?: string) {
  const paths = await resolveMediaRoots(selected, steamHome);
  const items = new Map<string, LibraryEntry>(),
    visited = new Set<string>();
  let unreadable = 0,
    pending = paths;
  while (pending.length) {
    const children: string[] = [];
    for (let start = 0; start < pending.length; start += 16) {
      await Promise.all(
        pending.slice(start, start + 16).map(async (dir) => {
          const key = dir.toLowerCase();
          if (visited.has(key)) return;
          visited.add(key);
          try {
            const entries = await fs.readdir(dir, { withFileTypes: true });
            if (
              entries.some(
                (e) => e.isFile() && e.name.toLowerCase() === "project.json",
              )
            ) {
              const item = await discover(dir);
              items.set(item.id, item);
              return;
            }
            const movies = entries.filter(
              (e) =>
                e.isFile() && videos.has(path.extname(e.name).toLowerCase()),
            );
            for (const e of movies) {
              const item = await discover(
                path.join(dir, e.name),
                movies.length === 1,
              );
              items.set(item.id, item);
            }
            for (const e of entries)
              if (
                e.isDirectory() &&
                !e.isSymbolicLink() &&
                !skip.has(e.name.toLowerCase())
              )
                children.push(path.join(dir, e.name));
          } catch {
            unreadable++;
          }
        }),
      );
    }
    pending = children;
  }
  return {
    paths,
    items: [...items.values()].sort(
      (a, b) =>
        a.title.localeCompare(b.title, "zh-CN") || a.id.localeCompare(b.id),
    ),
    unreadable,
  };
}
