import { readFile } from "node:fs/promises";
import { join, normalize, sep } from "node:path";

const ROOT = join(process.cwd(), "data", "contest", "materials");

/** 官方文件 PDF 只做原件查看，不做文本抽取或解析 */
export async function GET(
  _request: Request,
  ctx: { params: Promise<{ file: string }> },
) {
  const { file: name } = await ctx.params;
  if (!/^[A-Za-z0-9._-]+\.pdf$/i.test(name)) {
    return new Response("Not found", { status: 404 });
  }
  const file = normalize(join(ROOT, name));
  if (!file.startsWith(ROOT + sep)) {
    return new Response("Not found", { status: 404 });
  }
  try {
    const buf = await readFile(file);
    return new Response(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${name}"`,
        "Cache-Control": "public, max-age=3600",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
