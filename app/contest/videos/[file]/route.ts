import { readFile, stat } from "node:fs/promises";
import { join, normalize, sep } from "node:path";

const ROOT = join(process.cwd(), "data", "contest", "videos");
const MIME: Record<string, string> = {
  mp4: "video/mp4",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
};

/** 规则解读视频/封面流式读取，支持 Range 以便在浏览器内拖动进度 */
export async function GET(
  request: Request,
  ctx: { params: Promise<{ file: string }> },
) {
  const { file: name } = await ctx.params;
  if (!/^[A-Za-z0-9._-]+\.(?:mp4|jpe?g|png)$/i.test(name)) {
    return new Response("Not found", { status: 404 });
  }
  const file = normalize(join(ROOT, name));
  if (!file.startsWith(ROOT + sep)) {
    return new Response("Not found", { status: 404 });
  }
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const type = MIME[ext];
  if (!type) return new Response("Not found", { status: 404 });

  try {
    const info = await stat(file);
    const range = request.headers.get("range");
    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (m) {
        const size = info.size;
        let start = m[1] ? Number(m[1]) : 0;
        let end = m[2] ? Number(m[2]) : size - 1;
        if (!m[1] && m[2]) {
          start = Math.max(size - Number(m[2]), 0);
          end = size - 1;
        }
        if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= size) {
          return new Response(null, {
            status: 416,
            headers: { "Content-Range": `bytes */${size}` },
          });
        }
        end = Math.min(end, size - 1);
        const buf = await readFile(file);
        const chunk = buf.subarray(start, end + 1);
        return new Response(new Uint8Array(chunk), {
          status: 206,
          headers: {
            "Content-Type": type,
            "Content-Length": String(chunk.length),
            "Content-Range": `bytes ${start}-${end}/${size}`,
            "Accept-Ranges": "bytes",
            "Cache-Control": "public, max-age=3600",
          },
        });
      }
    }
    const buf = await readFile(file);
    return new Response(new Uint8Array(buf), {
      headers: {
        "Content-Type": type,
        "Content-Length": String(info.size),
        "Accept-Ranges": "bytes",
        "Cache-Control": "public, max-age=3600",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
