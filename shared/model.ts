import type { TextTheme, ThemeFile } from "./text-theme";
export type Kind = "scene" | "video";
export type CatalogKind = Kind | "web" | "application" | "other";
export type Values = Record<string, string | number | boolean>;
export interface Source {
  kind: Kind;
  root: string;
  entry: string;
  properties?: Values;
}
export interface Appearance {
  alpha: number;
  blurPx: number;
  frosted: boolean;
}
export interface Playback {
  maxFps: number;
  pauseWhenUnfocused: boolean;
}
export interface Settings {
  appearance: Appearance;
  playback: Playback;
  properties: Values;
}
export interface WallpaperSnapshot {
  schemaVersion: 1;
  changeId: string;
  enabled: boolean;
  source: Source | null;
  appearance: Appearance;
  playback: Playback;
}
export interface Profile extends WallpaperSnapshot {
  windowRouting?: { target: string; profiles: Record<string, WallpaperSnapshot> };
}
export function wallpaperSnapshot(p: WallpaperSnapshot): WallpaperSnapshot {
  const { schemaVersion, changeId, enabled, source, appearance, playback } = p;
  return { schemaVersion, changeId, enabled, source, appearance, playback };
}
export function profileForWindow(p: Profile, id: string, previous?: WallpaperSnapshot): WallpaperSnapshot {
  return p.windowRouting?.profiles[id] ?? (p.windowRouting && previous) ?? wallpaperSnapshot(p);
}
export interface AuthorField {
  key: string;
  label: string;
  type: "color" | "bool" | "slider";
  value: string | boolean | number;
  min?: number;
  max?: number;
  step?: number;
}
export interface Item {
  id: string;
  title: string;
  kind: CatalogKind;
  entry: string;
  origin: "project" | "file" | "bundled";
  preview?: string;
  fields: AuthorField[];
  unavailable?: string;
  mediaRevision?: string;
}
export interface LibraryEntry extends Item {
  root: string;
  cover?: string;
}
export type Status =
  | "waiting"
  | "loading"
  | "shown"
  | "paused"
  | "disabled"
  | "unsupported"
  | "error";
export interface Session {
  schemaVersion: 1;
  instanceId: string;
  lastSeen: string;
  seenChangeId: string | null;
  appliedChangeId: string | null;
  appliedTextTheme?: { wallpaperId: string; revision: string };
  status: Status;
  reason?: string;
  appRoot?: string;
  windowLabel?: string;
  hostKind?: "installed" | "development";
  canTarget?: boolean;
  lastFocusedAt?: string;
}
export interface LibraryRoot {
  id: string;
  path: string;
  name: string;
  count: number;
  scanning: boolean;
  issue?: string;
}
export interface Studio {
  items: Item[];
  roots: LibraryRoot[];
  profile: Profile | null;
  activeId: string | null;
  sessions: Session[];
  drafts: Record<string, Settings>;
  issue?: string;
}
export interface Bridge {
  read(): Promise<Studio>;
  pickRoot(): Promise<{ count: number; canceled: boolean }>;
  rescan(): Promise<void>;
  removeRoot(id: string): Promise<void>;
  apply(id: string, settings: Settings): Promise<void>;
  edit(id: string, settings: Settings, flush: boolean): Promise<void>;
  readTheme(id: string): Promise<ThemeFile>;
  saveTheme(id: string, document: TextTheme, revision: string | null): Promise<ThemeFile>;
  revealTheme(id: string): Promise<void>;
  copyThemePath(id: string): Promise<void>;
  disable(): Promise<void>;
  onState(callback: () => void): () => void;
  onVisibility(callback: (visible: boolean) => void): () => void;
}
export const defaults = (): Settings => ({
  appearance: { alpha: 0.2, blurPx: 0, frosted: false },
  playback: { maxFps: 30, pauseWhenUnfocused: true },
  properties: {},
});
export function settingsFor(item: Item): Settings {
  return {
    ...defaults(),
    properties: Object.fromEntries(item.fields.map((f) => [f.key, f.value])),
  };
}
export function sourceKey(source: Pick<Source, "root" | "entry">) {
  return JSON.stringify(
    [source.root, source.entry].map((p) =>
      p.replaceAll("\\", "/").toLowerCase(),
    ),
  );
}
const maxBlurPx = 10;
export const frostedPresetPx = 8;

export function blurPercent(px: number) {
  return Math.round((Math.max(0, Math.min(maxBlurPx, px)) * 100) / maxBlurPx);
}
export function blurPixels(percent: number) {
  return (Math.max(0, Math.min(100, Math.round(percent))) * maxBlurPx) / 100;
}
export function normalizeBlur(a: Appearance, legacyFrost = false): Appearance {
  const radius = legacyFrost && a.frosted ? Math.max(frostedPresetPx, a.blurPx) : a.blurPx;
  const blurPx = blurPixels(blurPercent(radius));
  return blurPx === a.blurPx ? a : { ...a, blurPx };
}
export function effectiveAppearance(value: Appearance) {
  return {
    opacity: value.alpha,
    radius: normalizeBlur(value).blurPx,
    tint: value.frosted ? 0.18 : 0,
  };
}
