import { readFile } from "node:fs/promises";
import { resolveBackupFile } from "@/lib/data/maintenance";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 下载备份文件：只允许 backups/dev-YYYYMMDD-HHMMSS.db，防路径穿越 */
export async function GET(
  _request: Request,
  ctx: { params: Promise<{ name: string }> },
) {
  const { name } = await ctx.params;
  const file = resolveBackupFile(name);
  if (!file) return new Response("Not found", { status: 404 });
  try {
    const buf = await readFile(file);
    return new Response(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="${name}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
