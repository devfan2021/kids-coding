import { getCurrentUserId } from "@/lib/auth";
import { attemptRepository } from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/** 保存进行中作答的已用时长（秒），供离开/隐藏页面时暂停计时 */
export async function POST(
  request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  try {
    const body = (await request.json()) as { elapsedSec?: unknown };
    const elapsedSec = Number(body?.elapsedSec);
    if (!Number.isFinite(elapsedSec) || elapsedSec < 0) {
      return Response.json({ error: "无效的已用时长" }, { status: 400, headers: NO_STORE });
    }
    const saved = await attemptRepository.saveElapsed(
      getCurrentUserId(),
      id,
      elapsedSec,
    );
    return Response.json({ elapsedSec: saved }, { headers: NO_STORE });
  } catch {
    return Response.json({ error: "作答记录不存在或已交卷" }, { status: 404, headers: NO_STORE });
  }
}
