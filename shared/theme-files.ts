import { createHash } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import Ajv2020 from "ajv/dist/2020";
import schema from "../protocol/text-theme-v1.schema.json";
import { atomicJson, isMissing } from "./files";
import { emptyTheme, type TextTheme, type ThemeFile } from "./text-theme";

const validate = new Ajv2020().compile<TextTheme>(schema);
export function checkTheme(doc: unknown, id: string): asserts doc is TextTheme {
  if (!validate(doc)) {
    const issue = validate.errors?.[0];
    throw Error(`主题 JSON 无效 · ${issue?.instancePath || "/"} ${issue?.message}`);
  }
  if (doc.wallpaperId !== id) throw Error("wallpaperId 与文件名不一致");
}
export function themePath(dir: string, id: string) {
  if (!/^[a-f0-9]{24}$/.test(id)) throw Error("无效的壁纸 ID");
  return path.join(dir, "themes", id + ".json");
}
export async function prepareThemes(dir: string) {
  const folder = path.join(dir, "themes");
  await mkdir(folder, { recursive: true });
  const file = path.join(folder, "text-theme-v1.schema.json");
  const existing = await readFile(file, "utf8").catch(e => { if (!isMissing(e)) throw e; });
  if (existing !== JSON.stringify(schema, null, 2) + "\n") await atomicJson(file, schema);
  return folder;
}
export async function readTheme(dir: string, id: string): Promise<ThemeFile> {
  const file = themePath(dir, id);
  const fallback = { path: file, document: emptyTheme(id), revision: null };
  let bytes: Buffer;
  try { bytes = await readFile(file); }
  catch (error) {
    if (isMissing(error)) return fallback;
    const failure = error as NodeJS.ErrnoException;
    return { ...fallback, revision: "unreadable-" + failure.code, error: "无法读取主题文件：" + failure.message };
  }
  const revision = createHash("sha256").update(bytes).digest("hex");
  try {
    const document: unknown = JSON.parse(bytes.toString("utf8").replace(/^\uFEFF/, ""));
    checkTheme(document, id);
    return { path: file, revision, document };
  } catch (error) {
    return { ...fallback, revision, error: (error as Error).message };
  }
}
export async function saveTheme(dir: string, id: string, document: unknown, expected: string | null) {
  checkTheme(document, id);
  const existing = await readTheme(dir, id);
  if (existing.revision !== expected) throw Error("主题文件已被其他编辑器修改，请重新载入后再保存。");
  await atomicJson(existing.path, document);
  return readTheme(dir, id);
}
