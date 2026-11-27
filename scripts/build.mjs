import { build as bundle } from "esbuild";
import { build as vite } from "vite";
import { copyFile, readFile, writeFile, readdir } from "node:fs/promises";
import path from "node:path";
const base = { bundle: true, logLevel: "warning", legalComments: "eof" };
await Promise.all([
  bundle({
    ...base,
    entryPoints: ["desktop/main.ts", "desktop/preload.ts"],
    platform: "node",
    target: "node22",
    format: "cjs",
    outdir: "dist/desktop",
    outExtension: { ".js": ".cjs" },
    external: ["electron"],
  }),
  bundle({
    ...base,
    entryPoints: ["extension/src/extension.ts"],
    platform: "node",
    target: "node20",
    format: "cjs",
    outfile: "extension/out/extension.cjs",
    external: ["vscode"],
  }),
  bundle({
    ...base,
    entryPoints: ["extension/src/frame.ts"],
    platform: "browser",
    target: "chrome130",
    format: "iife",
    outfile: "extension/out/frame.js",
    minify: true,
  }),
  vite({
    root: "renderer",
    base: "./",
    logLevel: "warn",
    build: {
      outDir: "../dist/ui",
      emptyOutDir: true,
      target: "chrome130",
      modulePreload: false,
      chunkSizeWarningLimit: 4500,
    },
  }),
]);
await copyFile("assets/brand/vesper-drift.png", "extension/out/vesper-drift.png");
await copyFile("LICENSE", "extension/LICENSE");
const notices = [];
for (const name of [
  "webwallgl",
  "mediabunny",
  "react",
  "react-dom",
  "scheduler",
  "lucide-react",
  "ajv",
  "fast-uri",
  "fast-deep-equal",
  "json-schema-traverse",
  "require-from-string",
]) {
  const dir = path.join("node_modules", name);
  const metadata = JSON.parse(
    await readFile(path.join(dir, "package.json"), "utf8"),
  );
  const license = (await readdir(dir)).find((n) =>
    /^licen[sc]e(?:$|\.)/i.test(n),
  );
  notices.push(
    name +
      " " +
      metadata.version +
      " · " +
      metadata.license +
      "\n" +
      (license
        ? await readFile(path.join(dir, license), "utf8")
        : "Source: " + (metadata.homepage || metadata.repository?.url)),
  );
}
for (const file of [
  "dist/THIRD-PARTY-NOTICES.txt",
  "extension/out/THIRD-PARTY-NOTICES.txt",
])
  await writeFile(file, notices.join("\n\n----------------\n\n"));
