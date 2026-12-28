/** 站点部署子路径：与 next.config.mjs、.env 及 nginx location 保持一致 */
export const BASE_PATH = (process.env.BASE_PATH ?? "/kids-coding").replace(/\/+$/, "");

/** 给服务端绝对路径补上部署子路径（next/link、useRouter 会自动处理，不用手写） */
export function withBasePath(path: string): string {
  if (!BASE_PATH || !path.startsWith("/")) return path;
  return path === "/" ? BASE_PATH : `${BASE_PATH}${path}`;
}
