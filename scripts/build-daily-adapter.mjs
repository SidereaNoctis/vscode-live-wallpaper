import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";

// These bindings come from Microsoft's published source map for the exact commit
// checked by daily-workbench.mjs. Keep the installed workbench and its NLS tables.
const bindings = {
  "base/browser/dom": { getWindow: "we" },
  "base/common/uri": { URI: "M" },
  "base/common/resources": { dirname: "mi" },
  "base/common/uuid": { generateUuid: "We" },
  "base/common/event": { Emitter: "N" },
  "platform/commands/common/commands": { CommandsRegistry: "ot", ICommandService: "Ee" },
  "platform/configuration/common/configuration": { IConfigurationService: "z", ConfigurationTarget: "({ MEMORY: 8 })" },
  "webview/browser/webview": { IWebviewService: "Ap" },
  "webview/common/webview": { asWebviewUri: "Poe", webviewGenericCspSource: "Doe" },
  "services/layout/browser/layoutService": { IWorkbenchLayoutService: "Bi" },
  "services/extensions/common/extensions": { IExtensionService: "$t" },
};
const root = fileURLToPath(new URL("../", import.meta.url));
const output = path.resolve(root, process.env.CW_RELEASE_DIR || "release", "daily-adapter");
const pkg = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
await mkdir(output, { recursive: true });
const result = await build({
  stdin: {
    contents: 'import "./adapter/connectionWallpaper.contribution.ts"; export { hasWorkbenchWallpaper, onWallpaperVisibility } from "./adapter/wallpaperVisibility.ts";',
    resolveDir: root,
  },
  bundle: true, write: false, format: "iife", globalName: "cwDailyWallpaper",
  platform: "browser", target: "chrome130", charset: "utf8",
  plugins: [{
    name: "installed-workbench",
    setup(plugin) {
      plugin.onResolve({ filter: /\.js$/ }, ({ path: specifier }) => {
        if (specifier === "./frame-html.js") return { path: path.join(root, "shared/frame-html.ts") };
        if (specifier === "./window-text-theme.js") return { path: path.join(root, "shared/window-text-theme.ts") };
        const key = Object.keys(bindings).find(k => specifier.endsWith("/" + k + ".js"));
        if (key) return { path: key, namespace: "official" };
      });
      plugin.onLoad({ filter: /.*/, namespace: "official" }, ({ path: key }) => ({
        contents: Object.entries(bindings[key]).map(([name, symbol]) => "export const " + name + " = " + symbol + ";").join("\n"),
      }));
      plugin.onLoad({ filter: /connectionWallpaper\.css$/ }, () => ({ contents: "", loader: "js" }));
    },
  }],
});
await Promise.all([
  writeFile(path.join(output, "wallpaper-contribution.txt"), result.outputFiles[0].text),
  copyFile(path.join(root, "adapter/connectionWallpaper.css"), path.join(output, "wallpaper.css")),
  copyFile(path.join(root, "scripts/daily-workbench.mjs"), path.join(output, "daily-workbench.mjs")),
  writeFile(path.join(output, "release.json"), JSON.stringify({ vsix: pkg.name + "-" + pkg.version + ".vsix" }) + "\n"),
]);
