import { createHash, randomUUID } from "node:crypto";
import * as fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import Ajv2020 from "ajv/dist/2020";
import schema from "../protocol/profile-v1.schema.json";
import { sourceKey, type Profile, type Source } from "./model";

export function libraryId(source: Pick<Source, "root" | "entry">) {
  return createHash("sha256").update(sourceKey(source)).digest("hex").slice(0, 24);
}

const validate = new Ajv2020({ strict: false }).compile(schema);
export function checkProfile(value: unknown): asserts value is Profile {
  if (!validate(value))
    throw new Error(
      "配置版本或参数无效：" +
        (validate.errors?.[0]?.instancePath || "profile.json"),
    );
}
export function configRoot(development = false) {
  return (
    process.env.CONNECTION_WALLPAPER_HOME ||
    path.join(
      process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"),
      development ? "VesperDrift-Dev" : "ConnectionWallpaper",
    )
  );
}
export function isMissing(e: unknown) {
  return (e as NodeJS.ErrnoException)?.code === "ENOENT";
}
export async function readJson(file: string) {
  return JSON.parse((await fs.readFile(file, "utf8")).replace(/^\uFEFF/, ""));
}
export async function checkedFile(root: string, entry: string) {
  if (
    !path.isAbsolute(root) ||
    !entry ||
    path.isAbsolute(entry) ||
    path.win32.isAbsolute(entry) ||
    /(^|[\\/])\.\.([\\/]|$)|[:\0]/.test(entry)
  )
    throw new Error("素材入口必须位于作品目录内");
  const realRoot = await fs.realpath(root);
  const target = await fs.realpath(path.join(realRoot, entry));
  const relative = path.relative(realRoot, target);
  if (
    !relative ||
    relative === ".." ||
    relative.startsWith(".." + path.sep) ||
    path.isAbsolute(relative) ||
    !(await fs.stat(target)).isFile()
  )
    throw new Error("素材文件已移动或超出作品目录");
  return target;
}
export const videos = new Set([".webm", ".mp4", ".m4v", ".mov", ".ogv"]);
export async function fileRevision(file: string) {
  const info = await fs.stat(file);
  return String(info.size) + "-" + Math.trunc(info.mtimeMs);
}
export async function sourceFile(s: Source) {
  const extension = path.extname(s.entry).toLowerCase();
  if (s.kind === "scene" ? extension !== ".pkg" : !videos.has(extension))
    throw new Error("不支持此素材入口");
  return checkedFile(s.root, s.entry);
}
export function atomicJson(file: string, value: unknown) {
  return atomicWrite(file, JSON.stringify(value, null, 2) + "\n");
}
export async function atomicWrite(file: string, contents: string | Buffer) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = path.join(
    path.dirname(file),
    "." + path.basename(file) + "." + randomUUID() + ".tmp",
  );
  try {
    await fs.writeFile(tmp, contents, { flag: "wx" });
    for (let attempt = 0; ; attempt++) {
      try {
        await fs.rename(tmp, file);
        break;
      } catch (e) {
        if (
          attempt >= 5 ||
          !["EPERM", "EBUSY", "EACCES"].includes(
            (e as NodeJS.ErrnoException).code || "",
          )
        )
          throw e;
        await new Promise((resolve) => setTimeout(resolve, 20 * (attempt + 1)));
      }
    }
  } finally {
    await fs.rm(tmp, { force: true }).catch(() => {});
  }
}
export function sequence() {
  let tail = Promise.resolve();
  return <T>(task: () => Promise<T>) => {
    const result = tail.then(task);
    tail = result.then(
      () => {},
      () => {},
    );
    return result;
  };
}
