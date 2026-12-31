import { AppError, errorResponse as jsonError } from "@/lib/domain/errors";
import { apiLearner } from "@/lib/api-auth";
import { attemptRepository } from "@/lib/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function errorResponse(error: string, status: number) {
  const code =
    status === 404
      ? "NOT_FOUND"
      : status === 403
        ? "FORBIDDEN"
        : status === 400 || status === 413
          ? "VALIDATION"
          : status === 401
            ? "FORBIDDEN"
            : "INTERNAL";
  return jsonError(new AppError(code, error, status), { headers: NO_STORE });
}

/** 读取服务端保存的已用时长，用于刷新/切后台后的倒计时校准 */
export async function GET(
  _request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  const auth = await apiLearner();
  if (!auth.ok) return auth.response;
  const timing = await attemptRepository.getTiming(auth.user.id, id);
  if (!timing) {
    return errorResponse("作答记录不存在", 404);
  }
  return Response.json(timing, { headers: NO_STORE });
}

/** 保存进行中作答的已用时长（秒），供离开/隐藏页面时暂停计时 */
export async function POST(
  request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  const auth = await apiLearner();
  if (!auth.ok) return auth.response;
  try {
    const body = (await request.json()) as { elapsedSec?: unknown };
    const elapsedSec = Number(body?.elapsedSec);
    if (!Number.isFinite(elapsedSec) || elapsedSec < 0) {
      return errorResponse("无效的已用时长", 400);
    }
    const saved = await attemptRepository.saveElapsed(
      auth.user.id,
      id,
      elapsedSec,
    );
    const timing = await attemptRepository.getTiming(auth.user.id, id);
    return Response.json(
      timing ?? { elapsedSec: saved },
      { headers: NO_STORE },
    );
  } catch (err) {
    return jsonError(err, {
      headers: NO_STORE,
      fallbackMessage: "作答记录不存在或已交卷",
    });
  }
}
