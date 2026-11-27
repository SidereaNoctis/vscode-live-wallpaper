import { WallpaperPlayer } from "../../shared/player";
import type { FrameRequest, FrameReport } from "../../shared/frame";
declare function acquireVsCodeApi(): {
  postMessage: (value: FrameReport) => void;
};
const api = acquireVsCodeApi();
let token = "";
const player = new WallpaperPlayer(
  document.getElementById("wall")!,
  (state, detail) => api.postMessage({ type: state, token, detail }),
);
window.addEventListener("message", (event) => {
  const request = event.data as FrameRequest;
  if (!request || typeof request.token !== "string") return;
  token = request.token;
  if (!request.source) {
    player.destroy();
    api.postMessage({ type: "disabled", token });
    return;
  }
  player.update(request.source, request.settings, request.playing);
});
window.addEventListener("pagehide", () => player.destroy());
api.postMessage({ type: "online" });
