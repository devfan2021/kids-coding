import { AppError, errorResponse as jsonError } from "@/lib/domain/errors";
import { apiLearner } from "@/lib/api-auth";
import { scratchSubmissionRepository } from "@/lib/data";
import { MAX_SB3_BYTES } from "@/lib/domain/scratch";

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


/** 提交 .sb3 快照并返回自动检查结果 / 建议评分 */
export async function POST(
  request: Request,
  ctx: {
    params: Promise<{ questionId: string }>;
    // Next 15 的 route handler 通过 request.nextUrl 或 ctx 提供 searchParams 之外的查询串
  },
) {
  const { questionId } = await ctx.params;
  const auth = await apiLearner();
  if (!auth.ok) return auth.response;
  const attemptId = new URL(request.url).searchParams.get("attemptId") ?? "";
  if (!attemptId) {
    return errorResponse("缺少作答记录标识", 400);
  }
  const declared = Number(request.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > MAX_SB3_BYTES) {
    return errorResponse("作品超过 20MB 上限", 413);
  }

  try {
    const buffer = await request.arrayBuffer();
    const meta = await scratchSubmissionRepository.submit(
      auth.user.id,
      attemptId,
      questionId,
      new Uint8Array(buffer),
    );
    return Response.json(
      {
        id: meta.id,
        attemptId: meta.attemptId,
        questionId: meta.questionId,
        sizeBytes: meta.sizeBytes,
        sha256: meta.sha256,
        autoScore: meta.autoScore,
        suggestedScore: meta.suggestedScore,
        maxScore: meta.maxScore,
        checks: meta.checks,
        createdAt: meta.createdAt.toISOString(),
      },
      { headers: NO_STORE },
    );
  } catch (err) {
    console.error("[scratch-submission] 提交失败", err);
    return jsonError(err, { headers: NO_STORE, fallbackMessage: "提交评分失败，请稍后重试" });
  }
}
