import { AppError, errorResponse as jsonError } from "@/lib/domain/errors";
import { apiLearner } from "@/lib/api-auth";
import { scratchDraftRepository } from "@/lib/data";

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

export async function GET(
  _request: Request,
  ctx: { params: Promise<{ questionId: string }> },
) {
  const { questionId } = await ctx.params;
  const auth = await apiLearner();
  if (!auth.ok) return auth.response;
  try {
    const draft = await scratchDraftRepository.read(auth.user.id, questionId);
    if (!draft) {
      return errorResponse("草稿不存在", 404);
    }
    return new Response(new Uint8Array(draft.data), {
      headers: {
        ...NO_STORE,
        "Content-Type": "application/octet-stream",
        "Content-Length": String(draft.meta.sizeBytes),
        "Content-Disposition": `attachment; filename="${questionId}.sb3"`,
      },
    });
  } catch (err) {
    console.error("[scratch-draft] 读取失败", err);
    return jsonError(err, { headers: NO_STORE, fallbackMessage: "读取失败，请稍后重试" });
  }
}
