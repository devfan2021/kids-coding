import { readFile } from "node:fs/promises";
import { AuthError, requireMaintainer } from "@/lib/auth";
import { resolveBackupFile } from "@/lib/data/maintenance";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 下载备份文件：只允许 backups/dev-YYYYMMDD-HHMMSS.db，防路径穿越 */
export async function GET(
  _request: Request,
  ctx: { params: Promise<{ name: string }> },
) {
  try {
    await requireMaintainer();
  } catch (error) {
    if (!(error instanceof AuthError)) throw error;
    return new Response(error.message, {
      status: error.code === "UNAUTHENTICATED" ? 401 : 403,
      headers: { "Cache-Control": "no-store" },
    });
  }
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
