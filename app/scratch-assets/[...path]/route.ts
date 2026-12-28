import { readFile } from "node:fs/promises";
import { join } from "node:path";

const ROOT = join(process.cwd(), "public", "scratch", "asset-store");
const ASSET_NAME = /^[a-f0-9]{32}\.[a-z0-9]+$/;
const MIME: Record<string, string> = {
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  wav: "audio/wav",
  mp3: "audio/mpeg",
  ogg: "audio/ogg",
  json: "application/json",
};

/**
 * 自托管 Scratch 素材资源，供 scratch-gui 的 assetHost 使用。
 * 路径兼容 scratch-storage 默认格式：<base>/internalapi/asset/<md5ext>/get/
 */
export async function GET(
  _request: Request,
  ctx: { params: Promise<{ path: string[] }> },
) {
  const { path } = await ctx.params;
  const name =
    path.length === 4 && path[0] === "internalapi" && path[1] === "asset" && path[3] === "get"
      ? path[2]
      : path.length === 1
        ? path[0]
        : "";

  if (!ASSET_NAME.test(name)) {
    return new Response("Not found", { status: 404 });
  }

  const ext = name.split(".").pop() ?? "";
  try {
    const buf = await readFile(join(ROOT, name));
    return new Response(new Uint8Array(buf), {
      headers: {
        "Content-Type": MIME[ext] ?? "application/octet-stream",
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
