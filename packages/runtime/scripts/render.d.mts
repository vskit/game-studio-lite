/** 构建工具只描述使用到的配置字段，不要求使用核心或 Canvas 的项目安装 Vite 类型。 */
export const adapters: Readonly<{ canvas: "canvas-view"; pixi: "pixi"; laya: "laya" }>;
export type RendererKey = keyof typeof adapters;
export function renderer(key: unknown): RendererKey;
export function checkedDirectory(base: string, ...parts: string[]): Promise<string>;

interface RendererConfig {
  base: "./";
  resolve: { alias: { "@renderer": string } };
  plugins: Array<false | { name: string }>;
}
export function renderConfig(key: RendererKey, preview: boolean | undefined,
  entry: (name: typeof adapters[RendererKey]) => string): Promise<RendererConfig>;
export function standaloneConfig(env: { mode: string; isPreview?: boolean }, fallback?: RendererKey):
  Promise<RendererConfig & { build: { outDir: string; emptyOutDir: true }; cacheDir: string }>;
