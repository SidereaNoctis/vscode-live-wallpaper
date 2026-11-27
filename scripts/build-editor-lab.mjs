import path from "node:path";
import { cp, mkdir, readdir, access, copyFile } from "node:fs/promises";
import { downloadAndUnzipVSCode } from "@vscode/test-electron";
import { build } from "esbuild";
import { prepareAdapter } from "./prepare-adapter.mjs";

const checkout = path.resolve(process.argv[2] || ".local-test/vscode-1.148.0");
await prepareAdapter(checkout);
const version = "1.148.0",
  distribution = path.dirname(await downloadAndUnzipVSCode(version));
const scratch = path.resolve(".local-test/editor-sandbox");
const part = (await readdir(distribution, { withFileTypes: true })).find(
  (d) => d.isDirectory() && /^[a-f0-9]{8,}$/.test(d.name),
);
if (!part) throw Error("无法辨认隔离测试版的应用目录");
const sourceOut = path.join(distribution, part.name, "resources/app/out");
const runtimeOut = path.join(scratch, part.name, "resources/app/out");
try {
  await access(path.join(scratch, "Code.exe"));
} catch {
  await cp(distribution, scratch, { recursive: true });
}
const codicon = path.join(
  checkout,
  "src/vs/base/browser/ui/codicons/codicon/codicon.ttf",
);
try {
  await access(codicon);
} catch {
  await copyFile(path.join(sourceOut, "media/codicon.ttf"), codicon);
}
const built = path.resolve(".local-test/workbench-build");
await build({
  entryPoints: [
    {
      in: path.join(checkout, "src/vs/workbench/workbench.desktop.main.ts"),
      out: "vs/workbench/workbench.desktop.main",
    },
  ],
  outdir: built,
  bundle: true,
  packages: "external",
  format: "esm",
  platform: "neutral",
  target: "es2024",
  minify: true,
  loader: { ".ttf": "file", ".svg": "file", ".png": "file", ".sh": "file" },
  assetNames: "media/[name]",
  tsconfigRaw: {
    compilerOptions: {
      experimentalDecorators: true,
      useDefineForClassFields: false,
    },
  },
});
await mkdir(runtimeOut, { recursive: true });
await cp(built, runtimeOut, { recursive: true });
console.log("Isolated workbench:", path.join(scratch, "Code.exe"));
