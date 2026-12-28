import { getCurrentUserId } from "@/lib/auth";
import { scratchSubmissionRepository } from "@/lib/data";
import { ScratchDraftError } from "@/lib/domain/scratch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/** 下载自己某次提交的 .sb3 快照 */
export async function GET(
  _request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  try {
    const record = await scratchSubmissionRepository.readFile(getCurrentUserId(), id);
    if (!record) {
      return Response.json({ error: "提交记录不存在" }, { status: 404, headers: NO_STORE });
    }
    return new Response(new Uint8Array(record.data), {
      headers: {
        ...NO_STORE,
        "Content-Type": "application/octet-stream",
        "Content-Length": String(record.meta.sizeBytes),
        "Content-Disposition": `attachment; filename="${record.meta.questionId}.sb3"`,
      },
    });
  } catch (err) {
    if (err instanceof ScratchDraftError) {
      return Response.json({ error: err.message }, { status: 400, headers: NO_STORE });
    }
    console.error("[scratch-submission] 读取失败", err);
    return Response.json({ error: "读取失败，请稍后重试" }, { status: 500, headers: NO_STORE });
  }
}
