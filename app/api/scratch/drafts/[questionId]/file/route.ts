import { getCurrentUserId } from "@/lib/auth";
import { scratchDraftRepository } from "@/lib/data";
import { ScratchDraftError } from "@/lib/domain/scratch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(
  _request: Request,
  ctx: { params: Promise<{ questionId: string }> },
) {
  const { questionId } = await ctx.params;
  try {
    const draft = await scratchDraftRepository.read(getCurrentUserId(), questionId);
    if (!draft) {
      return Response.json({ error: "草稿不存在" }, { status: 404, headers: NO_STORE });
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
    if (err instanceof ScratchDraftError) {
      return Response.json({ error: err.message }, { status: 400, headers: NO_STORE });
    }
    console.error("[scratch-draft] 读取失败", err);
    return Response.json({ error: "读取失败，请稍后重试" }, { status: 500, headers: NO_STORE });
  }
}
