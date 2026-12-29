import { getCurrentUserId } from "@/lib/auth";
import { attemptRepository } from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/** 读取服务端保存的已用时长，用于刷新/切后台后的倒计时校准 */
export async function GET(
  _request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  const timing = await attemptRepository.getTiming(getCurrentUserId(), id);
  if (!timing) {
    return Response.json({ error: "作答记录不存在" }, { status: 404, headers: NO_STORE });
  }
  return Response.json(timing, { headers: NO_STORE });
}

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
    const timing = await attemptRepository.getTiming(getCurrentUserId(), id);
    return Response.json(
      timing ?? { elapsedSec: saved },
      { headers: NO_STORE },
    );
  } catch {
    return Response.json({ error: "作答记录不存在或已交卷" }, { status: 404, headers: NO_STORE });
  }
}
