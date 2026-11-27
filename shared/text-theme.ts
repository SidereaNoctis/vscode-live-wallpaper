export interface Typeface {
  family?: string;
  weight?: number;
}
export interface ThemeFont extends Typeface {
  size?: number;
  lineHeight?: number;
}

export const colorLabels = {
  foreground: "正文", lineNumber: "行号", cursor: "光标", selection: "选区",
  comment: "注释", keyword: "关键字", string: "字符串", number: "数值",
  function: "函数", type: "类型",
} as const;
export type ThemeColor = keyof typeof colorLabels;
export type ThemeColors = Partial<Record<ThemeColor, string>>;
export interface TextTheme {
  $schema?: string;
  version: 1;
  wallpaperId: string;
  enabled: boolean;
  font?: ThemeFont;
  workbench?: Typeface;
  colors?: ThemeColors;
}
export interface ThemeFile {
  path: string;
  revision: string | null;
  document: TextTheme;
  error?: string;
}
export function emptyTheme(id: string): TextTheme {
  return { $schema: "./text-theme-v1.schema.json", version: 1, wallpaperId: id, enabled: false };
}
