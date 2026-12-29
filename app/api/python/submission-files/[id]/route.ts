import { getCurrentUserId } from "@/lib/auth";
import { pythonSubmissionRepository } from "@/lib/data";
import { PythonCodeError } from "@/lib/domain/python";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/** 下载自己某次提交的 .py 源码快照 */
export async function GET(
  _request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  try {
    const record = await pythonSubmissionRepository.readFile(getCurrentUserId(), id);
    if (!record) {
      return Response.json({ error: "提交记录不存在" }, { status: 404, headers: NO_STORE });
    }
    const bytes = new TextEncoder().encode(record.code);
    return new Response(bytes, {
      headers: {
        ...NO_STORE,
        "Content-Type": "text/x-python; charset=utf-8",
        "Content-Length": String(bytes.byteLength),
        "Content-Disposition": `attachment; filename="${record.meta.questionId}.py"`,
      },
    });
  } catch (err) {
    if (err instanceof PythonCodeError) {
      return Response.json({ error: err.message }, { status: 400, headers: NO_STORE });
    }
    console.error("[python-submission] 读取失败", err);
    return Response.json({ error: "读取失败，请稍后重试" }, { status: 500, headers: NO_STORE });
  }
}
