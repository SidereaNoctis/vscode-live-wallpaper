import type { Settings } from "./model";
import type { PlaySource } from "./player";
export interface FrameRequest {
  token: string;
  source: PlaySource | null;
  settings: Settings;
  playing: boolean;
}
export interface FrameReport {
  type: "online" | "loading" | "ready" | "error" | "disabled";
  token?: string;
  detail?: string;
}
export { frameHtml } from "./frame-html";
