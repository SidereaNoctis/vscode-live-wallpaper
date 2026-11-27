import { createHash } from "node:crypto";
import * as fs from "node:fs/promises";
import path from "node:path";
import { atomicWrite, checkedFile, fileRevision, isMissing, readJson, sourceFile, videos } from "../shared/files";
import {
  sourceKey,
  type AuthorField,
  type CatalogKind,
  type LibraryEntry,
  type Settings,
  type Source,
} from "../shared/model";

const images = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp"]);
export function libraryId(source: Pick<Source, "root" | "entry">) {
  return createHash("sha256").update(sourceKey(source)).digest("hex").slice(0, 24);
}
function authorFields(raw: unknown): AuthorField[] {
  if (!raw || typeof raw !== "object") return [];
  const result: AuthorField[] = [];
  for (const [key, field] of Object.entries(raw)) {
    if (
      !field ||
      typeof field !== "object" ||
      !["slider", "color", "bool"].includes(field.type) ||
      ["__proto__", "constructor", "prototype"].includes(key)
    )
      continue;
    const label =
      typeof field.text === "string" && !field.text.startsWith("ui_")
        ? field.text.replace(/<[^>]+>/g, "").slice(0, 90)
        : key;
    if (
      field.type === "color" &&
      typeof field.value === "string" &&
      /^\s*(?:[\d.]+\s+){2}[\d.]+\s*$/.test(field.value)
    )
      result.push({ key, type: "color", label, value: field.value });
    if (field.type === "bool" && typeof field.value === "boolean")
      result.push({ key, type: "bool", label, value: field.value });
    if (
      field.type === "slider" &&
      [field.value, field.min, field.max].every(Number.isFinite) &&
      field.min < field.max
    )
      result.push({
        key,
        type: "slider",
        label,
        value: field.value,
        min: field.min,
        max: field.max,
        step: field.step > 0 ? field.step : 1,
      });
  }
  return result;
}
export async function discover(
  location: string,
  sharedCover = true,
): Promise<LibraryEntry> {
  const real = await fs.realpath(location);
  const directory = (await fs.stat(real)).isDirectory();
  const root = directory ? real : path.dirname(real);
  const project = directory
    ? await readJson(await checkedFile(root, "project.json"))
    : {};
  const rawEntry = typeof project.file === "string" ? project.file : "";
  const suffix = path.extname(rawEntry).toLowerCase();
  const inferred = videos.has(suffix)
    ? "video"
    : suffix === ".pkg" || /(^|[\\/])scene\.json$/i.test(rawEntry)
      ? "scene"
      : suffix === ".html"
        ? "web"
        : suffix === ".exe"
          ? "application"
          : "other";
  const declared = String(project.type || inferred).toLowerCase();
  const kind: CatalogKind = !directory
    ? "video"
    : ["scene", "video", "web", "application"].includes(declared)
      ? (declared as CatalogKind)
      : "other";
  let entry = directory
    ? String(project.file || (kind === "scene" ? "scene.pkg" : "project.json"))
    : path.basename(real);
  if (kind === "scene" && !entry.toLowerCase().endsWith(".pkg"))
    entry = "scene.pkg";
  let unavailable: string | undefined, mediaRevision: string | undefined;
  if (kind === "scene" || kind === "video") {
    try {
      mediaRevision = await fileRevision(await sourceFile({ kind, root, entry }));
    } catch {
      unavailable =
        kind === "scene"
          ? "此场景未提供可读取的 .pkg 场景包"
          : "视频入口缺失或格式暂不支持";
    }
  } else unavailable = "此类型目前提供封面浏览";
  const id = libraryId({ root, entry });
  const stems = directory
    ? ["preview", "thumbnail", "cover"]
    : [
        path.basename(entry, path.extname(entry)),
        ...(sharedCover ? ["preview", "thumbnail", "cover"] : []),
      ];
  const candidates = [
    project.preview,
    ...stems.flatMap((stem) => [...images].map((ext) => stem + ext)),
  ].filter(
    (p) => typeof p === "string" && images.has(path.extname(p).toLowerCase()),
  );
  let cover: string | undefined,
    revision = 0;
  for (const candidate of candidates) {
    try {
      const file = await checkedFile(root, candidate);
      revision = Math.trunc((await fs.stat(file)).mtimeMs);
      cover = candidate;
      break;
    } catch {}
  }
  return {
    id,
    root,
    entry,
    kind,
    cover,
    unavailable,
    mediaRevision,
    preview: cover
      ? "wallasset://library/" + id + "/cover?v=" + revision
      : undefined,
    title:
      typeof project.title === "string" && project.title.trim()
        ? project.title.trim()
        : path.basename(real, directory ? undefined : path.extname(real)),
    origin: directory ? "project" : "file",
    fields: kind === "scene" ? authorFields(project.general?.properties) : [],
  };
}
export async function loadBundledVideo(directory: string, configDir: string): Promise<LibraryEntry> {
  const project = await discover(directory);
  if (project.kind !== "video" || project.unavailable || !project.cover)
    throw Error("内置壁纸的视频或封面缺失");

  // The editor keeps reading this location after the portable manager is moved.
  const cache = path.join(configDir, "bundled", path.basename(directory));
  for (const name of [project.entry, project.cover, "project.json"]) {
    const contents = await fs.readFile(await checkedFile(project.root, name));
    const target = path.join(cache, name);
    try {
      if ((await fs.readFile(target)).equals(contents)) continue;
    } catch (error) {
      if (!isMissing(error)) throw error;
    }
    await atomicWrite(target, contents);
  }
  return { ...await discover(cache), origin: "bundled" };
}
export function makeSource(item: LibraryEntry, settings: Settings): Source {
  if (item.unavailable || (item.kind !== "video" && item.kind !== "scene"))
    throw Error(item.unavailable || "此作品仅支持封面浏览");
  const source: Source = {
    root: item.root,
    entry: item.entry,
    kind: item.kind,
  };
  if (item.kind === "scene") {
    source.properties = Object.fromEntries(
      item.fields.map((f) => {
        const val = settings.properties?.[f.key] ?? f.value;
        if (
          typeof val !== typeof f.value ||
          (f.type === "slider" &&
            (!Number.isFinite(val) ||
              Number(val) < f.min! ||
              Number(val) > f.max!)) ||
          (f.type === "color" &&
            (String(val).trim().split(/\s+/).length !== 3 ||
              !String(val)
                .trim()
                .split(/\s+/)
                .every((c) => Number.isFinite(+c) && +c >= 0 && +c <= 1)))
        )
          throw new Error("作品参数无效");
        return [f.key, val];
      }),
    );
  }
  return source;
}
export function mime(file: string) {
  const ext = path.extname(file).toLowerCase();
  if (videos.has(ext))
    return (
      (
        {
          ".webm": "video/webm",
          ".mov": "video/quicktime",
          ".ogv": "video/ogg",
        } as Record<string, string>
      )[ext] || "video/mp4"
    );
  return (
    (
      {
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".png": "image/png",
        ".webp": "image/webp",
        ".gif": "image/gif",
        ".bmp": "image/bmp",
      } as Record<string, string>
    )[ext] || "application/octet-stream"
  );
}
