import { Emitter } from "../../../../base/common/event.js";
const change = new Emitter<boolean>();
let visible = false;
export const onWallpaperVisibility = change.event;
export const hasWorkbenchWallpaper = () => visible;
export function setWallpaperVisible(value: boolean) {
  if (value !== visible) {
    visible = value;
    change.fire(value);
  }
}
