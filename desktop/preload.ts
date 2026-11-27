import { contextBridge, ipcRenderer } from "electron";
import type { Bridge } from "../shared/model";
function listen(channel: string, fn: (...args: any[]) => void) {
  const handler = (_event: unknown, ...args: any[]) => fn(...args);
  ipcRenderer.on(channel, handler);
  return () => {
    ipcRenderer.removeListener(channel, handler);
  };
}
const bridge: Bridge = {
  read: () => ipcRenderer.invoke("wall:read"),
  readTheme: id => ipcRenderer.invoke("wall:readTheme", id),
  saveTheme: (id, document, revision) => ipcRenderer.invoke("wall:saveTheme", id, document, revision),
  revealTheme: id => ipcRenderer.invoke("wall:revealTheme", id),
  copyThemePath: id => ipcRenderer.invoke("wall:copyThemePath", id),
  pickRoot: () => ipcRenderer.invoke("wall:pickRoot"),
  rescan: () => ipcRenderer.invoke("wall:rescan"),
  removeRoot: (id) => ipcRenderer.invoke("wall:removeRoot", id),
  edit: (id, s, f) => ipcRenderer.invoke("wall:edit", id, s, f),
  apply: (id, s) => ipcRenderer.invoke("wall:apply", id, s),
  disable: () => ipcRenderer.invoke("wall:disable"),
  onState: (fn) => listen("wall:state", fn),
  onVisibility: (fn) => listen("wall:visible", fn),
};
contextBridge.exposeInMainWorld("wallpaper", bridge);
