import { AppError, errorResponse as jsonError } from "@/lib/domain/errors";
import { apiLearner } from "@/lib/api-auth";
import { MAX_SB3_BYTES } from "@/lib/domain/scratch";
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

export async function PUT(
  request: Request,
  ctx: { params: Promise<{ questionId: string }> },
) {
  const { questionId } = await ctx.params;
  const auth = await apiLearner();
  if (!auth.ok) return auth.response;
  const declared = Number(request.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > MAX_SB3_BYTES) {
    return errorResponse("作品超过 20MB 上限", 413);
  }

  try {
    const buffer = await request.arrayBuffer();
    const data = new Uint8Array(buffer);
    const meta = await scratchDraftRepository.save(auth.user.id, questionId, data);
    return Response.json(
      {
        questionId: meta.questionId,
        sizeBytes: meta.sizeBytes,
        sha256: meta.sha256,
        updatedAt: meta.updatedAt.toISOString(),
      },
      { headers: NO_STORE },
    );
  } catch (err) {
    console.error("[scratch-draft] 保存失败", err);
    return jsonError(err, { headers: NO_STORE, fallbackMessage: "保存失败，请稍后重试" });
  }
}
