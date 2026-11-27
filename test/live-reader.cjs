const fs = require("node:fs/promises");
const path = require("node:path");
const vscode = require("vscode");

exports.run = async function () {
  const home = process.env.CONNECTION_WALLPAPER_HOME;
  const extension = vscode.extensions.getExtension("connection-wallpaper.connection-wallpaper");
  await extension.activate();
  const document = await vscode.workspace.openTextDocument(path.join(process.env.CW_PROJECT, "examples", "landscape.ts"));
  await vscode.window.showTextDocument(document);
  for (let i = 0; i < 480; i++) {
    try { await fs.access(path.join(home, "test-complete")); return; } catch {}
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw Error("Desktop did not complete the live test");
};
