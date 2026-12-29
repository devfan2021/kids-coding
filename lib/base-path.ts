/**
 * 站点部署子路径：唯一起源是项目根目录 `.env` 的 `BASE_PATH`。
 * - 构建配置：`next.config.mjs` 读取环境变量并写入 next.config；
 * - 前端运行时：由 next.config.mjs 的 env 在构建期内联；
 * - nginx 反代 location 需与 `.env` 保持一致（nginx 无法读取 .env）。
 */
export const BASE_PATH = (process.env.BASE_PATH ?? "").replace(/\/+$/, "");

/** 给服务端绝对路径补上部署子路径（next/link、useRouter 会自动处理，不用手写） */
export function withBasePath(path: string): string {
  if (!BASE_PATH || !path.startsWith("/")) return path;
  return path === "/" ? BASE_PATH : `${BASE_PATH}${path}`;
}
