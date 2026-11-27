import path from "node:path";
import net from "node:net";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, writeFile, readFile } from "node:fs/promises";
import { runTests, downloadAndUnzipVSCode } from "@vscode/test-electron";
import { makeVideoProject } from "./media-fixture.mjs";
const project = process.cwd(),
  root = path.resolve(".local-test");
await mkdir(root, { recursive: true });
const temp = await mkdtemp(path.join(root, "editor-smoke-")),
  cfg = path.join(temp, "config");
const native = Boolean(process.argv[2]),
  exe = native
    ? path.resolve(process.argv[2])
    : await downloadAndUnzipVSCode("1.148.0");
await mkdir(cfg);
const seed = process.env.CW_GUI_PROFILE
  ? JSON.parse(await readFile(process.env.CW_GUI_PROFILE, "utf8"))
  : {
      schemaVersion: 1,
      changeId: randomUUID(),
      enabled: true,
      source: {
        kind: "video",
        root: await makeVideoProject(temp),
        entry: "pattern.mp4",
      },
      appearance: { alpha: 0.7, blurPx: 0, frosted: false },
      playback: { maxFps: 30, pauseWhenUnfocused: false },
    };
await writeFile(path.join(cfg, "profile.json"), JSON.stringify(seed));
const preferences = path.join(temp, "editor", "User", "settings.json");
await mkdir(path.dirname(preferences), { recursive: true });
await writeFile(preferences, JSON.stringify({ "editor.fontSize": 15, "editor.fontFamily": "Consolas",
  "workbench.colorCustomizations": { "editorLineNumber.foreground": "#A0B1C2" } }, null, 2));
const server = net.createServer().listen(0, "127.0.0.1");
await new Promise((r) => server.once("listening", r));
const port = server.address().port;
await new Promise((r) => server.close(r));
await runTests({
  vscodeExecutablePath: exe,
  extensionDevelopmentPath: path.join(project, "extension"),
  extensionTestsPath: path.join(project, "test/editor-runner.cjs"),
  extensionTestsEnv: {
    CONNECTION_WALLPAPER_HOME: cfg,
    CW_TEST_NATIVE: native ? "1" : "0",
    CW_TEST_PORT: String(port),
    CW_PROJECT: project,
    CW_TEST_PREFERENCES: preferences,
  },
  launchArgs: [
    "--user-data-dir=" + path.join(temp, "editor"),
    "--extensions-dir=" + path.join(temp, "extensions"),
    "--skip-welcome",
    "--skip-release-notes",
    "--disable-updates",
    "--disable-telemetry",
    "--remote-debugging-port=" + port,
  ],
});
