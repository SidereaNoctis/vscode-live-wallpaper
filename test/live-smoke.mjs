import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import path from "node:path";
import { _electron } from "playwright-core";
import { runTests } from "@vscode/test-electron";
import { chooseLibrary, makeVideoProject, patternTitle } from "./media-fixture.mjs";

const root=process.cwd();
await mkdir(".local-test",{recursive:true});
const test=await mkdtemp(path.resolve(".local-test/live-"));
const home=path.join(test,"config");await mkdir(home);
const project = await makeVideoProject(test);
const studioExe=process.env.CW_TEST_STUDIO || path.join(root,"release/Vesper Drift-win32-x64/Vesper Drift.exe");
const editorExe=process.env.CW_TEST_EDITOR || path.join(root,".local-test/editor-sandbox/Code.exe");
const profileEnv={CONNECTION_WALLPAPER_HOME:home,CW_PROJECT:root};
const launchStudio=()=>_electron.launch({executablePath:studioExe,args:["--user-data-dir="+path.join(test,"studio")],env:{...process.env,...profileEnv}});
const editor=runTests({vscodeExecutablePath:editorExe,extensionDevelopmentPath:path.join(root,"extension"),extensionTestsPath:path.join(root,"test/live-reader.cjs"),
  extensionTestsEnv:profileEnv,launchArgs:["--user-data-dir="+path.join(test,"editor"),"--extensions-dir="+path.join(test,"extensions"),"--skip-welcome","--skip-release-notes","--disable-updates","--disable-telemetry"]});
void editor.catch(()=>{});
let app;
async function check(page,expected){
  for(let n=0;n<160;n++){
    const snapshot=await page.evaluate(()=>window.wallpaper.read());
    const receipt=snapshot.sessions.find(s=>s.appliedChangeId===snapshot.profile?.changeId && expected.includes(s.status));
    if(receipt)return {profile:snapshot.profile,receipt};
    await new Promise(resolve=>setTimeout(resolve,240));
  }
  throw Error("No matching workbench acknowledgement");
}
try{
  app=await launchStudio();
  let page=await app.firstWindow();
  await chooseLibrary(app, page, project);
  await page.getByRole("heading", { name: patternTitle }).waitFor();
  await page.getByRole("button",{name:"应用到 VS Code"}).click();
  const applied=await check(page,["shown","paused"]);assert.equal(applied.profile.source.kind,"video");
  const value=page.getByRole("spinbutton",{name:"壁纸强度数值"});await value.fill("43");await value.press("Enter");
  await page.getByRole("switch",{name:"毛玻璃"}).click();
  const blur = page.getByRole("spinbutton", { name: "背景模糊数值" });
  await blur.fill("37");
  await blur.press("Enter");
  const edited=await check(page,["shown","paused"]);assert.notEqual(edited.profile.changeId,applied.profile.changeId);assert.equal(edited.profile.appearance.alpha,.43);assert.equal(edited.profile.appearance.frosted,true);
  await app.close();app=undefined;
  app=await launchStudio();page=await app.firstWindow();await page.getByRole("button",{name:"停用背景"}).waitFor();
  const restored=await check(page,["shown","paused"]);assert.equal(edited.profile.changeId,restored.profile.changeId);
  assert.equal(restored.profile.appearance.blurPx, 3.7);
  assert.equal(await page.getByRole("slider", { name: "背景模糊" }).inputValue(), "37");
  await page.getByRole("button", { name: /1 个窗口已应用/ }).waitFor();
  await page.screenshot({ path: path.join(test, "studio.png"), scale: "css" });
  await page.getByRole("button",{name:"停用背景"}).click();const off=await check(page,["disabled"]);assert.equal(off.profile.enabled,false);
  console.log("Packaged GUI and live editor acknowledged apply, hot settings, GUI restart and disable.");
} finally{
  await app?.close();await writeFile(path.join(home,"test-complete"),"done");await editor;
}
