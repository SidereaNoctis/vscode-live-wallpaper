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
