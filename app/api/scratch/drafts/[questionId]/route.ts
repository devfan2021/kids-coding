import { getCurrentUserId } from "@/lib/auth";
import { scratchDraftRepository } from "@/lib/data";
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

export async function PUT(
  request: Request,
  ctx: { params: Promise<{ questionId: string }> },
) {
  const { questionId } = await ctx.params;
  const declared = Number(request.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > MAX_SB3_BYTES) {
    return errorResponse("作品超过 20MB 上限", 413);
  }

  try {
    const buffer = await request.arrayBuffer();
    const data = new Uint8Array(buffer);
    const meta = await scratchDraftRepository.save(getCurrentUserId(), questionId, data);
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
    if (err instanceof ScratchDraftError) {
      return errorResponse(err.message, statusForError(err.code));
    }
    console.error("[scratch-draft] 保存失败", err);
    return errorResponse("保存失败，请稍后重试", 500);
  }
}
