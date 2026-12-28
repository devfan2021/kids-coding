import { getCurrentUserId } from "@/lib/auth";
import { scratchSubmissionRepository } from "@/lib/data";
import {
  MAX_SB3_BYTES,
  ScratchDraftError,
  type ScratchDraftErrorCode,
} from "@/lib/domain/scratch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function errorResponse(error: string, status: number) {
  return Response.json({ error }, { status, headers: NO_STORE });
}

function statusForError(code: ScratchDraftErrorCode): number {
  switch (code) {
    case "NOT_FOUND":
      return 404;
    case "TOO_LARGE":
      return 413;
    case "NOT_CODING":
    case "INVALID_INPUT":
    case "INVALID_FORMAT":
      return 400;
  }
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
      getCurrentUserId(),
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
    if (err instanceof ScratchDraftError) {
      return errorResponse(err.message, statusForError(err.code));
    }
    console.error("[scratch-submission] 提交失败", err);
    return errorResponse("提交评分失败，请稍后重试", 500);
  }
}
